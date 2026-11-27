export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT'] as const;

export type RoleName = (typeof ROLES)[number];

export const IDLE_TIMEOUT_ROLES: readonly RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF'];
