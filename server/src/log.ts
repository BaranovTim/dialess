// Plain console logging with a timestamp. Never log tokens, keys or full card numbers.
// Errors are also sent to ALERT_WEBHOOK_URL when it is set (a Slack or Discord incoming webhook,
// or anything that accepts a JSON POST), at most one alert per message per 10 minutes.
const ts = () => new Date().toISOString().slice(11, 23);

const sent = new Map<string, number>();
let sentThisHour: number[] = [];

function text(a: unknown[]): string {
  return a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack || ''}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 1800);
}

export function alert(...a: unknown[]) {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url || process.env.NODE_TEST_CONTEXT) return;
  const msg = text(a);
  const key = msg.slice(0, 120);
  const now = Date.now();
  if ((sent.get(key) || 0) > now - 10 * 60_000) return;
  sentThisHour = sentThisHour.filter((t) => t > now - 3600_000);
  if (sentThisHour.length >= 30) return;
  sent.set(key, now);
  sentThisHour.push(now);
  if (sent.size > 1000) sent.clear();
  const body = JSON.stringify({ text: `Dialess error: ${msg}`, content: `Dialess error: ${msg}`.slice(0, 1900) });
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body }).catch(() => {});
}

export const log = {
  info: (...a: unknown[]) => console.log(ts(), ...a),
  warn: (...a: unknown[]) => console.warn(ts(), 'WARN', ...a),
  error: (...a: unknown[]) => {
    console.error(ts(), 'ERROR', ...a);
    alert(...a);
  },
};
