'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { compileStyleDna, COMPILER_VERSION } = require('../../src/style-dna-compiler');

const SAMPLE_ANIME_STYLE = {
  schema_version: '1.0',
  measurements: {
    image_sha256: 'b'.repeat(64),
    width: 1024,
    height: 1024,
    aspect_ratio: '1:1',
    colors: [{ hex: '#FE0012', share_bp: 10000 }],
  },
  overview: { medium: 'anime', rendering: 'anime_coloring' },
  palette: { temperature: 'warm', saturation: 'balanced', contrast: 'high', scheme: 'pastel' },
  lighting: { quality: 'soft', direction: 'back', atmosphere: 'moody', film_grain: 'subtle' },
  composition: { framing: 'wide_shot', viewpoint: 'low_angle', depth_of_field: 'deep', balance: 'asymmetrical' },
  materials_geometry: { linework: 'bold', shading: 'cel', surface: 'glossy', stylization: 'exaggerated' },
  typography: { family: 'sans_serif', weight: 'bold', alignment: 'center' },
  reproduction: { must_keep: ['bronze_statue', 'white_pedestal'], avoid: ['blurry_text'] },
};

test('GemmaStudio Style DNA compiler covers Anima/MOSS/Yume, strict leak block, tails, SnapRef, and strength caps', () => {
  // 1. Style OFF returns byte-for-byte identical prompt
  const offRes = compileStyleDna({
    basePrompt: '1girl, black hair',
    modelId: 'anima:turbo',
    style: SAMPLE_ANIME_STYLE,
    styleEnabled: false,
  });
  assert.equal(offRes.applied, false);
  assert.equal(offRes.final_prompt, '1girl, black hair');
  assert.equal(offRes.base_hash, offRes.final_hash);

  // 2. Anima GemmaStudio uses displayTag (space separated), zero HEX / reproduction / typography / composition leaks
  const animaRes = compileStyleDna({
    basePrompt: 'masterpiece, best quality, 1girl, silver hair',
    modelId: 'anima:aesthetic',
    style: SAMPLE_ANIME_STYLE,
    enabledLayers: ['overview', 'palette', 'lighting', 'materials_geometry', 'typography', 'composition', 'reproduction'],
    strength: 'balanced',
    presetId: '11111111-1111-4111-8111-111111111111',
    revision: 3,
  });
  assert.equal(animaRes.applied, true);
  assert.equal(animaRes.applied_items.length, 4);
  assert.equal(animaRes.compiler_version, COMPILER_VERSION);
  assert.ok(!animaRes.final_prompt.includes('#FE0012'));
  assert.ok(!animaRes.final_prompt.includes('bronze_statue'));
  assert.ok(!animaRes.final_prompt.includes('white_pedestal'));
  assert.ok(!animaRes.final_prompt.includes('wide_shot'));
  assert.ok(!animaRes.final_prompt.includes('sans_serif'));
  assert.ok(animaRes.warnings.length >= 3);

  // Typography non-null vs null invariance
  const noTypoStyle = JSON.parse(JSON.stringify(SAMPLE_ANIME_STYLE));
  noTypoStyle.typography = null;
  const noTypoRes = compileStyleDna({
    basePrompt: 'masterpiece, best quality, 1girl, silver hair',
    modelId: 'anima:aesthetic',
    style: noTypoStyle,
    strength: 'balanced',
  });
  assert.equal(animaRes.final_prompt, noTypoRes.final_prompt);
  assert.equal(animaRes.final_hash, noTypoRes.final_hash);

  // Deterministic + idempotent repeat call
  const repeat = compileStyleDna({
    basePrompt: animaRes.final_prompt,
    modelId: 'anima:aesthetic',
    style: SAMPLE_ANIME_STYLE,
    strength: 'balanced',
  });
  assert.equal(repeat.final_prompt, animaRes.final_prompt);
  assert.equal(repeat.applied, false);

  // 3. Strength caps 2 / 4 / 7
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'weak' }).applied_items.length, 2);
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'balanced' }).applied_items.length, 4);
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'strong' }).applied_items.length, 7);

  // 4. MOSS SFT clear tail, no tail, Layout JSON, SnapRef, and MossYume v0.2
  const clearTail = compileStyleDna({
    basePrompt: 'A girl standing inside a quiet cafe, no text, no watermark.',
    modelId: 'moss:sft_int8',
    style: SAMPLE_ANIME_STYLE,
    strength: 'weak',
  });
  assert.equal(clearTail.boundary_status, 'clear_tail');
  assert.ok(clearTail.final_prompt.endsWith(', no text, no watermark.'));
  assert.ok(clearTail.final_prompt.includes('anime-style illustration'));

  const yumeRes = compileStyleDna({
    basePrompt: 'ganyu_(genshin_impact), blue hair girl in library.',
    modelId: 'moss:yume_int8',
    style: SAMPLE_ANIME_STYLE,
    strength: 'weak',
  });
  assert.equal(yumeRes.adapter_id, 'moss_yume_mixed');
  assert.ok(!yumeRes.final_prompt.includes('masterpiece'));
  assert.ok(yumeRes.final_prompt.includes('Anime-style illustration'));

  const snapSkipped = compileStyleDna({
    basePrompt: 'A girl in a garden.',
    modelId: 'moss:sft_int8',
    style: SAMPLE_ANIME_STYLE,
    useSnapRef: true,
  });
  assert.equal(snapSkipped.applied, false);
  assert.equal(snapSkipped.boundary_status, 'snapref_skipped');
  assert.equal(snapSkipped.final_prompt, 'A girl in a garden.');

  const pureJson = '{"summary":{"scene":"poster"},"items":[{"type":"text","text":"OPEN","bbox":[10,10,100,50]}],"width":1024,"height":1024}';
  const jsonProtected = compileStyleDna({
    basePrompt: pureJson,
    modelId: 'moss:sft_int8',
    style: SAMPLE_ANIME_STYLE,
  });
  assert.equal(jsonProtected.applied, false);
  assert.equal(jsonProtected.boundary_status, 'layout_json_protected');
  assert.equal(jsonProtected.final_prompt, pureJson);

  // Unsupported model rejected safely
  const h3Res = compileStyleDna({ basePrompt: 'A red apple.', modelId: 'h3-image', style: SAMPLE_ANIME_STYLE });
  assert.equal(h3Res.applied, false);
  assert.equal(h3Res.adapter_id, 'unsupported');
  assert.equal(h3Res.final_prompt, 'A red apple.');

  // User monochrome vs colorful palette conflict test
  const monoStyle = JSON.parse(JSON.stringify(SAMPLE_ANIME_STYLE));
  monoStyle.palette.saturation = 'monochrome';
  monoStyle.palette.scheme = 'monochrome';
  const palConflict = compileStyleDna({
    basePrompt: '1girl, colorful summer dress',
    modelId: 'anima:aesthetic',
    style: monoStyle,
    strength: 'strong',
  });
  assert.ok(palConflict.skipped.some((x) => x.reason === 'USER_PALETTE_CONFLICT'));
  assert.ok(!palConflict.final_prompt.includes('monochrome'));
});
