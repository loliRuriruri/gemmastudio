'use strict';

// The Anima golden record (anima-golden.test.cjs) reproduced by anima-prompt-core.js alone, in plain Node:
// no main.js, no Electron. Needs only the engine modules and this folder's fixtures, so the Imagination
// Studio copy of the engine runs it as is.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const GOLDEN = path.join(__dirname, 'fixtures', 'anima-golden', 'golden.json');
const { lookupTag, koreanDb, CASES } = require('./fixtures/anima-golden/cases.cjs');

// Stage 0 of the Imagination Studio port: the same conversion run by anima-prompt-core.js alone, in plain
// Node, with the host's work (character lookup, writer call) done by the caller.
test('anima-prompt-core prepare/finish reproduce the golden record without main.js or Electron', () => {
  const core = require(path.join(SRC, 'anima-prompt-core.js'));
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  const single = CASES.filter(item => item.payload.kind === 'anima' && !item.payload.rsLayout && !item.payload.rsScene
    && item.raw == null && String(item.payload.request || '').trim());
  assert.ok(single.length >= 25, `enough single-prompt Anima cases (${single.length})`);
  for (const testCase of single) {
    const p = testCase.payload;
    const input = {
      request: p.request, context: p.context, profile: p.animaProfile, safety: p.safety, fidelity: p.fidelity, mode: p.mode,
      appearance: p.appearance, looks: (testCase.looks || []).map(item => JSON.parse(JSON.stringify(item))),
      koreanHints: (text, options) => koreanDb().koreanHints(text, options),
      snapRefMode: p.snapRefMode, snapRefRolePolicy: p.snapRefRolePolicy, snapRefRoles: p.snapRefRoles,
      snapRefTwoCharacters: p.snapRefTwoCharacters, snapRefCount: p.snapRefCount,
      mirroredAutoScores: p.mirroredAutoScores, tagLookup: lookupTag,
      nonce: Buffer.alloc(8, 7).toString('hex')  // the nonce anima-golden.test.cjs gives main.js
    };
    const step = core.prepare(input);
    const expected = golden[testCase.id].requests[0];
    const { model: _model, messages, ...options } = expected;
    assert.deepEqual(step.messages, messages, `${testCase.id}: writer messages`);
    assert.deepEqual(step.options, options, `${testCase.id}: writer options`);

    const out = core.finish({ ...input, content: JSON.stringify(testCase.reply), finishReason: 'stop' });
    const want = golden[testCase.id].result;
    assert.equal(out.ok, true, testCase.id);
    assert.equal(out.prompt, want.prompt, `${testCase.id}: prompt`);
    assert.equal(out.negativePrompt, want.negativePrompt, `${testCase.id}: negative`);
    assert.deepEqual(out.autoScores, want.autoScores || [], `${testCase.id}: autoScores`);
    assert.deepEqual(out.tagLint, want.tagLint || null, `${testCase.id}: tagLint`);
    assert.deepEqual(out.promptSegments, want.promptSegments || null, `${testCase.id}: segments`);
    assert.equal(out.policyRevision, want.conversion.policyRevision || out.policyRevision);
  }
  const bad = core.finish({ request: '카페에 앉은 소녀', content: 'not json at all' });
  assert.equal(bad.ok, false);
});
