const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const packet = path.resolve(process.argv[2] || process.env.EVIDENCE_ROOT || path.join(__dirname, '../audit/gs108_20261202/gs108-evidence-2026-12-02'));
const src = path.join(packet, 'source');
const read = (file) => fs.readFileSync(path.join(src, file), 'utf8');
const contract = require(path.join(src, 'prompt-contract.js'));
const trace = require(path.join(src, 'prompt-trace.js'));
const compiler = require(path.join(src, 'anima-compiler.js'));
const parts = require(path.join(src, 'prompt-parts.js'));
const profiles = require(path.join(src, 'character-profiles.js'));
const archive = fs.readFileSync(path.join(packet, 'candidate/app.asar.gs108-prompt-v2-candidate'));
const sha256 = crypto.createHash('sha256').update(archive).digest('hex');
assert.equal(sha256, '09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f');
const observations = [];
const log = (check, expected, observed) => observations.push({ check, expected, observed });
const header = JSON.parse(archive.toString('utf8', 16, 16 + archive.readUInt32LE(12)));
const entry = (name) => {
  const node = header.files.src.files[name];
  const offset = 8 + archive.readUInt32LE(4) + Number(node.offset);
  return archive.subarray(offset, offset + node.size);
};
for (const file of ['main.js', 'renderer.js', 'prompt-contract.js', 'prompt-trace.js', 'anima-compiler.js', 'prompt-parts.js', 'preload.js']) {
  assert.deepEqual(entry(file), fs.readFileSync(path.join(src, file)));
}
const extractorContext = { module: { exports: {} } };
vm.runInNewContext(entry('prompt-extractor.js').toString(), extractorContext);
const extractor = extractorContext.module.exports;
global.PromptExtractor = extractor;

function fn(file, name) {
  const source = read(file);
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(match, name);
  const code = source.slice(match.index);
  const end = /^\}/m.exec(code);
  assert.ok(end, name);
  return code.slice(0, end.index + 1);
}
function install(ctx, file, names) {
  vm.runInContext(names.map(name => fn(file, name)).join('\n'), ctx);
}
function mockMain(initial = {}) {
  const posts = [];
  const events = [];
  let writerCalls = 0;
  const ctx = vm.createContext({
    ...initial.environment, posts, events, AbortController, crypto, path,
    clearTimeout, setTimeout, CREATOR_H3_REF_MODEL: 'fake-repo-model', videoSteps: () => 20,
    creatorState: 'running', creatorGeneration: null,
    creatorStageLedger: new contract.RequestLedger(),
    creatorConversionCache: new contract.ConversionCache(),
    creatorOutputRoot: '/virtual-test-output', creatorComfyRoot: '/virtual-test-comfy',
    settings: { creatorFcdbAppearance: false },
    PromptContract: contract, PromptTrace: trace, PromptExtractor: extractor,
    PromptParts: parts, AnimaCompiler: compiler, CharacterProfiles: profiles,
    PROMPT_PROFILES: {}, SERVER_HOST: 'stub', SERVER_PORT: 0,
    checkServer: async () => true, checkCreatorServer: async () => true,
    creatorStatus: () => ({ capabilities: { image: true, video: true } }),
    containsSexualMinorRequest: () => false,
    gs20ActiveModel: async () => 'mock-writer',
    findCharacterAppearance: async () => typeof initial.looks === 'function' ? initial.looks() : initial.looks || [],
    fetch: async (_, options) => {
      writerCalls += 1;
      const envelope = typeof initial.writer === 'function' ? initial.writer(JSON.parse(options.body)) : initial.writer;
      return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(envelope || { prompt: 'cafe', negativePrompt: 'converted blur' }) } }] }) };
    },
    creatorFetch: async (route, options) => {
      if (route === 'prompt') {
        const payload = JSON.parse(options.body);
        posts.push(payload);
        if (initial.dropPromptId && initial.dropPromptId(posts.length)) throw new Error('mock response lost after POST');
        return { json: async () => ({ prompt_id: 'mock-id-' + posts.length }) };
      }
      if (route === 'object_info/RSMultiCharacterSampler') return { json: async () => ({ RSMultiCharacterSampler: {} }) };
      if (route === 'object_info/SnapRef') return { json: async () => ({ SnapRef: {} }) };
      if (route === 'free') return { json: async () => ({}) };
      if (route.startsWith('history/')) return { json: async () => ({}) };
      throw new Error('Unexpected mocked operation: ' + route);
    },
    fs: { existsSync: (name) => initial.cacheHit === true || /fake-repo-model/.test(name) || posts.some(post => Object.values(post.prompt).some(node => node.class_type === 'GemmaH3SaveConditioning')) },
    creatorEstimates: { begin: async () => null, record: () => {} },
    clearCreatorModelUnloadTimer: () => {}, scheduleCreatorModelUnload: () => {},
    emit: (channel, info) => events.push({ channel, ...info }),
    openCreatorProgress: async () => ({ clientId: 'mock-client', close: () => {} }),
    waitForCreatorGraph: async () => null,
    creatorHistoryResult: () => ({ name: 'mock media' }),
    copyCreatorResult: async () => ({ path: '/virtual-test-output/media' }),
    resolveCreatorModel: (kind, model) => model || 'test-model.safetensors',
    findCreatorSnapRefAdapter: () => 'mock-adapter.safetensors',
    uploadCreatorFile: async (name) => name,
    releaseCreatorMemory: async () => {},
    preserveCreatorOriginalAudio: async () => ({ audioCopied: true }),
    creatorMediaItem: () => ({ path: '/virtual-test-output/media' }),
  });
  install(ctx, 'main.js', [
    'clampInt', 'clampNumber', 'creatorNode', 'creatorRef', 'parseCreatorSize', 'alignCreatorSize', 'creatorSeed',
    'creatorRsParts', 'creatorRsScheduler', 'creatorFlowScheduler', 'creatorSnapRefMode', 'creatorSnapWeight',
    'buildCreatorImageGraph', 'creatorH3Length', 'creatorH3Timecode', 'creatorH3StructuredPrompt', 'creatorVideoConditioningSpec',
    'buildCreatorVideoConditioningGraph', 'buildCreatorVideoGraph', 'creatorStagePlan', 'conditioningConsumed', 'claimCreatorStage',
    'queueCreatorGraph', 'generateCreator', 'cancelCreatorGeneration', 'creatorConversionRoute', 'tidyRsText', 'animaSafetyTag',
    'creatorPromptFallback', 'peelAnimaPerson', 'finishAnimaScene', 'recommendedNegative', 'rememberConversion', 'finishRsLayoutV2', 'animaLooksForCompiler', 'expandCreatorPrompt'
  ]);
  ctx.creatorPromptDataRevision = () => 'mock-pilot-revision';
  return { ctx, posts, events, writerCalls: () => writerCalls };
}

function deferred() {
  let resolve;
  const promise = new Promise(settle => { resolve = settle; });
  return { promise, resolve };
}

function mockRenderer(main, config = {}) {
  const user = { kind: 'anima', mode: 'text', prompt: '카페에서 커피', negativePrompt: 'stored manual', seed: 0, steps: 30, cfg: 4.5, ...config.options };
  const promptField = { value: user.prompt, dataset: {}, classList: { add: () => {} }, closest: () => ({ children: [], offsetParent: false }), dispatchEvent: () => {} };
  const commonField = { value: user.rsCommonPrompt || '', dispatchEvent: () => {} };
  const timers = new Map();
  const toasts = [];
  let timerSeq = 0;
  let mirrorDepth = 0;
  const ctx = vm.createContext({
    setTimeout: (callback) => { timers.set(++timerSeq, callback); return timerSeq; },
    clearTimeout: (key) => timers.delete(key),
    elements: { creatorAnimaMode: { value: user.mode } },
    document: { getElementById: (id) => id === 'creatorAnimaPrompt' ? promptField : id === 'creatorAnimaRsCommon' ? commonField : null },
    Event,
    PROMPT_INSPECTOR_KINDS: ['anima', 'moss', 'qwen', 'real', 'video'],
    state: { creatorTab: user.kind, creator: { state: 'running' }, settings: { creatorPromptTranslate: config.translate !== false }, promptConversions: {}, creatorGenerating: false },
    creatorRequestLedger: null, creatorFormRevision: 0, creatorFormSilentDepth: 0, creatorSaveTimer: 0,
    creatorPersistedIds: [], creatorPersistedChecks: [],
    localStorage: { getItem: () => null, setItem: () => {} },
    creatorTranslateBypassOnce: false, creatorRandomRun: null, creatorWeightField: null, creatorMirrorTimers: {},
    creatorAnimaLoraSlots: [], creatorTabLoraSlots: {real: [], video: [], qwen: [], moss: []},
    creatorModelSelection: {}, creatorArtistPicks: config.artists || {}, creatorStylePicks: config.styles || {}, creatorTagPicks: config.tags || {},
    applyCreatorSamplerRecommendation: (options) => options,
    applyCreatorGeneration: (update) => { ctx.state.creatorGenerating = update.state === 'preparing'; },
    prepareCreatorCompletionChime: () => {}, creatorInputValue: () => '', creatorChecked: () => false,
    creatorGenerationOptions: () => ({ ...user, prompt: promptField.value, rsCommonPrompt: commonField.value }),
    creatorRandomMode: () => false, creatorRandomPrefix: () => '',
    activeConversation: () => null, recentCreatorContext: () => '',
    creatorAppearanceOption: () => config.appearance !== false, creatorAnimaProfileId: () => config.profile || 'base',
    showToast: (msg) => toasts.push(msg), savePromptConversions: () => {}, renderPromptInspector: () => {},
    showCreatorSourceKeep: (field, old, newText) => { if (old !== newText) mirrorDepth += 1; },
    creatorSnapRefCountTag: () => config.snapCount || '',
    creatorUsesConvertedNegative: () => config.convertedNegative === true,
  });
  ctx.window = {
    PromptContract: contract,
    gemma: {
      expandCreatorPrompt: config.expand || main.ctx.expandCreatorPrompt,
      generateCreator: config.generate || main.ctx.generateCreator,
      cancelCreator: main.ctx.cancelCreatorGeneration,
    }
  };
  install(ctx, 'renderer.js', [
    'creatorLedger', 'creatorPinPolicyVersion', 'creatorExpandBlocked', 'creatorConversionBlockMessage',
    'showCreatorConversionRecovery', 'hideCreatorConversionRecovery', 'creatorPromptWords', 'creatorConvertedPromptFieldId',
    'mirrorConvertedPrompt', 'recordPromptConversion', 'creatorRsSegments', 'creatorRsReady', 'applyCreatorRsAutoLines', 'creatorRsPlainPart',
    'applyCreatorGenerationStamps', 'saveCreatorForm', 'scheduleCreatorFormSave', 'cancelCreatorWithRandomRun',
    'expandCreatorRsPeople', 'writeCreatorRsCommon', 'expandCreatorRsNatural', 'applyCreatorRsScene', 'startCreatorGeneration'
  ]);
  promptField.dispatchEvent = commonField.dispatchEvent = () => ctx.scheduleCreatorFormSave();
  return { ctx, user, promptField, toasts, mirrorDepth: () => mirrorDepth, flushTimers: () => { for (const cb of [...timers.values()]) cb(); timers.clear(); } };
}

function resultFor(main) { return main.events.findLast(event => event.submission)?.submission; }
function clipText(main) { return main.posts.at(-1)?.prompt['4']?.inputs.text; }
const converted = (prompt, negativePrompt) => ({ prompt, negativePrompt, conversion: { via: 'llm', contractValidated: true } });
const noobLooks = [
  { subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: [] },
  { subjectId: 's2', name: 'Miku', tag: 'hatsune_miku', traits: [] }
];

async function main() {
  for (const profile of ['base', 'aesthetic']) {
    const user = 'score_7은 넣지 말고 (white hair:1.1)만 적용';
    const output = compiler.assembleConvertedAnima({ profile, llmText: '1girl, score_7, white hair', userText: parts.preservableUserFragments(user), sourceText: user });
    log('compiler inline exclusion', 'no score_7 outside user literals', { profile, text: output.text });
    assert.match(output.text, /score_7/);
  }
  const quoted = compiler.assembleConvertedAnima({ llmText: 'Ganyu holds a sign reading "Keep Out".', userText: '"Keep Out"' });
  log('compiler punctuation', 'one literal Keep Out', { text: quoted.text, quoteCount: 2 });
  assert.equal(quoted.text.split('"Keep Out"').length - 1, 2);
  for (const sequence of ['cancel', 'new-edit', 'saved-edit', 'self-mirror']) {
    const mock = mockMain();
    const conversion = deferred();
    const r = mockRenderer(mock, { expand: () => conversion.promise });
    const run = r.ctx.startCreatorGeneration();
    if (sequence === 'cancel') await r.ctx.cancelCreatorWithRandomRun();
    if (sequence.endsWith('edit')) {
      r.promptField.value = '새 프롬프트';
      r.promptField.dispatchEvent(new Event('input'));
    }
    if (sequence === 'saved-edit') r.flushTimers();
    conversion.resolve(converted('stale cafe', ''));
    await run;
    const expected = sequence === 'self-mirror' ? { posts: 1, finalField: 'stale cafe' }
      : { posts: 0, finalField: sequence === 'cancel' ? r.user.prompt : '새 프롬프트' };
    log('renderer lifetime', expected, { sequence, posts: mock.posts.length, finalField: r.promptField.value, toast: r.toasts[0] || null });
    assert.equal(mock.posts.length, sequence === 'saved-edit' ? 0 : 1);
    assert.equal(r.promptField.value, 'stale cafe');
    if (mock.posts.length) assert.equal(clipText(mock), 'stale cafe');
  }
  for (const config of [{ toggle: false, output: 'converted blur' }, { toggle: true, output: 'converted blur' }, { toggle: true, output: '  ' }]) {
    const mock = mockMain();
    const r = mockRenderer(mock, { convertedNegative: config.toggle, expand: async () => converted('cafe', config.output) });
    await r.ctx.startCreatorGeneration();
    const submission = resultFor(mock);
    const { negative, negativeSource, userNegative, convertedNegative } = submission;
    const hasConverted = config.toggle && config.output.trim();
    log('renderer negative', {
      negative: hasConverted ? 'converted blur' : 'stored manual', negativeSource: hasConverted ? 'converted' : 'user', userNegative: 'stored manual',
    }, { toggle: config.toggle, conversionOutput: config.output, negative, negativeSource, userNegative, convertedNegative });
    assert.equal(negative, config.toggle && config.output.trim() ? 'converted blur' : 'stored manual');
    assert.notEqual(userNegative, 'stored manual');
    if (config.toggle) assert.equal(negativeSource, 'converted');
  }
  {
    const mock = mockMain({
      looks: noobLooks,
      writer: { people: [{ subjectId: 's1', prompt: 'Ganyu, (long hair:1.1)' }, { subjectId: 's2', prompt: 'Miku, (white hair:1.3)' }], scene: 'cafe' }
    });
    const first = mockRenderer(mock, { options: { prompt: '감우는 (long hair:1.1), 미쿠는 (white hair:1.3)', useRsSampler: true } });
    const second = mockRenderer(mock, { options: { prompt: '감우는 (long hair:1.9), 미쿠는 (white hair:1.3)', useRsSampler: true } });
    await first.ctx.startCreatorGeneration();
    await second.ctx.startCreatorGeneration();
    const cash = resultFor(mock);
    const hit = mock.posts.at(-1)?.prompt['40']?.inputs.value;
    log('renderer RS cache replay', { writerCalls: 1, cacheHit: true, slotContains: '(long hair:1.9)' }, { posts: mock.posts.length, writerCalls: mock.writerCalls(), slot: hit, cacheHit: cash?.cacheHit });
    assert.equal(mock.writerCalls(), 1);
    assert.equal(cash.cacheHit, true);
    assert.match(hit, /long hair:1\.1/);
  }
  {
    const mock = mockMain({ writer: { prompt: '1girl, long hair' } });
    const r = mockRenderer(mock, {
      artists: { anima: [{ name: 'test_artist(test_circle)', weight: 1.2 }] },
      styles: { anima: [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.1 }] },
      tags: { anima: [{ tag: 'long_hair', name: 'long hair' }] },
      snapCount: '2girls', options: { useSnapRef: true, snapRefImage: 'fixture.png' }
    });
    await r.ctx.startCreatorGeneration();
    const actual = clipText(mock);
    log('stamped graph', 'one canonical long hair tag and escaped artist qualifiers inside the weight expression', { positive: actual, toasts: r.toasts });
    assert.match(actual, /long hair,.*long_hair/);
  }
  {
    const mock = mockMain({ looks: noobLooks.slice(0, 1) });
    const r = mockRenderer(mock, { options: { useRsSampler: true, prompt: '감우와 미등록 OC가 카페에서 이야기한다' } });
    await r.ctx.startCreatorGeneration();
    log('RS unrecognized subject', 'plan two ID slots and leave the unrecognized appearance unconfirmed', { posts: mock.posts.length, writerCalls: mock.writerCalls(), conversion: r.ctx.state.promptConversions.anima.via });
    assert.equal(mock.posts.length, 0);
    assert.equal(mock.writerCalls(), 0);
    assert.equal(r.ctx.state.promptConversions.anima.via, 'invalid');
  }
  {
    const mock = mockMain({ dropPromptId: n => n === 1 });
    const r = mockRenderer(mock, { expand: async () => converted('cafe', 'bad') });
    await r.ctx.startCreatorGeneration();
    const requestId = [...mock.ctx.creatorStageLedger.stageAttempts.values()][0].requestId;
    const stage = mock.ctx.creatorStageLedger.stage(requestId, 'sampling');
    assert.equal(stage.status, 'unknown');
    assert.equal(mock.posts.length, 1);
    assert.ok(!r.ctx.state.promptConversions.anima.submission);

    await assert.rejects(mock.ctx.generateCreator({ ...r.user, trace: { requestId } }), error => error.stageReason === 'already-attempted');
    assert.equal(mock.posts.length, 1);
    log('response lost', { firstPosts: 1, retryPosts: 0, inspectorSubmission: 'submission-unknown' }, {
      firstPosts: 1, retryPosts: mock.posts.length - 1, internal: stage.status,
      inspectorSubmission: r.ctx.state.promptConversions.anima.submission || null, status: mock.events.at(-1).state,
    });
  }
  {
    let color = 'red_hair';
    let appearanceLookups = 0;
    const mock = mockMain({
      looks: () => {
        appearanceLookups += 1;
        return [{ ...noobLooks[0], traits: [color] }];
      },
      writer: { prompt: '1girl, holds coffee' },
    });
    const first = mockRenderer(mock);
    const second = mockRenderer(mock);
    await first.ctx.startCreatorGeneration();
    const firstPositive = clipText(mock);
    color = 'blue_hair';
    await second.ctx.startCreatorGeneration();
    const secondPositive = clipText(mock);
    assert.equal(appearanceLookups, 2);
    assert.equal(mock.writerCalls(), 1);
    assert.match(firstPositive, /red hair/);
    assert.equal(secondPositive, firstPositive);
    assert.equal(resultFor(mock).cacheHit, true);
    log('conversion cache ignores changed adopted appearance', { writerCalls: 2, cacheHit: false, secondPositiveContains: 'blue hair' }, {
      posts: mock.posts.length, appearanceLookups, writerCalls: mock.writerCalls(), cacheHit: resultFor(mock).cacheHit, firstPositive, secondPositive,
    });
  }
  {
    const mock = mockMain();
    const video = mock.ctx.creatorVideoConditioningSpec({ mode: 'v2v', size: '608x352', duration: 5, enableAudio: true, includeReferenceAudio: true }, 'reference.png', 'reference.mp4');
    const graph = mock.ctx.buildCreatorVideoConditioningGraph(video);
    const observed = mock.ctx.conditioningConsumed(video, 'conditioning-graph');
    log('video reference audio', { conditionTraceAudio: '', audioSource: 'none' }, {traceAudio: observed.audio, source: observed.audioSource, nodeIncludesAudio: graph['18'].inputs.include_audio, nodePromptIncludesAudio: graph['6'].inputs.prompt.includes('<Audio 1>')});
    assert.equal(graph['18'].inputs.include_audio, false);
    assert.equal(graph['6'].inputs.prompt.includes('<Audio 1>'), false);
    assert.match(observed.audio, /<Audio 1>/);
  }
  for (const cacheHit of [false, true]) {
    const mock = mockMain({ cacheHit });
    const opts = { kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true, size: '608x352', duration: 5, seed: 0, trace: { requestId: 'mock-video' } };
    const output = await mock.ctx.generateCreator(opts);
    const sampling = mock.posts.at(-1).prompt;
    assert.equal(output.submission.submittedSeed, 0);
    assert.equal(sampling['7'].inputs.noise_seed, 0);
    assert.equal(output.submission.conditioning.source, cacheHit ? 'conditioning-cache' : 'conditioning-graph');
    assert.equal(mock.posts.length, cacheHit ? 1 : 2);
    assert.equal(output.submission.conditioning.cacheId, sampling['6'].inputs.file_name);
    if (!cacheHit) assert.equal(output.submission.conditioning.positive, mock.posts[0].prompt['6'].inputs.prompt);
    log('video physical stages and seed', { posts: cacheHit ? 1 : 2, seed: 0, usedCacheFileMatchesTrace: true }, { cacheHit, posts: mock.posts.length, seed: output.submission.submittedSeed, stages: output.submission.stages.map(({submitKey, status}) => ({submitKey, status})), audio: output.submission.conditioning.audio });
  }
}
main().then(() => {
  process.stdout.write(JSON.stringify({
    candidateSha256: sha256,
    observedWith: 'Node VM executing candidate-matched source functions. Electron and models were not launched.',
    mockedBoundaries: ['renderer DOM, input listeners and timers', 'preload IPC dispatch to original main functions', 'appearance provider and writer response', 'engine, filesystem presence, uploads and queue/history HTTP'],
    capturedBoundary: 'Original queueCreatorGraph POST serialization into mocked creatorFetch',
    node: process.version,
    observations
  }, null, 2) + '\n');
}).catch(error => { console.error(error); process.exitCode = 1; });
