'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');
const profiles = require('../../src/character-profiles');

test('new process keeps a success cache and online failure does not create or replace it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-store-'));
  const file = path.join(dir, 'appearance-store.json');
  const store = new profiles.AppearanceStore(file);
  assert.equal(store.readSuccess('hatsune_miku'), null);
  assert.equal(store.writeFailure('hatsune_miku'), null);
  assert.equal(store.readSuccess('hatsune_miku'), null);
  store.writeSuccess('hatsune_miku', { hair: 'blue_hair', source: 'success-cache' });
  const modulePath = path.join(__dirname, '../../src/character-profiles.js');
  const child = spawnSync(process.execPath, ['-e', `
    const profiles = require(${JSON.stringify(modulePath)});
    const store = new profiles.AppearanceStore(${JSON.stringify(file)});
    const before = store.readSuccess('hatsune_miku');
    const kept = store.writeFailure('hatsune_miku');
    if (!before || before.hair !== 'blue_hair') process.exit(2);
    if (!kept || kept.hair !== 'blue_hair') process.exit(3);
    if (store.writeFailure('missing-online') !== null) process.exit(4);
    if (store.readSuccess('missing-online')) process.exit(5);
    process.exit(0);
  `], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr || child.stdout);
  const reloaded = new profiles.AppearanceStore(file);
  assert.equal(reloaded.readSuccess('hatsune_miku').hair, 'blue_hair');
  assert.equal(reloaded.readSuccess('missing-online'), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
