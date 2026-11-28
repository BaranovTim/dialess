# Dialess server

The backend for Dialess: you type what you need, and an AI makes the phone call in Lithuanian.

```
app ──HTTPS──▶ Dialess server ──▶ Claude      (call card before, result after)
 ▲                 │   ▲  ──────▶ Twilio      (calls from your own number, live transcript)
 │                 │   └─tools── ElevenLabs   (the voice on the call)
 └── Realtime ── Supabase  (users, calls, transcript)
```

* **Plain Node 22, zero runtime dependencies.** Node runs the TypeScript directly, and every provider is called with `fetch`. There is nothing to install to run it and no build step.
* **The safety rules are in code, not only in prompts.** See [Safety](#safety-promises-and-where-they-are-enforced).
* **Simulation mode** plays the dentist call from the screens through the same code paths, so you can build the whole app without spending phone minutes.

---

## 0. The website

The server also serves the website from `../web` at `/`, so one deploy gives you both. Open `http://localhost:8080/` after `npm start`.

* With `SUPABASE_ANON_KEY` set, the website signs people in and uses this server.
* Without it (or opened as a file, or with `?demo=1`), the website runs a **demo mode**: a scripted dentist call that plays entirely in the browser.
* The website reads its data by polling Supabase about once a second during a call. It does not use Supabase Realtime, so it needs no extra library.

## 1. Run it in 5 minutes (simulation, Supabase only)

1. Create a Supabase project. In the **SQL editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
2. Under **Authentication → Providers**, enable Email. For the weekend, turn off "Confirm email".
3. Copy `.env.example` to `.env` and fill in `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY` and `TOOL_SECRET` (`openssl rand -hex 32`).
4. Run:
   ```bash
   npm run simulate          # server on :8080, nothing is dialled
   npm run try -- "Move my dentist visit on Wednesday to Friday afternoon. No extra fees." +37052123456
   ```
   The terminal client signs in, verifies your number (simulated), shows the call card, and asks you to confirm. It then prints the live transcript and asks you the clinic's question (answer `2`, "Treatment"). At the end it prints the result: **Friday 20 Nov, 15:15**.

Without `ANTHROPIC_API_KEY`, the call card falls back to the demo card. With it, Claude writes the real card.

## 2. Live calls (plan step 1: "prove the call")

You need Node ≥ 22.18 locally, or deploy to Railway or Render. Twilio and ElevenLabs must be able to reach `PUBLIC_URL`.

1. **Deploy.** On Railway: New project → Deploy from GitHub → keep the **repo root** as the root, so the website in `web/` is deployed too. The start command is `npm start` (the root `package.json` starts the server). Add the variables from `.env.example` and copy the public URL into `PUBLIC_URL`.
   Run one instance only, because questions waiting for your answer are held in memory.
   *Local alternative:* `cloudflared tunnel --url http://localhost:8080` (or ngrok), and put that URL in `PUBLIC_URL`.
2. **Twilio:** set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. Your own number is verified from the app (screen 02) or by `npm run try`. Twilio calls it and you type the code on the keypad.
   Check **Voice → Settings → Geo permissions**: Lithuania must be enabled for outbound calls.
3. **ElevenLabs:** set `ELEVENLABS_API_KEY`, then run
   ```bash
   npm run setup:agent
   ```
   This creates the three tools and the agent (Lithuanian, fixed first sentence, μ-law 8 kHz, audio not stored). Copy the printed `ELEVENLABS_AGENT_ID` and `ELEVENLABS_TOOL_IDS` into `.env`. Run it again whenever you change the prompt. Then, in the dashboard:
   * Pick the voice or the **Eleven Realtime** model, and test Lithuanian in the web widget first. The widget uses no phone minutes, but the tools won't have a `call_id` there, so expect tool errors.
   * **Settings → Webhooks:** add `PUBLIC_URL/el/post-call` with HMAC auth, and copy the secret into `ELEVENLABS_WEBHOOK_SECRET`. Select it as the agent's post-call webhook (transcript only, no audio).
4. **First call:** set `CALL_ALLOWLIST` to your second phone and run `npm run try -- "<request>" <second phone>`.
5. **Take over by voice (Saturday):** create a Twilio API key and a **TwiML App** whose Voice URL is `PUBLIC_URL/twilio/client` (POST). Then fill in `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `TWILIO_TWIML_APP_SID`.

Tests: `npm test` runs 17 unit tests, plus 2 end-to-end tests that run the real server against fake Supabase, Twilio, ElevenLabs and Claude, with real signatures. For type checking: `npm i && npm run typecheck`.

---

## 3. API for the app

Every request needs `Authorization: Bearer <supabase session.access_token>`. Errors look like `{ "error": "<code>", "message": "<show this to the user>" }`.

| Screen | Method and path | Body | Returns |
|---|---|---|---|
| 02 | `POST /caller-ids` | `{ phone }` | `{ caller_id, validation_code }`. Show the code; Twilio is calling the user now |
| 02 | `GET /caller-ids/:id` | | `{ caller_id }`. Poll every 2 s until `status: "verified"` |
| 03→04/05 | `POST /calls/draft` | `{ request_text, to, business_name? }` | `{ call, blocked:false, caller_id, to_pretty, missing_info }` or `{ call, blocked:true, category, reason, alternatives }` |
| 04 | `PATCH /calls/:id` | any of `{ goal, business_name, to, share_fields, limits, caller_id_id }` | `{ call }` |
| 04→06 | `POST /calls/:id/confirm` | | `{ call }`. **The only path that dials** |
| 08 | `POST /calls/:id/answer` | `{ answer }` | `{ delivered }` |
| 07 | `POST /calls/:id/hint` | `{ text }` | `{ event }` |
| 09 | `POST /calls/:id/takeover` | `{ mode: "direct" }` | `{ token, connect_params }`, then `new Device(token).connect({ params: connect_params })` |
| 09 | `POST /calls/:id/handback` | | `{ ok }` |
| 06–09 | `POST /calls/:id/end` | | `{ ok }` |
| 11/12 | `POST /calls/:id/callback` | `{ offer_id }` or `{ choice }` | `{ call }`. A new call, already confirmed |
| 15 | `DELETE /history` | | `{ deleted }` |
| Balance | `GET /billing` | | `{ balance_cents, can_call, minutes_left, price_per_minute_cents, packs_cents, payments, test_mode, ledger[] }` |
| Top-up | `POST /billing/checkout` | `{ amount_cents, return_to? }` | `{ id, url }` (open `url`: Stripe Checkout) |
| Top-up done | `POST /billing/checkout/:id/sync` | | `{ paid, added, billing }` |
| Stripe | `POST /stripe/webhook` | Stripe event, signed | `{ received }` |

**Read directly from Supabase** (row-level security limits every user to their own rows):
`profiles` (settings, screens 01 and 15), `calls` (history, screen 14), `results` (screens 10–13), `call_offers` (screen 11), and `call_events` (the live transcript).

```js
supabase.channel('call-' + id)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'call_events', filter: `call_id=eq.${id}` }, onEvent)
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${id}` }, onCall)
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'results', filter: `call_id=eq.${id}` }, onResult)
  .subscribe()
```

A transcript line is **inserted** first with `text_original` (Lithuanian). It is **updated** about a second later when `text_user_lang` (the translation) arrives, so the app should handle both INSERT and UPDATE. Order lines by `seq`.

| `call_events.kind` | What the app shows |
|---|---|
| `turn` (speaker `ai` / `business` / `user`) | A chat bubble: the translation, with the Lithuanian original underneath |
| `system` | A grey centred line ("Call started 14:02 · audio is not recorded"). `meta.type = limit_check` lines show each limits check |
| `shield` | A green line: "Asked for an ID number. Not shared." |
| `question` | The screen 08 card. `meta.options`; `meta.status` is `waiting`, `answered` or `expired` |
| `answer`, `hint` | The user's own bubbles |
| `takeover` | "You took over" or "The AI is back" |

| `calls.status` | Screen |
|---|---|
| `draft` | 04 call card |
| `blocked` | 05 |
| `confirmed`, `ringing` | 06 calling |
| `in_call` | 07 live (`speaking: "user"` means 09) |
| `waiting_for_user` | 08 |
| `ended` | "Writing the result…" |
| `finished` + `outcome` | `done`→10, `needs_ok`→11, `unsure`→12, `failed`→13 |

## 3b. Balance and top-ups

Calls are prepaid. Each account gets `WELCOME_CREDIT_CENTS` once (default €2). A call is charged when it finishes,
per second of connected time at `PRICE_PER_MINUTE_CENTS` (default €0.50/min); unanswered calls are free.
Confirm returns **402 `insufficient_balance`** when the balance is below one minute, and each call's Twilio time limit
is capped to what the balance covers. Every change is a `balance_ledger` row with a unique `ref`, so nothing is counted twice.

To switch on top-ups (Stripe test mode, no real money):
1. Run `supabase/billing.sql` in the Supabase SQL editor (already in `schema.sql` for new databases).
2. Stripe Dashboard → test mode → Developers → API keys → copy the secret key into `STRIPE_SECRET_KEY` (`sk_test_…`).
3. Optional: Developers → Webhooks → add `https://<server>/stripe/webhook` with event `checkout.session.completed`,
   put its signing secret in `STRIPE_WEBHOOK_SECRET`. Without it, payments are still counted when the user comes back
   to the app or website (the server asks Stripe about the user's open top-ups).

Test card: `4242 4242 4242 4242`, any future date, any CVC.

## 3c. Private stats page

`https://<server>/admin` (also `/stats`) shows users, calls, minutes, success rate, revenue and costs for 7 days to all time.
Sign in on the website first with the owner account. Only accounts in `ADMIN_PHONES` (confirmed by SMS) or `ADMIN_EMAILS`
can read the numbers (`GET /admin/stats?days=7|30|90|365|0`); when both are empty, the `UNLIMITED_PHONES` accounts are the admins.
Phone numbers are partly hidden on the page. No SQL is needed: it reads the existing tables with the service key.

## 3d. Local caller numbers per country

Each call shows a local number for the country it calls, when you have one, and the US number otherwise.

- `LOCAL_NUMBERS`: comma-separated E.164 numbers, e.g. `+37060000000,+48221234567`. With several in one country, the one sharing the longest prefix with the destination wins (a mobile number for mobiles).
- `TWILIO_BYOC_TRUNK_SID`: the Twilio BYOC trunk (`BY...`) pointing at the carrier that owns those numbers (Telnyx). Calls from a local number go out through it, at Twilio's $0.004/min BYOC fee plus the carrier's rate.
- `DIALESS_NUMBER`: the default number for every other country.
- If a local number's call is refused before it rings, it is tried once more from `DIALESS_NUMBER`.

## 4. Safety promises and where they are enforced

| Promise | Enforced by |
|---|---|
| Nothing is dialled before Confirm | `confirmCall()` is the only code that creates a Twilio call. It needs `draft`→`confirmed`, an atomic conditional update, so a double tap can't dial twice |
| The AI says it is an AI first | A fixed `first_message` in the agent settings, not generated text |
| It only agrees inside your limits | `check_offer` is plain code (`core/limits.ts`). The prompt forbids agreeing without it, and the result step downgrades "done" to "unsure" if the agreed time was never checked, differs from the checked time, or was never read back |
| No payments, card or ID numbers, bank questions | Claude blocks these at the card step. Card numbers, IBANs and personal codes are masked before anything is saved or sent to Claude. The `log_safety` tool runs on the call, and results are masked again |
| No emergency numbers | Code blocks 112, 101–103 and other short numbers, numbers under 8 digits, and premium lines. Only +370 numbers can be called |
| Calls show your own number | Twilio Verified Caller ID. Confirm refuses a caller ID that isn't verified for this user |
| No audio stored | Twilio `Record=false`, the conference is set to `do-not-record`, and ElevenLabs `record_voice: false`. Only text rows are kept |
| Free credit | The welcome credit is given once per phone number confirmed by SMS, not per account |
| Number checks | "Verify my number" (a Twilio call) is limited to 3 per user, 3 per number and 5 per IP a day |
| Errors | `log.error` also posts to `ALERT_WEBHOOK_URL` when set |
| No surprise costs | `TimeLimit` of 240 s, at most 10 calls per user per day (counted from the balance ledger, so deleting history does not reset it), a monthly budget switch (`BUDGET_USD`), request rate limits, and a call allowlist |
| Webhooks are genuine | Twilio `X-Twilio-Signature`, the ElevenLabs HMAC on the post-call webhook, and a per-call HMAC token on every tool call |

## 5. Where this differs from the plan, and why

* **No Fastify.** npm couldn't be reached when this was built, so the server uses Node's own `http` with a small router (`src/http.ts`). It has the same routes and nothing to install.
* **Live transcript:** on calls connected with `register-call`, ElevenLabs talks to Twilio directly. The server gets the live lines from **Twilio Real-Time Transcription** of both sides (`lt-LT`), and each line is translated by Claude. If no live lines arrive, the ElevenLabs post-call transcript fills the transcript at the end. **Test the Lithuanian accuracy on the first call.** If it's poor, try `TWILIO_STT_MODEL=long` or `telephony`.
* **Take-over** doesn't run a permanent conference. When you tap *Take over*, the clinic's call moves into a conference that your phone joins through the Voice SDK. When you tap *Hand back*, a fresh agent session starts with a summary of the call so far. "AI interprets for me" returns 501 for now; show it as a preview in the video, as the plan says.
* **Additions:** a `call_offers` table (what screen 11 lists), `el_conversation_ids` (a call has a new agent session after a hand-back), `DELETE /history`, and a webhook for the caller ID status.

## 6. Still unverified (test on the first real call)

1. Lithuanian voice quality and Twilio's Lithuanian transcription accuracy.
2. Whether `register-call` accepts your verified mobile as `from_number`. If it doesn't, use your Twilio number as caller ID for the demo.
3. Whether the `built_in_tools` format is accepted by `setup:agent`. If not, the script prints what to turn on in the dashboard.
4. Twilio Voice SDK take-over from a mobile browser (PWA).
