import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, ageFrom, issueTokens, rotateRefresh, revokeRefresh, JWT_SECRET } from '../lib.js';
import { meProfile } from '../profiles.js';
import { config, sendEmail, verifyApple, verifyFacebook, verifyGoogle, type SocialIdentity } from '../external.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });
const emailLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const admins = () => (process.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase());

const Birth = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD');
const Gender = z.enum(['man', 'woman', 'nonbinary']);
const Terms = z.literal(true, { message: 'é preciso aceitar os Termos de Uso e a Política de Privacidade' });

function checkAge(birthdate: string) {
  const age = ageFrom(birthdate);
  if (Number.isNaN(age) || age > 110) throw new HttpError(400, 'Data de nascimento inválida');
  if (age < 18) throw new HttpError(403, 'Você precisa ter 18 anos ou mais para usar o Sintonia', 'underage');
}

async function session(userId: string, status = 200, res: any) {
  const tokens = await issueTokens(userId);
  res.status(status).json({ ...tokens, user: await meProfile(userId) });
}

// O app mostra os botões de login conforme o que está configurado no servidor.
r.get('/config', (_req, res) => {
  res.json({
    google: config.googleClientIds.length ? { clientId: config.googleClientIds[0] } : null,
    apple: config.appleClientIds.length > 0,
    facebook: config.facebook ? { appId: config.facebookAppId } : null,
    passwordReset: config.email,
  });
});

// ---------- E-mail e senha ----------
const Register = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'mínimo de 8 caracteres').max(200),
  name: z.string().trim().min(1).max(40),
  birthdate: Birth,
  gender: Gender,
  acceptTerms: Terms,
});

r.post('/register', authLimiter, async (req, res) => {
  const body = parse(Register, req.body);
  checkAge(body.birthdate);
  if (await one('SELECT 1 FROM users WHERE email=$1', [body.email])) throw new HttpError(409, 'Este e-mail já está cadastrado');
  const hash = await bcrypt.hash(body.password, 11);
  const u = await one<{ id: string }>(
    `INSERT INTO users(email, password_hash, name, birthdate, gender, is_admin, terms_accepted_at)
     VALUES ($1,$2,$3,$4,$5,$6, now()) RETURNING id`,
    [body.email, hash, body.name, body.birthdate, body.gender, admins().includes(body.email)],
  );
  await session(u!.id, 201, res);
});

r.post('/login', authLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body);
  const u = await one<{ id: string; password_hash: string | null; banned: boolean; google_sub: string | null; apple_sub: string | null; facebook_sub: string | null }>(
    'SELECT id, password_hash, banned, google_sub, apple_sub, facebook_sub FROM users WHERE email=$1',
    [body.email],
  );
  if (u && !u.password_hash) {
    const via = u.google_sub ? 'Google' : u.facebook_sub ? 'Facebook' : 'Apple';
    throw new HttpError(401, `Esta conta entra com ${via}. Use o botão "Continuar com ${via}" ou crie uma senha em "Esqueci minha senha".`);
  }
  if (!u || !(await bcrypt.compare(body.password, u.password_hash!))) throw new HttpError(401, 'E-mail ou senha incorretos');
  if (u.banned) throw new HttpError(403, 'Conta suspensa');
  await session(u.id, 200, res);
});

r.post('/refresh', async (req, res) => {
  const { refreshToken } = parse(z.object({ refreshToken: z.string().min(10) }), req.body);
  res.json(await rotateRefresh(refreshToken));
});

r.post('/logout', async (req, res) => {
  const { refreshToken } = parse(z.object({ refreshToken: z.string().optional() }), req.body ?? {});
  if (refreshToken) await revokeRefresh(refreshToken);
  res.json({ ok: true });
});

// ---------- Esqueci minha senha ----------
r.post('/forgot-password', emailLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  if (!config.email) throw new HttpError(503, 'Recuperação de senha ainda não configurada');
  const u = await one<{ id: string; name: string; banned: boolean }>('SELECT id, name, banned FROM users WHERE email=$1', [email]);
  // Responde igual exista ou não a conta, para não revelar quem está cadastrado.
  if (u && !u.banned) {
    const token = crypto.randomBytes(32).toString('base64url');
    await q(`INSERT INTO password_resets(user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [u.id, sha(token)]);
    const link = `${APP_URL}/redefinir-senha?token=${token}`;
    await sendEmail(email, 'Redefina sua senha do Sintonia', `
      <div style="font-family:system-ui,sans-serif;max-width:480px">
        <h2 style="color:#a12ed6">Oi, ${u.name.replace(/[<>&"]/g, '')}!</h2>
        <p>Recebemos um pedido para redefinir sua senha. O link vale por 1 hora.</p>
        <p><a href="${link}" style="display:inline-block;background:#a12ed6;color:#fff;padding:12px 20px;border-radius:99px;text-decoration:none;font-weight:bold">Criar nova senha</a></p>
        <p style="color:#777;font-size:13px">Se não foi você, ignore este e-mail — sua senha continua a mesma.</p>
      </div>`);
  }
  res.json({ ok: true });
});

r.post('/reset-password', authLimiter, async (req, res) => {
  const { token, password } = parse(z.object({ token: z.string().min(20), password: z.string().min(8, 'mínimo de 8 caracteres').max(200) }), req.body);
  const row = await one<{ id: string; user_id: string }>(
    `UPDATE password_resets SET used_at = now()
      WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING id, user_id`,
    [sha(token)],
  );
  if (!row) throw new HttpError(400, 'Link inválido ou expirado. Peça um novo.');
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [row.user_id, await bcrypt.hash(password, 11)]);
  await q('UPDATE refresh_tokens SET revoked=true WHERE user_id=$1', [row.user_id]); // desloga outros aparelhos
  await session(row.user_id, 200, res);
});

// ---------- Google, Apple e Facebook ----------
const SUB_COL = { google: 'google_sub', apple: 'apple_sub', facebook: 'facebook_sub' } as const;
// 1) Conta já ligada ao Google/Apple → entra.  2) E-mail verificado já cadastrado → liga e entra.
// 3) Conta nova → devolve signupToken; o app pede nome, nascimento e gênero e chama /social/complete.
async function socialLogin(id: SocialIdentity, res: any) {
  const col = SUB_COL[id.provider];
  let u = await one<{ id: string; banned: boolean }>(`SELECT id, banned FROM users WHERE ${col}=$1`, [id.sub]);
  if (!u && id.email) {
    u = await one(`UPDATE users SET ${col}=$2 WHERE email=$1 AND ${col} IS NULL RETURNING id, banned`, [id.email, id.sub]);
  }
  if (u) {
    if (u.banned) throw new HttpError(403, 'Conta suspensa');
    return session(u.id, 200, res);
  }
  const signupToken = jwt.sign({ kind: 'social-signup', ...id }, JWT_SECRET, { expiresIn: '30m' });
  res.json({ needsProfile: true, signupToken, suggestedName: id.name });
}

r.post('/google', authLimiter, async (req, res) => {
  const { idToken } = parse(z.object({ idToken: z.string().min(20) }), req.body);
  await socialLogin(await verifyGoogle(idToken), res);
});

r.post('/apple', authLimiter, async (req, res) => {
  const { idToken, name } = parse(z.object({ idToken: z.string().min(20), name: z.string().max(40).nullish() }), req.body);
  await socialLogin(await verifyApple(idToken, name), res);
});

r.post('/facebook', authLimiter, async (req, res) => {
  const body = parse(z.object({ accessToken: z.string().min(20).optional(), idToken: z.string().min(20).optional() }), req.body);
  if (!body.accessToken && !body.idToken) throw new HttpError(400, 'Token do Facebook ausente');
  await socialLogin(await verifyFacebook(body), res);
});

r.post('/social/complete', authLimiter, async (req, res) => {
  const body = parse(
    z.object({ signupToken: z.string(), name: z.string().trim().min(1).max(40), birthdate: Birth, gender: Gender, acceptTerms: Terms }),
    req.body,
  );
  let id: SocialIdentity;
  try {
    const p = jwt.verify(body.signupToken, JWT_SECRET) as any;
    if (p.kind !== 'social-signup') throw new Error();
    id = p;
  } catch {
    throw new HttpError(401, 'Cadastro expirou, tente entrar de novo');
  }
  checkAge(body.birthdate);
  const col = SUB_COL[id.provider];
  const existing = await one<{ id: string }>(`SELECT id FROM users WHERE ${col}=$1`, [id.sub]);
  if (existing) return session(existing.id, 200, res);
  const email = id.email ?? `${id.provider}-${id.sub}@usuarios.sintonia.invalid`;
  if (await one('SELECT 1 FROM users WHERE email=$1', [email])) throw new HttpError(409, 'Este e-mail já está cadastrado');
  const u = await one<{ id: string }>(
    `INSERT INTO users(email, password_hash, name, birthdate, gender, is_admin, terms_accepted_at, ${col})
     VALUES ($1, NULL, $2, $3, $4, $5, now(), $6) RETURNING id`,
    [email, body.name, body.birthdate, body.gender, admins().includes(email), id.sub],
  );
  await session(u!.id, 201, res);
});

export default r;
