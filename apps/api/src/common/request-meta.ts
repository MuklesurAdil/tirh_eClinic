import type { Request } from 'express';

export type AuditHint = {
  action?: string;
  actorId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  clinicId?: string | null;
  /** Set on a GET to write an audit entry for a read of protected data. */
  read?: boolean;
  /** Set on routes whose URL carries a credential, so nothing about the request is logged. */
  skip?: boolean;
};

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
  hint: AuditHint;
};

export function clientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.ip ?? null;
}

export function requestMeta(req: Request): RequestMeta {
  if (!req.auditHint) req.auditHint = {};
  return {
    ip: clientIp(req),
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    hint: req.auditHint,
  };
}
