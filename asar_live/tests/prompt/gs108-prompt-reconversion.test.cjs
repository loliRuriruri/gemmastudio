'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const srcDir = path.join(__dirname, '..', '..', 'src');
const contract = require(path.join(srcDir, 'prompt-contract.js'));
const extractor = require(path.join(srcDir, 'prompt-extractor.js'));
const compiler = require(path.join(srcDir, 'anima-compiler.js'));
const trace = require(path.join(srcDir, 'prompt-trace.js'));
const parts = require(path.join(srcDir, 'prompt-parts.js'));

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

function makeField(id, initialValue = '') {
  const listeners = {};
  const keepTextarea = {
    value: '',
    listeners: {},
    classList: { contains: cls => cls === 'creator-source-keep-text' },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  };
  const noteEl = {
    hidden: true,
    classList: { contains: cls => cls === 'creator-source-keep' },
    querySelector: sel => (sel.includes('textarea') ? keepTextarea : null),
    offsetParent: null,
    scrollIntoView() {}
  };
  const parentAnchor = {
    children: [noteEl],
    dataset: {},
    addEventListener() {},
    prepend(el) { this.children.unshift(el); }
  };
  return {
    id,
    value: initialValue,
    dataset: {},
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      remove(c) { this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    closest: () => parentAnchor,
    parentElement: parentAnchor,
    offsetParent: null,
    scrollIntoView() {},
    focus() {},
    setSelectionRange() {},
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatchEvent() {},
    _note: noteEl,
    _keepTextarea: keepTextarea
  };
}

function createHarness(options = {}) {
  const fields = {
    creatorAnimaPrompt: makeField('creatorAnimaPrompt', options.animaText || '은발 소녀가 웃고 있다'),
    creatorAnimaImagePrompt: makeField('creatorAnimaImagePrompt', options.animaImage || ''),
    creatorRealPrompt: makeField('creatorRealPrompt', options.realText || ''),
    creatorQwenPrompt: makeField('creatorQwenPrompt', options.qwenText || ''),
    creatorMossPrompt: makeField('creatorMossPrompt', options.mossText || ''),
    creatorTextVideoPrompt: makeField('creatorTextVideoPrompt', options.videoText || ''),
    creatorImageVideoPrompt: makeField('creatorImageVideoPrompt', options.videoImage || ''),
    creatorAnimaMode: { value: options.animaMode || 'text' },
    creatorRealMode: { value: options.realMode || 'text' },
    creatorQwenMode: { value: options.qwenMode || 'text' },
    creatorMossMode: { value: options.mossMode || 'text' },
    creatorVideoMode: { value: options.videoMode || 'text' },
    creatorAnimaUseSnapRef: { checked: Boolean(options.animaSnapRef) },
    creatorAnimaSnapRefMode: { value: options.animaSnapMode || 'cs' },
    creatorMossUseSnapRef: { checked: Boolean(options.mossSnapRef) },
    creatorAnimaUseRsSampler: { checked: Boolean(options.animaRs) },
    creatorMossUseRsSampler: { checked: Boolean(options.mossRs) },
    creatorFindOtherNamesToggle: { checked: Boolean(options.pinV2) },
    creatorAnimaRsCommon: { value: '' },
    creatorMossRsCommon: { value: '' },
    cpiPreserveManualTags: { checked: options.preserveManual !== false },
    cpiSyncBadge: { className: '', hidden: true, textContent: '', classList: { cls: new Set(), add(c) { this.cls.add(c); }, has(c) { return this.cls.has(c); } } },
    cpiReconvertButton: { disabled: false, classList: { cls: new Set(), toggle(c, v) { if (v) this.cls.add(c); else this.cls.delete(c); } } },
    cpiConfigCompare: { hidden: true, textContent: '', classList: { cls: new Set(), toggle(c, v) { if (v) this.cls.add(c); else this.cls.delete(c); } } },
    cpiRecovery: { hidden: true },
    cpiRecoveryText: { textContent: '' }
  };
  const storage = new Map(Object.entries(options.initialStorage || {}));
  const expandCalls = [];
  const generateCalls = [];
  const settingsSaves = [];

  let activeExpandImpl = options.expandImpl || (async payload => ({
    prompt: `${payload.safety || 'sfw'}, ${payload.fidelity || 'balanced'}, ${payload.animaProfile || payload.kind}, ${payload.snapRefMode || 'normal'}, ${payload.appearance ? 'appear_on' : 'appear_off'}, silver hair, src_${contract.browserHash(payload.request)}`,
    negativePrompt: 'lowres, bad',
    conversion: {
      kind: payload.kind,
      mode: payload.mode || 'text',
      via: 'llm',
      safety: payload.safety || 'sfw',
      fidelity: payload.fidelity || 'balanced',
      appearance: payload.appearance !== false ? 'silver_hair' : '',
      appearanceEnabled: payload.appearance !== false,
      fcdb: ctx.state.settings.creatorFcdbAppearance === true,
      pinPolicyVersion: payload.pinPolicyVersion || 1,
      pins: extractor.pinnedCharacterTags(payload.request).map(item => item.tag),
      useRsSampler: Boolean(payload.rsLayout || payload.rsScene || payload.useRsSampler),
      animaProfile: payload.animaProfile || '',
      modelName: payload.modelName || '',
      snapRefMode: payload.snapRefMode || '',
      snapRefAdapter: payload.snapRefAdapter || '',
      writerIdentity: ctx.state.backend?.remoteModel || 'gemma-test',
      dataRevision: ctx.state.creator?.dataRevision || 'rev-1',
      contextHash: contract.browserHash(payload.context || ''),
      contractValidated: true,
      cacheHit: false,
      bypassCache: payload.bypassCache === true,
      autoScores: payload.kind === 'anima' ? ['score_7'] : []
    }
  }));

  let activeGenerateImpl = options.generateImpl || (async call => ({
    ok: true,
    submission: {
      requestId: call.trace?.requestId || 'req-1',
      status: 'queued',
      positive: call.prompt,
      steps: call.steps,
      cfg: call.cfg,
      seed: call.seed,
      size: call.size
    }
  }));

  const stateObj = {
    creatorTab: options.tab || 'anima',
    creator: { state: 'running', dataRevision: options.dataRevision || 'rev-1', capabilities: { image: true, moss: true, qwen: true, realistic: true, video: true } },
    backend: { state: 'ready', remoteModel: options.writerModel || 'gemma-4-31b' },
    creatorGenerating: false,
    creatorConverting: false,
    creatorOpen: true,
    promptConversions: {},
    promptConversionSlots: {},
    promptInspectorKind: options.tab || 'anima',
    promptInspectorOpen: true,
    promptInspectorPinned: false,
    settings: {
      creatorSafetyLevel: options.safety || 'sfw',
      creatorFidelityLevel: options.fidelity || 'balanced',
      creatorPromptTranslate: options.translate !== false,
      creatorUseCharacterAppearance: options.appearance !== false,
      creatorFcdbAppearance: Boolean(options.fcdb),
      creatorUseConvertedNegative: true
    }
  };

  const ctx = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    Promise,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Event: class { constructor(t) { this.type = t; } },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)); }
    },
    document: {
      getElementById: id => fields[id] || null
    },
    $: sel => (sel.startsWith('#') ? fields[sel.slice(1)] || null : null),
    $$: () => [],
    state: stateObj,
    elements: { creatorVideoMode: fields.creatorVideoMode },
    creatorModelSelection: {
      real: options.realModel || '',
      anima: options.animaModel || '',
      qwen: '',
      moss: options.mossModel || ''
    },
    creatorLastFeatureStatus: options.featureStatus || {
      snapRefAdapter: 'snapref_v2s.safetensors',
      snapRefStyleAdapter: 'snapref_v2s.safetensors',
      snapRefMossAdapter: 'snapref_moss_v1_pre1.safetensors'
    },
    creatorStepsCfg: { steps: 30, cfg: 4.5, seed: 42, size: '1024x1024' },
    activeConversation: () => ({ id: 'conv-1', messages: [] }),
    recentCreatorContext: () => options.context || '',
    creatorAppearanceOption: () => stateObj.settings.creatorUseCharacterAppearance !== false,
    creatorAnimaProfileId: () => (/turbo/i.test(ctx.creatorModelSelection.anima) ? 'turbo' : (/aesthetic/i.test(ctx.creatorModelSelection.anima) ? 'aesthetic' : 'base')),
    creatorUsesConvertedNegative: () => stateObj.settings.creatorUseConvertedNegative === true,
    creatorRandomMode: () => false,
    creatorRandomPrefix: () => '',
    creatorInputValue: id => (fields[id]?.value ?? ''),
    creatorChecked: id => Boolean(fields[id]?.checked),
    applyCreatorSamplerRecommendation: o => o,
    applyCreatorGeneration() {},
    prepareCreatorCompletionChime() {},
    applyCreatorGenerationStamps() {},
    creatorGenerationOptions: () => {
      const kind = stateObj.creatorTab;
      const mode = fields[`creator${kind[0].toUpperCase()}${kind.slice(1)}Mode`]?.value || 'text';
      const fieldId = ctx.creatorConversionSlotId(kind, mode);
      return {
        kind,
        mode,
        prompt: fields[fieldId]?.value || '',
        negativePrompt: '',
        modelName: ctx.creatorModelSelection[kind] || '',
        useSnapRef: kind === 'anima' ? fields.creatorAnimaUseSnapRef.checked : (kind === 'moss' ? fields.creatorMossUseSnapRef.checked : false),
        snapRefMode: kind === 'anima' ? fields.creatorAnimaSnapRefMode.value : '',
        useRsSampler: kind === 'anima' ? fields.creatorAnimaUseRsSampler.checked : fields.creatorMossUseRsSampler.checked,
        steps: ctx.creatorStepsCfg.steps,
        cfg: ctx.creatorStepsCfg.cfg,
        seed: ctx.creatorStepsCfg.seed,
        size: ctx.creatorStepsCfg.size,
        sourceImage: 'ref.png',
        snapRefImage: 'snap.png'
      };
    },
    creatorRsSegments: text => String(text || '').split(';').map(s => s.trim()).filter(Boolean),
    creatorRsReady: () => false,
    applyCreatorRsAutoLines() {},
    creatorRsPlainPart: p => String(p || '').trim(),
    showToast() {},
    setCreatorTab(t) { stateObj.creatorTab = t; },
    closeCreatorWeightPopover() {},
    PromptContract: contract,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    PromptExtractor: extractor,
    PromptParts: parts
  });

  ctx.window = {
    PromptContract: contract,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    PromptExtractor: extractor,
    gemma: {
      expandCreatorPrompt: async payload => {
        expandCalls.push(JSON.parse(JSON.stringify(payload)));
        return activeExpandImpl(payload);
      },
      generateCreator: async call => {
        generateCalls.push(JSON.parse(JSON.stringify(call)));
        return activeGenerateImpl(call);
      },
      cancelCreator() {},
      invalidateCreatorRequest() {},
      saveSettings: async next => {
        if (options.saveDelayMs) await new Promise(r => setTimeout(r, options.saveDelayMs));
        settingsSaves.push(JSON.parse(JSON.stringify(next)));
        return next;
      }
    }
  };

  // Load key definitions & helpers directly from renderer.js
  vm.runInContext(`
    const PROMPT_CONVERSIONS_KEY = 'gemma-studio-prompt-conversions';
    const PROMPT_CONVERSION_SLOTS_KEY = 'gemma-studio-prompt-slots';
    const PROMPT_PRESERVE_MANUAL_KEY = 'gemma-studio-preserve-manual-tags';
  `, ctx);

  install(ctx, 'renderer.js', [
    'loadPreserveManualTagsPref', 'savePreserveManualTagsPref', 'creatorShouldPreserveManualTags',
    'creatorRequestStillValid', 'creatorLedger', 'creatorPinPolicyVersion',
    'queueCreatorSettingsSave', 'awaitPendingCreatorSettings',
    'creatorActiveModeForKind', 'creatorConversionSlotId', 'creatorActiveSnapInfo',
    'extractPinsForConfig', 'buildCreatorConversionConfig', 'creatorExpandBlocked', 'creatorConversionBlockMessage',
    'showCreatorConversionRecovery', 'hideCreatorConversionRecovery',
    'loadPromptConversions', 'savePromptConversions',
    'defaultSlotIdForLegacyKind', 'loadPromptConversionSlots', 'savePromptConversionSlots',
    'creatorPromptWords', 'creatorConvertedPromptFieldId', 'creatorPromptTextarea', 'creatorPromptFieldKind',
    'saveCreatorSourceKeep', 'creatorSourceKeep', 'clearMirroredDataset', 'sendCreatorSourceToPrompt',
    'showCreatorSourceKeep', 'applyMirroredPromptDatasets', 'mirrorConvertedPrompt',
    'syncActiveConversionForKind', 'restoreMirroredPromptMarkers', 'recordPromptConversion',
    'creatorConversionDiffForKind', 'syncPromptConversionStatus', 'reconvertCreatorPrompt',
    'renderPromptInspector',
    'expandCreatorRsPeople', 'writeCreatorRsCommon', 'expandCreatorRsNatural', 'applyCreatorRsScene',
    'scheduleCreatorFormSave', 'cancelCreatorWithRandomRun',
    'startCreatorGeneration'
  ]);

  vm.runInContext(`
    const PROMPT_INSPECTOR_KINDS = ['real', 'anima', 'qwen', 'moss', 'video'];
    const PROMPT_INSPECTOR_LABELS = { real: 'Krea 2', anima: 'Anima 2D', qwen: 'Qwen', moss: 'MOSS', video: 'H3' };
    const PROMPT_VIA_TEXT = { llm: 'LLM', error: 'Error', offline: 'Offline', invalid: 'Invalid', text: 'Text', 'rs-count': 'RS', manual: 'Manual', 'manual+appearance': 'Manual+Appear', fallback: 'Fallback' };
    const SAFETY_LABELS_KO = { sfw: '전체이용가', mild: '약한 노출', nsfw: '성인', explicit: '노골적' };
    const FIDELITY_LABELS_KO = { strict: '설명에 충실', balanced: '균형', creative: '창작 확장' };
    let creatorTranslateBypassOnce = false;
    let creatorFormSilentDepth = 0;
    let creatorFormRevision = 0;
    let creatorGenerationCancel = false;
    let creatorActiveRequestId = '';
    let creatorRequestLedger = null;
    let creatorConversionEpoch = 0;
    let creatorSettingsSeq = 0;
    let creatorPendingSettingsSave = Promise.resolve();
    let creatorPreserveManualTags = loadPreserveManualTagsPref();
    let creatorRandomRun = null;
    const creatorMirrorTimers = {};
    let creatorWeightField = null;
    function saveCreatorForm(opts = {}) { if (!opts || !opts.silent) creatorFormRevision += 1; }
  `, ctx);

  // Hydrate initial persisted conversion state if provided
  if (storage.size) {
    ctx.state.promptConversions = ctx.loadPromptConversions();
    ctx.state.promptConversionSlots = ctx.loadPromptConversionSlots();
  }

  return {
    ctx,
    fields,
    storage,
    expandCalls,
    generateCalls,
    settingsSaves,
    setExpandImpl: fn => { activeExpandImpl = fn; },
    setGenerateImpl: fn => { activeGenerateImpl = fn; }
  };
}

test('1 & 2. Safety (sfw->explicit) and Fidelity (strict->balanced->creative) trigger reconversion from original source', async () => {
  const h = createHarness({ safety: 'sfw', fidelity: 'strict', animaText: '은발 소녀가 숲속에서 웃고 있다' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);
  assert.equal(h.expandCalls[0].request, '은발 소녀가 숲속에서 웃고 있다');
  assert.equal(h.expandCalls[0].safety, 'sfw');
  assert.equal(h.expandCalls[0].fidelity, 'strict');
  assert.equal(h.generateCalls[0].prompt.startsWith('sfw, strict,'), true);

  // Change safety -> explicit while textarea now holds English
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  assert.equal(h.fields.cpiSyncBadge.classList.has('stale'), true);
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 2);
  assert.equal(h.expandCalls[1].request, '은발 소녀가 숲속에서 웃고 있다', 'must reconvert from original Korean source');
  assert.equal(h.expandCalls[1].safety, 'explicit');
  assert.equal(h.generateCalls[1].prompt.startsWith('explicit, strict,'), true);

  // Fidelity strict -> balanced -> creative
  await h.ctx.queueCreatorSettingsSave({ creatorFidelityLevel: 'balanced' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 3);
  assert.equal(h.expandCalls[2].fidelity, 'balanced');
  assert.equal(h.expandCalls[2].request, '은발 소녀가 숲속에서 웃고 있다');

  await h.ctx.queueCreatorSettingsSave({ creatorFidelityLevel: 'creative' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 4);
  assert.equal(h.expandCalls[3].fidelity, 'creative');
  assert.equal(h.generateCalls[3].prompt.startsWith('explicit, creative,'), true);
});

test('3. Editing original source in source-keep marks stale and reconverts from edited Korean text', async () => {
  const h = createHarness({ animaText: '원본 소녀' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);

  h.ctx.saveCreatorSourceKeep(h.fields.creatorAnimaPrompt, '은발 소녀가 우산을 들고 있다');
  assert.equal(h.fields.cpiSyncBadge.classList.has('stale'), true);
  assert.match(h.fields.cpiSyncBadge.textContent, /원문 수정/);

  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 2);
  assert.equal(h.expandCalls[1].request, '은발 소녀가 우산을 들고 있다');
  assert.match(h.generateCalls[1].prompt, new RegExp(contract.browserHash('은발 소녀가 우산을 들고 있다')));
});

test('4. Appearance toggle, FCDB toggle, and pin policy v1->v2 invalidate reuse', async () => {
  const h = createHarness({ appearance: true, fcdb: false, pinV2: false });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);

  await h.ctx.queueCreatorSettingsSave({ creatorUseCharacterAppearance: false });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 2);
  assert.equal(h.expandCalls[1].appearance, false);

  await h.ctx.queueCreatorSettingsSave({ creatorFcdbAppearance: true });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 3);

  h.fields.creatorFindOtherNamesToggle.checked = true;
  h.ctx.syncPromptConversionStatus();
  assert.equal(h.fields.cpiSyncBadge.classList.has('stale'), true);
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 4);
  assert.equal(h.expandCalls[3].pinPolicyVersion, 2);
});

test('5 & 6 & 7. Anima profile switch, SnapRef adapter switch, and MOSS SnapRef switch invalidate reuse', async () => {
  const h = createHarness({ tab: 'anima', animaText: '감우가 서 있다' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls[0].animaProfile, 'base');

  // Switch Base -> Aesthetic -> Turbo
  h.ctx.creatorModelSelection.anima = 'anima-aesthetic-v1.1.safetensors';
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 2);
  assert.equal(h.expandCalls[1].animaProfile, 'aesthetic');

  h.ctx.creatorModelSelection.anima = 'anima-turbo-v1.2.safetensors';
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 3);
  assert.equal(h.expandCalls[2].animaProfile, 'turbo');

  // Anima SnapRef cs -> style & adapter change
  h.fields.creatorAnimaUseSnapRef.checked = true;
  h.fields.creatorAnimaSnapRefMode.value = 'cs';
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 4);
  assert.equal(h.expandCalls[3].snapRefMode, 'cs');

  h.fields.creatorAnimaSnapRefMode.value = 'style';
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 5);
  assert.equal(h.expandCalls[4].snapRefMode, 'style');

  // MOSS normal -> SnapRef policy switch
  h.ctx.state.creatorTab = 'moss';
  h.fields.creatorMossPrompt.value = '화풍 일러스트 소녀';
  h.fields.creatorMossUseSnapRef.checked = false;
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 6);
  assert.equal(h.expandCalls[5].snapRefMode, undefined);

  h.fields.creatorMossUseSnapRef.checked = true;
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 7);
  assert.equal(h.expandCalls[6].snapRefMode, 'moss');
});

test('8. Auto-translate OFF->ON transition converts preserved/manual prompt via LLM', async () => {
  const h = createHarness({ translate: false, animaText: '붉은 눈 소녀' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 0);
  assert.equal(h.ctx.state.promptConversions.anima.via, 'manual');

  await h.ctx.queueCreatorSettingsSave({ creatorPromptTranslate: true });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);
  assert.equal(h.expandCalls[0].request, '붉은 눈 소녀');
});

test('9. Force reconvert bypasses cache in main.js and does not trigger generation', async () => {
  let llmHttpCalls = 0;
  const mainCtx = vm.createContext({
    settings: { creatorSafetyLevel: 'sfw', creatorFidelityLevel: 'balanced', creatorFcdbAppearance: false },
    crypto,
    PromptContract: contract,
    PromptExtractor: extractor,
    PromptParts: parts,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    CharacterProfiles: { clausesBySubject: () => new Map() },
    PROMPT_PROFILES: { anima: { label: 'Anima', guidance: 'tags' } },
    SERVER_HOST: '127.0.0.1',
    SERVER_PORT: 8000,
    AbortController,
    setTimeout,
    clearTimeout,
    checkServer: async () => true,
    gs20ActiveModel: async () => 'gemma-test',
    creatorPromptDataRevision: () => 'rev-test',
    creatorPromptFallback: () => ({ prompt: 'fallback', negativePrompt: 'neg' }),
    containsSexualMinorRequest: () => false,
    selectCreatorLooks: async () => [],
    planAutomaticRsSubjects: () => [],
    getCharacterAppearanceIndex: () => null,
    recommendedNegative: (_k, _p, fb) => fb,
    animaSafetyTag: s => s,
    animaLooksForCompiler: () => [],
    fetch: async () => {
      llmHttpCalls += 1;
      return {
        ok: true,
        json: async () => ({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ prompt: `1girl, silver hair, call_${llmHttpCalls}` }) } }]
        })
      };
    }
  });
  vm.runInContext(`
    const creatorConversionCache = new PromptContract.ConversionCache({ ttlMs: 300000 });
    function rememberConversion(k, r) {
      creatorConversionCache.set(k, { prompt: r.prompt, result: r, contractValidated: r.contractValidated === true, via: 'llm' });
    }
    const schemas = { anima: 'schema', real: 'schema', qwen: 'schema', moss: 'schema', video: 'schema' };
  `, mainCtx);
  install(mainCtx, 'main.js', ['creatorConversionRoute', 'expandCreatorPrompt']);

  const h = createHarness({
    animaText: '은발 소녀',
    expandImpl: payload => mainCtx.expandCreatorPrompt(payload)
  });

  await h.ctx.startCreatorGeneration();
  assert.equal(llmHttpCalls, 1);
  assert.equal(h.generateCalls.length, 1);

  // Repeat with bypassCache: true via reconvertCreatorPrompt -> MUST bypass cache & NOT generate!
  await h.ctx.reconvertCreatorPrompt({ bypassCache: true });
  assert.equal(llmHttpCalls, 2);
  assert.equal(h.generateCalls.length, 1, 'force reconvert must not trigger ComfyUI generation');
  assert.match(h.fields.creatorAnimaPrompt.value, /call_2/);
  assert.equal(h.ctx.state.promptConversions.anima.conversion.bypassCache, true);
});

test('10 & 11. Weight-only edits and Steps/CFG/Seed/Size changes run 0 LLM calls', async () => {
  const h = createHarness({ animaText: '은발 소녀' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);
  assert.equal(h.generateCalls.length, 1);

  // Weight-only edit
  h.fields.creatorAnimaPrompt.value = h.fields.creatorAnimaPrompt.value.replace('silver hair', '(silver hair:1.3)');
  // Steps/CFG/Seed/Size edit
  h.ctx.creatorStepsCfg = { steps: 15, cfg: 2.5, seed: 999, size: '1280x720' };
  await h.ctx.startCreatorGeneration();

  assert.equal(h.expandCalls.length, 1, 'weight-only and sampler-only edits must NOT call LLM');
  assert.equal(h.generateCalls.length, 2);
  assert.match(h.generateCalls[1].prompt, /:1\.3/);
  assert.equal(h.generateCalls[1].steps, 15);
  assert.equal(h.generateCalls[1].cfg, 2.5);
  assert.equal(h.generateCalls[1].seed, 999);
  assert.equal(h.generateCalls[1].size, '1280x720');
});

test('12. App restart restores promptConversions & slots from localStorage and reconverts on safety change', async () => {
  const h1 = createHarness({ safety: 'sfw', animaText: '고양이 귀 소녀' });
  await h1.ctx.startCreatorGeneration();
  const savedFieldVal = h1.fields.creatorAnimaPrompt.value;
  const savedConvJson = h1.storage.get('gemma-studio-prompt-conversions');
  const savedSlotsJson = h1.storage.get('gemma-studio-prompt-slots');
  assert.ok(savedConvJson && savedSlotsJson);

  // Verify constant declarations appear BEFORE `let state =` in real renderer.js
  const rendererSrc = readSrc('renderer.js');
  assert.ok(rendererSrc.indexOf('const PROMPT_CONVERSIONS_KEY') < rendererSrc.indexOf('let state = {'));

  // Simulate brand new app boot reading storage
  const h2 = createHarness({
    safety: 'sfw',
    animaText: savedFieldVal,
    initialStorage: {
      'gemma-studio-prompt-conversions': savedConvJson,
      'gemma-studio-prompt-slots': savedSlotsJson
    }
  });
  h2.ctx.restoreMirroredPromptMarkers();
  assert.equal(h2.fields.creatorAnimaPrompt.dataset.mirroredSafety, 'sfw');
  assert.equal(h2.fields.creatorAnimaPrompt._note.hidden, false);
  assert.equal(h2.fields.creatorAnimaPrompt._keepTextarea.value, '고양이 귀 소녀');

  // After restart, change safety -> explicit and generate -> reconverts from original source
  await h2.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  await h2.ctx.startCreatorGeneration();
  assert.equal(h2.expandCalls.length, 1);
  assert.equal(h2.expandCalls[0].request, '고양이 귀 소녀');
  assert.equal(h2.expandCalls[0].safety, 'explicit');
});

test('13 & 14. In-flight setting change drops stale conversion; conversion failure preserves source/lastGood with 0 submits', async () => {
  // 13: Mid-flight settings change
  let resolveSlow;
  let markExpandStarted;
  const expandStarted = new Promise(r => { markExpandStarted = r; });
  const slowPromise = new Promise(r => { resolveSlow = r; });
  const h = createHarness({
    safety: 'sfw',
    animaText: '바닷가 소녀',
    expandImpl: async () => {
      markExpandStarted();
      return slowPromise;
    }
  });
  const pending = h.ctx.startCreatorGeneration();
  await expandStarted;
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  resolveSlow({
    prompt: 'stale sfw prompt',
    negativePrompt: 'neg',
    conversion: { kind: 'anima', via: 'llm', safety: 'sfw', fidelity: 'balanced', contractValidated: true }
  });
  await pending;
  assert.equal(h.generateCalls.length, 0, 'in-flight conversion invalidated by setting change must not submit');

  // 14: Failure after initial success preserves original source & last good result with 0 submits
  const h2 = createHarness({ safety: 'sfw', animaText: '기사 소녀' });
  await h2.ctx.startCreatorGeneration();
  assert.equal(h2.generateCalls.length, 1);
  const lastGoodPrompt = h2.ctx.state.promptConversions.anima.prompt;

  h2.setExpandImpl(async () => ({
    prompt: '',
    negativePrompt: 'neg',
    conversion: { kind: 'anima', via: 'offline', contractValidated: false }
  }));
  await h2.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  await h2.ctx.startCreatorGeneration();

  assert.equal(h2.generateCalls.length, 1, 'failed conversion must NOT submit stale prompt');
  assert.equal(h2.fields.cpiRecovery.hidden, false);
  assert.equal(h2.ctx.state.promptConversions.anima.source, '기사 소녀');
  assert.equal(h2.ctx.state.promptConversions.anima.prompt, lastGoodPrompt);
  assert.equal(h2.ctx.state.promptConversions.anima.lastError.via, 'offline');
});

test('15. Manual tag add (rain), delete (solo), and weight edit stay merged across 3 reconversions without duplication', async () => {
  const h = createHarness({
    safety: 'sfw',
    animaText: '은발 소녀',
    expandImpl: async payload => ({
      prompt: `${payload.safety}, masterpiece, best quality, 1girl, solo, silver hair`,
      negativePrompt: 'lowres',
      conversion: {
        kind: 'anima',
        mode: 'text',
        via: 'llm',
        safety: payload.safety,
        fidelity: payload.fidelity,
        appearanceEnabled: true,
        fcdb: false,
        pinPolicyVersion: 1,
        animaProfile: 'base',
        contractValidated: true,
        autoScores: []
      }
    })
  });

  await h.ctx.startCreatorGeneration();
  assert.equal(h.fields.creatorAnimaPrompt.value, 'sfw, masterpiece, best quality, 1girl, solo, silver hair');

  // User manually removes `solo`, weights `(silver hair:1.25)`, adds `rain`
  h.fields.creatorAnimaPrompt.value = 'sfw, masterpiece, best quality, 1girl, (silver hair:1.25), rain';

  // Run 3 consecutive reconversions (changing safety/fidelity)
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'mild' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.fields.creatorAnimaPrompt.value.match(/\brain\b/g)?.length, 1);
  assert.equal(/\bsolo\b/.test(h.fields.creatorAnimaPrompt.value), false);
  assert.match(h.fields.creatorAnimaPrompt.value, /\(silver hair:1\.25\)/);

  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'nsfw' });
  await h.ctx.startCreatorGeneration();
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  await h.ctx.startCreatorGeneration();

  const finalVal = h.fields.creatorAnimaPrompt.value;
  assert.equal(finalVal.match(/\brain\b/g)?.length, 1, 'rain must appear exactly once after 3 reconversions');
  assert.equal(/\bsolo\b/.test(finalVal), false, 'deleted solo stays excluded');
  assert.match(finalVal, /\(silver hair:1\.25\)/, 'manual weight stays intact');
  assert.match(finalVal, /^explicit,/, 'updated safety takes effect');
});

test('16. Mode/field slot isolation (Anima text vs image, H3 text vs image)', async () => {
  const h = createHarness({ tab: 'anima', animaMode: 'text', animaText: '텍스트 모드 소녀', animaImage: '이미지 모드 소녀' });
  await h.ctx.startCreatorGeneration();
  assert.equal(h.ctx.state.promptConversionSlots.creatorAnimaPrompt.source, '텍스트 모드 소녀');

  // Switch to Anima i2i mode -> does NOT overwrite text slot!
  h.fields.creatorAnimaMode.value = 'image';
  h.ctx.syncActiveConversionForKind('anima');
  assert.equal(h.ctx.state.promptConversions.anima, undefined, 'active kind should not leak text slot into image mode');
  await h.ctx.startCreatorGeneration();
  assert.equal(h.ctx.state.promptConversionSlots.creatorAnimaPrompt.source, '텍스트 모드 소녀');
  assert.equal(h.ctx.state.promptConversionSlots.creatorAnimaImagePrompt.source, '이미지 모드 소녀');

  // Same check for H3 Video text vs image
  h.ctx.state.creatorTab = 'video';
  h.fields.creatorVideoMode.value = 'text';
  h.fields.creatorTextVideoPrompt.value = '영상 텍스트 소녀';
  await h.ctx.startCreatorGeneration();
  h.fields.creatorVideoMode.value = 'image';
  h.fields.creatorImageVideoPrompt.value = '영상 이미지 소녀';
  await h.ctx.startCreatorGeneration();

  assert.equal(h.ctx.state.promptConversionSlots.creatorTextVideoPrompt.source, '영상 텍스트 소녀');
  assert.equal(h.ctx.state.promptConversionSlots.creatorImageVideoPrompt.source, '영상 이미지 소녀');
});

test('17 & 18 & 19 & 20 & 21. Review regressions: restart weightOnly, pins weightOnly, concurrent settings race, RS useRsSampler, SNAPREF_CONCISE compare & Aesthetic score_7 filter', async () => {
  // 17. Post-restart weightOnly reuse with zero setting changes -> 0 LLM calls
  const h1 = createHarness({ safety: 'sfw', animaText: '해변의 은발 소녀' });
  await h1.ctx.startCreatorGeneration();
  const h2 = createHarness({
    safety: 'sfw',
    animaText: h1.fields.creatorAnimaPrompt.value.replace('silver hair', '(silver hair:1.2)'),
    initialStorage: {
      'gemma-studio-prompt-conversions': h1.storage.get('gemma-studio-prompt-conversions'),
      'gemma-studio-prompt-slots': h1.storage.get('gemma-studio-prompt-slots')
    }
  });
  h2.ctx.restoreMirroredPromptMarkers();
  await h2.ctx.startCreatorGeneration();
  assert.equal(h2.expandCalls.length, 0, 'post-restart weightOnly must trigger 0 LLM calls');
  assert.equal(h2.generateCalls.length, 1);

  // 18. «pin» tag preserves weightOnly reuse (0 extra LLM calls on weight/sampler edit)
  const hPin = createHarness({ safety: 'sfw', animaText: '«감우»가 바다 앞에 서 있다' });
  await hPin.ctx.startCreatorGeneration();
  assert.equal(hPin.expandCalls.length, 1);
  hPin.fields.creatorAnimaPrompt.value = hPin.fields.creatorAnimaPrompt.value.replace('silver hair', '(silver hair:1.3)');
  hPin.ctx.creatorStepsCfg.steps = 12;
  await hPin.ctx.startCreatorGeneration();
  assert.equal(hPin.expandCalls.length, 1, '«pin» prompt weight/sampler edit must keep weightOnly');

  // 19. Concurrent queueCreatorSettingsSave preserves BOTH patches without clobbering
  const hRace = createHarness({ saveDelayMs: 15, safety: 'sfw', fidelity: 'balanced' });
  const p1 = hRace.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit' });
  const p2 = hRace.ctx.queueCreatorSettingsSave({ creatorFidelityLevel: 'creative' });
  await Promise.all([p1, p2]);
  assert.equal(hRace.ctx.state.settings.creatorSafetyLevel, 'explicit');
  assert.equal(hRace.ctx.state.settings.creatorFidelityLevel, 'creative');
  assert.equal(hRace.settingsSaves.at(-1).creatorSafetyLevel, 'explicit');
  assert.equal(hRace.settingsSaves.at(-1).creatorFidelityLevel, 'creative');

  // 20. RS semicolon prompt carries useRsSampler: true -> weightOnly skips LLM
  const hRs = createHarness({ tab: 'anima', animaRs: true, animaText: '은발 소녀; 파란머리 소녀' });
  await hRs.ctx.startCreatorGeneration();
  assert.equal(hRs.expandCalls.length, 2);
  assert.equal(hRs.expandCalls[0].useRsSampler, true);
  hRs.ctx.creatorStepsCfg.seed = 777;
  await hRs.ctx.startCreatorGeneration();
  assert.equal(hRs.expandCalls.length, 2, 'RS semicolon prompt weight/seed edit must keep weightOnly');

  // 21. MOSS SNAPREF_CONCISE compare banner & Aesthetic score_7 filter on mergeConvertedEdits
  const hMoss = createHarness({ tab: 'moss', mossSnapRef: true, mossText: '파란 드레스 소녀' });
  await hMoss.ctx.startCreatorGeneration();
  hMoss.ctx.syncPromptConversionStatus();
  assert.match(hMoss.fields.cpiConfigCompare.textContent, /SNAPREF_CONCISE/);

  const mergedAesthetic = contract.mergeConvertedEdits(
    'explicit, masterpiece, best quality, 1girl, silver hair',
    { replacedAll: false, weightOnly: false, addedTags: ['score_7', 'rain'], removedTags: [], weightOverrides: {} },
    { preserveManualEdits: true, preserveAutoScores: false }
  );
  assert.equal(/\bscore_7\b/.test(mergedAesthetic.text), false);
  assert.equal(/\brain\b/.test(mergedAesthetic.text), true);
});

test('22. Full English or Japanese prompt replacement followed by setting change does NOT reuse previous source', async () => {
  // analyzeManualEdits: replacing with short English/Japanese sharing generic prefix or 1girl must detect replacedAll=true
  const basePrompt = 'safe, masterpiece, best quality, score_7, 1girl, silver hair, forest, smile';
  assert.equal(contract.analyzeManualEdits(basePrompt, 'safe, cyberpunk neon city').replacedAll, true);
  assert.equal(contract.analyzeManualEdits(basePrompt, '1girl, 黒髪の騎士, 夜の城').replacedAll, true);
  assert.equal(contract.analyzeManualEdits('1girl, silver hair', '1girl, black kimono, temple, night, rain, lantern').replacedAll, true);
  assert.equal(contract.analyzeManualEdits('safe, 1girl, red dress', '1girl, 黒髪の騎士, 赤いマント').replacedAll, true);
  assert.equal(contract.analyzeManualEdits('safe, 1girl, red dress', '1girl, cyberpunk, neon').replacedAll, true);
  assert.equal(contract.analyzeManualEdits('safe, 1girl, red dress', 'safe, 1girl, black kimono, lantern').replacedAll, true);
  assert.equal(contract.analyzeManualEdits('1girl, silver hair', '1girl, black kimono, temple').replacedAll, true);
  // Genuine partial edits keep replacedAll=false
  assert.equal(contract.analyzeManualEdits(basePrompt, 'safe, masterpiece, best quality, score_7, 1girl, (silver hair:1.25), rain').replacedAll, false);
  assert.equal(contract.analyzeManualEdits('1girl, silver hair', '1girl, silver hair, red ribbon').replacedAll, false);

  // Full flow: Korean with pin -> replace with brand-new English prompt -> change safety/fidelity -> Generate & Reconvert use NEW English prompt without inheriting old Korean pin
  const h = createHarness({
    safety: 'sfw',
    fidelity: 'balanced',
    animaText: '은발 소녀 «hakurei reimu»가 숲속에서 웃고 있다',
    expandImpl: async payload => ({
      prompt: payload.request.includes('은발')
        ? `${payload.safety}, masterpiece, best quality, score_7, 1girl, silver hair, forest, smile`
        : `${payload.safety}, masterpiece, best quality, score_7, ${payload.request}`,
      negativePrompt: 'lowres',
      conversion: {
        kind: 'anima',
        mode: 'text',
        via: 'llm',
        safety: payload.safety,
        fidelity: payload.fidelity,
        appearanceEnabled: true,
        fcdb: false,
        pinPolicyVersion: 1,
        pins: extractor.pinnedCharacterTags(payload.request).map(item => item.tag),
        animaProfile: 'base',
        contractValidated: true,
        autoScores: ['score_7']
      }
    })
  });

  await h.ctx.startCreatorGeneration();
  assert.equal(h.expandCalls.length, 1);
  assert.equal(h.expandCalls[0].request, '은발 소녀 «hakurei reimu»가 숲속에서 웃고 있다');
  assert.deepEqual(h.ctx.state.promptConversions.anima.conversion.pins, ['hakurei_reimu']);

  // Replace field completely with new English prompt, then change safety & fidelity
  h.fields.creatorAnimaPrompt.value = '1boy, cyberpunk samurai, neon street, leather jacket';
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'explicit', creatorFidelityLevel: 'creative' });
  await h.ctx.startCreatorGeneration();

  assert.equal(h.expandCalls.length, 2);
  assert.equal(h.expandCalls[1].request, '1boy, cyberpunk samurai, neon street, leather jacket');
  assert.equal(h.expandCalls[1].safety, 'explicit');
  assert.equal(h.expandCalls[1].fidelity, 'creative');
  assert.deepEqual(h.ctx.state.promptConversions.anima.conversion.pins, []);
  assert.match(h.generateCalls[1].prompt, /cyberpunk samurai/);
  assert.equal(/silver hair|은발/.test(h.generateCalls[1].prompt), false);

  // Replace field completely with Japanese prompt (sharing only 1girl), change safety -> Reconverts from Japanese prompt
  h.fields.creatorAnimaPrompt.value = '1girl, 黒髪の騎士, 赤いマント, 月夜の城';
  await h.ctx.queueCreatorSettingsSave({ creatorSafetyLevel: 'mild' });
  await h.ctx.reconvertCreatorPrompt({ bypassCache: true });

  assert.equal(h.expandCalls.length, 3);
  assert.equal(h.expandCalls[2].request, '1girl, 黒髪の騎士, 赤いマント, 月夜の城');
  assert.equal(h.expandCalls[2].safety, 'mild');
});
