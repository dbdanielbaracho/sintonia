// Teste dos recursos estilo Tinder. Rode com a API local (NODE_ENV≠production, ADMIN_EMAILS incluindo admin-e2e@test.dev):
//   API_URL=http://localhost:4000 npx tsx src/e2e-tinder.ts
import { io } from 'socket.io-client';

const API = process.env.API_URL ?? 'http://localhost:4000';
let failures = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };
async function call(path: string, o: { method?: string; token?: string; body?: any; form?: FormData } = {}) {
  const res = await fetch(API + '/api' + path, {
    method: o.method ?? (o.body || o.form ? 'POST' : 'GET'),
    headers: { ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}) },
    body: o.form ?? (o.body ? JSON.stringify(o.body) : undefined),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) as any };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photo = (field = 'photo') => { const f = new FormData(); f.append(field, new Blob([PNG], { type: 'image/png' }), 'a.png'); return f; };
const tag = Date.now();

async function user(name: string, gender: string, showMe: string[], email = `t-${name}-${tag}@test.dev`) {
  const reg = await call('/auth/register', { body: { email, password: 'senha-forte-1' } });
  const token = reg.data.accessToken as string;
  await call('/me', { method: 'PATCH', token, body: { acceptRules: true, name, birthdate: '1994-04-04', gender, showMe, maxDistanceKm: 50, interests: ['Café', 'Viagens'], relationshipGoal: 'long_term' } });
  await call('/me/photos', { token, form: photo() });
  await call('/me/photos', { token, form: photo() });
  const loc = await call('/me/location', { method: 'PUT', token, body: { lat: -23.56, lng: -46.65, city: 'São Paulo' } });
  return { token, id: reg.data.user.id as string, me: loc.data };
}
const plan = (token: string, p: string) => call('/premium/dev-activate', { token, body: { plan: p } });
const sees = async (token: string, id: string) => ((await call('/discover?limit=50', { token })).data as any[]).some((p) => p.id === id);

async function main() {
  const cat = await call('/catalog');
  ok(cat.data.prompts?.length >= 10 && cat.data.lifestyle?.zodiac, 'catálogo de perguntas e estilo de vida');

  const ana = await user('Ana', 'woman', ['man']);
  const beto = await user('Beto', 'man', ['woman']);
  const carla = await user('Carla', 'woman', ['man']);
  ok(ana.me.onboarded, 'perfil completo com 2 fotos');

  // Perfil estilo Tinder
  const prof = await call('/me', { method: 'PATCH', token: ana.token, body: {
    prompts: [{ q: cat.data.prompts[0], a: 'Feira e cinema' }, { q: cat.data.prompts[1], a: 'Toco bateria' }],
    lifestyle: { zodiac: 'Leão', drinking: 'Socialmente', pets: 'Cachorro' }, heightCm: 168, anthem: { title: 'Evidências', artist: 'Chitãozinho & Xororó' },
  } });
  ok(prof.data.prompts?.length === 2 && prof.data.lifestyle?.zodiac === 'Leão' && prof.data.heightCm === 168 && prof.data.anthem?.title, 'perguntas, estilo de vida, altura e hino');
  const badLife = await call('/me', { method: 'PATCH', token: ana.token, body: { lifestyle: { zodiac: 'Ofiúco' } } });
  ok(badLife.status === 400, 'valor de estilo de vida inválido é recusado');
  for (let i = 0; i < 7; i++) await call('/me/photos', { token: ana.token, form: photo() });
  const tenth = await call('/me/photos', { token: ana.token, form: photo() });
  ok(tenth.status === 400, 'limite de 9 fotos');

  // Recursos pagos bloqueados no grátis
  ok((await call('/swipes/rewind', { token: ana.token, body: {} })).status === 402, 'voltar atrás exige Plus');
  ok((await call('/me/passport', { method: 'PUT', token: ana.token, body: { lat: -22.9, lng: -43.2, city: 'Rio' } })).status === 402, 'Passaporte exige Plus');
  ok((await call('/me', { method: 'PATCH', token: ana.token, body: { incognito: true } })).status === 402, 'Incógnito exige Plus');
  ok((await call('/likes', { token: ana.token })).data.locked === true, '"Curtidas" bloqueado no grátis');
  ok((await call('/top-picks', { token: ana.token })).data.locked === true, 'Destaques bloqueados no grátis');
  ok((await call('/swipes', { token: beto.token, body: { targetId: carla.id, action: 'like', note: 'oi!' } })).status === 402, 'mensagem antes do match exige Platinum');
  const usage = await call('/swipes/usage', { token: ana.token });
  ok(usage.data.plan === 'free' && usage.data.likesLeft === 50, 'cota grátis: 50 curtidas a cada 12h');

  // Plus: Passaporte e Incógnito
  await plan(ana.token, 'plus');
  ok((await sees(beto.token, ana.id)) === true, 'Beto vê Ana antes do Incógnito');
  await call('/me', { method: 'PATCH', token: ana.token, body: { incognito: true } });
  ok((await sees(beto.token, ana.id)) === false, 'Incógnito esconde Ana de quem ela não curtiu');
  const pass = await call('/me/passport', { method: 'PUT', token: ana.token, body: { lat: -22.9, lng: -43.2, city: 'Rio de Janeiro' } });
  ok(pass.data.passport?.city === 'Rio de Janeiro', 'Passaporte ativado');
  ok((await sees(ana.token, beto.id)) === false, 'com Passaporte no Rio, Ana não vê Beto em SP');
  await call('/me/passport', { method: 'DELETE', token: ana.token });
  ok((await sees(ana.token, beto.id)) === true, 'sem Passaporte, Ana volta a ver Beto');

  // Platinum: curtida com mensagem e prioridade
  await plan(beto.token, 'platinum');
  const noteLike = await call('/swipes', { token: beto.token, body: { targetId: ana.id, action: 'like', note: 'Também amo cinema!' } });
  ok(noteLike.status === 200 && noteLike.data.matched === false, 'Platinum curte com mensagem');
  ok((await sees(beto.token, ana.id)) === false, 'Ana segue invisível para Beto (ele já avaliou)');
  await plan(ana.token, 'gold');
  const likes = await call('/likes', { token: ana.token });
  const fromBeto = likes.data.users?.find((u: any) => u.id === beto.id);
  ok(!likes.data.locked && fromBeto?.note === 'Também amo cinema!', 'Gold vê quem curtiu, com a mensagem');

  const sockA = io(API, { auth: { token: ana.token }, transports: ['websocket'] });
  const sockB = io(API, { auth: { token: beto.token }, transports: ['websocket'] });
  await Promise.all([sockA, sockB].map((s) => new Promise((r) => s.on('connect', () => r(null)))));

  const match = await call('/swipes', { token: ana.token, body: { targetId: beto.id, action: 'like' } });
  ok(match.data.matched, 'curtida de volta vira match');
  const hist = await call(`/matches/${match.data.matchId}/messages`, { token: ana.token });
  ok(hist.data.messages?.[0]?.body === 'Também amo cinema!', 'mensagem antes do match abre a conversa');

  // Confirmação de leitura só para Platinum
  const readByAna = new Promise<boolean>((r) => { sockA.once('message:read', () => r(true)); setTimeout(() => r(false), 1500); });
  await call(`/matches/${match.data.matchId}/messages`, { token: ana.token, body: { body: 'Oi Beto' } });
  await call(`/matches/${match.data.matchId}/read`, { token: beto.token, body: {} });
  ok((await readByAna) === false, 'Ana (Gold) não recebe "Visto"');
  const readByBeto = new Promise<boolean>((r) => { sockB.once('message:read', () => r(true)); setTimeout(() => r(false), 1500); });
  await call(`/matches/${match.data.matchId}/read`, { token: ana.token, body: {} });
  ok((await readByBeto) === true, 'Beto (Platinum) recebe "Visto"');

  // GIFs
  const gifs = await call('/gifs?q=oi', { token: ana.token });
  ok(gifs.status === 503 || Array.isArray(gifs.data), 'busca de GIFs responde');
  const badGif = await call(`/matches/${match.data.matchId}/messages`, { token: ana.token, body: { gifUrl: 'https://evil.example.com/x.gif' } });
  ok(badGif.status === 400, 'GIF de site desconhecido é recusado');
  const goodGif = await call(`/matches/${match.data.matchId}/messages`, { token: ana.token, body: { gifUrl: 'https://media.tenor.com/abc/tenor.gif' } });
  ok(goodGif.status === 201 && goodGif.data.gifUrl, 'mensagem com GIF');

  // Videochamada (sinalização)
  const invite = new Promise<any>((r) => { sockB.once('call:invite', r); setTimeout(() => r(null), 1500); });
  sockA.emit('call:invite', { matchId: match.data.matchId, video: true });
  ok((await invite)?.fromName === 'Ana', 'convite de videochamada chega ao match');
  const stranger = new Promise<any>((r) => { sockB.once('call:invite', r); setTimeout(() => r(null), 800); });
  const sockC = io(API, { auth: { token: carla.token }, transports: ['websocket'] });
  await new Promise((r) => sockC.on('connect', () => r(null)));
  sockC.emit('call:invite', { matchId: match.data.matchId, video: true });
  ok((await stranger) === null, 'quem não é do match não consegue ligar');
  ok(Array.isArray((await call('/rtc-config', { token: ana.token })).data.iceServers), 'configuração de vídeo (STUN)');

  // Match perdido
  await call('/swipes', { token: carla.token, body: { targetId: beto.id, action: 'like' } });
  const missed = await call('/swipes', { token: beto.token, body: { targetId: carla.id, action: 'pass' } });
  ok(missed.data.missedMatch === true, 'aviso de "você perdeu um match"');

  // Super Like: grátis 1 por semana
  const dave = await user('Davi', 'man', ['woman']);
  const s1 = await call('/swipes', { token: dave.token, body: { targetId: carla.id, action: 'superlike' } });
  const eva = await user('Eva', 'woman', ['man']);
  const s2 = await call('/swipes', { token: dave.token, body: { targetId: eva.id, action: 'superlike' } });
  ok(s1.status === 200 && s2.status === 429, 'grátis: 1 Super Like por semana');

  // Destaques e Boost (Gold)
  const picks = await call('/top-picks', { token: ana.token });
  ok(picks.data.locked === false && Array.isArray(picks.data.users), 'Gold vê Destaques do dia');
  const b1 = await call('/boost', { token: ana.token, body: {} });
  const b2 = await call('/boost', { token: ana.token, body: {} });
  ok(b1.status === 200 && b2.status === 409, 'Gold usa o Boost do mês');
  ok((await call('/boost', { token: dave.token, body: {} })).status === 402, 'grátis sem Boost');

  // Rewind (Plus+)
  const fred = await user('Fred', 'man', ['woman']);
  await call('/swipes', { token: ana.token, body: { targetId: fred.id, action: 'pass' } });
  const rw = await call('/swipes/rewind', { token: ana.token, body: {} });
  ok(rw.data.id === fred.id, 'voltar atrás devolve o último perfil');

  // Contatos bloqueados
  const bc = await call('/me/blocked-contacts', { method: 'PUT', token: ana.token, body: { hashes: ['a'.repeat(64)] } });
  ok(bc.data.count === 1, 'bloquear contatos da agenda');

  // Verificação por selfie com revisão do admin
  const admin = await user('Admin', 'man', ['woman'], 'admin-e2e@test.dev');
  const start = await call('/me/verification/start', { token: beto.token, body: {} });
  ok(!!start.data.pose, 'verificação pede uma pose');
  const sent = await call(`/me/verification/${start.data.id}/selfie`, { token: beto.token, form: photo('selfie') });
  ok(sent.data.verificationPending === true, 'selfie enviada para análise');
  const queue = await call('/admin/verifications', { token: admin.token });
  if (queue.status === 403) console.log('  (pulei a aprovação: rode a API com ADMIN_EMAILS=admin-e2e@test.dev)');
  else {
    const item = queue.data.find((v: any) => v.user_id === beto.id);
    const media = await fetch(`${API}/media/private/verifications/x.png`);
    ok(media.status === 404, 'selfie não fica pública');
    await call(`/admin/verifications/${item.id}`, { token: admin.token, body: { action: 'approve' } });
    const after = (await call('/discover?limit=50', { token: carla.token })).data.find((p: any) => p.id === beto.id);
    const me = await call('/me', { token: beto.token });
    ok(me.data.verified === true && (after === undefined || after.verified === true), 'admin aprova e o selo aparece');
  }

  // Pagamentos sem Stripe configurado
  ok((await call('/premium/plans')).data.plans?.length === 3, 'planos Plus, Gold e Platinum');

  [sockA, sockB, sockC].forEach((s) => s.close());
  console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo ✅');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
