<div align="center">

# luci-theme-flux

**Precision Instrument Aesthetics & Real-Time Telemetry Theme for OpenWrt LuCI**  
**面向 OpenWrt / ImmortalWrt / LEDE 的精密仪器美学与实时遥测 LuCI 主题**

[English](#english) | [简体中文](#简体中文)

</div>

---

<a id="english"></a>
## 🇬🇧 English

**luci-theme-flux** is a modern, responsive, telemetry-style dashboard theme built natively for OpenWrt LuCI. Powered by native CGI/ubus bridges with zero external plugin dependencies (no MaoFan/OAF required), it ships an industrial telemetry login terminal, live traffic/radio/client telemetry dashboards, smart client brand recognition, and a persistent settings drawer stored in `/etc/config/flux`.

- **Version:** `1.0.0`
- **License:** MIT (see [LICENSE](LICENSE))
- **Compatibility:** OpenWrt 23.05 / 24.10 (`opkg`, `.ipk`), OpenWrt 25.12+ (`apk`, `.apk`), ImmortalWrt, and LEDE (classic Lua templates).

### ✨ Features

- **Full-Screen Telemetry Dashboard**: Mounted cleanly on the LuCI *Dashboard* menu entry while keeping native *Status › Overview* intact.
- **4 Curated Login Panel Styles (`sysauth`)**: Switch between *Precision Flat*, *Flat Frosted*, *Liquid Glass*, and *Minimal HUD*, featuring an industrial telemetry terminal aesthetic, dynamic protocol-aware footer (TLS vs. local node), and full i18n support.
- **Light & Dark Mode + Typography Customization**: High-contrast color tokens, compact/detailed KPI card layouts, customizable accent colors, monospace/geometric hostname fonts, and density scaling persisted in `/etc/config/flux`.
- **Live Hardware & Network Telemetry**: Real-time WAN/LAN status, wireless radios (`iwinfo`), connected clients, conntrack, CPU/memory/temperature, NAT type, and proxy latency via native `ubus` / `procfs` — gracefully degrading with `--` placeholders on single-port, wireless-less, or sensor-less routers.
- **Smart Client Categorization**: Standardized single-color vector iconography powered by Simple Icons & Lucide across Wearables, PC & Storage, Gaming, AV & Smart Home, and major hardware Brands.
- **Performance & Auto-Reconnect**: Built-in `Page Visibility` background tab sleep pauses polling when tabs are hidden to save router CPU cycles, paired with graceful auto-reconnect status indicators during network reloads.
- **Dual Template & Bilingual Support**: Supports both `ucode` (24.10 / 25.12+) and classic Lua (23.05 / LEDE) views with cache-busted assets (`?v=1.0.0`) and built-in English (`en`) & Simplified Chinese (`zh_Hans`) catalogs.

### 📁 Repository Layout

| Path | Purpose |
| :--- | :--- |
| `src/js/`, `src/css/` | Frontend sources; bundled by `node build.js` into `flux.js` / `flux.css`. |
| `theme/` | Live install tree (templates, CGI bridges, UCI config, `uci-defaults`). |
| `po/` | Translation sources (`templates/flux.pot`, `en/`, `zh_Hans/`). |
| `tools/po2lmo.js` | Dependency-free PO→LMO compiler (LuCI 24.10+/25.12 hash-catalog format). |
| `build.js` | Generates the ready-to-package tree in `dist/luci-theme-flux/`. |
| `dist/luci-theme-flux/` | Packaging directory (generated locally; ignored by Git). |

### 🛠️ Building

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

### 📦 Installation

Pick the section matching your firmware's package manager. Upload the package to `/tmp/` on the router first. Both English and Simplified Chinese catalogs are compiled into the main package (`/usr/lib/lua/luci/i18n/flux.en.lmo` and `flux.zh_Hans.lmo`); no separate language pack is needed, and the UI follows the system language selected in LuCI.

**OpenWrt 25.12+ (`apk`)**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.0.0-r1.apk
```

**OpenWrt 23.05 / 24.10 / ImmortalWrt / LEDE (`opkg`)**

```sh
opkg install /tmp/luci-theme-flux_1.0.0-r1.ipk
```

Exact filenames depend on your SDK's package naming — use the `*.apk` / `*.ipk` it emits. On first install, the `uci-defaults` script registers the theme, writes a default `/etc/config/flux`, and points `luci.main.mediaurlbase` at `/luci-static/flux`. Uninstalling restores `mediaurlbase` to `/luci-static/bootstrap`, so LuCI never loses its styling.

### ⚙️ Configuration

Settings live in `/etc/config/flux` (section `theme 'global'`) and are edited from the in-app settings drawer, which writes through the `/cgi-bin/flux-settings` UCI bridge. The file is declared as a conffile and registered in `/etc/sysupgrade.conf`, so user choices survive both package upgrades and sysupgrade.

### 📄 License

MIT — see [LICENSE](LICENSE).

---

<a id="简体中文"></a>
## 🇨🇳 简体中文

**luci-theme-flux** 是一款为 OpenWrt LuCI 原生打造的现代化、响应式遥测风格仪表盘主题。基于原生 CGI/ubus 桥接，零外部插件依赖（无需 MaoFan/OAF），内置工业遥测终端登录页、实时流量/射频/客户端遥测面板、智能客户端品牌识别，以及持久化保存在 `/etc/config/flux` 的设置抽屉。

- **版本：** `1.0.0`
- **许可证：** MIT（见 [LICENSE](LICENSE)）
- **兼容性：** OpenWrt 23.05 / 24.10（`opkg`、`.ipk`）、OpenWrt 25.12+（`apk`、`.apk`）、ImmortalWrt，以及 LEDE（经典 Lua 模板）。

### ✨ 功能特性

- **全屏遥测仪表盘**：干净地挂载在 LuCI 的 *Dashboard* 菜单项上，同时保留原生 *状态 › 概览* 不变。
- **4 种精选登录面板样式（`sysauth`）**：可在 *精密扁平*、*扁平磨砂*、*液态玻璃*、*极简 HUD* 之间切换，具备工业遥测终端美学、按访问协议动态切换的底部状态栏（TLS 加密通道 / 本地节点），并完整支持 i18n。
- **明暗双模式 + 字体自定义**：高对比度配色令牌、紧凑/详细两种 KPI 卡片布局、可自定义强调色、等宽/几何主机名衬线字体，以及持久化到 `/etc/config/flux` 的密度缩放。
- **实时硬件与网络遥测**：通过原生 `ubus` / `procfs` 实时展示 WAN/LAN 状态、无线射频（`iwinfo`）、已连接客户端、连接跟踪、CPU/内存/温度、NAT 类型与代理延迟——在无无线、无传感器或单网口设备上以 `--` 占位符优雅降级。
- **智能客户端分类**：基于 Simple Icons 与 Lucide 的统一单色矢量图标，覆盖穿戴设备、电脑与存储、游戏主机、影音与智能家居，以及主流硬件品牌。
- **性能与自动重连**：内置 `Page Visibility` 后台标签页休眠，页面隐藏时暂停轮询以节省路由器 CPU；网络重载时提供优雅的自动重连状态提示。
- **双模板与双语支持**：同时支持 `ucode`（24.10 / 25.12+）与经典 Lua（23.05 / LEDE）视图，静态资源带版本号防缓存（`?v=1.0.0`），内置英文（`en`）与简体中文（`zh_Hans`）语言包。

### 📁 仓库结构

| 路径 | 用途 |
| :--- | :--- |
| `src/js/`、`src/css/` | 前端源码；由 `node build.js` 打包为 `flux.js` / `flux.css`。 |
| `theme/` | 实际安装树（模板、CGI 桥接、UCI 配置、`uci-defaults`）。 |
| `po/` | 翻译源文件（`templates/flux.pot`、`en/`、`zh_Hans/`）。 |
| `tools/po2lmo.js` | 零依赖 PO→LMO 编译器（LuCI 24.10+/25.12 哈希目录格式）。 |
| `build.js` | 生成 `dist/luci-theme-flux/` 下可直接打包的目录树。 |
| `dist/luci-theme-flux/` | 打包目录（本地生成；已被 Git 忽略）。 |

### 🛠️ 构建

全新克隆不包含编译好的 `.lmo` 文件（已由 `.gitignore` 过滤），因此打包或部署前先运行一次 `node build.js`（无需 `npm install`）：

```sh
node build.js          # 重新生成 dist/luci-theme-flux/ 与 theme/ 下的扁平资源
```

如需构建可安装包，将 `dist/luci-theme-flux/` 放入 OpenWrt 源码树的 `feeds/luci/themes/luci-theme-flux/`（或 `package/luci-theme-flux/`），然后执行：

```sh
make menuconfig        # LuCI  > Themes  > luci-theme-flux
make package/luci-theme-flux/compile V=s
```

SDK 会自行重新编译 PO 词条（`PO = flux`）并将 `.lmo` 文件安装到 `/usr/lib/lua/luci/i18n/`。同一个 `Makefile` 在 23.05/24.10 上产出 `.ipk`，在 25.12 上产出 `.apk`。

### 📦 安装

请根据固件所用的包管理器选择对应章节，并先将安装包上传到路由器的 `/tmp/` 目录。英文与简体中文语言包均已编译进主包（`/usr/lib/lua/luci/i18n/flux.en.lmo` 与 `flux.zh_Hans.lmo`），无需单独安装语言包；界面语言随 LuCI 中选择的系统语言自动切换。

**OpenWrt 25.12+（`apk`）**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.0.0-r1.apk
```

**OpenWrt 23.05 / 24.10 / ImmortalWrt / LEDE（`opkg`）**

```sh
opkg install /tmp/luci-theme-flux_1.0.0-r1.ipk
```

具体文件名取决于 SDK 的命名规则，请使用其产出的 `*.apk` / `*.ipk`。首次安装时，`uci-defaults` 脚本会注册主题、写入默认配置 `/etc/config/flux`，并将 `luci.main.mediaurlbase` 指向 `/luci-static/flux`。卸载时会自动将 `mediaurlbase` 回退为 `/luci-static/bootstrap`，确保 LuCI 不会失去样式而白屏。

### ⚙️ 配置

设置保存在 `/etc/config/flux`（`theme 'global'` 段），可通过应用内设置抽屉编辑，抽屉经由 `/cgi-bin/flux-settings` UCI 桥接写入。该文件已声明为 conffile 并登记到 `/etc/sysupgrade.conf`，因此用户设置在软件包升级与 sysupgrade 后均不会丢失。

### 📄 许可证

MIT —— 见 [LICENSE](LICENSE)。

> 中文独立阅读版见 [README_zh.md](README_zh.md)。
