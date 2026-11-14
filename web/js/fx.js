// Opening page: faint dots drifting behind the content that join with thin lines when they come
// close (computers only), and a thin scroll-progress bar on the right. app.js calls DialessFx.start() when it draws the first page and stop() after.
(function () {
  var canvas = null, ctx = null, dots = [], raf = 0, bar = null, onScroll = null, onResize = null;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }

  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var want = Math.round(Math.min(90, (innerWidth * innerHeight) / 16000));
    while (dots.length < want) dots.push(dot());
    dots.length = want;
  }
  function dot() {
    var a = Math.random() * Math.PI * 2, v = 0.12 + Math.random() * 0.22;
    return { x: Math.random() * innerWidth, y: Math.random() * innerHeight, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1 + Math.random() * 1.2 };
  }
  function frame() {
    var w = innerWidth, h = innerHeight, link = Math.min(140, w / 6);
    // White drawn with mix-blend-mode: difference shows black on white and white on black.
    var c = '255,255,255';
    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      if (!reduce) { d.x += d.vx; d.y += d.vy; }
      if (d.x < -10) d.x = w + 10; else if (d.x > w + 10) d.x = -10;
      if (d.y < -10) d.y = h + 10; else if (d.y > h + 10) d.y = -10;
      for (var j = i + 1; j < dots.length; j++) {
        var e = dots[j], dx = d.x - e.x, dy = d.y - e.y, dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < link) {
          ctx.strokeStyle = 'rgba(' + c + ',' + (0.12 * (1 - dist / link)).toFixed(3) + ')';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(' + c + ',0.2)';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }
    raf = reduce ? 0 : requestAnimationFrame(frame);
  }

  function progress() {
    var el = document.scrollingElement || document.documentElement;
    var max = el.scrollHeight - innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
    if (bar) bar.firstChild.style.transform = 'scaleY(' + p + ')';
  }

  function start() {
    if (bar) return;
    // Dots only on computers (wide screens). They sit behind all text, buttons and fields.
    if (!window.matchMedia || matchMedia('(min-width: 821px)').matches) {
      canvas = document.createElement('canvas');
      canvas.className = 'fx-dots'; canvas.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(canvas, document.body.firstChild);
      ctx = canvas.getContext('2d');
      size();
      onResize = function () { size(); if (reduce) frame(); };
      addEventListener('resize', onResize);
      frame();
    }
    bar = document.createElement('div');
    bar.className = 'fx-progress'; bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<i></i>';
    document.body.appendChild(bar);
    onScroll = progress;
    addEventListener('scroll', onScroll, { passive: true });
    progress();
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (canvas) canvas.remove();
    if (bar) bar.remove();
    if (onScroll) removeEventListener('scroll', onScroll);
    if (onResize) removeEventListener('resize', onResize);
    canvas = ctx = bar = onScroll = onResize = null;
    dots = [];
  }
  document.addEventListener('visibilitychange', function () {
    if (!canvas || reduce) return;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) frame();
  });

  window.DialessFx = { start: start, stop: stop };
})();
