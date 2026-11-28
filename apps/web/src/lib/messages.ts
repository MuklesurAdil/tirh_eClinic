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
  signedIn: 'Signed in.',
  passwordChanged: 'Password updated.',
  /** Field validation catalogue — keep short and actionable. */
  fields: {
    name: 'Enter your full name (at least 2 characters).',
    email: 'Enter a valid email address.',
    mobile: 'Enter a valid 10-digit mobile number.',
    password: 'Use at least 8 characters, with a letter and a number.',
    passwordMismatch: 'Those passwords do not match.',
    dateOfBirth: 'Enter a valid date of birth.',
    amount: 'Enter the amount in rupees.',
    otp: 'Enter the 6-digit code from your SMS.',
  },
} as const;
