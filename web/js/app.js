// Dialess website: views and behaviour. Data comes from window.Api (see api.js).
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers
  var P = {
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    'phone-off': '<path d="M10.7 13.3a16 16 0 0 1-2.7-3.4L9.3 8.6a2 2 0 0 0 .5-2.1c-.3-.9-.6-1.8-.7-2.8A2 2 0 0 0 7.1 2h-3a2 2 0 0 0-2 2.2 19.8 19.8 0 0 0 3.1 8.6M22 2 2 22M18.6 13.3c.5.2 1 .3 1.5.4a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/>',
    'mic-off': '<path d="M2 2l20 20M9 9v2a3 3 0 0 0 5 2.2M15 9.3V5a3 3 0 0 0-5.7-1.3M19 10v1a7 7 0 0 1-.6 2.9M5 10v1a7 7 0 0 0 11 5.7M12 18v4"/>',
    send: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    'volume-off': '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    chev: '<path d="M9 18l6-6-6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    euro: '<path d="M18 7a6 6 0 1 0 0 10M4 10h10M4 14h10"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    chevd: '<path d="M6 9l6 6 6-6"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
    msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    brief: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>',
    plane: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    sim: '<path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><rect x="8" y="11" width="8" height="7" rx="1"/>'
  };
  function ico(n, cls) { return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || '') + '</svg>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, el) { return (el || document).querySelector(sel); }

  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var RU_DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  var RU_MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  function ru() { return !!(window.DialessI18n && window.DialessI18n.lang() === 'ru'); }
  function dayMonth(wd, day, mon) { return ru() ? RU_DAYS[wd] + ', ' + day + ' ' + RU_MONTHS[mon] : DAYS[wd] + ' ' + day + ' ' + MONTHS[mon]; }
  function fmtLocal(local) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local || '');
    if (!m) return local || '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return dayMonth(d.getUTCDay(), +m[3], +m[2] - 1) + ', ' + m[4];
  }
  function fmtWindow(w) {
    if (!w || !w.from || !w.to) return '';
    if (w.from === w.to) return fmtLocal(w.from).replace(/, (\d\d:\d\d)$/, ', <b>$1</b>');
    if (w.from.slice(0, 10) === w.to.slice(0, 10)) return fmtLocal(w.from).replace(/, (\d\d:\d\d)$/, ', <b>$1 – ' + esc(w.to.slice(11, 16)) + '</b>');
    return fmtLocal(w.from) + ' – ' + fmtLocal(w.to);
  }
  function pretty(e164) {
    var s = String(e164 || '');
    if (s.indexOf('+370') !== 0 || s.length !== 12) return s;
    var r = s.slice(4);
    if (r[0] === '6') return '+370 ' + r.slice(0, 3) + ' ' + r.slice(3, 5) + ' ' + r.slice(5);
    if (r[0] === '5') return '+370 5 ' + r.slice(1, 4) + ' ' + r.slice(4);
    return '+370 ' + r.slice(0, 2) + ' ' + r.slice(2, 5) + ' ' + r.slice(5);
  }
  function initials(name) {
    var w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase();
  }
  function mmss(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function durText(s) { s = Math.round(s || 0); var mn = ru() ? ' мин ' : ' min ', sc = ru() ? ' с' : ' s'; return s >= 60 ? Math.floor(s / 60) + mn + (s % 60) + sc : s + sc; }
  function whenText(isoStr) {
    if (!isoStr) return '';
    var d = new Date(isoStr), now = new Date();
    var t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return (ru() ? 'сегодня ' : 'today ') + t;
    return dayMonth(d.getDay(), d.getDate(), d.getMonth()) + ', ' + t;
  }
  function localInput(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function schedText(isoStr) { return fmtLocal(localInput(new Date(isoStr))); }
  function isToday(isoStr) { return new Date(isoStr).toDateString() === new Date().toDateString(); }

  var LANGS = [['en', 'English', 'English'], ['lt', 'Lietuvių', 'Lithuanian'], ['uk', 'Українська', 'Ukrainian'], ['ru', 'Русский', 'Russian'], ['pl', 'Polski', 'Polish'],
    ['be', 'Беларуская', 'Belarusian'], ['de', 'Deutsch', 'German'], ['fr', 'Français', 'French'], ['es', 'Español', 'Spanish'], ['it', 'Italiano', 'Italian'],
    ['pt', 'Português', 'Portuguese'], ['tr', 'Türkçe', 'Turkish'], ['ar', 'العربية', 'Arabic'], ['hi', 'हिन्दी', 'Hindi'], ['ur', 'اردو', 'Urdu'], ['bn', 'বাংলা', 'Bengali'],
    ['zh', '中文', 'Chinese'], ['ja', '日本語', 'Japanese'], ['ko', '한국어', 'Korean'], ['vi', 'Tiếng Việt', 'Vietnamese'], ['fil', 'Filipino', 'Filipino'], ['uz', 'Oʻzbekcha', 'Uzbek'],
    ['kk', 'Қазақша', 'Kazakh'], ['ka', 'ქართული', 'Georgian'], ['az', 'Azərbaycanca', 'Azerbaijani'], ['lv', 'Latviešu', 'Latvian'], ['et', 'Eesti', 'Estonian'],
    ['yo', 'Yorùbá', 'Yoruba'], ['ig', 'Igbo', 'Igbo'], ['ha', 'Hausa', 'Hausa']];
  var Lang = window.DialessApi.Lang;
  function nativeName(code) { var l = LANGS.filter(function (x) { return x[0] === code; })[0]; return l ? l[1] : code; }
  function callLang(c) { return (c && c.call_language) || 'lt'; }
  function callLangOptions(cur, withAuto) {
    return (withAuto ? '<option value="auto"' + (cur === 'auto' ? ' selected' : '') + '>Automatic</option>' : '') +
      Lang.CALL_LANGS.map(function (code) { return '<option value="' + code + '"' + (code === cur ? ' selected' : '') + '>' + esc(nativeName(code)) + ' · ' + esc(langName(code)) + '</option>'; }).join('');
  }
  function langName(code) { var l = LANGS.filter(function (x) { return x[0] === code; })[0]; return l ? l[2] : 'English'; }

  var STATUS = {
    done: ['ok', 'Done'], needs_ok: ['warn', 'Needs OK'], unsure: ['warn', 'Unsure'], failed: ['bad', 'Failed'], blocked: ['bad', 'Blocked'],
    chat: ['info', 'Answered'], draft: ['info', 'Draft'], scheduled: ['info', 'Scheduled'], live: ['bad live', 'Live'], writing: ['info', 'Finishing']
  };
  function phaseOf(c) {
    if (c.status === 'draft') return 'draft';
    if (c.status === 'blocked') return 'blocked';
    if (c.status === 'confirmed' || c.status === 'ringing') return 'calling';
    if (c.status === 'in_call' || c.status === 'waiting_for_user') return 'live';
    if (c.status === 'ended') return 'writing';
    return 'result';
  }
  function statusKey(c) { if (c.agent_notes && c.agent_notes.chat) return 'chat'; var p = phaseOf(c); if (p === 'draft' && c.scheduled_for) return 'scheduled'; return p === 'result' ? (c.outcome || 'failed') : (p === 'calling' || p === 'live') ? 'live' : p; }
  function pill(c) { var s = STATUS[statusKey(c)] || STATUS.draft; return '<span class="pill ' + s[0] + '">' + s[1] + '</span>'; }

  // ---------------------------------------------------------------- state
  var S = { profile: null, callerId: null, calls: [], route: { name: 'home' }, view: null, edit: null, pick: null, extra: {}, afterVerify: null, layout: null, draftText: '' };
  var Api = null;
  var store = window.DialessApi.store;
  var timers = { poll: null, tick: null, verify: null, toast: null };
  var Voice = { device: null, call: null, muted: false };

  function firstName() { return ((S.profile && S.profile.display_name) || '').trim().split(/\s+/)[0] || 'there'; }
  function showOriginal() { return !S.profile || S.profile.show_original !== false; }
  // Calls always can start: without a verified number of your own they come from the Dialess number.
  function localMode() { return false; }
  function canCall() { return true; }
  function presets() { return []; }
  function ownNumber() { return !!(S.callerId && S.callerId.twilio_caller_id_sid !== 'dialess'); }
  function fromText() { return ownNumber() ? 'your number ' + pretty(S.callerId.phone_e164) : 'the Dialess number'; }
  // New calls start in the language of your previous call; it can be changed on the call card.
  function lastCallLang() { var c = (S.calls || []).filter(function (x) { return x.call_language; })[0]; return c ? c.call_language : undefined; }
  // The picture people pick after creating an account (kept in this browser).
  var AVATARS = ['user', 'spark', 'sun', 'moon', 'globe', 'msg', 'phone', 'shield', 'bell', 'pin', 'cal', 'brief'];
  function avatarKey() { return 'dialess-avatar:' + ((S.profile && S.profile.id) || 'me'); }
  function userAvatar(cls) {
    var a = store.get(avatarKey());
    return a ? '<span class="avatar round pic ' + (cls || '') + '">' + ico(a) + '</span>' : '<span class="avatar round ' + (cls || '') + '">' + esc(initials((S.profile && S.profile.display_name) || 'You')) + '</span>';
  }
  function avatarGrid() {
    var cur = store.get(avatarKey());
    return '<div class="avatars">' + AVATARS.map(function (a) { return '<button class="avatar-opt' + (a === cur ? ' sel' : '') + '" data-act="pick-avatar" data-a="' + a + '" aria-label="' + a + '">' + ico(a) + '</button>'; }).join('') + '</div>';
  }

  // ---------------------------------------------------------------- dictation (speech to text, browser Web Speech API)
  var SPEECH_LANG = { en: 'en-GB', lt: 'lt-LT', uk: 'uk-UA', ru: 'ru-RU', pl: 'pl-PL', be: 'be-BY', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', tr: 'tr-TR',
    ar: 'ar-SA', hi: 'hi-IN', ur: 'ur-PK', bn: 'bn-IN', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', vi: 'vi-VN', fil: 'fil-PH', uz: 'uz-UZ', kk: 'kk-KZ', ka: 'ka-GE', az: 'az-AZ',
    lv: 'lv-LV', et: 'et-EE', yo: 'yo-NG', ig: 'ig-NG', ha: 'ha-NG' };
  var Dict = { rec: null, btn: null, field: null };
  function micBtn(target, cls) {
    return '<button type="button" class="mic-btn ' + (cls || '') + '" data-act="mic" data-target="' + target + '" title="Speak instead of typing" aria-label="Speak instead of typing">' + ico('mic', 'sm') + '</button>';
  }
  function stopDictation() {
    if (Dict.rec) { try { Dict.rec.stop(); } catch (e) { /* already stopped */ } }
    if (Dict.btn) Dict.btn.classList.remove('rec');
    document.querySelectorAll('.talk.rec').forEach(function (x) { x.classList.remove('rec'); });
    Dict.rec = null; Dict.btn = null; Dict.field = null;
    document.querySelectorAll('.talk .talk-label').forEach(function (x) { x.textContent = 'Tap and say what you need'; });
  }
  function startDictation(btn) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast('Speaking needs Chrome, Edge or Safari. You can type instead.');
    if (Dict.btn === btn) return stopDictation();
    stopDictation();
    var form = btn.closest('form');
    var field = (form && form.querySelector(btn.dataset.target)) || document.querySelector(btn.dataset.target);
    if (!field) return;
    var rec = new SR();
    rec.lang = SPEECH_LANG[(S.profile && S.profile.app_language) || 'en'] || 'en-GB';
    rec.interimResults = true; rec.continuous = true;
    var base = field.value ? field.value.replace(/\s+$/, '') + ' ' : '';
    rec.onresult = function (e) {
      var text = '';
      for (var i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      field.value = base + text.replace(/^\s+/, '');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Allow the microphone to speak your request.');
      else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Could not hear that. Try again or type.');
      stopDictation();
    };
    rec.onend = function () { if (Dict.rec === rec) stopDictation(); };
    Dict.rec = rec; Dict.btn = btn; Dict.field = field;
    btn.classList.add('rec');
    if (btn.classList.contains('talk')) { var lab = $('.talk-label', btn); if (lab) lab.textContent = 'Listening… tap to stop'; }
    field.focus();
    try { rec.start(); } catch (e) { stopDictation(); }
  }

  // ---------------------------------------------------------------- notifications (the clinic asked something while you were away)
  var notified = {};
  function notify(callId, title, body) {
    if (notified[callId]) return;
    notified[callId] = true;
    try {
      if (window.Notification && Notification.permission === 'granted') {
        var n = new Notification(title, { body: body, icon: 'logo.svg', tag: 'dialess-' + callId });
        n.onclick = function () { window.focus(); go('call/' + callId); n.close(); };
      }
    } catch (e) { /* some browsers only allow notifications from a service worker */ }
    var old = $('.notif'); if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'notif'; el.setAttribute('role', 'alert');
    el.innerHTML = '<div class="badge-ic warn sm">' + ico('bell') + '</div><div class="grow"><b>' + esc(title) + '</b><div class="small">' + esc(body) + '</div></div>' +
      '<button class="btn primary small" data-act="notif-open" data-id="' + esc(callId) + '">Answer</button><button class="icon-btn ghost" data-act="notif-close" aria-label="Dismiss">' + ico('x', 'sm') + '</button>';
    document.body.appendChild(el);
  }
  // Push notifications: "They asked you a question" and "Done: …" arrive even when Dialess is closed.
  // Asked once, on a tap (Confirm), then the browser's subscription is sent to the server on every visit.
  function askNotifyPermission() {
    try {
      if (window.Notification && Notification.permission === 'default') Notification.requestPermission().then(function (p) { if (p === 'granted') setupPush(); });
    } catch (e) { /* not supported */ }
  }
  function b64ToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); var r = atob(s + '==='.slice((s.length + 3) % 4)); var a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  async function setupPush() {
    try {
      if (Api.mode !== 'live' || !Api.pushKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification || Notification.permission !== 'granted') return;
      var reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(await Api.pushKey()) });
      await Api.pushSubscribe(JSON.parse(JSON.stringify(sub)));
    } catch (e) { console.warn('push setup failed', e); }
  }
  // The question the business asked that you did not answer during the call, if any.
  function pendingQuestion(b) {
    if (!b || !b.result || b.result.outcome !== 'needs_ok') return null;
    return b.events.filter(function (e) {
      return e.kind === 'question' && e.meta && (e.meta.status === 'expired' || /don.?t know|call (them )?back|not now/i.test(e.meta.answer || ''));
    }).pop() || null;
  }

  // ---------------------------------------------------------------- phone keyboard
  // iOS Safari doesn't shrink the page when the keyboard opens; it only shrinks the visual viewport.
  // Size the app to the visible area so the request box and buttons stay above the keyboard.
  (function () {
    var vv = window.visualViewport;
    if (!vv) return;
    var root = document.documentElement;
    function fit() {
      var open = window.innerHeight - vv.height > 120;
      root.classList.toggle('kb-open', open);
      if (open) {
        root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
        if (window.scrollY) window.scrollTo(0, 0); // Safari scrolls the whole page up; keep the shell in place
        var a = document.activeElement;
        if (a && /^(TEXTAREA|INPUT)$/.test(a.nodeName) && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
      } else root.style.removeProperty('--vvh');
    }
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
  })();

  // ---------------------------------------------------------------- theme
  function resolveTheme(t) { return t === 'dark' || (t !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; }
  function currentTheme() { return store.get('dialess-theme') || 'light'; }
  function applyTheme() {
    var th = resolveTheme(currentTheme());
    document.documentElement.setAttribute('data-theme', th);
    var m = document.querySelector('meta[name="theme-color"]'); // browser bars and overscroll match the theme
    if (m) m.setAttribute('content', th === 'dark' ? '#0F0F0E' : '#F7F6F3');
  }
  function setTheme(t, quiet) {
    store.set('dialess-theme', t);
    applyTheme();
    if (!quiet && Api && Api.getSession()) Api.updateProfile({ theme: t }).catch(function () {});
  }
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ---------------------------------------------------------------- toast, modal, busy
  function toast(msg) {
    var old = $('.toast'); if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(timers.toast);
    timers.toast = setTimeout(function () { t.remove(); }, 4200);
  }
  function modal(html) {
    closeModal();
    var m = document.createElement('div');
    m.className = 'modal-back'; m.setAttribute('data-act', 'modal-close');
    m.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(m);
  }
  function closeModal() { var m = $('.modal-back'); if (m) m.remove(); }
  function fail(e) {
    console.error(e);
    if (e && e.code === 'unauthorized') { toast(e.message); go('welcome'); return; }
    if (e && e.code === 'insufficient_balance') { loadBilling(); return lowBalanceModal(e.message); }
    if (e && e.code === 'id_required') { if (S.identity) S.identity.required = true; return go('id'); }
    toast((e && e.message) || 'Something went wrong.');
  }
  async function busy(el, fn) {
    if (!el || el.disabled) return;
    el.disabled = true;
    try { return await fn(); } finally { el.disabled = false; }
  }
  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || 'Copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { toast(text); });
    else toast(text);
  }

  // ---------------------------------------------------------------- routing
  function parseRoute() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    if (p[0] === 'call' && p[1]) return { name: 'call', id: p[1] };
    if (p[0] === 'group' && p[1]) return { name: 'group', id: p[1] };
    if (p[0] === 'business') return { name: 'business', sub: ['setup', 'inbox', 'calls', 'call'].indexOf(p[1]) >= 0 ? p[1] : '', id: p[2] };
    if (p[0] === 'history' || p[0] === 'settings' || p[0] === 'welcome' || p[0] === 'scheduled' || p[0] === 'balance' || p[0] === 'phone') return { name: p[0] };
    if (p[0] === 'id') return { name: 'id' };
    if (p[0] === 'setup') return { name: 'setup', step: p[1] === 'number' ? 'number' : p[1] === 'avatar' ? 'avatar' : p[1] === 'type' ? 'type' : 'language' };
    return { name: 'home' };
  }
  function go(path) {
    var h = '#/' + path;
    if (location.hash === h || (path === '' && (location.hash === '' || location.hash === '#/'))) onRoute();
    else location.hash = h;
  }
  function stopTimers() {
    clearTimeout(timers.poll); clearInterval(timers.tick); clearInterval(timers.verify);
    timers.poll = timers.tick = timers.verify = null;
  }

  function layout(kind) {
    if (S.layout === kind) return;
    S.layout = kind;
    var app = $('#app');
    if (kind === 'bare') { app.innerHTML = '<div id="main"></div>'; return; }
    var note = Api.mode === 'demo' ? 'Demo mode: this plays a scripted dentist call in your browser. Nothing is dialled.'
      : Api.simulate ? 'Simulation: calls are scripted by the server. Nothing is dialled.' : '';
    app.innerHTML = '<div class="shell"><aside class="side" id="side"></aside><div class="maincol">' +
      (note ? '<div class="banner">' + ico('alert', 'sm') + esc(note) + '</div>' : '') +
      '<div class="topbar-m"><div class="grow"><a class="wordmark" href="#/" data-act="new-call" title="New call"><span class="mark"></span>Dialess</a>' +
      '<button class="menu-link" data-act="drawer-open" aria-label="Scheduled calls and history">' + ico('menu') + '</button></div>' +
      '<a class="new-chat" href="#/" data-act="new-call" title="New call" aria-label="New call">' + ico('edit', 'sm') + '</a>' +
      '<a class="bal-chip" href="#/balance" title="Balance" data-bal-chip><span>' + esc(balText()) + '</span></a>' +
      '<a href="#/settings" title="Settings" id="topavatar">' + userAvatar('sm') + '</a></div>' +
      '<main class="main" id="main"></main></div></div>';
  }

  async function onRoute() {
    stopTimers();
    stopDictation();
    closeModal();
    S.route = parseRoute();
    if (S.route.name !== 'welcome' && window.DialessFx) DialessFx.stop();
    var prevView = S.view;
    S.view = null; S.edit = null; S.pick = null;
    if (S.route.name !== 'call' && window.DialessListen) DialessListen.update(null);
    if (!Api.getSession()) {
      if (S.route.name !== 'welcome') return go('welcome');
      layout('bare');
      return renderWelcome('signup');
    }
    if (S.route.name === 'welcome') return go('');
    if (!S.profile) await loadMe();
    else if (S.route.name !== 'balance') loadBilling();
    if (S.route.name === 'setup') { layout('bare'); return renderSetup(); }
    if (S.route.name === 'id') { layout('bare'); return renderId(); }
    // New accounts verify an ID before anything else (settings and balance stay open).
    if (needsId() && ['settings', 'balance'].indexOf(S.route.name) < 0) return go('id');
    layout('shell');
    renderSide();
    if (S.route.name === 'home') return renderHome();
    if (S.route.name === 'history') return renderHistory();
    if (S.route.name === 'scheduled') return renderScheduled();
    if (S.route.name === 'phone') return renderPhone();
    if (S.route.name === 'settings') return renderSettings();
    if (S.route.name === 'balance') return renderBalance();
    if (S.route.name === 'business') return renderBusiness();
    if (S.route.name === 'call') { if (S.pendingSchedule === S.route.id) { S.edit = 'schedule'; S.pendingSchedule = null; } return openCall(S.route.id, prevView); }
    if (S.route.name === 'group') return openGroup(S.route.id);
  }

  async function loadMe() {
    var got = await Promise.all([Api.getProfile(), Api.getCallerId(), Api.listCalls(), Api.identity ? Api.identity().catch(function () { return null; }) : null]);
    S.profile = got[0] || {};
    S.identity = got[3];
    if (S.profile.app_language) window.DialessI18n && window.DialessI18n.set(S.profile.app_language);
    S.callerId = got[1];
    S.calls = got[2];
    loadBilling();
    if (S.profile.theme && !store.get('dialess-theme')) setTheme(S.profile.theme, true);
    setupPush();
  }
  async function refreshList() {
    try { S.calls = await Api.listCalls(); renderSide(); } catch (e) { /* the list is not critical */ }
  }

  // ---------------------------------------------------------------- welcome and setup
  // First page. Phone first: number → Next → SMS code → you're in. Email + password stays as a fallback.
  function renderWelcome(mode) {
    var demo = Api.mode === 'demo';
    var L = S.login || (S.login = { step: 'phone', phone: '' });
    var form;
    if (L.step === 'code') {
      form = '<div class="h2">Enter the code</div>' +
        '<p class="sub" style="margin:8px 0 20px">We sent a 6-digit code by SMS to <b data-no-i18n>' + esc(pretty(L.phone)) + '</b>.' + (demo ? ' In the demo it is <b>123456</b>.' : '') + '</p>' +
        '<form data-form="phone-code"><label class="field"><span>Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456" required autofocus></label>' +
        '<button class="btn primary big block" style="margin-top:16px">Continue</button></form>' +
        '<p class="small center" style="margin-top:16px"><a class="link" href="#" data-act="code-resend">Send a new code</a> · <a class="link" href="#" data-act="login-step" data-step="phone">Change number</a></p>';
    } else if (L.step === 'email') {
      var up = L.emailMode === 'signup';
      form = '<div class="h2">' + (up ? 'Create your account' : 'Welcome back') + '</div>' +
        '<form data-form="' + (up ? 'signup' : 'signin') + '" style="margin-top:18px">' +
        (up ? '<label class="field"><span>Your name</span><input name="name" autocomplete="name" placeholder="Amara Okafor" required></label>' : '') +
        '<label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" placeholder="you@example.com" required></label>' +
        '<label class="field"><span>Password</span><input name="password" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '" minlength="6" placeholder="At least 6 characters" required></label>' +
        '<button class="btn primary big block" style="margin-top:16px">' + (up ? 'Create account' : 'Sign in') + '</button></form>' +
        '<p class="small center" style="margin-top:16px">' + (up
          ? 'Already have an account? <a class="link" href="#" data-act="auth-mode" data-mode="signin">Sign in</a>'
          : 'New here? <a class="link" href="#" data-act="auth-mode" data-mode="signup">Create an account</a>') +
        '<br><a class="link" href="#" data-act="login-step" data-step="phone">Use my phone number instead</a></p>';
    } else {
      form = '<div class="h2">Get started</div>' +
        '<p class="sub" style="margin:8px 0 20px">Enter your phone number. We text you a code, and you\'re in.</p>' +
        '<form data-form="phone-start">' + phoneField('Your phone number', L.phone || '', true) +
        '<button class="btn primary big block" style="margin-top:16px">' + ico('msg') + 'Send me a code</button></form>' +
        '<p class="small center" style="margin-top:16px"><a class="link" href="#" data-act="auth-mode" data-mode="signin">Sign in with email</a> · <a class="link" href="#" data-act="auth-mode" data-mode="signup">Create an account with email</a></p>';
    }
    $('#main').innerHTML = '<div class="welcome"><section class="pitch">' +
      '<div class="wordmark"><span class="mark"></span>Dialess</div>' +
      '<h1>Type what you need.<br>An AI makes the call.</h1>' +
      '<p>Dialess phones clinics, salons and offices for you, anywhere in the world, in their language, and tells you what was agreed in yours.</p>' +
      '<ul><li>' + ico('check') + 'Says it is an AI, and that the call is transcribed, in its first sentence</li><li>' + ico('check') + 'Only agrees inside the limits you set</li>' +
      '<li>' + ico('check') + 'Shows your own number, and never records audio</li></ul>' +
      '<div class="foot">You watch the call live, in your language.</div></section>' +
      '<section class="auth"><div class="auth-box">' + form +
        '<p class="small center legal-note" style="margin-top:18px;color:var(--muted)">By continuing you agree to the <a class="link" href="/terms.html" target="_blank" rel="noopener">Terms</a> and the <a class="link" href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a>.</p></div></section>' +
      (window.DialessLanding ? '<button class="scroll-down" data-act="scroll-down" aria-label="Scroll down to see how it works">' + ico('chevd') + '</button>' : '') + '</div>' +
      (window.DialessLanding ? DialessLanding.html() : '');
    if (window.DialessLanding) DialessLanding.mount();
    if (window.DialessFx) DialessFx.start();
  }

  function renderSetup() {
    var step = S.route.step;
    var html;
    if (step === 'language') {
      var cur = (S.profile && S.profile.app_language) || 'en';
      var needName = !(S.profile && S.profile.display_name) && !needsId();
      html = '<div class="small" style="font-weight:700">Step 1 of ' + (needsId() ? 4 : 3) + '</div>' +
        (needName ? '<div class="h2" style="margin-top:6px">What\'s your name?</div><p class="sub" style="margin:8px 0 12px">The AI says it calls on your behalf.</p>' +
          '<label class="field"><span>Your name</span><input id="setup-name" autocomplete="name" placeholder="Amara Okafor"></label><div style="height:22px"></div>' : '') +
        '<div class="h2" style="margin-top:6px">Which language do you read?</div>' +
        '<p class="sub" style="margin:8px 0 18px">You type and read in this language. On the call, the AI speaks the business\'s language, and you can choose it on each call.</p>' +
        '<div class="langs">' + LANGS.map(function (l) {
          return '<button class="lang' + (l[0] === cur ? ' sel' : '') + '" data-act="pick-lang" data-code="' + l[0] + '"><b data-no-i18n>' + esc(l[1]) + '</b><span>' + esc(l[2]) + '</span></button>';
        }).join('') + '</div>' +
        '<p class="small" style="margin-top:12px">Menus, call transcripts and results will all be in your language.</p>' +
        '<button class="btn primary big block" style="margin-top:18px" data-act="lang-next">Continue</button>';
    } else if (step === 'type') {
      var t = S.pickType || (isBiz() ? 'business' : 'personal');
      var opt = function (k, icon, title, text) {
        return '<button class="option' + (t === k ? ' sel' : '') + '" data-act="pick-type" data-t="' + k + '"><div class="badge-ic info sm">' + ico(icon) + '</div><div class="grow"><b>' + title + '</b><div class="small">' + text + '</div></div><span class="radio' + (t === k ? ' on' : '') + '"></span></button>';
      };
      html = '<div class="small" style="font-weight:700">Step 2 of ' + (needsId() ? 4 : 3) + '</div>' +
        '<div class="h2" style="margin-top:6px">How will you use Dialess?</div>' +
        '<p class="sub" style="margin:8px 0 18px">You can change this later in Settings.</p>' +
        '<div class="stack">' + opt('personal', 'user', 'For myself', 'The AI makes phone calls for you: doctors, landlords, offices, in their language.') +
        opt('business', 'brief', 'For my business', 'Everything above, plus an AI receptionist that answers your business\'s phone, takes bookings and messages, and puts hard calls through to you.') + '</div>' +
        (t === 'business' ? '<label class="field" style="margin-top:16px"><span>Business name</span><input id="setup-biz" maxlength="120" placeholder="Baltic Cuts" value="' + esc((S.profile && S.profile.business_name) || '') + '"></label>' : '') +
        '<button class="btn primary big block" style="margin-top:18px" data-act="type-next">Continue</button>';
    } else if (step === 'avatar') {
      html = '<div class="small" style="font-weight:700">Step 3 of ' + (needsId() ? 4 : 3) + '</div><div class="h2" style="margin-top:6px">Pick your picture</div>' +
        '<p class="sub" style="margin:8px 0 18px">It shows at the top. Click it any time to open your settings.</p>' +
        '<div id="avatar-grid">' + avatarGrid() + '</div>' +
        '<button class="btn primary big block" style="margin-top:22px" data-act="setup-done">Continue</button>';
    } else {
      html = '<div class="h2" style="margin-top:6px">Show your own number on calls</div>' +
        '<p class="sub" style="margin:8px 0 18px">Optional. Businesses then see your number and can call you back directly. To check it\'s yours, we call you once and you type a code on the keypad. Until then, calls show the Dialess number.</p>' +
        '<div id="verify">' + verifyForm() + '</div>' +
        '<div class="notice info" style="margin-top:16px">' + ico('shield') + '<div>Your number is only used as caller ID for calls you confirm. Nothing is ever dialled without your click on <b>Confirm</b>.</div></div>' +
        '<p class="small center" style="margin-top:16px"><a class="link" href="#" data-act="verify-skip">I\'ll do this later</a></p>';
    }
    $('#main').innerHTML = '<div class="onboard"><div class="onboard-box"><div class="wordmark" style="margin-bottom:28px;padding:0"><span class="mark"></span>Dialess</div>' + html + '</div></div>';
  }
  // ---------------------------------------------------------------- ID check (new accounts)
  function needsId() { return !!(S.identity && S.identity.required); }
  function renderId() {
    var id = S.identity || {};
    var body;
    if (id.verified) {
      body = '<div class="h2" style="margin-top:6px">You\'re verified</div>' +
        '<p class="sub" style="margin:8px 0 18px">The AI introduces you on calls as <b data-no-i18n>' + esc(id.name || '') + '</b>, the name on your ID.</p>' +
        '<button class="btn primary big block" data-act="id-continue">Continue</button>';
    } else if (id.status === 'processing') {
      body = '<div class="h2" style="margin-top:6px">Checking your ID</div>' +
        '<p class="sub" style="margin:8px 0 18px">This usually takes a minute or two. You can leave this page open.</p>' +
        '<div class="center" style="padding:10px"><span class="pill live info">Checking</span></div>';
      clearInterval(timers.verify);
      timers.verify = setInterval(function () { syncId(false); }, 5000);
    } else {
      body = '<div class="small" style="font-weight:700">' + (id.required ? 'Last step' : 'Optional') + '</div>' +
        '<div class="h2" style="margin-top:6px">Verify your ID</div>' +
        '<p class="sub" style="margin:8px 0 18px">Dialess only makes calls for real people. Take a photo of your passport, ID card or driving licence, and a quick selfie. It takes about a minute.</p>' +
        (id.error ? '<div class="notice bad" style="margin-bottom:14px">' + ico('alert') + '<div>' + esc(id.error) + '</div></div>' : '') +
        '<button class="btn primary big block" data-act="id-start">' + ico('shield') + (id.status === 'requires_input' && !id.error ? 'Continue verifying' : id.error ? 'Try again' : 'Verify my ID') + '</button>' +
        '<div class="notice info" style="margin-top:16px">' + ico('lock') + '<div>The AI will use the first and last name on your ID, and you can\'t change it later. Your ID photos are checked and kept by Stripe, our verification partner. Dialess only keeps your name. Deleting your account deletes them too.</div></div>' +
        (!id.required ? '<p class="small center" style="margin-top:16px"><a class="link" href="#/settings">Not now</a></p>' : '<p class="small center" style="margin-top:16px"><a class="link" href="#/settings">Settings</a> · <a class="link" href="#" data-act="signout">Sign out</a></p>');
    }
    $('#main').innerHTML = '<div class="onboard"><div class="onboard-box"><div class="wordmark" style="margin-bottom:28px;padding:0"><span class="mark"></span>Dialess</div>' + body + '</div></div>';
  }
  async function syncId(loud) {
    try {
      var before = S.identity && S.identity.status;
      S.identity = await Api.syncIdentity();
      if (S.identity.verified) { S.profile = (await Api.getProfile()) || S.profile; clearInterval(timers.verify); }
      if (S.route.name === 'id' && (loud || S.identity.status !== before)) renderId();
    } catch (e) { if (loud) fail(e); }
  }
  // Stripe sends the user back to /?idcheck=done#/id. Read the result right away, then tidy the address.
  async function handleIdReturn() {
    if (!/[?&]idcheck=/.test(location.search)) return;
    try { history.replaceState(null, '', location.pathname + (location.hash || '#/id')); } catch (e) {}
    await syncId(true);
  }

  function verifyForm() {
    return '<form data-form="verify">' + phoneField('Your mobile number', store.get('dialess-login-phone') || '') +
      '<button class="btn primary big block" style="margin-top:14px">' + ico('phone') + 'Call me with a code</button></form>';
  }
  function verifyWaiting(code) {
    var digits = String(code || '').split('').map(function (d) { return '<span>' + esc(d) + '</span>'; }).join('');
    return '<div class="card center" style="padding:24px 16px"><span class="pill live info">Calling you now</span>' +
      '<p style="margin:14px 0;font-weight:600">Answer the call and type this code<br>on your phone keypad</p><div class="code">' + digits + '</div>' +
      '<p class="small" style="margin-top:14px">Didn\'t get a call? <a class="link" href="#" data-act="verify-again">Try again</a></p></div>';
  }
  function afterVerified() {
    S.callerChoices = null; S.callerChoicesLoading = false;
    clearInterval(timers.verify);
    var next = S.afterVerify; S.afterVerify = null;
    toast('Your number is verified');
    if (next) location.hash = next; else go('');
  }

  // ---------------------------------------------------------------- sidebar
  function bizSideText() {
    var d = B.data;
    if (!d) return 'Your AI receptionist';
    var n = d.counts ? d.counts.new_requests : 0;
    return (d.live ? 'Answering calls' : d.gaps.length ? 'Needs setup' : 'Off') + (n ? ' · ' + n + ' waiting' : '');
  }
  function bizSideHtml(r) {
    if (!B.data && !B.loading && Api.business) { B.loading = true; Api.business().then(function (d) { B.data = d; B.loading = false; renderSide(); }).catch(function () { B.loading = false; }); }
    var n = B.data && B.data.counts ? B.data.counts.new_requests : 0;
    return '<a class="side-sched' + (r.name === 'business' ? ' on' : '') + '" href="#/business" style="margin-bottom:8px">' + ico('phone', 'sm') + '<span class="grow"><b>Receptionist</b><span class="small">' + esc(bizSideText()) + '</span></span>' +
      (n ? '<span class="pill warn">' + n + '</span>' : '') + '</a>';
  }
  function renderSide() {
    var side = $('#side');
    if (!side) return;
    var r = S.route;
    var meta = callMeta();
    var sched = S.calls.filter(function (c) { return c.status === 'draft' && c.scheduled_for; });
    // One row per chat: its first call's title, the newest call's status.
    var openIds = r.name === 'call' && S.view && S.view.ids ? S.view.ids : [];
    var items = S.calls.filter(function (c) { return sched.indexOf(c) < 0 && isRoot(c) && !(meta[c.id] || {}).archived; })
      .sort(function (a, b) { return ((meta[b.id] || {}).pinned ? 1 : 0) - ((meta[a.id] || {}).pinned ? 1 : 0); }).slice(0, 14).map(function (root) {
      var c = lastOf(root), k = statusKey(c);
      var dot = k === 'done' ? 'ok' : (k === 'needs_ok' || k === 'unsure') ? 'warn' : (k === 'failed' || k === 'blocked') ? 'bad' : k === 'live' ? 'live' : k === 'scheduled' ? 'info' : '';
      var sub = (c.agent_notes && c.agent_notes.chat ? String(c.agent_notes.reply || '').split('\n')[0] : '') || c.headline || (k === 'scheduled' ? 'Scheduled · ' + schedText(c.scheduled_for) : k === 'draft' ? 'Draft · not called yet' : k === 'live' ? 'On the call now' : k === 'blocked' ? 'Blocked' : c.goal || '');
      return '<a class="side-item' + (r.name === 'call' && (r.id === root.id || openIds.indexOf(root.id) >= 0) ? ' on' : '') + '" href="#/call/' + esc(root.id) + '" data-call="' + esc(root.id) + '" title="Right-click to pin, rename, archive or delete">' +
        '<span class="grow"><b>' + ((meta[root.id] || {}).pinned ? ico('pin', 'sm') + ' ' : '') + esc(callTitle(root)) + '</b><span class="small">' + esc(sub) + '</span></span><span class="dot ' + dot + '" title="' + esc((STATUS[k] || [])[1] || '') + '"></span></a>';
    }).join('');
    var name = (S.profile && S.profile.display_name) || 'You';
    side.innerHTML = '<div class="side-top"><a class="wordmark" href="#/" data-act="new-call" title="New call"><span class="mark"></span>Dialess</a>' +
      '<a class="btn primary block new" href="#/" data-act="new-call">' + ico('plus', 'sm') + 'New call</a></div>' +
      '<div class="side-scroll">' + (isBiz() ? bizSideHtml(r) : '') +
        '<a class="side-sched' + (r.name === 'scheduled' ? ' on' : '') + '" href="#/scheduled">' + ico('clock', 'sm') + '<span class="grow"><b>Scheduled calls</b><span class="small">' +
          (sched.length ? sched.length + ' planned · next ' + esc(schedText(sched[0].scheduled_for)) : 'Plan a call for later') + '</span></span></a>' +
        (items ? '<div class="h3">Recent</div>' + items : '<p class="small" style="padding:14px 12px">Your calls will show up here.</p>') + '</div>' +
      '<div class="side-bottom"><a class="nav-item' + (r.name === 'history' ? ' on' : '') + '" href="#/history">' + ico('history') + 'History</a>' +
      '<a class="nav-item' + (r.name === 'balance' ? ' on' : '') + '" href="#/balance">' + ico('euro') + '<span class="grow">Balance</span><span class="small" data-bal-side>' + esc(balText()) + '</span></a>' +
      '<a class="nav-item' + (r.name === 'settings' ? ' on' : '') + '" href="#/settings">' + ico('settings') + 'Settings</a>' +
      (isBiz() ? '' : '<a class="nav-item' + (r.name === 'business' ? ' on' : '') + '" href="#/business">' + ico('brief') + 'For business</a>') +
      '<a class="side-item" href="#/settings" style="margin-top:4px">' + userAvatar('sm') + '<span class="grow"><b>' + esc(name) + '</b>' +
      '<span class="small">' + (ownNumber() ? esc(pretty(S.callerId.phone_e164)) : 'Calls from the Dialess number') + '</span></span></a></div>';
  }


  // ---------------------------------------------------------------- phone number field with a country pop-up
  var COUNTRIES = [['LT','Lithuania','370'],['LV','Latvia','371'],['EE','Estonia','372'],['MD','Moldova','373'],['UA','Ukraine','380'],['PL','Poland','48'],
    ['BY','Belarus','375'],['GE','Georgia','995'],['AM','Armenia','374'],['AZ','Azerbaijan','994'],['KZ','Kazakhstan','7'],['RU','Russia','7'],['UZ','Uzbekistan','998'],
    ['KG','Kyrgyzstan','996'],['TJ','Tajikistan','992'],['DE','Germany','49'],['GB','United Kingdom','44'],['IE','Ireland','353'],['FR','France','33'],['ES','Spain','34'],
    ['PT','Portugal','351'],['IT','Italy','39'],['NL','Netherlands','31'],['BE','Belgium','32'],['AT','Austria','43'],['CH','Switzerland','41'],['DK','Denmark','45'],
    ['SE','Sweden','46'],['NO','Norway','47'],['FI','Finland','358'],['CZ','Czechia','420'],['SK','Slovakia','421'],['HU','Hungary','36'],['RO','Romania','40'],
    ['BG','Bulgaria','359'],['GR','Greece','30'],['HR','Croatia','385'],['RS','Serbia','381'],['SI','Slovenia','386'],['TR','Turkey','90'],['IL','Israel','972'],
    ['AE','United Arab Emirates','971'],['IN','India','91'],['PK','Pakistan','92'],['BD','Bangladesh','880'],['PH','Philippines','63'],['VN','Vietnam','84'],
    ['ID','Indonesia','62'],['CN','China','86'],['JP','Japan','81'],['KR','South Korea','82'],['NG','Nigeria','234'],['GH','Ghana','233'],['KE','Kenya','254'],
    ['ZA','South Africa','27'],['EG','Egypt','20'],['US','United States','1'],['CA','Canada','1'],['MX','Mexico','52'],['BR','Brazil','55'],['AR','Argentina','54'],['AU','Australia','61']];
  function ccByIso(iso) { return COUNTRIES.filter(function (c) { return c[0] === iso; })[0]; }
  function defaultCountry() {
    var saved = store.get('dialess-cc'); if (saved && ccByIso(saved)) return ccByIso(saved);
    var reg = (navigator.language || '').split('-')[1];
    return ccByIso((reg || '').toUpperCase()) || COUNTRIES[0];
  }
  // "+37369123456" → Moldova + "69123456". Longest matching code wins.
  function splitPhone(raw) {
    var v = String(raw || '').replace(/[^\d+]/g, '');
    if (v.indexOf('00') === 0) v = '+' + v.slice(2);
    if (v.charAt(0) === '+') {
      var d = v.slice(1), best = null;
      COUNTRIES.forEach(function (c) { if (d.indexOf(c[2]) === 0 && (!best || c[2].length > best[2].length)) best = c; });
      if (best) { var pref = defaultCountry(); if (pref[2] === best[2]) best = pref; return { c: best, local: d.slice(best[2].length) }; }
    }
    return { c: defaultCountry(), local: v.replace(/\D/g, '') };
  }
  function joinPhone(code, local) {
    var d = String(local || '').replace(/\D/g, '');
    if (code !== '39') d = d.replace(/^0+/, ''); // drop the national 0 (Italy keeps it)
    if (code === '370' && /^8\d{8}$/.test(d)) d = d.slice(1); // Lithuanian 8 6xx…
    return d ? '+' + code + d : '';
  }
  function phoneField(label, value, autofocus) {
    var p = splitPhone(value);
    return '<div class="field phonefield"><span>' + esc(label) + '</span><div class="pf-row">' +
      '<button type="button" class="pf-cc" data-act="cc-pick" data-iso="' + p.c[0] + '" aria-label="Country code">+' + p.c[2] + ' ' + ico('chevd', 'sm') + '</button>' +
      '<input class="pf-local" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="612 34 567" value="' + esc(p.local) + '" required' + (autofocus ? ' autofocus' : '') + '>' +
      '<button type="button" class="icon-btn ghost" data-act="paste-phone" title="Paste" aria-label="Paste">' + ico('paste', 'sm') + '</button>' +
      '<input type="hidden" name="phone" value="' + esc(joinPhone(p.c[2], p.local)) + '"></div></div>';
  }
  function pfSync(pf) {
    var iso = pf.querySelector('.pf-cc').dataset.iso, c = ccByIso(iso) || COUNTRIES[0];
    pf.querySelector('[name=phone]').value = joinPhone(c[2], pf.querySelector('.pf-local').value);
  }
  function pfSetCountry(pf, c) {
    var b = pf.querySelector('.pf-cc');
    b.dataset.iso = c[0]; b.innerHTML = '+' + c[2] + ' ' + ico('chevd', 'sm');
    store.set('dialess-cc', c[0]);
    pfSync(pf);
  }
  // Pasted text: a full international number also picks the country; anything else keeps only digits.
  function pfFill(pf, text) {
    var t = String(text || '').trim(), v = t.replace(/[^\d+]/g, '');
    if (/^(\+|00)/.test(v)) { var p = splitPhone(v); pfSetCountry(pf, p.c); pf.querySelector('.pf-local').value = p.local; }
    else pf.querySelector('.pf-local').value = v.replace(/\D/g, '');
    pfSync(pf);
  }
  function ccModal(pf) {
    S.ccTarget = pf;
    var list = function (q) {
      q = String(q || '').toLowerCase().replace(/^\+/, '');
      return COUNTRIES.filter(function (c) { return !q || c[1].toLowerCase().indexOf(q) >= 0 || c[2].indexOf(q) === 0 || c[0].toLowerCase() === q; }).map(function (c) {
        return '<button class="option" data-act="cc-set" data-iso="' + c[0] + '"><div class="grow"><b>' + esc(c[1]) + '</b></div><span class="small">+' + c[2] + '</span></button>';
      }).join('') || '<p class="sub">No country found.</p>';
    };
    modal('<div class="h2">Country code</div><label class="field" style="margin:14px 0 10px"><span>Search</span><input id="cc-q" autocomplete="off" placeholder="Country or code"></label><div id="cc-list" class="cc-list">' + list('') + '</div>');
    var q = $('#cc-q');
    if (q) { q.addEventListener('input', function () { $('#cc-list').innerHTML = list(q.value); }); setTimeout(function () { q.focus(); }, 50); }
  }
  async function readClipboard() {
    try { return await navigator.clipboard.readText(); } catch (e) { toast('Allow paste, or long-press the field and tap Paste.'); return ''; }
  }
  // Phone fields take digits only (and a leading + on the number-to-call fields).
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || !el.matches) return;
    if (el.matches('.pf-local')) { var c = el.value.replace(/\D/g, ''); if (c !== el.value) el.value = c; pfSync(el.closest('.phonefield')); }
    else if (el.matches('input[inputmode=tel]')) { var v = el.value, k = v.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, ''); if (k !== v) el.value = k; }
  });
  document.addEventListener('paste', function (e) {
    var el = e.target;
    if (!el || !el.matches || !el.matches('.pf-local')) return;
    e.preventDefault();
    pfFill(el.closest('.phonefield'), (e.clipboardData || window.clipboardData).getData('text'));
  });

  // ---------------------------------------------------------------- home
  var EXAMPLES = ['Move my dentist visit on Wednesday to Friday afternoon. Any dentist is fine, but no extra fees.',
    'Book a table for two for Valentine’s Day dinner.',
    'Ask if they are open on Saturday and how much a brake repair costs.', 'Cancel my haircut tomorrow and ask for the next free morning.'];
  // The Valentine's example calls three restaurants at once (made-up places for the demo).
  var DEMO_PLACES = [['Restoranas Ąžuolas', '+370 5 210 1401'], ['Bistro Linas', '+370 5 210 1402'], ['Vyno namai Rūta', '+370 5 210 1403']];
  function placeRow(i, name, num) {
    return '<div class="place-row"><label class="numfield">' + ico('phone', 'sm') + '<input name="to' + i + '" inputmode="tel" placeholder="' + (i ? 'Another number' : 'Number') + '" value="' + esc(num || '') + '"' + (i === 0 ? ' required' : '') + '></label>' +
      (i ? '<button type="button" class="icon-btn ghost" data-act="remove-place" data-i="' + i + '" aria-label="Remove this place">' + ico('x', 'sm') + '</button>' : '') +
      '<input type="hidden" name="business' + i + '" value="' + esc(name || '') + '"></div>';
  }
  // Keep what was typed in the number fields when the request box is drawn again.
  function readPlaces() {
    var f = $('form[data-form=draft]');
    if (!f) return S.multiPrefill || [];
    return [0, 1, 2].map(function (i) { var t = f['to' + i], b = f['business' + i]; return t ? [b ? b.value : '', t.value] : (S.multiPrefill || [])[i] || []; });
  }
  function renderHome() {
    var demo = Api.mode === 'demo';
    var multi = S.multi;
    var n = S.placeCount || 1;
    var places = multi
      ? '<div class="places">' + [0, 1, 2].slice(0, n).map(function (i) { var d = (S.multiPrefill || [])[i] || []; return placeRow(i, d[0], d[1]); }).join('') + '</div>'
      : '<label class="numfield" title="Number to call">' + ico('phone', 'sm') + '<input name="to" inputmode="tel" placeholder="Number (optional)" value="' + esc(S.firstNumber != null ? S.firstNumber : (demo ? '+370 5 212 3456' : '')) + '"></label>' +
        '<button type="button" class="icon-btn ghost" data-act="paste-to" title="Paste" aria-label="Paste">' + ico('paste', 'sm') + '</button>' +
        (pickable().length ? '<button type="button" class="icon-btn ghost" data-act="pick-contact" title="Saved numbers" aria-label="Saved numbers">' + ico('users', 'sm') + '</button>' : '') +
        '<input type="hidden" name="business" value="' + esc(S.firstBusiness != null ? S.firstBusiness : (demo ? 'Baltic Smile Dental' : '')) + '">';
    var sched = S.calls.filter(function (c) { return c.status === 'draft' && c.scheduled_for; });
    $('#main').innerHTML = '<div class="home"><h1 class="home-title">' + (S.scheduleMode ? 'What should I call about later?' : 'What should I call about?') + '</h1>' +
      '<p class="home-sub">' + (S.scheduleMode ? 'Write it as usual. You pick the day and time next.' : 'Write it like a message. I plan the call, you tap Call, and you follow it here.') + '</p>' +
      '<form class="composer" data-form="draft"><textarea name="text" rows="1" maxlength="1000" placeholder="Move my dentist visit to Friday afternoon" required>' + esc(S.draftText) + '</textarea>' +
      '<div class="tools' + (multi ? ' multi' : '') + '">' + places +
      '<span class="grow"></span>' + micBtn('textarea[name=text]', 'lg') + '<button class="send" title="Write the call card" aria-label="Write the call card">' + ico('send') + '</button></div>' +
      '<div class="multi-toggle">' + (n < 3 ? '<button type="button" class="link small" data-act="add-place">' + ico('plus', 'sm') + ' Add another place</button>' : '') +
      (multi ? '<span class="small">Each place gets its own AI call at the same time. Questions come to you one at a time, and you pick the best answer.</span>' : '') + '</div></form>' +
      (S.billing && S.billing.enabled && !S.billing.can_call ? '<div class="notice warn" style="margin-top:22px;text-align:left">' + ico('euro') + '<div>Your balance is ' + esc(money(S.billing.balance_cents)) + '. <a class="link" href="#/balance">Add money</a> to make a call.</div></div>' : '') +
      (canCall() ? '' : '<div class="notice warn" style="margin-top:22px;text-align:left">' + ico('alert') + '<div>Calls show your own number. <a class="link" href="#/setup/number">Verify your number</a> before your first call.</div></div>') +
      (sched.length ? '<div class="h3" style="margin:26px 0 10px 4px;text-align:left">Scheduled</div><div class="list" style="text-align:left">' + sched.map(function (c) {
        return '<a class="item" href="#/call/' + esc(c.id) + '">' + ico('clock') + '<div class="grow"><b>' + esc(c.business_name || pretty(c.to_e164)) + '</b><div class="small">' + esc(c.goal || '') + '</div></div><span class="pill info">' + esc(schedText(c.scheduled_for)) + '</span></a>';
      }).join('') + '</div>' : '') +
      '</div>';
    var ta = $('textarea[name=text]');
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.form.requestSubmit(); } });
    var grow = function () { ta.style.height = 'auto'; ta.style.height = Math.min(Math.max(ta.scrollHeight, 40), 160) + 'px'; };
    ta.addEventListener('input', function () { S.draftText = ta.value; grow(); });
    grow();
    ta.focus();
  }

  // ---------------------------------------------------------------- the chat
  // A chat is one request and every call that continues it (call-backs, "try again", follow-ups),
  // linked by parent_call_id. It never ends: after any call, a new message carries on from it.
  // Only the newest call in a chat takes actions; the earlier ones stay as they were.
  function callById(id) { return S.calls.filter(function (c) { return c.id === id; })[0]; }
  function chainOf(id) {
    var by = {}; S.calls.forEach(function (c) { by[c.id] = c; });
    var root = id, n = 0;
    while (by[root] && by[root].parent_call_id && by[by[root].parent_call_id] && n++ < 50) root = by[root].parent_call_id;
    var ids = [root];
    for (var i = 0; i < ids.length; i++) S.calls.forEach(function (c) { if (c.parent_call_id === ids[i] && ids.indexOf(c.id) < 0) ids.push(c.id); });
    if (ids.indexOf(id) < 0) ids.push(id);
    var at = function (x) { return by[x] ? by[x].created_at : '~'; };
    return ids.sort(function (a, b) { return at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0; });
  }
  function isRoot(c) { return !c.parent_call_id || !S.calls.some(function (x) { return x.id === c.parent_call_id; }); }
  function lastOf(c) { var ids = chainOf(c.id); return callById(ids[ids.length - 1]) || c; }
  function goChat(id) { S.keepChat = true; go('call/' + id); }
  function bundleOf(el) { var id = el && el.dataset && el.dataset.id; return (id && S.view && S.view.bundles[id]) || cur(); }
  // A calm, varied first word for the AI, the same every time for one call.
  function lead(id, list) { var h = 0; String(id).split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) | 0; }); return list[Math.abs(h) % list.length]; }

  function chatShell() {
    return '<div class="chat"><div class="chat-scroll" id="chat"><div class="chat-col" id="chatcol"></div></div>' +
      '<div class="chat-foot"><form class="chatbox" data-form="chat"><textarea name="text" rows="1" maxlength="1000" placeholder="Message" aria-label="Message"></textarea>' +
      micBtn('textarea[name=text]') + '<button class="send" aria-label="Send">' + ico('send') + '</button></form></div></div>';
  }
  function bindBox(ta, max) {
    if (!ta) return;
    var grow = function () { ta.style.height = 'auto'; ta.style.height = Math.min(Math.max(ta.scrollHeight, 24), max || 160) + 'px'; };
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ta.form.requestSubmit(); } });
    ta.addEventListener('input', grow);
    ta._grow = grow;
    grow();
  }

  async function openCall(id, prev) {
    var ids = chainOf(id);
    var keep = !!(S.keepChat && prev && $('#chatcol'));
    S.keepChat = false;
    var v = S.view = { id: ids[ids.length - 1], ids: ids, bundles: keep ? prev.bundles : {}, open: keep ? prev.open : {}, pending: null, bundle: null, painted: keep };
    if (!keep) { $('#main').innerHTML = chatShell(); bindBox($('form[data-form=chat] textarea')); }
    else if (prev.pending) v.pendingGone = prev.pending;
    timers.tick = setInterval(tick, 500);
    var need = ids.filter(function (x) { return x !== v.id && !v.bundles[x]; });
    var got = await Promise.all(need.map(function (x) { return Api.load(x).catch(function () { return null; }); }));
    if (S.view !== v) return;
    got.forEach(function (b) { if (b) v.bundles[b.call.id] = b; });
    await refreshCall();
  }
  async function refreshCall() {
    var v = S.view;
    if (!v) return;
    var b;
    try { b = await Api.load(v.id); }
    catch (e) {
      if (S.view !== v) return;
      if (e.code === 'not_found') { toast('That call is not here any more.'); return go(''); }
      if (e.code === 'unauthorized') return fail(e);
      timers.poll = setTimeout(refreshCall, 2500); // a network blip: keep trying
      return;
    }
    if (S.view !== v) return;
    v.bundles[v.id] = b; v.bundle = b;
    if (window.DialessListen) DialessListen.update(b.call, Api, b.events);
    var phase = phaseOf(b.call);
    if (phase !== v.phase) { if (v.phase) refreshList(); else renderSide(); }
    if (phase === 'result' && v.phase && v.phase !== 'result') {
      var pq = pendingQuestion(b);
      if (pq) notify(b.call.id, (b.call.business_name || 'The business') + ' asked you a question', '“' + pq.text_user_lang + '” Answer it and I\'ll call them back.');
    }
    v.phase = phase;
    if (phase !== 'live' && Voice.call) hangUpVoice();
    renderChat();
    if (phase === 'calling' || phase === 'live' || phase === 'writing') timers.poll = setTimeout(refreshCall, phase === 'live' ? 700 : 1000);
    else if (phase === 'draft' && b.call.scheduled_for) timers.poll = setTimeout(refreshCall, 3000);
  }

  // Draws the chat as a list of keyed messages and only touches the ones that changed,
  // so new messages slide in, the rest stay still, and nothing being typed is lost.
  function renderChat() {
    var v = S.view, col = $('#chatcol'), sc = $('#chat');
    if (!v || !col) return;
    var blocks = [];
    v.ids.forEach(function (id) { var b = v.bundles[id]; if (b) blocks = blocks.concat(callBlocks(b, id === v.id)); });
    if (v.pending) {
      blocks.push(['p-u', userMsg(v.pending.text)]);
      if (v.pending.note != null) blocks.push(['p-ai', aiMsg(dots(v.pending.note), 'typing')]);
    }
    var near = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160;
    var gone = {};
    Array.prototype.forEach.call(col.children, function (n) { gone[n.getAttribute('data-k')] = n; });
    var keys = {}, prevNode = null, wasPending = (v.pendingGone && v.pendingGone.text) || '';
    blocks.forEach(function (bl) {
      keys[bl[0]] = 1;
      var node = gone[bl[0]];
      if (node && node._html === bl[1]) { prevNode = node; return; }
      var wrap = document.createElement('div');
      wrap.innerHTML = bl[1];
      var fresh = wrap.firstElementChild;
      fresh.setAttribute('data-k', bl[0]); fresh._html = bl[1];
      if (node && v.painted && fresh.classList.contains('folded') && !node.classList.contains('folded')) { foldAway(node, fresh, bl[1]); prevNode = node; return; }
      else if (node) {
        var o = node.querySelector('.tr-body'), wasFolded = node.classList.contains('folded');
        node.replaceWith(fresh); keepTrScroll(o, fresh.querySelector('.tr-body'));
        if (wasFolded && v.painted) unfold(fresh);
      }
      else {
        // The message you just sent comes back from the server: it is already on screen, so it doesn't slide in again.
        var echo = (gone['p-u'] && gone['p-u']._html === bl[1]) || (wasPending && bl[1] === userMsg(wasPending));
        if (v.painted && !echo) fresh.classList.add('enter');
        if (prevNode) prevNode.after(fresh); else col.prepend(fresh);
      }
      prevNode = fresh;
    });
    Object.keys(gone).forEach(function (k) { if (!keys[k] && gone[k].parentNode) gone[k].remove(); });
    v.pendingGone = null;
    if (near || !v.painted) sc.scrollTop = sc.scrollHeight;
    v.painted = true;
    tick();
    updateBox();
  }
  // The earlier plan shrinks into three dots: its height eases down and it fades, then the dots fade in.
  function foldAway(node, fresh, html) {
    node._html = html; // already on its way: the next poll leaves it alone
    var h = node.offsetHeight;
    node.style.height = h + 'px'; node.style.overflow = 'hidden';
    void node.offsetHeight;
    node.style.transition = 'height .34s var(--ease), opacity .22s var(--ease)';
    node.style.height = '22px'; node.style.opacity = '0';
    setTimeout(function () { if (node.parentNode) { node.replaceWith(fresh); fresh.classList.add('enter'); } }, 340);
  }
  function unfold(el) {
    var h = el.scrollHeight;
    el.style.height = '22px'; el.style.overflow = 'hidden'; el.style.opacity = '0';
    void el.offsetHeight;
    el.style.transition = 'height .34s var(--ease), opacity .3s var(--ease)';
    el.style.height = h + 'px'; el.style.opacity = '1';
    setTimeout(function () { el.style.height = ''; el.style.overflow = ''; el.style.transition = ''; }, 360);
  }
  function keepTrScroll(o, f) {
    if (!f) return;
    if (!o) { f.scrollTop = f.scrollHeight; return; }
    f.scrollTop = o.scrollHeight - o.scrollTop - o.clientHeight < 40 ? f.scrollHeight : o.scrollTop;
  }
  function userMsg(text, note) {
    return '<div class="m you"><div class="bubble">' + esc(text) + '</div>' + (note ? '<div class="m-note">' + esc(note) + '</div>' : '') + '</div>';
  }
  function aiMsg(inner, cls) { return '<div class="m ai' + (cls ? ' ' + cls : '') + '">' + inner + '</div>'; }
  function dots(note) { return '<span class="dots" aria-label="Working"><i></i><i></i><i></i></span>' + (note ? '<span class="dots-note">' + esc(note) + '</span>' : ''); }

  // What you wrote for this call: the request, a follow-up, your pick on a call-back, or "Try again".
  function userSaid(c) {
    var n = c.agent_notes || {};
    var raw = n.user_said || (c.parent_call_id && (/Call back: ([\s\S]*)$/.exec(c.goal || '') || [])[1]) || c.request_text || '';
    var m = /^([\s\S]*?)\s*(?:^|\n)Answers: ([\s\S]*)$/.exec(raw);
    if (!m) return { main: raw };
    if (!m[1].trim()) return { main: m[2].split('; ').map(function (x) { return x.replace(/^[\s\S]*?→\s*/, ''); }).join(' · ') };
    return { main: m[1], answers: m[2].split('; ').map(function (x) { return x.replace(/^[\s\S]*?→\s*/, ''); }).join(' · ') };
  }

  function callBlocks(b, last) {
    var c = b.call, id = c.id, out = [], said = userSaid(c);
    out.push(['u' + id, userMsg(said.main)]);
    if (said.answers) out.push(['ua' + id, userMsg(said.answers)]);
    var ph = phaseOf(c);
    if (c.agent_notes && c.agent_notes.chat) { out.push(['t' + id, answerMsg(c, last)]); return out; }
    if (ph === 'blocked') { out.push(['b' + id, blockedMsg(b, last)]); return out; }
    if (ph === 'draft') {
      var cq = (c.agent_notes && c.agent_notes.clarify) || [];
      out.push(cq.length && !(S.extra[id] && S.extra[id].skipClarify) ? ['c' + id, clarifyMsg(b, last)] : ['d' + id, planMsg(b, last)]);
      return out;
    }
    out.push(['g' + id, goMsg(c)]);
    out.push(['k' + id, callCard(b)]);
    // What they asked you during the call, your answers, and the notes you sent the AI.
    b.events.forEach(function (e) {
      if (e.kind === 'question') out.push(['q' + e.id, questionMsg(e, b, last)]);
      else if (e.kind === 'answer') out.push(['a' + e.id, userMsg(e.text_user_lang)]);
      else if (e.kind === 'hint') out.push(['h' + e.id, userMsg(e.text_user_lang, 'Note for the AI')]);
    });
    if (ph === 'result') out.push(['r' + id, resultMsg(b, last)]);
    return out;
  }

  function nameOf(c) { return c.business_name || pretty(c.to_e164) || 'them'; }
  function goMsg(c) {
    var again = /^(Try again|Call from)/.test((c.agent_notes && c.agent_notes.user_said) || '');
    var back = !!(c.parent_call_id && /Call back:/.test(c.goal || ''));
    var first = again ? 'Calling again.' : back ? 'Got it. Calling them back.' : lead(c.id, ['On it.', 'Sounds good.', 'On it.']);
    return aiMsg('<p>' + first + (back || again ? '' : ' Calling <b>' + esc(nameOf(c)) + '</b>.') + '</p>');
  }

  // ---- before the call: questions, then the plan with one Call button (nothing is dialled before it)
  function ensureCallerChoices() {
    if (S.callerChoices || S.callerChoicesLoading || !Api.callerIds) return;
    S.callerChoicesLoading = true;
    Api.callerIds().then(function (x) { S.callerChoices = x; renderChat(); }).catch(function () {});
  }
  function clarifyMsg(b, last) {
    var c = b.call, qs = c.agent_notes.clarify;
    if (!last) return aiMsg('<p>' + esc(qs.map(function (q) { return q.question; }).join(' ')) + '</p>');
    var pg = S.pendingGroup && S.pendingGroup.firstId === c.id ? S.pendingGroup : null;
    return aiMsg('<p>' + (qs.length > 1 ? 'Before I call' + (pg ? ' ' + pg.places.length + ' places' : '') + ', a couple of things:' : 'Before I call, one thing:') + '</p>' +
      '<form data-form="clarify" class="clarify">' + qs.map(function (q) {
        return '<div class="clarify-q"><p class="q-text">' + esc(q.question) + '</p>' +
          (q.options && q.options.length ? '<div class="chips">' + q.options.map(function (o) { return '<button type="button" class="chip" data-act="clarify-pick" data-a="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div>' : '') + '</div>';
      }).join('') +
      '<div class="row-actions"><button class="btn primary small">Continue</button><button type="button" class="link small" data-act="clarify-skip">Skip</button></div>' +
      '<p class="fine">Or type the answer below.</p></form>');
  }
  function planRow(k, v, editWhat) {
    return '<div class="pr"><span class="pk">' + k + '</span><div class="pv">' + v + '</div>' + (editWhat ? '<button class="pe" data-act="edit" data-what="' + editWhat + '">Edit</button>' : '') + '</div>';
  }
  function planMsg(b, last) {
    var c = b.call, L = c.limits || {};
    if (last) ensureCallerChoices();
    var ed = last;
    var rows = '';
    rows += S.edit === 'who' && ed
      ? '<form data-form="who" class="plan-edit"><label class="field"><span>Who</span><input name="business" maxlength="120" value="' + esc(c.business_name) + '"></label>' +
        '<label class="field"><span>Number</span><input name="to" inputmode="tel" value="' + esc(pretty(c.to_e164)) + '" required></label><div class="row-actions"><button class="btn primary small">Save</button><button type="button" class="link small" data-act="edit" data-what="">Cancel</button></div></form>'
      : planRow('Calling', '<b>' + esc(c.business_name || 'Unknown business') + '</b><span class="muted">' + esc(pretty(c.to_e164)) + '</span>', ed && 'who');
    rows += S.edit === 'goal' && ed
      ? '<form data-form="goal" class="plan-edit"><textarea class="inp" name="goal" rows="3" maxlength="500" required>' + esc(c.goal) + '</textarea><div class="row-actions"><button class="btn primary small">Save</button><button type="button" class="link small" data-act="edit" data-what="">Cancel</button></div></form>'
      : planRow('Goal', esc(c.goal), ed && 'goal');
    rows += '<div class="pr limits"><span class="pk">Limits</span><div class="pv">' + limitsRows(c, ed) + '</div></div>';
    var share = (c.share_fields || []).map(function (f) { return esc(f.value); }).join(' · ') || 'Only your name';
    rows += planRow('Shares', share);
    var forNum = Lang.forNumber(c.to_e164);
    rows += planRow('Speaks', ed ? '<select class="inp" data-change="call-lang" aria-label="Call language">' + callLangOptions(callLang(c), false) + '</select>' +
      (forNum && forNum !== callLang(c) ? '<span class="muted">This number is in a ' + esc(langName(forNum)) + '-speaking country.</span>' : '') : esc(nativeName(callLang(c))));
    var from;
    if ((S.callerChoices || []).length > 1 && ed) from = callerChoiceHtml(c);
    else if (ownNumber()) from = 'Your number ' + esc(pretty(S.callerId.phone_e164));
    else from = 'The Dialess number' + (ed ? ' <button class="link small" data-act="verify-first">Use my own</button>' : '');
    rows += planRow('From', from);
    var missing = (c.agent_notes && c.agent_notes.missing_info) || [];
    var notes = (c.agent_notes && c.agent_notes.schedule_problem ? '<p class="note warn">The scheduled call did not start. ' + esc(c.agent_notes.schedule_problem) + '</p>' : '') +
      (missing.length && ed ? '<p class="note">' + missing.map(esc).join(' ') + ' Edit the goal to add it.</p>' : '');
    var head = c.scheduled_for ? 'Scheduled. I\'ll call <b>' + esc(nameOf(c)) + '</b> ' + esc(schedText(c.scheduled_for)) + '.'
      : lead(c.id, ['Sounds good.', 'Got it.', 'On it.']) + ' Here\'s what I\'ll do.';
    // A newer plan came after this one: it folds into three dots. A tap opens it again.
    if (!last && !(S.view && S.view.unfold && S.view.unfold[c.id])) {
      return '<div class="m ai folded"><button class="fold-dots" data-act="plan-toggle" data-id="' + esc(c.id) + '" aria-label="Show the earlier plan" title="Show the earlier plan"><i></i><i></i><i></i></button></div>';
    }
    return aiMsg((last ? '' : '<button class="fold-dots open" data-act="plan-toggle" data-id="' + esc(c.id) + '" aria-label="Fold the earlier plan" title="Fold"><i></i><i></i><i></i></button>') +
      '<p>' + head + '</p><div class="plan">' + rows + '</div>' + notes + (last ? planActions(c) : ''));
  }
  function planActions(c) {
    if (c.scheduled_for || S.edit === 'schedule') return scheduleBlock(c);
    if (S.schedFlow === c.id) return '<div class="row-actions"><button class="btn primary" data-act="schedule-open">' + ico('clock', 'sm') + 'Pick a time</button><button class="btn quiet" data-act="confirm">Call now</button></div>';
    var cost = costLine(c).replace(/^<br>/, '');
    return '<div class="row-actions"><button class="btn primary" data-act="confirm">' + ico('phone', 'sm') + 'Call</button><button class="btn quiet" data-act="schedule-open">' + ico('clock', 'sm') + 'Later</button></div>' +
      '<p class="fine">Nothing is dialled until you tap Call. I say I\'m an AI and that the call is transcribed.' + (cost ? '<br>' + cost : '') + '</p>';
  }
  // A question answered like a chatbot, with an offer to make a call card. Nothing is dialled.
  function answerMsg(c, last) {
    var n = c.agent_notes || {};
    return aiMsg(String(n.reply || '').split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
      (last && n.call_request ? '<div class="chips"><button class="chip" data-act="chat-offer" data-id="' + esc(c.id) + '">' + ico('phone', 'sm') + esc(n.offer || 'Make a call card') + '</button></div>' : ''));
  }
  function blockedMsg(b, last) {
    var c = b.call, x = S.extra[c.id] || {};
    var alts = x.alternatives || (c.agent_notes && c.agent_notes.alternatives) || [];
    return aiMsg('<p>I can\'t make this call. ' + esc(c.blocked_reason || '') + '</p>' +
      '<p class="fine">I never make payments, read out card or ID numbers, answer bank security questions or call emergency numbers.</p>' +
      (alts.length && last ? '<p>I can do this instead:</p><div class="chips">' + alts.map(function (a, i) { return '<button class="chip" data-act="alt" data-i="' + i + '">' + esc(a) + '</button>'; }).join('') + '</div>' : ''));
  }

  // ---- the call itself: three dots while it rings, then a small card with the live transcript.
  // The card stays in the chat after the call; only its status changes. Tap it to open the transcript.
  function failLabel(b) {
    var f = (b.result && b.result.failure) || {};
    var r = f.reason || '';
    return r === 'no-answer' || r === 'no_answer' ? 'No answer' : r === 'busy' ? 'Line busy' : r === 'canceled' ? 'Cancelled' : r === 'caller_blocked' ? 'Number not accepted' : 'Didn\'t connect';
  }
  function callCard(b) {
    var c = b.call, id = c.id, st = c.status;
    if (st === 'confirmed' || st === 'ringing') {
      return aiMsg('<div class="ringline">' + dots(st === 'ringing' ? 'Ringing' : 'Dialling') + '<span class="grow"></span>' + listenBtn() +
        '<button class="link small" data-act="end">Cancel</button></div>');
    }
    var turns = b.events.filter(function (e) { return e.kind === 'turn'; });
    var live = st === 'in_call' || st === 'waiting_for_user', writing = st === 'ended';
    if (st === 'finished' && !turns.length) {
      return aiMsg('<div class="callcard flat"><span class="st ' + (c.outcome === 'failed' ? 'bad' : 'ok') + '"></span><span class="cc-label">' + esc(c.outcome === 'failed' ? failLabel(b) : 'Done') + '</span><span class="grow"></span><span class="muted">' + esc(nameOf(c)) + '</span></div>');
    }
    var open = !!S.view.open[id];
    var label = live ? (c.speaking === 'user' ? 'You\'re talking' : 'Live') : writing ? 'Wrapping up' : c.outcome === 'failed' ? 'Ended' : 'Done';
    var tone = live ? 'live' : writing ? 'busy' : c.outcome === 'failed' ? 'bad' : 'ok';
    var time = st === 'finished' && c.duration_s != null ? '<span class="muted">' + mmss(c.duration_s) + '</span>' : '<span class="muted" data-timer="' + esc(id) + '"></span>';
    var head = '<button class="cc-head" data-act="tr-toggle" data-id="' + esc(id) + '" aria-expanded="' + open + '"><span class="st ' + tone + '"></span><span class="cc-label">' + label + '</span>' + time +
      '<span class="grow"></span><span class="muted cc-name">' + esc(nameOf(c)) + '</span>' + ico('chevd', 'sm cc-chev') + '</button>';
    var body;
    if (open) {
      body = '<div class="tr-body">' + (b.events.map(function (e) { return e.kind === 'question' || e.kind === 'answer' ? '' : evHtml(e, c); }).join('') || '<p class="muted">Connected. Listening…</p>') + '</div>';
    } else {
      var lastTurn = turns[turns.length - 1];
      body = '<div class="cc-peek">' + (lastTurn
        ? '<span class="who">' + esc(lastTurn.speaker === 'ai' ? 'Dialess' : lastTurn.speaker === 'user' ? 'You' : nameOf(c)) + '</span>' + esc(lastTurn.text_user_lang != null ? lastTurn.text_user_lang : lastTurn.text_original || '')
        : '<span class="muted">Connected. Listening…</span>') + '</div>';
    }
    var ctl = '';
    if (live) {
      ctl = '<div class="cc-ctl">' + (c.speaking === 'user'
        ? '<span class="wave">' + new Array(8).join('<i></i>') + '</span><span class="muted">' + (Voice.call ? 'You\'re speaking' : Api.simulate || Api.mode === 'demo' ? 'Simulated, no audio' : 'Connecting your microphone…') + '</span><span class="grow"></span>' +
          '<button class="btn quiet small" data-act="mute"><span id="mutelabel">' + (Voice.muted ? 'Unmute' : 'Mute') + '</span></button><button class="btn quiet small" data-act="handback">Hand back</button>'
        : listenBtn() + '<button class="btn quiet small" data-act="takeover">' + ico('mic', 'sm') + 'Take over</button><span class="grow"></span>') +
        '<button class="btn quiet small end" data-act="end">' + ico('phone-off', 'sm') + 'End</button></div>';
    }
    return aiMsg('<div class="callcard' + (open ? ' open' : '') + (live ? ' is-live' : '') + '">' + head + body + ctl + '</div>');
  }
  function questionMsg(e, b, last) {
    var c = b.call, m = e.meta || {};
    var waiting = last && m.status === 'waiting' && c.status === 'waiting_for_user';
    var html = '<p class="q-lead">' + esc(nameOf(c)) + ' asks</p><p class="q-text">' + esc(e.text_user_lang) + '</p>' +
      (showOriginal() && e.text_original && e.text_original !== e.text_user_lang ? '<p class="orig">' + esc(e.text_original) + '</p>' : '');
    if (waiting) {
      html += '<div class="chips">' + (m.options || []).map(function (o) { return '<button class="chip" data-act="answer" data-a="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div>' +
        '<p class="fine"><span data-wait data-at="' + esc(m.asked_at || e.at) + '" data-limit="' + esc(m.timeout_s || 30) + '"></span> to answer. If you don\'t, I\'ll say I\'ll call back. ' +
        '<button class="link small" data-act="answer" data-a="Not now, call them back later">Not now</button></p>';
    } else if (m.status === 'expired') html += '<p class="fine">No answer in time, so I said I\'d call them back.</p>';
    return aiMsg(html, 'q');
  }

  // ---- after the call: what happened, in a message. The chat goes on from here.
  function resultMsg(b, last) {
    var c = b.call, r = b.result, id = esc(c.id);
    if (!r) return aiMsg('<p>The call ended, but no result was saved. You can still read the transcript above.</p>');
    var d = r.details || {};
    if (r.outcome === 'done') {
      var sub = [d.provider, d.business || c.business_name].filter(Boolean).map(esc).join(' · ') + (d.note ? '<br>' + esc(d.note) : '');
      return aiMsg('<p class="r-status ok">' + esc(r.status_line || 'Done') + '</p><p class="r-head">' + esc(r.headline || 'Done') + '</p>' + (sub ? '<p class="muted">' + sub + '</p>' : '') +
        answersHtml(d) + (d.summary ? '<p>' + esc(d.summary) + '</p>' : '') +
        ((r.limit_checks || []).length ? '<div class="checks">' + checksHtml(r.limit_checks) + '</div>' : '') +
        '<div class="chips">' + (d.start_local ? '<button class="chip" data-act="ics" data-id="' + id + '">' + ico('cal', 'sm') + 'Add to calendar</button>' : '') +
        (hasContact(c.to_e164) ? '' : '<button class="chip" data-act="add-contact" data-id="' + id + '">' + ico('user', 'sm') + 'Save number</button>') +
        '<button class="chip" data-act="share-result" data-id="' + id + '">' + ico('send', 'sm') + 'Share</button></div>');
    }
    var pq = r.outcome === 'needs_ok' ? pendingQuestion(b) : null;
    if (pq) {
      var held = (r.offers || []).filter(function (o) { return o.within_limits; })[0];
      return aiMsg('<p class="r-status warn">Waiting for your answer</p><p>Only you can answer their question above, so I said I\'d call them back. Nothing is lost.</p>' +
        (held || r.hold_until ? '<p class="muted">' + (held ? esc(String(held.label || '').split(' · ').slice(0, 2).join(' · ')) + ' is held for you' : 'They hold the offer') + (r.hold_until ? ' until ' + esc(String(r.hold_until).replace(/^until /i, '')) : '') + '.</p>' : '') +
        (last ? '<div class="chips">' + (pq.meta.options || []).filter(function (o) { return !/don.?t know/i.test(o); }).map(function (o) {
          return '<button class="chip" data-act="pq-answer" data-a="' + esc(o) + '">' + esc(o) + '</button>';
        }).join('') + '</div><p class="fine">Answer here and I\'ll call them back with it.</p>' : ''));
    }
    if (r.outcome === 'needs_ok') {
      var offs = r.offers || [];
      return aiMsg('<p class="r-status warn">' + esc(r.status_line || 'Needs your OK') + '</p><p class="r-head">' + esc(r.headline || '') + '</p>' +
        '<p>' + esc(d.summary || 'I said I\'d check with you and call back. Nothing is booked yet.') + '</p>' +
        (r.hold_until ? '<p class="muted">They hold it until ' + esc(String(r.hold_until).replace(/^until /i, '')) + '.</p>' : '') +
        (last && offs.length ? '<div class="offers">' + offs.map(function (o) {
          var parts = String(o.label || '').split(' · ');
          var tag = o.within_limits ? '<span class="tag ok">Inside your limits</span>' : '<span class="tag warn">' + esc(o.tag || (o.fee_eur ? '+$' + o.fee_eur + ' fee' : 'Outside your limits')) + '</span>';
          return '<button class="offer' + (S.pick === o.offer_id ? ' sel' : '') + '" data-act="pick" data-id="' + esc(o.offer_id) + '"><span class="radio"></span><span class="grow"><b>' + esc(parts[0]) + '</b>' +
            (parts.length > 1 ? '<span class="muted">' + esc(parts.slice(1).join(' · ')) + '</span>' : '') + '</span>' + tag + '</button>';
        }).join('') + '</div><div class="row-actions"><button class="btn primary" data-act="callback-pick"' + (S.pick ? '' : ' disabled') + '>' + ico('phone', 'sm') + 'Call back and book it</button></div>' : '') +
        (last ? '<p class="fine">Or type what to tell them.</p>' : ''));
    }
    if (r.outcome === 'unsure') {
      var uf = r.unsure_fields || [];
      return aiMsg('<p class="r-status warn">' + esc(r.status_line || 'Unsure') + '</p><p class="r-head">' + esc(r.headline || '') + '</p>' +
        '<p>' + esc(d.summary || 'I could not confirm everything, and I won\'t guess.') + '</p>' + answersHtml(d) +
        '<div class="checks">' + checksHtml(r.limit_checks) + uf.map(function (f) {
          return '<div class="check warn">' + ico('alert') + '<div>' + esc(f.field) + (f.options && f.options.length ? ': ' + f.options.map(esc).join(' or ') : ': not confirmed') +
            (f.evidence_original ? '<span class="orig">“' + esc(f.evidence_original) + '”</span>' : '') + '</div></div>';
        }).join('') + '</div>' +
        (last ? '<div class="chips"><button class="chip" data-act="mark-done">' + ico('check', 'sm') + 'All good</button><button class="chip" data-act="callback-confirm">' + ico('phone', 'sm') + 'Call to confirm</button></div>' : ''));
    }
    var f = r.failure || {};
    return aiMsg('<p class="r-status bad">' + esc(r.status_line || 'Not done · nothing changed') + '</p><p class="r-head">' + esc(r.headline || 'I couldn\'t get through') + '</p>' + (f.detail || d.summary ? '<p>' + esc(f.detail || d.summary) + '</p>' : '') +
      (last ? '<div class="chips">' +
        (f.reason === 'caller_blocked' ? '<button class="chip" data-act="again" data-from="dialess" data-label="Call from the Dialess number">' + ico('phone', 'sm') + 'Call from the Dialess number</button>' : '') +
        '<button class="chip" data-act="again" data-label="Try again">' + ico('refresh', 'sm') + 'Try again</button>' +
        '<button class="chip" data-act="again" data-min="15" data-label="Try again in 15 minutes">' + ico('clock', 'sm') + 'In 15 minutes</button>' +
        '<button class="chip" data-act="phrase" data-id="' + id + '">' + ico('msg', 'sm') + 'What to say myself</button>' +
        '<button class="chip" data-act="copy-number" data-id="' + id + '">' + ico('copy', 'sm') + 'Copy number</button></div>' +
        '<p class="fine">Or tell me what to change, like another number or time.</p>' : ''));
  }

  // ---- the box at the bottom: what it does depends on where the newest call is.
  function chatMode() {
    var b = S.view && S.view.bundle;
    if (!b) return { k: 'wait', ph: 'Message' };
    var c = b.call, ph = phaseOf(c);
    if (ph === 'draft') return (c.agent_notes && (c.agent_notes.clarify || []).length && !(S.extra[c.id] && S.extra[c.id].skipClarify))
      ? { k: 'clarify', ph: 'Type your answer' } : { k: 'redraft', ph: 'Change something or tap Call' };
    if (ph === 'calling') return { k: 'hint', ph: 'Add a note for the AI' };
    if (ph === 'live') {
      if (c.status === 'waiting_for_user') return { k: 'answer', ph: 'Type your answer' };
      return { k: 'hint', ph: 'Tell the AI something' };
    }
    if (ph === 'writing') return { k: 'wait', ph: 'Writing up the call…' };
    if (ph === 'result' && pendingQuestion(b)) return { k: 'later', ph: 'Your answer' };
    if (ph === 'result' && b.result && b.result.outcome === 'needs_ok') return { k: 'choice', ph: 'Or tell me what to say' };
    return { k: 'follow', ph: 'Reply or ask for more' };
  }
  function updateBox() {
    var ta = $('form[data-form=chat] textarea');
    if (!ta) return;
    var m = chatMode();
    if (ta.placeholder !== m.ph) ta.placeholder = m.ph;
  }
  async function chatDraft(text, c, o) {
    var v = S.view;
    var num = (/(\+?\d[\d ().-]{6,}\d)/.exec(o.shown || text) || [])[1] || '';
    v.pending = { text: o.shown || text, note: o.intent === 'call' ? 'Writing the plan…' : 'One moment…' };
    renderChat();
    if (o.intent !== 'call') slowNote(v);
    var d;
    try {
      d = await Api.draft(text, num || (o.follow ? '' : c.to_e164), num ? '' : (o.follow ? '' : c.business_name), o.replaces, lastCallLang(), { followUpOf: o.follow ? c.id : (c.parent_call_id || undefined), intent: o.intent, said: o.intent === 'call' ? o.shown : undefined });
    } catch (e) { if (S.view === v) { v.pending = null; renderChat(); } throw e; }
    if (d.blocked) S.extra[d.call.id] = { alternatives: d.alternatives || [], category: d.category };
    await refreshList();
    goChat(d.call.id);
  }
  function clarifyAnswer(f, typed) {
    var b = cur(), c = b.call, qs = (c.agent_notes && c.agent_notes.clarify) || [];
    var answers = [], shown = [];
    (f ? f.querySelectorAll('.clarify-q') : []).forEach(function (box, i) {
      var sel = $('.chip.sel', box);
      if (sel && qs[i]) { answers.push(qs[i].question + ' → ' + sel.dataset.a); shown.push(sel.dataset.a); }
    });
    if (typed) { answers.push((qs.length === 1 ? qs[0].question : 'Also') + ' → ' + typed); shown.push(typed); }
    if (!answers.length) return toast('Pick an answer, or type it below.');
    var pg = S.pendingGroup;
    if (pg && pg.firstId === c.id) { S.pendingGroup = null; return draftGroup(c.request_text.replace(/\s*\nAnswers:[\s\S]*$/, '') + '\nAnswers: ' + answers.join('; '), pg.places, c.id); }
    // Your answers are a new message under the questions: nothing earlier in the chat is replaced.
    return chatDraft('Answers: ' + answers.join('; '), c, { follow: true, shown: shown.join(' · ') });
  }
  function tick() {
    document.querySelectorAll('[data-timer]').forEach(function (t) {
      var b = S.view && S.view.bundles[t.getAttribute('data-timer')];
      if (!b || !b.call.started_at) return;
      var c = b.call, end = c.ended_at ? new Date(c.ended_at).getTime() : Date.now();
      t.textContent = mmss((end - new Date(c.started_at).getTime()) / 1000);
    });
    document.querySelectorAll('[data-wait]').forEach(function (w) {
      w.textContent = mmss(Math.max(0, (+w.getAttribute('data-limit') || 30) - (Date.now() - new Date(w.getAttribute('data-at')).getTime()) / 1000));
    });
  }

  // ---------------------------------------------------------------- call card (draft)
  function limitsRows(c, editable) {
    var L = c.limits || {};
    var w = (L.time_windows || []);
    var rows = '';
    if (S.edit === 'time' && editable) {
      var cur = w[0] || { from: '', to: '' };
      rows += '<div class="limit">' + ico('cal') + '<form class="editor" data-form="limit-time"><input class="inp" type="date" name="d" value="' + esc(cur.from.slice(0, 10)) + '" required>' +
        '<input class="inp" type="time" name="from" value="' + esc(cur.from.slice(11, 16) || '13:00') + '" required><span>–</span><input class="inp" type="time" name="to" value="' + esc(cur.to.slice(11, 16) || '17:00') + '" required>' +
        '<button class="btn primary small">Save</button><button type="button" class="btn secondary small" data-act="limit-anytime">Any time</button></form></div>';
    } else {
      rows += (w.length ? w : [null]).map(function (x, i) {
        return '<div class="limit">' + ico('cal') + '<div>' + (x ? fmtWindow(x) : 'Time: <b>any</b>') + '</div>' + (editable && i === 0 ? '<button class="edit" data-act="edit" data-what="time">Edit</button>' : '') + '</div>';
      }).join('');
    }
    var fee = Number(L.max_extra_fee_eur) || 0;
    if (S.edit === 'fee' && editable) {
      rows += '<div class="limit">' + ico('euro') + '<form class="editor" data-form="limit-fee"><span>Extra fees (like a booking fee) up to $</span><input class="inp" style="width:90px" type="number" name="fee" min="0" max="10000" step="1" value="' + fee + '" required><button class="btn primary small">Save</button></form></div>';
    } else {
      rows += '<div class="limit">' + ico('euro') + '<div>Extra fees: <b>' + (fee ? 'up to $' + fee : 'none') + '</b></div>' + (editable ? '<button class="edit" data-act="edit" data-what="fee">Edit</button>' : '') + '</div>';
    }
    rows += '<div class="limit">' + ico('users') + '<div>Another person: <b>' + (L.other_provider_ok === false ? 'no' + (L.current_provider ? ', only ' + esc(L.current_provider) : '') : 'OK') + '</b></div>' +
      (editable ? '<button class="edit" data-act="toggle-provider">Change</button>' : '') + '</div>';
    (L.must_keep || []).forEach(function (k) { rows += '<div class="limit">' + ico('lock') + '<div>' + esc(k) + '</div></div>'; });
    return rows;
  }

  // Calls from: your own verified number (default) or the Dialess number, when you have both.
  function callerChoiceHtml(c) {
    var list = S.callerChoices || [];
    var cur = c.caller_id_id && list.some(function (x) { return x.id === c.caller_id_id; }) ? c.caller_id_id : list[0].id;
    return '<div class="caller-choices">' + list.map(function (x) {
      var dialess = x.twilio_caller_id_sid === 'dialess';
      return '<button class="option' + (x.id === cur ? ' sel' : '') + '" data-act="pick-caller" data-id="' + esc(x.id) + '"><span class="radio"></span><div class="grow"><b>' +
        (dialess ? 'The Dialess number' : 'Your number ' + esc(pretty(x.phone_e164))) + '</b><div class="small">' + (dialess ? 'If they call back, the AI tells you' : 'They can call you back directly') + '</div></div></button>';
    }).join('') + '</div>';
  }
  function scheduleBlock(c) {
    if (c.scheduled_for) {
      return '<div class="notice info" style="margin-top:16px">' + ico('clock') + '<div><b>Scheduled for ' + esc(schedText(c.scheduled_for)) + '.</b> I\'ll call automatically then, with these limits. You get a notification when it starts.</div></div>' +
        '<div class="btn-row" style="margin-top:12px"><button class="btn primary" data-act="confirm">' + ico('phone', 'sm') + 'Call now instead</button><button class="btn secondary" data-act="unschedule">Cancel schedule</button></div>';
    }
    if (S.edit !== 'schedule') return '<button class="btn secondary block sched-btn" data-act="schedule-open">' + ico('clock', 'sm') + 'Schedule a call</button>';
    var e = S.schedError;
    var def = e ? e.at : localInput(new Date(Date.now() + 3600e3));
    return '<div class="card" style="margin-top:14px;padding:16px"><div class="h3" style="margin-bottom:10px">Call later</div>' +
      '<form class="editor" data-form="schedule"><input class="inp" type="date" name="d" value="' + esc(def.slice(0, 10)) + '" required><input class="inp" type="time" name="t" value="' + esc(def.slice(11, 16)) + '" required>' +
      '<button class="btn primary small">Schedule</button><button type="button" class="btn secondary small" data-act="edit" data-what="">Cancel</button></form>' +
      (e ? '<div class="notice warn" style="margin-top:10px">' + ico('alert') + '<div>' + esc(e.message) + (e.suggestion ? ' <button class="link" data-act="schedule-at" data-at="' + esc(e.suggestion) + '">Schedule for ' + esc(fmtLocal(e.suggestion)) + ' instead</button>' : '') + '</div></div>' : '') +
      '</div>';
  }

  // Sound on/off for the live call audio (listen.js). Shows "tap to listen" when the browser is waiting for a click.
  function listenState() {
    var L = window.DialessListen;
    if (!L) return null;
    return L.blocked() ? { ic: 'volume-off', t: 'Tap to hear the call', on: false } : L.muted() ? { ic: 'volume-off', t: 'Sound off. Tap to hear the call', on: false } : { ic: 'volume', t: 'Sound on. Tap to mute', on: true };
  }
  function listenBtn() {
    var s = listenState();
    if (!s) return '';
    return '<button class="icon-btn listen-btn' + (s.on ? ' on' : '') + '" data-act="listen" data-listen title="' + esc(s.t) + '" aria-label="' + esc(s.t) + '">' + ico(s.ic) + '</button>';
  }
  if (window.DialessListen) DialessListen.onChange(function () {
    var s = listenState();
    if (!s) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-listen]'), function (b) {
      b.className = 'icon-btn listen-btn' + (s.on ? ' on' : '');
      b.title = s.t; b.setAttribute('aria-label', s.t); b.innerHTML = ico(s.ic);
    });
  });

  // ---------------------------------------------------------------- live call
  function evHtml(e, c) {
    var t = e.t_offset_s != null ? '<time>' + mmss(e.t_offset_s) + '</time>' : '';
    var text = e.text_user_lang, orig = e.text_original;
    if (e.kind === 'turn') {
      var body = text != null ? esc(text) : esc(orig || '');
      var o = showOriginal() && orig && text != null && orig !== text ? '<span class="orig">' + esc(orig) + '</span>' : (text == null && orig ? '<span class="orig">Translating…</span>' : '');
      if (e.speaker === 'user') return '<div class="msg you"><div><div class="who">You ' + t + '</div><div class="bubble">' + body + o + '</div></div></div>';
      if (e.speaker === 'ai') return '<div class="msg ai"><div class="avatar ai sm"></div><div><div class="who">Dialess ' + t + '</div><div class="bubble">' + body + o + '</div></div></div>';
      return '<div class="msg them"><div class="avatar sm">' + esc(initials(c.business_name || c.to_e164)) + '</div><div><div class="who">' + esc(c.business_name || 'Business') + ' ' + t + '</div><div class="bubble">' + body + o + '</div></div></div>';
    }
    if (e.kind === 'shield') return '<div class="sysline shield">' + ico('shield', 'sm') + esc(text) + '</div>';
    if (e.kind === 'question') return '<div class="sysline">' + ico('help', 'sm') + 'Dialess asked you: ' + esc(text) + '</div>';
    if (e.kind === 'answer') return '<div class="msg you"><div><div class="who">Your answer ' + t + '</div><div class="bubble">' + esc(text) + '</div></div></div>';
    if (e.kind === 'hint') return '<div class="msg you hint"><div><div class="who">Your hint ' + t + '</div><div class="bubble">' + esc(text) + '</div></div></div>';
    if (e.kind === 'takeover') return '<div class="sysline">' + ico('hand', 'sm') + esc(text) + '</div>';
    var m = e.meta || {};
    if (m.type === 'preset') return '<div class="sysline shield">' + ico('msg', 'sm') + esc(text) + '</div>';
    if (m.type === 'offline') return '<div class="sysline warn">' + ico('bell', 'sm') + esc(text) + '</div>';
    if (m.type === 'limit_check') return '<div class="sysline' + (m.verdict === 'allowed' ? '' : ' warn') + '">' + ico(m.verdict === 'allowed' ? 'check' : 'alert', 'sm') + esc(text) + '</div>';
    return '<div class="sysline">' + ico(m.type === 'ended' || m.type === 'user_end' ? 'phone-off' : 'lock', 'sm') + esc(text) + '</div>';
  }
  function syncTranscript(box, b, v) {
    var near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
    var added = false;
    b.events.forEach(function (e) {
      var sig = (e.text_user_lang || '') + '|' + (e.text_original || '') + '|' + ((e.meta && e.meta.status) || '');
      var known = v.rendered[e.id];
      if (known === sig) return;
      var wrap = document.createElement('div');
      wrap.innerHTML = evHtml(e, b.call);
      var node = wrap.firstChild;
      node.setAttribute('data-ev', e.id);
      var old = known !== undefined && box.querySelector('[data-ev="' + e.id + '"]');
      if (old) { node.style.animation = 'none'; box.replaceChild(node, old); } else { box.appendChild(node); added = true; }
      v.rendered[e.id] = sig;
    });
    if (added && near) box.scrollTop = box.scrollHeight;
  }

  // ---------------------------------------------------------------- take over by voice (Twilio Voice SDK)
  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (window.Twilio && window.Twilio.Device) return res();
      var s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load the voice library.')); };
      document.head.appendChild(s);
    });
  }
  async function startVoice(t) {
    await loadScript('https://unpkg.com/@twilio/voice-sdk@2/dist/twilio.min.js');
    Voice.device = new window.Twilio.Device(t.token, { closeProtection: true });
    Voice.call = await Voice.device.connect({ params: t.connect_params || {} });
    Voice.muted = false;
    Voice.call.on('disconnect', function () { Voice.call = null; });
    renderChat();
  }
  function hangUpVoice() {
    try { if (Voice.call) Voice.call.disconnect(); if (Voice.device) Voice.device.destroy(); } catch (e) { /* already gone */ }
    Voice.call = null; Voice.device = null; Voice.muted = false;
  }

  // ---------------------------------------------------------------- results
  function transcriptCard(b) {
    var c = b.call;
    var lines = b.events.map(function (e) { return evHtml(e, c); }).join('');
    return '<div class="card"><div class="row"><div class="grow"><div class="h3">Call</div><div style="font-weight:600;margin-top:4px">' +
      (c.duration_s != null ? durText(c.duration_s) + ' · ' : '') + esc(whenText(c.started_at || c.created_at)) + '</div></div></div>' +
      (lines ? '<div class="divider"></div><div class="transcript inset">' + lines + '</div>' : '') +
      '<div class="divider"></div><div class="small">' + ico('lock', 'sm') + ' Only the text is kept. No audio was recorded.</div></div>';
  }
  function checksHtml(list) {
    return (list || []).map(function (l) { return '<div class="check' + (l.ok ? '' : ' warn') + '">' + ico(l.ok ? 'check' : 'alert') + '<div>' + esc(l.label) + '</div></div>'; }).join('');
  }
  function bigHeadline(h) {
    h = String(h || '');
    var m = /^(.{3,26}), (\d{1,2}:\d{2}.{0,12})$/.exec(h);
    return m ? esc(m[1]) + '<br>' + esc(m[2]) : esc(h);
  }

  function calTimes(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(d.start_local || '');
    if (!m) return null;
    var p2 = function (x) { return String(x).padStart(2, '0'); };
    var endD = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5] + 30));
    return {
      start: m[1] + m[2] + m[3] + 'T' + p2(+m[4]) + m[5] + '00',
      end: endD.getUTCFullYear() + p2(endD.getUTCMonth() + 1) + p2(endD.getUTCDate()) + 'T' + p2(endD.getUTCHours()) + p2(endD.getUTCMinutes()) + '00',
      tz: d.timezone || 'Europe/Vilnius'
    };
  }
  // What they answered, question by question (calls that ask for prices, opening hours, …).
  function answersHtml(d) {
    var list = (d.answers || []).filter(function (a) { return a && a.answer; });
    return list.length ? '<div class="card answers" style="margin-top:18px"><div class="h3" style="margin-bottom:4px">What they said</div>' + list.map(function (a) {
      return '<div class="answer"><span class="small">' + esc(a.question) + '</span><b>' + esc(a.answer) + '</b></div>';
    }).join('') + '</div>' : '';
  }
  // The result as plain text, to send to someone.
  function resultText(b) {
    var c = b.call, d = b.result.details || {};
    return [d.business || c.business_name, b.result.headline, [d.provider, d.note, d.address].filter(Boolean).join(' · ')]
      .concat((d.answers || []).map(function (a) { return a.question + ': ' + a.answer; }), [d.summary, pretty(c.to_e164)]).filter(Boolean).join('\n');
  }
  function resultActions() {
    return '<button class="btn secondary small" data-act="share-result">' + ico('send', 'sm') + 'Share</button><button class="btn secondary small" data-act="call-again">' + ico('refresh', 'sm') + 'Call again</button>';
  }
  // ---------------------------------------------------------------- history and settings
  // ---------------------------------------------------------------- side panel (phones): scheduled calls, then history
  // Pin, rename and archive are kept in this browser. Hold a call (or right-click it) for the menu.
  function callMeta() { return store.get('dialess-call-meta') || {}; }
  function setCallMeta(id, patch) { var m = callMeta(); m[id] = Object.assign({}, m[id], patch); store.set('dialess-call-meta', m); }
  function callTitle(c) { var m = callMeta()[c.id] || {}; return m.title || (c.agent_notes && c.agent_notes.title) || c.business_name || pretty(c.to_e164) || 'New call'; }
  // Saved numbers (kept on this device): added from a result with "Add to contacts".
  function contacts() { return store.get('dialess-contacts') || []; }
  function digits(n) { return String(n || '').replace(/[^0-9]/g, ''); }
  function hasContact(num) { var d = digits(num); return contacts().some(function (x) { return digits(x.number) === d; }); }
  function addContact(name, num) {
    var list = contacts().filter(function (x) { return digits(x.number) !== digits(num); });
    list.unshift({ name: String(name || '').trim() || pretty(num), number: num });
    store.set('dialess-contacts', list.slice(0, 100));
  }
  function removeContact(num) { store.set('dialess-contacts', contacts().filter(function (x) { return digits(x.number) !== digits(num); })); }
  // Saved numbers first, then numbers called recently that are not saved.
  function pickable() {
    var seen = {}, out = [];
    contacts().forEach(function (x) { seen[digits(x.number)] = 1; out.push({ name: x.name, number: x.number, saved: true }); });
    S.calls.forEach(function (c) {
      var d = digits(c.to_e164);
      if (!d || seen[d] || out.length >= 40) return;
      seen[d] = 1; out.push({ name: c.business_name || '', number: c.to_e164, saved: false });
    });
    return out;
  }
  function contactsModal() {
    var list = pickable(), saved = list.filter(function (x) { return x.saved; }), recent = list.filter(function (x) { return !x.saved; });
    var row = function (x) {
      return '<div class="row contact-row"><button class="option grow" data-act="use-contact" data-num="' + esc(x.number) + '" data-name="' + esc(x.name) + '"><div class="avatar sm">' + esc(initials(x.name || x.number)) + '</div><div class="grow"><b>' + esc(x.name || pretty(x.number)) + '</b><div class="small">' + esc(pretty(x.number)) + '</div></div></button>' +
        (x.saved ? '<button class="icon-btn ghost" data-act="forget-contact" data-num="' + esc(x.number) + '" aria-label="Remove from saved">' + ico('x', 'sm') + '</button>' : '') + '</div>';
    };
    modal('<div class="h2">Who to call</div>' +
      (saved.length ? '<div class="h3" style="margin:16px 0 8px">Saved</div>' + saved.map(row).join('') : '<p class="sub" style="margin:8px 0 0">Save a number with “Add to contacts” after a call.</p>') +
      (recent.length ? '<div class="h3" style="margin:16px 0 8px">Recent</div>' + recent.map(row).join('') : '') +
      '<button class="btn secondary block" style="margin-top:16px" data-act="modal-close">Close</button>');
  }
  function drawerHtml() {
    var meta = callMeta(), showArch = !!S.drawerArchived;
    var sched = S.calls.filter(function (c) { return c.status === 'draft' && c.scheduled_for; });
    var rest = S.calls.filter(function (c) { return sched.indexOf(c) < 0 && isRoot(c); });
    var list = rest.filter(function (c) { return !!(meta[c.id] || {}).archived === showArch; })
      .sort(function (a, b) { return ((meta[b.id] || {}).pinned ? 1 : 0) - ((meta[a.id] || {}).pinned ? 1 : 0); });
    var archN = rest.filter(function (c) { return (meta[c.id] || {}).archived; }).length;
    return '<div class="drawer-top"><a class="wordmark" href="#/" data-act="new-call"><span class="mark"></span>Dialess</a></div>' +
      (isBiz() ? '<a class="drawer-sched" style="margin-bottom:10px" href="#/business" data-act="drawer-close">' + ico('phone') + '<div class="grow"><b>Receptionist</b><div class="small">' + esc(bizSideText()) + '</div></div>' + ico('chev', 'sm chev') + '</a>' : '') +
      '<a class="drawer-sched" href="#/scheduled" data-act="drawer-close">' + ico('clock') + '<div class="grow"><b>Scheduled calls</b><div class="small">' +
        (sched.length ? sched.length + ' planned · next ' + esc(schedText(sched[0].scheduled_for)) : 'Plan a call for later') + '</div></div>' + ico('chev', 'sm chev') + '</a>' +
      '<a class="drawer-sched" style="margin-top:10px" href="#/balance" data-act="drawer-close">' + ico('euro') + '<div class="grow"><b>Balance</b><div class="small">' +
        (S.billing && S.billing.enabled ? esc(money(S.billing.balance_cents)) + (S.billing.can_call ? ' · about ' + S.billing.minutes_left + ' min of calls' : ' · add money to call') : 'Add money for calls') + '</div></div>' + ico('chev', 'sm chev') + '</a>' +
      '<div class="h3" style="margin:22px 0 6px 10px">' + (showArch ? 'Archived' : 'History') + '</div>' + searchHtml(list.length) + '<p class="small hist-none" style="margin:10px;display:none">No calls match.</p>' +
      (list.length ? list.map(function (c) {
        var m = meta[c.id] || {};
        var z = lastOf(c);
        return '<a class="drawer-item"' + searchKey(c) + ' href="#/call/' + esc(c.id) + '" data-call="' + esc(c.id) + '">' +
          '<span class="grow"><b>' + (m.pinned ? ico('pin', 'sm') + ' ' : '') + esc(callTitle(c)) + '</b><span class="small">' + esc(z.headline || c.goal || c.request_text || '') + '</span></span>' + pill(z) + '</a>';
      }).join('') : '<p class="small" style="margin:6px 10px">' + (showArch ? 'Nothing archived.' : 'Your calls will show up here.') + '</p>') +
      (archN || showArch ? '<button class="link small" style="margin:14px 10px 0" data-act="drawer-archived">' + (showArch ? '← Back to history' : 'Archived (' + archN + ')') + '</button>' : '') +
      '<p class="small" style="margin:18px 10px 0">Hold a call to pin, rename, archive or delete it.</p>';
  }
  function openDrawer() {
    closeDrawer(true);
    S.histQ = '';
    var back = document.createElement('div');
    back.className = 'drawer-back'; back.setAttribute('data-act', 'drawer-close');
    var d = document.createElement('aside');
    d.className = 'drawer'; d.id = 'drawer'; d.innerHTML = drawerHtml();
    document.body.appendChild(back); document.body.appendChild(d);
    requestAnimationFrame(function () { back.classList.add('on'); d.classList.add('on'); });
    refreshList().then(function () {
      var x = $('#drawer');
      if (!x || x.contains(document.activeElement)) return; // already typing in the search
      x.innerHTML = drawerHtml(); applySearch(x);
    });
  }
  function closeDrawer(now) {
    var d = $('#drawer'), b = $('.drawer-back');
    if (!d && !b) return;
    if (now) { if (d) d.remove(); if (b) b.remove(); return; }
    if (d) d.classList.remove('on'); if (b) b.classList.remove('on');
    setTimeout(function () { if (d) d.remove(); if (b) b.remove(); }, 220);
  }
  function callMenu(id) {
    var c = S.calls.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var m = callMeta()[id] || {};
    modal('<div class="h2">' + esc(callTitle(c)) + '</div><div class="list" style="margin-top:16px">' +
      '<button class="item" data-act="call-pin" data-id="' + esc(id) + '">' + ico('pin') + '<div class="grow">' + (m.pinned ? 'Unpin' : 'Pin to top') + '</div></button>' +
      (c.status === 'finished' ? '<button class="item" data-act="call-again" data-id="' + esc(id) + '">' + ico('refresh') + '<div class="grow">Call again</div></button>' : '') +
      '<button class="item" data-act="call-rename" data-id="' + esc(id) + '">' + ico('edit') + '<div class="grow">Rename</div></button>' +
      '<button class="item" data-act="call-archive" data-id="' + esc(id) + '">' + ico('brief') + '<div class="grow">' + (m.archived ? 'Move back to history' : 'Archive') + '</div></button>' +
      '<button class="item" style="color:var(--bad)" data-act="call-delete" data-id="' + esc(id) + '">' + ico('trash') + '<div class="grow">Delete</div></button></div>' +
      '<button class="btn secondary block" style="margin-top:16px" data-close>Close</button>');
  }
  function redrawDrawer() { var x = $('#drawer'); if (x) { x.innerHTML = drawerHtml(); applySearch(x); } renderSide(); }
  function renderScheduled() {
    var list = S.calls.filter(function (c) { return c.status === 'draft' && c.scheduled_for; }).sort(function (a, b) { return a.scheduled_for < b.scheduled_for ? -1 : 1; });
    $('#main').innerHTML = '<div class="page"><div class="pagehead"><a class="icon-btn" href="#/" title="Back">' + ico('back') + '</a><div class="h2">Scheduled calls</div></div>' +
      (list.length ? '<div class="list">' + list.map(function (c) {
        return '<a class="item" href="#/call/' + esc(c.id) + '">' + ico('clock') + '<div class="grow"><b>' + esc(c.business_name || pretty(c.to_e164)) + '</b><div class="small">' + esc(c.goal || '') + '</div></div><span class="pill info">' + esc(schedText(c.scheduled_for)) + '</span></a>';
      }).join('') + '</div>' : '<div class="card center" style="padding:28px"><p class="sub">No calls planned yet.</p><p class="small" style="margin-top:6px">Plan a call and I make it at that time, inside your limits.</p></div>') +
      '<button class="btn primary big block" style="margin-top:18px" data-act="schedule-new">' + ico('clock') + 'Schedule a call</button></div>';
  }

  // Search in the history: hides what doesn't match, so typing never redraws the list.
  function searchHtml(n) {
    return n > 5 ? '<div class="hintbar hist-search"><input type="search" data-search placeholder="Search your calls" aria-label="Search your calls" autocomplete="off" value="' + esc(S.histQ || '') + '"></div>' : '';
  }
  function searchKey(c) { return ' data-q="' + esc([callTitle(c), c.business_name, digits(c.to_e164), c.headline, c.goal, c.request_text].filter(Boolean).join(' ').toLowerCase()) + '"'; }
  function applySearch(root) {
    if (!root || !root.querySelector('[data-search]')) return;
    var q = (S.histQ || '').trim().toLowerCase(), num = /^[+\d\s()-]+$/.test(q) ? digits(q) : '', shown = 0;
    root.querySelectorAll('[data-q]').forEach(function (el) {
      var hit = !q || el.dataset.q.indexOf(q) >= 0 || (num.length > 2 && el.dataset.q.indexOf(num) >= 0);
      el.style.display = hit ? '' : 'none'; if (hit) shown += 1;
    });
    root.querySelectorAll('.hist-group').forEach(function (g) {
      g.style.display = [].some.call(g.querySelectorAll('[data-q]'), function (x) { return x.style.display !== 'none'; }) ? '' : 'none';
    });
    var none = root.querySelector('.hist-none'); if (none) none.style.display = shown ? 'none' : '';
  }
  document.addEventListener('input', function (e) {
    if (!e.target.matches || !e.target.matches('[data-search]')) return;
    S.histQ = e.target.value; applySearch(e.target.closest('#drawer') || $('#main'));
  });
  function renderHistory() {
    var sched = S.calls.filter(function (c) { return c.status === 'draft' && c.scheduled_for; });
    var rest = S.calls.filter(function (c) { return sched.indexOf(c) < 0 && isRoot(c); });
    var groups = [['Scheduled', sched], ['Today', rest.filter(function (c) { return isToday(c.created_at); })], ['Earlier', rest.filter(function (c) { return !isToday(c.created_at); })]];
    var body = groups.map(function (g) {
      if (!g[1].length) return '';
      return '<div class="hist-group"><div class="h3" style="margin:22px 0 10px 4px">' + g[0] + '</div><div class="list">' + g[1].map(function (c) {
        var z = lastOf(c);
        return '<a class="item"' + searchKey(c) + ' href="#/call/' + esc(c.id) + '"><div class="grow"><b>' + esc(callTitle(c)) + '</b>' +
          '<div class="small">' + esc(z.headline || c.goal || c.request_text || '') + '</div></div><span class="small">' + esc(c.scheduled_for && c.status === 'draft' ? schedText(c.scheduled_for) : whenText(z.created_at)) + '</span>' + pill(z) + '</a>';
      }).join('') + '</div></div>';
    }).join('');
    $('#main').innerHTML = '<div class="page"><div class="h2">History</div>' + searchHtml(S.calls.length) + '<p class="sub center hist-none" style="margin-top:22px;display:none">No calls match.</p>' +
      (body || '<div class="card center" style="margin-top:22px;padding:36px"><p class="sub">No calls yet.</p><a class="btn primary" style="margin-top:14px" href="#/">Make your first call</a></div>') +
      '<p class="small center" style="margin-top:20px">' + ico('lock', 'sm') + ' Text only. Audio is never stored.</p></div>';
    applySearch($('#main'));
  }

  // ---------------------------------------------------------------- balance and top-ups
  function money(c) { c = Number(c) || 0; return (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toFixed(2); }
  function balText() { return S.billing && S.billing.enabled ? (S.billing.unlimited ? '∞' : money(S.billing.balance_cents)) : ''; }
  function stepText(b) { return b && b.billing_step_seconds === 1 ? 'by the second' : 'per started minute'; }
  // The call card shows this call's own price (it depends on the number called), filled in when it arrives.
  function costLine(c) {
    var b = S.billing;
    if (!b || !b.enabled) return '';
    if (b.unlimited) return '<br><span>Unlimited calls on this account</span>';
    var key = c ? c.id + '|' + c.to_e164 + '|' + (c.caller_id_id || '') : '';
    S.prices = S.prices || {};
    var known = key && S.prices[key];
    if (c && !known) {
      Api.callPrice(c.id).then(function (r) {
        S.prices[key] = r.price_per_minute_cents;
        var el = document.querySelector('[data-call-price="' + c.id + '"]');
        if (el) el.textContent = money(r.price_per_minute_cents);
      }).catch(function () {});
    }
    return '<br><b data-call-price="' + esc(c ? c.id : '') + '">' + money(known || b.price_per_minute_cents) + '</b> <span>a minute, ' + stepText(b) + ', only while connected · balance</span> ' + money(b.balance_cents);
  }
  function paintBalance() {
    var t = balText();
    document.querySelectorAll('[data-bal-chip] span,[data-bal-side]').forEach(function (x) { x.textContent = t; });
    var chip = $('[data-bal-chip]');
    if (chip) { chip.style.display = t ? '' : 'none'; chip.classList.toggle('low', !!(S.billing && S.billing.enabled && !S.billing.can_call)); }
  }
  async function loadBilling() {
    if (!Api.billing) return null;
    try { S.billing = await Api.billing(); } catch (e) { return null; }
    paintBalance();
    return S.billing;
  }
  function lowBalanceModal(msg) {
    modal('<div class="h2">Add money to call</div><p class="sub" style="margin:8px 0 16px">' + esc(msg || 'Your balance is too low for a call.') + '</p>' +
      '<div class="btn-row"><a class="btn primary" href="#/balance">' + ico('euro', 'sm') + 'Add money</a><button class="btn secondary" data-close>Not now</button></div>');
  }
  // Stripe sends the user back to /?topup=<session id>#/balance. Count the payment right away, then tidy the address.
  async function handleTopupReturn() {
    var m = /[?&]topup=([^&#]+)/.exec(location.search);
    if (!m) return;
    var id = decodeURIComponent(m[1]);
    try { history.replaceState(null, '', location.pathname + (location.hash || '#/balance')); } catch (e) {}
    if (id === 'cancelled') { toast('Top-up cancelled. Nothing was charged.'); return; }
    try {
      var r = await Api.syncTopup(id);
      S.billing = r.billing; paintBalance();
      toast(r.paid ? 'Payment received. Your balance is ' + money(r.billing.balance_cents) + '.' : 'The payment is not finished yet. It will show up here once it is.');
    } catch (e) { fail(e); }
  }
  async function renderBalance() {
    var b = S.billing || await loadBilling();
    if (!b) { $('#main').innerHTML = '<div class="page"><div class="h2">Balance</div><p class="sub" style="margin-top:8px">The balance could not be loaded. Try again.</p></div>'; return; }
    var kindIco = { welcome: 'check', topup: 'plus', call: 'phone', refund: 'back', adjust: 'euro' };
    var packs = (b.packs_cents || []).map(function (c, i) {
      return '<button class="pack' + (i === 1 ? ' sel' : '') + '" data-act="topup" data-c="' + c + '"><b>' + esc(money(c)) + '</b><span>about ' + Math.floor(c / b.price_per_minute_cents) + ' min</span></button>';
    }).join('');
    var priceRows = (b.prices || []).map(function (p) {
      return '<div style="display:flex;justify-content:space-between;padding:4px 0"><span>' + esc(p.label) + '</span><b>' + esc(money(p.cents)) + ' a minute</b></div>';
    }).join('');
    $('#main').innerHTML = '<div class="page"><div class="h2">Balance</div>' +
      '<div class="card bal-card" style="margin-top:22px"><div class="small">Your balance</div><div class="bal-big' + (b.can_call ? '' : ' low') + '">' + esc(money(b.balance_cents)) + '</div>' +
      '<div class="small">' + (b.can_call ? 'About ' + b.minutes_left + ' min of calls' : 'Add money to make your next call') + ' · ' + esc(money(b.price_per_minute_cents)) + ' a minute</div></div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Add money</div>' +
      (b.payments ? '<div class="packs">' + packs + '</div>' +
        '<form class="custom-topup" data-form="topup-custom"><label class="numfield">$<input name="amt" type="number" inputmode="decimal" min="' + ((b.min_topup_cents || 500) / 100) + '" step="1" placeholder="Other amount, from $' + ((b.min_topup_cents || 500) / 100) + '" required></label><button class="btn primary small">Add</button></form>' +
        '<p class="small" style="margin:10px 4px 0">You pay securely with Stripe. Only the time the call is connected is charged, ' + stepText(b) + '. Calls nobody answers are free.</p>' +
        (priceRows ? '<div class="card" style="margin-top:12px;padding:12px 14px"><div class="small" style="margin-bottom:6px">Prices from the Dialess number</div>' + priceRows + '</div>' : '') +
        (b.welcome_needs_phone ? '<a class="notice" style="margin-top:12px;display:flex" href="#/phone">' + ico('phone') + '<div>Confirm your phone number by SMS to get <b>' + esc(money(b.welcome_credit_cents)) + '</b> of free calls.</div></a>' : '') +
        (b.welcome_needs_id ? '<a class="notice" style="margin-top:12px;display:flex" href="#/id">' + ico('shield') + '<div>Verify your ID once to get <b>' + esc(money(b.welcome_credit_cents)) + '</b> of free calls.</div></a>' : '') +
        (b.test_mode ? '<div class="notice" style="margin-top:12px">' + ico('alert') + '<div>Test mode: no real money is taken. Pay with card <b>4242 4242 4242 4242</b>, any future date and any CVC.</div></div>' : '') +
        (b.demo ? '<div class="notice" style="margin-top:12px">' + ico('alert') + '<div>Demo: top-ups are added at once, with no payment.</div></div>' : '')
        : '<div class="notice">' + ico('alert') + '<div>Top-ups are not switched on yet.</div></div>') +
      '<div class="h3" style="margin:24px 0 10px 4px">History</div><div class="list">' +
      ((b.ledger || []).length ? b.ledger.map(function (l) {
        var inner = ico(kindIco[l.kind] || 'euro') + '<div class="grow"><b>' + esc(l.note || l.kind) + '</b><div class="small">' + esc(whenText(l.at)) + '</div></div>' +
          '<span class="amt' + (l.amount_cents < 0 ? '' : ' plus') + '">' + (l.amount_cents < 0 ? '' : '+') + esc(money(l.amount_cents)) + '</span>';
        return l.call_id ? '<a class="item" href="#/call/' + esc(l.call_id) + '">' + inner + '</a>' : '<div class="item">' + inner + '</div>';
      }).join('') : '<div class="item"><div class="grow small">Nothing yet.</div></div>') + '</div></div>';
    loadBilling().then(function (nb) { if (nb && S.route.name === 'balance' && JSON.stringify(nb) !== JSON.stringify(b)) renderBalance(); });
  }

  // Phone number on the account (confirmed by SMS) and, optionally, showing it on calls.
  function acctPhoneHtml() {
    var a = S.acctPhone;
    var first = a && a.confirmed && a.phone
      ? '<div class="item">' + ico('phone') + '<div class="grow"><b>' + esc(pretty(a.phone)) + '</b><div class="small">Confirmed by SMS.</div></div><span class="pill ok">' + ico('check', 'sm') + 'Verified</span></div>'
      : '<a class="item" href="#/phone">' + ico('phone') + '<div class="grow"><b>Add your phone number</b><div class="small">We text you a code to confirm it. No call needed.</div></div><span class="small" style="font-weight:700;color:var(--text)">Add</span>' + ico('chev', 'sm chev') + '</a>';
    var second = ownNumber()
      ? '<div class="item">' + ico('users') + '<div class="grow"><b>Calls show your number</b><div class="small">' + esc(pretty(S.callerId.phone_e164)) + '. You can switch on each call card.</div></div></div>'
      : '<a class="item" href="#/setup/number">' + ico('users') + '<div class="grow"><b>Calls show the Dialess number</b><div class="small">Optional: show your own number instead.</div></div><span class="small" style="font-weight:700;color:var(--text)">Set up</span>' + ico('chev', 'sm chev') + '</a>';
    return first + second;
  }
  function renderPhone() {
    var P = S.phoneAdd || {};
    $('#main').innerHTML = '<div class="page"><div class="pagehead"><a class="icon-btn" href="#/settings" title="Back">' + ico('back') + '</a><div class="h2">Your phone number</div></div>' +
      (P.sentTo
        ? '<p class="sub" style="margin:0 0 16px">We sent a 6-digit code by SMS to <b>' + esc(pretty(P.sentTo)) + '</b>.' + (Api.mode === 'demo' ? ' In the demo it is <b>123456</b>.' : '') + '</p>' +
          '<form data-form="phone-confirm"><label class="field"><span>Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required autofocus></label><button class="btn primary big block" style="margin-top:14px">Confirm</button></form>' +
          '<p class="small center" style="margin-top:14px"><a class="link" href="#" data-act="phone-resend">Send a new code</a> · <a class="link" href="#" data-act="phone-change">Change number</a></p>'
        : '<p class="sub" style="margin:0 0 16px">We text you a code to confirm it\'s yours. No call needed.</p>' +
          '<form data-form="phone-add">' + phoneField('Your mobile number', '', true) + '<button class="btn primary big block" style="margin-top:14px">' + ico('msg') + 'Send me a code</button></form>') +
      '</div>';
  }
  function renderSettings() {
    if (!S.acctPhoneLoading && Api.accountPhone) { S.acctPhoneLoading = true; Api.accountPhone().then(function (a) { S.acctPhone = a; var el = $('#acct-phone'); if (el) el.innerHTML = acctPhoneHtml(); }).catch(function () {}).then(function () { S.acctPhoneLoading = false; }); }
    var p = S.profile || {};
    var th = currentTheme();
    var seg = [['light', 'sun', 'Light'], ['dark', 'moon', 'Dark'], ['system', '', 'System']].map(function (x) {
      return '<button class="' + (th === x[0] ? 'on' : '') + '" data-act="theme" data-t="' + x[0] + '">' + (x[1] ? ico(x[1], 'sm') : '') + x[2] + '</button>';
    }).join('');
    $('#main').innerHTML = '<div class="page"><div class="h2">Settings</div>' +
      '<div class="card row" style="margin-top:22px"><button data-act="change-avatar" title="Change picture">' + userAvatar() + '</button>' +
      (p.name_verified
        ? '<div class="grow"><b data-no-i18n>' + esc(p.display_name || '') + '</b><div class="small">' + ico('lock', 'sm') + ' Verified from your ID. The AI uses this name on calls.</div></div></div>'
        : '<form class="grow row" data-form="name"><input class="inp grow" name="name" maxlength="80" value="' + esc(p.display_name || '') + '" placeholder="Your name" aria-label="Your name" required><button class="btn secondary small">Save</button></form></div>' +
          (S.identity && S.identity.enabled ? '<div class="list" style="margin-top:10px"><a class="item" href="#/id">' + ico('shield') + '<div class="grow">Verify your ID<div class="small">' + (S.identity.required ? 'Needed before your first call' : 'Optional. Your calls then use the name on your ID') + '</div></div>' + ico('chev', 'sm chev') + '</a></div>' : '')) +
      '<div class="h3" style="margin:24px 0 10px 4px">Phone number</div><div class="list" id="acct-phone">' + acctPhoneHtml() + '</div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Notifications</div><div class="list"><button class="item" data-act="notif-on">' + ico('bell') + '<div class="grow">Notify me<div class="small">When a business asks you something, and when a call is done. Even when Dialess is closed.</div></div>' +
        '<span class="small" style="font-weight:700;color:var(--text)">' + (!window.Notification ? 'Not supported here' : Notification.permission === 'granted' ? 'On' : Notification.permission === 'denied' ? 'Blocked in the browser' : 'Turn on') + '</span></button></div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Appearance</div><div class="seg" style="max-width:360px">' + seg + '</div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Language</div><div class="list">' +
      '<label class="item">' + ico('globe') + '<div class="grow">You read in</div><select class="inp" data-change="lang" aria-label="Language you read in">' + LANGS.map(function (l) {
        return '<option data-no-i18n value="' + l[0] + '"' + (l[0] === (p.app_language || 'en') ? ' selected' : '') + '>' + esc(l[1]) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="item">' + ico('phone') + '<div class="grow">The AI speaks<div class="small">New calls use your last call\'s language. Change it on each call card.</div></div><select class="inp" data-change="default-call-lang" aria-label="Default call language">' + callLangOptions(p.call_language || 'auto', true) + '</select></label>' +
      '<button class="item" data-act="toggle-original">' + ico('msg') + '<div class="grow">Show original words<div class="small">The business\'s own words, in their language, under each translation</div></div><span class="switch' + (p.show_original !== false ? ' on' : '') + '"></span></button></div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Extra fees</div><div class="list"><form class="item" data-form="default-fee">' + ico('euro') + '<div class="grow">Most I\'ll accept on top of the price<div class="small">For example a booking or late-change fee. The AI never agrees to more. 0 = no extra fees.</div></div><span>$</span>' +
      '<input class="inp" style="width:90px" type="number" name="fee" min="0" max="10000" step="1" value="' + (Number(p.default_max_fee_eur) || 0) + '" aria-label="Most extra fee in dollars"><button class="btn secondary small">Save</button></form></div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Privacy and safety</div><div class="list">' +
      '<button class="item" data-act="privacy">' + ico('shield') + '<div class="grow">Privacy and safety<div class="small">What the AI says, what is kept, your history</div></div>' + ico('chev', 'sm chev') + '</button></div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Other ways to ask</div><div class="list">' +
      '<button class="item" data-act="telegram">' + ico('plane') + '<div class="grow">Telegram<div class="small">Send your request to the Dialess bot and confirm with one tap</div></div><span class="pill info">Soon</span></button>' +
      '</div>' +
      '<div class="h3" style="margin:24px 0 10px 4px">Account</div><div class="list">' +
      (isBiz()
        ? '<button class="item" data-act="acct-menu">' + ico('brief') + '<div class="grow">Business account<div class="small" data-no-i18n>' + esc(p.business_name || '') + '</div></div>' + ico('chev', 'sm chev') + '</button>'
        : '<a class="item" href="#/business">' + ico('brief') + '<div class="grow">Personal account<div class="small">Have a business? Get an AI receptionist for its phone.</div></div>' + ico('chev', 'sm chev') + '</a>') + '</div>' +
      '<button class="btn secondary" style="margin-top:24px" data-act="signout">' + ico('out', 'sm') + 'Sign out</button></div>';
  }

  // ---------------------------------------------------------------- Dialess for business: the AI receptionist
  // Business accounts keep everything personal accounts have, plus a receptionist that answers the
  // business's phone: setup (#/business/setup), dashboard (#/business), inbox and the incoming call log.
  function isBiz() { return !!(S.profile && S.profile.account_type === 'business'); }
  var B = { data: null, calls: null, requests: null, tab: 'open', loading: false, reqById: {} };
  var RC_OUTCOME = {
    answered: ['ok', 'Answered'], booking: ['warn', 'Booking request'], message: ['warn', 'Message'], transferred: ['ok', 'Put through'],
    missed: ['bad', 'Missed'], short: ['info', 'Hung up'], spam: ['info', 'Spam'], live: ['bad live', 'On the line']
  };
  function rcPill(c) {
    var k = c.status === 'finished' || c.outcome === 'missed' ? (c.outcome || 'answered') : 'live';
    var s = RC_OUTCOME[k] || RC_OUTCOME.answered;
    return '<span class="pill ' + s[0] + '">' + esc(s[1]) + '</span>';
  }
  function reqPill(q) {
    if (q.status === 'confirmed') return '<span class="pill ok">' + ico('check', 'sm') + 'Confirmed</span>';
    if (q.status === 'done') return '<span class="pill ok">' + ico('check', 'sm') + 'Done</span>';
    if (q.status === 'declined') return '<span class="pill bad">Declined</span>';
    if (q.urgent) return '<span class="pill bad">Urgent</span>';
    return '<span class="pill warn">' + (q.kind === 'booking' ? 'Needs OK' : 'New') + '</span>';
  }
  function callerOf(x) { return x.caller_name || (x.from_e164 || x.caller_phone ? pretty(x.from_e164 || x.caller_phone) : 'Hidden number'); }
  async function loadBiz() {
    var d = await Api.business();
    B.data = d;
    renderSide();
    return d;
  }
  function bizHead(title, back) {
    return '<div class="pagehead">' + (back ? '<a class="icon-btn" href="#/' + back + '" title="Back">' + ico('back') + '</a>' : '') + '<div class="h2 grow">' + esc(title) + '</div></div>';
  }
  function bizTabs(cur) {
    var n = B.data && B.data.counts ? B.data.counts.new_requests : 0;
    var tabs = [['', 'Overview'], ['inbox', 'Inbox' + (n ? ' · ' + n : '')], ['calls', 'Calls'], ['setup', 'Setup']];
    return '<div class="seg biz-tabs">' + tabs.map(function (t) {
      return '<button class="' + (cur === t[0] ? 'on' : '') + '" data-act="biz-tab" data-to="' + t[0] + '">' + esc(t[1]) + '</button>';
    }).join('') + '</div>';
  }

  function renderBusiness() {
    if (!isBiz()) return renderBusinessPitch();
    var sub = S.route.sub || '';
    if (sub === 'call' && S.route.id) return renderBizCall(S.route.id);
    $('#main').innerHTML = '<div class="page wide">' + bizHead('Receptionist') + bizTabs(sub) + '<div id="biz-body"><div class="center" style="padding:40px"><span class="spinner"></span></div></div></div>';
    var body = function (h) { var el = $('#biz-body'); if (el && S.route.name === 'business' && (S.route.sub || '') === sub) el.innerHTML = h; };
    var run = sub === 'setup' ? bizSetupHtml : sub === 'inbox' ? bizInboxHtml : sub === 'calls' ? bizCallsHtml : bizOverviewHtml;
    return loadBiz().then(function () { var tb = $('.biz-tabs'); if (tb) tb.outerHTML = bizTabs(sub); return run(); }).then(body).catch(function (e) {
      if (e && e.code === 'not_business') { S.profile.account_type = 'personal'; return renderBusinessPitch(); }
      body('<div class="notice bad">' + ico('alert') + '<div>' + esc(e.message || 'Could not load the receptionist.') + '</div></div>');
    }).then(function () {
      clearTimeout(timers.poll);
      if (sub === '' || sub === 'inbox' || sub === 'calls') timers.poll = setTimeout(function () { if (S.route.name === 'business' && (S.route.sub || '') === sub && !$('.modal-back')) renderBusiness(); }, 20000);
    });
  }

  // Overview: is it answering, the number, what came in.
  async function bizOverviewHtml() {
    var d = B.data, b = d.business;
    var got = await Promise.all([Api.bizRequests('open'), Api.bizCalls(6)]);
    var reqs = got[0], calls = got[1];
    var state = d.live ? ['ok', 'Answering calls', 'The AI picks up every call to ' + (d.number_pretty || 'your number') + ', day and night.']
      : d.gaps.length ? ['warn', 'Needs setup', 'A few things are missing before it can answer.']
      : ['info', 'Switched off', b.transfer_phone ? 'Calls go straight to ' + pretty(b.transfer_phone) + '.' : 'Callers hear that you can\'t take the call right now.'];
    var html = '<div class="card biz-status"><div class="row" style="gap:14px;align-items:flex-start"><div class="badge-ic ' + state[0] + '">' + ico(d.live ? 'phone' : d.gaps.length ? 'alert' : 'phone-off') + '</div>' +
      '<div class="grow"><b style="font-size:18px">' + esc(state[1]) + '</b><div class="small" style="margin-top:4px">' + esc(state[2]) + '</div></div>' +
      '</div>' +
      (!d.gaps.length ? '<div class="list" style="margin-top:14px"><button class="item" data-act="biz-toggle">' + ico('phone') + '<div class="grow">Answer my calls<div class="small">' + (b.receptionist_on ? 'On. Switch off to send calls ' + (b.transfer_phone ? 'straight to ' + esc(pretty(b.transfer_phone)) : 'to a "call later" message') : 'Off. Switch on and the AI picks up') + '</div></div><span class="switch' + (b.receptionist_on ? ' on' : '') + '"></span></button></div>' : '') +
      (d.gaps.length ? '<div class="notice warn" style="margin-top:14px">' + ico('alert') + '<div>' + d.gaps.map(esc).join('<br>') + '</div></div>' +
        '<div class="btn-row" style="margin-top:14px">' + (!b.phone_e164 ? '<button class="btn primary" data-act="biz-number">' + ico('sim', 'sm') + 'Get your number</button>' : '') +
        '<a class="btn ' + (b.phone_e164 ? 'primary' : 'secondary') + '" href="#/business/setup">' + ico('edit', 'sm') + 'Finish setup</a></div>' : '') +
      (b.phone_e164 ? '<div class="list" style="margin-top:14px"><div class="item">' + ico('sim') + '<div class="grow"><b data-no-i18n>' + esc(d.number_pretty) + '</b><div class="small">Your Dialess number. Put it on your website, or forward your own number to it.</div></div>' +
        '<button class="icon-btn ghost" data-act="biz-copy" data-n="' + esc(b.phone_e164) + '" title="Copy" aria-label="Copy the number">' + ico('copy', 'sm') + '</button></div>' +
        '<button class="item" data-act="biz-forward">' + ico('refresh') + '<div class="grow">Keep your own number<div class="small">Forward calls you miss to Dialess, in one minute</div></div>' + ico('chev', 'sm chev') + '</button></div>' : '') +
      '</div>';
    var c = d.counts || {};
    html += '<div class="biz-stats"><a class="card" href="#/business/inbox"><div class="small">Waiting for you</div><div class="num">' + (c.new_requests || 0) + '</div></a>' +
      '<a class="card" href="#/business/calls"><div class="small">Calls today</div><div class="num">' + (c.calls_today || 0) + '</div></a>' +
      '<a class="card" href="#/business/calls"><div class="small">Last 7 days</div><div class="num">' + (c.calls_week || 0) + '</div></a></div>';
    html += '<div class="h3" style="margin:24px 0 10px 4px">Inbox</div>' + (reqs.length ? '<div class="stack">' + reqs.slice(0, 3).map(reqCard).join('') + '</div>' +
      (reqs.length > 3 ? '<a class="link small" style="display:block;margin:10px 4px" href="#/business/inbox">See all ' + reqs.length + '</a>' : '')
      : '<div class="card small">Messages and booking requests the AI takes show up here.</div>');
    html += '<div class="h3" style="margin:24px 0 10px 4px">Latest calls</div>' + (calls.length ? '<div class="list">' + calls.map(rcItem).join('') + '</div>' : '<div class="card small">No calls yet.' + (b.phone_e164 ? ' Call ' + esc(d.number_pretty) + ' from your phone to try it.' : '') + '</div>');
    if (Api.simulate || Api.mode === 'demo') html += '<button class="btn secondary small" style="margin-top:14px" data-act="biz-simulate">' + ico('spark', 'sm') + 'Play a test call</button>';
    html += '<p class="small" style="margin-top:22px">' + esc(d.pricing.text) + ' Paid from your <a class="link" href="#/balance">balance</a>' + (d.balance_text ? ' (now ' + esc(d.balance_text) + ')' : '') + '.</p>';
    return html;
  }

  function rcItem(c) {
    return '<a class="item" href="#/business/call/' + esc(c.id) + '"><span class="avatar sm">' + esc(initials(c.caller_name || '#')) + '</span><div class="grow"><b data-no-i18n>' + esc(callerOf(c)) + '</b>' +
      '<div class="small">' + esc(c.summary || c.topic || (c.status === 'finished' ? '' : 'On the line now')) + '</div><div class="small">' + esc(whenText(c.started_at)) + (c.duration_s ? ' · ' + esc(durText(c.duration_s)) : '') + '</div></div>' + rcPill(c) + '</a>';
  }
  function reqCard(q) {
    B.reqById[q.id] = q;
    var phone = q.caller_phone ? '<a class="link" href="tel:' + esc(q.caller_phone) + '" data-no-i18n>' + esc(pretty(q.caller_phone)) + '</a>' : '';
    var open = q.status === 'new';
    var btns = open
      ? (q.kind === 'booking'
        ? '<button class="btn primary small" data-act="req-set" data-id="' + esc(q.id) + '" data-s="confirmed">' + ico('check', 'sm') + 'Confirmed</button><button class="btn secondary small" data-act="req-set" data-id="' + esc(q.id) + '" data-s="declined">Decline</button>'
        : '<button class="btn primary small" data-act="req-set" data-id="' + esc(q.id) + '" data-s="done">' + ico('check', 'sm') + 'Done</button>')
      : '<button class="btn secondary small" data-act="req-set" data-id="' + esc(q.id) + '" data-s="new">Reopen</button>';
    return '<div class="card req"><div class="row" style="gap:12px;align-items:flex-start"><div class="badge-ic ' + (q.kind === 'booking' ? 'warn' : 'info') + ' sm">' + ico(q.kind === 'booking' ? 'cal' : 'msg') + '</div>' +
      '<div class="grow"><b data-no-i18n>' + esc(q.caller_name || 'Caller') + '</b> ' + phone + '<div class="small">' + (q.kind === 'booking' ? 'Booking request' : 'Message') + ' · ' + esc(whenText(q.created_at)) + '</div></div>' + reqPill(q) + '</div>' +
      '<p style="margin:10px 0 0;white-space:pre-wrap">' + esc(q.text) + '</p>' +
      (q.wanted_local ? '<div class="small" style="margin-top:6px">' + ico('clock', 'sm') + ' Wants ' + esc(fmtLocal(q.wanted_local)) + '</div>' : '') +
      '<div class="btn-row" style="margin-top:12px">' + btns +
      (q.caller_phone ? '<button class="btn secondary small" data-act="req-callback" data-id="' + esc(q.id) + '">' + ico('phone', 'sm') + 'Call back with Dialess</button>' : '') +
      (q.call_id ? '<a class="btn secondary small" href="#/business/call/' + esc(q.call_id) + '">The call</a>' : '') + '</div></div>';
  }

  async function bizInboxHtml() {
    var tab = B.tab || 'open';
    var reqs = await Api.bizRequests(tab === 'open' ? 'open' : 'all');
    if (tab !== 'open') reqs = reqs.filter(function (q) { return q.status !== 'new'; });
    B.requests = reqs;
    return '<div class="seg" style="max-width:320px;margin-bottom:16px"><button class="' + (tab === 'open' ? 'on' : '') + '" data-act="req-tab" data-t="open">To do</button><button class="' + (tab !== 'open' ? 'on' : '') + '" data-act="req-tab" data-t="done">Handled</button></div>' +
      (reqs.length ? '<div class="stack">' + reqs.map(reqCard).join('') + '</div>'
        : '<div class="card center" style="padding:32px"><div class="badge-ic ok" style="margin:0 auto">' + ico('check') + '</div><p class="sub" style="margin-top:12px">' + (tab === 'open' ? 'Nothing waiting. New messages and booking requests land here.' : 'Nothing handled yet.') + '</p></div>');
  }

  async function bizCallsHtml() {
    var calls = await Api.bizCalls(100);
    B.calls = calls;
    return calls.length ? '<div class="list">' + calls.map(rcItem).join('') + '</div>'
      : '<div class="card center" style="padding:32px"><p class="sub">No incoming calls yet.</p></div>';
  }

  async function renderBizCall(id) {
    $('#main').innerHTML = '<div class="page wide">' + bizHead('Call', 'business/calls') + '<div id="biz-body"><div class="center" style="padding:40px"><span class="spinner"></span></div></div></div>';
    var r;
    try { r = await Api.bizCall(id); } catch (e) { $('#biz-body').innerHTML = '<div class="notice bad">' + ico('alert') + '<div>' + esc(e.message) + '</div></div>'; return; }
    if (S.route.name !== 'business' || S.route.id !== id) return;
    var c = r.call;
    var lines = (c.transcript || []).map(function (l) {
      var t = l.t != null ? '<time>' + mmss(l.t) + '</time>' : '';
      if (l.speaker === 'system') return '<div class="sysline">' + ico('phone', 'sm') + esc(l.original) + '</div>';
      var body = esc(l.translated || l.original) + (l.translated && showOriginal() ? '<span class="orig">' + esc(l.original) + '</span>' : '');
      if (l.speaker === 'ai') return '<div class="msg ai"><div class="avatar ai sm"></div><div><div class="who">Receptionist ' + t + '</div><div class="bubble">' + body + '</div></div></div>';
      return '<div class="msg them"><div class="avatar sm">' + esc(initials(c.caller_name || '#')) + '</div><div><div class="who"><span data-no-i18n>' + esc(callerOf(c)) + '</span> ' + t + '</div><div class="bubble">' + body + '</div></div></div>';
    }).join('');
    $('#biz-body').innerHTML = '<div class="card"><div class="row" style="gap:12px"><span class="avatar">' + esc(initials(c.caller_name || '#')) + '</span><div class="grow"><b data-no-i18n style="font-size:18px">' + esc(callerOf(c)) + '</b>' +
      '<div class="small">' + esc(whenText(c.started_at)) + (c.duration_s ? ' · ' + esc(durText(c.duration_s)) : '') + (c.cost_cents ? ' · ' + esc(money(c.cost_cents)) : '') + '</div></div>' + rcPill(c) + '</div>' +
      (c.summary ? '<p style="margin:14px 0 0">' + esc(c.summary) + '</p>' : c.status !== 'finished' ? '<p class="small" style="margin:14px 0 0">Writing the summary…</p>' : '') +
      (c.transferred_to ? '<div class="small" style="margin-top:8px">' + ico('phone', 'sm') + ' ' + (c.transfer_seconds ? 'Put through to ' : 'Tried to put through to ') + esc(pretty(c.transferred_to)) + (c.transfer_reason ? ': ' + esc(c.transfer_reason) : '') + '</div>' : '') +
      '<div class="btn-row" style="margin-top:14px">' + (c.from_e164 ? '<a class="btn secondary small" href="tel:' + esc(c.from_e164) + '">' + ico('phone', 'sm') + 'Call back</a><button class="btn secondary small" data-act="rc-callback" data-id="' + esc(c.id) + '">' + ico('spark', 'sm') + 'Call back with Dialess</button>' : '') +
      (c.status === 'finished' ? '<button class="btn secondary small" style="color:var(--bad)" data-act="rc-delete" data-id="' + esc(c.id) + '">' + ico('trash', 'sm') + 'Delete</button>' : '') + '</div></div>' +
      (r.requests.length ? '<div class="h3" style="margin:22px 0 10px 4px">Taken on this call</div><div class="stack">' + r.requests.map(reqCard).join('') + '</div>' : '') +
      '<div class="h3" style="margin:22px 0 10px 4px">Transcript</div>' +
      (lines ? '<div class="transcript inset">' + lines + '</div>' : '<div class="card small">' + (c.outcome === 'missed' ? 'Nobody answered this call.' : c.status === 'finished' ? 'No transcript for this call.' : 'The transcript arrives a few seconds after the call ends.') + '</div>') +
      '<p class="small" style="margin-top:14px">' + ico('lock', 'sm') + ' Audio is never recorded. Callers hear that the AI is an AI and that the call is transcribed.</p>';
    if (c.status !== 'finished' && c.outcome !== 'missed') { clearTimeout(timers.poll); timers.poll = setTimeout(function () { if (S.route.name === 'business' && S.route.id === id) renderBizCall(id); }, 4000); }
  }

  // Setup: everything the receptionist knows and does, on one page.
  function timeSel(name, cur, label) {
    var opts = [];
    for (var m = 0; m <= 24 * 60; m += 30) opts.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
    if (opts.indexOf(cur) < 0) { opts.push(cur); opts.sort(); }
    return '<select class="inp" name="' + name + '" aria-label="' + label + '">' + opts.map(function (o) { return '<option' + (o === cur ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>';
  }
  var TZS = ['Europe/Vilnius', 'Europe/Riga', 'Europe/Tallinn', 'Europe/Warsaw', 'Europe/Kyiv', 'Europe/Berlin', 'Europe/London', 'Europe/Paris', 'Europe/Madrid', 'Europe/Istanbul', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'];
  function bizSetupHtml() {
    var d = B.data, b = d.business;
    var langs = Lang.CALL_LANGS;
    var main = b.languages[0] || 'lt';
    var day = function (i) {
      var r = (b.hours[String(i)] || [])[0];
      return '<div class="hours-row"><label class="check-l"><input type="checkbox" name="open' + i + '"' + (r ? ' checked' : '') + '> <b>' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i] + '</b></label>' +
        timeSel('from' + i, r ? r[0] : '09:00', 'Opens') + '<span class="small">to</span>' + timeSel('to' + i, r ? r[1] : '18:00', 'Closes') + '</div>';
    };
    var area = function (name, label, hint, rows, ph) {
      return '<label class="field"><span>' + esc(label) + '</span><textarea name="' + name + '" rows="' + rows + '" placeholder="' + esc(ph || '') + '">' + esc(b[name] || '') + '</textarea></label>' + (hint ? '<p class="small" style="margin:6px 6px 0">' + esc(hint) + '</p>' : '');
    };
    var sw = function (name, on, title, small) {
      return '<label class="item"><div class="grow">' + esc(title) + (small ? '<div class="small">' + esc(small) + '</div>' : '') + '</div><input type="checkbox" class="sw-input" name="' + name + '"' + (on ? ' checked' : '') + '><span class="switch' + (on ? ' on' : '') + '"></span></label>';
    };
    return '<form data-form="biz-setup" class="biz-setup">' +
      '<div class="h3">The business</div>' +
      '<label class="field"><span>Business name</span><input name="name" maxlength="120" value="' + esc(b.name) + '" placeholder="Baltic Cuts" required></label>' +
      area('about', 'What you do', 'A few sentences. The AI only says what you write here.', 3, 'Hair salon in Vilnius old town. Haircuts, colouring and styling for women and men.') +
      '<label class="field" style="margin-top:10px"><span>Address</span><input name="address" maxlength="300" value="' + esc(b.address) + '" placeholder="Pilies g. 10, Vilnius"></label>' +
      '<label class="field"><span>Website</span><input name="website" maxlength="200" value="' + esc(b.website) + '" placeholder="balticcuts.lt"></label>' +

      '<div class="h3">What callers ask</div>' +
      area('services', 'Services and prices', 'One per line.', 5, 'Women\'s haircut: 35 €\nMen\'s haircut: 25 €\nColouring: from 60 €') +
      '<div style="height:10px"></div>' +
      area('faq', 'Questions and answers', 'Parking, payment methods, cancellations, anything people often ask.', 5, 'Parking: free in the yard.\nPayment: card or cash.\nCancel at least 24 hours before.') +

      '<div class="h3">Opening hours</div><div class="card hours">' + [1, 2, 3, 4, 5, 6, 0].map(day).join('') +
      '<label class="row small tz" style="margin-top:10px;gap:8px">Time zone <select class="inp" name="timezone">' + TZS.concat(TZS.indexOf(b.timezone) < 0 ? [b.timezone] : []).map(function (z) { return '<option' + (z === b.timezone ? ' selected' : '') + '>' + esc(z) + '</option>'; }).join('') + '</select></label></div>' +

      '<div class="h3">How it answers</div>' +
      '<div class="card"><div class="small" style="font-weight:700">It always starts with</div><p style="margin:6px 0 0" data-no-i18n>' + esc(d.first_message) + '</p>' +
      '<p class="small" style="margin-top:8px">' + ico('shield', 'sm') + ' The first sentence says it is an AI, and that the call is transcribed. That part can\'t be changed.</p></div>' +
      '<label class="field" style="margin-top:10px"><span>Then it says (optional)</span><input name="greeting" maxlength="300" value="' + esc(b.greeting) + '" placeholder="How can I help you?"></label>' +
      '<label class="field" style="margin-top:10px"><span>Main language</span><select name="main_lang">' + langs.map(function (l) { return '<option value="' + l + '"' + (l === main ? ' selected' : '') + '>' + esc(nativeName(l)) + ' · ' + esc(langName(l)) + '</option>'; }).join('') + '</select></label>' +
      '<p class="small" style="margin:10px 6px 6px">It also answers callers in:</p><div class="chips">' + langs.filter(function (l) { return l !== main; }).map(function (l) {
        var on = b.languages.indexOf(l) > 0;
        return '<label class="chip soft lang-chip' + (on ? ' on' : '') + '"><input type="checkbox" name="lang_' + l + '"' + (on ? ' checked' : '') + ' hidden>' + esc(langName(l)) + '</label>';
      }).join('') + '</div>' +

      '<div class="h3">Bookings and messages</div><div class="list">' +
      sw('take_bookings', b.take_bookings, 'Take booking requests', 'The AI writes down the service and time; you confirm them.') +
      sw('take_messages', b.take_messages, 'Take messages', 'Name, number to call back and the message.') + '</div>' +
      '<label class="field" style="margin-top:10px"><span>Booking rules (optional)</span><input name="booking_note" maxlength="1000" value="' + esc(b.booking_note) + '" placeholder="Appointments take 45 minutes. Ask which stylist they prefer."></label>' +

      '<div class="h3">Put hard calls through to a person</div>' +
      '<label class="field"><span>Phone of the person who takes over</span><input name="transfer_phone" inputmode="tel" value="' + esc(b.transfer_phone ? b.transfer_phone : '') + '" placeholder="+370 612 34 567"></label>' +
      '<div class="seg" style="margin-top:10px">' + [['open', 'When open'], ['always', 'Any time'], ['never', 'Never']].map(function (x) {
        return '<button type="button" class="' + (b.transfer_when === x[0] ? 'on' : '') + '" data-act="biz-when" data-w="' + x[0] + '">' + esc(x[1]) + '</button>';
      }).join('') + '</div><input type="hidden" name="transfer_when" value="' + esc(b.transfer_when) + '">' +
      '<p class="small" style="margin:8px 6px 0">When a caller asks for a person, is upset, or asks something the AI can\'t answer. Your phone shows your Dialess number and you hear who it is first. If nobody picks up, the AI takes a message.</p>' +

      '<div class="h3">Tell me about new calls</div><div class="list">' +
      '<button type="button" class="item" data-act="notif-on">' + ico('bell') + '<div class="grow">Notifications on this device<div class="small">Messages, bookings and missed calls</div></div><span class="small" style="font-weight:700;color:var(--text)">' + (!window.Notification ? 'Not supported here' : Notification.permission === 'granted' ? 'On' : 'Turn on') + '</span></button>' +
      sw('notify_sms', b.notify_sms, 'Text me a summary', 'An SMS after each message or booking request') + '</div>' +
      '<label class="field" style="margin-top:10px"><span>Text this number (empty = your account\'s phone)</span><input name="notify_phone" inputmode="tel" value="' + esc(b.notify_phone || '') + '" placeholder="+370 612 34 567"></label>' +

      '<button class="btn primary big block" style="margin-top:24px">Save</button>' +
      (!b.phone_e164 ? '<p class="small center" style="margin-top:12px">Next: <a class="link" href="#" data-act="biz-number">get your Dialess number</a> (' + esc(money(d.pricing.monthly_cents)) + ' a month).</p>' : '') +
      '</form>';
  }
  function readSetup(f) {
    var hours = {};
    for (var i = 0; i < 7; i++) {
      var to = f['to' + i].value;
      hours[i] = f['open' + i].checked && f['from' + i].value && to && f['from' + i].value < to ? [[f['from' + i].value, to]] : [];
    }
    var main = f.main_lang.value;
    var langs = [main].concat(Lang.CALL_LANGS.filter(function (l) { return l !== main && f['lang_' + l] && f['lang_' + l].checked; }));
    return {
      name: f.name.value, about: f.about.value, address: f.address.value, website: f.website.value, services: f.services.value, faq: f.faq.value,
      greeting: f.greeting.value, languages: langs, hours: hours, timezone: f.timezone.value, booking_note: f.booking_note.value,
      take_bookings: f.take_bookings.checked, take_messages: f.take_messages.checked, transfer_phone: f.transfer_phone.value, transfer_when: f.transfer_when.value,
      notify_sms: f.notify_sms.checked, notify_phone: f.notify_phone.value
    };
  }

  // Personal accounts: what the business version does, and a switch to it.
  function renderBusinessPitch() {
    var what = [['phone', 'An AI receptionist', 'It answers your phone day and night, in Lithuanian and the languages you pick, from what you tell it: hours, prices, services.'],
      ['cal', 'Bookings and messages', 'It writes down booking requests and messages, and you confirm them with one tap.'],
      ['users', 'Hard calls go to a person', 'Upset callers and questions it can\'t answer are put through to your phone. If nobody picks up, it takes a message.'],
      ['history', 'Every call, written down', 'A summary and the transcript of each call, translated into your language. Audio is never recorded.'],
      ['spark', 'Plus everything in Dialess', 'The AI still makes calls for you too: suppliers, clients, offices.']];
    $('#main').innerHTML = '<div class="page wide"><div class="pagehead"><a class="icon-btn" href="#/" title="Back">' + ico('back') + '</a><div class="h2">Dialess for business</div></div>' +
      '<div class="biz-hero"><div class="badge-ic info">' + ico('brief') + '</div><div class="h1" style="font-size:34px">Never miss a call again.</div>' +
      '<p class="sub" style="max-width:560px">An AI receptionist answers your business\'s phone, says it is an AI, answers what it knows, takes bookings and messages, and puts hard calls through to you.</p>' +
      '<button class="btn primary big" style="margin-top:18px" data-act="biz-switch">' + ico('brief') + 'Switch to a business account</button></div>' +
      '<div class="h3" style="margin:26px 0 10px 4px">What you get</div><div class="list">' + what.map(function (x) {
        return '<div class="item">' + ico(x[0]) + '<div class="grow"><b>' + esc(x[1]) + '</b><div class="small">' + esc(x[2]) + '</div></div></div>';
      }).join('') + '</div>' +
      '<div class="notice info" style="margin-top:18px">' + ico('shield') + '<div>Same safety rules: the AI says it is an AI in its first sentence, never takes payments or ID numbers, and sends emergencies to 112.</div></div></div>';
  }
  function switchModal() {
    modal('<div class="h2">Switch to a business account</div><p class="sub" style="margin:8px 0 16px">You keep all your calls and your balance. You can switch back in Settings.</p>' +
      '<form data-form="biz-switch"><label class="field"><span>Business name</span><input name="name" maxlength="120" placeholder="Baltic Cuts" required value="' + esc((S.profile && S.profile.business_name) || '') + '"></label>' +
      '<button class="btn primary big block" style="margin-top:14px">Continue</button></form><button class="btn secondary block" style="margin-top:10px" data-close>Not now</button>');
  }
  function forwardModal() {
    var n = B.data && B.data.business.phone_e164 ? B.data.business.phone_e164 : '';
    var codes = [['If you don\'t answer', '**61*' + n + '#'], ['If you\'re busy', '**67*' + n + '#'], ['If your phone is off', '**62*' + n + '#'], ['Every call', '**21*' + n + '#']];
    modal('<div class="h2">Keep your own number</div><p class="sub" style="margin:8px 0 16px">On the phone your customers call, dial one of these codes and press call. Your phone then sends those calls to the receptionist. Most mobile networks support it; landlines are set up by your provider.</p>' +
      '<div class="list">' + codes.map(function (c) { return '<button class="item" data-act="biz-copy" data-n="' + esc(c[1]) + '"><div class="grow">' + esc(c[0]) + '<div class="small" data-no-i18n style="font-family:ui-monospace,monospace">' + esc(c[1]) + '</div></div>' + ico('copy', 'sm') + '</button>'; }).join('') + '</div>' +
      '<p class="small" style="margin-top:12px">To stop forwarding, dial <b data-no-i18n>##002#</b>. Your network may charge for forwarded calls.</p><button class="btn secondary block" style="margin-top:14px" data-close>Close</button>');
  }

  // ---------------------------------------------------------------- parallel calls (up to 3 places at once)
  // A group is a few calls with the same request, kept in this browser.
  var G = { group: null, bundles: {}, qKey: null, resKey: null };
  function groups() { return store.get('dialess-groups') || {}; }
  function saveGroup(g) { var all = groups(); all[g.id] = g; store.set('dialess-groups', all); }
  async function draftGroup(text, places, replaces) {
    showDrafting(text, places.length);
    var first;
    try { first = await Api.draft(text, places[0].to, places[0].business, replaces, lastCallLang(), { hold: true }); }
    catch (e) { if (S.route.name === 'home') { S.draftText = text; renderHome(); } throw e; }
    var cq = (first.call.agent_notes && first.call.agent_notes.clarify) || first.clarify || [];
    if (first.blocked) { S.extra[first.call.id] = { alternatives: first.alternatives || [] }; await refreshList(); return go('call/' + first.call.id); }
    if (cq.length) { S.pendingGroup = { firstId: first.call.id, places: places }; await refreshList(); return go('call/' + first.call.id); }
    return finishGroup(first.call.id, text, places);
  }
  // The first card is ready: write the others and open them together.
  async function finishGroup(firstId, text, places) {
    var ids = [firstId];
    for (var i = 1; i < places.length; i++) {
      var d = await Api.draft(text, places[i].to, places[i].business, undefined, lastCallLang(), { hold: true });
      if (!d.blocked) ids.push(d.call.id);
    }
    var g = { id: 'g' + Date.now().toString(36), ids: ids, text: text, created_at: new Date().toISOString(), picked: null, released: [] };
    saveGroup(g);
    S.draftText = ''; S.multi = false; S.placeCount = 1; S.multiPrefill = null; S.firstNumber = null; S.firstBusiness = null;
    await refreshList();
    go('group/' + g.id);
  }
  async function openGroup(gid) {
    var g = groups()[gid];
    if (!g) { toast('That group is not here any more.'); return go(''); }
    G = { group: g, bundles: {}, qKey: null, resKey: null, mounted: null };
    $('#main').innerHTML = '<div class="calling"><span class="spinner"></span></div>';
    await refreshGroup();
  }
  async function refreshGroup() {
    var g = G.group;
    if (!g || S.route.name !== 'group' || S.route.id !== g.id) return;
    var follow = g.picked ? [g.picked.call].concat(g.released || []) : [];
    var ids = g.ids.concat(follow);
    try {
      var list = await Promise.all(ids.map(function (id) { return Api.load(id).catch(function () { return null; }); }));
      list.forEach(function (b, i) { if (b) G.bundles[ids[i]] = b; });
    } catch (e) { /* keep trying */ }
    if (S.route.name !== 'group' || G.group !== g) return;
    if (!g.ids.some(function (id) { return G.bundles[id]; })) { toast('Those calls are not here any more.'); return go(''); }
    renderGroup();
    var bs = g.ids.map(function (id) { return G.bundles[id]; }).filter(Boolean);
    var allDone = bs.length && bs.every(function (b) { var p = phaseOf(b.call); return p === 'result' || p === 'blocked'; });
    var followOpen = follow.some(function (id) { var b = G.bundles[id]; return !b || phaseOf(b.call) !== 'result'; });
    if (!allDone || followOpen || bs.some(function (b) { return b.call.status === 'draft'; })) timers.poll = setTimeout(refreshGroup, 800);
  }
  function groupPhase() {
    var bs = G.group.ids.map(function (id) { return G.bundles[id]; }).filter(Boolean);
    if (bs.every(function (b) { return b.call.status === 'draft'; })) return 'draft';
    if (bs.every(function (b) { var p = phaseOf(b.call); return p === 'result' || p === 'blocked'; })) return 'result';
    return 'live';
  }
  function renderGroup() {
    var g = G.group, phase = groupPhase();
    var bs = g.ids.map(function (id) { return G.bundles[id]; }).filter(Boolean);
    var first = bs[0] && bs[0].call;
    if (!first) return;
    if (G.mounted !== phase) {
      G.mounted = phase; G.qKey = null; G.resKey = null;
      $('#main').innerHTML = '<div class="page wide"><div class="pagehead"><a class="icon-btn" href="#/" title="Back">' + ico('back') + '</a><div class="grow"><div class="h2">' +
        (phase === 'draft' ? 'Check before I call ' + bs.length + ' places' : phase === 'live' ? 'Calling ' + bs.length + ' places at once' : isAsk(first) ? 'What they said' : 'Pick the best one') + '</div><div class="small">' + esc(first.goal) + '</div></div>' +
        (phase === 'live' ? '<button class="btn danger small" data-act="group-end">' + ico('phone-off', 'sm') + 'End all</button>' : '') + '</div>' +
        '<div id="gq"></div><div class="gpanels" id="gp"></div><div id="gres"></div></div>';
    }
    if (phase === 'draft') {
      if (G.resKey === 'draft') return;
      G.resKey = 'draft';
      $('#gp').innerHTML = bs.map(function (b) {
        var c = b.call;
        return '<div class="gpanel"><div class="row"><div class="avatar sm">' + esc(initials(c.business_name || c.to_e164)) + '</div><div class="grow"><b>' + esc(c.business_name || pretty(c.to_e164)) + '</b><div class="small">' + esc(pretty(c.to_e164)) + '</div></div><span class="pill info">Ready</span></div></div>';
      }).join('');
      $('#gres').innerHTML = '<div class="cols" style="margin-top:18px"><div><div class="h3" style="margin:4px 0 10px 4px">Same limits for every place</div><div class="card" style="padding:10px">' + limitsRows(first, false) + '</div></div>' +
        '<div><div class="notice info">' + ico('shield') + '<div>Each AI says it\'s an AI and that the call is transcribed. ' + (isAsk(first) ? '<span>You get every answer side by side.</span>' : 'They <b>ask to hold</b> a table instead of booking, and you pick the best one. I then book it and tell the others they can release theirs.') + '</div></div>' +
        (canCall() ? '<button class="btn primary big block" style="margin-top:18px" data-act="group-confirm">' + ico('phone') + 'Confirm and call all ' + bs.length + '</button><p class="small center" style="margin-top:10px">Nothing is dialled until you confirm.</p>'
          : '<button class="btn primary big block" style="margin-top:18px" data-act="verify-first">' + ico('phone') + 'Verify your number to call</button>') + '</div></div>';
      return;
    }
    // mini transcripts
    $('#gp').innerHTML = bs.map(function (b) {
      var c = b.call, k = statusKey(c), s = STATUS[k] || STATUS.draft;
      if (b.result && (b.result.offers || []).some(function (o) { return o.within_limits; })) s = ['ok', 'Held'];
      var waiting = c.status === 'waiting_for_user';
      var lines = b.events.filter(function (e) { return e.kind === 'turn' || e.kind === 'shield' || (e.meta && e.meta.type === 'limit_check'); }).slice(-3).map(function (e) {
        if (e.kind !== 'turn') return '<div class="gline sys">' + esc(e.text_user_lang) + '</div>';
        return '<div class="gline ' + (e.speaker === 'ai' ? 'ai' : 'them') + '"><b>' + (e.speaker === 'ai' ? 'Dialess' : esc(c.business_name || 'Them')) + ':</b> ' + esc(e.text_user_lang || e.text_original || '') + '</div>';
      }).join('');
      var head = b.result ? esc(b.result.headline) : waiting ? 'Waiting for your answer' : phaseOf(c) === 'calling' ? (c.status === 'ringing' ? 'Ringing…' : 'Calling…') : '';
      return '<a class="gpanel' + (waiting ? ' ask-on' : '') + '" href="#/call/' + esc(c.id) + '"><div class="row"><div class="avatar sm">' + esc(initials(c.business_name || c.to_e164)) + '</div><div class="grow"><b>' + esc(c.business_name || pretty(c.to_e164)) + '</b>' +
        '<div class="small">' + head + '</div></div><span class="pill ' + (waiting ? 'warn' : s[0]) + '">' + (waiting ? 'Question' : s[1]) + '</span></div><div class="glines">' + (lines || '<div class="gline sys">…</div>') + '</div></a>';
    }).join('');
    // question queue: one at a time
    var qs = [];
    bs.forEach(function (b) {
      if (b.call.status !== 'waiting_for_user') return;
      var q = b.events.filter(function (e) { return e.kind === 'question' && e.meta && e.meta.status === 'waiting'; }).pop();
      if (q) qs.push({ call: b.call, q: q });
    });
    qs.sort(function (a, b2) { return (a.q.meta.asked_at || a.q.at) < (b2.q.meta.asked_at || b2.q.at) ? -1 : 1; });
    var qKey = qs.map(function (x) { return x.q.id; }).join(',');
    if (qKey !== G.qKey) {
      G.qKey = qKey;
      var head = qs[0];
      $('#gq').innerHTML = head ? '<div class="ask" style="margin-bottom:16px"><div class="row"><span class="pill info">' + ico('help', 'sm') + 'Question ' + 1 + ' of ' + qs.length + '</span><span class="small grow">from <b>' + esc(head.call.business_name) + '</b></span>' +
        (qs.length > 1 ? '<span class="small">' + (qs.length - 1) + ' more waiting, one at a time</span>' : '') + '</div>' +
        '<div class="q">' + esc(head.q.text_user_lang) + '</div><div class="chips">' + (head.q.meta.options || []).map(function (o) {
          return '<button class="chip" data-act="group-answer" data-call="' + esc(head.call.id) + '" data-a="' + esc(o) + '">' + esc(o) + '</button>';
        }).join('') + '</div>' +
        '<form class="hintbar" data-form="group-answer" data-call="' + esc(head.call.id) + '"><input name="a" maxlength="300" placeholder="Or type or say your answer…" autocomplete="off">' + micBtn('input[name=a]') + '<button class="send sm" aria-label="Send answer">' + ico('send', 'sm') + '</button></form></div>' : '';
    }
    // results: pick the best hold
    if (phase !== 'result') { if (G.resKey !== 'live') { G.resKey = 'live'; $('#gres').innerHTML = ''; } return; }
    var fkeys = g.picked ? [g.picked.call].concat(g.released || []).map(function (id) { var b = G.bundles[id]; return b ? statusKey(b.call) : '?'; }).join(',') : '';
    var resKey = 'res' + (g.picked ? g.picked.call : '') + fkeys;
    if (resKey === G.resKey) return;
    G.resKey = resKey;
    var opts = [];
    bs.forEach(function (b) {
      (b.result && b.result.offers || []).forEach(function (o) { opts.push({ b: b, o: o }); });
      if (b.result && !(b.result.offers || []).length) opts.push({ b: b, o: null });
    });
    opts.sort(function (a, b2) { return (b2.o && b2.o.within_limits ? 1 : 0) - (a.o && a.o.within_limits ? 1 : 0); });
    var picked = g.picked ? G.bundles[g.picked.from] : null;
    var followHtml = g.picked ? [g.picked.call].concat(g.released || []).map(function (id, i) {
      var b = G.bundles[id]; if (!b) return '';
      var c = b.call;
      var line = b.result ? b.result.headline : phaseOf(c) === 'result' ? '' : 'On the call now…';
      return '<a class="option" href="#/call/' + esc(id) + '"><div class="badge-ic ' + (i === 0 ? 'ok' : 'info') + ' sm">' + ico(i === 0 ? 'check' : 'phone') + '</div><div class="grow"><b>' + (i === 0 ? 'Booking ' : 'Releasing ') + esc(c.business_name) + '</b><div class="small">' + esc(line || '') + '</div></div>' + pill(c) + '</a>';
    }).join('') : '';
    $('#gres').innerHTML = (picked ? '<div class="h3" style="margin:22px 0 10px 4px">You picked ' + esc(picked.call.business_name) + '</div>' + followHtml : '') +
      '<div class="h3" style="margin:22px 0 10px 4px">' + (picked ? 'All answers' : 'What they offered') + '</div>' + opts.map(function (x) {
        var c = x.b.call, o = x.o, r = x.b.result;
        var tag = !o && r && r.outcome === 'done' ? '<span class="pill ok">' + esc(r.status_line || 'Done') + '</span>' : !o ? '<span class="pill bad">' + esc((r && r.status_line) || 'No offer') + '</span>' : o.within_limits ? '<span class="pill ok">Inside your limits</span>' : '<span class="pill warn">Outside your limits</span>';
        var sub = o ? esc(o.label || '') + (r && r.details && r.details.note ? ' · ' + esc(r.details.note) : '') : esc((r && r.details && ((r.details.answers || []).map(function (a) { return a.question + ': ' + a.answer; }).join(' · ') || r.details.summary)) || '');
        return '<div class="option"><div class="avatar sm">' + esc(initials(c.business_name)) + '</div><div class="grow"><b>' + esc(c.business_name) + '</b><div class="small">' + sub + '</div></div>' + tag +
          (o && o.within_limits && !g.picked ? '<button class="btn primary small" data-act="group-pick" data-call="' + esc(c.id) + '" data-offer="' + esc(o.offer_id) + '">Book this</button>' : '') + '</div>';
      }).join('') +
      (picked || !opts.some(function (x) { return x.o && x.o.within_limits; }) ? '' : '<p class="small center" style="margin-top:12px">Tables are held for 30 minutes. When you pick one, I book it and politely release the others.</p>');
  }
  // Only questions to ask (prices, opening hours): there is nothing to hold or book.
  function isAsk(c) { var k = c.agent_notes && c.agent_notes.kind; return k === 'info' || k === 'personal'; }
  async function groupConfirm() {
    var g = G.group, started = 0, problem = null;
    for (var i = 0; i < g.ids.length; i++) {
      var had = G.bundles[g.ids[i]];
      if (had && had.call.status !== 'draft') continue; // already called
      try { await Api.confirm(g.ids[i]); started += 1; } catch (e) { problem = e; }
    }
    if (problem && !started) throw problem;
    if (problem) toast(problem.message);
    G.mounted = null;
    clearTimeout(timers.poll);
    await refreshGroup();
    refreshList();
  }
  async function groupAnswer(callId, text) {
    text = String(text || '').trim();
    if (!text) return;
    await Api.answer(callId, text);
    G.qKey = null;
    clearTimeout(timers.poll);
    await refreshGroup();
  }
  async function groupPick(callId, offerId) {
    var g = G.group;
    var booked = await Api.callback(callId, { offer_id: offerId });
    g.picked = { from: callId, call: booked.id };
    for (var i = 0; i < g.ids.length; i++) {
      var b = G.bundles[g.ids[i]];
      if (g.ids[i] === callId || !b || !b.result) continue;
      if ((b.result.offers || []).some(function (o) { return o.within_limits; })) {
        var rel = await Api.callback(g.ids[i], { choice: 'Release the hold politely: we booked a table elsewhere. Thank them.', release: true }).catch(function () { return null; });
        if (rel) g.released.push(rel.id);
      }
    }
    saveGroup(g);
    toast('Booking ' + (b0(callId) || 'it') + ' and releasing the other tables');
    await refreshList();
    go('call/' + booked.id);
    function b0(id) { return G.bundles[id] && G.bundles[id].call.business_name; }
  }

  // ---------------------------------------------------------------- actions (clicks)
  function cur() { return S.view && S.view.bundle; }
  function remount() { renderChat(); }

  var A = {
    topup: async function (el) {
      var cents = Number(el.dataset.c);
      await busy(el, async function () {
        var r = await Api.topup(cents);
        if (r && r.url) { location.href = r.url; return; }
        await loadBilling();
        toast('Added ' + money(cents) + ' to your balance');
        renderBalance();
      });
    },
    'modal-close': function (el, e) { if (e.target === el || e.target.closest('[data-close]')) closeModal(); },
    'auth-mode': function (el) { S.login = Object.assign(S.login || {}, { step: 'email', emailMode: el.dataset.mode }); renderWelcome(el.dataset.mode); },
    'login-step': function (el) { S.login = Object.assign(S.login || {}, { step: el.dataset.step }); renderWelcome(); },
    'code-resend': async function (el) { await Api.sendCode(S.login.phone); toast('New code sent'); },
    'demo-start': async function () { await Api.signUp('Amara Okafor'); S.profile = null; go('setup/language'); },
    'pick-lang': function (el) {
      document.querySelectorAll('.lang.sel').forEach(function (x) { x.classList.remove('sel'); });
      el.classList.add('sel');
      window.DialessI18n && window.DialessI18n.set(el.dataset.code);
    },
    'drawer-open': function () { openDrawer(); },
    'notif-on': async function () {
      if (!window.Notification) return toast('This browser can\'t show notifications. On iPhone, add Dialess to your Home Screen first (Share → Add to Home Screen).');
      if (Notification.permission === 'denied') return toast('Notifications are blocked for this site. Allow them in your browser\'s site settings.');
      var p = await Notification.requestPermission();
      if (p === 'granted') { await setupPush(); toast('Notifications are on'); }
      renderSettings();
    },
    'scroll-down': function () { var d = document.getElementById('demo'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    'phone-resend': async function () { await Api.addPhone(S.phoneAdd.sentTo); toast('New code sent'); },
    'phone-change': function () { S.phoneAdd = null; renderPhone(); },
    'drawer-close': function (el, e) { closeDrawer(); },
    'mark-done': async function () {
      await Api.markDone(S.view.id);
      toast('Marked as done');
      refreshList();
      await onRoute();
    },
    'keep-unsure': function () { toast('Kept as unsure'); go(''); },
    // The logo (and "New call"): always a fresh, empty request, wherever you are.
    'new-call': function () {
      closeDrawer();
      S.draftText = ''; S.multi = false; S.placeCount = 1; S.multiPrefill = null; S.firstNumber = null; S.firstBusiness = null;
      go('');
      setTimeout(function () { var ta = $('form[data-form=draft] textarea'); if (ta) ta.focus(); }, 60);
    },
    'drawer-archived': function () { S.drawerArchived = !S.drawerArchived; redrawDrawer(); },
    'schedule-new': function () { S.scheduleMode = true; go(''); },
    'call-pin': function (el) { var m = callMeta()[el.dataset.id] || {}; setCallMeta(el.dataset.id, { pinned: !m.pinned }); closeModal(); redrawDrawer(); },
    'call-archive': function (el) { var m = callMeta()[el.dataset.id] || {}; setCallMeta(el.dataset.id, { archived: !m.archived }); closeModal(); redrawDrawer(); },
    'call-rename': function (el) {
      var c = S.calls.filter(function (x) { return x.id === el.dataset.id; })[0];
      modal('<div class="h2">Rename</div><form data-form="call-rename" data-id="' + esc(el.dataset.id) + '" style="margin-top:14px"><label class="field"><span>Name</span><input name="t" maxlength="60" value="' + esc(c ? callTitle(c) : '') + '" autofocus></label>' +
        '<button class="btn primary block" style="margin-top:14px">Save</button></form>');
    },
    'call-delete': function (el) {
      var id = el.dataset.id;
      modal('<div class="h2">Delete this chat?</div><p class="sub" style="margin:8px 0 18px">Every call in it, with its transcript and result, is deleted too. This cannot be undone.</p>' +
        '<div class="btn-row"><button class="btn danger" data-act="call-delete-yes" data-id="' + esc(id) + '">Delete</button><button class="btn secondary" data-close>Keep it</button></div>');
    },
    'call-delete-yes': function (el) {
      // A chat is deleted whole: every call in it.
      var ids = chainOf(el.dataset.id), open = S.route.name === 'call' && ids.indexOf(S.route.id) >= 0;
      return busy(el, async function () { for (var i = ids.length - 1; i >= 0; i--) await Api.deleteCall(ids[i]).catch(function () {}); closeModal(); await refreshList(); redrawDrawer(); toast('Chat deleted'); if (open) go(''); });
    },
    'pick-avatar': function (el) {
      store.set(avatarKey(), el.dataset.a);
      document.querySelectorAll('.avatar-opt.sel').forEach(function (x) { x.classList.remove('sel'); });
      el.classList.add('sel');
      var top = $('#topavatar'); if (top) top.innerHTML = userAvatar('sm');
      if (S.route.name === 'settings') { closeModal(); renderSettings(); renderSide(); }
    },
    'setup-done': function () { go(isBiz() ? 'business/setup' : ''); },
    'pick-type': function (el) {
      var nm = $('#setup-biz'); if (nm) S.profile.business_name = nm.value;
      S.pickType = el.dataset.t; renderSetup();
      var f = $('#setup-biz'); if (f) f.focus();
    },
    'type-next': async function (el) {
      var t = S.pickType || (isBiz() ? 'business' : 'personal');
      var nm = $('#setup-biz');
      if (t === 'business' && (!nm || !nm.value.trim())) { if (nm) nm.focus(); return toast('Add the business name.'); }
      await busy(el, async function () {
        var r = await Api.setAccountType(t, t === 'business' ? nm.value.trim() : undefined);
        S.profile = Object.assign(S.profile || {}, r.profile || { account_type: t });
      });
      S.pickType = null;
      go('setup/avatar');
    },
    'biz-tab': function (el) { go('business' + (el.dataset.to ? '/' + el.dataset.to : '')); },
    'biz-toggle': async function (el) {
      var on = !(B.data && B.data.business.receptionist_on);
      B.data = await Api.saveBusiness({ receptionist_on: on });
      toast(on ? 'The receptionist answers your calls now' : 'The receptionist is off');
      renderBusiness();
    },
    'biz-number': async function (el) {
      var f = $('form[data-form=biz-setup]');
      if (f) await Api.saveBusiness(readSetup(f));
      B.data = await Api.bizNumber();
      toast('Your number: ' + B.data.number_pretty);
      if (S.route.sub === 'setup') go('business'); else renderBusiness();
    },
    'biz-copy': function (el) { copyText(el.dataset.n, 'Copied ' + el.dataset.n); },
    'biz-forward': function () { forwardModal(); },
    'biz-switch': function () { switchModal(); },
    'biz-when': function (el) {
      var f = el.closest('form'); f.transfer_when.value = el.dataset.w;
      Array.prototype.forEach.call(el.parentNode.children, function (b) { b.classList.toggle('on', b === el); });
    },
    'biz-simulate': async function () {
      await Api.bizSimulate();
      toast('A test call is coming in…');
      setTimeout(function () { if (S.route.name === 'business') renderBusiness(); }, 2500);
    },
    'req-tab': function (el) { B.tab = el.dataset.t; renderBusiness(); },
    'req-set': async function (el) {
      await Api.setRequest(el.dataset.id, el.dataset.s);
      toast(el.dataset.s === 'confirmed' ? 'Marked as confirmed. Let the caller know.' : el.dataset.s === 'declined' ? 'Declined' : el.dataset.s === 'new' ? 'Back in your inbox' : 'Done');
      if (S.route.sub === 'call') renderBizCall(S.route.id); else renderBusiness();
    },
    'req-callback': function (el) {
      var q = B.reqById[el.dataset.id]; if (!q) return;
      S.draftText = (q.kind === 'booking' ? 'Call back about their booking request (' + q.text + '). ' : 'Call back about their message: ' + q.text + '. ') + 'We are ' + ((B.data && B.data.business.name) || 'the business') + '.';
      S.firstNumber = pretty(q.caller_phone); S.firstBusiness = q.caller_name || '';
      go('');
    },
    'rc-callback': async function (el) {
      var r = await Api.bizCall(el.dataset.id), c = r.call;
      S.draftText = 'Call back about their call' + (c.summary ? ': ' + c.summary : '') + ' We are ' + ((B.data && B.data.business.name) || 'the business') + '.';
      S.firstNumber = pretty(c.from_e164); S.firstBusiness = c.caller_name || '';
      go('');
    },
    'rc-delete': async function (el) { await Api.deleteBizCall(el.dataset.id); toast('Call deleted'); go('business/calls'); },
    'acct-personal': async function (el) {
      await busy(el, async function () { var r = await Api.setAccountType('personal'); S.profile = Object.assign(S.profile, r.profile || { account_type: 'personal' }); });
      closeModal(); toast('Switched to a personal account. Your receptionist settings are kept.'); renderSide(); renderSettings();
    },
    'acct-menu': function () {
      modal('<div class="h2">Business account</div><p class="sub" style="margin:8px 0 16px">' + esc((S.profile && S.profile.business_name) || '') + '</p><div class="list">' +
        '<a class="item" href="#/business">' + ico('phone') + '<div class="grow">Receptionist</div>' + ico('chev', 'sm chev') + '</a>' +
        '<button class="item" data-act="acct-personal">' + ico('user') + '<div class="grow">Switch to a personal account<div class="small">The receptionist stops answering. You can switch back any time.</div></div></button></div>' +
        '<button class="btn secondary block" style="margin-top:16px" data-close>Close</button>');
    },
    'id-continue': function () { go(''); },
    'id-start': async function (el) {
      await busy(el, async function () {
        try { var r = await Api.startIdentity(); location.href = r.url; }
        catch (e) { if (e && e.code === 'already_verified') return syncId(true); if (e && e.code === 'id_processing') { S.identity.status = 'processing'; return renderId(); } fail(e); }
      });
    },
    'change-avatar': function () { modal('<div class="h2">Your picture</div><p class="sub" style="margin:8px 0 18px">It shows at the top. Click it to open settings.</p>' + avatarGrid() + '<button class="btn secondary block" style="margin-top:18px" data-close>Close</button>'); },
    privacy: function () {
      modal('<div class="h2">Privacy and safety</div><div class="list" style="margin-top:16px">' +
        '<div class="item">' + ico('shield') + '<div class="grow">The AI says it\'s an AI first<div class="small">Always on.</div></div>' + ico('lock', 'sm chev') + '</div>' +
        '<div class="item">' + ico('msg') + '<div class="grow">It tells the business the call is transcribed<div class="small">Always on. Required by GDPR, since you get a written transcript.</div></div>' + ico('lock', 'sm chev') + '</div>' +
        '<div class="item">' + ico('lock') + '<div class="grow">Call audio<div class="small">Never recorded. Only the text is kept.</div></div>' + ico('lock', 'sm chev') + '</div>' +
        '<div class="item">' + ico('ban') + '<div class="grow">Never shared<div class="small">Card numbers, ID numbers and bank answers. The AI never pays.</div></div>' + ico('lock', 'sm chev') + '</div>' +
        '<a class="item" href="/privacy.html" target="_blank" rel="noopener">' + ico('shield') + '<div class="grow">Privacy policy</div>' + ico('chev', 'sm chev') + '</a>' +
        '<a class="item" href="/terms.html" target="_blank" rel="noopener">' + ico('msg') + '<div class="grow">Terms of service</div>' + ico('chev', 'sm chev') + '</a>' +
        '<a class="item" href="mailto:hello@dialess.live">' + ico('msg') + '<div class="grow">Contact us<div class="small">hello@dialess.live</div></div>' + ico('chev', 'sm chev') + '</a>' +
        '<button class="item" style="color:var(--bad)" data-act="delete-history">' + ico('trash') + '<div class="grow">Delete all call history</div></button>' +
        '<button class="item" style="color:var(--bad)" data-act="delete-account">' + ico('trash') + '<div class="grow">Delete my account<div class="small">Removes your calls, balance and sign-in for good</div></div></button></div>' +
        '<button class="btn secondary block" style="margin-top:16px" data-close>Close</button>');
    },
    'lang-next': async function (el) {
      var sel = $('.lang.sel');
      var nm = $('#setup-name');
      if (nm && !nm.value.trim()) { nm.focus(); return toast('Add your name first.'); }
      var patch = { app_language: sel ? sel.dataset.code : 'en' };
      if (nm) patch.display_name = nm.value.trim();
      await busy(el, async function () { S.profile = (await Api.updateProfile(patch)) || S.profile; });
      go('setup/type');
    },
    mic: function (el) { startDictation(el); },
    'notif-open': function (el) { var n = $('.notif'); if (n) n.remove(); go('call/' + el.dataset.id); },
    'notif-close': function () { var n = $('.notif'); if (n) n.remove(); },
    'pq-answer': function (el) { return answerLater(el, el.dataset.a); },
    'use-local': async function (el) {
      await busy(el, async function () { S.profile = (await Api.updateProfile({ caller_id_mode: 'local' })) || S.profile; });
      toast('Calls will come from a local Lithuanian number');
      var next = S.afterVerify; S.afterVerify = null;
      if (next) location.hash = next; else go('');
    },
    'caller-mode': async function (el) {
      S.profile = (await Api.updateProfile({ caller_id_mode: el.dataset.m })) || S.profile;
      renderSettings(); renderSide();
    },
    'preset-del': async function (el) {
      var list = presets().slice(); list.splice(+el.dataset.i, 1);
      S.profile = (await Api.updateProfile({ fallback_answers: list })) || S.profile;
      renderSettings();
    },
    telegram: function () {
      modal('<div class="h2">Dialess on Telegram</div><p class="sub" style="margin:8px 0 16px">Coming soon. Send the bot what you need, in any language, and confirm the call card with one tap.</p>' +
        '<div class="card" style="box-shadow:0 0 0 1px var(--line)"><div class="msg you" style="margin:0 0 10px auto"><div><div class="bubble">Move my dentist visit to Friday afternoon, no extra fees</div></div></div>' +
        '<div class="msg ai"><div class="avatar ai sm"></div><div><div class="bubble">Baltic Smile Dental · Friday 13:00–17:00 · no fees. Call now?<div class="btn-row" style="margin-top:8px"><span class="chip soft">Confirm and call</span><span class="chip soft">Edit</span></div></div></div></div></div>' +
        '<button class="btn primary block" style="margin-top:16px" data-close>OK</button>');
    },
    'verify-skip': function () { var next = S.afterVerify; S.afterVerify = null; if (next) location.hash = next; else go(''); },
    'verify-again': function () { clearInterval(timers.verify); $('#verify').innerHTML = verifyForm(); },
    'verify-first': function () { S.afterVerify = location.hash; go('setup/number'); },
    example: function (el) {
      var i = +el.dataset.i;
      S.draftText = EXAMPLES[i];
      var wantMulti = /valentin/i.test(EXAMPLES[i]);
      if (wantMulti !== !!S.multi) { S.multi = wantMulti; S.multiPrefill = wantMulti && Api.mode === 'demo' ? DEMO_PLACES : null; renderHome(); return; }
      var ta = $('textarea[name=text]');
      ta.value = S.draftText; ta.focus();
    },
    'pick-caller': function (el) { return patch({ caller_id_id: el.dataset.id }); },
    'add-place': function () {
      var f = $('form[data-form=draft]');
      if (f && f.text) S.draftText = f.text.value;
      var cur;
      if (!S.multi) { cur = [[f && f.business ? f.business.value : '', f && f.to ? f.to.value : '']]; }
      else cur = readPlaces();
      S.placeCount = Math.min(3, (S.placeCount || 1) + 1);
      S.multi = true;
      // Demo: adding a place starts the Valentine's Day example with made-up restaurants.
      if (Api.mode === 'demo' && S.placeCount === 2 && (!S.draftText.trim() || /dentist/i.test(S.draftText))) { S.draftText = EXAMPLES[1]; cur = DEMO_PLACES.slice(0, 2); }
      else if (Api.mode === 'demo' && !(cur[S.placeCount - 1] || [])[1]) cur[S.placeCount - 1] = DEMO_PLACES[S.placeCount - 1];
      S.multiPrefill = cur;
      renderHome();
    },
    'remove-place': function (el) {
      var cur = readPlaces(); cur.splice(+el.dataset.i, 1);
      S.placeCount = Math.max(1, (S.placeCount || 1) - 1);
      var f = $('form[data-form=draft]'); if (f && f.text) S.draftText = f.text.value;
      if (S.placeCount === 1) { S.multi = false; S.firstNumber = (cur[0] || [])[1] || ''; S.firstBusiness = (cur[0] || [])[0] || ''; S.multiPrefill = null; }
      else S.multiPrefill = cur;
      renderHome();
    },
    'toggle-multi': function () {
      S.multi = !S.multi;
      // Demo: "Call up to 3 places at once" opens the Valentine's Day example with three made-up restaurants.
      var demo3 = S.multi && Api.mode === 'demo';
      S.multiPrefill = demo3 ? DEMO_PLACES : null;
      if (demo3 && (!S.draftText.trim() || /dentist/i.test(S.draftText))) S.draftText = EXAMPLES[1];
      renderHome();
    },
    'clarify-pick': function (el) {
      var box = el.closest('.clarify-q');
      box.querySelectorAll('.chip.sel').forEach(function (x) { if (x !== el) x.classList.remove('sel'); });
      el.classList.toggle('sel');
      var inp = $('input', box); if (inp && el.classList.contains('sel')) inp.value = '';
    },
    'clarify-skip': async function (el) {
      var pg = S.pendingGroup;
      if (pg && pg.firstId === S.view.id) { S.pendingGroup = null; return busy(el, function () { return finishGroup(pg.firstId, cur().call.request_text, pg.places); }); }
      S.extra[S.view.id] = Object.assign({}, S.extra[S.view.id], { skipClarify: true }); remount();
    },
    'schedule-open': function () { S.edit = 'schedule'; remount(); },
    'schedule-at': function (el) { return doSchedule(el, el.dataset.at); },
    'unschedule': async function () { var c = await Api.unschedule(S.view.id); S.view.bundle.call = c; S.edit = null; remount(); refreshList(); toast('Schedule cancelled. It is a draft again.'); },
    'group-confirm': function (el) { askNotifyPermission(); return busy(el, groupConfirm); },
    'group-end': function (el) { return busy(el, async function () { var g = G.group; for (var i = 0; i < g.ids.length; i++) await Api.end(g.ids[i]).catch(function () {}); }); },
    'group-answer': function (el) { return groupAnswer(el.dataset.call, el.dataset.a); },
    'group-pick': function (el) { return busy(el, function () { return groupPick(el.dataset.call, el.dataset.offer); }); },
    edit: function (el) { S.edit = el.dataset.what || null; S.schedError = null; remount(); },
    'toggle-provider': async function () {
      var c = cur().call;
      await patch({ limits: { other_provider_ok: c.limits.other_provider_ok === false } });
    },
    'limit-anytime': function () { return patch({ limits: { time_windows: [] } }); },
    confirm: function (el) {
      askNotifyPermission();
      if (window.DialessListen) DialessListen.unlock(); // this click lets the browser play the ringing and the call
      // Show "Calling…" at once; the server confirms in the background.
      var b = cur(), v = S.view;
      if (b && v && b.call.status === 'draft') {
        var opt = Object.assign({}, b, { call: Object.assign({}, b.call, { status: 'confirmed', scheduled_for: null }) });
        v.bundle = v.bundles[v.id] = opt; S.edit = null; renderChat();
      }
      return busy(el, async function () {
        try { await Api.confirm(v.id); }
        catch (e) {
          if (v && b && S.view === v) { v.bundle = v.bundles[v.id] = b; renderChat(); }
          if (e.code === 'insufficient_balance' || e.code === 'network') throw e;
          // The call may have failed to start on the server: show it as it is now (its result),
          // so the user is not left on a stale card that can no longer be confirmed.
          toast(e.message || 'The call could not be started.');
          await refreshCall(); refreshList();
          return;
        }
        await refreshCall();
      });
    },
    alt: async function (el) {
      var c = cur().call, x = S.extra[c.id] || {};
      var alts = x.alternatives || (c.agent_notes && c.agent_notes.alternatives) || [];
      await draft(alts[+el.dataset.i], c.to_e164, c.business_name);
    },
    end: function (el) {
      return busy(el, async function () { hangUpVoice(); await Api.end(S.view.id); });
    },
    answer: function (el) { return sendAnswer(el.dataset.a); },
    listen: function () { if (window.DialessListen) DialessListen.toggle(); },
    takeover: function (el) {
      return busy(el, async function () {
        var t = await Api.takeover(S.view.id);
        if (t.token) startVoice(t).catch(function (e) { fail(e); Api.handback(S.view.id).catch(function () {}); });
        else if (t.via_phone) toast('Dialess is calling your phone. Answer it to talk to them yourself.');
      });
    },
    handback: function (el) {
      return busy(el, async function () { hangUpVoice(); await Api.handback(S.view.id); });
    },
    mute: function () {
      Voice.muted = !Voice.muted;
      if (Voice.call) Voice.call.mute(Voice.muted);
      var l = $('#mutelabel'); if (l) l.textContent = Voice.muted ? 'Unmute' : 'Mute';
    },
    pick: function (el) { S.pick = el.dataset.id; renderChat(); },
    'chat-offer': function (el) {
      var b = bundleOf(el), n = b.call.agent_notes || {};
      return chatDraft(n.call_request, b.call, { follow: true, intent: 'call', shown: n.offer || 'Make a call card' });
    },
    'plan-toggle': function (el) { var v = S.view; if (!v) return; v.unfold = v.unfold || {}; v.unfold[el.dataset.id] = !v.unfold[el.dataset.id]; renderChat(); },
    'tr-toggle': function (el) { var v = S.view; if (!v) return; v.open[el.dataset.id] = !v.open[el.dataset.id]; renderChat(); },
    // The same call again, as a new call in this chat. "Try again" is the tap that confirms it.
    again: async function (el) {
      var b = bundleOf(el), v = S.view, min = Number(el.dataset.min) || 0;
      if (min) askNotifyPermission(); else if (window.DialessListen) DialessListen.unlock();
      v.pending = { text: el.dataset.label || 'Try again', note: min ? null : 'Calling…' }; renderChat();
      var c;
      try { c = await Api.again(b.call.id, { inMinutes: min || undefined, fromDialess: el.dataset.from === 'dialess' }); }
      catch (e) { if (S.view === v) { v.pending = null; renderChat(); } throw e; }
      if (min) toast('Planned. I\'ll call ' + (c.business_name || 'them') + ' ' + schedText(c.scheduled_for) + '.');
      await refreshList(); goChat(c.id);
    },
    'callback-pick': function (el) {
      if (!S.pick) return;
      return busy(el, async function () { var c = await Api.callback(S.view.id, { offer_id: S.pick }); await refreshList(); goChat(c.id); });
    },
    'callback-confirm': function (el) {
      var r = cur().result;
      var what = (r.unsure_fields || []).map(function (f) { return f.field + (f.options && f.options.length ? ' (' + f.options.join(' or ') + ')' : ''); }).join(', ');
      return busy(el, async function () {
        var c = await Api.callback(S.view.id, { choice: 'Please confirm the booking details' + (what ? ': ' + what : '') });
        await refreshList(); goChat(c.id);
      });
    },
    // Same call, back to its card. With minutes it is planned: this tap is the confirmation.
    retry: async function (el) {
      var min = Number(el.dataset.min) || 0;
      if (min) askNotifyPermission();
      var c = await Api.retry(S.view.id, min || undefined, el.dataset.from === 'dialess');
      if (min) toast('Scheduled. I\'ll call ' + (c.business_name || 'them') + ' ' + schedText(c.scheduled_for) + '.');
      refreshList(); await onRoute();
    },
    // A new request with the same words, place and number. Nothing is dialled until the new card is confirmed.
    'call-again': function (el) {
      var c = el.dataset.id ? S.calls.filter(function (x) { return x.id === el.dataset.id; })[0] : cur().call;
      if (!c) return;
      closeModal(); closeDrawer();
      S.multi = false; S.placeCount = 1; S.multiPrefill = null;
      S.draftText = String(c.request_text || c.goal || '').replace(/\s*Answers:[\s\S]*$/, '');
      S.firstNumber = pretty(c.to_e164); S.firstBusiness = c.business_name || '';
      if (S.route.name === 'home') renderHome(); else go('');
    },
    'share-result': async function (el) {
      var text = resultText(bundleOf(el));
      if (navigator.share) { try { await navigator.share({ text: text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      copyText(text, 'Copied. Paste it anywhere.');
    },
    phrase: function (el) {
      var c = bundleOf(el).call, ph = Lang.phrases(callLang(c)), en = Lang.phrases('en');
      modal('<div class="h2">What to say</div><p class="sub" style="margin:8px 0 16px">Call ' + esc(pretty(c.to_e164)) + ' and read this out.</p>' +
        '<div class="card" style="box-shadow:0 0 0 1px var(--line)"><p style="font-weight:700;font-size:17px">' + esc(ph[0] + ' ' + ((c.agent_notes && c.agent_notes.opening_lt) || c.goal_lt || c.goal || '')) + '</p><p class="small" style="margin-top:8px">' + esc(en[0] + ' ' + (c.goal || '')) + '</p></div>' +
        '<div class="card" style="box-shadow:0 0 0 1px var(--line)"><p style="font-weight:600">' + esc(ph[1]) + '</p><p class="small">Can you repeat that more slowly?</p>' +
        '<p style="font-weight:600;margin-top:10px">' + esc(ph[2]) + '</p><p class="small">Thank you, goodbye!</p></div>' +
        '<button class="btn primary block" style="margin-top:16px" data-close>Close</button>');
    },
    'copy-number': function (el) { copyText(bundleOf(el).call.to_e164, 'Number copied'); },
    'add-contact': function (el) {
      var b = bundleOf(el), d = (b.result && b.result.details) || {};
      addContact(d.business || b.call.business_name, b.call.to_e164);
      toast('Saved to your contacts');
      remount();
    },
    'pick-contact': function () { contactsModal(); },
    'cc-pick': function (el) { ccModal(el.closest('.phonefield')); },
    'cc-set': function (el) {
      var pf = S.ccTarget; closeModal();
      if (!pf || !document.body.contains(pf)) return;
      pfSetCountry(pf, ccByIso(el.dataset.iso) || COUNTRIES[0]);
      pf.querySelector('.pf-local').focus();
    },
    'paste-phone': async function (el) { var pf = el.closest('.phonefield'), t = await readClipboard(); if (t) pfFill(pf, t); },
    'paste-to': async function () {
      var f = $('form[data-form=draft]'), t = await readClipboard();
      if (!f || !f.to || !t) return;
      var v = t.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
      if (!v.replace(/\D/g, '')) return toast('There is no phone number to paste.');
      f.to.value = v; S.firstNumber = v;
    },
    'use-contact': function (el) {
      var f = $('form[data-form=draft]');
      closeModal();
      if (!f) return;
      if (f.to) f.to.value = pretty(el.dataset.num) || el.dataset.num;
      if (f.business) f.business.value = el.dataset.name || '';
      S.firstNumber = f.to ? f.to.value : null; S.firstBusiness = el.dataset.name || '';
      if (f.text) f.text.focus();
    },
    'forget-contact': function (el) { removeContact(el.dataset.num); contactsModal(); },
    ics: function (el) {
      var b = bundleOf(el), d = b.result.details || {};
      var t = calTimes(d);
      if (!t) return toast('No date was agreed on this call');
      var title = d.business || b.call.business_name || 'Appointment';
      var desc = [d.provider, d.note, d.summary].filter(Boolean).join(' - ');
      // Phones: Google Calendar's prefilled event page works everywhere; a downloaded .ics often just sits in Files.
      if (/iPhone|iPad|Android/i.test(navigator.userAgent)) {
        window.open('https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + t.start + '/' + t.end +
          '&ctz=' + encodeURIComponent(t.tz) + (desc ? '&details=' + encodeURIComponent(desc) : '') + (d.address ? '&location=' + encodeURIComponent(d.address) : ''), '_blank', 'noopener');
        return;
      }
      var clean = function (s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); };
      // Floating local time + TZID needs a VTIMEZONE block for strict apps (Outlook); a UTC time works everywhere.
      var utc = function (stamp) {
        var y = +stamp.slice(0, 4), mo = +stamp.slice(4, 6) - 1, da = +stamp.slice(6, 8), h = +stamp.slice(9, 11), mi = +stamp.slice(11, 13);
        var guess = Date.UTC(y, mo, da, h, mi);
        var parts = new Intl.DateTimeFormat('en-GB', { timeZone: t.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess));
        var g = {}; parts.forEach(function (p) { g[p.type] = p.value; });
        var asLocal = Date.UTC(+g.year, +g.month - 1, +g.day, +g.hour, +g.minute);
        return new Date(guess - (asLocal - guess)).toISOString().replace(/[-:]|\.\d+/g, '');
      };
      var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dialess//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + b.call.id + '@dialess', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''),
        'DTSTART:' + utc(t.start), 'DTEND:' + utc(t.end), 'SUMMARY:' + clean(title), 'DESCRIPTION:' + clean(desc)].concat(d.address ? ['LOCATION:' + clean(d.address)] : []).concat(['END:VEVENT', 'END:VCALENDAR']).join('\r\n');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      a.download = 'dialess-appointment.ics';
      document.body.appendChild(a); a.click(); a.remove();
    },
    theme: function (el) { setTheme(el.dataset.t); renderSettings(); },
    'toggle-original': async function () {
      S.profile = (await Api.updateProfile({ show_original: S.profile.show_original === false })) || S.profile;
      renderSettings();
    },
    'delete-history': function () {
      modal('<div class="h2">Delete all call history?</div><p class="sub" style="margin:8px 0 18px">This removes every call, transcript and result. It cannot be undone.</p>' +
        '<div class="btn-row"><button class="btn danger" data-act="delete-history-yes">Delete everything</button><button class="btn secondary" data-close>Keep it</button></div>');
    },
    'delete-history-yes': function (el) {
      return busy(el, async function () { await Api.deleteHistory(); closeModal(); S.calls = []; renderSide(); toast('Call history deleted'); });
    },
    'delete-account': function () {
      modal('<div class="h2">Delete your account?</div><p class="sub" style="margin:8px 0 18px">This removes your calls, transcripts, phone numbers, balance and sign-in for good. Unused paid balance is not refunded automatically: email hello@dialess.live first if you want it back.</p>' +
        '<div class="btn-row"><button class="btn danger" data-act="delete-account-yes">Delete my account</button><button class="btn secondary" data-close>Keep it</button></div>');
    },
    'delete-account-yes': function (el) {
      return busy(el, async function () { hangUpVoice(); await Api.deleteAccount(); closeModal(); S.profile = null; S.callerId = null; S.calls = []; toast('Your account was deleted'); go('welcome'); });
    },
    signout: async function () { hangUpVoice(); await Api.signOut(); S.profile = null; S.callerId = null; S.calls = []; go('welcome'); }
  };

  async function patch(body) {
    var c = await Api.patchCall(S.view.id, body);
    S.view.bundle.call = c; S.edit = null; remount();
  }
  async function doSchedule(el, at) {
    return busy(el, async function () {
      try {
        var c = await Api.schedule(S.view.id, at);
        S.view.bundle.call = c; S.edit = null; S.schedError = null;
        remount(); refreshList();
        toast('Scheduled. I\'ll call ' + (c.business_name || 'them') + ' ' + schedText(c.scheduled_for) + '.');
      } catch (e) {
        if (e.code === 'closed' || e.code === 'in_past' || e.code === 'bad_time' || e.code === 'too_far') { S.schedError = { message: e.message, suggestion: e.suggestion || null, at: at }; remount(); return; }
        throw e;
      }
    });
  }
  // The first message of a new chat: shown at once, with the AI's dots, while the plan is written.
  function showDrafting(text, n, finding) {
    var m = $('#main');
    if (!m) return;
    m.innerHTML = chatShell();
    bindBox($('form[data-form=chat] textarea'));
    S.view = { id: null, ids: [], bundles: {}, open: {}, bundle: null, painted: false,
      pending: { text: text, note: n > 1 ? 'Planning ' + n + ' calls…' : finding ? 'One moment…' : lead(text, ['Sounds good, one moment…', 'On it…']) } };
    renderChat();
    S.view.painted = true;
    slowNote(S.view);
  }
  // A question can take a few seconds (the AI checks the web): say so, so the dots don't look stuck.
  function slowNote(v) {
    var p = v.pending;
    setTimeout(function () { if (S.view === v && v.pending === p && p && p.note) { p.note = 'Checking on the web…'; renderChat(); } }, 4000);
  }
  async function draft(text, to, business, replaces) {
    if (S.route.name === 'home' || S.route.name === 'call') showDrafting(text, 1, !digits(to));
    var d;
    try { d = await Api.draft(text, to, business, replaces, lastCallLang()); }
    catch (e) { if (S.route.name === 'home') { S.draftText = text; S.view = null; renderHome(); } throw e; }
    if (S.scheduleMode && !d.blocked) { S.pendingSchedule = d.call.id; S.schedFlow = d.call.id; }
    S.scheduleMode = false;
    if (d.blocked) S.extra[d.call.id] = { alternatives: d.alternatives || [], category: d.category };
    S.draftText = '';
    await refreshList();
    goChat(d.call.id);
  }
  async function answerLater(el, text) {
    text = String(text || '').trim();
    if (!text) return;
    var b = cur(), v = S.view, pq = pendingQuestion(b);
    var held = (b.result.offers || []).filter(function (o) { return o.within_limits; })[0];
    var choice = 'They asked: "' + (pq ? pq.text_user_lang : '') + '". My answer: ' + text + '.' + (held ? ' Then book ' + held.label + '.' : '');
    var n = $('.notif'); if (n) n.remove();
    var run = async function () {
      v.pending = { text: text, note: 'Calling them back…' }; renderChat();
      var c;
      try { c = await Api.callback(b.call.id, { choice: choice.slice(0, 300), answer: text }); }
      catch (e) { if (S.view === v) { v.pending = null; renderChat(); } throw e; }
      await refreshList(); goChat(c.id);
    };
    return el ? busy(el, run) : run();
  }
  async function sendAnswer(text) {
    text = String(text || '').trim();
    var v = S.view;
    if (!text || !v || v.answering) return;
    v.answering = true; v.pending = { text: text, note: null }; renderChat();
    try { await Api.answer(v.id, text); } finally { v.answering = false; v.pending = null; v.pendingGone = { text: text }; }
    clearTimeout(timers.poll);
    await refreshCall();
  }

  // ---------------------------------------------------------------- forms (submits)
  var F = {
    'phone-add': async function (f) {
      var r = await busy($('button', f), function () { return Api.addPhone(f.phone.value.trim()); });
      if (!r) return;
      S.phoneAdd = { sentTo: r.phone }; renderPhone();
    },
    'phone-confirm': async function (f) {
      var r = await busy($('button', f), function () { return Api.confirmPhone(S.phoneAdd.sentTo, f.code.value); });
      if (!r) return;
      store.set('dialess-login-phone', r.phone); S.phoneAdd = null; S.acctPhone = { phone: r.phone, confirmed: true };
      toast('Your phone number is confirmed'); go('settings');
    },
    'topup-custom': async function (f) {
      var b = S.billing || {};
      var min = b.min_topup_cents || 500, max = b.max_topup_cents || 50000;
      var cents = Math.round(Number(String(f.amt.value).replace(',', '.')) * 100);
      if (!(cents >= min)) return toast('The smallest top-up is ' + money(min) + '.');
      if (cents > max) return toast('The largest top-up is ' + money(max) + '.');
      await busy($('button', f), async function () {
        var r = await Api.topup(cents);
        if (r && r.url) { location.href = r.url; return; }
        await loadBilling(); toast('Added ' + money(cents) + ' to your balance'); renderBalance();
      });
    },
    'call-rename': function (f) { setCallMeta(f.dataset.id, { title: f.t.value.trim() || undefined }); closeModal(); redrawDrawer(); },
    'phone-start': async function (f) {
      var r = await busy($('button', f), function () { return Api.sendCode(f.phone.value.trim()); });
      if (!r) return;
      S.login = { step: 'code', phone: r.phone };
      renderWelcome();
    },
    'phone-code': async function (f) {
      var r = await busy($('button', f), function () { return Api.verifyCode(S.login.phone, f.code.value); });
      if (!r) return;
      store.set('dialess-login-phone', S.login.phone);
      S.login = null; S.profile = null;
      go(r.isNew ? 'setup/language' : '');
    },
    signup: async function (f) {
      try { await busy($('button', f), async function () { await Api.signUp(f.name.value.trim(), f.email.value.trim(), f.password.value); }); }
      catch (e) {
        if (/already|registered|exists/i.test(e.message || '')) { S.login = Object.assign(S.login || {}, { step: 'email', emailMode: 'signin' }); renderWelcome(); return toast('You already have an account with this email. Sign in.'); }
        throw e;
      }
      S.profile = null; go('setup/language');
    },
    signin: async function (f) {
      await busy($('button', f), async function () { await Api.signIn(f.email.value.trim(), f.password.value); });
      S.profile = null; go('');
    },
    verify: async function (f) {
      var v = await busy($('button', f), function () { return Api.startVerify(f.phone.value); });
      if (!v) return;
      if (v.verified) { S.callerId = await Api.getCallerId(); return afterVerified(); }
      $('#verify').innerHTML = verifyWaiting(v.code);
      clearInterval(timers.verify);
      timers.verify = setInterval(async function () {
        try {
          var st = await Api.checkVerify(v.id);
          if (st === 'verified') { S.callerId = await Api.getCallerId(); afterVerified(); }
          else if (st === 'failed') { clearInterval(timers.verify); $('#verify').innerHTML = verifyForm(); toast('Our phone provider couldn\'t call this number. Check it and try again. Until then, calls keep showing the Dialess number.'); }
        } catch (e) { /* keep polling */ }
      }, 2000);
    },
    draft: async function (f) {
      stopDictation();
      var btn = $('.send', f);
      if (btn.disabled) return;
      var old = btn.innerHTML;
      btn.innerHTML = '<span class="spinner" style="border-color:rgba(128,128,128,.4);border-top-color:currentColor"></span>';
      try {
        await busy(btn, function () {
          if (!S.multi) return draft(f.text.value.trim(), f.to.value.trim(), f.business ? f.business.value.trim() : '');
          var places = [0, 1, 2].filter(function (i) { return f['to' + i]; }).map(function (i) { return { to: f['to' + i].value.trim(), business: f['business' + i] ? f['business' + i].value.trim() : '' }; }).filter(function (x) { return x.to; });
          if (places.length < 2) { if (places[0]) return draft(f.text.value.trim(), places[0].to, places[0].business); return toast('Add at least one number.'); }
          return draftGroup(f.text.value.trim(), places);
        });
      } finally { btn.innerHTML = old; }
    },
    clarify: function (f) { return clarifyAnswer(f, ''); },
    // The box at the bottom of a chat.
    chat: async function (f) {
      stopDictation();
      var ta = f.text, text = ta.value.trim(), v = S.view;
      if (!text || !v || !v.bundle) return;
      var m = chatMode(), b = v.bundle, c = b.call;
      if (m.k === 'wait') return toast('One moment, I\'m writing up the call.');
      ta.value = ''; if (ta._grow) ta._grow();
      try {
        if (m.k === 'answer') return await sendAnswer(text);
        if (m.k === 'hint') {
          v.pending = { text: text, note: null }; renderChat();
          try { await Api.hint(c.id, text); } finally { v.pending = null; v.pendingGone = { text: text }; }
          clearTimeout(timers.poll); return await refreshCall();
        }
        if (m.k === 'later') return await answerLater(null, text);
        if (m.k === 'choice') {
          v.pending = { text: text, note: 'Calling them back…' }; renderChat();
          var nc;
          try { nc = await Api.callback(c.id, { choice: text }); } catch (e) { v.pending = null; renderChat(); throw e; }
          await refreshList(); return goChat(nc.id);
        }
        if (m.k === 'clarify') return await clarifyAnswer($('form[data-form=clarify]'), text);
        if (m.k === 'redraft') return await chatDraft(text, c, { follow: true });
        return await chatDraft(text, c, { follow: true });
      } catch (e) { if (!ta.value) { ta.value = text; if (ta._grow) ta._grow(); } throw e; }
    },
    schedule: function (f) { return doSchedule($('button', f), f.d.value + 'T' + f.t.value); },
    who: function (f) { return patch({ business_name: f.business.value.trim(), to: f.to.value.trim() }); },
    goal: function (f) { return patch({ goal: f.goal.value.trim() }); },
    'limit-time': function (f) {
      if (f.to.value <= f.from.value) return toast('The end time has to be after the start time.');
      return patch({ limits: { time_windows: [{ from: f.d.value + 'T' + f.from.value, to: f.d.value + 'T' + f.to.value }] } });
    },
    'limit-fee': function (f) { return patch({ limits: { max_extra_fee_eur: Math.max(0, Number(f.fee.value) || 0) } }); },
    answer: function (f) { return sendAnswer(f.a.value); },
    hint: async function (f) {
      var text = f.h.value.trim();
      if (!text) return;
      f.h.value = '';
      stopDictation();
      await Api.hint(S.view.id, text);
    },
    'pq-answer': function (f) { return answerLater($('button.send', f), f.a.value); },
    'preset-add': async function (f) {
      var a = f.a.value.trim();
      if (!a) return;
      S.profile = (await Api.updateProfile({ fallback_answers: presets().concat([a]).slice(0, 10) })) || S.profile;
      renderSettings(); toast('Ready answer added');
    },
    'biz-setup': async function (f) {
      B.data = await Api.saveBusiness(readSetup(f));
      toast('Saved');
      if (!B.data.gaps.length && !B.data.business.receptionist_on) {
        modal('<div class="h2">Ready to answer calls</div><p class="sub" style="margin:8px 0 16px">Turn the receptionist on now? It answers every call to ' + esc(B.data.number_pretty) + '.</p>' +
          '<div class="btn-row"><button class="btn primary" data-act="biz-toggle">' + ico('phone', 'sm') + 'Turn it on</button><button class="btn secondary" data-close>Later</button></div>');
      } else go('business');
    },
    'biz-switch': async function (f) {
      var r = await Api.setAccountType('business', f.name.value.trim());
      S.profile = Object.assign(S.profile || {}, r.profile || { account_type: 'business' });
      closeModal(); renderSide(); go('business/setup');
    },
    'group-answer': function (f) { return groupAnswer(f.dataset.call, f.a.value); },
    'callback-text': async function (f) {
      var text = f.choice.value.trim();
      if (!text) return;
      await busy($('button', f), async function () { var c = await Api.callback(S.view.id, { choice: text }); await refreshList(); goChat(c.id); });
    },
    name: async function (f) {
      S.profile = (await Api.updateProfile({ display_name: f.name.value.trim() })) || S.profile;
      renderSide(); toast('Name saved');
    },
    'default-fee': async function (f) {
      S.profile = (await Api.updateProfile({ default_max_fee_eur: Math.max(0, Number(f.fee.value) || 0) })) || S.profile;
      toast('Default limit saved');
    }
  };

  var hold = { t: null, fired: false };
  document.addEventListener('pointerdown', function (e) {
    var it = e.target.closest && e.target.closest('.drawer-item, .side-item[data-call]');
    if (!it) return;
    hold.fired = false; clearTimeout(hold.t);
    hold.t = setTimeout(function () { hold.fired = true; if (navigator.vibrate) navigator.vibrate(15); callMenu(it.dataset.call); }, 480);
  });
  ['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(hold.t); }, true); });
  // Swipe a chat left or right (phones): the same actions as holding it.
  var sw = null;
  document.addEventListener('touchstart', function (e) {
    var it = e.target.closest && e.target.closest('.drawer-item, .side-item[data-call]');
    sw = it && e.touches.length === 1 ? { it: it, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: false } : null;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sw) return;
    var dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (!sw.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // a scroll, not a swipe
      if (Math.abs(dx) < 12) return;
      sw.on = true; clearTimeout(hold.t);
    }
    sw.dx = dx;
    sw.it.style.transition = 'none';
    sw.it.style.transform = 'translateX(' + Math.max(-110, Math.min(110, dx)) + 'px)';
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', function () {
    if (!sw) return;
    var s = sw; sw = null;
    if (!s.on) return;
    s.it.style.transition = 'transform .2s'; s.it.style.transform = '';
    hold.fired = true; // the click that follows a swipe must not open the chat
    setTimeout(function () { hold.fired = false; }, 400);
    if (Math.abs(s.dx) > 64) { if (navigator.vibrate) navigator.vibrate(10); callMenu(s.it.dataset.call); }
  });
  // Holding a chat must not start selecting text (iOS / Android browsers).
  document.addEventListener('selectstart', function (e) { if (e.target.closest && e.target.closest('.drawer, .side-item, .drawer-item')) e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) {
    var it = e.target.closest && e.target.closest('.drawer-item, .side-item[data-call]');
    if (it) { e.preventDefault(); callMenu(it.dataset.call); }
  });
  document.addEventListener('click', function (e) {
    if (hold.fired && e.target.closest('.drawer-item, .side-item[data-call]')) { e.preventDefault(); hold.fired = false; return; }
    if (e.target.closest('.drawer a[href^="#/call/"]')) closeDrawer();
    var el = e.target.closest('[data-act]');
    if (!el) { if (e.target.closest('[data-close]')) closeModal(); return; }
    var fn = A[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
    // One tap = one request: a second click on the same button while it works is ignored.
    if (el.dataset.working) return;
    el.dataset.working = '1';
    var slow = /^(new-call|drawer-|edit$)/.test(el.dataset.act) ? null : setTimeout(function () { el.classList.add('is-working'); }, 0);
    Promise.resolve().then(function () { return fn(el, e); }).catch(fail).then(function () {
      clearTimeout(slow); delete el.dataset.working; el.classList.remove('is-working');
    });
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    var fn = F[f.dataset.form];
    if (!fn || f.dataset.working) return;
    f.dataset.working = '1';
    var btn = f.querySelector('button:not([type=button])');
    var slow = setTimeout(function () { if (btn) btn.classList.add('is-working'); }, 0);
    Promise.resolve().then(function () { return fn(f); }).catch(fail).then(function () {
      clearTimeout(slow); delete f.dataset.working; if (btn) btn.classList.remove('is-working');
    });
  });
  document.addEventListener('change', function (e) {
    if (e.target.matches('.sw-input')) { var sw = e.target.parentNode.querySelector('.switch'); if (sw) sw.classList.toggle('on', e.target.checked); }
    if (e.target.matches('.lang-chip input')) e.target.parentNode.classList.toggle('on', e.target.checked);
    if (e.target.matches('[data-change=call-lang]')) {
      patch({ call_language: e.target.value }).then(function () { toast('The AI will speak ' + langName(e.target.value) + ' on this call'); }).catch(fail);
    }
    if (e.target.matches('[data-change=default-call-lang]')) {
      Api.updateProfile({ call_language: e.target.value }).then(function (p) { S.profile = p || S.profile; toast('Default call language saved'); }).catch(fail);
    }
    if (e.target.matches('[data-change=lang]')) {
      window.DialessI18n && window.DialessI18n.set(e.target.value);
      Api.updateProfile({ app_language: e.target.value }).then(function (p) { S.profile = p || S.profile; toast('Language saved'); }).catch(fail);
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  // ---------------------------------------------------------------- start
  applyTheme();
  window.DialessApi.init().then(function (api) {
    Api = api;
    // A top-up paid from the phone app: hand the user straight back to the app, which counts the payment itself.
    var back = decodeURIComponent((/[?&]back=([^&#]+)/.exec(location.search) || [])[1] || '');
    if (back && /^(dialess|exp\+?[\w-]*):\/\//.test(back)) {
      var idDone = /[?&]idcheck=/.test(location.search);
      $('#app').innerHTML = '<div class="onboard"><div class="card center"><div class="h2">' + (idDone ? 'ID sent' : 'Payment done') + '</div><p class="sub" style="margin-top:8px">Going back to the Dialess app…</p><a class="btn primary" style="margin-top:16px" href="' + esc(back) + '">Open Dialess</a></div></div>';
      location.href = back;
      return;
    }
    window.addEventListener('hashchange', function () { onRoute().catch(fail); });
    return onRoute().then(function () { if (Api.getSession()) return Promise.all([handleTopupReturn(), handleIdReturn()]); });
  }).catch(function (e) {
    console.error(e);
    $('#app').innerHTML = '<div class="onboard"><div class="card center"><div class="h2">Dialess could not start</div><p class="sub" style="margin-top:8px">' + esc(e.message || '') + '</p><button class="btn primary" style="margin-top:16px" onclick="location.reload()">Reload</button></div></div>';
  });
})();
