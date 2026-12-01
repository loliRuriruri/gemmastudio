'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const profiles = require('../../src/character-profiles');

const characterCsv = fs.readFileSync(path.join(__dirname, 'fixtures', 'noob-character-sample.csv'), 'utf8');
const artistCsv = fs.readFileSync(path.join(__dirname, 'fixtures', 'noob-artist-sample.csv'), 'utf8');

test('GS-23 parses quoted core_tags and rejects a bad header without activating it', () => {
  const parsed = profiles.readCharacterCsv(characterCsv);
  assert.equal(parsed.ok, true);
  const ganyu = parsed.rows.find(row => row.character === 'ganyu_(genshin_impact)');
  assert.ok(ganyu.coreTags.includes('goat_horns'));
  assert.equal(ganyu.coreTags.includes('large_breasts'), true);
  const quoted = parsed.rows.find(row => row.character === 'quoted_(name, extra)');
  assert.equal(quoted.url, 'https://example.invalid/quoted');
  assert.equal(quoted.count, '3');
  assert.equal(quoted.coreTags[0], 'red_hair');
  const rawRows = profiles.parseCsv(characterCsv);
  const quotedRow = rawRows.find(row => row[0] === 'quoted_(name, extra)');
  assert.equal(quotedRow.length, 7);
  assert.equal(quotedRow[3].includes(','), true);
  const bad = profiles.readCharacterCsv('name,url\nx,y\n');
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'bad-header');
  const artists = profiles.readArtistCsv(artistCsv);
  assert.equal(artists.rows.map(row => row.artist).join(','), 'wlop,ciloranko');
});

test('GS-25 does not invent frequency or hair length and drops body tags', () => {
  const ganyu = profiles.readCharacterCsv(characterCsv).rows[0];
  const profile = profiles.profileFromCharacter(ganyu);
  assert.equal(profile.traits.some(item => item.canonicalTag === 'large_breasts'), false);
  assert.equal(profile.traits.some(item => item.canonicalTag === 'long_hair'), false);
  assert.equal(profile.traits.some(item => item.frequency != null), false);
  assert.equal(profile.traits.some(item => item.canonicalTag === 'blue_hair'), true);
  const merged = profiles.mergeSlot('hairColor', [
    { source: 'explicit', slot: 'hairColor', value: 'white_hair' },
    { source: 'csv-candidate', slot: 'hairColor', value: 'blue_hair' }
  ]);
  assert.equal(merged.value, 'white_hair');
  assert.equal(merged.source, 'explicit');
  const fresh = profiles.resolveAppearanceTraits({
    now: 10000,
    validMs: 1000,
    userProfile: ['blonde_hair'],
    success: { traits: ['red_hair', 'red_eyes'], storedAt: new Date(9500).toISOString() },
    csv: [{ canonicalTag: 'blue_hair' }, { canonicalTag: 'blue_eyes' }],
    online: ['white_hair', 'green_eyes']
  });
  assert.equal(fresh.traits[0], 'blonde_hair');
  assert.equal(fresh.traits.includes('red_hair'), false);
  assert.equal(fresh.traits.includes('blue_hair'), false);
  assert.equal(fresh.traits.includes('white_hair'), false);
  assert.equal(fresh.needsOnline, false);
  const csvOverStale = profiles.resolveAppearanceTraits({
    now: 10000,
    validMs: 1000,
    success: { traits: ['red_hair'], storedAt: new Date(0).toISOString() },
    csv: [{ canonicalTag: 'blue_hair' }, { canonicalTag: 'purple_eyes' }],
    online: ['white_hair', 'green_eyes']
  });
  assert.equal(csvOverStale.cache.stale, true);
  assert.equal(csvOverStale.traits.includes('blue_hair'), true);
  assert.equal(csvOverStale.traits.includes('purple_eyes'), true);
  assert.equal(csvOverStale.traits.includes('red_hair'), false);
  assert.equal(csvOverStale.traits.includes('white_hair'), false);
  const eyesFromOnline = profiles.resolveAppearanceTraits({
    now: 10000,
    validMs: 1000,
    csv: [{ canonicalTag: 'blue_hair' }],
    online: ['white_hair', 'purple_eyes', 'large_breasts']
  });
  assert.deepEqual(eyesFromOnline.traits, ['blue_hair', 'purple_eyes']);
  assert.equal(eyesFromOnline.needsOnline, true);
  const onlineOnly = profiles.resolveAppearanceTraits({
    now: 10000,
    online: ['aqua_hair', 'aqua_eyes', '1girl']
  });
  assert.deepEqual(onlineOnly.traits, ['aqua_hair', 'aqua_eyes']);
});

test('GS-24 a failure does not overwrite a success cache, and a bad manifest keeps the previous directory', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-profiles-'));
  const store = new profiles.AppearanceStore(path.join(dir, 'appearance-success.json'));
  store.writeSuccess('ganyu', { traits: ['goat_horns'] });
  const kept = store.writeFailure('ganyu');
  assert.deepEqual(kept.traits, ['goat_horns']);
  const reloaded = new profiles.AppearanceStore(path.join(dir, 'appearance-success.json'));
  assert.deepEqual(reloaded.readSuccess('ganyu').traits, ['goat_horns']);
  const blocked = new profiles.AppearanceStore(dir);
  assert.throws(() => blocked.writeSuccess('ganyu', { traits: ['blue_hair'] }));
  assert.equal(blocked.readSuccess('ganyu'), null);
  const active = path.join(dir, 'active');
  fs.mkdirSync(active);
  fs.writeFileSync(path.join(active, 'keep.txt'), 'previous');
  const staging = path.join(dir, 'staging');
  fs.mkdirSync(staging);
  const failed = profiles.activateDataset(active, staging, { sourceRevision: '929c972' });
  assert.equal(failed.ok, false);
  assert.equal(fs.readFileSync(path.join(active, 'keep.txt'), 'utf8'), 'previous');
});
