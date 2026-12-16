// Planos no modelo do Tinder: cada plano inclui tudo do anterior.
//   Plus:     curtidas ilimitadas, voltar atrás, Passaporte, modo Incógnito
//   Gold:     + ver quem curtiu, Destaques do dia, 5 Super Likes/semana, 1 Boost/mês
//   Platinum: + curtida prioritária, mensagem antes do match, confirmação de leitura
import { HttpError } from './lib.js';

export type Plan = 'free' | 'plus' | 'gold' | 'platinum';
export const RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, platinum: 3 };
export const PLAN_LABEL: Record<Plan, string> = { free: 'Grátis', plus: 'Sintonia Plus', gold: 'Sintonia Gold', platinum: 'Sintonia Platinum' };

export const FEATURE_PLAN = {
  unlimitedLikes: 'plus',
  rewind: 'plus',
  passport: 'plus',
  incognito: 'plus',
  likesYou: 'gold',
  topPicks: 'gold',
  priorityLikes: 'platinum',
  messageBeforeMatch: 'platinum',
  readReceipts: 'platinum',
} as const satisfies Record<string, Plan>;
export type Feature = keyof typeof FEATURE_PLAN;

export function currentPlan(u: { plan?: string | null; plan_until?: string | Date | null }): Plan {
  const p = (u.plan ?? 'free') as Plan;
  if (p === 'free') return 'free';
  if (u.plan_until && new Date(u.plan_until) <= new Date()) return 'free';
  return p;
}

export const has = (u: any, f: Feature) => RANK[currentPlan(u)] >= RANK[FEATURE_PLAN[f]];

export function requireFeature(u: any, f: Feature, message: string) {
  if (!has(u, f)) throw new HttpError(402, message, `upgrade_${FEATURE_PLAN[f]}`);
}

// Cotas (iguais em espírito às do Tinder)
export const FREE_LIKES_PER_12H = 50;
export const SUPERLIKES_PER_WEEK = (u: any) => (RANK[currentPlan(u)] >= RANK.gold ? 5 : 1);
export const BOOSTS_PER_MONTH = (u: any) => (RANK[currentPlan(u)] >= RANK.gold ? 1 : 0);
export const TOP_PICKS_PER_DAY = 10;

// Preços em centavos (BRL), assinatura que renova
export const PRICES: Record<Exclude<Plan, 'free'>, Record<1 | 6 | 12, number>> = {
  plus: { 1: 1990, 6: 7990, 12: 11990 },
  gold: { 1: 3490, 6: 13990, 12: 20990 },
  platinum: { 1: 4990, 6: 19990, 12: 29990 },
};
// Compras avulsas (pagamento único)
export const PACKS = {
  boost_1: { label: '1 Boost', priceCents: 1990, boosts: 1, superlikes: 0 },
  boost_5: { label: '5 Boosts', priceCents: 7990, boosts: 5, superlikes: 0 },
  superlike_5: { label: '5 Super Likes', priceCents: 1990, boosts: 0, superlikes: 5 },
  superlike_25: { label: '25 Super Likes', priceCents: 6990, boosts: 0, superlikes: 25 },
} as const;
export type PackId = keyof typeof PACKS;
