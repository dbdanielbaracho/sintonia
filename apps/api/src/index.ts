import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';
import { HttpError, requireAuth, verifyAccess } from './lib.js';
import { one } from './db.js';
import { cfg, startConfigRefresh } from './settings.js';
import { setIO, emitTo, notify } from './realtime.js';
import { readPhoto } from './storage.js';
import authRoutes from './routes/auth.js';
import meRoutes from './routes/me.js';
import discoverRoutes from './routes/discover.js';
import ddRoutes from './routes/doubledate.js';
import matchRoutes, { sendMessage, markRead, loadMatch } from './routes/matches.js';
import safetyRoutes from './routes/safety.js';
import premiumRoutes, { stripeWebhook } from './routes/premium.js';
import miscRoutes from './routes/misc.js';
import publicRoutes from './routes/public.js';
import dateRoutes from './routes/dates.js';
import { matchmakerRoutes, matchmakerGuestRoutes } from './routes/matchmaker.js';

const app = express();
const server = http.createServer(app);
const origins = (process.env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim());
const corsOrigin = origins.includes('*') ? true : origins;

app.set('trust proxy', 1);
// COOP same-origin-allow-popups: necessário para as janelas de login do Google conversarem com o site.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, contentSecurityPolicy: false }));
app.use(cors({ origin: corsOrigin }));
app.post('/api/premium/webhook', ...stripeWebhook);
app.use(express.json({ limit: '200kb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', async (_req, res) => {
  await one('SELECT 1');
  res.json({ ok: true });
});

app.get('/media/*key', async (req, res) => {
  const key = ([] as string[]).concat((req.params as any).key).join('/');
  if (!key.startsWith('photos/')) return res.status(404).end(); // selfies de verificação nunca são públicas
  const file = await readPhoto(key);
  if (!file) return res.status(404).end();
  res.setHeader('Content-Type', file.type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(file.body);
});

// Dados legais (Termos/Privacidade) vêm de variáveis de ambiente — muda sem novo deploy de código.
app.get('/api/legal', (_req, res) => {
  res.json({
    controller: process.env.LEGAL_COMPANY || 'Sintonia',
    document: process.env.LEGAL_DOCUMENT || '',
    email: process.env.LEGAL_EMAIL || 'privacidade@sintonia.app',
    address: process.env.LEGAL_ADDRESS || '',
    updated: process.env.LEGAL_UPDATED || '16 de dezembro de 2026',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api', miscRoutes);
app.use('/api', publicRoutes);
app.use('/api/mm', matchmakerGuestRoutes);
app.use('/api/premium', premiumRoutes);
app.use('/api/me', requireAuth, meRoutes);
app.use('/api/matches', requireAuth, matchRoutes);
app.use('/api/dd', requireAuth, ddRoutes);
app.use('/api/dates', requireAuth, dateRoutes);
app.use('/api/matchmaker', requireAuth, matchmakerRoutes);
app.use('/api', requireAuth, discoverRoutes);
app.use('/api', requireAuth, safetyRoutes);

// Serve o web app compilado (apps/web/dist) no mesmo domínio, se existir.
const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(here, '..', '..', 'web', 'dist');
if (fs.existsSync(webDist)) {
  // O service worker (notificações do site) não pode ficar em cache, senão as atualizações demoram a chegar.
  app.get('/sw.js', (_req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(webDist, 'sw.js')); });
  app.use(express.static(webDist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api|media|socket\.io).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Rota não encontrada')));
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err instanceof HttpError ? err.status : err?.status ?? 500;
  if (status >= 500 && !(err instanceof HttpError)) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Erro interno' : err.message, code: err.code });
});

// ---------- Tempo real ----------
const io = new Server(server, { cors: { origin: corsOrigin } });
setIO(io);

io.use((socket, next) => {
  try {
    const token = String(socket.handshake.auth?.token ?? '');
    (socket.data as any).userId = verifyAccess(token);
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  const userId = (socket.data as any).userId as string;
  socket.join(`user:${userId}`);

  socket.on('message:send', async (p: { matchId: string; body: string; gifUrl?: string; confirm?: boolean }, ack?: (r: unknown) => void) => {
    try {
      ack?.({ ok: true, message: await sendMessage(p.matchId, userId, p.body, p.gifUrl, p.confirm) });
    } catch (e: any) {
      ack?.({ ok: false, error: e.message, code: e.code });
    }
  });
  socket.on('message:read', async (p: { matchId: string }) => {
    await markRead(p.matchId, userId).catch(() => {});
  });
  // Chamada de vídeo entre matches (WebRTC): o servidor só repassa a sinalização.
  for (const ev of ['call:invite', 'call:accept', 'call:reject', 'call:end', 'call:signal'] as const) {
    socket.on(ev, async (p: { matchId: string; [k: string]: unknown }) => {
      try {
        if (ev === 'call:invite' && !cfg().enabled.video) return;
        const m = await loadMatch(String(p.matchId), userId);
        if (ev === 'call:invite') {
          const me = await one<{ name: string }>('SELECT name FROM users WHERE id=$1', [userId]);
          emitTo(m.otherId, ev, { ...p, matchId: m.id, from: userId, fromName: me?.name });
          notify(m.otherId, 'messages', me?.name ?? 'Sintonia', 'Está te chamando para uma videochamada 📹', `/chat/${m.id}`);
        } else emitTo(m.otherId, ev, { ...p, matchId: m.id, from: userId });
      } catch {}
    });
  }
  socket.on('typing', async (p: { matchId: string; typing: boolean }) => {
    try {
      const m = await loadMatch(p.matchId, userId);
      emitTo(m.otherId, 'typing', { matchId: m.id, typing: !!p.typing });
    } catch {}
  });
});

const port = Number(process.env.PORT ?? 4000);
startConfigRefresh();
server.listen(port, () => console.log(`[api] Sintonia ouvindo na porta ${port}`));
