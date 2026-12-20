# NVIDIA App MCP for DeepSeek Harness

**English** | [简体中文](#简体中文)

`dsh-plugin-nvidia-app` is a DeepSeek Harness (DSH) plugin that connects the agent to **NVIDIA App's local MCP server** and bundles a DeepSeek Harness adaptation of NVIDIA's `nvidia-app` skill. Once installed, the agent can inspect drivers, browse and launch NVIDIA App-discovered games, manage laptop features, and — only when you explicitly ask — control In-Game Overlay capture and stats.

This is an unofficial community plugin and is not affiliated with or endorsed by NVIDIA Corporation.

## Features

- **One-step MCP connection.** The bundle inserts a `@deepseek-ai/dsh-mcp-client` row using the unique server name `nvidia-app-mcp`, so NVIDIA App's tools appear automatically as `mcp__nvidia-app-mcp__nvapp_*` without colliding with a separately managed `nvidia-app` entry.
- **Automatic loopback endpoint discovery.** NVIDIA App usually listens on `http://127.0.0.1:13508/mcp`, but it moves to a fallback port when that port is taken. The plugin reads the active `http` URL from `%LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json` when the profile is composed, then falls back to the compiled default. Only plain HTTP on `127.0.0.1`, `localhost`, or `[::1]` with the `/mcp` path is accepted.
- **Boots even when NVIDIA App is closed.** MCP startup failure is non-fatal; DSH starts normally and the client retries the same resolved endpoint in the background with exponential backoff (500 ms to 30 s, 10 attempts per outage, then it stops until the plugin is reloaded).
- **Built-in guidance for the agent.** The bundled `nvidia-app` skill explains which tools to use, requires fresh status reads for true toggles, and keeps strict privacy and access controls around recording, screenshots, and other mutations.
- **Isolated skill mount.** The skill is served by a `@deepseek-ai/dsh-skill-filesystem` provider with `includeDefaultRoots: false`, so the plugin only adds its own `skills/` directory and does not rescan or duplicate other skill roots.
- **No runtime dependencies.** The only executable code is a small dependency-free CommonJS endpoint helper using Node built-ins.

## Requirements

- Windows with NVIDIA App installed and running, version 11.0.9.5xx or newer, with **MCP server access** enabled in NVIDIA App Settings.
- DeepSeek Harness `^0.3.0-rc.4` (`engines.dsh` in `package.json`).
- NVIDIA In-Game Overlay enabled and ready if you want to use Overlay tools. MCP readiness does not imply Overlay readiness.
- Node.js 22+ only for running the unit tests during development.

The plugin connects over **Streamable HTTP** only. NVIDIA App can fall back to a stdio-only named-pipe mode when no HTTP port can be registered; this plugin cannot connect in that state. See [Pipe-only mode](#pipe-only-mode).

## Install

This package is not published to npm. Install it directly from GitHub with DSH's plugin installer using the git spec:

```text
github:kongbaiming/nvidia-app-mcp
```

For example, ask your DSH agent to install that spec with its plugin manager (`plugin_manager` → `install_bundle`), or use the install action on the DSH **Plugins** page if your build offers it for git specs. The installer adds the bundle to your DSH profile; you do not need to edit profile files yourself.

After installation:

1. Make sure the plugin is enabled in DSH.
2. Start NVIDIA App and confirm MCP server access is on.
3. Open a new session (or reload the plugin) so DSH composes the endpoint and advertises the tools.

To update later, reinstall from the repository's latest commit (or pin `github:kongbaiming/nvidia-app-mcp#<commit>` in the installer).

Upgrading from 1.0.0: version 1.0.1 renamed the MCP server from `nvidia-app` to `nvidia-app-mcp`, and the tool prefix changed to `mcp__nvidia-app-mcp__`. Update or reinstall the bundle so DSH loads the new patch and skill.

Local development install:

```powershell
git clone https://github.com/kongbaiming/nvidia-app-mcp.git
cd nvidia-app-mcp
npm test
# Then install this directory with your DSH plugin installer.
```

## Quick start

Ask in a new DSH session:

- “Show my NVIDIA driver status.” → uses `mcp__nvidia-app-mcp__nvapp_client_get_driver_status`.
- “Which games does NVIDIA App know about?” → uses `mcp__nvidia-app-mcp__nvapp_client_get_applications`.
- “Start recording my game.” → uses the Overlay capture workflow and writes a recording to your NVIDIA gallery.

The exact tool list comes from the live NVIDIA App server; the installed app version and access level decide which tools are exposed.

## What the plugin adds

The bundle patch (`cordis.patch.yml`) inserts two rows and nothing else:

| Row id | Package | Purpose |
| --- | --- | --- |
| `nvidia-app-mcp-client` | `@deepseek-ai/dsh-mcp-client` | Streamable HTTP MCP connection with `serverName: nvidia-app-mcp`; resolves the URL at load time via `lib/endpoint.cjs`; 30 s startup timeout, 60 s tool-call timeout, `failOnStartupError: false`, background reconnects enabled. |
| `nvidia-app-skill` | `@deepseek-ai/dsh-skill-filesystem` | Isolated skill provider (`providerName: nvidia-app-plugin`, `includeDefaultRoots: false`) pointing at this package's `skills/` directory. |

### Tools provided through NVIDIA App

All names below are prefixed with `mcp__nvidia-app-mcp__` in DSH, for example `mcp__nvidia-app-mcp__nvapp_client_get_driver_status`.

| Area | Tools |
| --- | --- |
| Applications | `nvapp_client_get_applications`, `nvapp_client_launch_application` |
| Drivers | `nvapp_client_get_driver_status`, `nvapp_client_get_driver_release_notes` |
| Game optimization | `nvapp_client_set_game_optimization` (presets `Performance`, `Balanced`, `Recommended`, `Quality`, `Revert`) |
| Laptop features | `nvapp_client_get_laptop_features`, `nvapp_client_set_laptop_feature` (Battery Boost, Whisper Mode) |
| Overlay | `nvapp_overlay_get_status`, `nvapp_overlay_capture`, `nvapp_overlay_configure_stats`, `nvapp_overlay_configure_filters`, `nvapp_overlay_get_current_game_info` |

Overlay scope is deliberately narrow: `nvapp_overlay_capture` supports recording, Instant Replay, Highlights, and screenshots; `nvapp_overlay_configure_filters` supports only `rtx_dvc` (RTX Dynamic Vibrance). Desktop Capture and other filters are out of scope, and the bundled skill forbids the agent from changing access levels or NVIDIA App settings to work around a restriction.

### Bundled skill

`skills/nvidia-app/` is adapted from NVIDIA's official `nvidia-app` skill v1.1.8 (CC BY 4.0). The adaptation:

- namespaces every tool identifier as `mcp__nvidia-app-mcp__nvapp_*`;
- replaces “register the MCP client yourself or connect directly” instructions with DSH plugin behavior — the agent must use only tools in the live catalog and must not edit DSH configuration, register another server, or launch the stdio bridge;
- documents this plugin's endpoint discovery and troubleshooting instead of generic client setup;
- keeps the upstream tool contracts, Overlay state rules, and capture privacy safeguards.

See [`NOTICE.md`](NOTICE.md) for the full change list and attribution.

## Endpoint discovery

`lib/endpoint.cjs` resolves the endpoint when the DSH profile is composed:

1. **`DSH_NVIDIA_APP_MCP_URL`** (advanced override) when set to a valid loopback `/mcp` URL.
2. **`%LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json`** → its `http` value, if valid. NVIDIA App updates this file with the port it actually uses.
3. **`http://127.0.0.1:13508/mcp`** as the compiled default.

Validation rejects non-loopback hosts, HTTPS and other schemes, embedded credentials, query strings, fragments, and paths other than `/mcp`. Invalid or unreadable input never crashes DSH; the helper silently falls back to the default.

NVIDIA App's fallback ports are `13509`–`13518`, then `49152`–`49161`. Because `server.json` is read at profile composition, **reload the plugin after NVIDIA App restarts on another port**. For diagnostics, run:

```powershell
node lib/endpoint.cjs
```

It prints the resolved `url`, the `source` (`environment`, `server.json`, or `default`), and the discovery file path. It never prints the pipe name.

### Pipe-only mode

If NVIDIA App cannot register any HTTP port, it may run in pipe-only mode and omit `http` from `server.json`. This plugin will then keep trying the default HTTP endpoint and its tools will not connect. A user who needs that mode can configure the installed stdio bridge manually in their own MCP setup: `%ProgramFiles%\NVIDIA Corporation\NVIDIA App\McpServer\NvAppMcpServer.exe`. The plugin and its skill never launch that bridge automatically.

## Privacy and safety

- The plugin sends MCP requests only to a loopback HTTP endpoint and has no telemetry, analytics, or upload code. The local NVIDIA App server, not this plugin, handles the actual driver, game, laptop, or Overlay operations.
- Capture actions (`toggle_recording`, `toggle_instant_replay`, `save_instant_replay`, `toggle_highlights`, `capture_screenshot`) record screen content and write media to your NVIDIA App Overlay gallery. The skill treats them as privacy-affecting: they run only on an explicit user request, true toggles require the matching status field (a missing field triggers a question, never an assumed `false`), and enabling Instant Replay or Highlights leaves background capture running until disabled.
- The skill requires exact application identifiers returned by NVIDIA App, supported-feature checks before optimization or laptop mutations, and literal reporting of returned errors and messages.
- The only endpoint override is the optional `DSH_NVIDIA_APP_MCP_URL` variable; the helper also uses `LOCALAPPDATA` (or `USERPROFILE`) to locate NVIDIA App's discovery file. That file is parsed for its `http` field only.
- Never put credentials or tokens in the endpoint URL; the helper rejects URLs containing them.

## Disable or uninstall

Disable or uninstall the bundle through DSH's plugin management. When the bundle is disabled, neither row is loaded: the `mcp__nvidia-app-mcp__nvapp_*` tools and the bundled `nvidia-app` skill are no longer offered to the agent. Nothing in NVIDIA App is changed. The plugin uses the server name `nvidia-app-mcp`, so a separately managed MCP entry named `nvidia-app` can coexist. If another MCP client already uses `nvidia-app-mcp`, disable that entry before enabling this plugin.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No `mcp__nvidia-app-mcp__*` tools in a session | Is the plugin enabled and loaded? Is NVIDIA App running with MCP server access enabled? Open a new session or reload the plugin. |
| Plugin will not activate because of row ids | This bundle uses row ids `nvidia-app-mcp-client` and `nvidia-app-skill`. If an old scaffold row or another bundle already declares those ids, remove the old entry. |
| Another MCP server already uses `nvidia-app-mcp` | Two MCP clients cannot both use the same `serverName`. Disable the other `nvidia-app-mcp` server entry (for example a managed MCP entry) and reload. |
| Tools worked, then disappeared | NVIDIA App may have closed or restarted, possibly on a fallback port. Start it, then reload the plugin so `server.json` is read again. |
| `service_disabled` or Overlay not ready | Enable MCP server access (and In-Game Overlay for Overlay tools) in NVIDIA App Settings, then retry. |
| DSH reports an incompatible plugin | Confirm your DSH version satisfies `engines.dsh` (`^0.3.0-rc.4`). Update DSH or the plugin. |
| Works only on the default port | Check that `server.json` exists under `%LOCALAPPDATA%` for the same user running DSH, then reload the plugin. |

For deeper diagnostics, run `node lib/endpoint.cjs` from the installed package directory and review the plugin's status in DSH.

## Development

```powershell
npm test          # node:test unit tests for endpoint validation/discovery
npm run check     # tests + npm pack --dry-run
```

Tests use only `node:test`, `node:assert/strict`, and temporary directories.

```text
nvidia-app-mcp/
├─ cordis.patch.yml          # DSH bundle patch: MCP client row + skill provider row
├─ lib/endpoint.cjs          # loopback endpoint validation and discovery
├─ locale/en.json, zh.json   # plugin metadata shown by DSH
├─ icon.svg                  # original 36x36 transparent link icon
├─ skills/nvidia-app/        # adapted NVIDIA skill + references + CC BY 4.0 license
├─ test/                     # unit tests and manifest checks
├─ .github/workflows/ci.yml  # Windows CI: tests + pack dry run
├─ LICENSE                   # MIT (plugin code)
└─ NOTICE.md                 # third-party attribution and change list
```

## License and attribution

Plugin code outside `skills/nvidia-app/` is licensed under the [MIT License](LICENSE). The bundled skill is adapted from [NVIDIA/skills](https://github.com/NVIDIA/skills/tree/main/skills/nvidia-app) under [CC BY 4.0](skills/nvidia-app/LICENSE-CC-BY-4.0); see [`NOTICE.md`](NOTICE.md) for details. This project is unofficial and not endorsed by NVIDIA Corporation.

---

## 简体中文

`dsh-plugin-nvidia-app` 是一个 DeepSeek Harness（DSH）插件：它把智能体连接到 **NVIDIA App 本机的 MCP 服务器**，并内置一份面向 DeepSeek Harness 改写的 NVIDIA 官方 `nvidia-app` 技能。安装后，智能体可以查看显卡驱动信息、浏览和启动 NVIDIA App 已识别的游戏、管理笔记本功能，并在你明确要求时控制游戏内覆盖层的录制、截图、统计信息和滤镜。

本项目是非官方社区插件，与 NVIDIA Corporation 没有隶属关系，也未获得其背书。

### 功能特性

- **一步接入 MCP。** 插件包插入一条 `@deepseek-ai/dsh-mcp-client` 配置（`serverName: nvidia-app-mcp`），NVIDIA App 的工具会自动以 `mcp__nvidia-app-mcp__nvapp_*` 的形式出现，不会与另外托管的 `nvidia-app` 条目冲突。
- **自动发现本机回环端口。** NVIDIA App 默认监听 `http://127.0.0.1:13508/mcp`，端口被占用时会回退到其他端口。插件加载时读取 `%LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json` 中的 `http` 字段获取当前地址，读不到时回退到默认值。只接受 `127.0.0.1`、`localhost` 或 `[::1]` 上路径为 `/mcp` 的明文 HTTP 地址。
- **NVIDIA App 未启动也能正常启动 DSH。** MCP 启动失败不会阻止 DSH 启动；客户端会在后台对当前解析出的端点按指数退避重试（500 毫秒到 30 秒，每次中断最多 10 次，耗尽后停止重试，直到重新加载插件）。
- **内置智能体使用规范。** `nvidia-app` 技能说明该用哪些工具、真正的“切换”请求如何先读取状态，并对录制、截图等隐私相关操作和权限限制设置严格边界。
- **隔离的技能挂载。** 内置技能通过 `@deepseek-ai/dsh-skill-filesystem` 提供，设置 `includeDefaultRoots: false`，只暴露插件自己的 `skills/` 目录，不会重新扫描或重复加载其他技能根目录。
- **无运行时依赖。** 唯一的可执行代码是一个仅使用 Node 内置模块的小型 CommonJS 端点辅助模块。

### 环境要求

- Windows，已安装并运行 NVIDIA App（版本 11.0.9.5xx 或更高），并在 NVIDIA App 设置中开启了 **MCP 服务器访问**。
- DeepSeek Harness `^0.3.0-rc.4`（见 `package.json` 的 `engines.dsh`）。
- 如需使用覆盖层工具，需要启用 NVIDIA In-Game Overlay 并处于就绪状态。MCP 已连接不代表覆盖层已就绪。
- 只有开发时运行单元测试需要 Node.js 22 或更高版本。

插件只通过 **Streamable HTTP** 连接。如果 NVIDIA App 因无法注册任何 HTTP 端口而回退到仅命名管道的 stdio 模式，本插件无法连接，详见下文“仅管道模式”。

### 安装

本包尚未发布到 npm。请使用 DSH 的插件安装器从 GitHub 安装：

```text
github:kongbaiming/nvidia-app-mcp
```

例如，可以让 DSH 智能体调用插件管理器（`plugin_manager` → `install_bundle`）安装该 git 规格；如果你的 DSH 版本在 **插件** 页面提供 git 安装入口，也可以直接填写同样的规格。安装器会把插件包加入 DSH 配置，无需手动编辑配置文件。

安装后：

1. 确认插件在 DSH 中已启用。
2. 启动 NVIDIA App，并确认 MCP 服务器访问已开启。
3. 打开一个新会话（或重新加载插件），让 DSH 解析端点并公布工具。

后续更新时，重新安装仓库的最新提交即可（也可以在安装规格中固定提交：`github:kongbaiming/nvidia-app-mcp#<commit>`）。

从 1.0.0 升级：1.0.1 将 MCP 服务器名从 `nvidia-app` 改为 `nvidia-app-mcp`，工具前缀也随之变为 `mcp__nvidia-app-mcp__`。请更新或重新安装插件包，让 DSH 加载新的补丁和技能。

本地开发安装：

```powershell
git clone https://github.com/kongbaiming/nvidia-app-mcp.git
cd nvidia-app-mcp
npm test
# 然后用 DSH 插件安装器安装此目录。
```

### 快速体验

在新的 DSH 会话中提问：

- “看看我的 NVIDIA 显卡驱动状态。” → 使用 `mcp__nvidia-app-mcp__nvapp_client_get_driver_status`。
- “NVIDIA App 里有哪些游戏和应用？” → 使用 `mcp__nvidia-app-mcp__nvapp_client_get_applications`。
- “开始录制我的游戏。” → 使用覆盖层录制流程，录像保存到 NVIDIA 图库。

工具的确切列表以 NVIDIA App 实时提供为准；已安装的 NVIDIA App 版本和访问权限决定会暴露哪些工具。

### 插件新增了什么

插件补丁（`cordis.patch.yml`）只插入两行配置：

| 行 id | 使用的包 | 作用 |
| --- | --- | --- |
| `nvidia-app-mcp-client` | `@deepseek-ai/dsh-mcp-client` | 以 `serverName: nvidia-app-mcp` 建立 Streamable HTTP MCP 连接；加载时通过 `lib/endpoint.cjs` 解析地址；启动超时 30 秒，工具调用超时 60 秒，`failOnStartupError: false`，开启后台重连。 |
| `nvidia-app-skill` | `@deepseek-ai/dsh-skill-filesystem` | 隔离的技能提供器（`providerName: nvidia-app-plugin`、`includeDefaultRoots: false`），指向本包的 `skills/` 目录。 |

#### 通过 NVIDIA App 提供的工具

下表工具在 DSH 中的完整名称都带有 `mcp__nvidia-app-mcp__` 前缀，例如 `mcp__nvidia-app-mcp__nvapp_client_get_driver_status`。

| 领域 | 工具 |
| --- | --- |
| 应用 | `nvapp_client_get_applications`、`nvapp_client_launch_application` |
| 驱动 | `nvapp_client_get_driver_status`、`nvapp_client_get_driver_release_notes` |
| 游戏优化 | `nvapp_client_set_game_optimization`（预设：`Performance`、`Balanced`、`Recommended`、`Quality`、`Revert`） |
| 笔记本功能 | `nvapp_client_get_laptop_features`、`nvapp_client_set_laptop_feature`（Battery Boost、Whisper Mode） |
| 覆盖层 | `nvapp_overlay_get_status`、`nvapp_overlay_capture`、`nvapp_overlay_configure_stats`、`nvapp_overlay_configure_filters`、`nvapp_overlay_get_current_game_info` |

覆盖层能力刻意保持克制：`nvapp_overlay_capture` 只支持录制、即时重放（Instant Replay）、精彩时刻（Highlights）和截图；`nvapp_overlay_configure_filters` 只支持 `rtx_dvc`（RTX Dynamic Vibrance）。桌面捕获和其他滤镜不在授权范围内，内置技能也禁止智能体通过提高访问级别或修改 NVIDIA App 设置来绕过限制。

#### 内置技能

`skills/nvidia-app/` 改写自 NVIDIA 官方 `nvidia-app` 技能 v1.1.8（CC BY 4.0）。主要改动：

- 所有工具名统一改为 DSH 实际暴露的 `mcp__nvidia-app-mcp__nvapp_*` 命名空间；
- 删除“自行注册 MCP 客户端或直接连接”的指示，改为 DSH 插件规则：智能体只能使用实时工具目录中已公布的工具，不得自行编辑 DSH 配置、注册其他服务器或启动 stdio 桥接程序；
- 连接参考改为说明本插件的端点发现、重连与排错，而不是通用的客户端配置教程；
- 保留上游的工具契约、覆盖层状态规则和录制/截图的隐私保护要求。

完整改动清单与归属声明见 [`NOTICE.md`](NOTICE.md)。

### 端点发现

`lib/endpoint.cjs` 在 DSH 解析配置时按以下顺序确定地址：

1. **`DSH_NVIDIA_APP_MCP_URL`**（高级覆盖项），仅当它是合法的回环 `/mcp` 地址时使用。
2. **`%LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json`** 中的 `http` 字段（合法时使用）。NVIDIA App 会把实际使用的端口写入该文件。
3. 编译期默认值 **`http://127.0.0.1:13508/mcp`**。

校验会拒绝非回环主机、HTTPS 及其他协议、URL 内嵌凭据、查询字符串、片段以及 `/mcp` 以外的路径。文件无效或不可读不会导致 DSH 崩溃，而是静默回退到默认值。

NVIDIA App 的回退端口依次为 `13509`–`13518`，然后是 `49152`–`49161`。由于 `server.json` 只在配置解析时读取，**NVIDIA App 换端口重启后需要重新加载插件**。排查时可运行：

```powershell
node lib/endpoint.cjs
```

它会输出最终使用的 `url`、来源 `source`（`environment`、`server.json` 或 `default`）以及发现文件路径，不会输出管道名称。

#### 仅管道模式

如果 NVIDIA App 无法注册任何 HTTP 端口，可能进入仅管道模式，此时 `server.json` 没有 `http` 字段。本插件会继续尝试默认 HTTP 地址，工具将无法连接。确有需要的用户可以在自己的 MCP 配置中手动使用已安装的 stdio 桥接程序：`%ProgramFiles%\NVIDIA Corporation\NVIDIA App\McpServer\NvAppMcpServer.exe`。本插件及其技能绝不会自动启动该程序。

### 隐私与安全

- 插件只向本机回环 HTTP 地址发送 MCP 请求，不包含遥测、统计或上传代码。实际的驱动、游戏、笔记本或覆盖层操作由本机 NVIDIA App 服务器执行，而不是由本插件直接执行。
- 录制类操作（`toggle_recording`、`toggle_instant_replay`、`save_instant_replay`、`toggle_highlights`、`capture_screenshot`）会记录屏幕内容并把媒体文件写入 NVIDIA App 覆盖层图库。技能将其视为影响隐私的操作：只在用户明确要求时执行；真正的“切换”请求必须读取到对应状态字段，字段缺失时必须询问而不能假定为 `false`；启用即时重放或精彩时刻后后台录制会持续，直到用户关闭。
- 技能要求使用 NVIDIA App 返回的精确应用标识，优化或修改笔记本功能前必须确认功能受支持，并原样报告返回的错误和消息。
- 唯一可覆盖端点的环境变量是可选的 `DSH_NVIDIA_APP_MCP_URL`；辅助模块还会使用 `LOCALAPPDATA`（或 `USERPROFILE`）定位 NVIDIA App 的发现文件。发现文件只会解析其中的 `http` 字段。
- 不要在端点 URL 中放入凭据或令牌，辅助模块会拒绝包含凭据的 URL。

### 禁用或卸载

通过 DSH 的插件管理禁用或卸载插件包。禁用后两行配置都不会加载：智能体不再获得 `mcp__nvidia-app-mcp__nvapp_*` 工具和内置的 `nvidia-app` 技能，也不会改动 NVIDIA App 自身的任何设置。本插件使用服务器名 `nvidia-app-mcp`，因此可以与另行托管的 `nvidia-app` 条目共存；如果已有其他 MCP 客户端使用 `nvidia-app-mcp`，请先禁用那个条目。

### 常见问题

| 现象 | 排查方向 |
| --- | --- |
| 会话中没有 `mcp__nvidia-app-mcp__*` 工具 | 插件是否已启用并成功加载？NVIDIA App 是否在运行且开启了 MCP 服务器访问？打开新会话或重新加载插件。 |
| 因行 id 冲突而无法启用 | 本插件使用 `nvidia-app-mcp-client` 和 `nvidia-app-skill` 两个行 id。如果旧脚手架或其他插件包已声明同名 id，请移除旧条目。 |
| 已有其他 MCP 服务器使用 `nvidia-app-mcp` | 两个 MCP 客户端不能共用同一个 `serverName`。请禁用另一个 `nvidia-app-mcp` 条目（例如由 MCP 管理器托管的条目）后重新加载。 |
| 工具曾出现，后来消失 | NVIDIA App 可能已关闭或重启，且端口可能变化。启动 NVIDIA App 后重新加载插件，让它重新读取 `server.json`。 |
| 返回 `service_disabled` 或覆盖层未就绪 | 在 NVIDIA App 设置中开启 MCP 服务器访问（覆盖层工具还需要开启游戏内覆盖层），然后重试。 |
| DSH 提示插件版本不兼容 | 确认 DSH 版本满足 `engines.dsh`（`^0.3.0-rc.4`），升级 DSH 或插件。 |
| 只有默认端口可用 | 确认运行 DSH 的同一用户目录下存在 `%LOCALAPPDATA%` 中的 `server.json`，然后重新加载插件。 |

进一步排查可在已安装的插件包目录运行 `node lib/endpoint.cjs`，并查看 DSH 中插件的状态。

### 开发与测试

```powershell
npm test          # node:test 单元测试：端点校验与发现
npm run check     # 运行测试并执行 npm pack --dry-run
```

测试只依赖 `node:test`、`node:assert/strict` 和临时目录。

```text
nvidia-app-mcp/
├─ cordis.patch.yml          # DSH 插件补丁：MCP 客户端行 + 技能提供器行
├─ lib/endpoint.cjs          # 回环端点校验与发现
├─ locale/en.json, zh.json   # DSH 展示的插件元数据
├─ icon.svg                  # 原创 36x36 透明底链环图标
├─ skills/nvidia-app/        # 改写后的 NVIDIA 技能、参考文档与 CC BY 4.0 许可证
├─ test/                     # 单元测试与清单校验
├─ .github/workflows/ci.yml  # Windows CI：测试 + 打包预检
├─ LICENSE                   # MIT（插件代码）
└─ NOTICE.md                 # 第三方归属声明与改动清单
```

### 许可证与归属

`skills/nvidia-app/` 以外的插件代码采用 [MIT 许可证](LICENSE)。内置技能改写自 [NVIDIA/skills](https://github.com/NVIDIA/skills/tree/main/skills/nvidia-app)，采用 [CC BY 4.0](skills/nvidia-app/LICENSE-CC-BY-4.0) 许可；详见 [`NOTICE.md`](NOTICE.md)。本项目为非官方项目，未获得 NVIDIA Corporation 背书。
