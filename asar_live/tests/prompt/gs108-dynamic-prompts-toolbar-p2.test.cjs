'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

const DynamicPrompts = require(path.join(SRC, 'dynamic-prompts.js'));
const BooruAutoComplete = require(path.join(SRC, 'booru-autocomplete.js'));
const PromptToolbar = require(path.join(SRC, 'prompt-toolbar.js'));

function sliceTopLevelFunction(source, fnSignature) {
  const start = source.indexOf(fnSignature);
  assert.ok(start >= 0, `Missing function signature: ${fnSignature}`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (!inDouble && !inTemplate && ch === "'" && !inSingle) { inSingle = true; continue; }
    if (inSingle && ch === "'") { inSingle = false; continue; }
    if (!inSingle && !inTemplate && ch === '"' && !inDouble) { inDouble = true; continue; }
    if (inDouble && ch === '"') { inDouble = false; continue; }
    if (!inSingle && !inDouble && ch === '`') { inTemplate = !inTemplate; continue; }
    if (inSingle || inDouble || inTemplate) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function: ${fnSignature}`);
}

test('hasDynamicSyntax detects choices and wildcards while ignoring Ming JSON and plain prose', () => {
  assert.equal(DynamicPrompts.hasDynamicSyntax('{red|blue} dress'), true);
  assert.equal(DynamicPrompts.hasDynamicSyntax('{2$$smile|blush|wink}'), true);
  assert.equal(DynamicPrompts.hasDynamicSyntax('{3::tea|1::coffee}'), true);
  assert.equal(DynamicPrompts.hasDynamicSyntax('1girl, __pose__, __lighting__'), true);
  assert.equal(DynamicPrompts.hasDynamicSyntax('{warm {sun|sunset}}'), true);

  assert.equal(DynamicPrompts.hasDynamicSyntax('1girl, standing on beach'), false);
  assert.equal(DynamicPrompts.hasDynamicSyntax('escaped \\{a|b\\} braces'), false);
  assert.equal(DynamicPrompts.hasDynamicSyntax('single {token} only'), false);
  assert.equal(
    DynamicPrompts.hasDynamicSyntax(JSON.stringify({
      canvas_settings: { width: 1024, height: 1024 },
      nodes: [{ title: '{not|dynamic}' }]
    })),
    false
  );
});

test('expandDynamicPrompt supports seeded determinism, multi-select without replacement, custom separator, weights, nesting, and escapes', () => {
  // Deterministic with fixed seed
  const a1 = DynamicPrompts.expandDynamicPrompt('{red|blue|green} {dress|skirt}, __pose__', {
    seed: 12345,
    resolveWildcard: name => (name === 'pose' ? ['standing', 'sitting'] : null)
  });
  const a2 = DynamicPrompts.expandDynamicPrompt('{red|blue|green} {dress|skirt}, __pose__', {
    seed: 12345,
    resolveWildcard: name => (name === 'pose' ? ['standing', 'sitting'] : null)
  });
  assert.equal(a1.text, a2.text);
  assert.equal(a1.changed, true);
  assert.match(a1.text, /^(red|blue|green) (dress|skirt), (standing|sitting)$/);

  // Multi-select without duplicates & custom separator
  const multi = DynamicPrompts.expandDynamicPrompt('{2$$ and $$apple|banana|cherry}', { seed: 42 });
  const parts = multi.text.split(' and ');
  assert.equal(parts.length, 2);
  assert.notEqual(parts[0], parts[1]);

  // Range multi-select {1-2$$...}
  for (let s = 1; s <= 10; s += 1) {
    const r = DynamicPrompts.expandDynamicPrompt('{1-2$$a|b|c}', { seed: s });
    const items = r.text.split(', ').filter(Boolean);
    assert.ok(items.length >= 1 && items.length <= 2);
    assert.equal(new Set(items).size, items.length);
  }

  // Weights: weight 0 never picked when positive weight exists
  const weighted = DynamicPrompts.expandDynamicPrompt('{5::gold|0::silver|0::bronze}', { seed: 9 });
  assert.equal(weighted.text, 'gold');

  // Nested choice braces
  const nested = DynamicPrompts.expandDynamicPrompt('{warm {sunlight|sunset}|cool moonlight}', { seed: 7 });
  assert.ok(['warm sunlight', 'warm sunset', 'cool moonlight'].includes(nested.text));

  // Escaped literal braces stay intact
  const escaped = DynamicPrompts.expandDynamicPrompt('\\{literal\\}, {a|b}', { seed: 2 });
  assert.ok(escaped.text.startsWith('{literal}, '));

  // Empty branch cleans stray duplicate commas
  const emptyBranch = DynamicPrompts.expandDynamicPrompt('1girl, {0::hat|10::}, smile', { seed: 1 });
  assert.equal(emptyBranch.text, '1girl, smile');
});

test('expandDynamicPrompt expands nested wildcards, strips # comments, handles missing files & cycles safely', () => {
  const db = {
    scene: ['# comment line', '', 'beach, __lighting__', 'forest'],
    lighting: ['sunlight', '{golden hour|moonlight}'],
    loop: ['__loop__']
  };

  const res = DynamicPrompts.expandDynamicPrompt('1girl, __scene__', {
    seed: 11,
    resolveWildcard: name => db[name] || null
  });
  assert.equal(res.changed, true);
  assert.ok(!res.text.includes('__scene__'));
  assert.ok(!res.text.includes('__lighting__'));
  assert.ok(!res.text.includes('#'));

  const missing = DynamicPrompts.expandDynamicPrompt('1girl, __missing_wc__', {
    seed: 1,
    resolveWildcard: () => null
  });
  assert.equal(missing.text, '1girl, __missing_wc__');
  assert.equal(missing.warnings.length, 1);

  const cycle = DynamicPrompts.expandDynamicPrompt('__loop__', {
    seed: 1,
    maxDepth: 3,
    resolveWildcard: name => db[name] || null
  });
  assert.ok(cycle.warnings.length >= 1);
});

test('main.js wildcard path guard prevents traversal and starter files seed safely', () => {
  const mainSrc = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wc-test-'));
  try {
    const wildcardsDir = path.join(tmp, 'wildcards');
    const promptFavoritesPath = path.join(tmp, 'data', 'prompt-favorites.json');
    const blockStart = mainSrc.indexOf('const STARTER_WILDCARDS = ');
    const blockEnd = mainSrc.indexOf("ipcMain.handle('wildcards:list'");
    assert.ok(blockStart >= 0 && blockEnd > blockStart, 'Missing wildcards/favorites block in main.js');
    const code = mainSrc.slice(blockStart, blockEnd);

    const ctx = vm.createContext({
      fs,
      path,
      crypto: require('node:crypto'),
      process,
      wildcardsDir,
      promptFavoritesPath,
      DynamicPrompts
    });
    vm.runInContext(code, ctx);

    const listed = ctx.listWildcardsData();
    assert.equal(listed.ok, true);
    assert.ok(listed.items.length >= 5);

    assert.throws(() => ctx.resolveWildcardPath('../secret'), /올바르지|허용|접근/);
    assert.throws(() => ctx.resolveWildcardPath('C:\\Windows\\win.ini'), /올바르지|허용|접근/);
    assert.throws(() => ctx.resolveWildcardPath('.hidden'), /허용/);

    const savedWc = ctx.saveWildcardData('sub/colors', 'red\nblue\n');
    assert.equal(savedWc.ok, true);
    assert.equal(savedWc.lines, 2);
    const readWc = ctx.readWildcardData('sub/colors');
    assert.match(readWc.content, /red/);

    const expanded = ctx.expandWildcardsData({ text: '1girl, __sub/colors__', seed: 3 });
    assert.equal(expanded.ok, true);
    assert.ok(['1girl, red', '1girl, blue'].includes(expanded.text));

    ctx.deleteWildcardData('sub/colors');
    assert.throws(() => ctx.readWildcardData('sub/colors'));

    // Prompt favorites CRUD
    const f1 = ctx.savePromptFavoriteData({
      name: '해변 젠틸돈나',
      kind: 'anima',
      prompt: '1girl, beach',
      source: '해변',
      negative: 'low quality'
    });
    assert.equal(f1.ok, true);
    assert.equal(f1.items.length, 1);

    const fListed = ctx.listPromptFavoritesData('anima');
    assert.equal(fListed.items.length, 1);
    assert.equal(ctx.listPromptFavoritesData('moss').items.length, 0);

    const fDel = ctx.deletePromptFavoriteData(f1.item.id);
    assert.equal(fDel.items.length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BooruAutoComplete supports __wildcard token extraction and formatting', () => {
  const wcTok = BooruAutoComplete.extractActiveToken('1girl, __po', 11);
  assert.equal(wcTok.wildcardMode, true);
  assert.equal(wcTok.artistMode, false);
  assert.equal(wcTok.query, '__po');

  const wcBare = BooruAutoComplete.extractActiveToken('__', 2);
  assert.equal(wcBare.wildcardMode, true);

  assert.equal(
    BooruAutoComplete.formatInsertion({ isWildcard: true, tag: 'pose' }, { wildcardMode: true, afterText: '' }),
    '__pose__, '
  );
  assert.equal(PromptToolbar.TARGET_FIELDS.length, 6);
  assert.ok(PromptToolbar.TARGET_FIELDS.some(f => f.id === 'creatorMingPrompt' && f.kind === 'ming'));
  assert.equal(PromptToolbar.suggestFavoriteName('1girl, solo, beach\nsunlight'), '1girl');
});

test('Phase 2 scripts, IPC, and renderer hooks are wired cleanly', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const preload = fs.readFileSync(path.join(SRC, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(SRC, 'renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');

  assert.ok(html.indexOf('dynamic-prompts.js') > html.indexOf('booru-autocomplete.js'));
  assert.ok(html.indexOf('prompt-toolbar.js') > html.indexOf('dynamic-prompts.js'));
  assert.ok(html.indexOf('renderer.js') > html.indexOf('prompt-toolbar.js'));

  for (const token of ['wildcards:', 'promptFavorites:', 'wildcards:expand', 'prompt-favorites:save']) {
    assert.ok(preload.includes(token), `preload missing ${token}`);
  }
  for (const ch of ['wildcards:list', 'wildcards:read', 'wildcards:save', 'wildcards:delete', 'wildcards:expand', 'prompt-favorites:list', 'prompt-favorites:save', 'prompt-favorites:delete']) {
    assert.ok(main.includes(`'${ch}'`), `main missing IPC ${ch}`);
  }
  for (const token of ['hasDynamicSyntax', 'window.gemma?.wildcards?.expand', 'GemmaPromptToolbar.init', 'listWildcards']) {
    assert.ok(renderer.includes(token), `renderer missing ${token}`);
  }
  for (const cls of ['.gs-prompt-toolbar', '.gs-fav-popover', '.gs-wc-modal', '.cat-wildcard']) {
    assert.ok(css.includes(cls), `styles.css missing ${cls}`);
  }

  // Half-4K responsive layout & toolbar placement checks
  assert.ok(html.includes('.creator-editor .creator-field:has(> .gs-prompt-toolbar) > .gs-prompt-toolbar'), 'missing top toolbar grid rule');
  assert.match(html, /\.creator-actionbar-controls\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(html, /#creatorPromptInspector\s+\.cpi-head\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(html, /#creatorPromptInspector\s+\.cpi-sync-badge\s*\{[^}]*text-overflow:\s*ellipsis;/);
  assert.ok(renderer.includes('badge.title = badge.textContent;'), 'renderer should set full title tooltip on cpiSyncBadge');
});
