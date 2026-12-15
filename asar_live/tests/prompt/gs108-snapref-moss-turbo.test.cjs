'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const extractor = require(path.join(srcDir, 'prompt-extractor.js'));
const contract = require(path.join(srcDir, 'prompt-contract.js'));
const compiler = require(path.join(srcDir, 'anima-compiler.js'));
const trace = require(path.join(srcDir, 'prompt-trace.js'));
const mossWorkflow = require(path.join(srcDir, 'moss-workflow.js'));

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

function install(ctx, file, names) {
  const source = readSrc(file);
  vm.runInContext(names.map(name => sliceFunction(source, name)).join('\n\n'), ctx, { filename: file });
}

test('Task 1: Turbo profile uses anima-turbo-v1.2.safetensors while keeping Turbo defaults and Base/Aesthetic intact', () => {
  const turbo = extractor.animaProfile('turbo');
  assert.equal(turbo.id, 'turbo');
  assert.equal(turbo.label, 'Turbo v1.2');
  assert.equal(turbo.file, 'anima-turbo-v1.2.safetensors');
  assert.equal(turbo.steps, 8);
  assert.equal(turbo.cfg, 1);
  assert.equal(turbo.sampler, 'euler');
  assert.equal(turbo.scheduler, 'simple');
  assert.equal(turbo.shift, 3);
  assert.equal(turbo.positive, '');
  assert.equal(turbo.dropQuality, true);
  assert.equal(turbo.negative, 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts');
  assert.match(extractor.animaInstruction('turbo'), /Anima Turbo v1\.2/);

  const base = extractor.animaProfile('base');
  assert.equal(base.file, 'anima-base-v1.0.safetensors');
  assert.equal(base.steps, 40);
  assert.equal(base.cfg, 4.5);

  const aesthetic = extractor.animaProfile('aesthetic');
  assert.equal(aesthetic.file, 'anima-aesthetic-v1.1.safetensors');
  assert.equal(aesthetic.steps, 30);
  assert.equal(aesthetic.cfg, 4);
  assert.equal(aesthetic.dropScore, true);

  // Model catalog and v1.1 -> v1.2 transparent resolution in main.js
  const mainSrc = readSrc('main.js');
  const ctx = vm.createContext({
    path,
    fs: {
      readdirSync: () => [
        { name: 'anima-base-v1.0.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-aesthetic-v1.1.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-turbo-v1.1.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'anima-turbo-v1.2.safetensors', isDirectory: () => false, isFile: () => true }
      ]
    },
    creatorComfyRoot: '/virtual/comfy',
    CREATOR_ANIMA_NUDE_MODEL: 'nude.safetensors'
  });
  const start = mainSrc.indexOf('// Anima picker is these three checkpoints');
  const end = mainSrc.indexOf('const CREATOR_TAB_DEFAULT_MODELS');
  vm.runInContext(mainSrc.slice(start, end) + '\nconst CREATOR_TAB_DEFAULT_MODELS = { anima: ["anima-base-v1.0.safetensors"] };', ctx);
  install(ctx, 'main.js', ['creatorDiffusionModelNames', 'creatorModelChoices', 'resolveCreatorModel']);

  const choices = ctx.creatorModelChoices('anima');
  const names = Array.from(choices.models, item => item.name);
  assert.deepEqual(names, ['anima-base-v1.0.safetensors', 'anima-aesthetic-v1.1.safetensors', 'anima-turbo-v1.2.safetensors']);
  assert.equal(names.includes('anima-turbo-v1.1.safetensors'), false);
  assert.equal(ctx.resolveCreatorModel('anima', 'anima-turbo-v1.1.safetensors'), 'anima-turbo-v1.2.safetensors');
  assert.equal(ctx.resolveCreatorModel('anima', 'anima-turbo-v1.2.safetensors'), 'anima-turbo-v1.2.safetensors');

  // Saved form migration in renderer.js converts anima-turbo-v1.1.safetensors -> anima-turbo-v1.2.safetensors
  const rendererSrc = readSrc('renderer.js');
  assert.match(rendererSrc, /anima-turbo-v1\\\.1\\\.safetensors.*anima-turbo-v1\.2\.safetensors/s);
});

test('Task 2: Anima SnapRef prioritizes v2s, falls back to v2a, isolates from MOSS, and wires fidelity', () => {
  let loras = ['snapref_v2a_fp8.safetensors', 'snapref_v2s_pre1_fp8.safetensors', 'snapref_moss_v1_pre1.safetensors'];
  let mossFiles = ['snapref_moss_v1_pre1.safetensors', 'snapref_moss_v1_pre1_fp8.safetensors', 'snapref_v2s_pre1_fp8.safetensors'];
  const ctx = vm.createContext({
    path,
    fs: {
      existsSync: () => true,
      readdirSync: dir => (String(dir).includes('snapref_moss') ? mossFiles : loras)
    },
    creatorComfyRoot: '/virtual/comfy',
    AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js'))
  });
  install(ctx, 'main.js', [
    'creatorSnapRefFiles', 'readSnapRefSummary', 'isSnapRefV2sAdapter', 'isCreatorSnapRefV3Adapter',
    'findCreatorSnapRefAdapter', 'findCreatorSnapRefStyleAdapter',
    'creatorSnapRefMossFiles', 'findCreatorSnapRefMossAdapter',
    'clampInt', 'clampNumber', 'creatorNode', 'creatorRef', 'parseCreatorSize',
    'alignCreatorSize', 'creatorSeed', 'creatorRsParts', 'creatorRsScheduler',
    'creatorFlowScheduler', 'creatorSnapRefMode', 'buildCreatorImageGraph'
  ]);
  ctx.creatorDiffusionModelNames = () => ['anima-base-v1.0.safetensors'];
  ctx.resolveCreatorModel = (_t, name) => name || 'anima-base-v1.0.safetensors';
  ctx.CREATOR_ANIMA_LORA_STRENGTH = 1;

  // v2s preferred over v2a, MOSS excluded from Anima
  assert.deepEqual(Array.from(ctx.creatorSnapRefFiles()), ['snapref_v2a_fp8.safetensors', 'snapref_v2s_pre1_fp8.safetensors']);
  assert.equal(ctx.findCreatorSnapRefAdapter(), 'snapref_v2s_pre1_fp8.safetensors');
  assert.equal(ctx.findCreatorSnapRefStyleAdapter(), 'snapref_v2s_pre1_fp8.safetensors');

  // A newly installed v3 adapter never changes the established v2s selection.
  loras.push('snapref_v3.safetensors');
  assert.equal(ctx.findCreatorSnapRefAdapter(), 'snapref_v2s_pre1_fp8.safetensors');
  assert.equal(ctx.findCreatorSnapRefStyleAdapter(), 'snapref_v2s_pre1_fp8.safetensors');

  // v2a fallback when v2s is absent, even with v3 present
  loras = ['snapref_v2a_fp8.safetensors', 'snapref_v3.safetensors'];
  assert.equal(ctx.findCreatorSnapRefAdapter(), 'snapref_v2a_fp8.safetensors');
  assert.equal(ctx.findCreatorSnapRefStyleAdapter(), '');

  // MOSS adapter lookup ignores anima files and prefers non-fp8 BF16 over fp8
  assert.equal(ctx.findCreatorSnapRefMossAdapter(), 'snapref_moss_v1_pre1.safetensors');
  mossFiles = ['snapref_moss_v1_pre1_fp8.safetensors'];
  assert.equal(ctx.findCreatorSnapRefMossAdapter(), 'snapref_moss_v1_pre1_fp8.safetensors');

  // Graph fidelity wiring & clamping (preserving class_type: 'SnapRef')
  const built = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl, solo',
    negativePrompt: 'blurry',
    size: '1024x1024',
    steps: 28,
    cfg: 4.5,
    sampler: 'euler',
    scheduler: 'simple',
    seed: 42,
    useSnapRef: true,
    uploadedSnapImage: 'ref1.png',
    uploadedSnapImage2: 'ref2.png',
    uploadedSnapImage3: 'ref3.png',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    snapRefMode: 'style',
    snapRefStrength: 0.5,
    snapRefFidelity: 0.75,
    snapRefWeight1: 1.2,
    snapRefWeight2: 0.8,
    snapRefWeight3: 0.4
  }, 'prefix');
  assert.equal(built.graph['33'].class_type, 'SnapRef');
  assert.equal(built.graph['33'].inputs.adapter, 'snapref_v2s_pre1_fp8.safetensors');
  assert.equal(built.graph['33'].inputs.mode, 'style');
  assert.equal(built.graph['33'].inputs.fidelity, 0.75);
  assert.equal(built.graph['33'].inputs.strength, 0.5);
  assert.equal(built.graph['33'].inputs.weight_1, 1.2);
  assert.equal(built.graph['33'].inputs.weight_2, 0.8);
  assert.equal(built.graph['33'].inputs.weight_3, 0.4);
});

test('Task 3: MOSS SnapRef builds SnapRefMossAdvanced graph with mask wiring, SLG, and mutual exclusions', () => {
  const built = mossWorkflow.build({
    kind: 'moss',
    mode: 'text',
    prompt: 'A girl standing in a sunny garden.',
    negative: '',
    size: '1024x1024',
    steps: 28,
    cfg: 4,
    shift: 5,
    sampler: 'euler',
    scheduler: 'simple',
    seed: 123,
    slg: true,
    useSnapRef: true,
    snapRefAdapter: 'snapref_moss_v1_pre1.safetensors',
    uploadedSnapImage: 'char1.png',
    uploadedSnapImage2: 'prop2.png',
    uploadedSnapImage3: 'bg3.png',
    snapRefWeight1: 1.0,
    snapRefWeight2: 0.7,
    snapRefWeight3: 0.5,
    snapRefStrength: 1.15,
    snapRefFidelity: 0.85,
    snapRefBackground: 'remove'
  }, 'CreatorHub/MOSS_test');

  const g = built.graph;
  assert.equal(g['70'].class_type, 'SnapRefMossAdvanced');
  assert.equal(g['70'].inputs.adapter, 'snapref_moss_v1_pre1.safetensors');
  assert.deepEqual(g['70'].inputs.vae, ['3', 0]);
  assert.deepEqual(g['70'].inputs.image_1, ['71', 0]);
  assert.deepEqual(g['70'].inputs.mask_1, ['71', 1]);
  assert.deepEqual(g['70'].inputs.image_2, ['72', 0]);
  assert.deepEqual(g['70'].inputs.mask_2, ['72', 1]);
  assert.deepEqual(g['70'].inputs.image_3, ['73', 0]);
  assert.deepEqual(g['70'].inputs.mask_3, ['73', 1]);
  assert.equal(g['70'].inputs.image_4, undefined);
  assert.equal(g['70'].inputs.weight_1, 1);
  assert.equal(g['70'].inputs.weight_2, 0.7);
  assert.equal(g['70'].inputs.weight_3, 0.5);
  assert.equal(g['70'].inputs.strength, 1.15);
  assert.equal(g['70'].inputs.fidelity, 0.85);
  assert.equal(g['70'].inputs.background, 'remove');
  assert.deepEqual(g['10'].inputs.model, ['70', 0]);
  assert.equal(g['11'].inputs.single_layers, '22');
  assert.deepEqual(g['7'].inputs.model, ['11', 0]);

  // SnapRef OFF leaves original text path untouched
  const plain = mossWorkflow.build({
    kind: 'moss',
    mode: 'text',
    prompt: 'Plain MOSS scene.',
    size: '1024x1024',
    steps: 50,
    cfg: 3,
    sampler: 'euler',
    scheduler: 'sgm_uniform',
    seed: 7
  }, 'CreatorHub/MOSS_plain');
  assert.equal(plain.graph['70'], undefined);
  assert.deepEqual(plain.graph['7'].inputs.model, ['1', 0]);

  // Mutual exclusions in moss-workflow.js
  assert.throws(() => mossWorkflow.build({
    kind: 'moss', mode: 'image', prompt: 'edit', size: '1024x1024', seed: 1,
    useSnapRef: true, uploadedSnapImage: 'a.png', snapRefAdapter: 'snapref_moss_v1_pre1.safetensors'
  }, 'p', 'src.png'), /텍스트 생성에서만/);

  assert.throws(() => mossWorkflow.build({
    kind: 'moss', mode: 'text', prompt: 'a; b', size: '1024x1024', seed: 1,
    useRsSampler: true, useSnapRef: true, uploadedSnapImage: 'a.png', snapRefAdapter: 'snapref_moss_v1_pre1.safetensors'
  }, 'p'), /함께 사용할 수 없습니다/);

  assert.throws(() => mossWorkflow.build({
    kind: 'moss', mode: 'text', prompt: 'a', size: '1024x1024', seed: 1,
    useCamera: true, useSnapRef: true, uploadedSnapImage: 'a.png', snapRefAdapter: 'snapref_moss_v1_pre1.safetensors'
  }, 'p'), /함께 사용할 수 없습니다/);
});

test('Anima Lanczos only changes the final image and reports its requested and saved dimensions', () => {
  const ctx = vm.createContext({ AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js')), resolveCreatorModel: (_kind, name) => name });
  install(ctx, 'main.js', [
    'clampInt', 'clampNumber', 'creatorNode', 'creatorRef', 'parseCreatorSize',
    'alignCreatorSize', 'creatorSeed', 'creatorRsParts', 'creatorRsScheduler',
    'creatorFlowScheduler', 'creatorSnapRefMode', 'buildCreatorImageGraph'
  ]);
  const base = {
    kind: 'anima', mode: 'text', modelName: 'anima-turbo-v1.2.safetensors',
    size: '768x1024', seed: 123, steps: 10, cfg: 1, sampler: 'euler',
    scheduler: 'simple', prompt: 'lantern'
  };
  const copy = value => JSON.parse(JSON.stringify(value));
  for (const path of [
    {},
    { useSnapRef: true, uploadedSnapImage: 'ref.png', snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors' },
    { useRsSampler: true, prompt: 'adult with red coat; adult with blue coat' },
  ]) {
    const options = { ...base, ...path };
    const original = ctx.buildCreatorImageGraph(options, 'test');
    const off = ctx.buildCreatorImageGraph({ ...options, animaPostprocess: 'none' }, 'test');
    assert.deepEqual(copy(off), copy(original));
    const result = ctx.buildCreatorImageGraph({ ...options, animaPostprocess: 'upscale' }, 'test');
    assert.deepEqual([result.generationWidth, result.generationHeight, result.width, result.height], [768, 1024, 1152, 1536]);
    const { pp_scale: scale, ...rest } = copy(result.graph);
    assert.equal(scale.class_type, 'ImageScale');
    assert.equal(scale.inputs.upscale_method, 'lanczos');
    assert.deepEqual(scale.inputs.image, copy(original.graph['10'].inputs.images));
    assert.deepEqual(rest['10'].inputs.images, ['pp_scale', 0]);
    rest['10'].inputs.images = scale.inputs.image;
    assert.deepEqual(rest, copy(original.graph));
  }
  const wide = ctx.buildCreatorImageGraph({ ...base, size: '1024x768', animaPostprocess: 'upscale' }, 'test');
  assert.deepEqual([wide.width, wide.height], [1536, 1152]);
});

test('Task 4: Prompt conversion key isolation, mode-gated appearance, and PromptTrace SnapRef capture', async () => {
  const baseKey = contract.makeConversionKey({ sourceText: '미쿠가 웃고 있다', target: 'anima', modelProfile: 'base' });
  const v12Key = contract.makeConversionKey({ sourceText: '미쿠가 웃고 있다', target: 'anima', modelProfile: 'turbo', modelName: 'anima-turbo-v1.2.safetensors' });
  const csKey = contract.makeConversionKey({ sourceText: '미쿠가 웃고 있다', target: 'anima', modelProfile: 'base', snapRefMode: 'cs', snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors' });
  const styleKey = contract.makeConversionKey({ sourceText: '미쿠가 웃고 있다', target: 'anima', modelProfile: 'base', snapRefMode: 'style', snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors' });
  assert.equal(new Set([baseKey, v12Key, csKey, styleKey]).size, 4);

  // PromptTrace captureSubmission captures Anima SnapRef and MOSS SnapRef metadata
  const animaSnapTrace = trace.captureSubmission({
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'anima-turbo-v1.2.safetensors' } },
    4: { class_type: 'CLIPTextEncode', inputs: { text: '1girl' } },
    5: { class_type: 'CLIPTextEncode', inputs: { text: 'blurry' } },
    8: { class_type: 'KSampler', inputs: { steps: 28, cfg: 4.5, sampler_name: 'euler', scheduler: 'simple', seed: 11 } },
    33: { class_type: 'SnapRef', inputs: { adapter: 'snapref_v2s_pre1_fp8.safetensors', mode: 'style', image: ['30', 0], weight_1: 1, image_2: ['34', 0], weight_2: 0.6, strength: 0.5, fidelity: 0.8 } }
  }, { requestId: 'trace-anima-snap' });
  assert.equal(animaSnapTrace.unet, 'anima-turbo-v1.2.safetensors');
  assert.deepEqual(animaSnapTrace.snapRef, {
    nodeClass: 'SnapRef',
    adapter: 'snapref_v2s_pre1_fp8.safetensors',
    mode: 'style',
    refCount: 2,
    weights: [{ slot: 1, weight: 1 }, { slot: 2, weight: 0.6 }],
    strength: 0.5,
    fidelity: 0.8,
    background: ''
  });

  const mossGraph = mossWorkflow.build({
    kind: 'moss', mode: 'text', prompt: 'Moss scene', size: '1024x1024', steps: 28, cfg: 4, sampler: 'euler', scheduler: 'simple', seed: 22,
    useSnapRef: true, snapRefAdapter: 'snapref_moss_v1_pre1.safetensors', uploadedSnapImage: 'm1.png', snapRefFidelity: 0.9, snapRefStrength: 1.1, snapRefBackground: 'auto'
  }, 'p').graph;
  const mossTrace = trace.captureSubmission(mossGraph, { requestId: 'trace-moss-snap' });
  assert.equal(mossTrace.unet, 'moss_image_sft_int8_convrot.safetensors');
  assert.equal(mossTrace.width, 1024);
  assert.equal(mossTrace.height, 1024);
  assert.deepEqual(mossTrace.snapRef, {
    nodeClass: 'SnapRefMossAdvanced',
    adapter: 'snapref_moss_v1_pre1.safetensors',
    mode: 'moss',
    refCount: 1,
    weights: [{ slot: 1, weight: 1 }],
    strength: 1.1,
    fidelity: 0.9,
    background: 'auto'
  });

  // expandCreatorPrompt gates appearance lookup & schema instruction by snapRefMode
  let appearanceLookups = 0;
  const llmRequests = [];
  const mainCtx = vm.createContext({
    AbortController,
    setTimeout,
    clearTimeout,
    SERVER_HOST: '127.0.0.1',
    SERVER_PORT: 18000,
    crypto: require('node:crypto'),
    PromptExtractor: extractor,
    PromptContract: contract,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    settings: { creatorSafetyLevel: 'none', creatorFidelityLevel: 'balanced', creatorFcdbAppearance: false },
    PROMPT_PROFILES: { anima: { label: 'Anima', guidance: '' }, moss: { label: 'MOSS', guidance: '' } },
    creatorConversionCache: new contract.ConversionCache({ capacity: 16, ttlMs: 60000 }),
    containsSexualMinorRequest: () => false,
    checkServer: async () => true,
    gs20ActiveModel: async () => 'gemma-test',
    creatorPromptDataRevision: () => 'rev-1',
    findCharacterAppearance: async () => {
      appearanceLookups += 1;
      return [{ subjectId: 's1', tag: 'hatsune miku', name: 'Hatsune Miku', traits: ['aqua hair', 'twintails'] }];
    },
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      llmRequests.push(body);
      const isMoss = body.messages[0].content.includes('MOSS-Image');
      return {
        ok: true,
        json: async () => ({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(isMoss ? { prompt: 'girl in red jacket walking on a bridge' } : { prompt: '1girl, hatsune miku, red jacket, walking on a bridge', negativePrompt: 'blurry' }) } }]
        })
      };
    }
  });
  install(mainCtx, 'main.js', [
    'creatorConversionRoute', 'tidyRsText', 'animaSafetyTag', 'creatorPromptFallback',
    'peelAnimaPerson', 'finishAnimaScene', 'recommendedNegative', 'rememberConversion', 'animaLooksForCompiler',
    'expandCreatorPrompt'
  ]);

  // 1) Anima style mode keeps Danbooru appearance and includes style gating instruction
  const styleRes = await mainCtx.expandCreatorPrompt({
    kind: 'anima', request: '하츠네 미쿠가 다리 위를 걷고 있다', appearance: true, animaProfile: 'turbo',
    modelName: 'anima-turbo-v1.2.safetensors', snapRefMode: 'style', snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors'
  });
  assert.equal(appearanceLookups, 1);
  assert.equal(styleRes.conversion.looks.length, 1);
  assert.equal(styleRes.conversion.snapRefMode, 'style');
  assert.match(llmRequests.at(-1).messages[0].content, /SnapRef 화풍 모드/);
  assert.match(llmRequests.at(-1).messages[1].content, /aqua hair/);

  // 2) Anima cs mode skips automatic Danbooru appearance and busts cache even with identical prompt
  const csRes = await mainCtx.expandCreatorPrompt({
    kind: 'anima', request: '하츠네 미쿠가 다리 위를 걷고 있다', appearance: true, animaProfile: 'turbo',
    modelName: 'anima-turbo-v1.2.safetensors', snapRefMode: 'cs', snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors'
  });
  assert.equal(appearanceLookups, 1);
  assert.equal(csRes.conversion.looks.length, 0);
  assert.equal(csRes.conversion.cacheHit, false);
  assert.match(llmRequests.at(-1).messages[0].content, /SnapRef 인물 참조 모드/);

  // 3) MOSS SnapRef skips automatic Danbooru appearance and keeps MOSS instruction
  const mossRes = await mainCtx.expandCreatorPrompt({
    kind: 'moss', request: '빨간 자켓을 입은 미쿠', appearance: true,
    useSnapRef: true, snapRefMode: 'moss', snapRefAdapter: 'snapref_moss_v1_pre1.safetensors'
  });
  assert.equal(appearanceLookups, 1);
  assert.equal(mossRes.conversion.looks.length, 0);
  assert.equal(mossRes.conversion.snapRefMode, 'moss');
  assert.match(llmRequests.at(-1).messages[0].content, /MOSS SnapRef 모드/);

  // 4) Anima SnapRef + RS multi-character path forwards modelName, snapRefMode, snapRefAdapter, and gates appearance
  const rsCalls = [];
  const rsCtx = vm.createContext({
    state: { settings: { creatorSafetyLevel: 'none', creatorFidelityLevel: 'balanced' } },
    recentCreatorContext: () => '',
    activeConversation: () => null,
    creatorAppearanceOption: () => true,
    creatorAnimaProfileId: () => 'turbo',
    creatorPinPolicyVersion: () => 2,
    creatorExpandBlocked: () => '',
    creatorRsPlainPart: value => String(value || ''),
    window: {
      gemma: {
        expandCreatorPrompt: async payload => {
          rsCalls.push(payload);
          return { prompt: '1girl, waving', negativePrompt: 'blurry', rsPeople: ['1girl, left', '1boy, right'], rsScene: 'park', conversion: { via: 'llm' } };
        }
      }
    }
  });
  install(rsCtx, 'renderer.js', ['expandCreatorRsPeople', 'expandCreatorRsNatural']);
  await rsCtx.expandCreatorRsPeople({
    kind: 'anima', mode: 'text', useSnapRef: true, snapRefMode: 'cs',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors', modelName: 'anima-turbo-v1.2.safetensors'
  }, ['소녀 1', '소녀 2']);
  assert.equal(rsCalls[0].appearance, false);
  assert.equal(rsCalls[0].snapRefMode, 'cs');
  assert.equal(rsCalls[0].modelName, 'anima-turbo-v1.2.safetensors');
  await rsCtx.expandCreatorRsNatural({
    kind: 'anima', mode: 'text', useSnapRef: true, snapRefMode: 'style',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors', modelName: 'anima-turbo-v1.2.safetensors'
  }, '미쿠와 감우');
  assert.equal(rsCalls.at(-1).appearance, true);
  assert.equal(rsCalls.at(-1).snapRefMode, 'style');
});

test('Task 5: MOSS checkpoint compatibility classification, verified Base option without changing default, and SnapRef concise conversion', async () => {
  const mainSrc = readSrc('main.js');
  const ctx = vm.createContext({
    path,
    fs: {
      readdirSync: () => [
        { name: 'moss_image_sft_int8_convrot.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'moss_image_base_int8_convrot.safetensors', isDirectory: () => false, isFile: () => true },
        { name: 'moss_image_base_bf16.safetensors', isDirectory: () => false, isFile: () => true }
      ]
    },
    creatorComfyRoot: '/virtual/comfy',
    CREATOR_ANIMA_NUDE_MODEL: 'nude.safetensors',
    Moss: { files: [['diffusion_models', 'moss_image_sft_int8_convrot.safetensors']] },
    Qwen: { files: [['diffusion_models', 'qwen.safetensors']] },
    FineV4: { MODEL: 'fine_v4.safetensors' },
    OFFICIAL_KREA2_REALISTIC_MODEL: 'krea2.safetensors',
    PERSONAL_REALISTIC_MODEL: 'personal.safetensors',
    CREATOR_H3_REF_MODEL: 'h3ref.safetensors',
    CREATOR_H3_POSE_DETECTOR: 'h3pose.safetensors',
    CREATOR_H3_BETA5_MODEL: 'h3beta.safetensors',
    CREATOR_H3_SINGULARITY_MODEL: 'h3sing.safetensors',
    CREATOR_H3_TRIPRISM_MODEL: 'h3tri.safetensors'
  });
  const start = mainSrc.indexOf('// Anima picker is these three checkpoints');
  const end = mainSrc.indexOf('function creatorDiffusionModelNames');
  vm.runInContext(mainSrc.slice(start, end), ctx);
  install(ctx, 'main.js', ['creatorDiffusionModelNames', 'creatorModelChoices', 'resolveCreatorModel']);

  const mossChoices = ctx.creatorModelChoices('moss');
  assert.equal(mossChoices.defaultModel, 'moss_image_sft_int8_convrot.safetensors');
  const sftItem = mossChoices.models.find(item => item.name === 'moss_image_sft_int8_convrot.safetensors');
  const baseInt8Item = mossChoices.models.find(item => item.name === 'moss_image_base_int8_convrot.safetensors');
  const baseBf16Item = mossChoices.models.find(item => item.name === 'moss_image_base_bf16.safetensors');
  assert.equal(sftItem.isDefault, true);
  assert.equal(sftItem.verifiedOfficial, false);
  assert.equal(sftItem.compat, 'sft-int8-experimental');
  assert.equal(baseInt8Item.isDefault, false);
  assert.equal(baseInt8Item.verifiedOfficial, true);
  assert.equal(baseInt8Item.compat, 'base-int8-verified');
  assert.equal(baseBf16Item.verifiedOfficial, true);
  assert.equal(baseBf16Item.compat, 'base-bf16-official');
  assert.equal(ctx.resolveCreatorModel('moss', 'moss_image_base_int8_convrot.safetensors'), 'moss_image_base_int8_convrot.safetensors');

  // moss-workflow rejects all-zero SnapRef weights
  assert.throws(() => mossWorkflow.build({
    mode: 'text', prompt: '1girl at cafe', useSnapRef: true,
    uploadedSnapImage: 'ref1.webp', snapRefWeight1: 0,
    snapRefAdapter: 'snapref_moss_v1_pre1.safetensors'
  }), /비중이 모두 0/);

  // expandCreatorPrompt uses SNAPREF_CONCISE for moss SnapRef even when fidelity=creative, leaving normal moss creative untouched
  const sentSystems = [];
  const expCtx = vm.createContext({
    AbortController,
    setTimeout,
    clearTimeout,
    crypto: require('node:crypto'),
    PromptExtractor: extractor,
    PromptContract: contract,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    CharacterProfiles: { subjectPlan: () => ({ subjects: [] }), traitsForText: () => [] },
    creatorPromptDataRevision: () => 'rev1',
    creatorConversionCache: new contract.ConversionCache({ capacity: 16, ttlMs: 60000 }),
    containsSexualMinorRequest: () => false,
    checkServer: async () => true,
    PROMPT_PROFILES: { moss: { label: 'MOSS', guidance: '' } },
    gs20ActiveModel: async () => 'gemma-test',
    applyExplicitSubjectConstraints: () => {},
    alignRsLooks: (_p, looks) => looks,
    SERVER_HOST: '127.0.0.1',
    SERVER_PORT: 8080,
    settings: { creatorPromptTranslate: true, creatorSafetyLevel: 'none', creatorFidelityLevel: 'creative', creatorFcdbAppearance: false },
    findCharacterAppearance: async () => [],
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      sentSystems.push(body.messages[0].content);
      return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ prompt: '1girl sitting at a cafe table' }) } }] }) };
    }
  });
  install(expCtx, 'main.js', [
    'creatorConversionRoute', 'tidyRsText', 'animaSafetyTag', 'creatorPromptFallback',
    'peelAnimaPerson', 'finishAnimaScene', 'recommendedNegative', 'rememberConversion', 'animaLooksForCompiler',
    'expandCreatorPrompt'
  ]);

  await expCtx.expandCreatorPrompt({
    kind: 'moss', request: '카페 테이블에 앉아 있다', fidelity: 'creative',
    useSnapRef: true, snapRefMode: 'moss', snapRefAdapter: 'snapref_moss_v1_pre1.safetensors',
    modelName: 'moss_image_base_int8_convrot.safetensors'
  });
  assert.match(sentSystems[0], /FIDELITY: SNAPREF_CONCISE/);
  assert.doesNotMatch(sentSystems[0], /FIDELITY: CREATIVE/);
  assert.match(sentSystems[0], /MOSS SnapRef 모드/);

  await expCtx.expandCreatorPrompt({
    kind: 'moss', request: '카페 테이블에 앉아 있다', fidelity: 'creative'
  });
  assert.match(sentSystems[1], /FIDELITY: CREATIVE/);
  assert.doesNotMatch(sentSystems[1], /SNAPREF_CONCISE/);
});

test('Task 6: MOSS SnapRef UI diagnostics, snapRefAdapter weightOnly invalidation, and PromptInspector compat rows', () => {
  const uiCtx = vm.createContext({
    creatorModelChoicesCache: {
      moss: {
        defaultModel: 'moss_image_sft_int8_convrot.safetensors',
        models: [
          { name: 'moss_image_sft_int8_convrot.safetensors', compat: 'sft-int8-experimental', verifiedOfficial: false, badge: '비공식 SFT INT8 · 일반 기본 / SnapRef 편차 가능' },
          { name: 'moss_image_base_int8_convrot.safetensors', compat: 'base-int8-verified', verifiedOfficial: true, badge: 'Base INT8 ConvRot · SnapRef 호환 검증' }
        ]
      }
    }
  });
  install(uiCtx, 'renderer.js', ['mossCheckpointCompatInfo', 'buildMossSnapRefDiagnostics']);

  const diagSingle = uiCtx.buildMossSnapRefDiagnostics({
    modelName: '',
    feature: { snapRefMossIsnetis: true },
    slots: [
      { slot: 1, image: 'refA.webp', weight: 1.5 },
      { slot: 2, image: 'refB.webp', weight: 0 }
    ],
    strength: 1,
    fidelity: 0.5,
    background: 'auto',
    effectiveSteps: 28,
    effectiveCfg: 4,
    sampler: 'euler',
    scheduler: 'simple',
    slg: true
  });
  assert.equal(diagSingle.compat.verifiedOfficial, false);
  assert.equal(diagSingle.activeCount, 1);
  assert.equal(diagSingle.registeredCount, 2);
  assert.deepEqual(Array.from(diagSingle.excludedSlots), [2]);
  assert.match(diagSingle.refNote, /등록 2장 · 활성\(Weight>0\) 1장/);
  assert.match(diagSingle.refNote, /단일 참조에서는 0보다 큰 비중값이 총 강도에 영향을 주지 않습니다/);
  assert.match(diagSingle.summaryText, /비공식 SFT INT8/);
  assert.match(diagSingle.summaryText, /실전송 28스텝 · CFG 4/);

  const diagBaseCfgWarn = uiCtx.buildMossSnapRefDiagnostics({
    modelName: 'moss_image_base_int8_convrot.safetensors',
    feature: { snapRefMossIsnetis: true },
    slots: [
      { slot: 1, image: 'face.png', weight: 1 },
      { slot: 2, image: 'body.png', weight: 0.25 }
    ],
    strength: 1,
    fidelity: 0.6,
    background: 'keep',
    effectiveSteps: 28,
    effectiveCfg: 1,
    sampler: 'euler',
    scheduler: 'simple',
    slg: true
  });
  assert.equal(diagBaseCfgWarn.compat.verifiedOfficial, true);
  assert.equal(diagBaseCfgWarn.activeCount, 2);
  assert.match(diagBaseCfgWarn.maskHint, /배경 keep/);
  assert.match(diagBaseCfgWarn.summaryText, /CFG 1은 낮음/);

  const rendererSrc = readSrc('renderer.js');
  assert.match(rendererSrc, /field\.dataset\.mirroredSnapAdapter = String\(meta\.snapRefAdapter \|\| ''\)/);
  assert.match(rendererSrc, /mirroredSnapMode === activeSnapMode && mirroredSnapAdapter === activeSnapAdapter/);
  assert.match(rendererSrc, /\['체크포인트 호환', mossCompat\?\.badge \|\| ''\]/);
  assert.match(rendererSrc, /creatorMossSnapRefModelSelect/);
  assert.match(rendererSrc, /creatorMossSnapRefDiagnostics/);
});

test('Task 7: Per-mode MOSS checkpoint selection, legacy form migration, active-slot mask hint, and recommend toggle sync', () => {
  const modeCtx = vm.createContext({
    creatorModelChoicesCache: {
      moss: {
        defaultModel: 'moss_image_sft_int8_convrot.safetensors',
        models: [
          { name: 'moss_image_sft_int8_convrot.safetensors', compat: 'sft-int8-experimental', verifiedOfficial: false, badge: '비공식 SFT INT8' },
          { name: 'moss_image_base_int8_convrot.safetensors', compat: 'base-int8-verified', verifiedOfficial: true, badge: 'Base INT8 ConvRot · SnapRef 호환 검증' },
          { name: 'moss_image_base_bf16.safetensors', compat: 'base-bf16-official', verifiedOfficial: true, badge: '공식 Base BF16' }
        ]
      }
    },
    creatorMossModeModels: { normal: '', snapRef: null }
  });
  install(modeCtx, 'renderer.js', [
    'defaultMossSnapRefModel', 'resolveMossModeModelSelection', 'migrateMossModeModels',
    'mossCheckpointCompatInfo', 'buildMossSnapRefDiagnostics'
  ]);

  // 1) Normal mode defaults to '' (SFT INT8), SnapRef defaults to Base INT8 ConvRot when snapRef selection is unset (null)
  assert.equal(modeCtx.defaultMossSnapRefModel(), 'moss_image_base_int8_convrot.safetensors');
  const normalRes = modeCtx.resolveMossModeModelSelection(false);
  assert.equal(normalRes.modelName, '');
  const snapAutoRes = modeCtx.resolveMossModeModelSelection(true);
  assert.equal(snapAutoRes.modelName, 'moss_image_base_int8_convrot.safetensors');
  assert.equal(snapAutoRes.autoSwitched, true);

  // 2) Explicit manual SnapRef override (even '' SFT or BF16) stays separate from normal mode
  const snapManualSft = modeCtx.resolveMossModeModelSelection(true, modeCtx.creatorModelChoicesCache.moss, { normal: 'moss_image_base_bf16.safetensors', snapRef: '' });
  assert.equal(snapManualSft.modelName, '');
  assert.equal(snapManualSft.autoSwitched, false);
  const normalRestored = modeCtx.resolveMossModeModelSelection(false, modeCtx.creatorModelChoicesCache.moss, { normal: 'moss_image_base_bf16.safetensors', snapRef: '' });
  assert.equal(normalRestored.modelName, 'moss_image_base_bf16.safetensors');

  // 3) Legacy saved form migration
  const migratedOldNormal = modeCtx.migrateMossModeModels({ creatorMossUseSnapRef: false, creatorMossModelName: '' });
  assert.equal(migratedOldNormal.normal, '');
  assert.equal(migratedOldNormal.snapRef, null);
  const migratedOldSnapExplicit = modeCtx.migrateMossModeModels({ creatorMossUseSnapRef: true, creatorMossModelName: 'moss_image_base_bf16.safetensors' });
  assert.equal(migratedOldSnapExplicit.normal, '');
  assert.equal(migratedOldSnapExplicit.snapRef, 'moss_image_base_bf16.safetensors');
  const migratedNewExplicit = modeCtx.migrateMossModeModels({ creatorMossNormalModelName: '', creatorMossSnapRefModelName: '' });
  assert.equal(migratedNewExplicit.normal, '');
  assert.equal(migratedNewExplicit.snapRef, '');

  // 4) QA fixes: slot 1 weight=0 uses active slot count and never asserts mask success solely from extension
  const diagActiveOnly = modeCtx.buildMossSnapRefDiagnostics({
    modelName: 'moss_image_base_int8_convrot.safetensors',
    feature: { snapRefMossIsnetis: true },
    slots: [
      { slot: 1, image: 'opaque.jpg', weight: 0 },
      { slot: 2, image: 'char.webp', weight: 1 }
    ],
    strength: 1,
    fidelity: 1,
    background: 'auto',
    effectiveSteps: 28,
    effectiveCfg: 4
  });
  assert.equal(diagActiveOnly.activeCount, 1);
  assert.match(diagActiveOnly.maskHint, /확장자로 미확정/);
  assert.doesNotMatch(diagActiveOnly.maskHint, /투명 알파 우선/);

  // 5) QA fix: syncCreatorSamplerRecommend invokes renderCreatorMossFeatureTests
  const rendererSrc = readSrc('renderer.js');
  assert.match(rendererSrc, /function syncCreatorSamplerRecommend\(\)[\s\S]*?renderCreatorMossFeatureTests\(\)/);
});

test('Task 8: SnapRef runtime log parser measures real keys/KV, avoids fake numbers on cache hit, and warns on empty ref tokens', () => {
  const mainCtx = vm.createContext({});
  install(mainCtx, 'main.js', ['parseMossSnapRefRuntimeLogs']);

  const graph = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'moss_image_base_int8_convrot.safetensors' } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: '1girl sitting at a cafe' } },
    '70': { class_type: 'SnapRefMossAdvanced', inputs: { adapter: 'snapref_moss_v1_pre1.safetensors', strength: 1, fidelity: 0.75, background: 'auto', image_1: ['71', 0] } }
  };

  // 1) Measured apply + encode logs
  const rtMeasured = mainCtx.parseMossSnapRefRuntimeLogs([
    '[SnapRef Moss] snapref_moss_v1_pre1.safetensors (ta): 2 picture(s) [image_1 544x944, keys 762/2006 (alpha), weight 1; image_2 624x800, keys 1281/1998 (isnetis), weight 0.25], strength 1, fidelity 0.75',
    '[SnapRef Moss] snapref_moss_v1_pre1.safetensors: 2 reference(s) encoded in 0.42 s, 762+1281 keys, K/V 375 MB'
  ], graph, { registeredCount: 3, activeSlotCount: 2 });
  assert.equal(rtMeasured.registeredCount, 3);
  assert.equal(rtMeasured.activeSlotCount, 2);
  assert.equal(rtMeasured.keyEnsuredRefCount, 2);
  assert.equal(rtMeasured.keyEnsuredMeasured, true);
  assert.equal(rtMeasured.perRefKeys.length, 2);
  assert.equal(rtMeasured.perRefKeys[0].validKeys, 762);
  assert.equal(rtMeasured.perRefKeys[1].maskSource, 'isnetis');
  assert.equal(rtMeasured.kvMb, 375);
  assert.equal(rtMeasured.kvMbMeasured, true);
  assert.equal(rtMeasured.backgroundActual, 'alpha + isnetis');
  assert.equal(rtMeasured.emptyRefTokenWarning, '');

  // 2) Cache hit (ComfyUI reused node/store without logging encode/apply) -> unmeasured, never fabricated
  const rtCacheHit = mainCtx.parseMossSnapRefRuntimeLogs([], graph, { registeredCount: 2, activeSlotCount: 2 });
  assert.equal(rtCacheHit.kvMb, null);
  assert.equal(rtCacheHit.kvMbMeasured, false);
  assert.equal(rtCacheHit.keyEnsuredRefCount, null);
  assert.equal(rtCacheHit.keyEnsuredMeasured, false);
  assert.equal(rtCacheHit.runtimeStatus, 'unmeasured-cache-hit');

  // 3) Empty foreground token fallback or strength 0 -> warning set
  const rtEmptyMask = mainCtx.parseMossSnapRefRuntimeLogs([
    '[SnapRef Moss] snapref_moss_v1_pre1.safetensors (ta): 1 picture(s) [image_1 512x512, keys 1024/1024 (alpha found nothing, every key), weight 1], strength 1, fidelity 1'
  ], graph, { registeredCount: 1, activeSlotCount: 1 });
  assert.match(rtEmptyMask.emptyRefTokenWarning, /every key/);

  const rtStrength0 = mainCtx.parseMossSnapRefRuntimeLogs([
    '[SnapRef Moss] strength 0: the model is passed through unchanged'
  ], graph, { registeredCount: 1, activeSlotCount: 1 });
  assert.equal(rtStrength0.passthroughUnchanged, true);
  assert.equal(rtStrength0.keyEnsuredRefCount, 0);
  assert.match(rtStrength0.emptyRefTokenWarning, /Strength.*0/);

  // 4) PromptInspector renders unmeasured cache text honestly and surfaces empty token warning
  const inspCtx = vm.createContext({});
  install(inspCtx, 'renderer.js', ['buildMossInspectorRows']);
  const rowsCache = inspCtx.buildMossInspectorRows({ submission: { snapRefRuntime: rtCacheHit } });
  const rowMap = Object.fromEntries(rowsCache);
  assert.match(rowMap['Reference K/V 메모리'], /미측정 \(캐시 재사용/);
  assert.match(rowMap['유효 Key 확보 참조'], /미측정 \(캐시 재사용\)/);

  const rowsWarn = inspCtx.buildMossInspectorRows({ submission: { snapRefRuntime: rtStrength0 } });
  const warnMap = Object.fromEntries(rowsWarn);
  assert.match(warnMap['SnapRef 경고'], /Strength.*0/);
});
