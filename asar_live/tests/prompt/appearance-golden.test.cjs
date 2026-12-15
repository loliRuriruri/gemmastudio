'use strict';

// Golden record of the character appearance lookup (findCharacterAppearance and the index and fcdb
// loading behind it), recorded before it moved out of main.js (stage 0b of the Imagination Studio port).
// The data is a small subset of the real GemmaStudio_Data files; the network, the writer model, the
// success cache and the pilot catalog are stubs. To record again on purpose:
//   GS_UPDATE_APPEARANCE_GOLDEN=1 node --test tests/prompt/appearance-golden.test.cjs
// The cases are in fixtures/appearance-golden/cases.cjs; appearance-core-golden.test.cjs runs them through
// the module alone.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const DATA = path.join(__dirname, 'fixtures', 'appearance-golden');
const GOLDEN = path.join(DATA, 'golden.json');
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));
const CharacterProfiles = require(path.join(SRC, 'character-profiles.js'));
const PromptSearch = require(path.join(SRC, 'prompt-search.js'));
const CORE_FILE = path.join(SRC, 'character-appearance-core.js');

// main.js code the lookup runs through. Names main.js no longer defines are skipped.
const MAIN_FUNCTIONS = [
  'characterDictionaryFile', 'getCharacterAppearanceIndex', 'fcdbKeyAliases', 'fcdbLookup', 'fcdbLookupWithMeta',
  'getFcdbAppearanceIndex', 'fcdbTraitsFromText', 'referenceZonesForPrompt', 'mergeAliasCharacterMentions',
  'applyExplicitSubjectConstraints', 'findCharacterAppearance'
];

function mainCode(source) {
  const parts = [];
  const blocklist = source.match(/^const FCDB_BLOCKLIST = new Set\(\[[\s\S]*?\]\);/m);
  if (blocklist) parts.push(blocklist[0]);
  for (const name of MAIN_FUNCTIONS) {
    const match = source.match(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    if (!match) continue;
    const code = source.slice(match.index);
    parts.push(code.slice(0, /^\}/m.exec(code).index + 1));
  }
  return parts.join('\n');
}

const { GENTIL, GANYU, CASES, sanitize, digest, stubs } = require('./fixtures/appearance-golden/cases.cjs');

// One world per case: a fresh main.js sandbox over the fixture data with the case's stubs.
function world(testCase) {
  const logs = [];
  const { calls, store, catalog, extractNames, lookupOnline } = stubs(testCase);
  const ctx = {
    fs, path, crypto, JSON, Math, Date, Set, Map, Array, Object, String, Number, RegExp, Promise,
    bundleDir: DATA, dataDir: path.join(DATA, 'data'), modelDir: path.join(DATA, 'models'), __dirname: path.join(DATA, 'none'),
    appendServerLog: line => logs.push(String(line)),
    characterAppearanceIndex: null, fcdbAppearanceIndex: null, lastAppearanceLookupError: '',
    settings: { creatorFcdbAppearance: testCase.fcdb === true },
    PromptExtractor, CharacterProfiles, PromptSearch,
    CharacterAppearanceCore: fs.existsSync(CORE_FILE) ? require(CORE_FILE) : undefined,
    getAppearanceSuccessStore: () => store,
    getPilotCatalog: () => catalog,
    extractAppearanceNames: extractNames,
    lookupCharacterAppearance: async (tag, name) => {
      const { hit, error } = await lookupOnline(tag, name);
      ctx.lastAppearanceLookupError = error;
      return hit;
    }
  };
  vm.createContext(ctx);
  vm.runInContext(mainCode(fs.readFileSync(path.join(SRC, 'main.js'), 'utf8')), ctx);
  return { ctx, calls, logs, store, catalog };
}

async function runCase(testCase) {
  const w = world(testCase);
  const options = { ...(testCase.options || {}) };
  if (options.issues) options.issues = [];
  const looks = await w.ctx.findCharacterAppearance(testCase.text, options);
  return { looks: sanitize(looks), issues: sanitize(options.issues || null), calls: sanitize(w.calls), logs: w.logs };
}

async function recordAll() {
  const record = { cases: {} };
  for (const testCase of CASES) record.cases[testCase.id] = await runCase(testCase);
  const w = world({});
  const index = w.ctx.getCharacterAppearanceIndex();
  const fcdb = w.ctx.getFcdbAppearanceIndex();
  record.index = { digest: digest(index), keys: Object.keys(index).sort(), byTag: Object.keys(index.byTag || {}).length, logs: w.logs.slice() };
  record.fcdb = {
    digest: digest(fcdb),
    size: fcdb.size,
    lookups: ['ganyu_(genshin_impact)', 'Abby_Anderson', 'test heroine (original)', 'nobody_here', '2b'].map(tag => sanitize(w.ctx.fcdbLookupWithMeta(fcdb, tag))),
    texts: [
      '[캐릭터 > X] Y 출신. 머리색 platinum blonde. 가슴 very large. 엉덩이 large. 의상: red scarf, school-uniform, Genshin Impact, a very long outfit name that goes on and on',
      '머리색 white blue. 가슴 small. 의상: theatrical aristocratic blue tailcoat, ruffled cravat',
      ''
    ].map(text => w.ctx.fcdbTraitsFromText(text))
  };
  record.zones = ['"감우" 라는 간판', '젠틸돈나가 감우를 그린 포스터를 봄', '포스터 속 프리렌이 그려져 있다', '액자 안의 감우 그림'].map(text => w.ctx.referenceZonesForPrompt(text));
  return record;
}

test('the character appearance lookup gives the same characters, traits, issues and calls as the golden record', async () => {
  const record = JSON.parse(JSON.stringify(await recordAll()));
  if (process.env.GS_UPDATE_APPEARANCE_GOLDEN === '1') fs.writeFileSync(GOLDEN, JSON.stringify(record, null, 1) + '\n');
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  assert.deepEqual(Object.keys(record.cases), Object.keys(golden.cases));
  for (const id of Object.keys(golden.cases)) assert.deepEqual(record.cases[id], golden.cases[id], id);
  assert.deepEqual(record.index, golden.index, 'character index');
  assert.deepEqual(record.fcdb, golden.fcdb, 'fcdb index');
  assert.deepEqual(record.zones, golden.zones, 'reference zones');
});

test('the appearance golden record covers the paths it is meant to protect', () => {
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  const c = golden.cases;
  const tags = id => c[id].looks.map(hit => hit.tag);
  assert.deepEqual(tags('one-name'), [GENTIL]);
  assert.equal(tags('two-names').length, 2);
  assert.ok(c['writer-extracts'].calls.some(call => call[0] === 'extract'));
  assert.ok(!c['one-name'].calls.some(call => call[0] === 'extract'), 'no writer call when the dictionary finds a name');
  assert.ok(c['saved-fresh'].looks[0].fromSuccessCache && !c['saved-fresh'].calls.some(call => call[0] === 'online'));
  assert.ok(c['online-miss'].issues.length === 1 && c['online-miss'].issues[0].reason === 'rate-limited');
  assert.ok(c['online-miss-fcdb'].looks[0].fcdbOnly);
  assert.ok(c['subjects-pin-skip'].looks.some(hit => hit.skipCatalog));
  assert.ok(c['subjects'].looks.some(hit => hit.unresolvedAppearance));
  assert.ok(!tags('quoted-name').includes(GANYU), 'a quoted name is not a character');
  assert.ok(golden.index.logs.some(line => /GS-52/.test(line)), 'extra CSV merged into the index');
  assert.ok(golden.fcdb.size > 100);
});
