import { PERMISSIONS } from './permissions';
import type { RoleName } from './roles';

export const AccountCreationCode = {
  SUPER_ADMIN_SEED_ONLY: 'SUPER_ADMIN_SEED_ONLY',
  PATIENT_SELF_REGISTER_ONLY: 'PATIENT_SELF_REGISTER_ONLY',
  ADMIN_CREATE_FORBIDDEN: 'ADMIN_CREATE_FORBIDDEN',
  DOCTOR_CREATE_FORBIDDEN: 'DOCTOR_CREATE_FORBIDDEN',
  STAFF_PERMISSION_REQUIRED: 'STAFF_PERMISSION_REQUIRED',
  ROLE_FORBIDDEN: 'ROLE_FORBIDDEN',
} as const;

export type AccountCreationCode = (typeof AccountCreationCode)[keyof typeof AccountCreationCode];

export type AccountCreationContext = {
  /** STAFF clinic manager may request DOCTOR and STAFF for their own clinic. */
  isClinicManager?: boolean;
};

export function decideAccountCreation(
  actorRole: RoleName,
  targetRole: RoleName,
  permissions: readonly string[],
  context: AccountCreationContext = {},
): { allowed: true } | { allowed: false; code: AccountCreationCode } {
  if (targetRole === 'SUPER_ADMIN') {
    return { allowed: false, code: AccountCreationCode.SUPER_ADMIN_SEED_ONLY };
  }
  if (targetRole === 'PATIENT') {
    return { allowed: false, code: AccountCreationCode.PATIENT_SELF_REGISTER_ONLY };
  }
  if (targetRole === 'ADMIN') {
    return actorRole === 'SUPER_ADMIN'
      ? { allowed: true }
      : { allowed: false, code: AccountCreationCode.ADMIN_CREATE_FORBIDDEN };
  }
  if (targetRole === 'DOCTOR') {
    if (actorRole === 'SUPER_ADMIN' || actorRole === 'ADMIN') return { allowed: true };
    if (actorRole === 'STAFF' && context.isClinicManager) return { allowed: true };
    return { allowed: false, code: AccountCreationCode.DOCTOR_CREATE_FORBIDDEN };
  }
  if (targetRole === 'STAFF') {
    if (actorRole === 'SUPER_ADMIN' || actorRole === 'ADMIN') return { allowed: true };
    if (actorRole === 'DOCTOR') {
      return permissions.includes(PERMISSIONS.CAN_CREATE_STAFF)
        ? { allowed: true }
        : { allowed: false, code: AccountCreationCode.STAFF_PERMISSION_REQUIRED };
    }
    if (actorRole === 'STAFF' && context.isClinicManager) return { allowed: true };
    return { allowed: false, code: AccountCreationCode.ROLE_FORBIDDEN };
  }
  return { allowed: false, code: AccountCreationCode.ROLE_FORBIDDEN };
}
