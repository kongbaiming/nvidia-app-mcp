# NVIDIA App MCP Connection in DeepSeek Harness

## How this plugin connects

The `dsh-plugin-nvidia-app` bundle registers the NVIDIA App MCP server with DeepSeek Harness's MCP client under the server name `nvidia-app-mcp` and advertises its tools as `mcp__nvidia-app-mcp__nvapp_*`. It also bundles the `nvidia-app` skill you are reading. No manual registration is needed, and the agent must not edit DSH profile files, add another MCP server, or launch a bridge to "fix" a connection.

NVIDIA App speaks MCP over one of two transports:

- Streamable HTTP over loopback (the transport this plugin uses).
- A stdio bridge executable that relays MCP messages to the server's per-user named pipe. The plugin does not use this transport.

The stdio executable is a relay, not a standalone server. If NVIDIA App's MCP master toggle is disabled, launching the bridge does not enable or start the persistent server.

## Endpoint discovery

The compiled default is:

```text
Host:     127.0.0.1
Port:     13508
Endpoint: http://127.0.0.1:13508/mcp
```

When DSH loads or reloads this plugin, its endpoint helper resolves the URL in this order:

1. The environment variable `DSH_NVIDIA_APP_MCP_URL`, when DSH itself was started with a valid loopback `/mcp` URL. This is an advanced override for unusual setups.
2. The `http` field of NVIDIA App's discovery file:

   ```text
   %LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json
   ```

   Example shape:

   ```json
   {
     "pipe": "<per-user named-pipe name>",
     "http": "http://127.0.0.1:13508/mcp/",
     "version": "1.0.0",
     "pid": 12345
   }
   ```

   Read the file fresh when diagnosing. The `http` property is omitted when HTTP failed to start.
3. `http://127.0.0.1:13508/mcp` when the file is missing, unreadable, invalid, or has no usable `http` value.

Only plain `http` URLs on `127.0.0.1`, `localhost`, or `[::1]` with the `/mcp` path are accepted; credentials, query strings, and fragments are rejected. The plugin uses NVIDIA App's active port automatically, so normal use needs no configuration. The file is read when the DSH profile is composed, not watched continuously: after NVIDIA App restarts on a different port, reload the plugin so it picks up the new endpoint. The MCP client reconnects to the same URL on its own after transient drops.

The server registers `/mcp/` with http.sys and reports its client URL without the trailing slash. Both forms normalize to the same endpoint.

### Port fallback

If NVIDIA App cannot register port `13508`, it falls back in two tiers:

```text
Tier 1 (adjacent):  13509, 13510, 13511, 13512, 13513,
                    13514, 13515, 13516, 13517, 13518
Tier 2 (ephemeral): 49152, 49153, 49154, 49155, 49156,
                    49157, 49158, 49159, 49160, 49161
```

The discovery file carries the port that is actually active. If the file cannot be found or read, the plugin falls back to the default port; if that refuses connections, ask the user to confirm NVIDIA App is running and MCP server access is enabled, then reload the plugin.

### Pipe-only mode

If the server cannot register any HTTP port, NVIDIA App continues in pipe-only degraded mode when the named-pipe server is available and `server.json` has no `http` field. This HTTP-only plugin cannot connect in that state. A user who needs that mode can configure the installed stdio bridge manually in their own MCP setup:

```text
%ProgramFiles%\NVIDIA Corporation\NVIDIA App\McpServer\NvAppMcpServer.exe
```

The agent must not start that executable, register it, or edit DSH configuration on its own initiative.

## MCP protocol lifecycle

The server accepts two protocol eras:

- Modern `2026-07-28`: stateless HTTP requests; it does not emit `Mcp-Session-Id` or use standalone session-stream or session-close requests.
- Legacy `2025-11-25` and earlier supported versions (`2024-11-05`, `2025-03-26`): initialize creates a session, the response carries `Mcp-Session-Id`, subsequent requests echo it, and the client manages the notification stream and session closure.

The DSH MCP client manages this lifecycle; the agent must not hand-roll HTTP requests or add legacy session headers.

The plugin starts the MCP client with a 30 second startup budget and `failOnStartupError: false`, so DSH still boots when NVIDIA App is closed. Once connected, the client retries the same resolved endpoint with exponential backoff (500 ms up to 30 s, 10 attempts per outage), then stops retrying until the plugin is reloaded. If the tools still do not appear after NVIDIA App starts, reload the plugin or start a new session.

## Readiness sequence

Connection success and Overlay success are separate:

1. NVIDIA App's MCP master toggle allows the persistent NvContainer plugin to run.
2. The named-pipe and, when available, HTTP transports start.
3. The MCP server readiness event is signaled.
4. NVIDIA In-Game Overlay independently signals its own readiness event.

The Overlay tools in this skill can return `overlay_not_available` even after the MCP connection succeeds. Non-Overlay NVIDIA App tools do not depend on Overlay readiness.

## Troubleshooting

| Symptom | Likely cause | Response |
|---|---|---|
| No `mcp__nvidia-app-mcp__nvapp_*` tools appear | Plugin not loaded, NVIDIA App not running or MCP server access disabled, DSH has not reconnected yet, or a conflicting MCP entry already uses the name `nvidia-app-mcp` | Ask the user to confirm NVIDIA App is running and MCP server access is enabled in NVIDIA App Settings, check the plugin's status and MCP conflicts on the DSH Plugins page, then reload the plugin or start a new session. |
| Tools were present, then disappeared | NVIDIA App closed or restarted, possibly on a fallback port | Ask the user to start NVIDIA App, then reload the plugin so it re-reads `server.json`. |
| Port `13508` refuses connection | HTTP used a fallback port, HTTP startup failed, or the server is disabled | Check NVIDIA App's current `server.json`; the plugin uses its active port on reload. Confirm MCP server access is enabled. |
| Discovery file lacks `http` | HTTP failed and the server is in pipe-only mode | This plugin cannot connect; tell the user a manual stdio setup is required. Do not start the bridge yourself. |
| `service_disabled` | Persistent server readiness event is not signaled or MCP access is disabled | Ask the user to enable MCP server access in NVIDIA App Settings; do not repeatedly spawn bridge processes. |
| Neither transport connects | MCP master toggle is off or the server did not start | Ask the user to verify NVIDIA App 11.0.9.5xx or newer is installed and to enable MCP server access in NVIDIA App Settings before retrying. |
| MCP connects but Overlay calls return `overlay_not_available` | In-Game Overlay is disabled or not running | Ask the user to enable NVIDIA App Settings > Features > In-Game Overlay, then retry only if requested. |

## Agent boundaries

- Use only tools advertised in the session's live catalog. An open loopback port is not registration and does not authorize raw MCP calls.
- Never read or expose authentication material, pipe names, or discovery-file contents to the user; report only the endpoint URL and connection state needed for troubleshooting.
- Never edit DSH profile files, NVIDIA App settings, or MCP access levels as an implicit workaround. Give the user the specific UI action and wait for them to do it.
