# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-20

### Fixed

- Register the MCP client under the unique server name `nvidia-app-mcp` instead
  of `nvidia-app`. DSH rejects duplicate `serverName` values across MCP
  clients, so the plugin could fail to load when another managed MCP entry
  already owned `nvidia-app`.
- Updated the bundled skill, references, plugin metadata, tests, and README to
  use the resulting `mcp__nvidia-app-mcp__nvapp_*` tool namespace.

## [1.0.0] - 2026-12-20

### Added

- Public DeepSeek Harness bundle `dsh-plugin-nvidia-app` that registers the
  local NVIDIA App Streamable HTTP MCP server as `nvidia-app`; tools are
  exposed as `mcp__nvidia-app__nvapp_*`.
- Endpoint discovery from NVIDIA App's
  `%LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json`, with a
  validated `DSH_NVIDIA_APP_MCP_URL` override and the compiled
  `http://127.0.0.1:13508/mcp` default. Only plain HTTP loopback `/mcp`
  endpoints are accepted.
- Background reconnects (500 ms to 30 s backoff, 10 attempts per outage) and
  non-fatal startup so DSH can boot while NVIDIA App is closed.
- Bundled `nvidia-app` skill, adapted from NVIDIA's CC BY 4.0 skill, mounted
  through an isolated `dsh-skill-filesystem` provider. It routes driver, game,
  laptop, and Overlay requests and keeps capture and access safeguards.
- Bilingual English and Simplified Chinese plugin metadata, a transparent
  36 x 36 SVG icon, MIT license, third-party notices, and unit tests for
  endpoint validation and discovery.

### Changed

- Replaced the local-only `@local/nvidia-app-mcp` scaffold with the public
  `dsh-plugin-nvidia-app` package manifest, including `engines.dsh`
  (`^0.3.0-rc.4`), repository metadata, and a packed-file allowlist.
- Removed the outdated machine-specific `docs/DETAIL.md` detail page; plugin
  details now fall back to this repository's README.

### Security

- Startup no longer fails when NVIDIA App is unavailable, and the skill never
  instructs the agent to modify DSH configuration, raise access levels, or
  connect directly over HTTP or stdio.
- Endpoint helper rejects non-loopback hosts, credentials in URLs, query
  strings, fragments, non-HTTP schemes, and paths other than `/mcp`.
