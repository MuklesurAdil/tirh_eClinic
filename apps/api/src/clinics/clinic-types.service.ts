import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateClinicTypeInput, UpdateClinicTypeInput } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClinicTypesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active types for clinic create forms; Super Admin also sees inactive ones. */
  list(actor: AuthenticatedUser) {
    return this.prisma.clinicType.findMany({
      where: actor.role === 'SUPER_ADMIN' ? undefined : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateClinicTypeInput, meta: RequestMeta) {
    const name = dto.name.trim();
    const existing = await this.prisma.clinicType.findUnique({ where: { name } });
    if (existing) {
      throw new ConflictException({ message: 'A clinic type with this name already exists', code: 'CLINIC_TYPE_EXISTS' });
    }
    const maxOrder = await this.prisma.clinicType.aggregate({ _max: { sortOrder: true } });
    const created = await this.prisma.clinicType.create({
      data: {
        name,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
        isActive: true,
      },
    });
    meta.hint.action = 'CLINIC_TYPE_CREATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'ClinicType';
    meta.hint.entityId = created.id;
    return created;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateClinicTypeInput, meta: RequestMeta) {
    const current = await this.prisma.clinicType.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ message: 'Clinic type not found', code: 'CLINIC_TYPE_NOT_FOUND' });

    if (dto.name && dto.name.trim() !== current.name) {
      const clash = await this.prisma.clinicType.findUnique({ where: { name: dto.name.trim() } });
      if (clash) {
        throw new ConflictException({ message: 'A clinic type with this name already exists', code: 'CLINIC_TYPE_EXISTS' });
      }
    }

    const updated = await this.prisma.clinicType.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        isActive: dto.isActive,
        sortOrder: dto.sortOrder,
      },
    });
    meta.hint.action = 'CLINIC_TYPE_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'ClinicType';
    meta.hint.entityId = updated.id;
    return updated;
  }

  async requireActive(id: string) {
    const type = await this.prisma.clinicType.findUnique({ where: { id } });
    if (!type || !type.isActive) {
      throw new NotFoundException({ message: 'Choose an active clinic type', code: 'CLINIC_TYPE_INVALID' });
    }
    return type;
  }
}
