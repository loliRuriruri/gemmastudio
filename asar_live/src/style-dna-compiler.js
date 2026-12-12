'use strict';

const crypto = require('crypto');
const { computeStyleHash, validateStyleDna } = require('./style-dna-core');

const LEGACY_COMPILER_VERSION = 'style-dna-compiler-v1.1.0';
const COMPILER_VERSION = 'style-dna-compiler-v1.2.0';
const ALLOWED_COMPILE_LAYERS = ['overview', 'palette', 'lighting', 'materials_geometry'];
const BLOCKED_LAYERS = new Set(['measurements', 'composition', 'typography', 'reproduction']);
const STRENGTH_CAPS = { weak: 2, balanced: 4, strong: 7 };

const GEMMA_SUPPORTED_MODELS = {
  'anima:base': { adapterId: 'anima', profile: 'base', maxChars: 1800 },
  'anima:aesthetic': { adapterId: 'anima', profile: 'aesthetic', maxChars: 1800 },
  'anima:turbo': { adapterId: 'anima', profile: 'turbo', maxChars: 1800 },
  'anima:turbo_b': { adapterId: 'anima', profile: 'turbo_b', maxChars: 1800 },
  'moss:sft_int8': { adapterId: 'moss_sft_prose', profile: 'sft', maxChars: 1500 },
  'moss:sft_bf16': { adapterId: 'moss_sft_prose', profile: 'sft', maxChars: 1500 },
  'moss:base_int8': { adapterId: 'moss_sft_prose', profile: 'base', maxChars: 1500 },
  'moss:base_bf16': { adapterId: 'moss_sft_prose', profile: 'base', maxChars: 1500 },
  'moss:yume_int8': { adapterId: 'moss_yume_mixed', profile: 'yume', maxChars: 1500 },
};

// These are fixed style-only descriptions, never raw text from a reference JSON.
const ANIMA_PROSE_CAPS = { weak: 1, balanced: 3, strong: 3 };
const ANIMA_PROSE_SPECS = [
  {
    layer: 'materials_geometry', field: 'linework',
    phrases: { clean: 'cleanly drawn outlines', fine: 'fine colored outlines' },
    explicit: /(?:\b(?:lineless|line[ _-]?(?:art|work)|(?:(?:no|thick|heavy|bold|fine|thin|clean|rough|sketchy|inked|delicate|colored|black|white|controlled)[ _-]+(?:colored[ _-]+)?(?:outlines?|contour lines?)))\b|선화|외곽선|윤곽선|무테)/i,
  },
  {
    layer: 'materials_geometry', field: 'shading',
    phrases: { gradient: 'smooth gradient shadows' },
    explicit: /(?:\b(?:(?:cel|flat|painterly|smooth|gradient|hard|sharp|soft)[ _-]+(?:shading|shaded)|gradient[ _-]+(?:shadows?|tones?)|cel[ _-]+rendering|flat[ _-]+colou?rs?|(?:soft|hard|sharp|smooth|crisp|solid|flat|no)[ _-]+shadows?)\b|(?:부드러운|강한|선명한|셀)[ _-]?(?:음영|명암|채색)|그라데이션[ _-]?(?:음영|그림자)|(?:그림자|음영|명암)(?:은|는|이|가|을|를)?\s*(?:없|빼|제외))/i,
  },
  {
    layer: 'lighting', field: 'quality',
    phrases: { soft: 'soft and diffuse', diffuse: 'diffuse and even', hard: 'hard and directional' },
    explicit: /(?:\b(?:(?:soft|hard|harsh|diffuse[d]?|even|direct|directional)[ _-]+(?:lighting|lights?|illumination)|(?:lighting|lights?|illumination)[ _-]+(?:is[ _-]+)?(?:soft|hard|harsh|diffused?|even|direct|directional)|(?:sharp|hard)[ _-]+shadows?)\b|(?:부드러운|강한|직접적인|확산된|고른)[ _-]?(?:조명|광원)|(?:조명|광원)(?:은|는|이|가|을|를)?\s*(?:강|부드럽|약|직접|확산|없|빼)|직사광|확산광)/i,
  },
];

function compilerVersionForModel(modelId) {
  return GEMMA_SUPPORTED_MODELS[modelId]?.adapterId === 'anima' ? COMPILER_VERSION : LEGACY_COMPILER_VERSION;
}

function renderAnimaProse(items) {
  const material = items.filter((item) => item.layer !== 'lighting').map((item) => item.candidate);
  const light = items.find((item) => item.layer === 'lighting');
  return [material.length ? 'Use ' + material.join(' and ') + '.' : '',
    light ? 'Keep the lighting ' + light.candidate + '.' : ''].filter(Boolean).join(' ');
}

const NON_2D_MEDIUMS = new Set(['photo', '3d', 'pixel_art', 'graphic_design']);
const NON_2D_RENDERINGS = new Set(['realistic', 'photorealistic', 'graphic']);

// Shared deterministic ranking & strict enum lookup (GemmaStudio Anima displayTag uses space separation)
const CANDIDATE_SPECS = [
  {
    layer: 'overview',
    field: 'medium_rendering',
    group: 'medium_rendering',
    anima: { anime_coloring: 'anime coloring', painterly: 'painterly', flat_color: 'flat color' },
    moss: {
      anime_coloring: 'anime-style illustration',
      painterly: 'painterly illustration',
      flat_color: 'flat color illustration',
    },
  },
  {
    layer: 'materials_geometry',
    field: 'linework',
    group: 'linework',
    // Omit clean/fine on Anima: catalog has no color-preserving clean lineart token and 'lineart' induces B&W drawings
    anima: { bold: 'thick lineart', sketchy: 'sketch', none: 'no lineart' },
    moss: {
      clean: 'clean linework',
      fine: 'fine linework',
      bold: 'bold linework',
      sketchy: 'sketch-like linework',
      none: 'lineless artwork',
    },
  },
  {
    layer: 'materials_geometry',
    field: 'shading',
    group: 'shading',
    anima: { flat: 'flat color', cel: 'cel rendering', painterly: 'painterly' },
    moss: {
      flat: 'flat color shading',
      cel: 'cel shading',
      gradient: 'smooth gradient shading',
      painterly: 'painterly shading',
    },
  },
  {
    layer: 'palette',
    field: 'saturation_scheme',
    group: 'palette_tone',
    anima: {
      monochrome: 'monochrome',
      pastel: 'pastel colors',
      limited: 'limited palette',
      muted: 'muted colors',
    },
    moss: {
      monochrome: 'monochromatic palette',
      pastel: 'pastel color scheme',
      limited: 'limited color palette',
      muted: 'muted tones',
    },
  },
  {
    layer: 'palette',
    field: 'temperature',
    group: 'color_temp',
    anima: { warm: 'warm colors', cool: 'cool colors' },
    moss: { warm: 'warm color palette', cool: 'cool color palette' },
  },
  {
    layer: 'palette',
    field: 'contrast',
    group: 'contrast',
    anima: { high: 'high contrast' },
    moss: { high: 'strong tonal contrast' },
  },
  {
    layer: 'lighting',
    field: 'direction',
    group: 'lighting_dir',
    anima: { back: 'backlighting' },
    moss: { back: 'backlighting' },
  },
  {
    layer: 'lighting',
    field: 'quality',
    group: 'lighting_quality',
    anima: {},
    moss: { soft: 'soft illumination', hard: 'hard directional lighting', diffuse: 'diffused lighting' },
  },
  {
    layer: 'lighting',
    field: 'atmosphere',
    group: 'atmosphere',
    anima: { moody: 'dim lighting' },
    moss: { moody: 'moody atmosphere', bright: 'bright lighting', hazy: 'hazy atmosphere' },
  },
  {
    layer: 'lighting',
    field: 'film_grain',
    group: 'film_grain',
    anima: { subtle: 'film grain', pronounced: 'film grain' },
    moss: { subtle: 'subtle film grain', pronounced: 'pronounced film grain' },
  },
  {
    layer: 'materials_geometry',
    field: 'surface',
    group: 'surface',
    anima: { glossy: 'shiny', paper: 'paper texture' },
    moss: {
      matte: 'matte finish',
      glossy: 'glossy surface',
      paper: 'paper-like texture',
      textured: 'textured surface',
      smooth: 'smooth surface',
    },
  },
];

const SYNONYM_MAP = {
  'anime coloring': ['anime_coloring', 'anime coloring', 'anime style', 'anime-style illustration'],
  painterly: ['painterly', 'painterly illustration', 'painterly shading', 'oil painting'],
  'flat color': ['flat_color', 'flat color', 'flat color illustration', 'flat color shading'],
  'cel rendering': ['cel_rendering', 'cel rendering', 'cel shading', 'cel_shading'],
  lineart: ['lineart', 'line art', 'clean linework', 'fine linework'],
  'thick lineart': ['thick_lineart', 'thick lineart', 'bold linework', 'heavy lineart'],
  sketch: ['sketch', 'sketchy', 'rough sketch', 'sketch-like linework'],
  'no lineart': ['no_lineart', 'no lineart', 'lineless', 'lineless artwork'],
  monochrome: ['monochrome', 'greyscale', 'grayscale', 'black and white', 'monochromatic palette', '흑백', '모노크롬'],
  'pastel colors': ['pastel_colors', 'pastel colors', 'pastel color scheme', 'pastel'],
  'limited palette': ['limited_palette', 'limited palette', 'limited color palette'],
  'muted colors': ['muted_colors', 'muted colors', 'muted tones', 'muted color palette'],
  'warm colors': ['warm_colors', 'warm colors', 'warm color palette', 'warm tones', '난색', '따뜻한 색감'],
  'cool colors': ['cool_colors', 'cool colors', 'cool color palette', 'cool tones', '한색', '차가운 색감'],
  'high contrast': ['high_contrast', 'high contrast', 'strong tonal contrast', 'chiaroscuro'],
  backlighting: ['backlighting', 'backlit', 'rim light', '역광'],
  'dim lighting': ['dim_lighting', 'dim lighting', 'moody atmosphere', '어두운 조명'],
  'film grain': ['film_grain', 'film grain', 'grain', 'subtle film grain', 'pronounced film grain', '필름 그레인', '그레인'],
  shiny: ['shiny', 'glossy', 'glossy surface', '광택', '유광'],
  'paper texture': ['paper_texture', 'paper texture', 'paper-like texture', '종이 질감'],
  'soft illumination': ['soft illumination', 'soft lighting', 'soft light'],
  'hard directional lighting': ['hard directional lighting', 'hard lighting'],
  'diffused lighting': ['diffused lighting', 'diffuse lighting'],
  'bright lighting': ['bright lighting', 'bright'],
  'hazy atmosphere': ['hazy atmosphere', 'hazy'],
  'matte finish': ['matte finish', 'matte'],
  'textured surface': ['textured surface', 'textured'],
  'smooth surface': ['smooth surface', 'smooth'],
};

const QUOTES_RE = /"(?:\\[^\n]|[^"\\\n])*"|“(?:\\[^\n]|[^”\\\n])*”|‘(?:\\[^\n]|[^’\\\n])*’|(?<![a-zA-Z0-9])'(?:\\[^\n]|[^'\\\n])*'/g;
const HEX_RE = /#[0-9A-Fa-f]{6}\b/g;

function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function normalizeToken(s) {
  return String(s || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function maskQuotes(text) {
  return String(text || '').replace(QUOTES_RE, ' __QUOTED__ ');
}

const EXCL_CLAUSE_MASK_RE = /(?:\b(?:no|without|avoid|excluding|exclude)\s+[^,.;\n]{1,40}|[가-힣a-z0-9_ ]{1,30}(?:은|는|을|를|이|가)?\s*(?:제외|없이|빼고|빼|없게))/gi;
const MONO_PHRASE_MASK_RE = /(?:\b(?:monochrome|greyscale|grayscale|black[ _]+and[ _]+white)\b|흑백|모노크롬)/gi;
const CHROMATIC_COLOR_RE = /(?<![a-z0-9_])(?:(?:dark|light|bright|pale|deep|pastel|neon|vivid|metallic)[ _-]+)?(?:red|crimson|scarlet|maroon|ruby|vermilion|burgundy|magenta|pink|rose|coral|salmon|orange|amber|peach|apricot|yellow|gold|golden|blond|blonde|lemon|green|emerald|lime|olive|mint|jade|sage|cyan|aqua|teal|turquoise|blue|navy|azure|cobalt|indigo|cerulean|sapphire|purple|violet|lavender|lilac|plum|amethyst|brown|brunette|auburn|chestnut|ginger|tan|beige|khaki|bronze|copper|silver|multicolored|two[ _-]tone|rainbow)(?:[ _-][a-z0-9]+)*(?![a-z0-9_])/gi;
const ACHROMATIC_ITEM_COLOR_RE = /(?<![a-z0-9_])(?:black|white|grey|gray)[ _-]+(?:hair|eyes|pupils|iris|ribbon|bow|bowtie|necktie|tie|dress|skirt|shirt|blouse|coat|jacket|hoodie|kimono|uniform|school[ _]uniform|suit|pants|shorts|cardigan|sweater|scarf|gloves|boots|shoes|hat|cap|hairband|choker|earrings|necklace|bracelet|bag|cape|cloak|socks|stockings|thighhighs|panties|bra|bikini|leotard|wings|tail|ears|horns|flower|flowers|background|leather|outfit|clothes|clothing|armor|robe|vest|veil|apron)(?![a-z0-9_])/gi;
const KO_CHROMATIC_COLOR_RE = /(?:(?:빨간|빨강|붉은|적색|주황|노란|노랑|초록|녹색|파란|파랑|푸른|하늘색|남색|청록|보라|자주|분홍|핑크|갈색|금색|황금|은색)(?:색|빛)?(?:\s*[가-힣]+)?|금발|은발)/g;
const KO_ACHROMATIC_ITEM_COLOR_RE = /(?:(?:검은|까만|흑색|하얀|흰|백색|회색)\s*(?:머리|머리카락|눈|눈동자|리본|나비넥타이|드레스|원피스|치마|스커트|셔츠|블라우스|코트|재킷|자켓|후드|교복|옷|의상|장갑|부츠|신발|모자|스카프|귀걸이|목걸이|가방|날개|배경)|흑발|백발)/g;

function detectUserColorSpecs(sourceUnquoted, baseUnquoted) {
  const chromatic = [];
  const achromatic = [];
  const addUnique = (arr, val) => {
    const clean = String(val || '').trim();
    if (clean && !arr.some((x) => x.toLowerCase() === clean.toLowerCase())) arr.push(clean);
  };
  for (const raw of [sourceUnquoted, baseUnquoted]) {
    const positiveOnly = String(raw || '').replace(EXCL_CLAUSE_MASK_RE, ' ').replace(MONO_PHRASE_MASK_RE, ' ');
    for (const re of [CHROMATIC_COLOR_RE, KO_CHROMATIC_COLOR_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(positiveOnly)) !== null) addUnique(chromatic, m[0]);
    }
    for (const re of [ACHROMATIC_ITEM_COLOR_RE, KO_ACHROMATIC_ITEM_COLOR_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(positiveOnly)) !== null) addUnique(achromatic, m[0]);
    }
  }
  return { chromatic, achromatic };
}

function hasBalancedDelimiters(text) {
  if ((text.match(/"/g) || []).length % 2 !== 0) return false;
  if ((text.match(/“/g) || []).length !== (text.match(/”/g) || []).length) return false;
  if ((text.match(/\{/g) || []).length !== (text.match(/\}/g) || []).length) return false;
  if ((text.match(/\(/g) || []).length !== (text.match(/\)/g) || []).length) return false;
  return true;
}

const CLEAR_TAIL_RE = /(\s*[,;.]\s*)((?:(?:no\s+text\s*,\s*)?no\s+watermark(?:\s*,\s*no\s+[a-z0-9 _-]+)*|without\s+[a-z0-9 _-]+(?:\s*,\s*(?:no|without)\s+[a-z0-9 _-]+)*|avoid\s+[a-z0-9 _-]+)\.?)\s*$/i;
const AMBIGUOUS_TAIL_RE = /(?:Additional details:|[:,;/\\]\s*$|\b(?:without|avoid|except|excluding)\s*$|["“”'’]\s*$)/i;

function mergeMossProse(basePrompt, phrases) {
  if (!phrases.length) return { text: basePrompt, boundaryStatus: 'not_applicable', requiresConfirmation: false };
  const trimmed = basePrompt.trim();
  const clause = phrases.join(', ');
  if (!trimmed) {
    const cap = clause.slice(0, 1).toUpperCase() + clause.slice(1);
    return { text: `${cap}.`, boundaryStatus: 'no_tail', requiresConfirmation: false };
  }
  if (!hasBalancedDelimiters(trimmed)) {
    return { text: basePrompt, boundaryStatus: 'ambiguous', requiresConfirmation: true };
  }
  // Protect pure Layout JSON or trailing Layout JSON line
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return { text: basePrompt, boundaryStatus: 'layout_json_protected', requiresConfirmation: false };
  }
  let prosePart = trimmed;
  let jsonSuffix = '';
  const lastNewline = trimmed.lastIndexOf('\n');
  if (lastNewline >= 0) {
    const tailLine = trimmed.slice(lastNewline + 1).trim();
    if (tailLine.startsWith('{') && tailLine.endsWith('}')) {
      prosePart = trimmed.slice(0, lastNewline).trim();
      jsonSuffix = `\n${tailLine}`;
    }
  } else if (trimmed.endsWith('}')) {
    return { text: basePrompt, boundaryStatus: 'layout_json_protected', requiresConfirmation: false };
  }

  const masked = maskQuotes(prosePart);
  if (masked.includes(';')) {
    return { text: basePrompt, boundaryStatus: 'ambiguous', requiresConfirmation: true };
  }
  const m = CLEAR_TAIL_RE.exec(masked);
  if (m) {
    const tailTxt = m[2];
    if (prosePart.endsWith(tailTxt)) {
      const head = prosePart.slice(0, prosePart.length - tailTxt.length).replace(/[\s,;.]+\s*$/, '');
      if (!head || AMBIGUOUS_TAIL_RE.test(maskQuotes(head))) {
        return { text: basePrompt, boundaryStatus: 'ambiguous', requiresConfirmation: true };
      }
      return { text: `${head}, ${clause}, ${tailTxt}${jsonSuffix}`, boundaryStatus: 'clear_tail', requiresConfirmation: false };
    }
    return { text: basePrompt, boundaryStatus: 'ambiguous', requiresConfirmation: true };
  }
  if (AMBIGUOUS_TAIL_RE.test(masked)) {
    return { text: basePrompt, boundaryStatus: 'ambiguous', requiresConfirmation: true };
  }
  if (/[.!?]$/.test(prosePart)) {
    const cap = clause.slice(0, 1).toUpperCase() + clause.slice(1);
    return { text: `${prosePart} ${cap}.${jsonSuffix}`, boundaryStatus: 'no_tail', requiresConfirmation: false };
  }
  return { text: `${prosePart}, ${clause}.${jsonSuffix}`, boundaryStatus: 'no_tail', requiresConfirmation: false };
}

function compileStyleDna({
  basePrompt,
  modelId,
  style,
  styleEnabled = true,
  sourcePrompt = '',
  negativePrompt = '',
  explicitExclusions = [],
  presetId = null,
  revision = null,
  enabledLayers = ALLOWED_COMPILE_LAYERS,
  strength = 'balanced',
  maxPromptChars = null,
  useSnapRef = false,
  rsCommonTarget = false,
  compilerVersion = compilerVersionForModel(modelId),
}) {
  if (typeof basePrompt !== 'string') {
    throw new Error('basePrompt must be a string');
  }
  if (!Object.prototype.hasOwnProperty.call(STRENGTH_CAPS, strength)) {
    throw new Error(`Invalid strength: ${String(strength)}`);
  }

  const currentVersion = compilerVersionForModel(modelId);
  if (compilerVersion !== currentVersion && compilerVersion !== LEGACY_COMPILER_VERSION) {
    throw new Error('Unsupported Style DNA compiler version: ' + compilerVersion);
  }
  const useAnimaProse = compilerVersion === COMPILER_VERSION && !rsCommonTarget;
  const warnings = [];
  const normalizedLayers = [];
  for (const layer of enabledLayers || ALLOWED_COMPILE_LAYERS) {
    if (BLOCKED_LAYERS.has(layer)) {
      warnings.push(`Layer '${layer}' is read-only in v1.0 and excluded from compilation`);
      continue;
    }
    if (ALLOWED_COMPILE_LAYERS.includes(layer) && !normalizedLayers.includes(layer)) {
      normalizedLayers.push(layer);
    }
  }
  const orderedLayers = ALLOWED_COMPILE_LAYERS.filter((l) => normalizedLayers.includes(l));
  const enabledSet = new Set(orderedLayers);

  const validStyle = style ? validateStyleDna(style) : null;
  const styleHash = validStyle ? computeStyleHash(validStyle) : null;
  const baseHash = sha256Text(basePrompt);
  const sourceHash = sha256Text(sourcePrompt || '');
  const negHash = sha256Text(negativePrompt || '');
  const exclNorm = Array.from(new Set((explicitExclusions || []).map(normalizeToken).filter(Boolean))).sort();
  const exclHash = sha256Text(JSON.stringify(exclNorm));

  const finish = ({ finalPrompt, appliedItems, skipped, adapterId, boundaryStatus = 'not_applicable', requiresConfirmation = false }) => {
    if (validStyle) {
      const baseHexes = new Set((basePrompt.match(HEX_RE) || []).map((x) => x.toUpperCase()));
      for (const hx of finalPrompt.match(HEX_RE) || []) {
        if (!baseHexes.has(hx.toUpperCase())) {
          throw new Error(`Disallowed HEX leaked: ${hx}`);
        }
      }
      const repro = validStyle.reproduction || {};
      const baseCf = basePrompt.toLowerCase();
      const finalCf = finalPrompt.toLowerCase();
      for (const f of ['must_keep', 'avoid']) {
        for (const item of repro[f] || []) {
          if (item.length >= 4 && !baseCf.includes(item.toLowerCase()) && finalCf.includes(item.toLowerCase())) {
            throw new Error(`reproduction.${f} leaked into prompt: ${item}`);
          }
        }
      }
    }
    const finalHash = sha256Text(finalPrompt);
    return {
      base_prompt: basePrompt,
      final_prompt: finalPrompt,
      applied: appliedItems.length > 0,
      applied_items: appliedItems,
      skipped,
      warnings,
      requires_confirmation: requiresConfirmation,
      boundary_status: boundaryStatus,
      model_id: modelId,
      adapter_id: adapterId,
      preset_id: presetId,
      revision,
      compiler_version: compilerVersion,
      base_hash: baseHash,
      style_hash: styleHash,
      final_hash: finalHash,
      enabled_layers: orderedLayers,
      strength,
      snapshot: {
        preset_id: presetId,
        revision,
        style_hash: styleHash,
        model_id: modelId,
        adapter_id: adapterId,
        compiler_version: compilerVersion,
        enabled_layers: orderedLayers,
        strength,
        base_hash: baseHash,
        final_hash: finalHash,
        source_hash: sourceHash,
        negative_hash: negHash,
        exclusions_hash: exclHash,
        use_snapref: Boolean(useSnapRef),
        rs_common_target: Boolean(rsCommonTarget),
      },
    };
  };

  const modelSpec = GEMMA_SUPPORTED_MODELS[modelId];
  if (!styleEnabled || !validStyle) {
    return finish({
      finalPrompt: basePrompt,
      appliedItems: [],
      skipped: [],
      adapterId: modelSpec ? modelSpec.adapterId : 'unsupported',
    });
  }
  if (!modelSpec) {
    return finish({
      finalPrompt: basePrompt,
      appliedItems: [],
      skipped: [{ layer: null, field: 'model_id', value: modelId, candidate: null, reason: 'UNSUPPORTED_MODEL', detail: `Model '${modelId}' is not enabled` }],
      adapterId: 'unsupported',
    });
  }

  const isMoss = modelSpec.adapterId !== 'anima';
  if (useSnapRef && (isMoss || useAnimaProse)) {
    return finish({
      finalPrompt: basePrompt,
      appliedItems: [],
      skipped: [{ layer: null, field: 'snapref', value: true, candidate: null,
        reason: isMoss ? 'SNAPREF_MOSS_ACTIVE' : 'SNAPREF_BYPASS',
        detail: isMoss ? 'Skipped when SnapRefMossAdvanced is active' : 'Skipped when Anima SnapRef is active' }],
      adapterId: modelSpec.adapterId,
      boundaryStatus: 'snapref_skipped',
    });
  }

  const skipped = [];
  const charLimit = maxPromptChars !== null ? Number(maxPromptChars) : modelSpec.maxChars;
  const baseUnquoted = maskQuotes(basePrompt);
  const sourceUnquoted = maskQuotes(sourcePrompt);
  const combinedUnquoted = `${sourceUnquoted}\n${baseUnquoted}`;
  const existingNorm = normalizeToken(baseUnquoted);
  const existingTags = new Set(baseUnquoted.split(useAnimaProse ? /[,\n]/ : ',').map((t) => normalizeToken(t)).filter(Boolean));
  const negTerms = new Set(String(negativePrompt || '').split(',').map(normalizeToken).filter(Boolean));
  const exclTerms = new Set(exclNorm);

  const exclClauseRe = /(?:\b(?:no|without|avoid|excluding|exclude)\s+([a-z0-9_ -]{2,40})|([가-힣a-z0-9_ ]{1,30})(?:은|는|을|를|이|가)?\s*(?:제외|없이|빼고|빼|없게))/gi;
  for (const txt of [sourceUnquoted, baseUnquoted]) {
    let m;
    while ((m = exclClauseRe.exec(txt)) !== null) {
      const term = normalizeToken(m[1] || m[2] || '');
      if (term) exclTerms.add(term);
    }
  }

  const overview = validStyle.overview;
  let overviewSlot = null;
  if (enabledSet.has('overview') && overview) {
    const med = overview.medium;
    const ren = overview.rendering;
    if (NON_2D_MEDIUMS.has(med) || NON_2D_RENDERINGS.has(ren)) {
      const conflict2d = ['anime', 'illustration', 'painting'].includes(med) && NON_2D_RENDERINGS.has(ren);
      skipped.push({
        layer: 'overview',
        field: 'medium/rendering',
        value: `${med}/${ren}`,
        candidate: null,
        reason: conflict2d ? 'CONFLICTING_STYLE_FIELDS' : 'UNSUPPORTED_NON_2D_VALUE',
        detail: conflict2d ? 'Conflicting 2D medium vs realistic rendering' : 'Non-2D overview stored for display only',
      });
    } else if (ren === 'anime_coloring' || med === 'anime') {
      overviewSlot = 'anime_coloring';
    } else if (ren === 'painterly' || med === 'painting') {
      overviewSlot = 'painterly';
    } else if (ren === 'flat') {
      overviewSlot = 'flat_color';
    }
  }

  const palette = validStyle.palette || {};
  let paletteTone = null;
  let styleIsMono = false;
  if (enabledSet.has('palette') && validStyle.palette) {
    if (palette.saturation === 'monochrome' || palette.scheme === 'monochrome') {
      paletteTone = 'monochrome';
      styleIsMono = true;
    } else if (palette.scheme === 'pastel') paletteTone = 'pastel';
    else if (palette.scheme === 'limited') paletteTone = 'limited';
    else if (palette.saturation === 'muted') paletteTone = 'muted';
  }

  if (enabledSet.has('materials_geometry') && validStyle.materials_geometry && validStyle.materials_geometry.shading === 'realistic') {
    skipped.push({
      layer: 'materials_geometry',
      field: 'shading',
      value: 'realistic',
      candidate: null,
      reason: 'UNSUPPORTED_NON_2D_VALUE',
      detail: 'Non-2D shading omitted',
    });
  }

  const userMediumConflict = /(?:\b(?:photo|photograph|photorealistic|realistic|3d render|pixel art)\b|실사|사진)/i.test(combinedUnquoted);
  const userMono = /(?:\b(?:monochrome|greyscale|grayscale|black and white)\b|흑백|모노크롬)/i.test(combinedUnquoted);
  const userColorful = /(?:\b(?:colorful|vibrant|vivid colors|multicolored|rainbow)\b|화려한\s*색|선명한\s*색|컬러)/i.test(combinedUnquoted);
  const userWarm = /(?:\b(?:warm colors?|warm tones?|golden hour)\b|난색|따뜻한\s*색)/i.test(combinedUnquoted);
  const userCool = /(?:\b(?:cool colors?|cool tones?|icy blue)\b|한색|차가운\s*색)/i.test(combinedUnquoted);
  const userVivid = /(?:\b(?:vivid|vibrant|neon|saturated)\b|고채도|쨍한|네온)/i.test(combinedUnquoted);
  const userLineless = /(?:\b(?:no_lineart|no lineart|lineless)\b|무선화|선\s*없이)/i.test(combinedUnquoted);
  const userHasLine = /(?:\b(?:lineart|thick[ _]lineart|sketch)\b|선화)/i.test(combinedUnquoted);
  const userBright = /(?:\b(?:bright|sunny|daylight|sunlit)\b|맑은|화창한|밝은)/i.test(combinedUnquoted);
  const userDark = /(?:\b(?:dark|night|midnight|dim|moody)\b|어두운|밤)/i.test(combinedUnquoted);

  const userColorSpecs = detectUserColorSpecs(sourceUnquoted, baseUnquoted);
  const eligible = [];
  const emitted = new Set();
  let alreadyPresentCount = 0;

  for (const spec of CANDIDATE_SPECS) {
    if (!enabledSet.has(spec.layer)) continue;
    let val = null;
    if (spec.field === 'medium_rendering') val = overviewSlot;
    else if (spec.field === 'saturation_scheme') val = paletteTone;
    else val = (validStyle[spec.layer] || {})[spec.field] || null;
    if (val === null) continue;

    const cand = (isMoss ? spec.moss : spec.anima)[val];
    if (!cand) {
      if (useAnimaProse && ANIMA_PROSE_SPECS.some((entry) => entry.field === spec.field && entry.phrases[val])) continue;
      if (!(spec.layer === 'materials_geometry' && spec.field === 'shading' && val === 'realistic')) {
        const isRemovedCleanLinework = !isMoss && spec.layer === 'materials_geometry' && spec.field === 'linework' && (val === 'clean' || val === 'fine');
        skipped.push({
          layer: spec.layer,
          field: spec.field,
          value: val,
          candidate: null,
          reason: 'UNSUPPORTED_ENUM_IN_ADAPTER',
          detail: isRemovedCleanLinework
            ? `anima omits linework='${val}' because auto 'lineart' induces monochrome line drawings and no safe color-preserving replacement exists in catalog`
            : `${modelSpec.adapterId} omits unsupported enum ${spec.layer}.${spec.field}=${val}`,
        });
      }
      continue;
    }

    if (styleIsMono && (spec.group === 'color_temp' || (spec.field === 'saturation_scheme' && val !== 'monochrome'))) {
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: 'CONFLICTING_MONOCHROME', detail: 'Chromatic attribute skipped with monochrome' });
      continue;
    }
    if (emitted.has(cand)) {
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: 'DUPLICATE_IN_STYLE', detail: 'Already selected from higher-priority layer' });
      continue;
    }

    const syns = SYNONYM_MAP[cand] || (spec.anima && spec.anima[val] && SYNONYM_MAP[spec.anima[val]]) || [cand];
    const already = isMoss
      ? syns.some((s) => existingNorm.includes(normalizeToken(s)))
      : syns.some((s) => existingTags.has(normalizeToken(s)));
    if (already) {
      alreadyPresentCount += 1;
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: 'ALREADY_PRESENT', detail: 'Already present in basePrompt' });
      continue;
    }

    const inTerms = (termSet) => Array.from(termSet).some((t) => syns.some((s) => {
      const ns = normalizeToken(s);
      return ns === t || t.includes(ns);
    }));
    if (inTerms(negTerms)) {
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: 'USER_NEGATIVE_CONFLICT', detail: 'Conflicts with negativePrompt' });
      continue;
    }
    if (inTerms(exclTerms)) {
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: 'USER_EXCLUSION_CONFLICT', detail: 'Conflicts with user exclusion' });
      continue;
    }

    let conflictReason = null;
    let conflictDetail = 'Omitted to preserve explicit user preference';
    if (userMediumConflict && (spec.group === 'medium_rendering' || spec.group === 'shading')) conflictReason = 'USER_MEDIUM_CONFLICT';
    else if (val === 'monochrome') {
      if (userColorful || userWarm || userCool) {
        conflictReason = 'USER_PALETTE_CONFLICT';
        conflictDetail = 'Omitted monochrome to preserve explicit user palette/temperature preference';
      } else if (userColorSpecs.chromatic.length > 0) {
        conflictReason = 'USER_PALETTE_CONFLICT';
        conflictDetail = `Omitted monochrome to preserve user color specification (${userColorSpecs.chromatic.join(', ')})`;
      } else if (userColorSpecs.achromatic.length > 0 && !userMono) {
        conflictReason = 'USER_PALETTE_CONFLICT';
        conflictDetail = `Omitted monochrome to preserve user explicit feature color (${userColorSpecs.achromatic.join(', ')})`;
      }
    }
    else if ((spec.group === 'color_temp' || spec.group === 'palette_tone') && val !== 'monochrome' && userMono) conflictReason = 'USER_PALETTE_CONFLICT';
    else if (spec.field === 'temperature' && val === 'cool' && userWarm) conflictReason = 'USER_PALETTE_CONFLICT';
    else if (spec.field === 'temperature' && val === 'warm' && userCool) conflictReason = 'USER_PALETTE_CONFLICT';
    else if (spec.field === 'saturation_scheme' && (val === 'muted' || val === 'pastel') && userVivid) conflictReason = 'USER_PALETTE_CONFLICT';
    else if (spec.group === 'linework' && val !== 'none' && userLineless) conflictReason = 'USER_LINEWORK_CONFLICT';
    else if (spec.group === 'linework' && val === 'none' && userHasLine) conflictReason = 'USER_LINEWORK_CONFLICT';
    else if (spec.group === 'linework' && val !== 'none' && userHasLine) conflictReason = 'USER_LINEWORK_CONFLICT';
    else if (spec.group === 'atmosphere' && val === 'moody' && userBright) conflictReason = 'USER_LIGHTING_CONFLICT';
    else if (spec.group === 'atmosphere' && val === 'bright' && userDark) conflictReason = 'USER_LIGHTING_CONFLICT';

    if (conflictReason) {
      skipped.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand, reason: conflictReason, detail: conflictDetail });
      continue;
    }

    eligible.push({ layer: spec.layer, field: spec.field, value: val, candidate: cand });
    emitted.add(cand);
  }

  const cap = STRENGTH_CAPS[strength];
  const remainingCap = Math.max(0, cap - alreadyPresentCount);
  const chosen = eligible.slice(0, remainingCap);
  for (const extra of eligible.slice(remainingCap)) {
    skipped.push(Object.assign({}, extra, { reason: 'STRENGTH_CAP_EXCEEDED', detail: `Exceeds strength='${strength}' cap (${cap})` }));
  }

  let finalPrompt = basePrompt;
  let boundaryStatus = 'not_applicable';
  let requiresConfirmation = false;

  if (isMoss) {
    if (basePrompt.length > charLimit && chosen.length > 0) {
      for (const item of chosen) skipped.push(Object.assign({}, item, { reason: 'PROMPT_LENGTH_LIMIT', detail: 'basePrompt exceeds limit' }));
      chosen.length = 0;
    }
    while (chosen.length > 0) {
      const merged = mergeMossProse(basePrompt, chosen.map((x) => x.candidate));
      if (merged.boundaryStatus === 'ambiguous' || merged.boundaryStatus === 'layout_json_protected') {
        for (const item of chosen) {
          skipped.push(Object.assign({}, item, {
            reason: merged.boundaryStatus === 'ambiguous' ? 'AMBIGUOUS_TAIL_BOUNDARY' : 'LAYOUT_JSON_PROTECTED',
            detail: 'Skipped at ambiguous tail or protected Layout JSON boundary',
          }));
        }
        chosen.length = 0;
        finalPrompt = basePrompt;
        boundaryStatus = merged.boundaryStatus;
        requiresConfirmation = merged.requiresConfirmation;
        break;
      }
      if (merged.text.length <= charLimit) {
        finalPrompt = merged.text;
        boundaryStatus = merged.boundaryStatus;
        requiresConfirmation = merged.requiresConfirmation;
        break;
      }
      const dropped = chosen.pop();
      skipped.push(Object.assign({}, dropped, { reason: 'PROMPT_LENGTH_LIMIT', detail: `Exceeds ${charLimit} char cap` }));
    }
  } else {
    if (basePrompt.length > charLimit && chosen.length > 0) {
      for (const item of chosen) skipped.push(Object.assign({}, item, { reason: 'PROMPT_LENGTH_LIMIT', detail: 'basePrompt exceeds limit' }));
      chosen.length = 0;
    }
    while (chosen.length > 0) {
      const suffix = chosen.map((x) => x.candidate).join(', ');
      const candText = basePrompt.trim() ? `${basePrompt.trim()}, ${suffix}` : suffix;
      if (candText.length <= charLimit) {
        finalPrompt = candText;
        break;
      }
      const dropped = chosen.pop();
      skipped.push(Object.assign({}, dropped, { reason: 'PROMPT_LENGTH_LIMIT', detail: `Exceeds ${charLimit} char cap` }));
    }
  }

  // Keep the established tag budget/order. The bounded prose can only add future-facing Anima cues.
  const proseItems = [];
  if (useAnimaProse) {
    const baseWithTags = finalPrompt;
    const protectedText = [...(validStyle.reproduction?.must_keep || []), ...(validStyle.reproduction?.avoid || [])]
      .map((item) => item.toLowerCase())
      .filter((item) => item.length >= 4 && !baseWithTags.toLowerCase().includes(item));
    for (const { layer, field, phrases, explicit } of ANIMA_PROSE_SPECS) {
      const value = validStyle[layer]?.[field];
      if (!enabledSet.has(layer) || !value || !phrases[value]) continue;
      const candidate = field === 'linework' && value === 'fine' && (userMono || styleIsMono)
        ? 'fine outlines' : phrases[value];
      const item = { layer, field, value, candidate, format: 'prose' };
      const generic = field === 'quality' ? /^(?:light|lighting|illumination)$/i : field === 'shading' ? /^(?:shading|shadows?)$/i : /^(?:outlines?|contours?)$/i;
      const matches = (terms) => [...terms].some((term) => generic.test(term) || explicit.test(term) || normalizeToken(candidate).includes(term));
      let reason = null;
      if (matches(negTerms)) reason = 'USER_NEGATIVE_CONFLICT';
      else if (matches(exclTerms)) reason = 'USER_EXCLUSION_CONFLICT';
      else if (normalizeToken(combinedUnquoted).includes(normalizeToken(candidate))) reason = 'ALREADY_PRESENT';
      else if (userMediumConflict) reason = 'USER_MEDIUM_CONFLICT';
      else if ((field === 'linework' && userLineless) || explicit.test(combinedUnquoted)) reason = 'USER_STYLE_CONFLICT';
      else if (proseItems.length >= ANIMA_PROSE_CAPS[strength]) reason = 'STRENGTH_CAP_EXCEEDED';
      else {
        const prose = renderAnimaProse([...proseItems, item]);
        const merged = baseWithTags.trim() ? baseWithTags + '\n' + prose : prose;
        if (merged.length > charLimit) reason = 'PROMPT_LENGTH_LIMIT';
        else if (protectedText.some((term) => merged.toLowerCase().includes(term))) reason = 'BLOCKED_REPRODUCTION_TEXT';
        else {
          proseItems.push(item);
          finalPrompt = merged;
        }
      }
      if (reason) skipped.push({ ...item, reason, detail: 'Anima style description omitted: ' + reason });
    }
  }

  return finish({
    finalPrompt,
    appliedItems: [...chosen, ...proseItems],
    skipped,
    adapterId: modelSpec.adapterId,
    boundaryStatus,
    requiresConfirmation,
  });
}

module.exports = {
  ALLOWED_COMPILE_LAYERS,
  BLOCKED_LAYERS,
  COMPILER_VERSION,
  LEGACY_COMPILER_VERSION,
  compilerVersionForModel,
  GEMMA_SUPPORTED_MODELS,
  STRENGTH_CAPS,
  compileStyleDna,
};
