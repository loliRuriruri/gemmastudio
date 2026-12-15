'use strict';
// Builds src/danbooru-ko/ko-tags.json (Korean names, keywords, categories and descriptions of
// Danbooru tags) from https://danbooru-tag.mephistopheles.moe/ ("단보루 태그툴").
// The fetch/build logic lives in src/danbooru-ko-fetch.js, shared with the app's "한글 DB" update.
//
// The site publishes no dump and no repository that we could find, so this reads the same paged endpoint
// its own web page uses (POST /api/data {major, page}, 50 tags per page) - politely: one request at a time,
// a delay (+ jitter) between requests, a clear User-Agent, every page cached under scripts/.cache/danbooru-ko/
// (resumable), backoff on 429/5xx. The app only contacts the site when the user presses its update button.
//
// Usage:
//   node scripts/fetch-danbooru-ko-tags.cjs fetch [--major "Pose"] [--max-pages N] [--delay 1500] [--refresh]
//   node scripts/fetch-danbooru-ko-tags.cjs build
//   node scripts/fetch-danbooru-ko-tags.cjs status
// --refresh moves the old page cache aside (scripts/.cache/danbooru-ko-<date>) and fetches everything again,
// which is how the bundled pack is refreshed (the site has no change feed).

const fs = require('fs');
const path = require('path');
const { createKoTagFetcher } = require('../src/danbooru-ko-fetch.js');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(__dirname, '.cache', 'danbooru-ko');
const OUT_DIR = path.join(ROOT, 'src', 'danbooru-ko');

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const opt = name => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = name => args.includes(`--${name}`);

function fetcher() {
  return createKoTagFetcher({ cacheDir: CACHE, delayMs: Number(opt('delay')) || 1500, log: msg => console.log(msg) });
}

async function main() {
  if (cmd === 'fetch') {
    if (flag('refresh') && fs.existsSync(CACHE)) {
      const aside = `${CACHE}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
      fs.renameSync(CACHE, aside);
      console.log(`old cache moved to ${path.relative(ROOT, aside)}`);
    }
    const res = await fetcher().fetchAll({ major: opt('major'), maxPages: opt('max-pages') });
    console.log(`done: ${res.majors} categories, ${res.pages} pages, ${res.rows} rows, ${res.requests} requests`);
  } else if (cmd === 'build') {
    const m = fetcher().build(OUT_DIR);
    console.log(`ko-tags.json: ${m.tagCount} tags from ${m.rowsFetched} rows, ${m.localBytes} bytes, coverage ${m.coverage}`);
  } else {
    const s = fetcher().status();
    if (!s.started) return console.log('nothing fetched yet');
    for (const m of s.majors) console.log(`${m.complete ? 'done ' : 'part '} ${m.major}: ${m.pages} pages`);
    console.log(`${s.rows} rows cached`);
  }
}

main().catch(err => {
  console.error(err.message || err);
  process.exitCode = 1;
});
