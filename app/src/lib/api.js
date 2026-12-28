import { store } from './store';
// Dialess data layer. Two backends with the same interface:
//   live: the Dialess server (calls) + Supabase (sign-in, reading your own rows)
//   demo: everything in the browser, a scripted dentist call. Nothing is dialled.
// Ported from web/js/api.js (keep them in sync). The app picks "live" when a server address is set
// (the server's /app-config.json gives the Supabase URL and anon key); otherwise "demo".


  // ---------------------------------------------------------------- call language (same rules as the server, core/lang.ts)
  var CALL_LANGS = ['lt', 'en', 'lv', 'et', 'pl', 'uk', 'ru', 'de', 'fr', 'es', 'it', 'pt', 'tr', 'ar', 'hi', 'zh', 'ja', 'ko', 'vi'];
  var COUNTRY_LANG = [['+370', 'lt'], ['+371', 'lv'], ['+372', 'et'], ['+380', 'uk'], ['+375', 'ru'], ['+373', 'ru'], ['+48', 'pl'], ['+49', 'de'], ['+43', 'de'], ['+41', 'de'],
    ['+33', 'fr'], ['+32', 'fr'], ['+34', 'es'], ['+52', 'es'], ['+54', 'es'], ['+39', 'it'], ['+351', 'pt'], ['+55', 'pt'], ['+90', 'tr'], ['+44', 'en'], ['+353', 'en'],
    ['+1', 'en'], ['+61', 'en'], ['+64', 'en'], ['+91', 'hi'], ['+86', 'zh'], ['+81', 'ja'], ['+82', 'ko'], ['+84', 'vi'], ['+971', 'ar'], ['+966', 'ar'], ['+20', 'ar']];
  var DISCLOSURE = {
    lt: 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu {name} vardu. Pokalbis užrašomas tekstu, garsas neįrašomas.',
    en: 'Hello! I’m an AI assistant calling on behalf of {name}. The call is transcribed to text; the audio is not recorded.',
    lv: 'Labdien! Es esmu mākslīgā intelekta asistents un zvanu {name} vārdā. Saruna tiek pierakstīta tekstā, audio netiek ierakstīts.',
    et: 'Tere! Olen tehisintellekti assistent ja helistan {name} nimel. Kõne kirjutatakse tekstiks, heli ei salvestata.',
    pl: 'Dzień dobry! Jestem asystentem AI i dzwonię w imieniu {name}. Rozmowa jest zapisywana jako tekst, dźwięk nie jest nagrywany.',
    uk: 'Добрий день! Я асистент зі штучним інтелектом і телефоную від імені {name}. Розмова записується текстом, звук не записується.',
    ru: 'Здравствуйте! Я ассистент с искусственным интеллектом и звоню от имени {name}. Разговор записывается текстом, звук не записывается.',
    de: 'Guten Tag! Ich bin ein KI-Assistent und rufe im Auftrag von {name} an. Das Gespräch wird als Text mitgeschrieben, der Ton wird nicht aufgezeichnet.',
    fr: 'Bonjour ! Je suis un assistant IA et j’appelle de la part de {name}. L’appel est transcrit en texte, le son n’est pas enregistré.',
    es: 'Buenos días. Soy un asistente de inteligencia artificial y llamo en nombre de {name}. La llamada se transcribe a texto; el audio no se graba.',
    it: 'Buongiorno! Sono un assistente di intelligenza artificiale e chiamo per conto di {name}. La chiamata viene trascritta, l’audio non viene registrato.',
    pt: 'Bom dia! Sou um assistente de inteligência artificial e ligo em nome de {name}. A chamada é transcrita em texto; o áudio não é gravado.',
    tr: 'İyi günler! Ben bir yapay zekâ asistanıyım ve {name} adına arıyorum. Görüşme metne dökülüyor, ses kaydedilmiyor.'
  };
  // The phrase card ("call yourself"): a greeting, "Can you repeat that more slowly?" and a goodbye in each call language.
  var PHRASES = {
    lt: ['Laba diena!', 'Ar galite pakartoti lėčiau?', 'Ačiū, viso gero!'],
    en: ['Hello!', 'Can you repeat that more slowly?', 'Thank you, goodbye!'],
    lv: ['Labdien!', 'Vai varat atkārtot lēnāk?', 'Paldies, uz redzēšanos!'],
    et: ['Tere!', 'Kas saaksite aeglasemalt korrata?', 'Aitäh, head aega!'],
    pl: ['Dzień dobry!', 'Czy może Pan/Pani powtórzyć wolniej?', 'Dziękuję, do widzenia!'],
    uk: ['Добрий день!', 'Чи можете повторити повільніше?', 'Дякую, до побачення!'],
    ru: ['Здравствуйте!', 'Можете повторить медленнее?', 'Спасибо, до свидания!'],
    de: ['Guten Tag!', 'Können Sie das bitte langsamer wiederholen?', 'Danke, auf Wiederhören!'],
    fr: ['Bonjour !', 'Pouvez-vous répéter plus lentement ?', 'Merci, au revoir !'],
    es: ['¡Buenos días!', '¿Puede repetirlo más despacio?', '¡Gracias, adiós!'],
    it: ['Buongiorno!', 'Può ripetere più lentamente?', 'Grazie, arrivederci!'],
    pt: ['Bom dia!', 'Pode repetir mais devagar?', 'Obrigado, adeus!'],
    tr: ['İyi günler!', 'Daha yavaş tekrar edebilir misiniz?', 'Teşekkürler, hoşça kalın!'],
    ar: ['مرحبًا!', 'هل يمكنك أن تعيد ذلك ببطء؟', 'شكرًا، مع السلامة!'],
    hi: ['नमस्ते!', 'क्या आप इसे धीरे-धीरे दोहरा सकते हैं?', 'धन्यवाद, नमस्ते!'],
    zh: ['您好！', '您能慢一点再说一遍吗？', '谢谢，再见！'],
    ja: ['こんにちは。', 'もう少しゆっくり言っていただけますか？', 'ありがとうございます。失礼します。'],
    ko: ['안녕하세요!', '조금 천천히 다시 말씀해 주시겠어요?', '감사합니다, 안녕히 계세요!'],
    vi: ['Xin chào!', 'Bạn có thể nhắc lại chậm hơn không?', 'Cảm ơn, tạm biệt!']
  };
  var Lang = {
    CALL_LANGS: CALL_LANGS,
    forNumber: function (e164) {
      var best = null;
      COUNTRY_LANG.forEach(function (p) { if (String(e164 || '').indexOf(p[0]) === 0 && (!best || p[0].length > best[0].length)) best = p; });
      return best ? best[1] : null;
    },
    pick: function (choice, e164) {
      if (choice && choice !== 'auto' && CALL_LANGS.indexOf(choice) >= 0) return choice;
      var n = Lang.forNumber(e164);
      return n && CALL_LANGS.indexOf(n) >= 0 ? n : 'lt';
    },
    phrases: function (lang) { return PHRASES[lang] || PHRASES.en; },
    disclosure: function (lang, name) { return (DISCLOSURE[lang] || DISCLOSURE.en).replace('{name}', name); }
  };

  // The time zone of this device, so a planned call starts at the time the user sees here.
  function myZone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch (e) { return undefined; } }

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
      var r;
      try { r = await fetch(SUPA + '/auth/v1/' + path, {
        method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify(body)
      }); } catch (e) { throw ApiError('No connection. Try again in a moment.', 'network', 0); }
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw ApiError(j.msg || j.error_description || j.message || 'That did not work. Check your email or phone number and password.', j.error_code || 'auth', r.status);
      return j;
    }

    // "you@example.com" or a phone number ("+370 612 34567", "8 612 34567") → the Supabase auth body
    function ident(id) {
      id = String(id || '').trim();
      if (id.indexOf('@') > 0) return { email: id };
      var d = id.replace(/[^\d+]/g, '');
      if (/^\+\d{8,15}$/.test(d)) return { phone: d };
      if (/^8\d{8}$/.test(d)) return { phone: '+370' + d.slice(1) }; // Lithuanian local format
      if (/^00\d{8,15}$/.test(d)) return { phone: '+' + d.slice(2) };
      if (/^[1-9]\d{9,14}$/.test(d)) return { phone: '+' + d }; // country code typed without the +
      throw ApiError('Enter an email, or a phone number with the country code, like 370 612 34 567.', 'bad_login', 400);
    }

    async function token() {
      if (!session) throw ApiError('Sign in first', 'unauthorized', 401);
      if (session.expires_at - Date.now() < 60000) {
        try { save(await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token })); }
        catch (e) {
          // Offline or a server hiccup: keep the user signed in and try again next time.
          if (!(e.status >= 400 && e.status < 500)) throw ApiError('No connection. Try again in a moment.', 'network', 0);
          drop(); throw ApiError('Your session expired. Sign in again.', 'unauthorized', 401);
        }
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
      if (!r.ok) { var err = ApiError(j.message || 'Something went wrong.', j.error, r.status); err.suggestion = j.suggestion || null; throw err; }
      return j;
    }

    var uid = function () { return session && session.user.id; };

    return {
      mode: 'live',
      simulate: !!cfg.simulate,
      getSession: function () { return session; },
      // For the live call audio socket (listen.js / useCallAudio): where the server is, and a fresh access token.
      serverUrl: function () { return API; },
      accessToken: function () { return token(); },
      signIn: async function (email, password) {
        save(await auth('token?grant_type=password', Object.assign(ident(email), { password: password })));
      },
      signUp: async function (name, email, password) {
        var who = ident(email);
        var j = await auth('signup', Object.assign({}, who, { password: password, data: { display_name: name } }));
        if (!save(j)) {
          try { save(await auth('token?grant_type=password', Object.assign({}, who, { password: password }))); }
          catch (e) { throw ApiError(who.phone ? 'Account created, but it needs a code by SMS first. Try signing in in a minute.' : 'Account created. Confirm your email, then sign in.', 'confirm_email', 200); }
        }
        // The database trigger copies the name; this covers accounts made before it existed.
        await rest('profiles?id=eq.' + uid(), { method: 'PATCH', body: JSON.stringify({ display_name: name }) }).catch(function () {});
      },
      // Phone sign-in: Supabase texts a 6-digit code (Twilio SMS), and the code signs you in.
      // A new number gets an account on the first code.
      sendCode: async function (phone) {
        var who = ident(phone);
        if (!who.phone) throw ApiError('Enter a phone number with the country code, like 370 612 34 567.', 'bad_login', 400);
        await auth('otp', { phone: who.phone, create_user: true });
        return { phone: who.phone };
      },
      verifyCode: async function (phone, code) {
        var who = ident(phone);
        var j;
        try { j = await auth('verify', { type: 'sms', phone: who.phone, token: String(code || '').replace(/\D/g, '') }); }
        catch (e) { if (e.code === 'network') throw e; throw ApiError('That code is not right, or it expired. Check it, or send a new one.', 'bad_code', 400); }
        save(j);
        var created = j.user && j.user.created_at ? new Date(j.user.created_at).getTime() : 0;
        return { isNew: Date.now() - created < 10 * 60 * 1000 };
      },
      // The phone number on the account. Signing in by SMS code already confirms it; an email
      // account confirms one with an SMS code too (no verification call).
      accountPhone: async function () {
        var t = await token();
        var r = await fetch(SUPA + '/auth/v1/user', { headers: { apikey: ANON, authorization: 'Bearer ' + t } });
        var u = await r.json().catch(function () { return {}; });
        return { phone: u.phone ? '+' + String(u.phone).replace(/^\+/, '') : null, confirmed: !!u.phone_confirmed_at, newPhone: u.new_phone ? '+' + String(u.new_phone).replace(/^\+/, '') : null };
      },
      addPhone: async function (phone) {
        var who = ident(phone);
        if (!who.phone) throw ApiError('Enter a phone number with the country code, like 370 612 34 567.', 'bad_login', 400);
        var t = await token();
        var r = await fetch(SUPA + '/auth/v1/user', { method: 'PUT', headers: { apikey: ANON, authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify({ phone: who.phone }) });
        var j = await r.json().catch(function () { return {}; });
        if (!r.ok) throw ApiError(/already|registered|exists/i.test(j.msg || j.message || '') ? 'This number already belongs to another Dialess account.' : (j.msg || j.message || 'Could not send the code.'), 'phone', r.status);
        return { phone: who.phone };
      },
      confirmPhone: async function (phone, code) {
        var who = ident(phone);
        try { await auth('verify', { type: 'phone_change', phone: who.phone, token: String(code || '').replace(/\D/g, '') }); }
        catch (e) { if (e.code === 'network') throw e; throw ApiError('That code is not right, or it expired. Check it, or send a new one.', 'bad_code', 400); }
        return { phone: who.phone };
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
        var rows = await rest('caller_ids?user_id=eq.' + uid() + '&status=eq.verified&order=verified_at.desc&limit=10&select=id,phone_e164,status,twilio_caller_id_sid');
        // The Dialess number has a row here too: the user's own number comes first.
        return rows.filter(function (r) { return r.twilio_caller_id_sid !== 'dialess'; })[0] || rows[0] || null;
      },
      startVerify: async function (phone) {
        var j = await srv('POST', '/caller-ids', { phone: phone });
        return { id: j.caller_id.id, code: j.validation_code, verified: !!j.already_verified };
      },
      checkVerify: async function (id) {
        var j = await srv('GET', '/caller-ids/' + id);
        return j.caller_id.status;
      },
      // opts.hold: one of several places called at once, so the AI asks to hold instead of booking.
      draft: function (text, to, business, replaces, callLanguage, opts) {
        return srv('POST', '/calls/draft', { follow_up_of: (opts && opts.followUpOf) || undefined, intent: (opts && opts.intent) || undefined, said: (opts && opts.said) || undefined, hold_only: opts && opts.hold ? true : undefined, request_text: text, to: to, business_name: business || undefined, replaces: replaces || undefined, call_language: callLanguage || undefined });
      },
      schedule: async function (id, at) { return (await srv('POST', '/calls/' + id + '/schedule', { at: at, tz: myZone() })).call; },
      unschedule: async function (id) { return (await srv('DELETE', '/calls/' + id + '/schedule')).call; },
      patchCall: async function (id, patch) { return (await srv('PATCH', '/calls/' + id, patch)).call; },
      confirm: function (id) { return srv('POST', '/calls/' + id + '/confirm'); },
      answer: function (id, text) { return srv('POST', '/calls/' + id + '/answer', { answer: text }); },
      hint: function (id, text) { return srv('POST', '/calls/' + id + '/hint', { text: text }); },
      // The app has no in-app voice line: Dialess rings the user's own phone and puts them on the call.
      takeover: function (id) { return srv('POST', '/calls/' + id + '/takeover', { mode: 'phone' }); },
      handback: function (id) { return srv('POST', '/calls/' + id + '/handback'); },
      end: function (id) { return srv('POST', '/calls/' + id + '/end'); },
      retry: async function (id, inMinutes, fromDialess) { return (await srv('POST', '/calls/' + id + '/retry', { in_minutes: inMinutes || undefined, from_dialess: fromDialess || undefined })).call; },
      markDone: async function (id) { return (await srv('POST', '/calls/' + id + '/mark-done')).call; },
      callback: async function (id, body) { return (await srv('POST', '/calls/' + id + '/callback', body)).call; },
      // The chat: the same card again, as a new call under the earlier one (now, or in a few minutes).
      again: async function (id, opts) { opts = opts || {}; return (await srv('POST', '/calls/' + id + '/again', { in_minutes: opts.inMinutes || undefined, from_dialess: opts.fromDialess || undefined })).call; },
      deleteHistory: function () { return srv('DELETE', '/history'); },
      deleteAccount: async function () { await srv('DELETE', '/account'); drop(); },
      deleteCall: function (id) { return srv('DELETE', '/calls/' + id); },
      callerIds: async function () { return (await srv('GET', '/caller-ids')).caller_ids || []; },
      billing: function () { return srv('GET', '/billing'); },
      callPrice: function (id) { return srv('GET', '/calls/' + encodeURIComponent(id) + '/price'); },
      topup: function (cents, returnTo) { return srv('POST', '/billing/checkout', { amount_cents: cents, return_to: returnTo }); },
      syncTopup: function (id) { return srv('POST', '/billing/checkout/' + encodeURIComponent(id) + '/sync'); },
      identity: function () { return srv('GET', '/identity'); },
      // Dialess for business: account type, the AI receptionist, its calls and inbox
      setAccountType: function (type, name) { return srv('POST', '/account/type', { account_type: type, business_name: name }); },
      business: function () { return srv('GET', '/business'); },
      saveBusiness: function (patch) { return srv('PATCH', '/business', patch); },
      bizNumber: function () { return srv('POST', '/business/number'); },
      bizCalls: async function (n) { return (await srv('GET', '/business/calls?limit=' + (n || 50))).calls || []; },
      bizCall: function (id) { return srv('GET', '/business/calls/' + encodeURIComponent(id)); },
      deleteBizCall: function (id) { return srv('DELETE', '/business/calls/' + encodeURIComponent(id)); },
      bizRequests: async function (status) { return (await srv('GET', '/business/requests?status=' + (status || 'open'))).requests || []; },
      setRequest: function (id, status) { return srv('PATCH', '/business/requests/' + encodeURIComponent(id), { status: status }); },
      bizSimulate: function () { return srv('POST', '/business/simulate'); },
      startIdentity: function (returnTo) { return srv('POST', '/identity/start', { return_to: returnTo }); },
      syncIdentity: function () { return srv('POST', '/identity/sync'); },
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
          rest('calls?user_id=eq.' + uid() + '&select=id,parent_call_id,business_name,to_e164,goal,request_text,status,outcome,scheduled_for,call_language,created_at,agent_notes&order=created_at.desc&limit=200'),
          rest('results?user_id=eq.' + uid() + '&select=call_id,headline,status_line&order=created_at.desc&limit=200')
        ]);
        var byId = {};
        got[1].forEach(function (r) { byId[r.call_id] = r; });
        return got[0].map(function (c) { return Object.assign({}, c, { headline: byId[c.id] ? byId[c.id].headline : null }); });
      }
    };
  }

  // ------------------------------------------------------------------ demo
  function demoBackend(opts) {
    var session = store.get('dialess-demo-session');
    var profile = { id: 'demo', display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', theme: 'light', show_original: true, default_max_fee_eur: 0, call_language: 'auto',
      fallback_answers: [], caller_id_mode: 'own' };
    // Demo profile and verified number survive an app restart.
    Object.assign(profile, store.get('dialess-demo-profile') || {});
    var callerId = store.get('dialess-demo-callerid');
    var calls = {}, events = {}, results = {}, offers = {};
    // Demo business: the receptionist's settings, a few incoming calls and requests to look at.
    var allDay = { 0: [], 1: [['09:00', '18:00']], 2: [['09:00', '18:00']], 3: [['09:00', '18:00']], 4: [['09:00', '18:00']], 5: [['09:00', '18:00']], 6: [['10:00', '14:00']] };
    var biz = { name: '', receptionist_on: false, phone_e164: null, greeting: '', about: '', services: '', faq: '', address: '', website: '', languages: ['lt', 'en'], hours: allDay,
      timezone: 'Europe/Vilnius', transfer_phone: null, transfer_when: 'open', take_messages: true, take_bookings: true, booking_note: '', notify_push: true, notify_sms: false, notify_phone: null };
    var ago = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
    var rcalls = [
      { id: 'rc-demo-1', from_e164: '+37069876543', caller_name: 'Greta', status: 'finished', outcome: 'answered', topic: 'Saturday hours', summary: 'Greta asked if you are open on Saturday. The AI said 10:00–14:00.', started_at: ago(50), duration_s: 41, cost_cents: 18,
        transcript: [{ t: 0, speaker: 'ai', original: 'Laba diena! Jums atsiliepia dirbtinio intelekto asistentas – Baltic Cuts. Pokalbis užrašomas tekstu, garsas neįrašomas. Kuo galiu padėti?', translated: 'Hello! You are speaking with the AI assistant of Baltic Cuts. The call is transcribed to text; the audio is not recorded. How can I help?' },
          { t: 7, speaker: 'caller', original: 'Ar dirbate šeštadienį?', translated: 'Are you open on Saturday?' }, { t: 10, speaker: 'ai', original: 'Taip, šeštadienį dirbame nuo 10 iki 14 valandos.', translated: 'Yes, on Saturday we are open from 10:00 to 14:00.' }] },
      { id: 'rc-demo-2', from_e164: '+37061112233', caller_name: 'Tomas', status: 'finished', outcome: 'message', topic: 'Lost earring', summary: 'Tomas thinks his wife left an earring at the salon yesterday and asks you to call back.', started_at: ago(180), duration_s: 63, cost_cents: 27, transcript: [] },
      { id: 'rc-demo-3', from_e164: '+37064445566', caller_name: null, status: 'finished', outcome: 'missed', topic: null, summary: 'Missed: the receptionist is switched off.', started_at: ago(1440), duration_s: 4, cost_cents: 0, transcript: [] }
    ];
    var rreqs = [{ id: 'rq-demo-1', call_id: 'rc-demo-2', kind: 'message', caller_name: 'Tomas', caller_phone: '+37061112233', text: 'His wife may have left a gold earring at the salon yesterday. Please call back.', urgent: false, status: 'new', created_at: ago(180), handled_at: null }];
    function bizGaps(b) {
      var g = [];
      if (!String(b.name || '').trim()) g.push('Add the business name.');
      if (!String(b.about || '').trim() && !String(b.services || '').trim() && !String(b.faq || '').trim()) g.push('Tell the receptionist about the business: what you do, services and prices, or common questions.');
      if (!b.phone_e164) g.push('Get your Dialess number.');
      return g;
    }
    function bizFirst() {
      var lang = biz.languages[0] || 'lt';
      var first = lang === 'lt' ? 'Laba diena! Jums atsiliepia dirbtinio intelekto asistentas – {b}. Pokalbis užrašomas tekstu, garsas neįrašomas.' : 'Hello, this is the AI assistant at {b}. The call is transcribed to text; the audio is not recorded.';
      return first.replace('{b}', biz.name || 'this business') + ' ' + (biz.greeting || (lang === 'lt' ? 'Kuo galiu padėti?' : 'How can I help you?'));
    }
    function bizView() {
      var gaps = bizGaps(biz);
      return { business: clone(biz), gaps: gaps, live: biz.receptionist_on && !!biz.phone_e164, agent_ready: true, open_now: true, can_transfer_now: !!biz.transfer_phone,
        first_message: bizFirst(), number_pretty: biz.phone_e164 ? '+1 339 555 0100' : null, numbers_available: true,
        pricing: { currency: 'usd', per_minute_cents: 25, transfer_per_minute_cents: 50, monthly_cents: 1500, text: '$0.25 a minute while the AI talks, $0.50 a minute after a transfer, and $15.00 a month for your number.' },
        counts: { new_requests: rreqs.filter(function (q) { return q.status === 'new'; }).length, calls_today: rcalls.filter(function (c) { return new Date(c.started_at).toDateString() === new Date().toDateString(); }).length, calls_week: rcalls.length },
        balance_cents: balance(), balance_text: '$' + (balance() / 100).toFixed(2) };
    }
    // Demo balance: $2.00 welcome credit, $1.10 a minute, top-ups are added at once (no payment).
    var PRICE = 110, ledger = [{ id: 'w', kind: 'welcome', amount_cents: 200, note: 'Welcome credit', at: new Date().toISOString() }];
    function balance() { return ledger.reduce(function (s, l) { return s + l.amount_cents; }, 0); }
    function billingNow() {
      var b = balance();
      return { enabled: true, payments: true, test_mode: true, demo: true, currency: 'usd', balance_cents: b, price_per_minute_cents: PRICE, price_from_cents: 40, billing_step_seconds: 60,
        prices: [{ prefix: '+3706', label: 'Lithuanian mobile', cents: PRICE }, { prefix: '+370', label: 'Lithuanian landline', cents: 60 }], min_start_cents: 40,
        minutes_left: Math.floor(b * 60 / PRICE / 60), can_call: b >= 40, packs_cents: [1000, 2500, 5000], min_topup_cents: 1000, max_topup_cents: 50000, ledger: ledger.slice().reverse() };
    }
    var waiters = {}, stopped = {};
    var seq = 0, n = 0;
    // How long the AI waits for your answer before saying "I'll call you back". ?ask=8 shortens it for recording.
    var ASK_TIMEOUT_S = Math.max(5, Math.min(60, +(opts && opts.askTimeout) || 30));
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
        scheduled_for: null, confirmed_at: null, started_at: null, ended_at: null, duration_s: null, created_at: iso()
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
        reasons: ok ? [] : ['Outside your limits.'], label: fmt(startLocal) + ' · ' + provider + (fee ? ' · +$' + fee + ' fee' : '') };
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
        var cost = Math.ceil((calls[callId].duration_s || 0) * PRICE / 60);
        if (cost > 0) ledger.push({ id: 'c' + callId, kind: 'call', amount_cents: -cost, call_id: callId, note: 'Call to ' + (calls[callId].business_name || 'business') + ' · ' + calls[callId].duration_s + ' s', at: iso() });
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
      // The script is written in Lithuanian and English. In another call language the disclosure line is
      // shown in that language; other lines show only the translation (the demo has no script for them).
      var say = async function (speaker, lt, en, pause) {
        var lang = c.call_language || 'lt';
        var orig = lang === 'lt' ? lt : lang === 'en' ? en : null;
        if (lang !== 'lt' && speaker === 'ai' && /^Laba diena! Aš esu dirbtinio/.test(lt)) orig = Lang.disclosure(lang, name);
        ev(callId, { kind: 'turn', speaker: speaker, text_original: orig, text_user_lang: en });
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
        if (c.agent_notes.script) return await runRestaurant(callId, say, guard);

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
      if (/^release/i.test(pick.label || '')) {
        await say('ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu ' + (c.agent_notes.user_name_genitive_lt || name) + ' vardu. Pokalbis užrašomas tekstu.',
          'Good afternoon! I’m an AI assistant calling on behalf of ' + name + '. The call is transcribed to text.', 2200);
        await say('ai', 'Ačiū, kad palaikėte staliuką, bet radome vietą kitur. Galite jį atlaisvinti.', 'Thank you for holding the table, but we found a place elsewhere. You can release it.');
        await say('business', 'Supratau, atlaisvinu. Geros šventės!', 'Understood, I’ll release it. Enjoy the evening!');
        await say('ai', 'Ačiū, geros dienos!', 'Thank you, have a good day!', 900);
        return finish(callId, { outcome: 'done', status_line: 'Hold released · thanked them', headline: 'Hold released',
          details: { business: c.business_name, summary: 'I told them you booked elsewhere, so they can give the table to someone else.' },
          limit_checks: [{ label: 'Nothing booked here, nothing to pay', ok: true }], readback: { done: false } });
      }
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

    // Three restaurants at once (the Valentine's Day demo). Each asks to hold a table; the user picks one.
    var RESTAURANTS = {
      r1: { lt: 'Ąžuolo', full: true },
      r2: { lt: 'Lino', q: { en: 'Valentine’s set menu (€65 per person) or à la carte?', lt: 'Ar norėsite Valentino dienos meniu (65 € asmeniui), ar užsisakysite iš meniu?',
        options: ['À la carte', 'Set menu, €65'] }, time: '19:30', note: 'Window table' },
      r3: { lt: 'Rūtos', q: { en: 'Any allergies, or anything special for the evening?', lt: 'Ar yra alergijų, gal paruošti ką nors ypatingo?',
        options: ['No allergies', 'One vegetarian', 'It’s a surprise, add a candle'] }, time: '20:00', note: 'Quiet corner table' }
    };
    async function runRestaurant(callId, say, guard) {
      var c = calls[callId], name = profile.display_name;
      var R = RESTAURANTS[c.agent_notes.script] || RESTAURANTS.r3;
      var w = c.limits.time_windows[0] || { from: valentines() + 'T19:00', to: valentines() + 'T20:30' };
      var dayIso = w.from.slice(0, 10);
      // Offered times sit inside the user's window: 30 and 60 minutes after it opens.
      var addMin = function (hhmm, n) { var t = +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) + n; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
      if (R.time) R = Object.assign({}, R, { time: addMin(w.from.slice(11, 16), c.agent_notes.script === 'r2' ? 30 : 60) });
      await say('ai', 'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu ' + (c.agent_notes.user_name_genitive_lt || name) + ' vardu. Pokalbis užrašomas tekstu, garsas neįrašomas. Norėčiau rezervuoti staliuką dviem vasario 14-ajai, vakarui.',
        'Good afternoon! I’m an AI assistant calling on behalf of ' + name + '. The call is transcribed to text, audio is not recorded. I’d like to book a table for two on 14 February, in the evening.', 2600 + Math.random() * 900);
      if (R.full) {
        await say('business', 'Vasario 14-ąją nuo 19 iki 20:30 viskas užimta. Galiu pasiūlyti tik 21:30.', 'On 14 February everything is booked from 19:00 to 20:30. I can only offer 21:30.', 2300);
        offer(callId, dayIso + 'T21:30', c.business_name, 0);
        await say('ai', 'Ačiū, pasitikslinsiu ir, jei tiks, paskambinsiu atgal.', 'Thank you, I’ll check and call back if it suits.');
        await say('business', 'Gerai, geros dienos.', 'Okay, have a good day.', 900);
        return finish(callId, { outcome: 'needs_ok', status_line: 'Only 21:30 · outside your times', headline: 'Full 19:00–20:30, only 21:30 left',
          details: { business: c.business_name, summary: 'They are full in your time window. 21:30 is free, but it is outside your times.' }, next_steps: [] });
      }
      await say('business', 'Vasario 14-ąją? Akimirką, pažiūrėsiu.', '14 February? One moment, let me check.', 1600);
      await say('business', R.q.lt, R.q.en, 900);
      await say('ai', 'Akimirką, pasitikslinsiu su ja.', 'One moment, I’m checking with her.', 600);
      set(callId, { status: 'waiting_for_user' });
      var q = ev(callId, { kind: 'question', speaker: 'ai', text_user_lang: R.q.en, text_original: R.q.lt,
        meta: { options: R.q.options.concat(["I don't know"]), status: 'waiting', timeout_s: ASK_TIMEOUT_S * 2, asked_at: iso() } });
      var answer = await new Promise(function (resolve) {
        var t = setTimeout(function () { delete waiters[callId]; resolve(null); }, ASK_TIMEOUT_S * 2000);
        waiters[callId] = function (a) { clearTimeout(t); delete waiters[callId]; resolve(a); };
      });
      q.meta = Object.assign({}, q.meta, { status: answer ? 'answered' : 'expired', answer: answer });
      set(callId, { status: 'in_call' });
      await guard(500);
      var setMenu = /set menu|65/i.test(answer || '');
      if (answer && !/don.?t know/i.test(answer)) await say('ai', setMenu ? 'Taip, Valentino dienos meniu.' : /carte/i.test(answer) ? 'Užsisakysime iš meniu.' : 'Ačiū. ' + answer + '.', setMenu ? 'Yes, the Valentine’s set menu.' : /carte/i.test(answer) ? 'We’ll order à la carte.' : 'Thank you. ' + answer + '.');
      var start = dayIso + 'T' + R.time;
      await say('business', 'Turiu ' + R.time + ' staliuką dviem' + (R.note === 'Window table' ? ' prie lango' : ' ramiame kampe') + '.', 'I have a table for two at ' + R.time + (R.note === 'Window table' ? ' by the window.' : ' in a quiet corner.'), 1300);
      offer(callId, start, c.business_name, 0);
      await say('ai', 'Puiku. Ar galite palaikyti jį 30 minučių? Ji renkasi iš kelių vietų ir netrukus patvirtinsiu.', 'Great. Could you hold it for 30 minutes? She is choosing between a few places, and I’ll confirm shortly.');
      await say('business', 'Gerai, palaikysiu 30 minučių.', 'Okay, I’ll hold it for 30 minutes.');
      await say('ai', 'Ačiū, netrukus paskambinsiu!', 'Thank you, I’ll call back shortly!', 900);
      var r = needsOk(c, 'Table held · ' + fmt(start));
      r.status_line = 'Held for 30 min · inside your limits';
      r.hold_until = '30 minutes';
      r.details = { business: c.business_name, note: R.note + (setMenu ? ' · set menu €65 pp' : ''), summary: 'A table for two at ' + R.time + ' is held for 30 minutes. Nothing is booked until you pick it.' };
      return finish(callId, r);
    }
    function valentines() {
      var d = new Date(), y = d.getFullYear();
      if (d.getMonth() > 1 || (d.getMonth() === 1 && d.getDate() > 14)) y += 1;
      return y + '-02-14';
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
          details: { business: 'Bike shop Ratas', note: 'No booking needed, just come in', summary: 'The shop is open on Saturday from 10:00 to 16:00. A brake repair costs €25.',
            answers: [{ question: 'Open on Saturday', answer: '10:00–16:00' }, { question: 'Price of a brake repair', answer: '€25' }] },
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
      if (/\b(table|restaurant|dinner|valentin)/i.test(text)) return restaurantCard(text, business);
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
    function restaurantCard(text, business) {
      var ans = (/answers?:([\s\S]*)$/i.exec(text) || [])[1] || '';
      var all = text;
      var clarify = [];
      var hasTime = /\b\d{1,2}[:.]\d{2}\b|\b\d{1,2} ?(am|pm)\b|any time/i.test(all);
      var hasBudget = /€|\beur\b|budget|no limit|any price/i.test(all);
      var hasPeople = /\b(two|three|four|2|3|4|couple|for me and)\b|people/i.test(all);
      if (!hasTime) clarify.push({ question: 'What time should the table be?', options: ['18:00–19:00', '19:00–20:30', 'Any time 18:00–21:00'] });
      if (!hasPeople) clarify.push({ question: 'How many people?', options: ['2', '3', '4'] });
      if (!hasBudget) clarify.push({ question: 'Budget per person?', options: ['Up to €50', 'Up to €80', 'No limit'] });
      var v = valentines();
      var tm = /(\d{1,2})[:.](\d{2})\s*[–-]\s*(\d{1,2})[:.](\d{2})/.exec(all);
      var from = tm ? tm[1].padStart(2, '0') + ':' + tm[2] : '19:00', to = tm ? tm[3].padStart(2, '0') + ':' + tm[4] : '20:30';
      var budget = (/(up to €\d+|no limit)/i.exec(ans) || [])[1];
      var people = (/\b(\d)\b(?! ?[:.€])/.exec(ans) || [])[1] || '2';
      return { blocked: false, call: {
        business_name: business || 'Restaurant',
        goal: 'Book a table for ' + people + ' on ' + fmt(v + 'T' + from).split(',')[0] + ', between ' + from + ' and ' + to,
        goal_lt: 'Rezervuoti staliuką ' + people + ' asmenims vasario 14 d. nuo ' + from + ' iki ' + to,
        share_fields: [{ label: 'Name', value: profile.display_name }, { label: 'Party', value: people + ' people' }],
        limits: { time_windows: [{ from: v + 'T' + from, to: v + 'T' + to }], max_extra_fee_eur: 0, other_provider_ok: true, current_provider: null,
          must_keep: [budget ? 'Budget ' + budget.toLowerCase() + ' per person' : 'Ask to hold the table, don’t book until I pick'].concat(budget ? ['Ask to hold the table, don’t book until I pick'] : []) },
        agent_notes: { user_name_genitive_lt: profile.display_name === 'Amara Okafor' ? 'Amaros Okafor' : profile.display_name, missing_info: clarify.map(function (q) { return q.question; }), clarify: clarify,
          script: /ąžuol|azuol/i.test(business || '') ? 'r1' : /lin/i.test(business || '') ? 'r2' : /rūt|rut/i.test(business || '') ? 'r3' : null }
      } };
    }
    // Usual business hours (Mon–Fri 8–18, Sat 10–14), the same rule as the server.
    var HOURS = [null, ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['10:00', '14:00']];
    function wd(local) { var m = local.split(/[-T]/); return new Date(+m[0], +m[1] - 1, +m[2]).getDay(); }
    function openAt(local) { var h = HOURS[wd(local)], t = local.slice(11, 16); return !!h && t >= h[0] && t < h[1]; }
    function nextOpen(local) {
      var date = local.slice(0, 10), t = local.slice(11, 16);
      for (var i = 0; i < 8; i++) {
        var h = HOURS[wd(date + 'T00:00')];
        if (h && t < h[1]) return date + 'T' + (t < h[0] ? h[0] : t);
        var m = date.split('-'), d = new Date(+m[0], +m[1] - 1, +m[2] + 1);
        date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); t = '00:00';
      }
      return local;
    }
    function localNow() { var d = new Date(); return day(0) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
    // Dials a draft by itself at that time (the demo has no server, so this page has to stay open).
    function planCall(api, cid, when) {
      set(cid, { scheduled_for: when.toISOString() });
      var wait = when - Date.now();
      if (wait < 2147483647) setTimeout(function () { if (calls[cid] && calls[cid].status === 'draft' && calls[cid].scheduled_for === when.toISOString()) { set(cid, { scheduled_for: null }); api.confirm(cid).catch(function () {}); } }, wait);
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
      accountPhone: function () { return later({ phone: store.get('dialess-demo-phone'), confirmed: !!store.get('dialess-demo-phone') }); },
      addPhone: function (phone) { var n = e164(phone); if (!n.e164) return Promise.reject(ApiError('Enter your full mobile number, for example +370 612 34 567.', 'bad_login', 400)); return later({ phone: n.e164, demoCode: '123456' }); },
      confirmPhone: function (phone, code) {
        if (String(code).replace(/\D/g, '') !== '123456') return Promise.reject(ApiError('That code is not right. In the demo it is 123456.', 'bad_code', 400));
        store.set('dialess-demo-phone', phone); return later({ phone: phone });
      },
      sendCode: function (phone) { var n = e164(phone); if (!n.e164) return Promise.reject(ApiError('Enter your full mobile number, for example +370 612 34 567.', 'bad_login', 400)); return later({ phone: n.e164, demoCode: '123456' }); },
      verifyCode: function (phone, code) {
        if (String(code).replace(/\D/g, '') !== '123456') return Promise.reject(ApiError('That code is not right. In the demo it is 123456.', 'bad_code', 400));
        session = { user: { id: 'demo', email: 'amara@example.com' } }; store.set('dialess-demo-session', session);
        var pn = e164(phone); if (pn.e164) store.set('dialess-demo-phone', pn.e164);
        return later({ isNew: true });
      },
      signOut: async function () { session = null; store.del('dialess-demo-session'); store.del('dialess-demo-profile'); store.del('dialess-demo-callerid'); },
      getProfile: function () { return later(clone(profile)); },
      updateProfile: function (patch) { Object.assign(profile, patch); store.set('dialess-demo-profile', profile); return later(clone(profile)); },
      getCallerId: function () { return later(callerId ? clone(callerId) : null); },
      startVerify: function (phone) {
        var n2 = e164(phone);
        if (!n2.e164) return Promise.reject(ApiError('Enter your full mobile number, for example +370 612 34 567.', 'invalid_number', 400));
        var pending = { id: 'demo-cid', phone_e164: n2.e164, status: 'pending' };
        setTimeout(function () { pending.status = 'verified'; callerId = pending; store.set('dialess-demo-callerid', pending); }, 5000);
        this._pending = pending;
        return later({ id: pending.id, code: '482913', verified: false });
      },
      checkVerify: function () { return later(this._pending ? this._pending.status : 'failed'); },
      draft: function (text, to, business, replaces, callLanguage, opts) {
        if (replaces && calls[replaces] && calls[replaces].status === 'draft') { delete calls[replaces]; delete events[replaces]; delete offers[replaces]; }
        var prev = opts && opts.followUpOf ? calls[opts.followUpOf] : null;
        // A question (not a call): answered in the chat, with an offer to make a call card.
        if (!(opts && opts.intent === 'call') && !String(to || '').replace(/[^0-9]/g, '') && /\?\s*$/.test(text) && !/\b(call|phone|book|ring)\b/i.test(text)) {
          var q = newCall({ request_text: maskCards(text), status: 'blocked', outcome: 'blocked', parent_call_id: prev ? prev.id : null,
            agent_notes: { chat: true, title: 'Coffee near you', user_said: prev ? maskCards(text) : undefined,
              reply: 'Two places close to you: Kavinė Pupa, Universiteto g. 4, about 200 m away, open until 20:00, and Caffeine Roasters, Pilies g. 10, about 450 m, open until 21:00. In the demo these are made up.\nShould I call Kavinė Pupa and ask if they have a free table now?',
              offer: 'Call Kavinė Pupa', call_request: 'Call Kavinė Pupa (+370 5 210 1500) and ask if they have a free table for one now.' } });
          return new Promise(function (r) { setTimeout(function () { r({ call: clone(q), chat: true }); }, 900); });
        }
        if (prev && !String(to || '').replace(/[^0-9]/g, '')) { to = prev.to_e164; business = business || prev.business_name; }
        // No number: in demo mode the "AI" finds a made-up place for the request.
        if (!String(to || '').replace(/[^0-9]/g, '')) { to = '+370 5 210 1500'; business = business || (/pizz|pica/i.test(text) ? 'Pizzeria Napoli' : 'Vilnius city info'); }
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
        var c = newCall(Object.assign({ request_text: masked, to_e164: num.e164, call_language: Lang.pick(callLanguage || profile.call_language, num.e164) }, card.call));
        if (prev) { c.parent_call_id = prev.id; c.agent_notes = Object.assign({}, c.agent_notes, { user_said: (opts && opts.said) || masked }); }
        var cl = (c.agent_notes && c.agent_notes.clarify) || [];
        return new Promise(function (r) { setTimeout(function () { r({ call: clone(c), blocked: false, missing_info: cl.map(function (q) { return q.question; }), clarify: cl }); }, 900); });
      },
      schedule: function (cid, at) {
        var c = calls[cid];
        if (!c || c.status !== 'draft') return Promise.reject(ApiError('Only a call that has not started can be scheduled.', 'not_draft', 409));
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at || '')) return Promise.reject(ApiError('Pick a date and a time.', 'bad_time', 400));
        if (at <= localNow()) return Promise.reject(ApiError('Pick a time in the future.', 'in_past', 400));
        var m = at.split(/[-T:]/), when = new Date(+m[0], +m[1] - 1, +m[2], +m[3], +m[4]);
        ev(cid, { kind: 'system', text_user_lang: 'Scheduled for ' + fmt(at), meta: { type: 'scheduled', at: at } });
        planCall(this, cid, when);
        return later(clone(c));
      },
      unschedule: function (cid) {
        var c = calls[cid];
        if (!c || c.status !== 'draft') return Promise.reject(ApiError('The call already started.', 'not_draft', 409));
        set(cid, { scheduled_for: null });
        return later(clone(c));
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
        if (patch.call_language !== undefined) {
          if (CALL_LANGS.indexOf(patch.call_language) < 0) return Promise.reject(ApiError('That call language is not available.', 'bad_language', 400));
          c.call_language = patch.call_language;
        }
        if (patch.business_name !== undefined) c.business_name = patch.business_name;
        if (patch.caller_id_id !== undefined) c.caller_id_id = patch.caller_id_id;
        if (patch.limits) c.limits = Object.assign({}, c.limits, patch.limits);
        return later(clone(c));
      },
      confirm: function (cid) {
        var c = calls[cid];
        if (!c || c.status !== 'draft') return Promise.reject(ApiError('This call was already confirmed.', 'not_draft', 409));
        var local = profile.caller_id_mode === 'local';
        if (balance() < PRICE) return Promise.reject(ApiError('Your balance is $' + (balance() / 100).toFixed(2) + '. Add money to make a call (this call costs $1.10 a minute).', 'insufficient_balance', 402));
        set(cid, { status: 'confirmed', confirmed_at: iso(), scheduled_for: null });
        ev(cid, { kind: 'system', text_user_lang: 'Calling ' + c.business_name + (callerId ? ' from your number' : ' from the Dialess number'), meta: { type: 'dialing' } });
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
        ev(cid, { kind: 'takeover', speaker: 'user', text_user_lang: 'You took over · you speak to them directly', meta: { direction: 'takeover' } });
        return later({ simulated: true, token: null });
      },
      handback: function (cid) {
        set(cid, { speaking: 'ai' });
        ev(cid, { kind: 'takeover', speaker: 'ai', text_user_lang: 'The AI is back on the call', meta: { direction: 'handback' } });
        return later({ ok: true });
      },
      retry: function (cid, inMinutes) {
        var c = calls[cid];
        if (!c || c.status !== 'finished' || c.outcome !== 'failed') return Promise.reject(ApiError('Only a call that failed can be tried again.', 'not_failed', 409));
        Object.assign(c, { status: 'draft', outcome: null, confirmed_at: null, started_at: null, ended_at: null, duration_s: null, scheduled_for: null });
        delete results[cid]; events[cid] = []; offers[cid] = [];
        if (inMinutes) planCall(this, cid, new Date(Date.now() + inMinutes * 60000));
        return later(clone(c));
      },
      markDone: function (cid) {
        var c = calls[cid];
        if (!c || c.status !== 'finished' || c.outcome !== 'unsure') return Promise.reject(ApiError('Only an unsure result can be marked as all good.', 'not_unsure', 409));
        c.outcome = 'done';
        if (results[cid]) { results[cid].outcome = 'done'; results[cid].status_line = 'Done · you checked it'; }
        return later(clone(c));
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
        var c = newCall({ parent_call_id: cid, request_text: p.request_text, business_name: p.business_name, to_e164: p.to_e164, call_language: p.call_language,
          goal: p.goal + '. Call back: ' + (pick.label || ''), goal_lt: p.goal_lt, share_fields: p.share_fields,
          limits: Object.assign({}, p.limits, pick.start ? { time_windows: [{ from: pick.start, to: pick.start }] } : {}),
          agent_notes: Object.assign({}, p.agent_notes, { pick: pick, user_said: body.answer || pick.label || '' }), status: 'confirmed', confirmed_at: iso() });
        ev(c.id, { kind: 'system', text_user_lang: 'Calling ' + c.business_name + ' back' + (callerId ? ' from your number' : ' from the Dialess number'), meta: { type: 'dialing' } });
        runCall(c.id).catch(function (e) { console.error(e); });
        return later(clone(c));
      },
      again: function (cid, opts) {
        opts = opts || {};
        var p = calls[cid];
        if (!p || p.status !== 'finished') return Promise.reject(ApiError('Only a finished call can be made again.', 'not_finished', 409));
        var notes = Object.assign({}, p.agent_notes); delete notes.clarify; delete notes.pick; delete notes.user_said;
        notes.user_said = opts.inMinutes ? 'Try again in ' + opts.inMinutes + ' minutes' : opts.fromDialess ? 'Call from the Dialess number' : 'Try again';
        var c = newCall({ parent_call_id: cid, request_text: p.request_text, business_name: p.business_name, to_e164: p.to_e164, call_language: p.call_language,
          goal: p.goal, goal_lt: p.goal_lt, share_fields: p.share_fields, limits: clone(p.limits), agent_notes: notes });
        if (opts.inMinutes) { planCall(this, c.id, new Date(Date.now() + opts.inMinutes * 60000)); return later(clone(c)); }
        return this.confirm(c.id).then(function () { return clone(calls[c.id]); });
      },
      callerIds: function () {
        return later([].concat(callerId ? [clone(callerId)] : [], [{ id: 'demo-dialess', phone_e164: '+13392307521', status: 'verified', twilio_caller_id_sid: 'dialess' }]));
      },
      deleteCall: function (cid) {
        if (calls[cid] && live(calls[cid])) return Promise.reject(ApiError('End the call first.', 'call_in_progress', 409));
        delete calls[cid]; delete events[cid]; delete results[cid]; delete offers[cid];
        return later({ deleted: 1 });
      },
      deleteAccount: async function () { calls = {}; events = {}; results = {}; offers = {}; session = null; store.del('dialess-demo-session'); return later({ ok: true }); },
      deleteHistory: function () {
        var open = Object.keys(calls).filter(function (k) { return live(calls[k]); });
        if (open.length) return Promise.reject(ApiError('End the call in progress first.', 'call_in_progress', 409));
        var count = Object.keys(calls).length;
        calls = {}; events = {}; results = {}; offers = {};
        return later({ deleted: count });
      },
      billing: function () { return later(clone(billingNow())); },
      topup: function (cents) {
        ledger.push({ id: 't' + Date.now(), kind: 'topup', amount_cents: cents, note: 'Top-up $' + (cents / 100).toFixed(2) + ' (demo, no payment)', at: iso() });
        return later({ id: null, url: null, demo: true });
      },
      syncTopup: function () { return later({ paid: true, added: false, billing: clone(billingNow()) }); },
      callPrice: function () { return later({ price_per_minute_cents: PRICE, billing_step_seconds: 60, min_start_cents: PRICE }); },
      identity: function () { return later({ enabled: false, required: false, verified: false, status: 'none', name: null, error: null }); },
      setAccountType: function (type, name) {
        profile.account_type = type; if (name) { profile.business_name = name; biz.name = biz.name || name; }
        return later({ profile: clone(profile), business: type === 'business' ? clone(biz) : null });
      },
      business: function () {
        if (profile.account_type !== 'business') return Promise.reject(ApiError('Switch to a business account in Settings first.', 'not_business', 403));
        return later(clone(bizView()));
      },
      saveBusiness: function (patch) {
        if (patch.transfer_phone !== undefined) patch.transfer_phone = patch.transfer_phone ? '+' + String(patch.transfer_phone).replace(/\D/g, '') : null;
        if (patch.notify_phone !== undefined) patch.notify_phone = patch.notify_phone ? '+' + String(patch.notify_phone).replace(/\D/g, '') : null;
        var next = Object.assign({}, biz, patch);
        if (patch.receptionist_on && bizGaps(next).length) return Promise.reject(ApiError(bizGaps(next).join(' '), 'setup_incomplete', 409));
        biz = next; if (patch.name) profile.business_name = patch.name;
        return later(clone(bizView()));
      },
      bizNumber: function () {
        if (!biz.phone_e164) biz.phone_e164 = '+13395550100'; // the demo doesn't charge the monthly fee
        return later(clone(bizView()));
      },
      bizCalls: function (n) { return later(clone(rcalls.slice().sort(function (a, b) { return a.started_at < b.started_at ? 1 : -1; }).slice(0, n || 50))); },
      bizCall: function (cid) {
        var c = rcalls.filter(function (x) { return x.id === cid; })[0];
        if (!c) return Promise.reject(ApiError('Call not found', 'not_found', 404));
        return later(clone({ call: c, requests: rreqs.filter(function (q) { return q.call_id === cid; }) }));
      },
      deleteBizCall: function (cid) { rcalls = rcalls.filter(function (x) { return x.id !== cid; }); return later({ deleted: 1 }); },
      bizRequests: function (status) {
        var list = rreqs.filter(function (q) { return status === 'open' ? q.status === 'new' : true; }).sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
        return later(clone(list));
      },
      setRequest: function (rid, status) {
        var q = rreqs.filter(function (x) { return x.id === rid; })[0];
        if (q) { q.status = status; q.handled_at = status === 'new' ? null : iso(); }
        return later({ request: clone(q) });
      },
      bizSimulate: function () {
        var cid = id(), at = iso();
        var first = bizFirst();
        var c = { id: cid, from_e164: '+37061234567', caller_name: null, status: 'in_call', outcome: null, topic: null, summary: null, started_at: at, duration_s: null, transcript: [], language: biz.languages[0] };
        rcalls.push(c);
        setTimeout(function () {
          Object.assign(c, { status: 'finished', outcome: 'booking', caller_name: 'Jonas Petraitis', topic: 'Haircut booking', duration_s: 74, cost_cents: 31,
            summary: 'Jonas wants a haircut on Friday after 15:00, or Saturday morning. The AI said the team will confirm.',
            transcript: [
              { t: 0, speaker: 'ai', original: first, translated: null },
              { t: 6, speaker: 'caller', original: 'Laba diena, norėčiau užsiregistruoti kirpimui penktadienį po trečios.', translated: 'Hello, I\'d like to book a haircut on Friday after three.' },
              { t: 12, speaker: 'ai', original: 'Žinoma. Koks jūsų vardas? Ar galima jums paskambinti šiuo numeriu?', translated: 'Of course. What is your name? Can we call you back on this number?' },
              { t: 18, speaker: 'caller', original: 'Jonas Petraitis, taip. Jei penktadienį negalima, tinka šeštadienio rytas.', translated: 'Jonas Petraitis, yes. If Friday is not possible, Saturday morning works.' },
              { t: 28, speaker: 'ai', original: 'Ačiū, Jonai. Perduosiu prašymą, komanda patvirtins laiką. Ar dar kuo nors galiu padėti?', translated: 'Thank you, Jonas. I\'ll pass on the request and the team will confirm the time. Anything else?' },
              { t: 34, speaker: 'caller', original: 'Ne, ačiū. Viso gero.', translated: 'No, thanks. Goodbye.' }
            ] });
          rreqs.push({ id: id(), call_id: cid, kind: 'booking', caller_name: 'Jonas Petraitis', caller_phone: '+37061234567', text: 'Haircut · Friday after 15:00, or Saturday morning', service: 'Haircut', wanted_local: null, wanted_text: 'Friday after 15:00, or Saturday morning', urgent: false, status: 'new', created_at: iso(), handled_at: null });
        }, 1800);
        return later({ call: clone(c) });
      },
      startIdentity: function () { return later({ id: null, url: null }); },
      syncIdentity: function () { return later({ enabled: false, required: false, verified: false, status: 'none', name: null, error: null }); },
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
  async function init(opts) {
    opts = opts || {};
    var cfg = null;
    var serverUrl = String(opts.serverUrl || '').trim().replace(/\/+$/, '');
    if (!opts.demo && serverUrl) {
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var t = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : null;
      try {
        var r = await fetch(serverUrl + '/app-config.json', { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
        if (r.ok) cfg = Object.assign({ apiUrl: serverUrl }, await r.json());
      } catch (e) { /* not reachable */ }
      if (t) clearTimeout(t);
      // Offline at start-up: use the last config, so a signed-in user stays signed in.
      if (cfg && cfg.supabaseUrl) store.set('dialess-server-config', cfg);
      else cfg = store.get('dialess-server-config');
      if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) throw ApiError('Could not reach the Dialess server at ' + serverUrl + '. Check your connection.', 'network', 0);
    }
    var backend = cfg ? liveBackend(cfg) : demoBackend(opts);
    backend.config = cfg || {};
    return backend;
  }

  export { init, store, Lang, ApiError };
