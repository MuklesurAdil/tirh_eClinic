import en from '../../messages/en.json';

type Dictionary = typeof en;

function read(path: string): string {
  const value = path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object' && key in current) return (current as Dictionary)[key as keyof Dictionary];
    return undefined;
  }, en);
  return typeof value === 'string' ? value : path;
}

export function t(path: string, vars?: Record<string, string | number>): string {
  return read(path).replace(/\{(\w+)\}/g, (_, key: string) => String(vars?.[key] ?? ''));
}
