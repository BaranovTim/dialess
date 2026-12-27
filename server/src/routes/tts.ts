// POST /tts: one line of a call, spoken by an ElevenLabs voice, for the website's demo call.
// The browser's own speech voices sound robotic, so the demo reads its lines with two real voices
// (the AI and the business). Anyone can call this, so it is kept small: short lines only, a limit
// per IP, a daily character budget, and a cache so the same demo line costs once.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { HttpError, bad, type Router } from '../http.ts';
import { log } from '../log.ts';
import { limit } from '../core/ratelimit.ts';

const MAX_CHARS = 400;
const CACHE_MAX = 400; // lines; an mp3 line is ~20-60 kB
const cache = new Map<string, Buffer>();
let day = '';
let spentToday = 0;

function remember(key: string, mp3: Buffer) {
  cache.set(key, mp3);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}

export function registerTtsRoutes(router: Router) {
  router.post('/tts', async (req) => {
    const text = String(req.body?.text || '').replace(/\s+/g, ' ').trim();
    const who = req.body?.who === 'business' ? 'business' : 'ai';
    if (!text) throw bad('Nothing to say');
    if (text.length > MAX_CHARS) throw bad('That line is too long');
    if (!config.elevenlabs.apiKey) throw new HttpError(503, 'no_voice', 'No voice on this server');

    const voice = config.elevenlabs.readerVoices[who];
    const model = config.elevenlabs.readerModel;
    const key = crypto.createHash('sha256').update(`${voice}|${model}|${text}`).digest('hex');
    const headers = { 'cache-control': 'public, max-age=86400' };
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit); // most recently used last
      return { data: hit, type: 'audio/mpeg', headers };
    }

    limit(`tts-ip:${req.ip}`, 60, 3600_000, 'Too many lines read aloud. Try again in an hour.');
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { day = today; spentToday = 0; }
    if (spentToday + text.length > config.elevenlabs.readerDailyChars) {
      throw new HttpError(503, 'no_voice', 'The voice is resting for today');
    }
    spentToday += text.length;

    const res = await fetch(
      `${config.elevenlabs.apiBase}/v1/text-to-speech/${voice}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': config.elevenlabs.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({
          text,
          model_id: model,
          voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    ).catch((e) => {
      log.warn('TTS request failed:', e?.message || e);
      return null;
    });
    if (!res || !res.ok) {
      spentToday -= text.length;
      if (res) log.warn(`TTS ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
      throw new HttpError(502, 'no_voice', 'The voice could not be made');
    }
    const mp3 = Buffer.from(await res.arrayBuffer());
    remember(key, mp3);
    return { data: mp3, type: 'audio/mpeg', headers };
  });
}
