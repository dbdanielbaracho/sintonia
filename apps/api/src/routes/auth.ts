// Cadastro e login iguais ao Tinder: a conta nasce pelo celular (SMS), Google ou Apple — sem senha.
// O e-mail é confirmado por código e serve para entrar num aparelho novo ("Problemas para entrar?"). O perfil (regras, nome, aniversário, gênero, quem quer ver, fotos, localização)
// é preenchido no passo a passo seguinte, em /api/me.
import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, issueTokens, rotateRefresh, revokeRefresh } from '../lib.js';
import { meProfile } from '../profiles.js';
import { sendEmailCode, checkEmailCode } from '../emailCodes.js';
import {
  config, sendEmail, sendSmsCode, checkSmsCode, PHONE_RE,
  verifyApple, verifyGoogle, type SocialIdentity,
} from '../external.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });
const emailLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
const smsLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const isAdminEmail = (email: string | null) =>
  !!email && (process.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).includes(email);

// Login com senha não existe no Tinder. Fica só para desenvolvimento e testes automáticos.
const PASSWORD_LOGIN = process.env.NODE_ENV !== 'production' || process.env.ALLOW_PASSWORD_LOGIN === 'true';
const passwordOnly = (_req: any, _res: any, next: any) => (PASSWORD_LOGIN ? next() : next(new HttpError(404, 'Não encontrado')));
export const Email = z.string().trim().toLowerCase().email('e-mail inválido').max(200);

export const Phone = z.string().trim().transform((v) => v.replace(/[\s()-]/g, '')).refine((v) => PHONE_RE.test(v), 'use o formato internacional, ex.: +5511999998888');

async function session(userId: string, res: any, isNew = false) {
  const u = await one<{ banned: boolean; ban_reason: string | null }>('SELECT banned, ban_reason FROM users WHERE id=$1', [userId]);
  if (u?.banned) throw new HttpError(403, u.ban_reason === 'underage' ? 'O Sintonia é só para maiores de 18 anos.' : 'Conta suspensa', 'banned');
  const tokens = await issueTokens(userId);
  res.status(isNew ? 201 : 200).json({ ...tokens, isNew, user: await meProfile(userId) });
}

// O app mostra os botões de entrada conforme o que está configurado no servidor.
r.get('/config', (_req, res) => {
  res.json({
    phone: config.sms,
    google: config.googleClientIds.length ? { clientId: config.googleClientIds[0] } : null,
    apple: config.appleClientIds.length > 0,
    emailCode: config.email,
    email: PASSWORD_LOGIN,
    passwordReset: PASSWORD_LOGIN && config.email,
  });
});

// ---------- Celular (SMS) ----------
r.post('/phone/start', smsLimiter, async (req, res) => {
  const { phone } = parse(z.object({ phone: Phone }), req.body);
  await sendSmsCode(phone);
  res.json({ ok: true });
});

r.post('/phone/verify', authLimiter, async (req, res) => {
  const { phone, code } = parse(z.object({ phone: Phone, code: z.string().trim().regex(/^\d{4,10}$/, 'código inválido') }), req.body);
  if (!(await checkSmsCode(phone, code))) throw new HttpError(400, 'Código incorreto ou expirado');
  const existing = await one<{ id: string }>('SELECT id FROM users WHERE phone=$1', [phone]);
  if (existing) {
    await q(`UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, now()), phone_hash = encode(digest(phone, 'sha256'), 'hex') WHERE id=$1`, [existing.id]);
    return session(existing.id, res);
  }
  const u = await one<{ id: string }>(`INSERT INTO users(phone, phone_verified_at, phone_hash) VALUES ($1, now(), encode(digest($1, 'sha256'), 'hex')) RETURNING id`, [phone]);
  await session(u!.id, res, true);
});

// ---------- E-mail + código de 6 dígitos, sem senha ----------
// signup=true ("Continuar com e-mail"): entra na conta ou cria uma nova.
// Sem signup ("Problemas para entrar?", igual ao Tinder): só recupera conta que já existe.
r.post('/email/start', emailLimiter, async (req, res) => {
  const { email, signup } = parse(z.object({ email: Email, signup: z.boolean().optional() }), req.body);
  if (!config.email) throw new HttpError(503, 'Envio de e-mail ainda não configurado');
  const u = await one<{ id: string; name: string | null; banned: boolean }>('SELECT id, name, banned FROM users WHERE email=$1', [email]);
  let devCode: string | undefined;
  // Mesma resposta para conta nova, existente ou suspensa, para não revelar quem está cadastrado.
  if (u ? !u.banned : signup) devCode = await sendEmailCode(email, u?.id ?? null, 'login', u?.name);
  res.json({ ok: true, ...(devCode ? { devCode } : {}) });
});

r.post('/email/verify', authLimiter, async (req, res) => {
  const { email, code } = parse(z.object({ email: Email, code: z.string().trim().regex(/^\d{6}$/, 'código de 6 dígitos') }), req.body);
  const owner = await checkEmailCode(email, code, 'login');
  const existing = owner ? { id: owner } : await one<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]);
  if (existing) {
    await q('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id=$1', [existing.id]);
    return session(existing.id, res);
  }
  const u = await one<{ id: string }>(
    `INSERT INTO users(email, email_verified_at, is_admin) VALUES ($1, now(), $2)
     ON CONFLICT (email) DO UPDATE SET email_verified_at = COALESCE(users.email_verified_at, now()) RETURNING id, (xmax = 0) AS created`,
    [email, isAdminEmail(email)],
  );
  await session(u!.id, res, (u as any).created);
});

// ---------- E-mail e senha (só desenvolvimento/testes) ----------
r.post('/register', passwordOnly, authLimiter, async (req, res) => {
  const body = parse(
    z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8, 'mínimo de 8 caracteres').max(200) }),
    req.body,
  );
  if (await one('SELECT 1 FROM users WHERE email=$1', [body.email]))
    throw new HttpError(409, 'Este e-mail já tem conta. Toque em "Entrar".');
  const u = await one<{ id: string }>(
    'INSERT INTO users(email, password_hash, is_admin) VALUES ($1,$2,$3) RETURNING id',
    [body.email, await bcrypt.hash(body.password, 11), isAdminEmail(body.email)],
  );
  await session(u!.id, res, true);
});

r.post('/login', passwordOnly, authLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body);
  const u = await one<any>('SELECT id, password_hash, google_sub, apple_sub, facebook_sub, phone FROM users WHERE email=$1', [body.email]);
  if (u && !u.password_hash) {
    const via = u.google_sub ? 'Google' : u.facebook_sub ? 'Facebook' : u.apple_sub ? 'Apple' : 'celular';
    throw new HttpError(401, `Esta conta entra com ${via}. Use esse botão ou crie uma senha em "Esqueci minha senha".`);
  }
  if (!u || !(await bcrypt.compare(body.password, u.password_hash))) throw new HttpError(401, 'E-mail ou senha incorretos');
  await session(u.id, res);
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
r.post('/forgot-password', passwordOnly, emailLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  if (!config.email) throw new HttpError(503, 'Recuperação de senha ainda não configurada');
  const u = await one<{ id: string; name: string | null; banned: boolean }>('SELECT id, name, banned FROM users WHERE email=$1', [email]);
  // Mesma resposta exista ou não a conta, para não revelar quem está cadastrado.
  if (u && !u.banned) {
    const token = crypto.randomBytes(32).toString('base64url');
    await q(`INSERT INTO password_resets(user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [u.id, sha(token)]);
    const link = `${APP_URL}/redefinir-senha?token=${token}`;
    const hello = u.name ? `Oi, ${u.name.replace(/[<>&"]/g, '')}!` : 'Oi!';
    await sendEmail(email, 'Redefina sua senha do Sintonia', `
      <div style="font-family:system-ui,sans-serif;max-width:480px">
        <h2 style="color:#a12ed6">${hello}</h2>
        <p>Recebemos um pedido para redefinir sua senha. O link vale por 1 hora.</p>
        <p><a href="${link}" style="display:inline-block;background:#a12ed6;color:#fff;padding:12px 20px;border-radius:99px;text-decoration:none;font-weight:bold">Criar nova senha</a></p>
        <p style="color:#777;font-size:13px">Se não foi você, ignore este e-mail — sua senha continua a mesma.</p>
      </div>`);
  }
  res.json({ ok: true });
});

r.post('/reset-password', passwordOnly, authLimiter, async (req, res) => {
  const { token, password } = parse(z.object({ token: z.string().min(20), password: z.string().min(8, 'mínimo de 8 caracteres').max(200) }), req.body);
  const row = await one<{ user_id: string }>(
    `UPDATE password_resets SET used_at = now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
    [sha(token)],
  );
  if (!row) throw new HttpError(400, 'Link inválido ou expirado. Peça um novo.');
  await q('UPDATE users SET password_hash=$2 WHERE id=$1', [row.user_id, await bcrypt.hash(password, 11)]);
  await q('UPDATE refresh_tokens SET revoked=true WHERE user_id=$1', [row.user_id]); // desconecta outros aparelhos
  await session(row.user_id, res);
});

// ---------- Google e Apple ----------
const SUB_COL = { google: 'google_sub', apple: 'apple_sub' } as const;

async function socialLogin(id: SocialIdentity, res: any) {
  const col = SUB_COL[id.provider];
  const linked = await one<{ id: string }>(`SELECT id FROM users WHERE ${col}=$1`, [id.sub]);
  if (linked) return session(linked.id, res);

  if (id.email) {
    const same = await one<{ id: string; password_hash: string | null; email_verified_at: string | null }>(
      'SELECT id, password_hash, email_verified_at FROM users WHERE email=$1', [id.email]);
    if (same) {
      // O Google/Apple confirmam que a pessoa é dona do e-mail, então a conta é ligada a ela.
      // Uma conta antiga com senha e e-mail nunca confirmado só é ligada quando o login com senha está
      // desativado (produção): a senha é apagada, então quem a criou não consegue mais entrar nela.
      if (same.password_hash && !same.email_verified_at && PASSWORD_LOGIN)
        throw new HttpError(409, 'Já existe uma conta com este e-mail. Toque em "Problemas para entrar?" e entre com o código no e-mail.');
      await q(
        `UPDATE users SET ${col}=$2, email_verified_at = COALESCE(email_verified_at, now()),
           password_hash = CASE WHEN $3 THEN password_hash ELSE NULL END WHERE id=$1`,
        [same.id, id.sub, PASSWORD_LOGIN],
      );
      return session(same.id, res);
    }
  }
  const u = await one<{ id: string }>(
    `INSERT INTO users(email, email_verified_at, name, ${col}, is_admin) VALUES ($1, CASE WHEN $1::text IS NULL THEN NULL ELSE now() END, $2,$3,$4) RETURNING id`,
    [id.email, id.name?.slice(0, 40) ?? null, id.sub, isAdminEmail(id.email)],
  );
  await session(u!.id, res, true);
}

r.post('/google', authLimiter, async (req, res) => {
  const { idToken } = parse(z.object({ idToken: z.string().min(20) }), req.body);
  await socialLogin(await verifyGoogle(idToken), res);
});

r.post('/apple', authLimiter, async (req, res) => {
  const { idToken, name } = parse(z.object({ idToken: z.string().min(20), name: z.string().max(40).nullish() }), req.body);
  await socialLogin(await verifyApple(idToken, name), res);
});

export default r;
