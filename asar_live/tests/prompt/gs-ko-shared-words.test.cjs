'use strict';
// A Korean word several tags list goes to the tag named by it, and a word spread over many tags to none;
// someone showering or bathing has no outfit on.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const src = path.resolve(__dirname, '..', '..', 'src');
const BooruTagDb = require(path.join(src, 'booru-tag-db.js'));
const PromptExtractor = require(path.join(src, 'prompt-extractor.js'));

const db = BooruTagDb.createBooruTagDb({ koTagsPath: path.join(src, 'danbooru-ko', 'ko-tags.json') });
const hints = text => db.koreanHints(text, { limit: 16 }).items.map(item => `${item.term}:${item.tag}`);

test('샤워 is showering (its own name 샤워하기), not same-sex_bathing that lists it too; 배경 is no tag', () => {
  assert.deepEqual(hints('감우가 노을이 지는 해변을 배경으로 샤워를 하는중'),
    ['감우:ganyu_(genshin_impact)', '노을:sunset', '해변:beach', '샤워:showering']);
  assert.deepEqual(hints('교실을 배경으로 소녀가 책을 읽는다'), ['교실:classroom', '소녀:1girl']);
});

test('a word one tag holds most of stays that tag; a tag named exactly by it wins', () => {
  assert.ok(hints('이어링을 한 소녀').includes('이어링:earrings'));
  assert.ok(hints('휴대폰을 든 소녀').includes('휴대폰:phone'), 'phone holds over a third of 휴대폰');
  assert.deepEqual(hints('뻗친 머리'), ['뻗친 머리:cowlick']);
  assert.deepEqual(hints('소녀가 웃음'), ['소녀:1girl', '웃음:smile'], 'laughing (웃음) is far rarer than smile');
  assert.ok(hints('샤워실에서 샤워기를 들고 있는 소녀').includes('샤워기:shower_head'));
});

test('showering or bathing drops the outfit; a shower room, a swimsuit or washing hands do not', () => {
  for (const text of ['감우가 해변에서 샤워를 하는중', '온천에서 목욕하는 두 여자', '몸을 씻는 소녀', 'girl taking a shower']) {
    assert.equal(PromptExtractor.requestsNoClothing(text), true, text);
  }
  for (const text of ['샤워실에서 샤워기를 들고 있는 소녀', '수영복을 입고 샤워하는 소녀', '손을 씻는 소녀']) {
    assert.equal(PromptExtractor.requestsNoClothing(text), false, text);
  }
  const looks = [{ tag: 'ganyu_(genshin_impact)', traits: ['blue_hair', 'goat_horns', 'detached_sleeves', 'gloves', 'pantyhose', 'bare_shoulders'] }];
  assert.deepEqual(PromptExtractor.omitClothingTraits(looks)[0].traits, ['blue_hair', 'goat_horns']);
});
