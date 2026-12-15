'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const srcDir = path.join(__dirname, '..', '..', 'src');
const SnapRefReference = require(path.join(srcDir, 'snapref-reference.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));
const PromptContract = require(path.join(srcDir, 'prompt-contract.js'));
const PromptExtractor = require(path.join(srcDir, 'prompt-extractor.js'));
const PromptParts = require(path.join(srcDir, 'prompt-parts.js'));
const AnimaCompiler = require(path.join(srcDir, 'anima-compiler.js'));
const StyleDnaCompiler = require(path.join(srcDir, 'style-dna-compiler.js'));
const StyleDnaService = require(path.join(srcDir, 'style-dna-service.js'));

const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

function sliceFunction(source, name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const rest = source.slice(match.index);
  const end = /^\}/m.exec(rest);
  assert.ok(end, `Unclosed function ${name}`);
  return rest.slice(0, end.index + 1);
}

const ADAPTER_V3 = 'snapref_v3.safetensors';
const ADAPTER_V2S = 'snapref_v2s_pre1_fp8.safetensors';

function makeGraphCtx() {
  const ctx = {
    Math, Number, String, Array, Boolean, Object, Set, Error,
    SnapRefReference,
    CREATOR_ANIMA_NEGATIVE: 'worst quality, low quality',
    resolveCreatorModel: (_, m) => m || 'anima-base-v1.0.safetensors',
    creatorSnapRefCountTag: () => '',
    creatorAppendSnapRefCount: p => p,
    creatorAppendCameraText: p => p,
    creatorNode: (class_type, inputs) => ({ class_type, inputs }),
    creatorRef: (id, index = 0) => [String(id), index],
    creatorSeed: s => (s != null ? Number(s) : 442743729),
    parseCreatorSize: () => [832, 1216],
    alignCreatorSize: (w, h) => [w || 832, h || 1216],
    creatorAnimaSize: () => [832, 1216],
    creatorAuraFlowShift: (model, clip, steps, cfg) => ({ steps, cfg, sampler: 'euler', scheduler: 'simple', shift: 3 }),
    creatorFlowScheduler: (s, f) => s || f || 'simple',
    creatorRsScheduler: () => 'simple',
    creatorRsParts: () => [],
    creatorCameraLora: () => '',
    creatorCameraLoraName: () => '',
    creatorSnapWeight: v => v,
    findCreatorSnapRefAdapterSha256: () => '',
    AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js'))
  };
  vm.createContext(ctx);
  vm.runInContext([
    'clampNumber', 'clampInt', 'creatorSnapRefMode',
    'isCreatorSnapRefV3Adapter', 'isCreatorSnapRefV3Model',
    'assertCreatorSnapRefV3Duo', 'creatorSnapRefV3MixPlan',
    'buildCreatorSnapRefV3Mix', 'buildCreatorImageGraph'
  ].map(n => sliceFunction(mainSrc, n)).join('\n\n'), ctx, { filename: 'main.js' });
  return ctx;
}

function makeRendererCtx(overrides = {}) {
  const elements = new Map([
    ['creatorAnimaMode', { value: 'text' }],
    ['creatorAnimaUseSnapRef', { checked: true }],
    ['creatorAnimaSnapRefMode', { value: 'cs' }],
    ['creatorAnimaSnapRefLegacy', { checked: false }],
    ['creatorAnimaSnapRefTwoCharacters', { checked: false }],
    ['creatorAnimaSnapRefCount', { value: '' }],
    ['creatorAnimaSnapRefFidelity', { value: '1' }],
    ['creatorAnimaPrompt', { value: '카페에 앉아 웃고 있다' }],
    ['creatorAnimaSnapRefMixCount', { textContent: '' }],
    ['creatorAnimaSnapRefMixGuide', { textContent: '' }],
    ['creatorAnimaSnapRefWarning', { textContent: '', hidden: true }],
    ['creatorAnimaSnapRefMixClear', { disabled: false }],
    ['creatorAnimaSnapRefMixAdd', { disabled: false }],
    ['creatorAnimaUseRsSampler', { checked: false }],
    ['creatorAnimaUseCamera', { checked: false }],
    ['creatorMingMode', { value: 'text' }],
    ...(overrides.elements || [])
  ]);
  const state = {
    creatorAnimaSnapRefReferences: [],
    creatorAnimaSnapRefMixSlots: [],
    creatorAnimaSnapRefMixMeta: {},
    creator: {},
    backend: {},
    settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorPromptTranslate: true },
    ...(overrides.state || {})
  };
  const ctx = vm.createContext({
    Math, Number, String, Array, Boolean, Object, Set, JSON, Date,
    state,
    creatorModelSelection: { anima: 'anima-base-v1.0.safetensors', ming: '' },
    creatorLastFeatureStatus: {
      snapRefV3Adapter: ADAPTER_V3,
      snapRefV3Style: true,
      snapRefV3Duo: true,
      snapRefV3Mix: true,
      snapRefV3Simple: true,
      snapRefNodeRevision: 'a8e5b05e19408e40054068c4eca46d623b4fbeb4'
    },
    window: { PromptContract },
    PromptContract,
    document: { getElementById: id => elements.get(id) || null },
    creatorInputValue: id => elements.get(id)?.value || '',
    creatorChecked: id => Boolean(elements.get(id)?.checked),
    creatorActiveModeForKind: kind => kind === 'ming' ? (elements.get('creatorMingMode')?.value || 'text') : (elements.get('creatorAnimaMode')?.value || 'text'),
    creatorAppearanceOption: () => true,
    creatorAnimaProfileId: () => 'base',
    recentCreatorContext: () => '',
    activeConversation: () => null,
    creatorPinPolicyVersion: () => 2,
    extractPinsForConfig: () => []
  });
  vm.runInContext([
    "const SNAPREF_UPSTREAM_NODE_REVISION = 'a8e5b05e19408e40054068c4eca46d623b4fbeb4';",
    'let creatorConversionEpoch = 0;',
    sliceFunction(rendererSrc, 'normalizeAnimaSnapRefMixSlots'),
    sliceFunction(rendererSrc, 'computeAnimaSnapRefDigest'),
    sliceFunction(rendererSrc, 'creatorAnimaSnapRefV3Form'),
    sliceFunction(rendererSrc, 'creatorActiveSnapInfo'),
    sliceFunction(rendererSrc, 'buildCreatorConversionConfig'),
    sliceFunction(rendererSrc, 'animaSnapRefDuoPromptConflict'),
    sliceFunction(rendererSrc, 'isSameSnapRefSlot'),
    sliceFunction(rendererSrc, 'hasDuplicateSnapRefSlot'),
    sliceFunction(rendererSrc, 'renderAnimaSnapRefCardStatus')
  ].join('\n\n'), ctx, { filename: 'renderer.js' });
  return { ctx, elements, state };
}

test('P0-A Graph & IPC: SnapRefSimple builds 1..8 slots, HF08 strengths, text-companion, role-only Mix, and rejects invalid boundaries', () => {
  const ctx = makeGraphCtx();
  const baseReq = {
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-base-v1.0.safetensors',
    prompt: '1girl, sitting, cafe',
    seed: 442743729,
    steps: 28,
    cfg: 4.5,
    useSnapRef: true,
    snapRefVersion: 'v3',
    snapRefAdapter: ADAPTER_V3
  };

  // HF08 normal mix: 2 images with 1.0 and 0.4, twoCharacters OFF -> SnapRefSimple C&S
  const hf08 = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'cs',
    snapRefTwoCharacters: false,
    snapRefFidelity: 1.0,
    snapRefReferences: [
      { id: '1', path: 'char_a.png', role: 'cs', strength: 1.0, sha256: 'a'.repeat(64) },
      { id: '2', path: 'mech_b.png', role: 'cs', strength: 0.4, sha256: 'b'.repeat(64) }
    ],
    uploadedSnapRefReferences: [
      { id: '1', uploadedName: 'GemmaStudio/cache/' + 'a'.repeat(64) + '.png', role: 'cs', strength: 1.0, sha256: 'a'.repeat(64) },
      { id: '2', uploadedName: 'GemmaStudio/cache/' + 'b'.repeat(64) + '.png', role: 'cs', strength: 0.4, sha256: 'b'.repeat(64) }
    ]
  }, 'CreatorHub/hf08');
  assert.equal(hf08.graph['33'].class_type, 'SnapRefSimple');
  assert.equal(hf08.graph['33'].inputs.mode, 'Character & Style');
  assert.equal(hf08.graph['33'].inputs.strength, 1.0);
  assert.equal(hf08.graph['33'].inputs.strength_2, 0.4);
  assert.equal(hf08.graph['33'].inputs.fidelity, 1.0);
  assert.equal(hf08.graph['33'].inputs.two_characters, undefined);

  // Mix with 8 slots, zero-strength & empty compaction, and 2 distinct chars + style
  const rawRefs = [
    { id: '1', path: 'c1.png', role: 'char', strength: 1.2 },
    { id: '2', path: 'zero.png', role: 'style', strength: 0 },
    { id: '3', path: '', role: 'char', strength: 1 },
    { id: '4', path: 'c2.png', role: 'cs', strength: 0.8 },
    { id: '5', path: 's1.png', role: 'style', strength: 0.5 },
    { id: '6', path: 's2.png', role: 'style', strength: 0.9 },
    { id: '7', path: 's3.png', role: 'style', strength: 1.1 },
    { id: '8', path: 's4.png', role: 'style', strength: 1.3 }
  ];
  const activePlan = SnapRefReference.plan({ snapRefMode: 'mix', snapRefTwoCharacters: true, snapRefFidelity: 0.75, snapRefReferences: rawRefs });
  const uploaded = activePlan.slots.map((s, idx) => ({ id: s.id, uploadedName: `up_${idx + 1}.png`, role: s.role, strength: s.strength }));
  const builtMix = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'mix',
    snapRefTwoCharacters: true,
    snapRefFidelity: 0.75,
    snapRefReferences: rawRefs,
    uploadedSnapRefReferences: uploaded
  }, 'CreatorHub/mix');
  const s33 = builtMix.graph['33'].inputs;
  assert.equal(s33.mode, 'Mix');
  assert.equal(s33.two_characters, true);
  assert.equal(s33.mix_roles, 'char,cs,style,style,style,style');
  assert.equal(s33.reference_6, 'up_6.png');
  assert.equal(s33.strength_6, 1.3);
  assert.equal(s33.reference_7, undefined);

  // 8 active slots max & 9th rejected
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), path: `s${i + 1}.png`, role: 'style', strength: 1 }));
  const built8 = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'style',
    snapRefTwoCharacters: true, // style mode forces twoCharacters false
    snapRefReferences: eight,
    uploadedSnapRefReferences: eight.map((s, i) => ({ id: s.id, uploadedName: `up_${i + 1}.png`, role: 'style', strength: 1 }))
  }, 'CreatorHub/eight');
  assert.equal(built8.graph['33'].inputs.mode, 'Style');
  assert.equal(built8.graph['33'].inputs.reference_8, 'up_8.png');
  assert.equal(built8.graph['33'].inputs.two_characters, undefined);
  assert.throws(() => ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'style',
    snapRefReferences: [...eight, { id: '9', path: 's9.png', role: 'style', strength: 1 }],
    uploadedSnapRefReferences: [...eight, { id: '9', path: 's9.png', role: 'style', strength: 1 }].map((s, i) => ({ id: s.id, uploadedName: `up_${i + 1}.png`, role: 'style', strength: 1 }))
  }, 'CreatorHub/nine'));

  // 1 character image + text companion allowed; Style-only Mix & Character-only Mix allowed
  const oneCharDuo = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'char',
    snapRefTwoCharacters: true,
    snapRefReferences: [{ id: '1', path: 'c1.png', role: 'char', strength: 1 }],
    uploadedSnapRefReferences: [{ id: '1', uploadedName: 'c1.png', role: 'char', strength: 1 }]
  }, 'CreatorHub/companion');
  assert.equal(oneCharDuo.graph['33'].inputs.two_characters, true);
  assert.equal(oneCharDuo.graph['33'].inputs.mode, 'Character');

  const styleOnlyMix = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'mix',
    snapRefReferences: [{ id: '1', path: 'art.png', role: 'style', strength: 0.7 }],
    uploadedSnapRefReferences: [{ id: '1', uploadedName: 'art.png', role: 'style', strength: 0.7 }]
  }, 'CreatorHub/style-mix');
  assert.equal(styleOnlyMix.graph['33'].inputs.mix_roles, 'style');

  const charOnlyMix = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'mix',
    snapRefReferences: [{ id: '1', path: 'c1.png', role: 'char', strength: 1.1 }],
    uploadedSnapRefReferences: [{ id: '1', uploadedName: 'c1.png', role: 'char', strength: 1.1 }]
  }, 'CreatorHub/char-mix');
  assert.equal(charOnlyMix.graph['33'].inputs.mix_roles, 'char');

  // 3rd character under twoCharacters rejected; duplicate sha256 under twoCharacters rejected; undefined snapRefReferences falls back safely
  assert.throws(() => ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'mix',
    snapRefTwoCharacters: true,
    snapRefReferences: [
      { id: '1', path: 'a.png', role: 'char', strength: 1 },
      { id: '2', path: 'b.png', role: 'cs', strength: 1 },
      { id: '3', path: 'c.png', role: 'char', strength: 1 }
    ],
    uploadedSnapRefReferences: [
      { id: '1', uploadedName: 'a.png', role: 'char', strength: 1 },
      { id: '2', uploadedName: 'b.png', role: 'cs', strength: 1 },
      { id: '3', uploadedName: 'c.png', role: 'char', strength: 1 }
    ]
  }, 'CreatorHub/three-chars'));

  assert.throws(() => ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefMode: 'cs',
    snapRefTwoCharacters: true,
    snapRefReferences: [
      { id: '1', path: 'a.png', role: 'cs', strength: 1, sha256: 'c'.repeat(64) },
      { id: '2', path: 'copy_a.png', role: 'cs', strength: 1, sha256: 'c'.repeat(64) }
    ],
    uploadedSnapRefReferences: [
      { id: '1', uploadedName: 'a.png', role: 'cs', strength: 1, sha256: 'c'.repeat(64) },
      { id: '2', uploadedName: 'copy_a.png', role: 'cs', strength: 1, sha256: 'c'.repeat(64) }
    ]
  }, 'CreatorHub/dup-sha'));

  // Undefined snapRefReferences preserves legacy Advanced path
  const legacyAdv = ctx.buildCreatorImageGraph({
    ...baseReq,
    snapRefVersion: 'legacy',
    snapRefAdapter: ADAPTER_V2S,
    snapRefMode: 'cs',
    snapRefReferences: undefined,
    uploadedSnapImage: 'legacy.png',
    snapRefStrength: 0,
    snapRefWeight1: 1
  }, 'CreatorHub/legacy-undef');
  assert.equal(legacyAdv.graph['33'].class_type, 'SnapRef');
});

test('P0-B Renderer UI & Status: HF08 conflict, duplicate warnings, legacy toggle, clear-all, recommended, and inspector accuracy', () => {
  // Structural wiring checks in index.html & renderer.js
  assert.match(htmlSrc, /id="creatorAnimaSnapRefLegacy" type="checkbox"/);
  assert.match(htmlSrc, /id="creatorAnimaSnapRefWarning" class="creator-model-note" role="status" hidden/);
  assert.match(rendererSrc, /for \(const id of \['creatorAnimaSnapRefLegacy', 'creatorAnimaSnapRefTwoCharacters'/);
  assert.match(rendererSrc, /state\.creatorAnimaSnapRefReferences = \[\]/);
  assert.match(rendererSrc, /state\.creatorAnimaSnapRefReferences = \(state\.creatorAnimaSnapRefReferences \|\| \[\]\)\.map/);
  assert.match(rendererSrc, /if \(id === 'creatorAnimaPrompt' && typeof renderAnimaSnapRefCardStatus === 'function'/);
  assert.match(rendererSrc, /snapInfo\?\.strengthScale !== 'linear'/);
  assert.match(rendererSrc, /snapRuntime\?\.engine !== 'SnapRefSimple'/);

  const { ctx, elements, state } = makeRendererCtx({
    state: {
      creatorAnimaSnapRefReferences: [
        { id: 'r1', path: 'char1.png', role: 'cs', strength: 1.0 },
        { id: 'r2', path: 'mech.png', role: 'cs', strength: 0.4 }
      ],
      creatorAnimaSnapRefMixMeta: {
        'char1.png': { sha256: '1'.repeat(64) },
        'mech.png': { sha256: '2'.repeat(64) }
      }
    }
  });

  // HF08: Two characters ON + '1girl, solo, ...' triggers conflict warning
  elements.get('creatorAnimaSnapRefTwoCharacters').checked = true;
  elements.get('creatorAnimaPrompt').value = '1girl, solo, full body, sitting, cafe, holding cup, smile';
  ctx.renderAnimaSnapRefCardStatus();
  assert.equal(elements.get('creatorAnimaSnapRefWarning').hidden, false);
  assert.match(elements.get('creatorAnimaSnapRefWarning').textContent, /한 명을 나타내는 표현/);

  // HF08 normal mixing: Two characters OFF clears conflict warning
  elements.get('creatorAnimaSnapRefTwoCharacters').checked = false;
  ctx.renderAnimaSnapRefCardStatus();
  assert.equal(elements.get('creatorAnimaSnapRefWarning').hidden, true);

  // Two characters ON + 1 active char + '2girls, cafe' -> companion guidance
  state.creatorAnimaSnapRefReferences = [{ id: 'r1', path: 'char1.png', role: 'char', strength: 1.0 }];
  elements.get('creatorAnimaSnapRefTwoCharacters').checked = true;
  elements.get('creatorAnimaPrompt').value = '2girls, cafe, smiling';
  ctx.renderAnimaSnapRefCardStatus();
  assert.equal(elements.get('creatorAnimaSnapRefWarning').hidden, false);
  assert.match(elements.get('creatorAnimaSnapRefWarning').textContent, /두 번째 캐릭터/);

  // Duplicate image by sha256 under twoCharacters triggers explicit duplicate error
  state.creatorAnimaSnapRefReferences = [
    { id: 'r1', path: 'char1.png', role: 'char', strength: 1.0 },
    { id: 'r2', path: 'char1_copy.png', role: 'char', strength: 1.0 }
  ];
  state.creatorAnimaSnapRefMixMeta['char1_copy.png'] = { sha256: '1'.repeat(64) };
  ctx.renderAnimaSnapRefCardStatus();
  assert.match(elements.get('creatorAnimaSnapRefWarning').textContent, /서로 다른 이미지/);
});

test('P0-C Prompt & Cache Contract: strength tuning keeps cache valid; 0-boundary, role, mode, duo, count invalidate; writer cleans & preserves', async () => {
  const { ctx, elements, state } = makeRendererCtx({
    elements: [
      ['creatorAnimaSnapRefMode', { value: 'cs' }],
      ['creatorAnimaSnapRefTwoCharacters', { checked: false }],
      ['creatorAnimaSnapRefCount', { value: '' }]
    ],
    state: {
      creatorAnimaSnapRefReferences: [
        { id: 'r1', path: 'a.png', role: 'cs', strength: 1.0 },
        { id: 'r2', path: 'b.png', role: 'cs', strength: 1.0 }
      ],
      creatorAnimaSnapRefMixMeta: {
        'a.png': { sha256: 'a'.repeat(64) },
        'b.png': { sha256: 'b'.repeat(64) }
      }
    }
  });

  const cfg1 = ctx.buildCreatorConversionConfig('anima');
  assert.equal(cfg1.snapRefRolePolicy, 'v3');
  assert.equal(cfg1.appearance, false);
  const key1 = PromptContract.makeConversionKey(cfg1);

  // Positive strength change (1.0 -> 0.4) keeps digest, key, and diff stable (no redundant LLM reconversion)
  state.creatorAnimaSnapRefReferences[1].strength = 0.4;
  const cfgWeightTune = ctx.buildCreatorConversionConfig('anima');
  assert.equal(PromptContract.makeConversionKey(cfgWeightTune), key1);
  assert.equal(PromptContract.diffConversionConfigs(cfg1, cfgWeightTune).stale, false);

  // Strength 0 boundary invalidates
  state.creatorAnimaSnapRefReferences[1].strength = 0;
  const cfgZero = ctx.buildCreatorConversionConfig('anima');
  assert.notEqual(PromptContract.makeConversionKey(cfgZero), key1);
  assert.equal(PromptContract.diffConversionConfigs(cfg1, cfgZero).stale, true);

  // Companion mode (1 active char + twoCharacters ON) enables appearance lookup and invalidates cache
  elements.get('creatorAnimaSnapRefTwoCharacters').checked = true;
  const cfgCompanion = ctx.buildCreatorConversionConfig('anima');
  assert.equal(cfgCompanion.snapRefTextCompanion, true);
  assert.equal(cfgCompanion.appearance, true);
  assert.notEqual(PromptContract.makeConversionKey(cfgCompanion), PromptContract.makeConversionKey(cfgZero));

  // Changing snapRefCount invalidates cache
  elements.get('creatorAnimaSnapRefCount').value = '2girls';
  const cfgCount = ctx.buildCreatorConversionConfig('anima');
  assert.equal(cfgCount.snapRefCount, '2girls');
  assert.equal(PromptContract.diffConversionConfigs(cfgCompanion, cfgCount).stale, true);
  assert.notEqual(PromptContract.makeConversionKey(cfgCount), PromptContract.makeConversionKey(cfgCompanion));

  // Role change under Mix invalidates cache
  elements.get('creatorAnimaSnapRefMode').value = 'mix';
  state.creatorAnimaSnapRefReferences[1].strength = 1.0;
  const cfgMixA = ctx.buildCreatorConversionConfig('anima');
  state.creatorAnimaSnapRefReferences[1].role = 'style';
  const cfgMixB = ctx.buildCreatorConversionConfig('anima');
  assert.notEqual(PromptContract.makeConversionKey(cfgMixA), PromptContract.makeConversionKey(cfgMixB));

  // PromptExtractor writer cleanup + AnimaCompiler integration
  const instCompanion = PromptExtractor.snapRefV3Instruction(
    PromptContract.snapRefV3PromptConfig({
      target: 'anima',
      snapRefMode: 'char',
      snapRefRolePolicy: 'v3',
      snapRefRoles: 'char',
      snapRefTwoCharacters: true,
      snapRefCount: ''
    }),
    { status: 'verified' }
  );
  assert.match(instCompanion, /검증된 상대 캐릭터/);
  assert.match(instCompanion, /solo 또는 단독 인원 태그를 쓰지 마세요/);

  // Test main.js expandCreatorPrompt end-to-end with mocked LLM + Danbooru lookup
  let lastSystemPrompt = '';
  let appearanceCalls = [];
  const expandCtx = vm.createContext({
    crypto,
    AbortController,
    setTimeout,
    clearTimeout,
    SERVER_HOST: '127.0.0.1',
    SERVER_PORT: 45454,
    PromptContract,
    PromptExtractor,
    PromptParts,
    AnimaCompiler,
    AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    CharacterProfiles: { clausesBySubject: () => new Map() },
    settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorFcdbAppearance: false },
    PROMPT_PROFILES: { anima: { label: 'Anima', guidance: '' } },
    creatorConversionCache: new Map(),
    rememberConversion: () => {},
    checkServer: async () => true,
    containsSexualMinorRequest: () => false,
    gs20ActiveModel: async () => 'test-qwen',
    creatorPromptDataRevision: () => 'rev-1',
    creatorPromptFallback: (_k, fb) => ({ prompt: fb, negativePrompt: 'worst quality' }),
    findCharacterAppearance: async (req, opts) => {
      appearanceCalls.push({ req, opts });
      return [{
        subjectId: 's1',
        tag: 'hatsune_miku',
        name: 'Hatsune Miku',
        traits: ['aqua hair', 'twintails', 'aqua eyes']
      }];
    },
    recommendedNegative: (_k, parsedNeg, fallbackNeg) => parsedNeg || fallbackNeg,
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      lastSystemPrompt = body.messages[0].content;
      return {
        ok: true,
        json: async () => ({
          choices: [{
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                prompt: '1girl, solo, blue hair, red eyes, school uniform, watercolor, @fake_artist, sitting, cafe, holding cup, smile',
                negativePrompt: 'worst quality, blurry'
              })
            }
          }]
        })
      };
    }
  });
  vm.runInContext([
    sliceFunction(mainSrc, 'creatorConversionRoute'),
    sliceFunction(mainSrc, 'animaSafetyTag'),
    sliceFunction(mainSrc, 'animaLooksForCompiler'),
    sliceFunction(mainSrc, 'expandCreatorPrompt')
  ].join('\n\n'), expandCtx, { filename: 'main.js' });

  // Case 1a: Image-ref C&S without clothing/look request strips hallucinated hair/eyes/clothing/style/@artist
  const csNoCloth = await expandCtx.expandCreatorPrompt({
    kind: 'anima',
    mode: 'text',
    request: '카페에 앉아 웃고 있다',
    animaProfile: 'turbo_b',
    modelName: 'anima-turbo-v1.2b.safetensors',
    useSnapRef: true,
    snapRefMode: 'cs',
    snapRefAdapter: ADAPTER_V3,
    snapRefRolePolicy: 'v3',
    snapRefRoles: 'cs,cs',
    snapRefTwoCharacters: false,
    snapRefImageDigest: 'dig-cs-plain'
  });
  assert.equal(appearanceCalls.length, 0);
  assert.equal(csNoCloth.conversion.appearanceEnabled, false);
  assert.equal(csNoCloth.conversion.snapRefRolePolicy, 'v3');
  assert.doesNotMatch(csNoCloth.prompt, /blue hair|red eyes|school uniform|watercolor|@fake_artist/);
  assert.match(csNoCloth.prompt, /sitting, cafe, holding cup, smile/);

  // Case 1b: Explicit user clothing override preserves clothing while still stripping hallucinated hair/eyes/style/@artist
  const csExpanded = await expandCtx.expandCreatorPrompt({
    kind: 'anima',
    mode: 'text',
    request: '교복 입고 카페에 앉아 웃고 있다',
    animaProfile: 'turbo_b',
    modelName: 'anima-turbo-v1.2b.safetensors',
    useSnapRef: true,
    snapRefMode: 'cs',
    snapRefAdapter: ADAPTER_V3,
    snapRefRolePolicy: 'v3',
    snapRefRoles: 'cs,cs',
    snapRefTwoCharacters: false,
    snapRefImageDigest: 'dig-cs'
  });
  assert.doesNotMatch(csExpanded.prompt, /blue hair|red eyes|watercolor|@fake_artist/);
  assert.match(csExpanded.prompt, /school uniform/);

  // Case 2: 1 image char + text companion (Hatsune Miku) enables limit:1 appearance lookup, strips solo/1girl, keeps verified companion
  const compExpanded = await expandCtx.expandCreatorPrompt({
    kind: 'anima',
    mode: 'text',
    request: '하츠네 미쿠와 함께 카페에 앉아 웃고 있다',
    animaProfile: 'base',
    modelName: 'anima-base-v1.0.safetensors',
    pinPolicyVersion: 2,
    useSnapRef: true,
    snapRefMode: 'char',
    snapRefAdapter: ADAPTER_V3,
    snapRefRolePolicy: 'v3',
    snapRefRoles: 'char',
    snapRefTwoCharacters: true,
    snapRefCount: '2girls',
    snapRefImageDigest: 'dig-comp',
    snapRefNodeRevision: 'a8e5b05e19408e40054068c4eca46d623b4fbeb4'
  });
  assert.equal(appearanceCalls.length, 1);
  assert.equal(appearanceCalls[0].opts.limit, 1);
  assert.match(lastSystemPrompt, /검증된 상대 캐릭터/);
  assert.equal(compExpanded.conversion.snapRefTextCompanion, true);
  assert.equal(compExpanded.conversion.snapRefTwoCharacters, true);
  assert.equal(compExpanded.conversion.snapRefCount, '2girls');
  assert.doesNotMatch(compExpanded.prompt, /\bsolo\b|@fake_artist/);
  assert.match(compExpanded.prompt, /2girls/);
  assert.match(compExpanded.prompt, /hatsune miku/i);
  assert.match(compExpanded.prompt, /aqua hair/);

  // Config returned from conversion matches renderer config without false staleness
  const rendererCompCfg = {
    ...cfgCount,
    snapRefMode: 'char',
    snapRefRoles: 'char',
    snapRefHasStyle: false,
    snapRefHasChar: true,
    snapRefImageDigest: 'dig-comp',
    snapRefAdapter: ADAPTER_V3,
    modelName: 'anima-base-v1.0.safetensors',
    animaProfile: 'base',
    useRsSampler: false
  };
  const diffComp = PromptContract.diffConversionConfigs(rendererCompCfg, compExpanded.conversion);
  assert.deepEqual(diffComp.reasons, []);
  assert.equal(diffComp.stale, false);
});

test('P0-D Submitted Trace & Style DNA B-Plan (SR16): trace matches real graph and Style DNA stays bypassed on SnapRef', async () => {
  const ctx = makeGraphCtx();
  const built = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-base-v1.0.safetensors',
    prompt: '2girls, cafe',
    seed: 442743729,
    steps: 28,
    cfg: 4.5,
    useSnapRef: true,
    snapRefVersion: 'v3',
    snapRefMode: 'mix',
    snapRefAdapter: ADAPTER_V3,
    snapRefTwoCharacters: true,
    snapRefFidelity: 0.65,
    snapRefReferences: [
      { id: '1', path: 'char.png', role: 'char', strength: 1.0 },
      { id: '2', path: 'skip.png', role: 'style', strength: 0 },
      { id: '3', path: 'style.png', role: 'style', strength: 0.4 }
    ],
    uploadedSnapRefReferences: [
      { id: '1', uploadedName: 'GemmaStudio/cache/char.png', role: 'char', strength: 1.0 },
      { id: '3', uploadedName: 'GemmaStudio/cache/style.png', role: 'style', strength: 0.4 }
    ]
  }, 'CreatorHub/trace');

  const traced = PromptTrace.captureSubmission(built.graph, { requestId: 'p0-trace' });
  assert.equal(traced.submittedSeed, 442743729);
  assert.equal(traced.snapRef.nodeClass, 'SnapRefSimple');
  assert.equal(traced.snapRef.mode, 'mix');
  assert.equal(traced.snapRef.twoCharacters, true);
  assert.equal(traced.snapRef.fidelity, 0.65);
  assert.equal(traced.snapRef.refCount, 2);
  assert.deepEqual(traced.snapRef.mixRoles, ['char', 'style']);
  assert.deepEqual(traced.snapRef.weights, [
    { slot: 1, role: 'char', weight: 1.0, reference: 'GemmaStudio/cache/char.png' },
    { slot: 2, role: 'style', weight: 0.4, reference: 'GemmaStudio/cache/style.png' }
  ]);

  // Style DNA B-plan preservation (SR16): SNAPREF_BYPASS and SNAPSHOT_INELIGIBLE
  const eligSnap = StyleDnaService.checkStyleDnaEligibility({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    useSnapRef: true
  });
  assert.equal(eligSnap.eligible, false);
  assert.equal(eligSnap.reason, 'SNAPREF_BYPASS');

  const compiledBypass = StyleDnaCompiler.compileStyleDna({
    modelId: 'anima:turbo_b',
    style: {
      schema_version: '1.0',
      measurements: {
        image_sha256: 'b'.repeat(64),
        width: 1024,
        height: 1024,
        aspect_ratio: '1:1',
        colors: [{ hex: '#FE0012', share_bp: 10000 }]
      },
      overview: { medium: 'anime', rendering: 'anime_coloring' },
      palette: { temperature: 'warm', saturation: 'balanced', contrast: 'high', scheme: 'pastel' },
      lighting: { quality: 'soft', direction: 'back', atmosphere: 'moody', film_grain: 'subtle' },
      composition: { framing: 'wide_shot', viewpoint: 'low_angle', depth_of_field: 'deep', balance: 'asymmetrical' },
      materials_geometry: { linework: 'bold', shading: 'cel', surface: 'glossy', stylization: 'exaggerated' },
      typography: { family: 'sans_serif', weight: 'bold', alignment: 'center' },
      reproduction: { must_keep: [], avoid: [] }
    },
    strength: 'strong',
    basePrompt: '1girl, sitting, cafe',
    useSnapRef: true
  });
  assert.equal(compiledBypass.applied, false);
  assert.equal(compiledBypass.final_prompt, '1girl, sitting, cafe');
});
