import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { normalizeIndianMobile, type CreateAccountRequestInput, type CreateClinicInput, type UpdateClinicInput } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { generateTemporaryPassword, hashPassword } from '../common/crypto';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { blankToNull, toPublicUser, userAccessInclude } from '../users/user.mapper';
import { ClinicScopeService } from './clinic-scope.service';
import { ClinicTypesService } from './clinic-types.service';

const clinicListInclude = {
  clinicType: { select: { id: true, name: true, isActive: true } },
  owner: { select: { id: true, name: true, email: true } },
  manager: { select: { id: true, name: true, email: true, mobile: true } },
} as const;

@Injectable()
export class ClinicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
    private readonly clinicTypes: ClinicTypesService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateClinicInput, meta: RequestMeta) {
    const managerEmail = dto.managerEmail.trim().toLowerCase();
    const managerMobile = this.requireMobile(dto.managerMobile);
    const phone = this.requireMobile(dto.phone);
    await this.assertUniqueContact(managerEmail, managerMobile);
    await this.clinicTypes.requireActive(dto.clinicTypeId);

    const staffRole = await this.prisma.role.findUniqueOrThrow({ where: { name: 'STAFF' } });
    const temporaryPassword = generateTemporaryPassword();

    const result = await this.prisma.$transaction(async (tx) => {
      const manager = await tx.user.create({
        data: {
          roleId: staffRole.id,
          name: dto.managerName.trim(),
          email: managerEmail,
          mobile: managerMobile,
          passwordHash: await hashPassword(temporaryPassword),
          mustChangePassword: true,
          approvalStatus: 'APPROVED',
          isClinicManager: true,
          createdById: actor.id,
        },
      });

      const clinic = await tx.clinic.create({
        data: {
          name: dto.name.trim(),
          clinicTypeId: dto.clinicTypeId,
          address: dto.address.trim(),
          email: dto.email.trim().toLowerCase(),
          phone,
          managerId: manager.id,
          createdById: actor.id,
          members: { create: { userId: manager.id } },
        },
        include: clinicListInclude,
      });

      return { clinic, manager };
    });

    meta.hint.action = 'CLINIC_CREATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = result.clinic.id;
    meta.hint.clinicId = result.clinic.id;

    return {
      clinic: result.clinic,
      manager: toPublicUser(
        await this.prisma.user.findUniqueOrThrow({ where: { id: result.manager.id }, include: userAccessInclude }),
      ),
      temporaryPassword,
    };
  }

  list(actor: AuthenticatedUser) {
    return this.prisma.clinic.findMany({
      where: this.scope.whereFor(actor),
      orderBy: { name: 'asc' },
      include: clinicListInclude,
    });
  }

  get(actor: AuthenticatedUser, clinicId: string) {
    return this.scope.assertCanAccess(actor, clinicId).then(async () => {
      return this.prisma.clinic.findUniqueOrThrow({
        where: { id: clinicId },
        include: clinicListInclude,
      });
    });
  }

  async update(actor: AuthenticatedUser, clinicId: string, dto: UpdateClinicInput, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    if (dto.ownerId) await this.requireDoctor(dto.ownerId);
    const clinic = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: {
        name: dto.name?.trim(),
        ownerId: dto.ownerId === undefined ? undefined : dto.ownerId,
        isActive: dto.isActive,
      },
      include: clinicListInclude,
    });
    meta.hint.action = 'CLINIC_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinic.id;
    meta.hint.clinicId = clinic.id;
    return clinic;
  }

  /** Hard-deletes a clinic and clinic-scoped rows. Keeps doctors and patients; removes clinic-only staff/manager. */
  async remove(actor: AuthenticatedUser, clinicId: string, meta: RequestMeta) {
    await this.scope.assertCanAccess(actor, clinicId);
    const clinic = await this.prisma.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      include: { members: { select: { userId: true } } },
    });

    meta.hint.action = 'CLINIC_DELETE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'Clinic';
    meta.hint.entityId = clinic.id;
    meta.hint.clinicId = clinic.id;

    const memberIds = clinic.members.map((member) => member.userId);
    const managerId = clinic.managerId;

    // Clinics with a full medicine catalogue (or other clinical history) can exceed Prisma's
    // default 5s interactive-transaction timeout and fail mid-delete.
    await this.prisma.$transaction(
      async (tx) => {
        await tx.consultationMessage.deleteMany({ where: { clinicId } });
        await tx.attachment.updateMany({ where: { clinicId }, data: { consultationId: null } });
        await tx.payment.deleteMany({ where: { clinicId } });
        await tx.invoice.deleteMany({ where: { clinicId } });
        await tx.prescription.deleteMany({ where: { clinicId } });
        await tx.consultation.deleteMany({ where: { clinicId } });
        await tx.caseFormSubmission.deleteMany({ where: { clinicId } });
        await tx.caseFormTemplateVersion.deleteMany({ where: { template: { clinicId } } });
        await tx.caseFormTemplate.deleteMany({ where: { clinicId } });
        await tx.attachment.deleteMany({ where: { clinicId } });
        await tx.vital.deleteMany({ where: { clinicId } });
        await tx.allergy.deleteMany({ where: { clinicId } });
        await tx.visit.deleteMany({ where: { clinicId } });
        await tx.appointment.deleteMany({ where: { clinicId } });
        await tx.queueToken.deleteMany({ where: { clinicId } });
        await tx.doctorAvailability.deleteMany({ where: { clinicId } });
        await tx.patientImportRow.deleteMany({ where: { import: { clinicId } } });
        await tx.patientImport.deleteMany({ where: { clinicId } });
        await tx.importedPatient.deleteMany({ where: { clinicId } });
        await tx.clinicMedicine.deleteMany({ where: { clinicId } });

        await tx.clinic.update({
          where: { id: clinicId },
          data: { managerId: null, ownerId: null },
        });
        await tx.clinicMember.deleteMany({ where: { clinicId } });
        await tx.clinic.delete({ where: { id: clinicId } });

        // Do not hard-delete staff/manager users: audit_logs.actorId uses ON DELETE SET NULL,
        // and the append-only trigger blocks that update. Deactivate and revoke sessions instead.
        const cleanupIds = [...new Set([...memberIds, ...(managerId ? [managerId] : [])])];
        for (const userId of cleanupIds) {
          const remaining = await tx.clinicMember.count({ where: { userId } });
          if (remaining > 0) continue;
          const user = await tx.user.findUnique({
            where: { id: userId },
            include: { role: true, ownedClinics: { select: { id: true } } },
          });
          if (!user) continue;
          if (user.role.name === 'DOCTOR' || user.ownedClinics.length > 0) continue;
          if (user.role.name !== 'STAFF') continue;
          await tx.session.deleteMany({ where: { userId } });
          await tx.userPermission.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await tx.user.update({
            where: { id: userId },
            data: { isActive: false, isClinicManager: false },
          });
        }
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
  }

  async requestAccount(actor: AuthenticatedUser, clinicId: string, dto: CreateAccountRequestInput, meta: RequestMeta) {
    const clinic = await this.scope.assertCanAccess(actor, clinicId);
    await this.assertCanRequestAccounts(actor, clinic);

    if (dto.role === 'DOCTOR') {
      if (clinic.ownerId) {
        throw new ConflictException({
          message: 'This clinic already has a doctor',
          code: 'DOCTOR_ALREADY_ASSIGNED',
        });
      }
      const pendingDoctor = await this.prisma.user.findFirst({
        where: {
          role: { name: 'DOCTOR' },
          approvalStatus: 'PENDING',
          memberships: { some: { clinicId } },
        },
      });
      if (pendingDoctor) {
        throw new ConflictException({
          message: 'A doctor request is already waiting for approval',
          code: 'DOCTOR_REQUEST_PENDING',
        });
      }
    }

    const email = blankToNull(dto.email)?.toLowerCase() ?? null;
    const mobile = dto.mobile?.trim() ? this.requireMobile(dto.mobile) : null;
    await this.assertUniqueContact(email, mobile);

    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: dto.role } });
    // Unusable hash so the pending account cannot sign in even if guessed.
    const passwordHash = await hashPassword(generateTemporaryPassword() + '-pending');

    const user = await this.prisma.user.create({
      data: {
        roleId: role.id,
        name: dto.name.trim(),
        email,
        mobile,
        passwordHash,
        mustChangePassword: true,
        approvalStatus: 'PENDING',
        isClinicManager: false,
        createdById: actor.id,
        memberships: { create: { clinicId } },
      },
      include: userAccessInclude,
    });

    meta.hint.action = 'ACCOUNT_REQUEST';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.clinicId = clinicId;
    return { user: toPublicUser(user) };
  }

  async listAccountRequests(actor: AuthenticatedUser, clinicId: string) {
    await this.scope.assertCanAccess(actor, clinicId);
    const users = await this.prisma.user.findMany({
      where: {
        approvalStatus: { in: ['PENDING', 'REJECTED'] },
        memberships: { some: { clinicId } },
        role: { name: { in: ['DOCTOR', 'STAFF'] } },
      },
      include: userAccessInclude,
      orderBy: { createdAt: 'desc' },
    });
    return users.map(toPublicUser);
  }

  private async assertCanRequestAccounts(
    actor: AuthenticatedUser,
    clinic: { id: string; managerId: string | null },
  ) {
    if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') return;
    if (actor.role === 'STAFF' && actor.isClinicManager && clinic.managerId === actor.id) return;
    throw new ForbiddenException({
      message: 'Only the clinic manager can request accounts for this clinic',
      code: 'ROLE_FORBIDDEN',
    });
  }

  private async requireDoctor(ownerId: string) {
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId }, include: { role: true } });
    if (!owner || owner.role.name !== 'DOCTOR' || !owner.isActive || owner.approvalStatus !== 'APPROVED') {
      throw new BadRequestException({ message: 'Choose an active doctor as the clinic owner', code: 'OWNER_MUST_BE_DOCTOR' });
    }
    return owner;
  }

  private async assertUniqueContact(email: string | null, mobile: string | null) {
    if (email) {
      const existing = await this.prisma.user.findUnique({ where: { email } });
      if (existing) throw new ConflictException({ message: 'That email is already in use', code: 'EMAIL_TAKEN' });
    }
    if (mobile) {
      const existing = await this.prisma.user.findUnique({ where: { mobile } });
      if (existing) throw new ConflictException({ message: 'That mobile number is already in use', code: 'MOBILE_TAKEN' });
    }
  }

  private requireMobile(input: string) {
    const mobile = normalizeIndianMobile(input);
    if (!mobile) throw new BadRequestException({ message: 'Enter a valid Indian mobile number', code: 'INVALID_MOBILE' });
    return mobile;
  }
}
