import type { Server } from 'socket.io';
import { one } from './db.js';

let io: Server | null = null;
export const setIO = (s: Server) => (io = s);

export function emitTo(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function isOnline(userId: string) {
  return (io?.sockets.adapter.rooms.get(`user:${userId}`)?.size ?? 0) > 0;
}

// Notificação push (Expo) quando o usuário não está com o app aberto.
export async function notify(userId: string, title: string, body: string, data: Record<string, unknown> = {}) {
  if (isOnline(userId)) return;
  const u = await one<{ push_token: string | null }>('SELECT push_token FROM users WHERE id=$1', [userId]);
  if (!u?.push_token?.startsWith('ExponentPushToken')) return;
  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: u.push_token, title, body, data, sound: 'default' }),
    });
  } catch (e) {
    console.warn('[push] falhou', (e as Error).message);
  }
}
