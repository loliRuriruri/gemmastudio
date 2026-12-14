'use strict';

(function (root) {
  const SMALL_MAX_PIXELS = 1048576; // 1 MP
  const MIN_SIDE = 256;
  const MAX_SIDE = 2048;

  const PURPOSES = {
    refine: {
      id: 'refine',
      label: '다듬기',
      description: '구도와 모습을 최대한 유지하면서 다시 그립니다.',
      tag: { defaultDenoise: 0.25, range: [0.15, 0.35] },
      natural: { defaultDenoise: 0.40, range: [0.30, 0.50] }
    },
    restyle: {
      id: 'restyle',
      label: '분위기·그림체 바꾸기',
      description: '원본 구도를 참고해 색감과 표현을 바꿉니다.',
      tag: { defaultDenoise: 0.55, range: [0.40, 0.65] },
      natural: { defaultDenoise: 0.80, range: [0.70, 0.85] }
    },
    inpaint: {
      id: 'inpaint',
      label: '부분 수정',
      description: '바꾸고 싶은 곳을 붓으로 칠하거나 요술봉·인물 선택·배경 선택으로 고른 뒤, 바꾸기나 지우기를 고르세요.',
      tag: { defaultDenoise: 0.75, range: [0.55, 0.90] },
      natural: { defaultDenoise: 0.60, range: [0.50, 0.90] },
      erase: { defaultDenoise: 0.30, range: [0.20, 0.40] }
    },
    reimagine: {
      id: 'reimagine',
      label: '많이 바꾸기',
      description: '원본을 참고하되 새로운 그림에 가깝게 만듭니다.',
      tag: { defaultDenoise: 0.75, range: [0.65, 0.85] },
      natural: { defaultDenoise: 0.90, range: [0.85, 0.95] }
    }
  };

  const STYLE_CHIPS = [
    { id: 'watercolor', ko: '수채화', en: 'Watercolour', tag: 'watercolor_(medium)', natural: 'watercolor painting' },
    { id: 'oil', ko: '유화', en: 'Oil painting', tag: 'oil_painting_(medium)', natural: 'oil painting' },
    { id: 'pencil', ko: '색연필', en: 'Coloured pencil', tag: 'colored_pencil_(medium)', natural: 'colored pencil drawing' },
    { id: 'ink', ko: '수묵화', en: 'Ink wash', tag: 'ink_wash_painting', natural: 'ink wash painting' },
    { id: 'sketch', ko: '스케치', en: 'Sketch', tag: 'sketch, monochrome', natural: 'pencil sketch' },
    { id: 'bw', ko: '흑백', en: 'Black and white', tag: 'monochrome, greyscale', natural: 'black and white' },
    { id: 'pastel', ko: '파스텔', en: 'Pastel', tag: 'pastel_colors', natural: 'soft pastel colors' },
    { id: 'cel', ko: '애니 채색', en: 'Anime colouring', tag: 'anime_coloring', natural: 'anime cel shading' },
    { id: 'retro90', ko: '90년대 애니', en: '1990s anime', tag: '1990s_(style), retro_artstyle', natural: '1990s retro anime style' },
    { id: 'pixel', ko: '픽셀 아트', en: 'Pixel art', tag: 'pixel_art', natural: 'pixel art' },
    { id: 'realistic', ko: '실사풍', en: 'Realistic', tag: 'realistic, photorealistic', natural: 'photorealistic photo' },
    { id: 'ukiyoe', ko: '우키요에', en: 'Ukiyo-e', tag: 'ukiyo-e', natural: 'ukiyo-e woodblock print' },
    { id: 'night', ko: '밤', en: 'Night', tag: 'night, starry_sky', natural: 'at night' },
    { id: 'sunset', ko: '노을', en: 'Sunset', tag: 'sunset, orange_sky', natural: 'at sunset' },
    { id: 'rain', ko: '비', en: 'Rain', tag: 'rain, wet', natural: 'in the rain' },
    { id: 'snow', ko: '눈 오는 겨울', en: 'Snowy winter', tag: 'snow, winter', natural: 'in a snowy winter' },
    { id: 'sakura', ko: '벚꽃', en: 'Cherry blossoms', tag: 'cherry_blossoms, petals', natural: 'with cherry blossoms falling' },
    { id: 'cyberpunk', ko: '사이버펑크', en: 'Cyberpunk', tag: 'cyberpunk, neon_lights', natural: 'cyberpunk city with neon lights' }
  ];

  const RESIZE_MODES = [
    { id: 'just_resize', code: 0, label: '늘려 맞추기 (Just resize)' },
    { id: 'crop', code: 1, label: '잘라서 맞추기 (Crop and resize)' },
    { id: 'fill', code: 2, label: '채워서 맞추기 (Resize and fill)' },
    { id: 'preserve', code: 4, label: '비율 지키기 (Preserve aspect ratio)' }
  ];

  const CHANGE_WEIGHT = 1.2;

  function styleChipText(chipOrId, dialect = 'natural') {
    const chip = typeof chipOrId === 'string'
      ? STYLE_CHIPS.find(c => c.id === chipOrId || c.ko === chipOrId)
      : chipOrId;
    if (!chip) return '';
    return dialect === 'tag' ? chip.tag : chip.natural;
  }

  function describeModel(modelName = '', explicitFamily = '') {
    const meta = detectModelFamily(modelName, explicitFamily);
    const raw = String(meta.modelName || modelName || '').trim();
    const base = raw.split(/[\\/]/).pop().toLowerCase();

    let shortTag = '';
    let summary = '';
    let bestFor = '';
    let speedLabel = '';

    if (meta.family === 'moss') {
      if (base.includes('mossyume')) {
        shortTag = '애니·실사 밸런스 · ER-SDE 30스텝';
        summary = 'MOSS 계열 커스텀 체크포인트로 애니메이션과 반실사 색감을 부드럽게 표현합니다.';
        bestFor = '분위기·그림체 바꾸기, 화풍 전환, 자연스러운 리터칭';
        speedLabel = '표준 속도 (30스텝 · CFG 4.0)';
      } else if (base.includes('base')) {
        shortTag = '원본 보존·SnapRef 호환 Base';
        summary = 'MOSS 공식 Base 모델로 원본 구도와 인물의 정체성을 가장 안정적으로 유지합니다.';
        bestFor = '다듬기, 인물의 옷·포즈를 지키면서 조명/품질 개선';
        speedLabel = '정밀 (50스텝 · CFG 3.0)';
      } else {
        shortTag = '자연어 지시 우수 · 기본 MOSS';
        summary = '긴 영문/한국어 AI 변환 자연어 이해력이 뛰어나 전반적인 재구성과 조명에 강합니다.';
        bestFor = '자연어 기반 전체 분위기 바꾸기, 배경/조명 변경, 많이 바꾸기';
        speedLabel = '정밀 (50스텝 · CFG 3.0)';
      }
    } else if (meta.family === 'anima') {
      if (base.includes('turbo') && base.includes('1.2b')) {
        shortTag = '초고속 · 중립 애니 화풍';
        summary = '특정 작가 화풍 편향이 적은 중립적 고속 모델이라 원본 화풍을 망가뜨리지 않고 부분 수정하기 좋습니다.';
        bestFor = '부분 수정(옷·표정·소품 교체), 빠른 시안 테스트';
        speedLabel = '매우 빠름 (8스텝 · CFG 1.0)';
      } else if (base.includes('turbo')) {
        shortTag = '초고속 8스텝 · 선명한 애니';
        summary = '8스텝만으로 선명한 애니 일러스트를 빠르게 생성합니다(CFG 1이라 네거티브 영향 적음).';
        bestFor = '다듬기, 빠른 분위기 변경, 태그 기반 신속 재생성';
        speedLabel = '매우 빠름 (8스텝 · CFG 1.0)';
      } else {
        shortTag = '고화질 정밀 · Danbooru 태그';
        summary = 'Danbooru 태그 해석이 가장 정확하고 디테일·네거티브 제어가 확실한 Anima 표준 모델입니다.';
        bestFor = '태그 조합으로 정밀한 의상·머리·배경 수정, 고품질 다듬기';
        speedLabel = '고화질 (30스텝 · CFG 4.5)';
      }
    } else if (meta.family === 'real') {
      if (base.includes('coloss')) {
        shortTag = '성인/강한 실사 표현 · 고속';
        summary = '실사 피부 질감·인체 디테일과 대담한 노출/질감 표현에 특화된 Krea2 기반 고속 모델입니다.';
        bestFor = '실사/반실사 전환, 인물 피부·조명 질감 보강';
        speedLabel = '빠름 (8스텝 · CFG 1.0)';
      } else if (base.includes('anime_tuned')) {
        shortTag = '2.5D·애니 튜닝 실사';
        summary = 'Krea2 실사 엔진에 애니메이션 감각을 튜닝해 2.5D/반실사 일러스트 변환에 유리합니다.';
        bestFor = '애니 그림을 2.5D·입체 일러스트로 분위기 바꾸기';
        speedLabel = '빠름 (8스텝 · CFG 1.0)';
      } else if (base.includes('krea2anime')) {
        shortTag = '애니 특화 Krea2 v30';
        summary = '애니메이션 캐릭터와 선화를 깔끔하게 재해석하면서도 입체감 있는 명암을 만들어 줍니다.';
        bestFor = '실사/일반 그림을 고밀도 애니 일러스트로 변환, 분위기 바꾸기';
        speedLabel = '빠름 (8스텝 · CFG 1.0)';
      } else {
        shortTag = '실사 표준 · 피부·사진 질감';
        summary = '자연스러운 사진광, 실제 사물 재질, 현실적인 인체 비율과 피부 표현이 강점입니다.';
        bestFor = '실사풍 변환(실사풍 칩), 인물 사진 보정, 실사 배경 합성';
        speedLabel = '빠름 (8스텝 · CFG 1.0)';
      }
    } else {
      if (base.includes('noctq')) {
        shortTag = 'Qwen 커스텀 · 야경·감성 화풍';
        summary = 'Qwen 2.1 기반 NoctQ 모델로 몽환적 조명, 어두운 야경, 일러스트 감성 표현이 돋보입니다.';
        bestFor = '밤/노을/네온 분위기 바꾸기, 일러스트 색감 재해석';
        speedLabel = '정밀 (25스텝 · CFG 1.0)';
      } else if (base.includes('uc')) {
        shortTag = 'Qwen 무검열(UC) · 자유 편집';
        summary = 'Qwen Image 2.1의 비제한 변형으로 복잡한 지시 이행력과 자유로운 의상·장면 편집에 유리합니다.';
        bestFor = '의상·장면 지시 편집, 제약 적은 분위기/구성 변경';
        speedLabel = '정밀 (25스텝 · CFG 1.0)';
      } else if (base.includes('step90000')) {
        shortTag = 'Qwen 90K 고학습 · 디테일';
        summary = '추가 학습(90k step)으로 세부 묘사와 텍스트/사물 지시 정확도를 높인 Qwen 2.1 모델입니다.';
        bestFor = '복잡한 배경 수정, 사물 추가·변경 지시 이행';
        speedLabel = '정밀 (25스텝 · CFG 1.0)';
      } else {
        shortTag = '지시 이행력 최강 · 참조 편집';
        summary = '참조 이미지 + 텍스트 편집 지시 이해력이 매우 높아 문자/구도/세부 요구사항을 잘 따릅니다.';
        bestFor = '복잡한 수정 지시("배경만 비 오는 거리로"), 구도 유지 편집';
        speedLabel = '정밀 (25스텝 · CFG 1.0)';
      }
    }

    return {
      name: raw,
      family: meta.family,
      dialect: meta.dialect,
      steps: meta.steps,
      cfg: meta.cfg,
      sampler: meta.sampler,
      shortTag,
      summary,
      bestFor,
      speedLabel
    };
  }

  function detectModelFamily(modelName = '', explicitFamily = '') {
    const raw = String(modelName || '').trim();
    const low = raw.toLowerCase();
    let family = ['moss', 'anima', 'real', 'qwen'].includes(explicitFamily) ? explicitFamily : '';
    if (!family) {
      if (low.includes('moss')) family = 'moss';
      else if (low.includes('qwen') || low.includes('noctq')) family = 'qwen';
      else if (low.includes('krea') || low.includes('finev4') || low.includes('real')) family = 'real';
      else family = 'anima';
    }

    if (family === 'moss') {
      const isYume = low.includes('mossyume');
      return {
        family: 'moss',
        dialect: 'natural',
        sampler: isYume ? 'er_sde' : 'euler',
        scheduler: 'sgm_uniform',
        steps: isYume ? 30 : 50,
        cfg: isYume ? 4.0 : 3.0,
        shift: 5.0,
        slg: true,
        modelName: raw || 'moss_image_sft_int8_convrot.safetensors'
      };
    }
    if (family === 'real') {
      const isRaw = low.includes('raw');
      return {
        family: 'real',
        dialect: 'natural',
        sampler: 'euler',
        scheduler: 'simple',
        steps: isRaw ? 28 : 8,
        cfg: isRaw ? 3.5 : 1.0,
        modelName: raw || 'krea2_turbo_int8_convrot.safetensors'
      };
    }
    if (family === 'qwen') {
      return {
        family: 'qwen',
        dialect: 'natural',
        sampler: 'euler',
        scheduler: 'simple',
        steps: 25,
        cfg: 1.0,
        modelName: raw || 'qwen_image_2.1_int8_convrot.safetensors'
      };
    }
    const isTurbo = low.includes('turbo');
    return {
      family: 'anima',
      dialect: 'tag',
      sampler: isTurbo ? 'euler' : 'er_sde',
      scheduler: 'simple',
      steps: isTurbo ? 8 : 30,
      cfg: isTurbo ? 1.0 : 4.5,
      modelName: raw || 'anima-base-v1.0.safetensors'
    };
  }

  function purposePreset(purpose = 'refine', dialect = 'natural', erase = false) {
    const p = PURPOSES[purpose] || PURPOSES.refine;
    if (purpose === 'inpaint' && erase && p.erase) {
      return {
        id: p.id,
        label: p.label,
        description: p.description,
        defaultDenoise: p.erase.defaultDenoise,
        range: p.erase.range
      };
    }
    const d = dialect === 'tag' ? p.tag : p.natural;
    return {
      id: p.id,
      label: p.label,
      description: p.description,
      defaultDenoise: d.defaultDenoise,
      range: d.range
    };
  }

  function alignSide(v, step = 16, min = MIN_SIDE, max = MAX_SIDE) {
    const num = Math.round(Number(v || 0) / step) * step;
    return Math.max(min, Math.min(max, num));
  }

  function computeSizePlan({
    origWidth = 1024,
    origHeight = 1024,
    sizeChoice = 'small_upscale', // 'orig' | 'small' | 'small_upscale'
    upscaleMode = 'hires',        // 'hires' | 'post'
    purpose = 'refine'
  } = {}) {
    const w = Math.max(64, Math.round(Number(origWidth) || 1024));
    const h = Math.max(64, Math.round(Number(origHeight) || 1024));
    const origScale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const finalWidth = alignSide(w * origScale, 16);
    const finalHeight = alignSide(h * origScale, 16);

    const pixels = w * h;
    const isSmall = pixels <= SMALL_MAX_PIXELS && w <= MAX_SIDE && h <= MAX_SIDE;
    const smallScale = Math.min(1, Math.sqrt(SMALL_MAX_PIXELS / Math.max(1, pixels)));
    const smallWidth = alignSide(w * smallScale, 16);
    const smallHeight = alignSide(h * smallScale, 16);

    if (purpose === 'inpaint' || sizeChoice === 'orig' || isSmall) {
      return {
        origWidth: w,
        origHeight: h,
        isSmall,
        drawWidth: finalWidth,
        drawHeight: finalHeight,
        finalWidth,
        finalHeight,
        smallWidth,
        smallHeight,
        needsHiresPass: false,
        needsPostUpscale: false,
        advisory: isSmall
          ? `이 그림은 작아서 어느 쪽을 골라도 ${finalWidth}×${finalHeight}로 그립니다.`
          : purpose === 'inpaint'
            ? `부분 수정은 원본 크기(${finalWidth}×${finalHeight})를 그대로 유지합니다.`
            : `원래 크기(${finalWidth}×${finalHeight})로 바로 그립니다.`
      };
    }

    if (sizeChoice === 'small') {
      return {
        origWidth: w,
        origHeight: h,
        isSmall: false,
        drawWidth: smallWidth,
        drawHeight: smallHeight,
        finalWidth: smallWidth,
        finalHeight: smallHeight,
        smallWidth,
        smallHeight,
        needsHiresPass: false,
        needsPostUpscale: false,
        advisory: `빠른 처리: 약 1MP 크기(${smallWidth}×${smallHeight})로 그립니다.`
      };
    }

    const isHires = upscaleMode !== 'post';
    return {
      origWidth: w,
      origHeight: h,
      isSmall: false,
      drawWidth: smallWidth,
      drawHeight: smallHeight,
      finalWidth,
      finalHeight,
      smallWidth,
      smallHeight,
      needsHiresPass: isHires,
      needsPostUpscale: !isHires,
      advisory: isHires
        ? `${smallWidth}×${smallHeight}로 먼저 그린 뒤 업스케일러로 키우고 한 번 더 다듬어 ${finalWidth}×${finalHeight}를 만듭니다.`
        : `${smallWidth}×${smallHeight}로 그린 뒤 업스케일러로 ${finalWidth}×${finalHeight}까지 키웁니다.`
    };
  }

  function resizeCropMode(resizeMode = 'preserve') {
    if (resizeMode === 'crop') return 'center';
    return 'disabled';
  }

  function splitTags(text = '') {
    const out = [];
    let buf = '';
    let depth = 0;
    const str = String(text || '');
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (ch === '\\' && i + 1 < str.length) {
        buf += ch + str[i + 1];
        i += 1;
        continue;
      }
      if ('([{<'.includes(ch)) depth += 1;
      else if (')]}>'.includes(ch) && depth > 0) depth -= 1;
      if (ch === ',' && depth === 0) {
        const clean = buf.trim();
        if (clean) out.push(clean);
        buf = '';
      } else {
        buf += ch;
      }
    }
    const tail = buf.trim();
    if (tail) out.push(tail);
    return out;
  }

  function tagKey(tag = '') {
    let s = String(tag || '').trim();
    const m = /^(?:\(+([^()[\]<>|:,\\]+?)(?::\s*[0-9.]+)?\s*\)+|\[+([^()[\]<>|:,\\]+?)\]+)$/.exec(s);
    if (m) s = (m[1] || m[2] || s).trim();
    return s.replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function hasPromptSyntax(text = '') {
    const s = String(text || '');
    return /<\s*(?:lora|lyco|hypernet)\s*:|\{\s*[^}]*\|[^}]*\}|__[A-Za-z0-9가-힣_\-./ ]+__|\(\(|\[[^\]]+\]|:\s*-?\d+(?:\.\d+)?\s*\)/.test(s);
  }

  function literalBrackets(tag = '') {
    return String(tag || '').replace(/(?<!\\)\(([^():\\]+)(?<!\\)\)/g, '\\($1\\)');
  }

  function joinNaturalText(first = '', second = '') {
    const a = String(first || '').trim();
    const b = String(second || '').trim();
    if (!a) return b;
    if (!b) return a;
    const end = /[.!?。]$/.test(a) ? '' : '.';
    return `${a}${end} ${b}`;
  }

  function combinePrompts(changeText, originalText, dialect = 'natural', removeTags = []) {
    const chg = String(changeText || '').trim();
    const orig = String(originalText || '').trim();
    const removeKeys = new Set((Array.isArray(removeTags) ? removeTags : []).map(tagKey).filter(Boolean));

    if (dialect === 'tag') {
      const weightedChange = [];
      const changedKeys = new Set();
      for (const raw of splitTags(chg)) {
        const key = tagKey(raw);
        if (!key || changedKeys.has(key)) continue;
        changedKeys.add(key);
        if (hasPromptSyntax(raw) || /^[\[({<]/.test(raw)) {
          weightedChange.push(raw);
        } else {
          const safe = literalBrackets(raw);
          weightedChange.push(`(${safe}:${CHANGE_WEIGHT})`);
        }
      }
      const keptOrig = [];
      const seenOrig = new Set();
      for (const raw of splitTags(orig)) {
        const key = tagKey(raw);
        if (!key || changedKeys.has(key) || removeKeys.has(key) || seenOrig.has(key)) continue;
        seenOrig.add(key);
        keptOrig.push(raw);
      }
      return [...weightedChange, ...keptOrig].join(', ');
    }

    if (chg && !orig) return chg;
    if (orig && !chg) return orig;
    return joinNaturalText(chg, orig);
  }

  const _QUALITY_RE = /^(?:masterpiece|(?:best|high|amazing|great|good|normal|low|worst) quality|very aesthetic|aesthetic|absurdres|highres|high res|lowres|newest|recent|oldest|old|early|mid|late|very awa|score[ _]\d+(?:[ _]up)?|safe|sensitive|nsfw|explicit|questionable|general|year \d{4}|\d{4}s? \(style\)|(?:ultra|highly|very) detailed|detailed|official art|anime coloring|anime screencap|cel shading|flat color|flat colour|monochrome|greyscale|grayscale)$/i;
  const _SHORT_STYLE_RE = /^(?:[a-z0-9'-]+ ){0,2}style$/i;
  const _STYLE_KW_RE = /\b(?:art style|style|illustration|illustrated|painting|painted|drawing|drawn|rendered|rendering|shading|shaded|cel|lineart|line art|watercolou?r|oil paint\w*|sketch\w*|photograph\w*|photorealistic|realistic|colou?r palette|palette|dominant colou?rs|colou?r scheme|aesthetic|anime|pixel art|artstyle|ukiyo-e|woodblock|ink wash|medium)\b/i;
  const _NAMED_ARTIST_RE = /^(?:by|style of) (?:\S+(?: \S+){0,2})$/i;
  const _ARTWORK_BY_RE = /^(?:in )?(?:the )?(?:artwork|art|illustration|drawing|painting|style)s? by (?:\S+(?: \S+){0,2})$/i;
  const _SUBJECT_RE = /\b(?:girls?|wom[ae]n|m[ae]n|boys?|lad(?:y|ies)|child(?:ren)?|kids?|person|people|character|figure|she|he|her|his|him|they|their|them|wears?|wearing|holds?|holding|sits?|sitting|stands?|standing)\b/i;

  function styleOf(original = '') {
    const src = String(original || '').trim();
    if (!src) return '';
    const keptTags = [];
    const seen = new Set();
    const loras = src.match(/<\s*(?:lora|lyco|locon|loha|lokr)\s*:[^<>]*>/gi) || [];
    const body = src.replace(/<\s*(?:lora|lyco|locon|loha|lokr)\s*:[^<>]*>/gi, ' ');

    const chunks = body.split(/(?<=[.!?])\s+/);
    const styleSentences = [];
    for (const chunk of chunks) {
      const c = chunk.trim();
      if (!c) continue;
      if (splitTags(c).length >= 2) {
        for (const t of splitTags(c)) {
          const norm = tagKey(t);
          if (!norm || seen.has(norm)) continue;
          if (_QUALITY_RE.test(norm) || _SHORT_STYLE_RE.test(norm) || _NAMED_ARTIST_RE.test(norm) || _ARTWORK_BY_RE.test(norm) || _STYLE_KW_RE.test(norm)) {
            seen.add(norm);
            keptTags.push(t.trim());
          }
        }
      } else if (_STYLE_KW_RE.test(c) && !_SUBJECT_RE.test(c) && styleSentences.length < 2) {
        styleSentences.push(c);
      }
    }
    return [...keptTags, ...loras, ...styleSentences].filter(Boolean).join(', ');
  }

  function buildImg2ImgGraph(options = {}, ctx = {}) {
    const uploadedImage = String(ctx.uploadedImage || '').trim();
    const uploadedMask = String(ctx.uploadedMask || '').trim();
    const prefix = String(ctx.prefix || 'CreatorHub/Img2Img');
    if (!uploadedImage) throw new Error('바꿀 원본 이미지를 선택해 주세요.');

    const purpose = PURPOSES[options.purpose] ? options.purpose : 'refine';
    if (purpose === 'inpaint' && !uploadedMask) {
      throw new Error('부분 수정을 위해 수정할 영역을 그림 위에 칠해 주세요.');
    }

    const modelMeta = detectModelFamily(options.modelName, options.family);
    const family = modelMeta.family;
    const dialect = modelMeta.dialect;
    const preset = purposePreset(purpose, dialect, Boolean(options.eraseMode));

    let promptText = String(options.prompt || '').trim();
    if (!promptText) throw new Error('보낼 프롬프트 또는 원래 설명을 입력해 주세요.');
    let negativeText = String(options.negative || '').trim();

    if (options.dynamicPrompts !== false && ctx.dynamicPrompts && typeof ctx.dynamicPrompts.expandDynamicPrompt === 'function') {
      const expPos = ctx.dynamicPrompts.expandDynamicPrompt(promptText, { seed: options.seed });
      if (expPos?.text) promptText = expPos.text;
      if (negativeText) {
        const expNeg = ctx.dynamicPrompts.expandDynamicPrompt(negativeText, { seed: options.seed });
        if (expNeg?.text) negativeText = expNeg.text;
      }
    }

    const clamp = (val, min, max, fallback) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const denoise = clamp(options.denoise, 0.05, 1.0, preset.defaultDenoise);
    const steps = options.samplingAuto !== false
      ? modelMeta.steps
      : Math.round(clamp(options.steps, 1, 100, modelMeta.steps));
    const cfg = options.samplingAuto !== false
      ? modelMeta.cfg
      : clamp(options.cfg, 1, 15, modelMeta.cfg);
    const samplerName = options.samplingAuto !== false
      ? modelMeta.sampler
      : String(options.sampler || modelMeta.sampler);
    const scheduler = options.samplingAuto !== false
      ? modelMeta.scheduler
      : String(options.scheduler || modelMeta.scheduler);

    const seedRaw = options.seed;
    const seed = options.randomSeed !== false || seedRaw === '' || seedRaw == null
      ? Math.floor(Math.random() * 2 ** 48)
      : Math.max(0, Math.floor(Number(seedRaw) || 0));

    const sizePlan = computeSizePlan({
      origWidth: options.origWidth,
      origHeight: options.origHeight,
      sizeChoice: options.sizeChoice || 'small_upscale',
      upscaleMode: options.upscaleMode || 'hires',
      purpose
    });

    const resizeMode = ['preserve', 'just_resize', 'crop', 'fill'].includes(options.resizeMode)
      ? options.resizeMode
      : 'preserve';
    const upscalerName = String(options.upscaler || '').trim();
    const hiresDenoise = clamp(options.hiresDenoise, 0.05, 0.85, 0.35);
    const hiresSteps = Math.round(clamp(options.hiresSteps, 0, 60, 0)) || Math.max(4, Math.min(20, Math.round(steps * 0.5)));

    // Delegate Real / Qwen through their verified ComfyUI builders when requested
    if (family === 'real' && ctx.fineV4 && typeof ctx.fineV4.build === 'function') {
      const fineMode = purpose === 'inpaint' ? 'inpaint' : (purpose === 'refine' ? 'edit' : 'reference');
      const built = ctx.fineV4.build({
        mode: fineMode,
        prompt: promptText,
        negative: negativeText,
        size: `${sizePlan.drawWidth}x${sizePlan.drawHeight}`,
        steps,
        cfg,
        sampler: samplerName,
        scheduler,
        seed,
        randomSeed: false,
        denoise,
        inpaintDenoise: denoise,
        referenceStrength: clamp(1 - denoise * 0.4, 0.3, 1.0, 0.85),
        maskBlur: Number(options.maskBlur) || 8,
        modelName: modelMeta.modelName
      }, prefix, uploadedImage, uploadedMask);
      return { ...built, family, dialect, denoise, steps, cfg, sizePlan, usedPrompt: promptText };
    }

    if (family === 'qwen' && ctx.qwenWorkflow && typeof ctx.qwenWorkflow.build === 'function') {
      const built = ctx.qwenWorkflow.build({
        mode: 'image',
        prompt: promptText,
        negative: negativeText,
        size: `${sizePlan.drawWidth}x${sizePlan.drawHeight}`,
        steps,
        cfg,
        scheduler,
        seed,
        randomSeed: false,
        modelName: modelMeta.modelName
      }, prefix, uploadedImage);
      return { ...built, family, dialect, denoise, steps, cfg, sizePlan, usedPrompt: promptText };
    }

    const node = (class_type, inputs) => ({ class_type, inputs });
    const isMoss = family === 'moss';

    const targetW = alignSide(options.targetWidth || sizePlan.drawWidth, 16);
    const targetH = alignSide(options.targetHeight || sizePlan.drawHeight, 16);

    const graph = {
      '1': node('UNETLoader', { unet_name: modelMeta.modelName, weight_dtype: 'default' }),
      '2': node('CLIPLoader', {
        clip_name: isMoss ? 'qwen3.5_9b_int8_convrot.safetensors' : 'qwen_3_06b_base.safetensors',
        type: isMoss ? 'moss_image' : 'stable_diffusion',
        device: 'default'
      }),
      '3': node('VAELoader', {
        vae_name: isMoss ? 'flux2-vae.safetensors' : 'qwen_image_vae.safetensors'
      }),
      '4': node('CLIPTextEncode', { clip: ['2', 0], text: promptText }),
      '5': node('CLIPTextEncode', { clip: ['2', 0], text: negativeText }),
      '12': node('LoadImage', { image: uploadedImage })
    };

    let scaledInputRef = ['13', 0];
    if (resizeMode === 'fill' && (targetW !== sizePlan.drawWidth || targetH !== sizePlan.drawHeight)) {
      const fitRatio = Math.min(targetW / Math.max(1, options.origWidth || targetW), targetH / Math.max(1, options.origHeight || targetH));
      const innerW = alignSide(Math.round((options.origWidth || targetW) * fitRatio), 16, 64, targetW);
      const innerH = alignSide(Math.round((options.origHeight || targetH) * fitRatio), 16, 64, targetH);
      const padLeft = Math.floor((targetW - innerW) / 16) * 8;
      const padRight = Math.max(0, targetW - innerW - padLeft);
      const padTop = Math.floor((targetH - innerH) / 16) * 8;
      const padBottom = Math.max(0, targetH - innerH - padTop);
      graph['13'] = node('ImageScale', {
        image: ['12', 0],
        upscale_method: 'lanczos',
        width: innerW,
        height: innerH,
        crop: 'disabled'
      });
      if (padLeft || padRight || padTop || padBottom) {
        graph['13b'] = node('ImagePadForOutpaint', {
          image: ['13', 0],
          left: padLeft,
          top: padTop,
          right: padRight,
          bottom: padBottom,
          feathering: 24
        });
        scaledInputRef = ['13b', 0];
      }
    } else {
      graph['13'] = node('ImageScale', {
        image: ['12', 0],
        upscale_method: 'lanczos',
        width: sizePlan.drawWidth,
        height: sizePlan.drawHeight,
        crop: resizeCropMode(resizeMode)
      });
    }

    graph['14'] = node('VAEEncode', { pixels: scaledInputRef, vae: ['3', 0] });

    const attachMossPatches = (baseModelRef, baseId) => {
      if (!isMoss) return baseModelRef;
      const auraId = `${baseId}a`;
      const slgId = `${baseId}s`;
      graph[auraId] = node('ModelSamplingAuraFlow', { model: baseModelRef, shift: modelMeta.shift || 5 });
      graph[slgId] = node('SkipLayerGuidanceDiTSimple', {
        model: [auraId, 0],
        double_layers: '',
        single_layers: '22',
        start_percent: 0,
        end_percent: 1
      });
      return [slgId, 0];
    };

    let modelRef = attachMossPatches(['1', 0], '10');

    let latentInput = ['14', 0];
    if (purpose === 'inpaint') {
      graph['15'] = node('LoadImage', { image: uploadedMask });
      graph['16'] = node('ImageScale', {
        image: ['15', 0],
        upscale_method: 'nearest-exact',
        width: sizePlan.drawWidth,
        height: sizePlan.drawHeight,
        crop: resizeCropMode(resizeMode)
      });
      graph['17'] = node('ImageToMask', { image: ['16', 0], channel: 'red' });
      graph['18'] = node('SetLatentNoiseMask', { samples: ['14', 0], mask: ['17', 0] });
      latentInput = ['18', 0];
    }

    const refinerName = options.refinerEnabled && options.refinerModel ? String(options.refinerModel).trim() : '';
    let sampledLatentRef = ['7', 0];

    if (refinerName && refinerName !== modelMeta.modelName && steps >= 4) {
      const switchRatio = clamp(options.refinerSwitch, 0.2, 0.95, 0.8);
      const startStep = Math.max(0, Math.min(steps - 2, Math.round(steps * (1 - denoise))));
      const switchStep = Math.max(startStep + 1, Math.min(steps - 1, Math.round(startStep + (steps - startStep) * switchRatio)));

      graph['26'] = node('UNETLoader', { unet_name: refinerName, weight_dtype: 'default' });
      const refinerModelRef = attachMossPatches(['26', 0], '27');

      graph['7'] = node('KSamplerAdvanced', {
        model: modelRef,
        add_noise: 'enable',
        noise_seed: seed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler,
        positive: ['4', 0],
        negative: ['5', 0],
        latent_image: latentInput,
        start_at_step: startStep,
        end_at_step: switchStep,
        return_with_leftover_noise: 'enable'
      });
      graph['7b'] = node('KSamplerAdvanced', {
        model: refinerModelRef,
        add_noise: 'disable',
        noise_seed: seed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler,
        positive: ['4', 0],
        negative: ['5', 0],
        latent_image: ['7', 0],
        start_at_step: switchStep,
        end_at_step: steps,
        return_with_leftover_noise: 'disable'
      });
      sampledLatentRef = ['7b', 0];
    } else {
      graph['7'] = node('KSampler', {
        model: modelRef,
        positive: ['4', 0],
        negative: ['5', 0],
        latent_image: latentInput,
        seed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler,
        denoise
      });
    }

    graph['8'] = node('VAEDecode', { samples: sampledLatentRef, vae: ['3', 0] });
    let finalImageRef = ['8', 0];

    if (purpose === 'inpaint') {
      graph['19'] = node('ImageCompositeMasked', {
        destination: scaledInputRef,
        source: finalImageRef,
        mask: ['17', 0],
        x: 0,
        y: 0,
        resize_source: false
      });
      finalImageRef = ['19', 0];
    } else if (sizePlan.needsHiresPass || sizePlan.needsPostUpscale) {
      let upscaledRef = finalImageRef;
      if (upscalerName) {
        graph['20'] = node('UpscaleModelLoader', { model_name: upscalerName });
        graph['21'] = node('ImageUpscaleWithModel', { upscale_model: ['20', 0], image: finalImageRef });
        upscaledRef = ['21', 0];
      }
      graph['22'] = node('ImageScale', {
        image: upscaledRef,
        upscale_method: 'lanczos',
        width: sizePlan.finalWidth,
        height: sizePlan.finalHeight,
        crop: 'disabled'
      });
      finalImageRef = ['22', 0];

      if (sizePlan.needsHiresPass) {
        graph['23'] = node('VAEEncode', { pixels: finalImageRef, vae: ['3', 0] });
        graph['24'] = node('KSampler', {
          model: modelRef,
          positive: ['4', 0],
          negative: ['5', 0],
          latent_image: ['23', 0],
          seed,
          steps: hiresSteps,
          cfg,
          sampler_name: samplerName,
          scheduler,
          denoise: hiresDenoise
        });
        graph['25'] = node('VAEDecode', { samples: ['24', 0], vae: ['3', 0] });
        finalImageRef = ['25', 0];
      }
    }

    graph['9'] = node('SaveImage', { images: finalImageRef, filename_prefix: prefix });

    return {
      graph,
      seed,
      width: sizePlan.finalWidth,
      height: sizePlan.finalHeight,
      family,
      dialect,
      denoise,
      steps,
      cfg,
      sizePlan,
      usedPrompt: promptText
    };
  }

  function hasKorean(text = '') {
    return /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(String(text || ''));
  }

  function sanitizeComposedPrompt(raw = '') {
    let text = String(raw || '').trim();
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = /^```[a-zA-Z0-9_-]*\s*([\s\S]*?)\s*```$/.exec(text);
    if (fence) text = fence[1].trim();
    text = text.replace(/^(?:final\s+)?(?:positive\s+)?prompt\s*:\s*/i, '').trim();
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      text = text.slice(1, -1).trim();
    }
    return text.replace(/\r?\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function buildPromptComposeMessages({
    originalPrompt = '',
    changeRequest = '',
    purpose = 'refine',
    dialect = 'natural',
    modelName = ''
  } = {}) {
    const orig = String(originalPrompt || '').trim();
    const chg = String(changeRequest || '').trim();
    const isTag = dialect === 'tag';
    const isInpaint = purpose === 'inpaint';

    const lines = [
      'You help a beginner change an existing AI-generated picture with img2img.',
      "You get the picture's current prompt and what the user wants changed (often in Korean).",
      'Answer with one JSON object only, no other text and no markdown code fences.'
    ];

    if (isInpaint) {
      lines.push(
        'This is a partial edit: only the painted area is redrawn; the rest of the picture stays unchanged.',
        isTag
          ? 'Return {"add": ["tag1", ...], "gone": ["word1", ...], "repaint": true|false}.'
          : 'Return {"add": "short English caption...", "gone": ["word1", ...], "repaint": true|false}.',
        isTag
          ? 'add: lowercase English Danbooru tags for ONLY what should be visible inside the painted part after the change (at most 12, no quality/style tags).'
          : 'add: one or two short English sentences describing ONLY what should be visible inside the painted part after the change (never name the old removed look).',
        'gone: English words/tags of things from the original prompt that should NO LONGER appear in the painted area (empty array if nothing removed). Never mention a gone item inside add.',
        'repaint: true for big changes (different outfit/color/hair/background/object), false for light additions (glasses, hat, small expression).'
      );
    } else if (isTag) {
      lines.push(
        'Return {"add": ["tag1", ...], "remove": ["exact_tag_from_original", ...]}.',
        'add: concise lowercase English Danbooru tags for what should appear after the change (at most 24, no quality or score tags).',
        'remove: exact tags copied from the original prompt that directly contradict the change (e.g., sunny/clear sky when adding rain, red_dress when changed to blue_dress).'
      );
    } else {
      lines.push(
        'Return {"prompt": "full English natural-language prompt"}.',
        'Rewrite or integrate the requested change seamlessly in vivid English while keeping all unaffected details from the original prompt.'
      );
    }

    return [
      { role: 'system', content: lines.join('\n') },
      {
        role: 'user',
        content: JSON.stringify({
          model: String(modelName || ''),
          purpose,
          dialect,
          current_prompt: orig,
          requested_change: chg
        })
      }
    ];
  }

  function _extractJsonObject(raw = '') {
    let text = String(raw || '').trim();
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = /^```[a-zA-Z0-9_-]*\s*([\s\S]*?)\s*```$/.exec(text);
    if (fence) text = fence[1].trim();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const obj = JSON.parse(text.slice(start, end + 1));
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      } catch {}
    }
    return null;
  }

  function _stripGone(styleText = '', gone = []) {
    const words = (Array.isArray(gone) ? gone : [])
      .map(w => String(w || '').trim().toLowerCase())
      .filter(Boolean);
    if (!words.length || !styleText) return styleText;
    const patterns = words.map(w => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '[ _]')}\\b`, 'i'));
    const kept = splitTags(styleText).filter(part => !patterns.some(re => re.test(part)));
    return kept.join(', ');
  }

  function parsePromptComposeAnswer(raw = '', { originalPrompt = '', changeRequest = '', dialect = 'natural', purpose = 'refine' } = {}) {
    const obj = _extractJsonObject(raw);
    const orig = String(originalPrompt || '').trim();
    const isInpaint = purpose === 'inpaint';
    const isTag = dialect === 'tag';

    if (obj) {
      if (isInpaint) {
        const addVal = Array.isArray(obj.add) ? obj.add.map(s => String(s || '').trim()).filter(Boolean).join(', ') : String(obj.add || '').trim();
        const gone = Array.isArray(obj.gone) ? obj.gone.map(s => String(s || '').trim()).filter(Boolean) : [];
        const repaint = Boolean(obj.repaint);
        const keptStyle = _stripGone(styleOf(orig), gone);
        const prompt = isTag
          ? combinePrompts(addVal, keptStyle, 'tag')
          : joinNaturalText(addVal, keptStyle);
        if (prompt) return { prompt, add: addVal, remove: gone, repaint };
      } else if (isTag && (Array.isArray(obj.add) || typeof obj.add === 'string')) {
        const addVal = Array.isArray(obj.add) ? obj.add.map(s => String(s || '').trim()).filter(Boolean).join(', ') : String(obj.add || '').trim();
        const remove = Array.isArray(obj.remove) ? obj.remove.map(s => String(s || '').trim()).filter(Boolean) : [];
        const prompt = combinePrompts(addVal, orig, 'tag', remove);
        if (prompt) return { prompt, add: addVal, remove, repaint: false };
      } else if (typeof obj.prompt === 'string' && obj.prompt.trim()) {
        return { prompt: sanitizeComposedPrompt(obj.prompt), add: obj.prompt.trim(), remove: [], repaint: false };
      }
    }

    const clean = sanitizeComposedPrompt(raw);
    if (!clean) {
      throw new Error('영문 프롬프트를 생성하지 못했습니다. 내용을 조금 더 구체적으로 적어 주세요.');
    }
    if (isInpaint) {
      const keptStyle = styleOf(orig);
      const prompt = isTag ? combinePrompts(clean, keptStyle, 'tag') : joinNaturalText(clean, keptStyle);
      return { prompt, add: clean, remove: [], repaint: false, fallback: changeRequest };
    }
    return { prompt: clean, add: clean, remove: [], repaint: false };
  }

  const api = {
    PURPOSES,
    STYLE_CHIPS,
    RESIZE_MODES,
    detectModelFamily,
    describeModel,
    purposePreset,
    styleChipText,
    styleOf,
    computeSizePlan,
    splitTags,
    combinePrompts,
    hasKorean,
    hasPromptSyntax,
    sanitizeComposedPrompt,
    buildPromptComposeMessages,
    parsePromptComposeAnswer,
    buildImg2ImgGraph
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GemmaImg2ImgWorkflow = api;
})(typeof window !== 'undefined' ? window : globalThis);
