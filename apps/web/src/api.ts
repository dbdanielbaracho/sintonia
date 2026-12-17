export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export type Gender = 'man' | 'woman' | 'nonbinary';
export interface Photo { id: string; url: string }
export interface Profile {
  id: string; name: string; age: number; gender: Gender; bio: string; job: string; school: string; city: string;
  interests: string[]; relationshipGoal: Goal | null; photos: Photo[];
  prompts: { q: string; a: string }[]; lifestyle: Record<string, string>; heightCm: number | null;
  anthem: Anthem | null; verified: boolean; note?: string | null; reason?: string; distanceKm: number | null; recentlyActive: boolean; superlikedYou?: boolean;
  instagram: string | null; songs: Song[]; zodiac: Zodiac | null; college: string | null;
  // Matchmaker: amigos que recomendaram este perfil / perfil sobre o qual a pessoa pediu opinião
  recommendedBy?: string[]; askedAbout?: boolean;
  // Modos: o que vocês têm em comum
  sharedSongs?: Song[]; sharedArtists?: string[]; compatibility?: number;
}
export interface Song { title: string; artist: string; appleId?: string; image?: string }
export interface Zodiac { id: string; label: string; emoji: string }
export interface Me extends Profile {
  email: string | null; emailVerified: boolean; birthdate: string; showMe: Gender[]; minAge: number; maxAge: number; maxDistanceKm: number;
  discoverable: boolean; onboarded: boolean; hasLocation: boolean; isPremium: boolean; premiumUntil: string | null;
  boostUntil: string | null; isAdmin: boolean; hasPassword: boolean; loginMethods: string[];
  phone: string | null; phoneVerified: boolean; termsAccepted: boolean; missingSteps: string[]; maxPhotos?: number; minPhotos: number;
  plan: Plan; planLabel: string; planUntil: string | null; hasSubscription: boolean; superlikeCredits: number; boostCredits: number;
  passport: { lat: number; lng: number; city: string } | null; incognito: boolean; verificationPending: boolean;
  astroOn: boolean; mySign: Zodiac | null; collegeEmail: string | null; superBoostUntil: string | null; superBoostCredits: number;
  notifications: NotifPrefs; pushDevices: number;
}
export type NotifKind = 'matches' | 'messages' | 'likes' | 'superlikes' | 'doubleDate' | 'matchmaker';
export type NotifPrefs = Record<NotifKind, boolean>;
export interface DatePlan { id: string; matchId: string; startsAt: string; place: string; address: string | null; note: string | null; url: string; other: { id: string; name: string; photo: string | null } }
export type Plan = 'free' | 'plus' | 'gold' | 'platinum';
export interface Anthem { title: string; artist: string; spotifyId?: string; appleId?: string; image?: string }
export const PLAN_RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, platinum: 3 };
export const PLAN_NAME: Record<Plan, string> = { free: 'Grátis', plus: 'Plus', gold: 'Gold', platinum: 'Platinum' };
export const hasPlan = (me: { plan: Plan } | null, p: Plan) => !!me && PLAN_RANK[me.plan] >= PLAN_RANK[p];
export interface MatchItem {
  matchId: string; matchedAt: string; user: Profile; unread: number;
  lastMessage: { body: string; mine: boolean; createdAt: string } | null;
}
export interface Message { id: string; matchId: string; senderId: string; body: string; gifUrl: string | null; createdAt: string; readAt: string | null; flagged?: boolean }
export type Mode = 'for_you' | 'double_date' | 'music' | 'astrology' | 'college';
export interface ModeInfo { id: Mode; label: string; ready: boolean; sign?: Zodiac | null; college?: string | null }
// Double Date
export interface DdPair { id: string; friend: Profile }
export interface DdCard { pairId: string; likedYou: boolean; members: Profile[] }
export interface DdMatch { matchId: string; matchedAt: string; members: Profile[]; unread: number; lastMessage: { body: string; mine: boolean; createdAt: string } | null }

export type Goal = 'long_term' | 'long_open_short' | 'short_open_long' | 'short_term' | 'friends' | 'figuring_out';
// Mesmas opções do "O que você procura?" do Tinder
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
  limits: { freeLikes: number; likesWindowHours: number; noteMaxChars: number; minPhotos: number; maxPhotos: number; bioMaxChars: number; messageMaxChars: number; maxDistanceKm: number; boostMinutes: number;
    superBoostHours: number; superBoostPeakStart: number; superBoostPeakEnd: number; musicSongsMax: number; doubleDateFriends: number;
    shareDateDaysAhead: number; matchmakerHours: number; matchmakerMaxFriends: number };
}
// Plano que libera o recurso (definido no painel admin) e se a pessoa já pode usá-lo.
export const planFor = (c: Catalog | null, f: FeatureKey): Exclude<Plan, 'free'> => c?.featurePlan[f] ?? 'plus';
export const isOn = (c: Catalog | null, f: FeatureKey) => !c || c.enabled[f] !== false;
export const canUse = (me: { plan: Plan } | null, c: Catalog | null, f: FeatureKey) => isOn(c, f) && hasPlan(me, planFor(c, f));
let catalogPromise: Promise<Catalog> | null = null;
export const resetCatalog = () => { catalogPromise = null; };
export const loadCatalog = () => (catalogPromise ??= api<Catalog>('/catalog'));
