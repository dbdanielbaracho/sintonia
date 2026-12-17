// Assinaturas Plus / Gold / Platinum (renovação automática, como no Tinder) e compras avulsas
// de Boost e Super Like — tudo pelo Stripe. Sem STRIPE_SECRET_KEY, as compras ficam desligadas.
import express, { Router } from 'express';
import Stripe from 'stripe';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, requireAuth, requireAdmin, verifyAccess, ageFrom, type AuthedRequest } from '../lib.js';
import { countryFor } from '../country.js';
import { PACKS, PLAN_LABEL, currentPlan, getPrices, setPrices, type Plan, type PackId } from '../plans.js';
import { cfg, applyPromo, promoActive, saveConfig, ConfigSchema, DEFAULT_CONFIG, FEATURES, personalPrice } from '../settings.js';

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';
const r = Router();



// Idade e país de quem está comprando (preço por faixa de idade e país, como no Tinder).
async function buyerProfile(req: express.Request, userId?: string) {
  let id = userId;
  if (!id) { try { const h = req.headers.authorization; if (h?.startsWith('Bearer ')) id = verifyAccess(h.slice(7)); } catch { /* visitante */ } }
  const u = id ? await one<{ birthdate: string | null; phone: string | null }>('SELECT birthdate, phone FROM users WHERE id=$1', [id]) : null;
  return { age: u?.birthdate ? ageFrom(u.birthdate) : null, country: countryFor(u?.phone, req.headers as any) };
}

r.get('/plans', async (req, res) => {
  const buyer = await buyerProfile(req);
  const base = await getPrices();
  const c = cfg();
  const P = (cents: number) => personalPrice(cents, buyer.age, buyer.country, c);
  const PRICES = Object.fromEntries(Object.entries(base.plans).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).map(([mm, v]) => [mm, P(v)]))])) as typeof base.plans;
  const packPrices = Object.fromEntries(Object.entries(base.packs).map(([k, v]) => [k, P(v)])) as typeof base.packs;
  res.json({
    enabled: !!stripe,
    currency: 'BRL',
    promo: promoActive(c) ? { percent: c.promo.percent, until: c.promo.until, label: c.promo.label } : null,
    plans: (['plus', 'gold', 'platinum'] as const).map((id) => ({
      id, label: PLAN_LABEL[id], features: c.planFeatures[id],
      options: ([1, 6, 12] as const).map((months) => ({ months, priceCents: applyPromo(PRICES[id][months], c), fullPriceCents: PRICES[id][months] })),
    })),
    packs: Object.entries(PACKS).map(([id, p]) => ({ id, label: p.label, priceCents: packPrices[id as PackId] })),
  });
});

// ---------- Painel admin: editar preços (vale para novas compras; quem já assina mantém o preço até cancelar) ----------
const cents = z.number().int().min(100, 'mínimo R$ 1,00').max(1_000_000, 'máximo R$ 10.000,00');
const months = z.object({ 1: cents, 6: cents, 12: cents });
// Configurações gerais (recursos, planos, limites, promoção, catálogo do perfil)
r.get('/admin/config', requireAuth, requireAdmin, (_req, res) => res.json({ config: cfg(), defaults: DEFAULT_CONFIG, features: FEATURES }));
r.put('/admin/config', requireAuth, requireAdmin, async (req, res) => {
  const next = parse(ConfigSchema, req.body);
  res.json({ config: await saveConfig(next, (req as AuthedRequest).userId), defaults: DEFAULT_CONFIG, features: FEATURES });
});
r.get('/admin/prices', requireAuth, requireAdmin, async (_req, res) => res.json(await getPrices()));
r.put('/admin/prices', requireAuth, requireAdmin, async (req, res) => {
  const body = parse(z.object({
    plans: z.object({ plus: months, gold: months, platinum: months }),
    packs: z.object(Object.fromEntries(Object.keys(PACKS).map((k) => [k, cents])) as Record<PackId, typeof cents>),
  }), req.body);
  res.json(await setPrices(body as any, (req as AuthedRequest).userId));
});

async function customerFor(userId: string) {
  const u = await one('SELECT email, name, stripe_customer_id FROM users WHERE id=$1', [userId]);
  if (u.stripe_customer_id) return u.stripe_customer_id as string;
  const c = await stripe!.customers.create({ email: u.email ?? undefined, name: u.name ?? undefined, metadata: { userId } });
  await q('UPDATE users SET stripe_customer_id=$2 WHERE id=$1', [userId, c.id]);
  return c.id;
}

r.post('/checkout', requireAuth, async (req, res) => {
  if (!stripe) throw new HttpError(503, 'Pagamentos ainda não configurados');
  const body = parse(z.object({ plan: z.enum(['plus', 'gold', 'platinum']), months: z.union([z.literal(1), z.literal(6), z.literal(12)]) }), req.body);
  const userId = (req as AuthedRequest).userId;
  const buyer = await buyerProfile(req, userId);
  const me = await one('SELECT plan, plan_until, stripe_subscription_id FROM users WHERE id=$1', [userId]);
  if (me.stripe_subscription_id && currentPlan(me) !== 'free') {
    // Já assina: troca de plano ou cancelamento pelo portal do Stripe.
    const portal = await stripe.billingPortal.sessions.create({ customer: await customerFor(userId), return_url: `${APP_URL}/premium` });
    return res.json({ url: portal.url });
  }
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: await customerFor(userId),
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'brl',
        unit_amount: applyPromo(personalPrice((await getPrices()).plans[body.plan][body.months], buyer.age, buyer.country)),
        recurring: { interval: 'month', interval_count: body.months },
        product_data: { name: `${PLAN_LABEL[body.plan]} — ${body.months} ${body.months === 1 ? 'mês' : 'meses'}` },
      },
    }],
    subscription_data: { metadata: { userId, plan: body.plan } },
    metadata: { userId, plan: body.plan },
    success_url: `${APP_URL}/premium?status=success`,
    cancel_url: `${APP_URL}/premium?status=cancel`,
  });
  res.json({ url: session.url });
});

r.post('/packs/checkout', requireAuth, async (req, res) => {
  if (!stripe) throw new HttpError(503, 'Pagamentos ainda não configurados');
  const { packId } = parse(z.object({ packId: z.enum(Object.keys(PACKS) as [PackId, ...PackId[]]) }), req.body);
  const userId = (req as AuthedRequest).userId;
  const buyer = await buyerProfile(req, userId);
  const pack = PACKS[packId];
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer: await customerFor(userId),
    line_items: [{ quantity: 1, price_data: { currency: 'brl', unit_amount: personalPrice((await getPrices()).packs[packId], buyer.age, buyer.country), product_data: { name: `Sintonia — ${pack.label}` } } }],
    metadata: { userId, packId },
    success_url: `${APP_URL}/premium?status=success`,
    cancel_url: `${APP_URL}/premium?status=cancel`,
  });
  res.json({ url: session.url });
});

r.post('/portal', requireAuth, async (req, res) => {
  if (!stripe) throw new HttpError(503, 'Pagamentos ainda não configurados');
  const portal = await stripe.billingPortal.sessions.create({ customer: await customerFor((req as AuthedRequest).userId), return_url: `${APP_URL}/premium` });
  res.json({ url: portal.url });
});

// ---------- Webhook ----------
function periodEnd(sub: any): Date | null {
  const t = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return t ? new Date(t * 1000) : null;
}

async function syncSubscription(sub: Stripe.Subscription) {
  const userId = sub.metadata?.userId;
  if (!userId) return;
  const plan = (sub.metadata?.plan ?? 'gold') as Plan;
  const active = ['active', 'trialing', 'past_due'].includes(sub.status);
  const end = periodEnd(sub);
  if (active || (sub.status === 'canceled' && end && end > new Date())) {
    await q('UPDATE users SET plan=$2, plan_until=$3, stripe_subscription_id=$4 WHERE id=$1', [userId, plan, end, active ? sub.id : null]);
  } else {
    await q(`UPDATE users SET plan='free', plan_until=NULL, stripe_subscription_id=NULL,
               passport_lat=NULL, passport_lng=NULL, passport_city=NULL, incognito=false WHERE id=$1`, [userId]);
  }
}

export const stripeWebhook = [
  express.raw({ type: 'application/json' }),
  async (req: express.Request, res: express.Response) => {
    if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).end();
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, String(req.headers['stripe-signature']), process.env.STRIPE_WEBHOOK_SECRET);
    } catch {
      return res.status(400).send('assinatura inválida');
    }
    try {
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded': {
          const s = event.data.object as Stripe.Checkout.Session;
          if (s.mode === 'subscription' && s.subscription) {
            await syncSubscription(await stripe.subscriptions.retrieve(String(s.subscription)));
          } else if (s.mode === 'payment' && s.payment_status === 'paid' && s.metadata?.packId) {
            const pack = PACKS[s.metadata.packId as PackId];
            if (pack) await q('UPDATE users SET boost_credits = boost_credits + $2, superlike_credits = superlike_credits + $3, superboost_credits = superboost_credits + $4 WHERE id=$1', [s.metadata.userId, pack.boosts, pack.superlikes, pack.superboosts]);
          }
          break;
        }
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          await syncSubscription(event.data.object as Stripe.Subscription);
          break;
      }
    } catch (e) {
      console.error('[stripe webhook]', e);
      return res.status(500).end();
    }
    res.json({ received: true });
  },
];

// Ambiente de desenvolvimento: ativa um plano sem pagar (para testes).
if (process.env.NODE_ENV !== 'production') {
  r.post('/dev-activate', requireAuth, async (req, res) => {
    const { plan } = parse(z.object({ plan: z.enum(['plus', 'gold', 'platinum']).default('gold') }), req.body ?? {});
    await q(`UPDATE users SET plan=$2, plan_until=now() + interval '1 month' WHERE id=$1`, [(req as AuthedRequest).userId, plan]);
    res.json({ ok: true });
  });
  // Ambiente de desenvolvimento: créditos de Super Boost sem pagar (para testes).
  r.post('/dev-credits', requireAuth, async (req, res) => {
    const { superboosts } = parse(z.object({ superboosts: z.number().int().min(0).max(10) }), req.body ?? {});
    await q('UPDATE users SET superboost_credits = superboost_credits + $2 WHERE id=$1', [(req as AuthedRequest).userId, superboosts]);
    res.json({ ok: true });
  });
}

export default r;
