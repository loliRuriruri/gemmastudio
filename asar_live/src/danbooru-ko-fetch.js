'use strict';
// Korean Danbooru tag pack fetch + build, shared by scripts/fetch-danbooru-ko-tags.cjs (maintenance CLI)
// and the app's "한글 DB" update (main.js, run in the background on the user's request only).
//
// Source: https://danbooru-tag.mephistopheles.moe/ ("단보루 태그툴"). No dump or change feed exists, so an
// update re-reads the paged endpoint the site's own page uses (POST /api/data {major, page}, 50 per page):
//   * one request at a time with a delay (+ jitter) between requests and a clear User-Agent;
//   * every page is cached in cacheDir, so an interrupted run resumes where it stopped;
//   * it backs off on 429/5xx and gives up after repeated errors instead of hammering the server;
//   * an AbortSignal stops it between requests.
// build() writes ko-tags.json + manifest.json through temp files and renames them into place, so a
// reader never sees a half-written pack.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SITE = 'https://danbooru-tag.mephistopheles.moe';
const API = `${SITE}/api`;
const PAGE_SIZE = 50;
const USER_AGENT = 'GemmaStudio-tagdata/1.0 (personal project; one request at a time)';
const MIN_DELAY_MS = 800;
const PACK_FILE = 'ko-tags.json';
const MANIFEST_FILE = 'manifest.json';

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const clean = (s, max) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

function abortError() {
  const err = new Error('cancelled');
  err.name = 'AbortError';
  return err;
}

function defaultSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => { signal?.removeEventListener?.('abort', onAbort); resolve(); }, ms);
    function onAbort() { clearTimeout(timer); reject(abortError()); }
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

// The category table (major -> Korean name, minors -> Korean name) lives in the site's JS bundle as an
// object literal `{"Image Composition":{name:..., ...}}`. It is parsed as data; no bundle code is evaluated.
function parseTaxonomyFromBundle(js) {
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
  if (end < 0) throw new Error('category table not closed in bundle');
  const literal = js.slice(start, end).replace(/([{,])\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
  return JSON.parse(literal);
}

function writeAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function createKoTagFetcher(options = {}) {
  const cacheDir = String(options.cacheDir || '');
  if (!cacheDir) throw new Error('cacheDir is required');
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) throw new Error('fetch is not available');
  const delayMs = Math.max(MIN_DELAY_MS, Number(options.delayMs) || 1500);
  const jitterMs = options.jitterMs == null ? 400 : Math.max(0, Number(options.jitterMs) || 0);
  const sleep = options.sleep || defaultSleep;
  const now = options.now || (() => Date.now());
  const signal = options.signal || null;
  const log = typeof options.log === 'function' ? options.log : () => {};
  const site = String(options.site || SITE).replace(/\/+$/, '');
  const api = `${site}/api`;
  let lastRequestAt = 0;
  let requests = 0;

  const pageFile = (major, page) => path.join(cacheDir, slug(major), `p${String(page).padStart(4, '0')}.json`);
  const completeFile = major => path.join(cacheDir, slug(major), 'complete.json');

  function checkAbort() {
    if (signal?.aborted) throw abortError();
  }

  async function politeFetch(url, init = {}) {
    checkAbort();
    const wait = lastRequestAt + delayMs + Math.floor(Math.random() * jitterMs) - now();
    if (lastRequestAt && wait > 0) await sleep(wait, signal);
    checkAbort();
    lastRequestAt = now();
    requests += 1;
    return fetchImpl(url, { ...init, signal: signal || undefined, headers: { 'User-Agent': USER_AGENT, ...(init.headers || {}) } });
  }

  async function loadTaxonomy() {
    const cached = path.join(cacheDir, 'taxonomy.json');
    if (fs.existsSync(cached)) return JSON.parse(fs.readFileSync(cached, 'utf8'));
    const html = await (await politeFetch(`${site}/`)).text();
    const m = /src="(\/assets\/index-[^"]+\.js)"/.exec(html);
    if (!m) throw new Error('bundle script not found in index.html');
    const js = await (await politeFetch(`${site}${m[1]}`)).text();
    const taxonomy = parseTaxonomyFromBundle(js);
    fs.mkdirSync(cacheDir, { recursive: true });
    writeAtomic(cached, JSON.stringify({ bundle: m[1], fetchedAt: new Date(now()).toISOString(), taxonomy }, null, 1));
    return JSON.parse(fs.readFileSync(cached, 'utf8'));
  }

  async function fetchPage(major, page) {
    const file = pageFile(major, page);
    if (fs.existsSync(file)) return { rows: JSON.parse(fs.readFileSync(file, 'utf8')).rows, cached: true };
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      let res;
      try {
        res = await politeFetch(`${api}/data`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ major, page })
        });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
        log(`  network error (${err?.message || err}), retry ${attempt}`);
        await sleep(delayMs * attempt * 4, signal);
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers?.get?.('retry-after')) * 1000 || delayMs * attempt * 8;
        log(`  HTTP ${res.status}, waiting ${Math.round(retryAfter / 1000)}s`);
        await sleep(retryAfter, signal);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${major} page ${page}`);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error(`unexpected response for ${major} page ${page}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, JSON.stringify({ major, page, fetchedAt: new Date(now()).toISOString(), rows }));
      return { rows, cached: false };
    }
    throw new Error(`gave up on ${major} page ${page} after repeated errors; run again later to resume`);
  }

  // onProgress({ major, majorIndex, majorCount, page, pagesDone, rows, requests, cached })
  async function fetchAll(opts = {}) {
    const { taxonomy } = await loadTaxonomy();
    const only = opts.major ? String(opts.major) : '';
    const maxPages = Number(opts.maxPages) || Infinity;
    const majors = Object.keys(taxonomy).filter(m => !only || m === only);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    let pagesDone = 0;
    let rowsSeen = 0;
    for (let mi = 0; mi < majors.length; mi += 1) {
      const major = majors[mi];
      let fetched = 0;
      for (let page = 1; page <= maxPages; page += 1) {
        const { rows, cached } = await fetchPage(major, page);
        if (!cached) fetched += 1;
        pagesDone += 1;
        rowsSeen += rows.length;
        onProgress({ major, majorIndex: mi, majorCount: majors.length, page, pagesDone, rows: rowsSeen, requests, cached });
        if (page % 20 === 0 || rows.length < PAGE_SIZE) log(`${major}: page ${page} (${rows.length} rows${cached ? ', cached' : ''})`);
        if (rows.length < PAGE_SIZE) {
          writeAtomic(completeFile(major), JSON.stringify({ major, pages: page, completedAt: new Date(now()).toISOString() }));
          break;
        }
      }
      log(`${major}: done, ${fetched} new requests`);
    }
    return { majors: majors.length, pages: pagesDone, rows: rowsSeen, requests };
  }

  function readCache() {
    const { taxonomy, bundle } = JSON.parse(fs.readFileSync(path.join(cacheDir, 'taxonomy.json'), 'utf8'));
    const majors = [];
    const rows = [];
    for (const major of Object.keys(taxonomy)) {
      const dir = path.join(cacheDir, slug(major));
      const complete = fs.existsSync(completeFile(major));
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^p\d+\.json$/.test(f)).sort() : [];
      for (const f of files) rows.push(...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).rows);
      majors.push({ major, pages: files.length, complete });
    }
    return { taxonomy, bundle, majors, rows };
  }

  function status() {
    if (!fs.existsSync(path.join(cacheDir, 'taxonomy.json'))) return { started: false, majors: [], rows: 0 };
    const { majors, rows } = readCache();
    return { started: true, majors, rows: rows.length, complete: majors.length > 0 && majors.every(m => m.complete) };
  }

  // Builds the pack from the cache into outDir. requireFull: refuse to write a partial pack.
  function build(outDir, opts = {}) {
    const { taxonomy, bundle, majors, rows } = readCache();
    const coverage = majors.length && majors.every(m => m.complete) ? 'full' : 'partial';
    if (opts.requireFull && coverage !== 'full') throw new Error('download is not complete; nothing was replaced');
    const data = buildPackData(taxonomy, rows);
    const body = Buffer.from(JSON.stringify(data) + '\n', 'utf8');
    if (Number(opts.minTags) && data.tags.length < Number(opts.minTags)) {
      throw new Error(`only ${data.tags.length} tags built (expected at least ${opts.minTags}); nothing was replaced`);
    }
    const perMajor = {};
    for (const t of data.tags) perMajor[t[3]] = (perMajor[t[3]] || 0) + 1;
    const builtAt = new Date(now()).toISOString();
    const manifest = {
      schemaVersion: 1,
      sourceUrl: SITE,
      sourceApi: `${API}/data (POST {major, page}, ${PAGE_SIZE}/page)`,
      sourceBundle: bundle,
      sourceRevision: `fetched ${builtAt.slice(0, 10)}`,
      fetchTool: opts.fetchTool || 'scripts/fetch-danbooru-ko-tags.cjs',
      licenseLabel: 'unstated (site lists no licence; owner decision 2026-12-15: adopt for this personal project)',
      rowsFetched: rows.length,
      tagCount: data.tags.length,
      tagsPerMajor: perMajor,
      majors,
      coverage,
      localSha256: crypto.createHash('sha256').update(body).digest('hex'),
      localBytes: body.length,
      builtAt
    };
    fs.mkdirSync(outDir, { recursive: true });
    // Pack first, manifest last: a reader that checks the manifest hash never accepts a mismatched pair.
    writeAtomic(path.join(outDir, PACK_FILE), body);
    writeAtomic(path.join(outDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
  }

  return { loadTaxonomy, fetchPage, fetchAll, readCache, status, build, requestCount: () => requests };
}

function buildPackData(taxonomy, rows) {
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
  return { schema: 1, fields: ['tag', 'ko', 'keywords', 'major', 'minor', 'count', 'description'], groups, tags };
}

// Returns { ok, manifest, reason } for a built pack directory: the manifest must parse, the pack bytes
// must match its sha256, and the coverage must be full.
function verifyPackDir(dir) {
  try {
    const manifestPath = path.join(dir, MANIFEST_FILE);
    const packPath = path.join(dir, PACK_FILE);
    if (!fs.existsSync(manifestPath) || !fs.existsSync(packPath)) return { ok: false, reason: 'missing' };
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const sha = crypto.createHash('sha256').update(fs.readFileSync(packPath)).digest('hex');
    if (sha !== manifest.localSha256) return { ok: false, reason: 'hash-mismatch', manifest };
    if (manifest.coverage !== 'full') return { ok: false, reason: 'partial', manifest };
    return { ok: true, manifest };
  } catch (error) {
    return { ok: false, reason: `unreadable: ${error?.message || error}` };
  }
}

module.exports = {
  SITE,
  API,
  PAGE_SIZE,
  USER_AGENT,
  PACK_FILE,
  MANIFEST_FILE,
  parseTaxonomyFromBundle,
  buildPackData,
  verifyPackDir,
  createKoTagFetcher
};
