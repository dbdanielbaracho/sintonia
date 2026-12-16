// Teste dos parâmetros do painel admin. Rode com ADMIN_EMAILS=admin-cfg@test.dev na API local.
const API = process.env.API_URL ?? 'http://localhost:4000';
let failures = 0;
const ok = (c: unknown, m: string) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) failures++; };
async function call(path: string, o: { method?: string; token?: string; body?: any } = {}) {
  const r = await fetch(API + '/api' + path, { method: o.method ?? (o.body ? 'POST' : 'GET'), headers: { ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
  return { status: r.status, data: (await r.json().catch(() => ({}))) as any };
}
const reg = async (email: string) => (await call('/auth/register', { body: { email, password: 'senha-forte-1' } })).data.accessToken as string;

async function main() {
  const t = Date.now();
  const admin = await reg('admin-cfg@test.dev').catch(() => '') || (await call('/auth/login', { body: { email: 'admin-cfg@test.dev', password: 'senha-forte-1' } })).data.accessToken;
  const user = await reg(`u-${t}@test.dev`);
  ok((await call('/premium/admin/config', { token: user })).status === 403, 'usuário comum não acessa a configuração');
  const { data } = await call('/premium/admin/config', { token: admin });
  ok(data.config?.limits?.freeLikes === 50, 'padrão: 50 curtidas grátis');
  const c = structuredClone(data.config);
  c.limits.freeLikes = 3; c.enabled.passport = false; c.featurePlan.rewind = 'gold';
  c.promo = { percent: 50, until: null, label: 'Black Friday' };
  c.catalog.prompts = ['Pergunta A', 'Pergunta B', 'Pergunta C'];
  const bad = structuredClone(c); bad.limits.minPhotos = 9; bad.limits.maxPhotos = 2;
  ok((await call('/premium/admin/config', { method: 'PUT', token: admin, body: bad })).status === 400, 'recusa mínimo de fotos maior que o máximo');
  const saved = await call('/premium/admin/config', { method: 'PUT', token: admin, body: c });
  ok(saved.status === 200 && saved.data.config.limits.freeLikes === 3, 'configuração salva');
  const cat = (await call('/catalog')).data;
  ok(cat.limits.freeLikes === 3 && cat.enabled.passport === false && cat.prompts.length === 3, 'catálogo reflete a configuração');
  ok((await call('/swipes/usage', { token: user })).data.likesLeft === 3, 'cota de curtidas usa o novo limite');
  const pass = await call('/me/passport', { method: 'PUT', token: user, body: { lat: -22.9, lng: -43.2, city: 'Rio' } });
  ok(pass.status === 403 && pass.data.code === 'feature_disabled', 'recurso desativado é recusado');
  const rw = await call('/swipes/rewind', { token: user, body: {} });
  ok(rw.status === 402 && rw.data.code === 'upgrade_gold', 'voltar atrás passou a exigir o Gold');
  const plans = (await call('/premium/plans')).data;
  const plus1 = plans.plans.find((p: any) => p.id === 'plus').options[0];
  ok(plans.promo?.percent === 50 && plus1.priceCents === Math.round(plus1.fullPriceCents / 2), 'promoção de 50% aplicada nos preços');
  // Preço por idade e país
  const base = (await call('/premium/plans')).data.plans.find((p: any) => p.id === 'gold').options[0].fullPriceCents;
  const c2 = structuredClone(saved.data.config);
  c2.promo = { percent: 0, until: null, label: '' };
  c2.pricing = { ageTiers: [{ minAge: 18, percent: 100 }, { minAge: 30, percent: 150 }], countries: [{ code: 'BR', percent: 80 }], defaultCountry: 'BR' };
  ok((await call('/premium/admin/config', { method: 'PUT', token: admin, body: c2 })).status === 200, 'faixas de idade e país salvas');
  await call('/me', { method: 'PATCH', token: user, body: { birthdate: '1980-05-10' } });
  const older = (await call('/premium/plans', { token: user })).data.plans.find((p: any) => p.id === 'gold').options[0].priceCents;
  const visitor = (await call('/premium/plans')).data.plans.find((p: any) => p.id === 'gold').options[0].priceCents;
  ok(older === Math.round((base * 1.5 * 0.8) / 10) * 10, `46 anos no Brasil paga 150% × 80% (${base} → ${older})`);
  ok(visitor === Math.round((base * 0.8) / 10) * 10, `visitante paga a faixa inicial × país padrão (${visitor})`);
  const badTier = structuredClone(c2); badTier.pricing.ageTiers = [{ minAge: 16, percent: 100 }];
  ok((await call('/premium/admin/config', { method: 'PUT', token: admin, body: badTier })).status === 400, 'faixa abaixo de 18 anos é recusada');
  await call('/premium/admin/config', { method: 'PUT', token: admin, body: data.defaults });
  ok((await call('/catalog')).data.limits.freeLikes === 50, 'restaurar padrões funciona');
  console.log(failures ? `\n${failures} falha(s) ❌` : '\nTudo certo ✅');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
