'use strict';

// Tagging fixes of 2026-12-16 (cross-checked against TagCanvas Studio's design, no TagCanvas data used):
// writer hints without characters and (below nsfw) without adult words, two terms written as one word,
// more clothing words for a nude request, the writer temperature by fidelity, and detail expansion.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const BooruTagDb = require(path.join(SRC, 'booru-tag-db.js'));
const AnimaCompiler = require(path.join(SRC, 'anima-compiler.js'));
const AnimaPromptCore = require(path.join(SRC, 'anima-prompt-core.js'));
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));

const GROUPS = {
  'Image Composition': { ko: '이미지의 구성', minors: { 'Composition & Angle': '구도 및 앵글' } },
  Character: { ko: '인물', minors: { Other: '기타' } },
  'Adult Content': { ko: '성인용', minors: { Exposure: '노출 및 탈의' } },
  Location: { ko: '장소', minors: { Other: '기타' } }
};
const ROWS = [
  ['full_body', '전신', ['전신샷'], 'Image Composition', 'Composition & Angle', 1357286, ''],
  ['nude', '누드', ['알몸', '나체'], 'Adult Content', 'Exposure', 900000, ''],
  ['inkling_boy', '보이', [], 'Character', 'Other', 3610, ''],
  ['cafe', '카페', [], 'Location', 'Other', 50000, '']
];

function packDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-tag16-'));
  const pack = path.join(dir, 'ko-tags.json');
  fs.writeFileSync(pack, JSON.stringify({ schema: 1, fields: ['tag', 'ko', 'keywords', 'major', 'minor', 'count', 'description'], groups: GROUPS, tags: ROWS }));
  fs.mkdirSync(path.join(dir, 'active'));
  fs.writeFileSync(path.join(dir, 'active', 'danbooru-tags.csv'), 'inkling_boy,4,3610,""\nfull_body,0,1357286,""\nnude,0,900000,""\ncafe,0,50000,""');
  return BooruTagDb.createBooruTagDb({ rootDir: dir, koTagsPath: pack });
}

test('two terms written as one word are both hinted (전신누드 = full_body + nude)', () => {
  const db = packDb();
  const tags = text => (db.koreanHints(text).items || []).map(item => item.tag);
  assert.deepEqual(tags('온천에서 목욕. 전신누드'), ['full_body', 'nude']);
  assert.deepEqual(tags('전신누드로'), ['full_body', 'nude'], 'a particle may follow the second term');
  assert.deepEqual(tags('전신 누드'), ['full_body', 'nude']);
  assert.deepEqual(tags('전신샷'), ['full_body'], 'a term of its own is not split');
});

test('the writer hints leave characters to the appearance lookup and adult words to nsfw and explicit', () => {
  const db = packDb();
  const hints = (text, safety) => AnimaPromptCore.koreanHintText(text, 'anima', (t, o) => db.koreanHints(t, o), safety);
  const scene = hints('바닷가가 보이는 카페', 'sfw');
  assert.match(scene, /- 카페 → cafe/);
  assert.doesNotMatch(scene, /inkling/, '보이는 (is seen) is not the character inkling boy');
  assert.equal((db.koreanHints('바닷가가 보이는 카페').items || []).some(item => item.tag === 'inkling_boy'), true,
    'koreanHints itself still lists the character (the Imagination detected-character box filters its own)');
  const named = AnimaPromptCore.koreanHintText('보이 캐릭터가 카페에', 'anima', (t, o) => db.koreanHints(t, o), 'sfw', ['inkling_boy']);
  assert.match(named, /- 보이 → inkling boy/, 'a character the lookup named (looks or a failed lookup) is hinted');
  assert.doesNotMatch(hints('알몸으로 카페에', 'sfw'), /nude/);
  assert.doesNotMatch(hints('알몸으로 카페에', 'mild'), /nude/);
  assert.match(hints('알몸으로 카페에', 'nsfw'), /- 알몸 → nude/);
  assert.match(hints('알몸으로 카페에', 'explicit'), /- 알몸 → nude/);
});

test('a nude request drops costume pieces from the appearance (bell, cowl, curtain, tassel, sleeveless)', () => {
  for (const tag of ['neck_bell', 'bell', 'qilin_horned_cowl', 'pelvic_curtain', 'tassel', 'sleeveless', 'belt']) {
    assert.equal(PromptExtractor.appearanceIsClothing(tag), true, tag);
  }
  for (const tag of ['bare_shoulders', 'goat_horns', 'horns', 'blue_hair', 'hair_ornament', 'ahoge']) {
    assert.equal(PromptExtractor.appearanceIsClothing(tag), false, tag);
  }
});

test('the fidelity sets the writer temperature (a retry stays at 0)', () => {
  assert.equal(AnimaPromptCore.requestOptions({ kind: 'anima', fidelity: 'strict' }).temperature, 0.3);
  assert.equal(AnimaPromptCore.requestOptions({ kind: 'anima', fidelity: 'balanced' }).temperature, 0.55);
  assert.equal(AnimaPromptCore.requestOptions({ kind: 'anima', fidelity: 'creative' }).temperature, 0.75);
  assert.equal(AnimaPromptCore.requestOptions({ kind: 'anima' }).temperature, 0.55);
  assert.equal(AnimaPromptCore.requestOptions({ kind: 'anima', fidelity: 'creative', attempt: 1 }).temperature, 0);
});

test('detail expansion: none for strict or without a nonce, 2 balanced, 4 creative Turbo, up to 6 creative', () => {
  const text = 'safe, 1girl, solo, cafe, ocean, coffee, sitting, smile, daytime';
  const details = (fidelity, profile, nonce = 'a') => AnimaCompiler.proposeDetails({ text, sourceText: '카페에서 커피', fidelity, profile, nonce });
  assert.deepEqual(details('strict', 'base'), []);
  assert.deepEqual(AnimaCompiler.proposeDetails({ text, fidelity: 'creative', profile: 'base' }), []);
  assert.equal(details('balanced', 'base').length, 2);
  assert.equal(details('creative', 'turbo_b').length, 4);
  assert.equal(details('creative', 'base').length, 6);
  const draws = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map(nonce => details('creative', 'base', nonce).join(',')));
  assert.ok(draws.size >= 3, 'another nonce draws other details');
  assert.deepEqual(details('creative', 'base', 'a'), details('creative', 'base', 'a'), 'one nonce, one draw');
});

test('detail expansion keeps out of what the prompt says and never hides a body or adds photo terms', () => {
  const all = new Set();
  for (const nonce of 'abcdefghijklmnopqrstuvwxyz') {
    const night = AnimaCompiler.proposeDetails({ text: 'explicit, 1girl, nude, onsen, night, starry sky', sourceText: '밤 온천. 전신누드',
      fidelity: 'creative', profile: 'base', nonce });
    for (const tag of night) all.add(tag);
    assert.ok(!night.includes('sunlight') && !night.includes('dappled sunlight'), 'no sunlight at night');
    assert.ok(!night.some(tag => /^(?:from |dutch angle)/.test(tag)), 'no angle when the request names the framing (전신)');
    const lit = AnimaCompiler.proposeDetails({ text: 'safe, 1girl, street, backlighting, from below, blurry background', sourceText: '거리',
      fidelity: 'creative', profile: 'base', nonce });
    assert.ok(!lit.some(tag => /lighting|sunlight|moonlight|lamplight|^from |dutch|blurry/.test(tag)), `stated slots stay: ${lit}`);
  }
  for (const tag of all) assert.doesNotMatch(tag, /steam|censor|light rays|depth of field|bokeh|lens flare/);
});

test('the compiler drops filler the writer adds but keeps real tags around it', () => {
  const out = AnimaCompiler.assembleConvertedAnima({
    profile: 'base', safety: 'safe', userText: '', sourceText: '카페',
    llmText: '1girl, solo, cafe, detailed, anime style, ears, eyes, blue eyes, detailed background, smile'
  }).text;
  for (const filler of [/(?:^|, )detailed(?:,|$)/, /anime style/, /(?:^|, )ears(?:,|$)/, /(?:^|, )eyes(?:,|$)/]) assert.doesNotMatch(out, filler);
  assert.match(out, /blue eyes/);
  assert.match(out, /detailed background/);
});

test('finish draws details with the nonce and reports them; the same input without a nonce has none', () => {
  const input = {
    request: '카페에서 커피를 마시는 소녀', profile: 'base', safety: 'sfw', fidelity: 'creative',
    content: JSON.stringify({ prompt: '1girl, solo, cafe, coffee, sitting, daytime', negativePrompt: 'worst quality' }), finishReason: 'stop'
  };
  const plain = AnimaPromptCore.finish(input);
  const drawn = AnimaPromptCore.finish({ ...input, nonce: 'n1' });
  assert.deepEqual(plain.details, []);
  assert.equal(drawn.details.length, 6);
  for (const tag of drawn.details) assert.ok(drawn.prompt.includes(tag), `${tag} is in the prompt`);
});
