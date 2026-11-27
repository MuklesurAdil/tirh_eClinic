import en from '../../messages/en.json';

const errors = en.errors as Record<string, string>;

/** One wording list for API and form errors. Unknown codes use the generic message. */
export function message(code: string | undefined, fallback?: string): string {
  if (code && errors[code]) return errors[code];
  return fallback || errors.generic;
}

export const messages = {
  offline: 'You are offline. Changes will not be saved until you reconnect.',
  server: 'Something went wrong on our side. Please try again in a moment.',
  required: (field: string) => `${field} is required.`,
  saved: 'Saved.',
  deleted: 'Deleted.',
} as const;
