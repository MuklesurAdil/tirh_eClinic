export const PERMISSIONS = {
  CAN_CREATE_STAFF: 'CAN_CREATE_STAFF',
  /** Staff may read the clinical record of patients at their clinic. Granted by the doctor. */
  RECORDS_VIEW: 'RECORDS_VIEW',
  /** Staff may also add vitals, allergies, and files. Implies RECORDS_VIEW. Granted by the doctor. */
  RECORDS_EDIT: 'RECORDS_EDIT',
  /** Staff may create consultation invoices and record payments at their clinic. Granted by the doctor. */
  BILLING: 'BILLING',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_KEYS = Object.values(PERMISSIONS);

/** Permissions a doctor (or an admin) can hand to a staff member. */
export const STAFF_DELEGABLE_PERMISSIONS = [
  PERMISSIONS.RECORDS_VIEW,
  PERMISSIONS.RECORDS_EDIT,
  PERMISSIONS.BILLING,
] as const;

export type StaffDelegablePermission = (typeof STAFF_DELEGABLE_PERMISSIONS)[number];
