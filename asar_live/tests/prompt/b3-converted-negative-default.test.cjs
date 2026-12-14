'use strict';
// B3 follow-up: converted negatives (with rating terms) are on by default, and old saved settings flip once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const main = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');
const start = main.indexOf('function readSettings() {');
const source = main.slice(start, main.indexOf('\nfunction isBundledModelPath(', start));

function run(saved) {
  const writes = [];
  const ctx = vm.createContext({
    defaults: { creatorUseConvertedNegative: true, creatorConvertedNegativeDefaultOn: true, other: 1 },
    settingsFile: 'settings.json',
    DEPLOYMENT_MODE: false,
    sanitizeTrustedOutputRootsList: () => [],
    fs: {
      readFileSync: () => { if (saved === null) throw new Error('missing'); return JSON.stringify(saved); },
      writeFileSync: (_file, text) => writes.push(JSON.parse(text))
    },
    JSON
  });
  vm.runInContext(source, ctx);
  return { settings: vm.runInContext('readSettings()', ctx), writes };
}

test('defaults turn converted negatives on', () => {
  assert.match(main, /\n  creatorUseConvertedNegative: true,\r?\n/);
  const fresh = run(null);
  assert.equal(fresh.settings.creatorUseConvertedNegative, true);
  assert.equal(fresh.writes.length, 0);
});

test('settings saved with the old default flip once and are persisted with the marker', () => {
  const old = run({ creatorUseConvertedNegative: false, other: 2 });
  assert.equal(old.settings.creatorUseConvertedNegative, true);
  assert.equal(old.settings.creatorConvertedNegativeDefaultOn, true);
  assert.equal(old.settings.other, 2);
  assert.equal(old.writes.length, 1);
  assert.equal(old.writes[0].creatorUseConvertedNegative, true);
});

test('a manual off after the switch is kept', () => {
  const kept = run({ creatorUseConvertedNegative: false, creatorConvertedNegativeDefaultOn: true });
  assert.equal(kept.settings.creatorUseConvertedNegative, false);
  assert.equal(kept.writes.length, 0);
});
