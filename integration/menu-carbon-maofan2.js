'use strict';
'require baseclass';
'require ui';
'require session';
'require rpc';
'require fs';
'require poll';
'require carbon.traffic as traffic';

/* Optional legacy dashboard ubus declarations.  These are only called when
   an optional legacy dashboard app happens to be installed; a clean Flux
   install never touches them. */
const mfSnapshot = rpc.declare({ object: 'maofan', method: 'snapshot', params: [ 'history' ], expect: {} });
const mfConnections = rpc.declare({ object: 'maofan', method: 'connections', params: [ 'ip', 'proto', 'state', 'q', 'limit' ], expect: {} });
const mfDeviceSave = rpc.declare({ object: 'maofan', method: 'device_save', params: [ 'mac', 'name', 'icon', 'access' ], expect: {} });
const mfStaticIpGet = rpc.declare({ object: 'maofan', method: 'static_ip_get', params: [ 'mac' ], expect: {} });
const mfStaticIpSave = rpc.declare({ object: 'maofan', method: 'static_ip_save', params: [ 'mac', 'action', 'ip', 'name', 'gateway_mode', 'dns_mode', 'dns' ], expect: {} });
const mfSettingsSave = rpc.declare({ object: 'maofan', method: 'settings_save', params: [ 'wan', 'nav_layout', 'temp_layout', 'brand_title', 'wallpaper_mode', 'update_check' ], expect: {} });
const mfUpgradeStart = rpc.declare({ object: 'maofan', method: 'upgrade_start', params: [ 'use_mirror', 'target' ], expect: {} });
const mfUpgradeStatus = rpc.declare({ object: 'maofan', method: 'upgrade_status', expect: {} });
const mfNat = rpc.declare({ object: 'maofan', method: 'nat_start', expect: {} });
const mfReboot = rpc.declare({ object: 'system', method: 'reboot', expect: {} });

/*
 * Carbon — LuCI glue.
 * Reads LuCI's menu tree, renders the sidebar / tab bar and mounts the
 * dashboard on Status → Overview. Everything visual lives in carbon.js.
 * All calls below are read-only, except the interface language switch.
 */

const callBoard = rpc.declare({ object: 'system', method: 'board', expect: { '': {} } });
const callInfo = rpc.declare({ object: 'system', method: 'info', expect: { '': {} } });
const callIfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { 'interface': [] } });
const callDevice = rpc.declare({ object: 'network.device', method: 'status', params: [ 'name' ], expect: { '': {} } });
const callNetDevs = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices', expect: { '': {} } });
const callLeases = rpc.declare({ object: 'luci-rpc', method: 'getDHCPLeases', expect: { '': {} } });
const callWireless = rpc.declare({ object: 'network.wireless', method: 'status', expect: { '': {} } });
const callHostHints = rpc.declare({ object: 'luci-rpc', method: 'getHostHints', expect: { '': {} } });
const callAssoc = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: [ 'device' ], expect: { results: [] } });
const callUciGet = rpc.declare({ object: 'uci', method: 'get', params: [ 'config', 'section' ], expect: { values: {} } });
const callUciSet = rpc.declare({ object: 'uci', method: 'set', params: [ 'config', 'section', 'values' ] });
const callUciCommit = rpc.declare({ object: 'uci', method: 'commit', params: [ 'config' ] });
const callSetDashboard = rpc.declare({
	object: 'luci.carbon_update', method: 'set_dashboard',
	params: [ 'action', 'hero', 'sections', 'monitor', 'tiles', 'details' ],
	expect: { '': {} }, raise: true
});

/*
 * Interface language: lists the installed LuCI catalogues (luci.languages)
 * and writes luci.main.lang — exactly what System → System → Language does —
 * then the page reloads. English is built in; "auto" follows the browser.
 */
const nativeName = (label, code) => String(label || code).replace(/\s*\(.*\)\s*$/, '') || code;
const shortName = (code, zhCount) => {
	if (/^zh/i.test(code))
		return zhCount > 1 ? (/hant|tw|hk|mo/i.test(code) ? '繁' : '简') : '中';
	return code.slice(0, 2).toUpperCase();
};
const language = {
	current: document.documentElement.getAttribute('lang') || 'en',
	load: () => Promise.all([
		callUciGet('luci', 'languages').catch(() => ({})),
		callUciGet('luci', 'main').catch(() => ({}))
	]).then(([langs, main]) => {
		const codes = Object.keys(langs || {}).filter((k) => k.charAt(0) !== '.' && k !== 'en' && /^[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,8})?$/.test(k)).sort();
		const zhCount = codes.filter((k) => /^zh/i.test(k)).length;
		const options = [{ code: 'en', label: 'English', short: 'EN' }].concat(codes.map((k) => ({
			code: k, label: nativeName(langs[k], k), short: shortName(k, zhCount)
		})));
		const lang = main && main.lang;
		return { options: options, selected: (lang && (lang === 'auto' || options.some((o) => o.code === lang))) ? lang : 'auto' };
	}),
	set: (code) => language.load().then((info) => {
		if (code !== 'auto' && !info.options.some((o) => o.code === code))
			throw new Error('Language not installed: ' + code);

		return callUciSet('luci', 'main', { lang: code });
	}).then((rc) => {
		if (typeof rc === 'number' && rc !== 0)
			throw new Error('uci set failed: ' + rc);

		return callUciCommit('luci');
	}).then((rc) => {
		if (typeof rc === 'number' && rc !== 0)
			throw new Error('uci commit failed: ' + rc);
	})
};

/* system.info mixes sysinfo() and /proc/meminfo, which can describe different
 * memory limits under LXC/lxcfs. Keep all memory fields in the proc view. */
function readMemoryInfo(text) {
	if (typeof text !== 'string') return null;
	const values = {};
	text.split('\n').forEach((line) => {
		const match = line.match(/^(MemTotal|MemFree|MemAvailable|Buffers|Cached|Shmem|SwapTotal|SwapFree):\s+(\d+)\s+kB\s*$/);
		if (!match) return;
		const bytes = Number(match[2]) * 1024;
		if (Number.isSafeInteger(bytes)) values[match[1]] = bytes;
	});
	if (!(values.MemTotal > 0) || values.MemFree == null) return null;
	const memory = {
		total: values.MemTotal,
		free: values.MemFree,
		buffered: values.Buffers || 0,
		cached: values.Cached || 0,
		shared: values.Shmem || 0
	};
	/* Leave available absent on older kernels so the dashboard uses
	 * free + buffered + cached, rather than treating cache as used. */
	if (values.MemAvailable != null) memory.available = values.MemAvailable;
	const result = { memory: memory };
	if (values.SwapTotal != null && values.SwapFree != null)
		result.swap = { total: values.SwapTotal, free: values.SwapFree };
	return result;
}

const provider = {
	board: () => callBoard().then((r) => (r && r.hostname) ? r : null),
	info: () => Promise.all([
		callInfo(),
		fs.read('/proc/meminfo').catch(() => null)
	]).then(([r, text]) => {
		if (!r || !(r.memory || r.uptime != null)) return null;
		const meminfo = readMemoryInfo(text);
		return meminfo ? Object.assign({}, r, meminfo) : r;
	}),
	cpuStat: () => fs.read('/proc/stat'),
	interfaces: () => callIfaces().then((r) => (Array.isArray(r) && r.length) ? r : null),
	devStats: (dev, alt) => callDevice(dev).then((r) => {
		if (r && r.statistics && r.statistics.rx_bytes != null)
			return r.statistics;

		return callNetDevs().then((all) => {
			const d = (all && (all[dev] || (alt && all[alt]))) || null;
			return (d && d.stats) ? d.stats : null;
		});
	}),
	netDevices: () => callNetDevs().then((r) => (r && typeof r === 'object' && Object.keys(r).length) ? r : null),
	leases: () => callLeases().then((r) => (r && Array.isArray(r.dhcp_leases)) ? r : null),
	wireless: () => callWireless(),
	hostHints: () => callHostHints(),
	/* associated Wi‑Fi stations of the given AP interfaces */
	stations: (ifnames) => Promise.all((ifnames || []).map((dev) => callAssoc(dev)
		.then((list) => Array.isArray(list) ? list.map((st) => Object.assign({ ifname: dev }, st)) : null)
		.catch(() => null))).then((lists) => {
		/* every call refused (e.g. a session from before an upgrade): unknown, not "none" */
		if (lists.length && lists.every((l) => l === null)) return null;
		return [].concat.apply([], lists.filter(Boolean));
	}),
	neighbors: () => fs.read('/proc/net/arp'),
	deviceTraffic: () => traffic.read(document.querySelector('.cb-app')?.dataset.trafficSource === 'nftables' ? 'nftables' : 'nlbwmon'),
	conntrack: () => Promise.all([
		fs.read('/proc/sys/net/netfilter/nf_conntrack_count'),
		fs.read('/proc/sys/net/netfilter/nf_conntrack_max').catch(() => null)
	]),
	temperatures: () => (sensors || (sensors = findSensors())).then((list) => Promise.all(list.map((s) =>
		fs.read(s.path).then((v) => ({ name: s.name, value: parseInt(v, 10) })).catch(() => null)
	))).then((r) => r.filter((x) => x && x.value > -40000 && x.value < 200000))
};

/*
 * Temperature sensors: every thermal zone plus the first input of each hwmon
 * device (CPU, SoC, Wi‑Fi chips, x86 coretemp …). Discovered once per page.
 * Sessions from before an upgrade may only be allowed to read zone 0.
 * rpcd (since 2026-07) re-checks the ACL against the symlink target, so the
 * ACL lists both the /sys/class/… links and their /sys/devices/… targets.
 */
let sensors = null;
const listNames = (dir, pattern) => L.resolveDefault(fs.list(dir), []).then((entries) =>
	(entries || []).map((e) => e.name).filter((n) => pattern.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
const readName = (path, fallback) => L.resolveDefault(fs.read(path), '').then((v) => String(v || '').trim() || fallback);
function findSensors() {
	const thermal = listNames('/sys/class/thermal', /^thermal_zone\d+$/).then((zones) => Promise.all(zones.slice(0, 8).map((z) =>
		readName('/sys/class/thermal/' + z + '/type', z).then((name) => ({ name: name, path: '/sys/class/thermal/' + z + '/temp' })))));
	const hwmon = listNames('/sys/class/hwmon', /^hwmon\d+$/).then((devs) => Promise.all(devs.slice(0, 8).map((d) =>
		listNames('/sys/class/hwmon/' + d, /^temp\d+_input$/).then((inputs) => inputs.length ? readName('/sys/class/hwmon/' + d + '/name', d)
			.then((name) => ({ name: name, path: '/sys/class/hwmon/' + d + '/' + inputs[0] })) : null))));
	return Promise.all([thermal, hwmon]).then((r) => {
		const seen = {}, list = [];
		r[0].concat(r[1]).forEach((s) => {
			const key = s && s.name.toLowerCase().replace(/[^a-z0-9]/g, '');
			if (s && !seen[key]) { seen[key] = true; list.push(s); }
		});
		return list.length ? list : [{ name: '', path: '/sys/class/thermal/thermal_zone0/temp' }];
	});
}

return baseclass.extend({
	language: language,

	__init__() {
		const version = window.Carbon && window.Carbon.version;
		if (version && session.getLocalData('carbon-menu-version') !== version) {
			ui.menu.flushCache();
			// LuCI's flushCache clears session data only. Its instance may already
			// hold the old tree when the theme menu is instantiated.
			ui.menu.menu = null;
		}
		return ui.menu.load().then((tree) => {
			this.render(tree);
			if (version) session.setLocalData('carbon-menu-version', version);
		});
	},

	render(tree) {
		const C = window.Carbon;
		const roots = ui.menu.getChildren(tree);
		const reqRoot = L.env.requestpath.length ? L.env.requestpath[0] : null;
		const root = roots.filter((c) => c.name === reqRoot)[0] || roots[0];

		/* Restore the normal Carbon chrome on every navigation.  The flux
		   full-screen dashboard adds body.flux-fullscreen; leaving that page
		   must bring the sidebar / toolbar back for every other view. */
		document.body.classList.remove('flux-fullscreen');

		/* Under the Flux *theme* the chrome IS the theme, so never cover the
		   viewport with the full-screen telemetry iframe.  Carbon/MaoFan keep
		   the original full-screen dashboard behaviour unchanged. */
		const isFluxTheme = document.body.classList.contains('flux-theme');
		if (isFluxTheme) {
			const oldShell = document.getElementById('flux-shell');
			if (oldShell) oldShell.remove();
			const viewNode = document.getElementById('view');
			if (viewNode) viewNode.style.display = '';
		}

		if (!C || !root)
			return;

		/* Pro mode only: pin the mode so the sidebar always renders the
		   full grouped menu, and hide the Simple/Pro switch in the UI. */
		if (C.mode && typeof C.mode.get === 'function') {
			C.mode.get = function() { return 'pro'; };
			C.mode.set = function() {};
		}

		const categories = ui.menu.getChildren(root).map((cat) => ({
			name: cat.name,
			title: _(cat.title),
			path: root.name + '/' + cat.name,
			url: L.url(root.name, cat.name),
			children: ui.menu.getChildren(cat).map((ch) => ({
				name: ch.name,
				title: C.t(_(ch.title)),
				path: root.name + '/' + cat.name + '/' + ch.name,
				url: L.url(root.name, cat.name, ch.name)
			}))
		}));

		const known = {};
		categories.forEach((c) => {
			known[c.path] = c;
			c.children.forEach((ch) => { known[ch.path] = ch; });
		});

		/* Sidebar footer (language switcher + logout link) is intentionally left
		   empty: the language switch is removed and logout moves to the toolbar. */
		C.initShell({
			logoutUrl: null,
			language: null
		});

		C.renderNav({
			root: root.name,
			categories: categories,
			activePath: L.env.dispatchpath,
			url: (p) => L.url(p)
		});

		/* the theme's GitHub shortcut becomes the logout shortcut */
		this.replaceGithubWithLogout(known[root.name + '/logout'] ? L.url(root.name, 'logout') : null);

		/* Flux theme: a visible shortcut to the standalone telemetry screen */
		if (isFluxTheme)
			this.addFluxScreenShortcut();

		/* toolbar title: Category › Page.
		   Two-level pages (e.g. the dashboard) resolve cat and page to the
		   same node; use "Overview" as the leaf crumb instead of repeating. */
		const dp = L.env.dispatchpath;
		const cat = known[dp.slice(0, 2).join('/')];
		const page = known[dp.slice(0, 3).join('/')];
		const crumbs = [ cat && cat.title ];
		if (page && page !== cat)
			crumbs.push(page.title);
		else if (page)
			crumbs.push(_('Overview'));
		C.setTitle(crumbs);

		/* third level and below → segmented tab bar */
		if (dp.length >= 3) {
			let node = tree, url = '';
			for (let i = 0; i < 3 && node; i++) {
				node = node.children[dp[i]];
				url = url + (url ? '/' : '') + dp[i];
			}
			if (node)
				this.renderTabMenu(node, url);
		}

		/* Flux dashboard lives at admin/dashboard (the renamed "仪表盘" menu
		 * item) but also keep the legacy Carbon status/overview path working.
		 * Only for the Carbon/MaoFan themes — the Flux theme shows the real
		 * LuCI views inside its own chrome instead. */
		const dashPath = dp.join('/');
		if (!isFluxTheme && (dashPath === root.name + '/status/overview' ||
		    dashPath === root.name + '/dashboard' ||
		    dashPath === 'admin/dashboard'))
			this.mountDashboard(root.name, known);
	},

	/* Swap the built-in GitHub shortcut in the toolbar for a logout shortcut,
	   keeping the same icon-button styling. Retries in case the theme adds the
	   shortcut after our render pass. */
	replaceGithubWithLogout(logoutUrl) {
		const svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" '
			+ 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
			+ '<path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14"/>'
			+ '<path d="M10 8l-4 4 4 4M6 12h10"/></svg>';

		const swap = () => {
			const gh = document.querySelector('.cb-toolbar .cb-github');
			if (!gh)
				return false;

			if (!logoutUrl) {
				gh.remove();
				return true;
			}

			const a = E('a', {
				'class': 'cb-github cb-logout-top',
				'href': logoutUrl,
				'title': _('Log out'),
				'aria-label': _('Log out')
			});
			a.innerHTML = svg;
			gh.replaceWith(a);
			return true;
		};

		if (swap())
			return;

		const mo = new MutationObserver(() => {
			if (swap())
				mo.disconnect();
		});
		mo.observe(document.body, { childList: true, subtree: true });
		window.setTimeout(() => mo.disconnect(), 8000);
	},

	/* When the Flux theme is active, keep every LuCI view visible in its own
	   chrome and expose the standalone telemetry screen as a shortcut. */
	addFluxScreenShortcut() {
		const bar = document.querySelector('.cb-toolbar');
		if (!bar || document.getElementById('cb-flux-screen'))
			return;

		const a = E('a', {
			'id': 'cb-flux-screen',
			'class': 'cb-flux-screen',
			'href': '/luci-static/flux/preview.html?v=20261211-27',
			'target': '_blank',
			'rel': 'noreferrer',
			'title': '打开 Flux 遥测大屏',
			'aria-label': '打开 Flux 遥测大屏'
		});
		a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
			+ 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
			+ '<path d="M3 17l5-5 4 3 6-7"/><path d="M14 8h4v4"/></svg>'
			+ '<span>FLUX 大屏</span>';
		bar.insertBefore(a, bar.querySelector('#indicators'));
	},

	renderTabMenu(tree, url, level) {
		const container = document.querySelector('#tabmenu');
		const ul = E('ul', { 'class': 'tabs' });
		const children = ui.menu.getChildren(tree);
		let activeNode = null;

		children.forEach((child) => {
			const isActive = (L.env.dispatchpath[3 + (level || 0)] == child.name);
			const className = 'tabmenu-item-%s %s'.format(child.name, isActive ? 'active' : '');

			ul.appendChild(E('li', { 'class': className }, [
				E('a', { 'href': L.url(url, child.name), 'aria-current': isActive ? 'page' : null }, [ _(child.title) ])
			]));

			if (isActive)
				activeNode = child;
		});

		if (ul.children.length == 0 || !container)
			return E([]);

		container.appendChild(ul);
		container.style.display = '';

		if (activeNode)
			this.renderTabMenu(activeNode, url + '/' + activeNode.name, (level || 0) + 1);

		return ul;
	},

	mountDashboard(rootName, known) {
		const main = document.getElementById('maincontent');
		const view = document.getElementById('view');
		if (!main)
			return;

		/* === Flux full-screen dashboard (default) ===
		   Embed the standalone flux app so its own sidebar / theme engine /
		   event loop stay fully isolated from LuCI.  The legacy ?mf=1 fallback
		   is only meaningful when that optional app is installed. */
		const forceMaoFan = /(?:^|[?&])mf=1(?:&|$)/.test(window.location.search);
		if (!forceMaoFan && window.FLUX_DASHBOARD !== false) {
			const oldDash = document.getElementById('cb-dashboard');
			if (oldDash) oldDash.remove();
			/* Keep #view in the DOM — LuCI's view lifecycle still references it
			   after render().  Hide it instead of clearing main.innerHTML. */
			if (view) view.style.display = 'none';
			document.body.classList.add('flux-fullscreen');
			const prev = document.getElementById('flux-shell');
			if (prev) prev.remove();

			const shell = document.createElement('div');
			shell.id = 'flux-shell';
			/* slim exit bar so the user can get back to the normal LuCI UI */
			const bar = document.createElement('div');
			bar.id = 'flux-exitbar';
			bar.innerHTML = '<a href="' + L.url(rootName, 'status') + '">← 返回 LuCI</a>'
				+ '<span>Flux 遥测仪表盘</span>';
			/* Only offer the legacy dashboard fallback when that optional app is
			   actually installed.  Probe its ubus object; on a clean install the
			   link stays hidden so there is no dead "MaoFan 版" entry. */
			L.resolveDefault(mfSnapshot(false), null).then((snap) => {
				if (snap) {
					const mfLink = document.createElement('a');
					mfLink.href = window.location.pathname + '?mf=1';
					mfLink.textContent = '旧版仪表盘';
					bar.appendChild(mfLink);
				}
			}).catch(() => {});
			shell.appendChild(bar);

			const frame = document.createElement('iframe');
			frame.id = 'flux-frame';
			frame.src = '/luci-static/flux/preview.html?v=20261211-27';
			frame.setAttribute('title', 'Flux Telemetry Dashboard');
			frame.style.cssText = 'width:100%;border:0;display:block;background:transparent';
			shell.appendChild(frame);
			main.appendChild(shell);
			return;
		}

		const link = (p) => known[rootName + '/' + p] ? L.url(rootName, p) : null;
		const resolveUrl = (candidates, fallback) => {
			for (const c of candidates) {
				if (known[rootName + '/' + c])
					return L.url(rootName, c);
			}
			return fallback ? L.url(fallback) : L.url(rootName, fallback || '');
		};

		/* Hide Carbon's native widgets and LuCI's own status page so the
		   MaoFan dashboard is the only content on Status → Overview. */
		const old = document.getElementById('cb-dashboard');
		if (old) old.remove();
		if (view) view.style.display = 'none';

		const host = E('div', { 'id': 'mf-dash-host' });
		main.insertBefore(host, (view && view.parentNode === main) ? view : null);

		/* Pause LuCI's poll loop: the MaoFan dashboard runs its own refresh. */
		if (typeof poll !== 'undefined' && poll.active())
			poll.stop();

		L.require('maofan.dashboard').then((dashboard) => {
			const start = () => dashboard.mount(host, {
				snapshot: (includeHistory) => mfSnapshot(!!includeHistory),
				connections: (opts) => {
					opts = opts || {};
					return mfConnections(opts.ip || '', opts.proto || '', opts.state || '', opts.q || '', opts.limit || 200);
				},
				deviceSave: (mac, name, icon, access) => mfDeviceSave(mac || '', name || '', icon || 'auto', access || 'auto'),
				staticIpGet: (mac) => mfStaticIpGet(mac || ''),
				staticIpSave: (opts) => {
					opts = opts || {};
					return mfStaticIpSave(opts.mac || '', opts.action || 'save', opts.ip || '', opts.name || '',
						opts.gateway_mode || 'inherit', opts.dns_mode || 'inherit', opts.dns || '');
				},
				settingsSave: (opts) => {
					opts = opts || {};
					return mfSettingsSave(opts.wan != null ? String(opts.wan) : 'auto',
						opts.nav_layout === 'top' ? 'top' : 'side',
						opts.temp_layout === 'stack' ? 'stack' : 'grid',
						opts.brand_title != null ? String(opts.brand_title) : '',
						opts.wallpaper_mode != null ? String(opts.wallpaper_mode) : 'bing',
						opts.update_check !== false);
				},
				dhcpUrl: link('network/dhcp'),
				deviceGatewayUrl: link('network/device-gateway'),
				urls: {
					wireless: link('network/wireless'),
					network: link('network/network'),
					firewall: link('network/firewall'),
					syslog: resolveUrl(['status/logs/syslog', 'status/logs', 'status/syslog'], 'admin/status/syslog'),
					software: resolveUrl(['system/package-manager', 'system/opkg'], 'admin/system/package-manager')
				},
				upgradeStart: (opts) => {
					opts = opts || {};
					return mfUpgradeStart(opts.use_mirror !== false, opts.target ? String(opts.target) : '');
				},
				upgradeStatus: () => mfUpgradeStatus(),
				nat: mfNat,
				reboot: () => new Promise((resolve, reject) => {
					ui.showModal('重启路由器', [
						E('p', {}, '重启期间网络会暂时断开，确定继续吗？'),
						E('div', { 'class': 'right' }, [
							E('button', { 'class': 'btn', click: () => { ui.hideModal(); resolve(false); } }, '取消'),
							E('button', { 'class': 'btn cbi-button-negative', click: () => {
								ui.hideModal();
								mfReboot().then(() => { ui.awaitReconnect(); resolve(true); }, reject);
							} }, '确定重启')
						])
					]);
				})
			});

			/* maofan.snapshot only reports the hardware model, so fetch the
			   board info once and let the headline show the router hostname. */
			L.resolveDefault(callBoard(), {}).then((board) => {
				if (board && board.hostname)
					window.__mfHostname = board.hostname;
			}).catch(() => {}).then(start);
		}).catch((err) => {
			host.appendChild(E('div', { 'class': 'mf-dash-error' },
				'仪表盘加载失败：' + String(err && err.message || err)));
		});
	},

	gatePoll(open) {
		this.detailsOpen = !!open;
		if (open) {
			if (!poll.active())
				poll.start();
		}
		else if (poll.active()) {
			poll.stop();
			/* our dashboard keeps updating, so a "Paused" badge would mislead */
			if (typeof ui.hideIndicator === 'function')
				ui.hideIndicator('poll-status');
		}
	}
});
