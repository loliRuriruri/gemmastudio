'use strict';

// 06 counterexamples. The 58-test file keeps the previous contract.
// These tests record the corrected queues. They do not require the old capture bytes.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const root = path.resolve(__dirname, '../..');
const srcDir = path.join(root, 'src');
const evidenceDir = path.resolve(__dirname, '../../../docs/prompt-v2/evidence');
const entryPath = path.join(__dirname, 'gs108-entry.test.cjs');
const entrySource = fs.readFileSync(entryPath, 'utf8');
const end = entrySource.indexOf("test('generate button");
assert.ok(end > 0);
const fixture = new Module(entryPath, module);
fixture.filename = entryPath;
fixture.paths = Module._nodeModulePaths(__dirname);
fixture._compile(entrySource.slice(0, end) + '\nmodule.exports = { mockMain, mockRenderer, resultFor, clipText, converted, deferred, install, read, profiles, search, extractor, contract, parts };\n', entryPath);
const { mockMain, mockRenderer, resultFor, clipText, converted, deferred, install, read, profiles, search, extractor } = fixture.exports;

const preservedGraph = path.join(evidenceDir, 'gs108-af-queue-graphs.json');
const preservedHash = fs.existsSync(preservedGraph) ? crypto.createHash('sha256').update(fs.readFileSync(preservedGraph)).digest('hex') : '';
const observations = [];
function record(id, before, after) {
  observations.push({ id, before, after });
}
function slot(main, id) {
  return main.posts.at(-1)?.prompt[id]?.inputs.value ?? '';
}
function commonPrompt(main) {
  return main.posts.at(-1)?.prompt['8']?.inputs.prompt ?? '';
}
function piecesOutsideQuotes(text) {
  const parts = [];
  let current = '';
  let quote = '';
  for (const ch of String(text || '')) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

test('R1 cancel during readiness, edit before POST, and a late RS common field', async () => {
  {
    const started = deferred();
    const preflight = deferred();
    const main = mockMain();
    main.ctx.checkCreatorServer = () => { started.resolve(); return preflight.promise; };
    const renderer = mockRenderer(main);
    const generation = renderer.ctx.startCreatorGeneration();
    await started.promise;
    const controllerAtCancel = main.ctx.creatorGeneration !== null;
    await renderer.ctx.cancelCreatorWithRandomRun();
    preflight.resolve(true);
    await generation;
    const after = { controllerAtCancel, posts: main.posts.length, positive: clipText(main) };
    assert.equal(after.controllerAtCancel, true);
    assert.equal(after.posts, 0);
    assert.equal(after.positive, '');
    record('R1 readiness cancel', { controllerAtCancel: false, posts: 1 }, after);
  }
  {
    const started = deferred();
    const progress = deferred();
    const main = mockMain();
    main.ctx.openCreatorProgress = async () => { started.resolve(); await progress.promise; return { clientId: 'mock-client', close() {} }; };
    const renderer = mockRenderer(main);
    const generation = renderer.ctx.startCreatorGeneration();
    await started.promise;
    renderer.promptField.value = '새 프롬프트';
    renderer.promptField.dispatchEvent(new Event('input'));
    progress.resolve();
    await generation;
    const after = { posts: main.posts.length, current: renderer.promptField.value, positive: clipText(main) };
    assert.equal(after.posts, 0);
    assert.equal(after.current, '새 프롬프트');
    assert.equal(after.positive, '');
    record('R1 edit after entry', { posts: 1, positive: 'cafe' }, after);
  }
  {
    const started = deferred();
    const scene = deferred();
    const main = mockMain();
    const renderer = mockRenderer(main, {
      options: { prompt: '감우와 미쿠', useRsSampler: true, rsCommonPrompt: '오래된 카페' },
      expand: async payload => {
        if (payload.rsScene) { started.resolve(); return scene.promise; }
        return { ...converted('first; second', ''), rsPeople: ['first', 'second'] };
      }
    });
    const generation = renderer.ctx.startCreatorGeneration();
    await started.promise;
    renderer.commonField.value = '새로운 공통 장면';
    renderer.commonField.dispatchEvent(new Event('input'));
    scene.resolve(converted('stale cafe', ''));
    await generation;
    const after = { posts: main.posts.length, common: renderer.commonField.value, inspected: Object.keys(renderer.ctx.state.promptConversions) };
    assert.deepEqual(after, { posts: 0, common: '새로운 공통 장면', inspected: [] });
    record('R1 late RS common', { posts: 0, common: 'stale cafe', inspected: [] }, after);
  }
  {
    const started = deferred();
    const conversion = deferred();
    const main = mockMain();
    const renderer = mockRenderer(main, { expand: () => { started.resolve(); return conversion.promise; } });
    const generation = renderer.ctx.startCreatorGeneration();
    await started.promise;
    await renderer.ctx.cancelCreatorWithRandomRun();
    conversion.resolve(converted('stale cafe', ''));
    await generation;
    assert.equal(main.posts.length, 0);
    assert.equal(renderer.promptField.value, renderer.user.prompt);
    record('R1 ordinary cancel stays', { posts: 0 }, { posts: 0, prompt: renderer.promptField.value });
  }
});

test('R2 ordinary OC, references, and directional slots', async () => {
  async function run(prompt, options = {}) {
    const main = mockMain({ appearance: options.appearance !== false, writer: options.writer });
    const renderer = mockRenderer(main, { appearance: options.appearance !== false, options: { prompt, useRsSampler: true } });
    const plan = main.ctx.planAutomaticRsSubjects(prompt, null);
    await renderer.ctx.startCreatorGeneration();
    const looks = renderer.ctx.state.promptConversions.anima?.conversion?.looks || [];
    return { plan, looks, posts: main.posts.length, slots: [40, 41, 42].map(id => slot(main, String(id))).filter(Boolean), common: commonPrompt(main) };
  }
  const ordinary = await run('감우와 OC 아리나');
  assert.equal(ordinary.plan.length, 2);
  assert.equal(ordinary.plan[1].name, '아리나');
  assert.equal(ordinary.posts, 1);
  record('R2 ordinary OC', { plan: 1, posts: 0 }, { plan: ordinary.plan.length, posts: ordinary.posts, name: ordinary.plan[1].name });

  const unnamed = await run('감우와 이름 모를 소녀가 카페에 있다');
  assert.equal(unnamed.plan.length, 2);
  assert.equal(unnamed.plan[1].name, '소녀');
  assert.equal(unnamed.posts, 1);
  record('R2 unnamed person', { plan: 1, posts: 0 }, { plan: unnamed.plan.length, name: unnamed.plan[1].name, posts: unnamed.posts });

  const poster = await run('감우가 미쿠와 유키 미쿠를 그린 포스터를 본다');
  assert.equal(poster.plan.length, 1);
  assert.equal(poster.plan[0].tag, 'ganyu_(genshin_impact)');
  assert.equal(poster.posts, 0);
  record('R2 poster names are references', { slots: 3 }, { plan: poster.plan.length, posts: poster.posts });

  const wallPoster = await run('감우가 카페에 앉아 있고 벽에는 미쿠 포스터가 걸려 있다.');
  assert.equal(wallPoster.plan.length, 1);
  assert.equal(wallPoster.plan[0].tag, 'ganyu_(genshin_impact)');
  assert.equal(wallPoster.posts, 0);
  const ganyuLooksAtMikuPoster = await run('감우가 미쿠 포스터를 본다');
  assert.equal(ganyuLooksAtMikuPoster.plan.length, 1);
  assert.equal(ganyuLooksAtMikuPoster.plan[0].tag, 'ganyu_(genshin_impact)');
  const mikuSmilesAtGanyuPoster = await run('미쿠가 감우 포스터 앞에서 웃는다');
  assert.equal(mikuSmilesAtGanyuPoster.plan.length, 1);
  assert.equal(mikuSmilesAtGanyuPoster.plan[0].tag, 'hatsune_miku');
  const bothWithPoster = await run('감우와 미쿠가 카페에 앉아 있고 벽에는 포스터가 걸려 있다.');
  assert.equal(bothWithPoster.plan.length, 2);
  assert.deepEqual(Array.from(bothWithPoster.plan, item => String(item.tag)), ['ganyu_(genshin_impact)', 'hatsune_miku']);
  assert.equal(bothWithPoster.posts, 1);
  const explicitPosterRequest = '감우 옆 벽의 포스터 안에 미쿠가 그려져 있고, 포스터 속 미쿠도 화면에서 선명하게 보여 줘.';
  const posterFocusPlan = await run(explicitPosterRequest);
  assert.equal(posterFocusPlan.plan.length, 1);
  assert.equal(posterFocusPlan.plan[0].tag, 'ganyu_(genshin_impact)');
  const posterFocusSingle = mockMain({
    appearance: true,
    writer: body => {
      const userMsg = body.messages.filter(m => m.role === 'user').at(-1).content;
      assert.ok(userMsg.includes('포스터 속 미쿠도 화면에서 선명하게 보여 줘'));
      return { prompt: '1girl, ganyu_(genshin_impact), cafe, miku poster on wall, clear poster illustration', negativePrompt: 'blurry' };
    }
  });
  Object.assign(posterFocusSingle.ctx, {
    characterAppearanceIndex: { byTag: {}, buckets: new Map() },
    characterAppearanceCache: new Map(),
    pilotCatalogCache: null,
    getPilotCatalog: () => ({
      characters: new Map([
        ['ganyu_(genshin_impact)', { character: 'ganyu_(genshin_impact)', traits: [{ canonicalTag: 'blue_hair' }, { canonicalTag: 'horns' }] }],
        ['hatsune_miku', { character: 'hatsune_miku', traits: [{ canonicalTag: 'aqua_hair' }, { canonicalTag: 'twintails' }] }]
      ]),
      artists: []
    }),
    getCharacterAppearanceIndex: () => ({ byTag: {}, buckets: new Map() }),
    getAppearanceSuccessStore: () => ({ readSuccess: () => null, readUserEdit: () => null, writeSuccess() {}, writeFailure() {} }),
    lookupCharacterAppearance: async () => null,
    // main.js module state read by findCharacterAppearance after a miss (added with the appearance lookup error report).
    lastAppearanceLookupError: '',
    extractAppearanceNames: async () => [],
    getFcdbAppearanceIndex: () => null,
    danbooruBlocked: () => true
  });
  install(posterFocusSingle.ctx, 'main.js', ['findCharacterAppearance']);
  const wallSingleLooks = await posterFocusSingle.ctx.findCharacterAppearance('감우가 카페에 앉아 있고 벽에는 미쿠 포스터가 걸려 있다.', { pinPolicyVersion: 2 });
  assert.deepEqual(Array.from(wallSingleLooks, item => item.tag), ['ganyu_(genshin_impact)']);
  const bothSingleLooks = await posterFocusSingle.ctx.findCharacterAppearance('감우와 미쿠가 카페에 앉아 있고 벽에는 포스터가 걸려 있다.', { pinPolicyVersion: 2 });
  assert.deepEqual(Array.from(bothSingleLooks, item => item.tag), ['ganyu_(genshin_impact)', 'hatsune_miku']);
  const singleRenderer = mockRenderer(posterFocusSingle, { appearance: true, options: { prompt: explicitPosterRequest } });
  await singleRenderer.ctx.startCreatorGeneration();
  const posterFocusConversion = singleRenderer.ctx.state.promptConversions.anima.conversion;
  assert.deepEqual(Array.from(posterFocusConversion.subjectIds), ['s1']);
  assert.deepEqual(Array.from(posterFocusConversion.looks, item => item.tag), ['ganyu_(genshin_impact)']);
  assert.match(clipText(posterFocusSingle), /clear poster illustration/);
  record('R2 poster foreground vs picture scope', { wallPosterPlan: 2 }, {
    wallPosterPlan: wallPoster.plan.length,
    bothWithPosterPlan: bothWithPoster.plan.length,
    wallSingleLooks: Array.from(wallSingleLooks, item => item.tag),
    bothSingleLooks: Array.from(bothSingleLooks, item => item.tag),
    explicitPosterForegroundIds: posterFocusConversion.subjectIds.length,
    explicitPosterPositive: clipText(posterFocusSingle)
  });

  const sign = await run('감우와 미쿠미쿠라는 카페 이름이 적힌 간판');
  assert.equal(sign.plan.length, 1);
  assert.equal(sign.plan[0].tag, 'ganyu_(genshin_impact)');
  assert.equal(sign.posts, 0);
  record('R2 sign alias boundary', { slots: 3 }, { plan: sign.plan.length, posts: sign.posts });

  const repeat = await run('미쿠와 감우가 앉아 있다. 잠시 후 왼쪽에서 미쿠가 웃는다');
  assert.equal(repeat.plan.length, 2);
  assert.equal(repeat.posts, 1);
  record('R2 positional re-mention', { slots: 3 }, { plan: repeat.plan.length, posts: repeat.posts });

  const hair = await run('왼쪽의 하츠네 미쿠는 흰 머리, 오른쪽의 하츠네 미쿠는 빨간 머리', { appearance: false });
  assert.deepEqual(Array.from(hair.looks, item => String(item.subjectId)), ['s1', 's2']);
  assert.equal((hair.looks[0].constraintNotes.unresolved || []).length, 0);
  assert.match(hair.slots[0], /white_hair/);
  assert.match(hair.slots[1], /red_hair/);
  assert.equal(/white_hair/.test(hair.slots[1]), false);
  assert.equal(/red_hair/.test(hair.slots[0]), false);
  record('R2 same-character hair sides', { unresolved: true, hairInSlots: false }, { slot0: hair.slots[0], slot1: hair.slots[1] });

  const eyes = await run('미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에', { appearance: false });
  assert.equal(eyes.looks[0].explicitTraits.includes('heterochromia'), false);
  assert.equal(/:(?:left|right)\b/.test(eyes.slots[0]), false);
  assert.match(eyes.slots[0], /Her left eye is blue and her right eye is pink\./);
  const swapped = await run('미쿠는 흰 머리, 왼쪽 분홍 눈·오른쪽 파란 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에', { appearance: false });
  assert.equal(/:(?:left|right)\b/.test(swapped.slots[0]), false);
  assert.match(swapped.slots[0], /Her left eye is pink and her right eye is blue\./);
  const viewerEyes = await run('미쿠는 흰 머리, 화면 기준 왼쪽 파란 눈·오른쪽 분홍 눈, 감우는 원래 모습', { appearance: false });
  assert.match(viewerEyes.slots[0], /From the viewer's perspective, her left eye is blue and her right eye is pink\./);
  const rightFirstEyes = await run('미쿠는 흰 머리, 오른쪽 분홍 눈·왼쪽 파란 눈, 감우는 원래 모습', { appearance: false });
  assert.match(rightFirstEyes.slots[0], /Her left eye is blue and her right eye is pink\./);
  const rsGraphMain = mockMain();
  const builtRs = rsGraphMain.ctx.buildCreatorImageGraph({
    kind: 'anima', mode: 'text', useRsSampler: true,
    prompt: 'slot1; slot2', rsCommonPrompt: 'cafe', negativePrompt: 'blurry',
    size: '1248x832', steps: 30, cfg: 4.5, sampler: 'er_sde', scheduler: 'simple', seed: 42
  }, 'test');
  assert.equal(builtRs.graph['8'].inputs.save_format, 'PNG');
  assert.equal(builtRs.graph['8'].inputs.webp_quality, 90);
  for (let s = 1; s <= 10; s += 1) {
    assert.ok(builtRs.graph['50'].inputs[`character${s}_width`] === 0.4);
    assert.ok(builtRs.graph['50'].inputs[`character${s}_height`] === 0.8);
    assert.equal(builtRs.graph['51'].inputs[`character${s}_lora`], 'None');
    assert.equal(builtRs.graph['52'].inputs[`character${s}_enable`], s <= 2);
  }
  const mossWorkflow = require(path.join(srcDir, 'moss-workflow.js'));
  const builtMossRs = mossWorkflow.build({
    kind: 'moss', mode: 'text', useRsSampler: true,
    prompt: 'slot1; slot2', rsCommonPrompt: 'cafe', negative: 'blurry',
    size: '1024x1024', steps: 50, cfg: 3, sampler: 'euler', scheduler: 'simple', seed: 42
  }, 'test');
  assert.equal(builtMossRs.graph['80'].inputs.save_format, 'PNG');
  assert.equal(builtMossRs.graph['80'].inputs.webp_quality, 90);
  for (let s = 1; s <= 10; s += 1) {
    assert.equal(builtMossRs.graph['50'].inputs[`character${s}_width`], 0.4);
    assert.equal(builtMossRs.graph['51'].inputs[`character${s}_lora`], 'None');
    assert.equal(builtMossRs.graph['52'].inputs[`character${s}_enable`], s <= 2);
  }
  record('R2 eye direction in the slot', { slotHasColonSuffix: true }, { normal: eyes.slots[0], swapped: swapped.slots[0], viewer: viewerEyes.slots[0] });

  const revived = await run('미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에', {
    appearance: false,
    writer: {
      people: [
        { subjectId: 's1', prompt: '1girl, red_hair, green_eyes, detached_sleeves, neck_bell, white_hair' },
        { subjectId: 's2', prompt: '1girl' }
      ],
      scene: 'cafe, white_hair, neck_bell'
    }
  });
  for (const tag of ['red_hair', 'green_eyes', 'detached_sleeves', 'neck_bell']) assert.equal(revived.slots[0].includes(tag), false, tag);
  assert.match(revived.slots[0], /white_hair/);
  assert.match(revived.slots[0], /Her left eye is blue and her right eye is pink\./);
  assert.match(revived.slots[1], /coat/);
  assert.equal(/white_hair|neck_bell/.test(revived.common), false);
  record('R2 revived traits and personal scene', { slotKeepsBadTags: true, common: 'white_hair, neck_bell' }, { slot0: revived.slots[0], slot1: revived.slots[1], common: revived.common });

  const owner = await run('감우와 하츠네 미쿠', {
    appearance: false,
    writer: { people: [{ subjectId: 's1', prompt: 'hatsune_miku, right' }, { subjectId: 's2', prompt: 'ganyu_(genshin_impact), left' }], scene: 'cafe' }
  });
  assert.match(owner.slots[0], /ganyu_\(genshin_impact\)/);
  assert.equal(/hatsune_miku/.test(owner.slots[0]), false);
  assert.match(owner.slots[1], /hatsune_miku/);
  assert.equal(/ganyu_\(genshin_impact\)/.test(owner.slots[1]), false);
  record('R2 foreign canonical', { bothTagsOnBothSlots: true }, { slot0: owner.slots[0], slot1: owner.slots[1] });

  const sameClause = await run('미쿠는 흰 머리, 감우는 원래 모습 위에 코트를 걸친다', { appearance: false });
  const ganyu = sameClause.looks.find(item => item.tag === 'ganyu_(genshin_impact)');
  assert.equal(ganyu.constraintNotes.keptDefault, true);
  assert.match(sameClause.slots[1], /coat/);
  record('R2 keep and coat in one clause', { coatDropped: true }, { keptDefault: true, slot1: sameClause.slots[1] });
});

test('R2 pin v1 keeps the person plan and skips the unpinned catalog', async () => {
  const pilot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs108-r-pilot-'));
  const active = path.join(pilot, 'prompt-v2', 'noob-wiki', 'active');
  fs.mkdirSync(active, { recursive: true });
  const live = process.env.GS_PILOT_DIR || path.join(__dirname, 'fixtures', 'noob-wiki-active');
  for (const name of ['manifest.json', 'danbooru_character.pilot.csv', 'danbooru_artist.pilot.csv']) {
    fs.copyFileSync(path.join(live, name), path.join(active, name));
  }
  const main = mockMain();
  Object.assign(main.ctx, {
    fs, path, bundleDir: pilot, dataDir: pilot, __dirname: pilot,
    settings: { creatorFcdbAppearance: false },
    characterAppearanceIndex: { byTag: {}, buckets: new Map() },
    characterAppearanceCache: new Map(),
    pilotCatalogCache: null,
    appearanceSuccessStore: null,
    appendServerLog() {},
    danbooruBlocked: () => true
  });
  install(main.ctx, 'main.js', ['getCharacterAppearanceIndex', 'getPilotCatalog', 'lookupCharacterAppearance', 'applyExplicitSubjectConstraints', 'findCharacterAppearance']);
  main.ctx.getAppearanceSuccessStore = () => ({
    readSuccess: () => null,
    readUserEdit: () => null,
    writeSuccess() {},
    writeFailure() {}
  });
  const prompt = '«ganyu_(genshin_impact)»와 하츠네 미쿠';
  const subjects = main.ctx.planAutomaticRsSubjects(prompt, null);
  const pinOne = await main.ctx.findCharacterAppearance(prompt, { pinPolicyVersion: 1, subjects, limit: 6 });
  main.ctx.pilotCatalogCache = null;
  const pinTwo = await main.ctx.findCharacterAppearance(prompt, { pinPolicyVersion: 2, subjects, limit: 6 });
  const mikuOne = pinOne.find(item => item.tag === 'hatsune_miku');
  const mikuTwo = pinTwo.find(item => item.tag === 'hatsune_miku');
  const ganyuOne = pinOne.find(item => item.tag === 'ganyu_(genshin_impact)');
  assert.equal(pinOne.length, 2);
  assert.equal(pinTwo.length, 2);
  assert.equal(mikuOne.skipCatalog, true);
  assert.equal(mikuOne.unresolvedAppearance, false);
  assert.equal((mikuOne.traits || []).length, 0);
  assert.ok((ganyuOne.traits || []).length > 0);
  assert.ok((mikuTwo.traits || []).some(tag => /hair|eyes/.test(String(tag))));
  assert.notDeepEqual(mikuOne.traits, mikuTwo.traits);
  record('R2 pin v1 appearance', { slotsEqual: true }, { pinOneTraits: mikuOne.traits, pinTwoTraits: mikuTwo.traits.slice(0, 6) });
  fs.rmSync(pilot, { recursive: true, force: true });
});

test('R3 exact quotes and RS score exclusion', async () => {
  const quote = '"Night, score_7,  Cafe"';
  const main = mockMain({ writer: { prompt: '1girl, the sign reads ' + quote + '., score_7, white hair' } });
  const renderer = mockRenderer(main, { options: { prompt: 'score_7은 넣지 말고 간판에는 ' + quote + '라고 적어' } });
  await renderer.ctx.startCreatorGeneration();
  const positive = clipText(main);
  assert.equal(positive.split(quote).length - 1, 1);
  assert.match(positive, /the sign reads "Night, score_7, {2}Cafe"\./);
  assert.equal(piecesOutsideQuotes(positive).includes('score_7'), false, positive);
  assert.equal(positive.includes('"Night, Cafe"'), false);
  record('R3 night quote', { mutatedQuote: true, bareScore: true }, { positive });

  const chip = mockMain({ writer: { prompt: '1girl, the sign reads "Very long hairstyle".' } });
  const chipRenderer = mockRenderer(chip, { tags: { anima: [{ tag: 'long_hair', name: 'long hair' }] } });
  await chipRenderer.ctx.startCreatorGeneration();
  const chipText = clipText(chip);
  assert.match(chipText, /"Very long hairstyle"/);
  // Audit B6 (2026-12-14): Anima general tags are stamped in space form, so the long_hair chip reaches
  // the queue as "long hair". It must be its own comma piece outside the quote (the quote contains "long hair" too).
  assert.ok(piecesOutsideQuotes(chipText).includes('long hair'), chipText);
  record('R3 quote does not hide a chip', { stamp: false }, { positive: chipText });

  const looks = [
    { subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: [] },
    { subjectId: 's2', name: 'Miku', tag: 'hatsune_miku', traits: [] }
  ];
  const rs = mockMain({
    looks,
    writer: {
      people: [{ subjectId: 's2', prompt: 'Hatsune Miku, white hair' }, { subjectId: 's1', prompt: 'Ganyu, long hair, score_7' }],
      scene: 'cafe, score_7'
    }
  });
  await mockRenderer(rs, { options: { prompt: '감우와 미쿠가 카페에 있다. score_7은 넣지 말아 줘', useRsSampler: true } }).ctx.startCreatorGeneration();
  const slot1 = slot(rs, '40');
  const scene = commonPrompt(rs);
  assert.equal(/(?:^|, )score_7(?:,|$)/.test(slot1), false);
  assert.equal(/(?:^|, )score_7(?:,|$)/.test(scene), false);
  assert.match(slot(rs, '40'), /Ganyu|long hair|ganyu/i);
  assert.match(slot(rs, '41'), /Miku|white hair|hatsune/i);
  record('R3 RS score exclusion', { bareScoreInCommon: true, bareScoreInSlot: true }, { slot1, slot2: slot(rs, '41'), common: scene });
});

test('R4 per-subject weights, quoted numbers, and a profile change', async () => {
  const looks = [
    { subjectId: 's1', name: 'Ganyu', tag: 'ganyu_(genshin_impact)', traits: [] },
    { subjectId: 's2', name: 'Miku', tag: 'hatsune_miku', traits: [] }
  ];
  const main = mockMain({
    looks,
    writer: {
      people: [{ subjectId: 's1', prompt: 'Ganyu, long hair' }, { subjectId: 's2', prompt: 'Hatsune Miku, (long hair:1.3)' }],
      scene: 'cafe'
    }
  });
  await mockRenderer(main, { options: { prompt: '감우는 (long hair:1.1), 미쿠는 (long hair:1.3)', useRsSampler: true } }).ctx.startCreatorGeneration();
  await mockRenderer(main, { options: { prompt: '감우는 (long hair:1.9), 미쿠는 (long hair:1.3)', useRsSampler: true } }).ctx.startCreatorGeneration();
  const second = slot(main, '41');
  assert.equal(main.writerCalls(), 1);
  assert.equal(resultFor(main).cacheHit, true);
  assert.match(second, /\(long hair:1\.3\)/);
  assert.equal(/\(long hair:1\.9\)/.test(second), false);
  record('R4 per-subject weight', { slot2: '1.9', writerCalls: 1 }, { slot2: second, writerCalls: 1, hit: true });

  const gateEcho = mockMain({
    writer: body => {
      const userText = body.messages.filter(item => item.role === 'user').at(-1).content;
      const quote = userText.includes('"(Gate:1.9)"') ? '"(Gate:1.9)"' : '"(Gate:1.1)"';
      return { prompt: '1girl, ' + quote };
    }
  });
  await mockRenderer(gateEcho, { options: { prompt: '간판에 "(Gate:1.1)"' } }).ctx.startCreatorGeneration();
  const gateEchoReq1Id = resultFor(gateEcho).requestId;
  await mockRenderer(gateEcho, { options: { prompt: '간판에 "(Gate:1.9)"' } }).ctx.startCreatorGeneration();
  const gateEchoSub = resultFor(gateEcho);
  const gateEchoPos = clipText(gateEcho);
  assert.equal(gateEcho.writerCalls(), 2);
  assert.equal(gateEchoSub.cacheHit, false);
  assert.equal((gateEchoPos.match(/"\(Gate:1\.9\)"/g) || []).length, 1);
  assert.equal((gateEchoPos.match(/"\(Gate:1\.1\)"/g) || []).length, 0);
  assert.equal(piecesOutsideQuotes(gateEchoPos).some(p => !/^["'“”]/.test(p) && p.includes('Gate')), false, gateEchoPos);

  const gateNoQuote = mockMain({ writer: { prompt: '1girl' } });
  await mockRenderer(gateNoQuote, { options: { prompt: '간판에 "(Gate:1.1)"' } }).ctx.startCreatorGeneration();
  await mockRenderer(gateNoQuote, { options: { prompt: '간판에 "(Gate:1.9)"' } }).ctx.startCreatorGeneration();
  const gateNoQuoteSub = resultFor(gateNoQuote);
  const gateNoQuotePos = clipText(gateNoQuote);
  assert.equal(gateNoQuote.writerCalls(), 2);
  assert.equal(gateNoQuoteSub.cacheHit, false);
  assert.equal((gateNoQuotePos.match(/"\(Gate:1\.9\)"/g) || []).length, 1);
  assert.equal((gateNoQuotePos.match(/"\(Gate:1\.1\)"/g) || []).length, 0);
  assert.equal(piecesOutsideQuotes(gateNoQuotePos).some(p => !/^["'“”]/.test(p) && p.includes('Gate')), false, gateNoQuotePos);

  const outOfQuoteWeight = mockMain({ writer: { prompt: '1girl, (long hair:1.1)' } });
  await mockRenderer(outOfQuoteWeight, { options: { prompt: '여자 한 명 (long hair:1.1)', seed: 0, cfg: 1 } }).ctx.startCreatorGeneration();
  await mockRenderer(outOfQuoteWeight, { options: { prompt: '여자 한 명 (long hair:1.9)', seed: 1, cfg: 4.5 } }).ctx.startCreatorGeneration();
  const weightSub = resultFor(outOfQuoteWeight);
  assert.equal(outOfQuoteWeight.writerCalls(), 1);
  assert.equal(weightSub.cacheHit, true);
  assert.equal(weightSub.submittedSeed, 1);
  assert.equal(weightSub.cfg, 4.5);
  assert.match(clipText(outOfQuoteWeight), /\(long hair:1\.9\)/);
  record('R4 quoted number is not a weight', { extraGatePiece: '(Gate:1.9)' }, {
    echoReq1Id: gateEchoReq1Id,
    echoReq2Id: gateEchoSub.requestId,
    echoPositive: gateEchoPos,
    noQuoteReq2Id: gateNoQuoteSub.requestId,
    noQuotePositive: gateNoQuotePos,
    outOfQuoteWeightHit: weightSub.cacheHit
  });

  const profile = mockMain({ writer: { prompt: '1girl, long hair', negativePrompt: 'converted blur' } });
  const renderer = mockRenderer(profile, { convertedNegative: true });
  await renderer.ctx.startCreatorGeneration();
  renderer.ctx.creatorAnimaProfileId = () => 'aesthetic';
  renderer.ctx.state.creatorGenerating = false;
  await renderer.ctx.startCreatorGeneration();
  const submission = resultFor(profile);
  const aestheticPos = clipText(profile);
  assert.equal(profile.writerCalls(), 2);
  assert.match(submission.negative, /^converted blur(?:,|$)/);
  assert.equal(submission.negativeSource, 'converted');
  assert.equal(piecesOutsideQuotes(aestheticPos).includes('score_7'), false, aestheticPos);

  const manualScore = mockMain({ writer: { prompt: '1girl, long hair', negativePrompt: 'converted blur' } });
  const manualRenderer = mockRenderer(manualScore, {
    convertedNegative: true,
    options: { prompt: '카페의 소녀, (score_7:1.2), "Night, score_7,  Cafe"' }
  });
  await manualRenderer.ctx.startCreatorGeneration();
  assert.match(clipText(manualScore), /\(score_7:1\.2\)/);
  assert.match(clipText(manualScore), /"Night, score_7, {2}Cafe"/);
  manualRenderer.ctx.creatorAnimaProfileId = () => 'aesthetic';
  manualRenderer.ctx.state.creatorGenerating = false;
  await manualRenderer.ctx.startCreatorGeneration();
  const manualAfter = clipText(manualScore);
  assert.equal(manualScore.writerCalls(), 2);
  assert.match(manualAfter, /\(score_7:1\.2\)/);
  assert.match(manualAfter, /"Night, score_7, {2}Cafe"/);
  assert.equal(piecesOutsideQuotes(manualAfter).includes('score_7'), false, manualAfter);

  const manualNeg = mockMain({ writer: { prompt: '1girl, long hair', negativePrompt: 'converted blur' } });
  const manualNegRenderer = mockRenderer(manualNeg, {
    convertedNegative: false,
    options: { prompt: '카페의 소녀, score_7은 넣지 말고' }
  });
  await manualNegRenderer.ctx.startCreatorGeneration();
  manualNegRenderer.ctx.creatorAnimaProfileId = () => 'aesthetic';
  manualNegRenderer.ctx.state.creatorGenerating = false;
  await manualNegRenderer.ctx.startCreatorGeneration();
  assert.equal(resultFor(manualNeg).negative, 'stored manual');
  assert.equal(resultFor(manualNeg).negativeSource, 'user');
  assert.equal(piecesOutsideQuotes(clipText(manualNeg)).includes('score_7'), false);

  record('R4 mirrored profile change', { autoScoreRemaining: 'score_7' }, {
    writerCalls: profile.writerCalls(),
    negative: submission.negative,
    positive: aestheticPos,
    manualPreserved: manualAfter
  });
});

test('R5 IPC submission-unknown reaches the inspector and video cache stays unverified', async () => {
  const main = mockMain({ dropPromptId: count => count === 1 });
  const handlers = new Map();
  main.ctx.ipcMain = { handle: (name, callback) => handlers.set(name, callback) };
  for (const line of read('main.js').split(/\r?\n/)) {
    if (/^ipcMain\.handle\('(creator:generate|creator:invalidate)'/.test(line)) vm.runInContext(line, main.ctx);
  }
  const renderer = mockRenderer(main, { generate: options => handlers.get('creator:generate')({}, options) });
  await renderer.ctx.startCreatorGeneration();
  const stored = renderer.ctx.state.promptConversions.anima.submission;
  assert.equal(stored.status, 'submission-unknown');
  assert.ok(stored.requestId);
  assert.equal(main.posts.length, 1);
  const stage = main.ctx.creatorStageLedger.stage(stored.requestId, 'sampling');
  assert.equal(stage.status, 'unknown');
  await assert.rejects(
    main.ctx.generateCreator({ ...renderer.user, trace: { requestId: stored.requestId } }),
    error => error.stageReason === 'already-attempted'
  );
  assert.equal(main.posts.length, 1);

  const labels = [];
  const meta = {
    hidden: false,
    replaceChildren(...nodes) { labels.push(...nodes.map(node => node.terms)); }
  };
  const inspector = vm.createContext({
    state: {
      promptInspectorOpen: true,
      promptInspectorPinned: true,
      promptInspectorKind: 'anima',
      promptConversions: { anima: renderer.ctx.state.promptConversions.anima }
    },
    PROMPT_INSPECTOR_KINDS: ['anima'],
    PROMPT_INSPECTOR_LABELS: { anima: 'Anima' },
    PROMPT_VIA_TEXT: { llm: '모델 변환' },
    document: {
      querySelector: selector => selector === '#cpiMeta' ? meta : { hidden: false, textContent: '', classList: { toggle() {} }, setAttribute() {}, replaceChildren() {} },
      querySelectorAll: () => [],
      // renderCpiPromptText (origin-colored prompt text) builds a fragment of spans; only the meta rows are asserted here.
      createDocumentFragment: () => ({ children: [], append(...nodes) { this.children.push(...nodes); } }),
      createElement: () => {
        const node = { textContent: '', terms: null, append(...children) { node.terms = children.map(child => child.textContent); } };
        return node;
      }
    }
  });
  inspector.$ = selector => inspector.document.querySelector(selector);
  inspector.$$ = selector => [...inspector.document.querySelectorAll(selector)];
  vm.runInContext(read('renderer.js').match(/^const CPI_ORIGIN_LABELS = .*$\r?\n^const CPI_LINT_LABELS = .*$/m)[0], inspector);
  install(inspector, 'renderer.js', ['renderCpiPromptText', 'creatorTagLintLines', 'renderPromptInspector']);
  inspector.renderPromptInspector();
  assert.ok(labels.some(row => row && row[0] === '접수 상태' && row[1] === 'submission-unknown'));
  record('R5 IPC inspector', { inspector: null }, { status: stored.status, requestId: stored.requestId, rendered: true, posts: 1 });

  const video = mockMain({ cacheHit: true });
  let fileReads = 0;
  video.ctx.fs.readFileSync = () => { fileReads += 1; throw new Error('No cache metadata'); };
  const output = await video.ctx.generateCreator({
    kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true,
    size: '608x352', duration: 5, seed: 0, trace: { requestId: 'r5-video-hit' }
  });
  assert.equal(video.posts.length, 1);
  assert.equal(fileReads, 0);
  assert.equal(output.submission.conditioning.source, 'conditioning-cache');
  assert.equal(output.submission.conditioning.textStatus, '미확인');
  assert.equal(output.submission.conditioning.audioStatus, '미확인');
  assert.equal(output.submission.conditioning.metadata, null);
  assert.equal(output.submission.conditioning.positive, '');
  assert.equal(output.submission.submittedSeed, 0);
  record('R5 video cache hit', { textStatus: 'read' }, output.submission.conditioning);

  for (const abortProgress of [1, 2]) {
    const trial = mockMain({ abortProgress });
    const canceled = await trial.ctx.generateCreator({
      kind: 'video', mode: 'text', prompt: 'a cat runs', enableAudio: true,
      size: '608x352', duration: 5, seed: 0, trace: { requestId: 'r5-abort-' + abortProgress }
    });
    const stages = trial.ctx.creatorStageLedger.stagesFor('r5-abort-' + abortProgress)
      .map(item => ({ key: item.submitKey, status: item.status }));
    const expectedStages = abortProgress === 1
      ? [{ key: 'conditioning', status: 'canceled-unsent' }]
      : [{ key: 'conditioning', status: 'sent' }, { key: 'sampling', status: 'canceled-unsent' }];
    const beforeStages = abortProgress === 1
      ? [{ key: 'conditioning', status: 'unknown' }]
      : [{ key: 'conditioning', status: 'sent' }, { key: 'sampling', status: 'unknown' }];
    assert.equal(canceled.canceled, true);
    assert.equal(trial.posts.length, abortProgress === 1 ? 0 : 1);
    assert.deepEqual(stages, expectedStages);
    record('R5 abort before POST ' + abortProgress, { posts: abortProgress === 1 ? 0 : 1, stages: beforeStages }, { posts: trial.posts.length, stages });
  }
});

test('R6 manifest rejection, previous recovery, and search status', async () => {
  const live = process.env.GS_PILOT_DIR || path.join(__dirname, 'fixtures', 'noob-wiki-active');
  const manifest = JSON.parse(fs.readFileSync(path.join(live, 'manifest.json'), 'utf8'));
  const names = ['manifest.json', 'danbooru_character.pilot.csv', 'danbooru_artist.pilot.csv'];
  function copyPilot(dir) {
    fs.mkdirSync(dir, { recursive: true });
    for (const name of names) fs.copyFileSync(path.join(live, name), path.join(dir, name));
  }
  function app() {
    const bundle = fs.mkdtempSync(path.join(os.tmpdir(), 'gs108-r-cat-'));
    const active = path.join(bundle, 'prompt-v2', 'noob-wiki', 'active');
    copyPilot(active);
    const main = mockMain();
    Object.assign(main.ctx, { fs, path, crypto, bundleDir: bundle, pilotCatalogCache: null });
    install(main.ctx, 'main.js', ['getPilotCatalog']);
    return { main, active, bundle };
  }
  const badCount = app();
  const countManifest = JSON.parse(JSON.stringify(manifest));
  countManifest.rowCounts['danbooru_artist.csv'] = 999;
  assert.equal(profiles.activateDataset(badCount.active, badCount.active, countManifest).ok, false);
  assert.equal(badCount.main.ctx.getPilotCatalog().artists.length, 4);
  const badCategory = app();
  const categoryManifest = JSON.parse(JSON.stringify(manifest));
  categoryManifest.categories.artist = 4;
  assert.equal(profiles.activateDataset(badCategory.active, badCategory.active, categoryManifest).ok, false);
  const badRevision = app();
  const revisionManifest = JSON.parse(JSON.stringify(manifest));
  revisionManifest.sourceRevision = 'not-the-pinned-revision';
  assert.equal(profiles.activateDataset(badRevision.active, badRevision.active, revisionManifest).ok, false);
  assert.equal(badRevision.main.ctx.getPilotCatalog().artists.length, 4);

  const reader = app();
  const broken = JSON.parse(JSON.stringify(manifest));
  broken.rowCounts['danbooru_artist.csv'] = 999;
  fs.writeFileSync(path.join(reader.active, 'manifest.json'), JSON.stringify(broken));
  reader.main.ctx.pilotCatalogCache = null;
  assert.equal(reader.main.ctx.getPilotCatalog().artists.length, 0);

  const rollback = app();
  const staging = path.join(rollback.bundle, 'staging');
  copyPilot(staging);
  const artistPath = path.join(staging, 'danbooru_artist.pilot.csv');
  fs.writeFileSync(artistPath, fs.readFileSync(artistPath, 'utf8').replace('wlop,wlop,364,', 'wlop,wlop,365,'));
  const nextManifest = JSON.parse(JSON.stringify(manifest));
  nextManifest.localSha256 = crypto.createHash('sha256').update(Buffer.concat([
    fs.readFileSync(path.join(staging, 'danbooru_character.pilot.csv')),
    fs.readFileSync(artistPath)
  ])).digest('hex');
  const origRename = fs.renameSync;
  const renameCalls = [];
  let activationResult;
  try {
    fs.renameSync = (from, to) => {
      renameCalls.push([path.basename(from), path.basename(to)]);
      if (renameCalls.length === 2 || renameCalls.length === 3) {
        const err = new Error('mock EBUSY on rename ' + renameCalls.length);
        err.code = 'EBUSY';
        throw err;
      }
      return origRename(from, to);
    };
    activationResult = profiles.activateDataset(rollback.active, staging, nextManifest);
  } finally {
    fs.renameSync = origRename;
  }
  assert.equal(activationResult.ok, false);
  assert.equal(activationResult.code, 'replace-failed');
  assert.equal(renameCalls.length, 3);
  rollback.main.ctx.pilotCatalogCache = null;
  const recovered = rollback.main.ctx.getPilotCatalog();
  assert.equal(fs.existsSync(rollback.active), false);
  assert.equal(fs.existsSync(rollback.active + '-previous'), true);
  assert.equal(recovered.artists.length, 4);
  assert.equal(recovered.characters.size, 3);
  record('R6 previous catalog', { activeMissingReader: 0 }, {
    activationCode: activationResult.code,
    renameCalls,
    artists: recovered.artists.length,
    characters: recovered.characters.size
  });
  for (const item of [badCount, badCategory, badRevision, reader, rollback]) fs.rmSync(item.bundle, { recursive: true, force: true });

  const pilotRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gs108-r-search-'));
  const searchDir = path.join(pilotRoot, 'prompt-v2', 'noob-wiki', 'active');
  copyPilot(searchDir);
  function mockSearch(reply) {
    const fetches = [];
    const ctx = vm.createContext({
      fetch: async url => {
        fetches.push(String(url));
        return {
          ok: (reply.status || 200) < 400,
          status: reply.status || 200,
          headers: { get: name => String(name).toLowerCase() === 'content-type' ? 'application/json' : '' },
          json: async () => reply.body
        };
      },
      fs, path, crypto, Buffer, AbortController, setTimeout, clearTimeout,
      bundleDir: pilotRoot, pilotCatalogCache: null, PromptSearch: search, CharacterProfiles: profiles,
      danbooruBlocked: () => false, noteDanbooruResponse() {}, DANBOORU_HOST: 'danbooru.donmai.us'
    });
    install(ctx, 'main.js', ['danbooruV2Item', 'pilotArtistItems', 'getPilotCatalog', 'searchDanbooruTagsV2']);
    return { ctx, fetches };
  }
  const local = mockSearch({ status: 403, body: [] });
  const at = await local.ctx.searchDanbooruTagsV2({ version: 2, requestId: 'at-wlop', kind: 'artist', query: '@wlop', mode: 'on-miss' });
  assert.equal(at.status, 'ok');
  assert.equal(at.items[0].canonicalTag, 'wlop');
  assert.equal(local.fetches.length, 0);
  const malformed = await mockSearch({ status: 200, body: [null, 3] }).ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'malformed', kind: 'general', query: 'scenery_extra', mode: 'on-miss'
  });
  assert.equal(malformed.status, 'structure');
  const empty = await mockSearch({ status: 200, body: [] }).ctx.searchDanbooruTagsV2({
    version: 2, requestId: 'empty-array', kind: 'general', query: 'scenery_extra', mode: 'on-miss'
  });
  assert.equal(empty.status, 'empty');

  const notices = [];
  const field = { value: '없는이름xyz' };
  const widget = vm.createContext({
    PromptExtractor: extractor,
    document: { activeElement: field, getElementById: () => null },
    state: { creatorTab: 'anima' },
    creatorArtistSeq: 1, creatorStyleSeq: 1, creatorTagSeq: 1,
    creatorArtistInflight: false, creatorStyleInflight: false, creatorTagInflight: false,
    creatorArtistPicks: { anima: [] }, creatorStylePicks: { anima: [] }, creatorTagPicks: { anima: [] },
    showToast: message => notices.push(message),
    window: {
      PromptExtractor: extractor,
      gemma: {
        searchDanbooruTagsV2: async request => ({
          status: 'structure',
          requestId: request.requestId,
          kind: request.kind,
          query: request.query,
          items: [],
          providers: []
        })
      }
    }
  });
  install(widget, 'renderer.js', ['creatorSearchV2', 'runCreatorArtistSearch', 'runCreatorStyleSearch', 'runCreatorTagSearch']);
  widget.showCreatorTagSuggest = () => notices.push('shown');
  widget.closeCreatorTagSuggest = () => notices.push('closed');
  await widget.runCreatorTagSearch(field, 1);
  assert.equal(notices.includes('검색 응답 형식 오류'), true);
  assert.equal(notices.includes('closed'), false);
  assert.equal(notices.includes('shown'), false);
  record('R6 search status', { malformed: 'empty', atWlopFetches: 1 }, { malformed: malformed.status, atWlopFetches: 0, notice: '검색 응답 형식 오류' });
  fs.rmSync(pilotRoot, { recursive: true, force: true });
});

after(() => {
  if (preservedHash) {
    const current = crypto.createHash('sha256').update(fs.readFileSync(preservedGraph)).digest('hex');
    assert.equal(current, preservedHash);
  }
  const targetDir = process.env.GS_UPDATE_EVIDENCE === '1' ? evidenceDir : os.tmpdir();
  const out = path.join(targetDir, 'gs108-r-observations.json');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ node: process.version, preservedGraphHash: preservedHash, observations }, null, 2));
});
