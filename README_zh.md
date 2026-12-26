<div align="center">

<img src="screenshots/preview-zh.webp" alt="Flux — 面向 OpenWrt 的精密遥测主题" width="100%">

# luci-theme-flux

**面向 OpenWrt LuCI 的精密遥测主题**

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

**luci-theme-flux** 是一款为 OpenWrt LuCI 原生打造的现代化、响应式遥测风格仪表盘主题。基于原生 CGI/ubus 桥接，零外部插件依赖，内置实时流量/射频/客户端遥测面板、智能客户端品牌识别，以及持久化保存在 `/etc/config/flux` 的设置抽屉。

- **版本：** `1.1.2`
- **许可证：** MIT（见 [LICENSE](LICENSE)）
- **兼容性：** 已在 OpenWrt / ImmortalWrt **24.10** 与 OpenWrt **25.12**（用户实测）验证；**23.05** 与 **snapshot** 理论兼容但未逐一实测。**不支持 LEDE** —— 其软件源缺少 `luci-lua-runtime` 依赖，`opkg` 会拒绝安装。dispatcher cookie 路径补丁仅对 `ucode` 系统（24.10+）生效。

> 英文文档：[README.md](README.md)

## ✨ 功能特性

- **全屏遥测仪表盘**：干净地挂载在 LuCI 的 *Dashboard* 菜单项上，同时保留原生 *状态 › 概览* 不变。通过原生 `ubus` / `procfs` 实时展示 WAN/LAN 状态、无线射频（`iwinfo`）、已连接客户端、连接跟踪、CPU/内存/温度、NAT 类型与双层原生系统负载框——在无无线、无传感器或单网口设备上以 `--` 占位符优雅降级。网口拓扑采用对齐母线与分级链路/流向提示。
- **明暗双模式 + 字体自定义**：高对比度配色令牌、紧凑/详细两种 KPI 卡片布局、可自定义双色强调色、等宽/几何主机名字体，以及持久化到 `/etc/config/flux` 的密度缩放。
- **七列客户端列表与 Docker 识别**：宽屏展示设备、MAC 地址、接入方式、下载、上传、今日 / 近 7 天流量与在线时长；MAC 常驻完整等宽显示并支持一键复制，在线时长秒级原地更新，窄屏与手机端降级为紧凑卡片。`02:42:` 前缀的 MAC 自动识别为 Docker 容器，配以克制的线性集装箱/鲸鱼图标与轻量 `Docker` 胶囊；DHCP 租约名、用户别名与手动图标始终优先。
- **详情抽屉与静默遥测**：侧滑网络接口详情抽屉展示链路速率、双工模式、地址、发射功率 / 底噪等信息，客户端详情抽屉展示设备身份、累计收发与在线时长；端口提示框与主视图速率格式一致并随遥测刷新，闲置 `0 bps` 设备以中性基线与弱化读数呈现，不点亮强调色。
- **智能客户端分类**：基于 Simple Icons 与 Lucide 的统一单色矢量图标，覆盖穿戴设备、电脑与存储、游戏主机、影音与智能家居，以及主流硬件品牌。
- **UCI 持久化设置抽屉**：所有偏好均经 `/cgi-bin/flux-settings` 桥接写入 `/etc/config/flux`，在软件包升级与 sysupgrade 后依然保留。
- **应用内检查更新与一键升级**：优先读取 jsDelivr `version.json`（回退 GitHub Releases API），12 小时缓存；经 `/cgi-bin/flux-upgrade` 直接升级 `.ipk` / `.apk`，支持下载加速镜像前缀与多源回退。
- **自适应物理网口拓扑**：以 6 口为基准通过 `--port-scale` / `--port-gap` 缩放，2 口居中避免母线拉长，6 口以上自然换行，明暗双模式下 RJ45 图标始终锐利清晰。
- **性能与自动重连**：内置 `Page Visibility` 后台标签页休眠，页面隐藏时暂停轮询以节省路由器 CPU；网络重载时提供优雅的自动重连状态提示。
- **双模板与双语支持**：同时提供 `ucode`（24.10 / 25.12+）与经典 Lua（23.05）视图，静态资源带版本号防缓存（`?v=1.1.2`），内置英文（`en`）与简体中文（`zh_Hans`）语言包。不支持 LEDE。

## 📸 界面预览

**仪表盘 — 浅色模式**

<img src="screenshots/v112-zh-dashboard-light.jpg" alt="浅色模式仪表盘" width="100%">

**仪表盘 — 深色模式**

<img src="screenshots/v112-zh-dashboard-dark.jpg" alt="深色模式仪表盘" width="100%">

**主题设置抽屉 — 预设、双色引擎、KPI 卡片**

<img src="screenshots/v112-zh-theme-drawer.jpg" alt="主题设置抽屉" width="100%">

**终端详情抽屉 — 单设备流量与标识**

<img src="screenshots/v112-zh-client-drawer.jpg" alt="终端详情抽屉" width="100%">

## 📁 仓库结构

| 路径 | 用途 |
| :--- | :--- |
| `src/js/`、`src/css/` | 前端源码；由 `node build.js` 打包为 `flux.js` / `flux.css`。 |
| `theme/` | 实际安装树（模板、CGI 桥接、UCI 配置、`uci-defaults`）。 |
| `po/` | 翻译源文件（`templates/flux.pot`、`en/`、`zh_Hans/`）。 |
| `tools/po2lmo.js` | 零依赖 PO→LMO 编译器（LuCI 24.10+/25.12 哈希目录格式）。 |
| `build.js` | 生成 `dist/luci-theme-flux/` 下可直接打包的目录树。 |
| `dist/luci-theme-flux/` | 打包目录（本地生成；已被 Git 忽略）。 |
| `screenshots/` | README 使用的预览横幅与应用内截图。 |

## 🛠️ 构建

仓库根目录本身就是一个自包含的 OpenWrt 包（自带 `Makefile`、已打包的静态资源与编译好的 `.lmo` 语言包），因此编译固件**无需 Node.js 构建步骤**。只需把仓库加入源码树并选中：

```sh
# 在 OpenWrt/ImmortalWrt 源码树根目录执行：
git clone https://github.com/waynesg/luci-theme-flux.git package/luci-theme-flux
# （或放到 feeds/luci/themes/luci-theme-flux，再执行 ./scripts/feeds install luci-theme-flux）

make menuconfig        # LuCI  > Themes  > luci-theme-flux
make package/luci-theme-flux/compile V=s
```

该 `Makefile` 基于标准的 `rules.mk` + `package.mk` 契约（**不**依赖 `luci.mk`），因此可跨 OpenWrt 23.05/24.10、ImmortalWrt 与 LEDE 使用，不依赖宿主机的 `po2lmo`，也不需要 `src/` C 源码目录。它在 23.05/24.10 上产出 `.ipk`，在 25.12/snapshot 上产出 `.apk`（`PKGARCH:=all`，可安装于任意架构）。

仅当前端开发时才需要 `node build.js`：它从模块化的 `src/` 源码重新生成 `theme/htdocs/luci-static/flux/` 下的扁平资源与一次性的 `dist/` 预览树；打包固件时无需运行。

## 📦 安装

请根据固件所用的包管理器选择对应章节，并先将安装包上传到路由器的 `/tmp/` 目录。英文与简体中文语言包均已编译进主包（`/usr/lib/lua/luci/i18n/flux.en.lmo` 与 `flux.zh_Hans.lmo`），无需单独安装语言包；界面语言随 LuCI 中选择的系统语言自动切换。

**OpenWrt 25.12+（`apk`）**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.1.2-r1.apk
```

**OpenWrt / ImmortalWrt 23.05 / 24.10（`opkg`）**

```sh
opkg install /tmp/luci-theme-flux_1.1.2-r1_all.ipk
```

具体文件名取决于 SDK 的命名规则，请使用其产出的 `*.apk` / `*.ipk`。首次安装时，`uci-defaults` 脚本会注册主题、写入默认配置 `/etc/config/flux`，并将 `luci.main.mediaurlbase` 指向 `/luci-static/flux`。卸载时会自动将 `mediaurlbase` 回退为 `/luci-static/bootstrap`，确保 LuCI 不会失去样式而白屏。

## ⚙️ 配置

设置保存在 `/etc/config/flux`（`theme 'global'` 段），可通过应用内设置抽屉编辑，抽屉经由 `/cgi-bin/flux-settings` UCI 桥接写入。该文件已声明为 conffile 并登记到 `/etc/sysupgrade.conf`，因此用户设置在软件包升级与 sysupgrade 后均不会丢失。

## 📄 许可证

MIT —— 见 [LICENSE](LICENSE)。
