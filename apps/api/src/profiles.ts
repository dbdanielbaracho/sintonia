import { q, one } from './db.js';
import { ageFrom } from './lib.js';
import { currentPlan, PLAN_LABEL, RANK } from './plans.js';
import { config } from './external.js';

import { cfg } from './settings.js';
import { signOf, signPublic } from './astro.js';
import { enabled } from './plans.js';
import { prefsOf } from './push.js';
// Mínimo e máximo de fotos: painel admin (padrão 2 e 9, como no Tinder).
export const MIN_PHOTOS = () => cfg().limits.minPhotos;
export const MAX_PHOTOS = () => cfg().limits.maxPhotos;
export const GOALS = ['long_term', 'long_open_short', 'short_open_long', 'short_term', 'friends', 'figuring_out'] as const;

export const DISTANCE_SQL = (latA: string, lngA: string, latB: string, lngB: string) => `
  (6371 * acos(LEAST(1, GREATEST(-1,
    cos(radians(${latA})) * cos(radians(${latB})) * cos(radians(${lngB}) - radians(${lngA}))
    + sin(radians(${latA})) * sin(radians(${latB}))
  ))))`;

export async function photosFor(userIds: string[]) {
  if (!userIds.length) return new Map<string, { id: string; url: string }[]>();
  const rows = await q<{ id: string; user_id: string; url: string }>(
    'SELECT id, user_id, url FROM photos WHERE user_id = ANY($1) ORDER BY position, created_at',
    [userIds],
  );
  const map = new Map<string, { id: string; url: string }[]>();
  for (const r of rows) {
    if (!map.has(r.user_id)) map.set(r.user_id, []);
    map.get(r.user_id)!.push({ id: r.id, url: r.url });
  }
  return map;
}

// opts.matched: o Instagram só aparece para quem já deu match (como combinamos, para proteger a privacidade).
export function publicProfile(u: any, photos: { id: string; url: string }[] = [], distanceKm?: number | null, opts: { matched?: boolean } = {}) {
  return {
    id: u.id,
    name: u.name,
    age: u.birthdate ? ageFrom(u.birthdate) : null,
    gender: u.gender,
    bio: u.bio,
    job: u.job,
    school: u.school,
    city: u.city,
    interests: u.interests ?? [],
    relationshipGoal: u.relationship_goal ?? null,
    prompts: u.prompts ?? [],
    lifestyle: u.lifestyle ?? {},
    heightCm: u.height_cm ?? null,
    anthem: u.anthem ?? null,
    verified: !!u.verified,
    instagram: opts.matched && enabled('instagram') ? u.instagram ?? null : null,
    songs: enabled('musicMode') ? u.songs ?? [] : [],
    zodiac: enabled('astrologyMode') && u.astro_on ? signPublic(signOf(u.birthdate)) : null,
    college: enabled('collegeMode') && u.college_verified_at ? u.college_name : null,
    photos,
    distanceKm: distanceKm == null ? null : Math.max(1, Math.round(distanceKm)),
    recentlyActive: u.last_active_at ? Date.now() - new Date(u.last_active_at).getTime() < 3600_000 * 24 : false,
  };
}

// Passos obrigatórios do cadastro, na ordem do Tinder. A conta só aparece na descoberta quando a lista fica vazia.
export function missingSteps(u: any, photoCount: number) {
  const steps: string[] = [];
  if (config.sms && !u.phone_verified_at) steps.push('phone');
  if (config.email && !u.email_verified_at) steps.push('email');
  if (!u.terms_accepted_at) steps.push('rules');
  if (!u.name) steps.push('name');
  if (!u.birthdate) steps.push('birthdate');
  if (!u.gender) steps.push('gender');
  if (!u.show_me_set) steps.push('showMe');
  if (photoCount < MIN_PHOTOS()) steps.push('photos');
  if (u.lat == null) steps.push('location');
  return steps;
}

export async function recomputeOnboarded(userId: string) {
  const u = await one('SELECT * FROM users WHERE id=$1', [userId]);
  if (!u) return;
  const { n } = (await one<{ n: number }>('SELECT count(*)::int n FROM photos WHERE user_id=$1', [userId]))!;
  const done = missingSteps(u, n).length === 0;
  if (done !== u.onboarded) await q('UPDATE users SET onboarded=$2 WHERE id=$1', [userId, done]);
}

const maskPhone = (p: string | null) => (p ? p.slice(0, -4).replace(/\d/g, '•') + p.slice(-4) : null);

export async function meProfile(userId: string) {
  const u = await one('SELECT * FROM users WHERE id=$1', [userId]);
  if (!u) return null;
  const photos = (await photosFor([userId])).get(userId) ?? [];
  const plan = currentPlan(u);
  const pendingVerification = !u.verified && !!(await one(`SELECT 1 FROM verifications WHERE user_id=$1 AND status='pending'`, [userId]));
  return {
    ...publicProfile(u, photos, null, { matched: true }),
    astroOn: !!u.astro_on,
    notifications: prefsOf(u),
    pushDevices: (await one<{ n: number }>('SELECT count(*)::int n FROM push_devices WHERE user_id=$1', [userId]))!.n,
    mySign: signPublic(signOf(u.birthdate)),
    collegeEmail: u.college_verified_at ? u.college_email : null,
    superBoostUntil: u.superboost_until && new Date(u.superboost_until) > new Date() ? u.superboost_until : null,
    superBoostCredits: u.superboost_credits,
    email: u.email,
    emailVerified: !!u.email_verified_at,
    birthdate: u.birthdate instanceof Date ? u.birthdate.toISOString().slice(0, 10) : u.birthdate ?? null,
    showMe: u.show_me,
    minAge: u.min_age,
    maxAge: u.max_age,
    maxDistanceKm: u.max_distance_km,
    discoverable: u.discoverable,
    onboarded: u.onboarded,
    hasLocation: u.lat != null,
    plan,
    planLabel: PLAN_LABEL[plan],
    planUntil: plan === 'free' ? null : u.plan_until,
    hasSubscription: !!u.stripe_subscription_id && plan !== 'free',
    isPremium: RANK[plan] > 0,
    premiumUntil: plan === 'free' ? null : u.plan_until,
    boostUntil: u.boost_until,
    superlikeCredits: u.superlike_credits,
    boostCredits: u.boost_credits,
    passport: u.passport_lat != null ? { lat: u.passport_lat, lng: u.passport_lng, city: u.passport_city } : null,
    incognito: u.incognito,
    verificationPending: pendingVerification,
    isAdmin: u.is_admin,
    hasPassword: !!u.password_hash,
    loginMethods: [u.phone_verified_at && 'phone', u.password_hash && 'password', u.google_sub && 'google', u.apple_sub && 'apple', u.facebook_sub && 'facebook'].filter(Boolean),
    phone: maskPhone(u.phone),
    phoneVerified: !!u.phone_verified_at,
    termsAccepted: !!u.terms_accepted_at,
    missingSteps: missingSteps(u, photos.length),
    minPhotos: MIN_PHOTOS(),
    maxPhotos: MAX_PHOTOS(),
  };
}

export async function isBlockedEitherWay(a: string, b: string) {
  return !!(await one(
    'SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',
    [a, b],
  ));
}
