/* luci-theme-flux — Client link-quality column
   ------------------------------------------------------------
   Reads only fields already present in the live snapshot (signal, linkRate,
   portSpeed, band, port, online).  No extra polling, no dependencies.
   Wireless: signal -40dBm ≈ 100 / -80dBm ≈ 40 (linear, 65% weight) blended
   with negotiated rate (35%), 2.4GHz capped at 85.  Wired: 95–100, deducted
   in proportion when the negotiated speed drops below its recorded baseline.
   Offline devices are not scored ("—").  Wireless / external-AP devices with
   neither RSSI nor a negotiated rate stay neutral: no numeric score, just the
   "AP 接入" capsule ("外部 AP · 无射频数据"), so they never read as a
   low-quality warning.
 */
(function (F) {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
  function isWireless(c) {
    if (typeof F.isWirelessClient === 'function') return F.isWirelessClient(c);
    const iface = String((c && c.iface) || '').toLowerCase();
    if (/^wlan/.test(iface)) return true;
    if (/iphone|phone|watch|android|手机|手环/i.test(String((c && c.name) || ''))) return true;
    if (/^(br-lan|br[0-9]|eth[0-9]|lan[0-9])/.test(iface)) return false;
    return c.wireless === true;
  }
  function is24(c) { return /2\.4|2g4/i.test(String((c && c.band) || '')); }
  function rateScore(mb) {
    if (mb >= 1000) return 100;
    if (mb >= 600) return 92;
    if (mb >= 300) return 82;
    if (mb >= 150) return 72;
    if (mb >= 72) return 60;
    return mb > 0 ? 50 : 55;
  }
  function gradeOf(n) {
    if (n == null) return null;
    if (n >= 85) return { key: 'great', label: F._('优秀') };
    if (n >= 70) return { key: 'good',  label: F._('良好') };
    if (n >= 50) return { key: 'fair',  label: F._('一般') };
    return { key: 'poor', label: F._('较差') };
  }
  function apNeutral() {
    return {
      score: null, state: 'ap',
      grade: { key: 'ap', label: F._('AP 接入') },
      reason: F._('外部 AP · 无射频数据')
    };
  }
  function offlineResult() {
    return { score: null, state: 'offline', grade: null, reason: null };
  }

  function score(c, s) {
    if (!c || !c.online) return offlineResult();
    const wireless = isWireless(c);
    const link = Math.round(num(c.linkRate));
    const portSpeed = Math.round(num(c.portSpeed));
    let value, reason, tone;

    if (wireless) {
      const sig = Math.round(num(c.signal));
      const hasSig = sig < -20 && sig >= -120;
      /* No local iwinfo radio data (external AP): stay neutral, never 55/Fair. */
      if (!hasSig && link <= 0) return apNeutral();
      /* Linear signal mapping: -40 -> 100, -80 -> 40 (1.5 points per dBm). */
      const sigScore = hasSig ? clamp(100 - (-40 - sig) * 1.5, 0, 100) : null;
      const rs = rateScore(link);
      value = sigScore == null ? rs : Math.round(sigScore * .65 + rs * .35);
      if (is24(c)) value = Math.min(value, 85);
      reason = (hasSig ? sig + ' dBm' : F._('信号未知'))
        + ' · ' + (link > 0 ? String(link) + 'M' : F._('未知速率'));
      tone = sigScore == null ? 'good' : null;
    } else {
      const cur = portSpeed > 0 ? portSpeed : link;
      const base = (F.HealthAlerts && F.HealthAlerts.portBaseFor)
        ? Number(F.HealthAlerts.portBaseFor(s || F.snapshot(), c.port)) || 0 : 0;
      const top = Math.max(base, cur, 1000);
      value = 98;
      if (base > 0 && cur > 0 && cur < base) {
        value = clamp(Math.round(98 - (1 - cur / base) * 38), 55, 98);
        reason = F.fmt(F._('网口降为 %sM'), String(cur));
      } else {
        const shown = cur > 0 ? cur : top;
        reason = F.fmt(F._('有线 %sM'), String(top >= 2500 ? 2500 : shown));
      }
      tone = 'great';
    }
    value = clamp(Math.round(value), 0, 100);
    return { score: value, state: 'scored', grade: gradeOf(value), reason: reason, tone: tone };
  }

  function cell(c, s) {
    const el = F.el('div', 'fl-td fl-lq-cell');
    const r = score(c, s);
    if (r.state === 'offline') {
      el.classList.add('is-offline');
      el.appendChild(F.el('span', 'fl-lq-none', '—'));
      el.title = F._('离线设备不评分');
      return el;
    }
    el.classList.add('is-' + r.grade.key);
    const top = F.el('div', 'fl-lq-top');
    top.appendChild(F.el('span', 'fl-lq-mob-label', F._('链路质量')));
    /* External AP without radio telemetry has no score: omit the "--"
       placeholder entirely so only the neutral "AP 接入" capsule renders,
       flush-left with the second-line reason (desktop and mobile cards). */
    if (r.score != null) {
      top.appendChild(F.el('strong', 'fl-lq-score mono', String(r.score)));
    }
    top.appendChild(F.el('span', 'fl-lq-grade', r.grade.label));
    const why = F.el('div', 'fl-lq-why', r.reason);
    why.title = r.reason;
    F.add(el, [top, why]);
    return el;
  }

  F.LinkQuality = { score: score, gradeOf: gradeOf, cell: cell };
  /* Backward-compatible alias for any existing caller. */
  F.ClientExperience = F.LinkQuality;
})(window.Flux);

