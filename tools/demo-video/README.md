# Re-recording the demo video

The site video is recorded from the real web app in demo mode (nothing is dialled), with captions.

1. Serve the `web/` folder plus `stage.html` and `logo-white.svg` from this folder on one port, e.g.
   copy both into `web/`, then `cd web && python3 -m http.server 8811`.
2. `npm i playwright` (or use a global one), then:
   `node record.js landscape out-l` and `node record.js portrait out-p` (needs ffmpeg).
3. Copy `out-l/dialess-demo-landscape.{mp4,jpg}` and `out-p/dialess-demo-portrait.{mp4,jpg}` to `web/media/`
   and bump `V` in `web/js/landing.js` so browsers fetch the new file.

Captions live in `stage.html` (CAPS); the click-by-click script lives in `record.js`.
The film follows the chat design (Dec 2026): sign-up happens off camera, then request → plan → live call →
one-tap answer → result message → a follow-up question answered like a normal chat.
Run with `NODE_PATH=<folder with playwright>/node_modules` if Playwright is installed globally.
