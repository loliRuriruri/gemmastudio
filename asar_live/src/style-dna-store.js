'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {
  SCHEMA_VERSION,
  StyleDnaError,
  computeStyleHash,
  importStyleJson,
  strictJsonParse,
  validateStyleDna,
} = require('./style-dna-core');

const STORE_RECORD_VERSION = 1;
const CACHE_RECORD_VERSION = 1;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const PROVENANCE_FIELDS = [
  'extractor_profile',
  'vlm_model',
  'vlm_revision',
  'prompt_version',
  'pixel_version',
];

class StorageUnavailableError extends StyleDnaError {
  constructor(message, code = 'STORAGE_UNAVAILABLE') {
    super(code, message, 503);
    this.name = 'StorageUnavailableError';
  }
}

class RevisionConflictError extends StyleDnaError {
  constructor(presetId, expectedRevision, actualRevision) {
    super(
      'REVISION_CONFLICT',
      `Preset ${presetId} revision conflict: expected ${expectedRevision}, actual ${actualRevision}`,
      409
    );
    this.name = 'RevisionConflictError';
    this.presetId = presetId;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

function assertNoSymlinkInHierarchy(targetPath, stopAtPath = null) {
  let current = path.resolve(targetPath);
  const stopAt = stopAtPath ? path.resolve(stopAtPath) : null;
  while (true) {
    try {
      const st = fs.lstatSync(current);
      if (st.isSymbolicLink()) {
        throw new StyleDnaError('PATH_TRAVERSAL', `Symlink forbidden in Style DNA path: ${current}`, 400);
      }
    } catch (err) {
      if (err instanceof StyleDnaError) throw err;
      if (err && err.code !== 'ENOENT') throw err;
    }
    if (stopAt && current === stopAt) break;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function assertWithinRoot(rootPath, childPath) {
  const rootResolved = path.resolve(rootPath);
  const childResolved = path.resolve(childPath);
  const rel = path.relative(rootResolved, childResolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new StyleDnaError('PATH_TRAVERSAL', 'Path escapes Style DNA storage root', 400);
  }
}

function validatePresetName(name) {
  if (typeof name !== 'string') {
    throw new StyleDnaError('INVALID_NAME', 'Preset name must be a string', 400);
  }
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    throw new StyleDnaError('INVALID_NAME', 'Preset name must be 1..80 characters', 400);
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new StyleDnaError('INVALID_NAME', 'Preset name contains disallowed control characters', 400);
  }
  return trimmed;
}

function validatePresetUuid(presetId) {
  if (typeof presetId !== 'string' || !UUID_V4_RE.test(presetId)) {
    throw new StyleDnaError('INVALID_PRESET_ID', 'Invalid preset_id UUIDv4', 400);
  }
  return presetId;
}

function normalizeProvenance(provenance, requireComplete = false) {
  if (provenance === null || provenance === undefined) {
    if (requireComplete) {
      throw new StyleDnaError('INVALID_PROVENANCE', 'Extracted Style DNA requires full provenance', 400);
    }
    return null;
  }
  if (typeof provenance !== 'object' || Array.isArray(provenance)) {
    throw new StyleDnaError('INVALID_PROVENANCE', 'Provenance must be an object or null', 400);
  }
  const clean = {};
  for (const field of PROVENANCE_FIELDS) {
    const raw = provenance[field];
    if (typeof raw !== 'string' || raw.trim().length === 0 || raw.length > 200) {
      throw new StyleDnaError('INVALID_PROVENANCE', `Invalid or missing provenance.${field}`, 400);
    }
    clean[field] = raw.trim();
  }
  return clean;
}

function computeCacheKey({
  rawImageSha256,
  provenance,
  schemaVersion = SCHEMA_VERSION,
}) {
  if (typeof rawImageSha256 !== 'string' || !SHA256_RE.test(rawImageSha256)) {
    throw new StyleDnaError('INVALID_CACHE_KEY', 'raw_image_sha256 must be 64 lowercase hex chars', 400);
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    throw new StyleDnaError('UNSUPPORTED_SCHEMA', "Only schema_version='1.0' is supported", 400);
  }
  const prov = normalizeProvenance(provenance, true);
  const material = {
    extractor_profile: prov.extractor_profile,
    pixel_version: prov.pixel_version,
    prompt_version: prov.prompt_version,
    raw_image_sha256: rawImageSha256,
    schema_version: schemaVersion,
    vlm_model: prov.vlm_model,
    vlm_revision: prov.vlm_revision,
  };
  const keys = Object.keys(material).sort();
  const canonical = `{${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(material[k])}`).join(',')}}`;
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function atomicWriteJson(targetPath, obj, stopAtRoot) {
  assertWithinRoot(stopAtRoot, targetPath);
  const dir = path.dirname(targetPath);
  assertNoSymlinkInHierarchy(targetPath, stopAtRoot);
  fs.mkdirSync(dir, { recursive: true });
  assertNoSymlinkInHierarchy(dir, stopAtRoot);

  const tmpName = `.tmp-${process.pid}-${crypto.randomBytes(8).toString('hex')}.json`;
  const tmpPath = path.join(dir, tmpName);
  const payload = `${JSON.stringify(obj, null, 2)}\n`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'wx', 0o600);
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    try {
      const targetStat = fs.lstatSync(targetPath);
      if (targetStat.isSymbolicLink()) {
        throw new StyleDnaError('PATH_TRAVERSAL', 'Target file cannot be a symlink', 400);
      }
    } catch (err) {
      if (err && err.code !== 'ENOENT') throw err;
    }
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (err && (err.code === 'EROFS' || err.code === 'EACCES' || err.code === 'EPERM')) {
      throw new StorageUnavailableError(`Style DNA storage is read-only or inaccessible: ${err.message}`);
    }
    if (err && err.code === 'ENOSPC') {
      throw new StorageUnavailableError('Insufficient disk space for Style DNA storage');
    }
    throw err;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (_) {}
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {}
  }
}

class GemmaStyleDnaStore {
  constructor({
    styleRoot,
    forbiddenOutputRoot = null,
    nowFn = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  }) {
    if (!styleRoot || !path.isAbsolute(String(styleRoot))) {
      throw new StorageUnavailableError('GemmaStyleDnaStore requires an absolute styleRoot path');
    }
    this.root = path.resolve(String(styleRoot));
    this.presetsDir = path.join(this.root, 'presets');
    this.cacheDir = path.join(this.root, 'cache');
    this.nowFn = nowFn;

    if (forbiddenOutputRoot) {
      const outResolved = path.resolve(String(forbiddenOutputRoot));
      const rootCmp = process.platform === 'win32' ? this.root.toLowerCase() : this.root;
      const outCmp = process.platform === 'win32' ? outResolved.toLowerCase() : outResolved;
      const relOutToRoot = path.relative(outCmp, rootCmp);
      const relRootToOut = path.relative(rootCmp, outCmp);
      if (
        relOutToRoot === '' ||
        (!relOutToRoot.startsWith('..') && !path.isAbsolute(relOutToRoot)) ||
        (!relRootToOut.startsWith('..') && !path.isAbsolute(relRootToOut))
      ) {
        throw new StorageUnavailableError('Style DNA store must not overlap Creator outputs');
      }
    }
    assertNoSymlinkInHierarchy(this.root);
  }

  _presetPath(presetId) {
    const id = validatePresetUuid(presetId);
    const p = path.join(this.presetsDir, `${id}.json`);
    assertWithinRoot(this.root, p);
    assertNoSymlinkInHierarchy(p, this.root);
    return p;
  }

  _cachePath(cacheKey) {
    if (typeof cacheKey !== 'string' || !SHA256_RE.test(cacheKey)) {
      throw new StyleDnaError('INVALID_CACHE_KEY', 'Invalid cache key hash', 400);
    }
    const p = path.join(this.cacheDir, `${cacheKey}.json`);
    assertWithinRoot(this.root, p);
    assertNoSymlinkInHierarchy(p, this.root);
    return p;
  }

  _ensureReady(write = false) {
    assertNoSymlinkInHierarchy(this.root);
    if (write) {
      fs.mkdirSync(this.presetsDir, { recursive: true });
      fs.mkdirSync(this.cacheDir, { recursive: true });
      assertNoSymlinkInHierarchy(this.presetsDir, this.root);
      assertNoSymlinkInHierarchy(this.cacheDir, this.root);
    }
  }

  _readPresetFile(filePath, expectedId = null) {
    assertNoSymlinkInHierarchy(filePath, this.root);
    const raw = fs.readFileSync(filePath, 'utf8');
    const rec = strictJsonParse(raw, 262144);
    if (rec.record_version !== STORE_RECORD_VERSION) {
      throw new StyleDnaError('INVALID_RECORD', 'Unsupported preset record version', 422);
    }
    validatePresetUuid(rec.preset_id);
    if (expectedId && rec.preset_id !== expectedId) {
      throw new StyleDnaError('INVALID_RECORD', 'Preset ID filename mismatch', 422);
    }
    if (!Number.isInteger(rec.revision) || rec.revision < 1) {
      throw new StyleDnaError('INVALID_RECORD', 'Invalid preset revision', 422);
    }
    const style = validateStyleDna(rec.style);
    const hash = computeStyleHash(style);
    if (rec.style_hash !== hash) {
      throw new StyleDnaError('CORRUPT_PRESET', 'Preset style_hash integrity mismatch', 422);
    }
    return rec;
  }

  _parseStyleInput(rawOrObj) {
    if (typeof rawOrObj === 'string') {
      return importStyleJson(rawOrObj);
    }
    return validateStyleDna(rawOrObj);
  }

  importPreset(rawOrObj, name, { origin = 'imported', provenance = null } = {}) {
    if (origin !== 'imported' && origin !== 'extracted') {
      throw new StyleDnaError('INVALID_ORIGIN', 'origin must be imported or extracted', 400);
    }
    const cleanName = validatePresetName(name);
    const style = this._parseStyleInput(rawOrObj);
    const cleanProv = normalizeProvenance(provenance, origin === 'extracted');
    const now = this.nowFn();
    const presetId = crypto.randomUUID();
    const record = {
      record_version: STORE_RECORD_VERSION,
      preset_id: presetId,
      name: cleanName,
      revision: 1,
      created_at: now,
      updated_at: now,
      origin,
      style_hash: computeStyleHash(style),
      provenance: cleanProv,
      style,
    };
    this._ensureReady(true);
    atomicWriteJson(this._presetPath(presetId), record, this.root);
    return JSON.parse(JSON.stringify(record));
  }

  getPreset(presetId) {
    this._ensureReady(false);
    const p = this._presetPath(presetId);
    if (!fs.existsSync(p)) {
      throw new StyleDnaError('PRESET_NOT_FOUND', `Preset not found: ${presetId}`, 404);
    }
    return this._readPresetFile(p, presetId);
  }

  listPresets({ query = '' } = {}) {
    this._ensureReady(false);
    if (!fs.existsSync(this.presetsDir)) return [];
    assertNoSymlinkInHierarchy(this.presetsDir, this.root);
    const q = String(query || '').trim().toLowerCase();
    const entries = fs.readdirSync(this.presetsDir, { withFileTypes: true });
    const out = [];
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.endsWith('.json') || ent.name.startsWith('.')) continue;
      const stem = ent.name.slice(0, -5);
      if (!UUID_V4_RE.test(stem)) continue;
      const rec = this._readPresetFile(path.join(this.presetsDir, ent.name), stem);
      if (q && !rec.name.toLowerCase().includes(q)) continue;
      out.push({
        preset_id: rec.preset_id,
        name: rec.name,
        revision: rec.revision,
        created_at: rec.created_at,
        updated_at: rec.updated_at,
        origin: rec.origin,
        style_hash: rec.style_hash,
        provenance: rec.provenance,
      });
    }
    out.sort((a, b) => {
      if (a.updated_at !== b.updated_at) return b.updated_at.localeCompare(a.updated_at);
      if (a.name !== b.name) return a.name.localeCompare(b.name);
      return a.preset_id.localeCompare(b.preset_id);
    });
    return out;
  }

  renamePreset(presetId, newName, { expectedRevision } = {}) {
    if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
      throw new StyleDnaError('INVALID_REVISION', 'expectedRevision must be a positive integer', 400);
    }
    const cleanName = validatePresetName(newName);
    this._ensureReady(true);
    const p = this._presetPath(presetId);
    if (!fs.existsSync(p)) {
      throw new StyleDnaError('PRESET_NOT_FOUND', `Preset not found: ${presetId}`, 404);
    }
    const rec = this._readPresetFile(p, presetId);
    if (rec.revision !== expectedRevision) {
      throw new RevisionConflictError(presetId, expectedRevision, rec.revision);
    }
    rec.name = cleanName;
    rec.revision += 1;
    rec.updated_at = this.nowFn();
    atomicWriteJson(p, rec, this.root);
    return JSON.parse(JSON.stringify(rec));
  }

  replacePresetJson(presetId, rawOrObj, { expectedRevision, origin = 'imported', provenance = null } = {}) {
    if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
      throw new StyleDnaError('INVALID_REVISION', 'expectedRevision must be a positive integer', 400);
    }
    if (origin !== 'imported' && origin !== 'extracted') {
      throw new StyleDnaError('INVALID_ORIGIN', 'origin must be imported or extracted', 400);
    }
    // Validate replacement payload strictly BEFORE touching disk record
    const style = this._parseStyleInput(rawOrObj);
    const cleanProv = normalizeProvenance(provenance, origin === 'extracted');
    const styleHash = computeStyleHash(style);

    this._ensureReady(true);
    const p = this._presetPath(presetId);
    if (!fs.existsSync(p)) {
      throw new StyleDnaError('PRESET_NOT_FOUND', `Preset not found: ${presetId}`, 404);
    }
    const rec = this._readPresetFile(p, presetId);
    if (rec.revision !== expectedRevision) {
      throw new RevisionConflictError(presetId, expectedRevision, rec.revision);
    }
    rec.style = style;
    rec.style_hash = styleHash;
    rec.origin = origin;
    rec.provenance = cleanProv;
    rec.revision += 1;
    rec.updated_at = this.nowFn();
    atomicWriteJson(p, rec, this.root);
    return JSON.parse(JSON.stringify(rec));
  }

  deletePreset(presetId, { expectedRevision = null } = {}) {
    this._ensureReady(true);
    const p = this._presetPath(presetId);
    if (!fs.existsSync(p)) {
      throw new StyleDnaError('PRESET_NOT_FOUND', `Preset not found: ${presetId}`, 404);
    }
    const rec = this._readPresetFile(p, presetId);
    if (expectedRevision !== null && expectedRevision !== undefined && rec.revision !== expectedRevision) {
      throw new RevisionConflictError(presetId, expectedRevision, rec.revision);
    }
    fs.unlinkSync(p);
    return { deleted: true, preset_id: presetId, revision: rec.revision };
  }

  exportPreset(presetId) {
    const rec = this.getPreset(presetId);
    const jsonText = `${JSON.stringify(rec.style, null, 2)}\n`;
    return {
      preset_id: rec.preset_id,
      name: rec.name,
      revision: rec.revision,
      style_hash: rec.style_hash,
      json_text: jsonText,
    };
  }

  putCache({ rawImageSha256, style, provenance, success = true }) {
    if (success !== true) {
      throw new StyleDnaError('CACHE_REJECTED', 'Only successful analysis results may be cached', 400);
    }
    const validStyle = validateStyleDna(style);
    if (validStyle.measurements && validStyle.measurements.image_sha256 !== rawImageSha256) {
      throw new StyleDnaError('CACHE_REJECTED', 'measurements.image_sha256 does not match raw_image_sha256', 422);
    }
    const cleanProv = normalizeProvenance(provenance, true);
    const key = computeCacheKey({
      rawImageSha256,
      provenance: cleanProv,
      schemaVersion: validStyle.schema_version,
    });
    const entry = {
      cache_version: CACHE_RECORD_VERSION,
      cache_key: key,
      raw_image_sha256: rawImageSha256,
      schema_version: validStyle.schema_version,
      provenance: cleanProv,
      style_hash: computeStyleHash(validStyle),
      cached_at: this.nowFn(),
      style: validStyle,
    };
    this._ensureReady(true);
    atomicWriteJson(this._cachePath(key), entry, this.root);
    return JSON.parse(JSON.stringify(entry));
  }

  getCache({ rawImageSha256, provenance, schemaVersion = SCHEMA_VERSION, bypass = false }) {
    if (bypass) return null;
    const cleanProv = normalizeProvenance(provenance, true);
    const key = computeCacheKey({
      rawImageSha256,
      provenance: cleanProv,
      schemaVersion,
    });
    this._ensureReady(false);
    const p = this._cachePath(key);
    if (!fs.existsSync(p)) return null;
    try {
      const raw = fs.readFileSync(p, 'utf8');
      const entry = strictJsonParse(raw, 262144);
      if (entry.cache_version !== CACHE_RECORD_VERSION || entry.cache_key !== key) return null;
      if (entry.raw_image_sha256 !== rawImageSha256 || entry.schema_version !== schemaVersion) return null;
      const entryProv = normalizeProvenance(entry.provenance, true);
      for (const f of PROVENANCE_FIELDS) {
        if (entryProv[f] !== cleanProv[f]) return null;
      }
      const validStyle = validateStyleDna(entry.style);
      if (computeStyleHash(validStyle) !== entry.style_hash) return null;
      return entry;
    } catch (_) {
      return null;
    }
  }
}

module.exports = {
  CACHE_RECORD_VERSION,
  GemmaStyleDnaStore,
  PROVENANCE_FIELDS,
  RevisionConflictError,
  STORE_RECORD_VERSION,
  StorageUnavailableError,
  assertNoSymlinkInHierarchy,
  atomicWriteJson,
  computeCacheKey,
  normalizeProvenance,
};
