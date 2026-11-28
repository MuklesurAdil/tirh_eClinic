import type { RoleName } from '@eclinic/shared';

export type AuthenticatedUser = {
  id: string;
  role: RoleName;
  sessionId: string;
  mustChangePassword: boolean;
  permissions: string[];
  email: string | null;
  mobile: string | null;
  name: string;
  isClinicManager: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
};
