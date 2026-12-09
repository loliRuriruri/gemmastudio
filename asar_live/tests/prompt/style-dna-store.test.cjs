'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { computeStyleHash, StyleDnaError } = require('../../src/style-dna-core');
const {
  GemmaStyleDnaStore,
  RevisionConflictError,
  StorageUnavailableError,
  computeCacheKey,
} = require('../../src/style-dna-store');

const SAMPLE_STYLE = {
  schema_version: '1.0',
  measurements: {
    image_sha256: 'a'.repeat(64),
    width: 1024,
    height: 1536,
    aspect_ratio: '2:3',
    colors: [
      { hex: '#112233', share_bp: 6000 },
      { hex: '#DDEEFF', share_bp: 4000 },
    ],
  },
  overview: { medium: 'anime', rendering: 'anime_coloring' },
  palette: { temperature: 'cool', saturation: 'balanced', contrast: 'high', scheme: 'pastel' },
  lighting: { quality: 'soft', direction: 'back', atmosphere: 'bright', film_grain: 'none' },
  composition: { framing: 'medium_shot', viewpoint: 'eye_level', depth_of_field: 'shallow', balance: 'centered' },
  materials_geometry: { linework: 'clean', shading: 'cel', surface: 'smooth', stylization: 'moderate' },
  typography: null,
  reproduction: { must_keep: ['crisp cel lines'], avoid: ['muddy shading'] },
};

const PROV_A = {
  extractor_profile: 'dgx1-qwen4-dealignai-q8-korean-fix-mmproj-bf16-llamacpp',
  vlm_model: 'Qwen4 DealignAI Q8 + Korean Fix',
  vlm_revision: 'qwen4-dealignai-q8+mmproj-bf16+lora-multilingual-fix-v3.2@1.0+llamacpp-1579b02',
  prompt_version: '2.1',
  pixel_version: '1',
};

test('GemmaStyleDnaStore CRUD, revision conflict, export/import hash parity & traversal guard', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'gemma-style-store-'));
  const outputDir = path.join(tmpBase, 'Creator', 'ComfyUI', 'output');
  const styleDir = path.join(tmpBase, 'style-dna');
  fs.mkdirSync(outputDir, { recursive: true });

  try {
    // Rejects residing inside Creator outputs
    assert.throws(
      () => new GemmaStyleDnaStore({ styleRoot: path.join(outputDir, 'style-dna'), forbiddenOutputRoot: outputDir }),
      StorageUnavailableError
    );

    const store = new GemmaStyleDnaStore({ styleRoot: styleDir, forbiddenOutputRoot: outputDir });

    // Offline manual import from markdown-fenced JSON
    const fenced = '```json\n' + JSON.stringify(SAMPLE_STYLE, null, 2) + '\n```';
    const p1 = store.importPreset(fenced, 'Cool Anime');
    assert.equal(p1.revision, 1);
    assert.equal(p1.origin, 'imported');
    assert.equal(p1.provenance, null);
    assert.equal(p1.style_hash, computeStyleHash(SAMPLE_STYLE));

    // Search & list (offline, zero network)
    const listed = store.listPresets({ query: 'cool' });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].preset_id, p1.preset_id);

    // Rename + optimistic revision conflict
    const p1v2 = store.renamePreset(p1.preset_id, 'Cool Cel Anime', { expectedRevision: 1 });
    assert.equal(p1v2.revision, 2);
    assert.throws(
      () => store.renamePreset(p1.preset_id, 'Stale Rename', { expectedRevision: 1 }),
      RevisionConflictError
    );

    // Replace JSON + invalid replacement preserves old v2 cleanly
    assert.throws(
      () => store.replacePresetJson(p1.preset_id, '{"schema_version":"2.0"}', { expectedRevision: 2 }),
      StyleDnaError
    );
    assert.equal(store.getPreset(p1.preset_id).revision, 2);

    const modifiedStyle = JSON.parse(JSON.stringify(SAMPLE_STYLE));
    modifiedStyle.overview.rendering = 'flat';
    const p1v3 = store.replacePresetJson(p1.preset_id, modifiedStyle, { expectedRevision: 2 });
    assert.equal(p1v3.revision, 3);
    assert.notEqual(p1v3.style_hash, p1.style_hash);

    // Export -> Re-import hash parity
    const exported = store.exportPreset(p1.preset_id);
    const p2 = store.importPreset(exported.json_text, 'Reimported');
    assert.equal(p2.style_hash, exported.style_hash);

    // Path traversal / invalid UUID rejection
    assert.throws(() => store.getPreset('../etc/passwd'), StyleDnaError);
    assert.throws(() => store.getPreset('not-a-uuid'), StyleDnaError);

    // Delete single preset without touching other presets
    store.deletePreset(p2.preset_id, { expectedRevision: 1 });
    assert.equal(store.listPresets().length, 1);
    assert.equal(store.getPreset(p1.preset_id).revision, 3);

    // Cache hit + provenance version invalidation + failure rejection
    assert.throws(
      () => store.putCache({ rawImageSha256: 'a'.repeat(64), style: SAMPLE_STYLE, provenance: PROV_A, success: false }),
      StyleDnaError
    );
    store.putCache({ rawImageSha256: 'a'.repeat(64), style: SAMPLE_STYLE, provenance: PROV_A, success: true });
    assert.ok(store.getCache({ rawImageSha256: 'a'.repeat(64), provenance: PROV_A }));
    assert.equal(store.getCache({ rawImageSha256: 'a'.repeat(64), provenance: PROV_A, bypass: true }), null);

    // Every provenance dimension invalidates cache
    for (const [k, v] of [
      ['extractor_profile', 'other-profile'],
      ['vlm_model', 'other/model'],
      ['vlm_revision', 'deadbeef'],
      ['prompt_version', '2.2'],
      ['pixel_version', '2'],
    ]) {
      const altered = Object.assign({}, PROV_A, { [k]: v });
      assert.equal(store.getCache({ rawImageSha256: 'a'.repeat(64), provenance: altered }), null);
      assert.notEqual(
        computeCacheKey({ rawImageSha256: 'a'.repeat(64), provenance: PROV_A }),
        computeCacheKey({ rawImageSha256: 'a'.repeat(64), provenance: altered })
      );
    }
    assert.equal(
      store.getCache({ rawImageSha256: 'a'.repeat(64), provenance: PROV_A, schemaVersion: '1.0' }) !== null,
      true
    );
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
