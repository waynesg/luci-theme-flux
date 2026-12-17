<div align="center">

<img src="screenshots/preview-en.webp" alt="Flux — Precision Telemetry Theme for OpenWrt" width="100%">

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

- **Version:** `1.0.0`
- **License:** MIT (see [LICENSE](LICENSE))
- **Compatibility:** Verified on OpenWrt / ImmortalWrt **24.10** and OpenWrt **25.12** (user-tested); compatible but not individually tested on **23.05** and **snapshot**. **LEDE is not supported** — its feeds lack the `luci-lua-runtime` dependency, so `opkg` refuses to install. The dispatcher cookie-path patch applies only to `ucode` systems (24.10+).

> 中文文档：[README_zh.md](README_zh.md)

## ✨ Features

- **Full-Screen Telemetry Dashboard**: Mounted cleanly on the LuCI *Dashboard* menu entry while keeping native *Status › Overview* intact. Live WAN/LAN status, wireless radios (`iwinfo`), connected clients, conntrack, CPU/memory/temperature, NAT type, and system load averages — all via native `ubus` / `procfs`, gracefully degrading with `--` placeholders on hardware without radios or sensors.
- **Light & Dark Mode + Typography Customization**: High-contrast color tokens, compact/detailed KPI card layouts, customizable dual-color accents, monospace/geometric hostname fonts, and density scaling persisted in `/etc/config/flux`.
- **Smart Client Categorization**: Standardized single-color vector iconography powered by Simple Icons & Lucide across Wearables, PC & Storage, Gaming, AV & Smart Home, and major hardware Brands.
- **UCI-Persistent Settings Drawer**: Every preference is written through the `/cgi-bin/flux-settings` bridge into `/etc/config/flux`, surviving package upgrades and sysupgrade.
- **Performance & Auto-Reconnect**: Built-in `Page Visibility` background-tab sleep pauses polling when tabs are hidden to save router CPU cycles, paired with graceful auto-reconnect status indicators during network reloads.
- **Dual Template & Bilingual Support**: Ships both `ucode` (24.10 / 25.12+) and classic Lua (23.05) views with cache-busted assets (`?v=1.0.0`) and built-in English (`en`) & Simplified Chinese (`zh_Hans`) catalogs. LEDE is not supported.

## 📸 Screenshots

**Dashboard — dark mode (full page)**

<img src="screenshots/pc-dark.png" alt="Flux dashboard in dark mode" width="100%">

**Theme settings drawer — presets, dual-color engine, KPI cards**

<img src="screenshots/pc-theme-drawer.png" alt="Theme settings drawer" width="100%">

**Client detail drawer — per-device traffic and identity**

<img src="screenshots/pc-client-drawer.png" alt="Client detail drawer" width="100%">

## 📁 Repository Layout

| Path | Purpose |
| :--- | :--- |
| `src/js/`, `src/css/` | Frontend sources; bundled by `node build.js` into `flux.js` / `flux.css`. |
| `theme/` | Live install tree (templates, CGI bridges, UCI config, `uci-defaults`). |
| `po/` | Translation sources (`templates/flux.pot`, `en/`, `zh_Hans/`). |
| `tools/po2lmo.js` | Dependency-free PO→LMO compiler (LuCI 24.10+/25.12 hash-catalog format). |
| `build.js` | Generates the ready-to-package tree in `dist/luci-theme-flux/`. |
| `dist/luci-theme-flux/` | Packaging directory (generated locally; ignored by Git). |
| `screenshots/` | Preview banner and in-app screenshots used by the README. |

## 🛠️ Building

A fresh clone excludes compiled `.lmo` artifacts (`.gitignore`), so run `node build.js` once before packaging or deploying (no `npm install` required):

```sh
node build.js          # regenerate dist/luci-theme-flux/ and theme/ flat assets
```

To build an installable package, place `dist/luci-theme-flux/` into the OpenWrt buildroot as `feeds/luci/themes/luci-theme-flux/` (or `package/luci-theme-flux/`), then:

```sh
make menuconfig        # LuCI  > Themes  > luci-theme-flux
make package/luci-theme-flux/compile V=s
```

The SDK recompiles the PO catalogs itself (`PO = flux`) and installs `.lmo` files into `/usr/lib/lua/luci/i18n/`. The same `Makefile` produces a `.ipk` on 23.05/24.10 and an `.apk` on 25.12.

## 📦 Installation

Pick the section matching your firmware's package manager. Upload the package to `/tmp/` on the router first. Both English and Simplified Chinese catalogs are compiled into the main package (`/usr/lib/lua/luci/i18n/flux.en.lmo` and `flux.zh_Hans.lmo`); no separate language pack is needed, and the UI follows the system language selected in LuCI.

**OpenWrt 25.12+ (`apk`)**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.0.0-r1.apk
```

**OpenWrt / ImmortalWrt 23.05 / 24.10 (`opkg`)**

```sh
opkg install /tmp/luci-theme-flux_1.0.0-r1.ipk
```

Exact filenames depend on your SDK's package naming — use the `*.apk` / `*.ipk` it emits. On first install, the `uci-defaults` script registers the theme, writes a default `/etc/config/flux`, and points `luci.main.mediaurlbase` at `/luci-static/flux`. Uninstalling restores `mediaurlbase` to `/luci-static/bootstrap`, so LuCI never loses its styling.

## ⚙️ Configuration

Settings live in `/etc/config/flux` (section `theme 'global'`) and are edited from the in-app settings drawer, which writes through the `/cgi-bin/flux-settings` UCI bridge. The file is declared as a conffile and registered in `/etc/sysupgrade.conf`, so user choices survive both package upgrades and sysupgrade.

## 📄 License

MIT — see [LICENSE](LICENSE).
