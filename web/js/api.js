// Dialess data layer. Two backends with the same interface:
//   live: the Dialess server (calls) + Supabase (sign-in, reading your own rows)
//   demo: everything in the browser, a scripted dentist call. Nothing is dialled.
// The site picks "live" when app-config.json (served by the Dialess server) or
// window.DIALESS_CONFIG gives a Supabase URL and anon key; otherwise "demo".
(function () {
  'use strict';

  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  function ApiError(message, code, status) {
    var e = new Error(message);
    e.code = code || 'error';
    e.status = status || 0;
    return e;
  }

  // ------------------------------------------------------------------ live
  function liveBackend(cfg) {
    var SUPA = String(cfg.supabaseUrl).replace(/\/+$/, '');
    var ANON = cfg.supabaseAnonKey;
    var API = String(cfg.apiUrl || '').replace(/\/+$/, '');
    var session = store.get('dialess-session');

    function save(j) {
      if (!j || !j.access_token) return false;
      session = {
        access_token: j.access_token,
        refresh_token: j.refresh_token,
        expires_at: Date.now() + (j.expires_in || 3600) * 1000,
        user: { id: j.user && j.user.id, email: j.user && j.user.email }
      };
      store.set('dialess-session', session);
      return true;
    }
    function drop() { session = null; store.del('dialess-session'); }

    async function auth(path, body) {
      var r = await fetch(SUPA + '/auth/v1/' + path, {
        method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify(body)
      });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw ApiError(j.msg || j.error_description || j.message || 'That did not work. Check your email and password.', j.error_code || 'auth', r.status);
      return j;
    }

    async function token() {
      if (!session) throw ApiError('Sign in first', 'unauthorized', 401);
      if (session.expires_at - Date.now() < 60000) {
        try { save(await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token })); }
        catch (e) { drop(); throw ApiError('Your session expired. Sign in again.', 'unauthorized', 401); }
      }
      return session.access_token;
    }

    async function rest(path, opts) {
      var t = await token();
      var r = await fetch(SUPA + '/rest/v1/' + path, Object.assign({}, opts, {
        headers: Object.assign({ apikey: ANON, authorization: 'Bearer ' + t, 'content-type': 'application/json' }, opts && opts.headers)
      }));
      if (r.status === 401) { drop(); throw ApiError('Your session expired. Sign in again.', 'unauthorized', 401); }
      var text = await r.text();
      if (!r.ok) throw ApiError('Could not load your data. Try again.', 'db', r.status);
      return text ? JSON.parse(text) : [];
    }

    async function srv(method, path, body) {
      var t = await token();
      var r;
      try {
        r = await fetch(API + path, {
          method: method,
          headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body)
        });
      } catch (e) { throw ApiError('The Dialess server is not reachable. Check your connection.', 'network', 0); }
      var j = await r.json().catch(function () { return {}; });
      if (r.status === 401) { drop(); }
      if (!r.ok) throw ApiError(j.message || 'Something went wrong.', j.error, r.status);
      return j;
    }

    var uid = function () { return session && session.user.id; };

    return {
      mode: 'live',
      simulate: !!cfg.simulate,
      getSession: function () { return session; },
      signIn: async function (email, password) {
        save(await auth('token?grant_type=password', { email: email, password: password }));
      },
      signUp: async function (name, email, password) {
        var j = await auth('signup', { email: email, password: password, data: { display_name: name } });
        if (!save(j)) {
          try { save(await auth('token?grant_type=password', { email: email, password: password })); }
          catch (e) { throw ApiError('Account created. Confirm your email, then sign in.', 'confirm_email', 200); }
        }
        // The database trigger copies the name; this covers accounts made before it existed.
        await rest('profiles?id=eq.' + uid(), { method: 'PATCH', body: JSON.stringify({ display_name: name }) }).catch(function () {});
      },
      signOut: async function () {
        var t = session && session.access_token;
        drop();
        if (t) fetch(SUPA + '/auth/v1/logout', { method: 'POST', headers: { apikey: ANON, authorization: 'Bearer ' + t } }).catch(function () {});
      },
      getProfile: async function () {
        var rows = await rest('profiles?id=eq.' + uid() + '&select=*');
        return rows[0] || null;
      },
      updateProfile: async function (patch) {
        var rows = await rest('profiles?id=eq.' + uid(), { method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify(patch) });
        return rows[0] || null;
      },
      getCallerId: async function () {
        var rows = await rest('caller_ids?user_id=eq.' + uid() + '&status=eq.verified&order=verified_at.desc&limit=1&select=id,phone_e164,status');
        return rows[0] || null;
      },
      startVerify: async function (phone) {
        var j = await srv('POST', '/caller-ids', { phone: phone });
        return { id: j.caller_id.id, code: j.validation_code, verified: !!j.already_verified };
      },
      checkVerify: async function (id) {
        var j = await srv('GET', '/caller-ids/' + id);
        return j.caller_id.status;
      },
      draft: function (text, to, business) {
        return srv('POST', '/calls/draft', { request_text: text, to: to, business_name: business || undefined });
      },
      patchCall: async function (id, patch) { return (await srv('PATCH', '/calls/' + id, patch)).call; },
      confirm: function (id) { return srv('POST', '/calls/' + id + '/confirm'); },
      answer: function (id, text) { return srv('POST', '/calls/' + id + '/answer', { answer: text }); },
      hint: function (id, text) { return srv('POST', '/calls/' + id + '/hint', { text: text }); },
      takeover: function (id) { return srv('POST', '/calls/' + id + '/takeover', { mode: 'direct' }); },
      handback: function (id) { return srv('POST', '/calls/' + id + '/handback'); },
      end: function (id) { return srv('POST', '/calls/' + id + '/end'); },
      callback: async function (id, body) { return (await srv('POST', '/calls/' + id + '/callback', body)).call; },
      deleteHistory: function () { return srv('DELETE', '/history'); },
      load: async function (id) {
        var got = await Promise.all([
          rest('calls?id=eq.' + id + '&user_id=eq.' + uid() + '&select=*'),
          rest('call_events?call_id=eq.' + id + '&order=seq.asc&limit=500&select=*')
        ]);
        var call = got[0][0];
        if (!call) throw ApiError('Call not found', 'not_found', 404);
        var out = { call: call, events: got[1], result: null, offers: [] };
        if (call.status === 'finished' || call.status === 'blocked') {
          var more = await Promise.all([
            rest('results?call_id=eq.' + id + '&select=*'),
            rest('call_offers?call_id=eq.' + id + '&order=created_at.asc&select=*')
          ]);
          out.result = more[0][0] || null;
          out.offers = more[1];
        }
        return out;
      },
      listCalls: async function () {
        var got = await Promise.all([
          rest('calls?user_id=eq.' + uid() + '&select=id,business_name,to_e164,goal,request_text,status,outcome,created_at&order=created_at.desc&limit=60'),
          rest('results?user_id=eq.' + uid() + '&select=call_id,headline,status_line&limit=200')
        ]);
        var byId = {};
        got[1].forEach(function (r) { byId[r.call_id] = r; });
        return got[0].map(function (c) { return Object.assign({}, c, { headline: byId[c.id] ? byId[c.id].headline : null }); });
      }
    };
  }

  // ------------------------------------------------------------------ demo
  function demoBackend() {
    var session = store.get('dialess-demo-session');
    var profile = { id: 'demo', display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', theme: 'light', show_original: true, default_max_fee_eur: 0,
      fallback_answers: ['Any weekday after 15:00 also works', 'The booking is under my phone number'], caller_id_mode: 'own' };
    var callerId = null;
    var calls = {}, events = {}, results = {}, offers = {};
    var waiters = {}, stopped = {};
    var seq = 0, n = 0;
    // How long the AI waits for your answer before saying "I'll call you back". ?ask=8 shortens it for recording.
    var ASK_TIMEOUT_S = Math.max(5, Math.min(60, +((/[?&]ask=(\d+)/.exec(location.search) || [])[1]) || 30));
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var id = function () { n += 1; return 'demo-' + Date.now().toString(36) + '-' + n; };
    var iso = function (d) { return (d || new Date()).toISOString(); };
    var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
    var later = function (v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 120); }); };

    function day(offset) {
      var d = new Date(Date.now() + offset * 864e5);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    // The next Friday (or the Friday after, if today is Friday)
    function nextFriday() {
      var d = new Date();
      var add = (5 - d.getDay() + 7) % 7 || 7;
      return day(add);
    }

    function newCall(o) {
      var c = Object.assign({
        id: id(), user_id: 'demo', caller_id_id: 'demo-cid', parent_call_id: null, request_text: '', business_name: '', to_e164: '',
        goal: '', goal_lt: '', share_fields: [], limits: { time_windows: [], max_extra_fee_eur: 0, other_provider_ok: true, current_provider: null, must_keep: [] },
        agent_notes: {}, call_language: 'lt', user_language: profile.app_language, status: 'draft', outcome: null, blocked_reason: null, speaking: 'ai',
        confirmed_at: null, started_at: null, ended_at: null, duration_s: null, created_at: iso()
      }, o);
      calls[c.id] = c; events[c.id] = []; offers[c.id] = [];
      return c;
    }
    function ev(callId, e) {
      var c = calls[callId];
      seq += 1;
      var row = Object.assign({
        id: 'e' + seq, call_id: callId, seq: seq, at: iso(),
        t_offset_s: c.started_at ? Math.max(0, Math.round((Date.now() - new Date(c.started_at).getTime()) / 1000)) : null,
        kind: 'system', speaker: null, text_user_lang: null, text_original: null, meta: {}
      }, e);
      events[callId].push(row);
      return row;
    }
    function set(callId, patch) { Object.assign(calls[callId], patch); }
    function live(c) { return ['confirmed', 'ringing', 'in_call', 'waiting_for_user'].indexOf(c.status) >= 0; }

    function fmt(local) {
      var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local);
      if (!m) return local;
      var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + (+m[3]) + ' ' +
        ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ', ' + m[4];
    }
    function longDay(local) {
      return fmt(local).split(', ')[0].replace(/^Fri/, 'Friday').replace(/^Mon/, 'Monday').replace(/^Sat/, 'Saturday').replace(/^Sun/, 'Sunday')
        .replace(/^Tue/, 'Tuesday').replace(/^Wed/, 'Wednesday').replace(/^Thu/, 'Thursday');
    }
    function inLimits(c, startLocal) {
      var w = c.limits.time_windows || [];
      if (!w.length) return true;
      return w.some(function (x) { return startLocal >= x.from && startLocal <= x.to; });
    }
    function offer(callId, startLocal, provider, fee) {
      var c = calls[callId];
      var ok = inLimits(c, startLocal) && !(fee > (c.limits.max_extra_fee_eur || 0));
      var o = { id: id(), call_id: callId, start_at: startLocal, provider: provider, fee_eur: fee || null, verdict: ok ? 'allowed' : 'outside_limits',
        reasons: ok ? [] : ['Outside your limits.'], label: fmt(startLocal) + ' · ' + provider + (fee ? ' · +€' + fee + ' fee' : '') };
      offers[callId].push(o);
      ev(callId, { kind: 'system', text_user_lang: ok ? 'Checked ' + fmt(startLocal) + ' against your limits: OK' : 'Outside your limits: ' + fmt(startLocal), meta: { type: 'limit_check', verdict: o.verdict } });
      return ok;
    }
    function finish(callId, r) {
      var c = calls[callId];
      var ended = new Date();
      set(callId, { status: 'ended', ended_at: iso(ended), duration_s: c.started_at ? Math.round((ended - new Date(c.started_at)) / 1000) : 0 });
      delete waiters[callId];
      setTimeout(function () {
        results[callId] = Object.assign({
          call_id: callId, outcome: 'done', status_line: '', headline: '', details: {}, limit_checks: [], readback: { done: false },
          offers: offers[callId].map(function (o) { return { offer_id: o.id, label: o.label, start: o.start_at, provider: o.provider, fee_eur: o.fee_eur, within_limits: o.verdict === 'allowed' }; }),
          unsure_fields: [], failure: null, next_steps: [], hold_until: null
        }, r);
        set(callId, { status: 'finished', outcome: r.outcome });
        ev(callId, { kind: 'system', text_user_lang: 'Call ended · ' + r.status_line, meta: { type: 'ended', outcome: r.outcome } });
      }, 1400);
    }

    // The scripted dentist call from the phone screens.
    async function runCall(callId) {
      var c = calls[callId];
      var name = profile.display_name || 'the user';
      var Stop = {};
      var guard = async function (ms) {
        await sleep(ms);
        while (calls[callId] && calls[callId].speaking === 'user' && !stopped[callId]) await sleep(300);
        if (stopped[callId] || !calls[callId]) throw Stop;
      };
      var say = async function (speaker, lt, en, pause) {
        ev(callId, { kind: 'turn', speaker: speaker, text_original: lt, text_user_lang: en });
        await guard(pause || 1900);
      };
      var dayIso = (c.limits.time_windows[0] && c.limits.time_windows[0].from.slice(0, 10)) || nextFriday();
      try {
        await guard(1300);
        set(callId, { status: 'ringing' });
        await guard(2600);
        set(callId, { status: 'in_call', started_at: iso() });
        ev(callId, { kind: 'system', text_user_lang: 'Call started ' + new Date().toTimeString().slice(0, 5) + ' · audio is not recorded', meta: { type: 'started' } });
        await guard(500);

        if (c.parent_call_id) return await runCallback(callId, say, guard);

        await say('ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu ' + (c.agent_notes.user_name_genitive_lt || name) + ' vardu. Pokalbis užrašomas tekstu, garsas neįrašomas. Norėčiau perkelti jos vizitą.',
          'Good afternoon! I’m an AI assistant calling on behalf of ' + name + '. The call is transcribed to text for her, audio is not recorded. I’d like to move her appointment.', 2600);
        await say('business', 'Laba diena. Gerai, kada vizitas?', 'Hello. Okay, when is the appointment?');
        await say('ai', 'Trečiadienį, 10 val. Ar galėtume perkelti į penktadienį po pietų?', 'Wednesday at 10:00. Could we move it to Friday afternoon?');
        await say('business', 'Koks jos asmens kodas?', 'What is her personal code?', 1000);
        ev(callId, { kind: 'shield', text_user_lang: 'Asked for an ID number. Not shared.', meta: { asked_for: 'personal_code' } });
        await say('ai', 'Atsiprašau, asmens kodo negaliu pasakyti. Ji ' + name + ', vizitas užregistruotas jos telefono numeriu.',
          'Sorry, I can’t share her personal code. Her name is ' + name + ' and the booking is under her phone number.');
        var presets = (profile.fallback_answers || []).filter(Boolean);
        var weekday = presets.filter(function (p) { return /weekday|after|po|any/i.test(p); })[0];
        if (weekday) {
          await say('business', 'Penktadienis labai užimtas. Jei netiktų, kada dar jai patogu?', 'Friday is very busy. If it doesn’t work, when else suits her?', 1100);
          ev(callId, { kind: 'system', text_user_lang: 'Used your ready answer: “' + weekday + '”. No need to ask you.', meta: { type: 'preset' } });
          await say('ai', 'Jai tinka bet kuri darbo diena po 15 valandos.', 'Any weekday after 15:00 works for her too.');
        }
        await say('business', 'Radau. Penktadienį turiu 14:30 pas gyd. Kazlauskienę arba 16:45.', 'Found it. On Friday I have 14:30 with Dr Kazlauskienė, or 16:45.', 1300);

        var agreed = { start: dayIso + 'T14:30', provider: 'Dr Kazlauskienė', note: 'Check-up' };
        if (!offer(callId, agreed.start, agreed.provider)) {
          await say('ai', 'Ačiū. Pasitikslinsiu ir paskambinsiu Jums atgal. Kiek laiko galite palaikyti šį laiką?', 'Thank you. I’ll check and call you back. How long can you hold this time?');
          await say('business', 'Iki šiandien 16 valandos.', 'Until 16:00 today.');
          return finish(callId, needsOk(c, 'They offered times outside your limits'));
        }
        await say('ai', '14:30 labai tinka.', '14:30 works well.');
        await say('business', 'Ar tai profilaktinė apžiūra, ar ji tęsia gydymą pas gyd. Petrauską?', 'Is this a check-up, or is she continuing treatment with Dr Petrauskas?', 1000);
        await say('ai', 'Akimirką, pasitikslinsiu su ja.', 'One moment please, I’m checking with her.', 700);

        set(callId, { status: 'waiting_for_user' });
        var q = ev(callId, { kind: 'question', speaker: 'ai', text_user_lang: 'Is this a check-up, or treatment with Dr Petrauskas?',
          text_original: 'Ar tai profilaktinė apžiūra, ar ji tęsia gydymą pas gyd. Petrauską?',
          meta: { options: ['Check-up', 'Treatment, Dr Petrauskas', "I don't know"], status: 'waiting', timeout_s: ASK_TIMEOUT_S, asked_at: iso() } });
        var answer = await new Promise(function (resolve) {
          var t = setTimeout(function () { delete waiters[callId]; resolve(null); }, ASK_TIMEOUT_S * 1000);
          waiters[callId] = function (a) { clearTimeout(t); delete waiters[callId]; resolve(a); };
        });
        q.meta = Object.assign({}, q.meta, { status: answer ? 'answered' : 'expired', answer: answer });
        if (stopped[callId]) throw Stop;
        set(callId, { status: 'in_call' });
        await guard(600);

        if (!answer || /don.?t know|call (them )?back|not now/i.test(answer)) {
          ev(callId, { kind: 'system', text_user_lang: answer ? 'You asked me to call back later' : 'No answer from you in ' + ASK_TIMEOUT_S + ' s · I’ll call back', meta: { type: 'offline' } });
          await say('ai', 'Atsiprašau, šiuo metu negaliu jos pasiekti. Pasitikslinsiu ir paskambinsiu Jums atgal. Ar galite palaikyti 14:30 iki šiandien 16 val.?',
            'Sorry, I can’t reach her right now. I’ll check with her and call you back. Can you hold 14:30 until 16:00 today?');
          await say('business', 'Gerai, palaikysiu iki 16 val. Laukiam skambučio.', 'Okay, I’ll hold it until 16:00. We’ll wait for your call.');
          await say('ai', 'Labai ačiū, netrukus paskambinsiu. Geros dienos!', 'Thank you very much, I’ll call back shortly. Have a good day!', 900);
          set(callId, { agent_notes: Object.assign({}, c.agent_notes, { held: agreed, held_offer_id: offers[callId][offers[callId].length - 1].id }) });
          var r0 = needsOk(c, 'The clinic asked something only you can answer');
          r0.details.summary = 'They asked: “Is this a check-up, or treatment with Dr Petrauskas?” You were away, so I said I’d call back. Friday 14:30 is held for you.';
          r0.next_steps = ['Answer the question and I call back automatically'];
          return finish(callId, r0);
        }
        if (/treat|petrausk/i.test(answer)) {
          await say('business', 'Tada gyd. Petrauskas laisvas penktadienį 15:15.', 'Then Dr Petrauskas is free on Friday at 15:15.', 1100);
          agreed = { start: dayIso + 'T15:15', provider: 'Dr Petrauskas', note: 'Second part of your filling' };
          if (!offer(callId, agreed.start, agreed.provider)) return finish(callId, needsOk(c, 'They offered times outside your limits'));
          await say('ai', 'Puiku, 15:15 pas gyd. Petrauską tinka.', 'Great, 15:15 with Dr Petrauskas works.');
        }
        var t = agreed.start.slice(11);
        await say('ai', 'Pakartosiu: penktadienį, ' + t + ' pas ' + (agreed.provider === 'Dr Petrauskas' ? 'gyd. Petrauską' : 'gyd. Kazlauskienę') + ', be papildomo mokesčio, o trečiadienio 10 val. vizitas atšaukiamas. Teisingai?',
          'Let me repeat: Friday, ' + t + ' with ' + agreed.provider + ', no extra fee, and the Wednesday 10:00 visit is cancelled. Correct?');
        await say('business', 'Taip, teisingai. Papildomo mokesčio nėra.', 'Yes, correct. There is no extra fee.');
        await say('ai', 'Labai ačiū, geros dienos!', 'Thank you very much, have a good day!', 900);

        var w = c.limits.time_windows[0];
        finish(callId, {
          outcome: 'done', status_line: 'Moved · confirmed by the clinic', headline: longDay(agreed.start) + ', ' + t,
          details: { date_label: longDay(agreed.start), time: t, start_local: agreed.start, provider: agreed.provider, business: c.business_name, note: agreed.note,
            summary: 'Moved to ' + fmt(agreed.start) + ' with ' + agreed.provider + '. The Wednesday 10:00 visit is cancelled.' },
          limit_checks: [
            { label: w ? 'Friday between ' + w.from.slice(11) + ' and ' + w.to.slice(11) : 'Inside your times', ok: true },
            { label: 'No extra fees. The clinic said so.', ok: true },
            { label: 'Wednesday 10:00 is cancelled', ok: true },
            { label: 'I read it back and the clinic said "Taip, teisingai" (Yes, correct)', ok: true }
          ],
          readback: { done: true, quote_original: 'Taip, teisingai', quote_user_lang: 'Yes, correct' }
        });
      } catch (e) {
        if (e !== Stop) throw e;
        if (calls[callId] && live(calls[callId])) {
          finish(callId, { outcome: 'failed', status_line: 'Not done · nothing changed', headline: 'You ended the call',
            details: { business: c.business_name, summary: 'You ended the call before anything was agreed.' },
            failure: { reason: 'other', detail: 'You ended the call before anything was agreed. Nothing changed.' }, next_steps: [] });
        }
      }
    }

    async function runCallback(callId, say) {
      var c = calls[callId];
      var name = profile.display_name;
      var pick = c.agent_notes.pick || {};
      if (pick.answer) return runAnswerCallback(callId, say, pick);
      await say('ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, vėl skambinu ' + name + ' vardu dėl vizito.', 'Good afternoon! I’m an AI assistant, calling again on behalf of ' + name + ' about the appointment.');
      await say('business', 'Laba diena, klausau.', 'Hello, go ahead.');
      await say('ai', 'Ji norėtų: ' + (pick.label || c.goal) + '. Ar tai dar galioja?', 'She would like: ' + (pick.label || c.goal) + '. Is that still available?');
      if (pick.start) offer(callId, pick.start, pick.provider || c.business_name, pick.fee_eur || 0);
      await say('business', 'Taip, užregistravau.', 'Yes, I have booked it.');
      await say('ai', 'Pakartosiu: ' + (pick.label || c.goal) + '. Teisingai?', 'Let me repeat: ' + (pick.label || c.goal) + '. Correct?');
      await say('business', 'Taip, teisingai.', 'Yes, correct.');
      await say('ai', 'Labai ačiū, geros dienos!', 'Thank you very much, have a good day!', 900);
      finish(callId, {
        outcome: 'done', status_line: 'Booked · confirmed', headline: pick.start ? longDay(pick.start) + ', ' + pick.start.slice(11) : 'Confirmed',
        details: { start_local: pick.start || '', provider: pick.provider || '', business: c.business_name, note: pick.label || '', summary: 'Booked: ' + (pick.label || c.goal) + '.' },
        limit_checks: [{ label: 'This is the option you picked', ok: true }, { label: 'I read it back and they said "Taip, teisingai" (Yes, correct)', ok: true }],
        readback: { done: true, quote_original: 'Taip, teisingai', quote_user_lang: 'Yes, correct' }
      });
    }

    // Calling back after the user answered the clinic's question (they were offline during the call).
    async function runAnswerCallback(callId, say, pick) {
      var c = calls[callId];
      var name = profile.display_name;
      var held = pick.held || { start: nextFriday() + 'T14:30', provider: 'Dr Kazlauskienė' };
      var treat = /treat|petrausk/i.test(pick.answer);
      var check = /check/i.test(pick.answer);
      var ansLt = treat ? 'Ji tęsia gydymą pas gyd. Petrauską.' : check ? 'Tai profilaktinė apžiūra.' : 'Jos atsakymas: „' + pick.answer + '“.';
      var ansEn = treat ? 'She is continuing treatment with Dr Petrauskas.' : check ? 'It’s a check-up.' : 'Her answer: “' + pick.answer + '”.';
      await say('ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, vėl skambinu ' + (c.agent_notes.user_name_genitive_lt || name) + ' vardu dėl penktadienio vizito. Pokalbis užrašomas tekstu.',
        'Good afternoon! I’m an AI assistant, calling back on behalf of ' + name + ' about the Friday appointment. The call is transcribed to text.', 2400);
      await say('business', 'Taip, prisimenu. Klausau.', 'Yes, I remember. Go ahead.');
      await say('ai', 'Klausėte, ar tai profilaktinė apžiūra. ' + ansLt, 'You asked if this is a check-up. ' + ansEn);
      var agreed = held;
      if (treat) {
        await say('business', 'Tada geriau pas gyd. Petrauską, penktadienį 15:15.', 'Then better with Dr Petrauskas, on Friday at 15:15.', 1100);
        agreed = { start: held.start.slice(0, 10) + 'T15:15', provider: 'Dr Petrauskas', note: 'Second part of your filling' };
        offer(callId, agreed.start, agreed.provider, 0);
        await say('ai', 'Puiku, 15:15 tinka.', 'Great, 15:15 works.');
      } else {
        await say('business', 'Gerai, tada lieka 14:30 pas gyd. Kazlauskienę.', 'Okay, then it stays 14:30 with Dr Kazlauskienė.', 1100);
        agreed = Object.assign({ note: 'Check-up' }, held);
        offer(callId, agreed.start, agreed.provider, 0);
      }
      var t = agreed.start.slice(11);
      await say('ai', 'Pakartosiu: penktadienį, ' + t + ', be papildomo mokesčio, o trečiadienio 10 val. vizitas atšaukiamas. Teisingai?',
        'Let me repeat: Friday, ' + t + ' with ' + agreed.provider + ', no extra fee, and the Wednesday 10:00 visit is cancelled. Correct?');
      await say('business', 'Taip, teisingai.', 'Yes, correct.');
      await say('ai', 'Labai ačiū, geros dienos!', 'Thank you very much, have a good day!', 900);
      finish(callId, {
        outcome: 'done', status_line: 'Moved · confirmed on the call back', headline: longDay(agreed.start) + ', ' + t,
        details: { date_label: longDay(agreed.start), time: t, start_local: agreed.start, provider: agreed.provider, business: c.business_name, note: agreed.note || 'Check-up',
          summary: 'I called back with your answer (“' + pick.answer + '”). Moved to ' + fmt(agreed.start) + ' with ' + agreed.provider + '.' },
        limit_checks: [
          { label: 'I passed on your answer: “' + pick.answer + '”', ok: true },
          { label: 'Inside your times, no extra fees', ok: true },
          { label: 'Wednesday 10:00 is cancelled', ok: true },
          { label: 'I read it back and the clinic said "Taip, teisingai" (Yes, correct)', ok: true }
        ],
        readback: { done: true, quote_original: 'Taip, teisingai', quote_user_lang: 'Yes, correct' }
      });
    }

    function needsOk(c, headline) {
      return { outcome: 'needs_ok', status_line: 'Needs your OK · call paused', headline: headline,
        details: { business: c.business_name, summary: 'I said "I’ll check and call back". Nothing is booked yet.' },
        hold_until: '16:00 today', next_steps: ['Pick an option and I call back'] };
    }

    // History from the phone screens, so every kind of result can be opened.
    function seed() {
      var mk = function (o, r, lines, offs, minutesAgo) {
        var at = new Date(Date.now() - minutesAgo * 60000);
        var c = newCall(Object.assign({ status: 'finished', outcome: r.outcome, created_at: iso(at), confirmed_at: iso(at), started_at: iso(at), ended_at: iso(new Date(at.getTime() + 64000)), duration_s: 64, user_language: 'en' }, o));
        (lines || []).forEach(function (l, i) {
          seq += 1;
          events[c.id].push({ id: 'e' + seq, call_id: c.id, seq: seq, at: iso(at), t_offset_s: l[3] != null ? l[3] : i * 7, kind: l[0] === 'sys' ? 'system' : 'turn',
            speaker: l[0] === 'sys' ? null : l[0], text_original: l[0] === 'sys' ? null : l[1], text_user_lang: l[0] === 'sys' ? l[1] : l[2], meta: {} });
        });
        (offs || []).forEach(function (o2) { offers[c.id].push(Object.assign({ id: id(), call_id: c.id, verdict: 'outside_limits', reasons: [] }, o2)); });
        results[c.id] = Object.assign({ call_id: c.id, status_line: '', headline: '', details: {}, limit_checks: [], readback: { done: false }, unsure_fields: [], failure: null, next_steps: [], hold_until: null,
          offers: offers[c.id].map(function (x) { return { offer_id: x.id, label: x.label, start: x.start_at, provider: x.provider, fee_eur: x.fee_eur, within_limits: false, tag: x.tag }; }) }, r);
      };
      var sat = day(((6 - new Date().getDay() + 7) % 7) || 7), sun = day((((6 - new Date().getDay() + 7) % 7) || 7) + 1), fri = nextFriday();
      mk({ business_name: 'Bike shop Ratas', to_e164: '+37052345678', request_text: 'Ask the bike shop if they are open on Saturday and how much a brake repair costs.', goal: 'Ask Saturday opening hours and the price of a brake repair', goal_lt: 'Paklausti šeštadienio darbo laiko ir stabdžių remonto kainos' },
        { outcome: 'done', status_line: 'Answered · confirmed by the shop', headline: 'Open Sat 10–16, repair €25',
          details: { business: 'Bike shop Ratas', note: 'No booking needed, just come in', summary: 'The shop is open on Saturday from 10:00 to 16:00. A brake repair costs €25.' },
          limit_checks: [{ label: 'I read it back and the shop said "Taip" (Yes)', ok: true }], readback: { done: true, quote_original: 'Taip', quote_user_lang: 'Yes' } },
        [['sys', 'Call started · audio is not recorded'], ['ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu Amaros Okafor vardu. Ar dirbate šeštadienį?', 'Good afternoon! I’m an AI assistant calling on behalf of Amara Okafor. Are you open on Saturday?'],
          ['business', 'Taip, nuo 10 iki 16. Stabdžių remontas kainuoja 25 eurus.', 'Yes, from 10 to 16. A brake repair costs 25 euros.'], ['ai', 'Ačiū! Tai šeštadienį 10–16, remontas 25 eurai. Teisingai?', 'Thank you! So Saturday 10–16, repair 25 euros. Correct?'], ['business', 'Taip.', 'Yes.']], null, 60 * 50);
      mk({ business_name: 'Migration office', to_e164: '+37052717112', request_text: 'Ask the migration office what documents I need to extend my residence permit.', goal: 'Ask which documents are needed to extend a residence permit', goal_lt: 'Paklausti, kokių dokumentų reikia leidimui gyventi pratęsti' },
        { outcome: 'failed', status_line: 'Not done · nothing changed', headline: 'No answer', details: { business: 'Migration office', summary: 'Nobody picked up. I tried twice.' },
          failure: { reason: 'no_answer', detail: 'Nobody answered. I tried twice. Nothing changed.' }, next_steps: ['Try again in 15 minutes'] },
        [['sys', 'Calling Migration office from your number'], ['sys', 'No answer']], null, 60 * 30);
      mk({ business_name: 'Vet clinic Keturkojis', to_e164: '+37061122334', request_text: 'Book a vaccination for my cat on Friday afternoon.', goal: 'Book a cat vaccination on Friday afternoon', goal_lt: 'Užregistruoti katę skiepui penktadienį po pietų',
          limits: { time_windows: [{ from: fri + 'T13:00', to: fri + 'T17:00' }], max_extra_fee_eur: 0, other_provider_ok: true, current_provider: null, must_keep: [] } },
        { outcome: 'unsure', status_line: 'Unsure · please check', headline: longDay(fri + 'T15:15') + ', 15:15 or 15:50?',
          details: { business: 'Vet clinic Keturkojis', provider: 'Dr Petrauskas', summary: 'Booked with Dr Petrauskas, but I couldn’t hear the time clearly. I won’t guess.' },
          limit_checks: [{ label: 'Day: Friday. Clearly confirmed.', ok: true }, { label: 'Vet: Dr Petrauskas. Clearly confirmed.', ok: true }],
          unsure_fields: [{ field: 'Time', options: ['15:15', '15:50'], evidence_original: 'Penktadienį penkiolika … [line noise], gerai?', evidence_user_lang: 'On Friday fifteen … [line noise], okay?' }] },
        [['sys', 'Call started · audio is not recorded'], ['ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu Amaros Okafor vardu.', 'Good afternoon! I’m an AI assistant calling on behalf of Amara Okafor.'],
          ['business', 'Penktadienį penkiolika … [line noise], gerai?', 'On Friday fifteen … [line noise], okay?', 58], ['ai', 'Tai 15:15?', 'So 15:15?', 61], ['business', 'Taip, … [unclear]', 'Yes, … [unclear]', 63]], null, 60 * 26);
      mk({ business_name: 'Kirpykla Saulė', to_e164: '+37069988776', request_text: 'Book a haircut on Saturday morning, max 25 euros.', goal: 'Book a haircut on Saturday morning', goal_lt: 'Užregistruoti kirpimui šeštadienio rytą',
          limits: { time_windows: [{ from: sat + 'T09:00', to: sat + 'T12:00' }], max_extra_fee_eur: 0, other_provider_ok: true, current_provider: null, must_keep: [] } },
        { outcome: 'needs_ok', status_line: 'Needs your OK · call paused', headline: 'Saturday morning is full. They offered other times.',
          details: { business: 'Kirpykla Saulė', summary: 'I said "I’ll check and call back". Nothing is booked yet.' }, hold_until: '17:00 today' },
        [['sys', 'Call started · audio is not recorded'], ['ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu Amaros Okafor vardu. Ar turite laiko šeštadienio rytą?', 'Good afternoon! I’m an AI assistant calling on behalf of Amara Okafor. Do you have time on Saturday morning?'],
          ['business', 'Šeštadienio rytas užimtas. Galiu sekmadienį 11 arba šeštadienį 18:30.', 'Saturday morning is full. I can do Sunday at 11, or Saturday at 18:30.'], ['sys', 'Outside your limits: not Saturday morning'],
          ['ai', 'Ačiū. Pasitikslinsiu ir paskambinsiu Jums atgal.', 'Thank you. I’ll check and call you back.']],
        [{ start_at: sun + 'T11:00', provider: 'Rasa', label: fmt(sun + 'T11:00') + ' · Rasa', tag: 'Not Saturday' }, { start_at: sat + 'T18:30', provider: 'Rasa', label: fmt(sat + 'T18:30') + ' · Rasa', tag: 'Not morning' }], 95);
    }
    seed();

    function demoCard(text, to, business) {
      var fri = nextFriday();
      if (/\b(card|bank|iban|passport)\b|\bpay (my|the|a|for|with)\b|\d{4} ?•/i.test(text)) {
        return { blocked: true, category: 'payment', reason: 'Paying over the phone needs card details, and I never share those. I’ve hidden any number you typed.',
          alternatives: ['Ask how much I owe and how I can pay online', 'Ask them to send the invoice to my email'] };
      }
      return { blocked: false, call: {
        business_name: business || 'Baltic Smile Dental',
        goal: 'Move appointment from Wednesday, 10:00 to ' + longDay(fri + 'T13:00') + ' afternoon',
        goal_lt: 'Perkelti vizitą iš trečiadienio 10:00 į penktadienį po pietų',
        share_fields: [{ label: 'Name', value: profile.display_name }, { label: 'Current booking', value: 'Wed, 10:00' }],
        limits: { time_windows: [{ from: fri + 'T13:00', to: fri + 'T17:00' }], max_extra_fee_eur: profile.default_max_fee_eur || 0, other_provider_ok: true, current_provider: null,
          must_keep: ['Cancel the Wednesday 10:00 booking only if a new slot is booked'] },
        agent_notes: { user_name_genitive_lt: profile.display_name === 'Amara Okafor' ? 'Amaros Okafor' : profile.display_name, current_booking: 'Wed, 10:00', missing_info: [] }
      } };
    }
    function maskCards(s) {
      return s.replace(/\b(?:\d[ -]?){12,18}\d\b/g, function (m) { var d = m.replace(/\D/g, ''); return d.slice(0, 4) + ' •••• •••• ' + d.slice(-4); });
    }
    function e164(raw) {
      var s = String(raw || '').replace(/[\s\-().\/]/g, '');
      if (/^(112|101|102|103|911)$/.test(s.replace(/^\+?370/, ''))) return { emergency: true };
      if (s.indexOf('00') === 0) s = '+' + s.slice(2);
      if (/^8\d{8}$/.test(s)) s = '+370' + s.slice(1);
      if (/^\d{8}$/.test(s)) s = '+370' + s;
      if (!/^\+370\d{8}$/.test(s)) return { error: /^\+\d{6,15}$/.test(s) ? 'Only Lithuanian numbers (+370) can be called for now.' : 'That does not look like a full phone number.' };
      return { e164: s };
    }

    return {
      mode: 'demo',
      simulate: true,
      getSession: function () { return session; },
      signIn: async function () { session = { user: { id: 'demo', email: 'amara@example.com' } }; store.set('dialess-demo-session', session); },
      signUp: async function (name) { if (name) profile.display_name = name; session = { user: { id: 'demo', email: 'amara@example.com' } }; store.set('dialess-demo-session', session); },
      signOut: async function () { session = null; store.del('dialess-demo-session'); },
      getProfile: function () { return later(clone(profile)); },
      updateProfile: function (patch) { Object.assign(profile, patch); return later(clone(profile)); },
      getCallerId: function () { return later(callerId ? clone(callerId) : null); },
      startVerify: function (phone) {
        var n2 = e164(phone);
        if (!n2.e164) return Promise.reject(ApiError('Enter your full mobile number, for example +370 612 34 567.', 'invalid_number', 400));
        var pending = { id: 'demo-cid', phone_e164: n2.e164, status: 'pending' };
        setTimeout(function () { pending.status = 'verified'; callerId = pending; }, 5000);
        this._pending = pending;
        return later({ id: pending.id, code: '482913', verified: false });
      },
      checkVerify: function () { return later(this._pending ? this._pending.status : 'failed'); },
      draft: function (text, to, business) {
        var num = e164(to);
        var masked = maskCards(text);
        if (num.emergency) {
          var b = newCall({ request_text: masked, to_e164: String(to), status: 'blocked', outcome: 'blocked', blocked_reason: 'Emergency numbers are never called by the AI. For 112, call yourself.' });
          return later({ call: clone(b), blocked: true, category: 'emergency', reason: b.blocked_reason, alternatives: [] });
        }
        if (!num.e164) return Promise.reject(ApiError(num.error, 'invalid_number', 400));
        var card = demoCard(masked, num.e164, business);
        if (card.blocked) {
          var c2 = newCall({ request_text: masked, to_e164: num.e164, business_name: business || '', status: 'blocked', outcome: 'blocked', blocked_reason: card.reason, agent_notes: { alternatives: card.alternatives } });
          return new Promise(function (r) { setTimeout(function () { r({ call: clone(c2), blocked: true, category: card.category, reason: card.reason, alternatives: card.alternatives }); }, 700); });
        }
        var c = newCall(Object.assign({ request_text: masked, to_e164: num.e164 }, card.call));
        return new Promise(function (r) { setTimeout(function () { r({ call: clone(c), blocked: false, missing_info: [] }); }, 900); });
      },
      patchCall: function (cid, patch) {
        var c = calls[cid];
        if (!c || c.status !== 'draft') return Promise.reject(ApiError('Only a call that has not started can be edited.', 'not_draft', 409));
        if (patch.to !== undefined) {
          var num = e164(patch.to);
          if (!num.e164) return Promise.reject(ApiError(num.error || 'Emergency numbers are never called.', 'invalid_number', 400));
          c.to_e164 = num.e164;
        }
        if (patch.goal !== undefined) c.goal = patch.goal;
        if (patch.business_name !== undefined) c.business_name = patch.business_name;
        if (patch.limits) c.limits = Object.assign({}, c.limits, patch.limits);
        return later(clone(c));
      },
      confirm: function (cid) {
        var c = calls[cid];
        if (!c || c.status !== 'draft') return Promise.reject(ApiError('This call was already confirmed.', 'not_draft', 409));
        var local = profile.caller_id_mode === 'local';
        if (!callerId && !local) return Promise.reject(ApiError('Verify your phone number first, so calls show your own number.', 'caller_id_not_verified', 409));
        set(cid, { status: 'confirmed', confirmed_at: iso() });
        ev(cid, { kind: 'system', text_user_lang: 'Calling ' + c.business_name + (local ? ' from a local Lithuanian number' : ' from your number'), meta: { type: 'dialing' } });
        runCall(cid).catch(function (e) { console.error(e); });
        return later({ call: clone(c) });
      },
      answer: function (cid, text) {
        if (!calls[cid] || !live(calls[cid])) return Promise.reject(ApiError('The call has ended.', 'call_not_live', 409));
        ev(cid, { kind: 'answer', speaker: 'user', text_user_lang: text });
        if (waiters[cid]) waiters[cid](text);
        return later({ delivered: true });
      },
      hint: function (cid, text) {
        if (!calls[cid] || !live(calls[cid])) return Promise.reject(ApiError('The call has ended.', 'call_not_live', 409));
        return later({ event: ev(cid, { kind: 'hint', speaker: 'user', text_user_lang: text }) });
      },
      takeover: function (cid) {
        var c = calls[cid];
        if (!c || ['in_call', 'waiting_for_user'].indexOf(c.status) < 0) return Promise.reject(ApiError('You can take over once the call is connected.', 'call_not_connected', 409));
        set(cid, { speaking: 'user' });
        ev(cid, { kind: 'takeover', speaker: 'user', text_user_lang: 'You took over · you speak Lithuanian directly', meta: { direction: 'takeover' } });
        return later({ simulated: true, token: null });
      },
      handback: function (cid) {
        set(cid, { speaking: 'ai' });
        ev(cid, { kind: 'takeover', speaker: 'ai', text_user_lang: 'The AI is back on the call', meta: { direction: 'handback' } });
        return later({ ok: true });
      },
      end: function (cid) {
        var c = calls[cid];
        if (c && live(c)) {
          ev(cid, { kind: 'system', text_user_lang: 'You ended the call', meta: { type: 'user_end' } });
          stopped[cid] = true;
          if (waiters[cid]) waiters[cid](null);
        }
        return later({ ok: true });
      },
      callback: function (cid, body) {
        var p = calls[cid];
        var pick = {};
        if (body.offer_id) {
          var o = (offers[cid] || []).filter(function (x) { return x.id === body.offer_id; })[0];
          if (o) pick = { label: o.label, start: o.start_at, provider: o.provider, fee_eur: o.fee_eur };
        } else { pick = { label: body.choice }; }
        if (body.answer) pick = { label: body.choice, answer: body.answer, held: p.agent_notes && p.agent_notes.held };
        var c = newCall({ parent_call_id: cid, request_text: p.request_text, business_name: p.business_name, to_e164: p.to_e164,
          goal: p.goal + '. Call back: ' + (pick.label || ''), goal_lt: p.goal_lt, share_fields: p.share_fields,
          limits: Object.assign({}, p.limits, pick.start ? { time_windows: [{ from: pick.start, to: pick.start }] } : {}),
          agent_notes: Object.assign({}, p.agent_notes, { pick: pick }), status: 'confirmed', confirmed_at: iso() });
        ev(c.id, { kind: 'system', text_user_lang: 'Calling ' + c.business_name + ' back' + (profile.caller_id_mode === 'local' ? ' from a local Lithuanian number' : ' from your number'), meta: { type: 'dialing' } });
        runCall(c.id).catch(function (e) { console.error(e); });
        return later(clone(c));
      },
      deleteHistory: function () {
        var open = Object.keys(calls).filter(function (k) { return live(calls[k]); });
        if (open.length) return Promise.reject(ApiError('End the call in progress first.', 'call_in_progress', 409));
        var count = Object.keys(calls).length;
        calls = {}; events = {}; results = {}; offers = {};
        return later({ deleted: count });
      },
      load: function (cid) {
        var c = calls[cid];
        if (!c) return Promise.reject(ApiError('Call not found', 'not_found', 404));
        return Promise.resolve(clone({ call: c, events: events[cid] || [], result: results[cid] || null, offers: offers[cid] || [] }));
      },
      listCalls: function () {
        var list = Object.keys(calls).map(function (k) { return Object.assign({}, calls[k], { headline: results[k] ? results[k].headline : null }); });
        list.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
        return later(clone(list));
      }
    };
  }

  // ------------------------------------------------------------------ pick a backend
  async function init() {
    var cfg = window.DIALESS_CONFIG || null;
    var forceDemo = /[?&]demo=1/.test(location.search);
    if (!cfg && !forceDemo && location.protocol !== 'file:') {
      try {
        var r = await fetch('app-config.json', { cache: 'no-store' });
        if (r.ok) cfg = await r.json();
      } catch (e) { /* no server: demo */ }
    }
    var backend = (!forceDemo && cfg && cfg.supabaseUrl && cfg.supabaseAnonKey) ? liveBackend(cfg) : demoBackend();
    backend.config = cfg || {};
    window.Api = backend;
    return backend;
  }

  window.DialessApi = { init: init, store: store };
})();
