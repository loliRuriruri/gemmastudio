'use strict';
// B4: Anima tag linter against the local Danbooru DB.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AnimaCompiler = require('../../src/anima-compiler.js');
const BooruTagDb = require('../../src/booru-tag-db.js');

const CSV = [
  '1girl,0,8792460,"sole_female,1girls"',
  'solo,0,7370969,"female_solo"',
  'blonde_hair,0,2275503,"blonde,yellow_hair"',
  'school_uniform,0,1106142,""',
  'hatsune_miku,4,151125,"miku"',
  'fate_(series),3,418119,""',
  'wlop,1,404,""',
  'rare_thing,0,12,""'
].join('\n');

function tempDb() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-taglint-'));
  fs.mkdirSync(path.join(root, 'active'));
  fs.writeFileSync(path.join(root, 'active', 'danbooru-tags.csv'), CSV);
  return BooruTagDb.createBooruTagDb({ rootDir: root });
}

test('lookupTag resolves canonical tags, aliases, escaped parens and @artist', () => {
  const db = tempDb();
  assert.deepEqual(db.lookupTag('School Uniform'), { tag: 'school_uniform', category: 0, count: 1106142, alias: false });
  assert.equal(db.lookupTag('blonde').tag, 'blonde_hair');
  assert.equal(db.lookupTag('blonde').alias, true);
  assert.equal(db.lookupTag('fate \\(series\\)').tag, 'fate_(series)');
  assert.equal(db.lookupTag('@wlop').category, 1);
  assert.equal(db.lookupTag('standing in the rain'), null);
});

test('a character written by its bare name becomes its tag when that tag holds two thirds of the name\'s posts', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-taglint-bare-'));
  fs.mkdirSync(path.join(root, 'active'));
  fs.writeFileSync(path.join(root, 'active', 'danbooru-tags.csv'), [
    '1girl,0,8792460,""',
    'furina_(genshin_impact),4,14490,""',
    'furina_(unretired)_(genshin_impact),4,300,""',
    'gentildonna_(umamusume),4,4466,""',
    'kaga_(kancolle),4,22000,""',
    'kaga_(azur_lane),4,21000,""',
    'genshin_impact,3,328967,""'
  ].join('\n'));
  const db = BooruTagDb.createBooruTagDb({ rootDir: root });
  assert.deepEqual(db.lookupTag('furina'), { tag: 'furina_(genshin_impact)', category: 4, count: 14490, alias: true });
  assert.equal(db.lookupTag('gentildonna').tag, 'gentildonna_(umamusume)');
  assert.equal(db.lookupTag('kaga'), null, 'two characters of that name, neither with most of its posts');
  assert.equal(db.lookupTag('furina (genshin impact)').tag, 'furina_(genshin_impact)');
  const linted = AnimaCompiler.assembleConvertedAnima({
    llmText: '1girl, genshin impact, furina, smile', profile: 'turbo', safety: 'safe', userText: '', sourceText: '푸리나',
    tagLookup: name => db.lookupTag(name)
  });
  assert.equal(linted.text, 'safe, 1girl, furina \\(genshin impact\\), genshin impact, smile');
  assert.deepEqual(linted.tagLint.aliases, [{ from: 'furina', to: 'furina (genshin impact)' }]);
});

test('linter canonicalizes aliases, adds @ to artists, escapes literal parens and orders character/series/artist first', () => {
  const db = tempDb();
  const input = {
    llmText: '1girl, solo, blonde, school uniform, fate (series), wlop, hatsune miku, rare thing, standing in the rain',
    profile: 'turbo',
    safety: 'safe',
    userText: '',
    sourceText: '금발 소녀'
  };
  const plain = AnimaCompiler.assembleConvertedAnima(input);
  assert.equal(plain.tagLint, null, 'no lookup → no lint, output unchanged');
  assert.match(plain.text, /fate \(series\), wlop/);

  const linted = AnimaCompiler.assembleConvertedAnima({ ...input, tagLookup: name => db.lookupTag(name) });
  assert.equal(linted.text, 'safe, 1girl, solo, hatsune miku, fate \\(series\\), @wlop, blonde hair, school uniform, rare thing, standing in the rain');
  const lint = linted.tagLint;
  assert.deepEqual(lint.aliases, [{ from: 'blonde', to: 'blonde hair' }]);
  assert.deepEqual(lint.artists, ['wlop']);
  assert.deepEqual(lint.escaped, ['fate (series)']);
  assert.deepEqual(lint.unknown, ['standing in the rain']);
  assert.deepEqual(lint.weak, [{ tag: 'rare thing', count: 12 }]);
  assert.equal(lint.reordered, true);
});

test('tags the writer model ran together without commas are split at known tags; prose is left alone', () => {
  const db = tempDb();
  const assemble = (llmText, tagLookup) => AnimaCompiler.assembleConvertedAnima({ llmText, profile: 'turbo', safety: 'safe', userText: '', sourceText: '금발 소녀', tagLookup });
  const lookup = name => db.lookupTag(name);
  const runOn = assemble('1girl solo blonde school uniform miku smiling', lookup);
  assert.equal(runOn.text, 'safe, 1girl, solo, hatsune miku, blonde hair, school uniform, smiling');
  assert.deepEqual(runOn.tagLint.unknown, ['smiling']);
  assert.equal(assemble('1girl solo blonde school uniform miku smiling').text, 'safe, 1girl solo blonde school uniform miku smiling', 'no lookup → no split');
  assert.equal(assemble('1girl, solo, a blonde girl in a school uniform', lookup).text, 'safe, 1girl, solo, a blonde girl in a school uniform');
  assert.equal(assemble('1girl, solo, soft light quiet room solo', lookup).text, 'safe, 1girl, solo, soft light quiet room solo', 'few known tags → kept whole');
});

test('alias that resolves to a tag already present is deduplicated; weighted and score tokens are left alone', () => {
  const db = tempDb();
  const out = AnimaCompiler.assembleConvertedAnima({
    llmText: 'blonde hair, yellow hair, (school uniform:1.2), score_8',
    profile: 'base',
    safety: 'safe',
    userText: '',
    sourceText: 'x',
    tagLookup: name => db.lookupTag(name)
  });
  assert.equal((out.text.match(/blonde hair/g) || []).length, 1);
  assert.match(out.text, /\(school uniform:1\.2\)/);
  assert.match(out.text, /score_8/);
});

test('main wires the lookup into every Anima assembly and the inspector shows the result', () => {
  const src = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
  const main = src('main.js');
  assert.equal((main.match(/tagLookup: typeof animaTagLookup === 'function' \? animaTagLookup\(\) : undefined/g) || []).length, 3);
  assert.match(main, /tagLint: result\.tagLint \|\| null/);
  assert.match(src('index.html'), /id="cpiLintBlock"/);
  assert.match(src('renderer.js'), /creatorTagLintLines\(conversion\.tagLint\)/);
});
