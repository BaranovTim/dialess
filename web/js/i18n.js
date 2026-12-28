// Translates the website's own text (menus, buttons, labels) into the language the user reads in.
// app.js writes its screens in English; this watches the page and swaps every English string it knows
// for the translation in js/i18n/<lang>.json. Call content (transcripts, results) is translated by the server.
(function () {
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1 };
  var cache = { en: null };
  var dict = null; // null = English
  var heads = []; // fragments that start a sentence the app finishes with a value ("They will hold the offer ")
  var tails = []; // fragments that end one (" on this call")
  var lang = 'en';
  var seen = new WeakMap(); // node -> { en, out } so we can switch back or re-translate
  var busy = false;

  function store(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  function tr(s) {
    if (!dict || !s) return s;
    if (Object.prototype.hasOwnProperty.call(dict, s)) return dict[s];
    var t = s.trim();
    if (!t) return s;
    if (Object.prototype.hasOwnProperty.call(dict, t)) return s.replace(t, dict[t]);
    var out = s, i;
    for (i = 0; i < heads.length; i++) if (out.indexOf(heads[i]) === 0) { out = dict[heads[i]] + out.slice(heads[i].length); break; }
    for (i = 0; i < tails.length; i++) {
      var f = tails[i];
      if (out.length > f.length && out.slice(-f.length) === f) { out = out.slice(0, -f.length) + dict[f]; break; }
    }
    return out;
  }

  function skipped(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) {
      if (SKIP[el.nodeName] || el.isContentEditable || (el.hasAttribute && el.hasAttribute('data-no-i18n'))) return true;
    }
    return false;
  }

  function doText(node) {
    var rec = seen.get(node), cur = node.data;
    var en = rec && cur === rec.out ? rec.en : cur; // otherwise the app wrote new (English) text
    var out = tr(en);
    seen.set(node, { en: en, out: out });
    if (cur !== out) node.data = out;
  }

  function doAttrs(el) {
    var rec = seen.get(el) || {};
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i];
      if (!el.hasAttribute(a)) continue;
      var cur = el.getAttribute(a), r = rec[a];
      var en = r && (cur === r.out) ? r.en : cur;
      var out = tr(en);
      rec[a] = { en: en, out: out };
      if (cur !== out) el.setAttribute(a, out);
    }
    seen.set(el, rec);
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipped(root.parentNode)) doText(root); return; }
    if (root.nodeType === 1 && root.nodeName === 'TEXTAREA') { doAttrs(root); return; }
    if (root.nodeType !== 1 || skipped(root)) return;
    doAttrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1 && n.nodeName === 'TEXTAREA') { doAttrs(n); return NodeFilter.FILTER_REJECT; }
        if (n.nodeType === 1) return SKIP[n.nodeName] || n.isContentEditable || n.hasAttribute('data-no-i18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    var n;
    while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }

  function run(fn) { if (busy) return; busy = true; try { fn(); } finally { busy = false; } }

  var obs = new MutationObserver(function (list) {
    run(function () {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'childList') for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
        else if (m.type === 'characterData') { if (!skipped(m.target.parentNode)) doText(m.target); }
        else if (m.type === 'attributes') doAttrs(m.target);
      }
    });
    obs.takeRecords();
  });

  function use(code, d) {
    lang = code;
    dict = d;
    heads = []; tails = [];
    if (d) for (var k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k) || k.trim().length < 2) continue;
      if (/\s$/.test(k) && !/^\s/.test(k)) heads.push(k);
      else if (/^\s/.test(k)) tails.push(k);
    }
    heads.sort(function (a, b) { return b.length - a.length; });
    tails.sort(function (a, b) { return b.length - a.length; });
    document.documentElement.lang = code;
    run(function () { walk(document.body); });
    obs.takeRecords();
  }

  function set(code) {
    code = String(code || 'en');
    store('dialess-lang', code);
    if (code === 'en') { use('en', null); return Promise.resolve(); }
    if (cache[code]) { use(code, cache[code]); return Promise.resolve(); }
    return fetch('js/i18n/' + encodeURIComponent(code) + '.json?v=20261228email')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return use('en', null);
        cache[code] = d;
        if (read('dialess-lang') === code) use(code, d); // the user may have picked another one meanwhile
      })
      .catch(function () { use('en', null); });
  }

  function start() {
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    var saved = read('dialess-lang');
    if (saved && saved !== 'en') set(saved);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  window.DialessI18n = { set: set, t: tr, lang: function () { return lang; } };
})();
