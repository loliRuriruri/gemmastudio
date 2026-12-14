'use strict';
// B3: the actionbar badge tells how the content rating actually reaches the sampler.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
const renderer = src('renderer.js');
const start = renderer.indexOf('function creatorSafetyScopeDecision(');
const decide = vm.runInNewContext(`(${renderer.slice(start, renderer.indexOf('\nfunction creatorEffectiveCfg(', start))})`);
const base = { kind: 'anima', safety: 'sfw', translate: true, convertedNegative: true, negativeMode: 'active', cfg: 4.5 };

test('full only when convert + converted negative + negative branch + CFG above 1', () => {
  assert.equal(decide(base).state, 'full');
  assert.equal(decide({ ...base, kind: 'moss', cfg: 3 }).state, 'full');
  assert.equal(decide({ ...base, kind: 'real', negativeMode: 'active', cfg: 3.5 }).state, 'full');
});

test('positive-only cases name the reason', () => {
  const turbo = decide({ ...base, negativeMode: 'ignored_cfg1', cfg: 1 });
  assert.equal(turbo.state, 'positive');
  assert.match(turbo.title, /CFG 1에서는/);
  assert.match(turbo.title, /safe 계열 등급 태그/);
  const off = decide({ ...base, convertedNegative: false });
  assert.equal(off.state, 'positive');
  assert.match(off.title, /변환 네거티브 자동 적용/);
  const ming = decide({ ...base, kind: 'ming', negativeMode: 'basic_guider', cfg: 1 });
  assert.equal(ming.state, 'positive');
  assert.match(ming.title, /네거티브 프롬프트를 쓰지 않습니다/);
  assert.match(decide({ ...base, kind: 'ming', negativeMode: 'cfg_guider', cfg: 2 }).title, /네거티브 프롬프트를 쓰지 않습니다/, 'ming never receives the converted negative');
});

test('auto-convert off means no rating control; adult ratings and other tabs hide the badge', () => {
  assert.equal(decide({ ...base, translate: false }).state, 'none');
  assert.equal(decide({ ...base, safety: 'nsfw' }).state, 'hidden');
  assert.equal(decide({ ...base, safety: 'explicit', translate: false }).state, 'hidden');
  assert.equal(decide({ ...base, kind: 'video' }).state, 'hidden');
  assert.equal(decide({ ...base, safety: 'mild', cfg: 1 }).state, 'positive');
});

test('badge is wired next to the rating select and refreshed on tab and settings changes', () => {
  assert.match(src('index.html'), /<\/select>\s*<span class="creator-safety-scope" id="creatorSafetyScope" hidden><\/span>/);
  const tabFn = renderer.slice(renderer.indexOf('function setCreatorTab('), renderer.indexOf('\n}\r\n', renderer.indexOf('function setCreatorTab(')));
  assert.match(tabFn, /if \(typeof scheduleCreatorSafetyScope === 'function'\) scheduleCreatorSafetyScope\(\);/);
  assert.match(renderer, /document\.addEventListener\('change', scheduleCreatorSafetyScope, true\)/);
  assert.match(src('styles.css'), /\.creator-safety-scope\[data-scope="none"\]/);
});
