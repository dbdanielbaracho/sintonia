import { q, one } from './db.js';
import { ageFrom, isPremium } from './lib.js';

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
    age: ageFrom(u.birthdate),
    gender: u.gender,
    bio: u.bio,
    job: u.job,
    school: u.school,
    city: u.city,
    interests: u.interests ?? [],
    photos,
    distanceKm: distanceKm == null ? null : Math.max(1, Math.round(distanceKm)),
    recentlyActive: u.last_active_at ? Date.now() - new Date(u.last_active_at).getTime() < 3600_000 * 24 : false,
  };
}

export async function meProfile(userId: string) {
  const u = await one('SELECT * FROM users WHERE id=$1', [userId]);
  if (!u) return null;
  const photos = (await photosFor([userId])).get(userId) ?? [];
  const premium = isPremium(u);
  return {
    ...publicProfile(u, photos),
    email: u.email,
    birthdate: u.birthdate instanceof Date ? u.birthdate.toISOString().slice(0, 10) : u.birthdate,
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
    loginMethods: [u.password_hash && 'password', u.google_sub && 'google', u.apple_sub && 'apple', u.facebook_sub && 'facebook'].filter(Boolean),
  };
}

export async function isBlockedEitherWay(a: string, b: string) {
  return !!(await one(
    'SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',
    [a, b],
  ));
}
