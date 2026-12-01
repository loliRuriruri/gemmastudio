'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const partsApi = require('../../src/prompt-parts');
const compiler = require('../../src/anima-compiler');

const known = new Map([
  ['long hair', { canonicalTag: 'long_hair', category: 0 }],
  ['long_hair', { canonicalTag: 'long_hair', category: 0 }],
  ['ganyu (genshin impact)', { canonicalTag: 'ganyu_(genshin_impact)', category: 4 }],
  ['very long twintails with white ribbons and bells', { canonicalTag: 'very_long_twintails_with_white_ribbons_and_bells', category: 0 }],
  ['score_7', { canonicalTag: 'score_7', category: 5 }],
  ['masterpiece', { canonicalTag: 'masterpiece', category: 5 }]
]);

test('GS-11 dedupes a tag only inside the same scope', () => {
  const parts = [
    partsApi.part({ kind: 'tag', scope: 'subject:miku', origin: 'appearance', text: 'long hair', canonicalTag: 'long_hair' }),
    partsApi.part({ kind: 'tag', scope: 'subject:miku', origin: 'llm', text: 'long_hair', canonicalTag: 'long_hair' }),
    partsApi.part({ kind: 'tag', scope: 'subject:ganyu', origin: 'appearance', text: 'long hair', canonicalTag: 'long_hair' })
  ];
  const compiled = compiler.compileAnimaParts(parts, { profile: 'base', safety: 'safe' });
  const hair = compiled.parts.filter(item => item.canonicalTag === 'long_hair');
  assert.equal(hair.length, 2);
  assert.deepEqual(hair.map(item => item.scope).sort(), ['subject:ganyu', 'subject:miku']);
});

test('GS-12 escapes a confirmed character once and leaves opaque parentheses', () => {
  const parts = [
    partsApi.part({ kind: 'tag', scope: 'subject:ganyu', origin: 'user', text: 'ganyu (genshin impact)', canonicalTag: 'ganyu_(genshin_impact)', category: 4 }),
    partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'user', text: '(text)' }),
    partsApi.part({ kind: 'tag', scope: 'scene', origin: 'user', text: '@artist (qualifier)', canonicalTag: '@artist_(qualifier)', weightText: '1.2' })
  ];
  const once = compiler.compileAnimaParts(parts, { profile: 'base', escapeCharacters: true });
  const twice = compiler.compileAnimaParts(once.parts, { profile: 'base', escapeCharacters: true });
  assert.equal(once.text.includes('ganyu \\(genshin impact\\)'), true);
  assert.equal(once.text.includes('\\\\('), false);
  assert.equal(once.text.includes('(text)'), true);
  assert.equal(twice.text, once.text);
});

test('GS-13 keeps a manual aesthetic score and a quoted score, and does not rewrite a manual negative', () => {
  const parts = partsApi.collectPromptParts({
    profile: compiler.PROFILES.aesthetic,
    knownTags: known,
    userText: '(score_7:1.2), "she said score_7, safe"',
    llmParts: [{ kind: 'tag', scope: 'scene', text: 'score_7', canonicalTag: 'score_7' }]
  });
  const compiled = compiler.compileAnimaParts(parts, { profile: 'aesthetic', safety: 'safe' });
  assert.equal(compiled.parts.some(item => item.origin === 'llm' && item.canonicalTag === 'score_7'), false);
  assert.equal(compiled.text.includes('(score_7:1.2)'), true);
  assert.equal(compiled.text.includes('"she said score_7, safe"'), true);
  assert.equal(compiled.notices.some(line => line.includes('수동 점수')), true);
  const off = compiler.selectNegative({
    profile: 'aesthetic',
    useConverted: false,
    userNegative: 'score_1, blurry',
    convertedNegative: 'worst quality'
  });
  assert.equal(off.source, 'user');
  assert.equal(off.text, 'score_1, blurry');
  const on = compiler.selectNegative({
    profile: 'aesthetic',
    useConverted: true,
    userNegative: 'keep me',
    convertedNegative: 'worst quality, score_1, blurry'
  });
  assert.equal(on.source, 'converted');
  assert.equal(on.text.includes('score_1'), false);
  const empty = compiler.selectNegative({
    profile: 'aesthetic',
    useConverted: true,
    userNegative: 'keep me',
    convertedNegative: 'score_1, score_2'
  });
  assert.equal(empty.source, 'user');
  assert.equal(empty.text, 'keep me');
});

test('GS-14 does not classify by length and does not mine safety words from prose', () => {
  const parts = partsApi.collectPromptParts({
    knownTags: known,
    userText: 'she smiles softly, very long twintails with white ribbons and bells, "a safe passage, with commas"'
  });
  const prose = parts.find(item => item.text === 'she smiles softly');
  const longTag = parts.find(item => String(item.canonicalTag || '').includes('twintails'));
  const quoted = parts.find(item => item.text.includes('safe passage'));
  assert.equal(prose.kind, 'opaque');
  assert.equal(longTag.kind, 'tag');
  assert.equal(quoted.kind, 'opaque');
  const compiled = compiler.compileAnimaParts(parts, { profile: 'base', safety: 'sensitive' });
  assert.equal(compiled.text.indexOf('she smiles softly') < compiled.text.indexOf('very long twintails'), true);
  assert.equal(compiled.text.includes('a safe passage, with commas'), true);
  assert.equal(compiled.parts.filter(item => item.canonicalTag === 'safe').length, 0);
  assert.equal(compiled.parts.filter(item => item.canonicalTag === 'sensitive').length, 1);
});

test('GS-15 appearance-only keeps the source and does not send the raw display block', () => {
  const compiled = compiler.compileAppearanceOnly({
    profile: 'base',
    safety: 'safe',
    userText: '감우가 다리를 건넌다',
    knownTags: known,
    appearance: [{
      subjectId: 'ganyu',
      traits: [{ canonicalTag: 'ganyu_(genshin_impact)', category: 4 }, { canonicalTag: 'goat_horns', category: 0 }]
    }]
  });
  assert.equal(compiled.text.includes('감우가 다리를 건넌다'), true);
  assert.equal(compiled.text.includes('ganyu \\(genshin impact\\)'), true);
  assert.equal(compiled.text.includes('goat horns'), true);
  assert.equal(compiled.text.includes('): '), false);
  assert.equal(compiled.rawBlockUsedAsPrompt, false);
});

test('GS-16 other models bypass Anima compile and SnapRef count stays single', () => {
  const original = 'A photograph of Miku in a city';
  for (const kind of ['real', 'qwen', 'moss', 'video']) {
    const routed = compiler.routeAssembly(kind, 'masterpiece, best quality', original);
    assert.equal(routed.bypassed, true);
    assert.equal(routed.text, original);
  }
  const anima = compiler.routeAssembly('anima', 'masterpiece, miku', original);
  assert.equal(anima.bypassed, false);
  const snap = compiler.compileAnimaParts([
    partsApi.part({ kind: 'tag', scope: 'scene', origin: 'snapref', text: '2girls', canonicalTag: '2girls' }),
    partsApi.part({ kind: 'tag', scope: 'global', origin: 'profile', text: 'masterpiece', canonicalTag: 'masterpiece' }),
    partsApi.part({ kind: 'tag', scope: 'scene', origin: 'snapref', text: '2girls', canonicalTag: '2girls' })
  ], { profile: 'base' });
  assert.equal(snap.parts.filter(item => item.canonicalTag === '2girls').length, 1);
  assert.equal(snap.parts.filter(item => item.canonicalTag === 'masterpiece').length, 1);
});
