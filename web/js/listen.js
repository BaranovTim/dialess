// Live call audio on the website: the ringing tone while the phone rings, then both sides of the call
// (the business and Dialess) as they speak. The server passes on Twilio's 8 kHz mu-law frames; nothing is recorded.
// app.js calls DialessListen.update(call, api) on every poll of an open call, and update(null) when it closes.
(function () {
  'use strict';

  var MUTE_KEY = 'dialess-listen-muted';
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

  /** The state of the call decides what plays. `call` null = no call screen open. */
  function update(call, api) {
    var live = call && (call.status === 'confirmed' || call.status === 'ringing' || call.status === 'in_call' || call.status === 'waiting_for_user');
    var id = live ? call.id : null;
    if (id !== callId) { disconnect(); setRing(false); callId = id; }
    if (!id) { wantRing = wantAudio = false; changed(); return; }
    // While the user speaks themselves (take over), the voice library plays the call: stay quiet.
    paused = call.speaking === 'user';
    wantRing = (call.status === 'confirmed' || call.status === 'ringing') && !paused;
    wantAudio = !(api && api.simulate);
    if (wantRing || wantAudio) context();
    setRing(wantRing);
    if (wantAudio) connect(api); else disconnect();
    changed();
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
    if (out) out.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
    if (!muted) unlock();
    changed();
  }

  window.DialessListen = {
    update: update,
    unlock: unlock,
    toggle: function () { if (ctx && ctx.state === 'suspended') { unlock(); if (muted) setMuted(false); return; } setMuted(!muted); },
    muted: function () { return muted; },
    /** true when sound can't start yet: the browser waits for a tap on the page. */
    blocked: function () { return !!(ctx && ctx.state === 'suspended'); },
    onChange: function (f) { listeners.push(f); }
  };
})();
