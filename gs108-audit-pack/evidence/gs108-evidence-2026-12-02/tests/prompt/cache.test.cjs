'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../src/prompt-contract');

function base(extra) {
  return Object.assign({
    sourceText: '감우, 흰 머리',
    context: 'same context',
    target: 'anima',
    modelProfile: 'base',
    writerIdentity: 'local-writer',
    safety: 'sfw',
    fidelity: 'balanced',
    appearance: true,
    fcdb: false,
    pins: [],
    people: ['subject-1'],
    rsPath: 'single',
    dataRevision: 'pilot-1'
  }, extra || {});
}

test('GS-06 reuses a weight-only edit and keeps case, quotes, and person order distinct', () => {
  const first = contract.makeConversionKey(base({ sourceText: '(long hair:1.1), ganyu' }));
  const second = contract.makeConversionKey(base({ sourceText: '(long hair:1.4), ganyu' }));
  assert.equal(first, second);
  assert.equal(contract.isWeightOnlyChange('(long hair:1.1), ganyu', '(long hair:1.4), ganyu'), true);
  assert.notEqual(
    contract.makeConversionKey(base({ sourceText: 'Ganyu' })),
    contract.makeConversionKey(base({ sourceText: 'ganyu' }))
  );
  assert.notEqual(
    contract.makeConversionKey(base({ sourceText: '"ganyu", miku' })),
    contract.makeConversionKey(base({ sourceText: 'ganyu, miku' }))
  );
  assert.notEqual(
    contract.makeConversionKey(base({ sourceText: 'miku, ganyu' })),
    contract.makeConversionKey(base({ sourceText: 'ganyu, miku' }))
  );
  assert.notEqual(
    contract.makeConversionKey(base({ sourceText: 'ganyu; miku' })),
    contract.makeConversionKey(base({ sourceText: 'ganyu, miku' }))
  );
  const cached = 'masterpiece, (long hair:1.1), ganyu';
  const reapplied = contract.reapplyWeights(cached, '(long hair:1.4), ganyu');
  assert.equal(reapplied, 'masterpiece, (long hair:1.4), ganyu');
});

test('GS-06 changes the key when policy, context, or data revision changes', () => {
  const origin = contract.makeConversionKey(base());
  assert.notEqual(origin, contract.makeConversionKey(base({ safety: 'nsfw' })));
  assert.notEqual(origin, contract.makeConversionKey(base({ modelProfile: 'aesthetic' })));
  assert.notEqual(origin, contract.makeConversionKey(base({ context: 'other' })));
  assert.notEqual(origin, contract.makeConversionKey(base({ dataRevision: 'pilot-2' })));
  assert.notEqual(origin, contract.makeConversionKey(base({ people: ['subject-2', 'subject-1'] })));
  assert.equal(origin, contract.makeConversionKey(base({ seedInput: 0, cfg: 9 })));
  assert.notEqual(origin, contract.makeConversionKey(base({ seedInput: 0, cfg: 9, writerUsesSampler: true })));
});

test('success cache does not store failures and expires by the recorded ttl', () => {
  const cache = new contract.ConversionCache({ capacity: 2, ttlMs: 1000 });
  const key = contract.makeConversionKey(base());
  assert.equal(cache.set(key, { contractValidated: false, prompt: 'no' }, 0), false);
  assert.equal(cache.get(key, 10), null);
  assert.equal(cache.set(key, { contractValidated: true, prompt: 'yes' }, 0), true);
  assert.equal(cache.set(key, { contractValidated: false, prompt: 'later fail' }, 20), false);
  assert.equal(cache.get(key, 30).prompt, 'yes');
  assert.equal(cache.get(key, 5000), null);
  const evidence = cache.evidence();
  assert.equal(evidence.capacity, 2);
  assert.equal(evidence.ttlMs, 1000);
  const limited = new contract.ConversionCache({ capacity: 2, ttlMs: 1000 });
  limited.set('a', { contractValidated: true, prompt: 'a' }, 1);
  limited.set('b', { contractValidated: true, prompt: 'b' }, 2);
  limited.set('c', { contractValidated: true, prompt: 'c' }, 3);
  assert.equal(limited.get('a', 4), null);
  assert.equal(limited.get('c', 4).prompt, 'c');
});
