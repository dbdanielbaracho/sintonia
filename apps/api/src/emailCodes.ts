// Códigos de 6 dígitos por e-mail, como o Tinder faz para entrar em aparelho novo e confirmar o e-mail.
import crypto from 'node:crypto';
import { one, q } from './db.js';
import { HttpError } from './lib.js';
import { EMAIL_DEV, sendEmail } from './external.js';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const MAX_ATTEMPTS = 5;

export async function sendEmailCode(email: string, userId: string | null, purpose: 'login' | 'verify' | 'college', name?: string | null) {
  // No máximo 1 código a cada 30 s por e-mail.
  const recent = await one(`SELECT 1 FROM email_codes WHERE email=$1 AND purpose=$2 AND created_at > now() - interval '30 seconds'`, [email, purpose]);
  if (recent) throw new HttpError(429, 'Aguarde alguns segundos para pedir outro código');
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await q(`UPDATE email_codes SET used_at=now() WHERE email=$1 AND purpose=$2 AND used_at IS NULL`, [email, purpose]);
  await q(
    `INSERT INTO email_codes(email, purpose, user_id, code_hash, expires_at) VALUES ($1,$2,$3,$4, now() + interval '15 minutes')`,
    [email, purpose, userId, sha(`${email}:${code}`)],
  );
  const hello = name ? `Oi, ${name.replace(/[<>&"]/g, '')}!` : 'Oi!';
  const what = purpose === 'login' ? (userId ? 'entrar no Sintonia' : 'criar sua conta no Sintonia') : purpose === 'college' ? 'confirmar seu e-mail da faculdade no Sintonia' : 'confirmar seu e-mail no Sintonia';
  await sendEmail(email, `${code} é o seu código do Sintonia`, `
    <div style="font-family:system-ui,sans-serif;max-width:480px">
      <h2 style="color:#a12ed6">${hello}</h2>
      <p>Use este código para ${what}. Ele vale por 15 minutos.</p>
      <p style="font-size:34px;font-weight:800;letter-spacing:8px;margin:18px 0">${code}</p>
      <p style="color:#777;font-size:13px">Se não foi você, ignore este e-mail. Nunca compartilhe este código.</p>
    </div>`);
  return EMAIL_DEV ? code : undefined;
}

// Confere o código; devolve o usuário dono do código (null = e-mail ainda sem conta).
export async function checkEmailCode(email: string, code: string, purpose: 'login' | 'verify' | 'college'): Promise<string | null> {
  const row = await one<{ id: string; user_id: string | null; code_hash: string; attempts: number }>(
    `SELECT id, user_id, code_hash, attempts FROM email_codes
     WHERE email=$1 AND purpose=$2 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
    [email, purpose],
  );
  if (!row || row.attempts >= MAX_ATTEMPTS) throw new HttpError(400, 'Código expirado. Peça um novo.');
  const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(sha(`${email}:${code}`)));
  if (!ok) {
    await q('UPDATE email_codes SET attempts = attempts + 1 WHERE id=$1', [row.id]);
    throw new HttpError(400, 'Código incorreto');
  }
  await q('UPDATE email_codes SET used_at=now() WHERE id=$1', [row.id]);
  return row.user_id;
}
