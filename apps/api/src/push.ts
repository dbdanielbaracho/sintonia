// Notificações push, como no Tinder: no app (Android/iPhone, pelo serviço do Expo, que entrega via FCM e APNs)
// e no site (Web Push, padrão dos navegadores — Chrome, Edge, Firefox e Safari no iPhone com o site na Tela de Início).
import webpush from 'web-push';
import { one, q } from './db.js';

export const NOTIF_KINDS = ['matches', 'messages', 'likes', 'superlikes', 'doubleDate', 'matchmaker'] as const;
export type NotifKind = (typeof NOTIF_KINDS)[number];
export type NotifPrefs = Record<NotifKind, boolean>;

export function prefsOf(u: { notif_prefs?: Record<string, unknown> | null }): NotifPrefs {
  const saved = u.notif_prefs ?? {};
  return Object.fromEntries(NOTIF_KINDS.map((k) => [k, saved[k] !== false])) as NotifPrefs;
}

// ---------- Chaves VAPID (Web Push) ----------
// Vêm das variáveis VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY; sem elas, o servidor gera um par uma única vez e guarda no banco.
let vapid: { publicKey: string; privateKey: string } | null = null;
export async function vapidKeys() {
  if (vapid) return vapid;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    let row = await one<{ value: any }>(`SELECT value FROM app_secrets WHERE key='vapid'`);
    if (!row) {
      await q(`INSERT INTO app_secrets(key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(webpush.generateVAPIDKeys())]);
      row = await one<{ value: any }>(`SELECT value FROM app_secrets WHERE key='vapid'`);
    }
    vapid = { publicKey: row!.value.publicKey, privateKey: row!.value.privateKey };
  }
  const subject = process.env.VAPID_SUBJECT || `mailto:${process.env.LEGAL_EMAIL || 'contato@sintonia.app'}`;
  webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey);
  return vapid;
}

// ---------- Aparelhos ----------
export async function saveDevice(userId: string, kind: 'expo' | 'web', token: string, keys: unknown = null, platform: string | null = null) {
  await q(
    `INSERT INTO push_devices(user_id, kind, token, keys, platform) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, keys=EXCLUDED.keys, platform=EXCLUDED.platform, last_seen_at=now()`,
    [userId, kind, token, keys ? JSON.stringify(keys) : null, platform],
  );
}
export const removeDevice = (userId: string, token: string) => q('DELETE FROM push_devices WHERE user_id=$1 AND token=$2', [userId, token]);
const dropToken = (token: string) => q('DELETE FROM push_devices WHERE token=$1', [token]);

// ---------- Envio ----------
export interface PushMessage { title: string; body: string; url?: string; tag?: string }
export const sent: { userId: string; kind: NotifKind; msg: PushMessage }[] = []; // usado pelos testes automáticos

async function unreadCount(userId: string) {
  const r = await one<{ n: number }>(
    `SELECT count(*)::int n FROM messages x JOIN matches m ON m.id = x.match_id
      WHERE (m.user_a=$1 OR m.user_b=$1) AND m.unmatched_at IS NULL AND x.sender_id <> $1 AND x.read_at IS NULL`,
    [userId],
  );
  return r?.n ?? 0;
}

export async function sendPush(userId: string, kind: NotifKind, msg: PushMessage) {
  const u = await one<{ notif_prefs: any; banned: boolean }>('SELECT notif_prefs, banned FROM users WHERE id=$1', [userId]);
  if (!u || u.banned || !prefsOf(u)[kind]) return 0;
  if (process.env.PUSH_TEST_LOG === 'true') sent.push({ userId, kind, msg });
  const devices = await q<{ kind: string; token: string; keys: any }>('SELECT kind, token, keys FROM push_devices WHERE user_id=$1', [userId]);
  if (!devices.length) return 0;
  const expo = devices.filter((d) => d.kind === 'expo');
  const web = devices.filter((d) => d.kind === 'web');
  let ok = 0;

  if (expo.length) {
    const badge = await unreadCount(userId).catch(() => undefined);
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', Accept: 'application/json',
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(expo.map((d) => ({
          to: d.token, title: msg.title, body: msg.body, sound: 'default', priority: 'high', channelId: 'default',
          badge, data: { url: msg.url ?? '/' },
        }))),
        signal: AbortSignal.timeout(8000),
      });
      const out = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
      for (const [i, t] of (out?.data ?? []).entries()) {
        if (t.status === 'ok') ok++;
        else if (t.details?.error === 'DeviceNotRegistered') await dropToken(expo[i].token);
      }
    } catch (e) {
      console.warn('[push] Expo falhou:', (e as Error).message);
    }
  }

  if (web.length) {
    await vapidKeys();
    const payload = JSON.stringify({ title: msg.title, body: msg.body, url: msg.url ?? '/', tag: msg.tag ?? kind });
    await Promise.all(web.map(async (d) => {
      try {
        await webpush.sendNotification({ endpoint: d.token, keys: d.keys }, payload, { TTL: 86_400, urgency: 'high', timeout: 8000 });
        ok++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await dropToken(d.token);
        else console.warn('[push] Web Push falhou:', e?.statusCode ?? e?.message);
      }
    }));
  }
  return ok;
}
