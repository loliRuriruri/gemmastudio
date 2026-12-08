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

test('Ticket 3.1 Blocker-1 (clean/fine linework), Blocker-2 (all 9 color conflict cases), and MOSS SFT parity', () => {
  assert.equal(COMPILER_VERSION, 'style-dna-compiler-v1.1.0');

  const pastelCleanStyle = {
    schema_version: '1.0',
    measurements: null,
    overview: { medium: 'anime', rendering: 'anime_coloring' },
    palette: { temperature: 'cool', saturation: 'balanced', contrast: 'low', scheme: 'pastel' },
    lighting: { quality: 'soft', direction: 'front', atmosphere: 'bright', film_grain: 'none' },
    composition: null,
    materials_geometry: { linework: 'clean', shading: 'cel', surface: 'smooth', stylization: 'moderate' },
    typography: null,
    reproduction: null,
  };

  // Blocker-1: clean & fine omit lineart on Anima while keeping anime coloring/cel/pastel/cool; user lineart preserved
  for (const m of ['anima:base', 'anima:aesthetic', 'anima:turbo']) {
    const cleanRes = compileStyleDna({
      basePrompt: '1girl, black hair, school uniform, standing in library',
      modelId: m,
      style: pastelCleanStyle,
      strength: 'balanced',
    });
    assert.ok(!/\blineart\b/i.test(cleanRes.final_prompt), `${m} leaked lineart`);
    assert.ok(cleanRes.final_prompt.includes('anime coloring'));
    assert.ok(cleanRes.final_prompt.includes('cel rendering'));
    assert.ok(cleanRes.final_prompt.includes('pastel colors'));
    assert.ok(cleanRes.final_prompt.includes('cool colors'));
    assert.ok(cleanRes.skipped.some((x) => x.field === 'linework' && x.reason === 'UNSUPPORTED_ENUM_IN_ADAPTER'));
  }

  const fineStyle = JSON.parse(JSON.stringify(pastelCleanStyle));
  fineStyle.materials_geometry.linework = 'fine';
  const fineRes = compileStyleDna({
    basePrompt: '1girl, lineart, monochrome? no, school uniform',
    modelId: 'anima:base',
    style: fineStyle,
    strength: 'balanced',
  });
  assert.ok(fineRes.final_prompt.startsWith('1girl, lineart,'));
  assert.equal((fineRes.final_prompt.match(/\blineart\b/g) || []).length, 1);

  // Blocker-2: all 9 color preservation cases against Monochrome Ink Grain
  const monoInkStyle = {
    schema_version: '1.0',
    measurements: null,
    overview: { medium: 'anime', rendering: 'anime_coloring' },
    palette: { temperature: 'neutral', saturation: 'monochrome', contrast: 'high', scheme: 'monochrome' },
    lighting: { quality: 'hard', direction: 'back', atmosphere: 'moody', film_grain: 'pronounced' },
    composition: null,
    materials_geometry: { linework: 'bold', shading: 'cel', surface: 'matte', stylization: 'exaggerated' },
    typography: null,
    reproduction: null,
  };

  const conflictPrompts = [
    ['1girl, red ribbon, night street', ''],
    ['1girl, blue eyes, cafe', ''],
    ['1girl, pink hair, garden', ''],
    ['1girl, black hair, school uniform', ''],
    ['1girl, crimson dress, golden earrings', ''],
    ['1girl, red ribbon, blue eyes, pink hair', ''],
    ['1girl, night street', '빨간 리본을 맨 소녀'],
  ];
  for (const [bp, sp] of conflictPrompts) {
    const r = compileStyleDna({ basePrompt: bp, sourcePrompt: sp, modelId: 'anima:turbo', style: monoInkStyle, strength: 'strong' });
    assert.ok(!/\bmonochrome\b/i.test(r.final_prompt), `monochrome should be omitted for: ${bp} / ${sp}`);
    assert.ok(r.skipped.some((x) => x.field === 'saturation_scheme' && x.reason === 'USER_PALETTE_CONFLICT'), `missing conflict for ${bp}`);
    assert.ok(r.final_prompt.startsWith(bp));
  }

  // Case 7: user prompt already has monochrome -> ALREADY_PRESENT, no duplicate
  const alreadyMono = compileStyleDna({
    basePrompt: '1girl, monochrome, black hair, night street',
    modelId: 'anima:turbo',
    style: monoInkStyle,
    strength: 'strong',
  });
  assert.ok(alreadyMono.skipped.some((x) => x.field === 'saturation_scheme' && x.reason === 'ALREADY_PRESENT'));
  assert.equal((alreadyMono.final_prompt.match(/\bmonochrome\b/g) || []).length, 1);

  // Case 8: no color specified -> monochrome applies normally!
  const normalMono = compileStyleDna({
    basePrompt: '1girl, night street',
    modelId: 'anima:turbo',
    style: monoInkStyle,
    strength: 'strong',
  });
  assert.ok(normalMono.final_prompt.includes('monochrome'));
  assert.ok(normalMono.applied_items.some((x) => x.candidate === 'monochrome'));

  // Case 9: color words inside negative_prompt or quotes must NOT falsely block monochrome
  const negAndQuoted = compileStyleDna({
    basePrompt: '1girl, sign reading "RED CAFE", night street',
    negativePrompt: 'red ribbon, blue eyes, pink hair, colorful',
    modelId: 'anima:turbo',
    style: monoInkStyle,
    strength: 'strong',
  });
  assert.ok(negAndQuoted.final_prompt.includes('"RED CAFE"'));
  assert.ok(negAndQuoted.final_prompt.includes('monochrome'));

  // MOSS SFT regression preservation (clean linework + clear_tail + quoted OPEN)
  const mossPastel = compileStyleDna({
    basePrompt: 'A young woman wearing a blue coat standing at a train platform, no text, no watermark.',
    modelId: 'moss:sft_bf16',
    style: pastelCleanStyle,
    strength: 'balanced',
  });
  assert.equal(
    mossPastel.final_prompt,
    'A young woman wearing a blue coat standing at a train platform, anime-style illustration, clean linework, cel shading, pastel color scheme, no text, no watermark.'
  );
  assert.equal(mossPastel.boundary_status, 'clear_tail');

  const painterlyStyle = {
    schema_version: '1.0',
    measurements: null,
    overview: { medium: 'painting', rendering: 'painterly' },
    palette: { temperature: 'warm', saturation: 'balanced', contrast: 'medium', scheme: 'limited' },
    lighting: { quality: 'soft', direction: 'side', atmosphere: 'moody', film_grain: 'subtle' },
    composition: null,
    materials_geometry: { linework: 'sketchy', shading: 'painterly', surface: 'paper', stylization: 'moderate' },
    typography: null,
    reproduction: null,
  };
  const mossOpen = compileStyleDna({
    basePrompt: 'A sunlit wooden bookstore counter with a hanging sign reading "OPEN", warm morning interior.',
    modelId: 'moss:sft_bf16',
    style: painterlyStyle,
    strength: 'balanced',
  });
  assert.equal(
    mossOpen.final_prompt,
    'A sunlit wooden bookstore counter with a hanging sign reading "OPEN", warm morning interior. Painterly illustration, sketch-like linework, painterly shading, limited color palette.'
  );
});
