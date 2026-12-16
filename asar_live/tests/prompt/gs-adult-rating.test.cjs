'use strict';

// nsfw/explicit conversions (2026-12-16): the writer is told to write an asked-for nude or sexual scene directly,
// the compiler drops cover-ups the writer adds and keeps the other person in the count, a sexual act drops the
// character's default clothing, detail expansion shows skin instead of covering it, and the minor guard is
// always in the negative prompt.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));
const AnimaCompiler = require(path.join(SRC, 'anima-compiler.js'));

const compile = (safety, sourceText, llmText, appearance) => AnimaCompiler.assembleConvertedAnima({ profile: 'base', safety, userText: '', sourceText, llmText, appearance }).text;
const GANYU = [{ subjectId: 's1', traits: [{ canonicalTag: 'ganyu_(genshin_impact)', category: 4 }] }];

test('the adult guidance asks for direct tags when the request asks, and nothing extra otherwise', () => {
  for (const level of ['nsfw', 'explicit']) {
    const guidance = PromptExtractor.safetyLevels[level].guidance;
    assert.match(guidance, /add no nudity or sexual content the request does not ask for/);
    assert.match(guidance, /steam, towels, foam, light rays/);
    assert.match(guidance, /Never sexualize a character who is or looks like a minor/);
  }
  assert.match(PromptExtractor.safetyLevels.explicit.guidance, /uncensored/);
  assert.match(PromptExtractor.safetyLevels.explicit.guidance, /1boy, hetero/);
});

test('the minor guard is always in an nsfw or explicit negative; explicit also turns censoring away unless asked', () => {
  assert.equal(PromptExtractor.safetyNegative('nsfw', 'worst quality'), 'worst quality, loli, shota, child');
  assert.equal(PromptExtractor.safetyNegative('explicit', 'worst quality', '감우 누드'),
    'worst quality, censored, mosaic censoring, bar censor, convenient censoring, loli, shota, child');
  assert.equal(PromptExtractor.safetyNegative('explicit', 'worst quality', '모자이크 처리한 누드'), 'worst quality, loli, shota, child');
  assert.equal(PromptExtractor.safetyNegative('explicit', 'worst quality, loli'), 'worst quality, loli, censored, mosaic censoring, bar censor, convenient censoring, shota, child');
  assert.doesNotMatch(PromptExtractor.safetyNegative('sfw', ''), /loli/);
});

test('a sexual act drops the default clothing unless the request keeps clothes on', () => {
  assert.equal(PromptExtractor.requestsNoClothing('감우가 남자와 섹스하는 장면, 정상위'), true);
  assert.equal(PromptExtractor.requestsNoClothing('교복 입은 채로 섹스'), false);
  assert.equal(PromptExtractor.requestsNoClothing('카페에 앉은 감우'), false);
  const hit = { tag: 'ganyu_(genshin_impact)', traits: ['blue_hair', 'goat_horns', 'bare_shoulders', 'detached_sleeves', 'gloves', 'pantyhose'] };
  const slots = PromptExtractor.explicitAppearanceSlots('감우가 남자와 섹스하는 장면');
  assert.deepEqual(PromptExtractor.traitsForPrompt(hit, slots), ['blue_hair', 'goat_horns'], 'bare shoulders go with the clothes');
  assert.deepEqual(PromptExtractor.traitsForPrompt(hit, PromptExtractor.explicitAppearanceSlots('카페의 감우')), hit.traits);
});

test('another person named in the request keeps solo out and a man gets 1boy', () => {
  const sex = compile('explicit', '감우가 남자와 섹스하는 장면', '1girl, solo, sex, bedroom', GANYU);
  assert.match(sex, /1girl, 1boy/);
  assert.doesNotMatch(sex, /solo/);
  const talk = compile('safe', '감우가 남자와 대화', '1girl, talking, cafe', GANYU);
  assert.match(talk, /1girl, 1boy/);
  assert.doesNotMatch(talk, /solo/);
  assert.match(compile('safe', '감우가 카페에', '1girl, cafe', GANYU), /1girl, solo/, 'one character alone still gets solo');
  assert.doesNotMatch(compile('explicit', '여자친구와 데이트', '1girl, 1boy, date'), /solo/);
});

test('an asked-for nude or sexual scene at nsfw/explicit loses the writer cover-ups, unless the request asks for them', () => {
  const covered = '1girl, solo, nude, onsen, warm steam rising from the water, light rays, censored, towel, night';
  assert.equal(compile('explicit', '감우 온천 전신누드', covered), 'explicit, masterpiece, best quality, score_7, 1girl, solo, nude, onsen, night');
  assert.equal(compile('nsfw', '감우 온천 전신누드', covered), 'nsfw, masterpiece, best quality, score_7, 1girl, solo, nude, onsen, night');
  assert.match(compile('explicit', '김이 서린 온천에서 누드', '1girl, nude, onsen, steam'), /steam/, 'steam the request asks for stays');
  assert.match(compile('safe', '온천', '1girl, onsen, steam'), /steam/, 'an sfw scene keeps its steam');
  assert.match(compile('explicit', '카페에 앉은 감우', '1girl, cafe, sunbeams'), /sunbeams/, 'not a nude request: nothing dropped');
});

test('detail expansion shows skin in a bare adult scene and never blurs or sparkles over it', () => {
  const text = 'explicit, 1girl, solo, nude, onsen, bathing, night';
  const all = new Set();
  for (const nonce of 'abcdefghijklmnopqrstuvwxyz') {
    for (const tag of AnimaCompiler.proposeDetails({ text, sourceText: '감우 온천 누드', fidelity: 'creative', profile: 'base', nonce, safety: 'explicit' })) all.add(tag);
  }
  for (const tag of ['blurry foreground', 'sparkle', 'light particles']) assert.ok(!all.has(tag), tag);
  assert.ok(['wet skin', 'water drop', 'shiny skin', 'collarbone'].some(tag => all.has(tag)), [...all].join(', '));
  const safe = new Set();
  for (const nonce of 'abcdefghijklmnopqrstuvwxyz') {
    for (const tag of AnimaCompiler.proposeDetails({ text: 'safe, 1girl, onsen, bathing, night', sourceText: '온천', fidelity: 'creative', profile: 'base', nonce, safety: 'safe' })) safe.add(tag);
  }
  for (const tag of ['wet skin', 'water drop', 'shiny skin', 'collarbone', 'sweat']) assert.ok(!safe.has(tag), `sfw: ${tag}`);
});
