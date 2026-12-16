import { Router } from 'express';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { HttpError, parse, ageFrom, isPremium, LIMITS, type AuthedRequest } from '../lib.js';
import { DISTANCE_SQL, photosFor, publicProfile, isBlockedEitherWay } from '../profiles.js';
import { emitTo, notify } from '../realtime.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;

// ---------- Descoberta: pilha de perfis para deslizar ----------
r.get('/discover', async (req, res) => {
  const me = await one('SELECT * FROM users WHERE id=$1', [uid(req)]);
  if (!me.onboarded) throw new HttpError(409, 'Complete seu perfil (foto e localização) antes de descobrir pessoas', 'not_onboarded');
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const myAge = ageFrom(me.birthdate);

  const rows = await q(
    `WITH c AS (
       SELECT u.*, ${DISTANCE_SQL('$2', '$3', 'u.lat', 'u.lng')} AS distance_km
         FROM users u
        WHERE u.id <> $1 AND u.onboarded AND u.discoverable AND NOT u.banned AND u.lat IS NOT NULL
          AND u.gender = ANY($4) AND $5 = ANY(u.show_me)
          AND date_part('year', age(u.birthdate)) BETWEEN $6 AND $7
          AND $8 BETWEEN u.min_age AND u.max_age
          AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = $1 AND s.swiped_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                                                  OR (b.blocker_id = u.id AND b.blocked_id = $1))
     )
     SELECT c.*, th.action AS their_action
       FROM c LEFT JOIN swipes th ON th.swiper_id = c.id AND th.swiped_id = $1
      WHERE c.distance_km <= $9
      ORDER BY (c.boost_until IS NOT NULL AND c.boost_until > now()) DESC,
               (th.action = 'superlike') DESC NULLS LAST,
               random()
      LIMIT $10`,
    [me.id, me.lat, me.lng, me.show_me, me.gender, me.min_age, me.max_age, myAge, me.max_distance_km, limit],
  );
  const photos = await photosFor(rows.map((r) => r.id));
  res.json(
    rows.map((u) => ({
      ...publicProfile(u, photos.get(u.id), u.distance_km),
      superlikedYou: u.their_action === 'superlike',
    })),
  );
});

// ---------- Swipe ----------
async function usage(userId: string) {
  const row = await one<{ likes: number; superlikes: number }>(
    `SELECT count(*) FILTER (WHERE action='like')::int likes,
            count(*) FILTER (WHERE action='superlike')::int superlikes
       FROM swipes WHERE swiper_id=$1 AND created_at > now() - interval '24 hours'`,
    [userId],
  );
  return row!;
}

r.get('/swipes/usage', async (req, res) => {
  const me = await one('SELECT is_premium, premium_until FROM users WHERE id=$1', [uid(req)]);
  const lim = isPremium(me) ? LIMITS.premium : LIMITS.free;
  const u = await usage(uid(req));
  res.json({
    likesLeft: lim.likesPerDay === Infinity ? null : Math.max(0, lim.likesPerDay - u.likes),
    superlikesLeft: Math.max(0, lim.superlikesPerDay - u.superlikes),
  });
});

r.post('/swipes', async (req, res) => {
  const { targetId, action } = parse(
    z.object({ targetId: z.string().uuid(), action: z.enum(['like', 'pass', 'superlike']) }),
    req.body,
  );
  const meId = uid(req);
  if (targetId === meId) throw new HttpError(400, 'Você não pode curtir a si mesmo');
  const target = await one('SELECT id, name, banned FROM users WHERE id=$1', [targetId]);
  if (!target || target.banned) throw new HttpError(404, 'Perfil não encontrado');
  if (await isBlockedEitherWay(meId, targetId)) throw new HttpError(404, 'Perfil não encontrado');

  const me = await one('SELECT id, name, is_premium, premium_until FROM users WHERE id=$1', [meId]);
  const lim = isPremium(me) ? LIMITS.premium : LIMITS.free;
  const u = await usage(meId);
  if (action === 'like' && u.likes >= lim.likesPerDay)
    throw new HttpError(429, 'Você usou todas as curtidas de hoje. Volte amanhã ou assine o Premium.', 'out_of_likes');
  if (action === 'superlike' && u.superlikes >= lim.superlikesPerDay)
    throw new HttpError(429, 'Sem Super Likes por hoje.', 'out_of_superlikes');

  const result = await tx(async (c) => {
    const ins = await c.query(
      'INSERT INTO swipes(swiper_id, swiped_id, action) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1',
      [meId, targetId, action],
    );
    if (!ins.rowCount) throw new HttpError(409, 'Você já avaliou este perfil');
    if (action === 'pass') return { matched: false as const };
    const theirs = await c.query(
      `SELECT 1 FROM swipes WHERE swiper_id=$1 AND swiped_id=$2 AND action IN ('like','superlike')`,
      [targetId, meId],
    );
    if (!theirs.rowCount) return { matched: false as const };
    const [a, b] = [meId, targetId].sort();
    const m = await c.query(
      `INSERT INTO matches(user_a, user_b) VALUES ($1,$2)
       ON CONFLICT (user_a, user_b) DO UPDATE SET unmatched_at = NULL, unmatched_by = NULL, created_at = now()
       RETURNING id, created_at`,
      [a, b],
    );
    return { matched: true as const, matchId: m.rows[0].id as string };
  });

  if (result.matched) {
    const photos = await photosFor([meId, targetId]);
    const full = await q('SELECT * FROM users WHERE id = ANY($1)', [[meId, targetId]]);
    const p = (id: string) => publicProfile(full.find((x) => x.id === id), photos.get(id));
    emitTo(targetId, 'match:new', { matchId: result.matchId, user: p(meId) });
    emitTo(meId, 'match:new', { matchId: result.matchId, user: p(targetId) });
    notify(targetId, 'Deu match! 🎉', `Você e ${me.name} se curtiram.`, { matchId: result.matchId });
    return res.json({ matched: true, matchId: result.matchId, user: p(targetId) });
  }
  if (action === 'superlike') notify(targetId, 'Alguém te deu um Super Like ⭐', 'Abra o app para descobrir quem é.');
  res.json({ matched: false });
});

// Desfazer o último swipe (Premium). Não desfaz se já virou match.
r.post('/swipes/rewind', async (req, res) => {
  const me = await one('SELECT is_premium, premium_until FROM users WHERE id=$1', [uid(req)]);
  if (!isPremium(me)) throw new HttpError(402, 'Voltar atrás é um recurso Premium', 'premium_required');
  const last = await one<{ swiped_id: string }>(
    `SELECT swiped_id FROM swipes WHERE swiper_id=$1 AND created_at > now() - interval '1 hour'
     ORDER BY created_at DESC LIMIT 1`,
    [uid(req)],
  );
  if (!last) throw new HttpError(404, 'Nada para desfazer');
  const [a, b] = [uid(req), last.swiped_id].sort();
  if (await one('SELECT 1 FROM matches WHERE user_a=$1 AND user_b=$2 AND unmatched_at IS NULL', [a, b]))
    throw new HttpError(409, 'Esse perfil já virou match');
  await q('DELETE FROM swipes WHERE swiper_id=$1 AND swiped_id=$2', [uid(req), last.swiped_id]);
  const u = await one('SELECT * FROM users WHERE id=$1', [last.swiped_id]);
  const photos = await photosFor([u.id]);
  res.json(publicProfile(u, photos.get(u.id)));
});

// Quem curtiu você (lista completa no Premium; contagem no grátis)
r.get('/likes', async (req, res) => {
  const me = await one('SELECT is_premium, premium_until FROM users WHERE id=$1', [uid(req)]);
  const rows = await q(
    `SELECT u.*, s.action, s.created_at AS liked_at
       FROM swipes s JOIN users u ON u.id = s.swiper_id
      WHERE s.swiped_id = $1 AND s.action IN ('like','superlike') AND NOT u.banned
        AND NOT EXISTS (SELECT 1 FROM swipes m WHERE m.swiper_id=$1 AND m.swiped_id=u.id)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
      ORDER BY s.created_at DESC LIMIT 100`,
    [uid(req)],
  );
  if (!isPremium(me)) return res.json({ count: rows.length, locked: true, users: [] });
  const photos = await photosFor(rows.map((r) => r.id));
  res.json({
    count: rows.length,
    locked: false,
    users: rows.map((u) => ({ ...publicProfile(u, photos.get(u.id)), superlikedYou: u.action === 'superlike' })),
  });
});

// Boost: aparece primeiro por 30 minutos (Premium, 1 por dia)
r.post('/boost', async (req, res) => {
  const me = await one('SELECT is_premium, premium_until, boost_until FROM users WHERE id=$1', [uid(req)]);
  if (!isPremium(me)) throw new HttpError(402, 'Boost é um recurso Premium', 'premium_required');
  if (me.boost_until && new Date(me.boost_until).getTime() > Date.now() - 23.5 * 3600_000)
    throw new HttpError(429, 'Você já usou seu Boost de hoje');
  const row = await one(`UPDATE users SET boost_until = now() + interval '30 minutes' WHERE id=$1 RETURNING boost_until`, [uid(req)]);
  res.json({ boostUntil: row.boost_until });
});

export default r;
