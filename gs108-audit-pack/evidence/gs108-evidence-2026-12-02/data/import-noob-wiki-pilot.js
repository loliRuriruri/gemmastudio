'use strict';

// Download the pinned noob-wiki revision and keep a pilot extract.
// The full CSV is hashed while streaming and is not copied into the app package.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

const REVISION = '929c972dcc8aeecde42b7cd8931afe82cd864424';
const SOURCE = 'https://huggingface.co/datasets/Laxhar/noob-wiki';
const FILES = {
  character: {
    upstreamFile: 'danbooru_character.csv',
    localName: 'danbooru_character.pilot.csv',
    keep: new Set(['ganyu_(genshin_impact)', 'hatsune_miku', 'yuki_miku'])
  },
  artist: {
    upstreamFile: 'danbooru_artist.csv',
    localName: 'danbooru_artist.pilot.csv',
    keep: new Set(['wlop', 'ciloranko', 'as109', 'chen_bin', 'ask'])
  }
};

function bundleDir() {
  return process.env.GEMMA_BUNDLE_DIR || 'I:\\GemmaStudio_Deployment\\GemmaStudio_Data';
}

function get(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'GemmaStudio/1.0' } }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        resolve(get(response.headers.location));
        return;
      }
      resolve(response);
    });
    request.on('error', reject);
  });
}

function splitCsvRecords(text) {
  const records = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      current += ch;
      if (ch === '"') {
        if (text[i + 1] === '"') { current += text[i + 1]; i += 1; }
        else quoted = false;
      }
      continue;
    }
    if (ch === '"') { quoted = true; current += ch; continue; }
    if (ch === '\n') { records.push(current.replace(/\r$/, '')); current = ''; continue; }
    current += ch;
  }
  return { records, rest: current, quoted };
}

async function filterPilot(kind) {
  const spec = FILES[kind];
  const url = `${SOURCE}/resolve/${REVISION}/${spec.upstreamFile}`;
  const response = await get(url);
  if (response.statusCode !== 200) {
    response.resume();
    throw new Error(`${spec.upstreamFile} HTTP ${response.statusCode}`);
  }
  const hash = crypto.createHash('sha256');
  let length = 0;
  let header = null;
  let pending = '';
  let quoted = false;
  let received = 0;
  const kept = [null];
  await new Promise((resolve, reject) => {
    response.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      hash.update(buf);
      length += buf.length;
      received += buf.length;
      const scanned = splitCsvRecords(pending + buf.toString('utf8'));
      pending = scanned.rest;
      quoted = scanned.quoted;
      for (const record of scanned.records) {
        if (!header) {
          header = record;
          kept[0] = header;
          continue;
        }
        const key = record.split(',')[0].replace(/^"|"$/g, '');
        if (spec.keep.has(key)) kept.push(record);
      }
    });
    response.on('end', resolve);
    response.on('error', reject);
  });
  if (pending.trim()) {
    const key = pending.split(',')[0].replace(/^"|"$/g, '');
    if (!header) kept[0] = pending;
    else if (spec.keep.has(key)) kept.push(pending);
  }
  return {
    upstreamFile: spec.upstreamFile,
    upstreamUrl: url,
    upstreamSha256: hash.digest('hex'),
    upstreamContentLength: response.headers['content-length'] || String(length),
    receivedBytes: received,
    upstreamEtag: response.headers.etag || '',
    localName: spec.localName,
    text: kept.filter(Boolean).join('\n') + '\n',
    rows: Math.max(0, kept.filter(Boolean).length - 1),
    quotedTail: quoted
  };
}

async function main() {
  const profiles = require('../src/character-profiles');
  const root = path.join(bundleDir(), 'prompt-v2', 'noob-wiki');
  const staging = path.join(root, `${REVISION}-staging`);
  const active = path.join(root, 'active');
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  const parts = [];
  for (const kind of ['character', 'artist']) parts.push(await filterPilot(kind));
  const characterText = parts[0].text;
  for (const key of ['ganyu_(genshin_impact)', 'hatsune_miku', 'yuki_miku']) {
    if (!characterText.includes(key)) throw new Error(`pilot character row missing: ${key}`);
  }
  if (parts[1].rows < 1) throw new Error('pilot artist rows missing');
  for (const part of parts) {
    const expected = Number(part.upstreamContentLength);
    if (Number.isFinite(expected) && expected !== part.receivedBytes) {
      throw new Error(`${part.upstreamFile} received ${part.receivedBytes} bytes, content-length ${expected}`);
    }
  }
  const rowCounts = {};
  for (const part of parts) {
    const file = path.join(staging, part.localName);
    fs.writeFileSync(file, part.text);
    rowCounts[part.upstreamFile] = part.rows;
  }
  const localHash = crypto.createHash('sha256');
  for (const part of parts) localHash.update(fs.readFileSync(path.join(staging, part.localName)));
  const manifest = {
    sourceUrl: SOURCE,
    sourceRevision: REVISION,
    upstreamFile: parts.map(part => part.upstreamFile).join('+'),
    upstreamSha256: Object.fromEntries(parts.map(part => [part.upstreamFile, part.upstreamSha256])),
    upstreamContentLength: Object.fromEntries(parts.map(part => [part.upstreamFile, part.upstreamContentLength])),
    upstreamEtag: Object.fromEntries(parts.map(part => [part.upstreamFile, part.upstreamEtag])),
    localSha256: localHash.digest('hex'),
    schemaVersion: 1,
    exportPolicyVersion: 1,
    rowCounts,
    categories: { character: 4, artist: 1 },
    builtAt: new Date().toISOString(),
    licenseLabel: 'apache-2.0',
    noticeFiles: [],
    coverage: 'pilot',
    pilotKeys: {
      character: [...FILES.character.keep],
      artist: [...FILES.artist.keep]
    }
  };
  const activated = profiles.activateDataset(active, staging, manifest);
  const evidence = { activated, manifest, parts: parts.map(part => ({ file: part.upstreamFile, rows: part.rows, upstreamSha256: part.upstreamSha256, contentLength: part.upstreamContentLength })) };
  const evidenceDir = path.join('I:\\GemmaStudio_Deployment\\_dgx_work\\docs\\prompt-v2\\evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(path.join(evidenceDir, 'noob-wiki-pilot.json'), JSON.stringify(evidence, null, 2));
  process.stdout.write(JSON.stringify({ ok: activated.ok, rows: rowCounts, active: activated.activeDir, coverage: 'pilot' }) + '\n');
  if (!activated.ok) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(String(error && error.stack || error) + '\n');
    process.exitCode = 1;
  });
}

module.exports = { REVISION, FILES, filterPilot };
