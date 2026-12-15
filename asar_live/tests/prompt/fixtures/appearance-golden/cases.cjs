'use strict';

// The cases of the character appearance golden record (appearance-golden.test.cjs, which runs them through
// main.js, and appearance-core-golden.test.cjs, which runs them through character-appearance-core.js alone),
// with the stubbed outside world each case sees. The CSVs beside this file are a small subset of the real
// GemmaStudio_Data files (Danbooru character names and fcdb appearance text).

const crypto = require('node:crypto');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', '..', '..', 'src');
const PromptExtractor = require(path.join(SRC, 'prompt-extractor.js'));

const GENTIL = 'gentildonna_(umamusume)';
const GANYU = 'ganyu_(genshin_impact)';
const FURINA = 'furina_(genshin_impact)';
const DAY = 24 * 60 * 60 * 1000;

// Each case: the request, the options main.js passes, and what the stubbed world holds.
//   online: tag -> online hit (or null = lookup fails with onlineError); extract: the writer's raw reply;
//   saved/edits: success cache and user edits; catalog: pilot catalog profiles; fcdb: fcdb on.
const CASES = [
  { id: 'one-name', text: '젠틸돈나가 카페에 앉아 커피를 마심', online: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'horse_tail', 'yellow_eyes', 'tiara'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'two-names', text: '감우와 젠틸돈나가 함께 공원을 걷는다', online: {
    [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' },
    [GANYU]: { traits: ['blue_hair', 'long_hair', 'horns', 'purple_eyes', 'bell'], name: 'Ganyu', copyright: 'genshin_impact' },
    [FURINA]: { traits: ['white_hair', 'blue_hair', 'multicolored_hair', 'heterochromia', 'top_hat'], name: 'Furina', copyright: 'genshin_impact' } } },
  { id: 'english-tag', text: 'gentildonna \\(umamusume\\), 카페에서 커피', online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'pinned-v1', text: '«gentildonna_(umamusume)»와 감우가 비 오는 밤에 서 있음', online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'pinned-v2', text: '«gentildonna_(umamusume)»와 감우가 비 오는 밤에 서 있음', options: { pinPolicyVersion: 2 }, online: {
    [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' },
    [GANYU]: { traits: ['blue_hair', 'horns'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'subjects', text: '젠틸돈나와 오리지널 소녀가 이야기함', options: { limit: 6, subjects: [
    { subjectId: 's1', tag: GENTIL, name: '젠틸돈나', sourceName: '젠틸돈나', sourceSpan: { start: 0, end: 4 } },
    { subjectId: 's2', tag: '', name: '오리지널 소녀', sourceName: '오리지널 소녀' }] },
    online: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'subjects-pin-skip', text: '«ganyu_(genshin_impact)»와 젠틸돈나', options: { limit: 6, subjects: [
    { subjectId: 's1', tag: GANYU, name: '감우' }, { subjectId: 's2', tag: GENTIL, name: '젠틸돈나' }] },
    online: { [GANYU]: { traits: ['blue_hair', 'horns'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'quoted-name', text: '"감우" 라는 간판이 걸린 카페에 젠틸돈나가 있음', online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'poster-name', text: '프리렌 포스터가 걸린 방에서 젠틸돈나가 쉰다', online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'writer-extracts', text: '장송의 그 엘프 마법사가 꽃밭에 서 있다', extract: '{"characters":[{"name":"Frieren","tag":"frieren"}]}', online: { frieren: { traits: ['white_hair', 'twintails', 'pointy_ears', 'green_eyes'], name: 'Frieren', copyright: 'sousou_no_frieren' } } },
  { id: 'writer-extracts-unconfirmed', text: '그 엘프 마법사가 꽃밭에 서 있다', extract: '{"characters":[{"name":"Frieren","tag":"frieren"}]}' },
  { id: 'nobody', text: '비 오는 도시의 밤, 우산 든 소녀', extract: '{"characters":[]}' },
  { id: 'limit-one', text: '젠틸돈나와 감우', options: { limit: 1 }, online: { [GENTIL]: { traits: ['brown_hair'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'limit-zero', text: '감우와 젠틸돈나', options: { limit: 0 } },
  { id: 'unmatched-name', text: '푸리나가 무대에 선다', extract: '{"characters":[{"name":"Furina","tag":"furina_(genshin_impact)"}]}' },
  { id: 'saved-fresh', text: '젠틸돈나가 웃는다', saved: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'yellow_eyes'], name: 'Gentildonna', copyright: 'umamusume', ageDays: 2 } } },
  { id: 'saved-stale', text: '젠틸돈나가 웃는다', saved: { [GENTIL]: { traits: ['brown_hair', 'horse_ears'], name: 'Gentildonna', copyright: 'umamusume', ageDays: 4000 } }, online: { [GENTIL]: { traits: ['brown_hair', 'yellow_eyes', 'horse_tail'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'user-edit', text: '감우가 책을 읽는다', edits: { [GANYU]: { traits: ['black_hair', 'glasses'] } }, online: { [GANYU]: { traits: ['blue_hair', 'horns', 'purple_eyes'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'catalog', text: '감우가 무대에 선다', catalog: { [GANYU]: { traits: ['white_hair', 'blue_eyes', 'top_hat'], works: ['genshin_impact'] } } },
  { id: 'online-miss', text: '감우가 책을 읽는다', options: { issues: true }, onlineError: 'rate-limited' },
  { id: 'online-miss-fcdb', text: '감우가 책을 읽는다', options: { issues: true }, fcdb: true, onlineError: 'offline' },
  { id: 'online-hit-fcdb', text: '감우가 책을 읽는다', fcdb: true, online: { [GANYU]: { traits: ['blue_hair'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'online-miss-subjects', text: '감우와 젠틸돈나', options: { issues: true, limit: 6, subjects: [{ subjectId: 's1', tag: GANYU, name: '감우' }, { subjectId: 's2', tag: GENTIL, name: '젠틸돈나' }] }, onlineError: 'timeout' },
  { id: 'fcdb-miss-subjects', text: '감우와 젠틸돈나', options: { limit: 6, subjects: [{ subjectId: 's1', tag: GENTIL, name: '젠틸돈나' }] }, fcdb: true, onlineError: 'offline' },
  { id: 'no-clothing', text: '알몸의 감우가 온천에 있다', online: { [GANYU]: { traits: ['blue_hair', 'horns', 'detached_sleeves', 'bodysuit', 'bell'], name: 'Ganyu', copyright: 'genshin_impact' } } },
  { id: 'explicit-constraints', text: '젠틸돈나는 단발에 안경을 쓰고, 티아라는 빼줘', online: { [GENTIL]: { traits: ['brown_hair', 'long_hair', 'horse_ears', 'tiara', 'yellow_eyes'], name: 'Gentildonna', copyright: 'umamusume' } } },
  { id: 'alias-mention', text: '미쿠가 무대에서 노래함', online: { hatsune_miku: { traits: ['aqua_hair', 'twintails', 'aqua_eyes'], name: 'Hatsune Miku', copyright: 'vocaloid' } } },
  { id: 'extra-csv-character', text: '테스트 히로인이 교실에 있다', fcdb: true, onlineError: 'offline' },
  { id: 'english-name', text: 'abby anderson standing in the rain', fcdb: true, onlineError: 'offline' }
];

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value instanceof Map) return { map: [...value.entries()].map(([k, v]) => [k, sanitize(v)]) };
  if (value instanceof Set) return { set: [...value].map(sanitize) };
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = key === 'ageMs' ? (value[key] == null ? null : 'age') : sanitize(value[key]);
    return out;
  }
  return value;
}
const digest = value => crypto.createHash('sha256').update(JSON.stringify(sanitize(value))).digest('hex');

// The case's stubbed outside world, recording every call in order.
function stubs(testCase) {
  const calls = [];
  const now = Date.now();
  const saved = {};
  for (const [tag, item] of Object.entries(testCase.saved || {})) {
    const { ageDays, ...rest } = item;
    saved[tag] = { ...rest, storedAt: new Date(now - ageDays * DAY).toISOString(), stale: false };
  }
  const store = {
    readSuccess: tag => { calls.push(['readSuccess', tag]); return saved[tag] || null; },
    readUserEdit: tag => { calls.push(['readUserEdit', tag]); return (testCase.edits || {})[tag] || null; },
    writeSuccess: (tag, value) => { calls.push(['writeSuccess', tag, value]); },
    writeFailure: tag => { calls.push(['writeFailure', tag]); return saved[tag] || null; }
  };
  const catalog = { characters: new Map(Object.entries(testCase.catalog || {})), artists: [] };
  return {
    calls, store, catalog,
    extractNames: async text => {
      calls.push(['extract', text]);
      return testCase.extract == null ? [] : PromptExtractor.parseCharacterList(testCase.extract);
    },
    // { hit, error }: the online hit, or null and why it failed.
    lookupOnline: async (tag, name) => {
      calls.push(['online', tag, name]);
      const hit = (testCase.online || {})[tag] || null;
      return { hit: hit ? JSON.parse(JSON.stringify(hit)) : null, error: hit ? '' : (testCase.onlineError || '') };
    }
  };
}

module.exports = { GENTIL, GANYU, FURINA, DAY, CASES, sanitize, digest, stubs };
