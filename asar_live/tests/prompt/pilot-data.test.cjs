'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const profiles = require('../../src/character-profiles');

const active = process.env.GS_PILOT_DIR || path.join(__dirname, 'fixtures', 'noob-wiki-active');

test('DATA-01 pilot files are the pinned noob-wiki extract and the adapter keeps quoted tags', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(active, 'manifest.json'), 'utf8'));
  assert.equal(manifest.sourceRevision, '929c972dcc8aeecde42b7cd8931afe82cd864424');
  assert.equal(manifest.coverage, 'pilot');
  assert.equal(manifest.licenseLabel, 'apache-2.0');
  assert.equal(manifest.upstreamSha256['danbooru_character.csv'], 'ba36d636bf7c63468c41a7423e93e6de70a1fde9979510154e877bde621f848f');
  assert.equal(manifest.upstreamContentLength['danbooru_character.csv'], '38747817');
  const characters = profiles.readCharacterCsv(fs.readFileSync(path.join(active, 'danbooru_character.pilot.csv'), 'utf8'));
  assert.equal(characters.ok, true);
  const byName = new Map(characters.rows.map(row => [row.character, row]));
  assert.equal(byName.has('ganyu_(genshin_impact)'), true);
  assert.equal(byName.has('hatsune_miku'), true);
  assert.equal(byName.has('yuki_miku'), true);
  const ganyu = byName.get('ganyu_(genshin_impact)');
  assert.equal(ganyu.coreTags.includes('blue_hair'), true);
  assert.equal(ganyu.coreTags.includes('large_breasts'), true);
  assert.equal(ganyu.coreTags.some(tag => tag.includes(',')), false);
  const filtered = profiles.profileFromCharacter(ganyu);
  assert.equal(filtered.traits.some(item => item.canonicalTag === 'large_breasts'), false);
  assert.equal(filtered.traits.some(item => item.canonicalTag === 'blue_hair'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(filtered.traits[0], 'frequency'), false);
  const artists = profiles.readArtistCsv(fs.readFileSync(path.join(active, 'danbooru_artist.pilot.csv'), 'utf8'));
  assert.equal(artists.ok, true);
  const names = artists.rows.map(row => row.artist);
  assert.equal(names.includes('wlop'), true);
  assert.equal(names.includes('ciloranko'), true);
  assert.equal(names.includes('ask'), false);
  assert.equal(artists.rows.length, 4);
});
