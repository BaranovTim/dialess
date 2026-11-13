// calls.status moves only forward. Each transition is a conditional UPDATE, so two webhooks
// arriving at once can never move a call backwards or dial it twice.
import { db, eq, inList } from '../db.ts';
import type { Call, CallStatus } from '../types.ts';
import { chargeForCall } from './billing.ts';

const FROM: Record<CallStatus, CallStatus[]> = {
  draft: [],
  blocked: ['draft'],
  confirmed: ['draft'],
  ringing: ['confirmed'],
  in_call: ['confirmed', 'ringing', 'waiting_for_user'],
  waiting_for_user: ['in_call'],
  ended: ['confirmed', 'ringing', 'in_call', 'waiting_for_user'],
  finished: ['ended'],
};

export function canMove(from: CallStatus, to: CallStatus): boolean {
  return FROM[to].includes(from);
}

/** Moves the call to `to` if its current status allows it. Returns the updated row, or null. */
export async function moveTo(callId: string, to: CallStatus, patch: Partial<Call> = {}): Promise<Call | null> {
  const rows = await db.update<Call>('calls', { id: eq(callId), status: inList(FROM[to]) }, { ...patch, status: to });
  const row = rows[0] ?? null;
  // A call is charged once, when it reaches 'finished' (only one update can win that move).
  if (row && to === 'finished') await chargeForCall(row);
  return row;
}

export const LIVE: CallStatus[] = ['confirmed', 'ringing', 'in_call', 'waiting_for_user'];
export const isLive = (s: CallStatus) => LIVE.includes(s);
