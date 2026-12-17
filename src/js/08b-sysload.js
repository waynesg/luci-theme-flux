/* luci-theme-flux — modular System Load panel (4 swappable styles).
 * -------------------------------------------------------------------------
 * Renders CPU / Memory / Disk / Temperature inside a FIXED-SIZE container
 * (.flux-sysload-panel).  Geometry lives entirely in 06b-sysload.css; this
 * module only swaps inner markup and pushes live values.  Zero third-party
 * libraries — every gauge / sparkline is hand-built inline SVG/CSS.
 *
 * Styles: classic (original 4 bars), rings, holo, mecha (2x2 bays).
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
      cores: F._('核'), noSensor: F._('无传感器'), arch: F._('架构')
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
      hasTemp: hasTemp, temp: temp, tempPct: hasTemp ? Math.min(100, temp) : 0
    };
  }
  function pad(v) { return (v < 10 ? '0' : '') + Math.round(v); }

  /* ======================================================================
     CLASSIC — original DOM structure (.fl-loads / .fl-load-row), untouched
     ====================================================================== */
  function buildClassic() {
    var wrap = document.createElement('div');
    wrap.className = 'fl-loads';
    [['cpu', 'cpu', F._('CPU 负载')], ['mem', 'memory', F._('内存')],
     ['disk', 'disk', F._('磁盘')], ['temp', 'temp', F._('温度')]].forEach(function (r) {
      var row = document.createElement('div'); row.className = 'fl-load-row';
      var left = document.createElement('div'); left.className = 'fl-load-left';
      var title = document.createElement('div'); title.className = 'fl-load-title';
      title.appendChild(F.icon(r[1], 'fl-ico-sm'));
      title.appendChild((function () { var s = document.createElement('strong'); s.textContent = r[2]; return s; })());
      var sub = document.createElement('span'); sub.className = 'fl-load-sub';
      left.appendChild(title); left.appendChild(sub);
      var right = document.createElement('div'); right.className = 'fl-load-right';
      var bar = document.createElement('div'); bar.className = 'fl-bar';
      var fill = document.createElement('i'); fill.className = 'fl-bar-fill'; bar.appendChild(fill);
      var val = document.createElement('span'); val.className = 'fl-load-val mono';
      right.appendChild(bar); right.appendChild(val);
      row.appendChild(left); row.appendChild(right); wrap.appendChild(row);
      (classicRefs = classicRefs || {})[r[0]] = { fill: fill, val: val, sub: sub };
    });
    return wrap;
  }
  function updateClassic(d) {
    if (!classicRefs) return;
    var set = function (k, pct, val, sub, alert) {
      var o = classicRefs[k]; if (!o) return;
      o.fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      o.val.textContent = val;
      if (alert) o.val.setAttribute('data-alert', 'true'); else o.val.removeAttribute('data-alert');
      if (sub != null) o.sub.textContent = sub;
    };
    set('cpu', d.cpu, d.cpu.toFixed(1) + '%', d.arch + ', ' + d.cores + ' ' + L().cores, alertPct(d.cpu));
    set('mem', d.memPct, d.memPct + '%', d.memUsed + 'MB / ' + d.memTotal + 'MB', alertPct(d.memPct));
    set('disk', d.diskPct, d.diskPct + '%', d.diskUsed + 'GB / ' + d.diskTotal + 'GB', alertPct(d.diskPct));
    set('temp', d.tempPct, d.hasTemp ? d.temp.toFixed(1) + ' °C' : L().noSensor, null, d.hasTemp && alertTemp(d.temp));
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
      ringRow('MEMORY', d.memUsed + 'MB / ' + d.memTotal + 'MB',
        ringSvg(d.memPct, true, alertPct(d.memPct)), sparkSvg(hist.mem)) +
      ringRow('DISK STORAGE', d.diskUsed + 'GB / ' + d.diskTotal + 'GB',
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
      holoRow('MEMORY', pad(d.memPct) + '%', d.memUsed + 'MB / ' + d.memTotal + 'MB', bar(d.memPct), alertPct(d.memPct)) +
      holoRow('DISK', pad(d.diskPct) + '%', d.diskUsed + 'GB / ' + d.diskTotal + 'GB', bar(d.diskPct), alertPct(d.diskPct)) +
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
      bay('MEMORY', d.memPct + '%', d.memUsed + 'MB / ' + d.memTotal + 'MB',
        '<div class="flux-sl-leds">' + leds + '</div>', 'sl-alt', alertPct(d.memPct)) +
      bay('STORAGE', d.diskPct + '%', d.diskUsed + 'GB / ' + d.diskTotal + 'GB',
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
      lastSig = '';
      var s = (F.snapshot && F.snapshot()) || { hw: {}, board: {} };
      F.SysLoad.update(s);
    },

    update: function (s) {
      if (!panel) return;
      var d = read(s);
      series(hist.cpu, d.cpu); series(hist.mem, d.memPct); series(hist.temp, d.temp);
      var style = curStyle || 'classic';

      if (style === 'classic') {
        if (!classicRefs) { panel.innerHTML = ''; panel.appendChild(buildClassic()); }
        else if (!panel.querySelector('.fl-loads')) { panel.innerHTML = ''; panel.appendChild(buildClassic()); }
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
