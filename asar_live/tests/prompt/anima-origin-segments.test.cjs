'use strict';
// C7: per-part origin ranges for the prompt inspector.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AnimaCompiler = require('../../src/anima-compiler.js');

function slices(out) {
  return out.segments.map(seg => [seg.o, out.text.slice(seg.s, seg.e), seg.l || '']);
}

test('segments index the final text, including prose joined with a trimmed head', () => {
  const out = AnimaCompiler.assembleConvertedAnima({
    llmText: '1girl, solo, blue hair, indoors. A cheerful maid serving tea in a sunlit hallway.',
    profile: 'base', safety: 'safe', userText: 'red ribbon', sourceText: 'red ribbon, 파란 머리 메이드'
  });
  assert.deepEqual(slices(out), [
    ['profile', 'safe', ''], ['profile', 'masterpiece', ''], ['profile', 'best quality', ''], ['profile', 'score_7', ''],
    ['user', 'red ribbon', ''], ['llm', '1girl', ''], ['llm', 'solo', ''], ['llm', 'blue hair', ''], ['llm', 'indoors', ''],
    ['llm', 'A cheerful maid serving tea in a sunlit hallway.', '']
  ]);
  for (let i = 1; i < out.segments.length; i += 1) assert.ok(out.segments[i].s >= out.segments[i - 1].e);
});

test('segments carry linter marks and escaped text', () => {
  const lookup = name => ({ 'fate_(series)': { tag: 'fate_(series)', category: 3, count: 418119 }, rare_thing: { tag: 'rare_thing', category: 0, count: 3 } })[name.toLowerCase().replace(/\\([()])/g, '$1').replace(/\s+/g, '_')] || null;
  const out = AnimaCompiler.assembleConvertedAnima({
    llmText: 'fate (series), rare thing, made up words', profile: 'turbo', safety: 'safe', userText: '', sourceText: 'x', tagLookup: lookup
  });
  assert.deepEqual(slices(out).slice(1), [['llm', 'fate \\(series\\)', ''], ['llm', 'rare thing', 'weak'], ['llm', 'made up words', 'unknown']]);
});

test('main passes ranges with their text; inspector checks the text before colouring', () => {
  const src = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
  assert.match(src('anima-prompt-core.js'), /promptSegments: Array\.isArray\(compiled\.segments\) \? \{ text: compiled\.text, items: compiled\.segments \} : null/);
  assert.match(src('main.js'), /promptSegments: compiledAnima\.promptSegments/);
  const renderer = src('renderer.js');
  assert.match(renderer, /data\.text === text/);
  assert.match(renderer, /renderCpiPromptText\(\$\('#cpiPromptText'\), record, conversion\)/);
  assert.match(src('index.html'), /id="cpiOriginLegend"/);
});
