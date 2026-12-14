'use strict';
// B3 follow-up: the converted negative is added to the tab's own negative instead of replacing it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const renderer = fs.readFileSync(path.join(__dirname, '../../src/renderer.js'), 'utf8');
const start = renderer.indexOf('function mergeCreatorNegatives(');
const mergeVm = vm.runInNewContext(`(${renderer.slice(start, renderer.indexOf('\nfunction creatorUsesConvertedNegative(', start))})`);
const merge = (a, b) => JSON.parse(JSON.stringify(mergeVm(a, b)));

test('user terms stay first; converted terms are appended without duplicates', () => {
  const out = merge('watermark, text, (bad hands:1.2)', 'text, nsfw, nude, bad_hands, worst quality');
  assert.equal(out.text, 'watermark, text, (bad hands:1.2), nsfw, nude, worst quality');
  assert.equal(out.source, 'merged');
});

test('source reflects what was used', () => {
  assert.deepEqual(merge('', 'nsfw, nude'), { text: 'nsfw, nude', source: 'converted' });
  assert.deepEqual(merge('nsfw, nude', 'NSFW, nude'), { text: 'nsfw, nude', source: 'user' });
  assert.deepEqual(merge('', ''), { text: '', source: 'user' });
  assert.equal(merge('fate \\(series\\)', 'fate (series)').source, 'user');
});

test('both generation paths merge instead of replacing', () => {
  assert.match(renderer, /\? mergeCreatorNegatives\(storedUserNegative, convertedText\)/);
  assert.match(renderer, /\? mergeCreatorNegatives\(job\.options\.negativePrompt/);
  
});
