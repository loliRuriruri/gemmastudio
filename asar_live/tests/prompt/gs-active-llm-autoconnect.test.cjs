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
    fetch, AbortSignal, URL, setTimeout, clearTimeout, console, Date, JSON, String, Number, Array, Boolean, Promise, Set,
    remoteGeneration: 0,
    gs20ModelCache: { id: '', at: 0 },
    fs: { existsSync: () => false, readFileSync: () => { throw new Error('none'); } },
    process: { env: {} },
    path, os: { homedir: () => 'C:/Users/test' }, ...extra
  });
  vm.runInContext(sliceConst('GS24_CANDIDATES'), ctx);
  for (const name of [
    'normalizeShimUpstreamBase', 'isApprovedUpstreamUrl', 'isActiveLlmDescriptorFresh', 'readActiveLlmDescriptor',
    'bumpRemoteGeneration', 'isDirectUpstreamUrl', 'upstreamEndpointLabel', 'remoteTunnelSpec',
    'activeUpstreamCandidates', 'resolveActiveUpstream', 'upstreamLabel', 'pinnedUpstream'
  ]) {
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

test('GS-07 candidates do not collide with Windows 18000/18020 tunnels or dead DGX2:8888', () => {
  const ctx = context();
  const ports = ctx.GS24_CANDIDATES.map(c => Number(c.tunnelPort) || 0).filter(p => p > 0);
  assert.equal(ports.includes(18000), false);
  assert.equal(ports.includes(18020), false);
  assert.equal(ctx.GS24_CANDIDATES.some(c => c.dgxHost === '192.168.0.72'), false);
});

test('GS-REV-1 bumps generation, clears gs20ModelCache, and drops stale fetch replies', async () => {
  const slow = await fakeLLM('Qwen-Old');
  try {
    const ctx = context({
      REMOTE_INFERENCE: true,
      remoteGeneration: 0,
      gs20ModelCache: { id: 'Qwen-Old', at: Date.now() },
      remoteInfo: { reachable: false, model: 'Qwen-Old', checkedAt: 0 },
      remoteEndpoint: () => slow.url,
      persistRemoteModel: () => {},
      modelPath: () => 'local.gguf'
    });
    vm.runInContext(sliceFunction('gs20ActiveModel'), ctx);
    ctx.bumpRemoteGeneration();
    assert.equal(ctx.gs20ModelCache.id, '');
    assert.equal(ctx.remoteGeneration, 1);

    // Simulate generation bump mid-flight before gs20ActiveModel finishes resolving
    let origFetch = ctx.fetch;
    ctx.fetch = async (url, opts) => {
      const r = await origFetch(url, opts);
      ctx.bumpRemoteGeneration();
      return r;
    };
    const model = await ctx.gs20ActiveModel();
    assert.equal(model, '');
  } finally {
    slow.close();
  }
});

test('GS-REV-3 shows direct LAN error text instead of fake SSH tunnel error', () => {
  const ctx = context({
    REMOTE_INFERENCE: true,
    serverState: 'offline',
    serverLogs: [],
    SERVER_PORT: 46454,
    remoteInfo: { reachable: false, shim: true, switching: false, model: '', upstream: 'http://192.168.0.70:8888' },
    readRemoteConfig: () => ({ autoSelect: false, directUrl: 'http://192.168.0.70:8888', tunnelPort: 0 }),
    remoteEndpoint: () => 'http://127.0.0.1:46454',
    remoteTunnelPort: () => 18000,
    serverBinary: () => 'x',
    modelPath: () => 'y',
    fs: { existsSync: () => false, readFileSync: () => '' }
  });
  vm.runInContext(sliceFunction('backendStatus'), ctx);
  const st = ctx.backendStatus();
  assert.match(st.detail, /직접 연결\(192\.168\.0\.70:8888\)/);
  assert.doesNotMatch(st.detail, /SSH 터널/);
});

test('Phase 3 universal descriptor supports switching block and future model/port without code edits', async () => {
  const future = await fakeLLM('FutureLab/Hyperion-140B');
  try {
    let desc = {
      schema_version: 1,
      state: 'switching',
      model_id: 'FutureLab/Hyperion-140B',
      display_name: 'Hyperion 140B',
      api_base_url: future.url + '/v1'
    };
    const ctx = context();
    ctx.readActiveLlmDescriptor = () => desc;
    const blocked = await ctx.resolveActiveUpstream(['http://127.0.0.1:1'], 800);
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.state, 'switching');

    desc = { ...desc, state: 'ready' };
    const ready = await ctx.resolveActiveUpstream(['http://127.0.0.1:1'], 800);
    assert.equal(ready.source, 'descriptor');
    assert.equal(ready.url, future.url);
    assert.equal(ready.model, 'FutureLab/Hyperion-140B');
  } finally {
    future.close();
  }
});

test('Phase 3 ambiguity guard refuses blind selection under strict mode when 2 different models answer', async () => {
  const m1 = await fakeLLM('Model-One');
  const m2 = await fakeLLM('Model-Two');
  try {
    const ctx = context();
    const res = await ctx.resolveActiveUpstream([m1.url, m2.url], 800, { strict: true });
    assert.equal(res.blocked, true);
    assert.equal(res.state, 'ambiguous');
    assert.equal(res.ambiguous, true);
  } finally {
    m1.close();
    m2.close();
  }
});

test('Phase 2/3 unapproved external URL, stale descriptor fallback, mismatch detection, and same-model revision cache busting', async () => {
  const live = await fakeLLM('Qwen4 DealignAI Q8 + Korean Fix');
  try {
    let desc = {
      version: 1,
      state: 'ready',
      model_id: 'Evil/Model',
      api_base_url: 'https://evil.example.com/v1',
      updated_at: '2099-01-01T00:00:00Z'
    };
    const ctx = context({
      REMOTE_INFERENCE: true,
      remoteInfo: { model: 'FutureOrg/Nova-72B', revision: 'rev-a', reachable: true, checkedAt: Date.now() },
      gs20ModelCache: { id: 'FutureOrg/Nova-72B', revision: 'rev-a', at: Date.now() },
      remoteEndpoint: () => live.url,
      persistRemoteModel: () => {},
      modelPath: () => 'local.gguf'
    });
    ctx.readActiveLlmDescriptor = () => desc;
    vm.runInContext(sliceFunction('gs20ActiveRevision'), ctx);
    vm.runInContext(sliceFunction('gs20ActiveModel'), ctx);

    const rejected = await ctx.resolveActiveUpstream([live.url], 800);
    assert.equal(rejected.blocked, true);
    assert.equal(rejected.state, 'error');

    // Stale switching descriptor recovers to live verified candidate
    desc = { version: 1, state: 'switching', model_id: 'Qwen4 DealignAI Q8 + Korean Fix', updated_at: '2020-01-01T00:00:00Z', switching_ttl_sec: 60 };
    const recovered = await ctx.resolveActiveUpstream([live.url], 800);
    assert.equal(recovered.url, live.url);
    assert.equal(recovered.model, 'Qwen4 DealignAI Q8 + Korean Fix');

    // Mismatched model_id clears stale descriptor revision
    desc = { version: 1, state: 'ready', model_id: 'OldModel', revision: 'stale-rev', api_base_url: live.url, updated_at: '2099-01-01T00:00:00Z' };
    const mismatched = await ctx.resolveActiveUpstream([live.url], 800);
    assert.equal(mismatched.mismatchDetected, true);
    assert.equal(mismatched.revision, '');

    // Same model_id with bumped weight revision invalidates conversion identity/cache
    live.model = 'FutureOrg/Nova-72B';
    desc = { version: 1, state: 'ready', model_id: 'FutureOrg/Nova-72B', revision: 'rev-b', updated_at: '2099-01-01T00:00:00Z' };
    assert.equal(ctx.gs20ActiveRevision(), 'rev-b');
    const resolvedModel = await ctx.gs20ActiveModel();
    assert.equal(resolvedModel, 'FutureOrg/Nova-72B');
    assert.equal(ctx.gs20ModelCache.revision, 'rev-b');
  } finally {
    live.close();
  }
});
