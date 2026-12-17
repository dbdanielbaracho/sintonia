// Teste dos recursos novos: Instagram, "Tem certeza?", Super Boost, Modos e Double Date.
//   API_URL=http://localhost:8080 npx tsx src/e2e-modes.ts   (NODE_ENV≠production; ADMIN_EMAILS inclui admin-cfg@test.dev)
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
const photo = () => { const f = new FormData(); f.append('photo', new Blob([PNG], { type: 'image/png' }), 'a.png'); return f; };
const tag = Date.now();

async function user(name: string, gender: string, showMe: string[], birthdate = '1994-08-01') {
  const reg = await call('/auth/register', { body: { email: `m-${name}-${tag}@test.dev`, password: 'senha-forte-1' } });
  const token = reg.data.accessToken as string;
  // Com envio de e-mail ligado, o cadastro também pede o e-mail confirmado.
  if (reg.data.user?.missingSteps?.includes('email')) {
    const email = `m-${name}-${tag}@test.dev`;
    const st = await call('/me/email/start', { token, body: { email } });
    await call('/me/email/verify', { token, body: { email, code: st.data.devCode } });
  }
  await call('/me', { method: 'PATCH', token, body: { acceptRules: true, name, birthdate, gender, showMe, maxDistanceKm: 50 } });
  await call('/me/photos', { token, form: photo() });
  await call('/me/photos', { token, form: photo() });
  await call('/me/location', { method: 'PUT', token, body: { lat: -23.56, lng: -46.65, city: 'São Paulo' } });
  return { token, id: reg.data.user.id as string, name };
}

async function main() {
  const ana = await user('Ana', 'woman', ['man'], '1994-08-01');   // Leão
  const beto = await user('Beto', 'man', ['woman'], '1993-04-10'); // Áries (fogo + fogo)
  const caio = await user('Caio', 'man', ['woman'], '1992-05-10'); // Touro
  const dani = await user('Dani', 'woman', ['man'], '1995-03-25');  // Áries

  // ---------- Instagram ----------
  const ig = await call('/me', { method: 'PATCH', token: beto.token, body: { instagram: '@Beto.Silva' } });
  ok(ig.status === 200 && ig.data.instagram === 'beto.silva', 'Instagram salvo sem @ e em minúsculas');
  const igUrl = await call('/me', { method: 'PATCH', token: beto.token, body: { instagram: 'https://www.instagram.com/beto.silva/' } });
  ok(igUrl.data.instagram === 'beto.silva', 'link do Instagram vira só o @');
  ok((await call('/me', { method: 'PATCH', token: beto.token, body: { instagram: 'beto silva!' } })).status === 400, '@ inválido é recusado');
  const before = (await call('/discover?limit=50', { token: ana.token })).data.find((p: any) => p.id === beto.id);
  ok(before && before.instagram === null, 'Instagram escondido antes do match');
  await call('/swipes', { token: ana.token, body: { targetId: beto.id, action: 'like' } });
  const m = await call('/swipes', { token: beto.token, body: { targetId: ana.id, action: 'like' } });
  ok(m.data.matched, 'match Ana × Beto');
  const conv = await call(`/matches/${m.data.matchId}/messages`, { token: ana.token });
  ok(conv.data.user?.instagram === 'beto.silva', 'Instagram aparece depois do match');

  // ---------- "Tem certeza?" ----------
  const rude = await call(`/matches/${m.data.matchId}/messages`, { token: beto.token, body: { body: 'sua vadia' } });
  ok(rude.status === 422 && rude.data.code === 'are_you_sure', 'mensagem ofensiva pede confirmação ("Tem certeza?")');
  const nice = await call(`/matches/${m.data.matchId}/messages`, { token: beto.token, body: { body: 'Oi, tudo bem? Vamos tomar um café?' } });
  ok(nice.status === 201 && !nice.data.flagged, 'mensagem normal sai direto');
  const sent = await call(`/matches/${m.data.matchId}/messages`, { token: beto.token, body: { body: 'sua vadia', confirm: true } });
  ok(sent.status === 201 && sent.data.flagged, 'confirmada, a mensagem sai marcada');
  const anaView = await call(`/matches/${m.data.matchId}/messages`, { token: ana.token });
  ok(anaView.data.messages.some((x: any) => x.flagged), 'quem recebe vê a marca ("Isso te incomodou?")');

  // ---------- Super Boost ----------
  const admin = await call('/auth/login', { body: { email: 'admin-cfg@test.dev', password: 'senha-forte-1' } })
    .then((r) => (r.status === 200 ? r : call('/auth/register', { body: { email: 'admin-cfg@test.dev', password: 'senha-forte-1' } })));
  const at = admin.data.accessToken as string;
  const conf = (await call('/premium/admin/config', { token: at })).data.config;
  ok(conf?.limits?.superBoostHours === 3 && conf.enabled.doubleDate === true, 'painel admin tem os novos parâmetros');
  const hourSP = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  const offPeak = hourSP >= 2 ? { superBoostPeakStart: 0, superBoostPeakEnd: 1 } : { superBoostPeakStart: 23, superBoostPeakEnd: 24 };
  await call('/premium/admin/config', { method: 'PUT', token: at, body: { ...conf, limits: { ...conf.limits, ...offPeak } } });
  await new Promise((r) => setTimeout(r, 300));
  ok((await call('/superboost', { token: caio.token, body: {} })).data.code === 'not_peak', 'Super Boost fora do horário de pico é recusado');
  await call('/premium/admin/config', { method: 'PUT', token: at, body: { ...conf, limits: { ...conf.limits, superBoostPeakStart: 0, superBoostPeakEnd: 24 } } });
  ok((await call('/superboost', { token: caio.token, body: {} })).status === 402, 'sem crédito de Super Boost');
  await call('/premium/dev-credits', { token: caio.token, body: { superboosts: 1 } });
  const sb = await call('/superboost', { token: caio.token, body: {} });
  ok(sb.status === 200 && sb.data.superBoostUntil, 'Super Boost ativado');
  const u = await call('/swipes/usage', { token: caio.token });
  ok(u.data.superBoostCredits === 0 && u.data.superBoostUntil, 'crédito usado e Super Boost ativo');
  const stack = (await call('/discover?limit=50', { token: dani.token })).data;
  const iCaio = stack.findIndex((p: any) => p.id === caio.id);
  const iOthers = stack.map((p: any, i: number) => (p.id !== caio.id && [ana.id, beto.id].includes(p.id) ? i : -1)).filter((i: number) => i >= 0);
  ok(iCaio >= 0 && iOthers.every((i: number) => i > iCaio), 'perfil com Super Boost aparece antes dos outros');
  await call('/premium/admin/config', { method: 'PUT', token: at, body: conf });

  // ---------- Modos ----------
  const modes = (await call('/modes', { token: ana.token })).data;
  ok(['for_you', 'double_date', 'music', 'astrology', 'college'].every((id) => modes.some((x: any) => x.id === id)), 'lista de modos');
  ok((await call('/discover?mode=music', { token: ana.token })).data.code === 'music_setup', 'Modo Música pede as músicas primeiro');
  const song = (title: string, artist: string, appleId: string) => ({ title, artist, appleId });
  await call('/me', { method: 'PATCH', token: dani.token, body: { songs: [song('Evidências', 'Chitãozinho & Xororó', '111'), song('Tempo Perdido', 'Legião Urbana', '222')] } });
  await call('/me', { method: 'PATCH', token: caio.token, body: { songs: [song('Evidências', 'Chitãozinho & Xororó', '111'), song('Pais e Filhos', 'Legião Urbana', '333')] } });
  const music = (await call('/discover?mode=music', { token: dani.token })).data;
  const caioCard = music.find((p: any) => p.id === caio.id);
  ok(caioCard && caioCard.sharedSongs?.length === 1 && caioCard.sharedArtists?.includes('Legião Urbana'), 'Modo Música mostra músicas e artistas em comum');
  ok(!music.some((p: any) => p.id === beto.id), 'quem não tem músicas não aparece no Modo Música');
  const tooMany = Array.from({ length: 21 }, (_, i) => song(`Música ${i}`, 'X', String(1000 + i)));
  ok((await call('/me', { method: 'PATCH', token: dani.token, body: { songs: tooMany } })).status === 400, 'máximo de 20 músicas');

  ok((await call('/discover?mode=astrology', { token: dani.token })).data.code === 'astro_setup', 'Modo Astrologia pede para ativar');
  const astroMe = await call('/me', { method: 'PATCH', token: dani.token, body: { astroOn: true } });
  ok(astroMe.data.zodiac?.label === 'Áries', 'signo calculado pela data de nascimento');
  await call('/me', { method: 'PATCH', token: caio.token, body: { astroOn: true } });
  const astro = (await call('/discover?mode=astrology', { token: dani.token })).data;
  ok(astro.find((p: any) => p.id === caio.id)?.compatibility > 0 && astro.find((p: any) => p.id === caio.id)?.zodiac?.label === 'Touro', 'Modo Astrologia mostra signo e compatibilidade');

  ok((await call('/discover?mode=college', { token: dani.token })).data.code === 'college_setup', 'Modo Universitário pede o e-mail da faculdade');
  ok((await call('/me/college/start', { token: dani.token, body: { email: `dani${tag}@gmail.com` } })).data.code === 'not_college', 'Gmail não vale como e-mail de faculdade');
  const c1 = await call('/me/college/start', { token: dani.token, body: { email: `dani${tag}@usp.br` } });
  ok(c1.status === 200 && c1.data.devCode, 'e-mail da USP recebe código');
  const cv = await call('/me/college/verify', { token: dani.token, body: { email: `dani${tag}@usp.br`, code: c1.data.devCode } });
  ok(cv.data.college === 'USP', 'faculdade confirmada (USP)');
  const c2 = await call('/me/college/start', { token: caio.token, body: { email: `caio${tag}@ime.usp.br` } });
  await call('/me/college/verify', { token: caio.token, body: { email: `caio${tag}@ime.usp.br`, code: c2.data.devCode } });
  const uni = (await call('/discover?mode=college', { token: dani.token })).data;
  ok(uni.some((p: any) => p.id === caio.id && p.college === 'USP') && !uni.some((p: any) => p.id === beto.id), 'Modo Universitário mostra só quem é da mesma faculdade');

  // ---------- Double Date ----------
  const inv = await call('/dd/invite', { token: ana.token, body: {} });
  ok(inv.status === 201 && inv.data.code && inv.data.url.includes('/double-date/convite/'), 'convite de Double Date criado');
  ok((await call(`/dd/invite/${inv.data.code}/accept`, { token: ana.token, body: {} })).status === 400, 'não dá para aceitar o próprio convite');
  const acc = await call(`/dd/invite/${inv.data.code}/accept`, { token: dani.token, body: {} });
  ok(acc.status === 200 && acc.data.pairId, 'Dani aceitou: dupla Ana + Dani');
  ok((await call(`/dd/invite/${inv.data.code}/accept`, { token: beto.token, body: {} })).status === 404, 'convite não pode ser usado duas vezes');
  const inv2 = await call('/dd/invite', { token: beto.token, body: {} });
  const acc2 = await call(`/dd/invite/${inv2.data.code}/accept`, { token: caio.token, body: {} });
  ok(acc2.data.pairId, 'dupla Beto + Caio');
  const pairsAna = (await call('/dd/pairs', { token: ana.token })).data;
  ok(pairsAna.pairs.length === 1 && pairsAna.pairs[0].friend.name === 'Dani', 'Ana vê a dupla com a Dani');
  const ddStack = (await call(`/dd/discover?pairId=${acc.data.pairId}`, { token: ana.token })).data;
  ok(ddStack.some((p: any) => p.pairId === acc2.data.pairId && p.members.length === 2), 'Ana vê a dupla Beto + Caio');
  const l1 = await call('/dd/swipes', { token: ana.token, body: { pairId: acc.data.pairId, targetPairId: acc2.data.pairId, action: 'like' } });
  ok(l1.data.matched === false, 'curtida de uma dupla sozinha não dá match');
  const bStack = (await call(`/dd/discover?pairId=${acc2.data.pairId}`, { token: caio.token })).data;
  ok(bStack.find((p: any) => p.pairId === acc.data.pairId)?.likedYou, 'a outra dupla vê que foi curtida');
  const l2 = await call('/dd/swipes', { token: caio.token, body: { pairId: acc2.data.pairId, targetPairId: acc.data.pairId, action: 'like' } });
  ok(l2.data.matched && l2.data.members.length === 3, 'deu match no Double Date (chat com 4)');
  const gm = await call(`/dd/matches/${l2.data.matchId}/messages`, { token: beto.token, body: { body: 'Oi pessoal! Sexta no bar?' } });
  ok(gm.status === 201, 'mensagem no chat em grupo');
  ok((await call(`/dd/matches/${l2.data.matchId}/messages`, { token: beto.token, body: { body: 'vai se foder' } })).data.code === 'are_you_sure', '"Tem certeza?" também no chat em grupo');
  const list = (await call('/dd/matches', { token: dani.token })).data;
  ok(list.length === 1 && list[0].unread === 1 && list[0].members.length === 3, 'Dani vê o chat em grupo com 1 mensagem não lida');
  await call(`/dd/matches/${l2.data.matchId}/read`, { token: dani.token, body: {} });
  ok((await call('/dd/matches', { token: dani.token })).data[0].unread === 0, 'lida');
  ok((await call(`/dd/matches/${l2.data.matchId}/messages`, { token: (await user('Eva', 'woman', ['man'])).token })).status === 404, 'quem não é da conversa não lê');
  await call(`/dd/pairs/${acc.data.pairId}`, { method: 'DELETE', token: dani.token });
  ok((await call('/dd/matches', { token: ana.token })).data.length === 0, 'desfazer a dupla encerra o chat em grupo');

  console.log(failures ? `\n${failures} falha(s) ❌` : '\nTudo certo ✅');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
