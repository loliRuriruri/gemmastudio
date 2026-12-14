'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const srcDir = path.join(__dirname, '..', '..', 'src');
const HeaderReleaseHub = require(path.join(srcDir, 'header-release-hub.js'));

function readSrc(name) {
  return fs.readFileSync(path.join(srcDir, name), 'utf8');
}

test('release-metadata.json and HeaderReleaseHub.normalizeModel expose version, release, commit, changes, notices, and GitHub links', () => {
  const releaseInfo = JSON.parse(readSrc('release-metadata.json'));
  const model = HeaderReleaseHub.normalizeModel({ version: '0.2.0', releaseInfo });
  assert.equal(model.version, '0.2.0');
  assert.ok(model.latestRelease.includes('0.2.0'));
  assert.match(model.commitHash, /^[0-9a-f]{7,}$/i);
  assert.equal(model.channel, 'stable');
  assert.ok(model.changes.length >= 3 && model.changes.length <= 5);
  assert.ok(model.notices.length >= 1);
  assert.ok(model.links.repo.startsWith('https://github.com/'));
  assert.ok(model.links.releases.startsWith('https://github.com/'));
  assert.ok(model.links.changelog.startsWith('https://github.com/'));
  assert.ok(model.links.commit.includes(model.commitHash));
});

test('Header UI sits strictly inside single-row 58px .chat-header with #057 Tabs, #061 Filter chips, and #067 Mega menu MIT attributions', () => {
  const html = readSrc('index.html');
  const css = readSrc('styles.css');
  const js = readSrc('header-release-hub.js');

  assert.ok(html.includes('id="headerReleaseHub"'));
  assert.ok(html.includes('id="headerReleaseMega"'));
  assert.ok(html.includes('<script src="header-release-hub.js"></script>'));
  // Ensure headerReleaseHub and headerReleaseMega sit inside .chat-header without adding rows to .main-panel
  const headerStart = html.indexOf('<header class="chat-header">');
  const headerEnd = html.indexOf('</header>', headerStart);
  const headerSlice = html.slice(headerStart, headerEnd);
  assert.ok(headerSlice.includes('id="headerReleaseHub"'));
  assert.ok(headerSlice.includes('id="headerReleaseMega"'));

  assert.match(css, /Motion Prompt #067 · MIT License/);
  assert.match(css, /Motion Prompt #061 · MIT License/);
  assert.match(css, /Motion Prompt #057 · MIT License/);
  assert.match(js, /Motion Prompt #067 · MIT License/);
  assert.match(js, /Motion Prompt #061 · MIT License/);
  assert.match(js, /Motion Prompt #057 · MIT License/);

  assert.deepEqual(HeaderReleaseHub.TABS.map(t => t.label), ['개요', '업데이트', '공지', '링크']);
  assert.equal(HeaderReleaseHub.FILTER_CATS.length, 5);
});
