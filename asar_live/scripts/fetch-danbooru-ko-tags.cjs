'use strict';
// Builds src/danbooru-ko/ko-tags.json (Korean names, keywords, categories and descriptions of
// Danbooru tags) from https://danbooru-tag.mephistopheles.moe/ ("단보루 태그툴").
//
// The site publishes no dump and no repository that we could find, so this script reads the same
// paged endpoint its own web page uses (POST /api/data {major, page}, 50 tags per page) - politely:
//   * one request at a time, DELAY_MS (+ jitter) between requests, a clear User-Agent;
//   * every page is cached under scripts/.cache/danbooru-ko/ and never fetched again (resumable:
//     run it again after an interruption and it continues where it stopped);
//   * it stops after repeated errors instead of hammering the server.
// It is a maintenance tool: the app never calls the site. Run it by hand, then commit the built file.
//
// Usage:
//   node scripts/fetch-danbooru-ko-tags.cjs fetch [--major "Pose"] [--max-pages N] [--delay 1500]
//   node scripts/fetch-danbooru-ko-tags.cjs build
//   node scripts/fetch-danbooru-ko-tags.cjs status

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SITE = 'https://danbooru-tag.mephistopheles.moe';
const API = `${SITE}/api`;
const PAGE_SIZE = 50;
const UA = 'GemmaStudio-tagdata/1.0 (personal project; one request at a time)';
const ROOT = path.join(__dirname, '..');
const CACHE = path.join(__dirname, '.cache', 'danbooru-ko');
const OUT_DIR = path.join(ROOT, 'src', 'danbooru-ko');

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const opt = name => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const DELAY_MS = Math.max(800, Number(opt('delay')) || 1500);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pageFile = (major, page) => path.join(CACHE, slug(major), `p${String(page).padStart(4, '0')}.json`);

let lastRequestAt = 0;
async function politeFetch(url, init = {}) {
  const wait = lastRequestAt + DELAY_MS + Math.floor(Math.random() * 400) - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  return fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
}

// The category table (major -> Korean name, minors -> Korean name/description) lives in the
// site's JS bundle as an object literal `hn={"Image Composition":{name:..., ...}}`.
async function loadTaxonomy() {
  const cached = path.join(CACHE, 'taxonomy.json');
  if (fs.existsSync(cached)) return JSON.parse(fs.readFileSync(cached, 'utf8'));
  const html = await (await politeFetch(`${SITE}/`)).text();
  const m = /src="(\/assets\/index-[^"]+\.js)"/.exec(html);
  if (!m) throw new Error('bundle script not found in index.html');
  const js = await (await politeFetch(`${SITE}${m[1]}`)).text();
  const start = js.indexOf('{"Image Composition":');
  if (start < 0) throw new Error('category table not found in bundle');
  let depth = 0;
  let end = -1;
  for (let i = start; i < js.length; i += 1) {
    const ch = js[i];
    if (ch === '"') {
      i += 1;
      while (i < js.length && js[i] !== '"') i += js[i] === '\\' ? 2 : 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}' && --depth === 0) { end = i + 1; break; }
  }
  // Object literal -> JSON: quote the bare keys. No code from the bundle is evaluated.
  const literal = js.slice(start, end).replace(/([{,])\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
  const taxonomy = JSON.parse(literal);
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(cached, JSON.stringify({ bundle: m[1], fetchedAt: new Date().toISOString(), taxonomy }, null, 1));
  return JSON.parse(fs.readFileSync(cached, 'utf8'));
}

async function fetchPage(major, page) {
  const file = pageFile(major, page);
  if (fs.existsSync(file)) return { rows: JSON.parse(fs.readFileSync(file, 'utf8')).rows, cached: true };
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    let res;
    try {
      res = await politeFetch(`${API}/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ major, page })
      });
    } catch (err) {
      console.warn(`  network error (${err.message}), retry ${attempt}`);
      await sleep(DELAY_MS * attempt * 4);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after')) * 1000 || DELAY_MS * attempt * 8;
      console.warn(`  HTTP ${res.status}, waiting ${Math.round(retryAfter / 1000)}s`);
      await sleep(retryAfter);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${major} page ${page}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error(`unexpected response for ${major} page ${page}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ major, page, fetchedAt: new Date().toISOString(), rows }));
    return { rows, cached: false };
  }
  throw new Error(`gave up on ${major} page ${page} after repeated errors; run again later to resume`);
}

async function fetchAll() {
  const { taxonomy } = await loadTaxonomy();
  const only = opt('major');
  const maxPages = Number(opt('max-pages')) || Infinity;
  const majors = Object.keys(taxonomy).filter(m => !only || m === only);
  for (const major of majors) {
    let fetched = 0;
    for (let page = 1; page <= maxPages; page += 1) {
      const { rows, cached } = await fetchPage(major, page);
      if (!cached) fetched += 1;
      if (page % 20 === 0 || rows.length < PAGE_SIZE) console.log(`${major}: page ${page} (${rows.length} rows${cached ? ', cached' : ''})`);
      if (rows.length < PAGE_SIZE) {
        fs.writeFileSync(path.join(CACHE, slug(major), 'complete.json'), JSON.stringify({ major, pages: page, completedAt: new Date().toISOString() }));
        break;
      }
    }
    console.log(`${major}: done, ${fetched} new requests`);
  }
}

function readCache() {
  const { taxonomy, bundle } = JSON.parse(fs.readFileSync(path.join(CACHE, 'taxonomy.json'), 'utf8'));
  const majors = [];
  const rows = [];
  for (const major of Object.keys(taxonomy)) {
    const dir = path.join(CACHE, slug(major));
    const complete = fs.existsSync(path.join(dir, 'complete.json'));
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^p\d+\.json$/.test(f)).sort() : [];
    for (const f of files) rows.push(...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).rows);
    majors.push({ major, pages: files.length, complete });
  }
  return { taxonomy, bundle, majors, rows };
}

function clean(s, max) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
}

function build() {
  const { taxonomy, bundle, majors, rows } = readCache();
  const byTag = new Map();
  for (const r of rows) {
    if (!r || r.is_custom) continue;
    const tag = clean(r.english_name, 200).toLowerCase().replace(/ /g, '_');
    const ko = clean(r.korean_name, 80);
    if (!tag || !ko || !/[가-힣]/.test(ko)) continue;
    const keywords = [...new Set(String(r.keyword || '').split(',').map(k => clean(k, 40)).filter(k => k && k !== ko))].slice(0, 12);
    const prev = byTag.get(tag);
    if (prev && prev[5] >= (Number(r.count) || 0)) continue;
    byTag.set(tag, [tag, ko, keywords, clean(r.major_categories, 40), clean(r.minor_categories, 60), Number(r.count) || 0, clean(r.description, 400)]);
  }
  const tags = [...byTag.values()].sort((a, b) => b[5] - a[5] || (a[0] < b[0] ? -1 : 1));
  const groups = {};
  for (const [major, v] of Object.entries(taxonomy)) {
    groups[major] = { ko: v.name, minors: Object.fromEntries(Object.entries(v.minor_categories || {}).map(([k, m]) => [k, m.korean])) };
  }
  const data = {
    schema: 1,
    fields: ['tag', 'ko', 'keywords', 'major', 'minor', 'count', 'description'],
    groups,
    tags
  };
  const body = Buffer.from(JSON.stringify(data) + '\n', 'utf8');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'ko-tags.json'), body);
  const perMajor = {};
  for (const t of tags) perMajor[t[3]] = (perMajor[t[3]] || 0) + 1;
  const manifest = {
    schemaVersion: 1,
    sourceUrl: SITE,
    sourceApi: `${API}/data (POST {major, page}, ${PAGE_SIZE}/page)`,
    sourceBundle: bundle,
    sourceRevision: `fetched ${new Date().toISOString().slice(0, 10)}`,
    fetchTool: 'scripts/fetch-danbooru-ko-tags.cjs',
    licenseLabel: 'unstated (site lists no licence; owner decision 2026-12-15: adopt for this personal project)',
    rowsFetched: rows.length,
    tagCount: tags.length,
    tagsPerMajor: perMajor,
    majors,
    coverage: majors.every(m => m.complete) ? 'full' : 'partial',
    localSha256: crypto.createHash('sha256').update(body).digest('hex'),
    localBytes: body.length,
    builtAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`ko-tags.json: ${tags.length} tags from ${rows.length} rows, ${body.length} bytes, coverage ${manifest.coverage}`);
}

function status() {
  if (!fs.existsSync(path.join(CACHE, 'taxonomy.json'))) return console.log('nothing fetched yet');
  const { majors, rows } = readCache();
  for (const m of majors) console.log(`${m.complete ? 'done ' : 'part '} ${m.major}: ${m.pages} pages`);
  console.log(`${rows.length} rows cached`);
}

(async () => {
  if (cmd === 'fetch') await fetchAll();
  else if (cmd === 'build') build();
  else status();
})().catch(err => {
  console.error(err.message || err);
  process.exitCode = 1;
});
