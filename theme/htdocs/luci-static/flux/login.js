/* ============================================================
   luci-theme-flux — minimal telemetry login (v2.2)
   1) keep mode + accents in sync with the dashboard theme engine
   2) show/hide password
   3) Canvas: 5 grid-snapped orthogonal starburst pulses

   The pulses walk ONLY along the 32px engineering grid.  Every start
   point, corner and direction is snapped to a grid line / intersection;
   diagonal movement never happens.
   ============================================================ */
(function () {
  'use strict';

  var T = window.FluxLoginTheme;
  if (T) T.apply();

  /* ---- password visibility -------------------------------------------- */
  var pwd = document.getElementById('luci_password');
  var user = document.getElementById('luci_username');
  var eye = document.getElementById('fx-pwd-toggle');
  if (eye && pwd) {
    eye.addEventListener('click', function () {
      var show = pwd.type === 'password';
      pwd.type = show ? 'text' : 'password';
      eye.classList.toggle('is-shown', show);
      /* Titles are server-rendered through LuCI's translator in sysauth.ut;
         never hardcode a UI language in this static asset. */
      eye.title = eye.getAttribute(show ? 'data-hide-title' : 'data-show-title') || '';
      pwd.focus();
    });
  }
  if (user && user.value && pwd && !pwd.value) pwd.focus();

  /* ---- telemetry status: protocol-aware, translator-supplied strings ----
     The two variants are rendered by sysauth.ut via _(), so switching LuCI
     language needs no change here.  Only the protocol decision is runtime. */
  var telemetry = document.getElementById('fx-telemetry-status');
  if (telemetry) {
    var isHttps = window.location.protocol === 'https:';
    var label = telemetry.getAttribute(isHttps ? 'data-https' : 'data-http');
    if (label) telemetry.textContent = label;
    telemetry.setAttribute('data-protocol', isHttps ? 'tls' : 'local');
  }

  /* ---- background effect selection --------------------------------------
     sysauth.ut renders <body data-login-effect> straight from UCI so a new
     device gets the right effect before any script runs.  localStorage is
     only a fallback for standalone previews / stale templates. */
  var VALID_EFFECTS = ['starlight', 'fiber', 'aurora', 'topology'];
  function readEffect() {
    var v = document.body ? document.body.getAttribute('data-login-effect') : null;
    if (VALID_EFFECTS.indexOf(v) >= 0) return v;
    var local = null, bundle = null;
    try { local = JSON.parse(localStorage.getItem('flux.loginEffect') || 'null'); } catch (e) {}
    try { bundle = JSON.parse(localStorage.getItem('flux.settings.v1') || 'null'); } catch (e) {}
    v = local || (bundle && bundle.loginEffect) || 'starlight';
    if (VALID_EFFECTS.indexOf(v) < 0) v = 'starlight';
    if (document.body) document.body.setAttribute('data-login-effect', v);
    return v;
  }
  var EFFECT = readEffect();

  /* ---- login effects master switch -------------------------------------
     Theme Settings exposes a single "登录页特效开关".  The setting is
     mirrored into flux.loginPulse by the dashboard engine.  When OFF we
     skip every engine (starlight / fiber / aurora / topology) and hide all
     layers via the data-flux-login-pulse="0" CSS guard — zero CPU cost. */
  function pulseEnabled() {
    try {
      var raw = localStorage.getItem('flux.loginPulse');
      if (raw == null) return true;
      var v = JSON.parse(raw);
      return v !== false && v !== '0' && v !== 'false';
    } catch (e) { return true; }
  }
  var FX_ON = pulseEnabled();
  document.documentElement.setAttribute('data-flux-login-pulse', FX_ON ? '1' : '0');

  /* ---- starlight (default) — unchanged grid-snapped pulse engine ------- */
  function startStarlight() {
  var canvas = document.getElementById('grid-pulse-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  var GRID = 32;          /* must match login.css background-size */
  var COUNT = 5;          /* spec: 4 ~ 6 independent pulses */
  var TURN_PROB = 0.22;
  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];  /* right, down, left, up */

  var W = 0, H = 0, DPR = 1, avoid = null, parts = [], tick = 0;
  var COLORS = [[6, 182, 212], [129, 140, 248]];

  function toRGB(c) {
    c = (c || '').trim();
    if (c.charAt(0) === '#') {
      var h = c.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length >= 6)
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var m = c.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return [6, 182, 212];
  }
  function rgba(rgb, a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; }

  /* Live binding to the root CSS variables set by the theme bootstrap. */
  function refreshColors() {
    var cs = getComputedStyle(document.documentElement);
    COLORS = [
      toRGB(cs.getPropertyValue('--theme-primary') || '#06b6d4'),
      toRGB(cs.getPropertyValue('--theme-secondary') || '#818cf8')
    ];
  }
  function onThemeChange() { if (T) T.apply(); refreshColors(); }

  window.addEventListener('storage', function (e) {
    if (!e.key || e.key.indexOf('flux.') === 0) onThemeChange();
  });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', onThemeChange);
    else if (mq.addListener) mq.addListener(onThemeChange);
  }

  function snap(v) { return Math.round(v / GRID) * GRID; }

  function measureAvoid() {
    var card = document.querySelector('.fx-card');
    if (!card) return null;
    var r = card.getBoundingClientRect();
    return { x: r.left - 26, y: r.top - 26, w: r.width + 52, h: r.height + 52 };
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    avoid = measureAvoid();
    parts = [];
    for (var i = 0; i < COUNT; i++) parts.push(spawn(i));
  }

  /* Pick a grid lane that does not run straight into the auth card. */
  function lane(side) {
    var horizontal = (side === 0 || side === 2);
    var span = horizontal ? H : W;
    for (var t = 0; t < 18; t++) {
      var v = snap(Math.random() * span);
      if (!avoid) return v;
      if (horizontal) {
        if (v < avoid.y - 12 || v > avoid.y + avoid.h + 12) return v;
      } else {
        if (v < avoid.x - 12 || v > avoid.x + avoid.w + 12) return v;
      }
    }
    return snap(Math.random() * span);
  }

  function spawn(id) {
    var side = Math.floor(Math.random() * 4);
    var maxX = Math.floor(W / GRID) * GRID;
    var maxY = Math.floor(H / GRID) * GRID;
    var x, y, dir;

    if (side === 0) { x = 0;    y = lane(0); dir = 0; }        /* left edge  -> right */
    else if (side === 1) { x = lane(1); y = 0;    dir = 1; }   /* top edge   -> down  */
    else if (side === 2) { x = maxX; y = lane(2); dir = 2; }  /* right edge -> left  */
    else { x = lane(3); y = maxY; dir = 3; }                  /* bottom edge-> up    */

    return {
      x: x, y: y, dir: dir,
      speed: 1.2 + Math.random() * 0.6,         /* 1.2 ~ 1.8 px / frame */
      ci: id % 2,                               /* 50% primary / 50% secondary */
      trail: [{ x: x, y: y }],
      tailLen: 140 + Math.random() * 80,        /* 140 ~ 220px */
      alpha: 0,
      dying: false
    };
  }

  /* Move along one grid line; turn only exactly at a grid intersection. */
  function advance(p) {
    var d = DIRS[p.dir];
    var nx = p.x + d[0] * p.speed;
    var ny = p.y + d[1] * p.speed;
    var cross = null;

    if (d[0] !== 0) {
      var nextX = d[0] > 0
        ? (Math.floor(p.x / GRID) + 1) * GRID
        : (Math.ceil(p.x / GRID) - 1) * GRID;
      if ((d[0] > 0 && nx >= nextX) || (d[0] < 0 && nx <= nextX)) cross = { x: nextX, y: p.y };
    } else {
      var nextY = d[1] > 0
        ? (Math.floor(p.y / GRID) + 1) * GRID
        : (Math.ceil(p.y / GRID) - 1) * GRID;
      if ((d[1] > 0 && ny >= nextY) || (d[1] < 0 && ny <= nextY)) cross = { x: p.x, y: nextY };
    }

    if (cross && Math.random() < TURN_PROB) {
      /* Snap to the intersection, then take a 90 degree orthogonal turn. */
      p.x = cross.x; p.y = cross.y;
      p.dir = d[0] !== 0 ? (Math.random() < 0.5 ? 1 : 3) : (Math.random() < 0.5 ? 0 : 2);
    } else {
      p.x = nx; p.y = ny;
    }
    p.trail.push({ x: p.x, y: p.y });
  }

  function trimTrail(p) {
    var pts = p.trail, total = 0;
    for (var i = pts.length - 1; i > 0; i--) {
      var dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
      total += Math.sqrt(dx * dx + dy * dy);
      if (total >= p.tailLen) { pts.splice(0, i); break; }
    }
  }

  function draw(p, rgb) {
    var pts = p.trail, n = pts.length;
    if (n < 2) return;
    var head = pts[n - 1], tail = pts[0], a = p.alpha;

    /* Fading tail: linear gradient along the tail -> head direction. */
    if (tail.x !== head.x || tail.y !== head.y) {
      var g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
      g.addColorStop(0, rgba(rgb, 0));
      g.addColorStop(1, rgba(rgb, 0.8 * a));
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      for (var i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }

    /* Compact starburst head: 7px glow + 9px cross filaments + 1.5px core. */
    var glow = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, 7);
    glow.addColorStop(0, rgba(rgb, 0.55 * a));
    glow.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(head.x, head.y, 7, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = rgba(rgb, 0.9 * a);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(head.x - 9, head.y); ctx.lineTo(head.x + 9, head.y);
    ctx.moveTo(head.x, head.y - 9); ctx.lineTo(head.x, head.y + 9);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * a) + ')';
    ctx.beginPath(); ctx.arc(head.x, head.y, 1.5, 0, Math.PI * 2); ctx.fill();
  }

  function loop() {
    ctx.clearRect(0, 0, W, H);
    if (++tick % 60 === 0) refreshColors();   /* periodic live CSS-var sync */

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      advance(p);
      trimTrail(p);
      var head = p.trail[p.trail.length - 1];

      var hitCard = avoid &&
        head.x > avoid.x && head.x < avoid.x + avoid.w &&
        head.y > avoid.y && head.y < avoid.y + avoid.h;
      var offScreen = head.x < -24 || head.x > W + 24 || head.y < -24 || head.y > H + 24;
      if (hitCard || offScreen) p.dying = true;

      if (p.dying) p.alpha -= 0.045;
      else p.alpha = Math.min(1, p.alpha + 0.05);

      if (p.alpha <= 0) { parts[i] = spawn(i); continue; }
      draw(p, COLORS[p.ci]);
    }
    requestAnimationFrame(loop);
  }

  resize();
  refreshColors();
  window.addEventListener('resize', resize);
  requestAnimationFrame(loop);
  } /* end startStarlight */

  /* ==================================================================
     Advanced effects — fiber / topology share one canvas.  Both read the
     live --theme-primary / --theme-secondary variables, pause completely
     while the tab is hidden, and draw one static frame when the OS asks
     for reduced motion.  aurora is a pure CSS layer (no script engine).
     ================================================================== */
  var advCanvas = document.getElementById('flux-login-canvas');
  var actx = advCanvas && advCanvas.getContext ? advCanvas.getContext('2d') : null;
  var AW = 0, AH = 0, AColors = [[6, 182, 212], [129, 140, 248]];

  function parseColor(c) {
    c = (c || '').trim();
    if (c.charAt(0) === '#') {
      var h = c.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length >= 6)
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var m = c.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return [6, 182, 212];
  }
  function argb(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mixRGB(a, b) {
    return [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2), Math.round((a[2] + b[2]) / 2)];
  }
  function refreshAdvancedColors() {
    var cs = getComputedStyle(document.documentElement);
    AColors = [
      parseColor(cs.getPropertyValue('--theme-primary') || '#0891b2'),
      parseColor(cs.getPropertyValue('--theme-secondary') || '#4f46e5')
    ];
  }
  function sizeAdvanced() {
    if (!advCanvas) return;
    AW = window.innerWidth; AH = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    advCanvas.width = Math.round(AW * dpr);
    advCanvas.height = Math.round(AH * dpr);
    advCanvas.style.width = AW + 'px';
    advCanvas.style.height = AH + 'px';
    actx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  var REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function runAdvLoop(frame) {
    var raf = 0;
    function tick(t) {
      raf = 0;
      if (document.hidden) return;
      frame(t);
      if (!REDUCED) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
      } else if (!REDUCED && !raf) {
        raf = requestAnimationFrame(tick);
      }
    });
  }

  /* Fiber — data pulses riding a 40px orthogonal grid.  Each 2px beam has
     a bright head / transparent tail gradient plus an 8px glow; crossing
     a grid intersection fires a short 3.5px starburst.  One canvas only. */
  function startFiber() {
    if (!actx) return;
    var GRID = 40, beams = [], sparks = [], lastT = 0;
    function seed() {
      beams = []; sparks = [];
      var n = 16 + Math.floor(Math.random() * 7); /* 16–22 beams */
      for (var i = 0; i < n; i++) {
        var vertical = i % 2 === 1;
        var span = vertical ? AH : AW;
        var trackMax = vertical ? AW : AH;
        beams.push({
          vertical: vertical,
          track: Math.floor(Math.random() * Math.max(1, trackMax / GRID)) * GRID,
          pos: Math.random() * span,
          len: 50 + Math.random() * 45,
          speed: (105 + Math.random() * 145) * (Math.random() < .5 ? -1 : 1),
          ci: i % 2
        });
      }
    }
    function step(dt) {
      var i, b, old, span, wrapped, a, z;
      for (i = 0; i < beams.length; i++) {
        b = beams[i]; span = b.vertical ? AH : AW;
        old = b.pos; b.pos += b.speed * dt; wrapped = false;
        if (b.pos < -b.len) { b.pos = span + b.len; wrapped = true; }
        else if (b.pos > span + b.len) { b.pos = -b.len; wrapped = true; }
        a = Math.floor(old / GRID); z = Math.floor(b.pos / GRID);
        if (!wrapped && a !== z && sparks.length < 90) {
          sparks.push({
            x: b.vertical ? b.track : z * GRID,
            y: b.vertical ? z * GRID : b.track,
            t: 0, ci: b.ci
          });
        }
      }
      for (i = sparks.length - 1; i >= 0; i--) {
        sparks[i].t += dt;
        if (sparks[i].t > .35) sparks.splice(i, 1);
      }
    }
    function draw() {
      actx.clearRect(0, 0, AW, AH);
      var mode = document.documentElement.getAttribute('data-mode');
      var dark = mode === 'dark' || (!mode && window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
      actx.lineWidth = 1;
      actx.strokeStyle = dark ? 'rgba(148,163,184,0.08)' : 'rgba(100,116,139,0.10)';
      actx.beginPath();
      for (var gx = 0; gx <= AW; gx += GRID) { actx.moveTo(gx + .5, 0); actx.lineTo(gx + .5, AH); }
      for (var gy = 0; gy <= AH; gy += GRID) { actx.moveTo(0, gy + .5); actx.lineTo(AW, gy + .5); }
      actx.stroke();

      var i, b, c, dir, tx, ty, hx, hy, grad;
      actx.lineCap = 'round';
      for (i = 0; i < beams.length; i++) {
        b = beams[i]; c = AColors[b.ci]; dir = b.speed >= 0 ? 1 : -1;
        hx = b.vertical ? b.track : b.pos;
        hy = b.vertical ? b.pos : b.track;
        tx = b.vertical ? b.track : b.pos - dir * b.len;
        ty = b.vertical ? b.pos - dir * b.len : b.track;
        grad = actx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, argb(c, 0));
        grad.addColorStop(1, argb(c, .9));
        actx.strokeStyle = grad; actx.lineWidth = 2;
        actx.shadowBlur = 8; actx.shadowColor = argb(c, .55);
        actx.beginPath(); actx.moveTo(tx, ty); actx.lineTo(hx, hy); actx.stroke();
        actx.shadowBlur = 0;
      }
      for (i = 0; i < sparks.length; i++) {
        var s = sparks[i], k = 1 - s.t / .35, r = 3.5 * (.6 + .4 * k);
        c = AColors[s.ci];
        actx.fillStyle = argb(c, .55 * k);
        actx.shadowBlur = 10; actx.shadowColor = argb(c, .8 * k);
        actx.beginPath(); actx.arc(s.x, s.y, r, 0, Math.PI * 2); actx.fill();
        actx.shadowBlur = 0;
        actx.strokeStyle = argb(c, .42 * k); actx.lineWidth = 1;
        actx.beginPath();
        actx.moveTo(s.x - 9, s.y); actx.lineTo(s.x + 9, s.y);
        actx.moveTo(s.x, s.y - 9); actx.lineTo(s.x, s.y + 9);
        actx.stroke();
      }
    }
    sizeAdvanced(); refreshAdvancedColors(); seed(); draw();
    window.FluxRedrawAdv = draw;
    runAdvLoop(function (t) {
      var now = t || Date.now();
      if (!lastT) lastT = now;
      var dt = Math.min(.05, (now - lastT) / 1000);
      lastT = now;
      step(dt); draw();
    });
    window.addEventListener('resize', function () {
      sizeAdvanced(); refreshAdvancedColors(); seed(); if (REDUCED) draw();
    });
    window.addEventListener('storage', function () {
      refreshAdvancedColors(); if (REDUCED) draw();
    });
  }

  /* Topology — 26 low-speed router nodes, 2.5–3.5px dots with a 6px glow,
     1.1px proximity links (max alpha .42) and 160px pointer attraction. */
  function startTopology() {
    if (!actx) return;
    var nodes = [], mouse = { x: -9999, y: -9999, on: false };
    var COUNT = 26, LINK = 140, GRAB = 160;

    function seed() {
      nodes = [];
      for (var i = 0; i < COUNT; i++) {
        nodes.push({
          x: Math.random() * AW, y: Math.random() * AH,
          vx: (Math.random() - .5) * .28, vy: (Math.random() - .5) * .28,
          r: 2.5 + Math.random(), ci: i % 2
        });
      }
    }
    function step() {
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (mouse.on) {
          var dx = mouse.x - n.x, dy = mouse.y - n.y;
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d > 1 && d < GRAB) { n.vx += dx / d * .004; n.vy += dy / d * .004; }
        }
        var sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (sp > .38) { n.vx *= .38 / sp; n.vy *= .38 / sp; }
        n.x += n.vx; n.y += n.vy;
        if (n.x < 6 || n.x > AW - 6) { n.vx *= -1; n.x = Math.max(6, Math.min(AW - 6, n.x)); }
        if (n.y < 6 || n.y > AH - 6) { n.vy *= -1; n.y = Math.max(6, Math.min(AH - 6, n.y)); }
      }
    }
    function draw() {
      actx.clearRect(0, 0, AW, AH);
      var i, j, a, b, dx, dy, d, c;
      actx.lineWidth = 1.1;
      for (i = 0; i < nodes.length; i++) {
        for (j = i + 1; j < nodes.length; j++) {
          a = nodes[i]; b = nodes[j];
          dx = a.x - b.x; dy = a.y - b.y; d = Math.sqrt(dx * dx + dy * dy);
          if (d >= LINK) continue;
          c = a.ci === b.ci ? AColors[a.ci] : mixRGB(AColors[0], AColors[1]);
          actx.strokeStyle = argb(c, .42 * (1 - d / LINK));
          actx.beginPath(); actx.moveTo(a.x, a.y); actx.lineTo(b.x, b.y); actx.stroke();
        }
      }
      /* Pointer links — faint, only inside the 160px gravity radius. */
      if (mouse.on) {
        for (i = 0; i < nodes.length; i++) {
          a = nodes[i];
          dx = mouse.x - a.x; dy = mouse.y - a.y; d = Math.sqrt(dx * dx + dy * dy);
          if (d >= GRAB) continue;
          actx.strokeStyle = argb(AColors[1], .30 * (1 - d / GRAB));
          actx.beginPath(); actx.moveTo(mouse.x, mouse.y); actx.lineTo(a.x, a.y); actx.stroke();
        }
      }
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i]; c = AColors[a.ci];
        actx.fillStyle = argb(c, .92);
        actx.shadowBlur = 6; actx.shadowColor = argb(c, .55);
        actx.beginPath(); actx.arc(a.x, a.y, a.r, 0, Math.PI * 2); actx.fill();
        actx.shadowBlur = 0;
      }
    }

    sizeAdvanced(); refreshAdvancedColors(); seed();
    window.FluxRedrawAdv = draw;
    runAdvLoop(function () { step(); draw(); });
    window.addEventListener('resize', function () {
      sizeAdvanced(); seed(); if (REDUCED) draw();
    });
    window.addEventListener('pointermove', function (e) {
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true;
    });
    document.addEventListener('pointerleave', function () { mouse.on = false; });
  }

  function startAdvanced(effect) {
    /* aurora is deliberately script-free: a pure CSS layer. */
    if (!actx || effect === 'aurora') return;
    if (effect === 'fiber') startFiber();
    else if (effect === 'topology') startTopology();
    window.addEventListener('storage', function (e) {
      if (!e.key || e.key.indexOf('flux.') === 0) {
        refreshAdvancedColors();
        if (REDUCED && window.FluxRedrawAdv) window.FluxRedrawAdv();
      }
    });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', refreshAdvancedColors);
      else if (mq.addListener) mq.addListener(refreshAdvancedColors);
    }
  }

  /* Dispatch only after every engine's variables are initialised.  The
     master switch gates ALL effects, not just starlight. */
  if (FX_ON) {
    if (EFFECT === 'starlight') startStarlight();
    else startAdvanced(EFFECT);
  }
})();
