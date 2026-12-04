'use strict';

// Canonical GS108 ASAR packer using the unified asar_live source tree.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const srcRoot = path.join(root, 'asar_live');

function resolveBaseAsar() {
  if (process.argv[2]) return path.resolve(process.argv[2]);
  const candidates = [
    path.join(root, 'app.asar.gs108-r7-final'),
    path.join(root, 'app.asar.gs107-danbooru-tags-index'),
    path.resolve(root, '..', 'app', 'resources', 'app.asar'),
  ];
  const found = candidates.find(candidate => fs.existsSync(candidate));
  if (!found) {
    throw new Error('No base app.asar found in: ' + candidates.join(', '));
  }
  return found;
}

const baseAsar = resolveBaseAsar();
const outAsar = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(root, 'app.asar.gs108-r7-final');

const baseBuf = fs.readFileSync(baseAsar);
const jsonLen = baseBuf.readUInt32LE(12);
const header = JSON.parse(baseBuf.slice(16, 16 + jsonLen).toString('utf8'));

const packedEntries = [];
const unpackedEntries = new Set();
function collectHeader(node, prefix = '') {
  for (const [name, entry] of Object.entries(node.files || {})) {
    const rel = prefix ? prefix + '/' + name : name;
    if (entry.files) collectHeader(entry, rel);
    else if (entry.unpacked) unpackedEntries.add(rel);
    else packedEntries.push(rel);
  }
}
collectHeader(header);

const REMOVED_RUNTIME_ENTRIES = new Set([
  'src/anima-reference-ui-selftest.js',
  'src/anima_reference/LICENSE',
  'src/anima_reference/NOTICE',
  'src/anima_reference/__init__.py',
  'src/anima_reference/nodes.py',
]);

const replacements = {};
for (const rel of packedEntries) {
  if (REMOVED_RUNTIME_ENTRIES.has(rel) || rel.startsWith('src/anima_reference/')) {
    replacements[rel] = null;
    continue;
  }
  const full = path.join(srcRoot, rel);
  if (!fs.existsSync(full)) {
    throw new Error('Missing canonical source file: ' + full);
  }
  replacements[rel] = full;
}

// Also include any runtime files under asar_live that were not yet in baseAsar (e.g., packing from gs107).
const packedSet = new Set(packedEntries);
function walkRuntimeFiles(dir, prefix = '') {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + ent.name : ent.name;
    if (ent.isDirectory()) {
      if (rel === 'tests' || rel === 'scripts' || rel.endsWith('/__pycache__') || rel === '__pycache__') continue;
      walkRuntimeFiles(path.join(dir, ent.name), rel);
      continue;
    }
    if (!packedSet.has(rel) && !unpackedEntries.has(rel)) {
      replacements[rel] = path.join(dir, ent.name);
    }
  }
}
walkRuntimeFiles(srcRoot);

const tmpRepl = path.join(os.tmpdir(), `gs108-repl-${process.pid}-${Date.now()}.json`);
fs.writeFileSync(tmpRepl, JSON.stringify(replacements, null, 2), 'utf8');
try {
  execFileSync(process.execPath, [path.join(root, 'repack-asar.js'), baseAsar, outAsar, tmpRepl], {
    stdio: 'inherit',
  });
} finally {
  if (fs.existsSync(tmpRepl)) fs.unlinkSync(tmpRepl);
}

const outBuf = fs.readFileSync(outAsar);
const sha256 = crypto.createHash('sha256').update(outBuf).digest('hex');
console.log(JSON.stringify({ baseAsar, outAsar, bytes: outBuf.length, sha256, packedCount: Object.values(replacements).filter(Boolean).length, removedCount: Object.values(replacements).filter(v => v === null).length }, null, 2));
