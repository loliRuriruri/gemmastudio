'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const readSrc = name => fs.readFileSync(path.join(SRC, name), 'utf8');

const ModelPresets = require(path.join(SRC, 'model-presets.js'));
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));
const CreatorEstimates = require(path.join(SRC, 'creator-estimates.js'));

test('GS108 v1.8.2 Phase 1: Legacy Anima IP-Adapter completely removed & SnapRef preserved', () => {
  assert.equal(fs.existsSync(path.join(SRC, 'anima_reference')), false);
  assert.equal(fs.existsSync(path.join(SRC, 'anima-reference-ui-selftest.js')), false);

  const mainSrc = readSrc('main.js');
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');
  const fineTestSrc = readSrc('finev4-selftest.js');

  for (const sym of ['CREATOR_ANIMA_REFERENCE', 'GemmaAnimaIPAdapterLoader', 'GemmaAnimaIPAdapterApply', 'anima-reference-adapter', 'anima-reference-vision-0', 'GemmaStudio-AnimaReference', 'anima-reference-ui-selftest']) {
    assert.equal(mainSrc.includes(sym), false, `main.js must not contain ${sym}`);
  }
  assert.equal(fineTestSrc.includes('GemmaAnimaIPAdapterApply'), false);

  for (const id of ['creatorAnimaReferencePanel', 'creatorAnimaUseReference', 'creatorAnimaReferenceSettings', 'creatorAnimaReferencePreview', 'creatorAnimaReferenceStrength', 'creatorDownloadAnimaReference']) {
    assert.equal(htmlSrc.includes(id), false, `index.html must not contain ${id}`);
  }
  assert.equal(rendererSrc.includes('renderCreatorAnimaReference'), false);
  assert.equal(rendererSrc.includes('creatorAnimaUseReference'), false);
  assert.equal(rendererSrc.includes('creatorAnimaDropChoiceDialog'), true);
  assert.equal(htmlSrc.includes('id="creatorAnimaDropChoiceDialog"'), true);
  assert.equal(htmlSrc.includes('id="creatorAnimaSnapRefPanel"'), true);
  assert.equal(htmlSrc.includes('id="creatorAnimaKeepAspect"'), true);
  assert.equal(htmlSrc.includes('id="creatorCompareSourceButton"'), true);
});

test('GS108 v1.8.2 Phase 3 & 5: i2i Denoise user-priority & prompt policy separation', () => {
  // Audit B4 (2026-12-14) bumped the revision to invalidate cached conversions.
  assert.equal(PromptExtractor.PROMPT_POLICY_REVISION, 'gs108-official-presets-v3.3-20261214');

  for (const modelName of ['', 'anima-aesthetic-v1.1.safetensors', 'anima-turbo-v1.2.safetensors', 'anima-turbo-v1.2b.safetensors']) {
    const rec = ModelPresets.getEffectiveRecommendation({ kind: 'anima', modelName, mode: 'image' }, {}, 'full');
    assert.equal(rec.provenanceTier, 'experimental');
    const applied = ModelPresets.applyToOptions({
      kind: 'anima',
      mode: 'image',
      modelName,
      denoise: 0.25,
      steps: 12,
      cfg: 2,
      sampler: 'euler_ancestral'
    }, rec, true, 'full');
    assert.equal(applied.denoise, 0.25, `full mode must NOT overwrite manual i2i denoise for ${modelName || 'base'}`);
    assert.equal(applied.steps, rec.steps);
    assert.equal(applied.cfg, rec.cfg);
    assert.equal(ModelPresets.appliedFieldNames(rec, true).includes('denoise'), false);

    const explicit = ModelPresets.applyToOptions({
      kind: 'anima',
      mode: 'image',
      modelName,
      denoise: 0.25,
      explicitDenoiseApply: true
    }, rec, true, 'full');
    const expectedExplicit = modelName.includes('turbo') ? 0.7 : 0.55;
    assert.equal(explicit.denoise, expectedExplicit);
  }

  // The Anima writer schema lives in anima-prompt-core.js since stage 0 of the Imagination Studio port.
  const mainSrc = readSrc('anima-prompt-core.js');
  assert.match(mainSrc, /이미지→이미지\(일반 img2img · VLM 자동 분석 없음\) 모드/);
});

test('GS108 v1.8.2 Phase 4 & 7: Aspect-preserving Pad/Crop 16px alignment & CreatorEstimates/Fidelity fixes', () => {
  // Base v1.0 default (empty modelName + FineV4.MODEL injected) must match backend key
  const wBaseDefault = CreatorEstimates.workload({
    kind: 'anima',
    mode: 'text',
    model: 'krea2_turbo_int8_convrot.safetensors',
    modelName: '',
    animaProfile: 'base',
    steps: 40
  });
  assert.equal(wBaseDefault.key, 'anima:text:generate:anima-base-v1');

  // Anima image mode separates checkpoints & upscale
  const wImgBase = CreatorEstimates.workload({ kind: 'anima', mode: 'image', model: 'krea2_turbo_int8_convrot.safetensors', modelName: '', animaProfile: 'base', steps: 40 });
  const wImgAes = CreatorEstimates.workload({ kind: 'anima', mode: 'image', modelName: 'anima-aesthetic-v1.1.safetensors', animaProfile: 'aesthetic', steps: 30 });
  const wImg12 = CreatorEstimates.workload({ kind: 'anima', mode: 'image', modelName: 'anima-turbo-v1.2.safetensors', animaProfile: 'turbo', steps: 8 });
  const wImg12b = CreatorEstimates.workload({ kind: 'anima', mode: 'image', modelName: 'anima-turbo-v1.2b.safetensors', animaProfile: 'turbo_b', animaPostprocess: 'upscale', steps: 8, useSnapRef: true });
  assert.equal(wImgBase.key, 'anima:image:generate:anima-base-v1');
  assert.equal(wImgAes.key, 'anima:image:generate:anima-base-v1:aesthetic');
  assert.equal(wImg12.key, 'anima:image:generate:anima-base-v1:turbo');
  assert.equal(wImg12b.key, 'anima:image:generate:anima-base-v1:turbo_b:upscale');

  // Verify resolveAnimaImagePlan helper behavior from main.js
  const mainSrc = readSrc('main.js');
  assert.match(mainSrc, /function resolveAnimaImagePlan\(/);
  assert.match(mainSrc, /ImagePadForOutpaint/);
  assert.match(mainSrc, /sourceImagePath: options\.sourceImage/);

  // Extract pure resolveAnimaImagePlan & dependencies cleanly to unit test edge geometries
  const clampInt = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
  const alignCreatorSize = v => Math.ceil(v / 16) * 16;
  const parseCreatorSize = (val, fb) => {
    const m = String(val || '').match(/^(\d+)x(\d+)$/i);
    return m ? [clampInt(m[1], 256, 4096), clampInt(m[2], 256, 4096)] : fb;
  };
  const fnMatch = mainSrc.match(/function computeAspectPreservedSize[\s\S]*?\r?\n\}\r?\n\r?\nfunction resolveAnimaImagePlan[\s\S]*?\r?\n\}/);
  assert.ok(fnMatch);
  const { resolveAnimaImagePlan } = new Function('clampInt', 'alignCreatorSize', 'parseCreatorSize', `${fnMatch[0]}; return { resolveAnimaImagePlan };`)(clampInt, alignCreatorSize, parseCreatorSize);

  // Portrait 832x1248 stays exact 832x1248 with zero crop
  const pPort = resolveAnimaImagePlan({ mode: 'image', size: '1024x1024', sourceWidth: 832, sourceHeight: 1248, animaKeepAspect: true, animaImageSizeBasis: 'auto', animaImageFitMode: 'pad' });
  assert.deepEqual([pPort.width, pPort.height, pPort.internalWidth, pPort.internalHeight, pPort.needsPad], [832, 1248, 832, 1248, false]);

  // Landscape 1280x720 stays exact 1280x720 with zero crop
  const pLand = resolveAnimaImagePlan({ mode: 'image', size: '1024x1024', sourceWidth: 1280, sourceHeight: 720, animaKeepAspect: true, animaImageSizeBasis: 'auto', animaImageFitMode: 'pad' });
  assert.deepEqual([pLand.width, pLand.height, pLand.internalWidth, pLand.internalHeight, pLand.needsPad], [1280, 720, 1280, 720, false]);

  // Non-16-aligned 1000x1500 (~1.5MP -> ~836x1254) pads symmetrically to 848x1264 then crops back cleanly
  const pOdd = resolveAnimaImagePlan({ mode: 'image', size: '1024x1024', sourceWidth: 1000, sourceHeight: 1500, animaKeepAspect: true, animaImageSizeBasis: 'auto', animaImageFitMode: 'pad' });
  assert.equal(pOdd.width, 836);
  assert.equal(pOdd.height, 1254);
  assert.equal(pOdd.internalWidth % 16, 0);
  assert.equal(pOdd.internalHeight % 16, 0);
  assert.equal(pOdd.needsPad, true);
  assert.equal(pOdd.padLeft + pOdd.padRight + pOdd.width, pOdd.internalWidth);
  assert.equal(pOdd.padTop + pOdd.padBottom + pOdd.height, pOdd.internalHeight);

  // Custom pad basis above 2048px must scale uniformly without aspect distortion
  const pCustom3000x2000 = resolveAnimaImagePlan({ mode: 'image', size: '3072x3072', sourceWidth: 3000, sourceHeight: 2000, animaKeepAspect: true, animaImageSizeBasis: 'custom', animaImageFitMode: 'pad' });
  assert.deepEqual([pCustom3000x2000.width, pCustom3000x2000.height], [2048, 1365]);

  const pCustom3000x1000 = resolveAnimaImagePlan({ mode: 'image', size: '4096x4096', sourceWidth: 3000, sourceHeight: 1000, animaKeepAspect: true, animaImageSizeBasis: 'custom', animaImageFitMode: 'pad' });
  assert.deepEqual([pCustom3000x1000.width, pCustom3000x1000.height], [2048, 683]);

  const pCustom1001x3000 = resolveAnimaImagePlan({ mode: 'image', size: '999x999', sourceWidth: 1001, sourceHeight: 3000, animaKeepAspect: true, animaImageSizeBasis: 'custom', animaImageFitMode: 'pad' });
  assert.deepEqual([pCustom1001x3000.width, pCustom1001x3000.height], [333, 999]);

  // Fidelity hint in renderer.js checks effectiveCfg without || isTurboProfile bug
  const rendererSrc = readSrc('renderer.js');
  assert.equal(rendererSrc.includes('effectiveCfg <= 1'), true);
  assert.equal(rendererSrc.includes('isTurboProfile ?'), false);
  assert.match(rendererSrc, /clearCreatorPreview[\s\S]*renderCreatorCompareView\(null\)/);
  assert.equal(rendererSrc.includes("dialog.returnValue = 'cancel'"), true);
  assert.equal(rendererSrc.includes('creatorCompareSourceByPath'), true);
});
