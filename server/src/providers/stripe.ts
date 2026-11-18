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

// ---------------------------------------------------------------- Stripe Identity (ID check at sign-up)

export type VerificationSession = {
  id: string;
  url: string | null; // the hosted flow; only while status is requires_input
  status: 'requires_input' | 'processing' | 'verified' | 'canceled';
  client_reference_id?: string | null;
  metadata: Record<string, string>;
  last_error: { code: string | null; reason: string | null } | null;
  last_verification_report: string | null;
  verified_outputs?: { first_name: string | null; last_name: string | null } | null;
};

export function createVerificationSession(opts: { userId: string; returnUrl: string; selfie: boolean }): Promise<VerificationSession> {
  const form: [string, string][] = [
    ['type', 'document'],
    ['client_reference_id', opts.userId],
    ['metadata[user_id]', opts.userId],
    ['return_url', opts.returnUrl],
    ['options[document][allowed_types][]', 'passport'],
    ['options[document][allowed_types][]', 'id_card'],
    ['options[document][allowed_types][]', 'driving_license'],
    ['options[document][require_live_capture]', 'true'],
  ];
  if (opts.selfie) form.push(['options[document][require_matching_selfie]', 'true']);
  return stripe<VerificationSession>('POST', 'identity/verification_sessions', form);
}

/** Reads a session back, with the verified first and last name. */
export function getVerificationSession(id: string): Promise<VerificationSession> {
  if (!/^vs_[A-Za-z0-9_]+$/.test(id)) throw new HttpError(400, 'bad_request', 'Bad verification id');
  return stripe<VerificationSession>('GET', `identity/verification_sessions/${id}?expand[]=verified_outputs`);
}

/**
 * The document's type, issuing country and number, for the one-document-one-account check.
 * Sensitive: needs a restricted key with Identity sensitive read. Returns null when that is not set up.
 */
export async function documentFingerprint(reportId: string, key: string): Promise<string | null> {
  if (!key || !/^vr_[A-Za-z0-9_]+$/.test(reportId)) return null;
  const res = await fetch(`${config.stripe.apiBase}/v1/identity/verification_reports/${reportId}?expand[]=document.number`, {
    headers: { authorization: `Bearer ${key}` },
  });
  if (!res.ok) return null;
  const j: any = await res.json().catch(() => ({}));
  const d = j?.document;
  if (!d?.number) return null;
  return `${d.type || ''}|${d.issuing_country || ''}|${String(d.number).replace(/[^0-9A-Za-z]/g, '').toUpperCase()}`;
}

/** Asks Stripe to delete the ID images and data of a session (when the user deletes the account). */
export function redactVerificationSession(id: string): Promise<unknown> {
  if (!/^vs_[A-Za-z0-9_]+$/.test(id)) return Promise.resolve(null);
  return stripe('POST', `identity/verification_sessions/${id}/redact`, []);
}

/** Cancels a session that was never finished, so its link stops working. */
export function cancelVerificationSession(id: string): Promise<unknown> {
  if (!/^vs_[A-Za-z0-9_]+$/.test(id)) return Promise.resolve(null);
  return stripe('POST', `identity/verification_sessions/${id}/cancel`, []);
}
