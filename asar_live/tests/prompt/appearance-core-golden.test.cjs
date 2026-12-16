'use strict';

// The character appearance golden record (appearance-golden.test.cjs) reproduced by
// character-appearance-core.js alone, in plain Node: no main.js, no Electron. Needs only the engine modules
// and this folder's fixtures, so the Imagination Studio copy of the engine runs it as is.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const DATA = path.join(__dirname, 'fixtures', 'appearance-golden');
const GOLDEN = path.join(DATA, 'golden.json');
const CORE_FILE = path.join(SRC, 'character-appearance-core.js');
const { GENTIL, CASES, sanitize, digest, stubs } = require('./fixtures/appearance-golden/cases.cjs');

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
      fcdbFallback: true,  // as main.js passes it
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
