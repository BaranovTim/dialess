// Balance and top-ups: GET /billing, POST /billing/checkout, POST /billing/checkout/:id/sync, POST /stripe/webhook.
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { bad, HttpError, type Router } from '../http.ts';
import { log } from '../log.ts';
import { addLedger, balanceOf, callPriceCents, ensureWelcome, isUnlimited, type BillingUser, minStartCents, money, recentLedger, secondsFor } from '../core/billing.ts';
import { createCheckout, getCheckout, sessionForPaymentIntent, stripeEnabled, verifyWebhook, type CheckoutSession } from '../providers/stripe.ts';
import { requireUser } from './app.ts';
import { applySession, identitySummary, startIdentity, syncIdentity } from '../core/identity.ts';
import type { VerificationSession } from '../providers/stripe.ts';
import { DEFAULT_COST_RATES, lowestPriceCents, pricePerMinuteCents } from '../core/pricing.ts';

/** The price of the usual call (a Lithuanian mobile, from the Dialess number for it), for the balance page. */
function typicalPriceCents(): number {
  const to = '+37061234567';
  const local = config.twilio.localNumbers.find((n) => n.startsWith('+370')) ?? null;
  return pricePerMinuteCents(to, local);
}

/** The price list shown on the balance page: each kind of number, from the Dialess number. */
function priceList() {
  const rates = config.billing.costRates.length ? config.billing.costRates : DEFAULT_COST_RATES;
  return rates.map((r) => {
    const sample = (r.prefix + '1234567890').slice(0, 12);
    const local = config.twilio.localNumbers.find((n) => n.startsWith(r.prefix.slice(0, 4))) ?? null;
    return { prefix: r.prefix, label: r.label, cents: pricePerMinuteCents(sample, local) };
  });
}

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

type Charge = { id: string; payment_intent: string | null; amount_refunded: number };
type Dispute = { id: string; charge: string; payment_intent: string | null; amount: number; status: string };

/** Which user a Stripe payment belongs to: our topups table first, then the Checkout session itself. */
async function userForPayment(paymentIntent: string | null): Promise<{ userId: string; sessionId: string } | null> {
  if (!paymentIntent) return null;
  const s = await sessionForPaymentIntent(paymentIntent);
  if (!s) return null;
  const topup = await db.one<Topup>('topups', { stripe_session_id: eq(s.id) });
  const userId = topup?.user_id || s.client_reference_id || s.metadata?.user_id;
  return userId ? { userId, sessionId: s.id } : null;
}

/** A refund (full or partial) takes the refunded amount back off the balance. Safe to receive twice. */
export async function handleRefund(ch: Charge): Promise<boolean> {
  const who = await userForPayment(ch.payment_intent);
  if (!who || !(ch.amount_refunded > 0)) return false;
  const earlier = await db.select<{ amount_cents: number; ref: string }>('balance_ledger', { user_id: eq(who.userId), ref: `like.refund:${ch.id}:*`, select: 'amount_cents,ref' });
  const already = earlier.reduce((s, r) => s - Number(r.amount_cents), 0);
  const delta = ch.amount_refunded - already;
  if (delta <= 0) return false;
  const added = await addLedger({ user_id: who.userId, ref: `refund:${ch.id}:${ch.amount_refunded}`, kind: 'refund', amount_cents: -delta, note: `Refund ${money(delta)}` });
  if (added) log.info(`refund ${money(delta)} taken off a balance`);
  return added;
}

/** A chargeback takes the money off the balance; a dispute we win gives it back. */
export async function handleDispute(d: Dispute, closed: boolean): Promise<boolean> {
  const who = await userForPayment(d.payment_intent);
  if (!who || !(d.amount > 0)) return false;
  if (!closed) {
    log.error(`Stripe dispute ${d.id} opened for ${money(d.amount)}. Answer it in the Stripe dashboard.`);
    return addLedger({ user_id: who.userId, ref: `dispute:${d.id}`, kind: 'adjust', amount_cents: -d.amount, note: `Payment disputed ${money(d.amount)}` });
  }
  if (d.status === 'won') {
    return addLedger({ user_id: who.userId, ref: `dispute-won:${d.id}`, kind: 'adjust', amount_cents: d.amount, note: `Dispute closed in your favour ${money(d.amount)}` });
  }
  return false;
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

async function summary(user: BillingUser) {
  const userId = user.id;
  const welcome = await ensureWelcome(user);
  const [balance, ledger, unlimited] = await Promise.all([balanceOf(userId), recentLedger(userId), isUnlimited(user)]);
  const b = config.billing;
  return {
    enabled: b.enabled,
    payments: stripeEnabled(),
    test_mode: config.stripe.secretKey.startsWith('sk_test_'),
    currency: b.currency,
    balance_cents: balance,
    // The usual call's price (a Lithuanian mobile); each call card shows its own exact price.
    price_per_minute_cents: typicalPriceCents(),
    price_from_cents: lowestPriceCents(),
    prices: priceList(),
    billing_step_seconds: b.stepSeconds,
    min_start_cents: minStartCents(),
    minutes_left: Math.floor(secondsFor(balance, typicalPriceCents()) / 60),
    can_call: !b.enabled || unlimited || balance >= minStartCents(),
    unlimited,
    // The free welcome credit waits for a phone number confirmed by SMS.
    welcome_needs_phone: welcome === 'needs_phone',
    welcome_needs_id: welcome === 'needs_id',
    welcome_credit_cents: b.welcomeCreditCents,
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
    return { json: await summary(user), headers: { 'cache-control': 'no-store' } };
  });

  // The exact price of one call card (by the number called and the number it will show).
  r.get('/calls/:id/price', async (req) => {
    const user = await requireUser(req);
    const call = await db.one<{ id: string; user_id: string; to_e164: string; caller_id_id: string | null; status: string }>('calls', { id: eq(req.params.id!), user_id: eq(user.id), select: 'id,user_id,to_e164,caller_id_id,status' });
    if (!call) throw new HttpError(404, 'not_found', 'Call not found.');
    let from: string | null = null;
    if (call.status === 'draft') {
      const { verifiedCallerId } = await import('../core/calls.ts');
      from = (await verifiedCallerId(user.id, call.caller_id_id, call.to_e164))?.phone_e164 ?? null;
    }
    const cents = await callPriceCents(call, from);
    return { json: { price_per_minute_cents: cents, billing_step_seconds: config.billing.stepSeconds, min_start_cents: minStartCents(cents) }, headers: { 'cache-control': 'no-store' } };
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
    return { json: { paid: s.payment_status === 'paid', added, billing: await summary(user) } };
  });

  // ---------------------------------------------------------------- ID check (Stripe Identity)
  r.get('/identity', async (req) => {
    const user = await requireUser(req);
    return { json: await identitySummary(user.id), headers: { 'cache-control': 'no-store' } };
  });

  // Starts the check. The app opens the returned url (Stripe's page: document photos + selfie).
  r.post('/identity/start', async (req) => {
    const user = await requireUser(req);
    const base = config.billing.returnUrl || config.publicUrl;
    const back = typeof req.body?.return_to === 'string' && /^(dialess|exp\+?[\w-]*):\/\//.test(req.body.return_to) ? req.body.return_to : '';
    const s = await startIdentity(user.id, `${base}/?idcheck=done${back ? `&back=${encodeURIComponent(back)}` : ''}#/id`);
    return { status: 201, json: s };
  });

  // Called when the user comes back from Stripe's page: reads the result right away, no webhook needed.
  r.post('/identity/sync', async (req) => {
    const user = await requireUser(req);
    return { json: await syncIdentity(user.id) };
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
    } else if (ev.type?.startsWith('identity.verification_session.') && ev.data?.object) {
      await applySession(ev.data.object as unknown as VerificationSession);
    } else if (ev.type === 'charge.refunded' && ev.data?.object) {
      await handleRefund(ev.data.object as unknown as Charge);
    } else if ((ev.type === 'charge.dispute.created' || ev.type === 'charge.dispute.closed') && ev.data?.object) {
      await handleDispute(ev.data.object as unknown as Dispute, ev.type === 'charge.dispute.closed');
    }
    return { json: { received: true } };
  });
}
