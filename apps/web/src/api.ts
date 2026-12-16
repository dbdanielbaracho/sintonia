export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export type Gender = 'man' | 'woman' | 'nonbinary';
export interface Photo { id: string; url: string }
export interface Profile {
  id: string; name: string; age: number; gender: Gender; bio: string; job: string; school: string; city: string;
  interests: string[]; photos: Photo[]; distanceKm: number | null; recentlyActive: boolean; superlikedYou?: boolean;
}
export interface Me extends Profile {
  email: string; birthdate: string; showMe: Gender[]; minAge: number; maxAge: number; maxDistanceKm: number;
  discoverable: boolean; onboarded: boolean; hasLocation: boolean; isPremium: boolean; premiumUntil: string | null;
  boostUntil: string | null; isAdmin: boolean; hasPassword: boolean; loginMethods: string[];
}
export interface MatchItem {
  matchId: string; matchedAt: string; user: Profile; unread: number;
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
}
export interface Message { id: string; matchId: string; senderId: string; body: string; createdAt: string; readAt: string | null }

export const GENDER_LABEL: Record<Gender, string> = { man: 'Homem', woman: 'Mulher', nonbinary: 'Não binário' };

export const media = (url: string) => (url.startsWith('/') ? API_URL + url : url);

const store = {
  get access() { return localStorage.getItem('access'); },
  get refresh() { return localStorage.getItem('refresh'); },
  set(a: string, r: string) { localStorage.setItem('access', a); localStorage.setItem('refresh', r); },
  clear() { localStorage.removeItem('access'); localStorage.removeItem('refresh'); },
};
export const tokens = store;

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  if (!store.refresh) return false;
  refreshing ??= (async () => {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: store.refresh }),
    });
    if (!res.ok) { store.clear(); return false; }
    const d = await res.json();
    store.set(d.accessToken, d.refreshToken);
    return true;
  })().finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}, retry = true): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
    headers: {
      ...(store.access ? { Authorization: `Bearer ${store.access}` } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && retry && store.refresh && !path.startsWith('/auth/')) {
    if (await tryRefresh()) return api<T>(path, opts, false);
    window.dispatchEvent(new Event('auth:logout'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo deu errado', data.code);
  return data as T;
}

export async function freshAccessToken() {
  // usado pelo socket: garante um token válido antes de conectar
  try { await api('/me'); } catch { /* ignore */ }
  return store.access;
}
