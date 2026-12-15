'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

const PoseCatalog = require(path.join(SRC, 'pose-catalog.js'));
const CameraViewpoint = require(path.join(SRC, 'camera-viewpoint.js'));
const PoseBrowser = require(path.join(SRC, 'pose-browser.js'));

test('PoseCatalog has 4 categories, 45+ cards, SVG diagrams, NSFW filter, and search', () => {
  assert.deepEqual(PoseCatalog.CATEGORIES.map(c => c.id), ['pose', 'composition', 'gaze', 'expression']);
  assert.ok(PoseCatalog.BUILTIN_CARDS.length >= 45, `Expected >=45 builtin cards, got ${PoseCatalog.BUILTIN_CARDS.length}`);

  const sfwPoses = PoseCatalog.filterCards(PoseCatalog.BUILTIN_CARDS, { category: 'pose', includeNsfw: false });
  const allPoses = PoseCatalog.filterCards(PoseCatalog.BUILTIN_CARDS, { category: 'pose', includeNsfw: true });
  assert.ok(allPoses.length > sfwPoses.length, 'includeNsfw should expose additional pose cards');

  const hit = PoseCatalog.filterCards(PoseCatalog.BUILTIN_CARDS, { category: 'pose', query: '짝다리' });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].id, 'pose_contrapposto');

  for (const cat of ['pose', 'composition', 'gaze', 'expression']) {
    const sample = PoseCatalog.BUILTIN_CARDS.find(c => c.category === cat);
    const svg = PoseCatalog.renderCardSvg(sample);
    assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'), `Invalid SVG for category ${cat}`);
  }
});

test('PoseCatalog replaces same-category card tags cleanly and normalizes custom packs', () => {
  const stand = PoseCatalog.BUILTIN_CARDS.find(c => c.id === 'pose_standing');
  const sit = PoseCatalog.BUILTIN_CARDS.find(c => c.id === 'pose_sitting');

  const r1 = PoseCatalog.applyCardTagsToPrompt('masterpiece, 1girl, gentildonna \\(umamusume\\), beach', stand);
  assert.equal(r1.text, 'masterpiece, 1girl, gentildonna \\(umamusume\\), standing, beach');
  assert.equal(PoseBrowser.detectCardApplied(r1.text, stand, PoseCatalog), true);

  // Selecting sitting replaces standing
  const r2 = PoseCatalog.applyCardTagsToPrompt(r1.text, sit, stand);
  assert.equal(r2.text.includes('standing'), false);
  assert.equal(PoseBrowser.detectCardApplied(r2.text, sit, PoseCatalog), true);

  // Removing sitting leaves beach intact
  const r3 = PoseCatalog.removeCardTagsFromPrompt(r2.text, sit);
  assert.equal(r3.removedCount, 1);
  assert.equal(r3.text, 'masterpiece, 1girl, gentildonna \\(umamusume\\), beach');

  const normalized = PoseCatalog.normalizeCustomPack({
    cards: [
      { id: 'c1', category: 'expression', title: '반짝임', tags: 'sparkling eyes, smile' },
      { category: 'bad_cat', title: '', tags: 'ignored' }
    ]
  });
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].custom, true);
  assert.equal(normalized[0].category, 'expression');
});

test('CameraViewpoint maps 3D angles to Danbooru tags and replaces without touching SnapRef/character tags', () => {
  const hi = CameraViewpoint.angleToTags({ azimuth: 0, elevation: 30, distance: 0.7, roll: 0 });
  assert.ok(hi.tags.includes('straight-on'));
  assert.ok(hi.tags.includes('high angle'));
  assert.ok(hi.tags.includes('full body'));

  const backDutch = CameraViewpoint.angleToTags({ azimuth: 165, elevation: -22, distance: 0.15, roll: -18 });
  assert.ok(backDutch.tags.includes('from behind'));
  assert.ok(backDutch.tags.includes('low angle'));
  assert.ok(backDutch.tags.includes('close-up'));
  assert.ok(backDutch.tags.includes('dutch angle'));

  const applied1 = CameraViewpoint.applyCameraTagsToPrompt('masterpiece, 1girl, beach', hi.tagString);
  assert.ok(applied1.text.includes('high angle') && applied1.text.includes('beach'));

  const applied2 = CameraViewpoint.applyCameraTagsToPrompt(applied1.text, backDutch.tagString);
  assert.equal(applied2.text.includes('high angle'), false);
  assert.ok(applied2.text.includes('from behind') && applied2.text.includes('beach'));

  const stripped = CameraViewpoint.stripCameraTagsFromPrompt(applied2.text);
  assert.equal(stripped.text, 'masterpiece, 1girl, beach');
});

test('Phase 3 UI, IPC, toolbar, and hover-help wiring present across files', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const preload = fs.readFileSync(path.join(SRC, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const toolbar = fs.readFileSync(path.join(SRC, 'prompt-toolbar.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(SRC, 'renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');

  assert.ok(html.indexOf('pose-catalog.js') > html.indexOf('dynamic-prompts.js'));
  assert.ok(html.indexOf('camera-viewpoint.js') > html.indexOf('pose-catalog.js'));
  assert.ok(html.indexOf('pose-browser.js') > html.indexOf('camera-viewpoint.js'));
  assert.ok(html.indexOf('prompt-toolbar.js') > html.indexOf('pose-browser.js'));

  const hoverHelpCount = (html.match(/data-hover-help="/g) || []).length;
  assert.ok(hoverHelpCount >= 10, `Expected >=10 rich data-hover-help controls in index.html, got ${hoverHelpCount}`);

  for (const ch of ['pose-cards:list', 'pose-cards:save-custom', 'pose-cards:delete-custom', 'pose-cards:set-image', 'pose-cards:export-pack', 'pose-cards:import-pack']) {
    assert.ok(main.includes(`'${ch}'`), `main.js missing IPC ${ch}`);
  }
  assert.ok(preload.includes('poseCards:'), 'preload.js missing poseCards');
  assert.ok(toolbar.includes('GemmaCameraViewpoint') && toolbar.includes('GemmaPoseBrowser'));
  assert.ok(toolbar.includes('data-hover-help'));
  assert.ok(renderer.includes('[data-hover-help]'));
  for (const cls of ['.gs-pose-modal', '.gs-pose-card', '.gs-cam-modal', '.gs-cam-stage']) {
    assert.ok(css.includes(cls), `styles.css missing ${cls}`);
  }
});

test('Half-4K single-row layout and full cross-model prompting parity across all 5 image models', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');
  const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(SRC, 'renderer.js'), 'utf8');
  const BooruAutoComplete = require(path.join(SRC, 'booru-autocomplete.js'));

  // 1. Single-row tabs & compact actionbar
  assert.match(html, /\.creator-tabs\s*\{[^}]*flex-wrap:\s*nowrap;/);
  assert.match(html, /\.creator-tabs button\s*\{[^}]*flex:\s*1 1 0;/);
  assert.match(css, /\.creator-tabs button\s*\{[^}]*flex:\s*1 1 0;/);

  // 2. All 5 image models wired into BooruAutoComplete
  for (const id of ['creatorAnimaPrompt', 'creatorMossPrompt', 'creatorRealPrompt', 'creatorQwenPrompt', 'creatorMingPrompt', 'fineNegativePrompt']) {
    assert.ok(renderer.includes(`'${id}'`), `BooruAutoComplete missing field ${id}`);
  }

  // 3. Figma JSON suppresses autocomplete cleanly
  assert.equal(BooruAutoComplete.extractActiveToken('{\n  "canvas_settings": {"aspect": "1:1"}', 25), null);
  assert.ok(BooruAutoComplete.extractActiveToken('1girl, standing', 15) !== null);

  // 4. Ming natural mode allows Dynamic Prompts while JSON guard remains
  assert.ok(renderer.includes("options.kind === 'ming' && (options.mingFormat === 'json'"), 'Missing Ming JSON-only Dynamic Prompts guard');

  // 5. Non-Anima LLM conversion preserves pose/camera tags
  const core = fs.readFileSync(path.join(SRC, 'anima-prompt-core.js'), 'utf8');
  assert.ok(core.includes("['real', 'moss', 'qwen', 'ming'].includes(kind)"), 'Missing cross-model pose/camera preservation instruction in anima-prompt-core.js');
  assert.ok(main.includes('AnimaPromptCore.systemPrompt({ kind,'), 'main.js builds the writer system prompt through anima-prompt-core.js');
});
