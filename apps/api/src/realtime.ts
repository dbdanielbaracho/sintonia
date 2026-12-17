import type { Server } from 'socket.io';
import { sendPush, type NotifKind } from './push.js';

let io: Server | null = null;
export const setIO = (s: Server) => (io = s);

export function emitTo(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function isOnline(userId: string) {
  return (io?.sockets.adapter.rooms.get(`user:${userId}`)?.size ?? 0) > 0;
}

// Notificação push (app e site) quando a pessoa não está com o Sintonia aberto.
export async function notify(userId: string, kind: NotifKind, title: string, body: string, url = '/') {
  if (isOnline(userId)) return;
  await sendPush(userId, kind, { title, body, url }).catch((e) => console.warn('[push] falhou', (e as Error).message));
}
