import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreatePrescriptionTemplateInput, UpdatePrescriptionTemplateInput } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';

function present(row: {
  id: string;
  name: string;
  format: string;
  headerText: string | null;
  footerText: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    format: row.format,
    headerText: row.headerText,
    footerText: row.footerText,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class PrescriptionTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthenticatedUser) {
    this.requireDoctor(actor);
    const rows = await this.prisma.prescriptionTemplate.findMany({
      where: { doctorId: actor.id },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return rows.map(present);
  }

  async create(actor: AuthenticatedUser, dto: CreatePrescriptionTemplateInput, meta: RequestMeta) {
    this.requireDoctor(actor);
    const isDefault = dto.isDefault ?? false;
    const row = await this.prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.prescriptionTemplate.updateMany({
          where: { doctorId: actor.id, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.prescriptionTemplate.create({
        data: {
          doctorId: actor.id,
          name: dto.name.trim(),
          format: dto.format,
          headerText: dto.headerText?.trim() || null,
          footerText: dto.footerText?.trim() || null,
          isDefault,
        },
      });
    });
    meta.hint.action = 'RX_TEMPLATE_CREATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'PrescriptionTemplate';
    meta.hint.entityId = row.id;
    return present(row);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdatePrescriptionTemplateInput, meta: RequestMeta) {
    this.requireDoctor(actor);
    const existing = await this.requireOwn(actor.id, id);
    const row = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault === true) {
        await tx.prescriptionTemplate.updateMany({
          where: { doctorId: actor.id, isDefault: true, NOT: { id } },
          data: { isDefault: false },
        });
      }
      return tx.prescriptionTemplate.update({
        where: { id: existing.id },
        data: {
          name: dto.name?.trim(),
          format: dto.format,
          headerText: dto.headerText === undefined ? undefined : dto.headerText?.trim() || null,
          footerText: dto.footerText === undefined ? undefined : dto.footerText?.trim() || null,
          isDefault: dto.isDefault,
        },
      });
    });
    meta.hint.action = 'RX_TEMPLATE_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'PrescriptionTemplate';
    meta.hint.entityId = row.id;
    return present(row);
  }

  async remove(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    this.requireDoctor(actor);
    const existing = await this.requireOwn(actor.id, id);
    await this.prisma.prescriptionTemplate.delete({ where: { id: existing.id } });
    meta.hint.action = 'RX_TEMPLATE_DELETE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'PrescriptionTemplate';
    meta.hint.entityId = existing.id;
    return { id: existing.id, deleted: true };
  }

  async defaultForDoctor(doctorId: string) {
    return this.prisma.prescriptionTemplate.findFirst({
      where: { doctorId, isDefault: true },
    });
  }

  private requireDoctor(actor: AuthenticatedUser) {
    if (actor.role !== 'DOCTOR') {
      throw new BadRequestException({ message: 'Only a doctor can manage prescription templates', code: 'DOCTOR_ONLY' });
    }
  }

  private async requireOwn(doctorId: string, id: string) {
    const row = await this.prisma.prescriptionTemplate.findFirst({ where: { id, doctorId } });
    if (!row) throw new NotFoundException({ message: 'Template not found', code: 'TEMPLATE_NOT_FOUND' });
    return row;
  }
}
