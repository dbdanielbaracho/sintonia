// Matchmaker (como no Tinder): a pessoa abre uma sessão e manda um link para até 15 amigos. Por 24 horas,
// os amigos — com conta ou como convidados — veem perfis da descoberta dela e recomendam quem combina.
// Eles não deslizam nem mandam mensagem por ela: as recomendações aparecem primeiro na pilha, com o nome de quem indicou.
import { Router } from 'express';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, verifyAccess, type AuthedRequest } from '../lib.js';
import { photosFor, publicProfile, isBlockedEitherWay } from '../profiles.js';
import { emitTo, notify } from '../realtime.js';
import { enabled, requireEnabled } from '../plans.js';
import { cfg } from '../settings.js';
import { candidateSql, candidateParams } from './discover.js';
import { APP_URL } from './dates.js';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const linkOf = (code: string) => `${APP_URL}/cupido/${code}`;
const ACTIVE = `ended_at IS NULL AND expires_at > now()`;

async function activeSession(userId: string) {
  return one(`SELECT * FROM mm_sessions WHERE user_id=$1 AND ${ACTIVE} ORDER BY created_at DESC LIMIT 1`, [userId]);
}

// ---------- Dono da sessão (logado) ----------
const owner = Router();
const uid = (req: any) => (req as AuthedRequest).userId;
owner.use((_req, _res, next) => { requireEnabled('matchmaker'); next(); });

owner.get('/', async (req, res) => {
  const me = uid(req);
  const s = await activeSession(me);
  const friends = s
    ? await q(
      `SELECT mm.id, mm.name, mm.created_at, count(v.*) FILTER (WHERE v.action='like')::int AS likes
         FROM mm_matchmakers mm LEFT JOIN mm_votes v ON v.matchmaker_id = mm.id
        WHERE mm.session_id=$1 GROUP BY mm.id ORDER BY mm.created_at`,
      [s.id],
    )
    : [];
  // Recomendações ainda não avaliadas (as que a pessoa já deslizou somem da lista).
  const recs = await q(
    `SELECT v.profile_id, array_agg(DISTINCT mm.name) AS names, max(v.created_at) AS at
       FROM mm_votes v JOIN mm_matchmakers mm ON mm.id = v.matchmaker_id JOIN mm_sessions ss ON ss.id = mm.session_id
       JOIN users u ON u.id = v.profile_id
      WHERE ss.user_id=$1 AND v.action='like' AND u.onboarded AND NOT u.banned
        AND NOT EXISTS (SELECT 1 FROM swipes sw WHERE sw.swiper_id=$1 AND sw.swiped_id=v.profile_id)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=v.profile_id) OR (b.blocker_id=v.profile_id AND b.blocked_id=$1))
      GROUP BY v.profile_id ORDER BY at DESC LIMIT 50`,
    [me],
  );
  const users = recs.length ? await q('SELECT * FROM users WHERE id = ANY($1)', [recs.map((x) => x.profile_id)]) : [];
  const photos = await photosFor(recs.map((x) => x.profile_id));
  res.json({
    maxFriends: cfg().limits.matchmakerMaxFriends,
    hours: cfg().limits.matchmakerHours,
    session: s ? { code: s.code, url: linkOf(s.code), expiresAt: s.expires_at, focusId: s.focus_id } : null,
    friends: friends.map((f) => ({ id: f.id, name: f.name, likes: f.likes, joinedAt: f.created_at })),
    recommendations: recs.map((x) => {
      const u = users.find((y) => y.id === x.profile_id);
      return { profile: publicProfile(u, photos.get(u.id)), by: x.names };
    }),
  });
});

// Abre (ou reaproveita) a sessão. focusId: "pedir opinião" sobre um perfil específico — ele aparece primeiro para os amigos.
owner.post('/session', async (req, res) => {
  const { focusId } = parse(z.object({ focusId: z.string().uuid().optional() }), req.body ?? {});
  const me = await one('SELECT id, onboarded FROM users WHERE id=$1', [uid(req)]);
  if (!me.onboarded) throw new HttpError(409, 'Complete seu perfil antes de chamar amigos', 'not_onboarded');
  if (focusId) {
    const t = await one('SELECT id FROM users WHERE id=$1 AND onboarded AND NOT banned', [focusId]);
    if (!t || focusId === me.id || (await isBlockedEitherWay(me.id, focusId))) throw new HttpError(404, 'Perfil não encontrado');
  }
  let s = await activeSession(me.id);
  if (s && focusId) s = await one('UPDATE mm_sessions SET focus_id=$2 WHERE id=$1 RETURNING *', [s.id, focusId]);
  if (!s) {
    s = await one(
      `INSERT INTO mm_sessions(user_id, code, focus_id, expires_at) VALUES ($1,$2,$3, now() + make_interval(hours => $4)) RETURNING *`,
      [me.id, crypto.randomBytes(9).toString('base64url'), focusId ?? null, cfg().limits.matchmakerHours],
    );
  }
  res.status(201).json({ code: s.code, url: linkOf(s.code), expiresAt: s.expires_at, focusId: s.focus_id });
});

owner.delete('/session', async (req, res) => {
  await q(`UPDATE mm_sessions SET ended_at=now() WHERE user_id=$1 AND ${ACTIVE}`, [uid(req)]);
  res.json({ ok: true });
});

// ---------- Amigos (link público, sem precisar de conta) ----------
const guest = Router();
guest.use(rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false }));
guest.use((_req, _res, next) => { if (!enabled('matchmaker')) throw new HttpError(404, 'Link inválido'); next(); });

const viewerId = (req: any) => {
  const h = String(req.headers.authorization ?? '');
  if (!h.startsWith('Bearer ')) return null;
  try { return verifyAccess(h.slice(7)); } catch { return null; }
};

async function sessionByCode(code: string) {
  const s = await one(`SELECT s.*, (s.ended_at IS NULL AND s.expires_at > now()) AS active FROM mm_sessions s WHERE code=$1`, [code]);
  if (!s) throw new HttpError(404, 'Link inválido');
  return s;
}
async function matchmakerOf(req: any, s: any) {
  const token = String(req.headers['x-mm-token'] ?? '');
  const mm = token ? await one('SELECT * FROM mm_matchmakers WHERE token_hash=$1 AND session_id=$2', [sha(token), s.id]) : null;
  if (!mm) throw new HttpError(401, 'Entre com seu nome para continuar', 'mm_join');
  if (!s.active) throw new HttpError(410, 'Esta sessão do Matchmaker terminou.', 'mm_expired');
  return mm;
}

guest.get('/:code', async (req, res) => {
  const s = await sessionByCode(String(req.params.code));
  const u = await one('SELECT * FROM users WHERE id=$1', [s.user_id]);
  const p = publicProfile(u, (await photosFor([u.id])).get(u.id));
  const count = (await one<{ n: number }>('SELECT count(*)::int n FROM mm_matchmakers WHERE session_id=$1', [s.id]))!.n;
  const token = String(req.headers['x-mm-token'] ?? '');
  const mm = token ? await one('SELECT name FROM mm_matchmakers WHERE token_hash=$1 AND session_id=$2', [sha(token), s.id]) : null;
  res.json({
    owner: { name: p.name, age: p.age, photo: p.photos[0]?.url ?? null },
    active: !!s.active && !u.banned,
    expiresAt: s.expires_at,
    full: count >= cfg().limits.matchmakerMaxFriends,
    joinedAs: mm?.name ?? null,
    own: viewerId(req) === s.user_id,
  });
});

guest.post('/:code/join', async (req, res) => {
  const s = await sessionByCode(String(req.params.code));
  if (!s.active) throw new HttpError(410, 'Esta sessão do Matchmaker terminou.', 'mm_expired');
  const viewer = viewerId(req);
  if (viewer === s.user_id) throw new HttpError(400, 'Esse é o seu próprio link. Mande para um amigo.');
  let { name } = parse(z.object({ name: z.string().trim().max(40).optional() }), req.body ?? {});
  if (viewer) {
    if (await isBlockedEitherWay(viewer, s.user_id)) throw new HttpError(404, 'Link inválido');
    name ||= (await one('SELECT name FROM users WHERE id=$1', [viewer]))?.name;
  }
  if (!name || name.length < 2) throw new HttpError(400, 'Diga seu nome para seu amigo saber quem recomendou');
  const max = cfg().limits.matchmakerMaxFriends;
  const token = crypto.randomBytes(24).toString('base64url');
  const ins = await one(
    `INSERT INTO mm_matchmakers(session_id, name, token_hash, user_id)
     SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM mm_matchmakers WHERE session_id=$1) < $5 RETURNING id`,
    [s.id, name, sha(token), viewer, max],
  );
  if (!ins) throw new HttpError(409, `Esta sessão já tem ${max} amigos.`, 'mm_full');
  res.status(201).json({ token, name });
});

// Perfis para o amigo avaliar: a mesma descoberta da pessoa (idade, distância, gênero), sem quem ela já deslizou.
guest.get('/:code/deck', async (req, res) => {
  const s = await sessionByCode(String(req.params.code));
  const mm = await matchmakerOf(req, s);
  const ownerRow = await one('SELECT * FROM users WHERE id=$1', [s.user_id]);
  const params: unknown[] = candidateParams(ownerRow);
  params.push(mm.id, mm.user_id, s.focus_id);
  const rows = await q(
    `WITH c AS (${candidateSql(`
        AND NOT u.incognito
        AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = $1 AND s.swiped_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM mm_votes v WHERE v.matchmaker_id = $11 AND v.profile_id = u.id)
        AND ($12::uuid IS NULL OR u.id <> $12)`)})
     SELECT * FROM c WHERE c.distance_km <= $9 OR c.id = $13
      ORDER BY (c.id = $13) DESC NULLS LAST, random() LIMIT 10`,
    params,
  );
  const photos = await photosFor(rows.map((u) => u.id));
  res.json(rows.map((u) => ({ ...publicProfile(u, photos.get(u.id), u.distance_km), askedAbout: u.id === s.focus_id })));
});

guest.post('/:code/vote', async (req, res) => {
  const { profileId, action } = parse(z.object({ profileId: z.string().uuid(), action: z.enum(['like', 'pass']) }), req.body);
  const s = await sessionByCode(String(req.params.code));
  const mm = await matchmakerOf(req, s);
  const t = await one('SELECT id FROM users WHERE id=$1 AND onboarded AND NOT banned AND discoverable', [profileId]);
  if (!t || profileId === s.user_id || (await isBlockedEitherWay(s.user_id, profileId))) throw new HttpError(404, 'Perfil não encontrado');
  const ins = await one(
    `INSERT INTO mm_votes(matchmaker_id, profile_id, action) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1`,
    [mm.id, profileId, action],
  );
  if (ins && action === 'like') {
    emitTo(s.user_id, 'mm:recommendation', { by: mm.name, profileId });
    // Uma notificação a cada 10 minutos por amigo, para não lotar o celular.
    const ok = await one(
      `UPDATE mm_matchmakers SET last_push_at=now() WHERE id=$1 AND (last_push_at IS NULL OR last_push_at < now() - interval '10 minutes') RETURNING id`,
      [mm.id],
    );
    if (ok) notify(s.user_id, 'matchmaker', `💘 ${mm.name} recomendou alguém`, 'Seu amigo está fazendo o Matchmaker. Veja quem ele indicou na sua pilha.', '/');
  }
  res.json({ ok: true });
});

export { owner as matchmakerRoutes, guest as matchmakerGuestRoutes };
