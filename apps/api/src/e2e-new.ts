// Teste de notificações push, Share My Date e Matchmaker.
//   Servidor com PUSH_TEST_LOG=true (e NODE_ENV≠production). API_URL=http://localhost:8080 npx tsx src/e2e-new.ts
const API = process.env.API_URL ?? 'http://localhost:4000';
let failures = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };
async function call(path: string, o: { method?: string; token?: string; body?: any; form?: FormData; headers?: Record<string, string> } = {}) {
  const res = await fetch(API + '/api' + path, {
    method: o.method ?? (o.body || o.form ? 'POST' : 'GET'),
    headers: { ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...(o.headers ?? {}) },
    body: o.form ?? (o.body ? JSON.stringify(o.body) : undefined),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) as any };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photo = () => { const f = new FormData(); f.append('photo', new Blob([PNG], { type: 'image/png' }), 'a.png'); return f; };
const tag = Date.now();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function user(name: string, gender: string, showMe: string[]) {
  const reg = await call('/auth/register', { body: { email: `n-${name}-${tag}@test.dev`, password: 'senha-forte-1' } });
  const token = reg.data.accessToken as string;
  if (reg.data.user?.missingSteps?.includes('email')) {
    const email = `n-${name}-${tag}@test.dev`;
    const st = await call('/me/email/start', { token, body: { email } });
    await call('/me/email/verify', { token, body: { email, code: st.data.devCode } });
  }
  await call('/me', { method: 'PATCH', token, body: { acceptRules: true, name, birthdate: '1994-08-01', gender, showMe, maxDistanceKm: 50 } });
  await call('/me/photos', { token, form: photo() });
  await call('/me/photos', { token, form: photo() });
  await call('/me/location', { method: 'PUT', token, body: { lat: -23.56, lng: -46.65, city: 'São Paulo' } });
  return { token, id: reg.data.user.id as string, name };
}
const pushes = async (id: string) => (await call(`/push/test-log/${id}`)).data as { kind: string; msg: { title: string; body: string; url: string } }[];

async function main() {
  const ana = await user('Ana', 'woman', ['man']);
  const beto = await user('Beto', 'man', ['woman']);
  const caio = await user('Caio', 'man', ['woman']);
  const duda = await user('Duda', 'woman', ['man']);

  // ---------- Push ----------
  const vap = await call('/push/vapid');
  ok(vap.status === 200 && typeof vap.data.publicKey === 'string' && vap.data.publicKey.length > 80, 'chave pública do Web Push disponível');
  ok((await call('/push/vapid')).data.publicKey === vap.data.publicKey, 'a chave é sempre a mesma');
  ok((await call('/me/push-token', { method: 'PUT', token: ana.token, body: { token: 'ExponentPushToken[teste-ana-123]', platform: 'android' } })).status === 200, 'aparelho Android registrado');
  ok((await call('/me/push-token', { method: 'PUT', token: ana.token, body: { token: 'qualquer coisa' } })).status === 400, 'token inválido recusado');
  const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/teste-${tag}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
  ok((await call('/me/push/web', { method: 'PUT', token: ana.token, body: sub })).status === 200, 'navegador registrado (Web Push)');
  ok((await call('/me/push/web', { method: 'PUT', token: ana.token, body: { ...sub, endpoint: 'http://inseguro.com/x' } })).status === 400, 'endpoint sem https recusado');
  ok((await call('/me/push/web', { method: 'PUT', token: ana.token, body: { ...sub, endpoint: 'https://site-qualquer.com/x' } })).status === 400, 'endpoint fora dos serviços de push recusado');
  const meA = await call('/me', { token: ana.token });
  ok(meA.data.pushDevices === 2 && meA.data.notifications?.matches === true && meA.data.notifications?.messages === true, 'perfil mostra 2 aparelhos e notificações ligadas');

  await call('/swipes', { token: beto.token, body: { targetId: ana.id, action: 'like' } });
  await wait(300);
  let pa = await pushes(ana.id);
  ok(pa.some((p) => p.kind === 'likes' && p.msg.url === '/likes'), 'curtida recebida gera notificação "nova curtida"');
  await call('/swipes', { token: caio.token, body: { targetId: ana.id, action: 'like' } });
  await wait(300);
  pa = await pushes(ana.id);
  ok(pa.filter((p) => p.kind === 'likes').length === 1, 'curtidas seguidas: no máximo uma notificação por hora');
  const m = await call('/swipes', { token: ana.token, body: { targetId: beto.id, action: 'like' } });
  ok(m.data.matched, 'match Ana × Beto');
  await wait(300);
  const pb = await pushes(beto.id);
  ok(pb.some((p) => p.kind === 'matches' && p.msg.url === `/chat/${m.data.matchId}`), 'match gera notificação que abre a conversa');
  await call(`/matches/${m.data.matchId}/messages`, { token: ana.token, body: { body: 'Oi Beto!' } });
  await wait(300);
  ok((await pushes(beto.id)).some((p) => p.kind === 'messages' && p.msg.title === 'Ana' && p.msg.body === 'Oi Beto!'), 'mensagem gera notificação com nome e texto');

  const off = await call('/me/notifications', { method: 'PUT', token: beto.token, body: { messages: false } });
  ok(off.status === 200 && off.data.notifications.messages === false && off.data.notifications.matches === true, 'desligar só as notificações de mensagens');
  const before = (await pushes(beto.id)).length;
  await call(`/matches/${m.data.matchId}/messages`, { token: ana.token, body: { body: 'Tá aí?' } });
  await wait(300);
  ok((await pushes(beto.id)).length === before, 'com mensagens desligadas, não chega notificação');
  ok((await call('/me/notifications', { method: 'PUT', token: beto.token, body: { messages: 'sim' } })).status === 400, 'preferência inválida recusada');
  await call('/me/notifications', { method: 'PUT', token: beto.token, body: { messages: true } });
  ok((await call('/me/push-token', { method: 'PUT', token: ana.token, body: { token: null, previous: 'ExponentPushToken[teste-ana-123]' } })).status === 200, 'sair da conta tira só este aparelho');
  ok((await call('/me', { token: ana.token })).data.pushDevices === 1, 'sobrou o navegador');
  await call('/me/push/web', { method: 'DELETE', token: ana.token, body: { endpoint: sub.endpoint } });
  ok((await call('/me', { token: ana.token })).data.pushDevices === 0, 'navegador removido');

  // ---------- Share My Date ----------
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
  const d = await call('/dates', { token: ana.token, body: { matchId: m.data.matchId, startsAt: tomorrow, place: 'Café Girondino', address: 'Rua Boa Vista, 365 - Centro, São Paulo', note: 'Volto até as 22h' } });
  ok(d.status === 201 && d.data.url.includes('/encontro/') && d.data.other.name === 'Beto', 'encontro planejado com link para compartilhar');
  const token = d.data.url.split('/encontro/')[1];
  const pub = await call(`/share/date/${token}`);
  ok(pub.status === 200 && pub.data.match.name === 'Beto' && pub.data.place === 'Café Girondino' && pub.data.sharer.name === 'Ana', 'link abre sem conta: nome do match, lugar e quem compartilhou');
  ok(pub.data.match.profile === null && pub.data.mapsUrl.startsWith('https://www.google.com/maps'), 'sem conta: sem perfil completo, com link do mapa');
  const logged = await call(`/share/date/${token}`, { token: duda.token });
  ok(logged.data.match.profile?.id === beto.id && logged.data.match.profile?.instagram === null, 'com conta no Sintonia: vê o perfil completo do match (sem Instagram)');
  ok((await call('/dates', { token: ana.token, body: { matchId: m.data.matchId, startsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(), place: 'Parque' } })).status === 400, 'mais de 30 dias antes: recusado');
  ok((await call('/dates', { token: ana.token, body: { matchId: m.data.matchId, startsAt: new Date(Date.now() - 3 * 3600_000).toISOString(), place: 'Parque' } })).status === 400, 'horário que já passou: recusado');
  ok((await call('/dates', { token: caio.token, body: { matchId: m.data.matchId, startsAt: tomorrow, place: 'Parque' } })).status === 404, 'quem não é do match não planeja encontro');
  const ed = await call(`/dates/${d.data.id}`, { method: 'PATCH', token: ana.token, body: { place: 'Bar Brahma', note: null } });
  ok(ed.status === 200 && ed.data.place === 'Bar Brahma' && ed.data.note === null, 'editar o encontro');
  ok((await call(`/share/date/${token}`)).data.place === 'Bar Brahma', 'o link mostra a versão editada');
  ok((await call(`/dates/${d.data.id}`, { method: 'PATCH', token: beto.token, body: { place: 'x y' } })).status === 404, 'só quem criou edita');
  const list = await call(`/dates?matchId=${m.data.matchId}`, { token: ana.token });
  ok(list.data.length === 1 && list.data[0].id === d.data.id, 'lista os encontros da conversa');
  ok((await call(`/dates/${d.data.id}`, { method: 'DELETE', token: ana.token })).status === 200, 'cancelar encontro');
  const gone = await call(`/share/date/${token}`);
  ok(gone.status === 410 && gone.data.code === 'canceled', 'link de encontro cancelado avisa que foi cancelado');
  ok((await call('/share/date/nao-existe')).status === 404, 'link inválido: 404');

  // ---------- Matchmaker ----------
  const sess = await call('/matchmaker/session', { token: beto.token, body: {} });
  ok(sess.status === 201 && sess.data.url.includes('/cupido/'), 'Beto abre uma sessão do Matchmaker');
  const code = sess.data.code;
  ok((await call('/matchmaker/session', { token: beto.token, body: {} })).data.code === code, 'reabrir reaproveita a sessão ativa');
  const info = await call(`/mm/${code}`);
  ok(info.status === 200 && info.data.owner.name === 'Beto' && info.data.active && !info.data.joinedAs, 'link abre sem conta: nome e foto do amigo');
  ok((await call(`/mm/${code}`, { token: beto.token })).data.own === true, 'o dono reconhece o próprio link');
  ok((await call(`/mm/${code}/join`, { token: beto.token, body: { name: 'Beto' } })).status === 400, 'o dono não entra como matchmaker');
  ok((await call(`/mm/${code}/join`, { body: { name: '' } })).status === 400, 'convidado precisa dizer o nome');
  const g = await call(`/mm/${code}/join`, { body: { name: 'Lia' } });
  ok(g.status === 201 && g.data.token, 'Lia entra como convidada (sem conta)');
  const H = { 'x-mm-token': g.data.token };
  ok((await call(`/mm/${code}/deck`)).status === 401, 'sem o token de convidado não vê perfis');
  const deck = await call(`/mm/${code}/deck`, { headers: H });
  ok(deck.status === 200 && deck.data.some((p: any) => p.id === duda.id) && !deck.data.some((p: any) => p.id === ana.id), 'Lia vê a descoberta do Beto (Duda), sem quem ele já deslizou (Ana)');
  ok(deck.data.every((p: any) => p.instagram === null), 'perfis para o amigo não mostram Instagram');
  const v = await call(`/mm/${code}/vote`, { headers: H, body: { profileId: duda.id, action: 'like' } });
  ok(v.status === 200, 'Lia recomenda a Duda');
  await wait(300);
  ok((await pushes(beto.id)).some((p) => p.kind === 'matchmaker' && p.msg.title.includes('Lia')), 'Beto recebe notificação "Lia recomendou alguém"');
  const deck2 = await call(`/mm/${code}/deck`, { headers: H });
  ok(!deck2.data.some((p: any) => p.id === duda.id), 'perfil já avaliado sai da pilha da Lia');
  const disc = await call('/discover?limit=50', { token: beto.token });
  const dudaCard = disc.data.find((p: any) => p.id === duda.id);
  ok(dudaCard && dudaCard.recommendedBy?.includes('Lia') && disc.data[0].id === duda.id, 'na pilha do Beto, Duda aparece primeiro com "Recomendado por Lia"');
  const mine = await call('/matchmaker', { token: beto.token });
  ok(mine.data.friends.length === 1 && mine.data.friends[0].likes === 1 && mine.data.recommendations[0]?.profile.id === duda.id, 'Beto vê quem entrou e as recomendações');
  const logged2 = await call(`/mm/${code}/join`, { token: caio.token, body: {} });
  ok(logged2.status === 201 && logged2.data.name === 'Caio', 'amigo com conta entra com o nome da conta');
  const deckC = await call(`/mm/${code}/deck`, { headers: { 'x-mm-token': logged2.data.token } });
  ok(!deckC.data.some((p: any) => p.id === caio.id), 'o amigo não aparece na própria pilha');
  ok((await call(`/mm/${code}/vote`, { headers: H, body: { profileId: beto.id, action: 'like' } })).status === 404, 'não dá para recomendar o próprio dono');
  const focus = await call('/matchmaker/session', { token: beto.token, body: { focusId: duda.id } });
  ok(focus.data.focusId === duda.id, '"Pedir opinião" sobre um perfil específico');
  const deckF = await call(`/mm/${code}/deck`, { headers: { 'x-mm-token': logged2.data.token } });
  ok(deckF.data[0]?.id === duda.id && deckF.data[0].askedAbout, 'o perfil pedido aparece primeiro para o amigo');
  await call('/swipes', { token: beto.token, body: { targetId: duda.id, action: 'like' } });
  ok(!(await call('/matchmaker', { token: beto.token })).data.recommendations.some((r: any) => r.profile.id === duda.id), 'depois de deslizar, a recomendação sai da lista');
  ok((await call('/matchmaker/session', { method: 'DELETE', token: beto.token })).status === 200, 'encerrar a sessão');
  const ended = await call(`/mm/${code}/deck`, { headers: H });
  ok(ended.status === 410 && ended.data.code === 'mm_expired', 'depois de encerrada, o link não mostra mais perfis');
  ok((await call(`/mm/${code}/join`, { body: { name: 'Zé' } })).status === 410, 'ninguém mais entra');
  ok((await call('/mm/codigo-falso')).status === 404, 'link falso: 404');

  console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo ✓');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
