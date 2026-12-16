import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Defina EXPO_PUBLIC_API_URL (ex.: https://sintonia-api.up.railway.app) ou "extra.apiUrl" no app.json.
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ?? (Constants.expoConfig?.extra as any)?.apiUrl ?? 'http://localhost:4000';

export type Gender = 'man' | 'woman' | 'nonbinary';
export interface Photo { id: string; url: string }
export interface Profile {
  id: string; name: string; age: number; gender: Gender; bio: string; job: string; school: string; city: string;
  interests: string[]; relationshipGoal: Goal | null; photos: Photo[]; distanceKm: number | null; recentlyActive: boolean; superlikedYou?: boolean;
}
export interface Me extends Profile {
  email: string; birthdate: string; showMe: Gender[]; minAge: number; maxAge: number; maxDistanceKm: number;
  discoverable: boolean; onboarded: boolean; hasLocation: boolean; isPremium: boolean; premiumUntil: string | null;
  boostUntil: string | null; isAdmin: boolean; hasPassword: boolean; loginMethods: string[];
  phone: string | null; phoneVerified: boolean; termsAccepted: boolean; missingSteps: string[]; minPhotos: number;
}
export interface MatchItem {
  matchId: string; matchedAt: string; user: Profile; unread: number;
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
}
export interface Message { id: string; matchId: string; senderId: string; body: string; createdAt: string; readAt: string | null }

export const WEB_URL: string = (Constants.expoConfig?.extra as any)?.webUrl ?? API_URL;

export type Goal = 'long_term' | 'long_open_short' | 'short_open_long' | 'short_term' | 'friends' | 'figuring_out';
export const GOALS: { id: Goal; emoji: string; label: string }[] = [
  { id: 'long_term', emoji: '💘', label: 'Relacionamento sério' },
  { id: 'long_open_short', emoji: '😍', label: 'Sério, mas aberto a algo casual' },
  { id: 'short_open_long', emoji: '🥂', label: 'Casual, mas aberto a algo sério' },
  { id: 'short_term', emoji: '🎉', label: 'Algo casual' },
  { id: 'friends', emoji: '👋', label: 'Novas amizades' },
  { id: 'figuring_out', emoji: '🤔', label: 'Ainda estou descobrindo' },
];
export const goalLabel = (g: Goal | null) => GOALS.find((x) => x.id === g);

export const GENDER_LABEL: Record<Gender, string> = { man: 'Homem', woman: 'Mulher', nonbinary: 'Não binário' };
export const media = (url?: string) => (!url ? undefined : url.startsWith('/') ? API_URL + url : url);

// SecureStore não existe na web; usa localStorage lá.
const kv = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(localStorage.getItem(k)) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? Promise.resolve(localStorage.setItem(k, v)) : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (Platform.OS === 'web' ? Promise.resolve(localStorage.removeItem(k)) : SecureStore.deleteItemAsync(k)),
};

let access: string | null = null;
let refresh: string | null = null;
export const tokens = {
  async load() { access = await kv.get('access'); refresh = await kv.get('refresh'); return !!access; },
  get access() { return access; },
  get refresh() { return refresh; },
  async set(a: string, r: string) { access = a; refresh = r; await kv.set('access', a); await kv.set('refresh', r); },
  async clear() { access = null; refresh = null; await kv.del('access'); await kv.del('refresh'); },
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let onLogout: () => void = () => {};
export const setLogoutHandler = (fn: () => void) => (onLogout = fn);

let refreshing: Promise<boolean> | null = null;
async function tryRefresh() {
  if (!refresh) return false;
  refreshing ??= (async () => {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh }),
    });
    if (!res.ok) { await tokens.clear(); return false; }
    const d = await res.json();
    await tokens.set(d.accessToken, d.refreshToken);
    return true;
  })().finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}, retry = true): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
    headers: {
      ...(access ? { Authorization: `Bearer ${access}` } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: (opts.form as any) ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && retry && refresh && !path.startsWith('/auth/')) {
    if (await tryRefresh()) return api<T>(path, opts, false);
    onLogout();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo deu errado', data.code);
  return data as T;
}

export async function uploadPhoto(uri: string, mime = 'image/jpeg'): Promise<Me> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('photo', blob, 'photo.jpg');
  } else {
    form.append('photo', { uri, name: 'photo.jpg', type: mime } as any);
  }
  return api<Me>('/me/photos', { form });
}
