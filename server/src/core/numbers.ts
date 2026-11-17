// Phone number rules. Pure functions, unit tested.

/** Normalizes common Lithuanian and international formats to E.164 (+37061234567). Returns null if it can't. */
export function toE164(input: string, defaultCountry = '+370'): string | null {
  if (!input) return null;
  // Pasted numbers come in many shapes: "+370 (612) 34-567", "tel:+370…", "+44 (0)20 …", with
  // non-breaking spaces, typographic dashes or the invisible direction marks iOS adds when copying
  // from Contacts. Keep the digits and a leading +; anything that is not a separator means it's not a number.
  let s = input.normalize('NFKC').trim().replace(/^tel:/i, '');
  s = s.replace(/^((?:\+|00)\d{1,3})[^\d+]*\(\s*[08]\s*\)/, '$1'); // trunk "(0)" after the country code
  if (/[\p{L}]/u.test(s.replace(/\b(?:ext|dob)\.?\s*\d+$/i, ''))) return null;
  s = s.replace(/\b(?:ext|dob)\.?\s*\d+$/i, '');
  const plus = /^[^\d]*\+/.test(s);
  s = (plus ? '+' : '') + s.replace(/\D/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!/^\+?\d+$/.test(s)) return null;

  if (s.startsWith('+')) return /^\+\d{6,15}$/.test(s) ? s : null;

  // Lithuanian national formats: "8 612 34567" (old trunk prefix) or "612 34567" / "5 212 3456"
  if (defaultCountry === '+370') {
    if (s.startsWith('370') && s.length === 11) return '+' + s;
    if (s.startsWith('8') && s.length === 9) return '+370' + s.slice(1);
    if (s.startsWith('0') && s.length === 9) return '+370' + s.slice(1);
    if (s.length === 8) return '+370' + s;
  }
  // Short codes (112, 101...) stay as they are so the blocklist can catch them.
  if (s.length <= 6) return s;
  // An international number typed without the "+" (e.g. "16085551234", "4930123456"): add it.
  if (s.length >= 10 && s.length <= 15 && !s.startsWith('0')) return '+' + s;
  return null;
}

export type NumberCheck = { ok: true; e164: string } | { ok: false; code: string; reason: string };

const EMERGENCY = ['112', '101', '102', '103', '110', '911', '999', '116000', '116111', '116117', '116123'];

/** Rules for the number we are about to call (the business), not the caller ID. */
export function checkCallee(
  raw: string,
  opts: { allowedCountryCodes: string[]; allowlist: string[] },
): NumberCheck {
  const digitsOnly = (raw || '').replace(/\D/g, '');
  if (EMERGENCY.includes(digitsOnly) || EMERGENCY.some((e) => digitsOnly === '370' + e)) {
    return { ok: false, code: 'emergency', reason: 'Emergency numbers are never called by the AI. For 112, call yourself.' };
  }
  const e164 = toE164(raw);
  if (!e164 || !e164.startsWith('+')) {
    return { ok: false, code: 'invalid_number', reason: 'That does not look like a full phone number.' };
  }
  const national = e164.slice(1);
  if (national.length < 8) {
    return { ok: false, code: 'short_number', reason: 'Short numbers are not called. Use the full number.' };
  }
  if (!opts.allowedCountryCodes.some((cc) => e164.startsWith(cc))) {
    return { ok: false, code: 'country_not_allowed', reason: `Only numbers starting with ${opts.allowedCountryCodes.join(', ')} can be called for now.` };
  }
  if (e164.startsWith('+370')) {
    const rest = e164.slice(4);
    if (rest.length !== 8) return { ok: false, code: 'invalid_number', reason: 'Lithuanian numbers have 8 digits after +370.' };
    // 90x premium-rate and 70x/80x special service lines
    if (/^(90|70|80)/.test(rest)) {
      return { ok: false, code: 'premium_number', reason: 'Premium-rate and service numbers are not called.' };
    }
  }
  // Moldovan premium-rate lines (90x)
  if (/^\+37390/.test(e164)) {
    return { ok: false, code: 'premium_number', reason: 'Premium-rate and service numbers are not called.' };
  }
  // North American premium-rate lines (900, 976)
  if (/^\+1(900|976)/.test(e164)) {
    return { ok: false, code: 'premium_number', reason: 'Premium-rate and service numbers are not called.' };
  }
  if (opts.allowlist.length && !opts.allowlist.includes(e164)) {
    return {
      ok: false,
      code: 'not_on_allowlist',
      reason: 'During the event the AI only calls numbers of people who agreed to it.',
    };
  }
  return { ok: true, e164 };
}

/** Pretty Lithuanian format for display: +370 612 34 567 / +370 5 212 3456 */
export function prettyLt(e164: string): string {
  if (!e164.startsWith('+370') || e164.length !== 12) return e164;
  const r = e164.slice(4);
  if (r.startsWith('6')) return `+370 ${r.slice(0, 3)} ${r.slice(3, 5)} ${r.slice(5)}`;
  if (r.startsWith('5')) return `+370 5 ${r.slice(1, 4)} ${r.slice(4)}`;
  return `+370 ${r.slice(0, 2)} ${r.slice(2, 5)} ${r.slice(5)}`;
}

// Time zone of the business, from its number's country code (main zone for countries with several),
// so "Add to calendar" puts an agreed 15:00 at 15:00 where the business is.
const TZ_BY_PREFIX: [string, string][] = [
  ['+370', 'Europe/Vilnius'], ['+371', 'Europe/Riga'], ['+372', 'Europe/Tallinn'], ['+48', 'Europe/Warsaw'], ['+49', 'Europe/Berlin'],
  ['+44', 'Europe/London'], ['+353', 'Europe/Dublin'], ['+33', 'Europe/Paris'], ['+34', 'Europe/Madrid'], ['+39', 'Europe/Rome'],
  ['+31', 'Europe/Amsterdam'], ['+32', 'Europe/Brussels'], ['+41', 'Europe/Zurich'], ['+43', 'Europe/Vienna'], ['+45', 'Europe/Copenhagen'],
  ['+46', 'Europe/Stockholm'], ['+47', 'Europe/Oslo'], ['+358', 'Europe/Helsinki'], ['+351', 'Europe/Lisbon'], ['+30', 'Europe/Athens'],
  ['+420', 'Europe/Prague'], ['+421', 'Europe/Bratislava'], ['+36', 'Europe/Budapest'], ['+40', 'Europe/Bucharest'], ['+359', 'Europe/Sofia'],
  ['+380', 'Europe/Kyiv'], ['+375', 'Europe/Minsk'], ['+373', 'Europe/Chisinau'], ['+7', 'Europe/Moscow'], ['+90', 'Europe/Istanbul'], ['+972', 'Asia/Jerusalem'],
  ['+971', 'Asia/Dubai'], ['+91', 'Asia/Kolkata'], ['+86', 'Asia/Shanghai'], ['+81', 'Asia/Tokyo'], ['+82', 'Asia/Seoul'],
  ['+84', 'Asia/Ho_Chi_Minh'], ['+61', 'Australia/Sydney'], ['+64', 'Pacific/Auckland'], ['+1', 'America/New_York'], ['+52', 'America/Mexico_City'],
  ['+55', 'America/Sao_Paulo'], ['+54', 'America/Argentina/Buenos_Aires'],
];
export function timeZoneForNumber(e164: string | null | undefined, fallback = 'Europe/Vilnius'): string {
  if (!e164) return fallback;
  let best: [string, string] | null = null;
  for (const p of TZ_BY_PREFIX) if (e164.startsWith(p[0]) && (!best || p[0].length > best[0].length)) best = p;
  return best ? best[1] : fallback;
}
