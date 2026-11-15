# Dialess video — handoff (updated 14 Nov, ~18:30 Vilnius). Deadline 20:00, max 3:00.

## Current best cut
- `out/dialess_v4.mp4` (1080p, 2:57.1) — round 2, answers Timothee's 27 notes. `out/preview_v4_720p.mp4` is a small copy (<20 MB) for sharing.
- Older: `out/dialess_cut.mp4` (v2, no music), `out/dialess_final.mp4` (v3).

## How v4 is built — everything is in `work/build2.py`
- `cd work && python3 build2.py` renders all 23 segments (about 2 min) + audio + final. `python3 build2.py 7 12` re-renders only those segments then re-muxes. `python3 build2.py audio` redoes only the audio mix. `python3 build2.py list` prints the timeline and total length (keep under 180 s).
- Video: each segment is decoded by ffmpeg, every frame is drawn on in Python (PIL/numpy) by that segment's `d_*` function inside `build()`, then encoded. `seg.at(x)` converts a time in the source clip to segment time (word timings are in `work/wav/IMG_xxxx_w.json`).
- Speed of explainer clips: `S = 1.09`. Topic headings: `head=('01','The problem')` on a Seg.
- Demo: real app re-recorded in demo mode with a pizza order. Patched copy of the web app is `work/webcopy` (served with `cd work/webcopy && python3 -m http.server 8811`), capture script `work/pw/cap.js` (Playwright), screenshots in `work/shots`. `demo()` does the zoom-in camera moves, `ring()` the highlights.
- Voice: Apple voice isolation (`work/iso/iso`, Swift, AUSoundIsolation) + EQ + levelling, cached in `work/aud/*_voice.npy` (delete to redo). Cold-open clips also mix in room sound (`amb=`), so the keyboard typing stays.
- Music: Kevin MacLeod, CC BY 4.0 (credit is on the end card; also put it in the video description): "Sneaky Snitch" in the cold open, "Wallpaper" from the "Dialess!" moment. Levels per segment are in `audio()` (dict `lvl`, in dB). Files in `work/mus`.
- ffmpeg here has no drawtext; all text is drawn with PIL.

## Status (18:30)
- All 23 segments of v4 were checked on contact sheets after the final pass; no overlaps or missing graphics found.
- Transcript of the final audio is complete (including "Maybe there is something in the fridge"). Segment loudness is even (about -16 LUFS each).
- Nobody has LISTENED to it: voice tone and music level are Timothee's call. Music levels: dict `lvl` and keys `k1`/`k2` in `audio()`.
- ElevenLabs voice change / TTS: NOT done, needs Timothee's explicit OK in the thread.

- 18:36: added a full-screen roadmap scene inside the why-me segment (`roadmap()` in build2.py: Telegram/WhatsApp chat mock + 4 other items, shown over "I'm planning to improve this app..."). Total now 2:56.8, S = 1.10.

- 18:45: mentor-slide pass (Roman Lobas, "The 3-Minute Pitch"): burned-in captions for all speech (`CAPS` dict + `captions()` in build2.py), cold open tightened so the app is on screen at 0:30 (`d_what` now shows the real app), outro carries the competition/anchor line + call to action, tech cards reframed as "it really works". Total 2:53.8. Backup of the pre-mentor script: work/build2_before_mentor.py.

- 18:50: per Timothee, clips used before 2:02 now blend 50% original (lightly denoised) voice with the isolated voice (`BLEND`, `KEEP_ISO` in build2.py; delete work/aud/*_voice.npy to recompute) and music is 3 dB lower there. He said everything after 2:02 is good.

## Prompt for the next AI
"Continue the Dialess hackathon video in ~/Desktop/dialess-video. Read out/HANDOFF.md first. The edit is code: work/build2.py. Watch out/dialess_v4.mp4 via contact sheets, compare against Timothee's 27 notes in the thread, fix what is off in the d_* scene functions, re-render with python3 build2.py, keep it under 3:00, and send him out/preview_v4_720p.mp4 plus the path to the 1080p file."
