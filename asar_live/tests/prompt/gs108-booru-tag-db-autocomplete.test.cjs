'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const SRC = path.resolve(__dirname, '..', '..', 'src');
const BooruTagDb = require(path.join(SRC, 'booru-tag-db.js'));
const BooruAutoComplete = require(path.join(SRC, 'booru-autocomplete.js'));

const SAMPLE_HDIFFUSION = [
  '1girl,0,8627475,"sole_female,1girls"',
  'solo,0,7233576,"female_solo"',
  'long_hair,0,6379685,"lh,longhair"',
  'swimsuit,0,512000,"bathingsuit"',
  'lying_on_back,0,145000,"on_back,lying_back"',
  'score_7,5,210000,""',
  'gentildonna_(umamusume),4,12500,""',
  'umamusume,3,480000,"uma_musume"',
  'wlop,1,42000,""',
  'artist_name_(circle),1,1500,""'
].join('\n');

const SAMPLE_CHARS = [
  'hatsune miku,4,148793,"[캐릭터 > 하츠네 미쿠] 버추얼 싱어. 키워드: <캐릭터>, 하츠네 미쿠, 미쿠"',
  'gentildonna (umamusume),4,12500,"[캐릭터 > 젠틸돈나] 우마무스메. 키워드: <우마무스메>, 젠틸돈나, 부인"'
].join('\n');

test('BooruTagDb parses HDiffusion CSV, merges Korean characters & general terms, and ranks matches', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'booru-db-'));
  try {
    const rootDir = path.join(tmp, 'prompt-v2', 'danbooru-tags');
    const activeDir = path.join(rootDir, 'active');
    fs.mkdirSync(activeDir, { recursive: true });
    fs.writeFileSync(path.join(activeDir, 'danbooru-tags.csv'), SAMPLE_HDIFFUSION, 'utf8');
    fs.writeFileSync(path.join(activeDir, 'manifest.json'), JSON.stringify({ versionDate: '2026-12-13', filename: 'danbooru-2026-12-13.csv' }), 'utf8');
    const charCsv = path.join(tmp, 'danbooru-characters.csv');
    fs.writeFileSync(charCsv, SAMPLE_CHARS, 'utf8');

    const db = BooruTagDb.createBooruTagDb({ rootDir, charactersCsvPath: charCsv });
    const st = db.status();
    assert.equal(st.dbSource, 'hdiffusion-local');
    assert.equal(st.versionDate, '2026-12-13');
    assert.equal(st.rowCount, 11);

    // Korean general prompt term lookup
    const swim = db.search('수영복');
    assert.equal(swim.items[0].tag, 'swimsuit');
    assert.equal(swim.items[0].ko, '수영복');

    // Korean character lookup
    const genti = db.search('젠틸돈나');
    assert.equal(genti.items[0].tag, 'gentildonna_(umamusume)');
    assert.equal(genti.items[0].category, 4);

    // Alias lookup with spaces
    const aliasHit = db.search('sole female');
    assert.equal(aliasHit.items[0].tag, '1girl');

    // Space/underscore insensitive prefix match
    const lyingHit = db.search('lying on');
    assert.equal(lyingHit.items[0].tag, 'lying_on_back');

    // Artist @ search restricts to category 1 and marks @ prefix
    const artistHit = db.search('@wl');
    assert.equal(artistHit.items.length, 1);
    assert.equal(artistHit.items[0].tag, 'wlop');
    assert.equal(artistHit.items[0].insertPrefix, '@');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BooruTagDb falls back to WD selected_tags and updates atomically from mocked HuggingFace API', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'booru-upd-'));
  try {
    const wdPath = path.join(tmp, 'selected_tags.csv');
    fs.writeFileSync(wdPath, 'tag_id,name,category,count\n1,general,9,999\n2,swimsuit,0,50000\n', 'utf8');
    const rootDir = path.join(tmp, 'danbooru-tags');
    const db = BooruTagDb.createBooruTagDb({ rootDir, fallbackTagsCsvPath: wdPath });
    assert.equal(db.status().dbSource, 'wd-fallback');
    assert.equal(db.search('수영복').items[0].tag, 'swimsuit');

    const payloadBuf = Buffer.from(SAMPLE_HDIFFUSION, 'utf8');
    const expectedSha = crypto.createHash('sha256').update(payloadBuf).digest('hex').toUpperCase();
    const mockFetch = async url => {
      if (String(url).includes('/tree/main')) {
        return {
          ok: true,
          status: 200,
          json: async () => ([
            { path: 'danbooru-2026-12-10.csv', size: 100 },
            { path: 'danbooru-2026-12-13.csv', size: payloadBuf.length }
          ])
        };
      }
      if (String(url).includes('danbooru-2026-12-13.csv')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => payloadBuf
        };
      }
      return { ok: false, status: 404 };
    };

    const chk = await db.checkForUpdate(mockFetch);
    assert.equal(chk.ok, true);
    assert.equal(chk.latestDate, '2026-12-13');
    assert.equal(chk.updateAvailable, true);

    // Reject too-small CSV without overwriting
    const badRes = await db.updateFromHuggingFace({ fetchImpl: mockFetch, minRows: 500 });
    assert.equal(badRes.ok, false);
    assert.equal(db.status().dbSource, 'wd-fallback');

    const okRes = await db.updateFromHuggingFace({ fetchImpl: mockFetch, minRows: 5 });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.updated, true);
    assert.equal(okRes.dbSource, 'hdiffusion-local');
    assert.equal(okRes.sha256, expectedSha);
    assert.equal(okRes.versionDate, '2026-12-13');

    const secondChk = await db.checkForUpdate(mockFetch);
    assert.equal(secondChk.updateAvailable, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('BooruAutoComplete token extraction and Anima/MOSS formatting preserve syntax rules', () => {
  // Basic token after comma
  const t1 = BooruAutoComplete.extractActiveToken('1girl, swim', 11);
  assert.deepEqual({ start: t1.start, end: t1.end, query: t1.query, artistMode: t1.artistMode }, {
    start: 7, end: 11, query: 'swim', artistMode: false
  });

  // Skip inside quotes
  assert.equal(BooruAutoComplete.extractActiveToken('1girl, "swim', 12), null);

  // Skip while typing numeric weight after colon
  assert.equal(BooruAutoComplete.extractActiveToken('(swimsuit:1.', 12), null);

  // @artist triggers at 1+ chars
  const art = BooruAutoComplete.extractActiveToken('1girl, @w', 9);
  assert.equal(art.query, '@w');
  assert.equal(art.artistMode, true);

  // Format insertions for Anima vs MOSS
  assert.equal(
    BooruAutoComplete.formatInsertion({ tag: 'gentildonna_(umamusume)', display: 'gentildonna (umamusume)', category: 4 }, { kind: 'anima', afterText: '' }),
    'gentildonna \\(umamusume\\), '
  );
  assert.equal(
    BooruAutoComplete.formatInsertion({ tag: 'artist_name_(circle)', display: 'artist name (circle)', category: 1 }, { kind: 'anima', artistMode: true, afterText: '' }),
    '@artist name \\(circle\\), '
  );
  assert.equal(
    BooruAutoComplete.formatInsertion({ tag: 'score_7', display: 'score_7', category: 5 }, { kind: 'anima', afterText: ', 1girl' }),
    'score_7'
  );
  assert.equal(
    BooruAutoComplete.formatInsertion({ tag: 'long_hair', display: 'long hair', category: 0 }, { kind: 'moss', afterText: '' }),
    'long hair, '
  );

  assert.equal(BooruAutoComplete.formatPostCount(8627475), '8.6M');
  assert.equal(BooruAutoComplete.formatPostCount(148793), '148.8K');
  assert.equal(BooruAutoComplete.formatPostCount(850), '850');
});

test('Phase 1 UI & IPC wiring present in index.html, preload.js, main.js, renderer.js', () => {
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const preload = fs.readFileSync(path.join(SRC, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(SRC, 'renderer.js'), 'utf8');

  assert.equal(html.includes('id="creatorBooruAutocompleteToggle"'), true);
  assert.equal(html.includes('id="creatorBooruDbUpdateBtn"'), true);
  assert.equal(html.includes('src="booru-autocomplete.js"'), true);
  assert.equal(preload.includes("ipcRenderer.invoke('booru-db:search'"), true);
  assert.equal(main.includes("ipcMain.handle('booru-db:update'"), true);
  assert.equal(renderer.includes('BooruAutoComplete.init'), true);
});
