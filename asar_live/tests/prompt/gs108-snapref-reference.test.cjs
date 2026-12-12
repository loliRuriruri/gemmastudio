'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const refs = require('../../src/snapref-reference');

const slot = (name, role, strength = 1) => ({ id: name, path: name, role, strength });
const plan = (slots, flags = {}) => refs.plan({ snapRefReferences: slots, snapRefMode: 'mix', ...flags });

test('v3 Simple compacts empty and zero slots without rotating roles or weights', () => {
  const input = [slot('a.png', 'char', 1.2), slot('skip.png', 'style', 0),
    slot('', 'char'), slot('b.png', 'cs', 0.4), slot('c.png', 'style', 1.8)];
  const active = plan(input, { snapRefTwoCharacters: true, snapRefFidelity: 0.65 });
  assert.equal(active.inactiveZeroCount, 1);
  assert.deepEqual(active.slots.map(({ index }) => index), [1, 4, 5]);
  const uploaded = active.slots.map(({ path, ...ref }) => ({ ...ref, uploadedName: 'GemmaStudio/cache/' + path }));
  const opts = { snapRefMode: 'mix', snapRefTwoCharacters: true, snapRefFidelity: 0.65, uploadedSnapRefReferences: uploaded };
  assert.deepEqual(refs.buildInputs(refs.plan(opts, true)), {
    mode: 'Mix', fidelity: 0.65, reference: 'GemmaStudio/cache/a.png', strength: 1.2,
    reference_2: 'GemmaStudio/cache/b.png', strength_2: 0.4,
    reference_3: 'GemmaStudio/cache/c.png', strength_3: 1.8,
    mix_roles: 'char,cs,style', two_characters: true
  });
});

test('v3 Simple handles character-only, style-only, same-person and one-image duo', () => {
  const style = slot('style.png', 'style');
  const character = slot('char.png', 'char');
  assert.equal(plan([character]).slots[0].role, 'char');
  assert.equal(plan([style]).slots[0].role, 'style');
  assert.equal(plan([character, style], {snapRefTwoCharacters: true}).twoCharacters, true);
  assert.equal(plan([character, style], {snapRefMode: 'cs'}).slots[1].role, 'cs');
  const styleMode = plan([character, style], {snapRefMode: 'style', snapRefTwoCharacters: true});
  assert.equal(styleMode.twoCharacters, false);
  assert.deepEqual(styleMode.slots.map(s => s.role), ['style', 'style']);
});

test('v3 Simple fails closed at list, role, strength, duo and duplicate boundaries', () => {
  const eight = Array.from({ length: 8 }, (_, i) => slot(i + '.png', 'style'));
  const flags = {snapRefTwoCharacters: true};
  assert.equal(plan(eight).slots.length, 8);
  assert.throws(() => plan([...eight, slot('nine.png', 'style')]));
  assert.throws(() => plan([]));
  assert.throws(() => plan([slot('a.png', 'cs', 0)]));
  assert.throws(() => plan([slot('a.png', 'invalid')]));
  assert.throws(() => plan([slot('a.png', 'cs', Infinity)]));
  assert.throws(() => plan(eight, flags));
  assert.throws(() => plan([slot('a.png', 'cs'), slot('b.png', 'cs'), slot('c.png', 'char')], flags));
  assert.throws(() => plan([slot('a.png', 'cs'), slot('a.png', 'char')], flags));
});
