import { message, messages } from './messages';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const ACCESS_KEY = 'eclinic_access';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const translated = message(error.code);
    if (error.code && translated !== message(undefined)) return translated;
    return messages.server;
  }
  return messages.server;
}

export function accessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(ACCESS_KEY);
}

export function saveAccessToken(token: string) {
  sessionStorage.setItem(ACCESS_KEY, token);
}

export function clearAccessToken() {
  sessionStorage.removeItem(ACCESS_KEY);
}

async function parseError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
    errors?: { fieldErrors?: Record<string, string[]> };
  };
  return new ApiError(body.message || messages.server, body.code || 'REQUEST_FAILED', response.status, body.errors?.fieldErrors);
}

let refreshing: Promise<boolean> | null = null;

export async function tryRefresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then(async (response) => {
        if (!response.ok) return false;
        const body = (await response.json()) as { accessToken?: string };
        if (!body.accessToken) return false;
        saveAccessToken(body.accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  const form = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body && !form && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = accessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' });
  if (response.status === 401 && retry && path !== '/auth/refresh' && path !== '/auth/login') {
    const refreshed = await tryRefresh();
    if (refreshed) return api<T>(path, init, false);
    clearAccessToken();
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T;
  }
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  const token = accessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response = await fetch(`${API_URL}${path}`, { headers, credentials: 'include' });
  if (response.status === 401 && (await tryRefresh())) {
    const retryHeaders = new Headers();
    const next = accessToken();
    if (next) retryHeaders.set('Authorization', `Bearer ${next}`);
    response = await fetch(`${API_URL}${path}`, { headers: retryHeaders, credentials: 'include' });
  }
  if (!response.ok) throw await parseError(response);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
