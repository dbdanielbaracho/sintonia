// Teste do cadastro sem senha (igual ao Tinder): cadastro por e-mail, passo do e-mail e "Problemas para entrar?".
// Rode com a API local em modo de teste de e-mail: EMAIL_DEV_LOG=true (os códigos voltam na resposta, só fora de produção).
//   API_URL=http://localhost:4000 npx tsx src/e2e-email.ts
const API = process.env.API_URL ?? 'http://localhost:4000';
let failures = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };
async function call(path: string, o: { method?: string; token?: string; body?: any } = {}) {
  const res = await fetch(API + '/api' + path, {
    method: o.method ?? (o.body ? 'POST' : 'GET'),
    headers: { ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}) },
    body: o.body ? JSON.stringify(o.body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) as any };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const tag = Date.now();
  const cfg = await call('/auth/config');
  ok(cfg.data.emailCode === true, 'config oferece "Problemas para entrar?"');

  // Conta nova (em produção nasce pelo celular/Google; aqui usamos o cadastro de testes)
  const reg = await call('/auth/register', { body: { email: `antigo-${tag}@test.dev`, password: 'senha-forte-1' } });
  const t = reg.data.accessToken as string;
  ok(reg.data.user.missingSteps[0] === 'email', 'primeiro passo do cadastro é confirmar o e-mail');

  const outro = await call('/auth/register', { body: { email: `ocupado-${tag}@test.dev`, password: 'senha-forte-1' } });
  ok(outro.status === 201, 'segunda conta criada');
  const taken = await call('/me/email/start', { token: t, body: { email: `ocupado-${tag}@test.dev` } });
  ok(taken.status === 409, 'não deixa usar e-mail de outra conta');

  const mine = `novo-${tag}@test.dev`;
  const st = await call('/me/email/start', { token: t, body: { email: mine } });
  ok(st.status === 200 && /^\d{6}$/.test(st.data.devCode), 'código de confirmação enviado');
  const again = await call('/me/email/start', { token: t, body: { email: mine } });
  ok(again.status === 429, 'não reenvia antes de 30 s');
  const wrong = await call('/me/email/verify', { token: t, body: { email: mine, code: st.data.devCode === '000000' ? '111111' : '000000' } });
  ok(wrong.status === 400, 'código errado é recusado');
  const v = await call('/me/email/verify', { token: t, body: { email: mine, code: st.data.devCode } });
  ok(v.status === 200 && v.data.email === mine && v.data.emailVerified && !v.data.missingSteps.includes('email'), 'e-mail confirmado e passo concluído');
  const reuse = await call('/me/email/verify', { token: t, body: { email: mine, code: st.data.devCode } });
  ok(reuse.status === 400, 'código não pode ser usado duas vezes');

  // "Problemas para entrar?"
  // "Problemas para entrar?" não cria conta (igual ao Tinder)
  const ghost = await call('/auth/email/start', { body: { email: `ninguem-${tag}@test.dev` } });
  ok(ghost.status === 200 && !ghost.data.devCode, 'Problemas para entrar com e-mail sem conta: mesma resposta, nenhum código');
  // Cadastro só com e-mail: e-mail novo recebe código e a conta nasce ao confirmar
  const novo = `cadastro-${tag}@test.dev`;
  const ns = await call('/auth/email/start', { body: { email: novo, signup: true } });
  ok(ns.status === 200 && /^\d{6}$/.test(ns.data.devCode), 'e-mail novo recebe código de cadastro');
  const nv = await call('/auth/email/verify', { body: { email: novo, code: ns.data.devCode } });
  ok(nv.status === 201 && nv.data.isNew && nv.data.user?.email === novo && nv.data.user.emailVerified && !nv.data.user.missingSteps.includes('email'),
    'conta criada pelo e-mail, já confirmado');
  await wait(31_000);
  const ns2 = await call('/auth/email/start', { body: { email: novo } });
  const nv2 = await call('/auth/email/verify', { body: { email: novo, code: ns2.data.devCode } });
  ok(nv2.status === 200 && !nv2.data.isNew && nv2.data.user?.id === nv.data.user.id, 'segunda vez entra na mesma conta');
  const ls = await call('/auth/email/start', { body: { email: mine } });
  ok(ls.status === 200 && /^\d{6}$/.test(ls.data.devCode), 'código de entrada enviado');
  const lv = await call('/auth/email/verify', { body: { email: mine, code: ls.data.devCode } });
  ok(lv.status === 200 && lv.data.user?.email === mine && lv.data.accessToken, 'entrou com o código do e-mail');

  // Tentativas demais invalidam o código
  await wait(31_000);
  const ls2 = await call('/auth/email/start', { body: { email: mine } });
  for (let i = 0; i < 5; i++) await call('/auth/email/verify', { body: { email: mine, code: ls2.data.devCode === '999999' ? '999998' : '999999' } });
  const late = await call('/auth/email/verify', { body: { email: mine, code: ls2.data.devCode } });
  ok(late.status === 400, 'depois de 5 erros o código deixa de valer');

  console.log(failures ? `\n${failures} falha(s) ❌` : '\nTudo certo ✅');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
