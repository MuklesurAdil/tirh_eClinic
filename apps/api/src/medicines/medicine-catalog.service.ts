import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  MAX_MEDICINE_IMPORT_BYTES,
  type ListMedicinesQuery,
  type UpdateMedicineInput,
  type UpsertMedicineInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { medicineTemplateBuffer, parseMedicineWorkbook } from './medicine-import';

function presentMedicine<T extends {
  id: string;
  name: string;
  potency: string;
  dosage: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}>(row: T) {
  return {
    id: row.id,
    name: row.name,
    potency: row.potency || null,
    dosage: row.dosage,
    notes: row.notes,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeMedicine(dto: UpsertMedicineInput | UpdateMedicineInput) {
  return {
    name: dto.name?.trim(),
    potency: dto.potency?.trim() ?? '',
    dosage: dto.dosage === undefined ? undefined : dto.dosage?.trim() || null,
    notes: dto.notes === undefined ? undefined : dto.notes?.trim() || null,
    isActive: dto.isActive,
  };
}

@Injectable()
export class MedicineCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  template() {
    return medicineTemplateBuffer();
  }

  async listTypeMedicines(actor: AuthenticatedUser, clinicTypeId: string, query: ListMedicinesQuery) {
    this.requireSuperAdmin(actor);
    await this.requireClinicType(clinicTypeId);
    const q = query.q?.trim();
    const rows = await this.prisma.typeMedicine.findMany({
      where: {
        clinicTypeId,
        ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ name: 'asc' }, { potency: 'asc' }],
    });
    return rows.map(presentMedicine);
  }

  async createTypeMedicine(actor: AuthenticatedUser, clinicTypeId: string, dto: UpsertMedicineInput, meta: RequestMeta) {
    this.requireSuperAdmin(actor);
    await this.requireClinicType(clinicTypeId);
    const data = normalizeMedicine(dto);
    try {
      const created = await this.prisma.typeMedicine.create({
        data: {
          clinicTypeId,
          name: data.name!,
          potency: data.potency ?? '',
          dosage: data.dosage ?? null,
          notes: data.notes ?? null,
          isActive: data.isActive ?? true,
        },
      });
      meta.hint.action = 'TYPE_MEDICINE_CREATE';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'TypeMedicine';
      meta.hint.entityId = created.id;
      return presentMedicine(created);
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async updateTypeMedicine(actor: AuthenticatedUser, id: string, dto: UpdateMedicineInput, meta: RequestMeta) {
    this.requireSuperAdmin(actor);
    const current = await this.prisma.typeMedicine.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ message: 'Medicine not found', code: 'MEDICINE_NOT_FOUND' });
    const data = normalizeMedicine(dto);
    try {
      const updated = await this.prisma.typeMedicine.update({
        where: { id },
        data: {
          name: data.name,
          potency: data.potency === undefined ? undefined : data.potency,
          dosage: data.dosage,
          notes: data.notes,
          isActive: data.isActive,
        },
      });
      meta.hint.action = 'TYPE_MEDICINE_UPDATE';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'TypeMedicine';
      meta.hint.entityId = updated.id;
      return presentMedicine(updated);
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async deleteTypeMedicine(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    this.requireSuperAdmin(actor);
    const current = await this.prisma.typeMedicine.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ message: 'Medicine not found', code: 'MEDICINE_NOT_FOUND' });
    await this.prisma.typeMedicine.delete({ where: { id } });
    meta.hint.action = 'TYPE_MEDICINE_DELETE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'TypeMedicine';
    meta.hint.entityId = id;
    return { id, deleted: true };
  }

  async pushTypeMedicines(
    actor: AuthenticatedUser,
    clinicTypeId: string,
    meta: RequestMeta,
    clinicId?: string,
  ) {
    this.requireSuperAdmin(actor);
    await this.requireClinicType(clinicTypeId);
    const medicines = await this.prisma.typeMedicine.findMany({ where: { clinicTypeId, isActive: true } });

    let clinics: Array<{ id: string; name: string }>;
    if (clinicId) {
      const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true, name: true, clinicTypeId: true, isActive: true } });
      if (!clinic || !clinic.isActive) {
        throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
      }
      if (clinic.clinicTypeId !== clinicTypeId) {
        throw new BadRequestException({
          message: 'That clinic is not of the selected eClinic type',
          code: 'CLINIC_TYPE_MISMATCH',
        });
      }
      clinics = [{ id: clinic.id, name: clinic.name }];
    } else {
      clinics = await this.prisma.clinic.findMany({
        where: { clinicTypeId, isActive: true },
        select: { id: true, name: true },
      });
    }

    let created = 0;
    let updated = 0;
    for (const clinic of clinics) {
      for (const medicine of medicines) {
        const existing = await this.prisma.clinicMedicine.findUnique({
          where: {
            clinicId_name_potency: {
              clinicId: clinic.id,
              name: medicine.name,
              potency: medicine.potency,
            },
          },
        });
        if (existing) {
          await this.prisma.clinicMedicine.update({
            where: { id: existing.id },
            data: {
              name: medicine.name,
              dosage: medicine.dosage,
              notes: medicine.notes,
              isActive: true,
              sourceTypeMedicineId: medicine.id,
            },
          });
          updated += 1;
        } else {
          await this.prisma.clinicMedicine.create({
            data: {
              clinicId: clinic.id,
              name: medicine.name,
              potency: medicine.potency,
              dosage: medicine.dosage,
              notes: medicine.notes,
              sourceTypeMedicineId: medicine.id,
              isActive: true,
            },
          });
          created += 1;
        }
      }
    }

    meta.hint.action = clinicId ? 'TYPE_MEDICINE_PUSH_CLINIC' : 'TYPE_MEDICINE_PUSH';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'ClinicType';
    meta.hint.entityId = clinicTypeId;
    if (clinicId) meta.hint.clinicId = clinicId;
    return {
      clinicTypeId,
      clinics: clinics.length,
      clinicNames: clinics.map((clinic) => clinic.name),
      medicines: medicines.length,
      created,
      updated,
    };
  }

  async importTypeMedicines(actor: AuthenticatedUser, clinicTypeId: string, file: Upload | undefined, meta: RequestMeta) {
    this.requireSuperAdmin(actor);
    await this.requireClinicType(clinicTypeId);
    const rows = await this.parseUpload(file);
    let accepted = 0;
    let rejected = 0;
    const failures: Array<{ rowNumber: number; errors: string[] }> = [];

    for (const row of rows) {
      if (row.errors.length > 0) {
        rejected += 1;
        failures.push({ rowNumber: row.rowNumber, errors: row.errors });
        continue;
      }
      try {
        await this.prisma.typeMedicine.upsert({
          where: {
            clinicTypeId_name_potency: {
              clinicTypeId,
              name: row.name,
              potency: row.potency,
            },
          },
          update: { dosage: row.dosage, notes: row.notes, isActive: true },
          create: {
            clinicTypeId,
            name: row.name,
            potency: row.potency,
            dosage: row.dosage,
            notes: row.notes,
            isActive: true,
          },
        });
        accepted += 1;
      } catch {
        rejected += 1;
        failures.push({ rowNumber: row.rowNumber, errors: ['IMPORT_FAILED'] });
      }
    }

    meta.hint.action = 'TYPE_MEDICINE_IMPORT';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'ClinicType';
    meta.hint.entityId = clinicTypeId;
    return { accepted, rejected, failures: failures.slice(0, 50) };
  }

  async listClinicMedicines(actor: AuthenticatedUser, clinicId: string, query: ListMedicinesQuery) {
    await this.assertCanManageClinicMedicines(actor, clinicId);
    const q = query.q?.trim();
    const rows = await this.prisma.clinicMedicine.findMany({
      where: {
        clinicId,
        ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ name: 'asc' }, { potency: 'asc' }],
    });
    return rows.map((row) => ({
      ...presentMedicine(row),
      sourceTypeMedicineId: row.sourceTypeMedicineId,
    }));
  }

  async createClinicMedicine(actor: AuthenticatedUser, clinicId: string, dto: UpsertMedicineInput, meta: RequestMeta) {
    await this.assertCanManageClinicMedicines(actor, clinicId);
    const data = normalizeMedicine(dto);
    try {
      const created = await this.prisma.clinicMedicine.create({
        data: {
          clinicId,
          name: data.name!,
          potency: data.potency ?? '',
          dosage: data.dosage ?? null,
          notes: data.notes ?? null,
          isActive: data.isActive ?? true,
        },
      });
      meta.hint.action = 'CLINIC_MEDICINE_CREATE';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'ClinicMedicine';
      meta.hint.entityId = created.id;
      meta.hint.clinicId = clinicId;
      return presentMedicine(created);
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async updateClinicMedicine(actor: AuthenticatedUser, id: string, dto: UpdateMedicineInput, meta: RequestMeta) {
    const current = await this.prisma.clinicMedicine.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ message: 'Medicine not found', code: 'MEDICINE_NOT_FOUND' });
    await this.assertCanManageClinicMedicines(actor, current.clinicId);
    const data = normalizeMedicine(dto);
    try {
      const updated = await this.prisma.clinicMedicine.update({
        where: { id },
        data: {
          name: data.name,
          potency: data.potency === undefined ? undefined : data.potency,
          dosage: data.dosage,
          notes: data.notes,
          isActive: data.isActive,
        },
      });
      meta.hint.action = 'CLINIC_MEDICINE_UPDATE';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'ClinicMedicine';
      meta.hint.entityId = updated.id;
      meta.hint.clinicId = updated.clinicId;
      return presentMedicine(updated);
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async deleteClinicMedicine(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const current = await this.prisma.clinicMedicine.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ message: 'Medicine not found', code: 'MEDICINE_NOT_FOUND' });
    await this.assertCanManageClinicMedicines(actor, current.clinicId);
    await this.prisma.clinicMedicine.delete({ where: { id } });
    meta.hint.action = 'CLINIC_MEDICINE_DELETE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'ClinicMedicine';
    meta.hint.entityId = id;
    meta.hint.clinicId = current.clinicId;
    return { id, deleted: true };
  }

  async importClinicMedicines(actor: AuthenticatedUser, clinicId: string, file: Upload | undefined, meta: RequestMeta) {
    await this.assertCanManageClinicMedicines(actor, clinicId);
    const rows = await this.parseUpload(file);
    let accepted = 0;
    let rejected = 0;
    const failures: Array<{ rowNumber: number; errors: string[] }> = [];

    for (const row of rows) {
      if (row.errors.length > 0) {
        rejected += 1;
        failures.push({ rowNumber: row.rowNumber, errors: row.errors });
        continue;
      }
      try {
        await this.prisma.clinicMedicine.upsert({
          where: {
            clinicId_name_potency: {
              clinicId,
              name: row.name,
              potency: row.potency,
            },
          },
          update: { dosage: row.dosage, notes: row.notes, isActive: true },
          create: {
            clinicId,
            name: row.name,
            potency: row.potency,
            dosage: row.dosage,
            notes: row.notes,
            isActive: true,
          },
        });
        accepted += 1;
      } catch {
        rejected += 1;
        failures.push({ rowNumber: row.rowNumber, errors: ['IMPORT_FAILED'] });
      }
    }

    meta.hint.action = 'CLINIC_MEDICINE_IMPORT';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinicId;
    meta.hint.clinicId = clinicId;
    return { accepted, rejected, failures: failures.slice(0, 50) };
  }

  private async parseUpload(file: Upload | undefined) {
    if (!file?.buffer?.length) {
      throw new BadRequestException({ message: 'Choose a spreadsheet to import', code: 'IMPORT_FILE_REQUIRED' });
    }
    if (file.size > MAX_MEDICINE_IMPORT_BYTES) {
      throw new BadRequestException({ message: 'The spreadsheet is larger than 2 MB', code: 'IMPORT_TOO_LARGE' });
    }
    const parsed = await parseMedicineWorkbook(file.buffer);
    if (parsed.fileErrors.length > 0) {
      throw new BadRequestException({ message: 'The spreadsheet could not be imported', code: parsed.fileErrors[0] });
    }
    return parsed.rows;
  }

  private async assertCanManageClinicMedicines(actor: AuthenticatedUser, clinicId: string) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') return clinic;
    if (actor.role === 'DOCTOR' && clinic.ownerId === actor.id) return clinic;
    if (actor.role === 'STAFF' && actor.isClinicManager && clinic.managerId === actor.id) return clinic;
    throw new ForbiddenException({
      message: 'Only the clinic doctor or manager can manage medicines',
      code: 'ROLE_FORBIDDEN',
    });
  }

  private requireSuperAdmin(actor: AuthenticatedUser) {
    if (actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException({ message: 'Only Super Admin can manage type medicines', code: 'ROLE_FORBIDDEN' });
    }
  }

  private async requireClinicType(id: string) {
    const type = await this.prisma.clinicType.findUnique({ where: { id } });
    if (!type) throw new NotFoundException({ message: 'Clinic type not found', code: 'CLINIC_TYPE_NOT_FOUND' });
    return type;
  }

  private rethrowUnique(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException({ message: 'That medicine already exists in this list', code: 'MEDICINE_EXISTS' });
    }
    throw error;
  }
}

type Upload = { buffer: Buffer; size: number; originalname: string; mimetype: string };
