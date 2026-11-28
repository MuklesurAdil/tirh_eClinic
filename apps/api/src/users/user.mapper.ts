import { Prisma } from '@prisma/client';
import type { RoleName } from '@eclinic/shared';

export const userAccessInclude = {
  role: true,
  permissions: { where: { revokedAt: null }, include: { permission: true } },
  memberships: { select: { clinicId: true } },
  ownedClinics: { select: { id: true, name: true } },
} satisfies Prisma.UserInclude;

export type UserWithAccess = Prisma.UserGetPayload<{ include: typeof userAccessInclude }>;

export type PublicUser = {
  id: string;
  name: string;
  role: RoleName;
  email: string | null;
  mobile: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  permissions: string[];
  clinicIds: string[];
  registrationNumber: string | null;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  isClinicManager: boolean;
};

export function toPublicUser(user: UserWithAccess): PublicUser {
  const clinicIds = [
    ...user.ownedClinics.map((clinic) => clinic.id),
    ...user.memberships.map((member) => member.clinicId),
  ];
  return {
    id: user.id,
    name: user.name,
    role: user.role.name,
    email: user.email,
    mobile: user.mobile,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    permissions: user.permissions.map((item) => item.permission.key),
    clinicIds: [...new Set(clinicIds)],
    registrationNumber: user.registrationNumber,
    approvalStatus: user.approvalStatus,
    isClinicManager: user.isClinicManager,
  };
}

export function blankToNull(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
