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
  interests: string[]; relationshipGoal: Goal | null; photos: Photo[];
  prompts: { q: string; a: string }[]; lifestyle: Record<string, string>; heightCm: number | null;
  anthem: Anthem | null; verified: boolean; note?: string | null; reason?: string; distanceKm: number | null; recentlyActive: boolean; superlikedYou?: boolean;
  instagram: string | null; songs: Song[]; zodiac: Zodiac | null; college: string | null;
  recommendedBy?: string[]; askedAbout?: boolean;
  sharedSongs?: Song[]; sharedArtists?: string[]; compatibility?: number;
}
export interface Song { title: string; artist: string; appleId?: string; image?: string }
export interface Zodiac { id: string; label: string; emoji: string }
export type Mode = 'for_you' | 'double_date' | 'music' | 'astrology' | 'college';
export interface ModeInfo { id: Mode; label: string; ready: boolean }
export interface DdPair { id: string; friend: Profile }
export interface DdCard { pairId: string; likedYou: boolean; members: Profile[] }
export interface DdMatch { matchId: string; matchedAt: string; members: Profile[]; unread: number; lastMessage: { body: string; mine: boolean; createdAt: string } | null }
export interface DdMessage { id: string; matchId: string; senderId: string; body: string; gifUrl: string | null; flagged: boolean; createdAt: string }
export interface Me extends Profile {
  email: string | null; emailVerified: boolean; birthdate: string; showMe: Gender[]; minAge: number; maxAge: number; maxDistanceKm: number;
  discoverable: boolean; onboarded: boolean; hasLocation: boolean; isPremium: boolean; premiumUntil: string | null;
  boostUntil: string | null; isAdmin: boolean; hasPassword: boolean; loginMethods: string[];
  phone: string | null; phoneVerified: boolean; termsAccepted: boolean; missingSteps: string[]; minPhotos: number;
  plan: Plan; planLabel: string; planUntil: string | null; hasSubscription: boolean; superlikeCredits: number; boostCredits: number;
  passport: { lat: number; lng: number; city: string } | null; incognito: boolean; verificationPending: boolean;
  astroOn: boolean; mySign: Zodiac | null; collegeEmail: string | null; superBoostUntil: string | null; superBoostCredits: number;
  notifications: NotifPrefs; pushDevices: number;
}
export type Plan = 'free' | 'plus' | 'gold' | 'platinum';
export interface Anthem { title: string; artist: string; spotifyId?: string; appleId?: string; image?: string }
export const PLAN_RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, platinum: 3 };
export const PLAN_NAME: Record<Plan, string> = { free: 'Grátis', plus: 'Plus', gold: 'Gold', platinum: 'Platinum' };
export const PLAN_COLOR: Record<Plan, [string, string]> = { free: ['#7b2ff7', '#f107a3'], plus: ['#fd5068', '#ff7854'], gold: ['#f7c948', '#e0a500'], platinum: ['#4a4a4a', '#111111'] };
export const hasPlan = (me: { plan: Plan } | null, p: Plan) => !!me && PLAN_RANK[me.plan] >= PLAN_RANK[p];
export interface MatchItem {
  matchId: string; matchedAt: string; user: Profile; unread: number;
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
}
export interface Message { id: string; matchId: string; senderId: string; body: string; gifUrl: string | null; createdAt: string; readAt: string | null; flagged?: boolean }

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

export type FeatureKey = 'unlimitedLikes' | 'rewind' | 'passport' | 'incognito' | 'likesYou' | 'topPicks' | 'priorityLikes'
  | 'messageBeforeMatch' | 'readReceipts' | 'superlike' | 'boost' | 'verification' | 'video' | 'gifs' | 'anthem' | 'contactsBlock'
  | 'superBoost' | 'instagram' | 'areYouSure' | 'doubleDate' | 'musicMode' | 'astrologyMode' | 'collegeMode' | 'shareMyDate' | 'matchmaker';
export interface Catalog {
  prompts: string[];
  interests: string[];
  lifestyle: Record<string, { label: string; options: string[] }>;
  enabled: Record<FeatureKey, boolean>;
  features: { gifs: boolean; songs: boolean; video: boolean };
  featurePlan: Partial<Record<FeatureKey, Exclude<Plan, 'free'>>>;
  limits: { freeLikes: number; noteMaxChars: number; minPhotos: number; maxPhotos: number; bioMaxChars: number; maxDistanceKm: number; boostMinutes: number;
    superBoostHours: number; superBoostPeakStart: number; superBoostPeakEnd: number; musicSongsMax: number; doubleDateFriends: number;
    shareDateDaysAhead: number; matchmakerHours: number; matchmakerMaxFriends: number };
}
// Configurado no painel admin: plano que libera o recurso e se ele está ligado.
export const planFor = (c: Catalog | null, f: FeatureKey): Exclude<Plan, 'free'> => c?.featurePlan[f] ?? 'plus';
export const isOn = (c: Catalog | null, f: FeatureKey) => !c || c.enabled[f] !== false;
export const canUse = (me: { plan: Plan } | null, c: Catalog | null, f: FeatureKey) => isOn(c, f) && hasPlan(me, planFor(c, f));
let catalogPromise: Promise<Catalog> | null = null;
export const loadCatalog = () => (catalogPromise ??= api<Catalog>('/catalog').catch((e) => { catalogPromise = null; throw e; }));

// Erros de plano do servidor (code "upgrade_plus" / "upgrade_gold" / "upgrade_platinum" / "out_of_*").
export const upgradePlanFor = (code?: string): Plan | null => {
  const m = code?.match(/^upgrade_(plus|gold|platinum)$/);
  if (m) return m[1] as Plan;
  if (code === 'out_of_likes') return 'plus';
  if (code === 'out_of_superlikes' || code === 'out_of_boosts') return 'gold';
  return null;
};

export type NotifKind = 'matches' | 'messages' | 'likes' | 'superlikes' | 'doubleDate' | 'matchmaker';
export type NotifPrefs = Record<NotifKind, boolean>;
export interface DatePlan { id: string; matchId: string; startsAt: string; place: string; address: string | null; note: string | null; url: string; other: { id: string; name: string; photo: string | null } }
