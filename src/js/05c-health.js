/* luci-theme-flux — Topbar notification bell & actionable health alerts.
   ------------------------------------------------------------
   All presentation lives in a topbar bell icon + notification panel; nothing
   is inserted into the dashboard flow, so the aggregate strip, Internet Info
   and Interface Status keep their exact original geometry.  Evaluates the
   exact F.snapshot() already polled by the dashboard scheduler — no extra
   backend polling on the dashboard, no third-party library.

   Rules are split into critical (red), warning (amber) and one-time info
   (grey).  Transient spikes never alert: gateway latency must stay >50ms for
   60s, weak Wi-Fi signal <=-80dBm for 5 minutes, and port renegotiations are
   compared against a persisted per-port historical maximum baseline (first
   sight records the baseline only).  Every alert carries a state signature;
   "Got it" / "Ignore 24h" persist in localStorage and automatically expire
   when the underlying state genuinely changes.
 */
(function (F) {
  'use strict';

  const CFG_KEY = 'health_alerts_v1';
  const BASE_KEY = 'health_port_baseline_v1';
  const DAY_MS = 86400000;

  const TEMP_WARN = 70, TEMP_CRIT = 85;
  const LAT_MS = 50, LAT_HOLD_MS = 60000;
  const CONNS_RATIO = 0.85, DISK_RATIO = 0.90;
  const WEAK_DBM = -80, WEAK_HOLD_MS = 300000;

  function cfg() {
    const c = F.store.get(CFG_KEY, null) || {};
    return {
      enabled: c.enabled !== false,
      dismissed: (c.dismissed && typeof c.dismissed === 'object') ? c.dismissed : {}
    };
  }
  function saveConfig(c) { F.store.set(CFG_KEY, c); }

  function baseKey(s) {
    const b = (s && s.board) || {};
    return String(b.hostname || b.model || 'router');
  }
  function baselines() { return F.store.get(BASE_KEY, {}) || {}; }
  function saveBaselines(b) { F.store.set(BASE_KEY, b); }
  function portId(s, name) { return baseKey(s) + ':' + String(name || ''); }

  function speedMbps(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return isFinite(v) ? Math.max(0, v) : 0;
    const m = /^(\d+(?:\.\d+)?)\s*M?$/i.exec(String(v).trim());
    return m ? Math.max(0, Math.round(Number(m[1]))) : 0;
  }
  function speedLabel(mb) { return String(mb) + 'M'; }
  function fmtTemp(v) { return String(Math.round(Number(v) || 0)); }
  function fmtLat(v) { return String(Math.round((Number(v) || 0) * 10) / 10); }
  function num(n) { return String(Math.round(Number(n) || 0)); }

  /* In-memory streak trackers (recomputed from live ticks only). */
  let latSince = 0;
  const weakSince = Object.create(null);   // mac -> first ms <= -80dBm
  const downEvent = Object.create(null);   // portId -> epoch of current downgrade (cleared on recovery)
  const halfEvent = Object.create(null);   // portId -> epoch of current half-duplex event

  function observe(s, now) {
    const wan = (s && s.wan) || {};
    if ((Number(wan.latency) || 0) > LAT_MS) {
      if (!latSince) latSince = now;
    } else latSince = 0;

    const seen = Object.create(null);
    ((s && s.clients) || []).forEach(c => {
      if (!c || !c.online) return;
      const sig = Number(c.signal) || 0;
      if (sig > -120 && sig <= WEAK_DBM) {
        const k = String(c.mac || c.id || '').toLowerCase();
        if (!k) return;
        seen[k] = true;
        if (!weakSince[k]) weakSince[k] = now;
      }
    });
    Object.keys(weakSince).forEach(k => { if (!seen[k]) delete weakSince[k]; });
  }

  function alert(id, sig, level, msgKey, args, target) {
    return { id: id, sig: sig, level: level, msgKey: msgKey, args: args || [], target: target || 'network' };
  }

  function evaluate(s, now) {
    now = now || Date.now();
    if (!s || !s.board) return [];
    observe(s, now);

    const wan = s.wan || {}, hw = s.hw || {};
    const out = [];
    const temp = Number(hw.temp) || 0;
    const conns = Number(s.conns) || 0, connsMax = Number(s.connsMax) || 0;
    const wanUp = !!(wan.ip || wan.publicIp) && !wan.readError && F.Health.online !== false;
    const dns = Array.isArray(wan.dns) ? wan.dns.filter(Boolean) : [];
    const diskUsed = Number(hw.diskUsed) || 0, diskTotal = Number(hw.diskTotal) || 0;

    /* ---- Critical (red) ---- */
    if (!wanUp)
      out.push(alert('wan-down', 'wan:down', 'critical', 'WAN 已断线，设备无法访问外网', [], 'network'));
    if (dns.length === 0 || wan.dnsOk === false)
      out.push(alert('dns-fail', 'dns:fail', 'critical', 'DNS 解析失败，网址无法打开', [], 'network'));
    if (temp >= TEMP_CRIT)
      out.push(alert('temp-critical', 'temp:critical', 'critical',
        'CPU 温度 %s°C 过高，可能触发降频或关机', [fmtTemp(temp)], 'hardware'));
    if (diskTotal > 0 && diskUsed / diskTotal >= DISK_RATIO)
      out.push(alert('disk-full', 'disk:full', 'critical',
        '存储已用 %s%，可能影响日志与配置保存', [num(diskUsed / diskTotal * 100)], 'hardware'));

    /* ---- Warning (amber) ---- */
    if (temp >= TEMP_WARN && temp < TEMP_CRIT)
      out.push(alert('temp-warn', 'temp:warn', 'warning',
        'CPU 温度 %s°C 偏高，注意散热', [fmtTemp(temp)], 'hardware'));
    if (latSince && now - latSince >= LAT_HOLD_MS && (Number(wan.latency) || 0) > LAT_MS)
      out.push(alert('latency-high', 'latency:high', 'warning',
        '网关延迟持续 %sms，游戏和视频通话可能卡顿', [fmtLat(wan.latency)], 'network'));
    if (connsMax > 0 && conns / connsMax >= CONNS_RATIO)
      out.push(alert('conns-high', 'conns:high', 'warning',
        '连接数已达上限的 %s%，新连接可能变慢', [num(conns / connsMax * 100)], 'network'));

    ((s.clients) || []).forEach(c => {
      if (!c || !c.online) return;
      const sig = Number(c.signal) || 0;
      if (sig > -120 && sig <= WEAK_DBM) {
        const k = String(c.mac || c.id || '').toLowerCase();
        if (weakSince[k] && now - weakSince[k] >= WEAK_HOLD_MS) {
          const name = (F.Profiles && F.Profiles.primaryName)
            ? F.Profiles.primaryName(c) : (c.name || c.mac || F._('无线设备'));
          /* Privacy mode never leaks a bare MAC in alert copy. */
          const safeName = (F.Privacy && !F.Privacy.get() && F.Profiles && F.Profiles.isMacLike
            && F.Profiles.isMacLike(name)) ? F._('一台无线设备') : name;
          out.push(alert('weak-signal:' + k, 'weak:' + k + ':' + weakSince[k], 'warning',
            '%s 信号 %sdBm 已持续偏弱，预计掉线', [safeName, num(sig)], 'clients'));
        }
      }
    });

    /* Physical port renegotiation vs. persisted historical maximum. */
    const b = baselines(), changed = {};
    ((s.ports) || []).forEach(p => {
      if (!p || !p.name) return;
      const id = portId(s, p.name);
      const cur = speedMbps(p.speed);
      const curDuplex = String(p.duplex || '').toLowerCase();
      const rec = b[id];
      if (!rec) {
        if (cur > 0) { b[id] = { speed: cur, duplex: curDuplex || 'full' }; changed[id] = b[id]; }
        return;   // first sight only records the baseline
      }
      let nextSpeed = rec.speed;
      if (cur > rec.speed) nextSpeed = cur;
      b[id] = { speed: nextSpeed, duplex: curDuplex || rec.duplex || 'full' };
      changed[id] = b[id];

      const from = Math.max(Number(rec.speed) || 0, nextSpeed);
      if (cur > 0 && from > cur) {
        if (!downEvent[id]) downEvent[id] = now;
        out.push(alert('port-down:' + p.name,
          'port-down:' + p.name + ':' + from + '>' + cur + ':' + downEvent[id], 'warning',
          '%s 协商从 %s 降为 %s，检查网线/对端设备',
          [p.name, speedLabel(from), speedLabel(cur)], 'hardware'));
      } else {
        delete downEvent[id];
      }
      if (cur > 0 && rec.duplex === 'full' && curDuplex === 'half') {
        if (!halfEvent[id]) halfEvent[id] = now;
        out.push(alert('port-half:' + p.name,
          'port-half:' + p.name + ':' + halfEvent[id], 'warning',
          '%s 由全双工降为半双工，检查网线/对端设备', [p.name], 'hardware'));
      } else {
        delete halfEvent[id];
      }
    });
    if (Object.keys(changed).length) saveBaselines(b);

    /* ---- Info (grey, one-time until state flips) ---- */
    if (wan.publicIpCgnat === true || wan.natMethod === 'cgnat')
      out.push(alert('cgnat', 'cgnat:on', 'info',
        '当前为 CGNAT 内网出口，端口映射与远程访问受限', [], 'network'));
    if (!wan.ipv6)
      out.push(alert('ipv6-missing', 'ipv6:off', 'info',
        'IPv6 未就绪，部分站点可能仅走 IPv4', [], 'network'));

    return out;
  }

  /* Dismissal is keyed by id + state signature.  A changed signature (e.g.
     CGNAT ↔ public IP, or a new downgrade event) clears the old dismissal so
     the alert can reappear; an unchanged snooze expires after 24 hours. */
  function activeOf(raw, now) {
    now = now || Date.now();
    const c = cfg(), d = c.dismissed, out = [], drop = [];
    const present = Object.create(null);
    raw.forEach(a => {
      present[a.id] = true;
      const rec = d[a.id];
      if (rec && rec.sig === a.sig) {
        if (rec.kind === 'ack' || (rec.until && now < rec.until)) return;
      }
      if (rec) drop.push(a.id);
      out.push(a);
    });
    /* A dismissal whose condition has cleared is retired: when the state
       genuinely returns (CGNAT ↔ public IP, port re-downgrade), the alert
       appears again instead of staying silently acknowledged forever. */
    Object.keys(d).forEach(id => { if (!present[id]) drop.push(id); });
    if (drop.length) {
      drop.forEach(id => { delete d[id]; });
      saveConfig(c);
    }
    return out;
  }

  function dismiss(alerts, id, kind) {
    const a = alerts.filter(x => x.id === id)[0];
    if (!a) return;
    const c = cfg();
    c.dismissed[id] = {
      sig: a.sig, kind: kind === 'snooze' && a.level === 'warning' ? 'snooze' : 'ack',
      until: kind === 'snooze' && a.level === 'warning' ? Date.now() + DAY_MS : 0
    };
    saveConfig(c);
    refresh();
  }

  function restore(id) {
    const c = cfg();
    if (!(id in c.dismissed)) return;
    delete c.dismissed[id];
    saveConfig(c);
    refresh();
    if (typeof onDismissListChange === 'function') onDismissListChange();
  }

  let onDismissListChange = null;
  function setEnabled(on) {
    const c = cfg();
    c.enabled = !!on;
    saveConfig(c);
    refresh();
  }

  /* ---- Title badge: "(N) <page title>" --------------------------------
   * The prefix mirrors the bell badge count on every LuCI page; the base
   * title is captured once (without any old "(N)" prefix) so navigation to
   * sub-pages keeps their own title. */
  let baseTitle = null;
  function syncTitle(n) {
    if (baseTitle == null) baseTitle = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = (cfg().enabled && n > 0) ? '(' + n + ') ' + baseTitle : baseTitle;
  }

  /* ---- DOM: topbar bell + notification panel --------------------------
   * One singleton bell sits between the mode switch and the logout button
   * on every LuCI page and in the standalone preview.  The badge is
   * absolutely positioned inside the 34x34 icon button so appearing /
   * disappearing digits never nudge the topbar. */
  let bell = null, badge = null, pop = null, popHead = null, popBody = null, readAllBtn = null;
  let headerEl = null, listenersBound = false, dataPromise = null, liveSyncTimer = null;
  let currentAll = [], currentActive = [];
  const firstSeen = Object.create(null);   // id|sig -> first observation ms
  const LIVE_KEY = 'health_alerts_live_v1';
  const LIVE_TTL = 5 * 60 * 1000;

  function isLuCI() { return document.documentElement.getAttribute('data-flux-luci') === '1'; }
  function isDashboard() {
    return isLuCI()
      ? (document.body && document.body.getAttribute('data-page') === 'admin-dashboard')
      : !!F.$('#flux-dashboard');
  }

  /* Persist the dashboard's evaluated alert list for one browser tab so a
     freshly loaded LuCI sub-page (whose in-memory streak timers start at
     zero) shows the exact same badge number immediately.  The evaluation
     rules themselves are untouched. */
  function saveLive() {
    try { sessionStorage.setItem(LIVE_KEY, JSON.stringify({ ts: Date.now(), active: currentActive })); }
    catch (e) {}
  }
  function loadLive() {
    try {
      const raw = sessionStorage.getItem(LIVE_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && Date.now() - o.ts < LIVE_TTL && Array.isArray(o.active)) return o.active;
    } catch (e) {}
    return null;
  }

  function stampTimes() {
    const now = Date.now(), seen = Object.create(null);
    currentActive.forEach(a => {
      const key = a.id + '|' + a.sig;
      seen[key] = true;
      if (!firstSeen[key]) firstSeen[key] = a.ts || now;
      a.ts = firstSeen[key];
    });
    Object.keys(firstSeen).forEach(k => { if (!seen[k]) delete firstSeen[k]; });
  }
  function timeOf(a) {
    const ts = a.ts || Date.now();
    const diff = Math.max(0, Date.now() - ts);
    if (diff < 60000) return F._('刚刚');
    if (diff < 3600000) return F.fmt(F._('%d 分钟前'), Math.floor(diff / 60000));
    if (diff < 86400000) return F.fmt(F._('%d 小时前'), Math.floor(diff / 3600000));
    return F.fmt(F._('%d 天前'), Math.floor(diff / 86400000));
  }

  function messageOf(a) {
    return F.fmt.apply(null, [F._(a.msgKey)].concat(a.args || []));
  }
  function levelText(level) {
    return level === 'critical' ? F._('严重')
      : level === 'warning' ? F._('警告') : F._('提示');
  }

  function jump(target) {
    if (target === 'settings' && F.openSettings) { F.openSettings(); return; }
    if (!isDashboard()) {
      if (isLuCI()) { window.location.href = '/cgi-bin/luci/admin/dashboard#health-' + (target || 'network'); }
      return;
    }
    const sel = target === 'clients' ? '.fl-clients'
      : target === 'hardware' ? '.fl-hw-split, .fl-grid-bottom'
      : '.fl-grid-telemetry';
    const el = F.$(sel);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('fl-health-jump');
    setTimeout(() => el.classList.remove('fl-health-jump'), 1400);
  }

  function buildItem(a) {
    const item = F.el('div', 'fl-health-item is-' + a.level);
    const main = F.el('div', 'fl-health-item-main');
    main.appendChild(F.el('span', 'fl-health-dot'));
    main.title = levelText(a.level);
    const copy = F.el('div', 'fl-health-item-copy');
    copy.appendChild(F.el('div', 'fl-health-item-msg', messageOf(a)));
    const meta = F.el('div', 'fl-health-item-meta');
    const time = F.el('time', 'fl-health-item-time', timeOf(a));
    if (a.ts) time.dateTime = new Date(a.ts).toISOString();
    const go = F.el('a', 'fl-health-act fl-health-act-go', F._('查看'));
    go.href = '#';
    go.onclick = e => { e.preventDefault(); e.stopPropagation(); jump(a.target); };
    F.add(meta, [time, go]);
    copy.appendChild(meta);
    main.appendChild(copy);

    const acts = F.el('div', 'fl-health-item-acts');
    const ack = F.el('button', 'fl-health-act', F._('知道了'));
    ack.type = 'button'; ack.onclick = e => { e.stopPropagation(); dismiss(currentAll, a.id, 'ack'); };
    acts.appendChild(ack);
    if (a.level === 'warning') {
      const snooze = F.el('button', 'fl-health-act', F._('忽略24小时'));
      snooze.type = 'button';
      snooze.onclick = e => { e.stopPropagation(); dismiss(currentAll, a.id, 'snooze'); };
      acts.appendChild(snooze);
    }
    F.add(item, [main, acts]);
    return item;
  }

  function levelOf(list) {
    return list.reduce((acc, a) =>
      a.level === 'critical' ? 'critical' : (acc === 'critical' ? 'critical'
        : (a.level === 'warning' ? 'warning' : acc)), 'info');
  }
  function statusText() {
    const s = F.snapshot() || {}, wan = s.wan || {}, hw = s.hw || {};
    const lat = (wan.latency != null && isFinite(Number(wan.latency))) ? fmtLat(wan.latency) : '--';
    const temp = (hw.temp != null && isFinite(Number(hw.temp))) ? fmtTemp(hw.temp) : '--';
    return F.fmt(F._('全部正常 · 网关延迟 %sms · CPU %s°C'), lat, temp);
  }

  function closePop() {
    if (!pop) return;
    pop.hidden = true;
    if (bell) bell.setAttribute('aria-expanded', 'false');
  }
  function openPop() {
    if (!pop) return;
    pop.hidden = false;
    if (bell) bell.setAttribute('aria-expanded', 'true');
    renderPop();
  }
  function renderPop() {
    if (!pop || pop.hidden || !popBody) return;
    const n = currentActive.length;
    pop.className = 'fl-health-pop is-' + (n ? levelOf(currentActive) : 'ok');
    if (readAllBtn) readAllBtn.hidden = !n;
    popBody.textContent = '';
    if (!n) {
      popBody.appendChild(F.el('div', 'fl-health-pop-ok', statusText()));
      return;
    }
    popBody.appendChild(F.el('div', 'fl-health-pop-count', F.fmt(F._('%d 项需要关注'), n)));
    const list = F.el('div', 'fl-health-pop-list');
    currentActive.forEach(a => list.appendChild(buildItem(a)));
    popBody.appendChild(list);
  }

  function buildBell() {
    bell = F.el('button', 'fl-icon-btn fl-health-bell');
    bell.type = 'button';
    bell.setAttribute('aria-haspopup', 'true');
    bell.setAttribute('aria-expanded', 'false');
    bell.appendChild(F.icon('bell', null, '1.75', 18));
    badge = F.el('span', 'fl-health-badge');
    badge.hidden = true;
    bell.appendChild(badge);
    bell.onclick = e => {
      e.stopPropagation();
      if (pop.hidden) openPop(); else closePop();
    };
  }

  function buildPop() {
    pop = F.el('div', 'fl-health-pop');
    pop.hidden = true;
    popHead = F.el('div', 'fl-health-pop-head');
    popHead.appendChild(F.el('span', 'fl-health-pop-title', F._('通知')));
    readAllBtn = F.el('button', 'fl-health-pop-readall', F._('全部标为已读'));
    readAllBtn.type = 'button';
    readAllBtn.hidden = true;
    readAllBtn.onclick = e => {
      e.stopPropagation();
      closePop();
      currentActive.slice().forEach(a => dismiss(currentAll, a.id, 'ack'));
    };
    popHead.appendChild(readAllBtn);
    popBody = F.el('div', 'fl-health-pop-body');
    F.add(pop, [popHead, popBody]);
    headerEl.appendChild(pop);
    headerEl.classList.add('has-health-pop');
  }

  function onDocClick(e) {
    if (!pop || pop.hidden) return;
    if ((bell && bell.contains(e.target)) || pop.contains(e.target)) return;
    closePop();
  }
  function onKey(e) { if (e.key === 'Escape') closePop(); }

  function ensureData() {
    if (dataPromise) return dataPromise;
    dataPromise = Promise.resolve(F.initData()).then(() => {
      refresh();
      if (!liveSyncTimer) {
        liveSyncTimer = setInterval(() => {
          if (document.hidden) return;
          const ad = F.data();
          if (ad && ad.tick) Promise.resolve(ad.tick()).catch(() => {});
        }, 15000);
      }
    }).catch(() => { dataPromise = null; });
    return dataPromise;
  }

  /* Idempotent: flux-menu.js rebuilds #fl-header-tools with innerHTML=''
     on every LuCI page render, while mount() is called once on dashboard
     boot.  Both paths converge here and reuse the singleton panel. */
  function attachToTools(tools) {
    if (!tools) return;
    const header = tools.closest('.fl-header, .fl-topbar') || F.$('.fl-header, .fl-topbar');
    if (!header) return;
    headerEl = header;
    if (!pop || pop.parentNode !== header) buildPop();
    if (!bell || !bell.parentNode || bell.parentNode !== tools) buildBell();
    const seg = F.$('.fl-mode-seg', tools) || F.$('.fl-mode-cycle', tools);
    if (seg && seg.parentNode === tools) tools.insertBefore(bell, seg.nextSibling);
    else tools.appendChild(bell);
    if (!listenersBound) {
      listenersBound = true;
      document.addEventListener('click', onDocClick);
      document.addEventListener('keydown', onKey);
    }
    paint();
    if (isLuCI() && !isDashboard()) ensureData();
  }

  function mount() {
    const tools = F.$('.fl-header-tools') || F.$('#fl-header-tools');
    if (tools) attachToTools(tools);
    if (location.hash && location.hash.indexOf('#health-') === 0) {
      const target = location.hash.slice(8);
      setTimeout(() => jump(target), 600);
    }
  }

  function paint() {
    if (!bell || !badge || !pop) return;
    const c = cfg();
    const n = currentActive.length;
    const level = n ? levelOf(currentActive) : 'ok';
    const show = c.enabled && n > 0;
    bell.classList.toggle('is-off', !c.enabled);
    bell.classList.toggle('has-alerts', show);
    bell.classList.toggle('is-critical', show && level === 'critical');
    badge.hidden = !show;
    badge.textContent = show ? (n > 99 ? '99+' : String(n)) : '';
    const title = F._('通知') + (show ? ' · ' + F.fmt(F._('%d 项需要关注'), n) : '');
    bell.title = title;
    bell.setAttribute('aria-label', title);
    bell.setAttribute('aria-expanded', pop.hidden ? 'false' : 'true');
    renderPop();
    syncTitle(n);
  }

  function refresh() {
    const s = F.snapshot();
    if (!isLuCI() || isDashboard()) {
      if (!s) return;
      currentAll = evaluate(s, Date.now());
      currentActive = cfg().enabled ? activeOf(currentAll, Date.now()) : [];
      stampTimes();
      saveLive();
    } else {
      /* LuCI sub-page: reuse the dashboard's last evaluated alerts so the
         badge matches across full-page navigation; fall back to evaluating
         the live snapshot when no tab cache exists yet. */
      const cached = loadLive();
      currentAll = cached || (s ? evaluate(s, Date.now()) : []);
      currentActive = cfg().enabled ? activeOf(currentAll, Date.now()) : [];
      stampTimes();
      if (!cached && !s) { ensureData(); return; }
    }
    paint();
  }

  function dismissedList() {
    const c = cfg();
    return Object.keys(c.dismissed).map(id => ({
      id: id, kind: c.dismissed[id].kind || 'ack',
      until: c.dismissed[id].until || 0
    }));
  }

  /* Public API used by 09-app.js (mount), flux-menu.js (attachToTools),
     10-settings.js (drawer) and QA. */
  F.HealthAlerts = {
    mount: mount,
    attachToTools: attachToTools,
    refresh: refresh,
    setEnabled: setEnabled,
    get enabled() { return cfg().enabled; },
    dismiss: dismiss,
    restore: restore,
    dismissedList: dismissedList,
    onDismissListChange(fn) { onDismissListChange = fn; },
    evaluate: evaluate,
    messageOf: messageOf,
    portBaseFor(s, name) {
      const rec = baselines()[portId(s, name)];
      return rec ? rec.speed : 0;
    },
    get active() { return currentActive; },
    get all() { return currentAll; }
  };

  document.addEventListener('flux:tick', refresh);
  document.addEventListener('flux:health', refresh);
})(window.Flux);

