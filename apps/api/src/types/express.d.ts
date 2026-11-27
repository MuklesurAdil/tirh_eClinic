import type { AuthenticatedUser } from '../auth/auth.types';
import type { AuditHint } from './request-meta';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      auditHint?: AuditHint;
    }
  }
}

export {};
