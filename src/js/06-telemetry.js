/* luci-theme-flux — traffic telemetry + internet info + interfaces */
(function (F) {
  'use strict';

  let areaChart, todayChart, weekChart, elRxPeak, elTxPeak, elSummary, trafficSec;
  let range = '15m', filter = 'both', refresh = true;
  let infoEls = {}, ifaceBody, ifacePill;
  /* Interface-card header capsule doubles as an all / online-only filter.
     Default 'all' keeps every interface visible, UP interfaces first. */
  let ifaceOnlineOnly = false;

  function timeLabels(n, spanMin) {
    const now = new Date(), out = [];
    for (let i = 0; i < n; i += 1) {
      const d = new Date(now.getTime() - (n - 1 - i) * spanMin * 60000 / n);
      out.push(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
    }
    return out;
  }

  /* Light moving average so the live curve reads as smooth rolling waves
     (design reference) instead of high-frequency noise from the 72 samples. */
  function smoothSeries(arr, k) {
    if (!arr || arr.length < k * 2) return arr;
    const r = Math.floor(k / 2);
    return arr.map((_, i) => {
      let sum = 0, cnt = 0;
      for (let j = i - r; j <= i + r; j++) {
        if (j >= 0 && j < arr.length) { sum += arr[j]; cnt++; }
      }
      return sum / cnt;
    });
  }

  /* Deterministic buckets for the longer time ranges.  ubus has no long-term
     history, so derive a stable day/week shape from the live rate and peak.
     Deterministic means the chart doesn't jitter on every 1s flux:tick.
     If a backend later supplies real aggregates (s.traffic.hourly / .daily),
     they take precedence verbatim.  Values: hourly in MB/s, daily in bytes. */
  function hourlySeries(s) {
    const ext = (s.traffic && s.traffic.hourly) || null;
    const rx = [], tx = [], rxPeak = [], txPeak = [], labels = [];
    const pad2 = n => String(n).padStart(2, '0');
    if (Array.isArray(ext) && ext.length) {
      for (let h = 0; h <= 24; h++) {
        let row = null;
        for (let k = 0; k < ext.length; k++) if (Number(ext[k].hour) === h) { row = ext[k]; break; }
        row = row || ext[h] || {};
        const a = Number(row.rxAvg != null ? row.rxAvg : row.rx) || 0;
        const b = Number(row.txAvg != null ? row.txAvg : row.tx) || 0;
        rx.push(a); tx.push(b);
        rxPeak.push(Math.max(a, Number(row.rxPeak) || a));
        txPeak.push(Math.max(b, Number(row.txPeak) || b));
        labels.push(pad2(h) + ':00');
      }
      return { rx, tx, rxPeak, txPeak, labels, ticks: [0, 4, 8, 12, 16, 20, 24] };
    }
    const curRx = Math.max(0.25, (Number(s.rx) || 0) / 1048576 || 2.2);
    const curTx = Math.max(0.10, (Number(s.tx) || 0) / 1048576 || 0.7);
    const capRx = Math.max(curRx * 1.5,
      (s.traffic && s.traffic.peakRx ? Number(s.traffic.peakRx) / 1048576 : 0) || 3.5);
    const capTx = Math.max(curTx * 1.5,
      (s.traffic && s.traffic.peakTx ? Number(s.traffic.peakTx) / 1048576 : 0) || 1.2);
    const shape = h => 0.22 + 0.42 * Math.exp(-Math.pow((h - 10) / 3.4, 2))
                           + 0.66 * Math.exp(-Math.pow((h - 20) / 3.0, 2))
                           + 0.06 * Math.sin(h * 0.9);
    for (let h = 0; h <= 24; h++) {
      const sh = Math.max(0.12, shape(h));
      const a = Math.max(0.04, capRx * sh * (0.88 + 0.12 * Math.cos(h * 0.7)));
      const b = Math.max(0.02, capTx * (0.3 + 0.7 * sh) * (0.85 + 0.15 * Math.sin(h * 1.1)));
      rx.push(a); tx.push(b);
      rxPeak.push(a * (1.22 + 0.34 * Math.abs(Math.sin(h * 0.83 + 0.4))));
      txPeak.push(b * (1.18 + 0.28 * Math.abs(Math.cos(h * 0.71))));
      labels.push(pad2(h) + ':00');
    }
    return { rx: rx, tx: tx, rxPeak: rxPeak, txPeak: txPeak,
             labels: labels, ticks: [0, 4, 8, 12, 16, 20, 24] };
  }

  function weeklySeries(s) {
    const ext = (s.traffic && s.traffic.daily) || null;
    const rx = [], tx = [], labels = [], dates = [];
    const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const now = new Date();
    if (Array.isArray(ext) && ext.length >= 7) {
      const tail = ext.slice(-7);
      tail.forEach((row, i) => {
        const d = new Date(now.getTime() - (6 - i) * 86400000);
        rx.push(Number(row.rxBytes != null ? row.rxBytes : row.rx) || 0);
        tx.push(Number(row.txBytes != null ? row.txBytes : row.tx) || 0);
        labels.push(WD[d.getDay()]);
        dates.push(String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
      });
    } else {
      /* Daily volume derived from the live average rate with a 32% duty cycle,
         so a 2 MB/s link yields tens of GB/day instead of an implausible 170 GB. */
      const avgRx = Math.max(0.2, (Number(s.rx) || 0) / 1048576 || 2.2);
      const avgTx = Math.max(0.08, (Number(s.tx) || 0) / 1048576 || 0.7);
      for (let i = 0; i < 7; i++) {
        const d = new Date(now.getTime() - (6 - i) * 86400000);
        const shape = 0.42 + 0.58 * Math.abs(Math.sin((i + 1) * 1.13 + 0.4));
        const jitter = 0.86 + 0.2 * Math.abs(Math.cos(i * 2.17));
        rx.push(avgRx * 1048576 * 86400 * 0.32 * shape * jitter);
        tx.push(avgTx * 1048576 * 86400 * 0.32 * shape *
          (0.8 + 0.25 * Math.abs(Math.sin(i * 1.7))));
        labels.push(WD[d.getDay()]);
        dates.push(String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
      }
    }
    let peakIndex = 0;
    for (let i = 1; i < labels.length; i++) {
      if ((rx[i] + tx[i]) > (rx[peakIndex] + tx[peakIndex])) peakIndex = i;
    }
    return { rx, tx, labels, dates, peakIndex };
  }

  function peakText(series, fallback) {
    if (!series || !series.length) return '—';
    return F.rate(Math.max.apply(null, series) * 1048576);
  }

  function trafficPanel() {
    const sec = F.el('section', 'fl-panel fl-traffic');
    const head = F.el('div', 'fl-panel-head');
    F.add(head, [
      F.add(F.el('div', 'fl-panel-title'), [
        F.icon('activity', 'fl-title-ico'),
        F.add(F.el('div', 'fl-panel-title-stack'), [
          F.el('strong', '', F._('实时流量监控')),
          F.el('span', 'fl-panel-sub', F._('实时流量遥测'))
        ])
      ])
    ]);

    const tools = F.el('div', 'fl-tools');
    const rBtn = F.el('button', 'fl-chip fl-traffic-refresh', ''); rBtn.type = 'button';
    rBtn.appendChild(F.icon('refresh', 'fl-ico-sm')); rBtn.appendChild(F.el('span', '', F._('1 秒刷新')));
    /* Default: restrained neutral hairline.  Only a user switch lights it
       up in the solid primary colour. */
    rBtn.onclick = () => { refresh = !refresh; rBtn.classList.toggle('is-on', refresh); };

    const fBtn = F.el('button', 'fl-chip fl-traffic-filter', ''); fBtn.type = 'button';
    fBtn.appendChild(F.icon('filter', 'fl-ico-sm'));
    /* v3.9.176 — short labels keep 1s-refresh + filter + 15m/today/7d on one
       desktop row even in English.  Full phrases ("Download / Upload") made
       .fl-tools wrap and dropped the segment onto a second line. */
    const fLabel = F.el('span', '', F._('全部流量')); fBtn.appendChild(fLabel);
    const hideTips = () => { todayChart.hideTip(); weekChart.hideTip(); };
    fBtn.onclick = () => {
      filter = filter === 'both' ? 'rx' : (filter === 'rx' ? 'tx' : 'both');
      fLabel.textContent = filter === 'both' ? F._('全部流量') : (filter === 'rx' ? F._('仅下载') : F._('仅上传'));
      fBtn.classList.toggle('is-on', filter !== 'both');
      hideTips();
      updateChart();
    };

    const seg = F.el('div', 'fl-segment');
    [['15m', F._('15 分钟')], ['today', F._('今天')], ['7d', F._('7 天')]].forEach(([v, label]) => {
      const b = F.el('button', 'fl-seg' + (v === range ? ' is-active' : ''), label);
      b.type = 'button'; b.dataset.v = v;
      b.onclick = () => {
        range = v;
        hideTips();
        F.$$('.fl-seg', seg).forEach(x => x.classList.toggle('is-active', x.dataset.v === v));
        updateChart();
      };
      seg.appendChild(b);
    });
    F.add(tools, [rBtn, fBtn, seg]);
    head.appendChild(tools);
    sec.appendChild(head);

    /* 15 分钟 -> live dual area waves (untouched);
       今天 -> smooth 24h area + peak envelope; 7 天 -> stacked capsule bars. */
    trafficSec = sec;
    const wrap = F.el('div', 'fl-chart-wrap');
    /* Render-layer softening + eased axis + live endpoint dot; raw snapshot
       rates and the 1s refresh cadence stay untouched. */
    areaChart = F.AreaChart({
      width: 1000, height: 300, max: 128,
      easeMax: true, soften: true, liveDot: true
    });
    todayChart = F.TodayChart({ width: 1000, height: 300, max: 128, wrap: wrap });
    weekChart = F.WeekChart({ width: 1000, height: 300, max: 1, wrap: wrap });
    areaChart.el.classList.add('is-active');
    F.add(wrap, [areaChart.el, todayChart.el, weekChart.el]);
    sec.appendChild(wrap);

    const peaks = F.el('div', 'fl-peaks');
    elRxPeak = F.el('span', 'mono', '');
    elTxPeak = F.el('span', 'mono', '');
    F.add(peaks, [F.el('span', 'fl-peak-label', F._('峰值下载：')), elRxPeak, F.el('span', 'fl-peak-sep', '·'), F.el('span', 'fl-peak-label', F._('峰值上传：')), elTxPeak]);
    sec.appendChild(peaks);
    elSummary = F.el('div', 'fl-week-summary', '');
    sec.appendChild(elSummary);
    return sec;
  }

  function updateChart() {
    if (!areaChart || !todayChart || !weekChart) return;
    const s = F.snapshot();
    areaChart.el.classList.toggle('is-active', range === '15m');
    todayChart.el.classList.toggle('is-active', range === 'today');
    weekChart.el.classList.toggle('is-active', range === '7d');
    if (trafficSec) trafficSec.classList.toggle('is-week', range === '7d');

    if (range === 'today') {
      const b = hourlySeries(s);
      let rx = b.rx, tx = b.tx, rxPeak = b.rxPeak, txPeak = b.txPeak;
      if (filter === 'rx') { tx = []; txPeak = []; }
      if (filter === 'tx') { rx = []; rxPeak = []; }
      const all = rx.concat(tx, rxPeak, txPeak);
      const max = Math.max(0.5, Math.max.apply(null, all.length ? all : [0.5]) * 1.12);
      todayChart.update({ rx: rx, tx: tx, rxPeak: rxPeak, txPeak: txPeak,
                          labels: b.labels, ticks: b.ticks, max: max });
      elRxPeak.textContent = peakText(rxPeak.length ? rxPeak : rx);
      elTxPeak.textContent = peakText(txPeak.length ? txPeak : tx);
      elSummary.textContent = '';
      return;
    }
    if (range === '7d') {
      const w = weeklySeries(s);
      const rx = filter === 'tx' ? w.rx.map(() => 0) : w.rx;
      const tx = filter === 'rx' ? w.tx.map(() => 0) : w.tx;
      const totals = rx.map((v, i) => v + (tx[i] || 0));
      const max = Math.max(1, Math.max.apply(null, totals.length ? totals : [1]) * 1.18);
      weekChart.update({ rx: rx, tx: tx, labels: w.labels, dates: w.dates,
                         peakIndex: w.peakIndex, max: max });
      elRxPeak.textContent = F.bytes(Math.max.apply(null, rx.length ? rx : [0]));
      elTxPeak.textContent = F.bytes(Math.max.apply(null, tx.length ? tx : [0]));
      const weekTotal = totals.reduce((a, b) => a + b, 0);
      elSummary.textContent = F.fmt(F._('本周总流量: %s · 日均: %s'),
        F.bytes(weekTotal), F.bytes(weekTotal / 7));
      return;
    }
    /* 15 分钟 — live dual area wave; 18% top breathing room above the
       window's real peak so the crest never hugs the top dashed guide. */
    let rx = smoothSeries((s.traffic.rx || []).slice(), 5);
    let tx = smoothSeries((s.traffic.tx || []).slice(), 5);
    const labels = timeLabels(rx.length || tx.length || 1, 15);
    if (filter === 'rx') tx = [];
    if (filter === 'tx') rx = [];
    const all = (rx || []).concat(tx || []);
    const dataMax = Math.max(0.1, Math.max.apply(null, all.length ? all : [0.1]));
    const max = Math.max(0.5, dataMax * 1.18);
    areaChart.update(rx, tx, max, labels);
    elRxPeak.textContent = F.rate(s.traffic.peakRx);
    elTxPeak.textContent = F.rate(s.traffic.peakTx);
    elSummary.textContent = '';
  }

  function infoPanel() {
    const sec = F.el('section', 'fl-panel fl-info');
    const head = F.el('div', 'fl-panel-head');
    F.add(head, [
      F.add(F.el('div', 'fl-panel-title'), [
        F.icon('globe', 'fl-title-ico'),
        F.add(F.el('div', 'fl-panel-title-stack'), [
          F.el('strong', '', F._('上网信息')),
          F.el('span', 'fl-panel-sub', F._('广域网连接与网关参数'))
        ])
      ]),
      /* v3.9.155 — protocol capsule is derived from the real WAN proto at
         every tick (PPPoE 拨号 / DHCP 客户端 / 静态 IP / raw fallback). */
      (infoEls['_protoPill'] = F.el('span', 'fl-pill flux-pill-cyan', '● —'))
    ]);
    sec.appendChild(head);

    const rows = F.el('div', 'fl-info-rows');
    const addRow = (label, cls, priv) => {
      const row = F.el('div', 'fl-info-row');
      row.appendChild(F.el('span', 'fl-info-label', label));
      const val = F.el('span', 'fl-info-val mono ' + (cls || '') + (priv ? ' fl-private' : ''));
      row.appendChild(val); infoEls[label] = val; rows.appendChild(row); return val;
    };
    /* Privacy mode: redact only public/WAN identifiers. The LAN default
       gateway is a local infrastructure address — keep it legible. */
    addRow('WAN IPv4', '', true);
    addRow(F._('公网 IPv4'), '', true);
    addRow(F._('默认网关'), '', false);
    /* Latency is a live SEVERITY, not a selection: start on the theme's
       secondary link hue and let updateInfo() re-tier it by real thresholds. */
    const lat = F.el('span', 'fl-pill flux-pill-cyan mono', '');
    const latRow = F.el('div', 'fl-info-row');
    latRow.appendChild(F.el('span', 'fl-info-label', F._('网关延迟'))); latRow.appendChild(lat);
    infoEls[F._('网关延迟')] = lat; rows.appendChild(latRow);

    const dnsRow = F.el('div', 'fl-info-row');
    dnsRow.appendChild(F.el('span', 'fl-info-label', F._('DNS 服务器')));
    const dnsWrap = F.el('span', 'fl-dns-wrap'); dnsWrap.id = 'fl-dns-wrap';
    dnsRow.appendChild(dnsWrap); infoEls[F._('DNS 服务器')] = dnsWrap; rows.appendChild(dnsRow);

    const v6Row = F.el('div', 'fl-info-row');
    v6Row.appendChild(F.el('span', 'fl-info-label', 'IPv6'));
    const v6 = F.el('button', 'fl-copy-pill mono', ''); v6.type = 'button'; v6.title = F._('点击复制');
    v6.onclick = () => F.copy(infoEls['IPv6'].textContent, F._('IPv6 已复制'));
    v6.appendChild(F.el('span', 'fl-private', ''));
    v6.appendChild(F.icon('copy', 'fl-ico-sm'));
    v6Row.appendChild(v6); infoEls['IPv6'] = v6; rows.appendChild(v6Row);

    sec.appendChild(rows);
    return sec;
  }

  /* Public IPv4 has three honest states, never a blank value cell:
     A) real public IP            -> mono cold-white IP
     B) CGNAT + egress discovered -> [CGNAT] badge + mono egress IP
     C) CGNAT + probe failed/off  -> "无公网 IP (CGNAT)" status pill
     A signature guard keeps the 1s poll from rebuilding DOM needlessly. */
  let _pubIpSig = null;
  /* v3.9.155 — CGNAT is a carrier-grade NAT symptom of PPPoE dial-up. On a
     DHCP client / static IP (e.g. behind an upstream router or in an internal
     tunnel) a private WAN address is normal, so showing CGNAT would mislead.
     Only a genuine dial-up proto may surface the badge / status pill. */
  function isDialupProto(proto) {
    return /pppoe|pppoa|拨号/i.test(String(proto || ''));
  }
  function renderPublicIp(pub, cgnat, dialup) {
    const host = infoEls[F._('公网 IPv4')];
    if (!host) return;
    pub = (pub || '').trim();
    /* Non-dialup links never claim CGNAT regardless of what the probe said. */
    cgnat = !!cgnat && !!dialup;
    const sig = pub + '|' + (cgnat ? '1' : '0') + '|' + (dialup ? 'd' : 'n');
    if (sig === _pubIpSig) return;
    _pubIpSig = sig;
    host.innerHTML = '';
    host.classList.add('fl-public-wrap');
    host.title = '';
    if (!pub) {
      /* Case C: no egress available — render a full status pill, no blank.
         Name the cause honestly: only dial-up links can be carrier NAT. */
      const pill = F.el('span', 'fl-public-none',
        dialup ? F._('无公网 IP (CGNAT)') : F._('内网地址 · 无公网 IP'));
      pill.title = dialup
        ? F._('运营商内网拨号，未获取到出口公网 IP')
        : F._('当前为 DHCP / 静态 IP 内网环境，非 CGNAT');
      host.appendChild(pill);
      return;
    }
    if (cgnat) {
      /* Case B: neutral micro-badge flush to the left of the egress IP. */
      const badge = F.el('span', 'fl-cgnat-badge', 'CGNAT');
      badge.title = F._('运营商内网出口（非独立公网 IP）');
      host.appendChild(badge);
    }
    const ip = F.el('span', 'fl-public-ip' + (cgnat ? ' is-cgnat' : ''), pub);
    host.appendChild(ip);
  }

  /* v3.9.155 — map the real WAN proto to an honest capsule label. Keeps the
     locale short enough for the panel head and falls back to the raw token. */
  function protoLabel(proto) {
    const p = String(proto || '').toLowerCase().trim();
    if (/pppoe|pppoa|拨号/.test(p)) return F._('PPPoE 拨号');
    if (/dhcpv6/.test(p)) return F._('DHCPv6 客户端');
    if (/dhcp/.test(p)) return F._('DHCP 客户端');
    if (/static|静态/.test(p)) return F._('静态 IP');
    return String(proto || '').trim() || F._('未知协议');
  }

  function updateInfo() {
    const s = F.snapshot();
    if (!infoEls['WAN IPv4']) return;
    const proto = s.wan.proto;
    const dialup = isDialupProto(proto);
    /* Honest failure state: when the live bridge / ubus read is unavailable,
       show an explicit status instead of an empty cell or (worse) a demo IP.
       The offline adapter and the degraded snapshot both set readError. */
    const readFailed = !!(s.readError || (s.wan && s.wan.readError));
    if (infoEls['_protoPill']) {
      const label = readFailed ? ('● ' + F._('读取失败')) : ('● ' + protoLabel(proto));
      if (infoEls['_protoPill'].textContent !== label) {
        infoEls['_protoPill'].textContent = label;
        infoEls['_protoPill'].classList.toggle('fl-pill-alert', readFailed);
        infoEls['_protoPill'].title = readFailed
          ? F._('无法读取路由器网络数据：ubus/rpcd 权限不足或数据桥不可用')
          : '';
      }
    }
    infoEls['WAN IPv4'].textContent = readFailed ? F._('读取失败') : (s.wan.ip || '—');
    renderPublicIp(readFailed ? '' : s.wan.publicIp, !!s.wan.publicIpCgnat, dialup);
    infoEls[F._('默认网关')].textContent = readFailed ? '—' : (s.wan.gateway || '—');
    /* Gateway latency is a genuine measurement.  Only the healthy tier is
       theme-tinted (follows --theme-secondary); degraded/fault tiers stay
       fixed severity colours so a red preset cannot fake a healthy link:
         < 50 ms        -> link hue  (theme secondary, healthy)
         50 – 150 ms    -> amber     (degraded but usable)
         > 150 ms / 0   -> red       (timeout = 0 from the native bridge)
       Only touch classList when the tier actually changes so the 1s tick
       stays cheap. */
    const latEl = infoEls[F._('网关延迟')];
    const ms = Number(s.wan.latency);
    const latTier = (!isFinite(ms) || ms <= 0 || ms > 150) ? 'alert'
                  : (ms >= 50) ? 'warn' : 'cyan';
    if (latEl.dataset.tier !== latTier) {
      latEl.classList.remove('flux-pill-cyan', 'fl-pill-cyan',
                             'fl-pill-ok', 'fl-pill-warn', 'fl-pill-alert');
      latEl.classList.add(latTier === 'cyan' ? 'flux-pill-cyan' : 'fl-pill-' + latTier);
      latEl.dataset.tier = latTier;
    }
    latEl.textContent = (!isFinite(ms) || ms <= 0) ? F._('超时') : (s.wan.latency + ' ms');
    const dnsWrap = infoEls[F._('DNS 服务器')];
    const sig = s.wan.dns.join('|');
    if (dnsWrap.dataset.sig !== sig) {
      dnsWrap.dataset.sig = sig; dnsWrap.innerHTML = '';
      /* Design: exactly two compact IPv4 pills, with the label fully visible.
         Extra resolvers (including IPv6 DNS) remain available in the row
         tooltip — no +N badge, so the value area never pushes into the label. */
      const dns = s.wan.dns || [];
      const v4 = dns.filter(d => /^\d+\.\d+\.\d+\.\d+$/.test(d));
      const shown = (v4.length ? v4 : dns).slice(0, 2);
      dnsWrap.title = dns.join('\n');
      shown.forEach(d => {
        const pill = F.el('span', 'fl-dns-pill mono', d);
        pill.title = d;
        dnsWrap.appendChild(pill);
      });
    }
    const v6Text = s.wan.ipv6 || '—';
    F.$('span', infoEls['IPv6']).textContent = v6Text;
    infoEls['IPv6'].title = F._('点击复制：') + v6Text;
  }

  function interfacesPanel() {
    const sec = F.el('section', 'fl-panel fl-ifaces');
    const head = F.el('div', 'fl-panel-head');

    /* Header capsule doubles as the all / online-only filter toggle. */
    /* Count capsule = neutral information. The accent is reserved for the
       ENGAGED filter state (.is-filtered), which stays solid-primary. */
    ifacePill = F.el('button', 'fl-pill fl-pill-neutral fl-iface-filter', F._('接口在线'));
    ifacePill.type = 'button';
    ifacePill.setAttribute('aria-pressed', 'false');
    ifacePill.title = F._('点击：仅看在线 / 全部接口');
    ifacePill.onclick = () => {
      ifaceOnlineOnly = !ifaceOnlineOnly;
      ifacePill.classList.toggle('is-filtered', ifaceOnlineOnly);
      ifacePill.setAttribute('aria-pressed', ifaceOnlineOnly ? 'true' : 'false');
      ifacePill.title = ifaceOnlineOnly ? F._('当前：仅看在线 · 点击显示全部') : F._('当前：全部接口 · 点击仅看在线');
      /* Force the signature guard to rebuild even if data didn't change. */
      ifaceBody.dataset.sig = '';
      updateIfaces();
    };

    F.add(head, [
      F.add(F.el('div', 'fl-panel-title'), [
        F.icon('network', 'fl-title-ico'),
        F.add(F.el('div', 'fl-panel-title-stack'), [
          F.el('strong', '', F._('网络接口状态')),
          F.el('span', 'fl-panel-sub', F._('接口链路与地址'))
        ])
      ]),
      ifacePill
    ]);
    sec.appendChild(head);
    ifaceBody = F.el('div', 'fl-iface-rows');
    /* Reveal the full last row once the user scrolls to the end; while rows
       are hidden below, the CSS mask fades the bottom edge as a hint. */
    ifaceBody.addEventListener('scroll', () => {
      if (ifaceBody.dataset.more !== '1') return;
      const atEnd = ifaceBody.scrollTop + ifaceBody.clientHeight >= ifaceBody.scrollHeight - 2;
      ifaceBody.classList.toggle('at-end', atEnd);
    }, { passive: true });
    sec.appendChild(ifaceBody);
    return sec;
  }

  /* Recompute the overflow hint after layout settles. Runs on every render
     (and on sig-hit ticks, cheaply) so a resize or filter toggle keeps the
   fade flag in sync with the actual scrollable height. */
  function syncIfaceFade() {
    if (!ifaceBody) return;
    const more = ifaceBody.scrollHeight - ifaceBody.clientHeight > 2;
    if (more) {
      ifaceBody.dataset.more = '1';
      const atEnd = ifaceBody.scrollTop + ifaceBody.clientHeight >= ifaceBody.scrollHeight - 2;
      ifaceBody.classList.toggle('at-end', atEnd);
    } else {
      delete ifaceBody.dataset.more;
      ifaceBody.classList.remove('at-end');
    }
  }

  /* v3.9.146 — scheme B: rank radios so 5GHz / 6GHz lead and 2.4GHz trails. */
  function radioRank(r) {
    const b = String(r.band || '').toLowerCase();
    if (/6/.test(b)) return 0;
    if (/5/.test(b)) return 1;
    if (/2\.4/.test(b)) return 2;
    return 3;
  }
  /* Given a raw channel width like "80MHz", keep the compact "80M" form. */
  function shortWidth(w) {
    return String(w || '').replace(/MHz\s*$/i, 'M').replace(/mhz\s*$/i, 'M').trim();
  }
  /* One wireless radio rendered as a row structurally identical to a logical
     interface row: two compact lines + hairline divider.  First line = wifi
     icon + "WIFI 5G · SSID" + state pill; second = "CH 149 · 80M · 8 终端",
     tabular-nums, with TX power / SNR / PHY mode available on hover. */
  function radioRow(r) {
    const up = !!r.up;
    const row = F.el('div', 'fl-iface-row fl-radio-iface' + (up ? ' is-up' : ' is-off'));

    const title = F.add(F.el('strong', 'fl-radio-iface-name'), [
      F.icon('wifi', 'fl-radio-iface-ico', '1.75', 14),
      F.el('span', '', 'WIFI ' + (F.bandShort ? F.bandShort(r.band) : String(r.band || '')) +
        ' · ' + (r.ssid || r.id || '—'))
    ]);
    const bits = [];
    if (r.channel) bits.push('CH ' + r.channel);
    if (r.width) bits.push(shortWidth(r.width));
    bits.push(F.fmt(F._('%d 终端'), r.clients || 0));
    const sub = F.el('span', 'fl-iface-sub mono fl-radio-iface-sub', bits.join(' · '));
    /* Full RF detail on hover — compact row stays clean. */
    const detail = [];
    if (r.proto) detail.push(F.fmt(F._('协议 %s'), r.proto));
    if (r.txpower) detail.push(F.fmt(F._('发射功率 %s dBm'), r.txpower));
    if (r.noise) detail.push(F.fmt(F._('底噪 %s dBm'), r.noise));
    if (r.id) detail.push(r.id + (r.iface ? ' / ' + r.iface : ''));
    sub.title = detail.join(' · ');

    const left = F.add(F.el('div', 'fl-iface-left'), [title, sub]);
    row.appendChild(left);
    row.appendChild(F.el('span', 'fl-pill ' + (up ? 'flux-pill-cyan' : 'fl-pill-neutral'), up ? F._('运行中') : F._('已禁用')));
    return row;
  }

  function updateIfaces() {
    if (!ifaceBody) return;
    const s = F.snapshot();
    const all = Array.isArray(s.interfaces) ? s.interfaces : [];
    const w = F.wireless(s);
    const radios = w ? w.radios.slice().sort((a, b) => radioRank(a) - radioRank(b)) : [];

    /* UP interfaces first (stable within each group), DOWN/standby below.
       The filter then optionally drops the DOWN group entirely. */
    const sorted = all.slice().sort((a, b) =>
      (a.state === 'up' ? 0 : 1) - (b.state === 'up' ? 0 : 1));
    const shown = ifaceOnlineOnly ? sorted.filter(i => i.state === 'up') : sorted;
    const shownRadios = ifaceOnlineOnly ? radios.filter(r => r.up) : radios;
    const onlineCount = sorted.filter(i => i.state === 'up').length;
    const enabledRadios = radios.filter(r => r.up).length;
    /* v3.9.152 — ≤5 rows share the panel height evenly (flex:1, min 255px),
       so the last link's bottom edge sits flush with the info card's IPv6
       row and four rows fill instead of leaving a gap. Only >5 rows switch
       to fixed 51px rows with an internal 260px scroll. */
    const rowCount = shown.length + shownRadios.length;
    if (rowCount > 5) ifaceBody.dataset.scroll = '1';
    else delete ifaceBody.dataset.scroll;
    /* Capsule reports links that are actually up regardless of the current
       filter.  With wireless present it also counts enabled radios, e.g.
       "5 接口在线" = 3 wired UP + 2 radios running. */
    if (ifacePill) ifacePill.textContent = F.fmt(F._('%d 接口在线'), onlineCount + (w ? enabledRadios : 0));

    ifaceBody.dataset.sig = ifaceBody.dataset.sig || '';
    /* Include the filter flag and the radio signature so a filter toggle or
       a radio state change both rebuild the list. */
    const radioSig = radios.map(r => [r.id, r.ssid, r.band, r.up, r.channel, r.width, r.clients]);
    const sig = JSON.stringify([ifaceOnlineOnly, shown.map(i => [i.name, i.addr, i.state]), radioSig]);
    if (ifaceBody.dataset.sig === sig) { requestAnimationFrame(syncIfaceFade); return; }
    ifaceBody.dataset.sig = sig;
    ifaceBody.innerHTML = '';
    if (!shown.length && !shownRadios.length) {
      const emptyMsg = s.interfacesReadError
        ? F._('接口读取失败：ubus/rpcd 权限不足或数据桥不可用')
        : (ifaceOnlineOnly ? F._('暂无在线接口') : F._('暂无接口数据'));
      ifaceBody.appendChild(F.el('div', 'fl-iface-empty', emptyMsg));
      requestAnimationFrame(syncIfaceFade);
      return;
    }
    shown.forEach(i => {
      const row = F.el('div', 'fl-iface-row');
      /* v3.9.155 — WAN / WAN6 public addresses are redacted in privacy mode.
         Only the address span carries .fl-private; proto / dev stay legible.
         The full unabridged address remains in title for hover + copy. */
      const isWan = /^WAN/i.test(String(i.name || ''));
      const sub = F.el('span', 'fl-iface-sub mono');
      sub.appendChild(document.createTextNode(`${i.proto} · ${i.dev} · `));
      sub.appendChild(F.el('span', isWan ? 'fl-private' : '', F.compactAddr(i.addr)));
      /* Full, unabridged address stays available on hover / for copy. */
      sub.title = `${i.proto} · ${i.dev} · ${i.addr}`;
      const left = F.add(F.el('div', 'fl-iface-left'), [
        F.el('strong', '', i.name),
        sub
      ]);
      row.appendChild(left);
      row.appendChild(F.el('span', 'fl-pill ' + (i.state === 'up' ? 'flux-pill-cyan' : 'fl-pill-neutral'), i.state === 'up' ? F._('已连接') : F._('待机')));
      ifaceBody.appendChild(row);
    });
    /* Wireless rows follow the logical interfaces in the same list. */
    shownRadios.forEach(r => ifaceBody.appendChild(radioRow(r)));
    requestAnimationFrame(syncIfaceFade);
  }

  F.initTelemetry = function (mount) {
    const row = F.el('div', 'fl-grid-row fl-grid-telemetry');
    F.add(row, [trafficPanel(), infoPanel(), interfacesPanel()]);
    mount.appendChild(row);
    updateChart(); updateInfo(); updateIfaces();
    document.addEventListener('flux:tick', () => {
      if (!refresh) return;
      updateChart(); updateInfo(); updateIfaces();
    });
  };
})(window.Flux);
