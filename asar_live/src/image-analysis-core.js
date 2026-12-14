'use strict';

(function (root) {
  const PARTS = ['character', 'outfit', 'pose', 'view', 'background', 'mood'];

  const PART_LABELS = {
    character: '인물',
    outfit: '옷',
    pose: '자세',
    view: '시점',
    background: '배경',
    mood: '분위기'
  };

  const PART_ALIASES = {
    character: ['character', 'person', 'people', 'subject', '인물', '캐릭터'],
    outfit: ['outfit', 'clothes', 'clothing', 'attire', 'costume', '옷', '의상'],
    pose: ['pose', 'action', 'expression', 'posture', '자세', '행동', '표정'],
    view: ['view', 'camera', 'composition', 'angle', 'framing', '시점', '구도', '카메라'],
    background: ['background', 'setting', 'scene', 'location', '배경', '장소'],
    mood: ['mood', 'lighting', 'atmosphere', 'style', 'tone', '분위기', '조명', '화풍']
  };

  const COMMON_RATIOS = [
    [1, 1, '1:1'],
    [2, 3, '2:3'],
    [3, 2, '3:2'],
    [3, 4, '3:4'],
    [4, 3, '4:3'],
    [4, 5, '4:5'],
    [5, 4, '5:4'],
    [9, 16, '9:16'],
    [16, 9, '16:9'],
    [9, 21, '9:21'],
    [21, 9, '21:9']
  ];

  const STYLE_TAG_RE = /^(?:anime|anime style|2d|3d|3d render|cel shading|digital art|illustration|digital illustration|watercolor|oil painting|sketch|lineart|monochrome|greyscale|grayscale|photorealistic|realistic|photo|cgi|impasto|pixel art|chibi|comic|manga|webtoon|flat color|painting|art style|rendering|semi-realistic|visual novel|game cg)$/i;

  function buildAnalysisInstruction({ adult = false, existingTags = [] } = {}) {
    const lines = [
      'You turn one image into structured prompts so a user can regenerate a very similar image with an image generation model.',
      'Inspect the whole image carefully, region by region, and miss nothing visible:',
      '- character: number of people, gender/age impression, species features (ears, horns, tail, wings), hair color/length/style/bangs/ornaments, eye color, skin, body type.',
      '- outfit: every visible garment, headwear, footwear, eyewear, jewelry, colors, patterns, fabrics, openings or fit.',
      '- pose: expression (mouth open/closed, gaze, emotion), posture, hand/arm/leg placement, action, held props.',
      '- view: camera angle (eye-level, high-angle, low-angle, dutch), shot framing (close-up, cowboy shot, full body, wide shot), gaze direction, focal depth.',
      '- background: concrete setting, architecture, nature, furniture, props, sky/weather, foreground/midground details.',
      '- mood: lighting direction/temperature, shadows, color palette, atmosphere, rendering/drawing style.',
      'Return ONLY a valid JSON object (no markdown commentary outside JSON) with this exact shape:',
      '{',
      '  "korean_concept": "Natural Korean 1-3 sentence summary of the entire image",',
      '  "parts": {',
      '    "character": { "tags": "comma-separated English booru-style tags", "sentence": "concise English descriptive sentence", "extra": "specific visible detail not captured by simple tags" },',
      '    "outfit":    { "tags": "...", "sentence": "...", "extra": "..." },',
      '    "pose":      { "tags": "...", "sentence": "...", "extra": "..." },',
      '    "view":      { "tags": "...", "sentence": "...", "extra": "..." },',
      '    "background":{ "tags": "...", "sentence": "...", "extra": "..." },',
      '    "mood":      { "tags": "...", "sentence": "...", "extra": "..." }',
      '  }',
      '}',
      'Rules:',
      '- Every "tags", "sentence", and "extra" field MUST be written in English. Only "korean_concept" is in Korean.',
      '- Do not invent hidden objects, unseen characters, or artist/LoRA names unless clearly visible as text.',
      '- Never include quality spam like masterpiece, best quality, score_9, absurdres.'
    ];
    if (adult) {
      lines.push(
        '',
        'Adult content mode is ON: describe nudity, lingerie, exposed anatomy, poses, and sexual acts plainly, accurately, and completely in "korean_concept", "tags", and "sentence" without euphemism or omission.'
      );
    }
    const cleanTags = Array.isArray(existingTags)
      ? existingTags.map(t => (typeof t === 'string' ? t : t && t.name)).filter(Boolean).slice(0, 45)
      : [];
    if (cleanTags.length) {
      lines.push(
        '',
        `Reference visual tags detected by WD SwinV2 (use as grounding hints if visually confirmed, discard false positives): ${cleanTags.join(', ')}`
      );
    }
    return lines.join('\n');
  }

  function buildCharacterRewriteMessages(fields, characterChoice = {}) {
    const clean = normalizeFields(fields);
    const name = String(characterChoice.name || characterChoice.tag || '').trim();
    const work = String(characterChoice.work || '').trim();
    const tag = String(characterChoice.tag || '').trim();
    const ko = String(characterChoice.ko || '').trim();
    const rawTraits = Array.isArray(characterChoice.appearanceTraits)
      ? characterChoice.appearanceTraits.join(', ')
      : String(characterChoice.appearanceTraits || '').trim();
    const hasCanonicalTag = Boolean(tag);
    const targetDesc = [name, ko && ko !== name ? `(${ko})` : '', work ? `from ${work}` : '', tag && tag !== name ? `[Danbooru tag: ${tag}]` : '']
      .filter(Boolean)
      .join(' ');
    const instructions = [
      `Target character request: ${targetDesc || 'original subject'}`,
      rawTraits ? `Known offline Danbooru appearance traits for this character (prioritize & include accurate traits, replacing conflicting hair/eye/species traits from original): ${rawTraits}` : '',
      hasCanonicalTag
        ? `- A canonical Danbooru character tag "${tag}" is specified. Put it (plus any distinctive identity/appearance tags) in "parts.character.tags", remove conflicting hair/eye/ear/tail traits of the original anonymous subject, and keep pose/view/background/mood intact.`
        : '- If the request matches a known anime/game character, convert it into exact English Danbooru character + appearance tags in "parts.character.tags". If it is a natural-language description (Korean or English, e.g. "은발 적안 고양이귀 메이드"), translate ALL requested character traits into clean, comma-separated English Danbooru tags in "parts.character.tags" (no Korean inside tags/sentence/extra).',
      '- Write "korean_concept" in natural Korean featuring the new character.',
      '- Write "parts.character.sentence" in concise natural English describing the new character.',
      '- Keep "pose", "view", "background", and "mood" intact unless directly incompatible; keep "outfit" unless the request explicitly changes clothing.',
      '',
      'Current JSON:',
      JSON.stringify(clean, null, 2)
    ].filter(Boolean).join('\n');

    return [
      {
        role: 'system',
        content: 'You rewrite an existing structured image analysis JSON so its main subject becomes the requested character (from either a named character tag or a natural-language description in Korean/English converted into Danbooru tags) while keeping the pose, outfit (unless overridden), view, background, and mood intact. Return ONLY valid JSON with the exact same schema ("korean_concept" and "parts": character/outfit/pose/view/background/mood each having tags/sentence/extra). Every tags/sentence/extra field MUST be English.'
      },
      {
        role: 'user',
        content: instructions
      }
    ];
  }

  function cleanStr(val, maxLen = 1600) {
    if (val == null) return '';
    return String(val).replace(/\r\n/g, '\n').trim().slice(0, maxLen);
  }

  function normalizePart(part) {
    if (!part || typeof part !== 'object') {
      if (typeof part === 'string') return { tags: cleanStr(part), sentence: '', extra: '' };
      return { tags: '', sentence: '', extra: '' };
    }
    const tagsRaw = Array.isArray(part.tags) ? part.tags.join(', ') : (part.tags ?? part.tag ?? '');
    return {
      tags: cleanStr(tagsRaw),
      sentence: cleanStr(part.sentence ?? part.prose ?? part.description ?? ''),
      extra: cleanStr(part.extra ?? part.detail ?? part.notes ?? '')
    };
  }

  function normalizeFields(input) {
    const src = input && typeof input === 'object' ? input : {};
    const rawParts = src.parts && typeof src.parts === 'object' ? src.parts : src;
    const parts = {};
    for (const key of PARTS) {
      let matched = rawParts[key];
      if (!matched) {
        for (const alias of PART_ALIASES[key]) {
          if (rawParts[alias] !== undefined) {
            matched = rawParts[alias];
            break;
          }
        }
      }
      parts[key] = normalizePart(matched);
    }
    return {
      korean_concept: cleanStr(src.korean_concept ?? src.koreanConcept ?? src.concept ?? src.summary ?? ''),
      parts
    };
  }

  function extractJsonCandidate(rawText) {
    const text = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (!text) return null;
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : text;
    try {
      return JSON.parse(body);
    } catch {
      const start = body.indexOf('{');
      const end = body.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try {
          return JSON.parse(body.slice(start, end + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  function parseStructuredAnalysis(rawText) {
    const parsed = extractJsonCandidate(rawText);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('이미지 분석 결과 JSON을 해석하지 못했습니다.');
    }
    const fields = normalizeFields(parsed);
    const hasAnyContent = Boolean(fields.korean_concept)
      || PARTS.some(k => fields.parts[k].tags || fields.parts[k].sentence || fields.parts[k].extra);
    if (!hasAnyContent) {
      throw new Error('이미지 분석 결과가 비어 있습니다.');
    }
    return fields;
  }

  function splitTags(text) {
    return String(text || '')
      .split(/[,\n]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function isStyleTag(tag) {
    return STYLE_TAG_RE.test(String(tag || '').replace(/_/g, ' ').trim());
  }

  function stripStyleClauses(text) {
    const s = cleanStr(text, 4000);
    if (!s) return '';
    // Remove trailing Korean/English clauses that only describe overall drawing/rendering style
    return s
      .replace(/,?\s*(?:전체적으로|전반적으로)?\s*[^,.!?]*(?:애니메이션|일러스트|디지털\s*아트|만화|수채화|유화|셀\s*식|렌더링|그림체|화풍|스타일)(?:으로|로)?\s*(?:그려져\s*있습니다|표현되었습니다|느낌입니다|스타일입니다)[.!?]?/gi, '')
      .replace(/,?\s*(?:drawn|rendered|illustrated|painted)\s+in\s+(?:an?\s+)?[^,.!?]*(?:anime|illustration|digital|2d|3d|cel|cartoon|comic|painting|style)[^,.!?]*[.!?]?/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function composeFormats(fields, selectedParts = PARTS, options = {}) {
    const norm = normalizeFields(fields);
    const active = new Set(Array.isArray(selectedParts) && selectedParts.length ? selectedParts : []);
    const excludeStyle = Boolean(options.excludeStyle);
    const replaceUnderscores = options.replaceUnderscores !== false;
    const characterTag = cleanStr(options.characterTag || '', 120);

    const seenTags = new Set();
    const tagList = [];
    const pushTag = (raw) => {
      let t = String(raw || '').trim();
      if (!t) return;
      if (excludeStyle && isStyleTag(t)) return;
      const display = replaceUnderscores ? t.replace(/_/g, ' ') : t.replace(/\s+/g, '_');
      const key = display.replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!key || seenTags.has(key)) return;
      seenTags.add(key);
      tagList.push(display);
    };

    if (characterTag && active.has('character')) {
      pushTag(characterTag);
    }

    const sentences = [];
    const hybridExtras = [];
    const partSummary = {};

    for (const partName of PARTS) {
      const p = norm.parts[partName] || { tags: '', sentence: '', extra: '' };
      partSummary[partName] = { ...p, label: PART_LABELS[partName], active: active.has(partName) };
      if (!active.has(partName)) continue;

      const partTags = splitTags(p.tags);
      for (const t of partTags) pushTag(t);

      let sent = p.sentence;
      if (excludeStyle && sent) sent = stripStyleClauses(sent);
      if (sent) sentences.push(sent);

      let ext = p.extra;
      if (excludeStyle && ext) ext = stripStyleClauses(ext);
      if (ext) hybridExtras.push(ext);
    }

    const tagPrompt = tagList.join(', ');
    const naturalPrompt = sentences.join(' ').replace(/\s{2,}/g, ' ').trim();
    const hybridParts = [];
    if (tagPrompt) hybridParts.push(tagPrompt);
    for (const ex of hybridExtras) {
      if (!tagPrompt.toLowerCase().includes(ex.toLowerCase())) hybridParts.push(ex);
    }
    if (!hybridExtras.length && naturalPrompt && hybridParts.length) {
      // Add concise sentence hints if extras were absent
      const firstTwo = sentences.slice(0, 2).join(' ');
      if (firstTwo && firstTwo.toLowerCase() !== tagPrompt.toLowerCase()) {
        hybridParts.push(firstTwo);
      }
    }
    const hybridPrompt = hybridParts.join(', ');

    const koreanConcept = excludeStyle
      ? stripStyleClauses(norm.korean_concept)
      : norm.korean_concept;

    return {
      tag: tagPrompt,
      natural: naturalPrompt || tagPrompt,
      hybrid: hybridPrompt || naturalPrompt || tagPrompt,
      koreanConcept,
      partSummary,
      tagCount: tagList.length
    };
  }

  function roundMultiple(value, step = 8, min = 256, max = 2048) {
    const rounded = Math.round(Number(value || 0) / step) * step;
    return Math.max(min, Math.min(max, rounded));
  }

  function detectAspectLabel(width, height) {
    if (!width || !height) return { orientation: '알 수 없음', ratioLabel: '' };
    const ratio = width / height;
    const orientation = Math.abs(ratio - 1) <= 0.04 ? '정사각형' : (ratio > 1 ? '가로' : '세로');
    let best = '';
    let bestErr = Infinity;
    for (const [rw, rh, label] of COMMON_RATIOS) {
      const err = Math.abs(ratio - rw / rh);
      if (err < bestErr) {
        bestErr = err;
        best = label;
      }
    }
    return {
      orientation,
      ratioLabel: bestErr <= 0.06 ? best : `${width}:${height}`
    };
  }

  function computeAspectSizes(width, height, { step = 8, targets = [1024, 1280, 1536] } = {}) {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return { orientation: '정사각형', ratioLabel: '1:1', presets: [{ width: 1024, height: 1024, label: '1024×1024' }] };
    }
    const { orientation, ratioLabel } = detectAspectLabel(w, h);
    const seen = new Set();
    const presets = [];
    for (const longEdge of targets) {
      let pw;
      let ph;
      if (w >= h) {
        pw = roundMultiple(longEdge, step);
        ph = roundMultiple((longEdge * h) / w, step);
      } else {
        ph = roundMultiple(longEdge, step);
        pw = roundMultiple((longEdge * w) / h, step);
      }
      const key = `${pw}x${ph}`;
      if (!seen.has(key)) {
        seen.add(key);
        presets.push({ width: pw, height: ph, label: `${pw}×${ph}` });
      }
    }
    return { orientation, ratioLabel, presets };
  }

  function buildFallbackFieldsFromTags(tags = []) {
    const buckets = {
      character: [],
      outfit: [],
      pose: [],
      view: [],
      background: [],
      mood: []
    };
    const list = (Array.isArray(tags) ? tags : [])
      .map(t => (typeof t === 'string' ? t : t && t.name))
      .map(s => String(s || '').trim())
      .filter(Boolean);

    for (const raw of list) {
      const t = raw.replace(/_/g, ' ').toLowerCase();
      if (/\b(?:girl|boy|solo|1girl|1boy|2girls|multiple|hair|eyes|ears|tail|horn|wings|breasts|skin|bangs|twintails|ponytail|ahoge|elf|kemonomimi)\b/.test(t)) {
        buckets.character.push(raw);
      } else if (/\b(?:dress|shirt|skirt|jacket|coat|uniform|bikini|swimsuit|hat|ribbon|glasses|gloves|stockings|thighhighs|shoes|boots|panties|bra|lingerie|armor|kimono|hoodie|collar|choker|necklace|earrings|sleeves|cape|apron)\b/.test(t)) {
        buckets.outfit.push(raw);
      } else if (/\b(?:sitting|standing|lying|kneeling|walking|running|jumping|smile|blush|open mouth|closed eyes|looking at viewer|looking away|looking back|arms up|hand|holding|hugging|pointing|crossed|tilting|waving|cry|wink|grin)\b/.test(t)) {
        buckets.pose.push(raw);
      } else if (/\b(?:close-up|portrait|upper body|cowboy shot|full body|wide shot|from above|from below|from behind|from side|profile|dutch angle|pov|depth of field|blurry background)\b/.test(t)) {
        buckets.view.push(raw);
      } else if (/\b(?:background|indoors|outdoors|sky|cloud|night|day|sun|moon|tree|forest|water|ocean|beach|room|bed|window|street|city|building|flower|grass|chair|table|wall|door|school|cafe)\b/.test(t)) {
        buckets.background.push(raw);
      } else if (/\b(?:lighting|shadow|sunlight|moonlight|backlight|glow|sparkle|dark|bright|warm|cool|vibrant|monochrome|pastel|cinematic|soft|mood|bokeh|lens flare|rain|snow|fire|smoke)\b/.test(t)) {
        buckets.mood.push(raw);
      } else {
        buckets.character.push(raw);
      }
    }

    const parts = {};
    for (const key of PARTS) {
      const joined = buckets[key].join(', ');
      parts[key] = {
        tags: joined,
        sentence: joined ? joined : '',
        extra: ''
      };
    }

    return {
      korean_concept: list.length
        ? `WD 태거가 감지한 주요 요소: ${list.slice(0, 12).join(', ')}`
        : '감지된 태그가 없습니다.',
      parts
    };
  }

  const api = {
    PARTS,
    PART_LABELS,
    buildAnalysisInstruction,
    buildCharacterRewriteMessages,
    normalizeFields,
    parseStructuredAnalysis,
    stripStyleClauses,
    composeFormats,
    computeAspectSizes,
    buildFallbackFieldsFromTags
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GemmaImageAnalysisCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
