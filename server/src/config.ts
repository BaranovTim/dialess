// All settings come from environment variables (see .env.example).
// Node loads .env itself when started with --env-file-if-exists=.env (see package.json).

import path from 'node:path';

function str(name: string, fallback?: string): string {
  const v = process.env[name];
  if (v === undefined || v.trim() === '') {
    if (fallback !== undefined) return fallback;
    return '';
  }
  return v.trim();
}

export type CostRate = { prefix: string; foreignUsd: number; localUsd: number; label: string };

/** "+3706:0.592/0.355,+370:0.254/0.092" → rates. Bad entries are skipped. */
export function parseCostRates(raw: string): CostRate[] {
  const out: CostRate[] = [];
  for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^\+?(\d{1,8}):([\d.]+)(?:\/([\d.]+))?$/);
    if (!m) continue;
    const foreign = Number(m[2]);
    const local = m[3] !== undefined ? Number(m[3]) : foreign;
    if (!Number.isFinite(foreign) || !Number.isFinite(local) || foreign < 0 || local < 0) continue;
    out.push({ prefix: '+' + m[1], foreignUsd: foreign, localUsd: local, label: '+' + m[1] });
  }
  return out;
}

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v.trim() === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number, got "${v}"`);
  return n;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

function list(name: string): string[] {
  return str(name)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  port: num('PORT', 8080),
  // Public HTTPS base URL of this server, no trailing slash. Twilio and ElevenLabs call it.
  publicUrl: str('PUBLIC_URL').replace(/\/+$/, ''),
  // Origins allowed to call the API from a browser (the PWA and the website). "*" allows any.
  appOrigins: list('APP_ORIGINS').length ? list('APP_ORIGINS') : ['*'],

  // When true, Confirm plays a scripted dentist call through the same code paths
  // instead of dialling. Needs only Supabase (Claude optional). No phone minutes spent.
  simulateCalls: bool('SIMULATE_CALLS', false),
  // Only for local testing against a tunnel: skip Twilio/ElevenLabs signature checks.
  skipSignatureChecks: bool('SKIP_SIGNATURE_CHECKS', false),

  supabase: {
    url: str('SUPABASE_URL').replace(/\/+$/, ''),
    // Service role key (legacy JWT "eyJ...") or new secret key ("sb_secret_..."). Server only.
    serviceKey: str('SUPABASE_SERVICE_KEY'),
    // The public anon key. Sent to the website (it is safe to show) so it can sign users in.
    anonKey: str('SUPABASE_ANON_KEY'),
  },

  // Folder with the website (index.html). Served at / by this server. Empty folder = no website.
  webDir: path.resolve(str('WEB_DIR', path.join(import.meta.dirname, '..', '..', 'web'))),

  claude: {
    apiKey: str('ANTHROPIC_API_KEY'),
    fastModel: str('CLAUDE_FAST_MODEL', 'claude-sonnet-5-5'),
    smartModel: str('CLAUDE_SMART_MODEL', 'claude-opus-5-5'),
    // Answers questions in the chat and finds the place to call (web search). Timothee picked Sonnet 5.6 on 2026-12-28.
    chatModel: str('CLAUDE_CHAT_MODEL', 'claude-sonnet-5-6'),
    apiBase: str('ANTHROPIC_API_BASE', 'https://api.anthropic.com').replace(/\/+$/, ''),
  },

  twilio: {
    accountSid: str('TWILIO_ACCOUNT_SID'),
    authToken: str('TWILIO_AUTH_TOKEN'),
    // API key + TwiML App are only needed for "Take over by voice" (Twilio Voice SDK in the app).
    apiKeySid: str('TWILIO_API_KEY_SID'),
    apiKeySecret: str('TWILIO_API_KEY_SECRET'),
    twimlAppSid: str('TWILIO_TWIML_APP_SID'),
    // Real-time transcription of both sides of the call (live transcript).
    sttLanguage: str('TWILIO_STT_LANGUAGE', 'lt-LT'),
    sttEngine: str('TWILIO_STT_ENGINE', 'google'),
    sttModel: str('TWILIO_STT_MODEL'), // empty = Twilio's default for the language
    liveTranscript: bool('LIVE_TRANSCRIPT', true),
    // Live call audio for the user's screen (ringing, the business, the AI): a Media Stream fork, not recorded.
    liveAudio: bool('LIVE_AUDIO', true),
    apiBase: str('TWILIO_API_BASE', 'https://api.twilio.com').replace(/\/+$/, ''),
    // Local caller numbers, one or more per country (e.g. "+37052000000,+48221234567"). A call to a country
    // listed here shows that country's number; other calls show DIALESS_NUMBER (the US number).
    localNumbers: list('LOCAL_NUMBERS').map((p) => '+' + p.replace(/\D/g, '')).filter((p) => p.length > 6),
    // BYOC trunk (BY...) to another carrier, e.g. Telnyx, where the local numbers live. Calls shown from a
    // local number go out through it. Empty = the local numbers are on Twilio (or verified caller IDs).
    byocTrunkSid: str('TWILIO_BYOC_TRUNK_SID'),
  },

  elevenlabs: {
    apiKey: str('ELEVENLABS_API_KEY'),
    agentId: str('ELEVENLABS_AGENT_ID'),
    webhookSecret: str('ELEVENLABS_WEBHOOK_SECRET'),
    apiBase: str('ELEVENLABS_API_BASE', 'https://api.elevenlabs.io').replace(/\/+$/, ''),
    // The website reads the demo call aloud with these two voices (POST /tts). Premade voices, any language.
    readerVoices: {
      ai: str('READER_VOICE_AI', 'cgSgspJ2msm6clMCkdW9'), // Jessica: warm, conversational
      business: str('READER_VOICE_BUSINESS', 'cjVigY5qzO86Huf0OWal'), // Eric: smooth, conversational
    },
    readerModel: str('READER_TTS_MODEL', 'eleven_flash_v2_5'),
    // Characters a day that may go to ElevenLabs for the reader (lines already said once are cached and free).
    readerDailyChars: num('READER_DAILY_CHARS', 20_000),
  },

  // Secret used to sign per-call tool tokens. The agent sends the token back on every tool call.
  toolSecret: str('TOOL_SECRET'),

  limits: {
    maxCallSeconds: num('MAX_CALL_SECONDS', 240),
    maxCallsPerUserPerDay: num('MAX_CALLS_PER_DAY', 10),
    budgetUsd: num('BUDGET_USD', 80),
    costPerMinuteUsd: num('COST_PER_MINUTE_USD', 0.8), // all-in cost of a minute, worst case (for the monthly budget switch)
    askUserTimeoutS: num('ASK_USER_TIMEOUT_S', 20),
    resultWaitS: num('RESULT_WAIT_S', 20), // wait this long for ElevenLabs' post-call webhook
  },

  // Prepaid balance. Calls are charged per second from the user's balance; top-ups go through Stripe Checkout.
  billing: {
    enabled: bool('BILLING_ENABLED', true),
    currency: str('BILLING_CURRENCY', 'usd').toLowerCase(),
    // Any whole amount from this up can be added (the packs are just quick picks).
    minTopupCents: num('MIN_TOPUP_CENTS', 1000), // Stripe takes 2.9% + 30c: on $5 that is 9%, on $10 6%
    maxTopupCents: num('MAX_TOPUP_CENTS', 50000),
    // Prices follow what each call really costs (see core/pricing.ts): cost per minute times
    // PRICE_MARKUP, rounded up to 5 cents. PRICE_PER_MINUTE_CENTS is the lowest price a minute
    // (with PRICE_MARKUP=0 it is the one flat price for every call).
    pricePerMinuteCents: num('PRICE_PER_MINUTE_CENTS', 40),
    priceMarkup: num('PRICE_MARKUP', 1.4),
    // Voice agent + transcription + audio streams + Claude, per connected minute (USD).
    otherCostPerMinuteUsd: num('OTHER_COST_PER_MINUTE_USD', 0.17),
    // Twilio's per-minute rates by destination prefix: "+3706:0.592/0.355,+370:0.254/0.092"
    // (shown from a non-EEA number / from an EEA number). Empty = the built-in table.
    costRates: parseCostRates(str('COST_RATES')),
    // Calls are billed in steps of this many seconds, rounded up. 60 = per started minute,
    // like Twilio bills us; 1 = per second.
    stepSeconds: num('BILLING_STEP_SECONDS', 60),
    // Free credit every new account gets once, so people can try a call before paying.
    welcomeCreditCents: num('WELCOME_CREDIT_CENTS', 200),
    // A call only starts when the balance covers at least this much (default: one minute of that call).
    minStartCents: num('MIN_START_CENTS', 0),
    topupPacksCents: list('TOPUP_PACKS_CENTS').map(Number).filter((n) => Number.isInteger(n) && n >= 100).length
      ? list('TOPUP_PACKS_CENTS').map(Number).filter((n) => Number.isInteger(n) && n >= 100)
      : [1000, 2500, 5000],
    // Where Stripe sends the user after paying. Defaults to PUBLIC_URL (the website).
    returnUrl: str('BILLING_RETURN_URL').replace(/\/+$/, ''),
    // Accounts that are never charged (the owner's own phone numbers, confirmed by SMS), e.g. "+37060937647".
    // Daily call caps and the monthly budget still apply to them.
    unlimitedPhones: list('UNLIMITED_PHONES').map((p) => '+' + p.replace(/\D/g, '')).filter((p) => p.length > 6),
  },

  stripe: {
    secretKey: str('STRIPE_SECRET_KEY'), // sk_test_... for the demo
    webhookSecret: str('STRIPE_WEBHOOK_SECRET'), // whsec_... (optional: the app also checks the session on return)
    apiBase: str('STRIPE_API_BASE', 'https://api.stripe.com').replace(/\/+$/, ''),
  },

  // ID check at sign-up (Stripe Identity). New accounts scan a passport, ID card or driving licence
  // before their first call; the AI then uses the name on the document, which the user cannot change.
  // ID images stay with Stripe. We keep only the name, the status and a keyed hash of the document number.
  identity: {
    enabled: bool('ID_VERIFICATION', true), // also needs STRIPE_SECRET_KEY
    requireSelfie: bool('ID_REQUIRE_SELFIE', true), // a live selfie matched to the document photo
    // Optional restricted key (rk_...) with "Identity verification reports: sensitive read" access.
    // With it, one document can only verify one account. Without it, that check is skipped.
    sensitiveKey: str('STRIPE_IDENTITY_KEY'),
  },

  // Dialess for business: the AI receptionist that answers a business's incoming calls.
  reception: {
    enabled: bool('RECEPTION_ENABLED', true),
    // A second ElevenLabs agent ("Dialess receptionist"), created by `npm run setup:agent`.
    agentId: str('ELEVENLABS_RECEPTION_AGENT_ID'),
    toolIds: list('ELEVENLABS_RECEPTION_TOOL_IDS'),
    // Twilio numbers already on the account, kept for businesses (e.g. "+13395550100,+37052000000").
    // A new business gets the first free one. When the list runs out, BUY_COUNTRY buys a new number.
    numbers: list('RECEPTION_NUMBERS').map((p) => '+' + p.replace(/\D/g, '')).filter((p) => p.length > 6),
    // ISO country to buy new numbers in (e.g. "US", "GB", "LT"). Empty = never buy, only use the list above.
    buyCountry: str('RECEPTION_BUY_COUNTRY').toUpperCase(),
    buyType: str('RECEPTION_BUY_TYPE', 'Local'), // Local | Mobile | TollFree
    buyAddressSid: str('RECEPTION_BUY_ADDRESS_SID'), // some countries need an address (AD...)
    buyBundleSid: str('RECEPTION_BUY_BUNDLE_SID'), // and a regulatory bundle (BU...)
    // Price of AI receptionist time, per minute, charged from the balance (cents).
    pricePerMinuteCents: num('RECEPTION_PRICE_PER_MINUTE_CENTS', 25),
    // Transferred time is a second, outgoing leg to the staff phone: charged at the normal call price.
    // 0 (default) = the normal call price for the staff phone's number (core/pricing.ts), plus the AI price for the incoming leg.
    transferPricePerMinuteCents: num('RECEPTION_TRANSFER_PRICE_PER_MINUTE_CENTS', 0),
    // Monthly fee for the business's own number, charged from the balance every 30 days.
    monthlyCents: num('RECEPTION_MONTHLY_CENTS', 1500),
    maxCallSeconds: num('RECEPTION_MAX_CALL_SECONDS', 600),
    // How long the staff phone rings before the AI comes back and offers to take a message.
    transferRingS: num('RECEPTION_TRANSFER_RING_S', 25),
  },

  // Who may open the private stats page (/admin). Phone numbers must be confirmed by SMS.
  // When both lists are empty, the UNLIMITED_PHONES accounts (the owner) are the admins.
  admin: {
    phones: list('ADMIN_PHONES').map((p) => '+' + p.replace(/\D/g, '')).filter((p) => p.length > 6),
    emails: list('ADMIN_EMAILS').map((e) => e.toLowerCase()),
  },

  // If set, calls may only go to these numbers (E.164, comma separated). Use it at the event.
  callAllowlist: list('CALL_ALLOWLIST'),
  // Only numbers in these country codes may be called.
  allowedCountryCodes: list('ALLOWED_COUNTRY_CODES').length ? list('ALLOWED_COUNTRY_CODES') : ['+370'],

  timezone: str('TIMEZONE', 'Europe/Vilnius'),
};

export type Config = typeof config;

// Fail fast on missing settings. Simulation mode needs far fewer keys.
export function checkConfig(): string[] {
  const missing: string[] = [];
  const need = (ok: boolean, name: string) => {
    if (!ok) missing.push(name);
  };
  need(!!config.supabase.url, 'SUPABASE_URL');
  need(!!config.supabase.serviceKey, 'SUPABASE_SERVICE_KEY');
  need(!!config.toolSecret || config.simulateCalls, 'TOOL_SECRET');
  if (!config.simulateCalls) {
    need(!!config.publicUrl, 'PUBLIC_URL');
    need(!!config.claude.apiKey, 'ANTHROPIC_API_KEY');
    need(!!config.twilio.accountSid, 'TWILIO_ACCOUNT_SID');
    need(!!config.twilio.authToken, 'TWILIO_AUTH_TOKEN');
    need(!!config.elevenlabs.apiKey, 'ELEVENLABS_API_KEY');
    need(!!config.elevenlabs.agentId, 'ELEVENLABS_AGENT_ID');
  }
  return missing;
}
