'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const extractor = require('../../src/prompt-extractor');
const compiler = require('../../src/anima-compiler');

const csv = [
  'lantern (honkai impact),4,1000,"[캐릭터 > 게임] 키워드: lantern, 랜턴"',
  'ganyu (genshin impact),4,3000,"[캐릭터 > 게임] 이름 \'감우\' 키워드: 감우"',
  'paper (example),4,1000,"[캐릭터 > 게임] 키워드: paper"'
].join('\n');
const index = extractor.buildCharacterIndex(csv, 'tag_id,name,category,count\n1,paper,0,1000\n');
const tags = text => extractor.matchCharacterNames(text, index).map(row => row.tag);
const plain = 'small red paper lantern beside a blue lighthouse.';

test('Phase 2 Task 0: common-noun matches are lookup candidates and require independent character evidence', () => {
  assert.deepEqual(tags(plain), []);
  assert.deepEqual(tags('Lantern from Honkai Impact.'), ['lantern_(honkai_impact)']);
  assert.deepEqual(tags('Ganyu watches a small red paper lantern beside a blue lighthouse. 감우가 바라본다.'), ['ganyu_(genshin_impact)']);
  assert.deepEqual(tags('감우가 역에 서 있다.'), ['ganyu_(genshin_impact)']);
  assert.deepEqual(extractor.matchCharacterOccurrences(plain, index), []);
  assert.deepEqual(extractor.pinnedCharacterTags('«lantern_(honkai_impact)»').map(row => row.tag), ['lantern_(honkai_impact)']);
  const candidates = [{ tag: 'lantern_(honkai_impact)', name: 'Lantern', sourceName: 'lantern' }];
  assert.deepEqual(extractor.confirmExtractedCharacters(plain, candidates, index), []);
  assert.equal(extractor.confirmExtractedCharacters('Lantern from Honkai Impact.', candidates, index).length, 1);
});

test('Phase 2 Task 0: only one automatic safety tag survives in compiled generation text', () => {
  const automatic = compiler.assembleConvertedAnima({
    profile: 'turbo', safety: 'safe', sourceText: plain,
    llmText: 'masterpiece, explicit, small red paper lantern, safe, explicit, a safe passage, "safe, explicit"'
  });
  assert.equal(automatic.parts.filter(row => row.canonicalTag === 'safe').length, 1);
  assert.doesNotMatch(automatic.text, /(?:^|, )explicit, small|small red paper lantern, safe|safe, explicit, a safe passage/);
  assert.match(automatic.text, /a safe passage, "safe, explicit"/);
  const manual = compiler.assembleConvertedAnima({
    profile: 'turbo', safety: 'safe', sourceText: 'small red paper lantern, (sensitive:1.2)',
    llmText: 'lantern, explicit, safe'
  });
  assert.match(manual.text, /\(sensitive:1\.2\)/);
  assert.doesNotMatch(manual.text, /(?:^|, )(?:safe|explicit)(?:,|$)/);
});

test('Phase 2 Task 0: RS generated slots omit default backdrops and preserve requested or quoted content', () => {
  const clean = extractor.stripGeneratedRsBackground;
  const request = '두 인물이 붉은 장갑과 파란 코트를 입고 기차역에 서 있다.';
  assert.equal(clean('1girl, red gloves, simple_background, "neutral background"', request), '1girl, red gloves, "neutral background"');
  assert.equal(clean('1boy, blue coat against a neutral background', request), '1boy, blue coat');
  assert.equal(clean('1girl, red gloves, simple background', 'red gloves, simple background'), '1girl, red gloves, simple background');
});
