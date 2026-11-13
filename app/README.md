# Dialess for iPhone and Android

The native Dialess app (Expo, React Native, TypeScript). It talks to the same Dialess server and Supabase as the website, and has a **demo mode** that plays the scripted calls on the phone without Twilio. Nothing is dialled in demo mode.

## Run it on your iPhone today (Expo Go, no Xcode, no App Store review)

1. Install **Expo Go** from the App Store on your iPhone.
2. On the Mac:
   ```bash
   cd app
   npm install
   npx expo start
   ```
3. Scan the QR code in the terminal with the iPhone Camera. The app opens in Expo Go.
   * The phone and the Mac must be on the same Wi-Fi. If that doesn't work (hotel or venue Wi-Fi), use `npx expo start --tunnel`.
4. Tap **Start the demo**.

The app opens in demo mode until you connect a server.

## What is in it

Welcome → language → verify your number (or use a local Lithuanian number) → home with the request box (type, or the mic) → clarifying questions → call card with editable limits, call language and "call later" → calling → live bilingual transcript with hints, the clinic's question with a countdown, "not now, call back later", take over, end → results (done, needs your OK with the options, waiting for your answer → call back, unsure, failed with the phrase card) → history → settings (ready answers, light/dark/system, languages, default limits, delete history, server). Up to 3 places at once: tap "Call up to 3 places at once" on the home screen (in demo it fills in the Valentine's Day restaurants).

## Real calls (live mode)

Settings → Connection → enter the server's public address (for example the Railway URL, or the `cloudflared` tunnel URL) and tap **Use**, then sign in. The app reads the Supabase URL and anon key from the server's `/app-config.json`, so no keys live in the app. You can also set it at start-up:

```bash
EXPO_PUBLIC_DIALESS_SERVER=https://your-server.example.com npx expo start
```

Live calls go through the server exactly like the website. While Twilio blocks calls to Lithuania (error 21216), use demo mode, or run the server with `npm run simulate`.

## For recording the video

* Settings → Connection → **How long the AI waits for your answer: 8 s** makes the "call back later" path quick to film.
* Settings → Appearance switches light and dark.
* The demo state lives in memory: reloading the app gives a fresh demo history.
* Keep the app in the foreground during a demo call: iOS pauses JavaScript timers in the background.

## Optional: a real build with its own icon and voice dictation

Expo Go can't load the speech-to-text module, so in Expo Go the mic button tells you to use the keyboard's own mic (which works fine). For the in-app mic, the Dialess icon and the name on the home screen, make a development build on your iPhone (needs Xcode and a free Apple ID):

```bash
cd app
npx expo run:ios --device
```

## Not in the native app (yet)

* **Take over by voice** needs the Twilio Voice SDK. In live mode the app says to use the website for that; in demo it is simulated.
* Push notifications when a business asks a question while the app is closed.

## Code

* `src/app/` screens (Expo Router): `index` (home), `welcome`, `setup`, `call/[id]`, `group/[id]`, `history`, `settings`.
* `src/screens/call/` the call phases: `Draft` (clarify + call card), `Blocked` (blocked + calling), `Live`, `Result`, `Transcript`.
* `src/lib/api.js` the data layer, ported from `web/js/api.js` (live server + Supabase REST, and the demo scripts). `api.d.ts` has its types.
* `src/ui/` design tokens (`theme.ts`), icons and the Dialess mark (`icons.tsx`), and shared components (`kit.tsx`).

```bash
npm run typecheck
```
