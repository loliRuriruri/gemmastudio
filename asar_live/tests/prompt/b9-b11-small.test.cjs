'use strict';
// Audit B9–B11 (2026-12-14): converted-negative toggle on CFG<=1 tabs, Qwen size choices, Anima weight ceiling.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = path.join(__dirname, '..', '..', 'src');
const renderer = fs.readFileSync(path.join(src, 'renderer.js'), 'utf8');
const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');

function extract(name) {
  const start = renderer.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  return renderer.slice(start, renderer.indexOf('\n}', start) + 2);
}

test('B9: converted negative is marked inert where it cannot reach the sampler', () => {
  const ctx = {};
  vm.runInNewContext(`${extract('creatorConvertedNegativeEffect')}; this.f = creatorConvertedNegativeEffect;`, ctx);
  const f = ctx.f;
  assert.equal(f({ kind: 'anima', translate: true, cfg: 4.5 }).applies, true);
  assert.equal(f({ kind: 'moss', translate: true, cfg: 3 }).applies, true);
  const turbo = f({ kind: 'anima', translate: true, cfg: 1 });
  assert.equal(turbo.applies, false);
  assert.match(turbo.reason, /CFG 1/);
  assert.equal(f({ kind: 'real', translate: true, cfg: 1 }).applies, false);
  assert.equal(f({ kind: 'qwen', translate: true, cfg: 1 }).applies, false);
  assert.match(f({ kind: 'ming', translate: true, cfg: 4 }).reason, /네거티브 프롬프트를 쓰지 않습니다/);
  assert.match(f({ kind: 'moss', translate: true, cfg: 3, negativeMode: 'basic_guider' }).reason, /네거티브 프롬프트를 쓰지 않습니다/);
  assert.match(f({ kind: 'anima', translate: false, cfg: 4.5 }).reason, /자동 변환/);
  assert.equal(f({ kind: 'video', translate: false, cfg: 1 }).applies, true);
  assert.match(html, /<label class="creator-prompt-translate" id="creatorConvertedNegativeField"/);
  assert.match(renderer, /syncCreatorConvertedNegativeField\(negativeEffect\);/);
});

test('B10: Qwen offers 1:1, 3:2, 4:3 and 16:9 sizes, defaults to 1536 and stays inside the workflow limits', () => {
  const select = html.match(/<select id="creatorQwenSize">([\s\S]*?)<\/select>/)[1];
  const values = [...select.matchAll(/value="(\d+)x(\d+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.ok(values.length >= 10);
  for (const [w, h] of values) {
    assert.equal(w % 32, 0, `${w} not /32`);
    assert.equal(h % 32, 0, `${h} not /32`);
    assert.ok(w <= 2048 && h <= 2048 && w >= 256 && h >= 256);
  }
  assert.match(select, /<option value="1536x1536" selected>/);
  assert.match(select, /<option value="1024x1024">/, 'saved 1024x1024 choice must still exist');
  for (const ratio of ['16:9', '9:16', '4:3', '3:4', '3:2', '2:3']) assert.ok(select.includes(ratio), ratio);
});

test('B11: Anima weights may reach 2.2, other models stay at 1.8', () => {
  const ctx = {};
  vm.runInNewContext(`${extract('creatorArtistWeightMax')}\n${extract('creatorArtistWeight')}; this.f = creatorArtistWeight;`, ctx);
  assert.equal(ctx.f(2.5, 'anima'), 2.2);
  assert.equal(ctx.f(2.0, 'anima'), 2);
  assert.equal(ctx.f(2.5, 'real'), 1.8);
  assert.equal(ctx.f(0.1, 'anima'), 0.5);
  assert.equal(ctx.f('x', 'anima'), 1);
  const PE = require(path.join(src, 'prompt-extractor.js'));
  assert.equal(typeof PE.appendArtists, 'function');
  assert.match(PE.appendArtists('1girl', [{ name: 'wlop', weight: 2.2 }], 'anima'), /\(@wlop:2\.2\)/);
  assert.match(PE.appendArtists('a cat', [{ name: 'wlop', weight: 2.2 }], 'real'), /\(wlop:1\.8\)/);
  assert.match(PE.appendStyles('1girl', [{ tag: 'touhou', weight: 2.1 }], 'anima'), /\(touhou:2\.1\)/);
});
