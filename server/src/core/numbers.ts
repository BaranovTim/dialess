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
// The US and Canada share +1 but span many zones, so those go by area code. Anything not listed is Eastern.
const NANP_TZ: [string, string][] = [
  ['America/Chicago',
    '205 251 256 334 659 938 479 501 870 316 620 785 913 270 364 225 318 337 504 985 218 320 507 612 651 763 952 228 601 662 769 ' +
    '314 417 573 636 660 816 975 308 402 531 701 405 539 572 580 918 605 615 629 731 901 931 210 214 254 281 325 346 361 409 430 432 469 ' +
    '512 682 713 726 737 806 817 830 832 903 936 940 945 956 972 979 217 224 309 312 331 447 464 618 630 708 730 773 779 815 847 872 ' +
    '262 274 414 534 608 715 920 319 515 563 641 712 448 850 219 204 431'],
  ['America/Regina', '306 639'],
  ['America/Denver', '303 719 720 970 983 208 986 406 505 575 385 435 801 307 915 368 403 587 780 825'],
  ['America/Phoenix', '480 520 602 623 928'],
  ['America/Los_Angeles',
    '209 213 279 310 323 341 350 408 415 424 442 510 530 559 562 619 626 628 650 657 661 669 707 714 747 760 805 818 820 831 840 858 ' +
    '909 916 925 949 951 702 725 775 458 503 541 971 206 253 360 425 509 564 236 250 604 672 778'],
  ['America/Anchorage', '907'], ['Pacific/Honolulu', '808'], ['America/Halifax', '506 782 902'], ['America/St_Johns', '709'],
];
const NANP = new Map(NANP_TZ.flatMap(([tz, codes]) => codes.split(' ').map((c): [string, string] => [c, tz])));

export function timeZoneForNumber(e164: string | null | undefined, fallback = 'Europe/Vilnius'): string {
  if (!e164) return fallback;
  if (/^\+1\d{10}$/.test(e164)) return NANP.get(e164.slice(2, 5)) ?? 'America/New_York';
  let best: [string, string] | null = null;
  for (const p of TZ_BY_PREFIX) if (e164.startsWith(p[0]) && (!best || p[0].length > best[0].length)) best = p;
  return best ? best[1] : fallback;
}


// ITU country calling codes (1 to 3 digits). +1 (North America) and +7 (Russia, Kazakhstan) are shared.
const CALLING_CODES = new Set(
  ('1 7 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98 ' +
    '211 212 213 216 218 220 221 222 223 224 225 226 227 228 229 230 231 232 233 234 235 236 237 238 239 240 241 242 243 244 245 246 248 249 ' +
    '250 251 252 253 254 255 256 257 258 260 261 262 263 264 265 266 267 268 269 290 291 297 298 299 ' +
    '350 351 352 353 354 355 356 357 358 359 370 371 372 373 374 375 376 377 378 380 381 382 383 385 386 387 389 ' +
    '420 421 423 500 501 502 503 504 505 506 507 508 509 590 591 592 593 594 595 596 597 598 599 ' +
    '670 672 673 674 675 676 677 678 679 680 681 682 683 685 686 687 688 689 690 691 692 ' +
    '850 852 853 855 856 880 886 960 961 962 963 964 965 966 967 968 970 971 972 973 974 975 976 977 992 993 994 995 996 998').split(' '),
);

/** The country calling code of an E.164 number, e.g. "+37061234567" → "370". Null if unknown. */
export function callingCode(e164: string): string | null {
  const d = (e164 || '').replace(/^\+/, '');
  if (!/^\d{6,15}$/.test(d)) return null;
  for (const len of [3, 2, 1]) if (CALLING_CODES.has(d.slice(0, len))) return d.slice(0, len);
  return null;
}

/**
 * The local caller number to use for a call to `to`: one from the same country, so the business sees a
 * local number (and international rates are avoided). With several in that country, the one sharing the
 * longest prefix wins (e.g. a mobile number for a mobile). Null when there is none for that country.
 */
export function pickLocalNumber(to: string, localNumbers: string[]): string | null {
  const cc = callingCode(to);
  if (!cc) return null;
  let best: string | null = null;
  let bestLen = -1;
  for (const n of localNumbers) {
    if (callingCode(n) !== cc) continue;
    let i = 0;
    while (i < n.length && i < to.length && n[i] === to[i]) i++;
    if (i > bestLen) { best = n; bestLen = i; }
  }
  return best;
}
