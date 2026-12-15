'use strict';

// Golden record of the character appearance lookup (findCharacterAppearance and the index and fcdb
// loading behind it), recorded before it moved out of main.js (stage 0b of the Imagination Studio port).
// The data is a small subset of the real GemmaStudio_Data files; the network, the writer model, the
// success cache and the pilot catalog are stubs. To record again on purpose:
//   GS_UPDATE_APPEARANCE_GOLDEN=1 node --test tests/prompt/appearance-golden.test.cjs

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

const GENTIL = 'gentildonna_(umamusume)';
const GANYU = 'ganyu_(genshin_impact)';
const FURINA = 'furina_(genshin_impact)';
const DAY = 24 * 60 * 60 * 1000;

// Each case: the request, the options main.js passes, and what the stubbed world holds.
//   online: tag -> online hit (or null = lookup fails with onlineError); extract: the writer's raw reply;
//   saved/edits: success cache and user edits; catalog: pilot catalog profiles; fcdb: fcdb on.
const CASES = [
  { id: 'one-name', text: '젠틸돈나가 카페에 앉아 커피를 마심', online: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'horse_tail', 'yellow_eyes', 'tiara'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'two-names', text: '감우와 젠틸돈나가 함께 공원을 걷는다', online: {
    [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' },
    [GANYU]: { traits: ['blue_hair', 'long_hair', 'horns', 'purple_eyes', 'bell'], name: 'Ganyu', copyright: 'genshin_impact' },
    [FURINA]: { traits: ['white_hair', 'blue_hair', 'multicolored_hair', 'heterochromia', 'top_hat'], name: 'Furina', copyright: 'genshin_impact' } } },
  { id: 'english-tag', text: 'gentildonna \\(umamusume\\), 카페에서 커피', online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'pinned-v1', text: '«gentildonna_(umamusume)»와 감우가 비 오는 밤에 서 있음', online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'pinned-v2', text: '«gentildonna_(umamusume)»와 감우가 비 오는 밤에 서 있음', options: { pinPolicyVersion: 2 }, online: {
    [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' },
    [GANYU]: { traits: ['blue_hair', 'horns'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'subjects', text: '젠틸돈나와 오리지널 소녀가 이야기함', options: { limit: 6, subjects: [
    { subjectId: 's1', tag: GENTIL, name: '젠틸돈나', sourceName: '젠틸돈나', sourceSpan: { start: 0, end: 4 } },
    { subjectId: 's2', tag: '', name: '오리지널 소녀', sourceName: '오리지널 소녀' }] },
    online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'subjects-pin-skip', text: '«ganyu_(genshin_impact)»와 젠틸돈나', options: { limit: 6, subjects: [
    { subjectId: 's1', tag: GANYU, name: '감우' }, { subjectId: 's2', tag: GENTIL, name: '젠틸돈나' }] },
    online: { [GANYU]: { traits: ['blue_hair', 'horns'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'quoted-name', text: '"감우" 라는 간판이 걸린 카페에 젠틸돈나가 있음', online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'poster-name', text: '프리렌 포스터가 걸린 방에서 젠틸돈나가 쉰다', online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'writer-extracts', text: '장송의 그 엘프 마법사가 꽃밭에 서 있다', extract: '{"characters":[{"name":"Frieren","tag":"frieren"}]}', online: { frieren: { traits: ['white_hair', 'twintails', 'pointy_ears', 'green_eyes'], name: 'Frieren', copyright: 'sousou_no_frieren' } } },
  { id: 'writer-extracts-unconfirmed', text: '그 엘프 마법사가 꽃밭에 서 있다', extract: '{"characters":[{"name":"Frieren","tag":"frieren"}]}' },
  { id: 'nobody', text: '비 오는 도시의 밤, 우산 든 소녀', extract: '{"characters":[]}' },
  { id: 'limit-one', text: '젠틸돈나와 감우', options: { limit: 1 }, online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'limit-zero', text: '감우와 젠틸돈나', options: { limit: 0 } },
  { id: 'unmatched-name', text: '푸리나가 무대에 선다', extract: '{"characters":[{"name":"Furina","tag":"furina_(genshin_impact)"}]}' },
  { id: 'saved-fresh', text: '젠틸돈나가 웃는다', saved: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'yellow_eyes'], name: 'Gentildonna', copyright: 'umamusume', ageDays: 2 } } },
  { id: 'saved-stale', text: '젠틸돈나가 웃는다', saved: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume', ageDays: 4000 } }, online: { [GENTIL]: { traits: ['brown_hair', 'yellow_eyes', 'horse_tail'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'user-edit', text: '감우가 책을 읽는다', edits: { [GANYU]: { traits: ['black_hair', 'glasses'] } }, online: { [GANYU]: { traits: ['blue_hair', 'horns', 'purple_eyes'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'catalog', text: '감우가 무대에 선다', catalog: { [GANYU]: { traits: ['white_hair', 'blue_eyes', 'top_hat'], works: ['genshin_impact'] } } },
  { id: 'online-miss', text: '감우가 책을 읽는다', options: { issues: true }, onlineError: 'rate-limited' },
  { id: 'online-miss-fcdb', text: '감우가 책을 읽는다', options: { issues: true }, fcdb: true, onlineError: 'offline' },
  { id: 'online-hit-fcdb', text: '감우가 책을 읽는다', fcdb: true, online: { [GANYU]: { traits: ['blue_hair'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'online-miss-subjects', text: '감우와 젠틸돈나', options: { issues: true, limit: 6, subjects: [{ subjectId: 's1', tag: GANYU, name: '감우' }, { subjectId: 's2', tag: GENTIL, name: '젠틸돈나' }] }, onlineError: 'timeout' },
  { id: 'fcdb-miss-subjects', text: '감우와 젠틸돈나', options: { limit: 6, subjects: [{ subjectId: 's1', tag: GENTIL, name: '젠틸돈나' }] }, fcdb: true, onlineError: 'offline' },
  { id: 'no-clothing', text: '알몸의 감우가 온천에 있다', online: { [GANYU]: { traits: ['blue_hair', 'horns', 'detached_sleeves', 'bodysuit', 'bell'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'explicit-constraints', text: '젠틸돈나는 단발에 안경을 쓰고, 티아라는 빼줘', online: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'tiara', 'yellow_eyes'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'alias-mention', text: '미쿠가 무대에서 노래함', online: { hatsune_miku: { traits: ['aqua_hair', 'twintails', 'aqua_eyes'], name: 'Hatsune Miku', copyright: 'vocaloid' } } },
  { id: 'extra-csv-character', text: '테스트 히로인이 교실에 있다', fcdb: true, onlineError: 'offline' },
  { id: 'english-name', text: 'abby anderson standing in the rain', fcdb: true, onlineError: 'offline' }
];

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value instanceof Map) return { map: [...value.entries()].map(([k, v]) => [k, sanitize(v)]) };
  if (value instanceof Set) return { set: [...value].map(sanitize) };
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = key === 'ageMs' ? (value[key] == null ? null : 'age') : sanitize(value[key]);
    return out;
  }
  return value;
}
const digest = value => crypto.createHash('sha256').update(JSON.stringify(sanitize(value))).digest('hex');

// The case's stubbed outside world, recording every call in order.
function stubs(testCase) {
  const calls = [];
  const now = Date.now();
  const saved = {};
  for (const [tag, item] of Object.entries(testCase.saved || {})) {
    const { ageDays, ...rest } = item;
    saved[tag] = { ...rest, storedAt: new Date(now - ageDays * DAY).toISOString(), stale: false };
  }
  const store = {
    readSuccess: tag => { calls.push(['readSuccess', tag]); return saved[tag] || null; },
    readUserEdit: tag => { calls.push(['readUserEdit', tag]); return (testCase.edits || {})[tag] || null; },
    writeSuccess: (tag, value) => { calls.push(['writeSuccess', tag, value]); },
    writeFailure: tag => { calls.push(['writeFailure', tag]); return saved[tag] || null; }
  };
  const catalog = { characters: new Map(Object.entries(testCase.catalog || {})), artists: [] };
  return {
    calls, store, catalog,
    extractNames: async text => {
      calls.push(['extract', text]);
      return testCase.extract == null ? [] : PromptExtractor.parseCharacterList(testCase.extract);
    },
    // { hit, error }: the online hit, or null and why it failed.
    lookupOnline: async (tag, name) => {
      calls.push(['online', tag, name]);
      const hit = (testCase.online || {})[tag] || null;
      return { hit: hit ? JSON.parse(JSON.stringify(hit)) : null, error: hit ? '' : (testCase.onlineError || '') };
    }
  };
}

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

// Stage 0b of the Imagination Studio port: the same lookups run by character-appearance-core.js alone, in
// plain Node, with the files read and the outside world stubbed by the caller.
test('character-appearance-core reproduces the golden record without main.js or Electron', async () => {
  const core = require(CORE_FILE);
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  const read = file => (fs.existsSync(path.join(DATA, file)) ? fs.readFileSync(path.join(DATA, file), 'utf8') : '');
  const logs = [];
  const index = core.buildIndex({
    mainCsv: read('danbooru-characters.csv'),
    extras: [{ name: 'fcdb-characters.csv', text: read('fcdb-characters.csv') }, { name: 'characters-extra.csv', text: read('data/characters-extra.csv') }],
    generalTags: read('models/wd-swinv2-v2/selected_tags.csv'),
    log: line => logs.push(line)
  });
  const fcdb = new Map();
  for (const file of ['fcdb-characters.csv', 'data/fcdb-characters.csv', 'data/characters-extra.csv']) core.addFcdbCsv(fcdb, read(file));
  assert.equal(digest(index), golden.index.digest, 'character index');
  assert.deepEqual(logs, golden.index.logs);
  assert.equal(digest(fcdb), golden.fcdb.digest, 'fcdb index');

  for (const testCase of CASES) {
    const s = stubs(testCase);
    const options = { ...(testCase.options || {}) };
    if (options.issues) options.issues = [];
    const looks = await core.findAppearance(testCase.text, options, {
      index,
      extractNames: s.extractNames,
      lookupOnline: s.lookupOnline,
      successStore: () => s.store,
      catalogCharacter: tag => s.catalog.characters.get(tag),
      fcdbEnabled: testCase.fcdb === true,
      fcdbIndex: () => fcdb
    });
    const got = JSON.parse(JSON.stringify({ looks: sanitize(looks), issues: sanitize(options.issues || null), calls: sanitize(s.calls) }));
    // logs: in main.js each case builds the index; here it was built once and its logs checked above.
    const { logs: _logs, ...want } = golden.cases[testCase.id];
    assert.deepEqual(got, want, testCase.id);
  }

  // A host with nothing but the index still gets the characters, without traits it cannot look up.
  const bare = await core.findAppearance('젠틸돈나가 카페에 앉아 있다', {}, { index });
  assert.deepEqual(bare.map(hit => hit.tag), []);
  assert.deepEqual(await core.findAppearance('젠틸돈나', { limit: 6, subjects: [{ subjectId: 's1', tag: GENTIL, name: '젠틸돈나' }] }, { index }),
    [{ tag: GENTIL, subjectId: 's1', name: '젠틸돈나', sourceName: '젠틸돈나', sourceSpan: null, traits: [], unresolvedAppearance: true, constraintNotes: { keptDefault: false, excluded: [], unresolved: [] }, explicitTraits: [] }]);
});
