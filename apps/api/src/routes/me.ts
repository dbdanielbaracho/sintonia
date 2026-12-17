import { Router } from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { HttpError, parse, ageFrom, type AuthedRequest } from '../lib.js';
import { meProfile, recomputeOnboarded, GOALS } from '../profiles.js';
import { cfg } from '../settings.js';
import { requireEnabled } from '../plans.js';
import { PROMPTS, LIFESTYLE, VERIFY_POSES } from '../catalog.js';
import { has, requireFeature } from '../plans.js';
import { compareFaces, isAllowedCover } from '../external.js';
import crypto from 'node:crypto';
import { ALLOWED_MIME, savePhoto, deletePhoto } from '../storage.js';
void has;
import { moderatePhoto, sendSmsCode, checkSmsCode } from '../external.js';
import { Phone, Email } from './auth.js';
import { sendEmailCode, checkEmailCode } from '../emailCodes.js';
import { rateLimit } from 'express-rate-limit';
import { collegeDomain, collegeKey, collegeName } from '../college.js';
import { saveDevice, removeDevice, prefsOf, NOTIF_KINDS } from '../push.js';

const emailLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 8, standardHeaders: true, legacyHeaders: false });

const r = Router();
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
    bio: z.string().max(1000),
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
    relationshipGoal: z.enum(GOALS).nullable(),
    birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD'),
    acceptRules: z.literal(true),
    prompts: z.array(z.object({ q: z.enum(PROMPTS), a: z.string().trim().min(1).max(150) })).max(3),
    lifestyle: z.object(Object.fromEntries(Object.entries(LIFESTYLE).map(([k, v]) => [k, z.enum(v.options as unknown as [string, ...string[]]).nullable().optional()]))),
    heightCm: z.number().int().min(120).max(230).nullable(),
    anthem: z.object({ title: z.string().trim().min(1).max(100), artist: z.string().trim().max(100), spotifyId: z.string().regex(/^[A-Za-z0-9]{1,64}$/).optional(), appleId: z.string().regex(/^\d{1,20}$/).optional(), image: z.string().url().max(500).refine(isAllowedCover, 'capa inválida').optional() }).nullable(),
    incognito: z.boolean(),
    // Instagram: só o @ (letras, números, ponto e _), sem link.
    instagram: z.string().trim().transform((v) => v.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '').toLowerCase())
      .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/, 'Digite só o seu @ do Instagram, ex.: @maria.silva').or(z.literal(''))).nullable(),
    songs: z.array(z.object({ title: z.string().trim().min(1).max(100), artist: z.string().trim().max(100), appleId: z.string().regex(/^\d{1,20}$/).optional(), image: z.string().url().max(500).refine(isAllowedCover, 'capa inválida').optional() })),
    astroOn: z.boolean(),
  })
  .partial();

const COLS: Record<string, string> = {
  name: 'name', bio: 'bio', job: 'job', school: 'school', city: 'city', gender: 'gender',
  interests: 'interests', showMe: 'show_me', minAge: 'min_age', maxAge: 'max_age',
  maxDistanceKm: 'max_distance_km', discoverable: 'discoverable', relationshipGoal: 'relationship_goal',
  prompts: 'prompts', lifestyle: 'lifestyle', heightCm: 'height_cm', anthem: 'anthem', incognito: 'incognito',
  instagram: 'instagram', songs: 'songs', astroOn: 'astro_on',
};

r.patch('/', async (req, res) => {
  const { birthdate, acceptRules, ...body } = parse(Patch, req.body);
  const cur = await one('SELECT min_age, max_age, birthdate FROM users WHERE id=$1', [uid(req)]);
  if ((body.minAge ?? cur.min_age) > (body.maxAge ?? cur.max_age))
    throw new HttpError(400, 'Idade mínima maior que a máxima');
  const L = cfg().limits;
  if (body.bio != null && body.bio.length > L.bioMaxChars) throw new HttpError(400, `A bio pode ter até ${L.bioMaxChars} caracteres`);
  if (body.maxDistanceKm != null && body.maxDistanceKm > L.maxDistanceKm) body.maxDistanceKm = L.maxDistanceKm;
  if (body.anthem) requireEnabled('anthem');
  if (body.instagram !== undefined) { requireEnabled('instagram'); if (body.instagram === '') body.instagram = null; }
  if (body.songs) {
    requireEnabled('musicMode');
    if (body.songs.length > L.musicSongsMax) throw new HttpError(400, `Escolha até ${L.musicSongsMax} músicas`);
    const seen = new Set<string>();
    body.songs = body.songs.filter((s) => { const k = s.appleId ?? `${s.title}|${s.artist}`.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); });
  }
  if (body.astroOn) requireEnabled('astrologyMode');

  // Aniversário: definido uma única vez (como no Tinder). Menor de 18 → conta bloqueada.
  if (birthdate && !cur.birthdate) {
    const age = ageFrom(birthdate);
    if (Number.isNaN(age) || age > 110) throw new HttpError(400, 'Data de nascimento inválida');
    if (age < 18) {
      await q(`UPDATE users SET banned = true, ban_reason = 'underage', birthdate = $2 WHERE id=$1`, [uid(req), birthdate]);
      await q('UPDATE refresh_tokens SET revoked = true WHERE user_id=$1', [uid(req)]);
      throw new HttpError(403, 'O Sintonia é só para maiores de 18 anos.', 'underage');
    }
    await q('UPDATE users SET birthdate=$2 WHERE id=$1', [uid(req), birthdate]);
  } else if (birthdate && String(birthdate) !== new Date(cur.birthdate).toISOString().slice(0, 10)) {
    throw new HttpError(400, 'A data de nascimento não pode ser alterada. Fale com o suporte se estiver errada.');
  }
  if (acceptRules) await q('UPDATE users SET terms_accepted_at = COALESCE(terms_accepted_at, now()) WHERE id=$1', [uid(req)]);
  if (body.showMe) await q('UPDATE users SET show_me_set = true WHERE id=$1', [uid(req)]);
  if (body.incognito) requireFeature(await one('SELECT * FROM users WHERE id=$1', [uid(req)]), 'incognito', 'O modo Incógnito é um recurso do Sintonia Plus.');
  if (body.prompts && new Set(body.prompts.map((p) => p.q)).size !== body.prompts.length) throw new HttpError(400, 'Escolha perguntas diferentes');
  if (body.lifestyle) body.lifestyle = Object.fromEntries(Object.entries(body.lifestyle).filter(([, v]) => v)) as any;

  const entries = Object.entries(body).filter(([, v]) => v !== undefined);
  if (entries.length) {
    const sets = entries.map(([k], i) => `${COLS[k]} = $${i + 2}`).join(', ');
    const toDb = (k: string, v: unknown) => (['prompts', 'lifestyle', 'anthem', 'songs'].includes(k) && v !== null ? JSON.stringify(v) : v);
    await q(`UPDATE users SET ${sets} WHERE id = $1`, [uid(req), ...entries.map(([k, v]) => toDb(k, v))]);
  }
  await recomputeOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

r.put('/location', async (req, res) => {
  const { lat, lng, city } = parse(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), city: z.string().max(80).optional() }),
    req.body,
  );
  await q('UPDATE users SET lat=$2, lng=$3, city=COALESCE($4, city) WHERE id=$1', [uid(req), lat, lng, city ?? null]);
  await recomputeOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

// Confirmar celular por SMS (obrigatório quando o SMS está configurado, como no Tinder)
// ---------- E-mail (o Tinder pede e confirma o e-mail depois do celular) ----------
r.post('/email/start', emailLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: Email }), req.body);
  const other = await one('SELECT 1 FROM users WHERE email=$1 AND id<>$2', [email, uid(req)]);
  if (other) throw new HttpError(409, 'Este e-mail já está em outra conta.');
  const me = await one<{ name: string | null }>('SELECT name FROM users WHERE id=$1', [uid(req)]);
  const devCode = await sendEmailCode(email, uid(req), 'verify', me?.name);
  res.json({ ok: true, ...(devCode ? { devCode } : {}) });
});

r.post('/email/verify', async (req, res) => {
  const { email, code } = parse(z.object({ email: Email, code: z.string().trim().regex(/^\d{6}$/, 'código de 6 dígitos') }), req.body);
  const owner = await checkEmailCode(email, code, 'verify');
  if (owner !== uid(req)) throw new HttpError(400, 'Código incorreto');
  if (await one('SELECT 1 FROM users WHERE email=$1 AND id<>$2', [email, uid(req)])) throw new HttpError(409, 'Este e-mail já está em outra conta.');
  await q('UPDATE users SET email=$2, email_verified_at=now() WHERE id=$1', [uid(req), email]);
  await recomputeOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

// ---------- Modo Universitário: confirmar o e-mail da faculdade ----------
r.post('/college/start', emailLimiter, async (req, res) => {
  requireEnabled('collegeMode');
  const { email } = parse(z.object({ email: Email }), req.body);
  if (!collegeDomain(email))
    throw new HttpError(400, 'Use o e-mail da sua faculdade (ex.: voce@usp.br ou voce@aluno.faculdade.edu.br). E-mails como Gmail e Outlook não valem.', 'not_college');
  const me = await one<{ name: string | null }>('SELECT name FROM users WHERE id=$1', [uid(req)]);
  const devCode = await sendEmailCode(email, uid(req), 'college', me?.name);
  res.json({ ok: true, ...(devCode ? { devCode } : {}) });
});

r.post('/college/verify', async (req, res) => {
  requireEnabled('collegeMode');
  const { email, code } = parse(z.object({ email: Email, code: z.string().trim().regex(/^\d{6}$/, 'código de 6 dígitos') }), req.body);
  const owner = await checkEmailCode(email, code, 'college');
  if (owner !== uid(req)) throw new HttpError(400, 'Código incorreto');
  const domain = collegeDomain(email);
  if (!domain) throw new HttpError(400, 'E-mail de faculdade inválido');
  await q('UPDATE users SET college_email=$2, college_domain=$3, college_name=$4, college_verified_at=now() WHERE id=$1',
    [uid(req), email, collegeKey(domain), collegeName(domain)]);
  res.json(await meProfile(uid(req)));
});

r.delete('/college', async (req, res) => {
  await q('UPDATE users SET college_email=NULL, college_domain=NULL, college_name=NULL, college_verified_at=NULL WHERE id=$1', [uid(req)]);
  res.json(await meProfile(uid(req)));
});

r.post('/phone/start', async (req, res) => {
  const { phone } = parse(z.object({ phone: Phone }), req.body);
  const other = await one('SELECT 1 FROM users WHERE phone=$1 AND id<>$2', [phone, uid(req)]);
  if (other) throw new HttpError(409, 'Este número já está em outra conta. Saia e entre com o celular.');
  await sendSmsCode(phone);
  res.json({ ok: true });
});

r.post('/phone/verify', async (req, res) => {
  const { phone, code } = parse(z.object({ phone: Phone, code: z.string().trim().regex(/^\d{4,10}$/, 'código inválido') }), req.body);
  if (!(await checkSmsCode(phone, code))) throw new HttpError(400, 'Código incorreto ou expirado');
  try {
    await q(`UPDATE users SET phone=$2, phone_verified_at=now(), phone_hash=encode(digest($2, 'sha256'), 'hex') WHERE id=$1`, [uid(req), phone]);
  } catch {
    throw new HttpError(409, 'Este número já está em outra conta.');
  }
  await recomputeOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

// ---------- Passaporte (Plus+): procurar pessoas em outra cidade ----------
r.put('/passport', async (req, res) => {
  const me = await one('SELECT * FROM users WHERE id=$1', [uid(req)]);
  requireFeature(me, 'passport', 'O Passaporte é um recurso do Sintonia Plus.');
  const { lat, lng, city } = parse(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), city: z.string().trim().min(1).max(120) }), req.body);
  await q('UPDATE users SET passport_lat=$2, passport_lng=$3, passport_city=$4 WHERE id=$1', [uid(req), lat, lng, city]);
  res.json(await meProfile(uid(req)));
});
r.delete('/passport', async (req, res) => {
  await q('UPDATE users SET passport_lat=NULL, passport_lng=NULL, passport_city=NULL WHERE id=$1', [uid(req)]);
  res.json(await meProfile(uid(req)));
});

// ---------- Bloquear contatos da agenda (só o hash do número sai do celular) ----------
r.put('/blocked-contacts', async (req, res) => {
  requireEnabled('contactsBlock');
  const { hashes } = parse(z.object({ hashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(5000) }), req.body);
  await tx(async (c) => {
    await c.query('DELETE FROM blocked_contacts WHERE user_id=$1', [uid(req)]);
    if (hashes.length)
      await c.query('INSERT INTO blocked_contacts(user_id, phone_hash) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [uid(req), [...new Set(hashes)]]);
  });
  res.json({ count: hashes.length });
});
r.get('/blocked-contacts', async (req, res) => {
  const row = await one<{ n: number }>('SELECT count(*)::int n FROM blocked_contacts WHERE user_id=$1', [uid(req)]);
  res.json({ count: row!.n });
});

// ---------- Verificação por selfie (selo azul) ----------
r.post('/verification/start', async (req, res) => {
  requireEnabled('verification');
  const me = await one('SELECT verified FROM users WHERE id=$1', [uid(req)]);
  if (me.verified) throw new HttpError(409, 'Seu perfil já é verificado');
  const pose = VERIFY_POSES[crypto.randomInt(VERIFY_POSES.length)];
  await q(`DELETE FROM verifications WHERE user_id=$1 AND status='pending' AND selfie_key IS NULL`, [uid(req)]);
  const v = await one('INSERT INTO verifications(user_id, pose) VALUES ($1,$2) RETURNING id, pose', [uid(req), pose]);
  res.json(v);
});

r.post('/verification/:id/selfie', upload.single('selfie'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Envie a selfie (campo "selfie")');
  const v = await one(`SELECT * FROM verifications WHERE id=$1 AND user_id=$2 AND status='pending' AND selfie_key IS NULL`, [req.params.id, uid(req)]);
  if (!v) throw new HttpError(404, 'Verificação não encontrada. Comece de novo.');
  const saved = await savePhoto(uid(req), req.file.buffer, req.file.mimetype, 'private/verifications');
  // Com AWS Rekognition configurado, comparamos o rosto da selfie com a foto principal automaticamente.
  const main = await one<{ storage_key: string | null; url: string }>('SELECT storage_key, url FROM photos WHERE user_id=$1 ORDER BY position LIMIT 1', [uid(req)]);
  const sim = main?.storage_key ? await compareFaces(req.file.buffer, main.storage_key) : null;
  if (sim != null && sim >= cfg().limits.verifyAutoApprove) {
    await q(`UPDATE verifications SET selfie_key=$2, similarity=$3, status='approved', reviewed_at=now() WHERE id=$1`, [v.id, saved.key, sim]);
    await q('UPDATE users SET verified=true WHERE id=$1', [uid(req)]);
  } else {
    await q('UPDATE verifications SET selfie_key=$2, similarity=$3 WHERE id=$1', [v.id, saved.key, sim]);
  }
  res.json(await meProfile(uid(req)));
});

// ---------- Notificações push ----------
// App (Expo): token do aparelho. { token: null, previous } tira este aparelho (ao sair da conta).
r.put('/push-token', async (req, res) => {
  const { token, previous, platform } = parse(
    z.object({ token: z.string().max(200).nullable(), previous: z.string().max(200).optional(), platform: z.enum(['ios', 'android']).optional() }),
    req.body,
  );
  if (token) {
    if (!/^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)) throw new HttpError(400, 'Token inválido');
    await saveDevice(uid(req), 'expo', token, null, platform ?? null);
  } else if (previous) await removeDevice(uid(req), previous);
  else await q(`DELETE FROM push_devices WHERE user_id=$1 AND kind='expo'`, [uid(req)]);
  res.json({ ok: true });
});

// Site (Web Push): a "inscrição" que o navegador devolve.
// Só aceitamos endpoints dos serviços de push dos navegadores (Google, Mozilla, Apple, Microsoft):
// o servidor faz requisições para esse endereço, então nada de URL arbitrária.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
const isPushHost = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(x.hostname)); } catch { return false; } };
const WebSub = z.object({
  endpoint: z.string().url().max(1000).refine(isPushHost, 'endpoint inválido'),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});
r.put('/push/web', async (req, res) => {
  const sub = parse(WebSub, req.body);
  await saveDevice(uid(req), 'web', sub.endpoint, sub.keys, 'web');
  res.json({ ok: true });
});
r.delete('/push/web', async (req, res) => {
  const { endpoint } = parse(z.object({ endpoint: z.string().max(1000) }), req.body);
  await removeDevice(uid(req), endpoint);
  res.json({ ok: true });
});

// Quais notificações receber (como em Configurações → Notificações no Tinder).
r.put('/notifications', async (req, res) => {
  const body = parse(z.object(Object.fromEntries(NOTIF_KINDS.map((k) => [k, z.boolean().optional()]))), req.body);
  const cur = prefsOf((await one('SELECT notif_prefs FROM users WHERE id=$1', [uid(req)]))!);
  await q('UPDATE users SET notif_prefs=$2 WHERE id=$1', [uid(req), JSON.stringify({ ...cur, ...body })]);
  res.json(await meProfile(uid(req)));
});

r.post('/photos', upload.single('photo'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Nenhuma foto enviada (campo "photo")');
  const { n } = (await one<{ n: number }>('SELECT count(*)::int n FROM photos WHERE user_id=$1', [uid(req)]))!;
  if (n >= cfg().limits.maxPhotos) throw new HttpError(400, `Máximo de ${cfg().limits.maxPhotos} fotos`);
  const mod = await moderatePhoto(req.file.buffer, req.file.mimetype);
  if (!mod.ok) throw new HttpError(422, `Essa foto não pode ser usada (${mod.reason}). Escolha outra.`, 'photo_rejected');
  const saved = await savePhoto(uid(req), req.file.buffer, req.file.mimetype);
  await q('INSERT INTO photos(user_id, url, storage_key, position) VALUES ($1,$2,$3,$4)', [uid(req), saved.url, saved.key, n]);
  await recomputeOnboarded(uid(req));
  res.status(201).json(await meProfile(uid(req)));
});

r.delete('/photos/:id', async (req, res) => {
  const p = await one<{ storage_key: string }>('DELETE FROM photos WHERE id=$1 AND user_id=$2 RETURNING storage_key', [
    req.params.id, uid(req),
  ]);
  if (!p) throw new HttpError(404, 'Foto não encontrada');
  await deletePhoto(p.storage_key);
  await recomputeOnboarded(uid(req));
  res.json(await meProfile(uid(req)));
});

r.put('/photos/order', async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(9) }), req.body);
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

export default r;
