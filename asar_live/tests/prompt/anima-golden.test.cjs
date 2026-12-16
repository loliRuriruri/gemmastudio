'use strict';

// Golden record of what expandCreatorPrompt sends to the writer LLM and what it returns, for a fixed
// set of requests and fixed writer replies. Recorded before the Anima prompt code moved out of
// main.js (stage 0 of the Imagination Studio port); any later change to it must be deliberate:
//   GS_UPDATE_ANIMA_GOLDEN=1 node --test tests/prompt/anima-golden.test.cjs
// rewrites the record. Nothing here touches the network or real character data. The cases are in
// fixtures/anima-golden/cases.cjs; anima-core-golden.test.cjs runs them through the module alone.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const GOLDEN = path.join(__dirname, 'fixtures', 'anima-golden', 'golden.json');
const read = file => fs.readFileSync(path.join(SRC, file), 'utf8');

const contract = require(path.join(SRC, 'prompt-contract.js'));
const extractorContext = { module: { exports: {} } };
vm.runInNewContext(read('prompt-extractor.js'), extractorContext);
const PromptExtractor = extractorContext.module.exports;

// The main.js functions the conversion runs through. Names that main.js no longer defines are skipped,
// so the list can stay the same while code moves into modules.
const MAIN_FUNCTIONS = [
  'creatorPromptFallback', 'animaSafetyTag', 'recommendedNegative', 'finishAnimaScene', 'animaLooksForCompiler',
  'peelAnimaPerson', 'tidyRsText', 'creatorConversionRoute', 'rememberConversion', 'finishRsLayoutV2',
  'referenceZonesForPrompt', 'planAutomaticRsSubjects', 'mergeAliasCharacterMentions', 'alignRsLooks',
  'applyExplicitSubjectConstraints', 'rsLookMentioned', 'assignCreatorRsLooks', 'creatorKoreanTagHints',
  'animaTagLookup', 'expandCreatorPrompt'
];

function mainFunction(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  if (!match) return '';
  const code = source.slice(match.index);
  const end = /^\}/m.exec(code);
  return code.slice(0, end.index + 1);
}

const { lookupTag, koreanDb, CASES } = require('./fixtures/anima-golden/cases.cjs');

function runCase(source, testCase) {
  const bodies = [];
  // main.js draws detail expansion with a random nonce per conversion; the record uses a fixed one.
  const fixedCrypto = Object.assign(Object.create(crypto), { randomBytes: size => Buffer.alloc(size, 7) });
  const ctx = vm.createContext({
    crypto: fixedCrypto, path, Buffer, AbortController, setTimeout, clearTimeout, JSON, Math, Date, Set, Map, Array, Object, String, Number, RegExp, Promise,
    settings: { creatorFcdbAppearance: false },
    PromptContract: contract, PromptExtractor,
    PromptParts: require(path.join(SRC, 'prompt-parts.js')),
    AnimaCompiler: require(path.join(SRC, 'anima-compiler.js')),
    CharacterProfiles: require(path.join(SRC, 'character-profiles.js')),
    AnimaCameraAngle: require(path.join(SRC, 'anima-camera-angle.js')),
    AnimaPromptCore: fs.existsSync(path.join(SRC, 'anima-prompt-core.js')) ? require(path.join(SRC, 'anima-prompt-core.js')) : undefined,
    CharacterAppearanceCore: fs.existsSync(path.join(SRC, 'character-appearance-core.js')) ? require(path.join(SRC, 'character-appearance-core.js')) : undefined,
    MossLayoutDraft: require(path.join(SRC, 'moss-layout.js')),
    PROMPT_PROFILES: {}, SERVER_HOST: 'golden', SERVER_PORT: 0,
    creatorConversionCache: new contract.ConversionCache(),
    checkServer: async () => true,
    containsSexualMinorRequest: () => false,
    gs20ActiveModel: async () => 'golden-writer',
    creatorPromptDataRevision: () => 'golden-revision',
    getCharacterAppearanceIndex: () => null,
    inspectCreatorImageMeta: async () => ({ sha256: '', size: 0 }),
    findCharacterAppearance: async () => (testCase.looks || []).map(item => JSON.parse(JSON.stringify(item))),
    booruTagDb: {
      koreanHints: (text, options) => koreanDb().koreanHints(text, options),
      ensureLoaded: () => ({ entries: [1] }),
      lookupTag
    },
    fetch: async (_url, options) => {
      const body = JSON.parse(options.body);
      bodies.push(body);
      const content = testCase.raw != null
        ? testCase.raw
        : JSON.stringify(typeof testCase.reply === 'function' ? testCase.reply(body) : testCase.reply);
      return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content } }] }) };
    }
  });
  vm.runInContext(MAIN_FUNCTIONS.map(name => mainFunction(source, name)).filter(Boolean).join('\n'), ctx);
  return ctx.expandCreatorPrompt({ fallback: testCase.payload.request, ...testCase.payload }).then(result => {
    const out = JSON.parse(JSON.stringify(result));
    if (out.conversion) delete out.conversion.at;
    return { requests: bodies, result: out };
  });
}

async function recordAll() {
  const source = read('main.js');
  const record = {};
  for (const testCase of CASES) record[testCase.id] = await runCase(source, testCase);
  return record;
}

const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

test('expandCreatorPrompt sends the same writer requests and returns the same results as the golden record', async () => {
  const record = await recordAll();
  if (process.env.GS_UPDATE_ANIMA_GOLDEN === '1') {
    fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
    fs.writeFileSync(GOLDEN, JSON.stringify(record, null, 1) + '\n');
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  assert.deepEqual(Object.keys(record), Object.keys(golden), 'same cases');
  for (const id of Object.keys(golden)) {
    assert.deepEqual(record[id].requests, golden[id].requests, `${id}: writer request changed`);
    assert.deepEqual(record[id].result, golden[id].result, `${id}: result changed`);
  }
});

test('the golden record covers the Anima paths it is meant to protect', () => {
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  const via = id => golden[id].result.conversion.via;
  for (const id of ['anima-base-plain', 'anima-character', 'anima-snapref-v3-mix-two', 'anima-rs-scene', 'anima-rs-layout-v1', 'anima-rs-people-v2', 'real', 'ming-json']) {
    assert.equal(via(id), 'llm', `${id} reached the writer and was accepted`);
  }
  assert.equal(via('anima-bad-json'), 'text');
  assert.equal(via('anima-empty'), 'fallback');
  assert.match(golden['anima-character'].requests[0].messages.at(-1).content, /Character appearance from Danbooru/);
  assert.match(golden['anima-character'].requests[0].messages.at(-1).content, /Danbooru tags for Korean words/);
  assert.ok(golden['anima-weights-quotes'].result.tagLint, 'tag linter ran');
  const distinct = new Set(Object.values(golden).map(item => hash(item.requests.map(r => r.messages[0].content))));
  assert.ok(distinct.size >= 30, `system prompts differ across cases (${distinct.size})`);
});
