'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const ModelPresets = require(path.join(srcDir, 'model-presets.js'));
const CreatorEstimates = require(path.join(srcDir, 'creator-estimates.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));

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

test('Mix Presets: Base official (28/4.5), Aesthetic/Turbo experimental, linear strength scale, MOSS preserved', () => {
  const baseMix = ModelPresets.resolveTarget({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    useSnapRef: true,
    snapRefMode: 'mix'
  });
  assert.equal(baseMix.modeKey, 'snapref_mix');
  assert.equal(baseMix.provenance, 'official');
  assert.equal(baseMix.provenanceTier, 'official_workflow');
  assert.equal(baseMix.defaults.steps, 28);
  assert.equal(baseMix.defaults.cfg, 4.5);
  assert.equal(baseMix.defaults.sampler, 'euler');
  assert.equal(baseMix.defaults.scheduler, 'simple');
  assert.equal(baseMix.defaults.shift, 3);
  assert.equal(baseMix.defaults.snapRefFidelity, 1);
  assert.ok(baseMix.constraints.snapRefMixStrength);
  assert.equal(baseMix.constraints.snapRefMixStrength.min, 0);
  assert.equal(baseMix.constraints.snapRefMixStrength.max, 2);
  assert.ok(baseMix.unsupportedFields.includes('snapRefStrength'));
  assert.ok(baseMix.unsupportedFields.includes('rsSampler'));
  assert.ok(baseMix.unsupportedFields.includes('cameraLora'));

  const aestheticMix = ModelPresets.resolveTarget({
    kind: 'anima',
    modelName: 'anima-aesthetic-v1.1.safetensors',
    mode: 'text',
    useSnapRef: true,
    snapRefMode: 'mix'
  });
  assert.equal(aestheticMix.modeKey, 'snapref_mix');
  assert.equal(aestheticMix.provenanceTier, 'experimental');
  assert.equal(aestheticMix.defaults.steps, 30);
  assert.equal(aestheticMix.defaults.cfg, 4);

  const turboMix = ModelPresets.resolveTarget({
    kind: 'anima',
    modelName: 'anima-turbo-v1.2.safetensors',
    mode: 'text',
    useSnapRef: true,
    snapRefMode: 'mix'
  });
  assert.equal(turboMix.modeKey, 'snapref_mix');
  assert.equal(turboMix.provenanceTier, 'experimental');
  assert.equal(turboMix.defaults.steps, 8);
  assert.equal(turboMix.defaults.cfg, 1);

  const baseCs = ModelPresets.resolveTarget({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    useSnapRef: true,
    snapRefMode: 'cs'
  });
  assert.equal(baseCs.modeKey, 'snapref_cs');
  assert.equal(baseCs.provenanceTier, 'official');
  assert.equal(baseCs.defaults.steps, 28);
  assert.equal(baseCs.legacyOperational.defaults.steps, 40);

  const mossSnap = ModelPresets.resolveTarget({
    kind: 'moss',
    modelName: 'moss_image_sft_int8_convrot.safetensors',
    mode: 'text',
    useSnapRef: true
  });
  assert.equal(mossSnap.modeKey, 'snapref');
  assert.equal(mossSnap.defaults.cfg, 4);

  const estKey = CreatorEstimates.workload({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    useSnapRef: true,
    snapRefMode: 'mix',
    width: 1024,
    height: 1024,
    steps: 28
  });
  assert.match(estKey.key, /snapref-mix/);
});

test('main.js SnapRefSimple Mix graph: packs active slots (1..8), linear strengths, mix_roles, strict v2s, RS/Camera blocked, legacy untouched', () => {
  const mainSrc = readSrc('main.js');
  const clampFn = sliceFunction(mainSrc, 'clampNumber');
  const clampIntFn = sliceFunction(mainSrc, 'clampInt');
  const normFn = sliceFunction(mainSrc, 'normalizeAnimaSnapRefMixSlots');
  const modeFn = sliceFunction(mainSrc, 'creatorSnapRefMode');
  const graphFn = sliceFunction(mainSrc, 'buildCreatorImageGraph');
  const parserFn = sliceFunction(mainSrc, 'parseAnimaSnapRefRuntimeLogs');
  const revConst = mainSrc.match(/const SNAPREF_UPSTREAM_REVISION = '[^']+';/)?.[0] || "const SNAPREF_UPSTREAM_REVISION = '50403066f6f157a65457a4a9d872d6491cc3d276';";

  const ctx = vm.createContext({
    Math,
    Number,
    String,
    Array,
    Boolean,
    Object,
    Error,
    AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js')),
    CREATOR_ANIMA_NEGATIVE: 'worst quality',
    resolveCreatorModel: (_k, m) => m || 'anima-base-v1.0.safetensors',
    creatorSnapRefCountTag: () => '',
    creatorAppendSnapRefCount: (p) => p,
    creatorAppendCameraText: (p) => p,
    creatorNode: (class_type, inputs) => ({ class_type, inputs }),
    creatorRef: (id, idx = 0) => [String(id), idx],
    creatorSnapWeight: (v) => Math.max(0, Math.min(2, Number.isFinite(Number(v)) ? Number(v) : 1)),
    creatorSeed: (s) => (s != null ? Number(s) : 42),
    parseCreatorSize: () => [1024, 1024],
    alignCreatorSize: (w, h) => [w || 1024, h || 1024],
    creatorAnimaSize: () => [1024, 1024],
    creatorAuraFlowShift: (model, clip, steps, cfg) => ({ steps, cfg, sampler: 'euler', scheduler: 'simple', shift: 3 }),
    creatorFlowScheduler: (s, f) => s || f || 'simple',
    creatorRsScheduler: () => 'simple',
    creatorRsParts: () => [],
    creatorCameraLora: () => '',
    creatorCameraLoraName: () => '',
    findCreatorSnapRefAdapterSha256: () => '55a429f078d74f3e'
  });
  vm.runInContext([revConst, clampFn, clampIntFn, normFn, modeFn, graphFn, parserFn].join('\n\n'), ctx, { filename: 'main.js' });

  // Slot 1 disabled (strength 0), Slot 2 char (0.85), Slot 3 style (0.6) -> packed into reference / reference_2
  const mixPlan = ctx.normalizeAnimaSnapRefMixSlots([
    { path: 'C:\\skip.png', role: 'char', strength: 0 },
    { path: 'C:\\char.png', role: 'char', strength: 0.85 },
    { path: 'C:\\style.png', role: 'style', strength: 0.6 }
  ]);
  assert.equal(mixPlan.activeSlots.length, 2);
  assert.equal(mixPlan.mixRoles, 'char,style');
  assert.equal(mixPlan.hasChar, true);
  assert.equal(mixPlan.hasStyle, true);

  const builtMix = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl, standing',
    negativePrompt: 'lowres',
    useSnapRef: true,
    snapRefMode: 'mix',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    snapRefFidelity: 0.9,
    uploadedSnapMixSlots: [
      { uploadedName: 'char_up.png', role: 'char', strength: 0.85 },
      { uploadedName: 'style_up.png', role: 'style', strength: 0.6 }
    ]
  }, 'anima-mix');
  const node33 = builtMix.graph['33'];
  assert.equal(node33.class_type, 'SnapRefSimple');
  assert.equal(node33.inputs.mode, 'Mix');
  assert.equal(node33.inputs.adapter, 'snapref_v2s_pre1_fp8.safetensors');
  assert.equal(node33.inputs.reference, 'char_up.png');
  assert.equal(node33.inputs.strength, 0.85);
  assert.equal(node33.inputs.reference_2, 'style_up.png');
  assert.equal(node33.inputs.strength_2, 0.6);
  assert.equal(node33.inputs.mix_roles, 'char,style');
  assert.equal(node33.inputs.fidelity, 0.9);
  assert.equal(builtMix.graph['30'], undefined);

  // Up to 8 refs supported cleanly
  const eightUploads = Array.from({ length: 8 }, (_, idx) => ({
    uploadedName: `ref_${idx + 1}.png`,
    role: idx < 2 ? 'char' : 'style',
    strength: Number((1.2 - idx * 0.1).toFixed(2))
  }));
  const built8 = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl',
    useSnapRef: true,
    snapRefMode: 'mix',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    uploadedSnapMixSlots: eightUploads
  }, 'anima-mix-8');
  assert.equal(built8.graph['33'].inputs.reference_8, 'ref_8.png');
  assert.equal(built8.graph['33'].inputs.strength_8, 0.5);
  assert.equal(built8.graph['33'].inputs.mix_roles, 'char,char,style,style,style,style,style,style');

  // Style-only Mix allowed cleanly
  const builtStyleOnly = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl, blue dress',
    useSnapRef: true,
    snapRefMode: 'mix',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    uploadedSnapMixSlots: [{ uploadedName: 'only_style.png', role: 'style', strength: 1.1 }]
  }, 'anima-mix-style');
  assert.equal(builtStyleOnly.graph['33'].inputs.mix_roles, 'style');
  assert.equal(builtStyleOnly.graph['33'].inputs.strength, 1.1);

  // Missing adapter -> explicit error (no silent v2a fallback)
  assert.throws(() => ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl',
    useSnapRef: true,
    snapRefMode: 'mix',
    snapRefAdapter: '',
    uploadedSnapMixSlots: [{ uploadedName: 'char.png', role: 'char', strength: 1 }]
  }, 'mix-fail'), /v2s/);

  // RS & Camera incompatible with Mix
  assert.throws(() => ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl',
    useSnapRef: true,
    snapRefMode: 'mix',
    useRsSampler: true,
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    uploadedSnapMixSlots: [{ uploadedName: 'char.png', role: 'char', strength: 1 }]
  }, 'mix-rs-fail'), /RS|다인/);

  assert.throws(() => ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl',
    useSnapRef: true,
    snapRefMode: 'mix',
    useCamera: true,
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    uploadedSnapMixSlots: [{ uploadedName: 'char.png', role: 'char', strength: 1 }]
  }, 'mix-cam-fail'), /카메라/);

  // Legacy cs mode preserves SnapRef Advanced graph
  const builtLegacy = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    prompt: '1girl',
    useSnapRef: true,
    snapRefMode: 'cs',
    snapRefAdapter: 'snapref_v2s_pre1_fp8.safetensors',
    uploadedSnapImage: 'legacy.png',
    snapRefStrength: 0,
    snapRefFidelity: 1,
    snapRefWeight1: 1
  }, 'anima-cs');
  assert.equal(builtLegacy.graph['33'].class_type, 'SnapRef');
  assert.equal(builtLegacy.graph['33'].inputs.mode, 'cs');
  assert.equal(builtLegacy.graph['33'].inputs.strength, 0);
  assert.equal(ctx.clampNumber(0, -3, 3), 0);

  // Blockings #1, #2, #3, #4 regression assertions:
  const strictMainCtx = vm.createContext({
    path, fs: { existsSync: () => false, statSync: () => ({ isFile: () => false }) },
    creatorComfyRoot: 'C:\\virtual_comfy',
    crypto: require('node:crypto')
  });
  vm.runInContext([
    sliceFunction(mainSrc, 'isSnapRefV2sAdapter'),
    'const snapRefShaCache = new Map();',
    sliceFunction(mainSrc, 'readSnapRefAdapterSha256'),
    sliceFunction(mainSrc, 'findCreatorSnapRefAdapterSha256')
  ].join('\n\n'), strictMainCtx, { filename: 'main.js' });
  assert.equal(strictMainCtx.isSnapRefV2sAdapter('fake_v2s.safetensors', { style: false }), false);
  assert.equal(strictMainCtx.isSnapRefV2sAdapter('real_v2s.safetensors', { style: true }), true);
  assert.equal(strictMainCtx.findCreatorSnapRefAdapterSha256('..\\..\\outside_v2s.safetensors', false), '');

  const rendererSrc = readSrc('renderer.js');
  assert.match(rendererSrc, /getDroppedFilePath/);
  assert.match(rendererSrc, /fileDragDepth = 0/);
  assert.match(rendererSrc, /skipAutoAppearance = activeSnapMode && activeSnapMode !== 'style' && !\(activeSnapMode === 'mix' && !snapRefHasChar\)/);
  const mossRowsCtx = vm.createContext({});
  vm.runInContext(sliceFunction(rendererSrc, 'buildMossInspectorRows'), mossRowsCtx, { filename: 'renderer.js' });
  assert.equal(
    mossRowsCtx.buildMossInspectorRows({ conversion: { kind: 'anima' }, submission: { snapRefRuntime: { engine: 'SnapRefSimple (Mix)' } } }, null, [], []).length,
    0
  );

  // PromptTrace capture preserves Mix roles and leaves legacy SnapRef exact shape intact
  const mixTrace = PromptTrace.captureSubmission(builtMix.graph, { requestId: 'req-mix' });
  assert.equal(mixTrace.snapRef.nodeClass, 'SnapRefSimple');
  assert.equal(mixTrace.snapRef.mode, 'mix');
  assert.equal(mixTrace.snapRef.strengthScale, 'linear');
  assert.deepEqual(mixTrace.snapRef.mixRoles, ['char', 'style']);
  assert.deepEqual(mixTrace.snapRef.weights, [
    { slot: 1, role: 'char', weight: 0.85, reference: 'char_up.png' },
    { slot: 2, role: 'style', weight: 0.6, reference: 'style_up.png' }
  ]);

  const legacyTrace = PromptTrace.captureSubmission(builtLegacy.graph, { requestId: 'req-leg' });
  assert.deepEqual(Object.keys(legacyTrace.snapRef).sort(), ['adapter', 'background', 'fidelity', 'mode', 'nodeClass', 'refCount', 'strength', 'weights']);

  // Runtime log parser detects style block 10/28 and revision
  const rtInfo = ctx.parseAnimaSnapRefRuntimeLogs(
    ['[SnapRef Mix] ref#1 role=char str=0.85', '[SnapRef Mix] ref#2 role=style str=0.60 (style from block 10)'],
    builtMix.graph,
    { adapter: 'snapref_v2s_pre1_fp8.safetensors', activeCount: 2, inactiveZeroCount: 1, hasStyle: true }
  );
  assert.equal(rtInfo.engine, 'SnapRefSimple (Mix)');
  assert.equal(rtInfo.styleAppliedFromBlock, '10');
  assert.equal(rtInfo.activeCount, 2);
  assert.equal(rtInfo.inactiveZeroCount, 1);
  assert.equal(rtInfo.revision, '50403066f6f157a65457a4a9d872d6491cc3d276');
});

test('Renderer & PromptContract: Mix digest ignores >0 strength tuning, invalidates on 0<-> >0/role/order/sha256, gates appearance, isolates Ming', () => {
  const rendererSrc = readSrc('renderer.js');
  const htmlSrc = readSrc('index.html');
  assert.match(htmlSrc, /id="creatorAnimaSnapRefMixPanel"/);
  assert.match(htmlSrc, /<option value="mix">/);
  assert.match(rendererSrc, /creatorAnimaSnapRefMixSlots/);

  const normSlots = sliceFunction(rendererSrc, 'normalizeAnimaSnapRefMixSlots');
  const digestFn = sliceFunction(rendererSrc, 'computeAnimaSnapRefDigest');
  const activeSnapFn = sliceFunction(rendererSrc, 'creatorActiveSnapInfo');
  const configFn = sliceFunction(rendererSrc, 'buildCreatorConversionConfig');

  const elements = new Map([
    ['creatorAnimaMode', { value: 'text' }],
    ['creatorAnimaUseSnapRef', { checked: true }],
    ['creatorAnimaSnapRefMode', { value: 'mix' }],
    ['creatorAnimaUseRsSampler', { checked: false }],
    ['creatorAnimaUseCamera', { checked: false }],
    ['creatorMingMode', { value: 'image' }]
  ]);
  const rCtx = vm.createContext({
    Math, Number, String, Array, Boolean, Object, JSON, Date,
    state: {
      creatorAnimaSnapRefMixSlots: [
        { id: 's1', path: 'C:\\char.png', role: 'char', strength: 1 },
        { id: 's2', path: 'C:\\style.png', role: 'style', strength: 1 }
      ],
      creatorAnimaSnapRefMixMeta: {
        'C:\\char.png': { sha256: 'hashC1', size: 100 },
        'C:\\style.png': { sha256: 'hashS1', size: 200 }
      },
      creatorMingSourceImage: 'C:\\ming.png',
      creatorMingSourceImages: ['C:\\ming.png'],
      creatorMingImageMeta: { 'C:\\ming.png': { sha256: 'hashM1', size: 300 } },
      creator: {},
      backend: {},
      settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorPromptTranslate: true }
    },
    creatorModelSelection: { anima: 'anima-base-v1.0.safetensors', ming: '' },
    creatorLastFeatureStatus: {
      snapRefAdapter: 'snapref_v2a_fp8.safetensors',
      snapRefStyleAdapter: 'snapref_v2s_pre1_fp8.safetensors',
      snapRefNodeRevision: '50403066f6f157a65457a4a9d872d6491cc3d276'
    },
    window: { PromptContract },
    PromptContract,
    document: { getElementById: id => elements.get(id) || null },
    creatorInputValue: id => elements.get(id)?.value || '',
    creatorChecked: id => Boolean(elements.get(id)?.checked),
    creatorActiveModeForKind: kind => kind === 'ming' ? elements.get('creatorMingMode').value : elements.get('creatorAnimaMode').value,
    creatorAppearanceOption: () => true,
    creatorAnimaProfileId: () => 'base',
    recentCreatorContext: () => '',
    activeConversation: () => null,
    creatorPinPolicyVersion: () => 2,
    extractPinsForConfig: () => []
  });
  vm.runInContext([
    "const SNAPREF_UPSTREAM_NODE_REVISION = '50403066f6f157a65457a4a9d872d6491cc3d276';",
    "let animaSnapRefMixDraggedIndex = null;",
    normSlots, digestFn, activeSnapFn, configFn
  ].join('\n\n'), rCtx, { filename: 'renderer.js' });

  // Mix char+style: strictly selects v2s (NOT v2a), suppresses auto appearance
  const cfgBase = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(cfgBase.snapRefMode, 'mix');
  assert.equal(cfgBase.snapRefAdapter, 'snapref_v2s_pre1_fp8.safetensors');
  assert.equal(cfgBase.snapRefRoles, 'char,style');
  assert.equal(cfgBase.snapRefHasChar, true);
  assert.equal(cfgBase.snapRefHasStyle, true);
  assert.equal(cfgBase.appearance, false);
  const keyBase = PromptContract.makeConversionKey(cfgBase);

  // Adjusting >0 strength (1.0 -> 0.5) is non-stale and produces identical key & digest
  rCtx.state.creatorAnimaSnapRefMixSlots[1].strength = 0.5;
  const cfgStrengthTuning = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(PromptContract.diffConversionConfigs(cfgBase, cfgStrengthTuning).stale, false);
  assert.equal(PromptContract.makeConversionKey(cfgStrengthTuning), keyBase);

  // Setting strength to 0 (active -> excluded) invalidates conversion config & key
  rCtx.state.creatorAnimaSnapRefMixSlots[1].strength = 0;
  const cfgZeroed = rCtx.buildCreatorConversionConfig('anima');
  const diffZeroed = PromptContract.diffConversionConfigs(cfgBase, cfgZeroed);
  assert.equal(diffZeroed.stale, true);
  assert.notEqual(PromptContract.makeConversionKey(cfgZeroed), keyBase);

  // Style-only Mix enables auto appearance (because no character ref active)
  rCtx.state.creatorAnimaSnapRefMixSlots = [{ id: 's2', path: 'C:\\style.png', role: 'style', strength: 1 }];
  const cfgStyleOnly = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(cfgStyleOnly.snapRefHasChar, false);
  assert.equal(cfgStyleOnly.snapRefHasStyle, true);
  assert.equal(cfgStyleOnly.appearance, true);

  // Changing role (style -> cs) or SHA256 invalidates conversion key
  rCtx.state.creatorAnimaSnapRefMixSlots = [{ id: 's2', path: 'C:\\style.png', role: 'cs', strength: 1 }];
  const cfgRoleSwitch = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(PromptContract.diffConversionConfigs(cfgStyleOnly, cfgRoleSwitch).stale, true);

  rCtx.state.creatorAnimaSnapRefMixMeta['C:\\style.png'].sha256 = 'hashS2_edited';
  const cfgShaEdited = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(PromptContract.diffConversionConfigs(cfgRoleSwitch, cfgShaEdited).stale, true);

  // Legacy cs config matches server-side expandCreatorPrompt omission of mix-only snapRefHasChar/Style -> NOT stale!
  rCtx.state.creatorAnimaSnapRefImage = 'C:\\legacy.png';
  elements.get('creatorAnimaSnapRefMode').value = 'cs';
  const cfgLegacyCs = rCtx.buildCreatorConversionConfig('anima');
  assert.equal(cfgLegacyCs.snapRefMode, 'cs');
  assert.equal(cfgLegacyCs.snapRefHasChar, false);
  assert.equal(cfgLegacyCs.snapRefHasStyle, false);
  assert.equal(PromptContract.diffConversionConfigs({ ...cfgLegacyCs }, cfgLegacyCs).stale, false);

  // Ming Edit state remains strictly isolated from Anima Mix slots
  const cfgMing = rCtx.buildCreatorConversionConfig('ming');
  assert.equal(cfgMing.snapRefMode, '');
  assert.ok(cfgMing.sourceImageDigest);
  assert.notEqual(cfgMing.sourceImageDigest, cfgShaEdited.snapRefImageDigest);
});
