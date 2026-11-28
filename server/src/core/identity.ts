// ID check at sign-up (Stripe Identity).
//
// New accounts (profiles.id_check_required, true only for accounts created after this feature)
// scan a passport, ID card or driving licence, plus a live selfie, before their first call.
// When Stripe says "verified", the name on the document becomes the profile's display_name and
// profiles.name_verified is set; a database trigger then refuses any change to that name from the app.
// The AI already introduces the user by display_name, so calls use the verified name.
//
// GDPR: ID images and document data stay with Stripe (our processor). We keep only the first and
// last name, the status and a keyed hash of the document number (so one ID verifies one account).
// Deleting the account asks Stripe to redact the session.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { forbidden, HttpError } from '../http.ts';
import { log } from '../log.ts';
import {
  cancelVerificationSession,
  createVerificationSession,
  documentFingerprint,
  getVerificationSession,
  redactVerificationSession,
  stripeEnabled,
  type VerificationSession,
} from '../providers/stripe.ts';
import { limit } from './ratelimit.ts';

export type IdentityStatus = 'none' | 'requires_input' | 'processing' | 'verified' | 'canceled' | 'duplicate';

export type IdentityCheck = {
  user_id: string;
  stripe_session_id: string | null;
  status: IdentityStatus;
  first_name: string | null;
  last_name: string | null;
  document_hash: string | null;
  last_error: string | null;
  verified_at: string | null;
  updated_at: string;
};

type ProfileBits = { id: string; display_name: string | null; id_check_required?: boolean | null; name_verified?: boolean | null };

export const identityEnabled = () => config.identity.enabled && stripeEnabled();

async function profileBits(userId: string): Promise<ProfileBits | null> {
  return db.one<ProfileBits>('profiles', { id: eq(userId), select: 'id,display_name,id_check_required,name_verified' });
}

async function checkRow(userId: string): Promise<IdentityCheck | null> {
  // The table may not exist yet on a database that hasn't run identity.sql: treat that as "no check".
  return db.one<IdentityCheck>('identity_checks', { user_id: eq(userId) }).catch(() => null);
}

/** True when this account must verify an ID before it can call. */
export function needsId(p: ProfileBits | null): boolean {
  return identityEnabled() && !!p && p.id_check_required === true && p.name_verified !== true;
}

/** Refuses to draft or dial a call for an account that still has to verify its ID. */
export async function requireIdentity(userId: string): Promise<void> {
  if (!identityEnabled()) return;
  const p = await profileBits(userId).catch(() => null);
  if (needsId(p)) {
    throw forbidden('Verify your ID once before your first call. It takes about a minute.', 'id_required');
  }
}

/**
 * For the free welcome credit: 'wait' while this account still has to verify its ID, otherwise
 * a keyed hash that is the same for every account of the same person (the document, or else the
 * verified name), or null when the account has no ID check (older accounts, or ID checks off).
 */
export async function welcomeIdentityKey(userId: string): Promise<'wait' | string | null> {
  if (!identityEnabled()) return null;
  const p = await profileBits(userId).catch(() => null);
  if (needsId(p)) return 'wait';
  if (p?.name_verified !== true) return null;
  const row = await checkRow(userId);
  const name = [row?.first_name, row?.last_name].filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  const basis = row?.document_hash ? `doc:${row.document_hash}` : name ? `name:${name}` : '';
  if (!basis) return null;
  const key = config.toolSecret || config.supabase.serviceKey || 'dialess';
  return crypto.createHmac('sha256', key).update(`welcome:${basis}`).digest('hex');
}

/** Names on documents often come in capitals (passport MRZ). "JONAS PETRAITIS" → "Jonas Petraitis". */
export function tidyName(s: string | null | undefined): string {
  const v = String(s || '').replace(/\s+/g, ' ').trim();
  if (!v) return '';
  if (v !== v.toUpperCase()) return v;
  return v.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
}

function docHash(fingerprint: string): string {
  const key = config.toolSecret || config.supabase.serviceKey || 'dialess';
  return crypto.createHmac('sha256', key).update(`idcheck:${fingerprint}`).digest('hex');
}

/** What the app shows: does this account need the check, and where is it. */
export async function identitySummary(userId: string) {
  const [p, row] = await Promise.all([profileBits(userId), checkRow(userId)]);
  const verified = p?.name_verified === true;
  return {
    enabled: identityEnabled(),
    required: needsId(p),
    verified,
    status: (verified ? 'verified' : row?.status || 'none') as IdentityStatus,
    name: verified ? p?.display_name || null : null,
    error: !verified ? row?.last_error || null : null,
  };
}

/** Starts a Stripe Identity session and returns the hosted page's URL. */
export async function startIdentity(userId: string, returnUrl: string): Promise<{ url: string; id: string }> {
  if (!identityEnabled()) throw new HttpError(503, 'id_off', 'ID checks are not switched on.');
  const p = await profileBits(userId);
  if (p?.name_verified) throw new HttpError(409, 'already_verified', 'Your ID is already verified.');
  limit(`idcheck:${userId}`, 6, 24 * 3600_000, 'Too many ID checks today. Try again tomorrow.');

  // A session that is still waiting for the user is reused; an older unfinished one is cancelled.
  const row = await checkRow(userId);
  if (row?.stripe_session_id && row.status !== 'verified') {
    const old = await getVerificationSession(row.stripe_session_id).catch(() => null);
    if (old?.status === 'processing') throw new HttpError(409, 'id_processing', 'Your ID is being checked. This usually takes a minute or two.');
    if (old?.status === 'requires_input' && old.url && !old.last_error) return { url: old.url, id: old.id };
    if (old?.status === 'requires_input') await cancelVerificationSession(old.id).catch(() => {});
  }

  const s = await createVerificationSession({ userId, returnUrl, selfie: config.identity.requireSelfie });
  if (!s.url) throw new HttpError(502, 'stripe_error', 'Stripe did not return a verification link.');
  await db.upsert('identity_checks', {
    user_id: userId,
    stripe_session_id: s.id,
    status: 'requires_input',
    last_error: null,
    updated_at: new Date().toISOString(),
  }, 'user_id');
  return { url: s.url, id: s.id };
}

const ERRORS: Record<string, string> = {
  consent_declined: 'You did not agree to the ID check.',
  under_supported_age: 'Dialess is only for adults.',
  document_expired: 'That document has expired. Try another one.',
  document_unverified_other: 'The document could not be checked. Try again in good light, or use another document.',
  document_type_not_supported: 'That kind of document is not accepted. Use a passport, ID card or driving licence.',
  selfie_face_mismatch: 'The selfie did not match the photo on the document. Try again.',
  selfie_document_missing_photo: 'The document has no photo. Use one with a photo.',
  selfie_unverified_other: 'The selfie could not be checked. Try again in good light.',
  selfie_manipulated: 'The selfie could not be checked. Try again.',
  device_not_supported: 'This device cannot take the photos. Try on your phone.',
};

/** Applies what Stripe says about a session. Safe to call many times (return page, webhook, refresh). */
export async function applySession(s: VerificationSession): Promise<IdentityStatus> {
  const userId = s.metadata?.user_id || s.client_reference_id || '';
  if (!userId) return 'none';
  const row = await checkRow(userId);
  // Only the user's latest session counts.
  if (row?.stripe_session_id && row.stripe_session_id !== s.id) return row.status;
  const now = new Date().toISOString();

  if (s.status !== 'verified') {
    const status: IdentityStatus = s.status;
    const err = s.last_error?.code ? ERRORS[s.last_error.code] || s.last_error.reason || 'The ID check did not go through. Try again.' : null;
    await db.upsert('identity_checks', { user_id: userId, stripe_session_id: s.id, status, last_error: err, updated_at: now }, 'user_id');
    return status;
  }

  // The name comes from verified_outputs (the session must be fetched with expand[]=verified_outputs).
  const full = s.verified_outputs ? s : await getVerificationSession(s.id);
  const first = tidyName(full.verified_outputs?.first_name);
  const last = tidyName(full.verified_outputs?.last_name);
  if (!first && !last) {
    log.warn(`ID check ${s.id} verified without a name`);
    await db.upsert('identity_checks', { user_id: userId, stripe_session_id: s.id, status: 'requires_input', last_error: 'The name on the document could not be read. Try again.', updated_at: now }, 'user_id');
    return 'requires_input';
  }

  // One document, one account (only when the restricted key is set).
  let hash: string | null = null;
  if (full.last_verification_report && config.identity.sensitiveKey) {
    const fp = await documentFingerprint(full.last_verification_report, config.identity.sensitiveKey).catch(() => null);
    if (fp) hash = docHash(fp);
    else log.warn('ID check: could not read the document number (check STRIPE_IDENTITY_KEY permissions)');
  }
  if (hash) {
    const other = await db.one<IdentityCheck>('identity_checks', { document_hash: eq(hash), user_id: `neq.${userId}` });
    if (other) {
      log.warn('ID check: a document already used by another account');
      await db.upsert('identity_checks', { user_id: userId, stripe_session_id: s.id, status: 'duplicate', last_error: 'This ID is already used by another Dialess account. Sign in to that account, or write to hello@dialess.live.', updated_at: now }, 'user_id');
      await redactVerificationSession(s.id).catch(() => {});
      return 'duplicate';
    }
  }

  await db.upsert('identity_checks', {
    user_id: userId,
    stripe_session_id: s.id,
    status: 'verified',
    first_name: first,
    last_name: last,
    document_hash: hash,
    last_error: null,
    verified_at: now,
    updated_at: now,
  }, 'user_id');
  // The service key may change the name; the trigger blocks the app from changing it afterwards.
  await db.update('profiles', { id: eq(userId) }, { display_name: [first, last].filter(Boolean).join(' '), name_verified: true });
  log.info('ID verified for an account');
  return 'verified';
}

/** Re-reads the user's latest session from Stripe (when they come back from the hosted page). */
export async function syncIdentity(userId: string) {
  const row = await checkRow(userId);
  if (row?.stripe_session_id && row.status !== 'verified' && identityEnabled()) {
    const s = await getVerificationSession(row.stripe_session_id);
    await applySession(s);
  }
  return identitySummary(userId);
}

/** Before the account is deleted: ask Stripe to delete the ID images and data. */
export async function redactIdentity(userId: string): Promise<void> {
  const row = await checkRow(userId);
  if (!row?.stripe_session_id || !stripeEnabled()) return;
  if (row.status === 'requires_input') await cancelVerificationSession(row.stripe_session_id).catch(() => {});
  await redactVerificationSession(row.stripe_session_id).catch((e) => log.warn('ID redact failed', e?.message || e));
}
