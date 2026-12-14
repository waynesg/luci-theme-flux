/* luci-theme-flux — hardware topology, load bars, quick actions */
(function (F) {
  'use strict';

  let portsEl, loads = {}, sig = '';

  function hardwarePanel() {
    /* v3.9.146 — scheme B.  The hardware card is back to pure physical-port
       display for every device.  All wireless radios now render as rows in
       the "网络接口状态" list (see 06-telemetry.js), so this panel has no Tab
       and no radio pane — its DOM is identical whether or not wifi exists. */
    const sec = F.el('section', 'fl-panel fl-hardware');
    const head = F.el('div', 'fl-panel-head');
    F.add(head, [
      F.add(F.el('div', 'fl-panel-title'), [F.icon('cpu', 'fl-title-ico'),
        F.add(F.el('div', 'fl-panel-title-stack'), [
          F.el('strong', '', F._('物理端口与系统负载')),
          F.el('span', 'fl-panel-sub', F._('网口速率与硬件资源监控'))
        ])
      ])
    ]);
    sec.appendChild(head);

    portsEl = F.el('div', 'fl-ports-grid');
    sec.appendChild(portsEl);
    sec.appendChild(F.el('div', 'fl-hw-sep'));

    const loadWrap = F.el('div', 'fl-loads');
    const addLoad = (key, iconName, label, sub) => {
      const row = F.el('div', 'fl-load-row');
      const left = F.add(F.el('div', 'fl-load-left'), [
        F.add(F.el('div', 'fl-load-title'), [F.icon(iconName, 'fl-ico-sm'), F.el('strong', '', label)]),
        F.el('span', 'fl-load-sub', sub)
      ]);
      const right = F.el('div', 'fl-load-right');
      const bar = F.el('div', 'fl-bar'); const fill = F.el('i', 'fl-bar-fill'); bar.appendChild(fill);
      const val = F.el('span', 'fl-load-val mono', '');
      F.add(right, [bar, val]);
      F.add(row, [left, right]);
      loadWrap.appendChild(row);
      loads[key] = { fill, val, sub: F.$('.fl-load-sub', row) };
    };
    addLoad('cpu', 'cpu', F._('CPU 负载'), F._('Intel x86_64, 4 核'));
    addLoad('mem', 'memory', F._('内存'), '');
    addLoad('disk', 'disk', F._('磁盘'), '');
    addLoad('temp', 'temp', F._('温度'), F._('实时温度'));
    sec.appendChild(loadWrap);
    sec.appendChild(F.el('div', 'fl-hw-sep'));

    /* Real LuCI destinations — no more demo toasts.  Paths are resolved via
       L.url() in the router shell, with a plain CGI fallback for previews. */
    const actions = F.el('div', 'fl-quick-actions');
    const QUICK = [
      ['terminal', F._('命令终端'), ['admin', 'system', 'ttyd', 'ttyd']],
      ['network', F._('网络设置'), ['admin', 'network', 'network']],
      ['file', F._('系统日志'), ['admin', 'status', 'logs', 'syslog']],
      ['restart', F._('重启系统'), ['admin', 'system', 'reboot']]
    ];
    QUICK.forEach(([icon, label, route]) => {
      const danger = icon === 'restart';
      const b = F.el('button', 'fl-quick-btn' + (danger ? ' fl-quick-btn--danger' : ''), '');
      b.type = 'button';
      b.title = label;
      /* Fine 1.75px stroke at a fixed 14px — matches the 34px capsule. */
      b.appendChild(F.icon(icon, 'fl-quick-ico', '1.75', 14));
      b.appendChild(F.el('span', 'fl-quick-label', label));
      b.onclick = () => {
        const go = () => {
          if (window.L && window.L.url) {
            window.location.href = window.L.url(...route);   /* keep L as `this` */
          } else {
            window.location.href = '/cgi-bin/luci/' + route.join('/');
          }
        };
        /* Reboot is destructive — keep a themed second confirmation so a
           stray tap on the compact pill cannot trigger it. */
        if (danger) confirmReboot(go);
        else go();
      };
      actions.appendChild(b);
    });
    sec.appendChild(actions);
    return sec;
  }

  /* In-theme reboot confirmation (fixed overlay, neutral to any page). */
  function confirmReboot(onConfirm) {
    if (F.$('.fl-reboot-confirm')) return;
    const close = () => {
      document.removeEventListener('keydown', onKey);
      if (box.parentNode) box.parentNode.removeChild(box);
    };
    const onKey = e => { if (e.key === 'Escape') close(); };

    const box = F.el('div', 'fl-reboot-confirm');
    const back = F.el('div', 'fl-reboot-confirm-back');
    back.onclick = close;
    const card = F.el('div', 'fl-reboot-confirm-card');
    F.add(card, [
      (() => { const s = F.el('span', 'fl-reboot-confirm-ico'); s.appendChild(F.icon('restart', null, '1.75', 20)); return s; })(),
      F.el('strong', '', F._('重启系统？')),
      F.el('p', '', F._('重启期间网络连接会短暂中断，设备将在约 1–2 分钟后恢复。确认继续吗？'))
    ]);
    const acts = F.el('div', 'fl-reboot-confirm-acts');
    const cancel = F.el('button', 'fl-reboot-confirm-btn', F._('取消'));
    cancel.type = 'button'; cancel.onclick = close;
    const ok = F.el('button', 'fl-reboot-confirm-btn is-warn', F._('确认重启'));
    ok.type = 'button'; ok.onclick = () => { close(); onConfirm(); };
    F.add(acts, [cancel, ok]);
    card.appendChild(acts);
    F.add(box, [back, card]);
    document.body.appendChild(box);
    document.addEventListener('keydown', onKey);
    /* Next frame so the opacity/transform transition actually runs. */
    requestAnimationFrame(() => box.classList.add('is-open'));
    if (cancel.focus) cancel.focus();
  }

  /* Physical topology labels follow the MAC-bound alias, and every linked
     client gets its outline through the same renderer as the list/drawer. */
  function linkedClients(s, p) {
    const port = String(p.name || '');
    if (!port) return [];
    return (s.clients || [])
      .filter(c => c.online && String(c.iface || '').indexOf(port) >= 0);
  }
  function linkedLabel(c) {
    return F.Profiles ? F.Profiles.displayName(c) : (c.name || c.mac);
  }

  /* Standard RJ45 physical-port outline. Injected verbatim (viewBox + path
     coordinates preserved) instead of going through F.icon, which forces its
     own viewBox/stroke attrs and only accepts inner path markup. */
  const RJ45_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/>' +
    '<line x1="7.5" y1="4" x2="7.5" y2="8.5"/>' +
    '<line x1="10.5" y1="4" x2="10.5" y2="8.5"/>' +
    '<line x1="13.5" y1="4" x2="13.5" y2="8.5"/>' +
    '<line x1="16.5" y1="4" x2="16.5" y2="8.5"/>' +
    '<path d="M9 20v-3h6v3"/>' +
    '</svg>';

  function updatePorts(s) {
    const ports = s.ports || [];
    const n = ports.length;
    /* v3.9.161 — full-range port-tier binding.  CSS owns layout; JS only
       publishes the exact count plus a coarse tier so a single set of rules
       covers 1→10+ ports on every firmware:
         few  (0-2 ports): single/旁路由/VM — cards stretch via auto-fit.
         mid  (3-6 ports): standard SBC soft-router — tidy 3-column grid.
         many (7+ ports):  enterprise multi-port — 3 cols capped to two rows,
                           internally scrollable so the card never grows. */
    portsEl.dataset.portCount = String(n);
    portsEl.dataset.portTier = n <= 2 ? 'few' : (n <= 6 ? 'mid' : 'many');
    const current = ports.map(p => [p.name, p.role, p.speed, p.up,
      linkedClients(s, p).map(c => String(c.id) + ':' + linkedLabel(c) + ':' +
        (F.Profiles ? F.Profiles.iconName(c) : '')).join(',')
    ].join('|')).join(';');
    if (sig === current) return;
    sig = current;
    portsEl.innerHTML = '';
    ports.forEach(p => {
      const card = F.el('div', 'fl-port' + (p.up ? ' is-up' : ''));
      const ico = F.el('span', 'fl-port-ico'); ico.innerHTML = RJ45_SVG;
      const speedText = (typeof p.speed === 'string' && p.speed.toLowerCase() === 'disconnected') ? F._('未连接') : p.speed;
      const meta = F.add(F.el('span', 'fl-port-meta'), [
        F.el('strong', 'mono', p.name),
        F.el('span', 'fl-port-role', p.role),
        F.add(F.el('span', 'fl-port-speed mono'), [F.el('i', 'fl-dot'), F.el('span', '', speedText)])
      ]);
      const linked = linkedClients(s, p);
      if (linked.length) {
        meta.appendChild(F.el('span', 'fl-port-client', linked.map(linkedLabel).join('、')));
        const icons = F.el('span', 'fl-port-client-icons');
        linked.forEach(c => {
          const chip = F.el('span', 'fl-port-client-ico');
          chip.title = linkedLabel(c);
          chip.appendChild(F.getClientIconSvg(c));
          icons.appendChild(chip);
        });
        meta.appendChild(icons);
      }
      F.add(card, [ico, meta]); portsEl.appendChild(card);
    });
  }

  /* Short band label used by the KPI badge and the client badges. */
  function bandShort(band) {
    const b = String(band || '').toLowerCase();
    if (/6/.test(b)) return '6G';
    if (/5/.test(b)) return '5G';
    if (/2\.4/.test(b)) return '2.4G';
    return String(band || '').trim();
  }
  F.bandShort = bandShort;

  /* ---- hardware load bars: unified theme accent -------------------------
     All four bars (CPU / memory / disk / temperature) stay on --theme-primary
     so the lower half of the card reads as one system with the top icons, the
     connected-port cards and the left theme buttons.  Temperature uses a full
     0..100 °C scale: 50.0 °C fills exactly half the track.  Only a genuine
     overload is called out — value >=85 % (CPU/mem/disk) or temp >=80 °C — by
     tinting that row's numeric value and adding a discreet alert marker. */
  function loadAlertPct(v) { return v >= 85; }
  function loadAlertTemp(v) { return v >= 80; }

  function updateLoads(s) {
    const h = s.hw || {};
    const memPct = h.memTotal ? Math.round(h.memUsed / h.memTotal * 100) : 0;
    const diskPct = h.diskTotal ? Math.round(h.diskUsed / h.diskTotal * 100) : 0;
    const set = (key, pct, val, sub, alert) => {
      const o = loads[key]; if (!o) return;
      o.fill.style.width = F.pct(pct) + '%'; o.val.textContent = val;
      if (alert) o.val.dataset.alert = 'true'; else delete o.val.dataset.alert;
      if (sub && o.sub) o.sub.textContent = sub;
    };
    const cores = (s.board && s.board.cores) || 2;
    const arch = (s.board && s.board.arch) || 'x86_64';
    const cpu = h.cpu || 0;
    /* LEDE / classic firmware may expose no thermal sensor (backend sends
       the -1 sentinel).  Hide the gauge with a friendly placeholder instead
       of a misleading "0.0 °C".  Mirrors hasTemp() in 05-topbar.js. */
    const tempRaw = Number(h.temp);
    const hasTemp = isFinite(tempRaw) && tempRaw > 0;
    const temp = hasTemp ? tempRaw : 0;
    set('cpu', cpu, cpu.toFixed(1) + '%', F.fmt(F._('%s，%d 核'), arch, cores), loadAlertPct(cpu));
    set('mem', memPct, memPct + '%', h.memUsed + 'MB / ' + h.memTotal + 'MB', loadAlertPct(memPct));
    set('disk', diskPct, diskPct + '%', h.diskUsed + 'GB / ' + h.diskTotal + 'GB', loadAlertPct(diskPct));
    /* Full scale 100 °C: 50.0 °C fills exactly 50 % of the track. */
    set('temp', hasTemp ? Math.min(100, temp) : 0,
        hasTemp ? temp.toFixed(1) + ' °C' : F._('无传感器'), null, hasTemp && loadAlertTemp(temp));
  }

  function update() {
    const s = F.snapshot(); if (!s) return;
    updatePorts(s); updateLoads(s);
  }

  F.initHardware = function (mount) {
    mount.appendChild(hardwarePanel());
    update();
    document.addEventListener('flux:tick', update);
    document.addEventListener(F.Profiles ? F.Profiles.EVENT : 'flux:clientprofiles', update);
  };
})(window.Flux);
