'use strict';
// B5: action-bar tag searches use the local Danbooru DB; appearance lookup failures are reported.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BooruTagDb = require('../../src/booru-tag-db.js');

function tempDb(lines) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-b5-'));
  fs.mkdirSync(path.join(root, 'active'));
  fs.writeFileSync(path.join(root, 'active', 'danbooru-tags.csv'), lines.join('\n'));
  return BooruTagDb.createBooruTagDb({ rootDir: root });
}

test('byPopularity ranks prefix and word matches together by post count; default order is unchanged', () => {
  const db = tempDb([
    'hatsune_miku,4,151125,""',
    'mikuma_(kancolle),4,3000,""',
    'mikudayo,4,900,""',
    'yuki_miku,4,5288,""'
  ]);
  const tags = opts => db.search('miku', { category: 4, limit: 10, ...opts }).items.map(item => item.tag);
  assert.deepEqual(tags({ byPopularity: true }), ['hatsune_miku', 'yuki_miku', 'mikuma_(kancolle)', 'mikudayo']);
  assert.deepEqual(tags({}), ['mikuma_(kancolle)', 'mikudayo', 'hatsune_miku', 'yuki_miku']);
});

test('main routes artist/tag/series searches and the v2 provider to the local DB first', () => {
  const main = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');
  const body = name => {
    const start = main.indexOf(`async function ${name}(`);
    assert.ok(start >= 0, name);
    return main.slice(start, main.indexOf('\n}\n', start));
  };
  // 3f2b950 (2026-12-15): typed text searches the local DB; an empty field shows the local popular ranking.
  assert.match(body('searchDanbooruArtists'), /typeof localTagDbReady === 'function' && localTagDbReady\(\)\) return needle \? PromptExtractor\.artistSuggestions\(localTagRows\(needle, 1\)\) : localBooruPopular\('artist', 30\)/);
  assert.match(body('searchDanbooruTags'), /typeof localTagDbReady === 'function' && localTagDbReady\(\)\) return needle \? PromptExtractor\.tagSuggestions\(localTagRows\(needle, null\)\) : localBooruPopular\('tag', 30\)/);
  assert.match(body('searchDanbooruStyles'), /typeof localTagDbReady === 'function' && localTagDbReady\(\)\) return needle \? PromptExtractor\.styleSuggestions\(localTagRows\(needle, 3\)\) : localBooruPopular\('style', 30\)/);
  const v2 = body('searchDanbooruTagsV2');
  assert.ok(v2.indexOf("source: 'local-db'") > 0 && v2.indexOf("source: 'local-db'") < v2.indexOf('autocomplete.json'), 'local DB before online fallback');
  assert.match(main, /byPopularity: true/);
});

test('appearance lookup failures travel to the inspector', () => {
  const src = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');
  const main = src('main.js');
  assert.match(main, /lastAppearanceLookupError = error && error\.name === 'AbortError' \? 'timeout' : 'network'/);
  // The lookup itself lives in character-appearance-core.js since stage 0b of the Imagination Studio port.
  assert.match(src('character-appearance-core.js'), /appearanceOptions\.issues\.push\(/);
  assert.match(main, /return \{ hit, error: hit \? '' : lastAppearanceLookupError \};/);
  assert.match(main, /issues: appearanceIssues,/);
  assert.match(main, /appearanceIssues: appearanceIssues\.length \? appearanceIssues\.slice\(\) : null/);
  assert.match(src('renderer.js'), /단부루 외형 조회 실패/);
});
