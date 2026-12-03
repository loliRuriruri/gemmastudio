'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');

const Ming = require(path.join(srcDir, 'ming-workflow.js'));
const ModelPresets = require(path.join(srcDir, 'model-presets.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));
const PromptExtractor = require(path.join(srcDir, 'prompt-extractor.js'));
const CreatorEstimates = require(path.join(srcDir, 'creator-estimates.js'));

const rendererSource = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeTestPng(width, height, colorType, pixelAt) {
  const channels = colorType === 6 ? 4 : 3;
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * channels);
    row[0] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = pixelAt(x, y);
      const off = 1 + x * channels;
      row[off] = px[0];
      row[off + 1] = px[1];
      row[off + 2] = px[2];
      if (channels === 4) row[off + 3] = px[3] ?? 255;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const idat = zlib.deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

function validFigmaJson(overrides = {}) {
  const payload = {
    canvas_settings: {
      aspect_ratio: '1:1, 1024 × 1024 px',
      ambient_lighting: 'Soft diffused morning daylight from top-left',
      image_style: 'clean editorial tea studio poster with matte paper texture',
      ...(overrides.canvas_settings || {})
    },
    layers: overrides.layers || [
      {
        description: 'Warm ivory paper background with subtle grain',
        coordinates: 'cx: 0.500, cy: 0.500, w: 1.000, h: 1.000',
        hierarchy_and_relation: 'base layer behind all elements',
        color_specs: ['#F7F3EA']
      },
      {
        description: 'Bold headline reading "SPRING TEA STUDIO" centered near top',
        coordinates: 'cx: 0.500, cy: 0.180, w: 0.720, h: 0.140',
        hierarchy_and_relation: 'top primary heading above ceramic cup',
        color_specs: ['#1E2D24']
      }
    ]
  };
  return JSON.stringify(payload);
}

test('Ming workflow builds verified ComfyUI local graphs for T2I, Edit, and Design Layer', () => {
  const t2i = Ming.build({
    mode: 'text',
    prompt: 'A minimalist poster with "SPRING TEA"',
    transparentBg: true,
    size: '1024x1024',
    steps: 12,
    sampler: 'euler',
    scheduler: 'simple',
    baseShift: 0.5,
    maxShift: 1.15
  });
  assert.equal(t2i.mode, 'text');
  assert.equal(t2i.width, 1024);
  assert.equal(t2i.height, 1024);
  assert.equal(t2i.guider, 'BasicGuider');
  assert.equal(t2i.graph['1'].class_type, 'UNETLoader');
  assert.equal(t2i.graph['1'].inputs.unet_name, 'ming_image_0.2_design_int8_convrot.safetensors');
  assert.equal(t2i.graph['2'].inputs.clip_name, 'ming_image_0.2_ling_mini_2.0_int8_convrot.safetensors');
  assert.equal(t2i.graph['2'].inputs.type, 'qwen_image');
  assert.equal(t2i.graph['3'].inputs.vae_name, 'ming_image_vae_bf16.safetensors');
  assert.equal(t2i.graph['5'].class_type, 'ModelAttentionBackend');
  assert.equal(t2i.graph['6'].class_type, 'ModelSamplingFlux');
  assert.equal(t2i.graph['6'].inputs.base_shift, 0.5);
  assert.equal(t2i.graph['6'].inputs.max_shift, 1.15);
  assert.equal(t2i.graph['7'].inputs.steps, 12);
  assert.equal(t2i.graph['7'].inputs.scheduler, 'simple');
  assert.equal(t2i.graph['8'].class_type, 'KSamplerSelect');
  assert.equal(t2i.graph['8'].inputs.sampler_name, 'euler');
  assert.match(t2i.graph['4'].inputs.text, /^RGBA, 4-channel, transparent background\./);
  // Dedup check: do not double-stack prefix
  const twice = Ming.applyTransparentPrefix('transparent canvas, not white, not checkerboard. green mug', true);
  assert.equal((twice.match(/RGBA, 4-channel, transparent background/g) || []).length, 1);

  const highRes = Ming.build({ mode: 'text', prompt: 'Poster design', size: '2048x2048' });
  assert.equal(highRes.width, 2048);
  assert.equal(highRes.height, 2048);

  const edit = Ming.build({
    mode: 'image',
    prompt: 'Change teapot to cobalt blue reading "BLUE TEA"',
    sampler: 'lcm'
  }, 'CreatorHub/Ming', ['ref1.png', 'ref2.png']);
  assert.equal(edit.mode, 'image');
  assert.equal(edit.graph['8'].class_type, 'SamplerLCM');
  assert.equal(edit.graph['21'].class_type, 'JoinImageWithAlpha');
  assert.equal(edit.graph['23'].class_type, 'JoinImageWithAlpha');
  assert.equal(edit.graph['4'].class_type, 'TextEncodeMingImageEdit');
  assert.deepEqual(edit.graph['4'].inputs['images.image_1'], ['21', 0]);
  assert.deepEqual(edit.graph['4'].inputs['images.image_2'], ['23', 0]);

  const layer = Ming.build({
    mode: 'layer',
    prompt: 'Decompose poster into transparent foreground layers',
    layers: 6,
    cfg: 2.0,
    size: '640x480'
  }, 'CreatorHub/Ming', 'poster.png');
  assert.equal(layer.mode, 'layer');
  assert.equal(layer.guider, 'CFGGuider');
  assert.equal(layer.layers, 6);
  assert.equal(layer.graph['1'].inputs.unet_name, 'ming_image_0.2_design_layer_int8_convrot.safetensors');
  assert.equal(layer.graph['2'].inputs.clip_name, 'ming_image_0.2_ling_mini_2.0_layer_int8_convrot.safetensors');
  assert.equal(layer.graph['10'].class_type, 'CFGGuider');
  assert.equal(layer.graph['10'].inputs.cfg, 2.0);
  assert.equal(layer.graph['11'].class_type, 'EmptyQwenImageLayeredLatentImage');
  assert.equal(layer.graph['11'].inputs.layers, 6);
  assert.equal(layer.graph['12b'].class_type, 'LatentCutToBatch');
  assert.equal(layer.graph['12b'].inputs.dim, 't');
  assert.equal(layer.graph['12b'].inputs.slice_size, 1);

  // Malformed structured JSON must throw cleanly before queue
  assert.throws(() => Ming.build({ mode: 'text', structuredJson: true, prompt: '{"canvas_settings": {' }), /JSON/);
});

test('Ming Figma JSON contract validates coordinates, HEX colors, verbatim quotes, and MOSS safety isolation', () => {
  const jsonText = validFigmaJson();
  const parsed = PromptContract.interpretWriterContent(
    JSON.stringify({ prompt: jsonText }),
    { route: 'ming', structuredJson: true, sourceText: '포스터 제목에 "SPRING TEA STUDIO" 넣어줘', requireSourceQuotes: true }
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.via, 'llm');
  const obj = JSON.parse(parsed.payload.prompt);
  assert.deepEqual(obj.layers[1].color_specs, ['#1E2D24']);

  // Direct Figma JSON object (without prompt wrapper) is also supported
  const directParsed = PromptContract.interpretWriterContent(
    jsonText,
    { route: 'ming', structuredJson: true, sourceText: '"SPRING TEA STUDIO"', requireSourceQuotes: true }
  );
  assert.equal(directParsed.ok, true);
  assert.equal(JSON.parse(directParsed.payload.prompt).layers.length, 2);

  // Out-of-bounds coordinates fail cleanly
  const badBounds = validFigmaJson({
    layers: [{
      description: 'Out of bounds box',
      coordinates: 'cx: 1.400, cy: 0.500, w: 0.400, h: 0.400',
      hierarchy_and_relation: 'foreground element',
      color_specs: ['#FFFFFF']
    }]
  });
  const badRes = PromptContract.validateMingSchema(badBounds, { requireValidJson: true });
  assert.equal(badRes.ok, false);
  assert.match(badRes.errors.join(' '), /좌표|범위|bounds|out/i);

  // Quoted text missing from Figma JSON fails contract
  const missingQuote = PromptContract.interpretWriterContent(
    JSON.stringify({ prompt: validFigmaJson() }),
    { route: 'ming', structuredJson: true, sourceText: '"봄 차 스튜디오" 문구를 크게 넣어줘', requireSourceQuotes: true }
  );
  assert.equal(missingQuote.ok, false);

  // Fence repair strips markdown wrapper cleanly when JSON is valid
  const fenced = PromptContract.repairMingSchema('```json\n' + validFigmaJson() + '\n```', {
    requireSourceQuotes: true,
    sourceText: '"SPRING TEA STUDIO"'
  });
  assert.equal(fenced.ok, true);

  // analyzeManualEdits must NOT strip Ming structured JSON via splitMossJsonSuffix
  const editCheck = PromptContract.analyzeManualEdits(jsonText, jsonText);
  assert.equal(editCheck.replacedAll, false);
  assert.equal(editCheck.jsonEdited, false);
  const modifiedJson = jsonText.replace('#F7F3EA', '#FAF7F0');
  const editedCheck = PromptContract.analyzeManualEdits(jsonText, modifiedJson);
  assert.equal(editedCheck.replacedAll, false);
  assert.equal(editedCheck.jsonEdited, true);

  // Cache keys invalidate cleanly when Ming format, transparentBg, digest, regions, or size change
  const baseCfg = {
    kind: 'ming', mode: 'text', safety: 'sfw', fidelity: 'balanced',
    mingFormat: 'natural', transparentBg: false, sourceImageDigest: 'a1', mingRegions: '', mingSize: '1024x1024'
  };
  for (const [patch, reason] of [
    [{ mingFormat: 'json' }, 'mingFormat'],
    [{ transparentBg: true }, 'transparentBg'],
    [{ sourceImageDigest: 'b2' }, 'sourceImageDigest'],
    [{ mingRegions: 'top header' }, 'mingRegions'],
    [{ mingSize: '2048x2048' }, 'mingSize']
  ]) {
    const diff = PromptContract.diffConversionConfigs(baseCfg, { ...baseCfg, ...patch });
    assert.equal(diff.stale, true, `Expected stale for ${reason}`);
    assert.ok(diff.reasons.includes(reason), `Missing reason ${reason}`);
  }
});

test('Pure-JS PNG RGBA verifier never mislabels RGB or opaque RGBA as transparent and measures layer recomposite MAE', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ming-rgba-'));
  try {
    const rgbaTrans = path.join(dir, 'rgba_trans.png');
    const rgbaOpaque = path.join(dir, 'rgba_opaque.png');
    const rgbOnly = path.join(dir, 'rgb_only.png');
    const bgLayer = path.join(dir, 'bg.png');
    const fgLayer = path.join(dir, 'fg.png');

    // Composite: left half green [0, 200, 0], right half blue [0, 0, 200]
    fs.writeFileSync(rgbaOpaque, encodeTestPng(8, 8, 6, (x) => (x < 4 ? [0, 200, 0, 255] : [0, 0, 200, 255])));
    fs.writeFileSync(rgbOnly, encodeTestPng(8, 8, 2, (x) => (x < 4 ? [0, 200, 0] : [0, 0, 200])));
    fs.writeFileSync(bgLayer, encodeTestPng(8, 8, 6, () => [0, 0, 200, 255]));
    fs.writeFileSync(fgLayer, encodeTestPng(8, 8, 6, (x) => (x < 4 ? [0, 200, 0, 255] : [0, 0, 0, 0])));
    fs.writeFileSync(rgbaTrans, encodeTestPng(8, 8, 6, (x) => (x < 4 ? [0, 200, 0, 255] : [0, 0, 0, 0])));

    const resRgb = Ming.inspectPngRgba(rgbOnly, false);
    assert.equal(resRgb.colorType, 2);
    assert.equal(resRgb.hasAlphaChannel, false);
    assert.equal(resRgb.isTransparent, false);

    const resOpaque = Ming.inspectPngRgba(rgbaOpaque, false);
    assert.equal(resOpaque.colorType, 6);
    assert.equal(resOpaque.hasAlphaChannel, true);
    assert.equal(resOpaque.isTransparent, false);
    assert.equal(resOpaque.alphaMin, 255);

    const resTrans = Ming.inspectPngRgba(rgbaTrans, false);
    assert.equal(resTrans.colorType, 6);
    assert.equal(resTrans.isTransparent, true);
    assert.ok(Math.abs(resTrans.transparentRatio - 0.5) < 0.01);

    const verified = Ming.verifyLayeredExports([rgbaOpaque, fgLayer, bgLayer], 2);
    assert.equal(verified.ok, true);
    assert.equal(verified.recompositeMae, 0);
    // Swapping order (opaque bg placed in front of fg) covers fg -> high MAE
    const swapped = Ming.verifyLayeredExports([rgbaOpaque, bgLayer, fgLayer], 2);
    assert.ok(swapped.recompositeMae > 30);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ModelPresets and CreatorEstimates expose Ming official/experimental presets and enforce BasicGuider bounds', () => {
  const t2i = ModelPresets.resolveTarget({ kind: 'ming', mode: 'text' });
  assert.equal(t2i.modelKey, 'ming:design_02');
  assert.equal(t2i.provenance, 'official');
  assert.equal(t2i.defaults.steps, 12);
  assert.equal(t2i.defaults.sampler, 'euler');
  assert.equal(t2i.defaults.baseShift, 0.5);
  assert.equal(t2i.defaults.maxShift, 1.15);
  assert.equal(t2i.fixedFields.cfg, 1);

  const edit = ModelPresets.resolveTarget({ kind: 'ming', mode: 'image' });
  assert.equal(edit.defaults.sampler, 'lcm');

  const layer = ModelPresets.resolveTarget({ kind: 'ming', modelName: 'ming_image_0.2_design_layer_int8_convrot.safetensors', mode: 'layer' });
  assert.equal(layer.modelKey, 'ming:design_layer_02');
  assert.equal(layer.provenance, 'experimental');
  assert.equal(layer.defaults.cfg, 2.0);
  assert.equal(layer.defaults.layers, 5);

  const saved = ModelPresets.saveUserOverride({}, layer, { steps: 16, cfg: 2.5, layers: 6, baseShift: 0.6, maxShift: 1.25 });
  assert.equal(saved.ok, true);
  const eff = ModelPresets.getEffectiveRecommendation({ kind: 'ming', modelName: 'ming_image_0.2_design_layer_int8_convrot.safetensors', mode: 'layer' }, saved.store, 'full');
  assert.equal(eff.steps, 16);
  assert.equal(eff.cfg, 2.5);
  assert.equal(eff.values.layers, 6);
  assert.equal(eff.source, 'user');

  const est = CreatorEstimates.workload({ kind: 'ming', mode: 'text', size: '1024x1024', steps: 12 }).key;
  assert.match(est, /:ming02:text$/);
  assert.ok(indexHtml.includes('data-creator-tab="ming"'));
  assert.ok(indexHtml.includes('id="creatorPreviewAlphaBadge"'));
  assert.ok(indexHtml.includes('id="creatorMingLayerStrip"'));
  assert.ok(mainSource.includes("mingSupported"));
  assert.ok(rendererSource.includes("syncMingFields"));
});

test('Renderer Ming conversion hooks isolate T2I/Edit/Layer slots and block malformed JSON submission', async () => {
  const fnNames = [
    'creatorActiveModeForKind', 'creatorConversionSlotId', 'creatorConvertedPromptFieldId',
    'creatorActiveSnapInfo', 'extractPinsForConfig', 'creatorPromptFieldKind', 'buildCreatorConversionConfig', 'creatorConversionDiffForKind'
  ];
  const extract = name => {
    const re = new RegExp(`(?:^|\\n)(?:async\\s+)?function\\s+${name}\\s*\\(`);
    const match = re.exec(rendererSource);
    assert.ok(match, `Missing function ${name}`);
    const start = match.index + (match[0].startsWith('\n') ? 1 : 0);
    let paren = 0;
    let bodyStart = -1;
    for (let i = rendererSource.indexOf('(', start); i < rendererSource.length; i += 1) {
      if (rendererSource[i] === '(') paren += 1;
      else if (rendererSource[i] === ')') {
        paren -= 1;
        if (paren === 0) {
          bodyStart = rendererSource.indexOf('{', i);
          break;
        }
      }
    }
    assert.ok(bodyStart >= 0, `Missing body { for ${name}`);
    const endRe = /\r?\n\}(?=\r?\n)/g;
    endRe.lastIndex = bodyStart;
    const endMatch = endRe.exec(rendererSource);
    if (endMatch) return rendererSource.slice(start, endMatch.index + endMatch[0].length);
    throw new Error(`Unclosed ${name}`);
  };

  const domValues = {
    creatorMingMode: 'text',
    creatorMingFormat: 'natural',
    creatorMingRegions: '',
    creatorMingSize: '1024x1024',
    creatorMingPrompt: 'tea poster'
  };
  const domChecked = { creatorMingTransparent: false };
  const sandbox = {
    window: { PromptContract },
    PromptContract,
    creatorModelSelection: { ming: '' },
    state: {
      creatorTab: 'ming',
      creatorMingSourceImage: '',
      creator: { dataRevision: 'rev1' },
      backend: { remoteModel: 'gemma-writer' },
      settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorPromptTranslate: true },
      promptConversions: {},
      promptConversionSlots: {}
    },
    document: {
      getElementById(id) {
        if (id in domValues) return { id, value: domValues[id], checked: false, dataset: {}, closest: () => null };
        if (id in domChecked) return { id, value: '', checked: domChecked[id], dataset: {}, closest: () => null };
        return null;
      }
    },
    creatorPinPolicyVersion: () => 2,
    creatorAppearanceOption: () => true,
    recentCreatorContext: () => '',
    activeConversation: () => null,
    creatorInputValue: id => domValues[id] || '',
    creatorChecked: id => Boolean(domChecked[id])
  };
  vm.createContext(sandbox);
  vm.runInContext(fnNames.map(extract).join('\n\n'), sandbox);

  // Mode slot keys remain distinct while sharing DOM field creatorMingPrompt
  assert.equal(sandbox.creatorConversionSlotId('ming', 'text'), 'creatorMingPrompt');
  assert.equal(sandbox.creatorConversionSlotId('ming', 'image'), 'creatorMingPrompt:image');
  assert.equal(sandbox.creatorConversionSlotId('ming', 'layer'), 'creatorMingPrompt:layer');
  assert.equal(sandbox.creatorPromptFieldKind('creatorMingPrompt:image'), 'ming');

  // Config changes invalidate conversion record on format, transparent toggle, image, and regions
  sandbox.state.promptConversionSlots.creatorMingPrompt = {
    kind: 'ming',
    fieldId: 'creatorMingPrompt',
    source: 'tea poster',
    prompt: 'minimalist tea poster',
    conversion: sandbox.buildCreatorConversionConfig('ming')
  };
  assert.equal(sandbox.creatorConversionDiffForKind('ming').stale, false);

  domValues.creatorMingFormat = 'json';
  assert.equal(sandbox.creatorConversionDiffForKind('ming').stale, true);

  domValues.creatorMingFormat = 'natural';
  domChecked.creatorMingTransparent = true;
  assert.equal(sandbox.creatorConversionDiffForKind('ming').stale, true);

  domChecked.creatorMingTransparent = false;
  domValues.creatorMingRegions = 'Layer 1 title [0.1, 0.2, 0.8, 0.3]';
  assert.equal(sandbox.creatorConversionDiffForKind('ming').stale, true);

  domValues.creatorMingRegions = '';
  domValues.creatorMingMode = 'image';
  sandbox.state.creatorMingSourceImage = 'C:/tmp/input_a.png';
  sandbox.state.promptConversionSlots['creatorMingPrompt:image'] = {
    kind: 'ming',
    fieldId: 'creatorMingPrompt:image',
    source: 'change cup blue',
    prompt: 'change cup to cobalt blue',
    conversion: sandbox.buildCreatorConversionConfig('ming', { mode: 'image' })
  };
  assert.equal(sandbox.creatorConversionDiffForKind('ming', { mode: 'image' }).stale, false);
  sandbox.state.creatorMingSourceImage = 'C:/tmp/input_b.png';
  assert.equal(sandbox.creatorConversionDiffForKind('ming', { mode: 'image' }).stale, true);

  // Verify startCreatorGeneration blocks malformed Ming structured JSON before calling generateCreator
  let genCalls = 0;
  const startFn = extract('startCreatorGeneration');
  const genSandbox = {
    ...sandbox,
    creatorRandomRun: null,
    creatorGenerationCancel: false,
    creatorFormRevision: 1,
    creatorConversionEpoch: 0,
    creatorActiveRequestId: '',
    creatorLastFeatureStatus: null,
    creatorTranslateBypassOnce: false,
    creatorUsesRecommendedSampler: () => false,
    applyCreatorSamplerRecommendation: opts => opts,
    creatorUsesConvertedNegative: () => false,
    buildCreatorRecommendationMeta: () => null,
    creatorRandomMode: () => false,
    creatorRandomPrefix: () => '',
    creatorRsSegments: () => [],
    creatorRequestStillValid: () => true,
    creatorLedger: () => null,
    applyCreatorGeneration: () => {},
    applyCreatorRsAutoLines: () => {},
    applyCreatorGenerationStamps: () => {},
    recordPromptConversion: () => {},
    mirrorConvertedPrompt: () => {},
    showCreatorConversionRecovery: () => {},
    hideCreatorConversionRecovery: () => {},
    showToast: () => {},
    saveCreatorForm: () => {},
    openMingModelSetup: () => {},
    prepareCreatorCompletionChime: () => {},
    creatorGenerationOptions: () => ({
      kind: 'ming',
      mode: 'text',
      mingFormat: 'json',
      structuredJson: true,
      transparentBg: false,
      prompt: '{"canvas_settings": {',
      size: '1024x1024'
    }),
    window: {
      PromptContract,
      gemma: {
        generateCreator: async () => { genCalls += 1; return { ok: true }; }
      }
    }
  };
  genSandbox.state = {
    ...sandbox.state,
    creator: { state: 'running', capabilities: { ming: true }, mingSupported: true, mingLayerReady: true },
    creatorGenerating: false,
    creatorConverting: false,
    settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorPromptTranslate: false }
  };
  vm.createContext(genSandbox);
  vm.runInContext(fnNames.map(extract).join('\n\n') + '\n\n' + startFn, genSandbox);
  await genSandbox.startCreatorGeneration();
  assert.equal(genCalls, 0);

  // Also verify malformed JSON is blocked IMMEDIATELY when translateEnabled === true (0 LLM & 0 gen calls)
  let expandCalls = 0;
  genSandbox.state.settings.creatorPromptTranslate = true;
  genSandbox.window.gemma.expandCreatorPrompt = async () => { expandCalls += 1; return { prompt: 'should-not-run', conversion: { via: 'llm', contractValidated: true } }; };
  await genSandbox.startCreatorGeneration();
  assert.equal(expandCalls, 0);
  assert.equal(genCalls, 0);
});

test('QA fixes verified: sha256 downloads, layer negative/dimensions, 6-img+LoRA nodes, PromptTrace, fenced JSON, and truncated/LA PNG guards', () => {
  // 1. All Ming download entries carry real 64-hex SHA256 hashes and ming02-2 covers ming-layer VAE
  const mingDlMatches = [...mainSource.matchAll(/"id":\s*"ming02[^"]*"[\s\S]*?"sha256":\s*"([a-f0-9]{64})"/g)];
  assert.equal(mingDlMatches.length, 5);
  assert.match(mainSource, /"id":\s*"ming02-2"[\s\S]*?"features":\s*\[\s*"ming"\s*,\s*"ming-layer"\s*\]/);

  // 2. Design Layer wires negativePrompt, 6+ Edit images do not collide with LoRAs, baseShift=0 & aspect preserved
  const editLoRA = Ming.build({
    mode: 'image',
    prompt: 'Edit batch',
    baseShift: 0,
    useLoras: true,
    loras: [{ name: 'test_lora.safetensors', strength: 0.8 }]
  }, 'CreatorHub/Ming', ['1.png', '2.png', '3.png', '4.png', '5.png', '6.png']);
  assert.equal(editLoRA.baseShift, 0);
  assert.equal(editLoRA.graph['80'].class_type, 'LoraLoaderModelOnly');
  assert.equal(editLoRA.graph['30'].class_type, 'LoadImage');

  const layerNeg = Ming.build({
    mode: 'layer',
    prompt: 'Decompose landscape banner',
    negativePrompt: 'blurry artifacts',
    size: '2560x1440',
    layers: 4
  }, 'CreatorHub/Ming', 'banner.png');
  assert.equal(layerNeg.graph['4n'].inputs.text, 'blurry artifacts');
  assert.ok(layerNeg.width > layerNeg.height, `Expected landscape layer width > height, got ${layerNeg.width}x${layerNeg.height}`);

  // 3. PromptTrace captures TextEncodeMingImageEdit, SamplerLCM, CFGGuider, EmptyQwenImageLayeredLatentImage
  const traceEdit = PromptTrace.captureSubmission(editLoRA.graph, { requestId: 'r-edit', path: 'ming' });
  assert.equal(traceEdit.positive, 'Edit batch');
  assert.equal(traceEdit.sampler, 'lcm');
  const traceLayer = PromptTrace.captureSubmission(layerNeg.graph, { requestId: 'r-layer', path: 'ming' });
  assert.equal(traceLayer.negative, 'blurry artifacts');
  assert.equal(traceLayer.cfg, 2);
  assert.equal(traceLayer.width, layerNeg.width);

  // 4. Short ASCII quote ("in") inside hierarchy_and_relation is checked on word boundaries, not substrings ("main")
  const shortQuoteJson = JSON.stringify({
    canvas_settings: { aspect_ratio: '1:1', ambient_lighting: 'even', image_style: 'clean' },
    layers: [{
      description: 'Center sign reading "in" with bold letters',
      coordinates: 'cx: 0.500, cy: 0.500, w: 0.500, h: 0.500',
      hierarchy_and_relation: 'main foreground element above background',
      color_specs: ['#111111']
    }]
  });
  const qCheck = PromptContract.validateMingSchema(shortQuoteJson, { requireValidJson: true, sourceText: 'Put "in" on sign' });
  assert.equal(qCheck.ok, true, `Unexpected quote check failure: ${qCheck.errors.join('; ')}`);

  // 5. Fenced JSON stays protected by PromptExtractor & unwrapped cleanly by Ming.build
  const fencedJson = '```json\n' + shortQuoteJson + '\n```';
  const stabilized = PromptExtractor.stabilizeAppearance(fencedJson, [{ tag: 'test_char', name: 'Test', traits: ['blue_eyes'] }], 'ming', 'test');
  assert.equal(stabilized, fencedJson);
  const fencedBuilt = Ming.build({ mode: 'text', prompt: fencedJson, transparentBg: true });
  assert.ok(!fencedBuilt.graph['4'].inputs.text.includes('```'));

  // 6. Truncated PNG throws and never emits fake alphaMin=0; LA (colorType=4) decodes alpha accurately
  const laDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ming-qa-png-'));
  try {
    const laPath = path.join(laDir, 'la.png');
    const makeLa = (alphaFn) => {
      const w = 4, h = 4;
      const rows = [];
      for (let y = 0; y < h; y += 1) {
        const row = Buffer.alloc(1 + w * 2);
        row[0] = 0;
        for (let x = 0; x < w; x += 1) { row[1 + x * 2] = 180; row[1 + x * 2 + 1] = alphaFn(x, y); }
        rows.push(row);
      }
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 4;
      return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), makePngChunk('IHDR', ihdr), makePngChunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), makePngChunk('IEND', Buffer.alloc(0))]);
    };
    fs.writeFileSync(laPath, makeLa(x => (x < 2 ? 0 : 255)));
    const laInfo = Ming.inspectPngRgba(laPath, false);
    assert.equal(laInfo.colorType, 4);
    assert.equal(laInfo.isTransparent, true);
    assert.equal(laInfo.alphaMin, 0);

    const truncPath = path.join(laDir, 'trunc.png');
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(4, 4); ihdr[8] = 8; ihdr[9] = 6;
    const partialIdat = zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]));
    fs.writeFileSync(truncPath, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), makePngChunk('IHDR', ihdr), makePngChunk('IDAT', partialIdat), makePngChunk('IEND', Buffer.alloc(0))]));
    assert.throws(() => Ming.inspectPngRgba(truncPath, false), /손상|잘린/);
  } finally {
    fs.rmSync(laDir, { recursive: true, force: true });
  }
});

test('v1.7.1 TASK 1-4: 8-image Edit digest/reorder, Design Layer aspect padding/crop, ZIP+manifest, warnings, and Bounding Box regions', () => {
  // 1. 8-image Edit graph + LoRAs without ID collision
  const eight = ['1.png', '2.png', '3.png', '4.png', '5.png', '6.png', '7.png', '8.png'];
  const edit8 = Ming.build({
    mode: 'image',
    prompt: 'Combine all 8 assets cleanly',
    sampler: 'lcm',
    useLoras: true,
    loras: [{ name: 'l1.safetensors', strength: 0.7 }, { name: 'l2.safetensors', strength: 0.5 }]
  }, 'CreatorHub/Ming', eight);
  assert.deepEqual(edit8.graph['4'].inputs['images.image_8'], ['35', 0]);
  assert.equal(edit8.graph['80'].class_type, 'LoraLoaderModelOnly');
  assert.equal(edit8.graph['81'].class_type, 'LoraLoaderModelOnly');

  // 2. Design Layer aspect preservation across landscape, portrait, square & 512/768/1024 long edges
  const land1024 = Ming.planLayerCanvas(1920, 1080, { longEdge: 1024, keepAspect: true });
  assert.equal(land1024.aspectPreserved, true);
  assert.equal(land1024.scaledWidth, 1024);
  assert.equal(land1024.scaledHeight, 576);
  assert.equal(land1024.modelWidth % 16, 0);
  assert.equal(land1024.modelHeight % 16, 0);
  assert.equal(land1024.needsPad, false);

  const port768 = Ming.planLayerCanvas(700, 1200, { longEdge: 768, keepAspect: true });
  assert.equal(port768.aspectPreserved, true);
  assert.equal(port768.scaledHeight, 768);
  assert.equal(port768.scaledWidth, 448); // exact 448 = 16*28
  assert.equal(port768.modelWidth, 448);

  const oddLand512 = Ming.planLayerCanvas(1000, 610, { longEdge: 512, keepAspect: true });
  assert.equal(oddLand512.scaledWidth, 512);
  assert.equal(oddLand512.scaledHeight, 312);
  assert.equal(oddLand512.modelHeight, 320); // ceil(312/16)*16
  assert.equal(oddLand512.padBottom, 8);
  assert.equal(oddLand512.needsPad, true);

  const prePaddedLayer = Ming.build({
    mode: 'layer',
    prompt: 'Decompose odd landscape cleanly',
    layers: 4,
    layerPlan: oddLand512,
    layerPrePadded: true
  }, 'CreatorHub/Ming', 'pre.png');
  assert.equal(prePaddedLayer.width, 512);
  assert.equal(prePaddedLayer.height, 320);
  assert.equal(prePaddedLayer.graph['21'], undefined);
  assert.deepEqual(prePaddedLayer.graph['4'].inputs['images.image_1'], ['20', 0]);

  // 3. Pad + Crop round-trip, verifyLayeredExports (sourceFidelityMae + recompositeMae + warnings), manifest + ZIP
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ming-v171-'));
  try {
    const w = 16;
    const h = 12;
    const padW = 16;
    const padH = 16;
    const srcPx = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      srcPx[i * 4] = 200;
      srcPx[i * 4 + 1] = 100;
      srcPx[i * 4 + 2] = 50;
      srcPx[i * 4 + 3] = 255;
    }
    const padded = Ming.padRgbaCanvas(srcPx, w, h, padW, padH);
    assert.equal(padded.pixels[(14 * padW + 4) * 4 + 3], 0); // transparent bottom pad
    const compPath = path.join(tmpDir, 'comp.png');
    const l1Path = path.join(tmpDir, 'l1.png');
    const l2Path = path.join(tmpDir, 'l2.png');
    const refPath = path.join(tmpDir, 'ref.png');
    fs.writeFileSync(refPath, Ming.writePngRgba(w, h, srcPx));
    fs.writeFileSync(compPath, Ming.writePngRgba(padW, padH, padded.pixels));
    Ming.cropPngFileInPlace(compPath, 0, 0, w, h);
    const croppedInfo = Ming.inspectPngRgba(compPath, false);
    assert.equal(croppedInfo.width, w);
    assert.equal(croppedInfo.height, h);

    // Layer 1: opaque box at center, Layer 2: full background
    fs.writeFileSync(l1Path, encodeTestPng(w, h, 6, (x, y) => (x >= 4 && x < 12 && y >= 2 && y < 10 ? [220, 80, 40, 255] : [0, 0, 0, 0])));
    fs.writeFileSync(l2Path, encodeTestPng(w, h, 6, () => [200, 100, 50, 255]));
    const ver = Ming.verifyLayeredExports([compPath, l1Path, l2Path], 2, { sourceRefPath: refPath, returnRecompositeBuffer: true });
    assert.equal(ver.orderValid, true);
    assert.equal(ver.allHasAlpha, true);
    assert.equal(ver.sourceFidelityMae, 0);
    assert.ok(ver.recompositeMae > 0); // distinguishes self-recomposite MAE from source fidelity MAE!
    assert.deepEqual(ver.layers[0].bboxPx, [4, 2, 12, 10]);
    assert.ok(Buffer.isBuffer(ver.recompositePngBuffer));

    // Layer count mismatch & RGB warning check
    const rgbLayer = path.join(tmpDir, 'rgb.png');
    fs.writeFileSync(rgbLayer, encodeTestPng(w, h, 2, () => [10, 20, 30]));
    const warnVer = Ming.verifyLayeredExports([compPath, rgbLayer], 3);
    assert.equal(warnVer.orderValid, false);
    assert.equal(warnVer.allHasAlpha, false);
    assert.ok(warnVer.warnings.some(wText => wText.includes('레이어 수 불일치')));
    assert.ok(warnVer.warnings.some(wText => wText.includes('알파 채널 검증 실패')));

    const manifest = Ming.buildLayeredManifest({
      compositeItem: { name: 'comp.png', alphaInfo: ver.composite },
      actualRecompositeItem: { name: 'recomposite.png' },
      layerItems: [{ name: 'l1.png', layerRole: 'layer_1' }, { name: 'l2.png', layerRole: 'layer_2' }],
      verification: ver,
      layerPlan: { originalWidth: 320, originalHeight: 240, scaledWidth: w, scaledHeight: h, modelWidth: padW, modelHeight: padH, padRight: 0, padBottom: 4, aspectPreserved: true },
      prompt: 'test layer prompt'
    });
    assert.equal(manifest.generatedComposite.role, 'generated_composite');
    assert.equal(manifest.actualRecomposite.role, 'actual_recomposite');
    assert.equal(manifest.metrics.sourceFidelityMae, 0);
    assert.deepEqual(manifest.layers[0].bboxPx, [4, 2, 12, 10]);

    const zipBuf = Ming.buildZipBuffer([
      { name: 'generated_composite.png', data: fs.readFileSync(compPath) },
      { name: 'actual_recomposite.png', data: ver.recompositePngBuffer },
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest), 'utf8') }
    ]);
    assert.equal(zipBuf.readUInt32BE(0), 0x504b0304);
    const eocdOff = zipBuf.length - 22;
    assert.equal(zipBuf.readUInt32BE(eocdOff), 0x504b0506);
    const cdOff = zipBuf.readUInt32LE(eocdOff + 16);
    assert.equal(zipBuf.readUInt32BE(cdOff), 0x504b0102);
    assert.ok(zipBuf.includes(Buffer.from('manifest.json', 'utf8')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 4. Region parser/serializer, quoted literal export & multi-image digest invalidation in renderer
  assert.deepEqual(PromptContract.extractMingQuotedLiterals('중앙 문구 "PURE LEAF"'), ['PURE LEAF']);
  const parsedRegions = PromptContract.parseMingRegionsText('간판(cx:0.250,cy:0.300,w:0.400,h:0.150) | 고양이 [100,200,500,700]');
  assert.equal(parsedRegions.length, 2);
  assert.equal(parsedRegions[0].label, '간판');
  assert.equal(parsedRegions[1].label, '고양이');
  assert.equal(parsedRegions[1].cx, 0.3);
  const serialized = PromptContract.serializeMingRegions(parsedRegions, 'cxcywh');
  assert.match(serialized, /간판\(cx:0\.250,cy:0\.300,w:0\.400,h:0\.150\)/);

  // Extract buildCreatorConversionConfig, addMingSourceImages, moveMingSourceImage from renderer.js
  function extractFn(src, name) {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `Missing ${name}`);
    const bodyStart = src.indexOf('{', start);
    let depth = 0;
    let quote = '';
    for (let i = bodyStart; i < src.length; i += 1) {
      const ch = src[i];
      if (quote) { if (ch === quote && src[i - 1] !== '\\') quote = ''; continue; }
      if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; continue; }
      if (ch === '{') depth += 1;
      else if (ch === '}') { depth -= 1; if (depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error(`Unclosed ${name}`);
  }
  const elements = new Map([
    ['creatorMingMode', { value: 'image' }],
    ['creatorMingFormat', { value: 'natural' }],
    ['creatorMingRegions', { value: '' }],
    ['creatorMingSize', { value: '1024x1024' }],
    ['creatorMingLayerLongEdge', { value: '1024' }],
    ['creatorMingKeepAspect', { checked: true }],
    ['creatorMingTransparent', { checked: false }]
  ]);
  const rSandbox = {
    state: {
      creatorTab: 'ming',
      creatorMingSourceImage: '',
      creatorMingSourceImages: [],
      creatorMingImageMeta: {
        'C:\\a.png': { sha256: 'hashA1', size: 100 },
        'C:\\b.png': { sha256: 'hashB1', size: 200 }
      },
      creator: {},
      backend: {},
      settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorPromptTranslate: true }
    },
    creatorModelSelection: { ming: '' },
    creatorConversionEpoch: 0,
    window: { PromptContract, gemma: {} },
    document: { getElementById: id => elements.get(id) || null },
    creatorInputValue: id => elements.get(id)?.value || '',
    creatorChecked: id => Boolean(elements.get(id)?.checked),
    creatorActiveModeForKind: () => elements.get('creatorMingMode').value,
    creatorActiveSnapInfo: () => ({ activeSnapMode: '', activeSnapAdapter: '' }),
    creatorAppearanceOption: () => true,
    creatorPinPolicyVersion: () => 2,
    extractPinsForConfig: () => [],
    recentCreatorContext: () => '',
    activeConversation: () => null,
    PromptContract,
    showToast: msg => { rSandbox.lastToast = msg; },
    refreshMingImagesMeta: () => {},
    syncMingFields: () => {},
    saveCreatorForm: () => {},
    syncPromptConversionStatus: () => {}
  };
  vm.createContext(rSandbox);
  vm.runInContext(
    ['addMingSourceImages', 'moveMingSourceImage', 'buildCreatorConversionConfig'].map(n => extractFn(rendererSource, n)).join('\n\n'),
    rSandbox
  );
  assert.equal(rSandbox.addMingSourceImages(['C:\\a.png', 'C:\\b.png']), 2);
  assert.equal(rSandbox.state.creatorMingSourceImage, 'C:\\a.png');
  const d1 = rSandbox.buildCreatorConversionConfig('ming').sourceImageDigest;
  // Order change invalidates digest
  rSandbox.moveMingSourceImage(0, 1);
  assert.equal(rSandbox.state.creatorMingSourceImage, 'C:\\b.png');
  const dOrder = rSandbox.buildCreatorConversionConfig('ming').sourceImageDigest;
  assert.notEqual(dOrder, d1);
  // Content change invalidates digest even at same path
  rSandbox.state.creatorMingImageMeta['C:\\a.png'].sha256 = 'hashA2_modified';
  const dContent = rSandbox.buildCreatorConversionConfig('ming').sourceImageDigest;
  assert.notEqual(dContent, dOrder);
  // Layer mode default modelName stays aligned with creatorGenerationOptions
  elements.set('creatorMingMode', { value: 'layer' });
  const layerCfgDefault = rSandbox.buildCreatorConversionConfig('ming');
  const layerCfgExplicit = rSandbox.buildCreatorConversionConfig('ming', { modelName: 'ming_image_0.2_design_layer_int8_convrot.safetensors' });
  assert.equal(layerCfgDefault.modelName, 'ming_image_0.2_design_layer_int8_convrot.safetensors');
  assert.equal(PromptContract.diffConversionConfigs(layerCfgDefault, layerCfgExplicit).stale, false);
  assert.match(mainSource, /\.\.\.\(sourceImageDigest \? \{ sourceImageDigest \} : \{\}\)/);
  assert.match(mainSource, /\.\.\.\(serverSourceImageDigest \? \{ sourceImageDigest: serverSourceImageDigest \} : \{\}\)/);
  // Overflow > 8 rejected
  assert.equal(rSandbox.addMingSourceImages(['3', '4', '5', '6', '7', '8', '9']), 0);
  assert.match(rSandbox.lastToast, /최대 8장/);
  assert.match(mainSource, /readMingLayerGroupsIndex/);
  assert.match(indexHtml, /creatorMingRegionOverlay/);
});
