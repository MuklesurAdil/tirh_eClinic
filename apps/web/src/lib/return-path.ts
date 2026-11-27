/** Only in-app booking and waiting-room pages may be used as a post-login return path. */
export function safeReturnPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('://')) {
    return '/dashboard';
  }
  if (value.startsWith('/embed/') || value.startsWith('/board/')) return value;
  return '/dashboard';
}
