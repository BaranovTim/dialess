// Stripe Checkout over fetch: create a one-off payment session, read it back, verify webhooks.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { HttpError } from '../http.ts';

export type CheckoutSession = {
  id: string;
  url: string | null;
  status: string | null; // open | complete | expired
  payment_status: string; // paid | unpaid | no_payment_required
  amount_total: number | null;
  currency: string | null;
  client_reference_id: string | null;
  metadata: Record<string, string>;
};

export const stripeEnabled = () => !!config.stripe.secretKey;

async function stripe<T>(method: 'GET' | 'POST', path: string, form?: [string, string][]): Promise<T> {
  if (!config.stripe.secretKey) throw new HttpError(503, 'payments_off', 'Payments are not set up yet.');
  const res = await fetch(`${config.stripe.apiBase}/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${config.stripe.secretKey}`,
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, 'stripe_error', `Stripe: ${j?.error?.message || res.status}`);
  return j as T;
}

export function createCheckout(opts: {
  userId: string;
  email?: string;
  amountCents: number;
  currency: string;
  productName: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<CheckoutSession> {
  const form: [string, string][] = [
    ['mode', 'payment'],
    ['line_items[0][quantity]', '1'],
    ['line_items[0][price_data][currency]', opts.currency],
    ['line_items[0][price_data][unit_amount]', String(opts.amountCents)],
    ['line_items[0][price_data][product_data][name]', opts.productName],
    ['success_url', opts.successUrl],
    ['cancel_url', opts.cancelUrl],
    ['client_reference_id', opts.userId],
    ['metadata[user_id]', opts.userId],
    ['metadata[amount_cents]', String(opts.amountCents)],
    ['payment_intent_data[metadata][user_id]', opts.userId],
  ];
  if (opts.email) form.push(['customer_email', opts.email]);
  return stripe<CheckoutSession>('POST', 'checkout/sessions', form);
}

export function getCheckout(id: string): Promise<CheckoutSession> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) throw new HttpError(400, 'bad_request', 'Bad checkout id');
  return stripe<CheckoutSession>('GET', `checkout/sessions/${id}`);
}

/** The Checkout session that created a payment (for refunds and disputes, which only name the payment). */
export async function sessionForPaymentIntent(paymentIntent: string): Promise<CheckoutSession | null> {
  if (!/^pi_[A-Za-z0-9_]+$/.test(paymentIntent)) return null;
  const out = await stripe<{ data: CheckoutSession[] }>('GET', `checkout/sessions?payment_intent=${paymentIntent}&limit=1`);
  return out.data?.[0] ?? null;
}

/** Checks the Stripe-Signature header ("t=...,v1=...") against the raw body. */
export function verifyWebhook(rawBody: string, header: string | undefined, secret: string, toleranceS = 300, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find((p) => p[0] === 't')?.[1];
  const sigs = parts.filter((p) => p[0] === 'v1').map((p) => p[1] || '');
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > toleranceS) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
