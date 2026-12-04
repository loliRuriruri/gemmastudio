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

test('GS108 v1.9.1 Maintenance: TASK 1 UI fidelity, live object_info caps & TASK 2 custom outputDir / _original pairing', () => {
  const mainSrc = readSrc('main.js');
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');

  // TASK 1: empty DETAIL throws rather than silently re-enabling stages, disabled UI options excluded, custom outputDir preserved
  assert.throws(() => AnimaPipeline.normalize({ mode: 'detail', method: 'dedicated', face: false, eyes: false, upscale: false, hires: false }), /하나 이상/);
  assert.equal(rendererSrc.includes('if (forSubmit && detailOn && !face && !eyes && !upscale && !hires)'), false);
  assert.equal(rendererSrc.includes('const isActiveCheck = id => {'), true);
  assert.equal(rendererSrc.includes('const activeSelectValue = (id, fallback) => {'), true);
  assert.equal(rendererSrc.includes('if (becameRunning && typeof renderCreatorFeatureTests === \'function\') renderCreatorFeatureTests(true);'), true);
  assert.equal(rendererSrc.includes('if (input && !String(input.value || \'\').trim()) { input.value = value; changed = true; }'), true);
  assert.equal(mainSrc.includes('async function resolveAnimaQualityCaps()'), true);
  assert.match(mainSrc, /source:\s*'object_info'/);

  // TASK 2: custom outputDir move (no duplicate), gallery _original pairing, orphan _original visibility, compare & delete choice UI
  assert.equal(mainSrc.includes('function moveCreatorFile('), true);
  assert.equal(mainSrc.includes('function creatorOriginalPairKey('), true);
  assert.equal(mainSrc.includes('candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);'), true);
  assert.equal(mainSrc.includes('detailOrigItem = await copyCreatorResult(origResult, kind, options.outputDir);'), true);
  assert.equal(htmlSrc.includes('id="confirmDialogKeepOriginal"'), true);
  assert.equal(rendererSrc.includes('최종만 삭제 (원본 보존)'), true);
  assert.equal(rendererSrc.includes('원본까지 함께 삭제'), true);
  assert.equal(rendererSrc.includes('1차 원본 비교'), true);

  // Exercise creatorOriginalPairKey extracted cleanly against paired + orphaned _original files
  const fnMatch = mainSrc.match(/function creatorOriginalPairKey\(filePath\)\s*\{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'creatorOriginalPairKey must exist in main.js');
  const creatorOriginalPairKey = new Function('path', `${fnMatch[0]}; return creatorOriginalPairKey;`)(path);
  const pFinal = creatorOriginalPairKey(path.join('D:', 'CustomOut', 'Anima_20261204010203_00001_.png'));
  const pOrig = creatorOriginalPairKey(path.join('D:', 'CustomOut', 'Anima_20261204010203_original_00001_.png'));
  const pOrphanOrig = creatorOriginalPairKey(path.join('D:', 'CustomOut', 'Anima_20261204099999_original_00001_.png'));
  assert.equal(pFinal.isOriginal, false);
  assert.equal(pOrig.isOriginal, true);
  assert.equal(pFinal.key, pOrig.key);
  assert.notEqual(pOrphanOrig.key, pFinal.key);
});

test('Lucian UX/UI #471 Prompt Input UI: Creator & Chat Ctrl+K tactile buttons, palette modal & theme CSS', () => {
  const htmlSrc = readSrc('index.html');
  const cssSrc = readSrc('studio.css');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('id="creatorPromptQuickBar"'), true);
  assert.equal(htmlSrc.includes('id="creatorQuickSearchBtn"'), true);
  assert.equal(htmlSrc.includes('id="chatQuickSearchBtn"'), true);
  assert.equal(htmlSrc.includes('id="u471SearchDialog"'), true);
  assert.equal(htmlSrc.includes('id="u471SearchInput"'), true);
  assert.equal(cssSrc.includes('Lucian UX/UI Prompt #471'), true);
  assert.equal(cssSrc.includes('.u471-b.is-compact'), true);
  assert.equal(cssSrc.includes('dialog.u471-dialog'), true);
  assert.equal(rendererSrc.includes('function initU471PromptSearch()'), true);
  assert.equal(rendererSrc.includes("aria-keyshortcuts"), true);
  assert.equal(rendererSrc.includes("e.key.toLowerCase() === 'k'"), true);
  assert.equal(rendererSrc.includes("const bucketOrder = ['character', 'artist', 'work', 'tag']"), true);
  assert.equal(rendererSrc.includes('const buildOrderedRows = () => {'), true);
  assert.equal(rendererSrc.includes('setTimeout(() => { if (dialog.open) searchInput.focus(); }, 0);'), true);
});

test('Lucian UX/UI #001 Button UI: magnetic liquid-glass buttons wrapped & wired to real async states', () => {
  const htmlSrc = readSrc('index.html');
  const cssSrc = readSrc('studio.css');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('id="creatorGenerateWrap"'), true);
  assert.equal(htmlSrc.includes('id="sendButtonWrap"'), true);
  assert.equal(htmlSrc.includes('id="saveSettingsWrap"'), true);
  assert.equal(htmlSrc.includes('id="creatorPresetSaveWrap"'), true);
  assert.equal(cssSrc.includes('Lucian UX/UI Prompt #001'), true);
  assert.equal(cssSrc.includes('.u001[data-state="load"]:not(.is-icon) .u001-btn'), true);
  assert.equal(cssSrc.includes('.u001[data-state="ok"] .u001-btn > .u001-done'), true);
  assert.equal(rendererSrc.includes('function syncCreatorGenerateButtonVisual('), true);
  assert.equal(rendererSrc.includes('function initU001ActionButtons()'), true);
  assert.equal(rendererSrc.includes('window.GemmaU001 = {'), true);
  assert.equal(rendererSrc.includes("saveCtrl.setState('ok', '저장했어요'"), true);
  assert.equal(rendererSrc.includes("presetSaveCtrl?.setState('ok', '저장했어요'"), true);
  assert.equal(rendererSrc.includes('elements.creatorGenerateButton.innerHTML ='), false);
});

test('Motion Prompt #063 #070 #072 #056: Stepper, Spinner scrim+check, Empty tray+CTA, Toast badge+countdown', () => {
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('Motion Prompt #063'), true);
  assert.equal(htmlSrc.includes('Motion Prompt #070'), true);
  assert.equal(htmlSrc.includes('Motion Prompt #072'), true);
  assert.equal(htmlSrc.includes('Motion Prompt #056'), true);
  assert.equal(htmlSrc.includes('class="gs-stepper-shell"'), true);
  assert.equal(htmlSrc.includes('id="creatorStageSpinnerOverlay"'), true);
  assert.equal(htmlSrc.includes('id="creatorPreviewEmptyCta"'), true);
  assert.equal(htmlSrc.includes('.gs70-ring-svg'), true);
  assert.equal(htmlSrc.includes('.toast-badge'), true);
  assert.equal(rendererSrc.includes("toast.dataset.toastTone = tone;"), true);
  assert.equal(rendererSrc.includes('gs72-row-removing'), true);
  assert.equal(rendererSrc.includes("stageOverlay.setAttribute('data-gs70-state', 'done')"), true);
  assert.equal(rendererSrc.includes("window.setTimeout(function () { button.classList.remove('gs-step-press'); }, 200);"), true);
});

test('Anima Quality Engine, Character Swap (#gs2Panel) typography unification & pinned creator-actionbar', () => {
  const htmlSrc = readSrc('index.html');

  assert.equal(htmlSrc.includes('id="creatorFootScroll"'), true);
  assert.equal(htmlSrc.includes('.creator-studio-foot > .creator-actionbar'), true);
  assert.equal(htmlSrc.includes('.creator-foot-scroll'), true);
  assert.equal(htmlSrc.includes('.creator-anima-quality-panel .creator-field-grid.four'), true);
  assert.equal(htmlSrc.includes('#gs2Panel .cpi-toggle strong'), true);
  assert.equal(htmlSrc.includes('background: var(--panel);'), true);
  assert.equal(htmlSrc.includes('class="creator-action-note"'), false);
  assert.equal(htmlSrc.includes('flex-wrap: nowrap;'), true);
  assert.equal(htmlSrc.includes('검출된 얼굴 영역의 디테일과 선명도를 보정합니다'), true);
});

test('UI v2: 1-row layouts, side-by-side settings log (#cpiMetaBlock), and top-right prompt copy/paste/delete tools', () => {
  const htmlSrc = readSrc('index.html');
  const mainSrc = readSrc('main.js');
  const preloadSrc = readSrc('preload.js');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('.confirm-dialog footer'), true);
  assert.equal(htmlSrc.includes('class="creator-actionbar-controls"'), true);
  assert.equal(htmlSrc.includes('grid-template-columns: minmax(86px, .65fr) minmax(0, 1.45fr) minmax(0, 1.45fr) minmax(128px, .95fr);'), true);
  assert.equal(htmlSrc.includes('id="cpiSubmitPair"'), true);
  assert.equal(htmlSrc.includes('id="cpiMetaBlock"'), true);
  assert.equal(htmlSrc.includes('.creator-prompt-mini-btn'), true);
  assert.equal(htmlSrc.includes('.creator-editor .creator-field[hidden]:has(> .creator-prompt-tools)'), true);
  assert.equal(mainSrc.includes("ipcMain.handle('prompt:paste'"), true);
  assert.equal(preloadSrc.includes("readClipboardText: () => ipcRenderer.invoke('prompt:paste')"), true);
  assert.equal(rendererSrc.includes('function bindCreatorPromptFieldTools()'), true);
  assert.equal(rendererSrc.includes("querySelectorAll('#creatorPage label.creator-field"), true);
  assert.equal(rendererSrc.includes("if ($('#cpiMetaBlock')) $('#cpiMetaBlock').hidden = !record;"), true);
});

test('Preview compare fixes file:// original URL double-encoding and integrates Motion Prompt #087 & #058', () => {
  const vm = require('node:vm');
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('Motion Prompt #087'), true);
  assert.equal(htmlSrc.includes('Motion Prompt #058'), true);
  assert.equal(htmlSrc.includes('id="creatorResultCarousel"'), true);
  assert.equal(htmlSrc.includes('id="gs87Handle"'), true);
  assert.equal(htmlSrc.includes('.creator-preview-heading > .creator-preview-actions button'), true);

  const fnMatch = rendererSrc.match(/function mingPathToFileUrl\(filePath\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'mingPathToFileUrl present');
  const ctx = vm.createContext({});
  vm.runInContext(fnMatch[0], ctx);

  assert.equal(
    ctx.mingPathToFileUrl('file:///I:/GemmaStudio_Deployment/out/Anima_original_00001_.png'),
    'file:///I:/GemmaStudio_Deployment/out/Anima_original_00001_.png'
  );
  assert.equal(
    ctx.mingPathToFileUrl('I:\\GemmaStudio_Deployment\\out\\Anima 01.png'),
    'file:///I:/GemmaStudio_Deployment/out/Anima%2001.png'
  );
});

test('Motion Prompt #094 Marquee config strip renders rich dual-track ticker and preserves fallback textContent', () => {
  const htmlSrc = readSrc('index.html');
  const rendererSrc = readSrc('renderer.js');

  assert.equal(htmlSrc.includes('Motion Prompt #094'), true);
  assert.equal(htmlSrc.includes('@keyframes gs94-marquee-scroll'), true);
  assert.equal(htmlSrc.includes('.gs94-track'), true);
  assert.equal(rendererSrc.includes("compare.classList.add('gs94-marquee')"), true);
  assert.equal(rendererSrc.includes("compare.style.setProperty('--gs94-dur'"), true);
});
