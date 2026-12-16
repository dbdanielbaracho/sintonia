// Integrações externas: e-mail (Resend), login social (Google/Apple) e moderação de fotos (Sightengine).
// Cada uma só liga quando as variáveis de ambiente correspondentes existem.
import crypto from 'node:crypto';
import { RekognitionClient, CompareFacesCommand } from '@aws-sdk/client-rekognition';
import { readPhoto } from './storage.js';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { HttpError } from './lib.js';

const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// Só para desenvolvimento/testes: escreve os e-mails no log em vez de enviar (nunca em produção).
export const EMAIL_DEV = process.env.NODE_ENV !== 'production' && process.env.EMAIL_DEV_LOG === 'true';

export const config = {
  email: !!process.env.RESEND_API_KEY || EMAIL_DEV,
  googleClientIds: list(process.env.GOOGLE_CLIENT_IDS),
  appleClientIds: list(process.env.APPLE_CLIENT_IDS),
  moderation: !!(process.env.SIGHTENGINE_USER && process.env.SIGHTENGINE_SECRET),
  facebookAppId: process.env.FACEBOOK_APP_ID ?? '',
  facebook: !!process.env.FACEBOOK_APP_ID,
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
  if (EMAIL_DEV) { console.log(`[email:dev] para ${to}: ${subject}`); return; }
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
    // Sem precisar da Chave Secreta: o próprio token diz a qual app pertence (/app) e de quem é (/me).
    const [app, me]: any[] = await Promise.all([
      fetch(`${GRAPH}/app?fields=id&access_token=${encodeURIComponent(token)}`).then((r) => r.json()),
      fetch(`${GRAPH}/me?fields=id,first_name,email&access_token=${encodeURIComponent(token)}`).then((r) => r.json()),
    ]);
    if (app.error) throw new Error(`/app: ${app.error.message} (código ${app.error.code})`);
    if (String(app.id) !== appId) throw new Error(`token de outro app (${app.id})`);
    if (me.error) throw new Error(`/me: ${me.error.message} (código ${me.error.code})`);
    if (!me.id) throw new Error('sem usuário');
    return { provider: 'facebook', sub: String(me.id), email: me.email ? String(me.email).toLowerCase() : null, name: me.first_name ?? null };
  } catch (e) {
    console.warn('[facebook] login recusado:', (e as Error).message);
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

// ---------- Verificação de rosto (AWS Rekognition, opcional) ----------
// Sem as chaves AWS, a selfie vai para revisão manual no painel de moderação.
const rekognition = process.env.AWS_REKOGNITION_KEY_ID
  ? new RekognitionClient({
      region: process.env.AWS_REKOGNITION_REGION ?? 'us-east-1',
      credentials: { accessKeyId: process.env.AWS_REKOGNITION_KEY_ID, secretAccessKey: process.env.AWS_REKOGNITION_SECRET ?? '' },
    })
  : null;

export async function compareFaces(selfie: Buffer, photoKey: string): Promise<number | null> {
  if (!rekognition) return null;
  const photo = await readPhoto(photoKey);
  if (!photo) return null;
  try {
    const r = await rekognition.send(new CompareFacesCommand({
      SourceImage: { Bytes: selfie }, TargetImage: { Bytes: photo.body }, SimilarityThreshold: 80,
    }));
    return r.FaceMatches?.[0]?.Similarity ?? 0;
  } catch (e) {
    console.warn('[rekognition]', (e as Error).message);
    return null;
  }
}

// ---------- GIFs (Tenor ou Giphy) ----------
export async function searchGifs(qs: string): Promise<{ id: string; url: string; preview: string; width: number; height: number }[]> {
  if (process.env.TENOR_API_KEY) {
    const u = new URL(qs ? 'https://tenor.googleapis.com/v2/search' : 'https://tenor.googleapis.com/v2/featured');
    u.search = new URLSearchParams({ key: process.env.TENOR_API_KEY, client_key: 'sintonia', q: qs, limit: '24', locale: 'pt_BR', contentfilter: 'medium', media_filter: 'gif,tinygif' }).toString();
    const d: any = await (await fetch(u)).json();
    return (d.results ?? []).map((g: any) => ({
      id: g.id, url: g.media_formats.gif.url, preview: g.media_formats.tinygif.url,
      width: g.media_formats.tinygif.dims[0], height: g.media_formats.tinygif.dims[1],
    }));
  }
  if (process.env.GIPHY_API_KEY) {
    const u = new URL(qs ? 'https://api.giphy.com/v1/gifs/search' : 'https://api.giphy.com/v1/gifs/trending');
    u.search = new URLSearchParams({ api_key: process.env.GIPHY_API_KEY, q: qs, limit: '24', rating: 'pg-13', lang: 'pt' }).toString();
    const d: any = await (await fetch(u)).json();
    return (d.data ?? []).map((g: any) => ({
      id: g.id, url: g.images.original.url, preview: g.images.fixed_width_small.url,
      width: Number(g.images.fixed_width_small.width), height: Number(g.images.fixed_width_small.height),
    }));
  }
  throw new HttpError(503, 'GIFs ainda não configurados');
}
export const gifsEnabled = () => !!(process.env.TENOR_API_KEY || process.env.GIPHY_API_KEY);
export const isAllowedGif = (url: string) => /^https:\/\/(media\d*\.tenor\.com|media\d*\.giphy\.com|i\.giphy\.com)\//.test(url);

// ---------- Hino (Spotify, opcional) ----------
let spotifyToken: { token: string; exp: number } | null = null;
// Sem Spotify configurado, a busca usa o catálogo público da Apple (iTunes Search API, gratuito e sem chave).
async function searchItunes(qs: string) {
  const u = new URL('https://itunes.apple.com/search');
  u.search = new URLSearchParams({ term: qs, entity: 'song', limit: '10', country: 'BR' }).toString();
  const d: any = await (await fetch(u)).json();
  return (d.results ?? []).map((t: any) => ({
    appleId: String(t.trackId), title: t.trackName, artist: t.artistName, image: t.artworkUrl100,
  }));
}

export async function searchSongs(qs: string) {
  if (!process.env.SPOTIFY_CLIENT_ID || !process.env.SPOTIFY_CLIENT_SECRET) return searchItunes(qs);
  if (!spotifyToken || spotifyToken.exp < Date.now()) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    const d: any = await r.json();
    if (!d.access_token) throw new HttpError(502, 'Spotify indisponível');
    spotifyToken = { token: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 };
  }
  const u = new URL('https://api.spotify.com/v1/search');
  u.search = new URLSearchParams({ q: qs, type: 'track', limit: '10', market: 'BR' }).toString();
  const d: any = await (await fetch(u, { headers: { Authorization: `Bearer ${spotifyToken.token}` } })).json();
  return (d.tracks?.items ?? []).map((t: any) => ({
    spotifyId: t.id, title: t.name, artist: t.artists.map((a: any) => a.name).join(', '), image: t.album.images?.at(-1)?.url,
  }));
}
export const songsEnabled = () => true;
// Capas de música só dos serviços que usamos (evita imagem de qualquer site no perfil).
export const isAllowedCover = (url: string) => /^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com|mzstatic\.com)\//i.test(url);

// ---------- Busca de cidades (Passaporte) — Open-Meteo, gratuito e sem chave ----------
export async function searchCities(qs: string) {
  const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
  u.search = new URLSearchParams({ name: qs, count: '8', language: 'pt', format: 'json' }).toString();
  const d: any = await (await fetch(u)).json();
  return (d.results ?? []).map((c: any) => ({
    city: [c.name, c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lng: c.longitude,
  }));
}
