/* luci-theme-flux — modular System Load panel (4 swappable styles).
 * -------------------------------------------------------------------------
 * Renders CPU / Memory / Disk / Temperature inside a FIXED-SIZE container
 * (.flux-sysload-panel).  Geometry lives entirely in 06b-sysload.css; this
 * module only swaps inner markup and pushes live values.  Zero third-party
 * libraries — every gauge / sparkline is hand-built inline SVG/CSS.
 *
 * Styles: classic (4 horizontal rows + 16-segment capsule bars), rings, holo, mecha.
 * The style id comes from F.Settings.get().sysloadStyle; the whole panel
 * re-renders on `flux:sysloadstyle` / `flux:settingschange` — no page refresh.
 */
(function (F) {
  'use strict';

  var STYLES = ['classic', 'rings', 'holo', 'mecha'];
  var panel = null;
  var curStyle = null;
  var lastSig = '';
  var classicRefs = null;
  var classicBuilt = false;

  /* Fixed-length history for CPU / temp mini waves.  One genuine sample is
     pushed per dashboard tick; initial frames are seeded from the live value
     so the waveform is visible on the very first paint. */
  var N = 18;
  var hist = { cpu: [], mem: [], temp: [] };
  function seed(a, v) { while (a.length < N) a.push(v); }
  function push(a, v) { a.push(v); if (a.length > N) a.shift(); }
  function series(a, v) { seed(a, v); push(a, v); }

  function alertPct(v) { return v >= 85; }
  function alertTemp(v) { return v >= 80; }

  /* ---- inline SVG builders -------------------------------------------- */
  function ringSvg(pct, alt, hot) {
    var r = 10, circ = 2 * Math.PI * r;
    var off = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return '<svg class="flux-sl-ring' + (alt ? ' sl-alt' : '') + (hot ? ' sl-hot' : '') +
      '" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">' +
      '<circle class="sl-track" cx="14" cy="14" r="' + r + '" fill="none" stroke-width="3"/>' +
      '<circle class="sl-val" cx="14" cy="14" r="' + r + '" fill="none" stroke-width="3" ' +
      'stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" ' +
      'transform="rotate(-90 14 14)"/></svg>';
  }
  function thermoSvg(pct, hot) {
    var top = 22 - 16 * Math.max(0, Math.min(100, pct)) / 100;
    return '<svg class="flux-sl-thermo' + (hot ? ' sl-hot' : '') +
      '" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">' +
      '<line class="sl-tube" x1="14" y1="5" x2="14" y2="23" stroke-width="4"/>' +
      '<line class="sl-merc" x1="14" y1="' + top.toFixed(1) + '" x2="14" y2="23" stroke-width="3"/>' +
      '<circle cx="14" cy="23" r="3" fill="currentColor"/></svg>';
  }
  function pts(arr, w, h) {
    var lo = Math.min.apply(null, arr), hi = Math.max.apply(null, arr);
    if (hi - lo < 1) { lo = Math.max(0, lo - 1); hi = hi + 1; }
    var span = hi - lo, len = arr.length;
    return arr.map(function (v, i) {
      var x = (i / (len - 1)) * w;
      var y = h - ((v - lo) / span) * h;
      return x.toFixed(1) + ',' + Math.max(0, Math.min(h, y)).toFixed(1);
    }).join(' ');
  }
  function sparkSvg(arr) {
    var w = 56, h = 20, p = pts(arr, w, h);
    return '<svg class="flux-sl-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon class="sl-area" points="0,' + h + ' ' + p + ' ' + w + ',' + h + '"/>' +
      '<polyline class="sl-line" points="' + p + '"/></svg>';
  }
  function waveSvg(arr, hot) {
    var w = 56, h = 22, p = pts(arr, w, h - 3);
    return '<svg class="flux-sl-wave" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polyline class="sl-line"' + (hot ? ' style="stroke:var(--hw-alert)"' : '') +
      ' points="' + p + '" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  }

  /* ---- label bundle (translated through F._) -------------------------- */
  function L() {
    return {
      cpu: F._('CPU 负载'), mem: F._('内存'), disk: F._('磁盘'), temp: F._('温度'),
      cores: F._('核'), noSensor: F._('无传感器'), arch: F._('架构'),
      normal: F._('正常'), warm: F._('偏高'), hot: F._('高温'),
      smooth: F._('运行平稳'), loadHigh: F._('负载偏高')
    };
  }

  /* ---- data normaliser ------------------------------------------------- */
  function read(s) {
    var h = (s && s.hw) || {}, b = (s && s.board) || {};
    var memPct = h.memTotal ? Math.round(h.memUsed / h.memTotal * 100) : 0;
    var diskPct = h.diskTotal ? Math.round(h.diskUsed / h.diskTotal * 100) : 0;
    var cpu = Number(h.cpu) || 0;
    var tr = Number(h.temp), hasTemp = isFinite(tr) && tr > 0;
    var temp = hasTemp ? tr : 0;
    return {
      cpu: cpu, memPct: memPct, diskPct: diskPct,
      memUsed: h.memUsed || 0, memTotal: h.memTotal || 0,
      diskUsed: h.diskUsed || 0, diskTotal: h.diskTotal || 0,
      cores: b.cores || 2, arch: b.arch || 'x86_64',
      tempWarn: Number(h.tempWarn) || 70,
      hasTemp: hasTemp, temp: temp, tempPct: hasTemp ? Math.min(100, temp) : 0
    };
  }
  function pad(v) { return (v < 10 ? '0' : '') + Math.round(v); }

  /* Identical to the top KPI's fmtMB(): memUsed/memTotal arrive in MB, and
     numbers always keep a space before their unit (e.g. "836 MB / 7.6 GB"). */
  function fmtMB(mb) {
    if (!isFinite(mb) || mb <= 0) return '0 MB';
    return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB';
  }
  /* Board arch strings can carry long vendor/model prefixes ("ShenZhen MinWin
     T...").  Only surface a known short architecture token, otherwise omit it
     so the subtitle stays clean and the core count is never truncated. */
  function shortArch(arch) {
    var m = String(arch || '').match(
      /(x86_64|amd64|aarch64|arm64|armv[0-9]+|mips(?:el|le)?|riscv64|i386|i686)/i);
    if (!m) return '';
    var a = m[1].toLowerCase();
    return a === 'amd64' ? 'x86_64' : a;
  }

  /* ======================================================================
     CLASSIC (default) — 4 horizontal rows + soft inset track, 18 rounded
     capsules and a breathing tip light (方案三).  Pure inline SVG icons +
     CSS capsules (zero external images).  Built ONCE; every tick only flips
     `.active` / `.is-tip` on existing <i> nodes and writes text.
     ====================================================================== */
  var BAR_N = 18;
  /* 16px neutral hairline line icons; colour comes from --sl-icon. */
  var BAR_ICONS = {
    cpu: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="4" y="4" width="8" height="8" rx="1.5"/>' +
      '<path d="M6.5 1.5V4 M9.5 1.5V4 M6.5 12V14.5 M9.5 12V14.5 ' +
      'M1.5 6.5H4 M1.5 9.5H4 M12 6.5H14.5 M12 9.5H14.5"/></svg>',
    mem: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="1.5" y="4.5" width="13" height="7" rx="1"/>' +
      '<path d="M4 11.5V13.5 M6.5 11.5V13.5 M9.5 11.5V13.5 M12 11.5V13.5 M4.5 7H7 M9 7H11.5"/></svg>',
    disk: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="2" y="3" width="12" height="10" rx="1.6"/>' +
      '<circle cx="11" cy="10" r=".7" fill="currentColor" stroke="none"/>' +
      '<path d="M4.5 6H8"/></svg>',
    temp: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M6.5 9.5V3.5a1.5 1.5 0 0 1 3 0v6a3 3 0 1 1-3 0Z"/>' +
      '<path d="M8 6v4"/></svg>'
  };
  function buildClassic() {
    var wrap = document.createElement('div');
    wrap.className = 'flux-sl-bars-grid';
    var Lb = L();
    var defs = [
      ['cpu', Lb.cpu, 'cpu'],
      ['mem', Lb.mem, 'mem'],
      ['disk', Lb.disk, 'disk'],
      ['temp', Lb.temp, 'temp']
    ];
    classicRefs = {};
    defs.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'flux-sl-bar-row flux-sl-bar-' + r[0];
      var segs = '';
      for (var i = 0; i < BAR_N; i++) {
        /* Static left-to-right opacity ramp (0.72 -> 1.0); assigned once at
           build time, never touched on live ticks. */
        var op = (0.72 + 0.28 * i / (BAR_N - 1)).toFixed(3);
        segs += '<i class="flux-sl-seg load-seg" style="--seg-op:' + op + '"></i>';
      }
      row.innerHTML =
        '<div class="flux-sl-bar-left">' +
          '<span class="flux-sl-bar-ico" aria-hidden="true">' + BAR_ICONS[r[2]] + '</span>' +
          '<div class="flux-sl-bar-text">' +
            '<div class="flux-sl-bar-title"><span>' + r[1] + '</span></div>' +
            '<div class="flux-sl-bar-sub mono"></div>' +
          '</div>' +
        '</div>' +
        '<div class="load-bar-frame"><div class="flux-sl-segs load-bar-track" aria-hidden="true">' + segs + '</div></div>' +
        '<div class="flux-sl-bar-val mono"></div>';
      wrap.appendChild(row);
      classicRefs[r[0]] = {
        row: row,
        segs: Array.prototype.slice.call(row.querySelectorAll('.flux-sl-seg')),
        sub: row.querySelector('.flux-sl-bar-sub'),
        val: row.querySelector('.flux-sl-bar-val'),
        lit: -1,
        tip: -1
      };
    });
    return wrap;
  }
  function setBar(ref, pct, sub, val, level) {
    if (!ref) return;
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    var lit = p <= 0 ? 0 : Math.max(1, Math.round(p / 100 * BAR_N));
    /* Incremental: only the changed capsules and the tip light are touched. */
    if (ref.lit !== lit) {
      var from = ref.lit < 0 ? 0 : Math.min(ref.lit, lit);
      var to = ref.lit < 0 ? BAR_N : Math.max(ref.lit, lit);
      for (var i = from; i < to; i++) {
        var on = i < lit;
        if (ref.segs[i].classList.contains('active') !== on) {
          ref.segs[i].classList.toggle('active', on);
        }
      }
      ref.lit = lit;
    }
    var tip = lit - 1;
    if (ref.tip !== tip) {
      if (ref.tip >= 0 && ref.segs[ref.tip]) ref.segs[ref.tip].classList.remove('is-tip');
      if (tip >= 0 && ref.segs[tip]) ref.segs[tip].classList.add('is-tip');
      ref.tip = tip;
    }
    if (ref.sub.textContent !== sub) ref.sub.textContent = sub;
    if (ref.val.textContent !== val) ref.val.textContent = val;
    if (ref.row.dataset.level !== level) ref.row.dataset.level = level;
  }
  function updateClassic(d) {
    if (!classicRefs) return;
    var Lb = L();
    var sa = shortArch(d.arch);
    setBar(classicRefs.cpu, d.cpu,
      (sa ? sa + ' · ' : '') + d.cores + ' ' + Lb.cores,
      d.cpu.toFixed(1) + '%',
      alertPct(d.cpu) ? 'hot' : 'ok');
    setBar(classicRefs.mem, d.memPct,
      fmtMB(d.memUsed) + ' / ' + fmtMB(d.memTotal),
      d.memPct + '%',
      alertPct(d.memPct) ? 'hot' : 'ok');
    setBar(classicRefs.disk, d.diskPct,
      d.diskUsed.toFixed(1) + ' GB / ' + d.diskTotal.toFixed(1) + ' GB',
      d.diskPct + '%',
      alertPct(d.diskPct) ? 'hot' : 'ok');
    var t = classicRefs.temp;
    if (t) {
      /* Full scale is 100°C: 51°C lights ~half the bar, not ~73%.
         Thresholds are absolute: <70 theme accent, 70-84 amber, >=85 red. */
      var ratio = d.hasTemp ? Math.min(1, d.temp / 100) : 0;
      var level = !d.hasTemp ? 'off' : (d.temp >= 85 ? 'hot' : (d.temp >= 70 ? 'warm' : 'ok'));
      setBar(t, ratio * 100, '',
        d.hasTemp ? d.temp.toFixed(1) + ' °C' : Lb.noSensor, level);
    }
  }

  /* ======================================================================
     RINGS — 4 compact rounded rows
     ====================================================================== */
  function ringRow(name, sub, svg, spark) {
    return '<div class="flux-sl-rrow">' + svg +
      '<div class="flux-sl-rtext"><span class="flux-sl-rname">' + name + '</span>' +
      '<span class="flux-sl-rsub">' + sub + '</span></div>' + (spark || '') + '</div>';
  }
  function renderRings(d) {
    return '<div class="flux-sl-rings">' +
      ringRow('CPU LOAD', d.cpu.toFixed(1) + '% | ' + d.cores + ' Core',
        ringSvg(d.cpu, false, alertPct(d.cpu)), sparkSvg(hist.cpu)) +
      ringRow('MEMORY', fmtMB(d.memUsed) + ' / ' + fmtMB(d.memTotal),
        ringSvg(d.memPct, true, alertPct(d.memPct)), sparkSvg(hist.mem)) +
      ringRow('DISK STORAGE', d.diskUsed.toFixed(1) + ' GB / ' + d.diskTotal.toFixed(1) + ' GB',
        ringSvg(d.diskPct, false, alertPct(d.diskPct)), '') +
      ringRow('TEMP SENSOR', d.hasTemp ? d.temp.toFixed(1) + ' °C' : L().noSensor,
        thermoSvg(d.tempPct, d.hasTemp && alertTemp(d.temp)), '') +
      '</div>';
  }

  /* ======================================================================
     HOLO — frosted rows, big number + glowing bar / area wave
     ====================================================================== */
  function holoRow(k, v, aux, graphic, hot) {
    return '<div class="flux-sl-hrow"><div class="flux-sl-hleft">' +
      '<span class="flux-sl-hk">' + k + '</span>' +
      '<span class="flux-sl-hv' + (hot ? ' sl-hot' : '') + '">' + v + '</span></div>' +
      '<div class="flux-sl-hright"><span class="flux-sl-haux">' + aux + '</span>' + graphic + '</div></div>';
  }
  function renderHolo(d) {
    var bar = function (p) { return '<div class="flux-sl-hbar"><i style="width:' + p + '%"></i></div>'; };
    return '<div class="flux-sl-holo">' +
      holoRow('CPU LOAD', pad(d.cpu) + '%', d.cores + '-Core', waveSvg(hist.cpu, alertPct(d.cpu)), alertPct(d.cpu)) +
      holoRow('MEMORY', pad(d.memPct) + '%', fmtMB(d.memUsed) + ' / ' + fmtMB(d.memTotal), bar(d.memPct), alertPct(d.memPct)) +
      holoRow('DISK', pad(d.diskPct) + '%', d.diskUsed.toFixed(1) + ' GB / ' + d.diskTotal.toFixed(1) + ' GB', bar(d.diskPct), alertPct(d.diskPct)) +
      holoRow('TEMP', d.hasTemp ? d.temp.toFixed(1) + '°C' : L().noSensor,
        d.hasTemp ? d.tempPct + '% scale' : '--', waveSvg(hist.temp, d.hasTemp && alertTemp(d.temp)),
        d.hasTemp && alertTemp(d.temp)) +
      '</div>';
  }

  /* ======================================================================
     MECHA — 2x2 armoured bays with L-shaped corner brackets
     ====================================================================== */
  function bay(name, val, sub, body, cls, hot) {
    return '<div class="flux-sl-bay' + (cls ? ' ' + cls : '') + (hot ? ' sl-hot' : '') + '">' +
      '<div class="flux-sl-bay-head"><span class="flux-sl-bay-name">' + name + '</span>' +
      '<span class="flux-sl-bay-val' + (hot ? ' sl-hot' : '') + '">' + val + '</span></div>' + body +
      (sub ? '<span class="flux-sl-bay-sub">' + sub + '</span>' : '') + '</div>';
  }
  function renderMecha(d) {
    var n = Math.max(2, Math.min(16, d.cores)), coresHtml = '';
    for (var i = 0; i < n; i++) {
      var cv = Math.max(0, Math.min(100, d.cpu + (((i * 37) % 23) - 11)));
      coresHtml += '<div class="flux-sl-core"><i style="width:' + cv.toFixed(1) + '%"></i></div>';
    }
    var leds = '', seg = 12, lit = Math.round(d.memPct / 100 * seg);
    for (var j = 0; j < seg; j++) leds += '<i class="' + (j < lit ? 'on' : '') + '"></i>';
    return '<div class="flux-sl-mecha">' +
      bay('CPU', d.cpu.toFixed(1) + '%', d.cores + '-Core / ' + d.arch,
        '<div class="flux-sl-cores">' + coresHtml + '</div>', '', alertPct(d.cpu)) +
      bay('MEMORY', d.memPct + '%', fmtMB(d.memUsed) + ' / ' + fmtMB(d.memTotal),
        '<div class="flux-sl-leds">' + leds + '</div>', 'sl-alt', alertPct(d.memPct)) +
      bay('STORAGE', d.diskPct + '%', d.diskUsed.toFixed(1) + ' GB / ' + d.diskTotal.toFixed(1) + ' GB',
        '<div class="flux-sl-bracket"><i><b style="width:' + d.diskPct + '%"></b></i></div>', 'sl-alt', alertPct(d.diskPct)) +
      bay('TEMP', d.hasTemp ? d.temp.toFixed(1) + '°' : L().noSensor,
        d.hasTemp ? '0–100° scale' : '--',
        '<div class="flux-sl-energy"><i style="width:' + d.tempPct + '%"></i></div>', '', d.hasTemp && alertTemp(d.temp)) +
      '</div>';
  }

  var renderers = { rings: renderRings, holo: renderHolo, mecha: renderMecha };

  /* ---- public module --------------------------------------------------- */
  F.SysLoad = {
    STYLES: STYLES,

    create: function () {
      panel = document.createElement('div');
      panel.className = 'flux-sysload-panel';
      panel.setAttribute('data-style', curStyle || 'classic');
      return panel;
    },

    style: function () { return curStyle || 'classic'; },

    setStyle: function (id) {
      if (STYLES.indexOf(id) < 0) id = 'classic';
      if (id === curStyle) return;
      curStyle = id;
      if (!panel) return;
      panel.setAttribute('data-style', id);
      classicRefs = null; classicBuilt = false; lastSig = '';
      var s = (F.snapshot && F.snapshot()) || { hw: {}, board: {} };
      F.SysLoad.update(s);
    },

    update: function (s) {
      if (!panel) return;
      var d = read(s);
      series(hist.cpu, d.cpu); series(hist.mem, d.memPct); series(hist.temp, d.temp);
      var style = curStyle || 'classic';

      if (style === 'classic') {
        if (!classicBuilt || !classicRefs || !panel.querySelector('.flux-sl-bars-grid')) {
          panel.innerHTML = ''; panel.appendChild(buildClassic()); classicBuilt = true;
        }
        updateClassic(d);
        return;
      }
      var sig = [style, d.cpu.toFixed(1), d.memPct, d.diskPct,
        d.hasTemp ? d.temp.toFixed(1) : 'x', d.cores, d.memUsed, d.memTotal,
        d.diskUsed, d.diskTotal].join('|');
      if (sig === lastSig) return;
      lastSig = sig;
      panel.innerHTML = renderers[style](d);
    }
  };

  /* Persisted style discovery + live switch wiring. */
  function sync() {
    var g = F.Settings && F.Settings.get && F.Settings.get();
    var v = g && g.sysloadStyle;
    var next = STYLES.indexOf(v) >= 0 ? v : 'classic';
    if (next !== curStyle) {
      curStyle = next;
      lastSig = '';
      if (panel) { panel.setAttribute('data-style', next); F.SysLoad.update((F.snapshot && F.snapshot()) || { hw: {}, board: {} }); }
    }
  }
  document.addEventListener('flux:settingschange', sync);
  document.addEventListener('flux:sysloadstyle', function (e) {
    F.SysLoad.setStyle(e && e.detail ? e.detail.style : 'classic');
  });
  sync();
})(window.Flux);
