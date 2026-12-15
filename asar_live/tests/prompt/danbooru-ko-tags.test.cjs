'use strict';

// Korean Danbooru tag pack (danbooru-tag.mephistopheles.moe -> src/danbooru-ko/ko-tags.json):
// Korean names/keywords/groups merged into booru-tag-db, used by Korean search and given to the
// writer model as hints during natural-language conversion.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const FIXTURE = path.join(__dirname, 'fixtures', 'danbooru-ko');
const BooruTagDb = require(path.join(SRC, 'booru-tag-db.js'));

function tempDb(csvLines, packPath = path.join(FIXTURE, 'ko-tags.json')) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-ko-'));
  if (csvLines) {
    fs.mkdirSync(path.join(root, 'active'));
    fs.writeFileSync(path.join(root, 'active', 'danbooru-tags.csv'), csvLines.join('\n'));
  }
  return BooruTagDb.createBooruTagDb({ rootDir: root, koTagsPath: packPath });
}

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  let paren = 0;
  let body = -1;
  for (let i = source.indexOf('(', start); i < source.length; i += 1) {
    if (source[i] === '(') paren += 1;
    else if (source[i] === ')' && --paren === 0) { body = source.indexOf('{', i); break; }
  }
  let depth = 0;
  for (let i = body; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`${name} not closed`);
}

test('fixture pack is byte-exact against its manifest and parses in both pack and site-row form', () => {
  const bytes = fs.readFileSync(path.join(FIXTURE, 'ko-tags.json'));
  const manifest = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'manifest.json'), 'utf8'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), manifest.localSha256);
  assert.equal(manifest.sourceUrl, 'https://danbooru-tag.mephistopheles.moe');
  assert.equal(bytes.includes(0x0d), false, 'LF only');

  const pack = BooruTagDb.parseKoreanTagPack(bytes.toString('utf8'));
  assert.equal(pack.size, 10);
  const cowboy = pack.get('cowboy_shot');
  assert.equal(cowboy.ko, '카우보이 샷');
  assert.equal(cowboy.koGroup, '구도 및 앵글');
  assert.ok(cowboy.koKeywords.includes('허벅지 위 구도'));
  assert.equal(pack.get('star_(symbol)').ko, '별 기호');

  const siteRows = BooruTagDb.parseKoreanTagPack([
    { english_name: 'from behind', korean_name: '뒷모습', keyword: '뒤태, 백샷', major_categories: 'Image Composition', minor_categories: 'Composition & Angle', count: 344479, description: '등 뒤에서 본 구도' },
    { english_name: 'my tag', korean_name: '내 태그', is_custom: true },
    { english_name: 'no korean', korean_name: 'no korean' }
  ]);
  assert.deepEqual([...siteRows.keys()], ['from_behind']);
  assert.deepEqual(siteRows.get('from_behind').koKeywords, ['뒷모습', '뒤태', '백샷']);
});

test('the pack fills Korean fields without overriding hand-written terms; missing tags are appended', () => {
  const extra = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gs-kopack-')), 'ko-tags.json');
  fs.writeFileSync(extra, JSON.stringify({
    schema: 1,
    groups: { Backgrounds: { ko: '배경', minors: { Outdoor: '야외' } } },
    tags: [
      ['beach', '바닷가 풍경', ['모래사장'], 'Backgrounds', 'Outdoor', 999, '바닷가'],
      ['cowboy_shot', '카우보이 샷', ['허벅지 위 구도'], 'Image Composition', 'Composition & Angle', 898304, '허벅지 위']
    ]
  }));
  const db = tempDb(['beach,0,300000,""', 'cowboy_shot,0,898304,""', 'solo,0,5000000,""'], extra);
  const loaded = db.ensureLoaded();
  const beach = loaded.byTag.get('beach');
  assert.equal(beach.ko, '해변', 'KOREAN_GENERAL_TERMS keeps priority');
  assert.ok(beach.koKeywords.includes('바닷가 풍경') && beach.koKeywords.includes('모래사장'));
  assert.equal(beach.koGroup, '야외');
  assert.equal(loaded.byTag.get('cowboy_shot').ko, '카우보이 샷');
  const st = db.status().koPack;
  assert.equal(st.loaded, true);
  assert.equal(st.tagCount, 2);
  assert.equal(st.merged, 2);
  assert.equal(st.added, 0);

  const appended = tempDb(['solo,0,5000000,""']);
  assert.equal(appended.status().koPack.added, 10);
  assert.equal(appended.lookupTag('from behind').tag, 'from_behind');

  const missing = tempDb(['solo,0,5000000,""'], path.join(os.tmpdir(), 'gs-no-such-pack.json'));
  assert.equal(missing.status().koPack.loaded, false);
  assert.equal(missing.status().rowCount, 1);
});

test('Korean search finds tags by Korean name and keyword and returns the group and description', () => {
  const db = tempDb(['solo,0,5000000,""']);
  const exact = db.search('카우보이 샷').items;
  assert.equal(exact[0].tag, 'cowboy_shot');
  assert.equal(exact[0].matchedVia, 'ko-exact');
  assert.equal(exact[0].koGroup, '구도 및 앵글');
  assert.match(exact[0].koDesc, /허벅지 위/);
  assert.equal(db.search('뒤태').items[0].tag, 'from_behind');
  assert.equal(db.search('치비').items[0].tag, 'chibi');
  assert.equal(db.search('모노톤').items.length, 2, 'shared keyword finds monochrome and greyscale');
});

test('koreanHints maps Korean words of a request to tags at word starts, with particles, longest first', () => {
  const db = tempDb(['solo,0,5000000,""']);
  const hints = request => db.koreanHints(request).items.map(item => `${item.term}=${item.tag}`);
  assert.deepEqual(
    hints('카우보이 샷으로 그린 젠틸돈나, 흑백 만화 느낌, 별 모양 장식, 뒷모습'),
    ['카우보이 샷=cowboy_shot', '흑백 만화=greyscale', '별 모양=star_(symbol)', '뒷모습=from_behind']
  );
  // no hit inside another word ('사인' in '디자인'), and noise tags such as signature are never hinted
  assert.deepEqual(hints('디자인 포스터에 사인'), []);
  // a term followed by something that is not a particle is not a match ('전신주' is a utility pole)
  assert.deepEqual(hints('전신주 옆에 서 있는 소녀'), []);
  assert.deepEqual(hints('전신이 보이게'), ['전신=full_body']);
  assert.deepEqual(hints('a girl, full body'), []);
  assert.equal(db.koreanHints('상반신, 전신, 측면, 뒷모습, 흑백, 치비', { limit: 3 }).items.length, 3);
});

test('main.js loads the bundled pack and gives the hints to the writer model (not for video)', () => {
  const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  assert.match(main, /koTagsPath: path\.join\(__dirname, 'danbooru-ko', 'ko-tags\.json'\)/);
  assert.match(main, /const koTagHintText = typeof creatorKoreanTagHints === 'function' \? creatorKoreanTagHints\(request, kind\) : '';/);
  const core = fs.readFileSync(path.join(SRC, 'anima-prompt-core.js'), 'utf8');
  assert.match(main, /AnimaPromptCore\.userMessages\(\{ context, request, appearanceText, koTagHintText \}\)/);
  assert.match(core, /\+ \(koTagHintText \? `\\n\\n\$\{koTagHintText\}` : ''\) \}/);
  assert.ok(!/fetch-danbooru-ko-tags/.test(main.replace(/\/\/[^\n]*/g, '')), 'the app never runs the fetch tool');

  const db = tempDb(['solo,0,5000000,""']);
  const ctx = { booruTagDb: db, AnimaPromptCore: require(path.join(SRC, 'anima-prompt-core.js')) };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(main, 'creatorKoreanTagHints')}; this.fn = creatorKoreanTagHints;`, ctx);
  const anima = ctx.fn('카우보이 샷으로 그린 소녀, 뒷모습', 'anima');
  assert.match(anima, /^Danbooru tags for Korean words in this request \(Use these Danbooru tags/);
  assert.match(anima, /- 카우보이 샷 → cowboy shot \(구도 및 앵글\)/);
  assert.match(anima, /- 뒷모습 → from behind/);
  assert.match(ctx.fn('카우보이 샷', 'moss'), /model's own English wording/);
  assert.equal(ctx.fn('카우보이 샷', 'video'), '');
  assert.equal(ctx.fn('a cowboy shot', 'anima'), '');
  ctx.booruTagDb = { koreanHints() { throw new Error('broken'); } };
  assert.equal(ctx.fn('카우보이 샷', 'anima'), '', 'a broken pack never blocks conversion');
});

test('autocomplete shows the Korean group and description', () => {
  const ac = fs.readFileSync(path.join(SRC, 'booru-autocomplete.js'), 'utf8');
  assert.match(ac, /item\.koGroup \? `\$\{item\.ko\} · \$\{item\.koGroup\}` : item\.ko/);
  assert.match(ac, /if \(item\.koDesc\) row\.title = item\.koDesc;/);
});

test('bundled pack (when built) matches its manifest and covers the site', t => {
  const packPath = path.join(SRC, 'danbooru-ko', 'ko-tags.json');
  assert.ok(fs.existsSync(path.join(SRC, 'danbooru-ko', 'NOTICE.md')));
  assert.equal(fs.readFileSync(path.join(SRC, 'danbooru-ko', '.gitattributes'), 'utf8').trim(), '* -text');
  if (!fs.existsSync(packPath)) {
    t.skip('src/danbooru-ko/ko-tags.json not built yet (run scripts/fetch-danbooru-ko-tags.cjs fetch, then build)');
    return;
  }
  const bytes = fs.readFileSync(packPath);
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'danbooru-ko', 'manifest.json'), 'utf8'));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), manifest.localSha256);
  assert.equal(manifest.coverage, 'full');
  const pack = BooruTagDb.parseKoreanTagPack(bytes.toString('utf8'));
  assert.equal(pack.size, manifest.tagCount);
  assert.ok(pack.size > 1000);
  assert.equal(pack.get('cowboy_shot')?.ko, '카우보이 샷');
});

test('ordinary words the pack lists as character names give no character hint', t => {
  const packPath = path.join(SRC, 'danbooru-ko', 'ko-tags.json');
  if (!fs.existsSync(packPath)) {
    t.skip('src/danbooru-ko/ko-tags.json not built yet');
    return;
  }
  const db = tempDb(null, packPath);
  // No tag list here: the pack's own group says which tags are characters.
  const characters = text => db.koreanHints(text).items.filter(item => item.koGroup === '캐릭터').map(item => item.tag);
  // A librarian, a doctor, an admiral, spring and an archer: not nugget_(project_moon), dottore, ...
  for (const text of ['안경 쓴 사서가 책을 읽음', '박사가 실험실에서 실험함', '제독이 배 위에 서 있음', '봄이 오는 들판', '아처가 활을 쏨']) {
    assert.deepEqual(characters(text), [], text);
  }
  // Characters named by their own names still hint.
  assert.deepEqual(characters('감우와 푸리나가 웃음'), ['ganyu_(genshin_impact)', 'furina_(genshin_impact)']);
  assert.deepEqual(characters('젠틸돈나가 달림'), ['gentildonna_(umamusume)']);
});
