'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));
const PromptContract = require(path.join(SRC, 'prompt-contract.js'));
const PromptParts = require(path.join(SRC, 'prompt-parts.js'));
const AnimaCompiler = require(path.join(SRC, 'anima-compiler.js'));

const mainSrc = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');

function sliceFunction(source, name) {
  const sig = `function ${name}(`;
  const asyncSig = `async function ${name}(`;
  let start = source.indexOf(asyncSig);
  if (start < 0) start = source.indexOf(sig);
  if (start < 0) throw new Error(`Function ${name} not found in main.js`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (!inDouble && !inTemplate && ch === '\'') { inSingle = !inSingle; continue; }
    if (!inSingle && !inTemplate && ch === '"') { inDouble = !inDouble; continue; }
    if (!inSingle && !inDouble && ch === '`') { inTemplate = !inTemplate; continue; }
    if (inSingle || inDouble || inTemplate) continue;
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

const GENTILDONNA_LOOK = {
  subjectId: 's1',
  tag: 'gentildonna_(umamusume)',
  name: 'Gentildonna (Umamusume)',
  copyright: 'umamusume',
  traits: ['horse_ears', 'brown_hair', 'red_eyes', 'braid', 'horse_tail', 'hair_ornament']
};

test('Gentildonna Tag-First Hybrid deduplicates character/traits, places identity before scene, and preserves Base/Turbo policy', () => {
  const ctx = vm.createContext({ PromptExtractor, AnimaPromptCore: require(path.join(SRC, 'anima-prompt-core.js')) });
  vm.runInContext(sliceFunction(mainSrc, 'animaLooksForCompiler'), ctx);
  const appearance = ctx.animaLooksForCompiler([GENTILDONNA_LOOK]);

  // Verify copyright + implied Danbooru parent tags
  const traitTags = appearance[0].traits.map(t => t.canonicalTag);
  assert.equal(traitTags[0], 'gentildonna_(umamusume)');
  assert.equal(traitTags[1], 'umamusume');
  assert.equal(traitTags.includes('horse_girl'), true);
  assert.equal(traitTags.includes('animal_ears'), true);
  assert.equal(traitTags.includes('tail'), true);

  const sourceText = '우마무스메 젠틸돈나가 바닷가에 누워서 수영복을 입고 일광욕을 하는 장면';

  // Strict on Turbo: crisp canonical Booru tags only, no duplicate character tag, no prose
  const strictTurbo = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    appearance,
    sourceText,
    llmText: '1girl, gentildonna_(umamusume), swimsuit, beach, lying on sand, sunbathing, ocean'
  });
  assert.equal((strictTurbo.text.match(/gentildonna/gi) || []).length, 1);
  assert.equal(strictTurbo.text.includes('gentildonna \\(umamusume\\)'), true);
  assert.equal(strictTurbo.text.includes('gentildonna_(umamusume)'), false);
  assert.match(strictTurbo.text, /^safe, 1girl, solo, gentildonna \\\(umamusume\\\), umamusume,/);
  assert.ok(strictTurbo.text.indexOf('hair ornament') < strictTurbo.text.indexOf('swimsuit'));
  assert.equal(strictTurbo.text.includes('horse girl'), true);
  assert.equal(strictTurbo.text.includes('animal ears'), true);
  assert.equal(strictTurbo.text.includes('tail'), true);

  // Creative on Turbo with messy LLM blur/grading + duplicate trait debris + trailing hybrid sentence
  const creativeTurbo = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    appearance,
    sourceText,
    llmText: [
      '1girl, gentildonna_(umamusume), swimsuit, beach, lying on back, beach towel, sunbathing, ocean, blue sky, relaxed, smile',
      'horse ears and tail visible',
      'warm golden color grading, shallow depth of field, lens flare from the sun',
      'Gentildonna is relaxing on a beach towel by the sea, soaking in warm sunlight under a bright blue sky.'
    ].join(', ')
  });
  assert.equal((creativeTurbo.text.match(/gentildonna/gi) || []).length, 2, 'Character appears once in front tag and once naturally in trailing prose');
  assert.equal(creativeTurbo.text.includes('gentildonna_(umamusume)'), false);
  assert.equal(/warm golden color grading|shallow depth of field|lens flare/i.test(creativeTurbo.text), false);
  assert.equal(/horse ears and tail visible/i.test(creativeTurbo.text), false);
  assert.match(creativeTurbo.text, /^safe, 1girl, solo, gentildonna \\\(umamusume\\\), umamusume, /);
  assert.ok(creativeTurbo.text.indexOf('horse tail') < creativeTurbo.text.indexOf('swimsuit'));
  assert.ok(creativeTurbo.text.indexOf('blue sky') < creativeTurbo.text.indexOf('Gentildonna is relaxing on a beach towel'));
  assert.equal(creativeTurbo.text.includes('smile. Gentildonna is relaxing'), true);

  // Creative on Base v1.0 preserves Base quality prefix at the head before count & appearance
  const creativeBase = AnimaCompiler.assembleConvertedAnima({
    profile: 'base',
    safety: 'safe',
    appearance,
    sourceText,
    llmText: 'masterpiece, best quality, score_7, 1girl, swimsuit, beach, sunbathing. Gentildonna lounges calmly by the bright ocean.'
  });
  assert.match(creativeBase.text, /^(?:safe, masterpiece, best quality, score_7|masterpiece, best quality, score_7, safe), 1girl, solo, gentildonna \\\(umamusume\\\), umamusume,/);
  assert.equal(creativeBase.text.includes('sunbathing. Gentildonna lounges calmly'), true);
});

test('Explicit user photography terms are preserved while unrequested blur/grading is stripped', () => {
  const ctx = vm.createContext({ PromptExtractor, AnimaPromptCore: require(path.join(SRC, 'anima-prompt-core.js')) });
  vm.runInContext(sliceFunction(mainSrc, 'animaLooksForCompiler'), ctx);
  const appearance = ctx.animaLooksForCompiler([GENTILDONNA_LOOK]);

  const explicitPhoto = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    appearance,
    sourceText: '해변의 젠틸돈나, shallow depth of field, lens flare 포함',
    llmText: '1girl, beach, sunlight, shallow depth of field, lens flare'
  });
  assert.equal(explicitPhoto.text.includes('shallow depth of field'), true);
  assert.equal(explicitPhoto.text.includes('lens flare'), true);
});

test('Count guard strips solo and never injects solo on multi-character or SnapRef Duo scenes', () => {
  const ctx = vm.createContext({ PromptExtractor, AnimaPromptCore: require(path.join(SRC, 'anima-prompt-core.js')) });
  vm.runInContext(sliceFunction(mainSrc, 'animaLooksForCompiler'), ctx);
  const appearance = ctx.animaLooksForCompiler([GENTILDONNA_LOOK]);

  const duoSnap = AnimaCompiler.assembleConvertedAnima({
    profile: 'base',
    safety: 'safe',
    appearance,
    snapRefTwoCharacters: true,
    sourceText: '함께 해변에 있는 두 사람',
    llmText: '2girls, solo, beach, smiling'
  });
  assert.equal(/\bsolo\b/i.test(duoSnap.text), false);
  assert.match(duoSnap.text, /2girls, gentildonna \\\(umamusume\\\)/);

  const mixedPair = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo',
    safety: 'safe',
    appearance,
    sourceText: '남자와 여자가 해변을 걷는다',
    llmText: '1girl, 1boy, solo, beach, walking'
  });
  assert.equal(/\bsolo\b/i.test(mixedPair.text), false);
  assert.equal(mixedPair.text.includes('1girl, 1boy'), true);
});

test('PromptExtractor Anima fidelity instructions differentiate strict/balanced/creative and Base vs Turbo', () => {
  assert.equal(PromptExtractor.PROMPT_POLICY_REVISION, 'gs108-official-presets-v3.3-20261214');
  assert.equal(Boolean(PromptExtractor.ANIMA_PROMPT_POLICY_REVISION), true);
  assert.notEqual(PromptExtractor.ANIMA_PROMPT_POLICY_REVISION, PromptExtractor.PROMPT_POLICY_REVISION);

  const strictInstr = PromptExtractor.animaFidelityInstruction('strict', 'base');
  const balBase = PromptExtractor.animaFidelityInstruction('balanced', 'base');
  const balTurbo = PromptExtractor.animaFidelityInstruction('balanced', 'turbo');
  const creBase = PromptExtractor.animaFidelityInstruction('creative', 'base');
  const creTurbo = PromptExtractor.animaFidelityInstruction('creative', 'turbo_b');

  assert.match(strictInstr, /STRICT \(ANIMA\)/);
  assert.match(strictInstr, /NO prose sentences/);
  assert.match(balBase, /BALANCED \(ANIMA\)/);
  assert.doesNotMatch(balBase, /Keep the Turbo prompt compact/);
  assert.match(balTurbo, /Keep the Turbo prompt compact/);
  assert.match(creBase, /1 to 2 concise vivid English sentences/);
  assert.match(creTurbo, /CREATIVE \(ANIMA TURBO COMPACT TAGS\)/);
  assert.match(creTurbo, /NO long English prose sentences/);
  assert.match(creTurbo, /shallow depth of field, lens flare/);

  // Cache key isolates Anima v2 policy cleanly from older revisions
  const oldKey = PromptContract.makeConversionKey({
    sourceText: '젠틸돈나 해변',
    target: 'anima',
    modelProfile: 'turbo',
    promptPolicyRevision: PromptExtractor.PROMPT_POLICY_REVISION
  });
  const newKey = PromptContract.makeConversionKey({
    sourceText: '젠틸돈나 해변',
    target: 'anima',
    modelProfile: 'turbo',
    promptPolicyRevision: PromptExtractor.ANIMA_PROMPT_POLICY_REVISION
  });
  assert.notEqual(oldKey, newKey);

  // appearanceRule preserves non-Anima string verbatim while specializing Anima
  assert.equal(PromptExtractor.appearanceRule('moss').includes('Anima 변환에서는'), false);
  assert.equal(PromptExtractor.appearanceRule('anima').includes('Anima 변환에서는'), true);
});

test('High-safety ratings map nsfw->nsfw and do not force sexual content onto ordinary scenes', () => {
  assert.equal(PromptExtractor.safetyLevels.nsfw.animaTag, 'nsfw');
  for (const level of ['nsfw', 'explicit']) {
    assert.match(PromptExtractor.safetyLevels[level].guidance, /add no nudity or sexual content the request does not ask for/i);
    assert.match(PromptExtractor.safetyLevels[level].guidance, /Never sexualize a character who is or looks like a minor/i);
  }

  const compiled = AnimaCompiler.assembleConvertedAnima({
    profile: 'turbo_b',
    safety: PromptExtractor.safetyLevels.nsfw.animaTag,
    appearance: [{ subjectId: 's1', traits: [{ canonicalTag: 'gentildonna_(umamusume)', category: 4 }] }],
    sourceText: '해변의 젠틸돈나',
    llmText: 'questionable, nsfw, 1girl, swimsuit, beach'
  });
  assert.match(compiled.text, /^nsfw, 1girl, solo, gentildonna \\\(umamusume\\\), swimsuit, beach$/);
  assert.equal(AnimaCompiler.compileAnimaParts([], { profile: 'turbo', safety: 'nsfw' }).text, 'nsfw');

  const htmlSrc = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  assert.match(htmlSrc, /<option value="nsfw">/);

  const safetyCtx = vm.createContext({ PromptExtractor, AnimaPromptCore: require(path.join(SRC, 'anima-prompt-core.js')) });
  vm.runInContext(sliceFunction(mainSrc, 'applyAnimaSafetyTag'), safetyCtx);
  assert.equal(safetyCtx.applyAnimaSafetyTag('nsfw, 1girl, onsen', 'nsfw'), 'nsfw, 1girl, onsen');
  // The Anima writer schema lives in anima-prompt-core.js since stage 0 of the Imagination Studio port.
  assert.match(fs.readFileSync(path.join(SRC, 'anima-prompt-core.js'), 'utf8'), /안전 태그\(safe\/sensitive\/nsfw\/explicit/);
});

test('resolveBindableCreatorPort avoids Windows blocked port 8313 and renderer initialize syncs safety/fidelity UI', async () => {
  const net = require('node:net');
  const ctx = vm.createContext({ net, SERVER_HOST: '127.0.0.1' });
  vm.runInContext([
    sliceFunction(mainSrc, 'probeLocalTcpPort'),
    sliceFunction(mainSrc, 'resolveBindableCreatorPort')
  ].join('\n\n'), ctx);

  // Even when preferred port 8313 is occupied or Windows-excluded, fallback resolves a usable port
  const blocker = net.createServer();
  let blockedPort = 18313;
  await new Promise(resolve => {
    blocker.once('error', () => { blockedPort = 8313; resolve(); });
    blocker.listen({ host: '127.0.0.1', port: 18313, exclusive: true }, resolve);
  });
  const resolved = await ctx.resolveBindableCreatorPort(8313);
  if (blocker.listening) await new Promise(resolve => blocker.close(resolve));
  assert.equal(Number.isInteger(resolved) && resolved > 0, true);
  assert.notEqual(resolved, blockedPort);

  const rendererSrc = fs.readFileSync(path.join(SRC, 'renderer.js'), 'utf8');
  const initFn = sliceFunction(rendererSrc, 'initialize');
  assert.match(initFn, /creatorPromptTranslateToggle/);
  assert.match(initFn, /creatorSafetyLevelSelect/);
  assert.match(initFn, /creatorFidelityLevelSelect/);
  assert.match(initFn, /syncPromptConversionStatus/);
});
