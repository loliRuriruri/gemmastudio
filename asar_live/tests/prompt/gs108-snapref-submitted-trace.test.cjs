'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { captureSubmission } = require('../../src/prompt-trace');

const adapter = 'snapref_v3.safetensors';
const node = (class_type, inputs) => ({ class_type, inputs });

test('submitted Simple graph controls inspector roles, weights and active count', () => {
  const graph = {
    33: node('SnapRefSimple', {
      adapter, mode: 'Mix', fidelity: 0.65, two_characters: true,
      reference: 'char.png', strength: 1.2,
      reference_2: 'inactive.png', strength_2: 0,
      reference_3: 'other.png', strength_3: 0.4,
      reference_8: 'style.png', strength_8: 1.5,
      mix_roles: 'char,style,cs,style,style,style,style,style'
    }),
    8: node('KSampler', { model: ['33', 0], seed: 442743729, steps: 8, cfg: 1 })
  };
  const actual = captureSubmission(graph, { snapRef: { refCount: 99 }, seed: 1 });
  assert.equal(actual.submittedSeed, 442743729);
  assert.equal(actual.negativeGuidance, 'cfg1-comfy-ignores-negative');
  assert.equal(actual.snapRef.nodeClass, 'SnapRefSimple');
  assert.equal(actual.snapRef.twoCharacters, true);
  assert.equal(actual.snapRef.fidelity, 0.65);
  assert.equal(actual.snapRef.refCount, 3);
  assert.deepEqual(actual.snapRef.weights.map(({ slot, role, weight }) => [slot, role, weight]),
    [[1, 'char', 1.2], [3, 'cs', 0.4], [8, 'style', 1.5]]);
});

test('recorded Mix Sockets preserves its actual grouping in the inspector', () => {
  const graph = {
    30: node('LoadImage', { image: 'a.png' }),
    34: node('LoadImage', { image: 'b.png' }),
    35: node('LoadImage', { image: 'style.png' }),
    33: node('SnapRefMixSockets', {
      adapter, character_mode: 'Character & Style', fidelity: 1,
      character: ['30', 0], character_2: ['34', 0], style: ['35', 0],
      character_strength: 0.6, style_strength: 0, two_characters: true
    })
  };
  const actual = captureSubmission(graph).snapRef;
  assert.equal(actual.nodeClass, 'SnapRefMixSockets');
  assert.equal(actual.refCount, 2);
  assert.deepEqual(actual.weights.map(({ role, weight, reference }) => [role, weight, reference]),
    [['cs', 0.6, 'a.png'], ['cs', 0.6, 'b.png']]);
});
