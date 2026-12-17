import { Router } from 'express';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, type AuthedRequest } from '../lib.js';
import { photosFor, publicProfile } from '../profiles.js';
import { emitTo, notify } from '../realtime.js';
import { has, requireEnabled } from '../plans.js';
import { cfg } from '../settings.js';
import { isAllowedGif } from '../external.js';
import { isOffensive } from '../offensive.js';
import { enabled } from '../plans.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;

export async function loadMatch(matchId: string, userId: string) {
  const m = await one(
    `SELECT * FROM matches WHERE id=$1 AND (user_a=$2 OR user_b=$2) AND unmatched_at IS NULL`,
    [matchId, userId],
  );
  if (!m) throw new HttpError(404, 'Match não encontrado');
  return { ...m, otherId: m.user_a === userId ? m.user_b : m.user_a } as any;
}

r.get('/', async (req, res) => {
  const me = uid(req);
  const rows = await q(
    `SELECT m.id AS match_id, m.created_at AS matched_at, m.last_message_at, u.*,
            lm.body AS last_body, lm.sender_id AS last_sender, lm.created_at AS last_at,
            (SELECT count(*)::int FROM messages x WHERE x.match_id = m.id AND x.sender_id <> $1 AND x.read_at IS NULL) AS unread
       FROM matches m
       JOIN users u ON u.id = CASE WHEN m.user_a = $1 THEN m.user_b ELSE m.user_a END
       LEFT JOIN LATERAL (SELECT body, sender_id, created_at FROM messages WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1) lm ON true
      WHERE (m.user_a = $1 OR m.user_b = $1) AND m.unmatched_at IS NULL AND NOT u.banned
      ORDER BY COALESCE(m.last_message_at, m.created_at) DESC`,
    [me],
  );
  const photos = await photosFor(rows.map((r) => r.id));
  res.json(
    rows.map((r) => ({
      matchId: r.match_id,
      matchedAt: r.matched_at,
      user: publicProfile(r, photos.get(r.id), null, { matched: true }),
      lastMessage: r.last_at ? { body: r.last_body || '🎞️ GIF', mine: r.last_sender === me, createdAt: r.last_at } : null,
      unread: r.unread,
    })),
  );
});

r.delete('/:id', async (req, res) => {
  const m = await loadMatch(String(req.params.id), uid(req));
  await q('UPDATE matches SET unmatched_at=now(), unmatched_by=$2 WHERE id=$1', [m.id, uid(req)]);
  emitTo(m.otherId, 'match:removed', { matchId: m.id });
  res.json({ ok: true });
});

r.get('/:id/messages', async (req, res) => {
  const m = await loadMatch(String(req.params.id), uid(req));
  const before = typeof req.query.before === 'string' ? req.query.before : null;
  const rows = await q(
    `SELECT id, sender_id, body, gif_url, created_at, read_at, flagged FROM messages
      WHERE match_id=$1 AND ($2::timestamptz IS NULL OR created_at < $2)
      ORDER BY created_at DESC LIMIT 50`,
    [m.id, before],
  );
  const other = await one('SELECT * FROM users WHERE id=$1', [m.otherId]);
  const me = await one('SELECT plan, plan_until FROM users WHERE id=$1', [uid(req)]);
  // Confirmação de leitura ("Visto") é do Platinum, como no Tinder.
  const receipts = has(me, 'readReceipts');
  res.json({
    matchId: m.id,
    user: publicProfile(other, (await photosFor([other.id])).get(other.id), null, { matched: true }),
    readReceipts: receipts,
    messages: rows.reverse().map((x) => serializeMsg(x, receipts || x.sender_id !== uid(req))),
  });
});

export function serializeMsg(m: any, showRead = true) {
  return { id: m.id, matchId: m.match_id, senderId: m.sender_id, body: m.body, gifUrl: m.gif_url ?? null, createdAt: m.created_at, readAt: showRead ? m.read_at : null, flagged: !!m.flagged };
}

// "Tem certeza?": mensagem ofensiva só sai se a pessoa confirmar. Confirmada, vai marcada para quem recebe
// ver "Isso te incomodou?" com o atalho para denunciar.
export function checkAreYouSure(body: string, confirm: unknown) {
  if (!enabled('areYouSure') || !isOffensive(body)) return false;
  if (confirm !== true) throw new HttpError(422, 'Essa mensagem pode ser ofensiva. Tem certeza de que quer enviar?', 'are_you_sure');
  return true;
}

export async function sendMessage(matchId: string, senderId: string, rawBody: unknown, rawGif?: unknown, confirm?: unknown) {
  const { body, gifUrl } = parse(
    z.object({ body: z.string().trim().max(5000).default(''), gifUrl: z.string().url().max(500).optional() })
      .refine((v) => v.body.length > 0 || v.gifUrl, 'mensagem vazia'),
    { body: rawBody ?? '', gifUrl: rawGif || undefined },
  );
  if (gifUrl && !isAllowedGif(gifUrl)) throw new HttpError(400, 'GIF inválido');
  if (gifUrl) requireEnabled('gifs');
  if (body.length > cfg().limits.messageMaxChars) throw new HttpError(400, `A mensagem pode ter até ${cfg().limits.messageMaxChars} caracteres`);
  const m = await loadMatch(matchId, senderId);
  const flagged = checkAreYouSure(body, confirm);
  const msg = await one(
    'INSERT INTO messages(match_id, sender_id, body, gif_url, flagged) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [m.id, senderId, body, gifUrl ?? null, flagged],
  );
  await q('UPDATE matches SET last_message_at = now() WHERE id=$1', [m.id]);
  const out = serializeMsg(msg);
  emitTo(m.otherId, 'message:new', out);
  emitTo(senderId, 'message:new', out);
  const sender = await one('SELECT name FROM users WHERE id=$1', [senderId]);
  notify(m.otherId, 'messages', sender.name, body ? body.slice(0, 120) : 'Enviou um GIF', `/chat/${m.id}`);
  return out;
}

r.post('/:id/messages', async (req, res) => {
  res.status(201).json(await sendMessage(String(req.params.id), uid(req), req.body?.body, req.body?.gifUrl, req.body?.confirm));
});

export async function markRead(matchId: string, userId: string) {
  const m = await loadMatch(matchId, userId);
  const rows = await q(
    `UPDATE messages SET read_at = now() WHERE match_id=$1 AND sender_id<>$2 AND read_at IS NULL RETURNING id`,
    [m.id, userId],
  );
  const sender = await one('SELECT plan, plan_until FROM users WHERE id=$1', [m.otherId]);
  if (rows.length && has(sender, 'readReceipts')) emitTo(m.otherId, 'message:read', { matchId: m.id, at: new Date().toISOString() });
  return rows.length;
}

r.post('/:id/read', async (req, res) => {
  res.json({ updated: await markRead(String(req.params.id), uid(req)) });
});

export default r;
