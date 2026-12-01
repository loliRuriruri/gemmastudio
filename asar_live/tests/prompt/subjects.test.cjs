'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const profiles = require('../../src/character-profiles');

test('GS-26 requested hair replaces only that person and keep leaves the other', () => {
  const subjects = profiles.planSubjects([{ name: '미쿠', tag: 'hatsune_miku' }, { name: '감우', tag: 'ganyu_(genshin_impact)' }]);
  assert.equal(subjects[0].subjectId, 's1');
  assert.notEqual(subjects[0].subjectId, subjects[1].subjectId);
  const constraints = profiles.parseSubjectConstraints('미쿠는 흰 머리, 감우는 원래 모습', subjects);
  const applied = profiles.applySubjectConstraints({
    subjects,
    constraints,
    defaults: [
      { subjectId: 's1', slot: 'hairColor', canonicalTag: 'blue_hair', source: 'csv-candidate' },
      { subjectId: 's2', slot: 'hairColor', canonicalTag: 'blue_hair', source: 'csv-candidate' }
    ]
  });
  const miku = applied.subjects.find(item => item.subjectId === 's1');
  const ganyu = applied.subjects.find(item => item.subjectId === 's2');
  assert.equal(miku.traits.some(item => item.canonicalTag === 'white_hair'), true);
  assert.equal(miku.traits.some(item => item.canonicalTag === 'blue_hair'), false);
  assert.equal(ganyu.keptDefault, true);
  const red = profiles.parseSubjectConstraints('감우는 빨간 머리', [subjects[1]]);
  assert.equal(red[0].value, 'red_hair');
  assert.equal(red[0].operation, 'replace');
  const mixed = profiles.parseSubjectConstraints('파란 머리와 빨간 눈', [subjects[0]]);
  assert.equal(mixed.find(item => item.slot === 'hairColor').value, 'blue_hair');
  assert.equal(mixed.some(item => item.slot === 'eyeColor' && item.value === 'blue_eyes'), false);
  const eyesOnly = profiles.parseSubjectConstraints('파란 눈', [subjects[0]]);
  assert.equal(eyesOnly.find(item => item.slot === 'eyeColor').value, 'blue_eyes');
  assert.equal(eyesOnly.some(item => item.slot === 'hairColor'), false);
});

test('GS-27 replace, add, and exclude stay distinct after the merge', () => {
  const subjects = profiles.planSubjects([{ name: '미쿠' }]);
  const replace = profiles.parseSubjectConstraints('기본복 대신 정장', subjects);
  const add = profiles.parseSubjectConstraints('기본복 위에 코트', subjects);
  const exclude = profiles.parseSubjectConstraints('목방울 제외', subjects);
  assert.equal(replace[0].operation, 'replace');
  assert.equal(add[0].operation, 'add');
  assert.equal(exclude[0].operation, 'exclude');
  const applied = profiles.applySubjectConstraints({
    subjects,
    constraints: exclude,
    defaults: [{ subjectId: 's1', slot: 'accessory', canonicalTag: 'bell', source: 'csv-candidate' }]
  });
  assert.equal(applied.subjects[0].traits.some(item => item.canonicalTag === 'bell'), false);
  assert.deepEqual(applied.subjects[0].excluded, ['bell']);
  assert.equal(profiles.traitMatchesExclusion('neck_bell', ['bell']), true);
  assert.equal(profiles.traitMatchesExclusion('blue_hair', ['bell']), false);
  assert.equal(profiles.isOutfitTag('bodystocking'), true);
  assert.equal(profiles.isOutfitTag('goat_horns'), false);
});

test('GS-28 keeps heterochromia and does not pick a conflicting color by count', () => {
  const subjects = profiles.planSubjects([{ name: '오씨' }]);
  const odd = profiles.parseSubjectConstraints('오드아이', subjects);
  assert.equal(odd[0].exception, 'heterochromia');
  const conflict = profiles.parseSubjectConstraints('흰 머리와 빨간 머리', subjects);
  assert.equal(conflict[0].status, 'unresolved');
  const applied = profiles.applySubjectConstraints({ subjects, constraints: conflict, defaults: [] });
  assert.equal(applied.subjects[0].unresolved.length, 1);
  assert.equal(applied.subjects[0].traits.length, 0);
});

test('GS-29 pin policy version is not raised by an ordinary save', () => {
  const contract = require('../../src/prompt-contract');
  assert.equal(contract.resolvePinPolicyVersion({}), 1);
  assert.equal(contract.pinPolicyForSave({ prompt: 'kept' }, false), null);
  assert.equal(contract.resolvePinPolicyVersion(null), 2);
  assert.equal(contract.pinPolicyForSave(null, true), 2);
});
