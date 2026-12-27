<div align="center">

<img src="docs/screenshots/promo.png" alt="Flux — Precision Telemetry Theme for OpenWrt" width="100%">

# luci-theme-flux

**Precision Telemetry Theme for OpenWrt LuCI**

[简体中文](README_zh.md) · [English](README.md)

<p align="center">
  <a href="https://github.com/waynesg/luci-theme-flux/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/waynesg/luci-theme-flux/build.yml?branch=main&label=build&logo=github&cacheSeconds=60" alt="Build"></a>
  <a href="https://github.com/waynesg/luci-theme-flux/releases/latest"><img src="https://img.shields.io/github/v/release/waynesg/luci-theme-flux?label=release&color=blue&cacheSeconds=60" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/waynesg/luci-theme-flux?color=brightgreen&cacheSeconds=60" alt="License"></a>
  <a href="https://github.com/waynesg/luci-theme-flux/releases"><img src="https://img.shields.io/github/downloads/waynesg/luci-theme-flux/total?color=brightgreen&cacheSeconds=60" alt="Downloads"></a>
  <a href="https://github.com/waynesg/luci-theme-flux/stargazers"><img src="https://img.shields.io/github/stars/waynesg/luci-theme-flux?style=social&cacheSeconds=60" alt="Stars"></a>
</p>

</div>

---

**luci-theme-flux** is a modern, responsive, telemetry-style dashboard theme built natively for OpenWrt LuCI. Powered by native CGI/ubus bridges with zero external plugin dependencies, it ships live traffic/radio/client telemetry dashboards, smart client brand recognition, and a persistent settings drawer stored in `/etc/config/flux`.

- **Version:** `1.2.0`
- **License:** MIT (see [LICENSE](LICENSE))
- **Compatibility:** Verified on OpenWrt / ImmortalWrt **24.10** and OpenWrt **25.12** (user-tested); compatible but not individually tested on **23.05** and **snapshot**. **LEDE is not supported** — its feeds lack the `luci-lua-runtime` dependency, so `opkg` refuses to install. The dispatcher cookie-path patch applies only to `ucode` systems (24.10+).

> 中文文档：[README_zh.md](README_zh.md)

## ✨ Features

- **Full-Screen Telemetry Dashboard**: Mounted cleanly on the LuCI *Dashboard* menu entry while keeping native *Status › Overview* intact. Live WAN/LAN status, wireless radios (`iwinfo`), connected clients, conntrack, CPU/memory/temperature, NAT type, and a dual-frame native system-load panel — all via native `ubus` / `procfs`, gracefully degrading with `--` placeholders on hardware without radios or sensors. Port topology uses an aligned busbar with tiered link and flow cues.
- **Three Card Layouts, Strictly Isolated**: *Aggregate*, *Compact* and *Detailed* modes use completely separate layout rules. Aggregate mode presents four core KPI cards with secondary telemetry bands (latency/temperature history, reconnects, cached memory, active devices), a 20–90°C CPU temperature trend curve with an 85°C alert threshold, breathing current-value dot and true min–max annotation, plus a fixed structure whose card visibility and ordering are disabled in the settings drawer. Compact/Detailed rows flex to fill the available width after any card is hidden.
- **Light & Dark Mode + Scoped Typography**: High-contrast color tokens, customizable dual-color accents, density scaling and typography choices persisted in `/etc/config/flux`. The system font stack (`--font-system`) is global; the geometric display font (`--font-display`) applies only to the dashboard and brand/version capsule, while three dense areas (top KPI metrics, physical port tables and client rows) stay locked to a readable native stack with `tabular-nums`.
- **Seven-Column Client List & Docker Recognition**: Wide screens show Device, MAC Address, Access, Download, Upload, Today / 7-Day Traffic and Uptime, with persistent full-width tabular MAC (one-click copy), second-by-second in-place uptime updates, and a compact mobile card fallback. MACs matching `02:42:` are auto-labeled as Docker containers with a minimal line-art container/whale icon and a restrained `Docker` pill; DHCP lease names, user aliases and manual icon choices always take precedence.
- **Detail Drawers, Status Pills & Quiet Telemetry**: Slide-over drawers for interface details (link speed, duplex, addresses, TX power / noise) and per-client identity, traffic totals and uptime. The three status pills under a client's MAC (`Online/Offline`, `Wired/Wi-Fi`, `Static Lease/DHCP`) use generous `3px 10px` padding, `999px` radius and `11px` system sans-serif with room to breathe in both Chinese and English. Port tooltips share the live rate formatting of the main view and refresh with telemetry; idle `0 bps` devices draw a neutral baseline and muted readout.
- **Stable 7-Day Traffic Tooltip**: The 7-day bar chart patches bar heights and totals in place instead of rebuilding the DOM on every 1-second tick, keeping the hovered day, highlight band and tooltip alive across refreshes. The tooltip is an opaque HTML layer above the SVG (`z-index: 30`, `pointer-events: none`) that flips to the side of the hovered bar to stay clear of the bar and its total label in both light and dark modes.
- **Privacy by Default**: One tap in the header blurs public IP addresses and client MACs everywhere — including the client list MAC column, client detail subtitle and MAC copy pill — with hover-to-peek, click-to-reveal and copy-lock until revealed. Blur is purely visual (`filter: blur`) and never changes layout geometry.
- **Accordion Sidebar**: Native LuCI menu groups collapse/expand as accordions, auto-expanding the active group, remembering expanded groups and enforcing a single active highlight — all without a search overlay or extra chrome.
- **Smart Client Categorization**: Standardized single-color vector iconography powered by Simple Icons & Lucide across Wearables, PC & Storage, Gaming, AV & Smart Home, and major hardware Brands.
- **UCI-Persistent Settings Drawer**: Every preference is written through the `/cgi-bin/flux-settings` bridge into `/etc/config/flux`, surviving package upgrades and sysupgrade. Bilingual category headings, language-aware sizing and complete English / Simplified Chinese catalogs (including `zh_Hans`, `zh-cn` and `zh_cn` LMO aliases for LuCI's `zh-cn` locale).
- **In-App Update Check & One-Click Upgrade**: Checks jsDelivr `version.json` first (GitHub Releases API fallback) with a 12-hour cache, and upgrades `.ipk` / `.apk` directly through `/cgi-bin/flux-upgrade` with optional mirror prefixes and multi-source fallback.
- **Adaptive Physical Port Topology**: A six-port baseline drives `--port-scale` and `--port-gap` so RJ45 icons stay crisp from 2 to 12+ ports; 2-port layouts are centred to avoid stretching the busbar, while larger arrays wrap cleanly in both light and dark modes.
- **Performance & Auto-Reconnect**: Built-in `Page Visibility` background-tab sleep pauses polling when tabs are hidden to save router CPU cycles, paired with graceful auto-reconnect status indicators during network reloads.
- **Dual Template & Bilingual Support**: Ships both `ucode` (24.10 / 25.12+) and classic Lua (23.05) views with cache-busted assets (`?v=1.2.0`) and built-in English (`en`) & Simplified Chinese (`zh_Hans`) catalogs. LEDE is not supported.

## 📸 Screenshots

![Flux](docs/screenshots/promo.png)

### Dashboard — Dark (Aggregate)
![Dashboard Dark](docs/screenshots/dashboard-dark.png)

### Dashboard — Light
![Dashboard Light](docs/screenshots/dashboard-light.png)

### Physical Ports & Clients
![Ports and Clients](docs/screenshots/ports-clients-dark.png)

### Physical Ports & Clients — Light
![Ports and Clients Light](docs/screenshots/ports-clients-light.png)

### Clients — Light
![Clients Light](docs/screenshots/clients-light.png)

### Theme Settings
![Theme Settings](docs/screenshots/theme-settings.png)

### Client Details
![Client Details](docs/screenshots/client-details.png)

### Mobile
| Light | Dark |
|---|---|
| ![Mobile Light](docs/screenshots/mobile-light.png) | ![Mobile Dark](docs/screenshots/mobile-dark.png) |

### Mobile Ports — Light
![Mobile Ports Light](docs/screenshots/mobile-ports-light.png)

## 📁 Repository Layout

| Path | Purpose |
| :--- | :--- |
| `src/js/`, `src/css/` | Frontend sources; bundled by `node build.js` into `flux.js` / `flux.css`. |
| `theme/` | Live install tree (templates, CGI bridges, UCI config, `uci-defaults`). |
| `po/` | Translation sources (`templates/flux.pot`, `en/`, `zh_Hans/`). |
| `tools/po2lmo.js` | Dependency-free PO→LMO compiler (LuCI 24.10+/25.12 hash-catalog format). |
| `build.js` | Generates the ready-to-package tree in `dist/luci-theme-flux/`. |
| `dist/luci-theme-flux/` | Packaging directory (generated locally; ignored by Git). |
| `docs/screenshots/` | Promo banner and showcase screenshots used by this README. |
| `screenshots/` | Legacy preview assets retained for older documentation links. |

## 🛠️ Building

The repository root is a self-contained OpenWrt package (it ships a `Makefile`, pre-built asset bundles and compiled `.lmo` catalogs), so no Node.js build step is required to compile a firmware image. Just add the repo to your buildroot and select it:

```sh
# From your OpenWrt/ImmortalWrt source tree:
git clone https://github.com/waynesg/luci-theme-flux.git package/luci-theme-flux
# (or place it at feeds/luci/themes/luci-theme-flux and run ./scripts/feeds install luci-theme-flux)

make menuconfig        # LuCI  > Themes  > luci-theme-flux
make package/luci-theme-flux/compile V=s
```

The Makefile is based on the standard `rules.mk` + `package.mk` contract (not `luci.mk`), so it works across OpenWrt 23.05/24.10, ImmortalWrt and LEDE without depending on host `po2lmo` or a `src/` C-source directory. It emits a `.ipk` on 23.05/24.10 and an `.apk` on 25.12/snapshot (`PKGARCH:=all`, installable on any target).

For frontend development only, `node build.js` regenerates the flat `theme/htdocs/luci-static/flux/` bundles from the modular `src/` sources and the disposable `dist/` preview tree; it is not needed for package builds.

## 📦 Installation

Pick the section matching your firmware's package manager. Upload the package to `/tmp/` on the router first. Both English and Simplified Chinese catalogs are compiled into the main package (`/usr/lib/lua/luci/i18n/flux.en.lmo` and `flux.zh_Hans.lmo` / `flux.zh-cn.lmo` / `flux.zh_cn.lmo`); no separate language pack is needed, and the UI follows the system language selected in LuCI.

**OpenWrt 25.12+ (`apk`)**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.2.0-r1.apk
```

**OpenWrt / ImmortalWrt 23.05 / 24.10 (`opkg`)**

```sh
opkg install /tmp/luci-theme-flux_1.2.0-r1_all.ipk
```

Exact filenames depend on your SDK's package naming — use the `*.apk` / `*.ipk` it emits. On first install, the `uci-defaults` script registers the theme, writes a default `/etc/config/flux`, and points `luci.main.mediaurlbase` at `/luci-static/flux`. Uninstalling restores `mediaurlbase` to `/luci-static/bootstrap`, so LuCI never loses its styling.

## ⚙️ Configuration

Settings live in `/etc/config/flux` (section `theme 'global'`) and are edited from the in-app settings drawer, which writes through the `/cgi-bin/flux-settings` UCI bridge. The file is declared as a conffile and registered in `/etc/sysupgrade.conf`, so user choices survive both package upgrades and sysupgrade.

## 📄 License

MIT — see [LICENSE](LICENSE).
