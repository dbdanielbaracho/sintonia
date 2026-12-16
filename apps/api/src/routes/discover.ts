// Descoberta, swipes e recursos de visibilidade — no modelo do Tinder.
import { Router } from 'express';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { HttpError, parse, ageFrom, type AuthedRequest } from '../lib.js';
import { DISTANCE_SQL, photosFor, publicProfile, isBlockedEitherWay } from '../profiles.js';
import { emitTo, notify } from '../realtime.js';
import { cfg } from '../settings.js';
import {
  has, requireFeature, requireEnabled, currentPlan, FREE_LIKES, SUPERLIKES_PER_WEEK, BOOSTS_PER_MONTH, TOP_PICKS_PER_DAY,
} from '../plans.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;

// Coordenadas de onde a pessoa está "procurando": Passaporte (Plus+) ou localização real.
export function searchPoint(me: any) {
  if (me.passport_lat != null && has(me, 'passport'))
    return { lat: me.passport_lat, lng: me.passport_lng, city: me.passport_city as string | null, passport: true };
  return { lat: me.lat, lng: me.lng, city: me.city as string | null, passport: false };
}

// Filtro comum: compatibilidade nos dois sentidos, bloqueios (inclusive contatos da agenda) e Incógnito.
function candidateSql(extraWhere = '') {
  return `
    SELECT u.*, ${DISTANCE_SQL('$2', '$3', 'COALESCE(u.passport_lat, u.lat)', 'COALESCE(u.passport_lng, u.lng)')} AS distance_km
      FROM users u
     WHERE u.id <> $1 AND u.onboarded AND u.discoverable AND NOT u.banned AND u.lat IS NOT NULL
       AND u.gender = ANY($4) AND $5 = ANY(u.show_me)
       AND date_part('year', age(u.birthdate)) BETWEEN $6 AND $7
       AND $8 BETWEEN u.min_age AND u.max_age
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1))
       AND NOT EXISTS (SELECT 1 FROM blocked_contacts bc WHERE bc.user_id = $1 AND bc.phone_hash = u.phone_hash)
       AND NOT EXISTS (SELECT 1 FROM blocked_contacts bc WHERE bc.user_id = u.id AND bc.phone_hash = $10)
       AND (NOT u.incognito OR EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = u.id AND s.swiped_id = $1 AND s.action <> 'pass'))
       ${extraWhere}`;
}
function candidateParams(me: any) {
  const pt = searchPoint(me);
  return [me.id, pt.lat, pt.lng, me.show_me, me.gender, me.min_age, me.max_age, ageFrom(me.birthdate), me.max_distance_km, me.phone_hash ?? ''];
}

async function loadMe(id: string) {
  const me = await one('SELECT * FROM users WHERE id=$1', [id]);
  if (!me?.onboarded) throw new HttpError(409, 'Complete seu perfil antes de descobrir pessoas', 'not_onboarded');
  return me;
}

// ---------- Pilha de perfis ----------
r.get('/discover', async (req, res) => {
  const me = await loadMe(uid(req));
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const rows = await q(
    `WITH c AS (${candidateSql('AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = $1 AND s.swiped_id = u.id)')})
     SELECT c.*, th.action AS their_action, th.priority AS their_priority, th.note AS their_note
       FROM c LEFT JOIN swipes th ON th.swiper_id = c.id AND th.swiped_id = $1
      WHERE c.distance_km <= $9
      ORDER BY (c.boost_until IS NOT NULL AND c.boost_until > now()) DESC,
               (th.action = 'superlike') DESC NULLS LAST,
               (th.priority) DESC NULLS LAST,
               random()
      LIMIT ${limit}`,
    candidateParams(me),
  );
  const photos = await photosFor(rows.map((r) => r.id));
  res.json(rows.map((u) => ({
    ...publicProfile(u, photos.get(u.id), u.distance_km),
    superlikedYou: u.their_action === 'superlike',
    note: u.their_action && u.their_action !== 'pass' ? u.their_note : null,
  })));
});

// ---------- Cotas ----------
async function usage(me: any) {
  const row = (await one<{ likes: number; first_like: string | null; superlikes: number; boosts: number }>(
    `SELECT
       (SELECT count(*)::int FROM swipes WHERE swiper_id=$1 AND action='like' AND created_at > now() - make_interval(hours => $2)) likes,
       (SELECT min(created_at) FROM swipes WHERE swiper_id=$1 AND action='like' AND created_at > now() - make_interval(hours => $2)) first_like,
       (SELECT count(*)::int FROM swipes WHERE swiper_id=$1 AND action='superlike' AND created_at > now() - interval '7 days') superlikes,
       (SELECT count(*)::int FROM boosts WHERE user_id=$1 AND source='plan' AND started_at > date_trunc('month', now())) boosts`,
    [me.id, cfg().limits.likesWindowHours],
  ))!;
  const unlimited = has(me, 'unlimitedLikes');
  return {
    plan: currentPlan(me),
    likesLeft: unlimited ? null : Math.max(0, FREE_LIKES() - row.likes),
    likesResetAt: unlimited || !row.first_like ? null : new Date(new Date(row.first_like).getTime() + cfg().limits.likesWindowHours * 3600_000).toISOString(),
    superlikesWeeklyLeft: Math.max(0, SUPERLIKES_PER_WEEK(me) - row.superlikes),
    superlikeCredits: me.superlike_credits as number,
    superlikesLeft: Math.max(0, SUPERLIKES_PER_WEEK(me) - row.superlikes) + me.superlike_credits,
    boostsMonthlyLeft: Math.max(0, BOOSTS_PER_MONTH(me) - row.boosts),
    boostCredits: me.boost_credits as number,
    boostUntil: me.boost_until && new Date(me.boost_until) > new Date() ? me.boost_until : null,
  };
}

r.get('/swipes/usage', async (req, res) => {
  res.json(await usage(await one('SELECT * FROM users WHERE id=$1', [uid(req)])));
});

// ---------- Swipe ----------
r.post('/swipes', async (req, res) => {
  const { targetId, action, note } = parse(
    z.object({
      targetId: z.string().uuid(),
      action: z.enum(['like', 'pass', 'superlike']),
      note: z.string().trim().min(1).max(cfg().limits.noteMaxChars).optional(),
    }),
    req.body,
  );
  const meId = uid(req);
  if (targetId === meId) throw new HttpError(400, 'Você não pode curtir a si mesmo');
  const target = await one('SELECT id, banned FROM users WHERE id=$1', [targetId]);
  if (!target || target.banned || (await isBlockedEitherWay(meId, targetId))) throw new HttpError(404, 'Perfil não encontrado');

  const me = await one('SELECT * FROM users WHERE id=$1', [meId]);
  if (note && action !== 'pass') requireFeature(me, 'messageBeforeMatch', 'Mandar mensagem antes do match é um recurso do Sintonia Platinum.');
  const u = await usage(me);
  if (action === 'like' && u.likesLeft === 0)
    throw new HttpError(429, 'Você usou todas as curtidas. Elas voltam em algumas horas — ou assine o Plus para curtidas ilimitadas.', 'out_of_likes');
  let useCredit = false;
  if (action === 'superlike') {
    requireEnabled('superlike');
    if (u.superlikesWeeklyLeft === 0) {
      if (u.superlikeCredits > 0) useCredit = true;
      else throw new HttpError(429, 'Sem Super Likes. Compre mais ou assine o Gold para ganhar 5 por semana.', 'out_of_superlikes');
    }
  }
  const priority = action !== 'pass' && has(me, 'priorityLikes');

  const result = await tx(async (c) => {
    const ins = await c.query(
      'INSERT INTO swipes(swiper_id, swiped_id, action, priority, note) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING 1',
      [meId, targetId, action, priority, action === 'pass' ? null : note ?? null],
    );
    if (!ins.rowCount) throw new HttpError(409, 'Você já avaliou este perfil');
    if (useCredit) await c.query('UPDATE users SET superlike_credits = superlike_credits - 1 WHERE id=$1', [meId]);
    const theirs = await c.query(
      `SELECT note FROM swipes WHERE swiper_id=$1 AND swiped_id=$2 AND action IN ('like','superlike')`,
      [targetId, meId],
    );
    if (action === 'pass') return { matched: false as const, missedMatch: !!theirs.rowCount };
    if (!theirs.rowCount) return { matched: false as const, missedMatch: false };
    const [a, b] = [meId, targetId].sort();
    const m = await c.query(
      `INSERT INTO matches(user_a, user_b) VALUES ($1,$2)
       ON CONFLICT (user_a, user_b) DO UPDATE SET unmatched_at = NULL, unmatched_by = NULL, created_at = now()
       RETURNING id`,
      [a, b],
    );
    const matchId = m.rows[0].id as string;
    // As mensagens enviadas antes do match viram o começo da conversa.
    for (const [sender, text] of [[targetId, theirs.rows[0].note], [meId, note]] as const) {
      if (text) await c.query('INSERT INTO messages(match_id, sender_id, body) VALUES ($1,$2,$3)', [matchId, sender, text]);
    }
    if (theirs.rows[0].note || note) await c.query('UPDATE matches SET last_message_at = now() WHERE id=$1', [matchId]);
    return { matched: true as const, matchId };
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
  res.json({ matched: false, missedMatch: result.missedMatch });
});

// Voltar atrás no último swipe (Plus+). Não desfaz match.
r.post('/swipes/rewind', async (req, res) => {
  const me = await one('SELECT * FROM users WHERE id=$1', [uid(req)]);
  requireFeature(me, 'rewind', 'Voltar atrás é um recurso do Sintonia Plus.');
  const last = await one<{ swiped_id: string; action: string; created_at: string }>(
    `SELECT swiped_id, action, created_at FROM swipes WHERE swiper_id=$1 ORDER BY created_at DESC LIMIT 1`,
    [uid(req)],
  );
  if (!last) throw new HttpError(404, 'Nada para desfazer');
  const [a, b] = [uid(req), last.swiped_id].sort();
  if (await one('SELECT 1 FROM matches WHERE user_a=$1 AND user_b=$2 AND unmatched_at IS NULL', [a, b]))
    throw new HttpError(409, 'Esse perfil já virou match');
  await q('DELETE FROM swipes WHERE swiper_id=$1 AND swiped_id=$2', [uid(req), last.swiped_id]);
  const u = await one('SELECT * FROM users WHERE id=$1', [last.swiped_id]);
  res.json(publicProfile(u, (await photosFor([u.id])).get(u.id)));
});

// ---------- Curtidas recebidas ("Curtidas" / Likes You) ----------
r.get('/likes', async (req, res) => {
  requireEnabled('likesYou');
  const me = await one('SELECT * FROM users WHERE id=$1', [uid(req)]);
  const rows = await q(
    `SELECT u.*, s.action, s.note, s.created_at AS liked_at
       FROM swipes s JOIN users u ON u.id = s.swiper_id
      WHERE s.swiped_id = $1 AND s.action IN ('like','superlike') AND NOT u.banned
        AND NOT EXISTS (SELECT 1 FROM swipes m WHERE m.swiper_id=$1 AND m.swiped_id=u.id)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
      ORDER BY s.action = 'superlike' DESC, s.created_at DESC LIMIT 100`,
    [uid(req)],
  );
  if (!has(me, 'likesYou')) return res.json({ count: rows.length, locked: true, users: [] });
  const photos = await photosFor(rows.map((r) => r.id));
  res.json({
    count: rows.length, locked: false,
    users: rows.map((u) => ({ ...publicProfile(u, photos.get(u.id)), superlikedYou: u.action === 'superlike', note: u.note })),
  });
});

// ---------- Destaques do dia (Top Picks) ----------
r.get('/top-picks', async (req, res) => {
  requireEnabled('topPicks');
  const me = await loadMe(uid(req));
  const today = new Date().toISOString().slice(0, 10);
  let picks = await q<{ pick_id: string; reason: string }>('SELECT pick_id, reason FROM top_picks WHERE user_id=$1 AND day=$2', [me.id, today]);
  if (!picks.length) {
    const rows = await q(
      `WITH c AS (${candidateSql()})
       SELECT c.id, c.interests, c.relationship_goal, c.verified, c.job, c.school,
              (SELECT count(*) FROM photos p WHERE p.user_id = c.id) AS n_photos
         FROM c WHERE c.distance_km <= $9
          AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = $1 AND s.swiped_id = c.id)
        LIMIT 300`,
      candidateParams(me),
    );
    const mine = new Set<string>(me.interests ?? []);
    const scored = rows.map((u) => {
      const shared = (u.interests ?? []).filter((i: string) => mine.has(i));
      const score = shared.length * 3 + (u.relationship_goal && u.relationship_goal === me.relationship_goal ? 3 : 0)
        + (u.verified ? 2 : 0) + Math.min(Number(u.n_photos), 6) * 0.5 + Math.random();
      const reason = shared.length ? `Em comum: ${shared.slice(0, 2).join(', ')}`
        : u.relationship_goal && u.relationship_goal === me.relationship_goal ? 'Procura o mesmo que você'
        : u.verified ? 'Perfil verificado' : u.job ? 'Perfil completo' : 'Escolhido para você';
      return { id: u.id as string, score, reason };
    }).sort((a, b) => b.score - a.score).slice(0, TOP_PICKS_PER_DAY());
    for (const s of scored)
      await q('INSERT INTO top_picks(user_id, pick_id, day, reason) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [me.id, s.id, today, s.reason]);
    picks = scored.map((s) => ({ pick_id: s.id, reason: s.reason }));
  }
  const pending = await q(
    `SELECT u.* FROM users u WHERE u.id = ANY($1) AND NOT u.banned
       AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id=$2 AND s.swiped_id=u.id)`,
    [picks.map((p) => p.pick_id), me.id],
  );
  const reasons = new Map(picks.map((p) => [p.pick_id, p.reason]));
  if (!has(me, 'topPicks')) return res.json({ count: pending.length, locked: true, users: [] });
  const photos = await photosFor(pending.map((u) => u.id));
  res.json({
    count: pending.length, locked: false,
    users: pending.map((u) => ({ ...publicProfile(u, photos.get(u.id)), reason: reasons.get(u.id) })),
  });
});

// ---------- Boost: aparece primeiro por 30 minutos ----------
r.post('/boost', async (req, res) => {
  requireEnabled('boost');
  const me = await one('SELECT * FROM users WHERE id=$1', [uid(req)]);
  const u = await usage(me);
  if (u.boostUntil) throw new HttpError(409, 'Seu Boost já está ativo');
  const source = u.boostsMonthlyLeft > 0 ? 'plan' : u.boostCredits > 0 ? 'credit' : null;
  if (!source) throw new HttpError(402, 'Você não tem Boosts. Compre um ou assine o Gold para ganhar 1 por mês.', 'out_of_boosts');
  const row = await tx(async (c) => {
    if (source === 'credit') await c.query('UPDATE users SET boost_credits = boost_credits - 1 WHERE id=$1', [me.id]);
    await c.query('INSERT INTO boosts(user_id, source) VALUES ($1,$2)', [me.id, source]);
    return (await c.query(`UPDATE users SET boost_until = now() + make_interval(mins => $2) WHERE id=$1 RETURNING boost_until`, [me.id, cfg().limits.boostMinutes])).rows[0];
  });
  res.json({ boostUntil: row.boost_until });
});

export default r;
