'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const core = require('../../src/style-dna-core');

const EXAMPLE_OBJ = {
  schema_version: '1.0',
  measurements: {
    image_sha256: 'a'.repeat(64),
    width: 1024,
    height: 1536,
    aspect_ratio: '2:3',
    colors: [
      { hex: '#1E2430', share_bp: 4500 },
      { hex: '#F2C6B4', share_bp: 3500 },
      { hex: '#7A8CA8', share_bp: 2000 },
    ],
  },
  overview: { medium: 'anime', rendering: 'anime_coloring' },
  palette: { temperature: 'cool', saturation: 'balanced', contrast: 'medium', scheme: 'pastel' },
  lighting: { quality: 'soft', direction: 'side', atmosphere: 'clear', film_grain: 'none' },
  composition: { framing: 'medium_shot', viewpoint: 'eye_level', depth_of_field: 'shallow', balance: 'centered' },
  materials_geometry: { linework: 'fine', shading: 'cel', surface: 'smooth', stylization: 'exaggerated' },
  typography: null,
  reproduction: { must_keep: ['fine lineart', 'cel shading'], avoid: ['photorealistic grain', 'heavy shadows'] },
};

test('validates canonical style object and rejects duplicate keys, NaN, bad enums, overlap', () => {
  core.validateStyleDna(EXAMPLE_OBJ);
  assert.throws(() => core.strictJsonParse('{"a":1,"a":2}'), /Duplicate JSON key/);
  assert.throws(() => core.strictJsonParse('{"a":NaN}'), /Disallowed token/);

  const badVer = { ...EXAMPLE_OBJ, schema_version: '2.0' };
  assert.throws(() => core.validateStyleDna(badVer), (e) => e.code === 'UNSUPPORTED_SCHEMA');

  const badEnum = { ...EXAMPLE_OBJ, overview: { medium: 'unknown', rendering: null } };
  assert.throws(() => core.validateStyleDna(badEnum), (e) => e.code === 'INVALID_STYLE');

  const overlap = { ...EXAMPLE_OBJ, reproduction: { must_keep: ['Cel Shading'], avoid: ['cel shading'] } };
  assert.throws(() => core.validateStyleDna(overlap), /overlap/);

  const badBp = {
    ...EXAMPLE_OBJ,
    measurements: { ...EXAMPLE_OBJ.measurements, colors: [{ hex: '#1E2430', share_bp: 9999 }] },
  };
  assert.throws(() => core.validateStyleDna(badBp), /10000/);
});

test('computeStyleHash matches Python sorted compact JSON SHA-256 byte-for-byte', () => {
  const jsHash = core.computeStyleHash(EXAMPLE_OBJ);
  const pyOut = execFileSync('python', [
    '-c',
    'import hashlib, json, sys; o = json.loads(sys.argv[1]); print(hashlib.sha256(json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(",",":")).encode("utf-8")).hexdigest())',
    JSON.stringify(EXAMPLE_OBJ),
  ], { encoding: 'utf8' }).trim();
  assert.equal(jsHash, pyOut);

  const imported = core.importStyleJson('```json\n' + JSON.stringify(EXAMPLE_OBJ) + '\n```');
  assert.equal(core.computeStyleHash(imported), jsHash);
});

test('CPU measurements determinism, shim :46454 block, and mock DGX1 extract roundtrip', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'style-dna-js-'));
  const imgPath = path.join(tmpDir, 'test.png');
  execFileSync('python', [
    '-c',
    'import sys; from PIL import Image; im=Image.new("RGB",(120,80),(40,120,210)); im.save(sys.argv[1],"PNG")',
    imgPath,
  ]);

  const m1 = core.computeMeasurementsFromFile(imgPath);
  const m2 = core.computeMeasurementsFromFile(imgPath);
  assert.deepEqual(m1, m2);
  assert.equal(m1.measurements.aspect_ratio, '3:2');
  assert.equal(m1.measurements.colors.reduce((s, c) => s + c.share_bp, 0), 10000);

  await assert.rejects(
    core.extractStyleFromDgx1({ imagePath: imgPath, endpointUrl: 'http://127.0.0.1:46454/api/style-dna/extract', bearerToken: 'tok' }),
    (e) => e.code === 'FORBIDDEN_SHIM_BYPASS'
  );

  const semantic = {
    overview: EXAMPLE_OBJ.overview,
    palette: EXAMPLE_OBJ.palette,
    lighting: EXAMPLE_OBJ.lighting,
    composition: EXAMPLE_OBJ.composition,
    materials_geometry: EXAMPLE_OBJ.materials_geometry,
    typography: null,
    reproduction: EXAMPLE_OBJ.reproduction,
  };
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer unit-tok') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: { code: 'UNAUTHORIZED', message: 'bad' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, semantic, provenance: { prompt_version: '2.1', pixel_version: '1' } }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/api/style-dna/extract`;
    const res = await core.extractStyleFromDgx1({ imagePath: imgPath, endpointUrl: url, bearerToken: 'unit-tok' });
    assert.equal(res.style.schema_version, '1.0');
    assert.equal(res.provenance.prompt_version, '2.1');
    core.validateStyleDna(res.style);

    await assert.rejects(
      core.extractStyleFromDgx1({ imagePath: imgPath, endpointUrl: url, bearerToken: 'wrong' }),
      (e) => e.code === 'UNAUTHORIZED'
    );
  } finally {
    srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
