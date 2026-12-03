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
