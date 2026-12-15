'use strict';

// Expected values at the real generate and search entries.
// Renderer entry -> the same main functions the preload calls -> fake HTTP queue.
// The audit repro still asserts the old defects. This file asserts the 05 expectations.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');
const read = file => fs.readFileSync(path.join(srcDir, file), 'utf8');
const contract = require(path.join(srcDir, 'prompt-contract.js'));
const trace = require(path.join(srcDir, 'prompt-trace.js'));
const compiler = require(path.join(srcDir, 'anima-compiler.js'));
const parts = require(path.join(srcDir, 'prompt-parts.js'));
const profiles = require(path.join(srcDir, 'character-profiles.js'));
const search = require(path.join(srcDir, 'prompt-search.js'));
const extractorContext = { module: { exports: {} } };
vm.runInNewContext(read('prompt-extractor.js'), extractorContext);
const extractor = extractorContext.module.exports;
global.PromptExtractor = extractor;

const graphs = [];
const rendererSource = read('renderer.js');
const pilotSource = process.env.GS_PILOT_DIR || path.join(__dirname, 'fixtures', 'noob-wiki-active');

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

function writerEnvelope(initial, body) {
  if (typeof initial.writer === 'function') return initial.writer(body);
  if (initial.writer) return initial.writer;
  const system = ((body && body.messages) || []).map(item => item.content || '').join('\n');
  const found = system.match(/subjectId는 다음만 사용합니다: ([^\n.]+)/);
  if (found) {
    const ids = found[1].split(',').map(item => item.trim()).filter(Boolean);
    return {
      people: ids.map(id => ({ subjectId: id, prompt: id + ' person' })),
      scene: 'cafe',
      negativePrompt: 'converted blur'
    };
  }
  return { prompt: 'cafe', negativePrompt: 'converted blur' };
}

function mockMain(initial = {}) {
  const posts = [];
  const events = [];
  let writerCalls = 0;
  let progressCalls = 0;
  const ctx = vm.createContext({
    posts, events, AbortController, crypto, path, Buffer, clearTimeout, setTimeout,
    CREATOR_H3_REF_MODEL: 'fake-repo-model', videoSteps: () => 20,
    creatorState: 'running', creatorGeneration: null,
    creatorStageLedger: new contract.RequestLedger(),
    creatorConversionCache: new contract.ConversionCache(),
    creatorOutputRoot: '/virtual-test-output', creatorComfyRoot: '/virtual-test-comfy',
    settings: { creatorFcdbAppearance: false },
    PromptContract: contract, PromptTrace: trace, PromptExtractor: extractor,
    PromptParts: parts, AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')), CharacterProfiles: profiles,
    PromptSearch: search,
    AnimaCameraAngle: require(path.join(srcDir, 'anima-camera-angle.js')),
    PROMPT_PROFILES: {}, SERVER_HOST: 'stub', SERVER_PORT: 0,
    checkServer: async () => true, checkCreatorServer: async () => true,
    creatorStatus: () => ({ capabilities: { image: true, video: true } }),
    containsSexualMinorRequest: () => false,
    gs20ActiveModel: async () => 'mock-writer',
    findCharacterAppearance: async () => typeof initial.looks === 'function' ? initial.looks() : (initial.looks || []),
    fetch: async (_url, options) => {
      writerCalls += 1;
      const envelope = writerEnvelope(initial, JSON.parse(options.body));
      return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(envelope) } }] }) };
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
    fs: {
      existsSync: name => initial.cacheHit === true || /fake-repo-model/.test(String(name)) || posts.some(post => Object.values(post.prompt).some(node => node.class_type === 'GemmaH3SaveConditioning'))
    },
    creatorEstimates: { begin: async () => null, record: () => {} },
    clearCreatorModelUnloadTimer: () => {}, scheduleCreatorModelUnload: () => {},
    emit: (channel, info) => events.push({ channel, ...info }),
    openCreatorProgress: async () => ({ clientId: 'mock-client', close: () => {} }),
    waitForCreatorGraph: async () => null,
    creatorHistoryResult: () => ({ name: 'mock media' }),
    copyCreatorResult: async () => ({ path: '/virtual-test-output/media' }),
    resolveCreatorModel: (_kind, model) => model || 'test-model.safetensors',
    creatorSnapRefFiles: () => [],
    findCreatorSnapRefStyleAdapter: () => '',
    findCreatorSnapRefAdapter: () => 'mock-adapter.safetensors',
    uploadCreatorFile: async name => name,
    releaseCreatorMemory: async () => {},
    preserveCreatorOriginalAudio: async () => ({ audioCopied: true }),
    creatorMediaItem: () => ({ path: '/virtual-test-output/media' })
  });
  install(ctx, 'main.js', [
    'clampInt', 'clampNumber', 'creatorNode', 'creatorRef', 'parseCreatorSize', 'alignCreatorSize', 'creatorSeed',
    'creatorRsParts', 'creatorRsScheduler', 'creatorFlowScheduler', 'creatorSnapRefMode', 'creatorSnapWeight',
    'isCreatorSnapRefV3Adapter',
    'buildCreatorImageGraph', 'creatorH3Length', 'creatorH3Timecode', 'creatorH3StructuredPrompt', 'creatorVideoConditioningSpec',
    'buildCreatorVideoConditioningGraph', 'buildCreatorVideoGraph', 'creatorStagePlan', 'conditioningConsumed', 'claimCreatorStage',
    'noteLostQueueResponse', 'queueCreatorGraph', 'generateCreator', 'cancelCreatorGeneration', 'invalidateCreatorRequest', 'creatorConversionRoute',
    'tidyRsText', 'animaSafetyTag', 'creatorPromptFallback', 'peelAnimaPerson', 'finishAnimaScene', 'recommendedNegative',
    'rememberConversion', 'finishRsLayoutV2', 'animaLooksForCompiler', 'referenceZonesForPrompt', 'planAutomaticRsSubjects', 'mergeAliasCharacterMentions',
    'alignRsLooks', 'applyExplicitSubjectConstraints', 'rsLookMentioned', 'assignCreatorRsLooks', 'expandCreatorPrompt'
  ]);
  ctx.creatorPromptDataRevision = () => 'mock-pilot-revision';
  ctx.openCreatorProgress = async () => {
    progressCalls += 1;
    if (initial.abortProgress === progressCalls) await ctx.cancelCreatorGeneration();
    return { clientId: 'mock-client', close: () => {} };
  };
  return { ctx, posts, events, writerCalls: () => writerCalls };
}

function deferred() {
  let resolve;
  const promise = new Promise(settle => { resolve = settle; });
  return { promise, resolve };
}

function mockRenderer(main, config = {}) {
  const user = {
    kind: 'anima', mode: 'text', prompt: '카페에서 커피', negativePrompt: 'stored manual',
    seed: 0, steps: 30, cfg: 4.5, sampler: 'er_sde', scheduler: 'simple',
    ...config.options
  };
  const promptField = {
    value: user.prompt, dataset: {}, classList: { add() {}, remove() {} },
    closest: () => ({ children: [], offsetParent: false }), dispatchEvent() {}
  };
  const commonField = { value: user.rsCommonPrompt || '', dispatchEvent() {} };
  const timers = new Map();
  let timerSeq = 0;
  const renders = [];
  const ctx = vm.createContext({
    setTimeout: callback => { timers.set(++timerSeq, callback); return timerSeq; },
    clearTimeout: key => timers.delete(key),
    elements: { creatorAnimaMode: { value: user.mode } },
    document: {
      activeElement: promptField,
      getElementById: id => id === 'creatorAnimaPrompt' ? promptField : (id === 'creatorAnimaRsCommon' ? commonField : null)
    },
    Event,
    PROMPT_INSPECTOR_KINDS: ['anima', 'moss', 'qwen', 'real', 'video'],
    state: {
      creatorTab: user.kind,
      creator: { state: 'running' },
      settings: { creatorPromptTranslate: config.translate !== false },
      promptConversions: {},
      creatorGenerating: false
    },
    creatorRequestLedger: null,
    creatorFormRevision: 0,
    creatorFormSilentDepth: 0,
    creatorGenerationCancel: false,
    creatorActiveRequestId: '',
    creatorSaveTimer: 0,
    creatorPersistedIds: [],
    creatorPersistedChecks: [],
    localStorage: { getItem: () => null, setItem() {} },
    creatorTranslateBypassOnce: false,
    creatorRandomRun: null,
    creatorWeightField: null,
    creatorMirrorTimers: {},
    creatorAnimaLoraSlots: [],
    creatorTabLoraSlots: { real: [], video: [], qwen: [], moss: [] },
    creatorModelSelection: {},
    creatorArtistPicks: config.artists || {},
    creatorStylePicks: config.styles || {},
    creatorTagPicks: config.tags || {},
    applyCreatorSamplerRecommendation: options => options,
    applyCreatorGeneration: update => { ctx.state.creatorGenerating = update.state === 'preparing'; },
    prepareCreatorCompletionChime() {},
    creatorInputValue: () => '',
    creatorChecked: () => false,
    creatorGenerationOptions: () => ({ ...user, prompt: promptField.value, rsCommonPrompt: commonField.value }),
    creatorRandomMode: () => false,
    creatorRandomPrefix: () => '',
    activeConversation: () => null,
    recentCreatorContext: () => '',
    creatorAppearanceOption: () => config.appearance !== false,
    creatorAnimaProfileId: () => config.profile || 'base',
    showToast() {},
    savePromptConversions() {},
    renderPromptInspector: () => { renders.push(JSON.parse(JSON.stringify(ctx.state.promptConversions || {}))); },
    showCreatorSourceKeep() {},
    creatorSnapRefCountTag: () => config.snapCount || '',
    creatorUsesConvertedNegative: () => config.convertedNegative === true
  });
  ctx.window = {
    PromptContract: contract,
    AnimaCompiler: compiler, AnimaPromptCore: require(path.join(srcDir, 'anima-prompt-core.js')), CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')),
    gemma: {
      expandCreatorPrompt: config.expand || main.ctx.expandCreatorPrompt,
      generateCreator: config.generate || main.ctx.generateCreator,
      cancelCreator: main.ctx.cancelCreatorGeneration,
      invalidateCreatorRequest: requestId => main.ctx.invalidateCreatorRequest(requestId)
    }
  };
  install(ctx, 'renderer.js', [
    'creatorLedger', 'creatorPinPolicyVersion', 'creatorExpandBlocked', 'creatorConversionBlockMessage',
    'showCreatorConversionRecovery', 'hideCreatorConversionRecovery', 'creatorPromptWords', 'creatorConvertedPromptFieldId',
    'mirrorConvertedPrompt', 'recordPromptConversion', 'creatorRsSegments', 'creatorRsReady', 'applyCreatorRsAutoLines',
    'creatorRsPlainPart', 'applyCreatorGenerationStamps', 'saveCreatorForm', 'scheduleCreatorFormSave',
    'cancelCreatorWithRandomRun', 'creatorRequestStillValid', 'expandCreatorRsPeople', 'writeCreatorRsCommon',
    'expandCreatorRsNatural', 'applyCreatorRsScene', 'startCreatorGeneration'
  ]);
  promptField.dispatchEvent = commonField.dispatchEvent = () => ctx.scheduleCreatorFormSave();
  return {
    ctx, user, promptField, commonField, renders,
    flushTimers: () => { for (const callback of [...timers.values()]) callback(); timers.clear(); }
  };
}

function resultFor(main) {
  return main.events.findLast(event => event.submission)?.submission || null;
}

function clipText(main) {
  return main.posts.at(-1)?.prompt['4']?.inputs.text || '';
}

function textList(values) {
  return Array.from(values || [], item => String(item));
}

function rememberGraph(label, main) {
  const post = main.posts.at(-1);
  if (!post) {
    graphs.push({ label, posted: false });
    return;
  }
  const nodes = {};
  for (const [id, node] of Object.entries(post.prompt || {})) {
    const inputs = node.inputs || {};
    const picked = {};
    for (const key of ['text', 'value', 'prompt', 'negative_prompt', 'include_audio', 'noise_seed', 'seed', 'file_name', 'filename', 'steps', 'cfg', 'sampler_name', 'scheduler']) {
      if (Object.prototype.hasOwnProperty.call(inputs, key) && !Array.isArray(inputs[key])) picked[key] = inputs[key];
    }
    if (Object.keys(picked).length) nodes[id] = { class_type: node.class_type, inputs: picked };
  }
  graphs.push({ label, posted: true, nodes });
}

function converted(prompt, negativePrompt) {
  return { prompt, negativePrompt, conversion: { via: 'llm', contractValidated: true } };
}

function hangulIndex(names) {
  const buckets = new Map();
  const byTag = {};
  names.forEach((name, index) => {
    const tag = 'oc_' + (index + 1);
    const key = name.toLowerCase();
    const bucket = key.slice(0, 2);
    if (!buckets.has(bucket)) buckets.set(bucket, []);
    buckets.get(bucket).push({ key, tag, count: 1000 });
    byTag[tag] = { tag, name, count: 1000 };
  });
  return { buckets, byTag };
}

function copyPilot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs108-pilot-'));
  const target = path.join(dir, 'prompt-v2', 'noob-wiki', 'active');
  fs.mkdirSync(target, { recursive: true });
  for (const name of ['manifest.json', 'danbooru_character.pilot.csv', 'danbooru_artist.pilot.csv']) {
    fs.copyFileSync(path.join(pilotSource, name), path.join(target, name));
  }
  return dir;
}

test('generate button and Ctrl+Enter both call startCreatorGeneration', () => {
  assert.match(rendererSource, /elements\.creatorGenerateButton\.addEventListener\('click', startCreatorGeneration\)/);
  assert.match(rendererSource, /Ctrl\+Enter로 바로 생성/);
  assert.match(rendererSource, /if \(!isCreatorGenerateShortcut\(event\)\) return;[\s\S]{0,180}startCreatorGeneration\(\)/);
  assert.match(rendererSource, /document\.getElementById\('creatorFindOtherNamesToggle'\)\?\.addEventListener\('change', saveCreatorForm\)/);
});

test('request lifetime keeps a valid mirror and drops cancel, edit, and tab changes', async () => {
  for (const sequence of ['cancel', 'new-edit', 'saved-edit', 'self-mirror', 'tab-change']) {
    const mock = mockMain();
    const conversion = deferred();
    const renderer = mockRenderer(mock, { expand: () => conversion.promise });
    const run = renderer.ctx.startCreatorGeneration();
    if (sequence === 'cancel') await renderer.ctx.cancelCreatorWithRandomRun();
    if (sequence.endsWith('edit')) {
      renderer.promptField.value = '새 프롬프트';
      renderer.promptField.dispatchEvent(new Event('input'));
    }
    if (sequence === 'saved-edit') renderer.flushTimers();
    if (sequence === 'tab-change') renderer.ctx.state.creatorTab = 'real';
    conversion.resolve(converted('stale cafe', ''));
    await run;
    if (sequence === 'self-mirror') {
      assert.equal(mock.posts.length, 1, sequence);
      assert.equal(renderer.promptField.value, 'stale cafe');
      assert.equal(clipText(mock), 'stale cafe');
    } else {
      assert.equal(mock.posts.length, 0, sequence);
      assert.equal(renderer.promptField.value, sequence.endsWith('edit') ? '새 프롬프트' : renderer.user.prompt);
      assert.equal(JSON.stringify(renderer.ctx.state.promptConversions).includes('stale cafe'), false);
    }
  }
});

test('stored negative stays in the trace and the queue uses the selected negative', async () => {
  const cases = [
    { toggle: false, output: 'converted blur', negative: 'stored manual', source: 'user' },
    { toggle: true, output: 'converted blur', negative: 'converted blur', source: 'converted' },
    { toggle: true, output: '  ', negative: 'stored manual', source: 'user' }
  ];
  for (const item of cases) {
    const mock = mockMain();
    const renderer = mockRenderer(mock, {
      convertedNegative: item.toggle,
      expand: async () => converted('cafe', item.output)
    });
    await renderer.ctx.startCreatorGeneration();
    const submission = resultFor(mock);
    assert.equal(submission.negative, item.negative);
    assert.equal(submission.negativeSource, item.source);
    assert.equal(submission.userNegative, 'stored manual');
    assert.equal(mock.posts.at(-1).prompt['5'].inputs.text, item.negative);
    rememberGraph('negative-' + item.toggle + '-' + JSON.stringify(item.output), mock);
  }
});

test('RS weight replay updates only the edited slot and appearance traits miss the cache', async () => {
  const mock = mockMain({
    looks: [
      { subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: [] },
      { subjectId: 's2', name: 'Miku', tag: 'hatsune_miku', traits: [] }
    ],
    writer: {
      people: [
        { subjectId: 's1', prompt: 'Ganyu, (long hair:1.1)' },
        { subjectId: 's2', prompt: 'Miku, (white hair:1.3)' }
      ],
      scene: 'cafe'
    }
  });
  const first = mockRenderer(mock, { options: { prompt: '감우는 (long hair:1.1), 미쿠는 (white hair:1.3)', useRsSampler: true } });
  const second = mockRenderer(mock, { options: { prompt: '감우는 (long hair:1.9), 미쿠는 (white hair:1.3)', useRsSampler: true } });
  await first.ctx.startCreatorGeneration();
  await second.ctx.startCreatorGeneration();
  const submission = resultFor(mock);
  const slot = mock.posts.at(-1).prompt['40'].inputs.value;
  const other = mock.posts.at(-1).prompt['41'].inputs.value;
  assert.equal(mock.writerCalls(), 1);
  assert.equal(submission.cacheHit, true);
  assert.match(slot, /\(long hair:1\.9\)/);
  assert.match(other, /\(white hair:1\.3\)/);
  assert.equal(mock.posts.at(-1).prompt['8'].inputs.prompt.includes('long hair'), false);
  rememberGraph('rs-weight-replay', mock);

  let color = 'red_hair';
  const colored = mockMain({
    looks: () => [{ subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: [color] }],
    writer: { prompt: '1girl, holds coffee' }
  });
  const red = mockRenderer(colored, { options: { prompt: '감우가 커피를 든다' } });
  await red.ctx.startCreatorGeneration();
  const redPositive = clipText(colored);
  color = 'blue_hair';
  const blue = mockRenderer(colored, { options: { prompt: '감우가 커피를 든다' } });
  await blue.ctx.startCreatorGeneration();
  const bluePositive = clipText(colored);
  assert.equal(colored.writerCalls(), 2);
  assert.equal(resultFor(colored).cacheHit, false);
  assert.match(redPositive, /red hair/);
  assert.match(bluePositive, /blue hair/);
  assert.notEqual(redPositive, bluePositive);
  rememberGraph('appearance-digest-miss', colored);
});

test('Anima queue keeps one long hair, one escaped artist, the quote, and drops an excluded score', async () => {
  const mock = mockMain({ writer: { prompt: '1girl, long hair' } });
  const renderer = mockRenderer(mock, {
    artists: { anima: [{ name: 'test_artist(test_circle)', weight: 1.2 }] },
    styles: { anima: [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.1 }] },
    tags: { anima: [{ tag: 'long_hair', name: 'long hair' }] },
    snapCount: '2girls',
    options: { useSnapRef: true, snapRefImage: 'fixture.png' }
  });
  await renderer.ctx.startCreatorGeneration();
  const positive = clipText(mock);
  assert.match(positive, /\(@test artist\\\(test circle\\\):1\.2\)/);
  assert.equal(positive.split('(@test artist').length - 1, 1);
  assert.equal((positive.match(/long[_ ]hair/gi) || []).length, 1);
  // Audit B6 (2026-12-14): Anima work/general tags are emitted in space form with escaped parentheses,
  // so the selected style genshin_impact (weight 1.1) reaches the queue as (genshin impact:1.1).
  assert.match(positive, /\(genshin impact:1\.1\)/);
  assert.equal(positive.includes('genshin_impact'), false);
  assert.match(positive, /2girls/);
  assert.equal(positive.includes('\\\\'), false);
  const again = contract.applyGenerationStamps({
    kind: 'anima',
    prompt: positive,
    useSnapRef: true
  }, {
    artists: [{ name: 'test_artist(test_circle)', weight: 1.2 }],
    styles: [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.1 }],
    tags: [{ tag: 'long_hair', name: 'long hair' }],
    snapRefCount: '2girls'
  }, extractor);
  assert.equal(again.text, positive);
  rememberGraph('anima-stamps', mock);

  const score = mockMain({ writer: { prompt: '1girl, score_7, (score_7:1.2), "score_7"' } });
  const scoreRenderer = mockRenderer(score, {
    options: { prompt: 'score_7은 넣지 말고 (score_7:1.2)와 "score_7"은 유지' }
  });
  await scoreRenderer.ctx.startCreatorGeneration();
  const scoreText = clipText(score);
  const scoreParts = scoreText.split(',').map(item => item.trim());
  assert.equal(scoreParts.includes('score_7'), false);
  assert.match(scoreText, /\(score_7:1\.2\)/);
  assert.match(scoreText, /"score_7"/);
  rememberGraph('excluded-score', score);

  const quote = '"no red hair,  Keep Out"';
  const quoted = mockMain({ writer: { prompt: '1girl, ' + quote + '.' } });
  const quoteRenderer = mockRenderer(quoted, { options: { prompt: '간판에 ' + quote + '.' } });
  await quoteRenderer.ctx.startCreatorGeneration();
  const quoteText = clipText(quoted);
  assert.equal(quoteText.split(quote).length - 1, 1);
  assert.match(quoteText, /no red hair, {2}Keep Out/);
  rememberGraph('preserved-quote', quoted);
});

test('automatic RS keeps distinct people, explicit constraints, and rejects seven or a bad id', async () => {
  const three = mockMain({ appearance: false });
  const threeRenderer = mockRenderer(three, {
    appearance: false,
    options: { prompt: '감우와 하츠네 미쿠, 미등록 OC 아리나가 같이 있다', useRsSampler: true }
  });
  await threeRenderer.ctx.startCreatorGeneration();
  const looks = threeRenderer.ctx.state.promptConversions.anima.conversion.looks;
  assert.equal(looks.length, 3);
  assert.deepEqual(textList(Array.from(looks, item => item.subjectId)), ['s1', 's2', 's3']);
  assert.equal(looks[2].unresolvedAppearance, true);
  assert.equal(looks.some(item => item.tag === 'hatsune_miku' && item.sourceName === '미쿠'), false);
  assert.equal(three.writerCalls(), 1);
  assert.equal(three.posts.length, 1);
  rememberGraph('rs-three-people', three);

  const pair = mockMain();
  const pairRenderer = mockRenderer(pair, {
    options: { prompt: '왼쪽의 하츠네 미쿠와 오른쪽의 하츠네 미쿠', useRsSampler: true }
  });
  await pairRenderer.ctx.startCreatorGeneration();
  const pairLooks = pairRenderer.ctx.state.promptConversions.anima.conversion.looks;
  assert.equal(pairLooks.length, 2);
  assert.equal(pairLooks[0].tag, 'hatsune_miku');
  assert.equal(pairLooks[1].tag, 'hatsune_miku');
  assert.notEqual(pairLooks[0].subjectId, pairLooks[1].subjectId);
  assert.equal(pair.posts.length, 1);

  const yuki = mockMain({ appearance: false });
  const yukiRenderer = mockRenderer(yuki, {
    appearance: false,
    options: { prompt: '유키 미쿠와 감우', useRsSampler: true }
  });
  await yukiRenderer.ctx.startCreatorGeneration();
  const yukiLooks = yukiRenderer.ctx.state.promptConversions.anima.conversion.looks;
  assert.deepEqual(textList(Array.from(yukiLooks, item => item.tag)), ['yuki_miku', 'ganyu_(genshin_impact)']);

  const constrained = mockMain({ appearance: false });
  const constrainedRenderer = mockRenderer(constrained, {
    appearance: false,
    options: {
      prompt: '미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에',
      useRsSampler: true
    }
  });
  await constrainedRenderer.ctx.startCreatorGeneration();
  const slots = constrainedRenderer.ctx.state.promptConversions.anima.conversion.looks;
  const miku = slots.find(item => item.sourceName === '미쿠');
  const ganyu = slots.find(item => item.sourceName === '감우');
  assert.ok(miku.explicitTraits.includes('white_hair'));
  assert.ok(miku.explicitTraits.includes('blue_eyes'));
  assert.ok(miku.explicitTraits.includes('pink_eyes'));
  assert.equal(miku.explicitTraits.includes('heterochromia'), false);
  assert.ok(miku.constraintNotes.excluded.includes('bell'));
  assert.equal(ganyu.constraintNotes.keptDefault, true);
  assert.equal(constrained.posts.at(-1).prompt['8'].inputs.prompt.includes('white_hair'), false);
  assert.equal(constrained.posts.at(-1).prompt['8'].inputs.prompt.includes('white hair'), false);
  rememberGraph('rs-explicit-constraints', constrained);

  const conflict = mockMain({ appearance: false });
  const conflictRenderer = mockRenderer(conflict, {
    appearance: false,
    options: { prompt: '미쿠는 흰 머리, 미쿠는 빨간 머리, 감우는 파란 머리', useRsSampler: true }
  });
  await conflictRenderer.ctx.startCreatorGeneration();
  const conflictMiku = conflictRenderer.ctx.state.promptConversions.anima.conversion.looks.find(item => item.sourceName === '미쿠');
  const hairConflict = (conflictMiku.constraintNotes.unresolved || []).find(item => item.slot === 'hairColor');
  assert.ok(hairConflict);
  assert.equal(hairConflict.sourceSpans.length, 2);
  assert.equal(conflictMiku.explicitTraits.includes('white_hair'), false);
  assert.equal(conflictMiku.explicitTraits.includes('red_hair'), false);

  const names = ['가나다라', '마바사아', '자차카타', '파하거너', '더러머버', '서어저처', '커터퍼허'];
  const seven = mockMain();
  seven.ctx.getCharacterAppearanceIndex = () => hangulIndex(names);
  const sevenRenderer = mockRenderer(seven, { options: { prompt: names.join(', '), useRsSampler: true } });
  await sevenRenderer.ctx.startCreatorGeneration();
  assert.equal(seven.writerCalls(), 0);
  assert.equal(seven.posts.length, 0);
  assert.equal(sevenRenderer.ctx.state.promptConversions.anima.via, 'invalid');

  const bad = mockMain();
  bad.ctx.planAutomaticRsSubjects = () => ([
    { subjectId: 'person-a', tag: 'ganyu_(genshin_impact)', sourceName: '감우' },
    { subjectId: 's2', tag: 'hatsune_miku', sourceName: '미쿠' }
  ]);
  const badRenderer = mockRenderer(bad, { options: { prompt: '감우와 미쿠', useRsSampler: true } });
  await badRenderer.ctx.startCreatorGeneration();
  assert.equal(bad.writerCalls(), 0);
  assert.equal(bad.posts.length, 0);

  const manual = mockMain({
    writer: body => {
      const user = body.messages.filter(item => item.role === 'user').at(-1).content;
      return { prompt: user.includes('girl one') ? 'girl one, blue hair' : 'girl two, red hair', negativePrompt: 'converted blur' };
    }
  });
  const manualRenderer = mockRenderer(manual, { options: { prompt: 'girl one; girl two', useRsSampler: true } });
  await manualRenderer.ctx.startCreatorGeneration();
  assert.equal(manual.writerCalls(), 2);
  assert.equal(manual.posts.at(-1).prompt['40'].inputs.value.includes('girl one'), true);
  assert.equal(manual.posts.at(-1).prompt['41'].inputs.value.includes('girl two'), true);
  rememberGraph('manual-semicolon-slots', manual);

  const plain = mockMain({ writer: { prompt: '1girl, cafe' } });
  const plainRenderer = mockRenderer(plain, { options: { prompt: '감우; 미쿠는 카페' } });
  await plainRenderer.ctx.startCreatorGeneration();
  assert.equal(plain.posts.at(-1).prompt['8'].class_type, 'KSampler');
  assert.equal(plain.posts.at(-1).prompt['40'], undefined);
});

test('a v1 reply does not paint an unmatched appearance onto a person slot', async () => {
  const mock = mockMain({
    looks: [{ subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: ['blue_hair'] }],
    writer: { people: ['girl one', 'girl two'], scene: 'park' }
  });
  const expanded = await mock.ctx.expandCreatorPrompt({
    kind: 'anima',
    request: 'two people talking',
    fallback: 'two people talking',
    rsLayout: true,
    appearance: true
  });
  assert.equal(expanded.conversion.via, 'llm');
  assert.equal(/ganyu|blue hair|blue_hair/i.test(expanded.prompt), false);
  const queued = await mock.ctx.generateCreator({
    kind: 'anima', mode: 'text', prompt: expanded.prompt, useRsSampler: true,
    negativePrompt: 'stored manual', seed: 1, steps: 30, cfg: 4.5, sampler: 'er_sde',
    trace: { requestId: 'v1-unmatched', formRevision: 1, currentFormRevision: 1, canceled: false }
  });
  assert.equal(queued.ok, true);
  assert.equal(/ganyu|blue hair|blue_hair/i.test(mock.posts.at(-1).prompt['40'].inputs.value), false);
  assert.equal(/ganyu|blue hair|blue_hair/i.test(mock.posts.at(-1).prompt['41'].inputs.value), false);
  rememberGraph('v1-unmatched-look', mock);
});

test('a lost queue response is submission-unknown and is not sent again', async () => {
  const mock = mockMain({ dropPromptId: count => count === 1 });
  const renderer = mockRenderer(mock, { expand: async () => converted('cafe', 'bad') });
  await renderer.ctx.startCreatorGeneration();
  const requestId = [...mock.ctx.creatorStageLedger.stageAttempts.values()][0].requestId;
  const stage = mock.ctx.creatorStageLedger.stage(requestId, 'sampling');
  assert.equal(stage.status, 'unknown');
  assert.equal(mock.posts.length, 1);
  assert.equal(renderer.ctx.state.promptConversions.anima.submission.status, 'submission-unknown');
  await assert.rejects(
    mock.ctx.generateCreator({ ...renderer.user, trace: { requestId } }),
    error => error.stageReason === 'already-attempted'
  );
  assert.equal(mock.posts.length, 1);
  assert.equal(String(mock.events.at(-1).message || '').includes('작업 번호를 반환하지 않았습니다'), false);
});

test('video audio, stage counts, seed 0, and cancel-before-queue stay on the graph', async () => {
  const specMain = mockMain();
  const video = specMain.ctx.creatorVideoConditioningSpec({
    mode: 'v2v', size: '608x352', duration: 5, enableAudio: true, includeReferenceAudio: true
  }, 'reference.png', 'reference.mp4');
  const graph = specMain.ctx.buildCreatorVideoConditioningGraph(video);
  const observed = specMain.ctx.conditioningConsumed(video, 'conditioning-graph');
  assert.equal(observed.audio, '');
  assert.equal(observed.audioSource, 'none');
  assert.equal(graph['18'].inputs.include_audio, false);
  assert.equal(graph['6'].inputs.prompt.includes('<Audio 1>'), false);

  const absent = specMain.ctx.creatorVideoConditioningSpec({ mode: 'text', size: '608x352', duration: 5, enableAudio: true, seed: 0 });
  assert.equal(absent.audioSource, 'default-ambience');
  assert.equal(absent.consumedAudio, 'Natural location ambience and sound effects synchronized to the visible action.');
  const empty = specMain.ctx.creatorVideoConditioningSpec({
    mode: 'text', size: '608x352', duration: 5, enableAudio: true, audioPrompt: ''
  });
  assert.equal(empty.audioSource, 'empty');
  assert.equal(empty.consumedAudio, '');

  for (const cacheHit of [false, true]) {
    const mock = mockMain({ cacheHit });
    const output = await mock.ctx.generateCreator({
      kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true,
      size: '608x352', duration: 5, seed: 0, trace: { requestId: 'mock-video-' + cacheHit }
    });
    const sampling = mock.posts.at(-1).prompt;
    assert.equal(output.submission.submittedSeed, 0);
    assert.equal(sampling['7'].inputs.noise_seed, 0);
    assert.equal(output.submission.conditioning.source, cacheHit ? 'conditioning-cache' : 'conditioning-graph');
    assert.equal(mock.posts.length, cacheHit ? 1 : 2);
    assert.equal(output.submission.conditioning.cacheId, sampling['6'].inputs.file_name);
    if (cacheHit) {
      assert.equal(output.submission.conditioning.textStatus, '미확인');
      assert.equal(output.submission.conditioning.audioStatus, '미확인');
      assert.equal(output.submission.conditioning.positive, '');
      assert.equal(output.submission.conditioning.audio, '');
      assert.equal(output.submission.conditioning.metadata, null);
    } else {
      assert.equal(output.submission.conditioning.positive, mock.posts[0].prompt['6'].inputs.prompt);
      assert.equal(output.submission.conditioning.audio, 'Natural location ambience and sound effects synchronized to the visible action.');
    }
    rememberGraph('video-' + (cacheHit ? 'hit' : 'miss'), mock);
  }

  const cancelCondition = mockMain({ abortProgress: 1 });
  const canceledCondition = await cancelCondition.ctx.generateCreator({
    kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true,
    size: '608x352', duration: 5, seed: 0, trace: { requestId: 'cancel-conditioning' }
  });
  assert.equal(canceledCondition.canceled, true);
  assert.equal(cancelCondition.posts.length, 0);

  const cancelSample = mockMain({ abortProgress: 2 });
  const canceledSample = await cancelSample.ctx.generateCreator({
    kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true,
    size: '608x352', duration: 5, seed: 0, trace: { requestId: 'cancel-sampling' }
  });
  assert.equal(canceledSample.canceled, true);
  assert.equal(cancelSample.posts.length, 1);
  assert.equal(Object.values(cancelSample.posts[0].prompt).some(node => node.class_type === 'GemmaH3SaveConditioning'), true);
  rememberGraph('video-cancel-after-conditioning', cancelSample);
});

test('search widgets use v2, including ASCII, and HTTP failures stay one request', async () => {
  const pilotRoot = copyPilot();
  function mockSearch(reply) {
    const fetches = [];
    const ctx = vm.createContext({
      fetch: async url => {
        fetches.push(String(url));
        const spec = typeof reply === 'function' ? reply(String(url)) : reply;
        return {
          ok: (spec.status || 200) < 400,
          status: spec.status || 200,
          headers: { get: name => String(name).toLowerCase() === 'content-type' ? (spec.type || 'application/json') : '' },
          json: async () => spec.body
        };
      },
      fs, path, crypto, Buffer, AbortController, setTimeout, clearTimeout,
      bundleDir: pilotRoot,
      pilotCatalogCache: null,
      PromptSearch: search,
      CharacterProfiles: profiles,
      danbooruBlocked: () => false,
      noteDanbooruResponse() {},
      DANBOORU_HOST: 'danbooru.donmai.us'
    });
    install(ctx, 'main.js', ['danbooruV2Item', 'pilotArtistItems', 'getPilotCatalog', 'searchDanbooruTagsV2']);
    return { ctx, fetches };
  }
  function mockWidget(searchFn) {
    const shown = [];
    const v1 = { artists: 0, tags: 0, styles: 0 };
    const field = { value: '' };
    const ctx = vm.createContext({
      PromptExtractor: extractor,
      document: { activeElement: field, getElementById: () => null },
      state: { creatorTab: 'anima' },
      creatorArtistSeq: 1, creatorStyleSeq: 1, creatorTagSeq: 1,
      creatorArtistInflight: false, creatorStyleInflight: false, creatorTagInflight: false,
      creatorArtistPicks: { anima: [] }, creatorStylePicks: { anima: [] }, creatorTagPicks: { anima: [] },
      window: {
        PromptExtractor: extractor,
        gemma: {
          searchDanbooruTagsV2: searchFn,
          searchDanbooruArtists: async () => { v1.artists += 1; return []; },
          searchDanbooruTags: async () => { v1.tags += 1; return []; },
          searchDanbooruStyles: async () => { v1.styles += 1; return []; }
        }
      }
    });
    install(ctx, 'renderer.js', ['creatorSearchV2', 'runCreatorArtistSearch', 'runCreatorStyleSearch', 'runCreatorTagSearch']);
    ctx.showCreatorArtistSuggest = (_field, rows) => shown.push({ kind: 'artist', rows });
    ctx.closeCreatorArtistSuggest = () => shown.push({ kind: 'artist-close' });
    ctx.showCreatorStyleSuggest = (_field, rows) => shown.push({ kind: 'work', rows });
    ctx.closeCreatorStyleSuggest = () => shown.push({ kind: 'work-close' });
    ctx.showCreatorTagSuggest = (_field, rows) => shown.push({ kind: 'general', rows });
    ctx.closeCreatorTagSuggest = () => shown.push({ kind: 'general-close' });
    ctx.document.activeElement = field;
    return { ctx, field, shown, v1 };
  }

  const pilot = mockSearch({ status: 500, body: [] });
  const artist = mockWidget(pilot.ctx.searchDanbooruTagsV2);
  artist.field.value = 'wlop';
  await artist.ctx.runCreatorArtistSearch(artist.field, 1);
  const shownArtist = artist.shown.find(item => item.kind === 'artist');
  assert.ok(shownArtist);
  assert.equal(shownArtist.rows[0].tag, 'wlop');
  assert.equal(shownArtist.rows[0].category, 1);
  assert.equal(pilot.fetches.length, 0);
  assert.equal(artist.v1.artists, 0);

  const direct = await pilot.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'artist-wlop', kind: 'artist', query: 'wlop', mode: 'on-miss'
  });
  assert.equal(direct.status, 'ok');
  assert.equal(direct.items[0].category, 1);
  assert.equal(direct.providers.some(item => item.source === 'autocomplete' && item.state === 'not-used'), true);

  const cancelled = await pilot.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'artist-cancel', kind: 'artist', query: 'wlop', mode: 'on-miss', cancelled: true
  });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.items.length, 0);
  const cancelWidget = mockWidget(pilot.ctx.searchDanbooruTagsV2);
  cancelWidget.field.value = 'wlop';
  cancelWidget.ctx.window.gemma.searchDanbooruTagsV2 = async () => cancelled;
  await cancelWidget.ctx.runCreatorArtistSearch(cancelWidget.field, 1);
  assert.equal(cancelWidget.shown.some(item => item.kind === 'artist' && item.rows), false);

  async function widgetQuery(kind, value, reply) {
    const main = mockSearch(reply);
    const widget = mockWidget(main.ctx.searchDanbooruTagsV2);
    widget.field.value = value;
    if (kind === 'work') await widget.ctx.runCreatorStyleSearch(widget.field, 1);
    else await widget.ctx.runCreatorTagSearch(widget.field, 1);
    return { main, widget };
  }
  const hair = await widgetQuery('general', '긴 머리', { status: 200, body: [] });
  const hairRows = hair.widget.shown.find(item => item.kind === 'general');
  assert.equal(hairRows.rows[0].tag, 'long_hair');
  assert.equal(hairRows.rows[0].category, 0);
  assert.equal(hair.main.fetches.length, 0);
  assert.equal(hair.widget.v1.tags, 0);

  const work = await widgetQuery('work', '원신', { status: 200, body: [] });
  const workRows = work.widget.shown.find(item => item.kind === 'work');
  assert.equal(workRows.rows[0].tag, 'genshin_impact');
  assert.equal(workRows.rows[0].category, 3);
  assert.equal(work.main.fetches.length, 0);

  const characterInGeneral = await widgetQuery('general', '감우', { status: 200, body: [] });
  assert.equal(characterInGeneral.widget.shown.some(item => item.rows && item.rows.some(row => row.category === 4)), false);
  assert.equal(characterInGeneral.main.fetches.length, 1);

  const canonical = mockSearch({ status: 200, body: [] });
  const canonicalResult = await canonical.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'character-canonical', kind: 'character', query: 'ganyu_(genshin_impact)', mode: 'on-miss'
  });
  assert.equal(canonicalResult.status, 'ok');
  assert.equal(canonicalResult.items[0].canonicalTag, 'ganyu_(genshin_impact)');
  assert.equal(canonicalResult.items[0].category, 4);
  assert.equal(canonical.fetches.length, 0);
  const parenWidget = await widgetQuery('general', 'ganyu_(genshin_impact)', { status: 200, body: [] });
  assert.equal(parenWidget.widget.v1.tags, 0);
  assert.equal(parenWidget.main.fetches.length, 1);

  const miku = await canonical.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'character-miku', kind: 'character', query: '미쿠', mode: 'on-miss'
  });
  assert.equal(miku.items.length > 0, true);
  assert.ok(miku.items.some(item => (item.ambiguousWith || []).includes('yuki_miku')));

  const unknown = await canonical.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'character-unknown', kind: 'character', query: '없는이름', mode: 'on-miss'
  });
  assert.equal(unknown.items.length, 0);
  assert.notEqual(unknown.status, 'ok');

  const httpCases = [
    { name: 'forbidden', status: 403, body: [], type: 'application/json', expect: 'unavailable', code: 403 },
    { name: 'limited', status: 429, body: [], type: 'application/json', expect: 'unavailable', code: 429 },
    { name: 'html', status: 200, body: [], type: 'text/html', expect: 'unavailable', code: 'html' },
    { name: 'empty', status: 200, body: [], type: 'application/json', expect: 'empty', code: undefined },
    { name: 'object', status: 200, body: { tags: [] }, type: 'application/json', expect: 'structure', code: 'structure' }
  ];
  for (const item of httpCases) {
    const main = mockSearch({ status: item.status, body: item.body, type: item.type });
    const found = await main.ctx.searchDanbooruTagsV2({
      version: 2, requestId: 'http-' + item.name, kind: 'general', query: 'scenery_extra', mode: 'on-miss'
    });
    assert.equal(main.fetches.length, 1, item.name);
    assert.equal(main.fetches.every(url => url.startsWith('https://danbooru.donmai.us/')), true, item.name);
    assert.equal(found.status, item.expect, item.name);
    const online = found.providers.find(provider => provider.source === 'autocomplete');
    if (item.code != null) assert.equal(online.errorCode, item.code, item.name);
    assert.equal(found.items.length, 0, item.name);
  }

  const row = mockSearch({
    status: 200,
    body: [{ value: 'scenery', label: 'scenery', category: 0, post_count: 12 }]
  });
  const parsed = await row.ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'autocomplete-value', kind: 'general', query: 'scenery_extra', mode: 'on-miss'
  });
  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.items[0].canonicalTag, 'scenery');
  assert.equal(parsed.items[0].category, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.items[0], 'name'), false);
  fs.rmSync(pilotRoot, { recursive: true, force: true });
});

test('pin checkbox save and sampler recommendation leave the other fields alone', () => {
  assert.equal(contract.pinPolicyForSave({}, false), null);
  assert.equal(contract.resolvePinPolicyVersion(null), 2);
  assert.equal(contract.resolvePinPolicyVersion({}), 1);
  function saveWith(previous, checked) {
    const store = new Map();
    if (previous !== undefined) store.set('gemma-studio-creator-form', previous);
    const box = checked == null ? null : { checked };
    const ctx = vm.createContext({
      creatorPersistedIds: [], creatorPersistedChecks: [],
      creatorInputValue: () => '', creatorChecked: () => false,
      creatorAnimaLoraSlots: [], creatorTabLoraSlots: { real: [], video: [], qwen: [], moss: [] },
      creatorModelSelection: {}, creatorFormRevision: 0, state: {},
      document: { getElementById: id => id === 'creatorFindOtherNamesToggle' ? box : null },
      localStorage: {
        getItem: key => store.has(key) ? store.get(key) : null,
        setItem: (key, value) => store.set(key, value)
      },
      window: { PromptContract: contract }
    });
    install(ctx, 'renderer.js', ['saveCreatorForm']);
    ctx.saveCreatorForm({ silent: true });
    return { saved: JSON.parse(store.get('gemma-studio-creator-form')), revision: ctx.creatorFormRevision };
  }
  const checked = saveWith('{}', true);
  assert.equal(checked.saved.pinPolicyVersion, 2);
  assert.equal(checked.revision, 0);
  const absent = saveWith('{"prompt":"kept"}', null);
  assert.equal(Object.prototype.hasOwnProperty.call(absent.saved, 'pinPolicyVersion'), false);
  assert.equal(absent.saved.prompt, undefined);
  const off = saveWith('{}', false);
  assert.equal(Object.prototype.hasOwnProperty.call(off.saved, 'pinPolicyVersion'), false);

  let enabled = false;
  const sampler = vm.createContext({
    state: { creatorTab: 'real', settings: {} },
    creatorUsesRecommendedSampler: () => enabled,
    creatorSamplerRecommendation: () => ({ steps: 8, cfg: 1, text: '8스텝 · CFG 1' }),
    window: { PromptContract: contract }
  });
  install(sampler, 'renderer.js', ['applyCreatorSamplerRecommendation']);
  const base = { kind: 'real', steps: 30, cfg: 5, sampler: 'euler', scheduler: 'simple' };
  const disabled = sampler.applyCreatorSamplerRecommendation({ ...base });
  assert.equal(disabled.steps, 30);
  assert.equal(disabled.cfg, 5);
  assert.equal(disabled.sampler, 'euler');
  assert.equal(disabled.scheduler, 'simple');
  enabled = true;
  const recommended = sampler.applyCreatorSamplerRecommendation({ ...base });
  assert.equal(recommended.steps, 8);
  assert.equal(recommended.cfg, 1);
  assert.equal(recommended.sampler, 'euler');
  assert.equal(recommended.scheduler, 'simple');
  const nude = sampler.applyCreatorSamplerRecommendation({ ...base, kind: 'anima', mode: 'nude', steps: 30, cfg: 5 });
  assert.equal(nude.steps, 30);
  assert.equal(nude.cfg, 5);
  assert.equal(nude.sampler, 'euler');
});

after(() => {
  const targetDir = process.env.GS_UPDATE_EVIDENCE === '1'
    ? path.resolve(__dirname, '../../../docs/prompt-v2/evidence')
    : os.tmpdir();
  const out = path.join(targetDir, 'gs108-r-queue-graphs.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ observedWith: 'Node VM fake HTTP queue. Electron was not launched.', graphs }, null, 2));
});
