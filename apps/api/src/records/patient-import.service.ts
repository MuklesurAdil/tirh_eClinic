import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Gender } from '@prisma/client';
import ExcelJS from 'exceljs';
import { MAX_PATIENT_IMPORT_BYTES, MAX_PATIENT_IMPORT_ROWS, PATIENT_IMPORT_COLUMNS } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicPolicyService } from '../clinics/clinic-policy.service';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { dateString, markAudit, sealText } from './record-helpers';
import { RecordAccessService } from './record-access.service';
import { parseCsv, parsePatientSheet, type ParsedImportRow } from './patient-import.parser';

type Upload = { buffer: Buffer; size: number; originalname: string; mimetype: string };

const SUMMARY_LIMIT = 20;

@Injectable()
export class PatientImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    private readonly policy: ClinicPolicyService,
    private readonly access: RecordAccessService,
  ) {}

  async template(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Patients');
    sheet.addRow([...PATIENT_IMPORT_COLUMNS]);
    sheet.getRow(1).font = { bold: true };
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async list(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    await this.readClinic(actor, clinicId);
    markAudit(meta, actor, { action: 'PATIENT_IMPORT_LIST', entityType: 'PatientImport', clinicId, read: true });
    const rows = await this.prisma.patientImport.findMany({
      where: { clinicId },
      orderBy: { createdAt: 'desc' },
      take: SUMMARY_LIMIT,
      select: { id: true, fileName: true, accepted: true, rejected: true, createdAt: true },
    });
    return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  }

  async directory(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    await this.readClinic(actor, clinicId);
    markAudit(meta, actor, { action: 'IMPORTED_PATIENTS_VIEW', entityType: 'ImportedPatient', clinicId, read: true });
    const rows = await this.prisma.importedPatient.findMany({
      where: { clinicId },
      orderBy: { createdAt: 'desc' },
      take: MAX_PATIENT_IMPORT_ROWS,
      select: {
        id: true,
        name: true,
        mobile: true,
        gender: true,
        dateOfBirth: true,
        ageYears: true,
        linkedUserId: true,
        createdAt: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      mobile: row.mobile,
      gender: row.gender,
      dateOfBirth: dateString(row.dateOfBirth),
      ageYears: row.ageYears,
      registered: Boolean(row.linkedUserId),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async report(actor: AuthenticatedUser, clinicId: string, importId: string, meta: RequestMeta) {
    await this.readClinic(actor, clinicId);
    const found = await this.prisma.patientImport.findFirst({
      where: { id: importId, clinicId },
      include: { rows: { orderBy: { rowNumber: 'asc' }, include: { importedPatient: { select: { linkedUserId: true } } } } },
    });
    if (!found) throw new NotFoundException({ message: 'That import could not be found', code: 'IMPORT_NOT_FOUND' });
    markAudit(meta, actor, { action: 'PATIENT_IMPORT_VIEW', entityType: 'PatientImport', entityId: importId, clinicId, read: true });
    return presentImport(found);
  }

  async importFile(actor: AuthenticatedUser, clinicId: string, file: Upload | undefined, meta: RequestMeta) {
    const rights = await this.access.accessFor(actor);
    this.access.requireEdit(rights);
    await this.scope.assertCanAccess(actor, clinicId);
    if (actor.role === 'DOCTOR' || actor.role === 'STAFF') await this.policy.assertEnabled(clinicId, 'records');
    if (!file?.buffer?.length) throw new BadRequestException({ message: 'Choose a spreadsheet to import', code: 'IMPORT_FILE_REQUIRED' });
    if (file.size > MAX_PATIENT_IMPORT_BYTES) {
      throw new BadRequestException({ message: 'The spreadsheet is larger than 2 MB', code: 'IMPORT_TOO_LARGE' });
    }

    const matrix = await this.readMatrix(file);
    const parsed = parsePatientSheet(matrix, MAX_PATIENT_IMPORT_ROWS);
    if (parsed.fileErrors.length > 0) {
      throw new BadRequestException({
        message: 'The spreadsheet could not be imported',
        code: parsed.fileErrors[0],
      });
    }

    const mobiles = parsed.rows.map((row) => row.mobile).filter(Boolean);
    const [alreadyImported, accounts] = await Promise.all([
      this.prisma.importedPatient.findMany({ where: { clinicId, mobile: { in: mobiles } }, select: { mobile: true } }),
      this.prisma.user.findMany({ where: { mobile: { in: mobiles } }, select: { mobile: true, role: { select: { name: true } } } }),
    ]);
    const importedMobiles = new Set(alreadyImported.map((row) => row.mobile));
    const accountByMobile = new Map(accounts.map((row) => [row.mobile, row.role.name]));
    const ready = parsed.rows.map((row) => ({ ...row, errors: [...row.errors, ...accountErrors(row, importedMobiles, accountByMobile)] }));

    const accepted = ready.filter((row) => row.errors.length === 0);
    const created = await this.prisma.$transaction(async (tx) => {
      const batch = await tx.patientImport.create({
        data: {
          clinicId,
          createdById: actor.id,
          fileName: safeFileName(file.originalname),
          accepted: accepted.length,
          rejected: ready.length - accepted.length,
        },
      });
      for (const row of ready) {
        const patient = row.errors.length === 0
          ? await tx.importedPatient.create({
              data: {
                clinicId,
                name: row.name,
                mobile: row.mobile,
                email: row.email,
                dateOfBirth: row.dateOfBirth ? new Date(`${row.dateOfBirth}T00:00:00.000Z`) : null,
                ageYears: row.ageYears,
                gender: row.gender as Gender | null,
                addressEncrypted: sealText(row.address),
                createdById: actor.id,
              },
            })
          : null;
        await tx.patientImportRow.create({
          data: {
            importId: batch.id,
            rowNumber: row.rowNumber,
            status: row.errors.length === 0 ? 'ACCEPTED' : 'REJECTED',
            errors: row.errors,
            name: row.name || null,
            mobile: row.mobile || null,
            importedPatientId: patient?.id,
          },
        });
      }
      return tx.patientImport.findUniqueOrThrow({
        where: { id: batch.id },
        include: { rows: { orderBy: { rowNumber: 'asc' }, include: { importedPatient: { select: { linkedUserId: true } } } } },
      });
    });

    markAudit(meta, actor, { action: 'PATIENT_IMPORT', entityType: 'PatientImport', entityId: created.id, clinicId });
    return presentImport(created);
  }

  private async readClinic(actor: AuthenticatedUser, clinicId: string) {
    await this.access.accessFor(actor);
    await this.scope.assertCanAccess(actor, clinicId);
    if (actor.role === 'DOCTOR' || actor.role === 'STAFF') await this.policy.assertEnabled(clinicId, 'records');
  }

  private async readMatrix(file: Upload): Promise<Array<{ rowNumber: number; values: unknown[] }>> {
    const name = file.originalname.toLowerCase();
    const csv = name.endsWith('.csv') || file.mimetype.includes('csv') || file.mimetype.startsWith('text/plain');
    if (csv) return parseCsv(file.buffer.toString('utf8'));
    const workbook = name.endsWith('.xlsx') || file.mimetype.includes('spreadsheet') || file.mimetype.includes('excel');
    if (!workbook) throw new BadRequestException({ message: 'Upload an Excel workbook or a CSV file', code: 'IMPORT_FILE_TYPE' });
    try {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(file.buffer as unknown as ExcelJS.Buffer);
      const sheet = book.worksheets[0];
      if (!sheet) throw new BadRequestException({ message: 'The workbook has no sheet', code: 'IMPORT_EMPTY' });
      const matrix: Array<{ rowNumber: number; values: unknown[] }> = [];
      sheet.eachRow({ includeEmpty: false }, (row) => {
        const values: unknown[] = [];
        row.eachCell({ includeEmpty: true }, (cell, column) => {
          values[column - 1] = cell.value;
        });
        matrix.push({ rowNumber: row.number, values });
      });
      return matrix;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException({ message: 'The workbook could not be read', code: 'IMPORT_UNREADABLE' });
    }
  }
}

function accountErrors(
  row: ParsedImportRow,
  importedMobiles: Set<string>,
  accountByMobile: Map<string | null, string>,
): string[] {
  if (!row.mobile || row.errors.includes('INVALID_MOBILE') || row.errors.includes('DUPLICATE_IN_FILE')) return [];
  if (importedMobiles.has(row.mobile)) return ['ALREADY_IMPORTED'];
  const role = accountByMobile.get(row.mobile);
  if (role === 'PATIENT') return ['ALREADY_REGISTERED'];
  if (role) return ['MOBILE_IN_USE'];
  return [];
}

function presentImport(found: {
  id: string;
  clinicId: string;
  fileName: string;
  accepted: number;
  rejected: number;
  createdAt: Date;
  rows: Array<{
    rowNumber: number;
    status: string;
    errors: string[];
    name: string | null;
    mobile: string | null;
    importedPatient: { linkedUserId: string | null } | null;
  }>;
}) {
  return {
    id: found.id,
    clinicId: found.clinicId,
    fileName: found.fileName,
    accepted: found.accepted,
    rejected: found.rejected,
    createdAt: found.createdAt.toISOString(),
    rows: found.rows.map((row) => ({
      rowNumber: row.rowNumber,
      status: row.status,
      errors: row.errors,
      name: row.name,
      mobile: row.mobile,
      registered: Boolean(row.importedPatient?.linkedUserId),
    })),
  };
}

function safeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop()?.replace(/[^\w.\- ()]+/g, '') ?? 'patients.xlsx';
  return base.slice(0, 200) || 'patients.xlsx';
}
