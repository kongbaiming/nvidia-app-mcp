'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function readJson(rel) {
  return JSON.parse(read(rel));
}

const pkg = readJson('package.json');
const patch = read('cordis.patch.yml');

test('package manifest describes a public DSH bundle', () => {
  assert.equal(pkg.name, 'dsh-plugin-nvidia-app');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4');
  assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.includes('dsh-plugin'));
  assert.equal(pkg.repository.url, 'git+https://github.com/kongbaiming/nvidia-app-mcp.git');
  assert.equal(pkg.exports['./package.json'], './package.json');
  assert.equal(pkg.exports['./icon'], './icon.svg');
  assert.equal(pkg.exports['./lib/endpoint.cjs'], './lib/endpoint.cjs');
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.scripts.test, 'node --test test/*.test.cjs');
  assert.equal((pkg.scripts.test.match(/--test/g) || []).length, 1);

  for (const file of [
    'cordis.patch.yml',
    'lib',
    'skills',
    'locale/*.json',
    'icon.svg',
    'README.md',
    'LICENSE',
    'NOTICE.md',
    'CHANGELOG.md',
  ]) {
    assert.ok(pkg.files.includes(file), `files should include ${file}`);
  }
  assert.ok(!pkg.files.includes('test'));
});

test('every exported and advertised package file exists', () => {
  for (const rel of [
    'package.json',
    'cordis.patch.yml',
    'lib/endpoint.cjs',
    'locale/en.json',
    'locale/zh.json',
    'icon.svg',
    'README.md',
    'LICENSE',
    'NOTICE.md',
    'CHANGELOG.md',
    'skills/nvidia-app/SKILL.md',
    'skills/nvidia-app/LICENSE-CC-BY-4.0',
    'skills/nvidia-app/NOTICE.md',
    'skills/nvidia-app/references/connection.md',
    'skills/nvidia-app/references/general-tools.md',
    'skills/nvidia-app/references/mcp-tool-contract.md',
    'skills/nvidia-app/references/overlay-capture.md',
    'skills/nvidia-app/references/overlay-state.md',
  ]) {
    assert.ok(fs.statSync(path.join(ROOT, rel)).isFile(), `${rel} should be a file`);
  }
});

test('bundle patch inserts exactly the MCP client and the isolated skill provider', () => {
  assert.match(patch, /^- insert:\s*$/m);
  const ids = [...patch.matchAll(/^\s+- id:\s*(\S+)\s*$/gm)].map((m) => m[1]);
  assert.deepEqual(ids, ['nvidia-app-mcp-client', 'nvidia-app-skill']);
  assert.equal((patch.match(/^\s+name:\s*'@deepseek-ai\/dsh-mcp-client'/gm) || []).length, 1);
  assert.equal((patch.match(/^\s+name:\s*'@deepseek-ai\/dsh-skill-filesystem'/gm) || []).length, 1);
  assert.ok(!/disabled:\s*true/.test(patch));
  assert.ok(!/https?:\/\//.test(patch), 'the endpoint must come from the discovery helper, not a hard-coded URL');
});

test('MCP client row uses the conflict-free nvidia-app-mcp namespace and reconnects without blocking DSH boot', () => {
  assert.match(patch, /^\s+serverName:\s*nvidia-app-mcp\s*$/m);
  assert.ok(!/^\s+serverName:\s*nvidia-app\s*$/m.test(patch), 'must not collide with a managed nvidia-app MCP entry');
  assert.match(patch, /^\s+transport:\s*streamable-http\s*$/m);
  assert.match(patch, /^\s+startupTimeoutMs:\s*30000\s*$/m);
  assert.match(patch, /^\s+failOnStartupError:\s*false\s*$/m);
  assert.match(patch, /^\s+toolCallTimeoutMs:\s*60000\s*$/m);
  assert.match(patch, /^\s+reconnect:\s*$/m);
  assert.match(patch, /^\s+enabled:\s*true\s*$/m);
  assert.match(patch, /^\s+initialDelayMs:\s*500\s*$/m);
  assert.match(patch, /^\s+maxDelayMs:\s*30000\s*$/m);
  assert.match(patch, /^\s+maxAttempts:\s*10\s*$/m);
});

test('skill provider only mounts this package\'s skills directory', () => {
  assert.match(patch, /^\s+providerName:\s*nvidia-app-plugin\s*$/m);
  assert.match(patch, /^\s+includeDefaultRoots:\s*false\s*$/m);
  assert.match(patch, /bundledSkillDir:\s*!!js .*'skills'\)/);
});

test('bundle patch !!js expressions evaluate to a valid endpoint and the bundled skills directory', () => {
  const lines = patch.split(/\r?\n/);
  const expressions = {};
  for (const line of lines) {
    const match = /^\s+(url|bundledSkillDir):\s*!!js\s+(.+?)\s*$/.exec(line);
    if (match) expressions[match[1]] = match[2];
  }
  assert.deepEqual(Object.keys(expressions).sort(), ['bundledSkillDir', 'url']);

  // DSH evaluates these expressions with the bundle entry as baseUrl.
  const baseUrl = path.join(ROOT, 'package.json');
  const evaluate = (source) => new Function('baseUrl', 'process', `return (${source});`)(baseUrl, process);

  const previousOverride = process.env.DSH_NVIDIA_APP_MCP_URL;
  process.env.DSH_NVIDIA_APP_MCP_URL = 'http://127.0.0.1:13577/mcp/';
  try {
    assert.equal(evaluate(expressions.url), 'http://127.0.0.1:13577/mcp');
  } finally {
    if (previousOverride === undefined) delete process.env.DSH_NVIDIA_APP_MCP_URL;
    else process.env.DSH_NVIDIA_APP_MCP_URL = previousOverride;
  }

  assert.equal(path.resolve(evaluate(expressions.bundledSkillDir)), path.join(ROOT, 'skills'));
  assert.ok(fs.existsSync(path.join(evaluate(expressions.bundledSkillDir), 'nvidia-app', 'SKILL.md')));
});

test('locale metadata is substantial, namespaced, and has no machine-specific detail page', () => {
  for (const [locale, title, keyword] of [
    ['en', 'NVIDIA App tools', 'bundled nvidia-app skill'],
    ['zh', 'NVIDIA App 工具', '内置 nvidia-app 技能'],
  ]) {
    const data = readJson(`locale/${locale}.json`);
    assert.deepEqual(Object.keys(data), ['meta']);
    assert.equal(data.meta.title, title);
    assert.equal(typeof data.meta.description, 'string');
    assert.ok(data.meta.description.length >= 200, `${locale} description should explain capabilities and privacy`);
    assert.ok(data.meta.description.length <= 1000, `${locale} description should stay concise`);
    assert.ok(data.meta.description.includes('mcp__nvidia-app-mcp__nvapp_'));
    assert.ok(data.meta.description.includes('server.json'));
    assert.ok(data.meta.description.includes(keyword));
    assert.ok(!('detail' in data.meta));
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'DETAIL.md')));
  const en = readJson('locale/en.json').meta.description;
  const zh = readJson('locale/zh.json').meta.description;
  assert.match(en, /retries the same resolved endpoint with bounded backoff; reload the plugin/i);
  assert.match(zh, /有限次退避重试；如果 NVIDIA App 重启后换了端口，请重新加载插件/);
  assert.ok(!en.includes('reconnects if the app restarts'));
  assert.ok(!zh.includes('应用重启后自动重连'));
});

test('icon is an original transparent 36x36 chain-link mark without scripts or embedded styles', () => {
  const svg = read('icon.svg');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 36 36" width="36" height="36"/);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="NVIDIA App MCP connection"/);
  assert.equal((svg.match(/<rect /g) || []).length, 2);
  assert.ok(!/<script|<style|<text|<image|href=|onload=|fill="#[0-9a-f]{3,8}"/i.test(svg));
  assert.ok(svg.includes('stroke="#76B900"'));
  assert.ok(svg.trim().endsWith('</svg>'));
});

test('bundled skill uses DSH tool names and no longer registers clients or connects directly', () => {
  const dir = path.join(ROOT, 'skills', 'nvidia-app');
  const docs = [
    'SKILL.md',
    ...fs.readdirSync(path.join(dir, 'references')).filter((f) => f.endsWith('.md')).map((f) => path.join('references', f)),
  ];
  const prefixedNames = new Set();

  for (const rel of docs) {
    const text = read(path.join('skills', 'nvidia-app', rel));
    assert.doesNotMatch(text, /(^|[^_])nvapp_/m, `${rel} contains an unprefixed NVIDIA tool name`);
    assert.ok(!text.includes('@local/nvidia-app-mcp'));
    for (const match of text.matchAll(/mcp__nvidia-app-mcp__(nvapp_[a-z0-9_]+)/g)) {
      prefixedNames.add(match[1]);
    }
    for (const match of text.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
      const target = path.resolve(path.dirname(path.join(dir, rel)), match[1]);
      assert.ok(fs.existsSync(target), `${rel} links to missing ${match[1]}`);
    }
  }

  for (const name of [
    'nvapp_client_get_applications',
    'nvapp_client_launch_application',
    'nvapp_client_get_driver_status',
    'nvapp_client_get_driver_release_notes',
    'nvapp_client_set_game_optimization',
    'nvapp_client_get_laptop_features',
    'nvapp_client_set_laptop_feature',
    'nvapp_overlay_get_status',
    'nvapp_overlay_capture',
    'nvapp_overlay_configure_stats',
    'nvapp_overlay_configure_filters',
    'nvapp_overlay_get_current_game_info',
  ]) {
    assert.ok(prefixedNames.has(name), `bundled skill should reference mcp__nvidia-app-mcp__${name}`);
  }

  const skill = read('skills/nvidia-app/SKILL.md');
  assert.match(skill, /^---\r?\nname: nvidia-app\r?\n/);
  assert.ok(skill.includes('name: nvidia-app'));
  assert.ok(!skill.includes('Obtain authentication tokens'));
  assert.ok(skill.includes('The plugin manages the MCP connection'));
  for (const removed of [
    'attempt `nvidia-app` registration',
    'Registration is the default path',
    'inspect `tools/list` on whichever connection',
    'connect directly to the loopback endpoint and say so',
    'offer to register `nvidia-app`',
    'live `tools/list` is authoritative',
  ]) {
    assert.ok(!skill.includes(removed), `SKILL.md should not still say: ${removed}`);
  }
  assert.ok(skill.includes("never authorizes a direct HTTP"));
  assert.ok(skill.includes('mcp__nvidia-app-mcp__nvapp_overlay_capture'));
  assert.ok(skill.includes('toggle_desktop_capture'));
  assert.ok(skill.includes('Capture and privacy'));

  const connection = read('skills/nvidia-app/references/connection.md');
  assert.ok(connection.includes('DSH_NVIDIA_APP_MCP_URL'));
  assert.ok(connection.includes('server.json'));
  assert.ok(connection.includes('13509'));
  assert.ok(connection.includes('49161'));
  assert.ok(connection.includes('pipe-only'));
});

test('license, attribution, changelog, and README are present and consistent', () => {
  const license = read('LICENSE');
  assert.match(license, /^MIT License\r?\n/);
  assert.ok(license.includes('Copyright (c) 2026 kongbaiming'));
  assert.ok(license.includes('THE SOFTWARE IS PROVIDED "AS IS"'));

  const notice = read('NOTICE.md');
  assert.ok(notice.includes('NVIDIA/skills'));
  assert.ok(notice.includes('CC BY 4.0'));
  assert.ok(notice.includes('not affiliated with'));
  assert.ok(notice.includes('skills/nvidia-app/SKILL.md'));
  assert.ok(fs.statSync(path.join(ROOT, 'skills', 'nvidia-app', 'LICENSE-CC-BY-4.0')).size > 15000);
  assert.ok(read('skills/nvidia-app/LICENSE-CC-BY-4.0').includes('Attribution 4.0 International'));

  const changelog = read('CHANGELOG.md');
  assert.ok(changelog.includes(`## [${pkg.version}]`));

  const readme = read('README.md');
  assert.ok(readme.startsWith('# NVIDIA App MCP for DeepSeek Harness'));
  assert.ok(readme.includes('## 简体中文'));
  assert.ok(readme.includes('github:kongbaiming/nvidia-app-mcp'));
  assert.ok(readme.includes('nvidia-app-mcp-client'));
  assert.ok(readme.includes('nvidia-app-skill'));
  assert.ok(readme.includes('npm run check'));
  assert.ok(readme.includes('This is an unofficial community plugin'));
});
