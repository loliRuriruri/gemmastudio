'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  StyleDnaService,
  checkStyleDnaEligibility,
  redactStyleDnaText,
  resolveGemmaModelId,
  validateExtractEndpointUrl,
} = require('../../src/style-dna-service');
const { COMPILER_VERSION } = require('../../src/style-dna-compiler');
const { SCHEMA_VERSION, computeStyleHash } = require('../../src/style-dna-core');
const { GemmaStyleDnaFactory } = require('../../src/style-dna-ui');

function makeSampleStyle(overrides = {}) {
  const base = {
    schema_version: SCHEMA_VERSION,
    measurements: {
      image_sha256: 'a'.repeat(64),
      width: 1024,
      height: 1024,
      aspect_ratio: '1:1',
      colors: [
        { hex: '#D8E8F8', share_bp: 6500 },
        { hex: '#F4D0DC', share_bp: 3500 },
      ],
    },
    overview: {
      medium: 'anime',
      rendering: 'anime_coloring',
    },
    palette: {
      temperature: 'cool',
      saturation: 'balanced',
      contrast: 'low',
      scheme: 'pastel',
    },
    lighting: {
      quality: 'soft',
      direction: 'front',
      atmosphere: 'bright',
      film_grain: 'none',
    },
    composition: {
      framing: 'medium_shot',
      viewpoint: 'eye_level',
      depth_of_field: 'shallow',
      balance: 'centered',
    },
    materials_geometry: {
      linework: 'clean',
      shading: 'cel',
      surface: 'smooth',
      stylization: 'moderate',
    },
    typography: null,
    reproduction: {
      must_keep: ['crisp cel lines', 'gentle pastel harmony'],
      avoid: ['photorealism'],
    },
  };
  return Object.assign({}, base, overrides);
}

const INSTALLED_DISK_FILES = [
  'anima-base-v1.0.safetensors',
  'anima-aesthetic-v1.1.safetensors',
  'anima-turbo-v1.2.safetensors',
  'anima-turbo-v1.2b.safetensors',
  'moss_image_sft_int8_convrot.safetensors',
  'moss_image_base_int8_convrot.safetensors',
  'MossYume_v02_int8_convrot.safetensors',
  'minimax_h3_fl2va_pruned_int8_convrot.safetensors',
  'krea2_turbo_int8_convrot.safetensors',
  'qwen_image_2.1.safetensors',
  'ming_image_0.2_design_int8_convrot.safetensors',
];

function tempRoot(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Model eligibility covers installed 5090 models, blocks uninstalled BF16 and non-T2I paths', () => {
  const tmp = tempRoot('sdna-g-elig-');
  const logs = [];
  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'),
    creatorOutputRoot: path.join(tmp, 'Creator', 'ComfyUI', 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    appendLog: (line) => logs.push(line),
    env: {},
  });

  const status = svc.getStatus();
  assert.equal(status.compilerVersion, COMPILER_VERSION);
  assert.equal(status.analyzerConfigured, false);
  assert.equal(status.storageIsolated, true);

  // Installed supported checkpoints
  for (const id of [
    'anima:base',
    'anima:aesthetic',
    'anima:turbo',
    'anima:turbo_b',
    'moss:sft_int8',
    'moss:base_int8',
    'moss:yume_int8',
  ]) {
    assert.equal(status.supportedModels[id].installed, true, `${id} should be marked installed`);
  }
  // Uninstalled BF16 variants must stay false on disk check
  assert.equal(status.supportedModels['moss:sft_bf16'].installed, false);
  assert.equal(status.supportedModels['moss:base_bf16'].installed, false);

  assert.equal(resolveGemmaModelId('anima', ''), 'anima:base');
  assert.equal(resolveGemmaModelId('anima', 'anima-turbo-v1.2b.safetensors'), 'anima:turbo_b');
  assert.equal(resolveGemmaModelId('moss', ''), 'moss:sft_int8');
  assert.equal(resolveGemmaModelId('moss', 'MossYume_v02_int8_convrot.safetensors'), 'moss:yume_int8');
  assert.equal(resolveGemmaModelId('real', 'krea2_turbo_int8_convrot.safetensors'), null);

  assert.equal(
    checkStyleDnaEligibility({ kind: 'moss', modelName: 'moss_image_sft_bf16.safetensors', mode: 'text', catalog: status.supportedModels }).reason,
    'MODEL_NOT_INSTALLED',
  );
  assert.equal(
    checkStyleDnaEligibility({ kind: 'anima', modelName: '', mode: 'image', catalog: status.supportedModels }).reason,
    'UNSUPPORTED_MODE',
  );
  assert.equal(
    checkStyleDnaEligibility({ kind: 'anima', modelName: '', mode: 'text', useSnapRef: true, catalog: status.supportedModels }).reason,
    'SNAPREF_BYPASS',
  );
  assert.equal(
    checkStyleDnaEligibility({ kind: 'moss', modelName: '', mode: 'text', useRsSampler: true, catalog: status.supportedModels }).reason,
    'RS_BYPASS',
  );
  assert.equal(
    checkStyleDnaEligibility({ kind: 'moss', modelName: '', mode: 'text', basePrompt: '{"scene":"shop"}', catalog: status.supportedModels }).reason,
    'LAYOUT_JSON_BYPASS',
  );
  assert.equal(
    checkStyleDnaEligibility({ kind: 'qwen', modelName: '', mode: 'text', catalog: status.supportedModels }).reason,
    'UNSUPPORTED_TAB',
  );

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Style DNA store readiness accepts a regular path and fails closed on a newly linked parent', () => {
  const tmp = fs.realpathSync(tempRoot('sdna-g-ready-'));
  const parent = path.join(tmp, 'storage');
  const target = path.join(tmp, 'alternate');
  const svc = new StyleDnaService({ styleDnaRoot: path.join(parent, 'style-dna'), env: {} });
  try {
    const initial = svc.getStatus();
    assert.equal(initial.storeReady, true, initial.storeError);
    assert.equal(initial.storeError, undefined);
    fs.mkdirSync(target);
    fs.symlinkSync(target, parent, process.platform === 'win32' ? 'junction' : 'dir');
    const linked = svc.getStatus();
    assert.equal(linked.storeReady, false);
    assert.match(linked.storeError, /symlink forbidden/i);
    assert.throws(() => svc.listPresets(), { code: 'PATH_TRAVERSAL' });
    assert.deepEqual(fs.readdirSync(target), []);
  } finally {
    if (fs.lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(parent);
    if (fs.existsSync(target)) fs.rmdirSync(target);
    fs.rmdirSync(tmp);
  }
});

test('Security: storage isolation, :46454 shim block, secret redaction, no secret in status', () => {
  const tmp = tempRoot('sdna-g-sec-');
  const outRoot = path.join(tmp, 'Creator', 'ComfyUI', 'output');

  assert.throws(() => new StyleDnaService({
    styleDnaRoot: path.join(outRoot, 'nested-style-dna'),
    creatorOutputRoot: outRoot,
  }), /cannot overlap/i);

  assert.throws(() => validateExtractEndpointUrl('http://127.0.0.1:46454/api/style-dna/extract'), /46454/);
  assert.throws(() => validateExtractEndpointUrl('http://192.0.2.10:18465/api/style-dna/extract'), /127\.0\.0\.1/);

  const secretTok = 'super-secret-dgx1-bearer-token-98765';
  const redacted = redactStyleDnaText(
    `Request failed: Authorization: Bearer ${secretTok} body=data:image/png;base64,iVBORw0KGgoAAAANS url=http://127.0.0.1:18467/api/style-dna/extract`,
    [secretTok],
  );
  assert.equal(redacted.includes(secretTok), false);
  assert.equal(redacted.includes('iVBORw0KGgo'), false);
  assert.equal(redacted.includes('/api/style-dna'), false);

  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'),
    creatorOutputRoot: outRoot,
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    env: {
      STYLE_DNA_EXTRACT_URL: 'http://127.0.0.1:18467/api/style-dna/extract',
      STYLE_DNA_EXTRACT_TOKEN: secretTok,
    },
  });
  const statusStr = JSON.stringify(svc.getStatus());
  assert.equal(statusStr.includes(secretTok), false);
  assert.equal(statusStr.includes('18467'), false);
  assert.equal(svc.getStatus().analyzerConfigured, true);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Extract cache hit/bypass, cancel leaves 0 cache files, and late response is discarded', async () => {
  const tmp = tempRoot('sdna-g-extract-');
  const dummyImg = path.join(tmp, 'sample.png');
  fs.writeFileSync(dummyImg, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  const sha = 'b'.repeat(64);
  const sampleStyle = makeSampleStyle();
  sampleStyle.measurements.image_sha256 = sha;

  let networkCalls = 0;
  let releaseExtract = null;
  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'),
    creatorOutputRoot: path.join(tmp, 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    env: {
      STYLE_DNA_EXTRACT_URL: 'http://127.0.0.1:18467/api/style-dna/extract',
      STYLE_DNA_EXTRACT_TOKEN: 'tok-abc-123456',
    },
    measureFn: () => ({ raw_image_sha256: sha, measurements: sampleStyle.measurements }),
    extractFn: ({ signal }) => new Promise((resolve, reject) => {
      networkCalls += 1;
      const onAbort = () => {
        const err = new Error('aborted');
        err.code = 'CANCELLED';
        err.statusCode = 499;
        reject(err);
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      releaseExtract = () => resolve({
        style: sampleStyle,
        style_hash: computeStyleHash(sampleStyle),
        provenance: {
          extractor_profile: 'dgx1-qwen4-dealignai-q8-korean-fix-mmproj-bf16-llamacpp',
          vlm_model: 'Qwen4 DealignAI Q8 + Korean Fix',
          vlm_revision: 'qwen4-dealignai-q8+mmproj-bf16+lora-multilingual-fix-v3.2@1.0+llamacpp-1579b02',
          prompt_version: '2.2',
          pixel_version: '1',
        },
        latencyMs: 120,
      });
    }),
  });

  // 1) In-flight Cancel must abort request and NEVER cache
  const pCanceled = svc.extractWithCache({ imagePath: dummyImg, requestId: 'req-cancel-1' });
  const cRes = svc.cancelExtract('req-cancel-1');
  assert.equal(cRes.canceled, true);
  const canceledOut = await pCanceled;
  assert.equal(canceledOut.ok, false);
  assert.equal(canceledOut.canceled, true);
  assert.equal(networkCalls, 1);
  assert.equal(fs.existsSync(path.join(tmp, 'style-dna', 'cache')), false);

  // 2) Normal Extract -> writes cache -> 2nd extract hits 7-key cache with 0 network calls
  const pOk = svc.extractWithCache({ imagePath: dummyImg, requestId: 'req-ok-2' });
  releaseExtract();
  const okOut = await pOk;
  assert.equal(okOut.ok, true);
  assert.equal(okOut.cacheHit, false);
  assert.equal(networkCalls, 2);

  const cachedOut = await svc.extractWithCache({ imagePath: dummyImg, requestId: 'req-cache-3' });
  assert.equal(cachedOut.ok, true);
  assert.equal(cachedOut.cacheHit, true);
  assert.equal(cachedOut.style_hash, okOut.style_hash);
  assert.equal(networkCalls, 2);

  // 3) Bypass cache forces DGX1 call
  const pBypass = svc.extractWithCache({ imagePath: dummyImg, bypassCache: true, requestId: 'req-bypass-4' });
  releaseExtract();
  const bypassOut = await pBypass;
  assert.equal(bypassOut.cacheHit, false);
  assert.equal(networkCalls, 3);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Submission freeze verification & Retake survivability after preset deletion', () => {
  const tmp = tempRoot('sdna-g-freeze-');
  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'),
    creatorOutputRoot: path.join(tmp, 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    env: {},
  });

  const saved = svc.importPreset({ jsonOrStyle: makeSampleStyle(), name: 'Pastel Cel Preset' });
  const basePrompt = '1girl, red_ribbon, school_uniform';
  const compiled = svc.compile({
    basePrompt,
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    presetId: saved.preset_id,
    revision: saved.revision,
    strength: 'balanced',
    styleEnabled: true,
  });

  assert.equal(compiled.style_enabled, true);
  assert.equal(compiled.final_prompt.includes('anime coloring'), true);
  assert.equal(compiled.final_prompt.includes('lineart'), false); // Blocker-1 regression guard

  // Freeze snapshot and delete preset before Retake/verifySubmissionFreeze
  svc.deletePreset({ presetId: saved.preset_id, expectedRevision: saved.revision });
  const snapshot = {
    compiler_version: compiled.compiler_version,
    model_id: compiled.model_id,
    adapter_id: compiled.adapter_id,
    style_enabled: true,
    preset_id: compiled.preset_id,
    revision: compiled.revision,
    style_hash: compiled.style_hash,
    style_snapshot_hash: compiled.style_snapshot_hash,
    base_prompt: compiled.base_prompt,
    base_hash: compiled.base_hash,
    final_prompt: compiled.final_prompt,
    final_hash: compiled.final_hash,
    enabled_layers: ['overview', 'palette', 'lighting', 'materials_geometry'],
    strength: 'balanced',
    style: saved.style,
  };

  const verified = svc.verifySubmissionFreeze({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    prompt: compiled.final_prompt,
    styleDnaSnapshot: snapshot,
  }, { resolvedModelName: 'anima-base-v1.0.safetensors' });
  assert.equal(verified.active, true);
  assert.equal(verified.metadata.style_hash, saved.style_hash);

  // Tamper compiler version -> must fail 409 SNAPSHOT_MISMATCH
  assert.throws(() => svc.verifySubmissionFreeze({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    prompt: compiled.final_prompt,
    styleDnaSnapshot: Object.assign({}, snapshot, { compiler_version: 'style-dna-compiler-v1.0.0' }),
  }), (err) => err.code === 'SNAPSHOT_MISMATCH' && (err.httpStatus || err.statusCode) === 409);

  // Tamper final prompt -> must fail 409 SNAPSHOT_MISMATCH
  assert.throws(() => svc.verifySubmissionFreeze({
    kind: 'anima',
    modelName: 'anima-base-v1.0.safetensors',
    mode: 'text',
    prompt: `${compiled.final_prompt}, watermark`,
    styleDnaSnapshot: snapshot,
  }), (err) => err.code === 'SNAPSHOT_MISMATCH' && (err.httpStatus || err.statusCode) === 409);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('fresh analysis removes only an exact canonical enum duplicate and rejects stale provenance', async () => {
  const tmp = tempRoot('sdna-g-semantic-');
  const imagePath = path.join(tmp, 'reference.png');
  fs.writeFileSync(imagePath, Buffer.from('test image')); // measureFn below supplies the verified test metadata.
  const expectedProvenance = {
    extractor_profile: 'dgx1-qwen4-dealignai-q8-korean-fix-mmproj-bf16-llamacpp',
    vlm_model: 'Qwen4 DealignAI Q8 + Korean Fix',
    vlm_revision: 'qwen4-dealignai-q8+mmproj-bf16+lora-multilingual-fix-v3.2@1.0+llamacpp-1579b02',
    prompt_version: '2.2',
    pixel_version: '1',
  };
  const bad = makeSampleStyle({
    measurements: { ...makeSampleStyle().measurements, image_sha256: 'b'.repeat(64) },
    reproduction: { must_keep: ['anime_coloring', 'crisp cel lines'], avoid: ['photorealism'] },
  });
  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'),
    creatorOutputRoot: path.join(tmp, 'output'),
    env: { STYLE_DNA_EXTRACT_URL: 'http://127.0.0.1:18467/api/style-dna/extract', STYLE_DNA_EXTRACT_TOKEN: 'tok-test-123456' },
    measureFn: () => ({ raw_image_sha256: 'b'.repeat(64), measurements: bad.measurements }),
    extractFn: async () => ({ style: bad, provenance: expectedProvenance }),
  });
  const result = await svc.extractWithCache({ imagePath });
  assert.deepEqual(result.style.reproduction.must_keep, ['crisp cel lines']);
  assert.deepEqual(bad.reproduction.must_keep, ['anime_coloring', 'crisp cel lines']);

  const analyze = async (name, style, promptVersion = '2.2') => {
    const hash = name.charCodeAt(0).toString(16).padStart(2, '0').repeat(32);
    const candidate = { ...style, measurements: { ...style.measurements, image_sha256: hash } };
    const analyzer = new StyleDnaService({
      styleDnaRoot: path.join(tmp, `${name}-style-dna`),
      creatorOutputRoot: path.join(tmp, `${name}-output`),
      env: { STYLE_DNA_EXTRACT_URL: 'http://127.0.0.1:18467/api/style-dna/extract', STYLE_DNA_EXTRACT_TOKEN: 'tok-test-123456' },
      measureFn: () => ({ raw_image_sha256: hash, measurements: candidate.measurements }),
      extractFn: async () => ({ style: candidate, provenance: { ...expectedProvenance, prompt_version: promptVersion } }),
    });
    return analyzer.extractWithCache({ imagePath });
  };
  for (const [name, layer, field, value] of [
    ['flat', 'overview', 'rendering', 'flat'],
    ['medium', 'palette', 'contrast', 'medium'],
    ['none', 'materials_geometry', 'linework', 'none'],
    ['realistic', 'overview', 'rendering', 'realistic'],
  ]) {
    const candidate = makeSampleStyle();
    candidate[layer][field] = value;
    candidate.materials_geometry.shading = 'cel';
    candidate.lighting.film_grain = 'subtle';
    candidate.reproduction.must_keep = [value, 'bronze statue'];
    const normalized = await analyze(name, candidate);
    assert.deepEqual(normalized.style.reproduction.must_keep, ['bronze statue']);
  }
  const avoidEnum = makeSampleStyle({ reproduction: { must_keep: ['bronze statue'], avoid: ['anime_coloring'] } });
  assert.deepEqual((await analyze('avoid', avoidEnum)).style.reproduction.avoid, ['anime_coloring']);

  const wrongField = makeSampleStyle({
    overview: { medium: 'anime', rendering: 'painterly' },
    reproduction: { must_keep: ['anime_coloring'], avoid: ['photorealism'] },
  });
  await assert.rejects(analyze('wrong', wrongField), (err) => err.code === 'INVALID_STYLE_SEMANTICS');
  const conflict = makeSampleStyle({ reproduction: { must_keep: ['bronze statue'], avoid: ['bronze statue'] } });
  await assert.rejects(analyze('conflict', conflict), (err) => err.code === 'INVALID_STYLE_SEMANTICS');
  const enumConflict = makeSampleStyle({ reproduction: { must_keep: ['anime_coloring'], avoid: ['anime_coloring'] } });
  await assert.rejects(analyze('enum-conflict', enumConflict), (err) => err.code === 'INVALID_STYLE_SEMANTICS');
  assert.deepEqual(enumConflict.reproduction, { must_keep: ['anime_coloring'], avoid: ['anime_coloring'] });
  const unicodeConflict = makeSampleStyle({ reproduction: { must_keep: ['straße'], avoid: ['STRASSE'] } });
  await assert.rejects(analyze('unicode-conflict', unicodeConflict), (err) => err.code === 'INVALID_STYLE_SEMANTICS');

  const staleSvc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'stale-style-dna'),
    creatorOutputRoot: path.join(tmp, 'stale-output'),
    env: { STYLE_DNA_EXTRACT_URL: 'http://127.0.0.1:18467/api/style-dna/extract', STYLE_DNA_EXTRACT_TOKEN: 'tok-test-123456' },
    measureFn: () => ({ raw_image_sha256: 'c'.repeat(64), measurements: bad.measurements }),
    extractFn: async () => ({ style: bad, provenance: { ...expectedProvenance, prompt_version: '2.1' } }),
  });
  await assert.rejects(staleSvc.extractWithCache({ imagePath }), (err) => err.code === 'STALE_ANALYSIS_PROVENANCE');
  assert.equal(fs.existsSync(path.join(tmp, 'stale-style-dna', 'cache')), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Bidirectional DGX2 <-> GemmaStudio Schema 1.0 JSON exchange preserves exact hash & UI Retake does not duplicate tags', async () => {
  const tmpA = tempRoot('sdna-g-dgx2-');
  const tmpB = tempRoot('sdna-g-5090-');

  const dgx2SimStore = new StyleDnaService({
    styleDnaRoot: path.join(tmpA, 'style-dna'),
    creatorOutputRoot: path.join(tmpA, 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    env: {},
  });
  const gemmaSvc = new StyleDnaService({
    styleDnaRoot: path.join(tmpB, 'style-dna'),
    creatorOutputRoot: path.join(tmpB, 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES,
    env: {},
  });

  // 1) DGX2 -> GemmaStudio
  const srcPreset = dgx2SimStore.importPreset({ jsonOrStyle: makeSampleStyle(), name: 'DGX2 Shared Pastel' });
  const exportedFromDgx2 = dgx2SimStore.exportPreset(srcPreset.preset_id);
  const importedInGemma = gemmaSvc.importPreset({
    jsonOrStyle: exportedFromDgx2.json_text,
    name: 'Imported In Gemma',
    origin: 'imported',
  });
  assert.equal(importedInGemma.style_hash, srcPreset.style_hash);

  // 2) GemmaStudio -> rename/export -> back into DGX2
  const renamed = gemmaSvc.renamePreset({
    presetId: importedInGemma.preset_id,
    newName: 'Gemma Renamed Pastel',
    expectedRevision: importedInGemma.revision,
  });
  const exportedFromGemma = gemmaSvc.exportPreset(renamed.preset_id);
  const backInDgx2 = dgx2SimStore.importPreset({
    jsonOrStyle: exportedFromGemma.json_text,
    name: 'Reimported In DGX2',
  });
  assert.equal(backInDgx2.style_hash, srcPreset.style_hash);

  // 3) UI Controller test: cancel late-discard race + continuous retake never double-applies tags
  let delayedResolve;
  const ctrl = GemmaStyleDnaFactory.createStyleDnaController({
    api: {
      status: async () => ({ ok: true, ...gemmaSvc.getStatus() }),
      listPresets: async (q) => ({ ok: true, presets: gemmaSvc.listPresets({ query: q }) }),
      getPreset: async (id) => ({ ok: true, preset: gemmaSvc.getPreset(id) }),
      compile: async (payload) => gemmaSvc.compile(payload),
      importText: async (rawText) => gemmaSvc.importStyleText(rawText),
      extract: async () => new Promise((resolve) => { delayedResolve = resolve; }),
      cancelExtract: async () => ({ ok: true, canceled: true }),
    },
    getContext: () => ({
      kind: 'moss',
      modelName: 'moss_image_sft_int8_convrot.safetensors',
      mode: 'text',
      basePrompt: 'A wooden cafe counter with "OPEN" sign, no text, no watermark.',
      negativePrompt: '',
    }),
  });

  await ctrl.init({ tab: 'moss' });
  // Default state is OFF and collapsed
  assert.equal(ctrl.getState().enabled, false);
  assert.equal(ctrl.getState().collapsed, true);

  // Cancel race test
  ctrl.setSelectedImagePath('C:\\fake\\ref.png');
  const pExt = ctrl.runExtract();
  await ctrl.cancelActiveExtract();
  assert.equal(ctrl.getState().isExtracting, false);
  delayedResolve({ ok: true, style: makeSampleStyle(), style_hash: 'late_should_be_ignored' });
  const extOutcome = await pExt;
  assert.equal(extOutcome.lateDiscarded, true);
  assert.equal(ctrl.getState().style, null);

  // Apply preset and turn Style ON -> prepareSubmission twice (Retake) must produce identical prompt
  await ctrl.selectPreset(renamed.preset_id);
  ctrl.setEnabled(true);
  const optsBase = {
    kind: 'moss',
    modelName: 'moss_image_sft_int8_convrot.safetensors',
    mode: 'text',
    prompt: 'A wooden cafe counter with "OPEN" sign, no text, no watermark.',
    negative: '',
  };
  const prep1 = await ctrl.prepareSubmission({ ...optsBase });
  const prep2 = await ctrl.prepareSubmission({ ...optsBase });
  assert.equal(prep1.active, true);
  assert.equal(prep1.finalPrompt, prep2.finalPrompt);
  assert.equal((prep1.finalPrompt.match(/anime-style illustration/g) || []).length, 1);
  assert.equal(prep1.finalPrompt.endsWith('no text, no watermark.'), true);

  fs.rmSync(tmpA, { recursive: true, force: true });
  fs.rmSync(tmpB, { recursive: true, force: true });
});

test('pre-change v1.1.0 Anima frozen prompts verify unmodified for 0 and 3 applied tags', () => {
  const tmp = tempRoot('sdna-g-legacy-');
  const svc = new StyleDnaService({
    styleDnaRoot: path.join(tmp, 'style-dna'), creatorOutputRoot: path.join(tmp, 'output'),
    getDiffusionModelFiles: () => INSTALLED_DISK_FILES, env: {},
  });
  const modelName = 'anima-turbo-v1.2b.safetensors';
  const basePrompt = 'A porcelain cup with a red ribbon on a blue table.';
  const baseHash = 'b301eec998e139d1fba9add494cb9e0e80d13024e7c55aedf51f151a1e879769';
  const plain = makeSampleStyle({
    measurements: null, overview: null, palette: null, composition: null, reproduction: null,
    lighting: { quality: 'soft', direction: null, atmosphere: null, film_grain: null },
    materials_geometry: { linework: 'fine', shading: 'gradient', surface: 'smooth', stylization: null },
  });
  const tagged = { ...plain, overview: { medium: 'anime', rendering: 'anime_coloring' },
    palette: { temperature: 'cool', saturation: 'balanced', contrast: 'low', scheme: 'pastel' } };
  // Locked vectors produced by cdc7baa before this change, not re-derived from the current compiler.
  const vectors = [
    [plain, basePrompt, baseHash, 'b2419f10cd6e4b25a092caa33c9f389c2fc979ccee666ce1a294451062d8f13c', 0],
    [tagged, basePrompt + ', anime coloring, pastel colors, cool colors',
      'dccdfa9ab213f163d659ad29e36c2ddadc737726628c08b2a4c68712cf86d252',
      '3a86fa1ecadb4d7eeabe87b1a12ff84a312af8a09f62068c883e09812c215c79', 3],
  ];
  try {
    for (const [style, prompt, finalHash, styleHash, applied] of vectors) {
      const styleDnaSnapshot = {
        compiler_version: 'style-dna-compiler-v1.1.0', model_id: 'anima:turbo_b', style_enabled: true,
        base_prompt: basePrompt, base_hash: baseHash, final_hash: finalHash, style_hash: styleHash,
        enabled_layers: ['overview', 'palette', 'lighting', 'materials_geometry'], strength: 'balanced', style,
      };
      const verified = svc.verifySubmissionFreeze({ kind: 'anima', modelName, mode: 'text', prompt, styleDnaSnapshot });
      assert.equal(verified.active, true);
      assert.equal(verified.metadata.final_hash, finalHash);
      assert.equal(verified.metadata.compiler_version, 'style-dna-compiler-v1.1.0');
      assert.equal(verified.metadata.applied_items.length, applied);
      const newer = svc.compile({ kind: 'anima', modelName, mode: 'text', basePrompt, style, styleEnabled: true });
      assert.equal(newer.compiler_version, COMPILER_VERSION);
      assert.notEqual(newer.final_hash, finalHash);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
