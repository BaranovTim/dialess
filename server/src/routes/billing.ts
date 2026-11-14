// Balance and top-ups: GET /billing, POST /billing/checkout, POST /billing/checkout/:id/sync, POST /stripe/webhook.
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { bad, HttpError, type Router } from '../http.ts';
import { log } from '../log.ts';
import { addLedger, balanceOf, ensureWelcome, minStartCents, money, recentLedger, secondsFor } from '../core/billing.ts';
import { createCheckout, getCheckout, stripeEnabled, verifyWebhook, type CheckoutSession } from '../providers/stripe.ts';
import { requireUser } from './app.ts';

type Topup = { stripe_session_id: string; user_id: string; amount_cents: number; currency: string; status: string; created_at: string; paid_at: string | null };

/** Credits a paid Checkout session once. Returns true when this call added the money. */
export async function creditSession(s: CheckoutSession): Promise<boolean> {
  if (s.payment_status !== 'paid') return false;
  const topup = await db.one<Topup>('topups', { stripe_session_id: eq(s.id) });
  const userId = topup?.user_id || s.client_reference_id || s.metadata?.user_id;
  if (!userId) {
    log.warn(`paid checkout ${s.id} has no user`);
    return false;
  }
  const cents = Number(s.amount_total ?? topup?.amount_cents ?? 0);
  if (!(cents > 0)) return false;
  const added = await addLedger({ user_id: userId, ref: `stripe:${s.id}`, kind: 'topup', amount_cents: cents, note: `Top-up ${money(cents)}` });
  await db.update('topups', { stripe_session_id: eq(s.id) }, { status: 'paid', paid_at: new Date().toISOString() });
  if (added) log.info(`top-up ${money(cents)} credited`);
  return added;
}

/** Checks the user's open top-ups with Stripe, so a payment counts even if the webhook is not set up. */
async function syncPending(userId: string) {
  if (!stripeEnabled()) return;
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const pending = await db.select<Topup>('topups', { user_id: eq(userId), status: eq('pending'), created_at: `gte.${since}`, limit: 5 });
  for (const t of pending) {
    try {
      const s = await getCheckout(t.stripe_session_id);
      if (s.payment_status === 'paid') await creditSession(s);
      else if (s.status === 'expired') await db.update('topups', { stripe_session_id: eq(t.stripe_session_id) }, { status: 'expired' });
    } catch (e: any) {
      log.warn('top-up sync failed', e?.message || e);
    }
  }
}

async function summary(userId: string) {
  await ensureWelcome(userId);
  const [balance, ledger] = await Promise.all([balanceOf(userId), recentLedger(userId)]);
  const b = config.billing;
  return {
    enabled: b.enabled,
    payments: stripeEnabled(),
    test_mode: config.stripe.secretKey.startsWith('sk_test_'),
    currency: b.currency,
    balance_cents: balance,
    price_per_minute_cents: b.pricePerMinuteCents,
    min_start_cents: minStartCents(),
    minutes_left: Math.floor(secondsFor(balance) / 60),
    can_call: !b.enabled || balance >= minStartCents(),
    packs_cents: b.topupPacksCents,
    min_topup_cents: b.minTopupCents,
    max_topup_cents: b.maxTopupCents,
    ledger: ledger.map((l) => ({ id: l.id, kind: l.kind, amount_cents: l.amount_cents, note: l.note, call_id: l.call_id, at: l.created_at })),
  };
}

export function registerBillingRoutes(r: Router) {
  r.get('/billing', async (req) => {
    const user = await requireUser(req);
    await syncPending(user.id);
    return { json: await summary(user.id), headers: { 'cache-control': 'no-store' } };
  });

  // Starts a Stripe Checkout for one of the top-up packs. The app opens the returned url.
  r.post('/billing/checkout', async (req) => {
    const user = await requireUser(req);
    const amount = Number(req.body?.amount_cents);
    const { minTopupCents: min, maxTopupCents: max } = config.billing;
    if (!Number.isInteger(amount) || amount < min || amount > max) throw bad(`Enter an amount from ${money(min)} to ${money(max)}.`);
    if (!stripeEnabled()) throw new HttpError(503, 'payments_off', 'Top-ups are not switched on yet.');
    const base = config.billing.returnUrl || config.publicUrl;
    const back = typeof req.body?.return_to === 'string' && /^(dialess|exp\+?[\w-]*):\/\//.test(req.body.return_to) ? req.body.return_to : '';
    const s = await createCheckout({
      userId: user.id,
      email: (user as any).email,
      amountCents: amount,
      currency: config.billing.currency,
      productName: `Dialess balance ${money(amount)}`,
      successUrl: `${base}/?topup={CHECKOUT_SESSION_ID}${back ? `&back=${encodeURIComponent(back)}` : ''}#/balance`,
      cancelUrl: `${base}/?topup=cancelled#/balance`,
    });
    await db.insert('topups', { stripe_session_id: s.id, user_id: user.id, amount_cents: amount, currency: config.billing.currency, status: 'pending' });
    return { status: 201, json: { id: s.id, url: s.url } };
  });

  // Called by the website when Stripe sends the user back: credits right away, no webhook needed.
  r.post('/billing/checkout/:id/sync', async (req) => {
    const user = await requireUser(req);
    const topup = await db.one<Topup>('topups', { stripe_session_id: eq(req.params.id!), user_id: eq(user.id) });
    if (!topup) throw new HttpError(404, 'not_found', 'Top-up not found');
    const s = await getCheckout(topup.stripe_session_id);
    const added = await creditSession(s);
    return { json: { paid: s.payment_status === 'paid', added, billing: await summary(user.id) } };
  });

  r.post('/stripe/webhook', async (req) => {
    const secret = config.stripe.webhookSecret;
    if (!secret) throw new HttpError(503, 'payments_off', 'Webhook secret not set');
    if (!verifyWebhook(req.rawBody, req.headers['stripe-signature'] as string | undefined, secret)) {
      throw new HttpError(400, 'bad_signature', 'Bad Stripe signature');
    }
    const ev = req.body as { type?: string; data?: { object?: CheckoutSession } };
    const s = ev.data?.object;
    if (s && (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded')) {
      await creditSession(s);
    } else if (s && ev.type === 'checkout.session.expired') {
      await db.update('topups', { stripe_session_id: eq(s.id) }, { status: 'expired' });
    }
    return { json: { received: true } };
  });
}
