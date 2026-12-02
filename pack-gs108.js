'use strict';

// Canonical GS108 ASAR packer using the unified asar_live source tree.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const srcRoot = path.join(root, 'asar_live');
const baseAsar = process.argv[2] || path.join(root, 'app.asar.gs108-prompt-v2-fix-candidate');
const outAsar = process.argv[3] || path.join(root, 'app.asar.gs108-r7-handoff-candidate');

const replacedFiles = [
  'src/main.js',
  'src/renderer.js',
  'src/preload.js',
  'src/prompt-contract.js',
  'src/anima-compiler.js',
  'src/character-profiles.js',
  'src/prompt-search.js',
  'src/prompt-extractor.js',
  'src/prompt-parts.js',
  'src/moss-workflow.js',
];

const replacements = {};
for (const rel of replacedFiles) {
  const full = path.join(srcRoot, rel);
  if (!fs.existsSync(full)) {
    throw new Error('Missing canonical source file: ' + full);
  }
  replacements[rel] = full;
}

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
console.log(JSON.stringify({ outAsar, bytes: outBuf.length, sha256 }, null, 2));
