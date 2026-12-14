'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const contract = require('../../src/prompt-contract');
const parts = require('../../src/prompt-parts');
const compiler = require('../../src/anima-compiler');
const profiles = require('../../src/character-profiles');
const search = require('../../src/prompt-search');
const trace = require('../../src/prompt-trace');
const extractor = require('../../src/prompt-extractor');

const livePilot = process.env.GS_PILOT_DIR || path.join(__dirname, 'fixtures', 'noob-wiki-active');
const mainSource = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');
const rendererSource = fs.readFileSync(path.join(__dirname, '../../src/renderer.js'), 'utf8');

function clipGraph(positive, negative, cfg) {
  return {
    4: { class_type: 'CLIPTextEncode', inputs: { text: positive } },
    5: { class_type: 'CLIPTextEncode', inputs: { text: negative } },
    6: { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
    8: { class_type: 'KSampler', inputs: { seed: 0, steps: 30, cfg, sampler_name: 'er_sde', scheduler: 'simple', denoise: 1 } }
  };
}

test('GS-05 stage submit keys keep one transmit per stage', async () => {
  const image = new contract.RequestLedger();
  let sampleCalls = 0;
  const once = await contract.runCreatorStages(image, {
    requestId: 'img', kind: 'anima', formRevision: 1, currentFormRevision: 1
  }, { queueSampling: async () => { sampleCalls += 1; return 'q-image'; } });
  assert.equal(once.ok, true);
  assert.equal(once.sends.sampling, 1);
  assert.equal(sampleCalls, 1);
  const again = await contract.runCreatorStages(image, {
    requestId: 'img', kind: 'anima', formRevision: 1, currentFormRevision: 1
  }, { queueSampling: async () => { sampleCalls += 1; return 'q-again'; } });
  assert.equal(again.ok, false);
  assert.equal(again.sends.sampling, 0);
  assert.equal(sampleCalls, 1);

  const video = new contract.RequestLedger();
  const sent = { conditioning: 0, sampling: 0 };
  const miss = await contract.runCreatorStages(video, {
    requestId: 'vid', kind: 'video', formRevision: 2, currentFormRevision: 2,
    conditioningConsumed: { source: 'conditioning-graph', positive: 'visual', audio: 'rain' }
  }, {
    queueConditioning: async () => { sent.conditioning += 1; return 'q-cond'; },
    queueSampling: async () => { sent.sampling += 1; return 'q-sample'; }
  });
  assert.equal(miss.ok, true);
  assert.deepEqual(miss.sends, { conditioning: 1, sampling: 1 });
  assert.equal(miss.stages.find(row => row.submitKey === 'conditioning').consumed.positive, 'visual');

  const hitLedger = new contract.RequestLedger();
  const hit = await contract.runCreatorStages(hitLedger, {
    requestId: 'hit', kind: 'video', conditioningCached: true, cacheId: 'cache-1',
    conditioningConsumed: { source: 'conditioning-cache', positive: 'cached visual', cacheId: 'cache-1' }
  }, {
    queueConditioning: async () => { throw new Error('conditioning queued on a hit'); },
    queueSampling: async () => 'q-sample-hit'
  });
  assert.equal(hit.ok, true);
  assert.deepEqual(hit.sends, { conditioning: 0, sampling: 1 });
  assert.equal(hit.stages.find(row => row.submitKey === 'conditioning').status, 'reused');

  const lost = new contract.RequestLedger();
  const lostResult = await contract.runCreatorStages(lost, { requestId: 'lost', kind: 'video' }, {
    queueConditioning: async () => { throw new Error('no prompt id'); },
    queueSampling: async () => { throw new Error('sampling started'); }
  });
  assert.equal(lostResult.reason, 'submission-unknown');
  assert.equal(lostResult.sends.conditioning, 0);
  assert.equal(lostResult.sends.sampling, 0);
  const retryLost = await contract.runCreatorStages(lost, { requestId: 'lost', kind: 'video' }, {
    queueConditioning: async () => 'should-not',
    queueSampling: async () => 'should-not'
  });
  assert.equal(retryLost.sends.conditioning, 0);
  assert.equal(retryLost.sends.sampling, 0);

  const sampleLost = new contract.RequestLedger();
  const sampleLostResult = await contract.runCreatorStages(sampleLost, { requestId: 'sample-lost', kind: 'video' }, {
    queueConditioning: async () => 'cond-ok',
    queueSampling: async () => { throw new Error('lost sample'); }
  });
  assert.equal(sampleLostResult.sends.conditioning, 1);
  assert.equal(sampleLostResult.sends.sampling, 0);
  assert.equal(sampleLost.stage('sample-lost', 'conditioning').status, 'sent');
  assert.equal(sampleLost.stage('sample-lost', 'sampling').status, 'unknown');
  const noResend = await contract.runCreatorStages(sampleLost, { requestId: 'sample-lost', kind: 'video' }, {
    queueConditioning: async () => { throw new Error('conditioning resent'); },
    queueSampling: async () => { throw new Error('sampling resent'); }
  });
  assert.equal(noResend.sends.conditioning, 0);
  assert.equal(noResend.sends.sampling, 0);

  const canceled = await contract.runCreatorStages(new contract.RequestLedger(), {
    requestId: 'cancel', kind: 'video', canceled: true
  }, {
    queueConditioning: async () => { throw new Error('queued'); },
    queueSampling: async () => { throw new Error('queued'); }
  });
  assert.equal(canceled.reason, 'canceled');
  assert.equal(canceled.sends.conditioning + canceled.sends.sampling, 0);

  const condAt = mainSource.indexOf('claimCreatorStage(stagePlan, stagePlan.conditioningKey)');
  const condQueue = mainSource.indexOf('queueCreatorGraph(conditioningGraph');
  const sampleClaim = mainSource.indexOf('claimCreatorStage(stagePlan, stagePlan.samplingKey');
  const sampleQueue = mainSource.indexOf('queueCreatorGraph(built.graph');
  assert.ok(condAt > 0 && condAt < condQueue);
  assert.ok(sampleClaim > condQueue && sampleClaim < sampleQueue);
  assert.ok(mainSource.includes('markStageReused'));
  assert.ok(mainSource.includes('markStageUnknown'));
  const routeAt = rendererSource.indexOf('routeCreatorRequest');
  const sendAt = rendererSource.indexOf('async function sendMessage');
  const generateAt = rendererSource.indexOf('async function startCreatorGeneration');
  assert.ok(sendAt < routeAt && routeAt < generateAt);
  assert.equal(rendererSource.includes('routeCreatorRequest', generateAt), false);
});

test('GS-07 records stored, queued, and selected negative', () => {
  const rows = [
    { useConverted: false, userNegative: 'stored manual', convertedNegative: 'converted blur', text: 'stored manual', source: 'user' },
    { useConverted: false, userNegative: 'stored manual', convertedNegative: '', text: 'stored manual', source: 'user' },
    { useConverted: true, userNegative: 'stored manual', convertedNegative: 'converted blur', text: 'converted blur', source: 'converted' },
    { useConverted: true, userNegative: 'stored manual', convertedNegative: '   ', text: 'stored manual', source: 'user' }
  ];
  for (const row of rows) {
    const chosen = compiler.selectNegative({ profile: 'base', useConverted: row.useConverted, userNegative: row.userNegative, convertedNegative: row.convertedNegative });
    assert.equal(chosen.text, row.text);
    assert.equal(chosen.source, row.source);
    const snap = trace.captureSubmission(clipGraph('scene', chosen.text, 4.5), {
      requestId: 'neg',
      negativeSource: chosen.source,
      userNegative: row.userNegative,
      convertedNegative: row.convertedNegative
    });
    assert.equal(snap.negative, row.text);
    assert.equal(snap.negativeSource, row.source);
    assert.equal(snap.userNegative, 'stored manual');
  }
});

test('GS-08 recommend changes steps and CFG only when enabled', () => {
  const current = { kind: 'anima', mode: 'text', steps: 12, cfg: 9, sampler: 'euler', scheduler: 'normal' };
  const recommended = { steps: 30, cfg: 4 };
  const off = contract.applySamplerRecommendation(current, false, recommended);
  assert.equal(off.steps, 12);
  assert.equal(off.cfg, 9);
  assert.equal(off.sampler, 'euler');
  assert.equal(off.scheduler, 'normal');
  const on = contract.applySamplerRecommendation(current, true, recommended);
  assert.equal(on.steps, 30);
  assert.equal(on.cfg, 4);
  assert.equal(on.sampler, 'euler');
  assert.equal(on.scheduler, 'normal');
  const nude = contract.applySamplerRecommendation({ kind: 'anima', mode: 'nude', steps: 12, cfg: 9, sampler: 'euler', scheduler: 'simple' }, true, recommended);
  assert.equal(nude.steps, 12);
  assert.equal(nude.sampler, 'euler');
  assert.equal(rendererSource.includes('applyCreatorSamplerRecommendation(creatorGenerationOptions())'), true);
});

test('GS-10 pairs CFG 1 and CFG above 1 on the graph text', () => {
  const one = trace.captureSubmission(clipGraph('scene', 'blurry', 1), { requestId: 'cfg1' });
  assert.equal(one.negativeGuidance, 'cfg1-comfy-ignores-negative');
  assert.equal(one.cfg, 1);
  const above = trace.captureSubmission(clipGraph('scene', 'blurry', 4.5), { requestId: 'cfg45' });
  assert.equal(above.negativeGuidance, 'cfg-applied');
  assert.equal(above.cfg, 4.5);
  const rsGraph = {
    80: { class_type: 'RSMultiCharacterSampler', inputs: { prompt: 'scene', negative_prompt: 'blurry', seed: 1, steps: 10, cfg: 1, sampler_name: 'euler', scheduler: 'simple' } }
  };
  const submitted = trace.captureSubmission(rsGraph, { requestId: 'rs-cfg' });
  assert.equal(submitted.negativeGuidance, 'rs-unconfirmed');
  assert.equal(Object.prototype.hasOwnProperty.call(rsGraph[80].inputs, 'use_image_settings'), false);
  const nodePath = process.env.GS_RS_NODES_PY || path.join(__dirname, 'fixtures', 'ComfyUI_RS_MultiCharacter_Sampler_nodes.py');
  let nodeText = '';
  try { nodeText = fs.readFileSync(nodePath, 'utf8'); } catch { nodeText = ''; }
  if (nodeText) {
    assert.equal(nodeText.includes('use_image_settings'), true);
    assert.equal(nodeText.includes('class RSMultiCharacterSampler'), true);
  }
});

test('stamps, quotes, excluded score, and manual score stay in the queued positive', () => {
  const known = new Map([
    ['long hair', { canonicalTag: 'long_hair', category: 0 }],
    ['long_hair', { canonicalTag: 'long_hair', category: 0 }],
    ['white hair', { canonicalTag: 'white_hair', category: 0 }],
    ['score_7', { canonicalTag: 'score_7', category: 5 }]
  ]);
  const people = compiler.compileAnimaParts([
    parts.part({ kind: 'tag', scope: 'subject:miku', origin: 'appearance', text: 'long hair', canonicalTag: 'long_hair' }),
    parts.part({ kind: 'tag', scope: 'subject:miku', origin: 'llm', text: 'long_hair', canonicalTag: 'long_hair' }),
    parts.part({ kind: 'tag', scope: 'subject:ganyu', origin: 'appearance', text: 'long hair', canonicalTag: 'long_hair' })
  ], { profile: 'base', safety: 'safe' });
  const hair = people.parts.filter(item => item.canonicalTag === 'long_hair');
  assert.equal(hair.length, 2);
  const stamped = contract.applyGenerationStamps({
    kind: 'anima',
    useSnapRef: true,
    prompt: people.text
  }, {
    artists: [{ name: 'wlop', weight: 1.2 }],
    styles: [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.1 }],
    tags: [{ tag: 'solo', name: 'solo' }],
    snapRefCount: '2girls'
  }, extractor);
  const stampedAgain = contract.applyGenerationStamps({
    kind: 'anima', useSnapRef: true, prompt: stamped.text
  }, {
    artists: [{ name: 'wlop', weight: 1.2 }],
    styles: [{ tag: 'genshin_impact', name: 'genshin impact', weight: 1.1 }],
    tags: [{ tag: 'solo', name: 'solo' }],
    snapRefCount: '2girls'
  }, extractor);
  assert.equal(stampedAgain.text, stamped.text);
  assert.equal(stamped.text.includes('(@wlop:1.2)'), true);
  // Audit B6 (2026-12-14): Anima work/general tags use the space form with escaped parentheses.
  assert.equal(stamped.text.includes('(genshin impact:1.1)'), true);
  assert.equal(stamped.text.includes('solo'), true);
  assert.equal(stamped.text.includes('2girls'), true);
  const queued = trace.captureSubmission(clipGraph(stamped.text, 'blurry', 4.5), { requestId: 'stamps', submitKey: 'sampling' });
  assert.equal(queued.positive, stamped.text);

  const quote = '감우는 (red hair:1.2), 미쿠는 white hair. 표지판에는 "no red hair,  Keep Out"이라고 적혀 있다.';
  const fragments = parts.preservableUserFragments(quote);
  assert.equal(fragments.includes('"no red hair,  Keep Out"'), true);
  assert.equal(fragments.includes('(red hair:1.2)'), true);
  const assembledQuote = compiler.assembleConvertedAnima({
    llmText: '1girl, 1girl',
    profile: 'base',
    safety: 'safe',
    userText: fragments,
    sourceText: quote,
    knownTags: known
  });
  assert.equal(assembledQuote.text.includes('"no red hair,  Keep Out"'), true);
  assert.equal(assembledQuote.text.split('(red hair:1.2)').length, 2);
  const subjects = profiles.planSubjects([{ name: '미쿠', tag: 'hatsune_miku' }, { name: '감우', tag: 'ganyu_(genshin_impact)' }]);
  const fromQuote = profiles.parseSubjectConstraints(quote, subjects);
  assert.equal(fromQuote.some(item => String(item.sourceSpan || '').includes('no red hair')), false);

  const excludedSource = 'score_7은 넣지 말고 (white hair:1.1)만 적용';
  const excludedFragments = parts.preservableUserFragments(excludedSource);
  assert.equal(excludedFragments.includes('score_7'), false);
  assert.equal(excludedFragments.includes('(white hair:1.1)'), true);
  const excluded = compiler.assembleConvertedAnima({
    llmText: 'score_7, 1girl, white hair',
    profile: 'base',
    safety: 'safe',
    userText: excludedFragments,
    sourceText: excludedSource,
    knownTags: known
  });
  assert.equal(excluded.text.includes('score_7'), false);
  assert.equal(excluded.text.includes('(white hair:1.1)'), true);

  const manualSource = '간판에는 "score_7" 라고 적고 (score_7:1.2)';
  const manual = compiler.assembleConvertedAnima({
    llmText: 'score_7, 1girl',
    profile: 'aesthetic',
    userText: parts.preservableUserFragments(manualSource),
    sourceText: manualSource,
    knownTags: known
  });
  assert.equal(manual.text.includes('(score_7:1.2)'), true);
  assert.equal(manual.text.includes('"score_7"'), true);
  assert.equal(manual.parts.some(item => item.origin === 'profile' && item.canonicalTag === 'score_7'), false);
  const manualAgain = compiler.assembleConvertedAnima({
    llmText: manual.text,
    profile: 'aesthetic',
    userText: parts.preservableUserFragments(manualSource),
    sourceText: manualSource,
    knownTags: known
  });
  assert.equal(manualAgain.text.includes('(score_7:1.2)'), true);
  assert.equal((manualAgain.text.match(/\(score_7:1\.2\)/g) || []).length, 1);
});

test('explicit sides, pin policy, and a copied form round-trip', () => {
  const subjects = profiles.planSubjects([
    { name: '미쿠', tag: 'hatsune_miku' },
    { name: '감우', tag: 'ganyu_(genshin_impact)' }
  ]);
  const text = '미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에';
  const constraints = profiles.parseSubjectConstraints(text, subjects);
  const applied = profiles.applySubjectConstraints({
    subjects,
    constraints,
    defaults: [
      { subjectId: 's1', slot: 'hairColor', canonicalTag: 'blue_hair', source: 'csv-candidate' },
      { subjectId: 's1', slot: 'eyeColor', canonicalTag: 'blue_eyes', source: 'csv-candidate' },
      { subjectId: 's2', slot: 'hairColor', canonicalTag: 'blue_hair', source: 'csv-candidate' }
    ]
  });
  const miku = applied.subjects.find(item => item.subjectId === 's1');
  const ganyu = applied.subjects.find(item => item.subjectId === 's2');
  assert.equal(miku.traits.some(item => item.canonicalTag === 'white_hair'), true);
  const left = miku.traits.find(item => item.side === 'left');
  const right = miku.traits.find(item => item.side === 'right');
  assert.equal(left.canonicalTag, 'blue_eyes');
  assert.equal(right.canonicalTag, 'pink_eyes');
  assert.equal(miku.traits.some(item => item.canonicalTag === 'heterochromia'), false);
  assert.equal(miku.traits.some(item => item.canonicalTag === 'suit'), true);
  assert.deepEqual(miku.excluded, ['bell']);
  assert.equal(ganyu.keptDefault, true);
  assert.equal(ganyu.traits.some(item => item.canonicalTag === 'coat' && item.operation === 'add'), true);

  assert.equal(contract.resolvePinPolicyVersion(null), 2);
  assert.equal(contract.pinPolicyForSave(null, true), 2);
  assert.equal(contract.resolvePinPolicyVersion({}), 1);
  assert.equal(contract.pinPolicyForSave({ prompt: '기존', pins: ['ganyu_(genshin_impact)'] }, false), null);
  assert.equal(contract.pinPolicyForSave({ prompt: '기존' }, true), 2);
  assert.equal(contract.pinPolicyForSave({ pinPolicyVersion: 2, pins: ['ganyu_(genshin_impact)'] }, true), 2);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs34-form-'));
  const file = path.join(dir, 'form-copy.json');
  const first = {
    prompt: '감우',
    pins: ['ganyu_(genshin_impact)'],
    negative: '수동 네거티브',
    seed: 0,
    randomSeed: false,
    loras: [{ name: 'hidden.safetensors', strength: 0.5 }],
    hiddenModel: 'anima_turboV11.safetensors',
    pinPolicyVersion: contract.pinPolicyForSave(null, true)
  };
  fs.writeFileSync(file, JSON.stringify(first));
  const opened = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(contract.resolvePinPolicyVersion(opened), 2);
  opened.prompt = '감우, 커피';
  opened.pins = ['ganyu_(genshin_impact)', 'hatsune_miku'];
  const version = contract.pinPolicyForSave(opened, true);
  assert.equal(version, 2);
  opened.pinPolicyVersion = version;
  fs.writeFileSync(file, JSON.stringify(opened));
  const reopened = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(reopened.prompt, '감우, 커피');
  assert.equal(reopened.negative, '수동 네거티브');
  assert.equal(reopened.seed, 0);
  assert.equal(reopened.loras[0].name, 'hidden.safetensors');
  assert.equal(reopened.hiddenModel, 'anima_turboV11.safetensors');
  assert.deepEqual(reopened.pins, ['ganyu_(genshin_impact)', 'hatsune_miku']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('GS-24 installed pilot, empty cache, fcdb fixtures, and a separate success cache', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(livePilot, 'manifest.json'), 'utf8'));
  assert.equal(manifest.coverage, 'pilot');
  assert.equal(manifest.sourceRevision, '929c972dcc8aeecde42b7cd8931afe82cd864424');
  const characterText = fs.readFileSync(path.join(livePilot, 'danbooru_character.pilot.csv'), 'utf8');
  const artistText = fs.readFileSync(path.join(livePilot, 'danbooru_artist.pilot.csv'), 'utf8');
  const characters = profiles.readCharacterCsv(characterText);
  const artists = profiles.readArtistCsv(artistText);
  assert.equal(characters.rows.length, 3);
  assert.equal(artists.rows.length, 4);
  const mikuRow = characters.rows.find(row => row.character === 'hatsune_miku');
  const miku = profiles.profileFromCharacter(mikuRow);
  const lengthDrop = miku.excluded.find(item => item.tag === 'very_long_hair');
  assert.ok(lengthDrop);
  assert.equal(lengthDrop.reason, 'hair-length-filtered');
  assert.equal(lengthDrop.scope, 'automatic-catalog');
  assert.equal(miku.traits.some(item => item.canonicalTag === 'very_long_hair'), false);
  assert.equal(miku.traits.some(item => item.frequency != null), false);
  const keptLength = compiler.assembleConvertedAnima({
    llmText: '1girl',
    profile: 'base',
    userText: 'long hair',
    sourceText: '긴 머리',
    knownTags: new Map([['long hair', { canonicalTag: 'long_hair', category: 0 }]])
  });
  assert.equal(keptLength.text.includes('long hair'), true);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs24-pilot-'));
  const empty = new profiles.AppearanceStore(path.join(dir, 'appearance-success.json'));
  assert.equal(empty.readSuccess('ganyu_(genshin_impact)'), null);
  const ganyu = profiles.profileFromCharacter(characters.rows.find(row => row.character === 'ganyu_(genshin_impact)'));
  const resolved = profiles.resolveAppearanceTraits({ csv: ganyu.traits, success: null, online: null });
  assert.equal(resolved.traits.includes('blue_hair'), true);
  assert.equal(resolved.sources.some(item => item.source === 'online'), false);

  let onlineCalls = 0;
  const localCharacter = await search.searchTagsV2({
    version: 2, requestId: 'pilot-character', kind: 'character', query: '감우', mode: 'on-miss'
  }, { online() { onlineCalls += 1; throw new Error('online'); } });
  assert.equal(onlineCalls, 0);
  assert.equal(localCharacter.items[0].canonicalTag, 'ganyu_(genshin_impact)');
  assert.equal(localCharacter.items[0].category, 4);
  const pilotArtist = search.localPilotArtists(artists.rows, 'wlop');
  assert.equal(pilotArtist.length, 1);
  assert.equal(pilotArtist[0].category, 1);
  assert.equal(pilotArtist[0].canonicalTag, 'wlop');
  assert.equal(mainSource.includes('return PromptSearch.localPilotArtists'), true);
  const unknown = await search.searchTagsV2({
    version: 2, requestId: 'missing-name', kind: 'artist', query: '없는작가xyz', mode: 'on-miss'
  }, { online() { onlineCalls += 1; return { source: 'autocomplete', state: 'unavailable', errorCode: 'network', items: [] }; } });
  assert.equal(unknown.items.length, 0);
  assert.equal(unknown.status, 'unavailable');
  assert.equal(search.localPilotArtists(artists.rows, 'ask').length, 0);

  empty.writeUserEdit('ganyu_(genshin_impact)', { traits: ['white_hair'] });
  const active = path.join(dir, 'active');
  const staging = path.join(dir, 'staging');
  fs.mkdirSync(active);
  fs.mkdirSync(staging);
  fs.writeFileSync(path.join(active, 'danbooru_character.pilot.csv'), characterText);
  fs.writeFileSync(path.join(active, 'danbooru_artist.pilot.csv'), artistText);
  fs.writeFileSync(path.join(staging, 'note.txt'), 'replacement');
  const failed = profiles.activateDataset(active, staging, { sourceRevision: 'bad' });
  assert.equal(failed.ok, false);
  assert.equal(fs.readFileSync(path.join(active, 'danbooru_character.pilot.csv'), 'utf8'), characterText);
  assert.equal(profiles.readCharacterCsv(fs.readFileSync(path.join(active, 'danbooru_character.pilot.csv'), 'utf8')).rows.length, 3);
  assert.equal(profiles.readArtistCsv(fs.readFileSync(path.join(active, 'danbooru_artist.pilot.csv'), 'utf8')).rows[0].artist.length > 0, true);
  const reloaded = new profiles.AppearanceStore(path.join(dir, 'appearance-success.json'));
  assert.deepEqual(reloaded.readUserEdit('ganyu_(genshin_impact)').traits, ['white_hair']);

  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs24-cache-'));
  const firstProcess = new profiles.AppearanceStore(path.join(cacheDir, 'appearance-success.json'));
  firstProcess.writeSuccess('oc_not_in_pilot', { traits: ['silver_hair'], name: 'oc' });
  const secondProcess = new profiles.AppearanceStore(path.join(cacheDir, 'appearance-success.json'));
  assert.deepEqual(secondProcess.readSuccess('oc_not_in_pilot').traits, ['silver_hair']);
  const kept = secondProcess.writeFailure('oc_not_in_pilot');
  assert.deepEqual(kept.traits, ['silver_hair']);
  const thirdProcess = new profiles.AppearanceStore(path.join(cacheDir, 'appearance-success.json'));
  assert.deepEqual(thirdProcess.readSuccess('oc_not_in_pilot').traits, ['silver_hair']);

  const fcdbOn = profiles.mergeFcdbTraits(['blue_hair'], ['blue_hair', 'very_long_hair', 'large_breasts', 'ahoge'], true);
  assert.equal(fcdbOn.fcdbApplied, true);
  assert.equal(fcdbOn.traits.includes('ahoge'), true);
  assert.equal(fcdbOn.traits.includes('very_long_hair'), false);
  assert.equal(fcdbOn.traits.includes('large_breasts'), false);
  assert.equal(fcdbOn.excluded.some(item => item.tag === 'very_long_hair' && item.scope === 'automatic-catalog'), true);
  const fcdbOff = profiles.mergeFcdbTraits(['blue_hair'], ['ahoge', 'very_long_hair'], false);
  assert.equal(fcdbOff.fcdbApplied, false);
  assert.deepEqual(fcdbOff.traits, ['blue_hair']);
  assert.equal(mainSource.includes('creatorFcdbAppearance: false'), true);

  const reviewed = profiles.resolveAppearanceTraits({
    reviewedLocal: ['red_hair'],
    success: { traits: ['blue_hair', 'blue_eyes'], storedAt: new Date().toISOString() },
    csv: [{ canonicalTag: 'blonde_hair' }]
  });
  assert.equal(reviewed.traits.includes('red_hair'), true);
  assert.equal(reviewed.traits.includes('blue_hair'), false);
  assert.equal(reviewed.sources.find(item => item.tag === 'red_hair').source, 'reviewed-local');
  const sameRank = profiles.mergeSlot('hairColor', [
    { source: 'reviewed-local', slot: 'hairColor', value: 'red_hair' },
    { source: 'reviewed-local', slot: 'hairColor', value: 'blue_hair' }
  ]);
  assert.equal(sameRank.status, 'unresolved');

  const absent = contract.videoAmbient({ enableAudio: true, mode: 'text' });
  assert.equal(absent.audioFromDefault, true);
  assert.equal(absent.ambient, contract.DEFAULT_VIDEO_AMBIENCE);
  const emptyAudio = contract.videoAmbient({ enableAudio: true, mode: 'text', audioPrompt: '' });
  assert.equal(emptyAudio.ambient, '');
  assert.equal(emptyAudio.audioFromDefault, false);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
});
