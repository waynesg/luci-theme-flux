/* luci-theme-flux — modular System Load panel (fixed classic renderer).
 * -------------------------------------------------------------------------
 * Renders CPU / Memory / Disk / Temperature inside a FIXED-SIZE container
 * (.flux-sysload-panel).  Geometry lives entirely in 06b-sysload.css; this
 * module builds the 4 segmented capsule rows ONCE and pushes live values by
 * flipping `.active` / `.is-tip` on existing nodes.  Zero third-party
 * libraries — every icon is hand-built inline SVG/CSS.
 */
(function (F) {
  'use strict';

  var panel = null;
  var classicRefs = null;

  function alertPct(v) { return v >= 85; }

  /* ---- label bundle (translated through F._) -------------------------- */
  function L() {
    return {
      cpu: F._('CPU 负载'), mem: F._('内存'), disk: F._('磁盘'), temp: F._('温度'),
      cores: F._('核'), noSensor: F._('无传感器'),
      tempOpt: F._('散热良好'), tempNorm: F._('温度正常'),
      tempWarm: F._('温度偏高'), tempHot: F._('注意散热')
    };
  }

  /* Single source of truth for the temperature row: one band drives BOTH the
     subtitle wording and the fixed bar colour (CSS [data-level]), so they can
     never drift apart.  Absolute °C, inclusive upper bounds:
     <45 opt, 45-65 norm, 65-75 warm, >75 hot. */
  function tempBand(t) {
    if (t < 45) return 'opt';
    if (t <= 65) return 'norm';
    if (t <= 75) return 'warm';
    return 'hot';
  }
  var TEMP_LABEL = {
    opt: 'tempOpt', norm: 'tempNorm', warm: 'tempWarm', hot: 'tempHot'
  };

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
      cores: F.cpuCores(s), arch: b.arch || 'x86_64',
      hasTemp: hasTemp, temp: temp
    };
  }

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
     CLASSIC — 4 horizontal rows + soft inset track, 18 rounded capsules
     and a breathing tip light.  Pure inline SVG icons + CSS capsules.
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
         tempBand() drives both the 4-band subtitle and [data-level]:
         <=75°C the bar follows the theme's secondary colour, >75°C it and
         the value/subtitle switch to alert red (see 06b-sysload.css). */
      var ratio = d.hasTemp ? Math.min(1, d.temp / 100) : 0;
      var level = !d.hasTemp ? 'off' : tempBand(d.temp);
      setBar(t, ratio * 100, d.hasTemp ? Lb[TEMP_LABEL[level]] : '',
        d.hasTemp ? d.temp.toFixed(1) + ' °C' : Lb.noSensor, level);
    }
  }

  /* ---- public module --------------------------------------------------- */
  F.SysLoad = {
    create: function () {
      panel = document.createElement('div');
      panel.className = 'flux-sysload-panel';
      return panel;
    },

    update: function (s) {
      if (!panel) return;
      var d = read(s);
      if (!classicRefs || !panel.querySelector('.flux-sl-bars-grid')) {
        panel.innerHTML = '';
        panel.appendChild(buildClassic());
      }
      updateClassic(d);
    }
  };
})(window.Flux);
