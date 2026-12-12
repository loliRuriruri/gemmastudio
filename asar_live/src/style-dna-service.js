'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  StyleDnaError,
  SCHEMA_VERSION,
  SEVEN_LAYERS,
  computeMeasurementsFromFile,
  computeStyleHash,
  extractStyleFromDgx1,
  importStyleJson,
  SCHEMA_PATH,
  validateStyleDna,
} = require('./style-dna-core');
const {
  GemmaStyleDnaStore,
  StorageUnavailableError,
  RevisionConflictError,
  assertNoSymlinkInHierarchy,
} = require('./style-dna-store');

const DEFAULT_PROVENANCE = {
  extractor_profile: 'dgx1-qwen4-dealignai-q8-korean-fix-mmproj-bf16-llamacpp',
  vlm_model: 'Qwen4 DealignAI Q8 + Korean Fix',
  vlm_revision: 'qwen4-dealignai-q8+mmproj-bf16+lora-multilingual-fix-v3.2@1.0+llamacpp-1579b02',
  prompt_version: '2.2',
  pixel_version: '1',
};

function collectEnumPaths(schema, prefix = [], found = new Map()) {
  if (!schema || typeof schema !== 'object') return found;
  for (const [key, child] of Object.entries(schema.properties || {})) {
    collectEnumPaths(child, [...prefix, key], found);
  }
  for (const branch of schema.anyOf || []) collectEnumPaths(branch, prefix, found);
  for (const value of schema.enum || []) {
    if (typeof value !== 'string') continue;
    const paths = found.get(value) || [];
    paths.push(prefix);
    found.set(value, paths);
  }
  return found;
}

const STYLE_ENUM_PATHS = collectEnumPaths(JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8')));

function stylePathValue(style, keys) {
  let value = style;
  for (const key of keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    value = value[key];
  }
  return value;
}

function normalizeFreshAnalysisStyle(style) {
  const repro = style && style.reproduction;
  if (!repro || typeof repro !== 'object' || !Array.isArray(repro.must_keep) || !Array.isArray(repro.avoid)) return style;
  if (repro.must_keep.every((value) => typeof value === 'string') && repro.avoid.every((value) => typeof value === 'string')) {
    const normalizeTrait = (value) => value.toUpperCase().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
    const originalKeepNorm = repro.must_keep.map(normalizeTrait);
    const originalAvoidNorm = repro.avoid.map(normalizeTrait);
    if (new Set(originalKeepNorm).size !== originalKeepNorm.length ||
        new Set(originalAvoidNorm).size !== originalAvoidNorm.length ||
        originalAvoidNorm.some((value) => originalKeepNorm.includes(value))) {
      throw new StyleDnaError('INVALID_STYLE_SEMANTICS', 'Conflicting or duplicate reproduction traits', 422);
    }
  }
  const mustKeep = [];
  for (const trait of repro.must_keep) {
    const paths = typeof trait === 'string' ? (STYLE_ENUM_PATHS.get(trait) || []) : [];
    if (!paths.length) {
      mustKeep.push(trait);
      continue;
    }
    const exact = paths.filter((keys) => stylePathValue(style, keys) === trait);
    if (exact.length === 1) continue;
    throw new StyleDnaError(
      'INVALID_STYLE_SEMANTICS',
      'A known style enum in reproduction.must_keep is missing from or ambiguous against its canonical field',
      422,
    );
  }
  const normalizeTrait = (value) => String(value).toUpperCase().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  const keepNorm = mustKeep.map(normalizeTrait);
  const avoidNorm = repro.avoid.map(normalizeTrait);
  if (new Set(keepNorm).size !== keepNorm.length || new Set(avoidNorm).size !== avoidNorm.length ||
      avoidNorm.some((value) => keepNorm.includes(value))) {
    throw new StyleDnaError('INVALID_STYLE_SEMANTICS', 'Conflicting or duplicate reproduction traits', 422);
  }
  return { ...style, reproduction: { ...repro, must_keep: mustKeep } };
}

function assertFreshAnalysisProvenance(provenance) {
  if (!provenance || typeof provenance !== 'object' ||
      Object.keys(DEFAULT_PROVENANCE).some((key) => provenance[key] !== DEFAULT_PROVENANCE[key])) {
    throw new StyleDnaError('STALE_ANALYSIS_PROVENANCE', 'DGX1 analysis provenance is stale or incomplete; rerun analysis.', 502);
  }
}
const {
  ALLOWED_COMPILE_LAYERS,
  COMPILER_VERSION,
  LEGACY_COMPILER_VERSION,
  compilerVersionForModel,
  GEMMA_SUPPORTED_MODELS,
  STRENGTH_CAPS,
  compileStyleDna,
} = require('./style-dna-compiler');

const ALLOWED_IMAGE_RE = /\.(png|jpe?g|webp|bmp)$/i;
const MAX_JSON_FILE_BYTES = 256 * 1024;
const FORBIDDEN_SHIM_PORT = '46454';

const MODEL_FILE_MAP = {
  anima: {
    '': 'anima:base',
    'anima-base-v1.0.safetensors': 'anima:base',
    'anima-aesthetic-v1.1.safetensors': 'anima:aesthetic',
    'anima-turbo-v1.2.safetensors': 'anima:turbo',
    'anima-turbo-v1.2b.safetensors': 'anima:turbo_b',
  },
  moss: {
    '': 'moss:sft_int8',
    'moss_image_sft_int8_convrot.safetensors': 'moss:sft_int8',
    'moss_image_base_int8_convrot.safetensors': 'moss:base_int8',
    'mossyume_v02_int8_convrot.safetensors': 'moss:yume_int8',
    'mossyume_v01_int8_convrot.safetensors': 'moss:yume_int8',
    'moss_image_sft_bf16.safetensors': 'moss:sft_bf16',
    'moss_image_base_bf16.safetensors': 'moss:base_bf16',
  },
};

const MODEL_DEFAULT_FILE = {
  'anima:base': 'anima-base-v1.0.safetensors',
  'anima:aesthetic': 'anima-aesthetic-v1.1.safetensors',
  'anima:turbo': 'anima-turbo-v1.2.safetensors',
  'anima:turbo_b': 'anima-turbo-v1.2b.safetensors',
  'moss:sft_int8': 'moss_image_sft_int8_convrot.safetensors',
  'moss:base_int8': 'moss_image_base_int8_convrot.safetensors',
  'moss:yume_int8': 'MossYume_v02_int8_convrot.safetensors',
  'moss:sft_bf16': 'moss_image_sft_bf16.safetensors',
  'moss:base_bf16': 'moss_image_base_bf16.safetensors',
};

function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

function isPathInsideOrEqual(candidatePath, basePath) {
  const rel = path.relative(path.resolve(basePath), path.resolve(candidatePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Strip tokens, base64 image payloads, and internal URLs from error strings and logs.
 */
function redactStyleDnaText(raw, secrets = []) {
  let out = String(raw == null ? '' : raw);
  for (const s of secrets) {
    if (s && typeof s === 'string' && s.length >= 6) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
  out = out.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, 'data:image/[REDACTED]');
  out = out.replace(/https?:\/\/127\.0\.0\.1:\d+\/api\/style-dna[^\s"')>]*/gi, '[DGX1_STYLE_ENDPOINT]');
  return out.slice(0, 500);
}

function resolveGemmaModelId(kind, modelName) {
  const cleanKind = String(kind || '').trim().toLowerCase();
  const table = MODEL_FILE_MAP[cleanKind];
  if (!table) return null;
  const base = path.basename(String(modelName || '').trim()).toLowerCase();
  const modelId = Object.prototype.hasOwnProperty.call(table, base) ? table[base] : null;
  if (!modelId || !Object.prototype.hasOwnProperty.call(GEMMA_SUPPORTED_MODELS, modelId)) {
    return null;
  }
  return modelId;
}

function defaultInstalledFilesSnapshot(getDiffusionModelFiles) {
  const rawList = typeof getDiffusionModelFiles === 'function' ? getDiffusionModelFiles() : [];
  const installed = new Set();
  for (const entry of Array.isArray(rawList) ? rawList : []) {
    installed.add(path.basename(String(entry || '')).toLowerCase());
  }
  return installed;
}

function computeSupportedModelsCatalog(getDiffusionModelFiles) {
  const installed = defaultInstalledFilesSnapshot(getDiffusionModelFiles);
  const catalog = {};
  for (const modelId of Object.keys(GEMMA_SUPPORTED_MODELS)) {
    const file = MODEL_DEFAULT_FILE[modelId] || '';
    let isInstalled = Boolean(file && installed.has(file.toLowerCase()));
    if (!isInstalled && modelId === 'moss:yume_int8') {
      isInstalled = installed.has('mossyume_v01_int8_convrot.safetensors');
    }
    catalog[modelId] = {
      modelId,
      adapterId: GEMMA_SUPPORTED_MODELS[modelId].adapterId,
      profile: GEMMA_SUPPORTED_MODELS[modelId].profile,
      checkpointFile: file,
      installed: isInstalled,
    };
  }
  return catalog;
}

function checkStyleDnaEligibility({
  kind,
  modelName = '',
  mode = 'text',
  presetMode = '',
  useSnapRef = false,
  useRsSampler = false,
  structuredJson = false,
  basePrompt = '',
  catalog = null,
} = {}) {
  const cleanKind = String(kind || '').trim().toLowerCase();
  const cleanMode = String(mode || 'text').trim().toLowerCase();
  if (cleanKind !== 'anima' && cleanKind !== 'moss') {
    return { eligible: false, modelId: null, reason: 'UNSUPPORTED_TAB', detail: `${cleanKind || 'unknown'} 탭은 Style DNA 미지원` };
  }
  if (cleanMode !== 'text' || presetMode === 'random') {
    return { eligible: false, modelId: null, reason: 'UNSUPPORTED_MODE', detail: '텍스트 → 이미지 모드에서만 Style DNA를 적용합니다.' };
  }
  if (useSnapRef === true) {
    return { eligible: false, modelId: null, reason: 'SNAPREF_BYPASS', detail: 'SnapRef 활성화 시 기존 참조 경로를 유지합니다.' };
  }
  if (useRsSampler === true) {
    return { eligible: false, modelId: null, reason: 'RS_BYPASS', detail: '다인 샘플러(RS) 활성화 시 Style DNA를 비활성화합니다.' };
  }
  if (structuredJson === true || (cleanKind === 'moss' && String(basePrompt || '').trim().startsWith('{'))) {
    return { eligible: false, modelId: null, reason: 'LAYOUT_JSON_BYPASS', detail: 'MOSS 레이아웃 JSON 입력 시 Style DNA를 적용하지 않습니다.' };
  }
  const modelId = resolveGemmaModelId(cleanKind, modelName);
  if (!modelId) {
    return { eligible: false, modelId: null, reason: 'UNSUPPORTED_MODEL', detail: `미지원 체크포인트(${modelName || 'custom'}) · 기본 생성 유지` };
  }
  if (catalog && catalog[modelId] && catalog[modelId].installed !== true) {
    return {
      eligible: false,
      modelId,
      reason: 'MODEL_NOT_INSTALLED',
      detail: `체크포인트 미설치(${catalog[modelId].checkpointFile}) · 기본 생성 유지`,
    };
  }
  return { eligible: true, modelId, reason: '', detail: '' };
}

/**
 * Resolve server-side DGX1 extraction config without exposing URL or token to renderer.
 */
function readDgx1AnalyzerConfig(env = process.env) {
  const endpointUrl = String(env.STYLE_DNA_EXTRACT_URL || '').trim();
  let bearerToken = String(env.STYLE_DNA_EXTRACT_TOKEN || '').trim();
  const tokenFile = String(env.STYLE_DNA_EXTRACT_TOKEN_FILE || '').trim();
  if (!bearerToken && tokenFile) {
    try {
      bearerToken = fs.readFileSync(tokenFile, 'utf8').trim();
    } catch (_) {
      bearerToken = '';
    }
  }
  const connectTimeoutMs = Math.max(500, Math.min(10000, Number(env.STYLE_DNA_CONNECT_TIMEOUT_MS) || 2500));
  const readTimeoutMs = Math.max(5000, Math.min(300000, Number(env.STYLE_DNA_READ_TIMEOUT_MS) || 120000));
  const pythonExe = String(env.STYLE_DNA_PYTHON || 'python').trim() || 'python';
  return { endpointUrl, bearerToken, connectTimeoutMs, readTimeoutMs, pythonExe };
}

function validateExtractEndpointUrl(endpointUrl) {
  if (!endpointUrl) {
    throw new StyleDnaError('ANALYZER_UNAVAILABLE', 'DGX1 Style DNA 분석 엔드포인트가 설정되지 않았습니다. (오프라인 프리셋/수동 JSON 모드는 계속 사용 가능)', 503);
  }
  let parsed;
  try {
    parsed = new URL(endpointUrl);
  } catch (_) {
    throw new StyleDnaError('ANALYZER_CONFIG_INVALID', '유효하지 않은 Style DNA 분석 URL 설정입니다.', 500);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new StyleDnaError('ANALYZER_CONFIG_INVALID', '허용되지 않는 Style DNA 프로토콜입니다.', 500);
  }
  if (parsed.port === FORBIDDEN_SHIM_PORT) {
    throw new StyleDnaError('FORBIDDEN_SHIM_PORT', `Port ${FORBIDDEN_SHIM_PORT} (_shim.log) is strictly forbidden for Style DNA`, 400);
  }
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new StyleDnaError('UNTRUSTED_ANALYZER_HOST', 'Style DNA 분석 통신은 로컬 SSH 터널(127.0.0.1)로만 허용됩니다.', 403);
  }
  return parsed;
}

class StyleDnaService {
  constructor({
    styleDnaRoot,
    creatorOutputRoot,
    getDiffusionModelFiles = null,
    appendLog = null,
    env = process.env,
    extractFn = extractStyleFromDgx1,
    measureFn = computeMeasurementsFromFile,
  }) {
    if (!styleDnaRoot) throw new StyleDnaError('INVALID_STORAGE_ROOT', 'styleDnaRoot is required', 500);
    if (creatorOutputRoot && (
      isPathInsideOrEqual(styleDnaRoot, creatorOutputRoot) ||
      isPathInsideOrEqual(creatorOutputRoot, styleDnaRoot)
    )) {
      throw new StorageUnavailableError('Style DNA storage root cannot overlap Creator/ComfyUI/output');
    }
    this.styleDnaRoot = path.resolve(styleDnaRoot);
    this.creatorOutputRoot = creatorOutputRoot ? path.resolve(creatorOutputRoot) : '';
    this.store = new GemmaStyleDnaStore({
      styleRoot: this.styleDnaRoot,
      forbiddenOutputRoot: this.creatorOutputRoot || null,
    });
    this.getDiffusionModelFiles = getDiffusionModelFiles;
    this.appendLog = typeof appendLog === 'function' ? appendLog : () => {};
    this.env = env;
    this.extractFn = extractFn;
    this.measureFn = measureFn;
    this.defaultProvenance = { ...DEFAULT_PROVENANCE };
    this._activeExtract = null;
  }

  _logEvent(eventName, fields = {}) {
    const parts = [`[style-dna] event=${eventName}`];
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null && v !== '') {
        parts.push(`${k}=${redactStyleDnaText(String(v))}`);
      }
    }
    this.appendLog(parts.join(' '));
  }

  _supportedCatalog() {
    return computeSupportedModelsCatalog(this.getDiffusionModelFiles);
  }

  _analyzerStatus() {
    const cfg = readDgx1AnalyzerConfig(this.env);
    let urlOk = false;
    if (cfg.endpointUrl) {
      try {
        validateExtractEndpointUrl(cfg.endpointUrl);
        urlOk = true;
      } catch (_) {
        urlOk = false;
      }
    }
    return {
      configured: Boolean(urlOk && cfg.bearerToken),
      pythonConfigured: Boolean(cfg.pythonExe),
    };
  }

  getStatus() {
    let storeReady = false;
    let storeError = '';
    try {
      assertNoSymlinkInHierarchy(this.styleDnaRoot);
      storeReady = true;
    } catch (err) {
      storeError = err.message;
    }
    const analyzer = this._analyzerStatus();
    return {
      schemaVersion: SCHEMA_VERSION,
      compilerVersion: COMPILER_VERSION,
      allowedLayers: [...ALLOWED_COMPILE_LAYERS],
      strengthCaps: { ...STRENGTH_CAPS },
      storageIsolated: this.creatorOutputRoot
        ? !isPathInsideOrEqual(this.styleDnaRoot, this.creatorOutputRoot) && !isPathInsideOrEqual(this.creatorOutputRoot, this.styleDnaRoot)
        : true,
      storeReady,
      storeError: storeError || undefined,
      analyzerConfigured: analyzer.configured,
      activeExtractRequestId: this._activeExtract ? this._activeExtract.requestId : null,
      supportedModels: this._supportedCatalog(),
    };
  }

  _validateImagePath(imagePath) {
    if (typeof imagePath !== 'string' || !imagePath.trim()) {
      throw new StyleDnaError('INVALID_IMAGE_PATH', '참조 이미지 경로가 필요합니다.', 400);
    }
    const resolved = path.resolve(imagePath);
    if (!ALLOWED_IMAGE_RE.test(resolved)) {
      throw new StyleDnaError('UNSUPPORTED_IMAGE', 'PNG, JPG, WebP, BMP 이미지만 분석할 수 있습니다.', 415);
    }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      throw new StyleDnaError('IMAGE_NOT_FOUND', '선택한 이미지 파일을 찾을 수 없습니다.', 404);
    }
    return resolved;
  }

  measureImage(imagePath) {
    const cfg = readDgx1AnalyzerConfig(this.env);
    const resolved = this._validateImagePath(imagePath);
    const measInfo = this.measureFn(resolved, cfg.pythonExe);
    const rawSha = (measInfo && (measInfo.raw_image_sha256 || measInfo.image_sha256 || (measInfo.measurements && measInfo.measurements.image_sha256))) || '';
    return {
      ok: true,
      raw_image_sha256: rawSha,
      measurements: measInfo.measurements,
    };
  }

  async extractWithCache({ imagePath, bypassCache = false, requestId = '' } = {}) {
    if (this._activeExtract) {
      throw new StyleDnaError('ANALYZER_BUSY', '이미 다른 스타일 분석이 진행 중입니다. 완료 또는 취소 후 다시 시도하세요.', 409);
    }
    const reqId = String(requestId || `sdna-${crypto.randomUUID()}`);
    const cfg = readDgx1AnalyzerConfig(this.env);
    const resolved = this._validateImagePath(imagePath);

    let measInfo;
    try {
      measInfo = this.measureFn(resolved, cfg.pythonExe);
    } catch (err) {
      this._logEvent('measure_err', { req: reqId, code: err.code || 'INVALID_IMAGE', msg: err.message });
      throw err;
    }
    const rawSha = (measInfo && (measInfo.raw_image_sha256 || measInfo.image_sha256 || (measInfo.measurements && measInfo.measurements.image_sha256))) || '';
    const imgSha8 = String(rawSha).slice(0, 8);

    const cached = this.store.getCache({
      rawImageSha256: rawSha,
      provenance: this.defaultProvenance,
      schemaVersion: SCHEMA_VERSION,
      bypass: Boolean(bypassCache),
    });
    if (cached) {
      this._logEvent('extract_cache_hit', { req: reqId, img_sha8: imgSha8, style_hash: String(cached.style_hash || '').slice(0, 12) });
      return {
        ok: true,
        requestId: reqId,
        cacheHit: true,
        provenance: cached.provenance,
        style: cached.style,
        style_hash: cached.style_hash,
      };
    }

    validateExtractEndpointUrl(cfg.endpointUrl);
    if (!cfg.bearerToken) {
      throw new StyleDnaError('UNAUTHORIZED', 'DGX1 분석 인증 토큰이 설정되지 않았습니다.', 401);
    }

    const controller = new AbortController();
    const active = { requestId: reqId, controller, canceled: false, startedAt: Date.now() };
    this._activeExtract = active;

    try {
      const result = await this.extractFn({
        imagePath: resolved,
        endpointUrl: cfg.endpointUrl,
        bearerToken: cfg.bearerToken,
        connectTimeoutMs: cfg.connectTimeoutMs,
        readTimeoutMs: cfg.readTimeoutMs,
        signal: controller.signal,
        pythonExe: cfg.pythonExe,
      });

      if (active.canceled || controller.signal.aborted) {
        this._logEvent('extract_canceled_late_discard', { req: reqId, img_sha8: imgSha8 });
        return {
          ok: false,
          canceled: true,
          code: 'CANCELLED',
          message: '분석 요청이 취소되어 응답을 폐기했습니다.',
          requestId: reqId,
        };
      }

      const prov = result.provenance;
      assertFreshAnalysisProvenance(prov);
      const semanticStyle = normalizeFreshAnalysisStyle(result.style);
      const validStyle = validateStyleDna(semanticStyle);
      const styleHash = computeStyleHash(validStyle);
      this.store.putCache({
        rawImageSha256: rawSha,
        style: validStyle,
        provenance: prov,
        success: true,
      });
      const latencyMs = result.latencyMs || (Date.now() - active.startedAt);
      this._logEvent('extract_ok', {
        req: reqId,
        status: 200,
        latency_ms: latencyMs,
        img_sha8: imgSha8,
        style_hash: styleHash.slice(0, 12),
      });
      return {
        ok: true,
        requestId: reqId,
        cacheHit: false,
        provenance: prov,
        style: validStyle,
        style_hash: styleHash,
        latencyMs,
      };
    } catch (err) {
      const wasCanceled = active.canceled || controller.signal.aborted || err.code === 'CANCELLED' || (err.httpStatus || err.statusCode) === 499;
      if (wasCanceled) {
        this._logEvent('extract_err', { req: reqId, status: 499, latency_ms: Date.now() - active.startedAt, img_sha8: imgSha8, note: 'CANCELLED' });
        return {
          ok: false,
          canceled: true,
          code: 'CANCELLED',
          message: '스타일 분석이 취소되었습니다.',
          requestId: reqId,
        };
      }
      const safeMsg = redactStyleDnaText(err.message || String(err), [cfg.bearerToken, cfg.endpointUrl]);
      const code = err.code || 'ANALYZER_ERROR';
      const status = (err.httpStatus || err.statusCode) || 502;
      this._logEvent('extract_err', { req: reqId, status, latency_ms: Date.now() - active.startedAt, img_sha8: imgSha8, code, msg: safeMsg });
      throw new StyleDnaError(code, safeMsg, status);
    } finally {
      if (this._activeExtract === active) {
        this._activeExtract = null;
      }
    }
  }

  cancelExtract(requestId = '') {
    const active = this._activeExtract;
    if (!active) {
      return { ok: true, canceled: false, message: '진행 중인 분석 요청이 없습니다.' };
    }
    if (requestId && active.requestId !== requestId) {
      return { ok: true, canceled: false, activeRequestId: active.requestId, message: '다른 분석 요청이 실행 중입니다.' };
    }
    active.canceled = true;
    active.controller.abort();
    return { ok: true, canceled: true, requestId: active.requestId };
  }

  listPresets({ query = '' } = {}) {
    return this.store.listPresets({ query });
  }

  getPreset(presetId) {
    return this.store.getPreset(presetId);
  }

  importPreset({ jsonOrStyle, name, origin = 'imported', provenance = null } = {}) {
    const rec = this.store.importPreset(jsonOrStyle, name, { origin, provenance });
    this._logEvent('preset_import', { preset_id: rec.preset_id, origin, rev: rec.revision, style_hash: rec.style_hash.slice(0, 12) });
    return rec;
  }

  renamePreset({ presetId, newName, expectedRevision } = {}) {
    const rec = this.store.renamePreset(presetId, newName, { expectedRevision });
    this._logEvent('preset_rename', { preset_id: rec.preset_id, rev: rec.revision });
    return rec;
  }

  replacePresetJson({ presetId, jsonOrStyle, expectedRevision, origin = 'imported', provenance = null } = {}) {
    const rec = this.store.replacePresetJson(presetId, jsonOrStyle, { expectedRevision, origin, provenance });
    this._logEvent('preset_replace', { preset_id: rec.preset_id, rev: rec.revision, style_hash: rec.style_hash.slice(0, 12) });
    return rec;
  }

  deletePreset({ presetId, expectedRevision = null } = {}) {
    const res = this.store.deletePreset(presetId, { expectedRevision });
    this._logEvent('preset_delete', { preset_id: res.preset_id, rev: res.revision });
    return res;
  }

  exportPreset(presetId) {
    return this.store.exportPreset(presetId);
  }

  importStyleText(rawText) {
    if (typeof rawText !== 'string' || Buffer.byteLength(rawText, 'utf8') > MAX_JSON_FILE_BYTES) {
      throw new StyleDnaError('INVALID_JSON', 'Style JSON 크기가 허용 범위(256 KiB)를 초과했습니다.', 413);
    }
    const style = importStyleJson(rawText);
    const styleHash = computeStyleHash(style);
    return {
      ok: true,
      style,
      style_hash: styleHash,
      json_text: `${JSON.stringify(style, null, 2)}\n`,
    };
  }

  /**
   * Pure CPU compile preview / submission preparation (offline, 0 DGX1 calls).
   */
  compile({
    basePrompt = '',
    kind = '',
    modelName = '',
    mode = 'text',
    presetMode = '',
    structuredJson = false,
    presetId = null,
    style = null,
    revision = null,
    styleEnabled = true,
    sourcePrompt = '',
    negativePrompt = '',
    explicitExclusions = [],
    enabledLayers = ALLOWED_COMPILE_LAYERS,
    strength = 'balanced',
    useSnapRef = false,
    useRsSampler = false,
  } = {}) {
    const catalog = this._supportedCatalog();
    const elig = checkStyleDnaEligibility({
      kind,
      modelName,
      mode,
      presetMode,
      useSnapRef,
      useRsSampler,
      structuredJson,
      basePrompt,
      catalog,
    });
    const resolvedModelId = elig.modelId || resolveGemmaModelId(kind, modelName) || `${String(kind || 'unknown')}:unsupported`;

    let effectiveStyle = style;
    let effectivePresetId = presetId || null;
    let effectiveRevision = revision;
    let effectiveEnabled = Boolean(styleEnabled && elig.eligible);

    if (effectiveEnabled && presetId && !effectiveStyle) {
      const rec = this.store.getPreset(presetId);
      effectiveStyle = rec.style;
      effectivePresetId = rec.preset_id;
      effectiveRevision = rec.revision;
    }

    if (!elig.eligible) {
      effectiveEnabled = false;
    }

    if (effectiveEnabled && !effectiveStyle) {
      throw new StyleDnaError('MISSING_STYLE', 'Style DNA가 켜져 있지만 적용할 스타일 JSON 또는 프리셋이 없습니다.', 400);
    }

    if (effectiveStyle) {
      effectiveStyle = validateStyleDna(effectiveStyle);
    }

    const compiled = effectiveEnabled
      ? compileStyleDna({
          basePrompt: String(basePrompt || ''),
          modelId: resolvedModelId,
          style: effectiveStyle,
          styleEnabled: true,
          sourcePrompt: String(sourcePrompt || ''),
          negativePrompt: String(negativePrompt || ''),
          explicitExclusions: Array.isArray(explicitExclusions) ? explicitExclusions : [],
          presetId: effectivePresetId,
          revision: effectiveRevision,
          enabledLayers,
          strength,
          useSnapRef: false,
          rsCommonTarget: false,
        })
      : {
          compiler_version: compilerVersionForModel(resolvedModelId),
          model_id: resolvedModelId,
          style_enabled: false,
          preset_id: effectivePresetId,
          revision: effectiveRevision,
          style_hash: effectiveStyle ? computeStyleHash(effectiveStyle) : null,
          base_prompt: String(basePrompt || ''),
          final_prompt: String(basePrompt || ''),
          base_hash: sha256Hex(String(basePrompt || '')),
          final_hash: sha256Hex(String(basePrompt || '')),
          applied_items: [],
          skipped: elig.eligible
            ? [{ layer: null, field: 'style_enabled', value: false, candidate: null, reason: 'STYLE_DISABLED', detail: 'Style DNA is OFF' }]
            : [{ layer: null, field: 'eligibility', value: elig.reason, candidate: null, reason: elig.reason, detail: elig.detail }],
          adapter_id: GEMMA_SUPPORTED_MODELS[resolvedModelId]?.adapterId || 'unsupported',
          boundary_status: 'not_applicable',
          requires_confirmation: false,
          warnings: [],
        };

    const snapshotPayload = {
      compiler_version: compiled.compiler_version,
      model_id: compiled.model_id,
      preset_id: compiled.preset_id,
      revision: compiled.revision,
      style_hash: compiled.style_hash,
      base_hash: compiled.base_hash,
      final_hash: compiled.final_hash,
      enabled_layers: [...(enabledLayers || ALLOWED_COMPILE_LAYERS)].filter((l) => ALLOWED_COMPILE_LAYERS.includes(l)),
      strength,
    };
    const styleSnapshotHash = sha256Hex(JSON.stringify(snapshotPayload));

    return {
      ok: true,
      eligibility: elig,
      ...compiled,
      style_enabled: effectiveEnabled,
      style: effectiveStyle || null,
      style_snapshot_hash: styleSnapshotHash,
    };
  }

  /**
   * Verify frozen Style DNA snapshot inside generateCreator before ComfyUI graph submission.
   * Rejects stale/mismatched compiler version, model, base_prompt, or final_prompt with HTTP 409 semantics.
   */
  verifySubmissionFreeze(options = {}, { resolvedModelName = '' } = {}) {
    const snap = options && options.styleDnaSnapshot;
    if (!snap || snap.style_enabled !== true) {
      return { active: false, metadata: null };
    }
    const kind = String(options.kind || '').trim().toLowerCase();
    const mode = String(options.mode || 'text').trim().toLowerCase();
    const effectiveModelName = resolvedModelName || options.modelName || '';
    const catalog = this._supportedCatalog();
    const elig = checkStyleDnaEligibility({
      kind,
      modelName: effectiveModelName,
      mode,
      presetMode: options.presetMode || '',
      useSnapRef: options.useSnapRef === true,
      useRsSampler: options.useRsSampler === true,
      structuredJson: options.structuredJson === true,
      basePrompt: snap.base_prompt || '',
      catalog,
    });
    if (!elig.eligible) {
      throw new StyleDnaError('SNAPSHOT_INELIGIBLE', elig.detail || 'Current generation path is not eligible for frozen Style DNA snapshot', 409);
    }
    const currentVersion = compilerVersionForModel(elig.modelId);
    if (snap.compiler_version !== currentVersion && snap.compiler_version !== LEGACY_COMPILER_VERSION) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', `Style DNA compiler version mismatch (expected ${currentVersion}, got ${snap.compiler_version || 'none'})`, 409);
    }
    if (snap.model_id !== elig.modelId) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', `Style DNA model mismatch (frozen=${snap.model_id}, runtime=${elig.modelId})`, 409);
    }
    const submittedPrompt = String(options.prompt || '');
    const basePrompt = String(snap.base_prompt || '');
    if (sha256Hex(basePrompt) !== snap.base_hash) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', 'Style DNA base_prompt hash mismatch', 409);
    }
    if (sha256Hex(submittedPrompt) !== snap.final_hash) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', 'Submitted prompt final_hash does not match frozen Style DNA snapshot', 409);
    }

    // Reconstruct deterministic compilation using frozen style object (survives later preset delete/edit for Retake)
    let styleObj = snap.style;
    if (!styleObj && snap.preset_id) {
      styleObj = this.store.getPreset(snap.preset_id).style;
    }
    if (!styleObj) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', 'Frozen Style DNA snapshot lacks valid style payload', 409);
    }
    const validStyle = validateStyleDna(styleObj);
    const computedStyleHash = computeStyleHash(validStyle);
    if (computedStyleHash !== snap.style_hash) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', 'Frozen Style DNA style_hash integrity mismatch', 409);
    }

    const recomputed = compileStyleDna({
      basePrompt,
      modelId: elig.modelId,
      style: validStyle,
      styleEnabled: true,
      compilerVersion: snap.compiler_version,
      sourcePrompt: String(snap.source_prompt || ''),
      negativePrompt: String(options.negativePrompt || options.negative || ''),
      explicitExclusions: Array.isArray(snap.explicit_exclusions) ? snap.explicit_exclusions : [],
      presetId: snap.preset_id || null,
      revision: snap.revision ?? null,
      enabledLayers: Array.isArray(snap.enabled_layers) ? snap.enabled_layers : ALLOWED_COMPILE_LAYERS,
      strength: snap.strength || 'balanced',
      useSnapRef: false,
      rsCommonTarget: false,
    });

    if (recomputed.final_hash !== snap.final_hash || recomputed.final_prompt !== submittedPrompt) {
      throw new StyleDnaError('SNAPSHOT_MISMATCH', 'Frozen Style DNA compilation does not match submitted prompt', 409);
    }

    const metadata = {
      compiler_version: recomputed.compiler_version,
      model_id: recomputed.model_id,
      adapter_id: recomputed.adapter_id,
      preset_id: snap.preset_id || null,
      revision: snap.revision ?? null,
      style_hash: computedStyleHash,
      base_hash: recomputed.base_hash,
      final_hash: recomputed.final_hash,
      style_snapshot_hash: snap.style_snapshot_hash || '',
      strength: snap.strength || 'balanced',
      enabled_layers: Array.isArray(snap.enabled_layers) ? [...snap.enabled_layers] : [...ALLOWED_COMPILE_LAYERS],
      applied_items: recomputed.applied_items,
      skipped: recomputed.skipped,
      boundary_status: recomputed.boundary_status,
    };
    this._logEvent('submit_freeze_ok', {
      model_id: metadata.model_id,
      style_hash: metadata.style_hash.slice(0, 12),
      final_hash: metadata.final_hash.slice(0, 12),
      applied: metadata.applied_items.length,
    });
    return { active: true, metadata };
  }
}

module.exports = {
  FORBIDDEN_SHIM_PORT,
  MODEL_DEFAULT_FILE,
  MODEL_FILE_MAP,
  StyleDnaService,
  checkStyleDnaEligibility,
  computeSupportedModelsCatalog,
  readDgx1AnalyzerConfig,
  redactStyleDnaText,
  resolveGemmaModelId,
  sha256Hex,
  validateExtractEndpointUrl,
};
