import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountCreationCode,
  PERMISSIONS,
  STAFF_DELEGABLE_PERMISSIONS,
  decideAccountCreation,
  normalizeIndianMobile,
  type CreateUserInput,
  type DoctorProfileInput,
  type RoleName,
  type StaffDelegablePermission,
  type UpdateUserInput,
} from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { decryptString, generateTemporaryPassword, hashPassword } from '../common/crypto';
import type { RequestMeta } from '../common/request-meta';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { blankToNull, toPublicUser, userAccessInclude, type UserWithAccess } from './user.mapper';

const creationMessages: Record<string, string> = {
  [AccountCreationCode.SUPER_ADMIN_SEED_ONLY]: 'Super Admin accounts cannot be created through the API',
  [AccountCreationCode.PATIENT_SELF_REGISTER_ONLY]: 'Patients can only self-register',
  [AccountCreationCode.ADMIN_CREATE_FORBIDDEN]: 'Only a Super Admin can create an Admin',
  [AccountCreationCode.DOCTOR_CREATE_FORBIDDEN]: 'Only a Super Admin or Admin can create a Doctor',
  [AccountCreationCode.STAFF_PERMISSION_REQUIRED]: 'You do not have permission to create staff',
  [AccountCreationCode.ROLE_FORBIDDEN]: 'You cannot create this user',
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clinicScope: ClinicScopeService,
  ) {}

  async me(actor: AuthenticatedUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, include: userAccessInclude });
    return {
      ...toPublicUser(user),
      gender: user.gender,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      ageYears: user.ageYears,
      address: user.addressEncrypted ? decryptString(user.addressEncrypted) : null,
      clinics: user.ownedClinics.length
        ? user.ownedClinics
        : await this.clinicsForMemberships(user),
    };
  }

  /** Doctors set their own registration number, which is snapshotted onto prescriptions. */
  async updateMyProfile(actor: AuthenticatedUser, dto: DoctorProfileInput, meta: RequestMeta) {
    if (actor.role !== 'DOCTOR') {
      throw new ForbiddenException({ message: 'Only a doctor can update this profile', code: 'ROLE_FORBIDDEN' });
    }
    await this.prisma.user.update({
      where: { id: actor.id },
      data: { registrationNumber: dto.registrationNumber === undefined ? undefined : blankToNull(dto.registrationNumber) },
    });
    meta.hint.action = 'DOCTOR_PROFILE_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = actor.id;
    return this.me(actor);
  }

  async list(actor: AuthenticatedUser) {
    if (actor.role === 'PATIENT') {
      throw new ForbiddenException({ message: 'You cannot manage users', code: 'ROLE_FORBIDDEN' });
    }
    if (actor.role === 'STAFF' && !actor.isClinicManager) {
      throw new ForbiddenException({ message: 'You cannot manage users', code: 'ROLE_FORBIDDEN' });
    }
    if (actor.role === 'DOCTOR' && !actor.permissions.includes(PERMISSIONS.CAN_CREATE_STAFF)) {
      throw new ForbiddenException({ message: 'You do not have permission to manage staff', code: 'STAFF_PERMISSION_REQUIRED' });
    }
    const users = await this.prisma.user.findMany({
      where: this.listWhere(actor),
      include: userAccessInclude,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return users.map(toPublicUser);
  }

  async listPending(actor: AuthenticatedUser) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException({ message: 'Only an Admin or Super Admin can review account requests', code: 'ROLE_FORBIDDEN' });
    }
    const users = await this.prisma.user.findMany({
      where: {
        approvalStatus: 'PENDING',
        role: { name: { in: ['DOCTOR', 'STAFF'] } },
      },
      include: userAccessInclude,
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return users.map(toPublicUser);
  }

  async decideApproval(
    actor: AuthenticatedUser,
    userId: string,
    decision: 'APPROVE' | 'REJECT',
    meta: RequestMeta,
  ) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException({ message: 'Only an Admin or Super Admin can review account requests', code: 'ROLE_FORBIDDEN' });
    }
    const target = await this.findUser(userId);
    if (target.approvalStatus !== 'PENDING') {
      throw new BadRequestException({ message: 'This account is not waiting for approval', code: 'NOT_PENDING' });
    }
    if (target.role.name !== 'DOCTOR' && target.role.name !== 'STAFF') {
      throw new BadRequestException({ message: 'Only doctor and staff requests can be approved', code: 'ROLE_FORBIDDEN' });
    }

    const clinicId = target.memberships[0]?.clinicId ?? null;

    if (decision === 'REJECT') {
      const user = await this.prisma.user.update({
        where: { id: target.id },
        data: { approvalStatus: 'REJECTED', isActive: false },
        include: userAccessInclude,
      });
      meta.hint.action = 'ACCOUNT_REJECT';
      meta.hint.actorId = actor.id;
      meta.hint.entityType = 'User';
      meta.hint.entityId = user.id;
      meta.hint.clinicId = clinicId;
      return { user: toPublicUser(user) };
    }

    if (target.role.name === 'DOCTOR') {
      if (!clinicId) {
        throw new BadRequestException({ message: 'This doctor request has no clinic', code: 'CLINIC_REQUIRED' });
      }
      const clinic = await this.prisma.clinic.findUniqueOrThrow({ where: { id: clinicId } });
      if (clinic.ownerId && clinic.ownerId !== target.id) {
        throw new ConflictException({
          message: 'This clinic already has a doctor',
          code: 'DOCTOR_ALREADY_ASSIGNED',
        });
      }
    }

    const temporaryPassword = generateTemporaryPassword();
    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: target.id },
        data: {
          approvalStatus: 'APPROVED',
          isActive: true,
          mustChangePassword: true,
          passwordHash: await hashPassword(temporaryPassword),
        },
        include: userAccessInclude,
      });
      if (target.role.name === 'DOCTOR' && clinicId) {
        await tx.clinic.update({
          where: { id: clinicId },
          data: { ownerId: target.id },
        });
      }
      return updated;
    });

    meta.hint.action = 'ACCOUNT_APPROVE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.clinicId = clinicId;
    return { user: toPublicUser(user), temporaryPassword };
  }

  async get(actor: AuthenticatedUser, userId: string) {
    const target = await this.findUser(userId);
    await this.assertCanManage(actor, target, false);
    return toPublicUser(target);
  }

  async create(actor: AuthenticatedUser, dto: CreateUserInput, meta: RequestMeta) {
    const decision = decideAccountCreation(actor.role, dto.role, actor.permissions);
    if (!decision.allowed) {
      throw new ForbiddenException({ message: creationMessages[decision.code], code: decision.code });
    }
    const email = blankToNull(dto.email)?.toLowerCase() ?? null;
    const mobile = dto.mobile?.trim() ? this.requireMobile(dto.mobile) : null;
    const clinic = dto.role === 'STAFF' ? await this.clinicScope.assertCanAccess(actor, dto.clinicId!.trim()) : null;
    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: dto.role } });
    const temporaryPassword = generateTemporaryPassword();
    const user = await this.prisma.user.create({
      data: {
        roleId: role.id,
        name: dto.name.trim(),
        email,
        mobile,
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: true,
        createdById: actor.id,
        memberships: clinic ? { create: { clinicId: clinic.id } } : undefined,
      },
      include: userAccessInclude,
    });
    meta.hint.action = 'USER_CREATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.clinicId = clinic?.id ?? null;
    return { user: toPublicUser(user), temporaryPassword };
  }

  async update(actor: AuthenticatedUser, userId: string, dto: UpdateUserInput, meta: RequestMeta) {
    const target = await this.findUser(userId);
    await this.assertCanManage(actor, target, true);
    const email = dto.email === undefined ? undefined : blankToNull(dto.email)?.toLowerCase() ?? null;
    const mobile = dto.mobile === undefined ? undefined : dto.mobile ? this.requireMobile(dto.mobile) : null;
    if (dto.clinicId && target.role.name !== 'STAFF') {
      throw new BadRequestException({ message: 'Only staff can be assigned to a clinic', code: 'CLINIC_NOT_APPLICABLE' });
    }
    if (dto.clinicId) await this.clinicScope.assertCanAccess(actor, dto.clinicId);
    const user = await this.prisma.$transaction(async (tx) => {
      if (dto.clinicId && target.role.name === 'STAFF') {
        await tx.clinicMember.upsert({
          where: { userId: target.id },
          update: { clinicId: dto.clinicId },
          create: { userId: target.id, clinicId: dto.clinicId },
        });
      }
      return tx.user.update({
        where: { id: target.id },
        data: {
          name: dto.name?.trim(),
          email,
          mobile,
        },
        include: userAccessInclude,
      });
    });
    meta.hint.action = 'USER_UPDATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.clinicId = dto.clinicId ?? target.memberships[0]?.clinicId ?? null;
    return toPublicUser(user);
  }

  async setActive(actor: AuthenticatedUser, userId: string, isActive: boolean, meta: RequestMeta) {
    if (actor.id === userId) {
      throw new ForbiddenException({ message: 'You cannot change your own active status', code: 'SELF_STATUS_FORBIDDEN' });
    }
    const target = await this.findUser(userId);
    await this.assertCanManage(actor, target, true);
    const user = await this.prisma.user.update({
      where: { id: target.id },
      data: { isActive },
      include: userAccessInclude,
    });
    if (!isActive) {
      await this.prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    meta.hint.action = isActive ? 'USER_REACTIVATE' : 'USER_DEACTIVATE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = user.id;
    meta.hint.clinicId = target.memberships[0]?.clinicId ?? null;
    return toPublicUser(user);
  }

  async grantCreateStaff(actor: AuthenticatedUser, doctorId: string, meta: RequestMeta) {
    this.assertCanGrant(actor);
    const doctor = await this.findUser(doctorId);
    if (doctor.role.name !== 'DOCTOR') {
      throw new BadRequestException({ message: 'Create-staff permission applies only to doctors', code: 'TARGET_NOT_DOCTOR' });
    }
    const permission = await this.prisma.permission.findUniqueOrThrow({ where: { key: PERMISSIONS.CAN_CREATE_STAFF } });
    const existing = await this.prisma.userPermission.findFirst({
      where: { userId: doctor.id, permissionId: permission.id, revokedAt: null },
    });
    if (!existing) {
      await this.prisma.userPermission.create({
        data: { userId: doctor.id, permissionId: permission.id, grantedById: actor.id },
      });
    }
    meta.hint.action = 'PERMISSION_GRANT';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'UserPermission';
    meta.hint.entityId = doctor.id;
    return { userId: doctor.id, permission: PERMISSIONS.CAN_CREATE_STAFF, granted: true };
  }

  async revokeCreateStaff(actor: AuthenticatedUser, doctorId: string, meta: RequestMeta) {
    this.assertCanGrant(actor);
    const doctor = await this.findUser(doctorId);
    if (doctor.role.name !== 'DOCTOR') {
      throw new BadRequestException({ message: 'Create-staff permission applies only to doctors', code: 'TARGET_NOT_DOCTOR' });
    }
    await this.prisma.userPermission.updateMany({
      where: { userId: doctor.id, revokedAt: null, permission: { key: PERMISSIONS.CAN_CREATE_STAFF } },
      data: { revokedAt: new Date() },
    });
    meta.hint.action = 'PERMISSION_REVOKE';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'UserPermission';
    meta.hint.entityId = doctor.id;
    return { userId: doctor.id, permission: PERMISSIONS.CAN_CREATE_STAFF, granted: false };
  }

  /** Staff of one clinic and what the doctor has delegated to them. Open to the clinic's doctor and to admins. */
  async clinicStaff(actor: AuthenticatedUser, clinicId: string) {
    await this.clinicScope.assertCanAccess(actor, clinicId);
    const staff = await this.prisma.user.findMany({
      where: {
        role: { name: 'STAFF' },
        isClinicManager: false,
        memberships: { some: { clinicId } },
      },
      include: userAccessInclude,
      orderBy: { name: 'asc' },
    });
    return staff.map(toPublicUser);
  }

  /**
   * Sets exactly which patient-record permissions a staff member has. The doctor who
   * owns the staff member's clinic decides this; it does not need the create-staff grant.
   */
  async setStaffPermissions(
    actor: AuthenticatedUser,
    staffId: string,
    requested: readonly StaffDelegablePermission[],
    meta: RequestMeta,
  ) {
    const target = await this.findUser(staffId);
    if (target.role.name !== 'STAFF') {
      throw new BadRequestException({ message: 'These permissions apply only to staff', code: 'TARGET_NOT_STAFF' });
    }
    const clinicId = target.memberships[0]?.clinicId;
    if (!clinicId) throw new ForbiddenException({ message: 'You cannot manage this user', code: 'ROLE_FORBIDDEN' });
    await this.clinicScope.assertCanAccess(actor, clinicId);

    const wanted = new Set<string>(requested);
    if (wanted.has(PERMISSIONS.RECORDS_EDIT)) wanted.add(PERMISSIONS.RECORDS_VIEW);
    const definitions = await this.prisma.permission.findMany({ where: { key: { in: [...STAFF_DELEGABLE_PERMISSIONS] } } });

    await this.prisma.$transaction(async (tx) => {
      for (const definition of definitions) {
        const held = target.permissions.some((item) => item.permission.key === definition.key);
        if (wanted.has(definition.key) && !held) {
          await tx.userPermission.create({
            data: { userId: target.id, permissionId: definition.id, grantedById: actor.id },
          });
        } else if (!wanted.has(definition.key) && held) {
          await tx.userPermission.updateMany({
            where: { userId: target.id, permissionId: definition.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }
    });

    meta.hint.action = 'STAFF_PERMISSIONS_SET';
    meta.hint.actorId = actor.id;
    meta.hint.entityType = 'User';
    meta.hint.entityId = target.id;
    meta.hint.clinicId = clinicId;
    return toPublicUser(await this.findUser(staffId));
  }

  private listWhere(actor: AuthenticatedUser) {
    if (actor.role === 'SUPER_ADMIN') return {};
    if (actor.role === 'ADMIN') return { role: { name: { not: 'SUPER_ADMIN' as RoleName } } };
    if (actor.role === 'STAFF' && actor.isClinicManager) {
      return {
        OR: [
          { id: actor.id },
          { memberships: { some: { clinic: { managerId: actor.id } } } },
        ],
      };
    }
    return {
      OR: [
        { id: actor.id },
        { role: { name: 'STAFF' as RoleName }, memberships: { some: { clinic: { ownerId: actor.id } } } },
      ],
    };
  }

  private async assertCanManage(actor: AuthenticatedUser, target: UserWithAccess, _managing: boolean) {
    if (target.role.name === 'SUPER_ADMIN') {
      throw new ForbiddenException({ message: 'Super Admin accounts cannot be changed here', code: 'SUPER_ADMIN_SEED_ONLY' });
    }
    if (target.id === actor.id) return;
    if (actor.role === 'SUPER_ADMIN') return;
    if (actor.role === 'ADMIN') {
      if (target.role.name === 'ADMIN') {
        throw new ForbiddenException({ message: 'Only a Super Admin can manage an Admin', code: 'ADMIN_CREATE_FORBIDDEN' });
      }
      return;
    }
    if (actor.role === 'DOCTOR' && target.role.name === 'STAFF') {
      if (!actor.permissions.includes(PERMISSIONS.CAN_CREATE_STAFF)) {
        throw new ForbiddenException({ message: 'You do not have permission to manage staff', code: 'STAFF_PERMISSION_REQUIRED' });
      }
      const clinicId = target.memberships[0]?.clinicId;
      if (!clinicId) throw new ForbiddenException({ message: 'You cannot manage this user', code: 'ROLE_FORBIDDEN' });
      await this.clinicScope.assertCanAccess(actor, clinicId);
      return;
    }
    throw new ForbiddenException({ message: 'You cannot manage this user', code: 'ROLE_FORBIDDEN' });
  }

  private assertCanGrant(actor: AuthenticatedUser) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException({ message: 'Only an Admin or Super Admin can change this permission', code: 'ROLE_FORBIDDEN' });
    }
  }

  private async findUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: userAccessInclude });
    if (!user) throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    return user;
  }

  private requireMobile(input: string) {
    const mobile = normalizeIndianMobile(input);
    if (!mobile) throw new BadRequestException({ message: 'Enter a valid Indian mobile number', code: 'INVALID_MOBILE' });
    return mobile;
  }

  private async clinicsForMemberships(user: UserWithAccess) {
    if (user.memberships.length === 0) return [];
    return this.prisma.clinic.findMany({
      where: { id: { in: user.memberships.map((member) => member.clinicId) } },
      select: { id: true, name: true },
    });
  }
}
