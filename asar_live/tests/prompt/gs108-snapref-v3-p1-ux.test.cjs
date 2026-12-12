'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const srcDir = path.join(__dirname, '..', '..', 'src');
const SnapRefSets = require(path.join(srcDir, 'snapref-sets.js'));
const SnapRefCompare = require(path.join(srcDir, 'snapref-compare.js'));

const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
const preloadSrc = fs.readFileSync(path.join(srcDir, 'preload.js'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

function sliceFunction(source, name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const rest = source.slice(match.index);
  const end = /^\}/m.exec(rest);
  assert.ok(end, `Unclosed function ${name}`);
  return rest.slice(0, end.index + 1);
}

test('SR17 SnapRefSets: serializes, parses, and validates missing files, hash drift, and version errors', () => {
  const saved = SnapRefSets.serializeSet('카페 의상 조합', {
    mode: 'mix',
    twoCharacters: false,
    fidelity: 0.85,
    countTag: '',
    references: [
      { id: 'r1', path: 'C:\\refs\\char.png', role: 'char', strength: 1.0, sha256: 'a'.repeat(64) },
      { id: 'r2', path: 'C:\\refs\\style.png', role: 'style', strength: 0.6, sha256: 'b'.repeat(64) }
    ]
  }, { id: 'set-1', savedAt: 1000 });
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.mode, 'mix');
  assert.equal(saved.references.length, 2);

  const parsed = SnapRefSets.parseSets(JSON.stringify([
    saved,
    { schemaVersion: 99, id: 'bad', name: 'old', mode: 'cs', references: [{ path: 'x.png', role: 'cs', strength: 1 }] }
  ]));
  assert.equal(parsed.sets.length, 1);
  assert.equal(parsed.invalidCount, 1);

  const cleanCheck = SnapRefSets.validateRestoredSet(parsed.sets[0], {
    'C:\\refs\\char.png': { exists: true, sha256: 'a'.repeat(64) },
    'C:\\refs\\style.png': { exists: true, sha256: 'b'.repeat(64) }
  });
  assert.equal(cleanCheck.ok, true);
  assert.equal(cleanCheck.validReferences.length, 2);
  assert.deepEqual(cleanCheck.warnings, []);

  const driftCheck = SnapRefSets.validateRestoredSet(parsed.sets[0], {
    'C:\\refs\\char.png': { exists: false },
    'C:\\refs\\style.png': { exists: true, sha256: 'c'.repeat(64) }
  });
  assert.equal(driftCheck.ok, false);
  assert.deepEqual(driftCheck.missingPaths, ['C:\\refs\\char.png']);
  assert.deepEqual(driftCheck.changedHashPaths, ['C:\\refs\\style.png']);
  assert.equal(driftCheck.validReferences.length, 1);
  assert.equal(driftCheck.validReferences[0].sha256, 'c'.repeat(64));
  assert.equal(driftCheck.warnings.length, 2);

  assert.throws(() => SnapRefSets.validateRestoredSet({ schemaVersion: 2, mode: 'cs', references: [] }, {}), /버전/);
  assert.throws(() => SnapRefSets.serializeSet('', { mode: 'cs', references: [{ path: 'a.png', role: 'cs', strength: 1 }] }), /이름/);
});

test('SR19 & HF08 SnapRefCompare: enforces 2..4 bounds, preserves seed 0, freezes settings-only, and plans live compare without mutating form', () => {
  const baseOptions = {
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-base-v1.0.safetensors',
    prompt: '1girl, full body, sitting, cafe, holding cup, smile',
    promptSource: '카페에서 컵을 들고 앉아 웃는 소녀',
    negativePrompt: 'worst quality, blurry',
    seed: 442743729,
    randomSeed: false,
    snapRefMode: 'cs',
    snapRefTwoCharacters: false,
    snapRefFidelity: 1.0,
    snapRefReferences: [
      { id: '1', path: 'char.png', role: 'cs', strength: 1.0 },
      { id: '2', path: 'mech.png', role: 'cs', strength: 1.0 }
    ]
  };
  const snapshotBefore = JSON.stringify(baseOptions);

  assert.throws(() => SnapRefCompare.buildComparePlan(baseOptions, [{ label: 'only one' }]), /2~4/);
  assert.throws(() => SnapRefCompare.buildComparePlan(baseOptions, [{}, {}, {}, {}, {}]), /2~4/);

  const hf08Plan = SnapRefCompare.buildComparePlan(baseOptions, [
    { label: 'HF08 기준', snapRefMode: 'cs', snapRefTwoCharacters: false, snapRefFidelity: 1.0, strengths: [1.0, 1.0] },
    { label: 'HF08 혼합', snapRefMode: 'cs', snapRefTwoCharacters: false, snapRefFidelity: 1.0, strengths: [1.0, 0.4] }
  ], { compareMode: 'settings-only' });

  assert.equal(JSON.stringify(baseOptions), snapshotBefore);
  assert.equal(hf08Plan.count, 2);
  assert.equal(hf08Plan.seed, 442743729);
  assert.equal(hf08Plan.jobs[0].skipPromptConversion, true);
  assert.equal(hf08Plan.jobs[1].skipPromptConversion, true);
  assert.equal(hf08Plan.jobs[0].options.prompt, baseOptions.prompt);
  assert.equal(hf08Plan.jobs[1].options.prompt, baseOptions.prompt);
  assert.equal(hf08Plan.jobs[0].options.snapRefReferences[1].strength, 1.0);
  assert.equal(hf08Plan.jobs[1].options.snapRefReferences[1].strength, 0.4);

  // Live compare passes original source for per-variant conversion and preserves seed 0
  const seedZeroPlan = SnapRefCompare.buildComparePlan({ ...baseOptions, seed: 0 }, [
    { label: 'C&S', snapRefMode: 'cs' },
    { label: 'Char', snapRefMode: 'char' },
    { label: 'Style', snapRefMode: 'style' }
  ], { compareMode: 'live' });
  assert.equal(seedZeroPlan.seed, 0);
  assert.equal(seedZeroPlan.count, 3);
  assert.equal(seedZeroPlan.jobs[0].skipPromptConversion, false);
  assert.equal(seedZeroPlan.jobs[0].options.prompt, baseOptions.promptSource);
  assert.equal(seedZeroPlan.jobs[2].options.snapRefReferences[0].role, 'style');
  assert.equal(seedZeroPlan.jobs[2].options.snapRefTwoCharacters, false);
});

test('HF01 Clipboard Paste Helper: saves PNG deterministically inside creatorInputRoot/GemmaStudio/pasted', async t => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gemma-paste-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const ctx = vm.createContext({ Buffer, path, fs, crypto });
  vm.runInContext(sliceFunction(mainSrc, 'savePastedCreatorImageBuffer'), ctx, { filename: 'main.js' });

  const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const savedPath = await ctx.savePastedCreatorImageBuffer(pngBytes, tmpRoot);
  assert.ok(savedPath.startsWith(path.join(tmpRoot, 'GemmaStudio', 'pasted') + path.sep));
  assert.equal(fs.existsSync(savedPath), true);
  assert.deepEqual(fs.readFileSync(savedPath), pngBytes);
  const again = await ctx.savePastedCreatorImageBuffer(pngBytes, tmpRoot);
  assert.equal(again, savedPath);

  assert.match(preloadSrc, /pasteCreatorImage:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('creator:paste-image'\)/);
});

test('SR18 & HF01-05 UI UX: markup, blend ratio, mode guides, gallery still re-reference, video exclusion, and seed 0 restore', async () => {
  for (const needle of [
    'src="snapref-sets.js"',
    'src="snapref-compare.js"',
    'id="creatorAnimaSnapRefMixPaste"',
    'id="creatorAnimaSnapRefBlendBar"',
    'id="creatorAnimaSnapRefBlendRatio"',
    'id="creatorAnimaSnapRefSetsBar"',
    'id="creatorAnimaSnapRefFidelityRange"',
    'id="creatorAnimaSnapRefCompareBox"',
    'id="creatorAnimaSnapRefAdvanced"',
    'id="creatorAnimaApplyUsedSeed"',
    'data-creator-result-action="snapref-char"',
    'data-creator-result-action="snapref-style"',
    'data-creator-result-action="snapref-add"',
    'data-creator-result-action="snapref-seed"'
  ]) {
    assert.ok(htmlSrc.includes(needle), `Missing HTML element/attr: ${needle}`);
  }

  // Test blend ratio, mode guide, and gallery re-reference + seed 0 restore in VM
  const elements = new Map([
    ['creatorAnimaSnapRefMode', { value: 'cs' }],
    ['creatorAnimaSnapRefLegacy', { checked: false }],
    ['creatorAnimaSnapRefTwoCharacters', { checked: false }],
    ['creatorAnimaUseSnapRef', { checked: false }],
    ['creatorAnimaSnapRefCount', { value: '' }],
    ['creatorAnimaSnapRefFidelity', { value: '1' }],
    ['creatorAnimaPrompt', { value: 'sitting in cafe' }],
    ['creatorAnimaSeed', { value: '123' }],
    ['creatorAnimaRandomSeed', { checked: true }],
    ['creatorAnimaSnapRefMixCount', { textContent: '' }],
    ['creatorAnimaSnapRefMixGuide', { textContent: '' }],
    ['creatorAnimaSnapRefWarning', { textContent: '', hidden: true }],
    ['creatorAnimaSnapRefMixClear', { disabled: false }],
    ['creatorAnimaSnapRefMixAdd', { disabled: false }],
    ['creatorAnimaSnapRefBlendBar', { hidden: true }],
    ['creatorAnimaSnapRefBlendRatio', { value: '0.5' }],
    ['creatorAnimaSnapRefBlendLabel', { textContent: '' }]
  ]);
  const toasts = [];
  let added = [];
  const state = {
    creatorTab: 'real',
    creatorAnimaSnapRefReferences: [
      { id: '1', path: 'char1.png', role: 'cs', strength: 1 },
      { id: '2', path: 'char2.png', role: 'cs', strength: 1 }
    ],
    creatorAnimaSnapRefMixMeta: {}
  };
  const ctx = vm.createContext({
    Math, Number, String, Array, Boolean, Object, Set, Date,
    state,
    document: { getElementById: id => elements.get(id) || null },
    creatorInputValue: id => elements.get(id)?.value || '',
    creatorChecked: id => Boolean(elements.get(id)?.checked),
    showToast: msg => toasts.push(msg),
    setCreatorTab: tab => { state.creatorTab = tab; },
    addAnimaSnapRefMixImages: paths => { added.push(...paths); },
    refreshAnimaSnapRefMixMeta: () => {},
    renderCreatorFeatureTests: () => {},
    saveCreatorForm: () => {},
    syncPromptConversionStatus: () => {},
    window: {
      gemma: {
        readCreatorImageMetadata: async p => p.endsWith('zero.png')
          ? { ok: true, generation: { seed: 0 } }
          : { ok: true, generation: { seed: 442743729 } }
      }
    }
  });
  vm.runInContext([
    'let creatorConversionEpoch = 0;',
    sliceFunction(rendererSrc, 'creatorAnimaSnapRefV3Form'),
    sliceFunction(rendererSrc, 'animaSnapRefDuoPromptConflict'),
    sliceFunction(rendererSrc, 'isSameSnapRefSlot'),
    sliceFunction(rendererSrc, 'hasDuplicateSnapRefSlot'),
    sliceFunction(rendererSrc, 'applySnapRefBlendWeights'),
    sliceFunction(rendererSrc, 'renderAnimaSnapRefCardStatus'),
    sliceFunction(rendererSrc, 'handleCreatorResultSnapRefAction')
  ].join('\n\n'), ctx, { filename: 'renderer.js' });

  // Mode guide & blend bar visibility
  ctx.renderAnimaSnapRefCardStatus();
  assert.equal(elements.get('creatorAnimaSnapRefBlendBar').hidden, false);
  assert.match(elements.get('creatorAnimaSnapRefMixGuide').textContent, /캐릭터와 화풍/);

  assert.equal(ctx.applySnapRefBlendWeights(0.7), true);
  assert.equal(state.creatorAnimaSnapRefReferences[0].strength, 0.7);
  assert.equal(state.creatorAnimaSnapRefReferences[1].strength, 0.3);

  assert.equal(ctx.applySnapRefBlendWeights([1, 0.4]), true);
  assert.equal(state.creatorAnimaSnapRefReferences[1].strength, 0.4);

  // Style mode hides blend bar and switches guide
  elements.get('creatorAnimaSnapRefMode').value = 'style';
  ctx.renderAnimaSnapRefCardStatus();
  assert.equal(elements.get('creatorAnimaSnapRefBlendBar').hidden, true);
  assert.match(elements.get('creatorAnimaSnapRefMixGuide').textContent, /화풍만/);

  // Video rejected in gallery re-reference
  await ctx.handleCreatorResultSnapRefAction('snapref-char', { path: 'clip.mp4', isVideo: true, kind: 'video' });
  assert.match(toasts.at(-1), /정지 이미지/);

  // Still re-reference as style & seed 0 restore
  await ctx.handleCreatorResultSnapRefAction('snapref-style', { path: 'C:\\out\\still.png', kind: 'anima' });
  assert.equal(state.creatorTab, 'anima');
  assert.equal(elements.get('creatorAnimaUseSnapRef').checked, true);
  assert.equal(elements.get('creatorAnimaSnapRefMode').value, 'style');
  assert.equal(state.creatorAnimaSnapRefReferences[0].role, 'style');

  await ctx.handleCreatorResultSnapRefAction('snapref-seed', { path: 'C:\\out\\zero.png', kind: 'anima' });
  assert.equal(elements.get('creatorAnimaSeed').value, '0');
  assert.equal(elements.get('creatorAnimaRandomSeed').checked, false);

  // Used seed parser preserves seed 0
  const seedBlock = rendererSrc.slice(rendererSrc.indexOf('function parseUsedSeedText('), rendererSrc.indexOf('function bindSeedFix('));
  const seedCtx = vm.createContext({ Number, String });
  vm.runInContext(seedBlock, seedCtx, { filename: 'renderer.js' });
  assert.equal(seedCtx.parseUsedSeedText('사용 시드: 0'), 0);
  assert.equal(seedCtx.parseUsedSeedText('사용 시드: 442743729'), 442743729);
  assert.equal(seedCtx.parseUsedSeedText('사용 시드: —'), null);

  // Adding 2 images in cs mode assigns 'cs' to both, and mix-originated roles still blend in cs mode
  state.creatorAnimaSnapRefReferences = [];
  elements.get('creatorAnimaSnapRefMode').value = 'cs';
  elements.get('creatorAnimaSnapRefTwoCharacters').checked = false;
  vm.runInContext(sliceFunction(rendererSrc, 'addAnimaSnapRefMixImages'), ctx, { filename: 'renderer.js' });
  ctx.addAnimaSnapRefMixImages(['C:\\refs\\a.png', 'C:\\refs\\b.png']);
  assert.deepEqual(state.creatorAnimaSnapRefReferences.map(r => r.role), ['cs', 'cs']);
  assert.equal(ctx.applySnapRefBlendWeights([1, 0.4]), true);
  assert.deepEqual(state.creatorAnimaSnapRefReferences.map(r => r.strength), [1, 0.4]);

  // Even if slots originated with mix role ['char', 'style'], switching to cs still blends them
  state.creatorAnimaSnapRefReferences[1].role = 'style';
  assert.equal(ctx.applySnapRefBlendWeights(0.7), true);
  assert.deepEqual(state.creatorAnimaSnapRefReferences.map(r => r.strength), [0.7, 0.3]);
});

test('main.js has zero duplicate ipcMain.handle channels and one creator:paste-image handler', () => {
  const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
  const handleCounts = new Map();
  for (const m of mainSrc.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
    handleCounts.set(m[1], (handleCounts.get(m[1]) || 0) + 1);
  }
  const duplicates = [...handleCounts.entries()].filter(([, count]) => count > 1);
  assert.deepEqual(duplicates, []);
  assert.equal(handleCounts.get('creator:paste-image'), 1);
  const helperMatches = mainSrc.match(/async function savePastedCreatorImageBuffer\(/g) || [];
  assert.equal(helperMatches.length, 1);
});
