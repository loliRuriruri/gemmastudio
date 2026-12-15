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
  assert.equal(animaRes.applied_items.filter((item) => item.format !== 'prose').length, 4);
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

  // 3. Existing tag strength caps 2 / 4 / 7 (prose has its own bounded allowance)
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'weak' }).applied_items.filter((item) => item.format !== 'prose').length, 2);
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'balanced' }).applied_items.filter((item) => item.format !== 'prose').length, 4);
  assert.equal(compileStyleDna({ basePrompt: '1girl', modelId: 'anima:turbo', style: SAMPLE_ANIME_STYLE, strength: 'strong' }).applied_items.filter((item) => item.format !== 'prose').length, 7);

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
  assert.equal(COMPILER_VERSION, 'style-dna-compiler-v1.2.0');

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
    assert.ok(cleanRes.applied_items.some((x) => x.field === 'linework' && x.format === 'prose'));
    assert.ok(cleanRes.final_prompt.includes('cleanly drawn outlines'));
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

const ANIMA_PROSE_STYLE = {
  schema_version: '1.0',
  measurements: null,
  overview: null,
  palette: null,
  lighting: { quality: 'soft', direction: null, atmosphere: null, film_grain: null },
  composition: null,
  materials_geometry: { linework: 'fine', shading: 'gradient', surface: 'smooth', stylization: null },
  typography: null,
  reproduction: null,
};

test('Turbo B retains previously discarded fine outline, gradient and soft-light cues without rewriting user colors', () => {
  const basePrompt = 'A porcelain cup with a red ribbon on a blue table.';
  const args = { modelId: 'anima:turbo_b', style: ANIMA_PROSE_STYLE, strength: 'balanced', basePrompt };
  const off = compileStyleDna({ ...args, styleEnabled: false });
  const on = compileStyleDna(args);
  assert.equal(off.final_prompt, basePrompt);
  assert.ok(on.final_prompt.startsWith(basePrompt));
  assert.match(on.final_prompt, /fine colored outlines/);
  assert.match(on.final_prompt, /smooth gradient shadows/);
  assert.match(on.final_prompt, /soft and diffuse/);
  assert.doesNotMatch(on.final_prompt, /\blineart\b|monochrome/);
  assert.equal(on.applied_items.filter((item) => item.format === 'prose').length, 3);
  assert.notEqual(on.final_hash, off.final_hash);
  const repeat = compileStyleDna({ ...args, basePrompt: on.final_prompt });
  assert.equal(repeat.final_prompt, on.final_prompt);
  assert.equal(repeat.applied, false);
});

test('Anima prose honors layer toggles, negative and explicit input, and drops whole units under the limit', () => {
  const basePrompt = 'A porcelain cup with a red ribbon.';
  const args = { modelId: 'anima:turbo_b', style: ANIMA_PROSE_STYLE, strength: 'strong', basePrompt };
  assert.equal(compileStyleDna({ ...args, enabledLayers: ['overview', 'palette'] }).final_prompt, basePrompt);
  assert.equal(compileStyleDna({
    ...args,
    sourcePrompt: 'Use thick outlines and hard directional lighting.',
    negativePrompt: 'gradient shading',
  }).final_prompt, basePrompt);
  const lightingOnly = compileStyleDna({ ...args, enabledLayers: ['lighting'] });
  assert.match(lightingOnly.final_prompt, /soft and diffuse/);
  assert.doesNotMatch(lightingOnly.final_prompt, /fine|gradient/);
  assert.equal(compileStyleDna({ ...args, maxPromptChars: basePrompt.length + 2 }).final_prompt, basePrompt);
  assert.equal(compileStyleDna({ ...args, strength: 'weak' }).applied_items.length, 1);
  const natural = compileStyleDna({ ...args, basePrompt: 'A red ribbon, cinematic lighting, detailed shading' });
  assert.equal(natural.applied_items.filter((x) => x.format === 'prose').length, 3);
  const mono = compileStyleDna({ ...args, basePrompt: 'A monochrome porcelain cup.' });
  assert.match(mono.final_prompt, /fine outlines/);
  assert.doesNotMatch(mono.final_prompt, /colored outlines/);
});

test('Anima old snapshot version stays deterministic, MOSS metadata is unchanged and prose is forbidden on SnapRef', () => {
  const basePrompt = 'A porcelain cup.';
  const args = { modelId: 'anima:turbo_b', style: ANIMA_PROSE_STYLE, strength: 'strong', basePrompt };
  const legacy = compileStyleDna({ ...args, compilerVersion: 'style-dna-compiler-v1.1.0' });
  const updated = compileStyleDna(args);
  assert.equal(legacy.compiler_version, 'style-dna-compiler-v1.1.0');
  assert.equal(legacy.final_prompt, basePrompt);
  assert.notEqual(updated.compiler_version, legacy.compiler_version);
  assert.equal(compileStyleDna({ ...args, modelId: 'moss:sft_int8' }).compiler_version, legacy.compiler_version);
  assert.equal(compileStyleDna({ ...args, useSnapRef: true }).final_prompt, basePrompt);
});

test('Turbo B style description reaches the real sampler positive encoder and changes no other graph input', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main.js'), 'utf8');
  const fn = (name) => {
    const start = source.indexOf('\nfunction ' + name + '(');
    assert.ok(start >= 0, name);
    const tail = source.slice(start + 1);
    return tail.slice(0, tail.indexOf('\n}') + 2);
  };
  const ctx = vm.createContext({ AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js')), resolveCreatorModel: (_kind, name) => name });
  vm.runInContext([
    'clampInt', 'clampNumber', 'creatorNode', 'creatorRef', 'parseCreatorSize',
    'alignCreatorSize', 'creatorSeed', 'creatorRsParts', 'creatorRsScheduler',
    'creatorFlowScheduler', 'creatorSnapRefMode', 'buildCreatorImageGraph',
  ].map(fn).join('\n\n'), ctx, { filename: 'main.js' });
  const options = {
    kind: 'anima', mode: 'text', modelName: 'anima-turbo-v1.2b.safetensors',
    size: '512x512', seed: 37, steps: 8, cfg: 1, sampler: 'euler', scheduler: 'simple',
    negativePrompt: 'blurry, watermark', useLoras: false,
    prompt: 'A porcelain cup with a red ribbon on a blue table.',
  };
  const candidate = compileStyleDna({
    modelId: 'anima:turbo_b', basePrompt: options.prompt, negativePrompt: options.negativePrompt,
    style: ANIMA_PROSE_STYLE, strength: 'balanced',
  });
  const build = (prompt) => JSON.parse(JSON.stringify(ctx.buildCreatorImageGraph({ ...options, prompt }, 'test')));
  const before = build(options.prompt);
  const after = build(candidate.final_prompt);
  const sampler = after.graph['8'];
  assert.equal(sampler.class_type, 'KSampler');
  const [positive] = sampler.inputs.positive;
  const [negative] = sampler.inputs.negative;
  assert.equal(after.graph[positive].class_type, 'CLIPTextEncode');
  assert.equal(after.graph[positive].inputs.text, options.prompt + '\nUse fine colored outlines and smooth gradient shadows. Keep the lighting soft and diffuse.');
  assert.equal(after.graph[negative].inputs.text, options.negativePrompt);
  assert.notEqual(before.graph[positive].inputs.text, after.graph[positive].inputs.text);
  after.graph[positive].inputs.text = before.graph[positive].inputs.text;
  assert.deepEqual(after, before);
});

test('Anima style prose cannot override explicit Korean lineless, no-shadow or strong-light instructions', () => {
  const basePrompt = 'A porcelain cup with a red ribbon.';
  const args = { modelId: 'anima:turbo_b', style: ANIMA_PROSE_STYLE, strength: 'balanced', basePrompt };
  const ko = compileStyleDna({ ...args, sourcePrompt: '선 없이 그려줘. 그림자는 없이, 조명은 강하고 직접적으로.' });
  assert.equal(ko.final_prompt, basePrompt);
  assert.equal(ko.skipped.filter((x) => x.format === 'prose' && /USER_.+_CONFLICT/.test(x.reason)).length, 3);
  const en = compileStyleDna({ ...args, sourcePrompt: 'Use flat shadows.' });
  assert.doesNotMatch(en.final_prompt, /smooth gradient shadows/);
});
