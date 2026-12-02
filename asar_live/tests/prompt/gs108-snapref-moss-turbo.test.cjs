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
  assert.equal(turbo.steps, 10);
  assert.equal(turbo.cfg, 1);
  assert.equal(turbo.sampler, 'euler');
  assert.equal(turbo.scheduler, 'simple');
  assert.equal(turbo.positive, 'masterpiece, best quality, score_7');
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
    creatorComfyRoot: '/virtual/comfy'
  });
  install(ctx, 'main.js', [
    'creatorSnapRefFiles', 'readSnapRefSummary', 'isSnapRefV2sAdapter',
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

  // v2a fallback when v2s is absent
  loras = ['snapref_v2a_fp8.safetensors'];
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
    AnimaCompiler: compiler,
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
