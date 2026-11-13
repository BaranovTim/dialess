// Masks card numbers and Lithuanian personal codes before anything is saved. Pure, unit tested.

function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const CARD_RE = /\b(?:\d[ -]?){12,18}\d\b/g;
// Lithuanian personal code (asmens kodas): 11 digits, first digit 1-6 (century + sex)
const PERSONAL_CODE_RE = /\b[1-6]\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{4}\b/g;
const IBAN_RE = /\bLT\d{2}(?:\s?\d{4}){4}\b/gi;

export type MaskResult = { text: string; found: ('card' | 'personal_code' | 'iban')[] };

export function maskSensitive(input: string): MaskResult {
  const found = new Set<'card' | 'personal_code' | 'iban'>();
  let text = input.replace(CARD_RE, (m) => {
    const d = m.replace(/\D/g, '');
    if (d.length >= 13 && d.length <= 19 && luhn(d)) {
      found.add('card');
      return `${d.slice(0, 4)} •••• •••• ${d.slice(-4)}`;
    }
    return m;
  });
  text = text.replace(IBAN_RE, (m) => {
    found.add('iban');
    return `LT•• •••• •••• •••• ${m.replace(/\s/g, '').slice(-4)}`;
  });
  text = text.replace(PERSONAL_CODE_RE, () => {
    found.add('personal_code');
    return '•••••••••••';
  });
  return { text, found: [...found] };
}

/** Recursively masks every string inside a JSON value. */
export function maskDeep<T>(value: T): T {
  if (typeof value === 'string') return maskSensitive(value).text as unknown as T;
  if (Array.isArray(value)) return value.map((v) => maskDeep(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = maskDeep(v);
    return out as T;
  }
  return value;
}
