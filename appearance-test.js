const assert = require('assert');
const fs = require('fs');
const P = require('./asar_live/src/prompt-extractor.js');

const rows = [
  { frequency: 0.9, tag: { name: '1girl', category: 0 } },
  { frequency: 0.85, tag: { name: 'smile', category: 0 } },
  { frequency: 0.8, tag: { name: 'long_hair', category: 0 } },
  { frequency: 0.75, tag: { name: 'very_long_hair', category: 0 } },
  { frequency: 0.7, tag: { name: 'aqua_hair', category: 0 } },
  { frequency: 0.65, tag: { name: 'blonde_hair', category: 0 } },
  { frequency: 0.6, tag: { name: 'aqua_eyes', category: 0 } },
  { frequency: 0.55, tag: { name: 'blue_eyes', category: 0 } },
  { frequency: 0.5, tag: { name: 'closed_eyes', category: 0 } },
  { frequency: 0.48, tag: { name: 'twintails', category: 0 } },
  { frequency: 0.46, tag: { name: 'standing', category: 0 } },
  { frequency: 0.2, tag: { name: 'necktie', category: 0 } },
  { frequency: 0.66, tag: { name: 'vocaloid', category: 3 } },
  { frequency: 0.4, tag: { name: 'artist_name', category: 1 } }
];
const picked = P.traitsFromRelated(rows);
assert.strictEqual(picked.copyright, 'vocaloid');
assert.deepStrictEqual(picked.traits, ['long_hair', 'very_long_hair', 'aqua_hair', 'aqua_eyes', 'closed_eyes', 'twintails']);
assert.ok(!picked.traits.includes('blue_eyes'));
assert.ok(!picked.traits.includes('blonde_hair'));

assert.strictEqual(
  P.appearanceBlock([{ tag: 'hatsune_miku', name: 'Hatsune Miku', copyright: 'vocaloid', traits: ['long_hair', 'aqua_eyes'] }]),
  'hatsune_miku (Hatsune Miku, vocaloid): long_hair, aqua_eyes'
);
assert.strictEqual(P.appearanceBlock([]), '');
assert.strictEqual(
  P.appearanceBlock([{ tag: 'hatsune_miku', name: 'Hatsune Miku', copyright: '', traits: ['long_hair'] }]),
  'hatsune_miku (Hatsune Miku): long_hair'
);

const parsed = P.parseCharacterList('```json\n{"characters":[{"tag":"Hatsune Miku","name":"Hatsune Miku"},{"tag":"bad tag!"},{"tag":"hatsune_miku","name":"dup"}]}\n```');
assert.deepStrictEqual(parsed, [{ tag: 'hatsune_miku', name: 'Hatsune Miku' }]);
assert.deepStrictEqual(P.parseCharacterList('no json'), []);

const tiny = [
  'hatsune miku,4,148793,"[캐릭터 > 하츠네 미쿠] 설명. 키워드: <캐릭터>, 하츠네 미쿠, 미쿠"',
  'noctowl,4,280,"[캐릭터 > 누리공] 설명. 키워드: 빨간 눈"',
  'yuki miku,4,5238,"[캐릭터 > VOCALOID] 설명. 키워드: 유키 미쿠"'
].join('\n');
const index = P.buildCharacterIndex(tiny);
const tagsOf = text => P.matchCharacterNames(text, index).map(item => item.tag);
assert.deepStrictEqual(tagsOf('하츠네 미쿠가 벚꽃 아래 서 있다'), ['hatsune_miku']);
assert.deepStrictEqual(tagsOf('하츠네미쿠'), ['hatsune_miku']);
assert.deepStrictEqual(tagsOf('빨간 눈의 하츠네 미쿠'), ['hatsune_miku']);
assert.deepStrictEqual(tagsOf('유키 미쿠가 눈 위에서'), ['yuki_miku']);
assert.deepStrictEqual(tagsOf('검은 머리의 소녀'), []);
assert.deepStrictEqual(P.mergeCharacterNames(
  [{ tag: 'gentildonna_(umamusume)', name: 'Gentildonna' }],
  [{ tag: 'ganyu_(genshin_impact)', name: 'Ganyu' }, { tag: 'gentildonna_(umamusume)', name: 'dup' }]
), [
  { tag: 'gentildonna_(umamusume)', name: 'Gentildonna' },
  { tag: 'ganyu_(genshin_impact)', name: 'Ganyu' }
]);
const mixed = '2girls, lying on a bed, gentildonna_(umamusume), gan yu, gentildonna with brown_hair, red_eyes, long_hair, braid, horse_ears, horse_tail, hair_ornament, gan yu with blue_hair, blue_eyes, long_hair, hair_ornament';
const stable = P.stabilizeAppearance(mixed, [
  { tag: 'gentildonna_(umamusume)', name: 'Gentildonna (Umamusume)', copyright: 'umamusume', traits: ['animal_ears', 'horse_ears', 'brown_hair', 'red_eyes', 'long_hair', 'braid', 'horse_tail', 'hair_ornament'] },
  { tag: 'ganyu_(genshin_impact)', name: 'Ganyu (Genshin Impact)', copyright: 'genshin_impact', traits: ['blue_hair', 'blue_eyes', 'long_hair', 'hair_ornament'] }
], 'anima', '우마무스메의 젠틸돈나와 원신 감우 두명이 침대에서 누워있는 장면');
assert.ok(stable.includes('lying on a bed'), stable);
assert.ok(stable.includes('gentildonna_(umamusume), animal_ears, horse_ears, brown_hair, red_eyes, long_hair, braid, horse_tail, hair_ornament; ganyu_(genshin_impact), blue_hair, blue_eyes, long_hair, hair_ornament'), stable);
assert.ok(!/with /.test(stable), stable);
const prose = P.stabilizeAppearance('Two women lie on a bed.', [
  { tag: 'ganyu_(genshin_impact)', name: 'Ganyu (Genshin Impact)', traits: ['blue_hair', 'blue_eyes'] }
], 'qwen', '감우');
assert.strictEqual(prose, 'Two women lie on a bed. Ganyu (Genshin Impact) has blue hair and blue eyes.');
const overridden = P.stabilizeAppearance('ganyu, red hair', [
  { tag: 'ganyu_(genshin_impact)', name: 'Ganyu (Genshin Impact)', traits: ['blue_hair', 'blue_eyes', 'long_hair'] }
], 'anima', '감우가 빨간 머리로 침대에 있다');
assert.ok(!overridden.includes('blue_hair'), overridden);
assert.ok(overridden.includes('red hair'), overridden);
assert.ok(overridden.includes('blue_eyes'), overridden);
assert.deepStrictEqual(P.styleSuggestions([
  { category: 1, value: 'wlop', label: 'wlop', post_count: 10 },
  { category: 3, value: 'genshin_impact', label: 'genshin impact', post_count: 20 },
  { category: 0, value: 'blue_hair', label: 'blue hair', post_count: 30 }
]), [{ tag: 'genshin_impact', name: 'genshin impact', count: 20, category: 3, categoryLabel: '작품' }]);
assert.strictEqual(P.appendStyles('safe, 1girl', [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.3 }], 'anima'), 'safe, 1girl, (genshin_impact:1.3)');
assert.strictEqual(P.appendStyles('gentildonna_(umamusume)', [{ tag: 'umamusume', name: 'umamusume', weight: 1 }], 'anima'), 'gentildonna_(umamusume), umamusume');
assert.strictEqual(P.appendStyles('umamusume, 1girl', [{ tag: 'umamusume', name: 'umamusume', weight: 1 }], 'anima'), 'umamusume, 1girl');
assert.strictEqual(P.appendStyles('A photo.', [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1 }], 'real'), 'A photo. The art style follows genshin impact.');

const csvPath = 'I:/GemmaStudio_Deployment/GemmaStudio_Data/danbooru-characters.csv';
if (fs.existsSync(csvPath)) {
  const started = Date.now();
  const full = P.buildCharacterIndex(fs.readFileSync(csvPath, 'utf8'));
  const builtMs = Date.now() - started;
  const cases = [
    ['하츠네 미쿠가 벚꽃 아래 서 있다', ['hatsune_miku']],
    ['빨간 눈의 하츠네 미쿠', ['hatsune_miku']],
    ['hatsune miku standing under cherry blossoms', ['hatsune_miku']],
    ['유키 미쿠가 눈 위에서 노래한다', ['yuki_miku']],
    ['소류 아스카 랑그레이가 학교를 걷는다', ['souryuu_asuka_langley']],
    ['검은 머리 긴 머리의 소녀가 벚꽃 아래 서 있다', []],
    ['노을 지는 해변에서 산책하는 커플', []],
    ['파란 트윈테일 소녀가 학교 옥상에서 바람을 맞고 있는 애니 일러스트', []],
    ['보컬로이드 스타일의 일러스트', []],
    ['미쿠', []],
    ['우마무스메의 젠틸돈나와 원신 감우 두명이 침대에서 누워있는 장면', ['gentildonna_(umamusume)', 'ganyu_(genshin_impact)']],
    ['원신 감우', ['ganyu_(genshin_impact)']],
    ['침대에서 누워있는 장면', []]
  ];
  const matched = Date.now();
  for (const [prompt, expected] of cases) {
    const got = P.matchCharacterNames(prompt, full).map(item => item.tag);
    assert.deepStrictEqual(got, expected, prompt + ' => ' + got.join(','));
  }
  console.log('dictionary', builtMs + 'ms build,', (Date.now() - matched) + 'ms match, keys ok');
}

console.log('appearance rules ok');
