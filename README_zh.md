<div align="center">

<img src="docs/screenshots/promo.png" alt="Flux — 面向 OpenWrt 的精密遥测主题" width="100%">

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

- **版本：** `1.2.0`
- **许可证：** MIT（见 [LICENSE](LICENSE)）
- **兼容性：** 已在 OpenWrt / ImmortalWrt **24.10** 与 OpenWrt **25.12**（用户实测）验证；**23.05** 与 **snapshot** 理论兼容但未逐一实测。**不支持 LEDE** —— 其软件源缺少 `luci-lua-runtime` 依赖，`opkg` 会拒绝安装。dispatcher cookie 路径补丁仅对 `ucode` 系统（24.10+）生效。

> 英文文档：[README.md](README.md)

## ✨ 功能特性

- **全屏遥测仪表盘**：干净地挂载在 LuCI 的 *Dashboard* 菜单项上，同时保留原生 *状态 › 概览* 不变。通过原生 `ubus` / `procfs` 实时展示 WAN/LAN 状态、无线射频（`iwinfo`）、已连接客户端、连接跟踪、CPU/内存/温度、NAT 类型与双层原生系统负载框——在无无线、无传感器或单网口设备上以 `--` 占位符优雅降级。网口拓扑采用对齐母线与分级链路/流向提示。
- **三种卡片布局，规则彻底隔离**：「聚合 / 紧凑 / 详细」各自使用独立的布局规则。聚合模式以四张核心卡配次级遥测区（延迟 / 温度历史、重连次数、缓存内存、活跃设备），CPU 温度曲线采用 20–90°C 量程、85° 告警虚线、当前温度呼吸辉光点与真实 min–max 标注；其结构固定，设置抽屉中的卡片显隐与上下排序均真禁用。紧凑 / 详细模式在隐藏末尾卡片后按实际数量等宽铺满。
- **明暗双模式 + 作用域字体层级**：高对比度配色令牌、可自定义双色强调色与密度缩放，均持久化至 `/etc/config/flux`。系统原生字体栈（`--font-system`）全局生效；几何展示字体（`--font-display`）仅作用于仪表盘与品牌 / 版本胶囊；顶栏 KPI 数值、物理网口表格与客户端列表三处密集区始终锁定易读原生字体并启用 `tabular-nums`。
- **七列客户端列表与 Docker 识别**：宽屏展示设备、MAC 地址、接入方式、下载、上传、今日 / 近 7 天流量与在线时长；MAC 常驻完整等宽显示并支持一键复制，在线时长秒级原地更新，窄屏与手机端降级为紧凑卡片。`02:42:` 前缀的 MAC 自动识别为 Docker 容器，配以克制的线性集装箱/鲸鱼图标与轻量 `Docker` 胶囊；DHCP 租约名、用户别名与手动图标始终优先。
- **详情抽屉、状态胶囊与静默遥测**：侧滑网络接口详情抽屉展示链路速率、双工模式、地址、发射功率 / 底噪等信息，客户端详情抽屉展示设备身份、累计收发与在线时长；MAC 下方三个状态胶囊（`在线/离线`、`有线/Wi-Fi`、`静态租约/动态分配`）采用 `3px 10px` 内边距、`999px` 圆角与 `11px` 无衬线字体，中英文均留白均匀不贴边；端口提示框与主视图速率格式一致并随遥测刷新，闲置 `0 bps` 设备以中性基线与弱化读数呈现。
- **稳定的 7 天流量浮窗**：7 天柱状图在每秒刷新时原地更新柱高与柱顶数值，不再销毁重建 DOM，悬停日、高亮带与浮窗持续稳定；浮窗为 SVG 之上的不透明独立 HTML 层（`z-index: 30`、`pointer-events: none`），根据悬停柱位置自动左右避让，明暗双模式下均不压柱形或柱顶总流量文字。
- **默认隐私防护**：顶栏一键同时模糊公网 IP 与客户端 MAC —— 覆盖客户端列表 MAC 列、终端详情副标题与 MAC 复制胶囊，支持悬停临时查看、点击单个显形，未显形前锁定复制；`filter: blur` 纯视觉处理，不改变任何布局几何。
- **手风琴侧边栏**：原生 LuCI 菜单分组支持折叠 / 展开，自动展开当前所在分组、记忆展开状态并保持唯一高亮，不增加搜索浮层与多余装饰。
- **智能客户端分类**：基于 Simple Icons 与 Lucide 的统一单色矢量图标，覆盖穿戴设备、电脑与存储、游戏主机、影音与智能家居，以及主流硬件品牌。
- **UCI 持久化设置抽屉**：所有偏好均经 `/cgi-bin/flux-settings` 桥接写入 `/etc/config/flux`，在软件包升级与 sysupgrade 后依然保留。分类标题按中英文分别校准字号，提供完整英文 / 简体中文语言包（含 `zh_Hans`、`zh-cn`、`zh_cn` 三份 LMO 别名，适配 LuCI 的 `zh-cn` 语言标识）。
- **应用内检查更新与一键升级**：优先读取 jsDelivr `version.json`（回退 GitHub Releases API），12 小时缓存；经 `/cgi-bin/flux-upgrade` 直接升级 `.ipk` / `.apk`，支持下载加速镜像前缀与多源回退。
- **自适应物理网口拓扑**：以 6 口为基准通过 `--port-scale` / `--port-gap` 缩放，2 口居中避免母线拉长，6 口以上自然换行，明暗双模式下 RJ45 图标始终锐利清晰。
- **性能与自动重连**：内置 `Page Visibility` 后台标签页休眠，页面隐藏时暂停轮询以节省路由器 CPU；网络重载时提供优雅的自动重连状态提示。
- **双模板与双语支持**：同时提供 `ucode`（24.10 / 25.12+）与经典 Lua（23.05）视图，静态资源带版本号防缓存（`?v=1.2.0`），内置英文（`en`）与简体中文（`zh_Hans`）语言包。不支持 LEDE。

## 📸 界面预览

![Flux](docs/screenshots/promo.png)

### 仪表盘 — 深色（聚合模式）
![深色仪表盘](docs/screenshots/dashboard-dark.png)

### 仪表盘 — 浅色
![浅色仪表盘](docs/screenshots/dashboard-light.png)

### 物理网口与客户端
![物理网口与客户端](docs/screenshots/ports-clients-dark.png)

### 物理网口与客户端 — 浅色
![浅色物理网口与客户端](docs/screenshots/ports-clients-light.png)

### 客户端列表 — 浅色
![浅色客户端列表](docs/screenshots/clients-light.png)

### 主题设置
![主题设置](docs/screenshots/theme-settings.png)

### 终端详情
![终端详情](docs/screenshots/client-details.png)

### 手机端
| 浅色 | 深色 |
|---|---|
| ![手机浅色](docs/screenshots/mobile-light.png) | ![手机深色](docs/screenshots/mobile-dark.png) |

### 手机端物理网口 — 浅色
![手机端浅色物理网口](docs/screenshots/mobile-ports-light.png)

## 📁 仓库结构

| 路径 | 用途 |
| :--- | :--- |
| `src/js/`、`src/css/` | 前端源码；由 `node build.js` 打包为 `flux.js` / `flux.css`。 |
| `theme/` | 实际安装树（模板、CGI 桥接、UCI 配置、`uci-defaults`）。 |
| `po/` | 翻译源文件（`templates/flux.pot`、`en/`、`zh_Hans/`）。 |
| `tools/po2lmo.js` | 零依赖 PO→LMO 编译器（LuCI 24.10+/25.12 哈希目录格式）。 |
| `build.js` | 生成 `dist/luci-theme-flux/` 下可直接打包的目录树。 |
| `dist/luci-theme-flux/` | 打包目录（本地生成；已被 Git 忽略）。 |
| `docs/screenshots/` | 本 README 使用的宣传图与界面展示截图。 |
| `screenshots/` | 保留的旧版预览资源，兼容历史文档链接。 |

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

请根据固件所用的包管理器选择对应章节，并先将安装包上传到路由器的 `/tmp/` 目录。英文与简体中文语言包均已编译进主包（`/usr/lib/lua/luci/i18n/flux.en.lmo` 与 `flux.zh_Hans.lmo` / `flux.zh-cn.lmo` / `flux.zh_cn.lmo`），无需单独安装语言包；界面语言随 LuCI 中选择的系统语言自动切换。

**OpenWrt 25.12+（`apk`）**

```sh
apk add --allow-untrusted /tmp/luci-theme-flux-1.2.0-r1.apk
```

**OpenWrt / ImmortalWrt 23.05 / 24.10（`opkg`）**

```sh
opkg install /tmp/luci-theme-flux_1.2.0-r1_all.ipk
```

具体文件名取决于 SDK 的命名规则，请使用其产出的 `*.apk` / `*.ipk`。首次安装时，`uci-defaults` 脚本会注册主题、写入默认配置 `/etc/config/flux`，并将 `luci.main.mediaurlbase` 指向 `/luci-static/flux`。卸载时会自动将 `mediaurlbase` 回退为 `/luci-static/bootstrap`，确保 LuCI 不会失去样式而白屏。

## ⚙️ 配置

设置保存在 `/etc/config/flux`（`theme 'global'` 段），可通过应用内设置抽屉编辑，抽屉经由 `/cgi-bin/flux-settings` UCI 桥接写入。该文件已声明为 conffile 并登记到 `/etc/sysupgrade.conf`，因此用户设置在软件包升级与 sysupgrade 后均不会丢失。

## 📄 许可证

MIT —— 见 [LICENSE](LICENSE)。
