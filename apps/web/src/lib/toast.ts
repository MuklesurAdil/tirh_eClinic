'use client';

import { toast } from 'sonner';
import { errorText } from '@/lib/api';
import { messages } from '@/lib/messages';

/** Show a short success toast. */
export function toastSuccess(message: string = messages.saved) {
  toast.success(message);
}

/** Show a user-facing error as a toast (never raw server dumps). */
export function toastError(error: unknown, fallback?: string) {
  const text = typeof error === 'string' ? error : errorText(error);
  toast.error(fallback || text);
}

export function toastInfo(message: string) {
  toast.message(message);
}

/**
 * Form-level error: set the alert text and show a toast popup.
 * Prefer this over setError(errorText(...)) alone.
 */
export function reportFormError(setError: (message: string) => void, error: unknown) {
  const text = typeof error === 'string' ? error : errorText(error);
  setError(text);
  toastError(text);
  return text;
}

/** Focus and scroll the first invalid control after a failed submit. */
export function focusFirstInvalid(root?: HTMLElement | null) {
  const scope = root ?? document;
  const target =
    scope.querySelector<HTMLElement>('[aria-invalid="true"]') ||
    scope.querySelector<HTMLElement>('[data-field-error]');
  if (!target) return;
  const control =
    target.matches('input,select,textarea,button')
      ? target
      : target.querySelector<HTMLElement>('input,select,textarea,button') ||
        target.previousElementSibling?.querySelector?.('input,select,textarea,button') ||
        target.parentElement?.querySelector('input,select,textarea,button');
  const focusable = (control as HTMLElement | null) ?? target;
  focusable.scrollIntoView({ behavior: 'smooth', block: 'center' });
  focusable.focus?.();
}
