// Lists the website's English UI strings that have no translation yet in web/js/i18n/<lang>.json,
// and (with --translate) fills them in with Claude. Run: node tools/i18n-missing.mjs [--translate]
// Needs ANTHROPIC_API_KEY (read from server/.env) for --translate.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = ['web/js/app.js', 'web/js/landing.js'].map((f) => fs.readFileSync(path.join(root, f), 'utf8'));
const dir = path.join(root, 'web/js/i18n');

// Text nodes inside HTML string literals: >Some text< ; attributes; toast('...') messages.
const found = new Set();
const add = (s) => {
  s = s.replace(/\\'/g, "'").replace(/&amp;/g, '&');
  if (!/[A-Za-z]{2}/.test(s)) return;
  if (/[{}=;]|function|\bvar\b|\(\)|esc\(|ico\(|\bdata-|class=|href=|https?:|' \+|\+ '/.test(s)) return;
  const t = s.trim();
  if (t.length < 2 || t.length > 300) return;
  found.add(t);
};
for (const src of files) {
  for (const m of src.matchAll(/>([^<>'"]{2,300})</g)) add(m[1]);
  for (const m of src.matchAll(/(?:placeholder|aria-label|title)="([^"]{2,200})"/g)) add(m[1]);
  for (const m of src.matchAll(/toast\('((?:[^'\\]|\\.){3,300})'/g)) add(m[1]);
  // Text right after a closing tag or icon inside a string: ...</span>Some words' or ') + 'Some words</b>
  for (const m of src.matchAll(/'([A-Z][^'<>{}]{2,200}?)(?:<\/|')/g)) add(m[1]);
}

for (const extra of ['Another number', 'Or type or say it…', 'Type or say it…', 'Other amount, from $', 'Add another place', 'Schedule a call', 'Call now instead']) found.add(extra);
const langs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const ref = JSON.parse(fs.readFileSync(path.join(dir, 'ru.json'), 'utf8'));
const missing = [...found].filter((s) => !(s in ref) && !Object.keys(ref).some((k) => k.trim() === s));
console.log(`${found.size} UI strings found, ${missing.length} missing in ru.json`);

if (!process.argv.includes('--translate')) {
  console.log(missing.join('\n'));
  process.exit(0);
}

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, 'server/.env'), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const key = process.env.ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY;
const model = process.env.CLAUDE_MODEL || env.CLAUDE_MODEL || 'claude-sonnet-5-5';
if (!key) throw new Error('ANTHROPIC_API_KEY is missing');

const NAMES = { ar: 'Arabic', az: 'Azerbaijani', be: 'Belarusian', bn: 'Bengali', de: 'German', es: 'Spanish', et: 'Estonian', fil: 'Filipino', fr: 'French', ha: 'Hausa', hi: 'Hindi', ig: 'Igbo', it: 'Italian', ja: 'Japanese', ka: 'Georgian', kk: 'Kazakh', ko: 'Korean', lt: 'Lithuanian', lv: 'Latvian', pl: 'Polish', pt: 'Portuguese', ru: 'Russian', tr: 'Turkish', uk: 'Ukrainian', ur: 'Urdu', uz: 'Uzbek', vi: 'Vietnamese', yo: 'Yoruba', zh: 'Chinese (Simplified)' };

async function translate(lang, list) {
  const body = {
    model, max_tokens: 16000,
    system: 'You translate the user interface of Dialess, an app where an AI makes phone calls for you. Translate each English UI string into ' + NAMES[lang] +
      '. Keep it short and natural, like real app text. Keep "Dialess", "$" amounts, phone numbers and placeholders like 123456 unchanged. Keep leading/trailing spaces. ' +
      'Answer with only a JSON object mapping each English string exactly as given to its translation.',
    messages: [{ role: 'user', content: JSON.stringify(list) }],
  };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(lang + ': ' + JSON.stringify(j).slice(0, 300));
  const text = j.content.map((c) => c.text || '').join('');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

for (const lang of langs) {
  const p = path.join(dir, lang + '.json');
  const cur = JSON.parse(fs.readFileSync(p, 'utf8'));
  const todo = missing.filter((s) => !(s in cur));
  if (!todo.length) continue;
  try {
    const out = await translate(lang, todo);
    let n = 0;
    for (const s of todo) if (typeof out[s] === 'string' && out[s].trim()) { cur[s] = out[s]; n++; }
    fs.writeFileSync(p, JSON.stringify(cur, null, 1) + '\n');
    console.log(`${lang}: +${n}`);
  } catch (e) {
    console.log(`${lang}: failed (${e.message})`);
  }
}
