'use strict';

/**
 * Endpoint discovery for the NVIDIA App MCP plugin.
 *
 * NVIDIA App normally serves MCP on http://127.0.0.1:13508/mcp. When that
 * port is taken it falls back to another loopback port and publishes the
 * active URL in %LOCALAPPDATA%\NVIDIA Corporation\NvAppMcpServer\server.json.
 * The DSH bundle patch evaluates resolveEndpointUrl() when the profile is
 * composed, so this module is intentionally CommonJS and dependency-free.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_ENDPOINT = 'http://127.0.0.1:13508/mcp';
const ENDPOINT_ENV = 'DSH_NVIDIA_APP_MCP_URL';
const DISCOVERY_RELATIVE_PATH = path.join('NVIDIA Corporation', 'NvAppMcpServer', 'server.json');
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/**
 * Validate and normalize an NVIDIA App MCP HTTP endpoint.
 *
 * Only plain HTTP on a loopback host with the /mcp path is accepted. The
 * returned value has no trailing slash so it matches NVIDIA's canonical URL.
 * Returns null for anything else (including malformed input) instead of
 * throwing, so callers can safely fall back to the default endpoint.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
function normalizeHttpEndpoint(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (raw === '') return null;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  if (parsed.search !== '' || parsed.hash !== '') return null;

  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (pathname !== '/mcp') return null;

  return `http://${parsed.host.toLowerCase()}/mcp`;
}

/**
 * Absolute path of the discovery file NVIDIA App writes for this user.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string} [homeDir]
 * @returns {string | null}
 */
function getDiscoveryPath(env = process.env, homeDir = os.homedir()) {
  let localAppData = env.LOCALAPPDATA;
  if (!localAppData) {
    const userProfile = env.USERPROFILE || homeDir;
    if (userProfile) localAppData = path.join(userProfile, 'AppData', 'Local');
  }
  if (!localAppData) return null;
  return path.join(localAppData, DISCOVERY_RELATIVE_PATH);
}

/**
 * Read the active endpoint from a server.json file, never throwing.
 *
 * @param {string | null | undefined} discoveryPath
 * @returns {string | null}
 */
function readDiscoveredEndpoint(discoveryPath) {
  if (!discoveryPath) return null;
  try {
    const text = fs.readFileSync(discoveryPath, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(text);
    return normalizeHttpEndpoint(data && data.http);
  } catch {
    return null;
  }
}

/**
 * Resolve the endpoint plus where it came from.
 *
 * Priority:
 *   1. DSH_NVIDIA_APP_MCP_URL (when it is itself a valid loopback endpoint)
 *   2. the `http` field of NVIDIA App's server.json
 *   3. DEFAULT_ENDPOINT
 *
 * @param {{ env?: NodeJS.ProcessEnv, homeDir?: string, discoveryPath?: string | null }} [options]
 * @returns {{ url: string, source: 'environment' | 'server.json' | 'default', discoveryPath: string | null }}
 */
function resolveEndpoint(options = {}) {
  const env = options.env || process.env;

  const override = normalizeHttpEndpoint(env[ENDPOINT_ENV]);
  if (override) {
    return { url: override, source: 'environment', discoveryPath: null };
  }

  const discoveryPath = options.discoveryPath !== undefined
    ? options.discoveryPath
    : getDiscoveryPath(env, options.homeDir);
  const discovered = readDiscoveredEndpoint(discoveryPath);
  if (discovered) {
    return { url: discovered, source: 'server.json', discoveryPath };
  }

  return { url: DEFAULT_ENDPOINT, source: 'default', discoveryPath };
}

/**
 * @param {{ env?: NodeJS.ProcessEnv, homeDir?: string, discoveryPath?: string | null }} [options]
 * @returns {string}
 */
function resolveEndpointUrl(options = {}) {
  return resolveEndpoint(options).url;
}

module.exports = {
  DEFAULT_ENDPOINT,
  ENDPOINT_ENV,
  DISCOVERY_RELATIVE_PATH,
  normalizeHttpEndpoint,
  getDiscoveryPath,
  readDiscoveredEndpoint,
  resolveEndpoint,
  resolveEndpointUrl,
};

if (require.main === module) {
  const result = resolveEndpoint();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
