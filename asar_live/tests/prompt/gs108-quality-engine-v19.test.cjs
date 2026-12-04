'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const readSrc = name => fs.readFileSync(path.join(SRC, name), 'utf8');

const AnimaPipeline = require(path.join(SRC, 'anima-pipeline.js'));
const CreatorEstimates = require(path.join(SRC, 'creator-estimates.js'));

const FULL_CAPS = {
  detector: 'sam3.1_multiplex_fp16.safetensors',
  upscaler: 'RealESRGAN_x4plus_anime_6B.pth',
  aestheticRefiner: 'anima-aesthetic-v1.1.safetensors',
  generalFace: true,
  generalEyes: true,
  dedicatedFace: true,
  generalUpscale: true,
  dedicatedUpscale: true,
  hires: true,
  spectrum: true
};

test('GS108 v1.9 Quality Engine: capabilities, normalization & non-silent error enforcement', () => {
  const caps = AnimaPipeline.capabilities({
    CheckpointLoaderSimple: { input: { required: { ckpt_name: [['sam3.1_multiplex_fp16.safetensors']] } } },
    CLIPTextEncode: { input: { required: { text: ['STRING'] } } },
    UNETLoader: { input: { required: { unet_name: [['anima-turbo-v1.2b.safetensors', 'anima-aesthetic-v1.1.safetensors']] } } },
    SAM3_Detect: { input: { required: { image: ['IMAGE'] } } },
    MaskToSEGS: { input: { required: { mask: ['MASK'] } } },
    DetailerForEach: { input: { required: { image: ['IMAGE'] } } },
    LAKIS_DETAIL: { input: { required: { image: ['IMAGE'] } } },
    UpscaleModelLoader: { input: { required: { model_name: [['RealESRGAN_x4plus_anime_6B.pth']] } } },
    UltimateSDUpscale: { input: { required: { image: ['IMAGE'] } } },
    LAKISScopeUpscaleModelLoader: { input: { required: { model_name: [['RealESRGAN_x4plus_anime_6B.pth']] } } },
    LAKIS_SCOPE: { input: { required: { image: ['IMAGE'] } } },
    ImageScale: { input: { required: { image: ['IMAGE'] } } },
    VAEEncode: { input: { required: { pixels: ['IMAGE'] } } },
    KSampler: { input: { required: { model: ['MODEL'] } } },
    VAEDecode: { input: { required: { samples: ['LATENT'] } } },
    DiTSpectrumPatch: { input: { required: { model: ['MODEL'] } } }
  });
  assert.deepEqual(caps, FULL_CAPS);

  // Turbo auto face policy: dedicated -> frequency_eye (0.0001/1st), general -> explicit aesthetic refiner
  const dedTurbo = AnimaPipeline.normalize({ mode: 'detail', method: 'dedicated', face: true, eyes: true, upscale: true });
  const fpDedTurbo = AnimaPipeline.resolveFacePlan(dedTurbo, { modelName: 'anima-turbo-v1.2b.safetensors', cfg: 1, sampler: 'euler' }, caps);
  assert.equal(fpDedTurbo.policy, 'frequency_eye');
  assert.equal(fpDedTurbo.faceDenoise, 0.0001);
  assert.equal(fpDedTurbo.refinerSwapped, false);

  const genTurbo = AnimaPipeline.normalize({ mode: 'detail', method: 'general', face: true, eyes: true, upscale: true });
  const fpGenTurbo = AnimaPipeline.resolveFacePlan(genTurbo, { modelName: 'anima-turbo-v1.2.safetensors', cfg: 1, sampler: 'euler' }, caps);
  assert.equal(fpGenTurbo.policy, 'aesthetic_refiner');
  assert.equal(fpGenTurbo.refinerSwapped, true);
  assert.equal(fpGenTurbo.refinerModel, 'anima-aesthetic-v1.1.safetensors');
  assert.equal(fpGenTurbo.cfg, 4.0);

  // SCOPE Candidate B default (2 steps, 0.06 denoise, 768 tile, 192 overlap, batch 2, quality_mode=true)
  const sp = AnimaPipeline.resolveScopePlan(dedTurbo);
  assert.equal(sp.id, 'fast_freq');
  assert.equal(sp.steps, 2);
  assert.equal(sp.denoise, 0.06);
  assert.equal(sp.tileSize, 768);
  assert.equal(sp.overlap, 192);
  assert.equal(sp.tileBatchSize, 2);
  assert.equal(sp.qualityMode, true);

  // Never allow Lanczos + DETAIL simultaneously, and never accept missing nodes silently
  assert.throws(() => AnimaPipeline.assertAvailable(dedTurbo, caps, { kind: 'anima', mode: 'text', animaPostprocess: 'upscale' }), /하나만/);
  assert.throws(() => AnimaPipeline.assertAvailable(dedTurbo, { ...caps, dedicatedFace: false }, { kind: 'anima', mode: 'text' }), /FAST로 전환하지 않음/);
  assert.throws(() => AnimaPipeline.assertAvailable(AnimaPipeline.normalize({ mode: 'fast', spectrum: true }), caps, { kind: 'anima', mode: 'text', modelName: 'anima-turbo-v1.2b.safetensors', cfg: 1 }), /Base\/Aesthetic/);
});

test('GS108 v1.9 Graph wiring: LAKIS_DETAIL->LAKIS_SCOPE, SAM3 threshold 0.65, SnapRef/RS/I2I boundary & UI checks', () => {
  const graph = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'anima-turbo-v1.2b.safetensors' } },
    '2': { class_type: 'CLIPLoader', inputs: {} },
    '3': { class_type: 'VAELoader', inputs: {} },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: '1girl', clip: ['2', 0] } },
    '5': { class_type: 'CLIPTextEncode', inputs: { text: 'bad', clip: ['2', 0] } }
  };
  const pipeline = AnimaPipeline.normalize({ mode: 'detail', method: 'dedicated', face: true, eyes: true, upscale: true, scale: 1.5 });
  const out = AnimaPipeline.addPostprocess(graph, ['9', 0], {
    pipeline,
    models: FULL_CAPS,
    width: 832,
    height: 1216,
    model: ['1', 0],
    clip: ['2', 0],
    vae: ['3', 0],
    positive: ['4', 0],
    negative: ['5', 0],
    seed: 602,
    steps: 8,
    cfg: 1,
    sampler_name: 'euler',
    scheduler: 'simple',
    options: { modelName: 'anima-turbo-v1.2b.safetensors', cfg: 1, sampler: 'euler' }
  });
  assert.equal(out.width, 1248);
  assert.equal(out.height, 1824);
  assert.deepEqual(out.image, ['pp_ai', 0]);
  assert.equal(graph.pp_face.class_type, 'LAKIS_DETAIL');
  assert.equal(graph.pp_ai.class_type, 'LAKIS_SCOPE');
  // Direct LAKIS_DETAIL -> LAKIS_SCOPE image wiring
  assert.deepEqual(graph.pp_ai.inputs.image, ['pp_face', 0]);
  assert.equal(graph.pp_face.inputs.face_denoise, 0.0001);
  assert.equal(graph.pp_face.inputs.unload_after, false);
  assert.equal(graph.pp_face_mask.inputs.threshold, 0.65);
  assert.equal(graph.pp_face_segs.inputs.drop_size, 24);
  assert.equal(graph.pp_ai.inputs.steps, 2);
  assert.equal(graph.pp_ai.inputs.denoise, 0.06);
  assert.equal(graph.pp_ai.inputs.quality_mode, true);

  // SnapRef isolation + RS conditioning + first-pass preservation + UI controls check
  const mainSrc = readSrc('main.js');
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');
  assert.match(mainSrc, /let postprocessModelRef = creatorRef\(1\);/);
  assert.match(mainSrc, /pp_original/);
  assert.match(mainSrc, /pp_pos/);
  assert.match(mainSrc, /animaQualityCaps/);
  assert.equal(htmlSrc.includes('id="creatorAnimaQualityPanel"'), true);
  assert.equal(htmlSrc.includes('id="creatorAnimaQualityAdvanced"'), true);
  assert.equal(htmlSrc.includes('data-quality-preset="dedicated"'), true);
  assert.equal(rendererSrc.includes('applyCreatorAnimaQualityPreset'), true);

  // CreatorEstimates separates DETAIL keys cleanly
  const wFast = CreatorEstimates.workload({ kind: 'anima', mode: 'text', modelName: 'anima-turbo-v1.2b.safetensors', animaProfile: 'turbo_b', steps: 8 });
  const wDed = CreatorEstimates.workload({ kind: 'anima', mode: 'text', modelName: 'anima-turbo-v1.2b.safetensors', animaProfile: 'turbo_b', steps: 8, animaQuality: { mode: 'detail', method: 'dedicated', upscale: true, scale: 1.5 } });
  assert.equal(wFast.key, 'anima:text:generate:anima-base-v1:turbo_b');
  assert.equal(wDed.key, 'anima:text:generate:anima-base-v1:turbo_b:detail:dedicated:ai1.5');

  // JEV-review regression checks: Sphere Camera blocks DETAIL in UI, facePolicy reset on disabled choice, Spectrum+Lanczos keeps animaQuality, space keys parsed
  assert.equal(rendererSrc.includes('cameraBlocksDetail'), true);
  assert.equal(rendererSrc.includes('chosenOpt.disabled'), true);
  assert.equal(rendererSrc.includes('animaQuality: estimatePipeline'), true);
  assert.equal(mainSrc.includes("if (pipeline?.mode !== 'detail' && pipeline?.spectrum)"), true);
  assert.equal(mainSrc.includes('/^([a-zA-Z][a-zA-Z0-9_ ]*?)\\s*:\\s*(.*)$/'), true);
});
