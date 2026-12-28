// The part of the first page below the sign-up: the demo video, then the closing section.
// app.js calls DialessLanding.html() when it draws the first page, and DialessLanding.mount() after.
(function () {
  var MOBILE = '(max-width: 820px)';
  var V = 'v2';

  function src(kind) {
    var phone = window.matchMedia && matchMedia(MOBILE).matches;
    var o = phone ? 'portrait' : 'landscape';
    return 'media/dialess-demo-' + o + '.' + kind + '?' + V;
  }

  function html() {
    return '<section class="lp-demo" id="demo">' +
      '<div class="lp-head"><div class="lp-kicker">See it work</div>' +
      '<h2>A real-life test: moving a dentist visit in a language you don\'t speak.</h2>' +
      '<p>Amara writes one message in English. Dialess calls the clinic in Lithuanian, keeps her ID private, asks her one question in the chat, and brings back the new time. Then the chat just goes on.</p></div>' +
      // src on the video itself (no <source>): iPhone Safari is most reliable that way.
      '<div class="lp-video"><video id="lp-video" src="' + src('mp4') + '" playsinline webkit-playsinline muted loop preload="metadata" controls poster="' + src('jpg') + '"></video></div>' +
      '<ol class="lp-steps">' +
      '<li><b>1</b><span>Write what you need, like a message</span></li>' +
      '<li><b>2</b><span>Check the plan, then tap Call</span></li>' +
      '<li><b>3</b><span>Follow the call live, answer if asked</span></li>' +
      '<li><b>4</b><span>Get the result in the chat, and keep chatting</span></li></ol>' +
      '</section>' +
      '<section class="lp-why">' +
      '<div class="lp-head"><div class="lp-kicker">Why Dialess</div>' +
      '<h2>A phone call should not depend on which language you speak.</h2></div>' +
      '<div class="lp-cards">' +
      '<div class="lp-card"><div class="lp-ic">' + svg('globe') + '</div><h3>Speaks their language</h3><p>You write and read in your language. The business hears a natural voice in its own.</p></div>' +
      '<div class="lp-card"><div class="lp-ic">' + svg('shield') + '</div><h3>Stays inside your limits</h3><p>It agrees only to the times and costs you allow. Anything else, it asks you first. It never pays and never shares ID numbers.</p></div>' +
      '<div class="lp-card"><div class="lp-ic">' + svg('eye') + '</div><h3>Honest from the first word</h3><p>It says it is an AI and that the call is transcribed. Audio is never recorded, and nothing is dialled until you confirm.</p></div>' +
      '</div>' +
      '<div class="lp-for"><span>Made for</span><b>newcomers and expats</b><b>people who avoid phone calls</b><b>anyone short on time</b></div>' +
      '</section>' +
      '<section class="lp-end"><div class="lp-end-in">' +
      '<div class="lp-mark"></div>' +
      '<h2>Your next call,<br>without the call.</h2>' +
      '<p>Type what you need. Dialess makes the call and tells you what was agreed.</p>' +
      '<div class="lp-cta"><button class="btn big lp-start" data-lp="start">Get started</button>' +
      '<button class="btn big lp-again" data-lp="again">' + svg('play') + 'Watch the demo again</button></div>' +
      '<p class="lp-legal"><a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a> · <a href="mailto:hello@dialess.live">hello@dialess.live</a></p>' +
      '</div></section>';
  }

  function svg(name) {
    var d = {
      globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
      shield: '<path d="M12 3l8 3v6c0 4.6-3.3 8.3-8 9-4.7-.7-8-4.4-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
      eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      play: '<path d="M8 5.5v13l10.5-6.5z"/>'
    }[name];
    return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  }

  function mount() {
    var v = document.getElementById('lp-video');
    if (!v) return;
    // iPhone only autoplays a video that is muted as a property too, not just by the attribute.
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    // If this size's file fails to load, fall back to the other one rather than show a broken player.
    v.addEventListener('error', function () {
      if (v.dataset.fallback) return;
      v.dataset.fallback = '1';
      v.src = /portrait/.test(v.currentSrc || v.src) ? v.src.replace('portrait', 'landscape') : v.src.replace('landscape', 'portrait');
      v.load();
    });
    // Play (muted) when the video comes into view, pause when it leaves. The viewer can unmute or scrub.
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!document.body.contains(v)) return io.disconnect();
          if (e.isIntersecting && e.intersectionRatio > 0.45) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
          else if (!v.paused) v.pause();
        });
      }, { threshold: [0, 0.45, 0.8] });
      io.observe(v);
    }
    document.querySelectorAll('[data-lp]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-lp') === 'again') {
          document.getElementById('demo').scrollIntoView({ behavior: 'smooth', block: 'start' });
          v.currentTime = 0; var p = v.play(); if (p && p.catch) p.catch(function () {});
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          var f = document.querySelector('.auth input');
          if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 450);
        }
      });
    });
  }

  window.DialessLanding = { html: html, mount: mount };
})();
