'use strict';
// Image style toggle (off / photo / cg / anime), ported in behaviour from TagCanvas Studio's
// krea_image_style: a fixed English style phrase is put in front of the *converted* positive
// prompt of natural-language models. It never goes into the LLM conversion request, so the
// per-model conversion pipelines (Anima tags, MOSS layout JSON, Ming JSON, RS splits) are left
// as they are. Tag models (Anima) and video do not take a style phrase, like in TagCanvas.

(function (root, factory) {
  const api = factory(typeof require === 'function' ? safeRequire('./moss-layout') : null);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GemmaImageStyle = api;
  function safeRequire(name) { try { return require(name); } catch { return null; } }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (MossLayoutModule) {
  const MODES = ['off', 'photo', 'cg', 'anime'];
  const LABELS = { off: '끄기', photo: '실사', cg: '반실사', anime: '2D' };
  const HINTS = {
    off: '화풍 문장을 붙이지 않습니다.',
    photo: '실사 사진 화풍 문장을 변환된 프롬프트 앞에 붙입니다.',
    cg: '반실사: 게임 시네마틱 CG풍 문장을 변환된 프롬프트 앞에 붙입니다.',
    anime: '2D 애니메이션 일러스트 화풍 문장을 변환된 프롬프트 앞에 붙입니다.'
  };
  // Same wording as TagCanvas STYLE_PHRASES / MOSS_PHOTO_PREFIX.
  const PHRASES = {
    off: '',
    photo: 'Photorealistic photography with natural textures and realistic materials',
    cg: 'High-end 3D game cinematic render with semi-realistic stylized forms, realistic material textures, and detailed three-dimensional shading',
    anime: '2D anime-style illustration with clean linework and cel shading'
  };
  const MOSS_PHOTO_PREFIX = 'A real-life photograph taken with a DSLR camera and a 50mm lens in natural daylight, realistic skin, hair and fabric textures, true-to-life colors, not an illustration, not anime, not a cartoon. ';

  // Which generation modes of each model take the style phrase. Edit/inpaint/i2i prompts are
  // instructions about an existing image, so a whole-image style sentence is not added there.
  const SUPPORTED = {
    real: ['text', 'random', 'reference'],
    moss: ['text'],
    qwen: ['text'],
    ming: ['text']
  };
  const UNSUPPORTED_REASON = {
    anima: 'Anima는 태그 모델이라 화풍 문장을 붙이지 않습니다. 화풍은 작가·스타일 태그로 정하세요.',
    video: '영상 프롬프트에는 화풍 문장을 붙이지 않습니다.'
  };

  function normalizeMode(mode) {
    const m = String(mode || '').trim().toLowerCase();
    return MODES.includes(m) ? m : 'off';
  }

  function stylePrefix(mode, kind) {
    const m = normalizeMode(mode);
    if (m === 'off') return '';
    if (kind === 'moss' && m === 'photo') return MOSS_PHOTO_PREFIX;
    return `${PHRASES[m]}, `;
  }

  function allPrefixes() {
    const out = new Set([MOSS_PHOTO_PREFIX]);
    for (const m of MODES) if (PHRASES[m]) out.add(`${PHRASES[m]}, `);
    return [...out];
  }

  // Remove any style phrase this module put in front earlier (exact match only, no guessing).
  function stripStylePrefix(text) {
    let out = String(text == null ? '' : text);
    let changed = true;
    while (changed) {
      changed = false;
      const lead = out.replace(/^\s+/, '');
      for (const p of allPrefixes()) {
        const bare = p.trim();
        if (lead.startsWith(p) || lead === bare || lead.startsWith(`${bare} `) || lead.startsWith(`${bare},`)) {
          out = lead.slice(lead.startsWith(p) ? p.length : bare.length).replace(/^[\s,]+/, '');
          changed = true;
          break;
        }
      }
    }
    return out;
  }

  // The renderer has no require(); there the same key test as moss-layout.js is enough.
  function looksLikeLayout(text) {
    if (MossLayoutModule) return Boolean(MossLayoutModule.detectLayout(text));
    return /\{\s*"(?:summary|items|layout|regions|objects|elements)"\s*:/.test(String(text || ''));
  }

  // support(kind, mode, prompt?, extra?) -> { ok, target, reason }
  // target: 'prefix' | 'moss-layout-meta' | 'ming-json-style' | 'rs-common'
  function support(kind, mode, prompt = '', extra = {}) {
    const k = String(kind || '');
    if (UNSUPPORTED_REASON[k]) return { ok: false, target: '', reason: UNSUPPORTED_REASON[k] };
    const modes = SUPPORTED[k];
    if (!modes) return { ok: false, target: '', reason: '이 화면에서는 화풍 토글을 쓰지 않습니다.' };
    const md = String(mode || 'text');
    if (!modes.includes(md)) return { ok: false, target: '', reason: '편집·i2i 프롬프트에는 화풍 문장을 붙이지 않습니다. 텍스트 생성에서만 적용됩니다.' };
    const text = String(prompt || '');
    if (k === 'moss' && extra.useRsSampler === true) return { ok: true, target: 'rs-common', reason: '' };
    if (k === 'moss' && looksLikeLayout(text)) return { ok: true, target: 'moss-layout-meta', reason: '' };
    if (k === 'ming' && (extra.mingFormat === 'json' || /^\s*(?:```(?:json)?\s*)?\{/.test(text))) return { ok: true, target: 'ming-json-style', reason: '' };
    return { ok: true, target: 'prefix', reason: '' };
  }

  function applyToLayoutMeta(prompt, mode) {
    const detected = MossLayoutModule && MossLayoutModule.detectLayout(prompt);
    if (!detected) return null;
    const phrase = PHRASES[normalizeMode(mode)];
    const obj = JSON.parse(JSON.stringify(detected.obj));
    const summary = obj.summary && typeof obj.summary === 'object' && !Array.isArray(obj.summary)
      ? obj.summary
      : { caption: typeof obj.summary === 'string' ? obj.summary : '' };
    const known = new Set(MODES.map(m => PHRASES[m]).filter(Boolean));
    const meta = (Array.isArray(summary.meta) ? summary.meta : (summary.meta ? [String(summary.meta)] : []))
      .map(String).filter(item => !known.has(item));
    if (phrase) meta.unshift(phrase);
    summary.meta = meta;
    obj.summary = summary;
    const json = JSON.stringify(obj);
    return detected.lead ? `${detected.lead} ${json}` : json;
  }

  function applyToMingJson(prompt, mode) {
    const raw = String(prompt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    let obj;
    try { obj = JSON.parse(raw); } catch { return null; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const phrase = PHRASES[normalizeMode(mode)];
    const canvas = obj.canvas_settings && typeof obj.canvas_settings === 'object' && !Array.isArray(obj.canvas_settings) ? obj.canvas_settings : {};
    const current = stripStylePrefix(String(canvas.image_style || '')).trim();
    canvas.image_style = phrase ? (current ? `${phrase}, ${current}` : phrase) : current;
    obj.canvas_settings = canvas;
    return JSON.stringify(obj);
  }

  // Apply to a plain converted prompt. Idempotent: an earlier style phrase is replaced.
  function applyToPrompt(prompt, mode, kind) {
    const body = stripStylePrefix(prompt);
    const prefix = stylePrefix(mode, kind);
    if (!prefix) return body;
    return `${prefix}${body}`;
  }

  // Apply to generation options right before the graph is built (main process).
  // Returns { options, applied } and never throws on malformed JSON (it then leaves the prompt).
  function applyToOptions(options = {}) {
    const mode = normalizeMode(options.imageStyle);
    const kind = String(options.kind || '');
    const info = support(kind, options.mode || 'text', options.prompt, { mingFormat: options.mingFormat, useRsSampler: options.useRsSampler });
    if (mode === 'off' || !info.ok) return { options, applied: null };
    const next = { ...options };
    let target = info.target;
    if (target === 'rs-common') {
      const base = String(next.rsCommonPrompt || '').trim() || 'single image, one scene, no collage, no panels, no border';
      next.rsCommonPrompt = applyToPrompt(base, mode, kind);
    } else if (target === 'moss-layout-meta') {
      const out = applyToLayoutMeta(next.prompt, mode);
      if (out == null) return { options, applied: null };
      next.prompt = out;
    } else if (target === 'ming-json-style') {
      const out = applyToMingJson(next.prompt, mode);
      if (out == null) return { options, applied: null };
      next.prompt = out;
    } else {
      next.prompt = applyToPrompt(next.prompt, mode, kind);
      target = 'prefix';
    }
    const applied = { mode, label: LABELS[mode], target, phrase: PHRASES[mode], prefix: stylePrefix(mode, kind) };
    next.imageStyleApplied = applied;
    return { options: next, applied };
  }

  // What the UI shows in the coloured strip before the input.
  function previewText(kind, mode, prompt = '', extra = {}) {
    const m = normalizeMode(mode);
    if (m === 'off') return { text: '', note: '' };
    const info = support(kind, extra.mode || 'text', prompt, extra);
    if (!info.ok) return { text: '', note: info.reason };
    if (info.target === 'moss-layout-meta') return { text: PHRASES[m], note: '배치 JSON의 화풍 태그(meta) 맨 앞에 넣습니다.' };
    if (info.target === 'ming-json-style') return { text: PHRASES[m], note: 'JSON의 canvas_settings.image_style 앞에 넣습니다.' };
    if (info.target === 'rs-common') return { text: stylePrefix(m, kind).replace(/[\s,]+$/, ''), note: '다인 샘플러의 공통 장면 프롬프트 앞에 붙습니다.' };
    return { text: stylePrefix(m, kind).replace(/[\s,]+$/, ''), note: '변환된 프롬프트 앞에 붙습니다. AI 변환에는 보내지 않습니다.' };
  }

  return {
    MODES, LABELS, HINTS, PHRASES, MOSS_PHOTO_PREFIX, SUPPORTED,
    normalizeMode, stylePrefix, stripStylePrefix, support,
    applyToPrompt, applyToOptions, applyToLayoutMeta, applyToMingJson, previewText
  };
});
