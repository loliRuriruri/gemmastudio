'use strict';

// The chosen pose/composition/gaze/expression cards are visible outside the card browser (the
// "자세·구도" toolbar button counts and lists them) and inside it (tabs name the pick, the summary is
// a row of chips that jump to the card or drop it).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const PoseCatalog = require(path.join(SRC, 'pose-catalog.js'));
const PoseBrowser = require(path.join(SRC, 'pose-browser.js'));
const read = file => fs.readFileSync(path.join(SRC, file), 'utf8');

function withStorage(fn) {
  const store = new Map();
  global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try { return fn(store); } finally { delete global.localStorage; }
}

const card = id => PoseCatalog.BUILTIN_CARDS.find(c => c.id === id);

test('summaryForField lists the chosen cards in slot order with their tab, custom cards by saved title', () => withStorage(() => {
  assert.deepEqual(PoseBrowser.summaryForField('creatorAnimaPrompt', { catalog: PoseCatalog }), { count: 0, items: [] });
  PoseBrowser.saveFieldState('creatorAnimaPrompt', {
    slots: { expression: 'expr_smile', pose: 'pose_standing', gaze: 'custom_1' },
    titles: { gaze: '창밖 보기' },
    inserted: ''
  });
  const summary = PoseBrowser.summaryForField('creatorAnimaPrompt', { catalog: PoseCatalog });
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.items.map(i => [i.slot, i.categoryLabel, i.title]), [
    ['pose', '자세', card('pose_standing').title],
    ['gaze', '시선', '창밖 보기'],
    ['expression', '표정', card('expr_smile').title]
  ]);
  // Other prompt boxes keep their own selection.
  assert.equal(PoseBrowser.summaryForField('creatorMossPrompt', { catalog: PoseCatalog }).count, 0);
}));

test('saving a selection tells the toolbar which prompt box changed', () => withStorage(() => {
  const events = [];
  global.window = { dispatchEvent: e => events.push(e) };
  global.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init.detail; } };
  try {
    PoseBrowser.saveFieldState('creatorAnimaPrompt', { slots: { pose: 'pose_standing' }, inserted: '' });
  } finally {
    delete global.window;
    delete global.CustomEvent;
  }
  assert.deepEqual(events.map(e => [e.type, e.detail.fieldId]), [[PoseBrowser.SELECTION_EVENT, 'creatorAnimaPrompt']]);
}));

function fakeEl(tag) {
  return {
    tag, children: [], textContent: '', attrs: {}, dataset: {},
    classList: { set: new Set(), toggle(n, v) { if (v) this.set.add(n); else this.set.delete(n); }, contains(n) { return this.set.has(n); } },
    set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); },
    replaceChildren(...nodes) { this.children = nodes; this.textContent = nodes.map(n => n.textContent).join(''); },
    setAttribute(k, v) { this.attrs[k] = v; }
  };
}

function sliceBetween(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `${start} .. ${end}`);
  return source.slice(a, b);
}

test('the 자세·구도 toolbar button shows how many cards are chosen and lists them on hover', () => {
  const block = sliceBetween(read('prompt-toolbar.js'), "const POSE_HELP = ", 'refreshPoseBtn();');
  const poseBtn = fakeEl('button');
  let summary = { count: 0, items: [] };
  const ctx = {
    poseBtn,
    textarea: { id: 'creatorAnimaPrompt' },
    document: { createElement: fakeEl },
    window: { GemmaPoseBrowser: { summaryForField: id => (id === 'creatorAnimaPrompt' ? summary : { count: 0, items: [] }) } },
    setHoverHelp: (el, title, body) => { el.attrs['data-hover-help-title'] = title; el.attrs['data-hover-help'] = body; }
  };
  vm.createContext(ctx);
  vm.runInContext(`${block}\nthis.refresh = refreshPoseBtn;`, ctx);

  ctx.refresh();
  assert.equal(poseBtn.textContent, '자세·구도');
  assert.equal(poseBtn.classList.contains('is-on'), false);
  assert.ok(!poseBtn.attrs['data-hover-help'].includes('고른 카드'));

  summary = { count: 2, items: [{ categoryLabel: '자세', title: '다리 꼬기' }, { categoryLabel: '표정', title: '졸림' }] };
  ctx.refresh();
  assert.equal(poseBtn.textContent, '자세·구도2');
  assert.equal(poseBtn.children[1].classList.contains('gs-tb-count'), true);
  assert.equal(poseBtn.classList.contains('is-on'), true);
  assert.equal(poseBtn.attrs['data-hover-help-title'], '자세 · 구도 · 시선 · 표정 카드 (2장 선택)');
  assert.match(poseBtn.attrs['data-hover-help'], /고른 카드\n• 자세: 다리 꼬기\n• 표정: 졸림\n프롬프트에 없으면 \[생성\] 때 다시 넣습니다/);
});

test('the toolbar refreshes on the selection event for its own prompt box', () => {
  const src = read('prompt-toolbar.js');
  assert.match(src, /window\.addEventListener\(window\.GemmaPoseBrowser\?\.SELECTION_EVENT \|\| 'gs-pose-selection-changed', event => \{\s*if \(!event\?\.detail\?\.fieldId \|\| event\.detail\.fieldId === textarea\.id\) refreshPoseBtn\(\);/);
  const html = read('index.html');
  assert.ok(html.indexOf('src="pose-browser.js"') < html.indexOf('src="prompt-toolbar.js"'), 'pose-browser.js loads first');
});

test('inside the browser: tabs name the pick, chips jump to the card or drop it, titles are saved', () => {
  const src = read('pose-browser.js');
  const tabs = sliceBetween(src, 'function renderTabs()', 'function renderAll()');
  assert.match(tabs, /has-selection/);
  assert.match(tabs, /`\$\{chosen\[0\]\} 외 \$\{chosen\.length - 1\}`/);
  const summary = sliceBetween(src, 'function renderSelectedSummary()', 'function renderTabs()');
  assert.match(summary, /open\.addEventListener\('click', \(\) => revealCard\(card\)\)/);
  assert.match(summary, /const wasLive = insertedIsLive\(\);\s*toggleCard\(card\);\s*if \(wasLive\) applySelection\(\{ quiet: true \}\);/);
  assert.match(summary, /'프롬프트에 넣음' : '\[생성\] 때 들어감'/);
  const reveal = sliceBetween(src, 'function revealCard(card)', 'function renderSelectedSummary()');
  for (const bit of ["st.query = ''", "st.group = ''", 'st.category = card.category', 'scrollIntoView']) assert.ok(reveal.includes(bit), bit);
  assert.match(src, /titles\[slot\] = card\.title;/);
  const css = read('styles.css');
  for (const sel of ['.gs-pose-chip {', '.gs-pose-tab.has-selection', '.gs-pose-tab-pick', '.gs-tb-btn.is-on', '.gs-tb-count']) assert.ok(css.includes(sel), sel);
});

test('a chosen custom card is put back at generation from the copy saved with the selection', () => withStorage(() => {
  const mine = { custom: true, id: 'custom_1700', title: '한 손 턱 괴기', category: 'pose', group: '사용자 카드', tags: 'chin rest, hand on own cheek', natural: 'resting the chin on one hand' };
  PoseBrowser.saveFieldState('creatorAnimaPrompt', { slots: { pose_hand: 'custom_1700', expression: 'expr_smile' }, custom: { pose_hand: mine }, inserted: '' });
  const anima = PoseBrowser.selectionForField('creatorAnimaPrompt', { catalog: PoseCatalog });
  assert.equal(anima.dialect, 'tag');
  assert.ok(anima.fragments.includes('chin rest') && anima.fragments.includes('hand on own cheek'), anima.fragments.join(', '));
  assert.ok(anima.fragments.includes(PoseCatalog.parseTagList(card('expr_smile').tags)[0]));

  PoseBrowser.saveFieldState('creatorMossPrompt', { slots: { pose_hand: 'custom_1700' }, custom: { pose_hand: mine }, inserted: '' });
  assert.deepEqual(PoseBrowser.selectionForField('creatorMossPrompt', { catalog: PoseCatalog }).fragments, ['resting the chin on one hand']);
  assert.equal(PoseBrowser.summaryForField('creatorMossPrompt', { catalog: PoseCatalog }).items[0].title, '한 손 턱 괴기');

  // A copy for another card in that slot is not used.
  PoseBrowser.saveFieldState('creatorQwenPrompt', { slots: { pose_hand: 'custom_other' }, custom: { pose_hand: mine }, inserted: '' });
  assert.deepEqual(PoseBrowser.selectionForField('creatorQwenPrompt', { catalog: PoseCatalog }).fragments, []);
}));

test('the browser saves a copy of each chosen custom card, also for a selection made before copies existed', () => {
  const src = read('pose-browser.js');
  assert.match(src, /if \(card\.custom\) custom\[slot\] = customCopy\(card\);/);
  assert.match(src, /saveFieldState\(modal\._targetField\.id, \{ \.\.\.st\.field, titles, custom, dialect: dialect\(\) \}\)/);
  assert.match(src, /const missingCopy = [^\n]*card\.custom && !\(st\.field\.custom && st\.field\.custom\[slot\]\)\);\s*if \(missingCopy\) persistField\(\);/);
});
