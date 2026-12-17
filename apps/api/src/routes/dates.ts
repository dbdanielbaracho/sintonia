// Share My Date (como no Tinder): a pessoa planeja o encontro com um match — dia, hora, lugar e um recado —
// e manda um link para amigos ou família. O link abre para qualquer um, mesmo sem conta, e acompanha as edições.
import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, type AuthedRequest } from '../lib.js';
import { photosFor } from '../profiles.js';
import { requireEnabled } from '../plans.js';
import { cfg } from '../settings.js';
import { loadMatch } from './matches.js';

const r = Router();
const uid = (req: any) => (req as AuthedRequest).userId;
export const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';
r.use((_req, _res, next) => { requireEnabled('shareMyDate'); next(); });

const Fields = z.object({
  startsAt: z.string().datetime({ offset: true }),
  place: z.string().trim().min(2, 'Diga onde vai ser o encontro').max(120),
  address: z.string().trim().max(200).nullish(),
  note: z.string().trim().max(300).nullish(),
});

function checkWhen(startsAt: string) {
  const t = new Date(startsAt).getTime();
  if (t < Date.now() - 3600_000) throw new HttpError(400, 'Escolha um dia e horário que ainda não passaram.');
  const days = cfg().limits.shareDateDaysAhead;
  if (t > Date.now() + days * 86_400_000) throw new HttpError(400, `Dá para planejar encontros com até ${days} dias de antecedência.`);
}

async function serialize(rows: any[]) {
  const others = await q('SELECT id, name FROM users WHERE id = ANY($1)', [rows.map((d) => d.other_id)]);
  const photos = await photosFor(rows.map((d) => d.other_id));
  return rows.map((d) => ({
    id: d.id,
    matchId: d.match_id,
    startsAt: d.starts_at,
    place: d.place,
    address: d.address,
    note: d.note,
    url: `${APP_URL}/encontro/${d.token}`,
    other: { id: d.other_id, name: others.find((o) => o.id === d.other_id)?.name ?? '', photo: photos.get(d.other_id)?.[0]?.url ?? null },
  }));
}

// Meus encontros planejados (os que ainda não passaram). ?matchId= filtra por conversa.
r.get('/', async (req, res) => {
  const matchId = typeof req.query.matchId === 'string' && /^[0-9a-f-]{36}$/.test(req.query.matchId) ? req.query.matchId : null;
  const rows = await q(
    `SELECT * FROM date_plans WHERE user_id=$1 AND canceled_at IS NULL AND starts_at > now() - interval '12 hours'
       AND ($2::uuid IS NULL OR match_id = $2) ORDER BY starts_at`,
    [uid(req), matchId],
  );
  res.json(await serialize(rows));
});

r.post('/', async (req, res) => {
  const body = parse(Fields.extend({ matchId: z.string().uuid() }), req.body);
  checkWhen(body.startsAt);
  const m = await loadMatch(body.matchId, uid(req));
  const row = await one(
    `INSERT INTO date_plans(user_id, match_id, other_id, token, starts_at, place, address, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [uid(req), m.id, m.otherId, crypto.randomBytes(12).toString('base64url'), body.startsAt, body.place, body.address || null, body.note || null],
  );
  res.status(201).json((await serialize([row]))[0]);
});

r.patch('/:id', async (req, res) => {
  const body = parse(Fields.partial(), req.body);
  if (body.startsAt) checkWhen(body.startsAt);
  const cur = await one(`SELECT * FROM date_plans WHERE id=$1 AND user_id=$2 AND canceled_at IS NULL`, [String(req.params.id), uid(req)]);
  if (!cur) throw new HttpError(404, 'Encontro não encontrado');
  const row = await one(
    `UPDATE date_plans SET starts_at=$2, place=$3, address=$4, note=$5, updated_at=now() WHERE id=$1 RETURNING *`,
    [cur.id, body.startsAt ?? cur.starts_at, body.place ?? cur.place,
      body.address === undefined ? cur.address : body.address || null, body.note === undefined ? cur.note : body.note || null],
  );
  res.json((await serialize([row]))[0]);
});

// Cancelar: o link passa a mostrar "Este encontro foi cancelado".
r.delete('/:id', async (req, res) => {
  const row = await one(`UPDATE date_plans SET canceled_at=now() WHERE id=$1 AND user_id=$2 AND canceled_at IS NULL RETURNING id`, [String(req.params.id), uid(req)]);
  if (!row) throw new HttpError(404, 'Encontro não encontrado');
  res.json({ ok: true });
});

export default r;
