import { todayInIst } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { decryptString, encryptString } from '../common/crypto';
import type { RequestMeta } from '../common/request-meta';

/** Clinical text is encrypted at rest. Empty text is stored as null. */
export function sealText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? encryptString(trimmed) : null;
}

export function openText(value: string | null | undefined): string {
  return value ? decryptString(value) : '';
}

export function dateString(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export function ageInYears(dateOfBirth: string | null, fallback: number | null): number | null {
  if (!dateOfBirth) return fallback;
  const today = todayInIst();
  let years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  if (today.slice(5) < dateOfBirth.slice(5)) years -= 1;
  return Math.max(0, years);
}

/** Records who did what for the audit log. Never pass note text, answers, or file contents. */
export function markAudit(
  meta: RequestMeta,
  actor: AuthenticatedUser,
  details: { action: string; entityType: string; entityId?: string | null; clinicId?: string | null; read?: boolean },
): void {
  meta.hint.action = details.action;
  meta.hint.actorId = actor.id;
  meta.hint.entityType = details.entityType;
  meta.hint.entityId = details.entityId ?? null;
  meta.hint.clinicId = details.clinicId ?? null;
  if (details.read) meta.hint.read = true;
}
