'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const htmlSrc = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const SnapRefCompare = require(path.join(srcDir, 'snapref-compare.js'));

test('UX Typography: semantic scale tokens and cross-menu cascade exist in CSS/HTML', () => {
  for (const token of ['--fs-title:', '--fs-heading:', '--fs-body:', '--fs-label:', '--fs-hint:', '--fs-micro:']) {
    assert.ok(cssSrc.includes(token), `Missing typography token ${token}`);
  }
  assert.ok(htmlSrc.includes('Final Unified Typography & Layout Density Cascade'));
  assert.ok(cssSrc.includes('#creatorMossSnapRefSettings .creator-field-grid.four'));
  assert.ok(cssSrc.includes('.settings-dialog .setting-grid'));
});

test('UX Help Popovers: container, .gs-help-btn triggers, and delegated controller are wired cleanly', () => {
  assert.ok(htmlSrc.includes('id="gsHelpPopover" class="gs-help-popover" role="tooltip" hidden'));
  const helpBtnMatches = htmlSrc.match(/class="gs-help-btn"/g) || [];
  assert.ok(helpBtnMatches.length >= 18, `Expected at least 18 help triggers across menus, got ${helpBtnMatches.length}`);
  assert.ok(htmlSrc.includes('id="creatorAnimaSnapRefQuickGuide"'));

  const start = rendererSrc.indexOf('function initGsHelpPopovers()');
  assert.ok(start >= 0, 'Missing initGsHelpPopovers function');
  const end = rendererSrc.indexOf('\n}', start);
  const fnSrc = rendererSrc.slice(start, end + 2);
  assert.match(fnSrc, /event\.preventDefault\(\);\s*event\.stopPropagation\(\);/);
  assert.match(fnSrc, /event\.key === 'Escape'/);
  assert.ok(rendererSrc.includes('initGsHelpPopovers();'));
});

test('SnapRef Compare UX: removes HF08/code abbreviations, aligns 4-column grid, and outputs plain Korean summaries', () => {
  assert.equal(/>[^<]*HF08[^<]*</i.test(htmlSrc), false, 'index.html should not expose internal QA id HF08 in visible UI text');
  assert.equal(/label:\s*['"][^'"]*HF08/i.test(rendererSrc), false, 'renderer.js compare presets should not expose internal QA id HF08');
  assert.ok(htmlSrc.includes('id="creatorAnimaSnapRefComparePresetHf08"'), 'Preserves DOM ID compatibility');
  assert.ok(htmlSrc.includes('class="creator-snapref-compare-head"'));
  assert.ok(cssSrc.includes('grid-template-columns: minmax(0, 1fr) 72px 116px 28px;'));
  assert.match(rendererSrc, /row\.append\(labelIn, fidIn, strIn, rmBtn\);/);
  assert.equal(/네거티브 분기/.test(rendererSrc), false, 'Turbo hint should use plain Korean wording');

  const plan = SnapRefCompare.buildComparePlan({
    kind: 'anima',
    mode: 'text',
    prompt: 'sitting at cafe',
    seed: 442743729,
    randomSeed: false,
    snapRefMode: 'cs',
    snapRefFidelity: 1.0,
    snapRefReferences: [
      { id: '1', path: 'a.png', role: 'cs', strength: 1.0 },
      { id: '2', path: 'b.png', role: 'cs', strength: 1.0 }
    ]
  }, [
    { label: '기본 강도', snapRefMode: 'cs', snapRefFidelity: 1.0, strengths: [1.0, 1.0] },
    { label: '약한 2번', snapRefMode: 'mix', snapRefFidelity: 0.7, references: [{ path: 'a.png', role: 'char', strength: 1.0 }, { path: 'b.png', role: 'style', strength: 0.5 }] }
  ], { compareMode: 'settings-only' });

  assert.match(plan.summaryText, /캐릭터\+화풍 · 유지도 1 · 1번 1, 2번 1/);
  assert.match(plan.summaryText, /혼합 · 유지도 0\.7 · 1번\(캐릭터\) 1, 2번\(화풍\) 0\.5/);
  assert.equal(/모드 cs|F 1|1:cs=/.test(plan.summaryText), false);
});

test('Help popover click inside label prevents default toggle and opens accessible tooltip', () => {
  const start = rendererSrc.indexOf('function initGsHelpPopovers()');
  const end = rendererSrc.indexOf('\n  if (elements?.send?.disabled)', start);
  const fnSrc = rendererSrc.slice(start, end);
  assert.match(fnSrc, /split\(\/\\\\n\|\\r\?\\n\/\)/);

  const makeEl = (tag) => ({
    tagName: tag,
    hidden: true,
    dataset: {},
    attrs: {},
    style: {},
    children: [],
    textContent: '',
    className: '',
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    appendChild(c) { this.children.push(c); },
    replaceChildren(...nodes) { this.children = nodes; },
    contains(t) { return this === t || this.children.includes(t); },
    addEventListener() {},
    focus() {},
    getBoundingClientRect() { return { left: 100, top: 100, bottom: 116, right: 116, width: 220, height: 80 }; }
  });

  const popover = makeEl('div');
  popover.id = 'gsHelpPopover';
  const btn = makeEl('button');
  btn.attrs = { 'data-help-title': '테스트 도움말', 'data-help': '첫 번째 줄\n• 항목 하나', 'aria-expanded': 'false' };
  btn.closest = sel => (sel === '.gs-help-btn' ? btn : null);

  const listeners = {};
  const ctx = vm.createContext({
    document: {
      getElementById: id => (id === 'gsHelpPopover' ? popover : null),
      createElement: tag => makeEl(tag),
      addEventListener: (ev, fn) => { listeners[ev] = fn; },
      documentElement: { clientWidth: 1280, clientHeight: 800 }
    },
    window: { innerWidth: 1280, innerHeight: 800, addEventListener: () => {} },
    setTimeout,
    clearTimeout,
    Math,
    String
  });
  vm.runInContext(`${fnSrc}\ninitGsHelpPopovers();`, ctx);

  let prevented = false;
  let stopped = false;
  listeners.click({
    target: btn,
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; }
  });

  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(popover.hidden, false);
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(popover.children[0].textContent, '테스트 도움말');
  assert.equal(popover.children[1].children[1].className, 'gs-help-bullet');
  assert.equal(popover.children[1].children[1].textContent, '항목 하나');

  listeners.keydown({ key: 'Escape' });
  assert.equal(popover.hidden, true);
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
});
