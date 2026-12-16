import { Router } from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { HttpError, parse, type AuthedRequest } from '../lib.js';
import { meProfile } from '../profiles.js';
import { ALLOWED_MIME, savePhoto, deletePhoto } from '../storage.js';
import { moderatePhoto } from '../external.js';

const r = Router();
const MAX_PHOTOS = 6;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    ALLOWED_MIME.includes(file.mimetype) ? cb(null, true) : cb(new HttpError(400, 'Envie JPG, PNG ou WEBP')),
});

const uid = (req: any) => (req as AuthedRequest).userId;

r.get('/', async (req, res) => {
  res.json(await meProfile(uid(req)));
});

const Gender = z.enum(['man', 'woman', 'nonbinary']);
const Patch = z
  .object({
    name: z.string().trim().min(1).max(40),
    bio: z.string().max(500),
    job: z.string().max(80),
    school: z.string().max(80),
    city: z.string().max(80),
    gender: Gender,
    interests: z.array(z.string().trim().min(1).max(30)).max(10),
    showMe: z.array(Gender).min(1),
    minAge: z.number().int().min(18).max(99),
    maxAge: z.number().int().min(18).max(99),
    maxDistanceKm: z.number().int().min(1).max(500),
    discoverable: z.boolean(),
  })
  .partial();

const COLS: Record<string, string> = {
  name: 'name', bio: 'bio', job: 'job', school: 'school', city: 'city', gender: 'gender',
  interests: 'interests', showMe: 'show_me', minAge: 'min_age', maxAge: 'max_age',
  maxDistanceKm: 'max_distance_km', discoverable: 'discoverable',
};

r.patch('/', async (req, res) => {
  const body = parse(Patch, req.body);
  const cur = await one('SELECT min_age, max_age FROM users WHERE id=$1', [uid(req)]);
  if ((body.minAge ?? cur.min_age) > (body.maxAge ?? cur.max_age))
    throw new HttpError(400, 'Idade mínima maior que a máxima');
  const entries = Object.entries(body).filter(([, v]) => v !== undefined);
  if (entries.length) {
    const sets = entries.map(([k], i) => `${COLS[k]} = $${i + 2}`).join(', ');
    await q(`UPDATE users SET ${sets} WHERE id = $1`, [uid(req), ...entries.map(([, v]) => v)]);
  }
  await refreshOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

r.put('/location', async (req, res) => {
  const { lat, lng, city } = parse(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), city: z.string().max(80).optional() }),
    req.body,
  );
  await q('UPDATE users SET lat=$2, lng=$3, city=COALESCE($4, city) WHERE id=$1', [uid(req), lat, lng, city ?? null]);
  await refreshOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

r.put('/push-token', async (req, res) => {
  const { token } = parse(z.object({ token: z.string().max(200).nullable() }), req.body);
  await q('UPDATE users SET push_token=$2 WHERE id=$1', [uid(req), token]);
  res.json({ ok: true });
});

r.post('/photos', upload.single('photo'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Nenhuma foto enviada (campo "photo")');
  const { n } = (await one<{ n: number }>('SELECT count(*)::int n FROM photos WHERE user_id=$1', [uid(req)]))!;
  if (n >= MAX_PHOTOS) throw new HttpError(400, `Máximo de ${MAX_PHOTOS} fotos`);
  const mod = await moderatePhoto(req.file.buffer, req.file.mimetype);
  if (!mod.ok) throw new HttpError(422, `Essa foto não pode ser usada (${mod.reason}). Escolha outra.`, 'photo_rejected');
  const saved = await savePhoto(uid(req), req.file.buffer, req.file.mimetype);
  await q('INSERT INTO photos(user_id, url, storage_key, position) VALUES ($1,$2,$3,$4)', [uid(req), saved.url, saved.key, n]);
  await refreshOnboarded(uid(req));
  res.status(201).json(await meProfile(uid(req)));
});

r.delete('/photos/:id', async (req, res) => {
  const p = await one<{ storage_key: string }>('DELETE FROM photos WHERE id=$1 AND user_id=$2 RETURNING storage_key', [
    req.params.id, uid(req),
  ]);
  if (!p) throw new HttpError(404, 'Foto não encontrada');
  await deletePhoto(p.storage_key);
  await refreshOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

r.put('/photos/order', async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(MAX_PHOTOS) }), req.body);
  await tx(async (c) => {
    for (const [i, id] of ids.entries())
      await c.query('UPDATE photos SET position=$3 WHERE id=$1 AND user_id=$2', [id, uid(req), i]);
  });
  res.json(await meProfile(uid(req)));
});

r.delete('/', async (req, res) => {
  const { password, confirm } = parse(z.object({ password: z.string().optional(), confirm: z.string().optional() }), req.body ?? {});
  const u = await one('SELECT password_hash FROM users WHERE id=$1', [uid(req)]);
  if (u.password_hash) {
    if (!password || !(await bcrypt.compare(password, u.password_hash))) throw new HttpError(401, 'Senha incorreta');
  } else if (confirm?.trim().toUpperCase() !== 'EXCLUIR') {
    throw new HttpError(400, 'Digite EXCLUIR para confirmar');
  }
  const photos = await q<{ storage_key: string }>('SELECT storage_key FROM photos WHERE user_id=$1', [uid(req)]);
  await q('DELETE FROM users WHERE id=$1', [uid(req)]);
  await Promise.all(photos.map((p) => deletePhoto(p.storage_key)));
  res.json({ ok: true });
});

async function refreshOnboarded(userId: string) {
  await q(
    `UPDATE users SET onboarded = (lat IS NOT NULL AND EXISTS (SELECT 1 FROM photos WHERE user_id = users.id))
     WHERE id=$1`,
    [userId],
  );
}

export default r;
