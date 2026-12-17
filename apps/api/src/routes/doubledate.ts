// Double Date (como no Tinder): a pessoa forma dupla com um amigo, as duplas deslizam outras duplas e,
// quando uma pessoa de cada dupla curte a outra dupla, abre um chat em grupo com as quatro pessoas.
import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { HttpError, parse, ageFrom, type AuthedRequest } from '../lib.js';
import { DISTANCE_SQL, photosFor, publicProfile } from '../profiles.js';
import { emitTo, notify } from '../realtime.js';
import { requireEnabled } from '../plans.js';
import { cfg } from '../settings.js';
import { isAllowedGif } from '../external.js';
import { checkAreYouSure } from './matches.js';
import { searchPoint } from './discover.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';
r.use((_req, _res, next) => { requireEnabled('doubleDate'); next(); });

const members = (p: { owner_id: string; friend_id: string | null }) => [p.owner_id, p.friend_id].filter(Boolean) as string[];

async function myPair(pairId: string, userId: string) {
  const p = await one(`SELECT * FROM dd_pairs WHERE id=$1 AND status='active' AND $2 IN (owner_id, friend_id)`, [pairId, userId]);
  if (!p) throw new HttpError(404, 'Dupla não encontrada');
  return p;
}

async function profilesOf(ids: string[], matched = false) {
  if (!ids.length) return new Map<string, any>();
  const rows = await q('SELECT * FROM users WHERE id = ANY($1)', [ids]);
  const photos = await photosFor(ids);
  return new Map(rows.map((u) => [u.id, publicProfile(u, photos.get(u.id), null, { matched })]));
}

const activeCount = async (userId: string) =>
  (await one<{ n: number }>(`SELECT count(*)::int n FROM dd_pairs WHERE status='active' AND $1 IN (owner_id, friend_id)`, [userId]))!.n;

// ---------- Minhas duplas e convites ----------
r.get('/pairs', async (req, res) => {
  const me = uid(req);
  const rows = await q(
    `SELECT * FROM dd_pairs WHERE status <> 'ended' AND (owner_id=$1 OR friend_id=$1) ORDER BY status='active' DESC, created_at DESC`,
    [me],
  );
  const friends = rows.filter((p) => p.status === 'active').map((p) => (p.owner_id === me ? p.friend_id : p.owner_id));
  const profiles = await profilesOf(friends, true);
  res.json({
    maxFriends: cfg().limits.doubleDateFriends,
    pairs: rows.filter((p) => p.status === 'active').map((p) => ({ id: p.id, friend: profiles.get(p.owner_id === me ? p.friend_id : p.owner_id) })),
    invite: rows.filter((p) => p.status === 'pending' && p.owner_id === me).map((p) => ({ code: p.invite_code, url: `${APP_URL}/double-date/convite/${p.invite_code}` }))[0] ?? null,
  });
});

r.post('/invite', async (req, res) => {
  const me = await one('SELECT id, onboarded FROM users WHERE id=$1', [uid(req)]);
  if (!me.onboarded) throw new HttpError(409, 'Complete seu perfil antes de convidar amigos', 'not_onboarded');
  if ((await activeCount(me.id)) >= cfg().limits.doubleDateFriends)
    throw new HttpError(409, `Você já tem ${cfg().limits.doubleDateFriends} amigos no Double Date. Desfaça uma dupla para convidar outro.`);
  let p = await one(`SELECT * FROM dd_pairs WHERE owner_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 1`, [me.id]);
  if (!p) p = await one(`INSERT INTO dd_pairs(owner_id, invite_code) VALUES ($1,$2) RETURNING *`, [me.id, crypto.randomBytes(8).toString('base64url')]);
  res.status(201).json({ code: p.invite_code, url: `${APP_URL}/double-date/convite/${p.invite_code}` });
});

r.get('/invite/:code', async (req, res) => {
  const p = await one(`SELECT * FROM dd_pairs WHERE invite_code=$1 AND status='pending'`, [String(req.params.code)]);
  if (!p) throw new HttpError(404, 'Convite inválido ou já usado');
  const inviter = (await profilesOf([p.owner_id])).get(p.owner_id);
  res.json({ code: p.invite_code, inviter: { id: inviter.id, name: inviter.name, age: inviter.age, photo: inviter.photos[0]?.url ?? null }, own: p.owner_id === uid(req) });
});

r.post('/invite/:code/accept', async (req, res) => {
  const meId = uid(req);
  const me = await one('SELECT id, name, onboarded FROM users WHERE id=$1', [meId]);
  if (!me.onboarded) throw new HttpError(409, 'Complete seu perfil antes de entrar no Double Date', 'not_onboarded');
  const pair = await tx(async (c) => {
    const p = (await c.query(`SELECT * FROM dd_pairs WHERE invite_code=$1 AND status='pending' FOR UPDATE`, [String(req.params.code)])).rows[0];
    if (!p) throw new HttpError(404, 'Convite inválido ou já usado');
    if (p.owner_id === meId) throw new HttpError(400, 'Esse é o seu próprio convite. Mande o link para um amigo.');
    const blocked = (await c.query('SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [meId, p.owner_id])).rowCount;
    if (blocked) throw new HttpError(404, 'Convite inválido ou já usado');
    const dup = (await c.query(`SELECT 1 FROM dd_pairs WHERE status='active' AND LEAST(owner_id, friend_id)=LEAST($1::uuid,$2::uuid) AND GREATEST(owner_id, friend_id)=GREATEST($1::uuid,$2::uuid)`, [meId, p.owner_id])).rowCount;
    if (dup) throw new HttpError(409, 'Vocês já são uma dupla');
    const max = cfg().limits.doubleDateFriends;
    for (const id of [meId, p.owner_id]) {
      const n = (await c.query(`SELECT count(*)::int n FROM dd_pairs WHERE status='active' AND $1 IN (owner_id, friend_id)`, [id])).rows[0].n;
      if (n >= max) throw new HttpError(409, id === meId ? `Você já tem ${max} amigos no Double Date.` : `Seu amigo já tem ${max} duplas no Double Date.`);
    }
    return (await c.query(`UPDATE dd_pairs SET friend_id=$2, status='active', accepted_at=now() WHERE id=$1 RETURNING *`, [p.id, meId])).rows[0];
  });
  emitTo(pair.owner_id, 'dd:pair', { pairId: pair.id });
  notify(pair.owner_id, 'doubleDate', 'Double Date 👯', `${me.name} aceitou seu convite. Agora vocês formam uma dupla!`, '/double-date');
  res.json({ pairId: pair.id });
});

r.delete('/pairs/:id', async (req, res) => {
  const p = await myPair(String(req.params.id), uid(req));
  await tx(async (c) => {
    await c.query(`UPDATE dd_pairs SET status='ended', ended_at=now() WHERE id=$1`, [p.id]);
    await c.query(`UPDATE dd_matches SET ended_at=now() WHERE ended_at IS NULL AND (pair_a=$1 OR pair_b=$1)`, [p.id]);
  });
  for (const id of members(p)) if (id !== uid(req)) emitTo(id, 'dd:pair', { pairId: p.id, ended: true });
  res.json({ ok: true });
});

r.delete('/invite', async (req, res) => {
  await q(`UPDATE dd_pairs SET status='ended', ended_at=now() WHERE owner_id=$1 AND status='pending'`, [uid(req)]);
  res.json({ ok: true });
});

// ---------- Deslizar duplas ----------
// Cada pessoa da outra dupla precisa combinar com as preferências de quem desliza (gênero, idade, distância)
// e vice-versa no gênero; ninguém bloqueado com ninguém.
r.get('/discover', async (req, res) => {
  const meId = uid(req);
  const pair = await myPair(String(req.query.pairId ?? ''), meId);
  const me = await one('SELECT * FROM users WHERE id=$1', [meId]);
  const pt = searchPoint(me);
  const mine = members(pair);
  const rows = await q<{ id: string; owner_id: string; friend_id: string; liked_you: boolean }>(
    `WITH ok AS (
       SELECT u.id, ${DISTANCE_SQL('$2', '$3', 'COALESCE(u.passport_lat, u.lat)', 'COALESCE(u.passport_lng, u.lng)')} AS d
         FROM users u
        WHERE u.onboarded AND u.discoverable AND NOT u.banned AND u.lat IS NOT NULL
          AND u.gender = ANY($4) AND $5 = ANY(u.show_me)
          AND date_part('year', age(u.birthdate)) BETWEEN $6 AND $7
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ANY($8) AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ANY($8)))
     )
     SELECT p.id, p.owner_id, p.friend_id,
            EXISTS (SELECT 1 FROM dd_swipes s WHERE s.swiper_pair = p.id AND s.swiped_pair = $10 AND s.action='like') AS liked_you
       FROM dd_pairs p
       JOIN ok a ON a.id = p.owner_id AND a.d <= $9
       JOIN ok b ON b.id = p.friend_id AND b.d <= $9
      WHERE p.status = 'active' AND p.id <> $10
        AND NOT (p.owner_id = ANY($8)) AND NOT (p.friend_id = ANY($8))
        AND NOT EXISTS (SELECT 1 FROM dd_swipes s WHERE s.swiper_pair = $10 AND s.swiped_pair = p.id AND s.swiper_user = $1)
        AND NOT EXISTS (SELECT 1 FROM dd_matches m WHERE m.ended_at IS NULL AND ((m.pair_a=p.id AND m.pair_b=$10) OR (m.pair_b=p.id AND m.pair_a=$10)))
      ORDER BY liked_you DESC, random()
      LIMIT 20`,
    [meId, pt.lat, pt.lng, me.show_me, me.gender, me.min_age, me.max_age, mine, me.max_distance_km, pair.id],
  );
  const profiles = await profilesOf(rows.flatMap((p) => [p.owner_id, p.friend_id]));
  void ageFrom;
  res.json(rows.map((p) => ({ pairId: p.id, likedYou: p.liked_you, members: [profiles.get(p.owner_id), profiles.get(p.friend_id)] })));
});

r.post('/swipes', async (req, res) => {
  const meId = uid(req);
  const { pairId, targetPairId, action } = parse(z.object({ pairId: z.string().uuid(), targetPairId: z.string().uuid(), action: z.enum(['like', 'pass']) }), req.body);
  const pair = await myPair(pairId, meId);
  const target = await one(`SELECT * FROM dd_pairs WHERE id=$1 AND status='active'`, [targetPairId]);
  if (!target || target.id === pair.id) throw new HttpError(404, 'Dupla não encontrada');
  if (members(target).some((id) => members(pair).includes(id))) throw new HttpError(400, 'Essa dupla tem alguém da sua dupla');

  const result = await tx(async (c) => {
    await c.query(
      `INSERT INTO dd_swipes(swiper_pair, swiped_pair, swiper_user, action) VALUES ($1,$2,$3,$4)
       ON CONFLICT (swiper_pair, swiped_pair, swiper_user) DO UPDATE SET action=EXCLUDED.action, created_at=now()`,
      [pair.id, target.id, meId, action],
    );
    if (action === 'pass') return null;
    const theyLiked = (await c.query(`SELECT 1 FROM dd_swipes WHERE swiper_pair=$1 AND swiped_pair=$2 AND action='like'`, [target.id, pair.id])).rowCount;
    if (!theyLiked) return null;
    const [a, b] = [pair.id, target.id].sort();
    const m = await c.query(
      `INSERT INTO dd_matches(pair_a, pair_b) VALUES ($1,$2)
       ON CONFLICT (pair_a, pair_b) DO UPDATE SET ended_at=NULL, created_at=now() RETURNING id`,
      [a, b],
    );
    return m.rows[0].id as string;
  });

  const friend = members(pair).find((id) => id !== meId)!;
  if (!result) {
    if (action === 'like') emitTo(friend, 'dd:liked', { pairId: pair.id, targetPairId: target.id });
    return res.json({ matched: false });
  }
  const all = [...members(pair), ...members(target)];
  const profiles = await profilesOf(all, true);
  for (const id of all) {
    emitTo(id, 'dd:match', { matchId: result, members: all.filter((x) => x !== id).map((x) => profiles.get(x)) });
    if (id !== meId) notify(id, 'doubleDate', 'Deu match no Double Date! 👯', 'Abra o chat em grupo e combinem o encontro.', `/double-date/chat/${result}`);
  }
  res.json({ matched: true, matchId: result, members: all.filter((x) => x !== meId).map((x) => profiles.get(x)) });
});

// ---------- Chat em grupo ----------
async function loadDdMatch(matchId: string, userId: string) {
  const m = await one(
    `SELECT m.*, pa.owner_id a1, pa.friend_id a2, pb.owner_id b1, pb.friend_id b2
       FROM dd_matches m JOIN dd_pairs pa ON pa.id=m.pair_a JOIN dd_pairs pb ON pb.id=m.pair_b
      WHERE m.id=$1 AND m.ended_at IS NULL AND $2 IN (pa.owner_id, pa.friend_id, pb.owner_id, pb.friend_id)`,
    [matchId, userId],
  );
  if (!m) throw new HttpError(404, 'Conversa não encontrada');
  return { ...m, all: [m.a1, m.a2, m.b1, m.b2] as string[] };
}

const serialize = (x: any) => ({ id: x.id, matchId: x.match_id, senderId: x.sender_id, body: x.body, gifUrl: x.gif_url, flagged: !!x.flagged, createdAt: x.created_at });

r.get('/matches', async (req, res) => {
  const me = uid(req);
  const rows = await q(
    `SELECT m.id, m.created_at, m.last_message_at, pa.owner_id a1, pa.friend_id a2, pb.owner_id b1, pb.friend_id b2,
            lm.body last_body, lm.gif_url last_gif, lm.sender_id last_sender, lm.created_at last_at,
            (SELECT count(*)::int FROM dd_messages x WHERE x.match_id=m.id AND x.sender_id<>$1
               AND x.created_at > COALESCE((SELECT read_at FROM dd_reads r WHERE r.match_id=m.id AND r.user_id=$1), 'epoch')) unread
       FROM dd_matches m JOIN dd_pairs pa ON pa.id=m.pair_a JOIN dd_pairs pb ON pb.id=m.pair_b
       LEFT JOIN LATERAL (SELECT body, gif_url, sender_id, created_at FROM dd_messages WHERE match_id=m.id ORDER BY created_at DESC LIMIT 1) lm ON true
      WHERE m.ended_at IS NULL AND $1 IN (pa.owner_id, pa.friend_id, pb.owner_id, pb.friend_id)
      ORDER BY COALESCE(m.last_message_at, m.created_at) DESC`,
    [me],
  );
  const profiles = await profilesOf([...new Set(rows.flatMap((r) => [r.a1, r.a2, r.b1, r.b2]))], true);
  res.json(rows.map((r) => ({
    matchId: r.id,
    matchedAt: r.created_at,
    members: [r.a1, r.a2, r.b1, r.b2].filter((x) => x !== me).map((x) => profiles.get(x)),
    lastMessage: r.last_at ? { body: r.last_body || '🎞️ GIF', mine: r.last_sender === me, createdAt: r.last_at } : null,
    unread: r.unread,
  })));
});

r.get('/matches/:id/messages', async (req, res) => {
  const m = await loadDdMatch(String(req.params.id), uid(req));
  const rows = await q(`SELECT * FROM dd_messages WHERE match_id=$1 ORDER BY created_at DESC LIMIT 100`, [m.id]);
  const profiles = await profilesOf(m.all, true);
  res.json({ matchId: m.id, members: m.all.map((x: string) => profiles.get(x)), me: uid(req), messages: rows.reverse().map(serialize) });
});

r.post('/matches/:id/messages', async (req, res) => {
  const me = uid(req);
  const m = await loadDdMatch(String(req.params.id), me);
  const { body, gifUrl, confirm } = parse(
    z.object({ body: z.string().trim().max(5000).default(''), gifUrl: z.string().url().max(500).optional(), confirm: z.boolean().optional() })
      .refine((v) => v.body.length > 0 || v.gifUrl, 'mensagem vazia'),
    req.body ?? {},
  );
  if (gifUrl && !isAllowedGif(gifUrl)) throw new HttpError(400, 'GIF inválido');
  if (gifUrl) requireEnabled('gifs');
  if (body.length > cfg().limits.messageMaxChars) throw new HttpError(400, `A mensagem pode ter até ${cfg().limits.messageMaxChars} caracteres`);
  const flagged = checkAreYouSure(body, confirm);
  const msg = await one('INSERT INTO dd_messages(match_id, sender_id, body, gif_url, flagged) VALUES ($1,$2,$3,$4,$5) RETURNING *', [m.id, me, body, gifUrl ?? null, flagged]);
  await q('UPDATE dd_matches SET last_message_at=now() WHERE id=$1', [m.id]);
  await q('INSERT INTO dd_reads(match_id, user_id) VALUES ($1,$2) ON CONFLICT (match_id, user_id) DO UPDATE SET read_at=now()', [m.id, me]);
  const out = serialize(msg);
  const sender = await one('SELECT name FROM users WHERE id=$1', [me]);
  for (const id of m.all) {
    emitTo(id, 'dd:message', out);
    if (id !== me) notify(id, 'messages', `${sender.name} (Double Date)`, body ? body.slice(0, 120) : 'Enviou um GIF', `/double-date/chat/${m.id}`);
  }
  res.status(201).json(out);
});

r.post('/matches/:id/read', async (req, res) => {
  const m = await loadDdMatch(String(req.params.id), uid(req));
  await q('INSERT INTO dd_reads(match_id, user_id) VALUES ($1,$2) ON CONFLICT (match_id, user_id) DO UPDATE SET read_at=now()', [m.id, uid(req)]);
  res.json({ ok: true });
});

// Sair da conversa encerra o match entre as duplas (como desfazer match).
r.delete('/matches/:id', async (req, res) => {
  const m = await loadDdMatch(String(req.params.id), uid(req));
  await q('UPDATE dd_matches SET ended_at=now() WHERE id=$1', [m.id]);
  for (const id of m.all) if (id !== uid(req)) emitTo(id, 'dd:match-removed', { matchId: m.id });
  res.json({ ok: true });
});

export default r;
