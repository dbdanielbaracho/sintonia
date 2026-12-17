import { Router } from 'express';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, requireAdmin, type AuthedRequest } from '../lib.js';
import { photosFor, publicProfile, recomputeOnboarded } from '../profiles.js';
import { emitTo } from '../realtime.js';
import { deletePhoto, readPhoto } from '../storage.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;

async function blockUser(me: string, other: string) {
  await q('INSERT INTO blocks(blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [me, other]);
  const [a, b] = [me, other].sort();
  const m = await one(
    `UPDATE matches SET unmatched_at = now(), unmatched_by = $3
      WHERE user_a=$1 AND user_b=$2 AND unmatched_at IS NULL RETURNING id`,
    [a, b, me],
  );
  if (m) emitTo(other, 'match:removed', { matchId: m.id });
}

r.post('/blocks', async (req, res) => {
  const { userId } = parse(z.object({ userId: z.string().uuid() }), req.body);
  if (userId === uid(req)) throw new HttpError(400, 'Inválido');
  await blockUser(uid(req), userId);
  res.json({ ok: true });
});

r.get('/blocks', async (req, res) => {
  const rows = await q(
    'SELECT u.* FROM blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=$1 ORDER BY b.created_at DESC',
    [uid(req)],
  );
  const photos = await photosFor(rows.map((r) => r.id));
  res.json(rows.map((u) => publicProfile(u, photos.get(u.id))));
});

r.delete('/blocks/:userId', async (req, res) => {
  await q('DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2', [uid(req), req.params.userId]);
  res.json({ ok: true });
});

export const REPORT_REASONS = ['fake', 'inappropriate_photos', 'harassment', 'spam', 'underage', 'scam', 'other'] as const;

r.post('/reports', async (req, res) => {
  const body = parse(
    z.object({ userId: z.string().uuid(), reason: z.enum(REPORT_REASONS), details: z.string().max(1000).default('') }),
    req.body,
  );
  if (body.userId === uid(req)) throw new HttpError(400, 'Inválido');
  if (!(await one('SELECT 1 FROM users WHERE id=$1', [body.userId]))) throw new HttpError(404, 'Usuário não encontrado');
  await q('INSERT INTO reports(reporter_id, reported_id, reason, details) VALUES ($1,$2,$3,$4)', [
    uid(req), body.userId, body.reason, body.details,
  ]);
  await blockUser(uid(req), body.userId); // denunciar também bloqueia
  res.status(201).json({ ok: true });
});

// ---------- Moderação (admin) ----------
r.get('/admin/stats', requireAdmin, async (_req, res) => {
  const s = await one(`SELECT
      (SELECT count(*)::int FROM users) users,
      (SELECT count(*)::int FROM users WHERE last_active_at > now() - interval '1 day') active_24h,
      (SELECT count(*)::int FROM matches) matches,
      (SELECT count(*)::int FROM messages) messages,
      (SELECT count(*)::int FROM reports WHERE status='open') open_reports,
      (SELECT count(*)::int FROM users WHERE plan <> 'free' AND (plan_until IS NULL OR plan_until > now())) premium,
      (SELECT count(*)::int FROM verifications WHERE status='pending' AND selfie_key IS NOT NULL) pending_verifications`);
  res.json(s);
});

r.get('/admin/reports', requireAdmin, async (req, res) => {
  const status = String(req.query.status ?? 'open');
  const rows = await q(
    `SELECT r.*, ru.name AS reported_name, ru.email AS reported_email, ru.banned AS reported_banned,
            rp.name AS reporter_name,
            (SELECT count(*)::int FROM reports x WHERE x.reported_id = r.reported_id) AS total_reports
       FROM reports r JOIN users ru ON ru.id=r.reported_id JOIN users rp ON rp.id=r.reporter_id
      WHERE r.status=$1 ORDER BY r.created_at DESC LIMIT 200`,
    [status],
  );
  const photos = await photosFor(rows.map((r) => r.reported_id));
  res.json(rows.map((r) => ({ ...r, reported_photos: photos.get(r.reported_id) ?? [] })));
});

r.post('/admin/reports/:id', requireAdmin, async (req, res) => {
  const { action } = parse(z.object({ action: z.enum(['dismiss', 'ban']) }), req.body);
  const rep = await one('SELECT * FROM reports WHERE id=$1', [req.params.id]);
  if (!rep) throw new HttpError(404, 'Denúncia não encontrada');
  if (action === 'ban') {
    await q('UPDATE users SET banned=true WHERE id=$1', [rep.reported_id]);
    await q('UPDATE refresh_tokens SET revoked=true WHERE user_id=$1', [rep.reported_id]);
    await q(`UPDATE reports SET status='actioned', resolved_by=$2 WHERE reported_id=$1 AND status='open'`, [rep.reported_id, uid(req)]);
    emitTo(rep.reported_id, 'account:banned', {});
  } else {
    await q(`UPDATE reports SET status='dismissed', resolved_by=$2 WHERE id=$1`, [rep.id, uid(req)]);
  }
  res.json({ ok: true });
});

r.delete('/admin/photos/:id', requireAdmin, async (req, res) => {
  const p = await one<{ storage_key: string | null; user_id: string }>('DELETE FROM photos WHERE id=$1 RETURNING storage_key, user_id', [req.params.id]);
  if (!p) throw new HttpError(404, 'Foto não encontrada');
  await deletePhoto(p.storage_key);
  await recomputeOnboarded(p.user_id);
  res.json({ ok: true });
});

// ---------- Verificações de selfie pendentes ----------
r.get('/admin/verifications', requireAdmin, async (_req, res) => {
  const rows = await q(
    `SELECT v.id, v.pose, v.similarity, v.created_at, u.id AS user_id, u.name
       FROM verifications v JOIN users u ON u.id = v.user_id
      WHERE v.status='pending' AND v.selfie_key IS NOT NULL ORDER BY v.created_at LIMIT 100`,
  );
  const photos = await photosFor(rows.map((r) => r.user_id));
  res.json(rows.map((r) => ({ ...r, photos: photos.get(r.user_id) ?? [] })));
});

r.get('/admin/verifications/:id/selfie', requireAdmin, async (req, res) => {
  const v = await one<{ selfie_key: string | null }>('SELECT selfie_key FROM verifications WHERE id=$1', [req.params.id]);
  const file = v?.selfie_key ? await readPhoto(v.selfie_key) : null;
  if (!file) throw new HttpError(404, 'Selfie não encontrada');
  res.setHeader('Content-Type', file.type);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(file.body);
});

r.post('/admin/verifications/:id', requireAdmin, async (req, res) => {
  const { action } = parse(z.object({ action: z.enum(['approve', 'reject']) }), req.body);
  const v = await one(`UPDATE verifications SET status=$2, reviewed_at=now() WHERE id=$1 AND status='pending' RETURNING user_id`,
    [req.params.id, action === 'approve' ? 'approved' : 'rejected']);
  if (!v) throw new HttpError(404, 'Verificação não encontrada');
  if (action === 'approve') await q('UPDATE users SET verified=true WHERE id=$1', [v.user_id]);
  emitTo(v.user_id, 'verification:done', { approved: action === 'approve' });
  res.json({ ok: true });
});

r.get('/users/:id', async (req, res) => {
  const me = uid(req);
  const blocked = await one(
    'SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)',
    [me, req.params.id],
  );
  const u = await one('SELECT * FROM users WHERE id=$1 AND NOT banned', [req.params.id]);
  if (!u || blocked) throw new HttpError(404, 'Perfil não encontrado');
  const [a, b] = [me, u.id].sort();
  const matched = !!(await one('SELECT 1 FROM matches WHERE user_a=$1 AND user_b=$2 AND unmatched_at IS NULL', [a, b]))
    || !!(await one(`SELECT 1 FROM dd_matches m JOIN dd_pairs pa ON pa.id=m.pair_a JOIN dd_pairs pb ON pb.id=m.pair_b
                      WHERE m.ended_at IS NULL AND $1 IN (pa.owner_id, pa.friend_id, pb.owner_id, pb.friend_id)
                        AND $2 IN (pa.owner_id, pa.friend_id, pb.owner_id, pb.friend_id)`, [me, u.id]));
  res.json(publicProfile(u, (await photosFor([u.id])).get(u.id), null, { matched }));
});

export default r;
