'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ML = require('../../src/moss-layout');
const Moss = require('../../src/moss-workflow');
const contract = require('../../src/prompt-contract');

test('official USERGUIDE example: 1536x1024 draft [176,224,800,864] -> [-288,-592,352,32]', () => {
  const draft = { summary: { caption: 'poster' }, items: [{ label: 'object', caption: 'box', bbox: [176, 224, 800, 864] }], width: 1536, height: 1024 };
  const out = ML.compileMossLayout(draft, 1536, 1024);
  assert.equal(out.ok, true);
  assert.deepEqual(out.layout.items[0].bbox, [-288, -592, 352, 32]);
  assert.equal(out.layout.bbox_coord_space, 'abs_centralized');
  assert.equal(out.layout.bbox_format, 'yxyx');
  assert.equal('width' in out.layout, false);
});

test('legacy app draft (type/text, 1024 canvas) is relabelled and scaled to the generation size', () => {
  const legacy = 'A clean poster. {"summary":{"caption":"minimal cafe poster"},"items":[{"type":"text","text":"COFFEE","bbox":[112,64,912,224]},{"type":"image","text":"","bbox":[256,320,768,896]}],"width":1024,"height":1024}';
  const out = ML.compileMossLayout(legacy, 1024, 1536);
  assert.equal(out.ok, true);
  const [title, pic] = out.layout.items;
  assert.equal(title.label, 'text');
  assert.equal(title.text, 'COFFEE');
  assert.match(title.caption, /COFFEE/);
  assert.deepEqual(title.bbox, [64 * 1.5 - 768, 112 - 512, 224 * 1.5 - 768, 912 - 512]);
  assert.equal(pic.label, 'object');
  assert.match(out.layout.summary.caption, /minimal cafe poster/);
  assert.match(out.layout.summary.caption, /A clean poster\./);
});

test('already-official layout at the same size is kept; plain captions are not layouts', () => {
  const official = { summary: { meta: ['poster'], canvas: 'single', caption: 'x' }, items: [{ label: 'text', caption: 'title', text: 'EXPLORE', bbox: [-416, -384, -288, 384] }], bbox_coord_space: 'abs_centralized', bbox_format: 'yxyx' };
  const out = ML.compileMossLayout(JSON.stringify(official), 1024, 1024);
  assert.deepEqual(out.layout.items[0].bbox, [-416, -384, -288, 384]);
  assert.equal(ML.detectLayout('A girl {smiling} on a beach.'), null);
  assert.equal(ML.compileMossLayout('Just a caption.', 1024, 1024).ok, false);
});

test('boxes outside the canvas are clamped and degenerate boxes dropped', () => {
  const out = ML.compileMossLayout({ summary: 'c', items: [{ label: 'object', caption: 'a', bbox: [-50, -50, 2000, 2000] }, { label: 'object', caption: 'b', bbox: [10, 10, 10, 50] }] }, 1024, 1024);
  assert.equal(out.layout.items.length, 1);
  assert.deepEqual(out.layout.items[0].bbox, [-512, -512, 512, 512]);
});

test('Moss.build feeds compiled JSON to the encoder and blocks layout + RS sampler', () => {
  const prompt = '{"summary":{"caption":"poster"},"items":[{"label":"text","text":"HI","bbox":[0,0,512,512]}],"width":1024,"height":1024}';
  const built = Moss.build({ prompt, size: '1024x1024', seed: 1 });
  const encoded = JSON.parse(built.graph['4'].inputs.text);
  assert.deepEqual(encoded.items[0].bbox, [-512, -512, 0, 0]);
  assert.throws(() => Moss.build({ prompt, size: '1024x1024', seed: 1, useRsSampler: true }), /레이아웃/);
  const caption = Moss.build({ prompt: 'A cat on a sofa.', size: '1024x1024', seed: 1 });
  assert.equal(caption.graph['4'].inputs.text, 'A cat on a sofa.');
});

test('writer contract accepts a MOSS layout returned as an object', () => {
  const r = contract.interpretWriterContent(JSON.stringify({ prompt: { summary: { caption: 'p' }, items: [{ label: 'text', text: 'A', bbox: [0, 0, 10, 10] }] } }), { route: 'moss', finishReason: 'stop', sourceText: '포스터' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(typeof r.payload.prompt, 'string');
  assert.ok(ML.detectLayout(r.payload.prompt));
});

test('drafts written on the generation canvas compile without distortion; renderer and main pass the size', () => {
  const fs = require('fs');
  const path = require('path');
  const portrait = { summary: { caption: 'p' }, items: [{ label: 'object', caption: 'ball', bbox: [96, 600, 416, 920] }], width: 1024, height: 1536 };
  const out = ML.compileMossLayout(portrait, 1024, 1536);
  const [y1, x1, y2, x2] = out.layout.items[0].bbox;
  assert.equal(x2 - x1, y2 - y1, 'square box stays square');
  assert.deepEqual(out.layout.items[0].bbox, [600 - 768, 96 - 512, 920 - 768, 416 - 512]);
  const src = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
  assert.match(src('renderer.js'), /options\.kind === 'moss' \? \{ mossSize: options\.size/);
  const main = src('main.js');
  assert.match(main, /payload\.mossSize/);
  assert.match(main, /"width":\$\{mossCanvas\.w\},"height":\$\{mossCanvas\.h\}/);
  assert.doesNotMatch(main.slice(main.indexOf('const cacheKey = PromptContract.makeConversionKey'), main.indexOf('const cached = !bypassCache')), /mossSize|mossCanvas/, 'size is not a cache key input');
});
