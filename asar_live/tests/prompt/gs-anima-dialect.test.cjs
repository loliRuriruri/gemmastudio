'use strict';

// Anima prompt grammar (TagCanvas tag / hybrid / natural): the same writer reply compiled three ways.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const Core = require(path.resolve(__dirname, '..', '..', 'src', 'anima-prompt-core.js'));
const Compiler = require(path.resolve(__dirname, '..', '..', 'src', 'anima-compiler.js'));

const KNOWN = new Set(['1girl', 'solo', 'stage', 'singing', 'microphone', 'spotlight', 'white_hair', 'furina_(genshin_impact)', 'genshin_impact', 'smile']);
const CATEGORY = { 'furina_(genshin_impact)': 4, genshin_impact: 3 };
const lookup = text => {
  const tag = String(text).trim().toLowerCase().replace(/\\/g, '').replace(/ /g, '_');
  return KNOWN.has(tag) ? { tag, category: CATEGORY[tag] || 0, count: 5000 } : null;
};
const LOOKS = [{ tag: 'furina_(genshin_impact)', subjectId: 's1', name: 'Furina', copyright: 'genshin_impact', traits: ['white_hair'] }];
const TAGS = '{"prompt":"masterpiece, best quality, score_7, 1girl, solo, stage, singing, microphone, performing on stage, joyful expression, spotlight","negativePrompt":""}';

const finish = (dialect, content = TAGS) => Core.finish({
  request: '푸리나가 무대에서 노래', profile: 'base', safety: 'sfw', fidelity: 'strict', looks: LOOKS,
  tagLookup: lookup, content, finishReason: 'stop', nonce: 'x', ...(dialect ? { dialect } : {})
});

test('hybrid (the default): tags, then the phrases that are not tags as one closing sentence', () => {
  const out = finish();
  assert.equal(out.dialect, 'hybrid');
  assert.match(out.prompt, /^safe, masterpiece, best quality, score_7, 1girl, solo, furina \\\(genshin impact\\\), genshin impact, white hair, stage, singing, microphone, joyful expression, spotlight\. Performing on stage\.$/, 'a short clean phrase stays a tag; a prose-like one closes the prompt');
});

test('tag: only tags; phrases that are not tags and sentences are left out', () => {
  const out = finish('tag', '{"prompt":"1girl, solo, stage, singing, joyful expression, spotlight, She sings to a cheering crowd.","negativePrompt":""}');
  assert.doesNotMatch(out.prompt, /crowd|\./, 'sentences are left out');
  assert.match(out.prompt, /joyful expression/, 'a short clean phrase stays a tag');
  assert.match(out.prompt, /white hair, stage, singing, joyful expression, spotlight$/);
});

test('natural: quality and rating tags, then sentences; a character the sentences do not name is said first', () => {
  const named = finish('natural', '{"prompt":"masterpiece, best quality, score_7, Furina from Genshin Impact, a girl with white hair, sings on a bright stage.","negativePrompt":""}');
  assert.doesNotMatch(named.prompt, /1girl|solo|furina \\\(/);
  assert.match(named.prompt, /Furina from Genshin Impact/);
  assert.equal((named.prompt.match(/Furina/g) || []).length, 1);
  const unnamed = finish('natural', '{"prompt":"A girl sings on a bright stage under a spotlight.","negativePrompt":""}');
  assert.match(unnamed.prompt, /Furina from Genshin Impact with white hair\. A girl sings/);
});

test('the negative is the same tag negative in every grammar', () => {
  const negatives = ['tag', 'hybrid', 'natural'].map(dialect => finish(dialect).negativePrompt);
  assert.equal(new Set(negatives).size, 1);
});

test('the writer is told the grammar; an unknown grammar is hybrid', () => {
  const system = dialect => Core.prepare({ request: '푸리나', profile: 'base', dialect }).messages[0].content;
  assert.match(system('tag'), /문법: 태그/);
  assert.match(system('natural'), /문법: 자연어/);
  assert.match(system('other'), /문법: 혼합/);
  assert.equal(Compiler.animaDialect('NATURAL'), 'natural');
  assert.equal(Compiler.animaDialect(''), 'hybrid');
});

test('changing the grammar makes the last Anima conversion stale; a record from before the option is hybrid', () => {
  const Contract = require(path.resolve(__dirname, '..', '..', 'src', 'prompt-contract.js'));
  const base = { kind: 'anima', safety: 'explicit', fidelity: 'creative', animaProfile: 'turbo_b', modelName: 'm', contextHash: 'c' };
  const old = Contract.diffConversionConfigs(base, { ...base, animaDialect: 'hybrid' });
  assert.equal(old.stale, false, 'an older record (no grammar) still fits hybrid');
  const changed = Contract.diffConversionConfigs({ ...base, animaDialect: 'hybrid' }, { ...base, animaDialect: 'tag' });
  assert.equal(changed.stale, true);
  assert.deepEqual(changed.reasons, ['animaDialect']);
  assert.match(changed.labels[0], /문법 \(혼합 → 태그\)/);
  const other = { ...base, kind: 'qwen', animaProfile: '' };
  assert.equal(Contract.diffConversionConfigs({ ...other, animaDialect: 'tag' }, { ...other, animaDialect: 'natural' }).stale, false, 'other models ignore it');
});

test('each grammar is its own cached conversion', () => {
  const Contract = require(path.resolve(__dirname, '..', '..', 'src', 'prompt-contract.js'));
  const key = extra => Contract.makeConversionKey({ sourceText: '감우가 샤워', target: 'anima', modelProfile: 'turbo_b', safety: 'explicit', fidelity: 'creative', ...extra });
  const keys = ['tag', 'hybrid', 'natural'].map(animaDialect => key({ animaDialect }));
  assert.equal(new Set(keys).size, 3);
  assert.equal(key({}), keys[1], 'no grammar is hybrid');
  const qwen = extra => Contract.makeConversionKey({ sourceText: 'x', target: 'qwen', ...extra });
  assert.equal(qwen({ animaDialect: 'tag' }), qwen({}), 'other models ignore it');
});
