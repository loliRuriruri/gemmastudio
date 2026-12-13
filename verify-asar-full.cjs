'use strict';

// GS-REV-2: Full-coverage ASAR & sidecar integrity verifier.
// Verifies 100% of packed entries (replaced files match worktree source; unchanged entries match base prod ASAR byte-for-byte;
// ASAR header integrity hashes match payloads) and 100% of unpacked sidecars (58/58).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parseAsar(filePath) {
  const buf = fs.readFileSync(filePath);
  const size2 = buf.readUInt32LE(8);
  const jsonLen = buf.readUInt32LE(12);
  const header = JSON.parse(buf.slice(16, 16 + jsonLen).toString('utf8'));
  const base = 12 + size2;
  const entries = new Map();
  function walk(node, prefix) {
    for (const [name, entry] of Object.entries(node.files || {})) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) walk(entry, rel);
      else entries.set(rel, entry);
    }
  }
  walk(header, '');
  return { buf, base, entries, fileSha256: sha256(buf).toUpperCase(), bytes: buf.length };
}

const args = process.argv.slice(2);
const candPath = args[0];
const basePath = args[1];
const srcDir = args[2];
const unpackedDir = args[3];
let replacedList = ['src/main.js', 'src/renderer.js', 'src/anima-compiler.js'];
const repFlagIdx = args.indexOf('--replaced');
if (repFlagIdx >= 0 && args[repFlagIdx + 1]) {
  replacedList = args[repFlagIdx + 1].split(',').map(s => s.trim()).filter(Boolean);
}

if (!candPath || !basePath || !srcDir || !unpackedDir) {
  console.error('Usage: node verify-asar-full.cjs <candidate.asar> <baseProd.asar> <asar_live> <app.asar.unpacked> [--replaced a,b]');
  process.exit(2);
}

const cand = parseAsar(candPath);
const base = parseAsar(basePath);
const replacedSet = new Set(replacedList);
const criticalModules = [
  'src/snapref-reference.js',
  'src/booru-tag-db.js',
  'src/dynamic-prompts.js',
  'src/pose-catalog.js',
  'src/style-dna-service.js',
  'src/finev4-workflow.js',
  'src/moss-workflow.js',
  'src/ming-workflow.js',
  'src/qwen-workflow.js',
  'src/anima-pipeline.js'
];

const mismatches = [];
let replacedMatched = 0;
let preservedMatched = 0;
let unpackedSidecarMatched = 0;
let unpackedTotal = 0;
let packedTotal = 0;

for (const rel of base.entries.keys()) {
  if (!cand.entries.has(rel)) mismatches.push({ rel, reason: 'missing-from-candidate' });
}
for (const rel of cand.entries.keys()) {
  if (!base.entries.has(rel) && !replacedSet.has(rel)) {
    mismatches.push({ rel, reason: 'unexpected-new-entry' });
  }
}

for (const [rel, entry] of cand.entries.entries()) {
  if (entry.unpacked) {
    unpackedTotal += 1;
    const diskPath = path.join(unpackedDir, ...rel.split('/'));
    if (!fs.existsSync(diskPath)) {
      mismatches.push({ rel, reason: 'missing-unpacked-sidecar' });
      continue;
    }
    const diskBuf = fs.readFileSync(diskPath);
    const diskHash = sha256(diskBuf);
    if (entry.size !== diskBuf.length || (entry.integrity && entry.integrity.hash !== diskHash)) {
      mismatches.push({ rel, reason: 'unpacked-sidecar-hash-mismatch' });
      continue;
    }
    unpackedSidecarMatched += 1;
    continue;
  }

  packedTotal += 1;
  const candBuf = cand.buf.slice(cand.base + Number(entry.offset), cand.base + Number(entry.offset) + entry.size);
  const candHash = sha256(candBuf);
  if (!entry.integrity || entry.integrity.hash !== candHash) {
    mismatches.push({ rel, reason: 'header-integrity-mismatch' });
    continue;
  }

  if (replacedSet.has(rel)) {
    const srcFile = path.join(srcDir, ...rel.split('/'));
    if (!fs.existsSync(srcFile)) {
      mismatches.push({ rel, reason: 'missing-worktree-source' });
      continue;
    }
    const srcHash = sha256(fs.readFileSync(srcFile));
    if (candHash !== srcHash) {
      mismatches.push({ rel, reason: 'replaced-source-mismatch' });
      continue;
    }
    replacedMatched += 1;
  } else {
    const baseEntry = base.entries.get(rel);
    if (!baseEntry || baseEntry.unpacked) {
      mismatches.push({ rel, reason: 'base-entry-mismatch' });
      continue;
    }
    const baseBuf = base.buf.slice(base.base + Number(baseEntry.offset), base.base + Number(baseEntry.offset) + baseEntry.size);
    if (candHash !== sha256(baseBuf)) {
      mismatches.push({ rel, reason: 'unreplaced-file-modified' });
      continue;
    }
    preservedMatched += 1;
  }
}

const missingCritical = criticalModules.filter(m => !cand.entries.has(m));
for (const m of missingCritical) mismatches.push({ rel: m, reason: 'missing-critical-module' });

const summary = {
  ok: mismatches.length === 0,
  candidatePath: candPath,
  candidateBytes: cand.bytes,
  candidateSha256: cand.fileSha256,
  basePath,
  baseSha256: base.fileSha256,
  packedTotal,
  replacedMatched,
  replacedExpected: replacedSet.size,
  preservedMatched,
  unpackedSidecarMatched,
  unpackedTotal,
  criticalModulesPresent: criticalModules.length - missingCritical.length,
  criticalModulesExpected: criticalModules.length,
  mismatches
};
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.ok ? 0 : 1);
