// Rotas abertas (sem login): página do Share My Date e a chave pública do Web Push.
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { one } from '../db.js';
import { HttpError, verifyAccess } from '../lib.js';
import { photosFor, publicProfile, isBlockedEitherWay } from '../profiles.js';
import { enabled } from '../plans.js';
import { vapidKeys, sent } from '../push.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

r.get('/push/vapid', async (_req, res) => {
  res.json({ publicKey: (await vapidKeys()).publicKey });
});

// Só em testes locais: o que teria sido enviado por push para um usuário.
if (process.env.PUSH_TEST_LOG === 'true' && process.env.NODE_ENV !== 'production') {
  r.get('/push/test-log/:userId', (req, res) => { res.json(sent.filter((x) => x.userId === req.params.userId)); });
}

// O link do encontro vale até 1 dia depois do horário marcado (como o Tinder, para não circular em redes sociais).
r.get('/share/date/:token', limiter, async (req, res) => {
  if (!enabled('shareMyDate')) throw new HttpError(404, 'Link inválido');
  const d = await one('SELECT * FROM date_plans WHERE token=$1', [String(req.params.token)]);
  if (!d) throw new HttpError(404, 'Link inválido');
  if (d.canceled_at) throw new HttpError(410, 'Este encontro foi cancelado.', 'canceled');
  if (new Date(d.starts_at).getTime() < Date.now() - 86_400_000) throw new HttpError(410, 'Este link expirou: o encontro já passou.', 'expired');
  const [sharer, other] = await Promise.all([one('SELECT * FROM users WHERE id=$1', [d.user_id]), one('SELECT * FROM users WHERE id=$1', [d.other_id])]);
  if (!sharer || sharer.banned) throw new HttpError(404, 'Link inválido');
  const photos = await photosFor([sharer.id, other.id]);
  const op = publicProfile(other, photos.get(other.id));
  // Quem abre o link logado no Sintonia vê o perfil completo do match (só para ver, sem interagir).
  let viewer: string | null = null;
  const h = String(req.headers.authorization ?? '');
  if (h.startsWith('Bearer ')) try { viewer = verifyAccess(h.slice(7)); } catch { viewer = null; }
  const full = !!viewer && !(await isBlockedEitherWay(viewer, other.id));
  res.set('Cache-Control', 'no-store');
  res.json({
    sharer: { name: sharer.name, photo: photos.get(sharer.id)?.[0]?.url ?? null },
    match: {
      name: op.name, age: op.age, verified: op.verified, photo: op.photos[0]?.url ?? null,
      profile: full ? { ...op, distanceKm: null } : null,
    },
    startsAt: d.starts_at,
    place: d.place,
    address: d.address,
    note: d.note,
    updatedAt: d.updated_at,
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.place, d.address].filter(Boolean).join(', '))}`,
  });
});

export default r;
