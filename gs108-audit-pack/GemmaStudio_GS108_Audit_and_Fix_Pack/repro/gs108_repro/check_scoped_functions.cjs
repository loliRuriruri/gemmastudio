'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const output = path.resolve(process.env.GS108_AUDIT_OUTPUT || __dirname);
const defaultPacket = path.resolve(__dirname, '../../audit/gs108_20261202/gs108-evidence-2026-12-02');
const hasDefaultPacket = fs.statSync(defaultPacket, { throwIfNoEntry: false })?.isDirectory();
const portable = Boolean(process.env.GS108_EVIDENCE_ZIP || process.env.GS108_AUDIT_OUTPUT || !hasDefaultPacket);
const packet = path.resolve(process.env.GS108_EVIDENCE_ROOT || (portable ? path.join(output, 'evidence') : defaultPacket));
const runtime = path.join(output, 'runtime');
const contract = require(path.join(runtime, 'src/prompt-contract'));
const profiles = require(path.join(runtime, 'src/character-profiles'));
const renderer = fs.readFileSync(path.join(runtime, 'src/renderer.js'), 'utf8');
const main = fs.readFileSync(path.join(runtime, 'src/main.js'), 'utf8');
const expected = JSON.parse(fs.readFileSync(path.join(packet, 'pack/queue-inspector-records.json'), 'utf8'));
const fixture = fs.mkdtempSync(path.join(output, 'scoped-fixtures-'));

function hash(body) {
  return crypto.createHash('sha256').update(body).digest('hex');
}

function extract(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.ok(start >= 0 && end > start);
  return { startLine: source.slice(0, start).split('\n').length, code: source.slice(start, end).trimEnd() };
}

function sourceDetails(extracted) {
  return { startLine: extracted.startLine, sha256: hash(extracted.code) };
}

function node(name) {
  return {
    name,
    children: [],
    classList: { toggle() {} },
    setAttribute() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
  };
}

function inspectorRows(submission) {
  const definition = extract(renderer, 'function renderPromptInspector()', '// ── 프롬프트 변환 결과 인스펙터 끝');
  const constants = extract(renderer, 'const PROMPT_INSPECTOR_KINDS', 'let creatorTranslateBypassOnce');
  const selectors = new Map();
  const context = vm.createContext({
    state: {
      promptInspectorKind: 'video',
      promptInspectorPinned: true,
      promptInspectorOpen: true,
      promptConversions: { video: { at: 1, via: 'llm', prompt: 'synthetic visual', submission } },
    },
    $: selector => {
      if (!selectors.has(selector)) selectors.set(selector, node(selector));
      return selectors.get(selector);
    },
    $$: () => [],
    document: { createElement: node },
  });
  vm.runInContext(`${constants.code}\n${definition.code}\nrenderPromptInspector()`, context, { timeout: 1000 });
  const rows = selectors.get('#cpiMeta').children.map(row => ({
    term: row.children[0].textContent,
    value: row.children[1].textContent,
  }));
  return { definition: sourceDetails(definition), rows };
}

function stageRecord(row) {
  return {
    requestId: row.requestId,
    submitKey: row.submitKey,
    status: row.status,
    queueId: row.queueId || '',
    cacheId: row.cacheId || '',
    resubmit: row.resubmit,
  };
}

async function inspect() {
  const ledger = new contract.RequestLedger();
  const conditioning = { source: 'conditioning-graph', positive: 'visual sentence', audio: 'rain' };
  const plan = { requestId: 'evidence-video', kind: 'video', conditioningConsumed: conditioning };
  const ports = { queueConditioning: async () => 'queue-conditioning', queueSampling: async () => 'queue-sampling' };
  const first = await contract.runCreatorStages(ledger, plan, ports);
  assert.equal(first.ok, expected.videoMiss.ok);
  assert.deepEqual(first.sends, expected.videoMiss.sends);
  assert.deepEqual(first.stages.map(stageRecord), expected.videoMiss.stages);
  const repeat = await contract.runCreatorStages(ledger, plan, ports);
  assert.equal(repeat.reason, expected.sameRequestSecondTransmit.reason);
  assert.deepEqual(repeat.sends, expected.sameRequestSecondTransmit.sends);

  const inspector = inspectorRows({ requestId: plan.requestId, submitKey: 'sampling', stages: first.stages, conditioning });
  const matched = inspector.rows.filter(row => expected.inspectorRows.some(entry => row.term === entry.term));
  assert.deepEqual(matched, expected.inspectorRows);
  const missing = inspectorRows({ requestId: plan.requestId, submitKey: 'sampling', stages: first.stages, conditioning: { source: 'conditioning-cache', audioStatus: 'empty' } });
  assert.deepEqual(missing.rows.filter(row => row.term.startsWith('컨디셔닝')), [
    { term: '컨디셔닝 출처', value: 'conditioning-cache' },
    { term: '컨디셔닝 문장', value: '미확인' },
    { term: '컨디셔닝 오디오', value: '빈 값' },
  ]);

  let invoked = 0;
  const lostLedger = new contract.RequestLedger();
  const attempt = await contract.runCreatorStages(lostLedger, { requestId: 'diagnostic-ack-lost', kind: 'video' }, {
    queueConditioning: async () => {
      invoked += 1;
      throw new Error('simulated lost acknowledgment');
    },
    queueSampling: async () => { throw new Error('sampling unexpectedly attempted'); },
  });
  assert.equal(invoked, 1);
  assert.equal(attempt.sends.conditioning, 0);
  assert.equal(attempt.reason, 'submission-unknown');
  return {
    rendererFunction: inspector.definition,
    exactProductionFunction: true,
    browserDom: false,
    stubDomRowsMatchingPacket: matched,
    lostAcknowledgment: { stubCalls: invoked, sends: attempt.sends, result: attempt.reason },
  };
}

function readPilot() {
  const definition = extract(main, 'function getPilotCatalog()', 'async function findCharacterAppearance');
  const data = path.join(packet, 'data');
  const manifest = fs.readFileSync(path.join(data, 'manifest.json'));
  const characters = fs.readFileSync(path.join(data, 'danbooru_character.pilot.csv'));
  const artists = fs.readFileSync(path.join(data, 'danbooru_artist.pilot.csv'));

  function load(label, manifestBody, artistBody) {
    const bundleDir = path.join(fixture, label);
    const active = path.join(bundleDir, 'prompt-v2/noob-wiki/active');
    fs.mkdirSync(active, { recursive: true });
    fs.writeFileSync(path.join(active, 'manifest.json'), manifestBody);
    fs.writeFileSync(path.join(active, 'danbooru_character.pilot.csv'), characters);
    fs.writeFileSync(path.join(active, 'danbooru_artist.pilot.csv'), artistBody);
    const context = vm.createContext({ path, fs, bundleDir, CharacterProfiles: profiles });
    const result = vm.runInContext(`let pilotCatalogCache = null;\n${definition.code}\ngetPilotCatalog()`, context, { timeout: 1000 });
    return {
      characters: Array.from(result.characters.keys()),
      artists: Array.from(result.artists, row => row.artist),
      revision: result.revision || null,
      combinedCsvHash: hash(Buffer.concat([characters, artistBody])),
      manifestHash: JSON.parse(manifestBody).localSha256,
    };
  }

  const valid = load('unaltered', manifest, artists);
  assert.equal(valid.characters.length, 3);
  assert.equal(valid.artists.length, 4);
  assert.ok(valid.artists.includes('wlop') && !valid.artists.includes('ask'));
  assert.equal(valid.combinedCsvHash, valid.manifestHash);
  const wrongRevisionManifest = JSON.stringify({ ...JSON.parse(manifest), sourceRevision: 'diagnostic-wrong-revision' });
  const wrongRevision = load('wrong-revision', wrongRevisionManifest, artists);
  assert.equal(wrongRevision.characters.length, 0);
  assert.equal(wrongRevision.artists.length, 0);
  const tamperedArtists = Buffer.from(artists.toString('utf8').replace('wlop,wlop,', 'audit_fixture_artist,audit_fixture_artist,'));
  assert.notEqual(hash(tamperedArtists), hash(artists));
  const changedCsv = load('altered-copy', manifest, tamperedArtists);
  assert.notEqual(changedCsv.combinedCsvHash, changedCsv.manifestHash);
  assert.ok(changedCsv.artists.includes('audit_fixture_artist'));
  return { mainFunction: sourceDetails(definition), exactProductionFunction: true, valid, wrongRevision, changedCsv };
}

(async () => {
  try {
    const result = { reader: readPilot(), inspector: await inspect() };
    const serialized = JSON.stringify(result, null, 2) + '\n';
    fs.writeFileSync(path.join(output, 'scoped-functions.json'), serialized);
    process.stdout.write(serialized);
  } finally {
    fs.rmSync(fixture, { recursive: true });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
