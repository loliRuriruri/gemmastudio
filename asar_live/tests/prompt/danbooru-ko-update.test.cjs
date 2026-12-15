'use strict';

// In-app Korean tag pack update ("한글 DB" button): polite resumable fetch of danbooru-tag.mephistopheles.moe
// (src/danbooru-ko-fetch.js), verified build, atomic swap into data/danbooru-ko/current, and booru-tag-db
// preferring that pack over the bundled one. Runs against a fake site; nothing here touches the network.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const KoFetch = require(path.join(SRC, 'danbooru-ko-fetch.js'));
const BooruTagDb = require(path.join(SRC, 'booru-tag-db.js'));
const read = file => fs.readFileSync(path.join(SRC, file), 'utf8');
const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

const BUNDLE = 'var x=1;const hn={"Image Composition":{name:"구도",minor_categories:{"Composition & Angle":{korean:"구도 및 앵글"}}},"Pose":{name:"포즈",minor_categories:{"Standing":{korean:"서기"}}}};export{hn};';

function fakeSite({ composition = 1100, pose = 50, failAt = null, rateLimitOnce = false } = {}) {
  const rows = {
    'Image Composition': Array.from({ length: composition }, (_, i) => ({
      english_name: i === 0 ? 'cowboy shot' : `comp tag ${i}`,
      korean_name: i === 0 ? '카우보이 샷' : `구도 태그 ${i}`,
      keyword: i === 0 ? '허벅지 위 구도, 반신 샷' : '',
      major_categories: 'Image Composition',
      minor_categories: 'Composition & Angle',
      count: 100000 - i,
      description: i === 0 ? '허벅지 위 구도' : ''
    })),
    Pose: Array.from({ length: pose }, (_, i) => ({
      english_name: `pose tag ${i}`, korean_name: `자세 ${i}`, keyword: '', major_categories: 'Pose', minor_categories: 'Standing', count: 500 - i, description: ''
    }))
  };
  const calls = [];
  let inFlight = 0;
  let maxInFlight = 0;
  let limited = false;
  const fetchImpl = async (url, init = {}) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      calls.push({ url, body: init.body || '', ua: init.headers?.['User-Agent'] || '' });
      const res = (status, body, text) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body, text: async () => text });
      if (url.endsWith('/')) return res(200, null, '<script type="module" crossorigin src="/assets/index-TEST.js"></script>');
      if (url.includes('/assets/')) return res(200, null, BUNDLE);
      const { major, page } = JSON.parse(init.body);
      if (failAt && failAt.major === major && failAt.page === page) return res(404, null, '');
      if (rateLimitOnce && !limited) { limited = true; return { ...res(429, null, ''), headers: { get: name => (name === 'retry-after' ? '2' : null) } }; }
      return res(200, (rows[major] || []).slice((page - 1) * 50, page * 50));
    } finally {
      inFlight -= 1;
    }
  };
  return { fetchImpl, calls, rows, maxInFlight: () => maxInFlight };
}

function fakeClock() {
  let t = 1_700_000_000_000;
  const waits = [];
  return {
    now: () => t,
    sleep: async ms => { waits.push(ms); t += ms; },
    waits
  };
}

test('fetchAll reads every page one request at a time with a delay, a User-Agent and a page cache', async () => {
  const site = fakeSite();
  const clock = fakeClock();
  const cacheDir = tmp('gs-ko-fetch-');
  const fetcher = KoFetch.createKoTagFetcher({ cacheDir, fetchImpl: site.fetchImpl, sleep: clock.sleep, now: clock.now, delayMs: 1500, jitterMs: 0 });
  const progress = [];
  const res = await fetcher.fetchAll({ onProgress: p => progress.push(p) });
  // 1100 rows -> 22 full pages + 1 empty page; 50 rows -> 1 full page + 1 empty page
  assert.equal(res.pages, 23 + 2);
  assert.equal(res.rows, 1150);
  assert.equal(site.calls.length, 2 + 25, 'index + bundle + one request per page');
  assert.equal(site.maxInFlight(), 1, 'never more than one request in flight');
  assert.ok(site.calls.every(c => c.ua === KoFetch.USER_AGENT));
  assert.equal(clock.waits.length, site.calls.length - 1, 'a wait before every request but the first');
  assert.ok(clock.waits.every(ms => ms >= 1500));
  assert.deepEqual(progress.map(p => p.pagesDone), Array.from({ length: 25 }, (_, i) => i + 1));
  assert.equal(fetcher.status().complete, true);

  // The cache answers a second run without any request.
  const again = fakeSite();
  const second = KoFetch.createKoTagFetcher({ cacheDir, fetchImpl: again.fetchImpl, sleep: clock.sleep, now: clock.now });
  await second.fetchAll();
  assert.equal(again.calls.length, 0);
});

test('the delay can not be set below the polite minimum', async () => {
  const site = fakeSite({ composition: 60, pose: 0 });
  const clock = fakeClock();
  const fetcher = KoFetch.createKoTagFetcher({ cacheDir: tmp('gs-ko-min-'), fetchImpl: site.fetchImpl, sleep: clock.sleep, now: clock.now, delayMs: 10, jitterMs: 0 });
  await fetcher.fetchAll();
  assert.ok(clock.waits.every(ms => ms >= 800), clock.waits.join(','));
});

test('a cancelled run stops between requests and the next run resumes without refetching', async () => {
  const site = fakeSite();
  const clock = fakeClock();
  const cacheDir = tmp('gs-ko-resume-');
  const controller = new AbortController();
  const first = KoFetch.createKoTagFetcher({ cacheDir, fetchImpl: site.fetchImpl, sleep: clock.sleep, now: clock.now, signal: controller.signal });
  await assert.rejects(first.fetchAll({ onProgress: p => { if (p.pagesDone === 5) controller.abort(); } }), err => err.name === 'AbortError');
  const fetchedBefore = site.calls.filter(c => c.url.endsWith('/api/data')).length;
  assert.equal(fetchedBefore, 5);
  assert.equal(first.status().complete, false);

  const resumed = fakeSite();
  const second = KoFetch.createKoTagFetcher({ cacheDir, fetchImpl: resumed.fetchImpl, sleep: clock.sleep, now: clock.now });
  await second.fetchAll();
  const pagesAsked = resumed.calls.filter(c => c.url.endsWith('/api/data')).map(c => JSON.parse(c.body));
  assert.equal(pagesAsked.length, 25 - 5);
  assert.deepEqual(pagesAsked[0], { major: 'Image Composition', page: 6 });
  assert.equal(second.status().complete, true);
});

test('429 waits for Retry-After; other HTTP errors stop the run', async () => {
  const clock = fakeClock();
  const limited = fakeSite({ composition: 10, pose: 0, rateLimitOnce: true });
  const ok = KoFetch.createKoTagFetcher({ cacheDir: tmp('gs-ko-429-'), fetchImpl: limited.fetchImpl, sleep: clock.sleep, now: clock.now, jitterMs: 0 });
  await ok.fetchAll();
  assert.ok(clock.waits.includes(2000), 'Retry-After: 2 honoured');

  const broken = fakeSite({ failAt: { major: 'Pose', page: 1 } });
  const bad = KoFetch.createKoTagFetcher({ cacheDir: tmp('gs-ko-404-'), fetchImpl: broken.fetchImpl, sleep: clock.sleep, now: clock.now });
  await assert.rejects(bad.fetchAll(), /HTTP 404 for Pose page 1/);
});

test('build refuses a partial download and writes a pack that verifies against its manifest', async () => {
  const site = fakeSite();
  const clock = fakeClock();
  const cacheDir = tmp('gs-ko-build-');
  const fetcher = KoFetch.createKoTagFetcher({ cacheDir, fetchImpl: site.fetchImpl, sleep: clock.sleep, now: clock.now });
  await fetcher.fetchAll({ major: 'Image Composition' });
  const out = tmp('gs-ko-out-');
  assert.throws(() => fetcher.build(out, { requireFull: true }), /not complete/);
  assert.deepEqual(fs.readdirSync(out), [], 'nothing written');

  await fetcher.fetchAll();
  assert.throws(() => fetcher.build(out, { requireFull: true, minTags: 5000 }), /only 1150 tags/);
  const manifest = fetcher.build(out, { requireFull: true, minTags: 1000 });
  assert.equal(manifest.coverage, 'full');
  assert.equal(manifest.tagCount, 1150);
  assert.deepEqual(manifest.tagsPerMajor, { 'Image Composition': 1100, Pose: 50 });
  assert.equal(KoFetch.verifyPackDir(out).ok, true);
  const pack = BooruTagDb.parseKoreanTagPack(fs.readFileSync(path.join(out, 'ko-tags.json'), 'utf8'));
  assert.equal(pack.get('cowboy_shot').ko, '카우보이 샷');
  assert.equal(pack.get('cowboy_shot').koGroup, '구도 및 앵글');
  assert.ok(pack.get('cowboy_shot').koKeywords.includes('반신 샷'));
  assert.equal(fs.readdirSync(out).filter(f => f.includes('.tmp-')).length, 0, 'no temp files left');

  fs.appendFileSync(path.join(out, 'ko-tags.json'), ' ');
  assert.equal(KoFetch.verifyPackDir(out).reason, 'hash-mismatch');
});

test('the maintenance script and the app share one fetch/build module', () => {
  const script = fs.readFileSync(path.join(ROOT, 'scripts', 'fetch-danbooru-ko-tags.cjs'), 'utf8');
  assert.match(script, /require\('\.\.\/src\/danbooru-ko-fetch\.js'\)/);
  assert.match(script, /--refresh/);
  assert.ok(!/api\/data/.test(script.replace(/\/\/[^\n]*/g, '')), 'no second copy of the fetch code');
  assert.match(read('main.js'), /const DanbooruKoFetch = require\('\.\/danbooru-ko-fetch'\);/);
});

function writePack(dir, tags, coverage = 'full') {
  fs.mkdirSync(dir, { recursive: true });
  const body = Buffer.from(JSON.stringify({ schema: 1, groups: {}, tags }) + '\n');
  fs.writeFileSync(path.join(dir, 'ko-tags.json'), body);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ coverage, localSha256: crypto.createHash('sha256').update(body).digest('hex'), builtAt: '2027-01-02T03:04:05.000Z', sourceRevision: 'fetched 2027-01-02' }));
}

test('booru-tag-db prefers a verified user-data pack, falls back to the bundled one, and reloads on demand', () => {
  const bundledDir = tmp('gs-ko-bundled-');
  writePack(bundledDir, [['cowboy_shot', '카우보이 샷', [], '', '', 10, '']]);
  const userDir = path.join(tmp('gs-ko-user-'), 'current');
  const make = () => BooruTagDb.createBooruTagDb({ rootDir: tmp('gs-ko-root-'), koTagsPath: path.join(bundledDir, 'ko-tags.json'), koTagsUserDir: userDir });

  const noUser = make();
  assert.equal(noUser.status().koPack.source, 'bundled');

  writePack(userDir, [['cowboy_shot', '카우보이 샷', [], '', '', 10, ''], ['new_tag', '새 태그', [], '', '', 5, '']]);
  const withUser = make();
  assert.equal(withUser.status().koPack.source, 'user');
  assert.equal(withUser.status().koPack.tagCount, 2);
  assert.equal(withUser.status().koPack.builtAt, '2027-01-02T03:04:05.000Z');
  assert.equal(withUser.search('새 태그').items[0].tag, 'new_tag');

  fs.appendFileSync(path.join(userDir, 'ko-tags.json'), ' ');
  assert.equal(make().status().koPack.source, 'bundled', 'a tampered pack is ignored');

  writePack(userDir, [['x', '엑스', [], '', '', 1, '']], 'partial');
  assert.equal(make().status().koPack.source, 'bundled', 'a partial pack is ignored');

  // reloadKoPack picks up a pack written after the first load.
  fs.rmSync(userDir, { recursive: true, force: true });
  const live = make();
  assert.equal(live.status().koPack.source, 'bundled');
  writePack(userDir, [['cowboy_shot', '카우보이 샷', [], '', '', 10, ''], ['later_tag', '나중 태그', [], '', '', 3, '']]);
  assert.equal(live.status().koPack.source, 'bundled', 'cached until reloaded');
  assert.equal(live.reloadKoPack().koPack.source, 'user');
  assert.equal(live.search('나중 태그').items[0].tag, 'later_tag');
});

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `${startMarker} .. ${endMarker}`);
  return source.slice(start, end);
}

function updateHarness(siteOptions = {}) {
  const main = read('main.js');
  const block = sliceBetween(main, 'const koTagsUpdateRoot = ', "ipcMain.handle('booru-db:ko-status'");
  const dataDir = tmp('gs-ko-data-');
  const site = fakeSite(siteOptions);
  const clock = fakeClock();
  const events = [];
  const logs = [];
  const booruTagDb = BooruTagDb.createBooruTagDb({
    rootDir: tmp('gs-ko-root-'),
    koTagsPath: path.join(SRC, 'danbooru-ko', 'ko-tags.json'),
    koTagsUserDir: path.join(dataDir, 'danbooru-ko', 'current')
  });
  const ctx = {
    fs, path, Date, AbortController, JSON, Math, Number, String, Error,
    __dirname: SRC,
    dataDir,
    booruTagDb,
    emit: (channel, payload) => events.push({ channel, payload }),
    appendServerLog: msg => logs.push(msg),
    DanbooruKoFetch: {
      ...KoFetch,
      createKoTagFetcher: opts => KoFetch.createKoTagFetcher({ ...opts, fetchImpl: site.fetchImpl, sleep: clock.sleep, now: clock.now })
    }
  };
  vm.createContext(ctx);
  vm.runInContext(`${block}\nthis.run = runKoTagsUpdate; this.snapshot = koTagsUpdateSnapshot; this.cancel = () => koTagsUpdateController && koTagsUpdateController.abort();`, ctx);
  return { ctx, dataDir, site, events, logs, booruTagDb };
}

test('the app update swaps in only a verified complete pack and keeps the previous one', async () => {
  const h = updateHarness();
  const root = path.join(h.dataDir, 'danbooru-ko');
  await h.ctx.run();
  const snap = h.ctx.snapshot();
  assert.equal(snap.state, 'done', snap.message);
  assert.equal(snap.percent, 100);
  assert.equal(KoFetch.verifyPackDir(path.join(root, 'current')).ok, true);
  assert.equal(fs.existsSync(path.join(root, 'staging')), false, 'page cache removed after success');
  assert.equal(fs.existsSync(path.join(root, 'next')), false);
  assert.equal(h.booruTagDb.status().koPack.source, 'user');
  assert.equal(h.booruTagDb.status().koPack.tagCount, 1150);
  const progress = h.events.filter(e => e.channel === 'booru-db:ko-progress').map(e => e.payload);
  assert.ok(progress.some(p => p.state === 'running' && p.pagesDone > 0 && p.percent >= 0));
  assert.ok(progress.some(p => p.state === 'building'));
  assert.equal(progress.at(-1).state, 'done');

  // A second update moves the first pack to previous.
  const firstSha = JSON.parse(fs.readFileSync(path.join(root, 'current', 'manifest.json'), 'utf8')).localSha256;
  await h.ctx.run();
  assert.equal(h.ctx.snapshot().state, 'done');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'previous', 'manifest.json'), 'utf8')).localSha256, firstSha);
});

test('a failed or cancelled app update leaves the current pack untouched and keeps the cache to resume', async () => {
  const failing = updateHarness({ failAt: { major: 'Pose', page: 1 } });
  await failing.ctx.run();
  const failed = failing.ctx.snapshot();
  assert.equal(failed.state, 'error');
  assert.match(failed.message, /업데이트 실패: HTTP 404/);
  assert.equal(fs.existsSync(path.join(failing.dataDir, 'danbooru-ko', 'current')), false);
  assert.equal(failing.booruTagDb.status().koPack.source, 'bundled');
  assert.ok(fs.existsSync(path.join(failing.dataDir, 'danbooru-ko', 'staging', 'taxonomy.json')), 'cache kept for the next try');

  const cancelling = updateHarness();
  cancelling.ctx.emit = (channel, payload) => {
    if (payload.pagesDone === 3) cancelling.ctx.cancel();
  };
  await cancelling.ctx.run();
  const cancelled = cancelling.ctx.snapshot();
  assert.equal(cancelled.state, 'cancelled');
  assert.match(cancelled.message, /이어서 받습니다/);
  assert.equal(fs.existsSync(path.join(cancelling.dataDir, 'danbooru-ko', 'current')), false);
});

test('the update runs only from the IPC handler, never at startup, and the UI asks before starting', () => {
  const main = read('main.js');
  const calls = main.match(/(?<!function )runKoTagsUpdate\(\)/g) || [];
  assert.equal(calls.length, 1, 'one call site');
  assert.match(main, /ipcMain\.handle\('booru-db:ko-update', \(\) => \{\s*if \(!koTagsUpdateController\) runKoTagsUpdate\(\);/);
  assert.match(main, /ipcMain\.handle\('booru-db:ko-cancel'/);
  assert.match(main, /ipcMain\.handle\('booru-db:ko-reset'/);
  assert.match(main, /koTagsUserDir: path\.join\(dataDir, 'danbooru-ko', 'current'\)/);
  assert.match(main, /fetcher\.build\(nextDir, \{ requireFull: true, minTags: 1000/);

  const preload = read('preload.js');
  for (const name of ['koStatus', 'koUpdate', 'koCancel', 'koReset']) assert.match(preload, new RegExp(`${name}: \\(\\) => ipcRenderer\\.invoke\\('booru-db:ko-`));
  assert.match(preload, /onKoProgress: callback => subscribe\('booru-db:ko-progress', callback\)/);

  assert.match(read('index.html'), /id="creatorKoTagDbBtn"[^>]*>한글 DB<\/button>/);
  const renderer = read('renderer.js');
  const handler = sliceBetween(renderer, "$('#creatorKoTagDbBtn')?.addEventListener('click'", '// Creator content-rating selector');
  assert.ok(handler.indexOf('window.confirm(ask)') < handler.indexOf('api.koUpdate()'), 'asks before starting');
  assert.match(handler, /if \(koTagDbUpdate\?\.running\) \{[\s\S]*?api\.koCancel\(\)/);
});

test('the Korean DB button shows the pack, the progress and the cancel hint', () => {
  const renderer = read('renderer.js');
  const btn = { textContent: '', classList: { on: new Set(), toggle(name, value) { if (value) this.on.add(name); else this.on.delete(name); } }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const ctx = { document: { getElementById: id => (id === 'creatorKoTagDbBtn' ? btn : null) } };
  vm.createContext(ctx);
  vm.runInContext(`let koTagDbPack = null; let koTagDbUpdate = null;\n${sliceBetween(renderer, 'function renderKoTagDbButton()', 'function applyKoTagDbProgress')}\nthis.render = (p, u) => { koTagDbPack = p; koTagDbUpdate = u; renderKoTagDbButton(); };`, ctx);

  ctx.render({ loaded: true, tagCount: 47912, source: 'bundled', sourceRevision: 'fetched 2026-12-15' }, { state: 'idle' });
  assert.equal(btn.textContent, '한글 DB 47.9K');
  assert.match(btn.attrs['data-hover-help'], /앱에 포함된 팩: 한글 태그 47,912개 · 2026-12-15 기준/);

  ctx.render({ loaded: true, tagCount: 47912, source: 'user', builtAt: '2027-01-02T00:00:00Z' }, { state: 'running', running: true, percent: 42, pagesDone: 420, pagesEstimate: 1000, major: 'Pose' });
  assert.equal(btn.textContent, '한글 DB 42%');
  assert.ok(btn.classList.on.has('is-running'));
  assert.match(btn.attrs['data-hover-help'], /받는 중: 420 \/ 약 1,000페이지 \(Pose\)\. 다시 누르면 취소합니다\./);

  ctx.render({ loaded: true, tagCount: 48000, source: 'user', builtAt: '2027-01-02T00:00:00Z' }, { state: 'done', running: false });
  assert.match(btn.attrs['data-hover-help'], /앱에서 업데이트한 팩: 한글 태그 48,000개 · 2027-01-02 기준/);
  assert.match(btn.attrs['data-hover-help'], /Shift를 누른 채 누르면 앱에 포함된 팩으로 되돌립니다/);
});
