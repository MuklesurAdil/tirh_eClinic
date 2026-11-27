import { BadRequestException, Injectable } from '@nestjs/common';
import type { CreateClinicInput, UpdateClinicInput } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicScopeService } from './clinic-scope.service';

@Injectable()
export class ClinicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateClinicInput, meta: RequestMeta) {
    const owner = await this.requireDoctor(dto.ownerId);
    const clinic = await this.prisma.clinic.create({
      data: { name: dto.name.trim(), ownerId: owner.id, createdById: actor.id },
    });
    meta.hint.action = 'CLINIC_CREATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinic.id;
    meta.hint.clinicId = clinic.id;
    return clinic;
  }

  list(actor: AuthenticatedUser) {
    return this.prisma.clinic.findMany({
      where: this.scope.whereFor(actor),
      orderBy: { name: 'asc' },
      include: { owner: { select: { id: true, name: true, email: true } } },
    });
  }

  get(actor: AuthenticatedUser, clinicId: string) {
    return this.scope.assertCanAccess(actor, clinicId);
  }

  async update(actor: AuthenticatedUser, clinicId: string, dto: UpdateClinicInput, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    if (dto.ownerId) await this.requireDoctor(dto.ownerId);
    const clinic = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: {
        name: dto.name?.trim(),
        ownerId: dto.ownerId,
        isActive: dto.isActive,
      },
    });
    meta.hint.action = 'CLINIC_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinic.id;
    meta.hint.clinicId = clinic.id;
    return clinic;
  }

  private async requireDoctor(ownerId: string) {
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId }, include: { role: true } });
    if (!owner || owner.role.name !== 'DOCTOR' || !owner.isActive) {
      throw new BadRequestException({ message: 'Choose an active doctor as the clinic owner', code: 'OWNER_MUST_BE_DOCTOR' });
    }
    return owner;
  }
}
