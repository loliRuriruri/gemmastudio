'use strict';
// Audit C1–C6 (2026-12-14): generate-button reason, inspector follows the creator tab, actionbar groups.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = path.join(__dirname, '..', '..', 'src');
const renderer = fs.readFileSync(path.join(src, 'renderer.js'), 'utf8');
const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(src, 'styles.css'), 'utf8');

function extract(name) {
  const start = renderer.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const end = renderer.indexOf('\n}', start);
  return renderer.slice(start, end + 2);
}

test('generate reason explains each blocked state and stays quiet when ready', () => {
  const ctx = {};
  vm.runInNewContext(`${extract('creatorGenerateReasonText')}; this.f = creatorGenerateReasonText;`, ctx);
  const f = ctx.f;
  assert.match(f({ engineState: 'starting', progress: 41.6 }), /엔진 준비 중 42%/);
  assert.match(f({ engineState: 'error' }), /다시 시도/);
  assert.match(f({ engineState: 'missing' }), /모델 다운로드/);
  assert.match(f({ engineState: 'running', capabilityReady: false }), /모델이 설치되지 않았습니다/);
  assert.match(f({ engineState: 'ready', capabilityReady: true, featureReady: false }), /모델이 설치되지 않았습니다/);
  assert.equal(f({ engineState: 'running', capabilityReady: true, featureReady: true }), '');
  assert.equal(f({ engineState: 'starting', generating: true }), '');
  assert.equal(f({ engineState: 'starting', hidden: true }), '');
});

test('reason line sits under the generate button and is refreshed on status and tab changes', () => {
  assert.match(html, /<small class="creator-generate-reason" id="creatorGenerateReason" aria-live="polite" hidden><\/small>/);
  assert.equal((renderer.match(/if \(typeof syncCreatorGenerateReason === 'function'\) syncCreatorGenerateReason\(\);/g) || []).length, 2);
  assert.match(css, /\.creator-generate-reason \{[^}]*flex: 1 0 100%/);
});

test('inspector follows the creator tab and does not jump to another model with data', () => {
  const tabFn = extract('setCreatorTab');
  assert.match(tabFn, /state\.promptInspectorKind = next;\s+state\.promptInspectorPinned = false;/);
  assert.match(renderer, /!state\.promptConversions\[state\.promptInspectorKind\] && state\.promptInspectorKind !== state\.creatorTab\)/);
  assert.match(renderer, /promptInspectorOpen: \(\(\) => \{ try \{ return localStorage\.getItem\('gemma-studio-cpi-open'\) === '1'; \} catch \{ return false; \} \}\)\(\)/);
});

test('actionbar has group separators and may wrap instead of running off the edge', () => {
  assert.equal((html.match(/<span class="creator-actionbar-sep" aria-hidden="true"/g) || []).length, 3);
  assert.doesNotMatch(html, /\.creator-actionbar-controls \{\s*flex-wrap: nowrap !important;/);
  assert.match(css, /#creatorStudio > \.creator-studio-foot \{ flex: 0 0 auto; max-height: none; \}/);
});
