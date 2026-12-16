import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { one, q } from './db.js';

export const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-me';
if (process.env.NODE_ENV === 'production' && JWT_SECRET === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET precisa ser definido em produção');
}
const ACCESS_TTL = '15m';
const REFRESH_DAYS = 30;

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export type AuthedRequest = Request & { userId: string };

export function signAccess(userId: string) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: ACCESS_TTL });
}

export function verifyAccess(token: string): string {
  const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
  if (!payload.sub) throw new HttpError(401, 'Token inválido');
  return payload.sub;
}

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export async function issueTokens(userId: string) {
  const refresh = crypto.randomBytes(48).toString('base64url');
  await q(
    `INSERT INTO refresh_tokens(user_id, token_hash, expires_at) VALUES ($1,$2, now() + ($3 || ' days')::interval)`,
    [userId, sha(refresh), String(REFRESH_DAYS)],
  );
  return { accessToken: signAccess(userId), refreshToken: refresh };
}

export async function rotateRefresh(refresh: string) {
  const row = await one<{ id: string; user_id: string }>(
    `UPDATE refresh_tokens SET revoked = true
       WHERE token_hash = $1 AND revoked = false AND expires_at > now()
     RETURNING id, user_id`,
    [sha(refresh)],
  );
  if (!row) throw new HttpError(401, 'Sessão expirada, entre novamente');
  const user = await one<{ banned: boolean }>('SELECT banned FROM users WHERE id=$1', [row.user_id]);
  if (!user || user.banned) throw new HttpError(403, 'Conta suspensa');
  return issueTokens(row.user_id);
}

export async function revokeRefresh(refresh: string) {
  await q('UPDATE refresh_tokens SET revoked = true WHERE token_hash = $1', [sha(refresh)]);
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return next(new HttpError(401, 'Não autenticado'));
  try {
    const userId = verifyAccess(token);
    const u = await one<{ banned: boolean }>(
      'UPDATE users SET last_active_at = now() WHERE id=$1 RETURNING banned',
      [userId],
    );
    if (!u) return next(new HttpError(401, 'Usuário não encontrado'));
    if (u.banned) return next(new HttpError(403, 'Conta suspensa'));
    (req as AuthedRequest).userId = userId;
    next();
  } catch {
    next(new HttpError(401, 'Token inválido ou expirado', 'token_expired'));
  }
}

export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const u = await one<{ is_admin: boolean }>('SELECT is_admin FROM users WHERE id=$1', [
    (req as AuthedRequest).userId,
  ]);
  if (!u?.is_admin) return next(new HttpError(403, 'Apenas administradores'));
  next();
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpError(400, `${first.path.join('.') || 'dados'}: ${first.message}`, 'validation');
  }
  return r.data;
}

export function ageFrom(birthdate: string | Date): number {
  const b = new Date(birthdate);
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export function isPremium(u: { is_premium: boolean; premium_until: string | Date | null }) {
  return u.is_premium && (!u.premium_until || new Date(u.premium_until) > new Date());
}

export const LIMITS = {
  free: { likesPerDay: 100, superlikesPerDay: 1 },
  premium: { likesPerDay: Infinity, superlikesPerDay: 5 },
};
