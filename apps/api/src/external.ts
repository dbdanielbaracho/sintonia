// Integrações externas: e-mail (Resend), login social (Google/Apple) e moderação de fotos (Sightengine).
// Cada uma só liga quando as variáveis de ambiente correspondentes existem.
import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { HttpError } from './lib.js';

const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  email: !!process.env.RESEND_API_KEY,
  googleClientIds: list(process.env.GOOGLE_CLIENT_IDS),
  appleClientIds: list(process.env.APPLE_CLIENT_IDS),
  moderation: !!(process.env.SIGHTENGINE_USER && process.env.SIGHTENGINE_SECRET),
  facebookAppId: process.env.FACEBOOK_APP_ID ?? '',
  facebook: !!(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
  sms: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID),
};

// ---------- SMS (Twilio Verify) ----------
// Igual ao Tinder: com SMS configurado, toda conta precisa confirmar um celular.
const twilioAuth = () => 'Basic ' + Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
const verifyUrl = (path: string) => `https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SERVICE_SID}/${path}`;
export const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export async function sendSmsCode(phone: string) {
  if (!config.sms) throw new HttpError(503, 'Login por celular ainda não configurado');
  const res = await fetch(verifyUrl('Verifications'), {
    method: 'POST',
    headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: phone, Channel: 'sms', Locale: 'pt-BR' }),
  });
  if (!res.ok) {
    const d: any = await res.json().catch(() => ({}));
    if (d.code === 60203) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e peça um novo código.');
    if (d.code === 60200 || d.code === 60410) throw new HttpError(400, 'Número de celular inválido ou não atendido');
    console.error('[sms] falhou', res.status, d);
    throw new HttpError(502, 'Não foi possível enviar o SMS agora');
  }
}

export async function checkSmsCode(phone: string, code: string): Promise<boolean> {
  if (!config.sms) throw new HttpError(503, 'Login por celular ainda não configurado');
  const res = await fetch(verifyUrl('VerificationCheck'), {
    method: 'POST',
    headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: phone, Code: code }),
  });
  if (res.status === 404) return false; // código expirado ou já usado
  const d: any = await res.json().catch(() => ({}));
  if (d.code === 60202) throw new HttpError(429, 'Muitas tentativas erradas. Peça um novo código.');
  return d.status === 'approved';
}

// ---------- E-mail ----------
export async function sendEmail(to: string, subject: string, html: string) {
  if (!config.email) throw new HttpError(503, 'Envio de e-mail ainda não configurado');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? 'Sintonia <no-reply@sintonia.app>',
      to, subject, html,
      // respostas dos usuários vão para o e-mail de contato
      ...(process.env.EMAIL_REPLY_TO || process.env.LEGAL_EMAIL ? { reply_to: process.env.EMAIL_REPLY_TO || process.env.LEGAL_EMAIL } : {}),
    }),
  });
  if (!res.ok) {
    console.error('[email] falhou', res.status, await res.text().catch(() => ''));
    throw new HttpError(502, 'Não foi possível enviar o e-mail agora');
  }
}

// ---------- Login social ----------
const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const appleJwks = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

export interface SocialIdentity { provider: 'google' | 'apple' | 'facebook'; sub: string; email: string | null; name: string | null }

export async function verifyGoogle(idToken: string): Promise<SocialIdentity> {
  if (!config.googleClientIds.length) throw new HttpError(503, 'Login com Google não configurado');
  try {
    const { payload } = await jwtVerify(idToken, googleJwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: config.googleClientIds,
    });
    const verified = payload.email_verified === true || payload.email_verified === 'true';
    return { provider: 'google', sub: String(payload.sub), email: verified ? String(payload.email).toLowerCase() : null, name: (payload.given_name as string) ?? null };
  } catch {
    throw new HttpError(401, 'Login com Google inválido');
  }
}

export async function verifyApple(idToken: string, name?: string | null): Promise<SocialIdentity> {
  if (!config.appleClientIds.length) throw new HttpError(503, 'Login com Apple não configurado');
  try {
    const { payload } = await jwtVerify(idToken, appleJwks, { issuer: 'https://appleid.apple.com', audience: config.appleClientIds });
    return { provider: 'apple', sub: String(payload.sub), email: payload.email ? String(payload.email).toLowerCase() : null, name: name ?? null };
  } catch {
    throw new HttpError(401, 'Login com Apple inválido');
  }
}

// Facebook: aceita o access token (web e Android) ou o token OIDC do "Limited Login" (iOS).
const GRAPH = 'https://graph.facebook.com/v26.0';
const fbJwks = createRemoteJWKSet(new URL('https://limited.facebook.com/.well-known/oauth/openid/jwks/'));

export async function verifyFacebook(input: { accessToken?: string; idToken?: string }): Promise<SocialIdentity> {
  if (!config.facebook) throw new HttpError(503, 'Login com Facebook não configurado');
  const appId = config.facebookAppId;
  try {
    if (input.idToken) {
      const { payload } = await jwtVerify(input.idToken, fbJwks, {
        issuer: ['https://www.facebook.com', 'https://limited.facebook.com'],
        audience: appId,
      });
      return { provider: 'facebook', sub: String(payload.sub), email: payload.email ? String(payload.email).toLowerCase() : null, name: (payload.given_name as string) ?? (payload.name as string) ?? null };
    }
    const token = input.accessToken!;
    const appToken = `${appId}|${process.env.FACEBOOK_APP_SECRET}`;
    const dbg: any = await (await fetch(`${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(appToken)}`)).json();
    if (!dbg.data?.is_valid || String(dbg.data.app_id) !== appId) throw new Error('token');
    const proof = crypto.createHmac('sha256', process.env.FACEBOOK_APP_SECRET!).update(token).digest('hex');
    const me: any = await (await fetch(`${GRAPH}/me?fields=id,first_name,email&access_token=${encodeURIComponent(token)}&appsecret_proof=${proof}`)).json();
    if (!me.id || String(me.id) !== String(dbg.data.user_id)) throw new Error('me');
    return { provider: 'facebook', sub: String(me.id), email: me.email ? String(me.email).toLowerCase() : null, name: me.first_name ?? null };
  } catch {
    throw new HttpError(401, 'Login com Facebook inválido');
  }
}

// ---------- Moderação de fotos ----------
// Recusa nudez explícita, sugestivo forte, violência/gore e gestos ofensivos.
export async function moderatePhoto(buf: Buffer, mime: string): Promise<{ ok: boolean; reason?: string }> {
  if (!config.moderation) return { ok: true };
  const form = new FormData();
  form.append('media', new Blob([new Uint8Array(buf)], { type: mime }), 'photo');
  form.append('models', 'nudity-2.1,gore-2.0,offensive-2.0,weapon');
  form.append('api_user', process.env.SIGHTENGINE_USER!);
  form.append('api_secret', process.env.SIGHTENGINE_SECRET!);
  try {
    const res = await fetch('https://api.sightengine.com/1.0/check.json', { method: 'POST', body: form });
    const d: any = await res.json();
    if (d.status !== 'success') { console.warn('[moderação] erro', d.error?.message); return { ok: true }; }
    const n = d.nudity ?? {};
    if ((n.sexual_activity ?? 0) > 0.4 || (n.sexual_display ?? 0) > 0.4 || (n.erotica ?? 0) > 0.6) return { ok: false, reason: 'nudez' };
    if ((d.gore?.prob ?? 0) > 0.5) return { ok: false, reason: 'conteúdo violento' };
    if ((d.weapon?.classes?.firearm ?? 0) > 0.7) return { ok: false, reason: 'armas' };
    if ((d.offensive?.middle_finger ?? 0) > 0.7 || (d.offensive?.nazi ?? 0) > 0.5) return { ok: false, reason: 'conteúdo ofensivo' };
    return { ok: true };
  } catch (e) {
    console.warn('[moderação] indisponível', (e as Error).message);
    return { ok: true };
  }
}
