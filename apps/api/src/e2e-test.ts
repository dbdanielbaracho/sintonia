// Teste ponta a ponta: cadastro → foto → localização → swipe → match → chat em tempo real.
// Uso: com a API rodando, `API_URL=http://localhost:4000 npm test -w apps/api`
import { io } from 'socket.io-client';

const API = process.env.API_URL ?? 'http://localhost:4000';
let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};

async function call(path: string, opts: { method?: string; token?: string; body?: any; form?: FormData } = {}) {
  const res = await fetch(API + '/api' + path, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: {
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// PNG 1x1
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function makeUser(tag: string, gender: string, showMe: string[]) {
  const email = `e2e-${tag}-${Date.now()}@test.dev`;
  const reg = await call('/auth/register', { body: { email, password: 'senha-forte-1' } });
  ok(reg.status === 201 && reg.data.user.missingSteps.includes('rules'), `cadastro ${tag}`);
  const token = reg.data.accessToken;
  const p1 = await call('/me', { method: 'PATCH', token, body: { acceptRules: true, name: tag, birthdate: '1995-05-10', gender, showMe, relationshipGoal: 'long_term', bio: 'oi', maxDistanceKm: 100 } });
  ok(p1.status === 200 && p1.data.missingSteps.join() === 'photos,location', `passos de perfil ${tag}`);
  for (const _ of [1, 2]) {
    const form = new FormData();
    form.append('photo', new Blob([PNG], { type: 'image/png' }), 'a.png');
    await call('/me/photos', { token, form });
  }
  const loc = await call('/me/location', { method: 'PUT', token, body: { lat: -23.56, lng: -46.65 } });
  ok(loc.data.onboarded === true && loc.data.photos.length === 2, `onboarding completo ${tag}`);
  return { token, id: reg.data.user.id as string, refresh: reg.data.refreshToken as string, email };
}

async function main() {
  const kid = await call('/auth/register', { body: { email: `kid${Date.now()}@t.dev`, password: '12345678' } });
  const minor = await call('/me', { method: 'PATCH', token: kid.data.accessToken, body: { birthdate: '2012-01-01' } });
  ok(minor.status === 403, 'bloqueia menores de 18');
  const kidAgain = await call('/auth/login', { body: { email: kid.data.user.email, password: '12345678' } });
  ok(kidAgain.status === 403, 'conta de menor fica bloqueada');

  const a = await makeUser('Alice', 'woman', ['man']);
  const b = await makeUser('Bruno', 'man', ['woman']);

  const dA = await call('/discover?limit=50', { token: a.token });
  ok(dA.data.some((p: any) => p.id === b.id), 'Alice vê Bruno na descoberta');
  const dB = await call('/discover?limit=50', { token: b.token });
  ok(dB.data.some((p: any) => p.id === a.id), 'Bruno vê Alice na descoberta');

  const sockB = io(API, { auth: { token: b.token }, transports: ['websocket'] });
  const sockA = io(API, { auth: { token: a.token }, transports: ['websocket'] });
  await Promise.all([sockA, sockB].map((s) => new Promise((r) => s.on('connect', () => r(null)))));
  const matchEvent = new Promise<any>((r) => sockB.once('match:new', r));

  const s1 = await call('/swipes', { token: a.token, body: { targetId: b.id, action: 'like' } });
  ok(s1.data.matched === false, 'like de Alice ainda não é match');
  const dup = await call('/swipes', { token: a.token, body: { targetId: b.id, action: 'like' } });
  ok(dup.status === 409, 'swipe duplicado é recusado');
  const s2 = await call('/swipes', { token: b.token, body: { targetId: a.id, action: 'superlike' } });
  ok(s2.data.matched === true, 'super like de Bruno gera match');
  const evt = await matchEvent;
  ok(evt.matchId === s2.data.matchId, 'evento match:new em tempo real');

  const matchId = s2.data.matchId;
  const gotMsg = new Promise<any>((r) => sockB.once('message:new', r));
  const ack: any = await new Promise((r) => sockA.emit('message:send', { matchId, body: 'Oi Bruno!' }, r));
  ok(ack.ok, 'mensagem enviada via socket');
  ok((await gotMsg).body === 'Oi Bruno!', 'Bruno recebe a mensagem em tempo real');

  const list = await call('/matches', { token: b.token });
  ok(list.data[0]?.unread === 1, 'contador de não lidas');
  await call('/premium/dev-activate', { token: a.token, body: { plan: 'platinum' } }); // "Visto" é do Platinum
  const readEvt = new Promise<any>((r) => sockA.once('message:read', r));
  await call(`/matches/${matchId}/read`, { token: b.token, body: {} });
  ok((await readEvt).matchId === matchId, 'confirmação de leitura em tempo real');

  const hist = await call(`/matches/${matchId}/messages`, { token: a.token });
  ok(hist.data.messages.length === 1, 'histórico do chat');

  const stranger = await makeUser('Carla', 'woman', ['man']);
  const forbidden = await call(`/matches/${matchId}/messages`, { token: stranger.token });
  ok(forbidden.status === 404, 'terceiros não leem o chat');

  const rew = await call('/swipes/rewind', { token: stranger.token, body: {} });
  ok(rew.status === 402, 'rewind exige Plus');
  const likes = await call('/likes', { token: stranger.token });
  ok(likes.data.locked === true, '"quem curtiu" bloqueado no grátis');

  const rep = await call('/reports', { token: a.token, body: { userId: b.id, reason: 'spam' } });
  ok(rep.status === 201, 'denúncia registrada');
  const after = await call('/matches', { token: a.token });
  ok(after.data.length === 0, 'denúncia desfaz o match');
  const d2 = await call('/discover?limit=50', { token: b.token });
  ok(!d2.data.some((p: any) => p.id === a.id), 'bloqueado some da descoberta');

  const ref = await call('/auth/refresh', { body: { refreshToken: a.refresh } });
  ok(ref.status === 200 && ref.data.accessToken, 'refresh token rotaciona');
  const reuse = await call('/auth/refresh', { body: { refreshToken: a.refresh } });
  ok(reuse.status === 401, 'refresh antigo é invalidado');

  const cfg = await call('/auth/config');
  ok('phone' in cfg.data && 'google' in cfg.data && !('facebook' in cfg.data), 'config dos métodos de entrada');
  const bday = await call('/me', { method: 'PATCH', token: a.token, body: { birthdate: '1990-01-01' } });
  ok(bday.status === 400, 'aniversário não pode ser trocado');
  const badReset = await call('/auth/reset-password', { body: { token: 'x'.repeat(30), password: 'novasenha123' } });
  ok(badReset.status === 400, 'link de redefinição inválido é recusado');

  const del = await call('/me', { method: 'DELETE', token: stranger.token, body: { password: 'senha-forte-1' } });
  ok(del.status === 200, 'excluir conta');

  sockA.close();
  sockB.close();
  console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo ✅');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
