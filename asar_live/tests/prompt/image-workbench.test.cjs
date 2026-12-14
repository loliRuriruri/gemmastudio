'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const srcDir = path.resolve(__dirname, '..', '..', 'src');
const Core = require(path.join(srcDir, 'image-analysis-core'));
const MainWorkbench = require(path.join(srcDir, 'image-workbench-main'));

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeTestPngWithText(textKey = 'parameters', textValue = '1girl, blue hair, Seed: 12345') {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(2, 0);
  ihdrData.writeUInt32BE(2, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB
  const rawScan = Buffer.from([0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  const idatData = zlib.deflateSync(rawScan);
  const textData = Buffer.from(`${textKey}\0${textValue}`, 'latin1');
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdrData),
    pngChunk('tEXt', textData),
    pngChunk('IDAT', idatData),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

test('image-analysis-core parses structured JSON, recomposes 3 formats by checked parts, and strips style clauses', () => {
  const raw = '```json\n' + JSON.stringify({
    korean_concept: '해변에 서 있는 푸른 머리 소녀, 전체적으로 애니메이션 스타일로 그려져 있습니다.',
    parts: {
      character: { tags: '1girl, blue_hair, blue_eyes', sentence: 'A girl with long blue hair and blue eyes.', extra: 'fluttering bangs' },
      outfit: { tags: 'white_dress, straw_hat', sentence: 'She wears a breezy white sundress and a straw hat.', extra: '' },
      pose: { tags: 'smiling, looking_at_viewer', sentence: 'She smiles warmly toward the viewer.', extra: '' },
      view: { tags: 'cowboy_shot, eye_level', sentence: 'Medium cowboy shot at eye level.', extra: '' },
      background: { tags: 'beach, ocean, blue_sky', sentence: 'Sunny beach with sparkling ocean waves.', extra: '' },
      mood: { tags: 'anime_style, warm_lighting', sentence: 'Warm golden afternoon glow rendered in anime style.', extra: '' }
    }
  }) + '\n```';

  const fields = Core.parseStructuredAnalysis(raw);
  assert.equal(fields.parts.character.tags, '1girl, blue_hair, blue_eyes');

  const full = Core.composeFormats(fields, Core.PARTS, { excludeStyle: false });
  assert.match(full.tag, /1girl, blue hair, blue eyes/);
  assert.match(full.tag, /white dress/);
  assert.match(full.tag, /anime style/);
  assert.match(full.natural, /breezy white sundress/);
  assert.match(full.hybrid, /fluttering bangs/);

  const subset = Core.composeFormats(fields, ['character', 'outfit'], { excludeStyle: true });
  assert.match(subset.tag, /blue hair/);
  assert.doesNotMatch(subset.tag, /beach/);
  assert.doesNotMatch(subset.tag, /anime style/);
  assert.doesNotMatch(subset.koreanConcept, /애니메이션 스타일로 그려져 있습니다/);
});

test('image-analysis-core computes aspect-matched 8x sizes and WD fallback buckets', () => {
  const aspect = Core.computeAspectSizes(832, 1216);
  assert.equal(aspect.orientation, '세로');
  assert.equal(aspect.ratioLabel, '2:3');
  for (const p of aspect.presets) {
    assert.equal(p.width % 8, 0);
    assert.equal(p.height % 8, 0);
    assert.ok(p.height > p.width);
  }

  const fallback = Core.buildFallbackFieldsFromTags([
    { name: '1girl' },
    { name: 'red dress' },
    { name: 'sitting' },
    { name: 'from above' },
    { name: 'forest' },
    { name: 'moonlight' }
  ]);
  assert.match(fallback.parts.character.tags, /1girl/);
  assert.match(fallback.parts.outfit.tags, /red dress/);
  assert.match(fallback.parts.pose.tags, /sitting/);
  assert.match(fallback.parts.view.tags, /from above/);
  assert.match(fallback.parts.background.tags, /forest/);
  assert.match(fallback.parts.mood.tags, /moonlight/);
});

test('image-workbench-main strips or preserves PNG metadata chunks and avoids overwriting originals', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wb-test-'));
  try {
    const srcPng = makeTestPngWithText('parameters', 'secret prompt Seed: 777');
    const srcPath = path.join(tmpDir, 'sample.png');
    fs.writeFileSync(srcPath, srcPng);

    const stripped = MainWorkbench.stripOrKeepPngMetadata(srcPng, srcPath, false);
    assert.ok(!stripped.includes(Buffer.from('tEXt')), 'tEXt chunk should be stripped');
    assert.ok(!stripped.includes(Buffer.from('secret prompt')), 'prompt text should be removed');

    const freshPng = makeTestPngWithText('other', 'clean');
    const strippedFresh = MainWorkbench.stripOrKeepPngMetadata(freshPng, '', false);
    const restored = MainWorkbench.stripOrKeepPngMetadata(strippedFresh, srcPath, true);
    assert.ok(restored.includes(Buffer.from('tEXt')), 'tEXt chunk should be preserved when keepMetadata=true');
    assert.ok(restored.includes(Buffer.from('secret prompt')));

    const first = MainWorkbench.resolveDerivedSavePath(fs, path, srcPath, 'crop', tmpDir);
    assert.equal(path.basename(first), 'sample_crop.png');
    fs.writeFileSync(first, stripped);
    const second = MainWorkbench.resolveDerivedSavePath(fs, path, srcPath, 'crop', tmpDir);
    assert.equal(path.basename(second), 'sample_crop_2.png');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('image-workbench-main records store persists, protects favorites, and enforces keep limit', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-wb-rec-'));
  try {
    const store = MainWorkbench.createAnalysisRecordsStore({ fs, path, baseDir: tmpDir });
    const thumb = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    const r1 = store.addOrUpdateRecord({ digest: 'd1', name: 'one.png', fields: { korean_concept: '첫 번째' } }, thumb);
    const r2 = store.addOrUpdateRecord({ digest: 'd2', name: 'two.png', fields: { korean_concept: '두 번째' } }, thumb);
    const r3 = store.addOrUpdateRecord({ digest: 'd3', name: 'three.png', fields: { korean_concept: '세 번째' } }, thumb);

    store.setStar(r1.id, true);
    assert.throws(() => store.remove(r1.id), /즐겨찾기/);

    const trimmed = store.setKeepLimit(1);
    const ids = trimmed.entries.map(e => e.id);
    assert.ok(ids.includes(r1.id), 'starred record must survive trim');
    assert.ok(ids.includes(r3.id), 'newest non-starred record stays');
    assert.ok(!ids.includes(r2.id), 'older non-starred record trimmed');

    const cleared = store.clearNonStarred();
    assert.equal(cleared.entries.length, 1);
    assert.equal(cleared.entries[0].id, r1.id);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('index.html, preload.js, main.js, and renderer.js include workbench integration', () => {
  const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');
  const preload = fs.readFileSync(path.join(srcDir, 'preload.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
  const uiJs = fs.readFileSync(path.join(srcDir, 'image-workbench-ui.js'), 'utf8');
  const workerPy = fs.readFileSync(path.join(srcDir, 'image_tools_worker.py'), 'utf8');

  assert.match(html, /image-workbench\.css/);
  assert.match(html, /image-analysis-core\.js/);
  assert.match(html, /img2img-workflow\.js/);
  assert.match(html, /image-workbench-ui\.js/);
  assert.match(preload, /workbench:\s*\{/);
  assert.match(preload, /workbench:analyze-image/);
  assert.match(preload, /workbench:bg-remove/);
  assert.match(preload, /workbench:upscale/);
  assert.match(preload, /workbench:img2img-run/);
  assert.match(preload, /workbench:img2img-catalog/);
  assert.match(preload, /workbench:img2img-compose-prompt/);
  assert.match(mainJs, /registerImageWorkbenchIpc/);
  assert.match(mainJs, /QwenWorkflow:\s*Qwen\b/);
  assert.doesNotMatch(mainJs, /\n\s*QwenWorkflow,\r?\n/);
  assert.match(mainJs, /queueCreatorGraph/);
  assert.match(rendererJs, /GemmaImageWorkbench\?\.handleImageLeftClick/);
  assert.match(rendererJs, /GemmaImageWorkbench\?\.openContextMenu/);
  assert.match(rendererJs, /window\.GemmaRendererHooks/);
  assert.match(uiJs, /openImg2ImgStudio/);
  assert.match(uiJs, /applyClientTidyToRgba/);
  assert.match(workerPy, /def _place\(/);
  assert.match(workerPy, /--raw-alpha-out/);
});

test('img2img-workflow computes TagCanvas-style presets, size plans, prompt combination, and ComfyUI graphs', () => {
  const Img2Img = require(path.join(srcDir, 'img2img-workflow.js'));
  const FineV4 = require(path.join(srcDir, 'finev4-workflow.js'));

  // Model family detection & presets
  const moss = Img2Img.detectModelFamily('moss_image_sft_int8_convrot.safetensors');
  assert.equal(moss.family, 'moss');
  assert.equal(moss.dialect, 'natural');
  assert.equal(moss.sampler, 'euler');

  const anima = Img2Img.detectModelFamily('anima-base-v1.0.safetensors');
  assert.equal(anima.family, 'anima');
  assert.equal(anima.dialect, 'tag');
  assert.equal(anima.steps, 30);

  const refineNat = Img2Img.purposePreset('refine', 'natural');
  assert.equal(refineNat.defaultDenoise, 0.40);
  const refineTag = Img2Img.purposePreset('refine', 'tag');
  assert.equal(refineTag.defaultDenoise, 0.25);

  // Size plans
  const smallPlan = Img2Img.computeSizePlan({ origWidth: 832, origHeight: 1216, sizeChoice: 'small_upscale', purpose: 'refine' });
  assert.equal(smallPlan.isSmall, true);
  assert.equal(smallPlan.needsHiresPass, false);
  assert.equal(smallPlan.finalWidth, 832);
  assert.equal(smallPlan.finalHeight, 1216);

  const largeHires = Img2Img.computeSizePlan({ origWidth: 1600, origHeight: 2048, sizeChoice: 'small_upscale', upscaleMode: 'hires', purpose: 'restyle' });
  assert.equal(largeHires.isSmall, false);
  assert.equal(largeHires.needsHiresPass, true);
  assert.ok(largeHires.drawWidth < largeHires.finalWidth);

  const inpaintPlan = Img2Img.computeSizePlan({ origWidth: 1600, origHeight: 1600, sizeChoice: 'small', purpose: 'inpaint' });
  assert.equal(inpaintPlan.drawWidth, 1600);
  assert.equal(inpaintPlan.needsHiresPass, false);

  // Prompt combining (TagCanvas (tag:1.2) emphasis + removeTags)
  assert.equal(
    Img2Img.combinePrompts('1girl, silver hair', '1girl, blue eyes, silver_hair', 'tag'),
    '(1girl:1.2), (silver hair:1.2), blue eyes'
  );
  assert.equal(
    Img2Img.combinePrompts('rain, overcast sky', '1girl, cafe, sunny, clear_sky', 'tag', ['sunny', 'clear_sky']),
    '(rain:1.2), (overcast sky:1.2), 1girl, cafe'
  );
  assert.equal(Img2Img.combinePrompts('warm sunset lighting', 'sitting in a red chair', 'natural'), 'warm sunset lighting. sitting in a red chair');

  // MOSS 2-pass hires graph
  const hiresRes = Img2Img.buildImg2ImgGraph({
    purpose: 'refine',
    modelName: 'moss_image_sft_int8_convrot.safetensors',
    origWidth: 1536,
    origHeight: 1536,
    sizeChoice: 'small_upscale',
    upscaleMode: 'hires',
    upscaler: '4x-UltraSharp.pth',
    prompt: 'portrait in warm light'
  }, { uploadedImage: 'src.png', prefix: 'Test/Img2Img' });
  assert.equal(hiresRes.graph['20'].class_type, 'UpscaleModelLoader');
  assert.equal(hiresRes.graph['24'].class_type, 'KSampler');
  assert.equal(hiresRes.graph['9'].inputs.images[0], '25');

  // Anima inpaint mask graph
  const inpaintRes = Img2Img.buildImg2ImgGraph({
    purpose: 'inpaint',
    modelName: 'anima-base-v1.0.safetensors',
    origWidth: 1024,
    origHeight: 1024,
    prompt: 'silver hair',
    denoise: 0.72
  }, { uploadedImage: 'src.png', uploadedMask: 'mask.png', prefix: 'Test/Inpaint' });
  assert.equal(inpaintRes.graph['17'].class_type, 'ImageToMask');
  assert.equal(inpaintRes.graph['18'].class_type, 'SetLatentNoiseMask');
  assert.equal(inpaintRes.graph['19'].class_type, 'ImageCompositeMasked');
  assert.equal(inpaintRes.graph['9'].inputs.images[0], '19');

  // Real FineV4 delegation honors inpaintDenoise
  const realRes = Img2Img.buildImg2ImgGraph({
    purpose: 'inpaint',
    modelName: 'krea2_turbo_int8_convrot.safetensors',
    origWidth: 1024,
    origHeight: 1024,
    prompt: 'smiling face',
    denoise: 0.65
  }, { uploadedImage: 'src.png', uploadedMask: 'mask.png', prefix: 'Test/Real', fineV4: FineV4 });
  assert.equal(realRes.family, 'real');
  assert.ok(realRes.graph && Object.keys(realRes.graph).length > 0);
});

test('img2img-workflow handles MossYume/NoctQ detection, Korean prompt translation helpers, and catalog filtering', () => {
  const Img2Img = require(path.join(srcDir, 'img2img-workflow.js'));

  const yume = Img2Img.detectModelFamily('MossYume_v02_int8_convrot.safetensors');
  assert.equal(yume.family, 'moss');
  assert.equal(yume.dialect, 'natural');
  assert.equal(yume.sampler, 'er_sde');
  assert.equal(yume.steps, 30);
  assert.equal(yume.cfg, 4.0);

  const noctq = Img2Img.detectModelFamily('NoctQ_V4_int8_convrot.safetensors');
  assert.equal(noctq.family, 'qwen');
  assert.equal(noctq.dialect, 'natural');

  assert.equal(Img2Img.hasKorean('배경에 비가옴'), true);
  assert.equal(Img2Img.hasKorean('1girl, cafe, raining outside'), false);

  const tagMsgs = Img2Img.buildPromptComposeMessages({
    originalPrompt: '1girl, solo, cafe, sunny',
    changeRequest: '배경에 비가옴',
    purpose: 'restyle',
    dialect: 'tag',
    modelName: 'anima-base-v1.0.safetensors'
  });
  assert.equal(tagMsgs.length, 2);
  assert.match(tagMsgs[0].content, /Danbooru/i);
  assert.match(tagMsgs[1].content, /배경에 비가옴/);

  const natMsgs = Img2Img.buildPromptComposeMessages({
    originalPrompt: 'a girl sitting in a sunlit cafe',
    changeRequest: '배경에 비가옴',
    purpose: 'refine',
    dialect: 'natural',
    modelName: 'moss_image_sft_int8_convrot.safetensors'
  });
  assert.match(natMsgs[0].content, /natural-language/i);

  assert.equal(
    Img2Img.sanitizeComposedPrompt('<think>reasoning</think>\n```text\nPrompt: "1girl, cafe, rain"\n```'),
    '1girl, cafe, rain'
  );

  const filtered = MainWorkbench.filterImg2ImgCatalogEntries({
    moss: [
      { name: 'moss_image_sft_int8_convrot.safetensors', isDefault: true },
      { name: 'MossYume_v02_int8_convrot.safetensors', isDefault: false },
      { name: 'ming_image_0.2_design_int8_convrot.safetensors', isDefault: false },
      { name: 'minimax_h3_ref2va_pruned_int8_convrot.safetensors', isDefault: false },
      { name: 'rt_detr_v4-x-hgnet_fp16.safetensors', isDefault: false }
    ],
    anima: [
      { name: 'anima-base-v1.0.safetensors', isDefault: true },
      { name: 'anima-aesthetic-v1.1.safetensors', isDefault: false }
    ],
    real: [
      { name: 'krea2_turbo_int8_convrot.safetensors', isDefault: true },
      { name: '10Eros_Max_h3_TURBO-hybrid_beta5_int8.safetensors', isDefault: false },
      { name: 'Sulphur3_10ErosMax_realism_int8.safetensors', isDefault: false }
    ],
    qwen: [
      { name: 'qwen_image_2.1_int8_convrot.safetensors', isDefault: true },
      { name: 'NoctQ_V4_int8_convrot.safetensors', isDefault: false }
    ]
  });

  const names = filtered.map(x => x.name);
  assert.deepEqual(names, [
    'moss_image_sft_int8_convrot.safetensors',
    'MossYume_v02_int8_convrot.safetensors',
    'anima-base-v1.0.safetensors',
    'krea2_turbo_int8_convrot.safetensors',
    'qwen_image_2.1_int8_convrot.safetensors',
    'NoctQ_V4_int8_convrot.safetensors'
  ]);
  assert.equal(filtered.find(x => x.name === 'NoctQ_V4_int8_convrot.safetensors')?.family, 'qwen');
});

test('img2img-workflow parity: 18 STYLE_CHIPS, RESIZE_MODES, styleOf, Refiner, Outpaint fill, DynamicPrompts, and UI parity', () => {
  const Img2Img = require(path.join(srcDir, 'img2img-workflow.js'));
  const DynamicPrompts = require(path.join(srcDir, 'dynamic-prompts.js'));
  const uiJs = fs.readFileSync(path.join(srcDir, 'image-workbench-ui.js'), 'utf8');

  assert.equal(Img2Img.STYLE_CHIPS.length, 18);
  assert.equal(Img2Img.styleChipText('수채화', 'tag'), 'watercolor_(medium)');
  assert.equal(Img2Img.styleChipText('수채화', 'natural'), 'watercolor painting');

  assert.deepEqual(Img2Img.RESIZE_MODES.map(m => m.id), ['just_resize', 'crop', 'fill', 'preserve']);

  const extractedStyle = Img2Img.styleOf('masterpiece, best quality, 1girl, cafe, sunny, watercolor_(medium), by alice');
  assert.match(extractedStyle, /masterpiece/);
  assert.match(extractedStyle, /watercolor_\(medium\)/);
  assert.match(extractedStyle, /by alice/);
  assert.doesNotMatch(extractedStyle, /1girl|cafe|sunny/);

  const inpaintAns = Img2Img.parsePromptComposeAnswer(
    '{"add": ["long_silver_hair"], "gone": ["brown_hair"], "repaint": true}',
    { originalPrompt: 'masterpiece, 1girl, brown_hair, watercolor_(medium)', dialect: 'tag', purpose: 'inpaint' }
  );
  assert.equal(inpaintAns.repaint, true);
  assert.match(inpaintAns.prompt, /\(long_silver_hair:1\.2\)/);
  assert.match(inpaintAns.prompt, /watercolor_\(medium\)/);
  assert.doesNotMatch(inpaintAns.prompt, /brown_hair/);

  const tagAns = Img2Img.parsePromptComposeAnswer(
    '{"add": ["rain", "wet_window"], "remove": ["sunny"]}',
    { originalPrompt: '1girl, cafe, sunny', dialect: 'tag', purpose: 'restyle' }
  );
  assert.equal(tagAns.prompt, '(rain:1.2), (wet_window:1.2), 1girl, cafe');

  const natAns = Img2Img.parsePromptComposeAnswer(
    '{"prompt": "A girl sitting in a cozy cafe while rain falls outside."}',
    { dialect: 'natural', purpose: 'restyle' }
  );
  assert.equal(natAns.prompt, 'A girl sitting in a cozy cafe while rain falls outside.');

  // Refiner 2-pass KSamplerAdvanced graph
  const refinerBuilt = Img2Img.buildImg2ImgGraph({
    purpose: 'restyle',
    modelName: 'moss_image_sft_int8_convrot.safetensors',
    origWidth: 1024,
    origHeight: 1024,
    steps: 20,
    samplingAuto: false,
    denoise: 0.6,
    refinerEnabled: true,
    refinerModel: 'MossYume_v02_int8_convrot.safetensors',
    refinerSwitch: 0.8,
    prompt: '{warm|cool} lighting portrait'
  }, { uploadedImage: 'src.png', prefix: 'Test/Refiner', dynamicPrompts: DynamicPrompts });
  assert.equal(refinerBuilt.graph['7'].class_type, 'KSamplerAdvanced');
  assert.equal(refinerBuilt.graph['7b'].class_type, 'KSamplerAdvanced');
  assert.equal(refinerBuilt.graph['26'].class_type, 'UNETLoader');
  assert.equal(refinerBuilt.graph['26'].inputs.unet_name, 'MossYume_v02_int8_convrot.safetensors');
  assert.ok(/warm|cool/.test(refinerBuilt.usedPrompt));
  assert.doesNotMatch(refinerBuilt.usedPrompt, /\{warm\|cool\}/);

  // Resize fill -> ImagePadForOutpaint when target differs
  const fillBuilt = Img2Img.buildImg2ImgGraph({
    purpose: 'restyle',
    modelName: 'anima-base-v1.0.safetensors',
    origWidth: 1248,
    origHeight: 832,
    targetWidth: 1024,
    targetHeight: 1024,
    resizeMode: 'fill',
    prompt: '1girl'
  }, { uploadedImage: 'src.png', prefix: 'Test/Fill' });
  assert.equal(fillBuilt.graph['13b'].class_type, 'ImagePadForOutpaint');

  // UI completeness checks
  assert.match(uiJs, /wbI2IStyleChipsGrid/);
  assert.match(uiJs, /wbI2IMaskedContent/);
  assert.match(uiJs, /wbI2IRefinerModelSelect/);
  assert.match(uiJs, /wbI2IToolWand/);
  assert.match(uiJs, /wbI2IPickFigureBtn/);
  assert.match(uiJs, /openImg2ImgHelpDialog/);
  assert.match(uiJs, /늘려 맞추기 \(Just resize\)/);
  assert.match(uiJs, /채워서 맞추기 \(Resize and fill\)/);
});

test('model descriptions, catalog enrichment, dialog tag autocomplete, and hidden CSS override', () => {
  const Img2Img = require(path.join(srcDir, 'img2img-workflow.js'));
  const acText = fs.readFileSync(path.join(srcDir, 'booru-autocomplete.js'), 'utf8');
  const uiText = fs.readFileSync(path.join(srcDir, 'image-workbench-ui.js'), 'utf8');
  const cssText = fs.readFileSync(path.join(srcDir, 'image-workbench.css'), 'utf8');

  for (const [name, expectedFamily, expectedTag] of [
    ['moss_image_sft_int8_convrot.safetensors', 'moss', /자연어/],
    ['MossYume_v02_int8_convrot.safetensors', 'moss', /ER-SDE/],
    ['anima-turbo-v1.2b.safetensors', 'anima', /중립/],
    ['anima-base-v1.0.safetensors', 'anima', /Danbooru/],
    ['krea2_coloss_turbo_nsfw_int8_convrot.safetensors', 'real', /성인/],
    ['NoctQ_V4_int8_convrot.safetensors', 'qwen', /야경/],
    ['qwen-image-2.1-UC-int8_convrot.safetensors', 'qwen', /무검열/]
  ]) {
    const desc = Img2Img.describeModel(name);
    assert.equal(desc.family, expectedFamily);
    assert.match(desc.shortTag, expectedTag);
    assert.ok(desc.summary.length > 10);
    assert.ok(desc.bestFor.length > 5);
  }

  const enriched = MainWorkbench.filterImg2ImgCatalogEntries({
    anima: [{ name: 'anima-turbo-v1.2b.safetensors', isDefault: false }]
  });
  assert.equal(enriched.length, 1);
  assert.match(enriched[0].label, /중립 애니 화풍/);
  assert.ok(enriched[0].bestFor);

  assert.match(acText, /popupId/);
  assert.match(acText, /mountEl/);
  assert.match(acText, /destroy:/);
  assert.match(acText, /textarea\.tagName === 'INPUT'/);

  assert.match(uiText, /wbI2IBooruAc/);
  assert.match(uiText, /wbI2IModelGuide/);
  assert.match(uiText, /refreshActiveStyleChips/);
  assert.match(uiText, /wbI2IAutoTranslateChk/);
  assert.doesNotMatch(uiText, /\(chgTrim && !sendPromptDirty\)/);
  assert.match(cssText, /\.wb-i2i-section\[hidden\]/);
  assert.match(cssText, /\.wb-i2i-model-guide/);
  assert.match(cssText, /\.wb-viewer-hud[\s\S]*top:\s*50px/);
  assert.match(cssText, /-webkit-app-region:\s*no-drag/);

  // UI/UX audit + Lucian #433/#429/#412 regressions
  const rendererText = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
  const stylesText = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
  assert.match(cssText, /\.wb-i2i-purpose-grid[\s\S]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(cssText, /\.wb-bg-toolbar/);
  assert.match(cssText, /\.wb-cmp-pick-row/);
  assert.match(uiText, /wb-i2i-model-tip-btn/);
  assert.match(uiText, /<span>🎨<\/span><strong>img2img<\/strong><small>다시 그리기<\/small>/);
  assert.match(rendererText, /closest\?\.\('dialog\[open\]'\)/);
  assert.match(stylesText, /u433-bounce/);
  assert.match(acText, /gs-booru-ac-pill/);
  assert.match(acText, /gs-booru-ac-enter/);
  assert.match(uiText, /wbViewerMenuCard/);
  assert.match(cssText, /\.u412-viewer/);
});

test('image-analysis character search, natural-language rewrite prompts, <think> stripping, and IPC wiring', () => {
  const uiText = fs.readFileSync(path.join(srcDir, 'image-workbench-ui.js'), 'utf8');
  const mainWbText = fs.readFileSync(path.join(srcDir, 'image-workbench-main.js'), 'utf8');
  const mainJsText = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');

  // 1. <think> block stripping before JSON extraction
  const thoughtReply = '<think>thinking about silver hair</think>\n{"korean_concept":"은발 소녀","parts":{"character":{"tags":"silver_hair, red_eyes","sentence":"A girl with silver hair and red eyes.","extra":""}}}';
  const parsedThought = Core.parseStructuredAnalysis(thoughtReply);
  assert.equal(parsedThought.korean_concept, '은발 소녀');
  assert.match(parsedThought.parts.character.tags, /silver_hair/);

  // 2. Named character + offline appearance traits prompt construction & deduped escaped characterTag
  const namedMsgs = Core.buildCharacterRewriteMessages(parsedThought, {
    name: '젠틸돈나',
    tag: 'gentildonna_(umamusume)',
    work: 'umamusume',
    appearanceTraits: ['brown hair', 'horse ears', 'red eyes']
  });
  assert.equal(namedMsgs.length, 2);
  assert.match(namedMsgs[1].content, /gentildonna_\(umamusume\)/);
  assert.match(namedMsgs[1].content, /brown hair, horse ears, red eyes/);

  const deduped = Core.composeFormats({
    korean_concept: '젠틸돈나',
    parts: {
      character: { tags: 'gentildonna \\(umamusume\\), 1girl, brown_hair', sentence: 'Gentildonna.', extra: '' }
    }
  }, ['character'], { characterTag: 'gentildonna_(umamusume)' });
  assert.equal(deduped.tag.match(/gentildonna/gi)?.length, 1);

  // 3. Natural-language Korean description rewrite instruction
  const natMsgs = Core.buildCharacterRewriteMessages(parsedThought, { name: '은발 적안 고양이귀 메이드' });
  assert.match(natMsgs[1].content, /자연어|natural-language/i);
  assert.match(natMsgs[1].content, /Danbooru/i);

  // 4. UI uses booruDb.search instead of broken searchDanbooruTagsV2, backend resolves booruTagDb + ensureVisionReady
  assert.match(uiText, /booruDb\?\.search/);
  assert.doesNotMatch(uiText, /searchDanbooruTagsV2/);
  assert.match(mainWbText, /booruTagDb\.search/);
  assert.match(mainWbText, /ensureVisionReady/);
  assert.match(mainJsText, /resolveCharacterAppearance:/);
});
