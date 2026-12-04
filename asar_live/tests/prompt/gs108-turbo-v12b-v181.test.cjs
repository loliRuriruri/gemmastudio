'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const ModelPresets = require(path.join(srcDir, 'model-presets.js'));
const PromptExtractor = require(path.join(srcDir, 'prompt-extractor.js'));
const AnimaCompiler = require(path.join(srcDir, 'anima-compiler.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const CreatorEstimates = require(path.join(srcDir, 'creator-estimates.js'));

function readSrc(name) {
  return fs.readFileSync(path.join(srcDir, name), 'utf8');
}

function sliceFunction(source, name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const code = source.slice(match.index);
  const end = /^\}/m.exec(code);
  assert.ok(end, `Unclosed function ${name}`);
  return code.slice(0, end.index + 1);
}

test('v1.2b Catalog & Download Registry: anima-turbo-v1.2b.safetensors registered independently with exact LFS SHA256', () => {
  const mainSrc = readSrc('main.js');
  assert.match(mainSrc, /anima-turbo-v1\.2b\.safetensors/);
  assert.match(mainSrc, /15e47432107d9786008f9f0e0825b84db65f5b1a83f9cb6bdae08bd612abc25e/);

  const ctx = vm.createContext({
    path,
    fs: {
      readdirSync: () => [
        { name: 'anima-base-v1.0.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-aesthetic-v1.1.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-turbo-v1.2.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-turbo-v1.2b.safetensors', isDirectory: () => false, isFile: () => true }
      ]
    },
    creatorComfyRoot: '/virtual/comfy',
    CREATOR_ANIMA_NUDE_MODEL: 'nude.safetensors'
  });
  const start = mainSrc.indexOf('const CREATOR_ANIMA_REMOVED');
  const end = mainSrc.indexOf('const CREATOR_TAB_DEFAULT_MODELS');
  vm.runInContext(
    mainSrc.slice(start, end) + '\nconst CREATOR_TAB_DEFAULT_MODELS = { anima: CREATOR_ANIMA_CATALOG.map(i => i.file) };',
    ctx
  );
  vm.runInContext(
    ['creatorDiffusionModelNames', 'creatorModelChoices', 'resolveCreatorModel'].map(n => sliceFunction(mainSrc, n)).join('\n\n'),
    ctx,
    { filename: 'main.js' }
  );

  const choices = ctx.creatorModelChoices('anima');
  const names = Array.from(choices.models, item => item.name);
  assert.deepEqual(names, [
    'anima-base-v1.0.safetensors',
    'anima-aesthetic-v1.1.safetensors',
    'anima-turbo-v1.2.safetensors',
    'anima-turbo-v1.2b.safetensors'
  ]);
  assert.equal(ctx.resolveCreatorModel('anima', 'anima-turbo-v1.2b.safetensors'), 'anima-turbo-v1.2b.safetensors');
  assert.equal(ctx.resolveCreatorModel('anima', 'anima-turbo-v1.2.safetensors'), 'anima-turbo-v1.2.safetensors');
});

test('v1.2b Independent Presets & Override Isolation: exact checkpoint match beats turbo substring across all 7 modes', () => {
  // Resolve exact model keys cleanly
  const k12 = ModelPresets.resolveModelKey('anima', 'anima-turbo-v1.2.safetensors');
  const k12b = ModelPresets.resolveModelKey('anima', 'anima-turbo-v1.2b.safetensors');
  assert.equal(k12.modelKey, 'anima:turbo');
  assert.equal(k12b.modelKey, 'anima:turbo_b');
  assert.equal(k12b.isUnknownCustom, false);

  // All 7 independent modes exist on anima:turbo_b
  for (const ctxMode of [
    { mode: 'text' },
    { mode: 'image' },
    { mode: 'random' },
    { mode: 'text', useSnapRef: true, snapRefMode: 'cs' },
    { mode: 'text', useSnapRef: true, snapRefMode: 'char' },
    { mode: 'text', useSnapRef: true, snapRefMode: 'style' },
    { mode: 'text', useSnapRef: true, snapRefMode: 'mix' }
  ]) {
    const t = ModelPresets.resolveTarget({
      kind: 'anima',
      modelName: 'anima-turbo-v1.2b.safetensors',
      ...ctxMode
    });
    assert.equal(t.modelKey, 'anima:turbo_b');
    assert.equal(t.defaults.steps, 8);
    assert.equal(t.defaults.cfg, 1);
    assert.equal(t.defaults.sampler, 'euler');
    assert.equal(t.defaults.scheduler, 'simple');
    assert.equal(t.defaults.shift, 3);
    assert.ok(t.constraints.sampler.options.some(opt => opt.value === 'euler_ancestral'));
    if (ctxMode.mode === 'image') assert.equal(t.defaults.denoise, 0.55);
    if (ctxMode.useSnapRef && ctxMode.snapRefMode !== 'mix') {
      assert.equal(t.defaults.snapRefStrength, 0);
      assert.equal(t.defaults.snapRefFidelity, 1);
      assert.equal(t.provenanceTier, 'experimental');
    }
    if (ctxMode.snapRefMode === 'mix') {
      assert.equal(t.defaults.snapRefMixStrength, 1);
      assert.equal(t.defaults.snapRefFidelity, 1);
      assert.equal(t.provenanceTier, 'experimental');
    }
  }

  // Saving custom steps/sampler for anima:turbo_b does NOT touch anima:turbo, and vice versa
  let store = {};
  let res = ModelPresets.saveUserOverride(store, { kind: 'anima', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text' }, { steps: 10, sampler: 'euler' });
  assert.equal(res.ok, true);
  store = res.store;
  res = ModelPresets.saveUserOverride(store, { kind: 'anima', modelName: 'anima-turbo-v1.2b.safetensors', mode: 'text' }, { steps: 12, sampler: 'euler_ancestral' });
  assert.equal(res.ok, true);
  store = res.store;
  res = ModelPresets.saveUserOverride(store, { kind: 'anima', modelName: 'anima-turbo-v1.2b.safetensors', mode: 'random' }, { steps: 6 });
  assert.equal(res.ok, true);
  store = res.store;

  const rec12 = ModelPresets.getEffectiveRecommendation({ kind: 'anima', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text' }, store, 'full');
  const rec12bText = ModelPresets.getEffectiveRecommendation({ kind: 'anima', modelName: 'anima-turbo-v1.2b.safetensors', mode: 'text' }, store, 'full');
  const rec12bRandom = ModelPresets.getEffectiveRecommendation({ kind: 'anima', modelName: 'anima-turbo-v1.2b.safetensors', mode: 'random' }, store, 'full');

  assert.equal(rec12.steps, 10);
  assert.equal(rec12.values.sampler, 'euler');
  assert.equal(rec12bText.steps, 12);
  assert.equal(rec12bText.values.sampler, 'euler_ancestral');
  assert.equal(rec12bRandom.steps, 6);

  // Applying v1.2b recommendation values keeps anima-turbo-v1.2b.safetensors selected (never falls back to v1.2)
  const rendererSrc = readSrc('renderer.js');
  const htmlSrc = readSrc('index.html');
  assert.match(htmlSrc, /data-anima-preset="turbo_b"/);
  assert.match(rendererSrc, /target\.baseModelKey === 'anima:turbo_b'.*anima-turbo-v1\.2b\.safetensors/);
});

test('v1.2b Prompt Policy, Conversion Keys, Compiler & Workload Isolation', () => {
  const p12 = PromptExtractor.animaProfile('anima-turbo-v1.2.safetensors');
  const p12b = PromptExtractor.animaProfile('anima-turbo-v1.2b.safetensors');
  assert.equal(p12.id, 'turbo');
  assert.equal(p12b.id, 'turbo_b');
  assert.equal(p12b.dropScore, true);
  assert.equal(p12b.dropQuality, true);

  assert.match(PromptExtractor.animaInstruction('turbo_b'), /Anima Turbo v1\.2b/);
  assert.match(PromptExtractor.animaInstruction('turbo_b'), /neutral style/);

  // Auto quality boosters stripped in AnimaCompiler for turbo_b while user manual tags & style terms survive
  const compiled = AnimaCompiler.compileAnimaParts([
    { kind: 'tag', origin: 'profile', text: 'masterpiece' },
    { kind: 'tag', origin: 'llm', text: 'score_7' },
    { kind: 'tag', origin: 'llm', text: 'high quality' },
    { kind: 'tag', origin: 'llm', text: 'very aesthetic' },
    { kind: 'tag', origin: 'user', text: 'watercolor' },
    { kind: 'tag', origin: 'user', text: 'masterpiece' },
    { kind: 'tag', origin: 'llm', text: '1girl' },
    { kind: 'tag', origin: 'llm', text: 'standing' }
  ], { profile: 'turbo_b' });
  assert.equal(compiled.text.includes('score_7'), false);
  assert.equal(compiled.text.includes('high quality'), false);
  assert.equal(compiled.text.includes('very aesthetic'), false);
  assert.equal(compiled.text.includes('watercolor'), true);
  assert.equal(compiled.text.includes('masterpiece'), true);

  // Switching v1.2 <-> v1.2b marks PromptContract config stale & generates distinct conversion key
  const cfg12 = PromptContract.normalizeConversionConfig({
    kind: 'anima', mode: 'text', modelProfile: 'turbo', modelName: 'anima-turbo-v1.2.safetensors', safety: 'sfw', fidelity: 'balanced'
  });
  const cfg12b = PromptContract.normalizeConversionConfig({
    kind: 'anima', mode: 'text', modelProfile: 'turbo_b', modelName: 'anima-turbo-v1.2b.safetensors', safety: 'sfw', fidelity: 'balanced'
  });
  assert.equal(PromptContract.diffConversionConfigs(cfg12, cfg12b).stale, true);
  assert.notEqual(PromptContract.makeConversionKey(cfg12), PromptContract.makeConversionKey(cfg12b));

  // CreatorEstimates separates workload telemetry keys between v1.2 and v1.2b, even when FineV4 model is passed
  const w12 = CreatorEstimates.workload({ kind: 'anima', model: 'krea2_turbo_int8_convrot.safetensors', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text', steps: 8 });
  const w12b = CreatorEstimates.workload({ kind: 'anima', model: 'krea2_turbo_int8_convrot.safetensors', modelName: 'anima-turbo-v1.2b.safetensors', mode: 'text', steps: 8 });
  assert.match(w12.key, /:turbo$/);
  assert.match(w12b.key, /:turbo_b$/);
  assert.notEqual(w12.key, w12b.key);
  assert.equal(PromptExtractor.animaProfile('anima:turbo_b').id, 'turbo_b');
  assert.equal(ModelPresets.resolveModelKey('anima', 'anima:turbo_b').modelKey, 'anima:turbo_b');
});
