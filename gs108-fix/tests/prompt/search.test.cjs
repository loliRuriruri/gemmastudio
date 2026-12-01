'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const search = require('../../src/prompt-search');

test('GS-17 returns Korean aliases in the right category and keeps character tags out of general chips', () => {
  return search.searchTagsV2({ version: 2, requestId: 'a', kind: 'character', query: '감우', mode: 'on-miss' }).then(result => {
    assert.equal(result.status, 'ok');
    assert.equal(result.items[0].canonicalTag, 'ganyu_(genshin_impact)');
    assert.equal(result.items[0].category, 4);
    assert.equal(search.asciiTagQueryWouldDrop(result.items[0].canonicalTag), true);
    assert.equal(result.providers.find(item => item.source === 'autocomplete').state, 'not-used');
  }).then(() => search.searchTagsV2({ version: 2, requestId: 'b', kind: 'general', query: '감우', mode: 'on-miss' })).then(general => {
    assert.equal(general.items.some(item => item.category === 4), false);
    assert.equal(general.status, 'unmapped');
  }).then(() => search.searchTagsV2({ version: 2, requestId: 'c', kind: 'work', query: '원신' })).then(work => {
    assert.equal(work.items[0].canonicalTag, 'genshin_impact');
    assert.equal(work.items[0].category, 3);
  }).then(() => search.searchTagsV2({ version: 2, requestId: 'd', kind: 'general', query: '긴 머리' })).then(hair => {
    assert.equal(hair.items[0].canonicalTag, 'long_hair');
    assert.equal(hair.items[0].category, 0);
  });
});

test('GS-18 keeps an ambiguous alias as a candidate', () => {
  return search.searchTagsV2({ version: 2, requestId: 'm', kind: 'character', query: '미쿠' }).then(result => {
    assert.equal(result.items[0].canonicalTag, 'hatsune_miku');
    assert.deepEqual(result.items[0].ambiguousWith, ['yuki_miku']);
  });
});

test('GS-19 v2 is an object and does not pretend to be an array', () => {
  return search.searchTagsV2({ version: 2, requestId: 'obj', kind: 'character', query: '하츠네 미쿠' }).then(result => {
    assert.equal(Array.isArray(result), false);
    assert.equal(result.version, 2);
    assert.equal(Array.isArray(result.items), true);
    assert.equal(result.status, 'ok');
  });
});

test('GS-20 on-miss does not call online, and refresh keeps local items when online fails', () => {
  let calls = 0;
  return search.searchTagsV2({ version: 2, requestId: 'local', kind: 'character', query: '감우', mode: 'on-miss' }, {
    online: () => { calls += 1; return { items: [], state: 'ok' }; }
  }).then(local => {
    assert.equal(calls, 0);
    assert.equal(local.items.length, 1);
    return search.searchTagsV2({ version: 2, requestId: 'refresh', kind: 'character', query: '감우', mode: 'refresh' }, {
      online: () => ({ items: [], state: 'network-error', errorCode: 'network', source: 'autocomplete' })
    });
  }).then(refresh => {
    assert.equal(refresh.items[0].canonicalTag, 'ganyu_(genshin_impact)');
    assert.equal(refresh.providers.some(item => item.state === 'network-error' && item.errorCode === 'network'), true);
  });
});

test('GS-21 a cancelled request is not an ok list', () => {
  return search.searchTagsV2({ version: 2, requestId: 'old', kind: 'general', query: '긴 머리', cancelled: true }).then(result => {
    assert.equal(result.status, 'cancelled');
    assert.equal(result.items.length, 0);
  });
});

test('GS-22 Retry-After seconds and dates share one host cooldown', () => {
  const cooldown = new search.HostCooldown();
  const now = Date.parse('2026-12-01T00:00:00Z');
  cooldown.note('danbooru.donmai.us', { status: 429, retryAfter: '30' }, now);
  assert.equal(cooldown.blocked('danbooru.donmai.us', now + 1000), true);
  assert.equal(cooldown.blocked('danbooru.donmai.us', now + 31000), false);
  cooldown.note('danbooru.donmai.us', { status: 429, retryAfter: 'Tue, 01 Dec 2026 00:02:00 GMT' }, now);
  assert.equal(cooldown.blocked('danbooru.donmai.us', now + 60000), true);
  assert.equal(cooldown.blocked('other.example', now + 1000), false);
});
