'use strict';

// Spark 1 serves one LLM at a time (DGX Control Center switches it): Qwen3.8/Qwen4 on :8000 behind an SSH tunnel, or
// GLM-5.3 Flash TP1 on the LAN address :8888 only. The app must find whichever serves now, point its shim there,
// keep a manual pin as pinned, and never key a conversion with the model that served before the switch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const vm = require('node:vm');

const mainSource = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main.js'), 'utf8');

function sliceFunction(name) {
  const match = mainSource.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const code = mainSource.slice(match.index);
  const end = /^\}/m.exec(code);
  return code.slice(0, end.index + 1);
}

function sliceConst(name) {
  const start = mainSource.indexOf(`const ${name} = [`);
  assert.ok(start >= 0, `Missing const ${name}`);
  const end = mainSource.indexOf('\n];', start);
  return mainSource.slice(start, end + 3).replace(`const ${name}`, `var ${name}`);
}

function context(extra = {}) {
  const ctx = vm.createContext({
    fetch, AbortSignal, URL, setTimeout, clearTimeout, console, Date, JSON, String, Number, Array, Boolean, Promise,
    path, os: { homedir: () => 'C:/Users/test' }, ...extra
  });
  vm.runInContext(sliceConst('GS24_CANDIDATES'), ctx);
  for (const name of ['remoteTunnelSpec', 'activeUpstreamCandidates', 'resolveActiveUpstream', 'upstreamLabel', 'pinnedUpstream']) {
    vm.runInContext(sliceFunction(name), ctx);
  }
  return ctx;
}

function fakeLLM(model) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ object: 'list', data: server.model ? [{ id: server.model }] : [] }));
    });
    server.model = model;
    server.listen(0, '127.0.0.1', () => {
      server.url = `http://127.0.0.1:${server.address().port}`;
      resolve(server);
    });
  });
}

function closedUrl() {
  return new Promise(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(`http://127.0.0.1:${port}`));
    });
  });
}

test('GLM TP1 is a direct LAN candidate on :8888 and :8000 is named as Qwen, not GLM', () => {
  const ctx = context();
  const glm = ctx.GS24_CANDIDATES.find(c => c.id === 'glm');
  assert.equal(glm.remotePort, 8888);
  assert.equal(glm.directUrl, 'http://192.168.0.70:8888');
  const at8000 = ctx.GS24_CANDIDATES.filter(c => c.dgxHost === '192.168.0.70' && c.remotePort === 8000);
  assert.equal(at8000.length, 1);
  assert.doesNotMatch(at8000[0].name, /GLM/);
});

test('auto mode asks the configured tunnel first, then the known tunnels, then GLM on the LAN', () => {
  const ctx = context();
  const urls = ctx.activeUpstreamCandidates({ autoSelect: true, tunnelPort: 18040 }, ctx.GS24_CANDIDATES);
  assert.equal(urls[0], 'http://127.0.0.1:18040');
  assert.ok(urls.includes('http://127.0.0.1:18000'));
  assert.ok(urls.includes('http://192.168.0.70:8888'));
  assert.equal(new Set(urls).size, urls.length);
});

test('a manual pin is the only endpoint asked', () => {
  const ctx = context();
  assert.deepEqual(
    Array.from(ctx.activeUpstreamCandidates({ autoSelect: false, tunnelPort: 18040 }, ctx.GS24_CANDIDATES)),
    ['http://127.0.0.1:18040']
  );
  assert.equal(ctx.pinnedUpstream({ autoSelect: false, directUrl: 'http://192.168.0.70:8888' }), 'http://192.168.0.70:8888');
  assert.equal(ctx.pinnedUpstream({ autoSelect: true, directUrl: 'http://192.168.0.70:8888' }), '');
});

test('a direct target needs no tunnel; auto mode keeps the Qwen tunnel ready, a pin opens none', () => {
  const ctx = context();
  const auto = ctx.remoteTunnelSpec({ autoSelect: true, directUrl: 'http://192.168.0.70:8888', tunnelPort: 0 });
  assert.equal(auto.remotePort, 8000);
  assert.equal(auto.tunnelPort, 18040);
  assert.equal(auto.directUrl, undefined);
  assert.equal(ctx.remoteTunnelSpec({ autoSelect: false, directUrl: 'http://192.168.0.70:8888' }), null);
  const tunnel = { autoSelect: true, tunnelPort: 18040, remotePort: 8000 };
  assert.equal(ctx.remoteTunnelSpec(tunnel), tunnel);
});

test('the first endpoint that serves a model wins; a dead tunnel or an empty list does not', async () => {
  const ctx = context();
  const empty = await fakeLLM('');
  const glm = await fakeLLM('GLM-5.3-Flash');
  try {
    const found = await ctx.resolveActiveUpstream([await closedUrl(), empty.url, glm.url], 800);
    assert.equal(found.url, glm.url);
    assert.equal(found.model, 'GLM-5.3-Flash');
    assert.equal(await ctx.resolveActiveUpstream([await closedUrl(), empty.url], 800), null);
  } finally {
    empty.close();
    glm.close();
  }
});

test('the status line names the connection path', () => {
  const ctx = context();
  assert.equal(ctx.upstreamLabel('http://127.0.0.1:18000'), 'SSH 터널 :18000');
  assert.equal(ctx.upstreamLabel('http://192.168.0.70:8888'), '직접 연결 192.168.0.70:8888');
  assert.equal(ctx.upstreamLabel(''), '');
});

test('after the served model moves, recovery re-points the shim without an app restart', async () => {
  const qwenDead = await closedUrl();
  const glm = await fakeLLM('GLM-5.3-Flash');
  const spawned = [];
  const ctx = context({
    remoteShimUpstream: qwenDead,
    remoteShimProcess: { exitCode: null, kill() { this.exitCode = 0; } },
    remoteInfo: { reachable: false, shim: true },
    readRemoteConfig: () => ({ autoSelect: true, tunnelPort: 0 }),
    appendServerLog: () => {},
    tunnelPortOpen: async () => true,
    ensureRemoteTunnel: () => false,
    probeRemote: async () => {
      ctx.remoteInfo = { reachable: ctx.remoteShimUpstream === glm.url, shim: true, model: 'GLM-5.3-Flash' };
      return ctx.remoteInfo;
    },
    ensureRemoteShim: upstream => { spawned.push(upstream); ctx.remoteShimProcess = { exitCode: null }; return true; }
  });
  try {
    // Only this test's own endpoints: never the PC's real tunnels on 18000/18020.
    ctx.activeUpstreamCandidates = () => [qwenDead, glm.url];
    vm.runInContext(sliceFunction('recoverRemote'), ctx);
    assert.equal(await ctx.recoverRemote(), true);
    assert.deepEqual(spawned, [glm.url]);
    assert.equal(ctx.remoteShimUpstream, glm.url);
  } finally {
    glm.close();
  }
});

test('the conversion writer identity is asked again when the last probe is stale', async () => {
  const glm = await fakeLLM('GLM-5.3-Flash');
  try {
    const ctx = context({
      REMOTE_INFERENCE: true,
      remoteInfo: { model: 'Qwen4 DealignAI Q8 + Korean Fix', reachable: false, checkedAt: Date.now() },
      gs20ModelCache: { id: '', at: 0 },
      remoteEndpoint: () => glm.url,
      persistRemoteModel: () => {},
      fs: { readFileSync: () => { throw new Error('none'); } },
      remoteModelFile: 'x',
      modelPath: () => 'local.gguf'
    });
    vm.runInContext(sliceFunction('gs20ActiveModel'), ctx);
    assert.equal(await ctx.gs20ActiveModel(), 'GLM-5.3-Flash');
    ctx.remoteInfo = { model: 'GLM-5.3-Flash', reachable: true, checkedAt: Date.now() };
    glm.model = 'something-else';
    assert.equal(await ctx.gs20ActiveModel(), 'GLM-5.3-Flash');
  } finally {
    glm.close();
  }
});
