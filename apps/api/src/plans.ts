// Planos no modelo do Tinder: cada plano inclui tudo do anterior.
//   Plus:     curtidas ilimitadas, voltar atrás, Passaporte, modo Incógnito
//   Gold:     + ver quem curtiu, Destaques do dia, 5 Super Likes/semana, 1 Boost/mês
//   Platinum: + curtida prioritária, mensagem antes do match, confirmação de leitura
import { HttpError } from './lib.js';

export type Plan = 'free' | 'plus' | 'gold' | 'platinum';
export const RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, platinum: 3 };
export const PLAN_LABEL: Record<Plan, string> = { free: 'Grátis', plus: 'Sintonia Plus', gold: 'Sintonia Gold', platinum: 'Sintonia Platinum' };

import { cfg, FEATURES, type FeatureKey } from './settings.js';
// Qual plano libera cada recurso: definido no painel admin (Configurações → Recursos).
export type Feature = FeatureKey;
export const featurePlan = (f: Feature): Plan => ((cfg().featurePlan as Record<string, Plan>)[f] ?? 'free');
export const FEATURE_PLAN_NOW = () => cfg().featurePlan;
export const enabled = (f: Feature) => cfg().enabled[f] !== false;

export function currentPlan(u: { plan?: string | null; plan_until?: string | Date | null }): Plan {
  const p = (u.plan ?? 'free') as Plan;
  if (p === 'free') return 'free';
  if (u.plan_until && new Date(u.plan_until) <= new Date()) return 'free';
  return p;
}

export const has = (u: any, f: Feature) => enabled(f) && RANK[currentPlan(u)] >= RANK[featurePlan(f)];

export function requireEnabled(f: Feature) {
  if (!enabled(f)) throw new HttpError(403, `${FEATURES[f].label} está desativado no momento.`, 'feature_disabled');
}
export function requireFeature(u: any, f: Feature, _legacyMessage?: string) {
  requireEnabled(f);
  const p = featurePlan(f);
  if (!has(u, f)) throw new HttpError(402, `${FEATURES[f].label} é um recurso do ${PLAN_LABEL[p]}.`, `upgrade_${p}`);
}

// Cotas (iguais em espírito às do Tinder)
// Cotas: definidas no painel admin (Configurações → Limites).
export const FREE_LIKES = () => cfg().limits.freeLikes;
export const SUPERLIKES_PER_WEEK = (u: any) => (enabled('superlike') ? cfg().limits.superlikesWeekly[currentPlan(u)] : 0);
export const BOOSTS_PER_MONTH = (u: any) => (enabled('boost') ? cfg().limits.boostsMonthly[currentPlan(u)] : 0);
export const TOP_PICKS_PER_DAY = () => cfg().limits.topPicksPerDay;

// Preços padrão em centavos (BRL). Os preços em uso ficam na tabela settings e são editados no painel admin.
export const PRICES: Record<Exclude<Plan, 'free'>, Record<1 | 6 | 12, number>> = {
  plus: { 1: 1990, 6: 7990, 12: 11990 },
  gold: { 1: 3490, 6: 13990, 12: 20990 },
  platinum: { 1: 4990, 6: 19990, 12: 29990 },
};
// Compras avulsas (pagamento único)
export const PACKS = {
  boost_1: { label: '1 Boost', priceCents: 1990, boosts: 1, superlikes: 0, superboosts: 0 },
  boost_5: { label: '5 Boosts', priceCents: 7990, boosts: 5, superlikes: 0, superboosts: 0 },
  superlike_5: { label: '5 Super Likes', priceCents: 1990, boosts: 0, superlikes: 5, superboosts: 0 },
  superlike_25: { label: '25 Super Likes', priceCents: 6990, boosts: 0, superlikes: 25, superboosts: 0 },
  superboost_1: { label: '1 Super Boost', priceCents: 4990, boosts: 0, superlikes: 0, superboosts: 1 },
  superboost_3: { label: '3 Super Boosts', priceCents: 11990, boosts: 0, superlikes: 0, superboosts: 3 },
} as const;
export type PackId = keyof typeof PACKS;

// ---------- Preços em uso (painel admin → tabela settings, com os padrões acima como reserva) ----------
import { one, q } from './db.js';
export type PaidPlan = Exclude<Plan, 'free'>;
export interface PriceTable { plans: Record<PaidPlan, Record<1 | 6 | 12, number>>; packs: Record<PackId, number> }
const defaults = (): PriceTable => ({
  plans: JSON.parse(JSON.stringify(PRICES)),
  packs: Object.fromEntries(Object.entries(PACKS).map(([k, v]) => [k, v.priceCents])) as Record<PackId, number>,
});
let cache: { at: number; table: PriceTable } | null = null;
export async function getPrices(): Promise<PriceTable> {
  if (cache && Date.now() - cache.at < 30_000) return cache.table;
  const row = await one<{ value: any }>("SELECT value FROM settings WHERE key='prices'");
  const t = defaults();
  for (const p of ['plus', 'gold', 'platinum'] as const)
    for (const m of [1, 6, 12] as const) {
      const v = row?.value?.plans?.[p]?.[m];
      if (Number.isInteger(v) && v >= 100) t.plans[p][m] = v;
    }
  for (const k of Object.keys(t.packs) as PackId[]) {
    const v = row?.value?.packs?.[k];
    if (Number.isInteger(v) && v >= 100) t.packs[k] = v;
  }
  cache = { at: Date.now(), table: t };
  return t;
}
export async function setPrices(table: PriceTable, adminId: string) {
  await q(
    `INSERT INTO settings(key, value, updated_by) VALUES ('prices', $1, $2)
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now(), updated_by=EXCLUDED.updated_by`,
    [JSON.stringify(table), adminId],
  );
  cache = null;
  return getPrices();
}
