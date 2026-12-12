'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { execFileSync } = require('child_process');

const SCHEMA_PATH = path.join(__dirname, 'style-dna-schema.json');
const MEASURE_PY = path.join(__dirname, 'style_dna_measure.py');
const SCHEMA_VERSION = '1.0';
const MAX_IMPORT_BYTES = 65536;
const MAX_PIXELS = 24_000_000;

const SEVEN_LAYERS = [
  'overview',
  'palette',
  'lighting',
  'composition',
  'materials_geometry',
  'typography',
  'reproduction',
];

const ENUMS = {
  overview: {
    medium: new Set(['anime', 'photo', 'illustration', 'painting', '3d', 'pixel_art', 'graphic_design', null]),
    rendering: new Set(['flat', 'anime_coloring', 'painterly', 'realistic', 'photorealistic', 'graphic', null]),
  },
  palette: {
    temperature: new Set(['warm', 'neutral', 'cool', 'mixed', null]),
    saturation: new Set(['muted', 'balanced', 'vivid', 'monochrome', null]),
    contrast: new Set(['low', 'medium', 'high', null]),
    scheme: new Set(['pastel', 'monochrome', 'limited', 'varied', null]),
  },
  lighting: {
    quality: new Set(['soft', 'hard', 'diffuse', 'mixed', null]),
    direction: new Set(['front', 'side', 'back', 'top', 'ambient', 'mixed', null]),
    atmosphere: new Set(['clear', 'hazy', 'moody', 'bright', null]),
    film_grain: new Set(['none', 'subtle', 'pronounced', null]),
  },
  composition: {
    framing: new Set(['close_up', 'medium_shot', 'wide_shot', 'full_frame', null]),
    viewpoint: new Set(['eye_level', 'high_angle', 'low_angle', 'top_down', 'isometric', null]),
    depth_of_field: new Set(['shallow', 'deep', 'flat', null]),
    balance: new Set(['centered', 'symmetrical', 'asymmetrical', 'grid', null]),
  },
  materials_geometry: {
    linework: new Set(['clean', 'fine', 'bold', 'sketchy', 'none', null]),
    shading: new Set(['flat', 'cel', 'gradient', 'painterly', 'realistic', null]),
    surface: new Set(['matte', 'glossy', 'paper', 'textured', 'smooth', null]),
    stylization: new Set(['simplified', 'moderate', 'exaggerated', 'naturalistic', null]),
  },
  typography: {
    family: new Set(['sans_serif', 'serif', 'monospace', 'handwritten', 'display', null]),
    weight: new Set(['light', 'regular', 'bold', 'heavy', null]),
    alignment: new Set(['left', 'center', 'right', 'mixed', null]),
  },
};

class StyleDnaError extends Error {
  constructor(code, message, httpStatus = 400) {
    super(message);
    this.name = 'StyleDnaError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function normalizeTrait(text) {
  const cleaned = String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  return cleaned || String(text).toLowerCase().trim();
}

function assertNoDuplicateKeysInJson(rawText) {
  let i = 0;
  const n = rawText.length;

  function skipWs() {
    while (i < n && (rawText[i] === ' ' || rawText[i] === '\t' || rawText[i] === '\r' || rawText[i] === '\n')) {
      i++;
    }
  }

  function readString() {
    if (rawText[i] !== '"') throw new StyleDnaError('INVALID_JSON', 'Expected string', 422);
    const start = i;
    i++;
    while (i < n) {
      const ch = rawText[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') {
        i++;
        return JSON.parse(rawText.slice(start, i));
      }
      i++;
    }
    throw new StyleDnaError('INVALID_JSON', 'Unterminated string', 422);
  }

  function parseValue() {
    skipWs();
    if (i >= n) throw new StyleDnaError('INVALID_JSON', 'Unexpected EOF', 422);
    const ch = rawText[i];
    if (ch === '{') {
      i++;
      const seen = new Set();
      skipWs();
      if (rawText[i] === '}') {
        i++;
        return;
      }
      while (i < n) {
        skipWs();
        const key = readString();
        if (seen.has(key)) {
          throw new StyleDnaError('INVALID_JSON', `Duplicate JSON key: ${key}`, 422);
        }
        seen.add(key);
        skipWs();
        if (rawText[i] !== ':') throw new StyleDnaError('INVALID_JSON', 'Expected ":"', 422);
        i++;
        parseValue();
        skipWs();
        if (rawText[i] === '}') {
          i++;
          return;
        }
        if (rawText[i] !== ',') throw new StyleDnaError('INVALID_JSON', 'Expected "," or "}"', 422);
        i++;
      }
      throw new StyleDnaError('INVALID_JSON', 'Unterminated object', 422);
    }
    if (ch === '[') {
      i++;
      skipWs();
      if (rawText[i] === ']') {
        i++;
        return;
      }
      while (i < n) {
        parseValue();
        skipWs();
        if (rawText[i] === ']') {
          i++;
          return;
        }
        if (rawText[i] !== ',') throw new StyleDnaError('INVALID_JSON', 'Expected "," or "]"', 422);
        i++;
      }
      throw new StyleDnaError('INVALID_JSON', 'Unterminated array', 422);
    }
    if (ch === '"') {
      readString();
      return;
    }
    const rest = rawText.slice(i);
    const m = /^(true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(rest);
    if (!m) {
      throw new StyleDnaError('INVALID_JSON', 'Disallowed token or invalid literal (e.g. NaN/Infinity)', 422);
    }
    i += m[0].length;
  }

  parseValue();
  skipWs();
  if (i !== n) {
    throw new StyleDnaError('INVALID_JSON', 'Trailing characters after JSON object', 422);
  }
}

function strictJsonParse(rawText, maxBytes = MAX_IMPORT_BYTES) {
  if (typeof rawText !== 'string') {
    throw new StyleDnaError('INVALID_JSON', 'JSON input must be a string', 422);
  }
  const byteLen = Buffer.byteLength(rawText, 'utf8');
  if (byteLen > maxBytes) {
    throw new StyleDnaError('INVALID_JSON', `JSON exceeds ${maxBytes} byte limit`, 422);
  }
  assertNoDuplicateKeysInJson(rawText);
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new StyleDnaError('INVALID_JSON', `Malformed JSON: ${err.message}`, 422);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StyleDnaError('INVALID_JSON', 'Top-level JSON must be an object', 422);
  }
  return parsed;
}

function validateLayerObject(name, val, spec) {
  if (val === null) return;
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new StyleDnaError('INVALID_STYLE', `${name} must be an object or null`, 422);
  }
  const expectedKeys = Object.keys(spec);
  const actualKeys = Object.keys(val);
  if (actualKeys.length !== expectedKeys.length || !expectedKeys.every((k) => Object.prototype.hasOwnProperty.call(val, k))) {
    throw new StyleDnaError('INVALID_STYLE', `${name} has missing or unexpected fields`, 422);
  }
  for (const k of expectedKeys) {
    const allowed = spec[k];
    const v = val[k];
    if (!allowed.has(v)) {
      throw new StyleDnaError('INVALID_STYLE', `Invalid enum value ${name}.${k}=${String(v)}`, 422);
    }
  }
}

function validateStyleDna(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new StyleDnaError('INVALID_STYLE', 'Style DNA must be an object', 422);
  }
  if (obj.schema_version !== SCHEMA_VERSION) {
    throw new StyleDnaError('UNSUPPORTED_SCHEMA', "Only schema_version='1.0' is supported", 400);
  }
  const allowedTop = new Set(['schema_version', 'measurements', ...SEVEN_LAYERS]);
  const topKeys = Object.keys(obj);
  if (topKeys.length !== allowedTop.size || !Array.from(allowedTop).every((k) => Object.prototype.hasOwnProperty.call(obj, k))) {
    throw new StyleDnaError('INVALID_STYLE', 'Missing or disallowed top-level fields', 422);
  }

  const m = obj.measurements;
  if (m !== null) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements must be an object or null', 422);
    }
    const mKeys = ['image_sha256', 'width', 'height', 'aspect_ratio', 'colors'];
    if (Object.keys(m).length !== mKeys.length || !mKeys.every((k) => Object.prototype.hasOwnProperty.call(m, k))) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements has missing or unexpected fields', 422);
    }
    if (typeof m.image_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.image_sha256)) {
      throw new StyleDnaError('INVALID_STYLE', 'Invalid measurements.image_sha256', 422);
    }
    if (!Number.isInteger(m.width) || m.width < 1 || m.width > 24000) {
      throw new StyleDnaError('INVALID_STYLE', 'Invalid measurements.width', 422);
    }
    if (!Number.isInteger(m.height) || m.height < 1 || m.height > 24000) {
      throw new StyleDnaError('INVALID_STYLE', 'Invalid measurements.height', 422);
    }
    if (m.width * m.height > MAX_PIXELS) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements pixel count exceeds 24,000,000', 422);
    }
    const g = gcd(m.width, m.height);
    const expectedRatio = `${m.width / g}:${m.height / g}`;
    if (typeof m.aspect_ratio !== 'string' || m.aspect_ratio.length > 21 || m.aspect_ratio !== expectedRatio) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements.aspect_ratio mismatch', 422);
    }
    if (!Array.isArray(m.colors) || m.colors.length < 1 || m.colors.length > 6) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements.colors length must be 1..6', 422);
    }
    const hexSeen = new Set();
    let totalBp = 0;
    for (const c of m.colors) {
      if (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).length !== 2) {
        throw new StyleDnaError('INVALID_STYLE', 'Invalid color entry', 422);
      }
      if (typeof c.hex !== 'string' || !/^#[0-9A-F]{6}$/.test(c.hex)) {
        throw new StyleDnaError('INVALID_STYLE', 'Invalid color hex', 422);
      }
      if (hexSeen.has(c.hex)) {
        throw new StyleDnaError('INVALID_STYLE', 'Duplicate color hex', 422);
      }
      hexSeen.add(c.hex);
      if (!Number.isInteger(c.share_bp) || c.share_bp < 1 || c.share_bp > 10000) {
        throw new StyleDnaError('INVALID_STYLE', 'Invalid share_bp', 422);
      }
      totalBp += c.share_bp;
    }
    if (totalBp !== 10000) {
      throw new StyleDnaError('INVALID_STYLE', 'measurements.colors share_bp sum must equal 10000', 422);
    }
  }

  for (const layer of ['overview', 'palette', 'lighting', 'composition', 'materials_geometry', 'typography']) {
    validateLayerObject(layer, obj[layer], ENUMS[layer]);
  }

  const r = obj.reproduction;
  if (r !== null) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).length !== 2 || !Array.isArray(r.must_keep) || !Array.isArray(r.avoid)) {
      throw new StyleDnaError('INVALID_STYLE', 'Invalid reproduction block', 422);
    }
    for (const field of ['must_keep', 'avoid']) {
      if (r[field].length > 5) {
        throw new StyleDnaError('INVALID_STYLE', `reproduction.${field} exceeds 5 items`, 422);
      }
      const rawSeen = new Set();
      for (const s of r[field]) {
        if (typeof s !== 'string' || s.length < 1 || s.length > 160) {
          throw new StyleDnaError('INVALID_STYLE', `Invalid string in reproduction.${field}`, 422);
        }
        if (rawSeen.has(s)) {
          throw new StyleDnaError('INVALID_STYLE', `Duplicate entry in reproduction.${field}`, 422);
        }
        rawSeen.add(s);
      }
    }
    const keepNorm = r.must_keep.map(normalizeTrait);
    const avoidNorm = r.avoid.map(normalizeTrait);
    if (new Set(keepNorm).size !== keepNorm.length || new Set(avoidNorm).size !== avoidNorm.length) {
      throw new StyleDnaError('INVALID_STYLE', 'Duplicate normalized trait in reproduction', 422);
    }
    const keepSet = new Set(keepNorm);
    for (const a of avoidNorm) {
      if (keepSet.has(a)) {
        throw new StyleDnaError('INVALID_STYLE', 'reproduction.must_keep and reproduction.avoid overlap', 422);
      }
    }
  }
  return obj;
}

function canonicalJsonStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJsonStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(value[k])}`).join(',')}}`;
}

function computeStyleHash(obj) {
  validateStyleDna(obj);
  const canonical = canonicalJsonStringify(obj);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function assembleStyleDna(measurements, semantic) {
  if (!semantic || typeof semantic !== 'object' || Array.isArray(semantic)) {
    throw new StyleDnaError('INVALID_STYLE_OUTPUT', 'Semantic payload must be an object', 422);
  }
  if (Object.prototype.hasOwnProperty.call(semantic, 'schema_version') || Object.prototype.hasOwnProperty.call(semantic, 'measurements')) {
    throw new StyleDnaError('INVALID_STYLE_OUTPUT', 'Semantic payload cannot set schema_version or measurements', 422);
  }
  const combined = { schema_version: SCHEMA_VERSION, measurements };
  for (const k of SEVEN_LAYERS) {
    if (!Object.prototype.hasOwnProperty.call(semantic, k)) {
      throw new StyleDnaError('INVALID_STYLE_OUTPUT', `Missing semantic layer: ${k}`, 422);
    }
    combined[k] = semantic[k];
  }
  const extra = Object.keys(semantic).filter((k) => !SEVEN_LAYERS.includes(k));
  if (extra.length > 0) {
    throw new StyleDnaError('INVALID_STYLE_OUTPUT', `Unexpected semantic fields: ${extra.join(',')}`, 422);
  }
  return validateStyleDna(combined);
}

function importStyleJson(rawText) {
  let txt = String(rawText || '').trim();
  if (txt.startsWith('```') && txt.endsWith('```')) {
    const lines = txt.split(/\r?\n/);
    if (lines.length >= 2) {
      txt = lines.slice(1, -1).join('\n').trim();
    }
  }
  const parsed = strictJsonParse(txt, MAX_IMPORT_BYTES);
  return validateStyleDna(parsed);
}

function computeMeasurementsFromFile(imagePath, pythonExe = process.env.STYLE_DNA_PYTHON || 'python') {
  try {
    // Python cannot open Electron's virtual app.asar path. Send the bundled script via stdin.
    const packed = __dirname.split(path.sep).includes('app.asar');
    const out = execFileSync(pythonExe, [packed ? '-' : MEASURE_PY, imagePath], {
      input: packed ? fs.readFileSync(MEASURE_PY) : undefined,
      encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
    });
    return JSON.parse(out);
  } catch (err) {
    const msg = (err.stderr || err.message || '').toString();
    if (msg.includes('IMAGE_TOO_LARGE')) throw new StyleDnaError('IMAGE_TOO_LARGE', msg, 413);
    if (msg.includes('UNSUPPORTED_IMAGE')) throw new StyleDnaError('UNSUPPORTED_IMAGE', msg, 415);
    throw new StyleDnaError('INVALID_IMAGE', msg || 'Image measurement failed', 422);
  }
}

function extractStyleFromDgx1({
  imagePath,
  endpointUrl,
  bearerToken,
  connectTimeoutMs = 2000,
  readTimeoutMs = 120000,
  signal = null,
  pythonExe = process.env.STYLE_DNA_PYTHON || 'python',
}) {
  return new Promise((resolve, reject) => {
    if (!bearerToken) {
      reject(new StyleDnaError('UNAUTHORIZED', 'Missing DGX1 Bearer token', 401));
      return;
    }
    let measInfo;
    try {
      measInfo = computeMeasurementsFromFile(imagePath, pythonExe);
    } catch (err) {
      reject(err);
      return;
    }
    const rawBytes = fs.readFileSync(imagePath);
    const u = new URL(endpointUrl);
    if (u.port === '46454') {
      reject(new StyleDnaError('FORBIDDEN_SHIM_BYPASS', 'Style DNA must bypass llama-server-shim (:46454)', 400));
      return;
    }
    const boundary = `----GemmaStyleDna${crypto.randomBytes(12).toString('hex')}`;
    const part1 = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="schema_version"\r\n\r\n${SCHEMA_VERSION}\r\n`,
      'utf8'
    );
    const part2Head = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="input"\r\nContent-Type: ${measInfo.mime}\r\n\r\n`,
      'utf8'
    );
    const partTail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const body = Buffer.concat([part1, part2Head, rawBytes, partTail]);

    const lib = u.protocol === 'https:' ? https : http;
    let settled = false;
    let connected = false;
    let connectTimer = null;
    let readTimer = null;

    const cleanupTimers = () => {
      if (connectTimer) clearTimeout(connectTimer);
      if (readTimer) clearTimeout(readTimer);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      reject(err);
    };

    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
          Authorization: `Bearer ${bearerToken}`,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (settled) return;
          cleanupTimers();
          const txt = Buffer.concat(chunks).toString('utf8');
          let parsed;
          try {
            parsed = strictJsonParse(txt, 262144);
          } catch (e) {
            settled = true;
            reject(e);
            return;
          }
          if (res.statusCode !== 200 || !parsed.ok) {
            const errObj = parsed.error || {};
            settled = true;
            reject(new StyleDnaError(errObj.code || 'ANALYZER_ERROR', errObj.message || `HTTP ${res.statusCode}`, res.statusCode));
            return;
          }
          try {
            const style = assembleStyleDna(measInfo.measurements, parsed.semantic);
            settled = true;
            resolve({ ok: true, style, provenance: parsed.provenance || null });
          } catch (e) {
            settled = true;
            reject(e);
          }
        });
      }
    );

    connectTimer = setTimeout(() => {
      if (!connected) {
        req.destroy(new StyleDnaError('ANALYZER_UNAVAILABLE', `Connect timeout after ${connectTimeoutMs}ms`, 503));
      }
    }, connectTimeoutMs);

    req.on('socket', (sock) => {
      sock.on('connect', () => {
        connected = true;
        if (connectTimer) clearTimeout(connectTimer);
        readTimer = setTimeout(() => {
          req.destroy(new StyleDnaError('ANALYSIS_TIMEOUT', `Analysis timed out after ${readTimeoutMs}ms`, 504));
        }, readTimeoutMs);
      });
    });

    if (signal) {
      const onAbort = () => req.destroy(new StyleDnaError('CANCELLED', 'Request cancelled by caller', 499));
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    req.on('error', (err) => {
      if (err instanceof StyleDnaError) {
        fail(err);
      } else {
        fail(new StyleDnaError('ANALYZER_UNAVAILABLE', `Endpoint error: ${err.message}`, 503));
      }
    });

    req.end(body);
  });
}

async function runCli(argv = process.argv.slice(2)) {
  const [cmd, target, ...rest] = argv;
  if (!cmd || !target) {
    console.error('Usage: node style-dna-core.js <measure|validate|extract> <file> [--endpoint URL] [--token-file PATH] [--export PATH]');
    process.exit(2);
  }
  const flags = {};
  for (let i = 0; i < rest.length; i += 2) {
    flags[rest[i]] = rest[i + 1];
  }
  if (cmd === 'measure') {
    console.log(JSON.stringify(computeMeasurementsFromFile(target), null, 2));
    return;
  }
  if (cmd === 'validate') {
    const obj = importStyleJson(fs.readFileSync(target, 'utf8'));
    console.log(JSON.stringify({ ok: true, style_hash: computeStyleHash(obj) }, null, 2));
    return;
  }
  if (cmd === 'extract') {
    const endpointUrl = flags['--endpoint'] || 'http://127.0.0.1:18466/api/style-dna/extract';
    const token = flags['--token-file']
      ? fs.readFileSync(flags['--token-file'], 'utf8').trim()
      : (process.env.STYLE_DNA_TOKEN || '');
    const res = await extractStyleFromDgx1({ imagePath: target, endpointUrl, bearerToken: token });
    if (flags['--export']) {
      fs.writeFileSync(flags['--export'], JSON.stringify(res.style, null, 2), 'utf8');
    }
    console.log(JSON.stringify({ ok: true, style_hash: computeStyleHash(res.style), provenance: res.provenance }, null, 2));
    return;
  }
  process.exit(2);
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error(JSON.stringify({ ok: false, code: err.code || 'ERROR', message: err.message }));
    process.exit(1);
  });
}

module.exports = {
  SCHEMA_PATH,
  SCHEMA_VERSION,
  StyleDnaError,
  assembleStyleDna,
  computeMeasurementsFromFile,
  computeStyleHash,
  extractStyleFromDgx1,
  importStyleJson,
  strictJsonParse,
  validateStyleDna,
};
