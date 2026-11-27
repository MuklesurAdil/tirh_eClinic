const NATIONAL_MOBILE = /^[6-9]\d{9}$/;

export function normalizeIndianMobile(input: string): string | null {
  const compact = input.trim().replace(/[\s-]/g, '');
  let national = compact;
  if (national.startsWith('+91')) national = national.slice(3);
  else if (national.startsWith('91') && national.length === 12) national = national.slice(2);
  else if (national.startsWith('0') && national.length === 11) national = national.slice(1);
  if (!NATIONAL_MOBILE.test(national)) return null;
  return `+91${national}`;
}
