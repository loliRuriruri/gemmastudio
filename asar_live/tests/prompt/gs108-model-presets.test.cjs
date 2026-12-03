'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');

const ModelPresets = require(path.join(srcDir, 'model-presets.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));
const FineV4 = require(path.join(srcDir, 'finev4-workflow.js'));
const Qwen = require(path.join(srcDir, 'qwen-workflow.js'));

const rendererSource = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

test('Catalog covers all required models, modes, provenance labels, and SnapRef separation', () => {
  const catalogKeys = Object.keys(ModelPresets.MODEL_CATALOG);
  for (const key of [
    'anima:base', 'anima:aesthetic', 'anima:turbo',
    'moss:sft_int8', 'moss:base_int8', 'moss:base_bf16', 'moss:sft_bf16',
    'real:turbo', 'real:raw', 'qwen:default',
    'video:h3', 'video:10eros-beta5-turbo', 'video:h3-singularity', 'video:h3-triprism'
  ]) {
    assert.ok(catalogKeys.includes(key), `Missing catalog key: ${key}`);
  }

  // Anima SnapRef [-3, 3] log default 0 vs MOSS SnapRef [0, 2] linear default 1
  const animaSnap = ModelPresets.resolveTarget({ kind: 'anima', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text', useSnapRef: true, snapRefMode: 'style' });
  assert.equal(animaSnap.modelKey, 'anima:turbo');
  assert.equal(animaSnap.modeKey, 'snapref_style');
  assert.equal(animaSnap.defaults.steps, 8);
  assert.equal(animaSnap.defaults.cfg, 1);
  assert.equal(animaSnap.defaults.shift, 3);
  assert.equal(animaSnap.defaults.snapRefStrength, 0);
  assert.equal(animaSnap.constraints.snapRefStrength.min, -3);
  assert.equal(animaSnap.constraints.snapRefStrength.max, 3);
  assert.equal(animaSnap.provenance, 'experimental');

  const mossSnapBase = ModelPresets.resolveTarget({ kind: 'moss', modelName: 'moss_image_base_int8_convrot.safetensors', mode: 'text', useSnapRef: true });
  assert.equal(mossSnapBase.modelKey, 'moss:base_int8');
  assert.equal(mossSnapBase.modeKey, 'snapref');
  assert.equal(mossSnapBase.provenance, 'official');
  assert.equal(mossSnapBase.defaults.steps, 28);
  assert.equal(mossSnapBase.defaults.cfg, 4);
  assert.equal(mossSnapBase.defaults.snapRefStrength, 1);
  assert.equal(mossSnapBase.constraints.snapRefStrength.min, 0);
  assert.equal(mossSnapBase.constraints.snapRefStrength.max, 2);

  // Anima Nude fixed pipeline
  const animaNude = ModelPresets.resolveTarget({ kind: 'anima', mode: 'nude' });
  assert.equal(animaNude.editableFields.length, 0);
  assert.equal(animaNude.fixedFields.steps, 3);
  assert.equal(animaNude.fixedFields.sampler, 'euler_ancestral');

  // Qwen fixed CFG=1, sampler=euler, denoise=1
  const qwenComposite = ModelPresets.resolveTarget({ kind: 'qwen', mode: 'composite' });
  assert.deepEqual(qwenComposite.editableFields, ['steps', 'scheduler']);
  assert.deepEqual(qwenComposite.fixedFields, { cfg: 1, sampler: 'euler', denoise: 1 });
  assert.equal(qwenComposite.provenance, 'official');
});

test('Video derivative models enforce supported modes and fixed sampler/scheduler specs', () => {
  const beta5 = ModelPresets.MODEL_CATALOG['video:10eros-beta5-turbo'];
  assert.deepEqual(Object.keys(beta5.modes), ['text_turbo', 'image_turbo']);
  assert.equal(beta5.modes.text_turbo.defaults.steps, 8);
  assert.equal(beta5.modes.text_turbo.fixedFields.sampler, 'res_multistep');
  assert.equal(beta5.modes.text_turbo.fixedFields.scheduler, 'simple');

  const singularity = ModelPresets.MODEL_CATALOG['video:h3-singularity'];
  assert.equal(Boolean(singularity.modes.image_quality), false);
  assert.equal(Boolean(singularity.modes.controlnet_quality), false);
  assert.equal(singularity.modes.r2v_turbo.defaults.steps, 4);
  assert.equal(singularity.modes.r2v_turbo.fixedFields.sampler, 'res_multistep');

  const triprism = ModelPresets.MODEL_CATALOG['video:h3-triprism'];
  assert.equal(triprism.modes.text_quality.defaults.steps, 8);
  assert.equal(triprism.modes.text_quality.fixedFields.sampler, 'euler');
  assert.equal(triprism.modes.text_quality.fixedFields.sigmaShift, '12/3');
});

test('Krea 2 Turbo and Raw stay strictly separated and reject invalid overrides', () => {
  const turboTarget = ModelPresets.resolveTarget({ kind: 'real', modelName: 'krea2_turbo_int8_convrot.safetensors', mode: 'text' });
  assert.equal(turboTarget.baseModelKey, 'real:turbo');

  const badTurboCfg = ModelPresets.validatePreset(turboTarget, { steps: 10, cfg: 3.5 });
  assert.equal(badTurboCfg.ok, false);
  assert.ok(badTurboCfg.errors.some(msg => msg.includes('0') || msg.includes('1')));

  const badTurboSteps = ModelPresets.validatePreset(turboTarget, { steps: 30, cfg: 1 });
  assert.equal(badTurboSteps.ok, false);

  const okTurboZeroCfg = ModelPresets.validatePreset(turboTarget, { steps: 8, cfg: 0, sampler: 'res_multistep', scheduler: 'simple' });
  assert.equal(okTurboZeroCfg.ok, true);

  const rawTarget = ModelPresets.resolveTarget({ kind: 'real', modelName: 'krea2_raw_int8_convrot.safetensors', mode: 'text' });
  assert.equal(rawTarget.baseModelKey, 'real:raw');

  const badRawCfg = ModelPresets.validatePreset(rawTarget, { steps: 52, cfg: 1 });
  assert.equal(badRawCfg.ok, false);

  const okRaw = ModelPresets.validatePreset(rawTarget, { steps: 45, cfg: 4, sampler: 'euler', scheduler: 'simple' });
  assert.equal(okRaw.ok, true);

  // Unknown newly installed model falls back safely to tab default with custom modelKey
  const unknownMoss = ModelPresets.resolveTarget({ kind: 'moss', modelName: 'NoctQ_V4_int8_convrot.safetensors', mode: 'text' });
  assert.equal(unknownMoss.isUnknownCustom, true);
  assert.equal(unknownMoss.modelKey, 'moss:custom:noctq_v4_int8_convrot.safetensors');
  assert.equal(unknownMoss.provenance, 'experimental');
  assert.equal(unknownMoss.defaults.steps, 50);

  // Krea Anime Turbo derivative resolves to real:turbo rules without breaking custom override
  const kreaAnime = ModelPresets.resolveTarget({ kind: 'real', modelName: 'krea2Anime_v30_fp8.safetensors', mode: 'text' });
  assert.equal(kreaAnime.baseModelKey, 'real:turbo');

  // Verify Qwen workflow respects steps & scheduler cleanly while locking CFG 1 / Euler
  const qwenBuilt = Qwen.build({ steps: 28, scheduler: 'beta', prompt: 'sunset over ocean' }, 'qwen-test');
  assert.equal(qwenBuilt.graph['7'].inputs.steps, 28);
  assert.equal(qwenBuilt.graph['7'].inputs.scheduler, 'beta');
  assert.equal(qwenBuilt.graph['7'].inputs.cfg, 1);
  assert.equal(qwenBuilt.graph['7'].inputs.sampler_name, 'euler');

  // Verify FineV4 Raw explicit promptStrength vs Turbo default
  const fineTurboBuilt = FineV4.build({ cfg: 1, steps: 8, prompt: 'portrait' }, 'real-turbo');
  assert.equal(fineTurboBuilt.graph['1'].inputs.unet_name, 'krea2_turbo_int8_convrot.safetensors');
  const fineRawBuilt = FineV4.build({ cfg: 3.5, steps: 52, promptStrength: true, prompt: 'portrait' }, 'real-raw');
  assert.equal(fineRawBuilt.graph['1'].inputs.unet_name, 'krea2_raw_int8_convrot.safetensors');
});

test('User override save/reset, steps_cfg vs full apply, and non-destructive option preservation', () => {
  let store = {};
  const target = ModelPresets.resolveTarget({ kind: 'moss', modelName: 'moss_image_base_int8_convrot.safetensors', mode: 'text', useSnapRef: true });

  const saveRes = ModelPresets.saveUserOverride(store, target, {
    steps: 32,
    cfg: 3.5,
    sampler: 'dpmpp_2m',
    scheduler: 'sgm_uniform',
    snapRefStrength: 1.25,
    snapRefFidelity: 0.85,
    snapRefBackground: 'remove'
  });
  assert.equal(saveRes.ok, true);
  store = saveRes.store;

  const baseForm = {
    kind: 'moss',
    mode: 'text',
    useSnapRef: true,
    modelName: 'moss_image_base_int8_convrot.safetensors',
    prompt: 'keep user prompt verbatim',
    negative: 'keep manual negative',
    snapRefImage: 'C:/ref1.png',
    loras: [{ name: 'style.safetensors', strength: 0.8 }],
    seed: 987654,
    randomSeed: false,
    size: '1344x768',
    steps: 50,
    cfg: 3,
    sampler: 'euler',
    scheduler: 'simple',
    snapRefStrength: 1,
    snapRefFidelity: 1,
    snapRefBackground: 'auto'
  };

  // Toggle OFF -> keeps manual UI inputs
  const offRec = ModelPresets.getEffectiveRecommendation(target, store, 'steps_cfg');
  const offApplied = PromptContract.applySamplerRecommendation(baseForm, false, offRec);
  assert.equal(offApplied.steps, 50);
  assert.equal(offApplied.cfg, 3);
  assert.equal(offApplied.sampler, 'euler');

  // Toggle ON + steps_cfg (default policy) -> updates ONLY steps and cfg
  const stepsCfgApplied = PromptContract.applySamplerRecommendation(baseForm, true, offRec);
  assert.equal(stepsCfgApplied.steps, 32);
  assert.equal(stepsCfgApplied.cfg, 3.5);
  assert.equal(stepsCfgApplied.sampler, 'euler');
  assert.equal(stepsCfgApplied.snapRefStrength, 1);

  // Toggle ON + full policy -> updates all supported mode fields, preserves prompt/refs/loras/seed/size
  const fullRec = ModelPresets.getEffectiveRecommendation(target, store, 'full');
  const fullApplied = PromptContract.applySamplerRecommendation(baseForm, true, fullRec);
  assert.equal(fullApplied.steps, 32);
  assert.equal(fullApplied.cfg, 3.5);
  assert.equal(fullApplied.sampler, 'dpmpp_2m');
  assert.equal(fullApplied.scheduler, 'sgm_uniform');
  assert.equal(fullApplied.snapRefStrength, 1.25);
  assert.equal(fullApplied.snapRefFidelity, 0.85);
  assert.equal(fullApplied.snapRefBackground, 'remove');
  assert.equal(fullApplied.prompt, baseForm.prompt);
  assert.equal(fullApplied.negative, baseForm.negative);
  assert.equal(fullApplied.snapRefImage, baseForm.snapRefImage);
  assert.deepEqual(fullApplied.loras, baseForm.loras);
  assert.equal(fullApplied.seed, 987654);
  assert.equal(fullApplied.size, '1344x768');

  // sanitizeUserStore drops corrupted/invalid/unsupported modelKey and modeKey entries without mutating them
  const sanitized = ModelPresets.sanitizeUserStore({
    ...store,
    'real:turbo': { text: { steps: 99, cfg: 5 } },
    'unknown:bogus': { text: { steps: 30 } },
    'foo:custom:bar.safetensors': { text: { steps: 20 } },
    'video:10eros-beta5-turbo': { image_quality: { steps: 6 } },
    'anima:base': { bogus_mode: { steps: 25 } }
  });
  assert.equal(Boolean(sanitized['moss:base_int8']), true);
  assert.equal(Boolean(sanitized['real:turbo']), false);
  assert.equal(Boolean(sanitized['unknown:bogus']), false);
  assert.equal(Boolean(sanitized['foo:custom:bar.safetensors']), false);
  assert.equal(Boolean(sanitized['video:10eros-beta5-turbo']), false);
  assert.equal(Boolean(sanitized['anima:base']), false);

  // Check ControlNet Turbo res_multistep parity, Singularity booster modes, referenceStrength 1.2 limit, raw regex, non-gen tab, video trace
  assert.equal(ModelPresets.MODEL_CATALOG['video:h3'].modes.controlnet_turbo.fixedFields.sampler, 'res_multistep');
  assert.equal(ModelPresets.MODEL_CATALOG['video:h3'].modes.controlnet_booster_turbo.fixedFields.sampler, 'res_multistep');
  assert.ok(ModelPresets.MODEL_CATALOG['video:h3-singularity'].modes.text_booster_turbo);
  assert.equal(ModelPresets.validatePreset(ModelPresets.resolveTarget({ kind: 'real', mode: 'reference' }), { steps: 8, cfg: 1, referenceStrength: 1.5 }).ok, false);
  assert.equal(ModelPresets.resolveModelKey('real', 'strawberry.safetensors').isUnknownCustom, true);
  assert.equal(ModelPresets.resolveModelKey('gallery', ''), null);
  const videoTrace = PromptTrace.captureSubmission({
    '1': { class_type: 'UNETLoader', inputs: { unet_name: '10Eros_Max_h3_TURBO-hybrid_beta5_int8.safetensors' } },
    '20': { class_type: 'KSamplerSelect', inputs: { sampler_name: 'res_multistep' } },
    '21': { class_type: 'BasicScheduler', inputs: { steps: 6, scheduler: 'simple' } }
  }, { requestId: 'vid-trace' });
  assert.equal(videoTrace.steps, 6);
  assert.equal(videoTrace.sampler, 'res_multistep');
  assert.equal(videoTrace.scheduler, 'simple');

  // Reset single model vs reset all
  const saveOther = ModelPresets.saveUserOverride(store, ModelPresets.resolveTarget({ kind: 'qwen', mode: 'text' }), { steps: 30, scheduler: 'beta' });
  store = saveOther.store;
  const resetMoss = ModelPresets.resetModelOverrides(store, 'moss:base_int8');
  assert.equal(Boolean(resetMoss['moss:base_int8']), false);
  assert.equal(resetMoss['qwen:default'].text.steps, 30);
  assert.deepEqual(ModelPresets.resetAllOverrides(), {});
});

test('PromptTrace captures recommendation metadata and UI/main hooks exist cleanly', () => {
  const sampleGraph = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'anima-turbo-v1.2.safetensors' } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: '1girl, solo' } },
    '10': { class_type: 'KSampler', inputs: { seed: 42, steps: 10, cfg: 1, sampler_name: 'euler', scheduler: 'simple' } }
  };
  const submission = PromptTrace.captureSubmission(sampleGraph, {
    requestId: 'req-preset-1',
    recommendation: {
      enabled: true,
      applyMode: 'full',
      source: 'user',
      modelKey: 'anima:turbo',
      modeKey: 'text',
      provenanceLabel: '공식'
    }
  });
  assert.equal(submission.recommendation.source, 'user');
  assert.equal(submission.recommendation.modelKey, 'anima:turbo');

  // Verify HTML/script/main/renderer integration symbols
  assert.ok(indexHtml.includes('id="creatorOpenPresetManager"'));
  assert.ok(indexHtml.includes('id="creatorPresetDialog"'));
  assert.ok(indexHtml.includes('<script src="model-presets.js"></script>'));
  assert.ok(mainSource.includes('creatorRecommendationApplyMode'));
  assert.ok(mainSource.includes('creatorModelRecommendations'));
  assert.ok(rendererSource.includes('function creatorPresetContext('));
  assert.ok(rendererSource.includes("['권장값 적용', recAppliedText]"));
  assert.ok(rendererSource.includes("['권장 출처', recSourceText]"));
});
