import { q, one } from './db.js';
import { ageFrom, isPremium } from './lib.js';
import { config } from './external.js';

export const MIN_PHOTOS = 2; // o Tinder pede pelo menos 2 fotos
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

export function publicProfile(u: any, photos: { id: string; url: string }[] = [], distanceKm?: number | null) {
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
    photos,
    distanceKm: distanceKm == null ? null : Math.max(1, Math.round(distanceKm)),
    recentlyActive: u.last_active_at ? Date.now() - new Date(u.last_active_at).getTime() < 3600_000 * 24 : false,
  };
}

// Passos obrigatórios do cadastro, na ordem do Tinder. A conta só aparece na descoberta quando a lista fica vazia.
export function missingSteps(u: any, photoCount: number) {
  const steps: string[] = [];
  if (config.sms && !u.phone_verified_at) steps.push('phone');
  if (!u.terms_accepted_at) steps.push('rules');
  if (!u.name) steps.push('name');
  if (!u.birthdate) steps.push('birthdate');
  if (!u.gender) steps.push('gender');
  if (!u.show_me_set) steps.push('showMe');
  if (photoCount < MIN_PHOTOS) steps.push('photos');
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
  const premium = isPremium(u);
  return {
    ...publicProfile(u, photos),
    email: u.email,
    birthdate: u.birthdate instanceof Date ? u.birthdate.toISOString().slice(0, 10) : u.birthdate ?? null,
    showMe: u.show_me,
    minAge: u.min_age,
    maxAge: u.max_age,
    maxDistanceKm: u.max_distance_km,
    discoverable: u.discoverable,
    onboarded: u.onboarded,
    hasLocation: u.lat != null,
    isPremium: premium,
    premiumUntil: u.premium_until,
    boostUntil: u.boost_until,
    isAdmin: u.is_admin,
    hasPassword: !!u.password_hash,
    loginMethods: [u.phone_verified_at && 'phone', u.password_hash && 'password', u.google_sub && 'google', u.apple_sub && 'apple', u.facebook_sub && 'facebook'].filter(Boolean),
    phone: maskPhone(u.phone),
    phoneVerified: !!u.phone_verified_at,
    termsAccepted: !!u.terms_accepted_at,
    missingSteps: missingSteps(u, photos.length),
    minPhotos: MIN_PHOTOS,
  };
}

export async function isBlockedEitherWay(a: string, b: string) {
  return !!(await one(
    'SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',
    [a, b],
  ));
}
