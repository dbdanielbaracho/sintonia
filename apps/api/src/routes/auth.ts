import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, ageFrom, issueTokens, rotateRefresh, revokeRefresh } from '../lib.js';
import { meProfile } from '../profiles.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

const Register = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'mínimo de 8 caracteres').max(200),
  name: z.string().trim().min(1).max(40),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD'),
  gender: z.enum(['man', 'woman', 'nonbinary']),
});

r.post('/register', authLimiter, async (req, res) => {
  const body = parse(Register, req.body);
  const age = ageFrom(body.birthdate);
  if (Number.isNaN(age)) throw new HttpError(400, 'Data de nascimento inválida');
  if (age < 18) throw new HttpError(403, 'Você precisa ter 18 anos ou mais para usar o Sintonia', 'underage');
  if (age > 110) throw new HttpError(400, 'Data de nascimento inválida');
  if (await one('SELECT 1 FROM users WHERE email=$1', [body.email]))
    throw new HttpError(409, 'Este e-mail já está cadastrado');

  const hash = await bcrypt.hash(body.password, 11);
  const admins = (process.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase());
  const u = await one<{ id: string }>(
    `INSERT INTO users(email, password_hash, name, birthdate, gender, is_admin)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [body.email, hash, body.name, body.birthdate, body.gender, admins.includes(body.email)],
  );
  const tokens = await issueTokens(u!.id);
  res.status(201).json({ ...tokens, user: await meProfile(u!.id) });
});

r.post('/login', authLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body);
  const u = await one<{ id: string; password_hash: string; banned: boolean }>(
    'SELECT id, password_hash, banned FROM users WHERE email=$1',
    [body.email],
  );
  if (!u || !(await bcrypt.compare(body.password, u.password_hash)))
    throw new HttpError(401, 'E-mail ou senha incorretos');
  if (u.banned) throw new HttpError(403, 'Conta suspensa');
  const tokens = await issueTokens(u.id);
  res.json({ ...tokens, user: await meProfile(u.id) });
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

export default r;
