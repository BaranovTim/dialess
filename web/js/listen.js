// Live call audio on the website: the ringing tone while the phone rings, then both sides of the call
// (the business and Dialess) as they speak. The server passes on Twilio's 8 kHz mu-law frames; nothing is recorded.
// app.js calls DialessListen.update(call, api, events) on every poll of an open call, and update(null) when it closes.
//
// MODE 'translate' (default): instead of the raw call audio (two languages talking over each other), each new line
// of the transcript is read aloud in the user's language, the business and Dialess in two different voices
// (real ElevenLabs voices from the server in the demo, the browser's own speech on real calls).
// MODE 'raw': the original audio of both sides.
(function () {
  'use strict';

  var MUTE_KEY = 'dialess-listen-muted';
  var MODE = 'translate';
  var ULAW = new Float32Array(256);
  (function () {
    for (var i = 0; i < 256; i++) {
      var u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
      var s = (((man << 3) + 0x84) << exp) - 0x84;
      ULAW[i] = (sign ? -s : s) / 32768;
    }
  })();

  var ctx = null, out = null, ringSrc = null, ringBuf = null;
  var ws = null, wsCall = null, retry = null, tries = 0;
  var callId = null, wantRing = false, wantAudio = false, paused = false;
  var next = [0, 0]; // when the next frame of each side starts (AudioContext time)
  var muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* private mode */ }
  var listeners = [];

  function context() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 1;
      out.connect(ctx.destination);
      ctx.onstatechange = changed;
    }
    return ctx;
  }

  /** Call from a click or tap: browsers only start sound after the user did something on the page. */
  function unlock() {
    var c = context();
    if (c && c.state === 'suspended') c.resume().then(changed, function () {});
    if (synth && !unlock.spoke) { unlock.spoke = true; try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) { /* ignore */ } }
  }
  document.addEventListener('pointerdown', function () { if (callId) unlock(); }, true);
  document.addEventListener('keydown', function () { if (callId) unlock(); }, true);

  // European ringback (Lithuania): 425 Hz, 1 s on, 4 s off.
  function ringBuffer() {
    if (ringBuf) return ringBuf;
    var rate = ctx.sampleRate, n = Math.round(rate * 5), on = rate * 1, fade = rate * 0.02;
    ringBuf = ctx.createBuffer(1, n, rate);
    var d = ringBuf.getChannelData(0);
    for (var i = 0; i < on; i++) {
      var env = Math.min(1, i / fade, (on - i) / fade);
      d[i] = 0.22 * env * Math.sin(2 * Math.PI * 425 * i / rate);
    }
    return ringBuf;
  }
  function setRing(on) {
    if (on && !ringSrc && context()) {
      ringSrc = ctx.createBufferSource();
      ringSrc.buffer = ringBuffer();
      ringSrc.loop = true;
      ringSrc.connect(out);
      ringSrc.start(ctx.currentTime + 0.05);
    } else if (!on && ringSrc) {
      try { ringSrc.stop(); } catch (e) { /* not started */ }
      ringSrc.disconnect(); ringSrc = null;
    }
  }

  function play(track, b64) {
    if (!ctx || ctx.state !== 'running' || paused) return;
    var bin = atob(b64), n = bin.length;
    if (!n) return;
    var buf = ctx.createBuffer(1, n, 8000), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = ULAW[bin.charCodeAt(i)];
    var now = ctx.currentTime;
    if (next[track] < now + 0.02) next[track] = now + 0.12; // (re)start with a small cushion against network jitter
    else if (next[track] > now + 1) return; // more than a second behind: skip until it catches up
    var src = ctx.createBufferSource();
    src.buffer = buf; src.connect(out); src.start(next[track]);
    next[track] += n / 8000;
  }

  function wsUrl(api, id) {
    var base = (api && api.serverUrl ? api.serverUrl() : '') || location.origin;
    return base.replace(/^http/, 'ws') + '/calls/' + encodeURIComponent(id) + '/listen';
  }
  function connect(api) {
    if (ws || !wantAudio || !api || typeof api.accessToken !== 'function') return;
    var id = callId;
    clearTimeout(retry); retry = null;
    api.accessToken().then(function (token) {
      if (callId !== id || !wantAudio || ws) return;
      var s;
      try { s = new WebSocket(wsUrl(api, id)); } catch (e) { return; }
      ws = s; wsCall = id;
      s.onopen = function () { s.send(JSON.stringify({ token: token })); };
      s.onmessage = function (m) {
        if (typeof m.data !== 'string') return;
        var c = m.data.charAt(0);
        if (c === '0' || c === '1') { tries = 0; play(+c, m.data.slice(1)); }
      };
      s.onclose = function (e) {
        if (ws !== s) return;
        ws = null; wsCall = null;
        // 4403 not yours, 4410 call over: don't try again. Otherwise a network blip: reconnect.
        if (wantAudio && callId === id && e.code !== 4403 && e.code !== 4410 && tries < 20) {
          tries++;
          retry = setTimeout(function () { connect(api); }, Math.min(8000, 600 * tries));
        }
      };
    }, function () { /* signed out */ });
  }
  function disconnect() {
    clearTimeout(retry); retry = null; tries = 0;
    if (ws) { var s = ws; ws = null; wsCall = null; try { s.close(); } catch (e) { /* closed */ } }
    next = [0, 0];
  }

  function changed() { listeners.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }

  // ---------------------------------------------------------------- read the translated lines aloud
  // The demo reads its lines with two real voices from the server (POST /tts, ElevenLabs), played in
  // order through the same AudioContext as the ringing. Real calls, and the demo when the server has no
  // voice, use the browser's own speech, with the most natural voice it has and no pitch tricks.
  var synth = window.speechSynthesis || null;
  var spoken = {}, spokenCall = null, done = {};
  var cloud = false, cloudOk = true, gen = 0, chain = null, current = null;

  function rank(v) {
    var n = String(v.name || '');
    var r = 0;
    if (/natural|neural|premium|enhanced|online|wavenet|studio/i.test(n)) r += 4;
    if (/google|microsoft|siri|samantha|ava|zoe|evan|allison|serena|daniel|karen|moira|tessa/i.test(n)) r += 2;
    if (/compact|espeak|albert|bad news|bells|boing|bubbles|cellos|jester|organ|trinoids|whisper|zarvox|wobble|superstar|junior|ralph|fred|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i.test(n)) r -= 6;
    if (v.localService === false) r += 1;
    return r;
  }
  function pickVoices(lang) {
    var all = synth ? synth.getVoices() : [];
    var mine = all.filter(function (v) { return String(v.lang || '').toLowerCase().indexOf(lang) === 0; })
      .sort(function (a, b) { return rank(b) - rank(a); });
    return [mine[0] || null, mine[1] || mine[0] || null];
  }
  function sayBrowser(text, lang, who, id) {
    if (!synth || muted || !text) { if (id) done[id] = 1; return; }
    var u = new SpeechSynthesisUtterance(text);
    var vs = pickVoices(lang), v = vs[who === 'ai' ? 1 : 0];
    if (v) u.voice = v;
    u.lang = (v && v.lang) || lang;
    u.rate = 1;
    if (vs[0] === vs[1]) u.pitch = who === 'ai' ? 1.06 : 0.94; // one voice only: a small difference, not a cartoon
    u.onend = u.onerror = function () { if (id) done[id] = 1; };
    synth.speak(u);
  }

  function fetchLine(text, who) {
    return fetch(location.origin + '/tts', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: text, who: who })
    }).then(function (r) {
      if (!r.ok) throw new Error('tts ' + r.status);
      return r.arrayBuffer();
    }).then(function (b) {
      var c = context();
      if (!c) throw new Error('no audio');
      return new Promise(function (ok, no) { c.decodeAudioData(b, ok, no); });
    });
  }
  function playBuffer(buf, g) {
    return new Promise(function (resolve) {
      if (g !== gen || muted || !ctx || ctx.state !== 'running') return resolve();
      var src = ctx.createBufferSource();
      src.buffer = buf; src.connect(out);
      current = src;
      src.onended = function () { if (current === src) current = null; resolve(); };
      src.start(ctx.currentTime + 0.05);
    });
  }
  function sayCloud(text, lang, who, id) {
    var g = gen, audio = fetchLine(text, who);
    chain = (chain || Promise.resolve()).then(function () {
      return audio.then(function (buf) { return playBuffer(buf, g); }, function () {
        cloudOk = false; // no voice on this server: the rest of the call uses the browser's
        if (g === gen) sayBrowser(text, lang, who);
      });
    }).then(function () { if (id) done[id] = 1; });
  }
  function say(text, lang, who, id) {
    if (muted || !text) { if (id) done[id] = 1; return; }
    if (cloud && cloudOk) sayCloud(text, lang, who, id);
    else sayBrowser(text, lang, who, id);
  }
  function speakNew(call, events) {
    if (!events) return;
    var first = spokenCall !== call.id;
    if (first) { spoken = {}; spokenCall = call.id; }
    var lang = String(call.user_language || 'en').slice(0, 2).toLowerCase();
    events.forEach(function (e) {
      if (e.kind !== 'turn' || (e.speaker !== 'business' && e.speaker !== 'ai') || spoken[e.id]) return;
      if (e.text_user_lang == null) return; // still translating: read it once the translation is there
      spoken[e.id] = 1;
      if (!first) say(e.text_user_lang, lang, e.speaker, e.id); // lines from before the screen opened are not read
      else done[e.id] = 1;
    });
  }
  function stopSpeech() {
    gen++; chain = null;
    if (current) { try { current.stop(); } catch (e) { /* ended */ } current = null; }
    if (synth) try { synth.cancel(); } catch (e) { /* ignore */ }
  }
  /** The demo waits for a line to be heard before the next one. Resolves true once it was read, false when nothing is read aloud. */
  function heard(id, maxMs) {
    var t0 = Date.now();
    return new Promise(function (resolve) {
      (function check() {
        var silent = !callId || muted || paused || (ctx && ctx.state !== 'running' && !(synth && synth.speaking));
        var waited = Date.now() - t0;
        if (done[id] && spoken[id]) return resolve(true);
        if (silent || waited > (maxMs || 30000) || (!spoken[id] && waited > 4000)) return resolve(false);
        setTimeout(check, 120);
      })();
    });
  }

  /** The state of the call decides what plays. `call` null = no call screen open. */
  function update(call, api, events) {
    var live = call && (call.status === 'confirmed' || call.status === 'ringing' || call.status === 'in_call' || call.status === 'waiting_for_user');
    var id = live ? call.id : null;
    // The last line can finish after the call ends; leaving the screen or opening another call stops it.
    if (id !== callId) { disconnect(); setRing(false); if (!call || (id && callId)) stopSpeech(); callId = id; }
    if (!id) { wantRing = wantAudio = false; spokenCall = null; changed(); return; }
    // While the user speaks themselves (take over), the voice library plays the call: stay quiet.
    paused = call.speaking === 'user';
    wantRing = (call.status === 'confirmed' || call.status === 'ringing') && !paused;
    wantAudio = MODE === 'raw' && !(api && api.simulate);
    cloud = !!(api && api.mode === 'demo');
    if (MODE === 'translate' && cloud) context();
    if (MODE === 'translate' && !paused) speakNew(call, events);
    if (wantRing || wantAudio) context();
    setRing(wantRing);
    if (wantAudio) connect(api); else disconnect();
    changed();
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
    if (out) out.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
    if (muted) stopSpeech();
    if (!muted) unlock();
    changed();
  }

  window.DialessListen = {
    update: update,
    unlock: unlock,
    heard: heard,
    toggle: function () { if (ctx && ctx.state === 'suspended') { unlock(); if (muted) setMuted(false); return; } setMuted(!muted); },
    muted: function () { return muted; },
    /** true when sound can't start yet: the browser waits for a tap on the page. */
    blocked: function () { return !!(ctx && ctx.state === 'suspended'); },
    onChange: function (f) { listeners.push(f); }
  };
})();
