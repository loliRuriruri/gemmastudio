'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');

const ModelPresets = require(path.join(srcDir, 'model-presets.js'));
const PromptExtractor = require(path.join(srcDir, 'prompt-extractor.js'));
const AnimaCompiler = require(path.join(srcDir, 'anima-compiler.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));
const FineV4 = require(path.join(srcDir, 'finev4-workflow.js'));
const Qwen = require(path.join(srcDir, 'qwen-workflow.js'));

const rendererSource = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

test('Official presets metadata, TE/VAE, negative support, and checkedDate are complete across models', () => {
  const turbo = ModelPresets.resolveTarget({ kind: 'anima', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text' });
  assert.equal(turbo.defaults.steps, 8);
  assert.equal(turbo.defaults.cfg, 1);
  assert.equal(turbo.defaults.sampler, 'euler');
  assert.equal(turbo.defaults.scheduler, 'simple');
  assert.equal(turbo.defaults.shift, 3);
  assert.equal(turbo.checkedDate, '2026-12-03');
  assert.match(turbo.sourceUrl, /circlestone-labs\/Anima/);
  assert.deepEqual(turbo.teVae.textEncoders, ['qwen_3_06b_base.safetensors']);
  assert.equal(turbo.teVae.vae, 'qwen_image_vae.safetensors');
  assert.equal(turbo.negativeSupport.supported, false);
  assert.equal(turbo.negativeSupport.mode, 'ignored_cfg1');
  assert.equal(turbo.legacyOperational.defaults.steps, 10);

  const krea = ModelPresets.resolveTarget({ kind: 'real', modelName: 'krea2_turbo_int8_convrot.safetensors', mode: 'text' });
  assert.equal(krea.defaults.steps, 8);
  assert.equal(krea.defaults.cfg, 1);
  assert.equal(krea.defaults.sampler, 'euler');
  assert.equal(krea.defaults.scheduler, 'simple');
  assert.equal(krea.defaults.shift, 1.15);
  assert.equal(krea.provenanceTier, 'official_template');
  assert.equal(krea.legacyOperational.defaults.steps, 10);
  assert.equal(krea.legacyOperational.defaults.scheduler, 'beta');

  const kreaAnime = ModelPresets.resolveTarget({ kind: 'real', modelName: 'krea2Anime_v30_fp8.safetensors', mode: 'text' });
  assert.equal(kreaAnime.baseModelKey, 'real:turbo');
  assert.equal(kreaAnime.provenanceTier, 'derivative');
  assert.equal(kreaAnime.provenanceTierLabel, '파생 모델 권장');

  const qwen = ModelPresets.resolveTarget({ kind: 'qwen', modelName: 'qwen_image_2.1_int8_convrot.safetensors', mode: 'text' });
  assert.equal(qwen.defaults.steps, 25);
  assert.equal(qwen.defaults.scheduler, 'simple');
  assert.equal(qwen.provenanceTier, 'official_template');
  assert.equal(qwen.legacyOperational.defaults.steps, 40);

  const noctq = ModelPresets.resolveTarget({ kind: 'qwen', modelName: 'NoctQ_V4_int8_convrot.safetensors', mode: 'text' });
  assert.equal(noctq.modelKey, 'qwen:noctq');
  assert.equal(noctq.defaults.steps, 25);
  assert.equal(noctq.defaults.cfg, 3);
  assert.equal(noctq.provenanceTier, 'derivative');
  assert.equal(noctq.negativeSupport.supported, true);

  // Guard: NoctQ must still report unknown custom when mistakenly passed under moss tab
  const crossTab = ModelPresets.resolveTarget({ kind: 'moss', modelName: 'NoctQ_V4_int8_convrot.safetensors', mode: 'text' });
  assert.equal(crossTab.isUnknownCustom, true);

  const h3 = ModelPresets.resolveTarget({ kind: 'video', videoModel: 'h3', mode: 'text', quality: 'turbo' });
  assert.equal(h3.negativeSupport.supported, false);
  assert.equal(h3.videoSpecs.fps, 24);
  assert.ok(h3.installedLoras.some(item => item.includes('minimax_h3_pdmd_4nfe_lora_bf16')));
});

test('Anima Turbo v1.2 omits automatic quality/score tags while keeping manual user tags and safety tags', () => {
  const assembled = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    llmText: 'masterpiece, best quality, score_7, safe, 1girl, silver hair, smiling',
    userText: '',
    sourceText: '은발 소녀가 웃고 있다'
  });
  assert.equal(/\bmasterpiece\b/i.test(assembled.text), false);
  assert.equal(/\bbest quality\b/i.test(assembled.text), false);
  assert.equal(/\bscore_7\b/i.test(assembled.text), false);
  assert.match(assembled.text, /^safe, 1girl, silver hair, smiling/);

  // Explicit user weighted score_7 and quoted quality text must still be preserved
  const withManual = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    llmText: 'best quality, 1girl, solo, cafe',
    userText: '(score_7:1.2), "masterpiece cafe"',
    sourceText: '카페 (score_7:1.2) "masterpiece cafe"'
  });
  assert.ok(withManual.text.includes('(score_7:1.2)'));
  assert.ok(withManual.text.includes('"masterpiece cafe"'));

  // shapeAnimaPrompt trims leading auto quality tags on Turbo but restores for Base
  const shapedTurbo = PromptExtractor.shapeAnimaPrompt('masterpiece, best quality, score_7, safe, 1girl, cat ears', 'turbo');
  assert.equal(shapedTurbo, 'safe, 1girl, cat ears');
  const shapedBase = PromptExtractor.shapeAnimaPrompt(shapedTurbo, 'base');
  assert.equal(shapedBase, 'masterpiece, best quality, score_7, safe, 1girl, cat ears');
});

test('Prompt policy revision is wired into cache keys and workflow graphs respect Shift / Noct-Q CFG', () => {
  assert.ok(PromptExtractor.PROMPT_POLICY_REVISION);
  const k1 = PromptContract.makeConversionKey({
    sourceText: '소녀',
    target: 'anima',
    modelProfile: 'turbo',
    promptPolicyRevision: 'v1'
  });
  const k2 = PromptContract.makeConversionKey({
    sourceText: '소녀',
    target: 'anima',
    modelProfile: 'turbo',
    promptPolicyRevision: PromptExtractor.PROMPT_POLICY_REVISION
  });
  assert.notEqual(k1, k2);
  assert.ok(mainSource.includes('PromptExtractor.PROMPT_POLICY_REVISION'));

  // Qwen defaults to cfg=1 / steps=25, but Noct-Q cfg=3 passes cfg=3 cleanly
  const qwenDefault = Qwen.build({ prompt: 'ramen shop in rain' }, 'qwen-def');
  assert.equal(qwenDefault.graph['7'].inputs.steps, 25);
  assert.equal(qwenDefault.graph['7'].inputs.cfg, 1);

  const qwenNoctq = Qwen.build({ prompt: 'ramen shop in rain', cfg: 3, steps: 25, negativePrompt: 'blurry' }, 'qwen-noctq');
  assert.equal(qwenNoctq.graph['7'].inputs.cfg, 3);
  assert.equal(qwenNoctq.graph['4'].inputs.negative_prompt, 'blurry');

  // FineV4 adds ModelSamplingFlux on node 91 without colliding with LoRAs on nodes 20+
  const fineNative = FineV4.build({ prompt: 'street portrait', steps: 8, scheduler: 'simple', shift: 1.15 }, 'fine-native');
  assert.equal(Boolean(fineNative.graph['91']), false);
  const fineCustomShift = FineV4.build({ prompt: 'street portrait', steps: 8, scheduler: 'simple', shift: 1.35 }, 'fine-shift');
  assert.equal(fineCustomShift.graph['91'].class_type, 'ModelSamplingFlux');
  assert.equal(fineCustomShift.graph['91'].inputs.max_shift, 1.35);
  assert.deepEqual(fineCustomShift.graph['7'].inputs.model, ['91', 0]);

  // Edit mode ignores custom shift rather than creating a disconnected node
  const fineEditShift = FineV4.build({ mode: 'edit', prompt: 'replace sky', steps: 8, shift: 1.35 }, 'fine-edit', 'src.png');
  assert.equal(Boolean(fineEditShift.graph['91']), false);
});

test('JEV review fixes: H3 operational provenanceTier, Qwen/Noct-Q generation options, RS shift & cache transition', () => {
  // Operational H3 modes do not inherit official badge from video:h3 meta
  const h3Op = ModelPresets.resolveTarget({ kind: 'video', videoModel: 'h3', mode: 'text', quality: 'quality' });
  assert.equal(h3Op.provenance, 'operational');
  assert.equal(h3Op.provenanceTier, 'operational');
  assert.equal(h3Op.provenanceTierLabel, '기존 운영');

  // Resolve real:turbo with checkpointFile preserves derivative provenanceTier
  const presetDeriv = ModelPresets.resolveTarget({ modelKey: 'real:turbo', modeKey: 'text', checkpointFile: 'krea2Anime_v30_fp8.safetensors' });
  assert.equal(presetDeriv.provenanceTier, 'derivative');
  assert.equal(presetDeriv.provenanceTierLabel, '파생 모델 권장');

  // renderer passes Qwen modelName, cfg, and negativePrompt in creatorGenerationOptions
  assert.match(rendererSource, /kind: 'qwen',\s*modelName: creatorModelSelection\.qwen,/);

  // main.js applies Anima ModelSamplingAuraFlow before useRsSampler and leaves FineV4 useTextFusionLora single-chained
  const auraIdx = mainSource.indexOf("creatorNode('ModelSamplingAuraFlow'");
  const rsIdx = mainSource.indexOf('if (useRsSampler) {', auraIdx - 200);
  assert.ok(auraIdx > 0 && auraIdx < rsIdx);
  assert.match(mainSource, /useTextFusionLora: false, promptStrength: true/);

  // Legacy dataRevision transitions cleanly to policy revision
  const staleDiff = PromptContract.diffConversionConfigs(
    { target: 'anima', dataRevision: '' },
    { target: 'anima', dataRevision: 'policy:gs108-official-presets-v2-20261203' }
  );
  assert.equal(staleDiff.stale, true);
  assert.ok(staleDiff.reasons.includes('dataRevision'));
});

test('User override preservation, restoreLegacyPreset, resetModelOverrides, and UI hooks', () => {
  const turboTarget = ModelPresets.resolveTarget({ kind: 'anima', modelName: 'anima-turbo-v1.2.safetensors', mode: 'text' });
  const qwenTarget = ModelPresets.resolveTarget({ kind: 'qwen', mode: 'text' });

  // Custom user override for Qwen must survive while switching/restoring legacy on Anima Turbo
  let store = ModelPresets.saveUserOverride({}, qwenTarget, { steps: 34, scheduler: 'beta' }).store;
  const legacyRes = ModelPresets.restoreLegacyPreset(store, turboTarget);
  assert.equal(legacyRes.ok, true);
  store = legacyRes.store;
  assert.equal(ModelPresets.getEffectiveRecommendation(turboTarget, store).values.steps, 10);
  assert.equal(ModelPresets.getEffectiveRecommendation(qwenTarget, store).values.steps, 34);

  // Restoring Anima Turbo to official returns steps=8 without deleting Qwen override
  store = ModelPresets.resetModelOverrides(store, 'anima:turbo');
  assert.equal(ModelPresets.getEffectiveRecommendation(turboTarget, store).values.steps, 8);
  assert.equal(ModelPresets.getEffectiveRecommendation(qwenTarget, store).values.steps, 34);

  // PromptTrace + HTML/Renderer Preset Lineage UI controls exist
  const traceRow = PromptTrace.captureSubmission({
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'anima-turbo-v1.2.safetensors' } },
    '8': { class_type: 'KSampler', inputs: { seed: 7, steps: 8, cfg: 1, sampler_name: 'euler', scheduler: 'simple' } }
  }, {
    requestId: 'req-official-1',
    recommendation: { enabled: true, modelKey: 'anima:turbo', provenanceTierLabel: '공식' }
  });
  assert.equal(traceRow.steps, 8);
  assert.ok(indexHtml.includes('id="creatorPresetTierBadge"'));
  assert.ok(indexHtml.includes('id="creatorPresetDetails"'));
  assert.ok(indexHtml.includes('id="creatorPresetRestoreLegacy"'));
  assert.ok(rendererSource.includes("['네거티브 작동', negSupportText]"));
  assert.ok(rendererSource.includes("['프롬프트 규칙 요약', recInfo?.promptPolicySummary || '']"));
});
