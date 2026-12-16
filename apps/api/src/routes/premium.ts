import express, { Router } from 'express';
import Stripe from 'stripe';
import { z } from 'zod';
import { one, q } from '../db.js';
import { HttpError, parse, requireAuth, type AuthedRequest } from '../lib.js';

// Pagamentos via Stripe Checkout (cartão e Pix, conforme habilitado na sua conta Stripe).
// Sem STRIPE_SECRET_KEY, a assinatura fica desligada (e em desenvolvimento existe /premium/dev-activate).
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173';

export const PLANS = [
  { id: 'month', months: 1, priceCents: 2990, label: '1 mês' },
  { id: 'semester', months: 6, priceCents: 11940, label: '6 meses' },
  { id: 'year', months: 12, priceCents: 17900, label: '12 meses' },
] as const;

const r = Router();

async function grantPremium(userId: string, months: number) {
  await q(
    `UPDATE users SET is_premium = true,
       premium_until = GREATEST(COALESCE(premium_until, now()), now()) + ($2 || ' months')::interval
     WHERE id = $1`,
    [userId, String(months)],
  );
}

r.get('/plans', (_req, res) => {
  res.json({ enabled: !!stripe, currency: 'BRL', plans: PLANS });
});

r.post('/checkout', requireAuth, async (req, res) => {
  if (!stripe) throw new HttpError(503, 'Pagamentos ainda não configurados');
  const { planId } = parse(z.object({ planId: z.enum(['month', 'semester', 'year']) }), req.body);
  const plan = PLANS.find((p) => p.id === planId)!;
  const userId = (req as AuthedRequest).userId;
  const u = await one('SELECT email FROM users WHERE id=$1', [userId]);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: u.email,
    line_items: [{
      quantity: 1,
      price_data: { currency: 'brl', unit_amount: plan.priceCents, product_data: { name: `Sintonia Premium — ${plan.label}` } },
    }],
    metadata: { userId, months: String(plan.months) },
    success_url: `${APP_URL}/premium?status=success`,
    cancel_url: `${APP_URL}/premium?status=cancel`,
  });
  res.json({ url: session.url });
});

// Webhook do Stripe precisa do corpo bruto — registrado antes do express.json() no index.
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
    if (event.type === 'checkout.session.completed') {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.payment_status === 'paid' && s.metadata?.userId) await grantPremium(s.metadata.userId, Number(s.metadata.months || 1));
    }
    if (event.type === 'checkout.session.async_payment_succeeded') {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.metadata?.userId) await grantPremium(s.metadata.userId, Number(s.metadata.months || 1));
    }
    res.json({ received: true });
  },
];

if (process.env.NODE_ENV !== 'production') {
  r.post('/dev-activate', requireAuth, async (req, res) => {
    await grantPremium((req as AuthedRequest).userId, 1);
    res.json({ ok: true });
  });
}

export default r;
