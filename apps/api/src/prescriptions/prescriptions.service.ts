import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  normalizeIndianMobile,
  type CreatePrescriptionInput,
  type PrescriptionItemInput,
  type PrescriptionLookupInput,
  type UpdatePrescriptionInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { webPublicUrl } from '../config/env';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicalService } from '../records/clinical.service';
import { ageInYears, dateString, markAudit, openText, sealText } from '../records/record-helpers';
import { RecordAccessService } from '../records/record-access.service';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms-provider';
import { ClinicPolicyService } from '../clinics/clinic-policy.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage-provider';
import { buildPrescriptionPdf } from './prescription-pdf';
import { PrescriptionTemplatesService } from './prescription-templates.service';

const prescriptionInclude = {
  clinic: {
    select: {
      id: true,
      name: true,
      address: true,
      specialities: true,
      email: true,
      phone: true,
      sharePrescriptions: true,
    },
  },
  doctor: { select: { id: true, name: true } },
  template: {
    select: { id: true, name: true, format: true, headerText: true, footerText: true },
  },
  record: {
    select: {
      id: true,
      kind: true,
      name: true,
      dateOfBirth: true,
      gender: true,
      accountId: true,
      account: { select: { id: true, name: true, dateOfBirth: true, gender: true, ageYears: true, mobile: true } },
    },
  },
  items: { orderBy: { sortOrder: 'asc' as const } },
} satisfies Prisma.PrescriptionInclude;

type PrescriptionRow = Prisma.PrescriptionGetPayload<{ include: typeof prescriptionInclude }>;

function patientLabel(row: PrescriptionRow) {
  const own = row.record.kind === 'SELF';
  const name = own ? row.record.account.name : row.record.name ?? row.record.account.name;
  const dob = dateString(own ? row.record.account.dateOfBirth : row.record.dateOfBirth);
  const age = ageInYears(dob, own ? row.record.account.ageYears : null);
  const gender = (own ? row.record.account.gender : row.record.gender) ?? null;
  return { name, ageYears: age, gender, mobile: row.record.account.mobile };
}

function present(row: PrescriptionRow, accessNotes: boolean, shared = false) {
  const patient = patientLabel(row);
  return {
    id: row.id,
    clinicId: row.clinicId,
    clinicName: row.clinic.name,
    visitId: row.visitId,
    recordId: row.recordId,
    doctorId: row.doctorId,
    doctorName: row.doctor.name,
    doctorRegistrationNumber: row.doctorRegistrationNumber,
    status: row.status,
    shared,
    patientName: patient.name,
    patientAgeYears: patient.ageYears,
    patientGender: patient.gender,
    notes: accessNotes ? openText(row.notesEncrypted) || null : undefined,
    items: row.items.map((item) => ({
      id: item.id,
      medicineName: item.medicineName,
      potency: item.potency,
      dosage: item.dosage,
      frequency: item.frequency,
      duration: item.duration,
      instructions: item.instructions,
    })),
    issuedAt: row.issuedAt?.toISOString() ?? null,
    smsSentAt: row.smsSentAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    hasPdf: Boolean(row.pdfStorageKey),
    templateId: row.templateId,
    templateName: row.template?.name ?? null,
    templateFormat: row.template?.format ?? null,
  };
}

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clinical: ClinicalService,
    private readonly access: RecordAccessService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    private readonly policy: ClinicPolicyService,
    private readonly templates: PrescriptionTemplatesService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreatePrescriptionInput, meta: RequestMeta) {
    const { visit, access } = await this.clinical.loadVisit(actor, dto.visitId);
    this.access.requireClinicalWrite(access);
    if (visit.doctorId !== actor.id) {
      throw new ForbiddenException({ message: 'Only the consulting doctor can prescribe', code: 'DOCTOR_ONLY' });
    }

    const doctor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { registrationNumber: true, name: true },
    });
    if (dto.issue && !doctor.registrationNumber?.trim()) {
      throw new BadRequestException({
        message: 'Add your registration number on Account before issuing a prescription',
        code: 'REGISTRATION_REQUIRED',
      });
    }

    const created = await this.prisma.prescription.create({
      data: {
        clinicId: visit.clinicId,
        visitId: visit.id,
        recordId: visit.recordId,
        doctorId: actor.id,
        notesEncrypted: sealText(dto.notes),
        status: 'DRAFT',
        items: {
          create: dto.items.map((item, index) => this.itemData(item, index)),
        },
      },
      include: prescriptionInclude,
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_CREATE', entityType: 'Prescription', entityId: created.id, clinicId: visit.clinicId });

    if (dto.issue) return this.issueInternal(actor, created.id, doctor.registrationNumber!.trim(), meta);
    return present(created, true);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdatePrescriptionInput, meta: RequestMeta) {
    const row = await this.loadForDoctor(actor, id);
    if (row.status !== 'DRAFT') {
      throw new ConflictException({ message: 'An issued prescription cannot be edited', code: 'PRESCRIPTION_ISSUED' });
    }
    await this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.prescriptionItem.deleteMany({ where: { prescriptionId: row.id } });
        await tx.prescriptionItem.createMany({
          data: dto.items.map((item, index) => ({ prescriptionId: row.id, ...this.itemData(item, index) })),
        });
      }
      await tx.prescription.update({
        where: { id: row.id },
        data: { notesEncrypted: dto.notes === undefined ? undefined : sealText(dto.notes) },
      });
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_UPDATE', entityType: 'Prescription', entityId: row.id, clinicId: row.clinicId });
    return present(await this.reload(row.id), true);
  }

  async issue(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadForDoctor(actor, id);
    if (row.status === 'ISSUED') return present(row, true);
    const doctor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { registrationNumber: true },
    });
    if (!doctor.registrationNumber?.trim()) {
      throw new BadRequestException({
        message: 'Add your registration number on Account before issuing a prescription',
        code: 'REGISTRATION_REQUIRED',
      });
    }
    return this.issueInternal(actor, id, doctor.registrationNumber.trim(), meta);
  }

  async get(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    const { access } = await this.access.resolve(actor, row.recordId);
    markAudit(meta, actor, { action: 'PRESCRIPTION_VIEW', entityType: 'Prescription', entityId: row.id, clinicId: row.clinicId, read: true });
    return present(row, access.canSeeClinicalText || actor.role === 'PATIENT');
  }

  async listForVisit(actor: AuthenticatedUser, visitId: string, meta: RequestMeta) {
    const { visit, access } = await this.clinical.loadVisit(actor, visitId);
    this.access.requireClinicalText(access);
    const rows = await this.prisma.prescription.findMany({
      where: { visitId: visit.id },
      include: prescriptionInclude,
      orderBy: { createdAt: 'desc' },
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_LIST_VIEW', entityType: 'Visit', entityId: visit.id, clinicId: visit.clinicId, read: true });
    return rows.map((row) => present(row, true));
  }

  async listForRecord(actor: AuthenticatedUser, recordId: string, meta: RequestMeta) {
    const { record, access } = await this.access.resolve(actor, recordId);
    const ownClinicFilter = this.access.clinicWhere(access);
    const rows = await this.prisma.prescription.findMany({
      where: {
        recordId: record.id,
        status: 'ISSUED',
        clinicId: ownClinicFilter,
      },
      include: prescriptionInclude,
      orderBy: { issuedAt: 'desc' },
      take: 100,
    });

    const sharedRows =
      actor.role === 'DOCTOR' || actor.role === 'STAFF'
        ? await this.prisma.prescription.findMany({
            where: {
              recordId: record.id,
              status: 'ISSUED',
              clinic: { sharePrescriptions: true },
              ...(ownClinicFilter ? { NOT: { clinicId: ownClinicFilter } } : {}),
            },
            include: prescriptionInclude,
            orderBy: { issuedAt: 'desc' },
            take: 100,
          })
        : [];

    markAudit(meta, actor, { action: 'PRESCRIPTION_LIST_VIEW', entityType: 'PatientRecord', entityId: record.id, read: true });
    const canSee = access.canSeeClinicalText || actor.role === 'PATIENT';
    return [
      ...rows.map((row) => present(row, canSee, false)),
      ...sharedRows.map((row) => present(row, canSee, true)),
    ];
  }

  async lookupByMobile(actor: AuthenticatedUser, dto: PrescriptionLookupInput, meta: RequestMeta) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException({ message: 'Only an Admin or Super Admin can look up prescriptions', code: 'ROLE_FORBIDDEN' });
    }
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) throw new BadRequestException({ message: 'Enter a valid Indian mobile number', code: 'INVALID_MOBILE' });

    const account = await this.prisma.user.findFirst({
      where: { mobile, role: { name: 'PATIENT' } },
      select: { id: true },
    });
    if (!account) {
      markAudit(meta, actor, { action: 'PRESCRIPTION_LOOKUP', entityType: 'Patient', entityId: null, read: true });
      return [];
    }

    const rows = await this.prisma.prescription.findMany({
      where: {
        status: 'ISSUED',
        record: { accountId: account.id, isActive: true },
      },
      include: prescriptionInclude,
      orderBy: { issuedAt: 'desc' },
      take: 100,
    });
    markAudit(meta, actor, {
      action: 'PRESCRIPTION_LOOKUP',
      entityType: 'Patient',
      entityId: account.id,
      read: true,
    });
    return rows.map((row) => present(row, true, false));
  }

  async download(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.loadVisible(actor, id);
    if (row.status !== 'ISSUED' || !row.pdfStorageKey) {
      throw new ConflictException({ message: 'This prescription has no PDF yet', code: 'PDF_NOT_READY' });
    }
    const signed = await this.storage.createDownloadUrl({
      key: row.pdfStorageKey,
      fileName: `prescription-${row.id}.pdf`,
      contentType: 'application/pdf',
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_DOWNLOAD', entityType: 'Prescription', entityId: row.id, clinicId: row.clinicId, read: true });
    return { url: signed.url, expiresInSeconds: signed.expiresInSeconds, fileName: `prescription-${row.id}.pdf` };
  }

  async sendSms(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    if (actor.role !== 'DOCTOR') {
      throw new ForbiddenException({ message: 'Only the doctor can send the prescription SMS', code: 'DOCTOR_ONLY' });
    }
    const row = await this.loadForDoctor(actor, id);
    if (row.status !== 'ISSUED') {
      throw new ConflictException({ message: 'Issue the prescription before sending it', code: 'PRESCRIPTION_DRAFT' });
    }
    const mobile = row.record.account.mobile;
    if (!mobile) throw new BadRequestException({ message: 'This patient has no mobile number', code: 'NO_MOBILE' });
    if (!(await this.policy.tryConsumeSms(row.clinicId))) {
      throw new BadRequestException({ message: 'This clinic has used its SMS allowance for the month', code: 'SMS_QUOTA' });
    }
    const link = `${webPublicUrl()}/prescriptions/${row.id}`;
    await this.sms.send({
      to: mobile,
      message: `Your prescription from ${row.clinic.name} is ready: ${link}`,
    });
    const updated = await this.prisma.prescription.update({
      where: { id: row.id },
      data: { smsSentAt: new Date() },
      include: prescriptionInclude,
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_SMS', entityType: 'Prescription', entityId: row.id, clinicId: row.clinicId });
    return present(updated, true);
  }

  private async issueInternal(actor: AuthenticatedUser, id: string, registrationNumber: string, meta: RequestMeta) {
    const row = await this.reload(id);
    if (row.items.length === 0) {
      throw new BadRequestException({ message: 'Add at least one medicine', code: 'ITEMS_REQUIRED' });
    }
    const template = await this.templates.defaultForDoctor(actor.id);
    const patient = patientLabel(row);
    const pdf = await buildPrescriptionPdf(
      {
        name: row.clinic.name,
        address: row.clinic.address,
        specialities: row.clinic.specialities,
        email: row.clinic.email,
        phone: row.clinic.phone,
      },
      {
        id: row.id,
        issuedAt: new Date(),
        doctorName: row.doctor.name,
        doctorRegistrationNumber: registrationNumber,
        patientName: patient.name,
        patientAge: patient.ageYears != null ? `Age ${patient.ageYears}` : null,
        patientGender: patient.gender,
        notes: openText(row.notesEncrypted) || null,
        items: row.items,
        format: template?.format ?? 'CLASSIC',
        headerText: template?.headerText ?? null,
        footerText: template?.footerText ?? null,
      },
    );
    const key = `clinics/${row.clinicId}/prescriptions/${row.id}/${randomUUID()}`;
    await this.storage.putObject({ key, contentType: 'application/pdf', body: pdf });
    const updated = await this.prisma.prescription.update({
      where: { id: row.id },
      data: {
        status: 'ISSUED',
        issuedAt: new Date(),
        doctorRegistrationNumber: registrationNumber,
        pdfStorageKey: key,
        templateId: template?.id ?? null,
      },
      include: prescriptionInclude,
    });
    markAudit(meta, actor, { action: 'PRESCRIPTION_ISSUE', entityType: 'Prescription', entityId: row.id, clinicId: row.clinicId });
    return present(updated, true);
  }

  private itemData(item: PrescriptionItemInput, index: number) {
    return {
      sortOrder: index,
      medicineName: item.medicineName,
      potency: item.potency ?? null,
      dosage: item.dosage,
      frequency: item.frequency ?? null,
      duration: item.duration ?? null,
      instructions: item.instructions ?? null,
    };
  }

  private async loadForDoctor(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.prescription.findUnique({ where: { id }, include: prescriptionInclude });
    if (!row || row.doctorId !== actor.id) {
      throw new NotFoundException({ message: 'Prescription not found', code: 'PRESCRIPTION_NOT_FOUND' });
    }
    return row;
  }

  private async loadVisible(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.prescription.findUnique({ where: { id }, include: prescriptionInclude });
    if (!row) throw new NotFoundException({ message: 'Prescription not found', code: 'PRESCRIPTION_NOT_FOUND' });
    const { access } = await this.access.resolve(actor, row.recordId);
    const inOwnScope = this.access.inScope(access, row.clinicId);
    const sharedOk =
      row.status === 'ISSUED' &&
      row.clinic.sharePrescriptions &&
      (actor.role === 'DOCTOR' || actor.role === 'STAFF' || actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN');
    if (!inOwnScope && !sharedOk) {
      throw new NotFoundException({ message: 'Prescription not found', code: 'PRESCRIPTION_NOT_FOUND' });
    }
    if (actor.role === 'PATIENT' && row.status !== 'ISSUED') {
      throw new NotFoundException({ message: 'Prescription not found', code: 'PRESCRIPTION_NOT_FOUND' });
    }
    return row;
  }

  private reload(id: string) {
    return this.prisma.prescription.findUniqueOrThrow({ where: { id }, include: prescriptionInclude });
  }
}
