'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../src/prompt-contract');

test('GS-01 accepts one object, one fence, and braces inside strings', () => {
  const plain = contract.parseModelEnvelope('{"prompt":"ganyu (genshin impact)","negativePrompt":"blurry"}');
  assert.equal(plain.ok, true);
  assert.equal(plain.value.prompt, 'ganyu (genshin impact)');
  const fenced = contract.parseModelEnvelope('```json\n{"prompt":"a {b} \\"c\\"","audioPrompt":""}\n```');
  assert.equal(fenced.ok, true);
  assert.equal(fenced.source, 'fence');
  assert.equal(fenced.value.prompt, 'a {b} "c"');
  const think = contract.parseModelEnvelope('<think>skip {"no":1}</think>\n{"prompt":"kept"}');
  assert.equal(think.ok, true);
  assert.equal(think.value.prompt, 'kept');
  const inside = contract.parseModelEnvelope('{"prompt":"keep <think>this</think>"}');
  assert.equal(inside.ok, true);
  assert.equal(inside.value.prompt, 'keep <think>this</think>');
});

test('GS-01 rejects an empty fence, a truncated object, and two objects', () => {
  assert.equal(contract.parseModelEnvelope('```json\n```').code, 'empty-fence');
  assert.equal(contract.parseModelEnvelope('```json\n{"prompt":"hi"').code, 'truncated');
  assert.equal(contract.parseModelEnvelope('{"prompt":"one"} {"prompt":"two"}').code, 'ambiguous');
  assert.equal(contract.parseModelEnvelope('["prompt"]').code, 'not-object');
  assert.equal(contract.parseModelEnvelope('not json').code, 'not-json');
});

test('GS-02 does not coerce empty or non-string prompts into success', () => {
  const empty = contract.validateModelPayload('anima', {});
  assert.equal(empty.contractValidated, false);
  assert.equal(empty.code, 'missing-field');
  for (const prompt of [1, ['tag'], { tag: 'x' }, '   ']) {
    const result = contract.validateModelPayload('anima', { prompt });
    assert.equal(result.ok, false);
    assert.equal(result.payload, null);
  }
  const decision = contract.queueDecision({
    requiresConversion: true,
    via: 'invalid',
    contractValidated: false
  });
  assert.equal(decision.submit, false);
  assert.equal(decision.mode, 'blocked');
});

test('GS-03 keeps video audio optional and keeps a MOSS layout string', () => {
  const missingAudio = contract.validateModelPayload('video', { prompt: 'a walk' });
  assert.equal(missingAudio.ok, true);
  assert.equal(missingAudio.payload.audioPrompt, undefined);
  const emptyAudio = contract.validateModelPayload('video', { prompt: 'a walk', audioPrompt: '' });
  assert.equal(emptyAudio.ok, true);
  assert.equal(emptyAudio.payload.audioPrompt, '');
  const badAudio = contract.validateModelPayload('video', { prompt: 'a walk', audioPrompt: 3 });
  assert.equal(badAudio.code, 'not-string');
  const layout = '{"summary":{"title":"poster"},"items":[{"type":"text","text":"MIKU","bbox":[1,2,3,4]}]}';
  const moss = contract.validateModelPayload('moss', { prompt: `caption then ${layout}` });
  assert.equal(moss.ok, true);
  assert.equal(moss.payload.prompt.includes('"bbox"'), true);
  const rootLayout = contract.validateModelPayload('moss', { summary: {}, items: [] });
  assert.equal(rootLayout.ok, false);
});

test('finish_reason length is not a success even when braces look closed', () => {
  const result = contract.interpretWriterContent('{"prompt":"closed"}', { route: 'real', finishReason: 'length' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'length');
  assert.equal(result.contractValidated, false);
});

test('GS-04 blocks offline, error, and IPC-style failure, and allows an explicit bypass', () => {
  for (const via of ['offline', 'error', 'text', 'invalid', 'rs-count']) {
    const decision = contract.queueDecision({ requiresConversion: true, via, contractValidated: false });
    assert.equal(decision.submit, false, via);
  }
  const bypass = contract.queueDecision({
    requiresConversion: true,
    via: 'offline',
    contractValidated: false,
    bypass: 'continue-without-translation'
  });
  assert.equal(bypass.submit, true);
  assert.equal(bypass.mode, 'manual-bypass');
  const passthrough = contract.queueDecision({ requiresConversion: false, via: 'manual' });
  assert.equal(passthrough.mode, 'passthrough');
});

test('GS-05 one request id is submitted at most once and a stale form does not submit', () => {
  const ledger = new contract.RequestLedger();
  const request = { requestId: 'r1', formRevision: 2, currentFormRevision: 2, canceled: false };
  assert.equal(ledger.begin(request).ok, true);
  ledger.markSent('r1', 'queue-1');
  assert.equal(ledger.begin(request).reason, 'already-attempted');
  const unknown = new contract.RequestLedger();
  unknown.markUnknown('r2');
  assert.equal(unknown.begin({ requestId: 'r2', formRevision: 1, currentFormRevision: 1 }).reason, 'already-attempted');
  assert.equal(unknown.markUnknown('r2').resubmit, false);
  const stale = ledger.begin({ requestId: 'r3', formRevision: 1, currentFormRevision: 2 });
  assert.equal(stale.reason, 'stale-form');
  const form = new contract.FormRevision();
  assert.equal(form.note('programmatic'), 0);
  assert.equal(form.note('inspector'), 0);
  assert.equal(form.note('user'), 1);
});

test('pin policy stays at 1 for an old form and becomes 2 only when asked', () => {
  assert.equal(contract.resolvePinPolicyVersion(null), 2);
  assert.equal(contract.resolvePinPolicyVersion({}), 1);
  assert.equal(contract.resolvePinPolicyVersion({ pinPolicyVersion: 2 }), 2);
  assert.equal(contract.pinPolicyForSave({}, false), null);
  assert.equal(contract.pinPolicyForSave({}, true), 2);
  assert.equal(contract.pinPolicyForSave({ pinPolicyVersion: 2 }, undefined), 2);
  assert.equal(contract.pinPolicyForSave({ pinPolicyVersion: 2 }, false), null);
});

test('seed 0 stays fixed and a blank seed is random', () => {
  const fixed = contract.captureCreatorRequest({ seed: 0, randomSeed: false, sourceText: '감우' }, 3);
  assert.equal(fixed.seedMode, 'fixed');
  assert.equal(fixed.seedInput, 0);
  assert.equal(fixed.formRevision, 3);
  const blank = contract.captureCreatorRequest({ seed: '', sourceText: '감우' }, 1);
  assert.equal(blank.seedMode, 'random');
  assert.equal(blank.seedInput, '');
});

test('random-tag, video reference, and nude filter do not require conversion', () => {
  assert.equal(contract.requiresConversion({ randomTag: true, translateEnabled: true }), false);
  assert.equal(contract.requiresConversion({ videoReference: true }), false);
  assert.equal(contract.requiresConversion({ nudeFilter: true }), false);
  assert.equal(contract.requiresConversion({ translateEnabled: true }), true);
  assert.equal(contract.requiresConversion({ translateEnabled: false }), false);
});
