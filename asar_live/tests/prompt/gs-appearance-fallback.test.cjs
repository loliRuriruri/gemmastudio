'use strict';

// When the Danbooru lookup fails and nothing is saved, fcdbFallback gives the character's local fcdb looks
// (fcdbEnabled stays the setting that also mixes fcdb into online looks), and knownTag leaves out fcdb words
// that are not tags.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const Core = require(path.resolve(__dirname, '..', '..', 'src', 'character-appearance-core.js'));

const FCDB = 'tag,category,count,desc\nganyu,4,400,"[캐릭터 > Ganyu] Genshin Impact 출신. 머리색 light blue. 의상: qilin horned cowl, golden bell Half-Qilin secretary"\n';
const INDEX = Core.buildIndex({ mainCsv: 'ganyu (genshin impact),4,9000,"[캐릭터 > 감우] 원신. 키워드: 감우"\n', extras: [], generalTags: '' });

async function find(io, online = async () => ({ hit: null, error: 'network' })) {
  const issues = [];
  const looks = await Core.findAppearance('감우가 카페에서 커피', { issues }, {
    index: INDEX, lookupOnline: online, fcdbIndex: () => Core.addFcdbCsv(new Map(), FCDB), ...io
  });
  return { looks: looks.map(look => [look.tag, look.traits]), fallback: issues.map(issue => issue.fallback) };
}

test('a failed lookup gives no looks without fcdbFallback', async () => {
  assert.deepEqual(await find({}), { looks: [], fallback: ['none'] });
});

test('fcdbFallback gives the fcdb looks, and knownTag keeps only real tags', async () => {
  const all = await find({ fcdbFallback: true });
  assert.deepEqual(all.fallback, ['fcdb']);
  assert.equal(all.looks[0][0], 'ganyu_(genshin_impact)');
  assert.ok(all.looks[0][1].includes('golden_bell_half_qilin_secretary'));
  const known = await find({ fcdbFallback: true, knownTag: tag => ['light_blue_hair', 'qilin_horned_cowl'].includes(tag) });
  assert.deepEqual(known.looks, [['ganyu_(genshin_impact)', ['light_blue_hair', 'qilin_horned_cowl']]]);
});

test('fcdbFallback leaves an online hit as it is', async () => {
  const online = async () => ({ hit: { traits: ['blue_hair', 'goat_horns'], name: 'Ganyu' }, error: '' });
  const out = await find({ fcdbFallback: true }, online);
  assert.deepEqual(out.looks, [['ganyu_(genshin_impact)', ['blue_hair', 'goat_horns']]]);
});

test('an fcdb hair colour that is not a tag becomes the first colour word that is', async () => {
  const known = ['blue_hair', 'white_hair', 'qilin_horned_cowl'];
  const out = await find({ fcdbFallback: true, knownTag: tag => known.includes(tag) });
  assert.deepEqual(out.looks, [['ganyu_(genshin_impact)', ['blue_hair', 'qilin_horned_cowl']]], 'light blue -> blue_hair');
});

test('looks saved under the bare name are used when their work matches', async () => {
  const store = saved => ({ readSuccess: key => saved[key] || null, readUserEdit: () => null, writeSuccess() {}, writeFailure() {} });
  const kept = { ganyu: { traits: ['blue_hair', 'goat_horns'], name: 'Ganyu', copyright: 'genshin_impact' } };
  const out = await find({ successStore: () => store(kept) });
  assert.deepEqual(out.looks, [['ganyu_(genshin_impact)', ['blue_hair', 'goat_horns']]]);
  const other = { ganyu: { traits: ['red_hair'], name: 'Ganyu', copyright: 'some_other_work' } };
  assert.deepEqual((await find({ successStore: () => store(other) })).looks, [], 'another work: not used');
});

test('a character tag the model misspells becomes the index character, so its looks are found', async () => {
  const index = Core.buildIndex({ mainCsv: 'furina (genshin impact),4,14259,"[캐릭터 > 원신] 키워드: furina, 푸리나"\n', extras: [], generalTags: '' });
  const fcdb = 'tag,category,count,desc\nfurina,4,400,"[캐릭터 > Furina] Genshin Impact 출신. 머리색 white blue. 의상: top hat"\n';
  const issues = [];
  const looks = await Core.findAppearance('푸리나가 무대에서 노래', { issues }, {
    index, fcdbFallback: true, knownTag: tag => ['white_hair', 'blue_hair', 'top_hat'].includes(tag),
    extractNames: async () => [{ tag: 'fureina', name: '푸리나', sourceName: '푸리나' }],
    lookupOnline: async () => ({ hit: null, error: 'network' }), fcdbIndex: () => Core.addFcdbCsv(new Map(), fcdb)
  });
  assert.deepEqual(looks.map(look => [look.tag, look.traits]), [['furina_(genshin_impact)', ['white_hair', 'top_hat']]]);
});

test('resolveCharacterTag: same name or one letter off, same work, else the tag as given', () => {
  const PE = require(path.resolve(__dirname, '..', '..', 'src', 'prompt-extractor.js'));
  const byTag = {};
  for (const [tag, count] of [['furina_(genshin_impact)', 14259], ['furina_(other)', 5], ['rem_(re:zero)', 9]]) byTag[tag] = { tag, count };
  const index = { byTag };
  assert.equal(PE.resolveCharacterTag('fureina', index), 'furina_(genshin_impact)');
  assert.equal(PE.resolveCharacterTag('fureina_(other)', index), 'furina_(other)');
  assert.equal(PE.resolveCharacterTag('furina_(genshin_impact)', index), 'furina_(genshin_impact)');
  assert.equal(PE.resolveCharacterTag('rex', index), 'rex', 'short names need the same name');
  assert.equal(PE.resolveCharacterTag('unknown_girl', index), 'unknown_girl');
});
