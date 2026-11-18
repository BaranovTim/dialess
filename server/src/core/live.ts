// In-memory state for calls in progress: questions waiting for the user's answer,
// and hints waiting to be handed to the agent. Run one server instance (Railway/Render default).
type Waiter = { questionEventId: string; resolve: (answer: string | null) => void; timer: NodeJS.Timeout };

const waiters = new Map<string, Waiter>(); // callId → waiter
const hints = new Map<string, string[]>(); // callId → hints not yet given to the agent

export function waitForAnswer(callId: string, questionEventId: string, timeoutS: number): Promise<string | null> {
  cancelWait(callId);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(callId);
      resolve(null);
    }, timeoutS * 1000);
    waiters.set(callId, { questionEventId, resolve, timer });
  });
}

/** Returns the question event id that was answered, or null if nothing was waiting. */
export function deliverAnswer(callId: string, answer: string): string | null {
  const w = waiters.get(callId);
  if (!w) return null;
  clearTimeout(w.timer);
  waiters.delete(callId);
  w.resolve(answer);
  return w.questionEventId;
}

export function cancelWait(callId: string) {
  const w = waiters.get(callId);
  if (w) {
    clearTimeout(w.timer);
    waiters.delete(callId);
    w.resolve(null);
  }
}

export function pendingQuestion(callId: string): string | null {
  return waiters.get(callId)?.questionEventId ?? null;
}

export function pushHint(callId: string, text: string) {
  const list = hints.get(callId) ?? [];
  list.push(text);
  hints.set(callId, list.slice(-5));
}

/** Hands all pending hints to the agent (once). */
export function takeHints(callId: string): string[] {
  const list = hints.get(callId) ?? [];
  hints.delete(callId);
  return list;
}

// Take over by phone: the call Dialess placed to the user's own phone (Twilio call SID), per call.
const userLegs = new Map<string, string>();
export function setUserLeg(callId: string, sid: string | null) {
  if (sid) userLegs.set(callId, sid);
  else userLegs.delete(callId);
}
export function userLeg(callId: string): string | null {
  return userLegs.get(callId) ?? null;
}

export function clearLive(callId: string) {
  userLegs.delete(callId);
  cancelWait(callId);
  hints.delete(callId);
}
