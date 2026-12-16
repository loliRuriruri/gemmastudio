'use strict';

// The cases of the Anima golden record (anima-golden.test.cjs, which runs them through main.js, and
// anima-core-golden.test.cjs, which runs them through anima-prompt-core.js alone).
// ko-tags.subset.json holds the rows of src/danbooru-ko/ko-tags.json whose Korean name or synonym occurs in
// one of these requests, in pack order: a term absent from a request never matches nor blocks another, so
// koreanHints gives these requests exactly what the full pack gives (checked when the subset was cut).
// The Korean names come from the danbooru-tag project; see src/danbooru-ko/NOTICE.md.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', '..', '..', '..', 'src');
const BooruTagDb = require(path.join(SRC, 'booru-tag-db.js'));

// Small fixed tag table for the Anima tag linter (B4): canonical names, one alias, one weak tag.
const TAGS = new Map(Object.entries({
  cafe: { tag: 'cafe', category: 0, count: 52000 },
  coffee: { tag: 'coffee', category: 0, count: 31000 },
  coffee_cup: { tag: 'coffee_cup', category: 0, count: 9000 },
  sitting: { tag: 'sitting', category: 0, count: 1500000 },
  window: { tag: 'window', category: 0, count: 400000 },
  looking_outside: { tag: 'looking_outside', category: 0, count: 2746 },
  cowboy_shot: { tag: 'cowboy_shot', category: 0, count: 900152 },
  from_above: { tag: 'from_above', category: 0, count: 153956 },
  crossed_legs: { tag: 'crossed_legs', category: 0, count: 111555 },
  smile: { tag: 'smile', category: 0, count: 4000000 },
  rain: { tag: 'rain', category: 0, count: 90000 },
  umbrella: { tag: 'umbrella', category: 0, count: 120000 },
  night: { tag: 'night', category: 0, count: 300000 },
  city: { tag: 'city', category: 0, count: 100000 },
  holding_umbrella: { tag: 'holding_umbrella', category: 0, count: 40000 },
  school_uniform: { tag: 'school_uniform', category: 0, count: 700000 },
  wlop: { tag: 'wlop', category: 1, count: 700 },
  rella: { tag: 'rella', category: 1, count: 1200 },
  gentildonna_umamusume: { tag: 'gentildonna_(umamusume)', category: 4, count: 4227 },
  sleepy: { tag: 'sleepy', category: 0, count: 13985 },
  rainy_day: { tag: 'rain', category: 0, count: 90000, alias: true },
  wet_hair: { tag: 'wet_hair', category: 0, count: 25 },
  // Real tags the writer reply uses, so the hybrid grammar does not take them for phrases.
  holding_cup: { tag: 'holding_cup', category: 0, count: 90000 },
  brown_hair: { tag: 'brown_hair', category: 0, count: 1500000 },
  long_hair: { tag: 'long_hair', category: 0, count: 4000000 },
  horse_ears: { tag: 'horse_ears', category: 0, count: 120000 },
  blurry_background: { tag: 'blurry_background', category: 0, count: 300000 },
  floating_hair: { tag: 'floating_hair', category: 0, count: 200000 },
  light_particles: { tag: 'light_particles', category: 0, count: 150000 }
}));
const lookupTag = name => {
  const key = String(name || '').trim().toLowerCase().replace(/^@/, '').replace(/\\/g, '').replace(/[()]/g, '').replace(/\s+/g, '_').replace(/_+$/, '');
  return TAGS.get(key) || null;
};

let koDb = null;
function koreanDb() {
  if (!koDb) {
    koDb = BooruTagDb.createBooruTagDb({
      rootDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gs-golden-')),
      koTagsPath: path.join(__dirname, 'ko-tags.subset.json')
    });
  }
  return koDb;
}

const GENTILDONNA = {
  subjectId: 's1', tag: 'gentildonna_(umamusume)', name: 'Gentildonna', sourceName: '젠틸돈나', copyright: 'umamusume',
  traits: ['brown_hair', 'long_hair', 'animal_ears', 'horse_ears', 'horse_girl', 'horse_tail', 'yellow_eyes', 'hair_ornament'],
  traitSources: []
};
const GANYU = {
  subjectId: 's2', tag: 'ganyu_(genshin_impact)', name: 'Ganyu', sourceName: '감우', copyright: 'genshin_impact',
  traits: ['blue_hair', 'long_hair', 'horns', 'purple_eyes', 'goat_horns'], traitSources: []
};

const ANIMA_REPLY = {
  prompt: 'masterpiece, best quality, score_7, safe, 1girl, solo, sitting, cafe, indoors, window, looking outside, holding cup, coffee, coffee cup, table, brown hair, long hair, horse ears, from above, @wlop, A soft afternoon light falls across the table.',
  negativePrompt: 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, extra fingers'
};
const ANIMA_REPLY_NO_NEG = { prompt: 'masterpiece, best quality, 1girl, solo, rain, night, city, holding umbrella, rainy day, wet hair, school uniform, smile' };

const CASES = [
  // Anima: profiles x replies
  { id: 'anima-base-plain', payload: { kind: 'anima', request: '카페에 앉아 창밖을 바라보며 커피를 마시는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-aesthetic', payload: { kind: 'anima', animaProfile: 'aesthetic', request: '카페에 앉아 창밖을 바라보며 커피를 마시는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-turbo', payload: { kind: 'anima', animaProfile: 'turbo', request: '카페에 앉아 창밖을 바라보며 커피를 마시는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-turbo-b', payload: { kind: 'anima', animaProfile: 'turbo_b', request: '카페에 앉아 창밖을 바라보며 커피를 마시는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-character', payload: { kind: 'anima', request: '젠틸돈나가 카페에 앉아 창밖을 바라보며 커피를 마심' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-user-tags', payload: { kind: 'anima', request: 'gentildonna \\(umamusume\\), straight-on, from above, cowboy shot, crossed legs, fisheye, looking outside, sleepy, 카페에 앉아 창밖을 바라보며 커피를 마심' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-weights-quotes', payload: { kind: 'anima', request: '(crossed legs:1.2), 간판에 "OPEN" 이라고 적힌 카페, score_9, 비 오는 밤' }, reply: ANIMA_REPLY_NO_NEG },
  { id: 'anima-pinned', payload: { kind: 'anima', request: '«gentildonna_(umamusume)»가 비 오는 밤 우산을 들고 서 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY_NO_NEG },
  { id: 'anima-artist', payload: { kind: 'anima', request: '@rella 화풍으로 비 오는 도시의 밤, 우산 든 소녀' }, reply: ANIMA_REPLY_NO_NEG },
  { id: 'anima-mirrored-scores', payload: { kind: 'anima', request: 'score_7, 카페에 앉은 소녀', mirroredAutoScores: ['score_7'] }, reply: ANIMA_REPLY },
  { id: 'anima-no-appearance', payload: { kind: 'anima', appearance: false, request: '젠틸돈나가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-context', payload: { kind: 'anima', request: '아까 그 장면을 밤으로 바꿔줘', context: '사용자: 카페에 앉은 소녀\n어시스턴트: 1girl, cafe' }, reply: ANIMA_REPLY_NO_NEG },
  { id: 'anima-no-clothing-ko', payload: { kind: 'anima', request: '교복 입은 소녀가 비 오는 거리에서 우산을 듬' }, reply: ANIMA_REPLY_NO_NEG },
  // safety x fidelity
  { id: 'anima-mild-strict', payload: { kind: 'anima', safety: 'mild', fidelity: 'strict', request: '카페에 앉은 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-nsfw-creative', payload: { kind: 'anima', safety: 'nsfw', fidelity: 'creative', request: '카페에 앉은 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-explicit-turbo', payload: { kind: 'anima', safety: 'explicit', animaProfile: 'turbo', request: '카페에 앉은 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-creative-aesthetic', payload: { kind: 'anima', fidelity: 'creative', animaProfile: 'aesthetic', request: '카페에 앉은 소녀' }, reply: ANIMA_REPLY_NO_NEG },
  // img2img
  { id: 'anima-image-mode', payload: { kind: 'anima', mode: 'image', request: '수채화 느낌으로 바꿔줘' }, reply: ANIMA_REPLY_NO_NEG },
  // SnapRef legacy modes
  { id: 'anima-snapref-style', payload: { kind: 'anima', snapRefMode: 'style', snapRefAdapter: 'snapref_v2s.safetensors', request: '젠틸돈나가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-snapref-cs', payload: { kind: 'anima', snapRefMode: 'cs', request: '젠틸돈나가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-snapref-char', payload: { kind: 'anima', snapRefMode: 'char', request: '카페에 있는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-snapref-mix-both', payload: { kind: 'anima', snapRefMode: 'mix', snapRefRoles: 'char,style', request: '카페에 있는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-snapref-mix-char', payload: { kind: 'anima', snapRefMode: 'mix', snapRefRoles: 'char', request: '카페에 있는 소녀' }, reply: ANIMA_REPLY },
  { id: 'anima-snapref-mix-style', payload: { kind: 'anima', snapRefMode: 'mix', snapRefRoles: 'style', request: '젠틸돈나가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  // SnapRef v3
  { id: 'anima-snapref-v3-style', payload: { kind: 'anima', snapRefMode: 'style', snapRefRolePolicy: 'v3', snapRefRoles: 'style', request: '젠틸돈나가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-snapref-v3-mix-two', payload: { kind: 'anima', snapRefMode: 'mix', snapRefRolePolicy: 'v3', snapRefRoles: 'char,style', snapRefTwoCharacters: true, snapRefCount: '2girls', request: '젠틸돈나와 감우가 카페에 있음' }, looks: [GENTILDONNA], reply: ANIMA_REPLY },
  { id: 'anima-snapref-v3-unverified', payload: { kind: 'anima', snapRefMode: 'char', snapRefRolePolicy: 'v3', snapRefRoles: 'char', request: '카페에 있는 소녀' }, reply: ANIMA_REPLY },
  // RS sampler paths
  { id: 'anima-rs-scene', payload: { kind: 'anima', rsScene: true, request: '젠틸돈나와 감우가 카페에 있음' }, reply: { prompt: 'cafe, indoors, window, afternoon, gentildonna (umamusume), brown hair, sitting' } },
  { id: 'anima-rs-layout-v1', payload: { kind: 'anima', rsLayout: true, request: '젠틸돈나와 감우가 카페에서 이야기함' }, looks: [GENTILDONNA, GANYU], reply: { people: ['gentildonna (umamusume), 1girl, left, talking, brown hair', 'ganyu (genshin impact), 1girl, right, smile, blue hair'], scene: 'cafe, indoors, window', negativePrompt: 'blurry' } },
  { id: 'anima-rs-layout-v1-short', payload: { kind: 'anima', rsLayout: true, request: '두 사람이 카페에 있음' }, reply: { people: ['1girl, left'], scene: 'cafe' } },
  { id: 'anima-rs-people-v2', payload: { kind: 'anima', rsLayout: true, rsPeopleVersion: 2, request: '젠틸돈나와 감우가 카페에서 이야기함' }, looks: [GENTILDONNA, GANYU],
    reply: body => {
      const system = body.messages.map(item => item.content).join('\n');
      const found = system.match(/subjectId는 다음만 사용합니다: ([^\n.]+)/);
      const ids = found ? found[1].split(',').map(item => item.trim()) : ['s1', 's2'];
      return { people: ids.map((id, i) => ({ subjectId: id, prompt: i ? '1girl, right, smile' : '1girl, left, talking' })), scene: 'cafe, window', negativePrompt: 'blurry' };
    } },
  { id: 'anima-rs-people-v2-image-style', payload: { kind: 'anima', mode: 'image', snapRefMode: 'style', rsLayout: true, rsPeopleVersion: 2, request: '젠틸돈나와 감우가 카페에서 이야기함' }, looks: [GENTILDONNA, GANYU],
    reply: () => ({ people: [{ subjectId: 's1', prompt: '1girl, left' }, { subjectId: 's2', prompt: '1girl, right' }], scene: 'cafe' }) },
  // Writer failures
  { id: 'anima-bad-json', payload: { kind: 'anima', request: '카페에 앉은 소녀' }, raw: 'not json at all' },
  { id: 'anima-empty', payload: { kind: 'anima', request: '' }, reply: ANIMA_REPLY },
  // Other models share the system prompt, request options and messages with Anima.
  { id: 'real', payload: { kind: 'real', request: '비 오는 밤 도시를 걷는 여자, from above' }, reply: { prompt: 'A woman walks through a rainy city at night, seen from above.' } },
  { id: 'qwen', payload: { kind: 'qwen', request: '"OPEN" 간판이 걸린 카페' }, reply: { prompt: 'A cafe with an "OPEN" sign above the door.' } },
  { id: 'moss', payload: { kind: 'moss', request: '카페에 앉은 소녀' }, reply: { prompt: 'A girl sits in a cafe by the window.' } },
  { id: 'moss-snapref', payload: { kind: 'moss', snapRefMode: 'moss', request: '카페에 앉은 소녀' }, reply: { prompt: '1girl sitting in a cafe by the window.' } },
  { id: 'moss-yume', payload: { kind: 'moss', modelName: 'MossYume-v0.2.safetensors', request: '카페에 앉은 소녀' }, reply: { prompt: '1girl, cafe, window' } },
  { id: 'moss-rs-scene', payload: { kind: 'moss', rsScene: true, request: '두 사람이 카페에 있음' }, reply: { prompt: 'A quiet cafe with large windows.' } },
  { id: 'ming-natural', payload: { kind: 'ming', request: '"SALE" 이라고 적힌 포스터' }, reply: { prompt: 'A poster with "SALE" in bold letters.' } },
  { id: 'ming-json', payload: { kind: 'ming', mingFormat: 'json', request: '"SALE" 이라고 적힌 포스터' },
    reply: { canvas_settings: { aspect_ratio: '1:1', ambient_lighting: 'soft', image_style: 'flat' }, layers: [{ description: 'Text "SALE" centered', coordinates: 'cx: 0.500, cy: 0.500, w: 1.000, h: 1.000', hierarchy_and_relation: 'top', color_specs: ['#FFFFFF'] }] } },
  { id: 'ming-layer', payload: { kind: 'ming', mode: 'layer', layers: 3, request: '포스터 레이어 분해' }, reply: { prompt: 'Decompose this image into 3 layers' } },
  { id: 'video', payload: { kind: 'video', request: '비 오는 거리를 걷는 소녀' }, reply: { prompt: 'A girl walks down a rainy street.', audioPrompt: 'rain' } }
];

module.exports = { TAGS, lookupTag, koreanDb, GENTILDONNA, GANYU, ANIMA_REPLY, ANIMA_REPLY_NO_NEG, CASES };
