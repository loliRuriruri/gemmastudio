// Rebuild app.asar preserving original structure (unpacked flags, ordering),
// replacing only the listed files. Usage:
//   node repack-asar.js <original.asar> <out.asar> <replacements.json>
// replacements.json: { "src/index.html": "C:\\path\\to\\edited.html", ... }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [origPath, outPath, replPath] = process.argv.slice(2);
const replacements = JSON.parse(
  fs.readFileSync(replPath, 'utf8').replace(/^\uFEFF/, '')
);

const orig = fs.readFileSync(origPath);
const magic = orig.readUInt32LE(0);
const headerSize = orig.readUInt32LE(4);
const size2 = orig.readUInt32LE(8);
const jsonLen = orig.readUInt32LE(12);
const header = JSON.parse(orig.slice(16, 16 + jsonLen).toString('utf8'));
const base = 12 + size2;

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
function integrity(buf) {
  const blockSize = 4194304;
  const blocks = [];
  for (let i = 0; i < buf.length; i += blockSize) blocks.push(sha(buf.slice(i, i + blockSize)));
  if (blocks.length === 0) blocks.push(sha(Buffer.alloc(0)));
  return { algorithm: 'SHA256', hash: sha(buf), blockSize, blocks };
}

let offset = 0;
const payloads = [];

function collectPaths(node, prefix, found) {
  for (const [name, entry] of Object.entries(node.files || {})) {
    const rel = prefix ? prefix + '/' + name : name;
    if (entry.files) collectPaths(entry, rel, found);
    else found.add(rel);
  }
}
const existingPaths = new Set();
collectPaths(header, '', existingPaths);
for (const [rel, val] of Object.entries(replacements)) {
  if (val === null || existingPaths.has(rel)) continue;
  const parts = rel.split('/').filter(Boolean);
  let current = header;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!current.files[parts[i]]) current.files[parts[i]] = { files: {} };
    if (!current.files[parts[i]].files) throw new Error('ASAR path is not a directory: ' + parts.slice(0, i + 1).join('/'));
    current = current.files[parts[i]];
  }
  current.files[parts[parts.length - 1]] = { size: 0, offset: '0' };
}

function walk(node, prefix) {
  for (const [name, entry] of Object.entries(node.files)) {
    const rel = prefix ? prefix + '/' + name : name;
    if (Object.prototype.hasOwnProperty.call(replacements, rel) && replacements[rel] === null) {
      delete node.files[name];
      continue;
    }
    if (entry.files) {
      walk(entry, rel);
      if (Object.keys(entry.files).length === 0) delete node.files[name];
      continue;
    }
    if (entry.unpacked) {
      // Data lives in app.asar.unpacked; keep metadata untouched.
      continue;
    }
    let data;
    if (replacements[rel]) {
      data = fs.readFileSync(replacements[rel]);
    } else {
      data = orig.slice(base + Number(entry.offset), base + Number(entry.offset) + entry.size);
    }
    entry.size = data.length;
    entry.offset = String(offset);
    entry.integrity = integrity(data);
    delete entry.unpacked;
    offset += data.length;
    payloads.push(data);
  }
}
walk(header, '');

const json = Buffer.from(JSON.stringify(header), 'utf8');
const size2New = Math.ceil((json.length + 4) / 4) * 4;
const headerSizeNew = size2New + 4;

const head = Buffer.alloc(16);
head.writeUInt32LE(4, 0);
head.writeUInt32LE(headerSizeNew, 4);
head.writeUInt32LE(size2New, 8);
head.writeUInt32LE(json.length, 12);
const pad = Buffer.alloc(size2New - json.length - 4, 0);

const out = Buffer.concat([head, json, pad, ...payloads]);
fs.writeFileSync(outPath, out);
console.log(JSON.stringify({
  original: { headerSize, size2, jsonLen, base, bytes: orig.length },
  rebuilt: { headerSize: headerSizeNew, size2: size2New, jsonLen: json.length, bytes: out.length },
  replaced: Object.keys(replacements),
  packedFiles: payloads.length
}, null, 2));
