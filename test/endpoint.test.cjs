'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const endpoint = require('../lib/endpoint.cjs');

const HELPER_PATH = path.join(__dirname, '..', 'lib', 'endpoint.cjs');

function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nvapp-endpoint-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeServerJson(dir, value) {
  const file = path.join(dir, 'server.json');
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), 'utf8');
  return file;
}

test('normalizeHttpEndpoint accepts only plain loopback HTTP /mcp endpoints', () => {
  const valid = [
    ['http://127.0.0.1:13508/mcp', 'http://127.0.0.1:13508/mcp'],
    ['http://127.0.0.1:13508/mcp/', 'http://127.0.0.1:13508/mcp'],
    ['http://127.0.0.1:13509/mcp', 'http://127.0.0.1:13509/mcp'],
    ['http://127.0.0.1:49777/mcp', 'http://127.0.0.1:49777/mcp'],
    ['http://localhost:13508/mcp', 'http://localhost:13508/mcp'],
    ['http://LOCALHOST:13508/mcp', 'http://localhost:13508/mcp'],
    ['http://[::1]:13508/mcp/', 'http://[::1]:13508/mcp'],
    ['HTTP://127.0.0.1:13508/mcp', 'http://127.0.0.1:13508/mcp'],
    ['  http://127.0.0.1:13508/mcp  ', 'http://127.0.0.1:13508/mcp'],
  ];

  for (const [input, expected] of valid) {
    assert.equal(endpoint.normalizeHttpEndpoint(input), expected, input);
  }
});

test('normalizeHttpEndpoint rejects unsafe, malformed, or out-of-scope URLs', () => {
  const invalid = [
    undefined,
    null,
    123,
    {},
    ['http://127.0.0.1:13508/mcp'],
    '',
    '   ',
    'not a url',
    'http://',
    'http://127.0.0.1:notaport/mcp',
    'https://127.0.0.1:13508/mcp',
    'ws://127.0.0.1:13508/mcp',
    'file:///C:/mcp',
    'ftp://127.0.0.1:13508/mcp',
    'http://example.com:13508/mcp',
    'http://192.168.1.20:13508/mcp',
    'http://10.0.0.5:13508/mcp',
    'http://0.0.0.0:13508/mcp',
    'http://127.0.0.2:13508/mcp',
    'http://127.0.0.1.evil.example:13508/mcp',
    'http://localhost.evil.example:13508/mcp',
    'http://user:pass@127.0.0.1:13508/mcp',
    'http://user@127.0.0.1:13508/mcp',
    'http://127.0.0.1:13508/mcp?x=1',
    'http://127.0.0.1:13508/mcp#frag',
    'http://127.0.0.1:13508/',
    'http://127.0.0.1:13508/mcp/extra',
    'http://127.0.0.1:13508/mcp%2F',
    'http://127.0.0.1:13508/not-mcp',
  ];

  for (const input of invalid) {
    assert.equal(endpoint.normalizeHttpEndpoint(input), null, String(input));
  }
});

test('resolveEndpoint falls back to the compiled default without overrides or discovery data', (t) => {
  const dir = makeTempDir(t);
  const discoveryPath = path.join(dir, 'missing-server.json');
  const result = endpoint.resolveEndpoint({ env: {}, discoveryPath });

  assert.deepEqual(result, {
    url: endpoint.DEFAULT_ENDPOINT,
    source: 'default',
    discoveryPath,
  });
  assert.equal(result.url, 'http://127.0.0.1:13508/mcp');
  assert.equal(endpoint.resolveEndpointUrl({ env: {}, discoveryPath }), result.url);
});

test('resolveEndpoint prefers a valid environment override over server.json', (t) => {
  const dir = makeTempDir(t);
  const discoveryPath = writeServerJson(dir, { http: 'http://127.0.0.1:13511/mcp/' });
  const result = endpoint.resolveEndpoint({
    env: { DSH_NVIDIA_APP_MCP_URL: ' http://127.0.0.1:13520/mcp/ ' },
    discoveryPath,
  });

  assert.deepEqual(result, {
    url: 'http://127.0.0.1:13520/mcp',
    source: 'environment',
    discoveryPath: null,
  });
});

test('resolveEndpoint ignores an invalid environment override and uses server.json', (t) => {
  const dir = makeTempDir(t);
  const discoveryPath = writeServerJson(dir, {
    pipe: 'irrelevant-for-this-test',
    http: 'http://127.0.0.1:13511/mcp/',
    version: '1.0.0',
    pid: 12345,
  });
  const result = endpoint.resolveEndpoint({
    env: { DSH_NVIDIA_APP_MCP_URL: 'https://evil.example/mcp' },
    discoveryPath,
  });

  assert.equal(result.url, 'http://127.0.0.1:13511/mcp');
  assert.equal(result.source, 'server.json');
  assert.equal(result.discoveryPath, discoveryPath);
});

test('readDiscoveredEndpoint accepts a BOM-prefixed discovery file', (t) => {
  const dir = makeTempDir(t);
  const discoveryPath = writeServerJson(dir, {
    http: 'http://127.0.0.1:13512/mcp',
  });
  const withBom = `\uFEFF${fs.readFileSync(discoveryPath, 'utf8')}`;
  fs.writeFileSync(discoveryPath, withBom, 'utf8');

  assert.equal(endpoint.readDiscoveredEndpoint(discoveryPath), 'http://127.0.0.1:13512/mcp');
  assert.equal(
    endpoint.resolveEndpoint({ env: {}, discoveryPath }).source,
    'server.json',
  );
});

test('resolveEndpoint ignores unusable discovery files and keeps the default', (t) => {
  const dir = makeTempDir(t);
  const cases = [
    ['pipe-only server.json', JSON.stringify({ pipe: 'some-pipe', version: '1.0.0' })],
    ['non-loopback http', JSON.stringify({ http: 'http://192.168.1.50:13508/mcp' })],
    ['https endpoint', JSON.stringify({ http: 'https://127.0.0.1:13508/mcp' })],
    ['credentials in URL', JSON.stringify({ http: 'http://u:p@127.0.0.1:13508/mcp' })],
    ['malformed JSON', '{ not json'],
    ['JSON array', '[]'],
    ['JSON null', 'null'],
    ['JSON string', '"http://127.0.0.1:13509/mcp"'],
    ['empty file', ''],
  ];

  for (const [index, [name, content]] of cases.entries()) {
    const discoveryPath = path.join(dir, `${index}.json`);
    fs.writeFileSync(discoveryPath, content, 'utf8');
    const result = endpoint.resolveEndpoint({ env: {}, discoveryPath });
    assert.equal(result.url, endpoint.DEFAULT_ENDPOINT, name);
    assert.equal(result.source, 'default', name);
  }

  const directoryAsFile = endpoint.resolveEndpoint({ env: {}, discoveryPath: dir });
  assert.equal(directoryAsFile.url, endpoint.DEFAULT_ENDPOINT);
  assert.equal(directoryAsFile.source, 'default');

  const nullPath = endpoint.resolveEndpoint({ env: {}, discoveryPath: null });
  assert.equal(nullPath.url, endpoint.DEFAULT_ENDPOINT);
  assert.equal(nullPath.source, 'default');
});

test('getDiscoveryPath derives the per-user NVIDIA App location', () => {
  const expectedTail = path.join('NVIDIA Corporation', 'NvAppMcpServer', 'server.json');
  const localAppData = path.join(os.tmpdir(), 'nvapp-local-app-data');
  const userProfile = path.join(os.tmpdir(), 'nvapp-user-profile');
  const homeDir = path.join(os.tmpdir(), 'nvapp-home');

  assert.equal(
    endpoint.getDiscoveryPath({ LOCALAPPDATA: localAppData, USERPROFILE: userProfile }, homeDir),
    path.join(localAppData, expectedTail),
  );
  assert.equal(
    endpoint.getDiscoveryPath({ USERPROFILE: userProfile }, homeDir),
    path.join(userProfile, 'AppData', 'Local', expectedTail),
  );
  assert.equal(
    endpoint.getDiscoveryPath({}, homeDir),
    path.join(homeDir, 'AppData', 'Local', expectedTail),
  );
  assert.equal(endpoint.getDiscoveryPath({}, ''), null);
});

test('resolveEndpoint reads <LOCALAPPDATA>/NVIDIA Corporation/NvAppMcpServer/server.json by default', (t) => {
  const localAppData = makeTempDir(t);
  const nvidiaDir = path.join(localAppData, 'NVIDIA Corporation', 'NvAppMcpServer');
  fs.mkdirSync(nvidiaDir, { recursive: true });
  const discoveryPath = writeServerJson(nvidiaDir, {
    pipe: 'local-test-pipe',
    http: 'http://127.0.0.1:13517/mcp/',
  });

  const result = endpoint.resolveEndpoint({ env: { LOCALAPPDATA: localAppData } });
  assert.equal(result.url, 'http://127.0.0.1:13517/mcp');
  assert.equal(result.source, 'server.json');
  assert.equal(result.discoveryPath, discoveryPath);
});

test('the diagnostic CLI prints resolved JSON without throwing', (t) => {
  const dir = makeTempDir(t);
  const overrideRun = spawnSync(process.execPath, [HELPER_PATH], {
    env: { ...process.env, DSH_NVIDIA_APP_MCP_URL: 'http://127.0.0.1:13599/mcp' },
    encoding: 'utf8',
  });
  assert.equal(overrideRun.status, 0, overrideRun.stderr);
  const overridden = JSON.parse(overrideRun.stdout);
  assert.deepEqual(overridden, {
    url: 'http://127.0.0.1:13599/mcp',
    source: 'environment',
    discoveryPath: null,
  });

  const defaultRun = spawnSync(process.execPath, [HELPER_PATH], {
    env: {
      SystemRoot: process.env.SystemRoot,
      LOCALAPPDATA: dir,
      DSH_NVIDIA_APP_MCP_URL: '',
    },
    encoding: 'utf8',
  });
  assert.equal(defaultRun.status, 0, defaultRun.stderr);
  const fallback = JSON.parse(defaultRun.stdout);
  assert.equal(fallback.url, endpoint.DEFAULT_ENDPOINT);
  assert.equal(fallback.source, 'default');
  assert.equal(fallback.discoveryPath, path.join(dir, 'NVIDIA Corporation', 'NvAppMcpServer', 'server.json'));
});
