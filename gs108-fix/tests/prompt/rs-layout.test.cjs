'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../src/prompt-contract');
const profiles = require('../../src/character-profiles');

test('GS-30 v2 people map by subject id and a bad id is not reread as strings', () => {
  const people = [
    { subjectId: 's1', prompt: 'miku left' },
    { subjectId: 's2', prompt: 'miku right' },
    { subjectId: 's3', prompt: 'ganyu' },
    { subjectId: 's4', prompt: 'oc' }
  ];
  const valid = contract.validateModelPayload('rs-layout-v2', { people, scene: 'one room' });
  assert.equal(valid.ok, true);
  const assigned = profiles.assignLooksBySubjectId(valid.payload.people, [
    { subjectId: 's2', trait: 'white_hair' }
  ]);
  assert.equal(assigned.ok, true);
  assert.equal(assigned.buckets.find(item => item.subjectId === 's1').traits.length, 0);
  assert.equal(assigned.buckets.find(item => item.subjectId === 's2').traits[0].trait, 'white_hair');
  const missing = contract.validateModelPayload('rs-layout-v2', { people: ['miku', 'ganyu'], scene: '' });
  assert.equal(missing.ok, false);
  const legacy = contract.validateModelPayload('rs-layout', { people: ['miku', 'ganyu'], scene: '' });
  assert.equal(legacy.ok, true);
  const unknown = profiles.assignLooksBySubjectId(valid.payload.people, [{ subjectId: 'other', trait: 'blue_hair' }]);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'unknown-subject-id');
});

test('GS-30 six people pass and a seventh fails', () => {
  const six = Array.from({ length: 6 }, (_, index) => ({ subjectId: `s${index + 1}`, prompt: `person ${index + 1}` }));
  assert.equal(contract.validateModelPayload('rs-layout-v2', { people: six, scene: '' }).ok, true);
  six.push({ subjectId: 's7', prompt: 'extra' });
  assert.equal(contract.validateModelPayload('rs-layout-v2', { people: six, scene: '' }).ok, false);
});

test('GS-31 length finish is not a partial people list', () => {
  const raw = JSON.stringify({ people: [{ subjectId: 's1', prompt: 'miku' }, { subjectId: 's2', prompt: 'ganyu' }], scene: '' });
  const result = contract.interpretWriterContent(raw, { route: 'rs-layout-v2', finishReason: 'length' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'length');
  assert.equal(result.payload, null);
});
