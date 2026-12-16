'use strict';

// G1 request snapshot, model-output contract, conversion cache, and submit gate.
// Plain data in, plain data out. This file does not call ComfyUI or the local LLM.
(function (root) {
  const SCHEMA_VERSION = 1;
  const CACHE_POLICY_VERSION = 1;
  const DEFAULT_CACHE_CAPACITY = 64;
  const DEFAULT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  // Recognized emphasis only: (text:1.2). Numbers inside quotes are literal text.
  const WEIGHT_TOKEN = /^\(([^()\n]+):(-?\d+(?:\.\d+)?)\)$/;

  function digest(text) {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
  }

  function weightSpans(text) {
    const source = String(text == null ? '' : text);
    const found = [];
    let quoteChar = '';
    let escape = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quoteChar) {
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === quoteChar) quoteChar = '';
        continue;
      }
      if (ch === '"' || ch === '“') {
        quoteChar = ch === '“' ? '”' : '"';
        continue;
      }
      if (ch === '\'' && !(i > 0 && /[A-Za-z0-9]/.test(source[i - 1]))) {
        const close = source.indexOf('\'', i + 1);
        if (close > i) { quoteChar = '\''; continue; }
      }
      if (ch !== '(') continue;
      const match = /^\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*):(-?\d+(?:\.\d+)?)\)/.exec(source.slice(i));
      if (!match) continue;
      found.push({ inner: match[1], num: match[2], full: match[0], index: i });
      i += match[0].length - 1;
    }
    return found;
  }

  function weightNormalize(text) {
    const source = String(text == null ? '' : text);
    const spans = weightSpans(source);
    if (!spans.length) return source;
    let out = '';
    let cursor = 0;
    for (const span of spans) {
      out += source.slice(cursor, span.index) + '(' + span.inner + ':W)';
      cursor = span.index + span.full.length;
    }
    return out + source.slice(cursor);
  }

  function isWeightOnlyChange(before, after) {
    const left = String(before == null ? '' : before);
    const right = String(after == null ? '' : after);
    if (left === right) return false;
    return weightNormalize(left) === weightNormalize(right);
  }

  function extractWeights(text) {
    return weightSpans(text).map(span => ({ inner: span.inner, num: span.num, full: span.full }));
  }

  // Reapply recognized weights from the edited text onto a cached conversion.
  // Spans that are not the same inner text are left untouched. Quoted numbers stay.
  function reapplyWeights(cachedText, editedText) {
    const source = String(cachedText == null ? '' : cachedText);
    const edited = extractWeights(editedText);
    const used = new Set();
    const spans = weightSpans(source);
    if (!spans.length) return source;
    let out = '';
    let cursor = 0;
    for (const span of spans) {
      const at = edited.findIndex((item, index) => !used.has(index) && item.inner === span.inner);
      out += source.slice(cursor, span.index);
      if (at < 0) out += span.full;
      else {
        used.add(at);
        out += '(' + span.inner + ':' + edited[at].num + ')';
      }
      cursor = span.index + span.full.length;
    }
    return out + source.slice(cursor);
  }

  function scanBalanced(text, start, open, close) {
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
    }
    return -1;
  }

  function collectValues(text) {
    const values = [];
    let unclosed = false;
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"') {
        let j = i + 1;
        let escape = false;
        for (; j < text.length; j += 1) {
          const c = text[j];
          if (escape) escape = false;
          else if (c === '\\') escape = true;
          else if (c === '"') { j += 1; break; }
        }
        i = j;
        continue;
      }
      if (ch === '{') {
        const end = scanBalanced(text, i, '{', '}');
        if (end < 0) {
          unclosed = true;
          break;
        }
        const slice = text.slice(i, end);
        try {
          const value = JSON.parse(slice);
          if (value && typeof value === 'object' && !Array.isArray(value)) values.push(value);
          else values.push({ __nonObject: true, value });
        } catch {
          unclosed = true;
          break;
        }
        i = end;
        continue;
      }
      if (ch === '[') {
        const end = scanBalanced(text, i, '[', ']');
        if (end < 0) {
          unclosed = true;
          break;
        }
        values.push({ __rootArray: true });
        i = end;
        continue;
      }
      i += 1;
    }
    return { values, unclosed };
  }

  function fenceSegments(raw) {
    const lines = String(raw == null ? '' : raw).split(/\r?\n/);
    const marks = [];
    lines.forEach((line, index) => {
      if (/^```(?:json)?\s*$/i.test(line.trim())) marks.push(index);
    });
    if (marks.length === 1) {
      for (let i = lines.length - 1; i > marks[0]; i -= 1) {
        const trimmed = lines[i].trim();
        if (!trimmed) continue;
        const tailMatch = /^(.*?)```+\s*$/.exec(lines[i]);
        if (tailMatch && tailMatch[1].trim()) {
          lines.splice(i, 1, tailMatch[1], '```');
          marks.push(i + 1);
        }
        break;
      }
    }
    return { lines, marks };
  }

  function stripThinkOutsideStrings(raw) {
    const text = String(raw == null ? '' : raw);
    let out = '';
    let inString = false;
    let escape = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        out += ch;
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }
      if (text.slice(i, i + 6).toLowerCase() === '<think') {
        const close = text.toLowerCase().indexOf('</think>', i + 6);
        if (close >= 0) {
          i = close + 7;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  function parseModelEnvelope(raw) {
    const original = String(raw == null ? '' : raw);
    const text = stripThinkOutsideStrings(original);
    const { lines, marks } = fenceSegments(text);
    if (marks.length === 1) {
      const inside = lines.slice(marks[0] + 1).join('\n');
      if (!inside.trim()) return { ok: false, code: 'empty-fence', raw: original };
      return { ok: false, code: 'truncated', raw: original };
    }
    if (marks.length > 2) {
      return { ok: false, code: 'ambiguous', raw: original };
    }
    let body = text;
    let source = 'json';
    if (marks.length === 2) {
      source = 'fence';
      const inside = lines.slice(marks[0] + 1, marks[1]).join('\n');
      const outside = lines.slice(0, marks[0]).concat(lines.slice(marks[1] + 1)).join('\n');
      if (!inside.trim()) return { ok: false, code: 'empty-fence', raw: original };
      const outsideValues = collectValues(outside);
      if (outsideValues.values.length || outsideValues.unclosed) {
        return { ok: false, code: 'ambiguous', raw: original };
      }
      body = inside;
    }
    const scanned = collectValues(body);
    const objects = scanned.values.filter(item => item && !item.__rootArray && !item.__nonObject);
    const nonObjects = scanned.values.filter(item => item && (item.__rootArray || item.__nonObject));
    if (nonObjects.length && !objects.length) return { ok: false, code: 'not-object', raw: original };
    if (scanned.unclosed && objects.length === 0) return { ok: false, code: 'truncated', raw: original };
    if (scanned.unclosed && objects.length > 0) return { ok: false, code: 'ambiguous', raw: original };
    if (objects.length > 1 || nonObjects.length) return { ok: false, code: 'ambiguous', raw: original };
    if (objects.length === 1) return { ok: true, code: 'ok', source, value: objects[0], raw: original };
    if (source === 'fence') {
      if (/{/.test(body)) return { ok: false, code: 'truncated', raw: original };
      return { ok: false, code: 'empty-fence', raw: original };
    }
    if (/{/.test(body)) return { ok: false, code: 'truncated', raw: original };
    return { ok: false, code: 'not-json', raw: original };
  }

  function blankString(value) {
    return String(value).trim() === '';
  }

  function requireString(value, field) {
    if (value == null) return { ok: false, code: 'missing-field', field };
    if (typeof value !== 'string') return { ok: false, code: 'not-string', field };
    if (blankString(value)) return { ok: false, code: 'empty-prompt', field };
    return null;
  }

  function optionalString(value, field, allowEmpty) {
    if (value == null) return null;
    if (typeof value !== 'string') return { ok: false, code: 'not-string', field };
    if (!allowEmpty && blankString(value)) return { ok: false, code: 'empty-prompt', field };
    return null;
  }

  function validatePeopleStrings(people) {
    if (!Array.isArray(people)) return { ok: false, code: 'bad-people', field: 'people' };
    if (people.length < 2 || people.length > 6) return { ok: false, code: 'bad-people', field: 'people' };
    for (const item of people) {
      if (typeof item !== 'string' || blankString(item)) return { ok: false, code: 'bad-people', field: 'people' };
    }
    return null;
  }

  function validatePeopleObjects(people) {
    if (!Array.isArray(people)) return { ok: false, code: 'bad-people', field: 'people' };
    if (people.length < 2 || people.length > 6) return { ok: false, code: 'bad-people', field: 'people' };
    const seen = new Set();
    for (const item of people) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, code: 'bad-people', field: 'people' };
      }
      if (typeof item.subjectId !== 'string' || blankString(item.subjectId)) {
        return { ok: false, code: 'missing-subject-id', field: 'subjectId' };
      }
      if (seen.has(item.subjectId)) return { ok: false, code: 'duplicate-subject-id', field: 'subjectId' };
      seen.add(item.subjectId);
      if (typeof item.prompt !== 'string' || blankString(item.prompt)) {
        return { ok: false, code: 'bad-people', field: 'prompt' };
      }
    }
    return null;
  }

  function validateModelPayload(route, value) {
    const name = String(route && typeof route === 'object' ? (route.name || '') : (route || ''));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, contractValidated: false, route: name, code: 'not-object', payload: null };
    }
    const fail = (problem) => ({
      ok: false,
      contractValidated: false,
      route: name,
      code: problem.code,
      field: problem.field,
      payload: null
    });
    const pass = (payload) => ({
      ok: true,
      contractValidated: true,
      route: name,
      code: 'ok',
      payload
    });
    if (name === 'anima') {
      const prompt = requireString(value.prompt, 'prompt');
      if (prompt) return fail(prompt);
      const negative = optionalString(value.negativePrompt, 'negativePrompt', true);
      if (negative) return fail(negative);
      return pass({
        prompt: value.prompt,
        ...(value.negativePrompt == null ? {} : { negativePrompt: value.negativePrompt })
      });
    }
    if (name === 'moss') {
      // A layout may arrive as an object inside "prompt"; keep it as a JSON string.
      // A bare root-level layout without "prompt" stays a contract failure.
      const layoutObject = value && value.prompt && typeof value.prompt === 'object' && !Array.isArray(value.prompt)
        && Array.isArray(value.prompt.items) && value.prompt.items.length > 0 ? value.prompt : null;
      if (layoutObject) return pass({ prompt: JSON.stringify(layoutObject) });
    }
    if (name === 'real' || name === 'qwen' || name === 'moss' || name === 'rs-scene') {
      const prompt = requireString(value.prompt, 'prompt');
      if (prompt) return fail(prompt);
      // MOSS Layout stays inside the prompt string. A string that contains layout JSON is valid.
      return pass({ prompt: value.prompt });
    }
    if (name === 'ming') {
      if (value && typeof value.canvas_settings === 'object' && Array.isArray(value.layers)) {
        return pass({ prompt: JSON.stringify(value) });
      }
      if (value && value.prompt && typeof value.prompt === 'object' && !Array.isArray(value.prompt) && typeof value.prompt.canvas_settings === 'object' && Array.isArray(value.prompt.layers)) {
        return pass({ prompt: JSON.stringify(value.prompt) });
      }
      const prompt = requireString(value.prompt, 'prompt');
      if (prompt) return fail(prompt);
      return pass({ prompt: value.prompt });
    }
    if (name === 'video') {
      const prompt = requireString(value.prompt, 'prompt');
      if (prompt) return fail(prompt);
      const audio = optionalString(value.audioPrompt, 'audioPrompt', true);
      if (audio) return fail(audio);
      return pass({
        prompt: value.prompt,
        ...(value.audioPrompt == null ? {} : { audioPrompt: value.audioPrompt })
      });
    }
    if (name === 'rs-layout') {
      const people = validatePeopleStrings(value.people);
      if (people) return fail(people);
      const scene = optionalString(value.scene, 'scene', true);
      if (scene) return fail(scene);
      const negative = optionalString(value.negativePrompt, 'negativePrompt', true);
      if (negative) return fail(negative);
      return pass({
        people: value.people.slice(),
        scene: value.scene == null ? '' : value.scene,
        ...(value.negativePrompt == null ? {} : { negativePrompt: value.negativePrompt })
      });
    }
    if (name === 'rs-layout-v2') {
      const people = validatePeopleObjects(value.people);
      if (people) return fail(people);
      const scene = optionalString(value.scene, 'scene', true);
      if (scene) return fail(scene);
      return pass({
        people: value.people.map(item => ({ subjectId: item.subjectId, prompt: item.prompt })),
        scene: value.scene == null ? '' : value.scene
      });
    }
    return fail({ code: 'unknown-route', field: 'route' });
  }

  function interpretWriterContent(content, meta) {
    const finish = String(meta && meta.finishReason || '');
    if (finish === 'length') {
      return { ok: false, contractValidated: false, code: 'length', via: 'invalid', payload: null, envelope: null };
    }
    const envelope = parseModelEnvelope(content);
    if (!envelope.ok) {
      return { ok: false, contractValidated: false, code: envelope.code, via: 'text', payload: null, envelope };
    }
    const validated = validateModelPayload(meta && meta.route, envelope.value);
    if (!validated.ok) {
      return { ok: false, contractValidated: false, code: validated.code, field: validated.field, via: 'invalid', payload: null, envelope };
    }
    const routeName = String(meta && meta.route && typeof meta.route === 'object' ? (meta.route.name || '') : (meta && meta.route || ''));
    if (routeName === 'ming' && (meta.structuredJson === true || String(validated.payload.prompt || '').trim().startsWith('{'))) {
      const repaired = repairMingSchema(validated.payload.prompt, {
        aspectRatio: meta.aspectRatio || '',
        sourceText: meta.sourceText || '',
        requireSourceQuotes: meta.requireSourceQuotes === true
      });
      if (!repaired.ok) {
        return { ok: false, contractValidated: false, code: 'ming-invalid-json', errors: repaired.errors, via: 'invalid', payload: null, envelope };
      }
      validated.payload.prompt = repaired.jsonText;
    }
    return {
      ok: true,
      contractValidated: true,
      code: 'ok',
      via: 'llm',
      payload: validated.payload,
      envelope
    };
  }

  function extractMingQuotedLiterals(text) {
    const raw = String(text || '');
    const out = [];
    const re = /"([^"\r\n]{1,160})"|“([^”\r\n]{1,160})”/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
      const lit = (m[1] != null ? m[1] : m[2] || '').trim();
      if (lit && !out.includes(lit)) out.push(lit);
    }
    return out;
  }

  function parseMingCoordinates(coordInput) {
    if (coordInput && typeof coordInput === 'object' && !Array.isArray(coordInput)) {
      const cx = Number(coordInput.cx);
      const cy = Number(coordInput.cy);
      const w = Number(coordInput.w);
      const h = Number(coordInput.h);
      if ([cx, cy, w, h].every(Number.isFinite)) {
        if (cx < 0 || cx > 1 || cy < 0 || cy > 1 || w <= 0 || w > 1 || h <= 0 || h > 1) {
          return { ok: false, error: `normalized coordinates out of [0,1] bounds: (${cx}, ${cy}, ${w}, ${h})` };
        }
        return {
          ok: true,
          cx,
          cy,
          w,
          h,
          formatted: `cx: ${cx.toFixed(3)}, cy: ${cy.toFixed(3)}, w: ${w.toFixed(3)}, h: ${h.toFixed(3)}`,
          convertedFromObject: true
        };
      }
      return { ok: false, error: 'coordinates object missing numeric cx/cy/w/h' };
    }
    const raw = String(coordInput == null ? '' : coordInput).trim().replace(/^\(\s*|\s*\)$/g, '');
    const m = /^cx\s*[:=]\s*([+-]?\d+(?:\.\d+)?)\s*,\s*cy\s*[:=]\s*([+-]?\d+(?:\.\d+)?)\s*,\s*w\s*[:=]\s*([+-]?\d+(?:\.\d+)?)\s*,\s*h\s*[:=]\s*([+-]?\d+(?:\.\d+)?)$/i.exec(raw);
    if (!m) {
      return { ok: false, error: `coordinates must match "cx: 0.500, cy: 0.500, w: 1.000, h: 1.000", got "${raw.slice(0, 60)}"` };
    }
    const cx = Number(m[1]);
    const cy = Number(m[2]);
    const w = Number(m[3]);
    const h = Number(m[4]);
    if (![cx, cy, w, h].every(Number.isFinite) || cx < 0 || cx > 1 || cy < 0 || cy > 1 || w <= 0 || w > 1 || h <= 0 || h > 1) {
      return { ok: false, error: `normalized coordinates out of [0,1] bounds: "${raw}"` };
    }
    if (cx - w / 2 < -0.15 || cx + w / 2 > 1.15 || cy - h / 2 < -0.15 || cy + h / 2 > 1.15) {
      return { ok: false, error: `layer bbox exceeds canvas [0,1] bounds: "${raw}"` };
    }
    return {
      ok: true,
      cx,
      cy,
      w,
      h,
      formatted: `cx: ${cx.toFixed(3)}, cy: ${cy.toFixed(3)}, w: ${w.toFixed(3)}, h: ${h.toFixed(3)}`,
      convertedFromObject: false
    };
  }

  function validateMingSchema(input, options = {}) {
    const errors = [];
    let obj = null;
    if (input && typeof input === 'object' && !Array.isArray(input)) {
      obj = input;
    } else {
      const raw = String(input == null ? '' : input).trim();
      const unwrapped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      if (!unwrapped.startsWith('{') || !unwrapped.endsWith('}')) {
        return { ok: false, errors: ['Ming 구조화 프롬프트는 유효한 JSON 객체여야 합니다.'], parsed: null };
      }
      try {
        obj = JSON.parse(unwrapped);
      } catch (err) {
        return { ok: false, errors: [`JSON 파싱 실패: ${err.message}`], parsed: null };
      }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, errors: ['최상위 JSON 객체가 유효하지 않습니다.'], parsed: null };
    }
    const allowedTop = ['canvas_settings', 'layers'];
    for (const k of allowedTop) {
      if (!(k in obj)) errors.push(`필수 최상위 키 누락: ${k}`);
    }
    for (const k of Object.keys(obj)) {
      if (!allowedTop.includes(k)) errors.push(`허용되지 않은 최상위 키: ${k}`);
    }
    const cs = obj.canvas_settings;
    if (!cs || typeof cs !== 'object' || Array.isArray(cs)) {
      errors.push('canvas_settings는 객체여야 합니다.');
    } else {
      for (const reqKey of ['aspect_ratio', 'ambient_lighting', 'image_style']) {
        if (typeof cs[reqKey] !== 'string' || !cs[reqKey].trim()) {
          errors.push(`canvas_settings.${reqKey}는 비어 있지 않은 문자열이어야 합니다.`);
        }
      }
    }
    if (!Array.isArray(obj.layers) || obj.layers.length === 0) {
      errors.push('layers는 1개 이상의 레이어를 담은 배열이어야 합니다.');
    } else {
      const hexRe = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
      obj.layers.forEach((layer, idx) => {
        if (!layer || typeof layer !== 'object' || Array.isArray(layer)) {
          errors.push(`layers[${idx}]는 객체여야 합니다.`);
          return;
        }
        if (typeof layer.description !== 'string' || !layer.description.trim()) {
          errors.push(`layers[${idx}].description이 비어 있습니다.`);
        }
        if (typeof layer.hierarchy_and_relation !== 'string' || !layer.hierarchy_and_relation.trim()) {
          errors.push(`layers[${idx}].hierarchy_and_relation이 비어 있습니다.`);
        }
        if (typeof layer.coordinates !== 'string') {
          errors.push(`layers[${idx}].coordinates는 문자열이어야 합니다.`);
        } else {
          const coord = parseMingCoordinates(layer.coordinates);
          if (!coord.ok) errors.push(`layers[${idx}].coordinates 오류: ${coord.error}`);
        }
        if (!Array.isArray(layer.color_specs) || layer.color_specs.some(c => typeof c !== 'string' || !hexRe.test(c.trim()))) {
          errors.push(`layers[${idx}].color_specs는 유효한 #HEX 색상 문자열 배열이어야 합니다.`);
        }
      });
    }
    if (errors.length === 0 && options.sourceText) {
      const quoted = extractMingQuotedLiterals(options.sourceText);
      const descText = obj.layers.map(l => String(l.description || '')).join('\n');
      const relText = obj.layers.map(l => String(l.hierarchy_and_relation || '')).join('\n');
      for (const literal of quoted) {
        if (!descText.includes(literal)) errors.push(`사용자 인용 문구 누락: "${literal}"`);
        const quotedHit = relText.includes(`"${literal}"`) || relText.includes(`“${literal}”`);
        const isAsciiShort = /^[\x20-\x7E]{1,3}$/.test(literal);
        const exactHit = !isAsciiShort
          ? relText.includes(literal)
          : new RegExp(`(?:^|[^A-Za-z0-9_])${literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^A-Za-z0-9_])`).test(relText);
        if (quotedHit || exactHit) errors.push(`hierarchy_and_relation에 인용 문구 포함 금지: "${literal}"`);
      }
    }
    return { ok: errors.length === 0, errors, parsed: obj };
  }

  function repairMingSchema(input, options = {}) {
    let raw = String(input == null ? '' : input).trim();
    const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
    if (fenceMatch) raw = fenceMatch[1].trim();
    const candidates = [raw];
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) candidates.push(raw.slice(firstBrace, lastBrace + 1));
    let obj = null;
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          obj = parsed;
          break;
        }
      } catch {}
    }
    if (!obj) {
      return { ok: false, errors: ['Ming JSON 파싱 실패: 복구 가능한 JSON 객체가 아닙니다.'], parsed: null, jsonText: '' };
    }
    if (!obj.canvas_settings || typeof obj.canvas_settings !== 'object' || Array.isArray(obj.canvas_settings)) {
      return { ok: false, errors: ['canvas_settings 누락으로 복구할 수 없습니다.'], parsed: null, jsonText: '' };
    }
    const aspectFallback = String(options.aspectRatio || '1:1, 1024 × 1024 px');
    const cs = {
      aspect_ratio: String(obj.canvas_settings.aspect_ratio || aspectFallback).trim() || aspectFallback,
      ambient_lighting: String(obj.canvas_settings.ambient_lighting || '').trim() || 'Balanced studio illumination',
      image_style: String(obj.canvas_settings.image_style || '').trim()
    };
    if (!Array.isArray(obj.layers) || obj.layers.length === 0) {
      return { ok: false, errors: ['layers 배열이 비어 있어 복구할 수 없습니다.'], parsed: null, jsonText: '' };
    }
    const hexRe = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
    const sourceQuotes = options.requireSourceQuotes && options.sourceText ? extractMingQuotedLiterals(options.sourceText) : [];
    const layers = obj.layers.map(l => {
      if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
      const coord = parseMingCoordinates(l.coordinates);
      const coordsOut = coord.ok
        ? coord.formatted
        : (typeof l.coordinates === 'string' ? l.coordinates.trim() : '');
      const colorSpecs = Array.isArray(l.color_specs)
        ? l.color_specs.map(c => String(c || '').trim()).filter(c => hexRe.test(c))
        : (typeof l.color_specs === 'string' ? l.color_specs.split(',').map(c => c.trim()).filter(c => hexRe.test(c)) : []);
      let rel = String(l.hierarchy_and_relation || '').trim();
      const desc = String(l.description || '').trim();
      for (const literal of sourceQuotes) {
        if (!literal) continue;
        rel = rel.split(`"${literal}"`).join('this layer element').split(`“${literal}”`).join('this layer element');
        const isAsciiShort = /^[\x20-\x7E]{1,3}$/.test(literal);
        if (!isAsciiShort) {
          rel = rel.split(literal).join('this layer element');
        } else {
          const esc = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          rel = rel.replace(new RegExp(`(^|[^A-Za-z0-9_])${esc}($|[^A-Za-z0-9_])`, 'g'), '$1this layer element$2');
        }
      }
      return {
        description: desc,
        coordinates: coordsOut,
        hierarchy_and_relation: rel,
        color_specs: colorSpecs
      };
    }).filter(Boolean);
    const normalized = { canvas_settings: cs, layers };
    const validated = validateMingSchema(normalized, { sourceText: options.requireSourceQuotes ? options.sourceText : '' });
    return {
      ok: validated.ok,
      errors: validated.errors,
      parsed: normalized,
      jsonText: validated.ok ? JSON.stringify(normalized, null, 2) : ''
    };
  }

  function clamp01(num, fallback = 0) {
    const v = Number(num);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(0, Math.min(1, v));
  }

  function parseMingRegionsText(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    const chunks = raw.split(/\s*[|\n;]+\s*/).map(s => s.trim()).filter(Boolean);
    const out = [];
    for (let idx = 0; idx < chunks.length; idx += 1) {
      const chunk = chunks[idx];
      const cxMatch = /^([^\(\[\]]*?)\s*\(\s*cx\s*[:=]\s*([0-9.]+)\s*,\s*cy\s*[:=]\s*([0-9.]+)\s*,\s*w\s*[:=]\s*([0-9.]+)\s*,\s*h\s*[:=]\s*([0-9.]+)\s*\)$/i.exec(chunk);
      if (cxMatch) {
        const w = Math.max(0.01, clamp01(cxMatch[4], 0.2));
        const h = Math.max(0.01, clamp01(cxMatch[5], 0.2));
        const cx = clamp01(cxMatch[2], 0.5);
        const cy = clamp01(cxMatch[3], 0.5);
        const x1 = clamp01(cx - w / 2, 0);
        const y1 = clamp01(cy - h / 2, 0);
        const x2 = clamp01(cx + w / 2, 1);
        const y2 = clamp01(cy + h / 2, 1);
        out.push({
          id: `r${idx + 1}`,
          label: cxMatch[1].trim() || `영역 ${idx + 1}`,
          cx: Number(cx.toFixed(3)),
          cy: Number(cy.toFixed(3)),
          w: Number(w.toFixed(3)),
          h: Number(h.toFixed(3)),
          x1: Number(x1.toFixed(3)),
          y1: Number(y1.toFixed(3)),
          x2: Number(x2.toFixed(3)),
          y2: Number(y2.toFixed(3)),
          bbox1000: [Math.round(x1 * 999), Math.round(y1 * 999), Math.round(x2 * 999), Math.round(y2 * 999)]
        });
        continue;
      }
      const boxMatch = /^(.*?)\[\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\]\s*$/.exec(chunk);
      if (boxMatch) {
        let rx1 = Number(boxMatch[2]);
        let ry1 = Number(boxMatch[3]);
        let rx2 = Number(boxMatch[4]);
        let ry2 = Number(boxMatch[5]);
        if (Math.max(rx1, ry1, rx2, ry2) > 1.5) {
          rx1 /= 1000;
          ry1 /= 1000;
          rx2 /= 1000;
          ry2 /= 1000;
        }
        const x1 = clamp01(Math.min(rx1, rx2), 0);
        const y1 = clamp01(Math.min(ry1, ry2), 0);
        const x2 = clamp01(Math.max(rx1, rx2), 1);
        const y2 = clamp01(Math.max(ry1, ry2), 1);
        const w = Math.max(0.01, Number((x2 - x1).toFixed(3)));
        const h = Math.max(0.01, Number((y2 - y1).toFixed(3)));
        const cx = Number(((x1 + x2) / 2).toFixed(3));
        const cy = Number(((y1 + y2) / 2).toFixed(3));
        out.push({
          id: `r${idx + 1}`,
          label: boxMatch[1].trim() || `영역 ${idx + 1}`,
          cx,
          cy,
          w,
          h,
          x1: Number(x1.toFixed(3)),
          y1: Number(y1.toFixed(3)),
          x2: Number(x2.toFixed(3)),
          y2: Number(y2.toFixed(3)),
          bbox1000: [Math.round(x1 * 999), Math.round(y1 * 999), Math.round(x2 * 999), Math.round(y2 * 999)]
        });
      }
    }
    return out;
  }

  function serializeMingRegions(regions = [], format = 'cxcywh') {
    const list = Array.isArray(regions) ? regions : [];
    return list.map((item, idx) => {
      const label = String(item?.label || `영역 ${idx + 1}`).replace(/[|;\n\r()\[\]]/g, ' ').trim() || `영역 ${idx + 1}`;
      const x1 = clamp01(item?.x1 != null ? item.x1 : (Number(item?.cx ?? 0.5) - Number(item?.w ?? 0.2) / 2), 0);
      const y1 = clamp01(item?.y1 != null ? item.y1 : (Number(item?.cy ?? 0.5) - Number(item?.h ?? 0.2) / 2), 0);
      const x2 = clamp01(item?.x2 != null ? item.x2 : (Number(item?.cx ?? 0.5) + Number(item?.w ?? 0.2) / 2), 1);
      const y2 = clamp01(item?.y2 != null ? item.y2 : (Number(item?.cy ?? 0.5) + Number(item?.h ?? 0.2) / 2), 1);
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const right = Math.max(x1, x2);
      const bottom = Math.max(y1, y2);
      if (format === 'xyxy1000') {
        return `${label} [${Math.round(left * 999)},${Math.round(top * 999)},${Math.round(right * 999)},${Math.round(bottom * 999)}]`;
      }
      const w = Math.max(0.01, right - left);
      const h = Math.max(0.01, bottom - top);
      const cx = (left + right) / 2;
      const cy = (top + bottom) / 2;
      return `${label}(cx:${cx.toFixed(3)},cy:${cy.toFixed(3)},w:${w.toFixed(3)},h:${h.toFixed(3)})`;
    }).join(' | ');
  }

  function resolvePinPolicyVersion(savedForm) {
    if (savedForm == null) return 2;
    if (savedForm.pinPolicyVersion == null) return 1;
    return Number(savedForm.pinPolicyVersion) === 2 ? 2 : 1;
  }

  // Ordinary save of a version-less form must not invent pinPolicyVersion 2.
  function pinPolicyForSave(previousSaved, explicitFindOthers) {
    if (explicitFindOthers === true) return 2;
    if (explicitFindOthers === false) return null;
    if (previousSaved && Number(previousSaved.pinPolicyVersion) === 2) return 2;
    return null;
  }

  function captureCreatorRequest(form, revision) {
    const source = form || {};
    const seedRaw = source.seedInput != null ? source.seedInput : source.seed;
    const blank = seedRaw === '' || seedRaw == null;
    const random = source.randomSeed === true || blank;
    let seedMode = 'fixed';
    if (random) seedMode = 'random';
    if (!blank && Number(seedRaw) === 0 && source.randomSeed !== true) seedMode = 'fixed';
    return {
      requestId: String(source.requestId || ''),
      formRevision: Number(revision) || 0,
      sourceText: String(source.sourceText != null ? source.sourceText : (source.prompt || '')),
      renderedBaseline: source.renderedBaseline || null,
      target: String(source.target || source.kind || 'real'),
      path: String(source.path || 'single'),
      modelProfile: String(source.modelProfile || source.animaProfile || ''),
      writerIdentity: String(source.writerIdentity || ''),
      contextDigest: String(source.contextDigest || (source.context ? digest(source.context) : '')),
      schemaVersion: SCHEMA_VERSION,
      safety: String(source.safety || 'sfw'),
      fidelity: String(source.fidelity || 'balanced'),
      appearance: source.appearance === true,
      fcdb: source.fcdb === true,
      pins: Array.isArray(source.pins) ? source.pins.slice() : [],
      people: Array.isArray(source.people) ? source.people.slice() : [],
      pinPolicyVersion: resolvePinPolicyVersion(source.pinPolicyVersion == null && source.savedFormMissing ? null : source),
      useConvertedNegative: source.useConvertedNegative === true,
      negativePrompt: String(source.negativePrompt == null ? '' : source.negativePrompt),
      seedInput: blank ? '' : seedRaw,
      seedMode,
      sampler: source.sampler == null ? '' : source.sampler,
      scheduler: source.scheduler == null ? '' : source.scheduler,
      steps: source.steps,
      cfg: source.cfg,
      recommendSampler: source.recommendSampler === true,
      dataRevision: String(source.dataRevision || ''),
      artists: Array.isArray(source.artists) ? source.artists.slice() : [],
      styles: Array.isArray(source.styles) ? source.styles.slice() : [],
      tags: Array.isArray(source.tags) ? source.tags.slice() : [],
      randomTag: source.randomTag === true,
      videoReference: source.videoReference === true,
      nudeFilter: source.nudeFilter === true
    };
  }

  function requiresConversion(request) {
    if (!request) return false;
    if (request.randomTag === true || request.videoReference === true || request.nudeFilter === true) return false;
    if (request.translateEnabled === false) return false;
    return true;
  }

  function snapRefV3PromptConfig(input = {}) {
    const target = input.target || input.kind;
    const mode = input.snapRefMode;
    if (target !== 'anima' || input.snapRefRolePolicy !== 'v3' || !['cs', 'char', 'style', 'mix'].includes(mode)) return null;
    const roles = String(input.snapRefRoles || '').split(',').map(role => role.trim()).filter(role => ['cs', 'char', 'style'].includes(role));
    const characterCount = roles.filter(role => role === 'char' || role === 'cs').length;
    const snapRefTwoCharacters = input.snapRefTwoCharacters === true && mode !== 'style' && characterCount > 0;
    const snapRefCount = String(input.snapRefCount || '').trim();
    return {
      snapRefRolePolicy: 'v3',
      snapRefRoles: roles.join(','),
      snapRefHasChar: characterCount > 0,
      snapRefHasStyle: roles.some(role => role === 'style' || role === 'cs'),
      snapRefTwoCharacters,
      snapRefTextCompanion: snapRefTwoCharacters && characterCount === 1,
      snapRefCount: snapRefTwoCharacters && ['2girls', '2boys', '1boy, 1girl'].includes(snapRefCount) ? snapRefCount : ''
    };
  }

  function makeConversionKey(input) {
    const source = input || {};
    const material = {
      source: digest(weightNormalize(source.sourceText || '')),
      context: String(source.contextDigest || digest(source.context || '')),
      target: String(source.target || ''),
      ...(source.mode ? { mode: String(source.mode) } : {}),
      modelProfile: String(source.modelProfile || ''),
      ...(source.modelName ? { modelName: String(source.modelName) } : {}),
      ...(source.snapRefMode ? { snapRefMode: String(source.snapRefMode) } : {}),
      ...(source.snapRefAdapter ? { snapRefAdapter: String(source.snapRefAdapter) } : {}),
      ...(source.snapRefRoles ? { snapRefRoles: String(source.snapRefRoles) } : {}),
      ...(source.snapRefHasChar === true ? { snapRefHasChar: true } : {}),
      ...(source.snapRefHasStyle === true ? { snapRefHasStyle: true } : {}),
      ...(source.snapRefImageDigest ? { snapRefImageDigest: String(source.snapRefImageDigest) } : {}),
      ...(source.snapRefNodeRevision ? { snapRefNodeRevision: String(source.snapRefNodeRevision) } : {}),
      ...snapRefV3PromptConfig(source),
      writerIdentity: String(source.writerIdentity || ''),
      schemaVersion: source.schemaVersion || SCHEMA_VERSION,
      policy: CACHE_POLICY_VERSION,
      safety: String(source.safety || ''),
      fidelity: String(source.fidelity || ''),
      appearance: source.appearance === true,
      fcdb: source.fcdb === true,
      // Anima prompt grammar: each grammar is its own conversion (older Anima keys, which had none, do not match).
      ...(String(source.target || '') === 'anima' ? { animaDialect: String(source.animaDialect || 'hybrid') } : {}),
      pins: source.pins || [],
      people: source.people || [],
      rsPath: String(source.rsPath || source.path || ''),
      dataRevision: String(source.dataRevision || ''),
      ...(source.promptPolicyRevision ? { promptPolicyRevision: String(source.promptPolicyRevision) } : {}),
      ...(source.mingFormat ? { mingFormat: String(source.mingFormat) } : {}),
      ...(source.transparentBg === true ? { transparentBg: true } : {}),
      ...(source.sourceImageDigest ? { sourceImageDigest: String(source.sourceImageDigest) } : {}),
      ...(source.mingRegions ? { mingRegions: String(source.mingRegions) } : {}),
      ...(source.mingSize ? { mingSize: String(source.mingSize) } : {}),
      ...(source.mingLayers != null ? { mingLayers: Number(source.mingLayers) } : {}),
      appearanceDigest: String(source.appearanceDigest || ''),
      aliasDigest: String(source.aliasDigest || ''),
      pinPolicy: source.pinPolicy == null ? '' : String(source.pinPolicy),
      subjectPlan: source.subjectPlan || [],
      ...(Array.isArray(source.mirroredAutoScores) && source.mirroredAutoScores.length ? { mirroredAutoScores: source.mirroredAutoScores } : {})
    };
    if (source.writerUsesSampler === true) {
      material.seed = source.seedInput;
      material.cfg = source.cfg;
    }
    return digest(JSON.stringify(material));
  }

  class ConversionCache {
    constructor(options) {
      const opts = options || {};
      this.capacity = Number(opts.capacity) > 0 ? Number(opts.capacity) : DEFAULT_CACHE_CAPACITY;
      this.ttlMs = Number(opts.ttlMs) > 0 ? Number(opts.ttlMs) : DEFAULT_CACHE_TTL_MS;
      this.map = new Map();
    }

    get(key, now) {
      const hit = this.map.get(key);
      if (!hit) return null;
      const at = now == null ? Date.now() : Number(now);
      if (at - hit.storedAt > this.ttlMs) {
        this.map.delete(key);
        return null;
      }
      this.map.delete(key);
      this.map.set(key, hit);
      return hit.value;
    }

    set(key, value, now) {
      if (!value || value.contractValidated !== true) return false;
      if (this.map.has(key)) this.map.delete(key);
      this.map.set(key, { storedAt: now == null ? Date.now() : Number(now), value });
      while (this.map.size > this.capacity) {
        const oldest = this.map.keys().next().value;
        this.map.delete(oldest);
      }
      return true;
    }

    evidence() {
      return { capacity: this.capacity, ttlMs: this.ttlMs, size: this.map.size, policy: CACHE_POLICY_VERSION };
    }
  }

  const DEFAULT_VIDEO_AMBIENCE = 'Natural location ambience and sound effects synchronized to the visible action.';

  function videoAmbient(options) {
    const source = options || {};
    const referenceMode = source.mode === 'v2v' || source.mode === 'controlnet';
    const generateAudio = !referenceMode && source.enableAudio === true;
    const audioSpecified = Object.prototype.hasOwnProperty.call(source, 'audioPrompt');
    const audio = audioSpecified ? String(source.audioPrompt || '').trim() : '';
    if (!generateAudio) {
      return { generateAudio: false, ambient: '', audioFromDefault: false, audioSpecified };
    }
    if (!audioSpecified) {
      return { generateAudio: true, ambient: DEFAULT_VIDEO_AMBIENCE, audioFromDefault: true, audioSpecified: false };
    }
    return { generateAudio: true, ambient: audio, audioFromDefault: false, audioSpecified: true };
  }

  function applySamplerRecommendation(options, enabled, recommended) {
    if (enabled !== true || !options || !recommended) return options;
    if (options.kind === 'anima' && options.mode === 'nude') return options;
    const presets = root.ModelPresets || (typeof require === 'function' ? (() => {
      try { return require('./model-presets'); } catch { return null; }
    })() : null);
    if (presets && typeof presets.applyToOptions === 'function') {
      return presets.applyToOptions(options, recommended, enabled);
    }
    const values = recommended.values || recommended;
    const next = Object.assign({}, options);
    if (values.steps != null) next.steps = values.steps;
    if (values.cfg != null) next.cfg = values.cfg;
    if (recommended.applyMode === 'full' && Array.isArray(recommended.editableFields)) {
      for (const field of recommended.editableFields) {
        if (field === 'steps' || field === 'cfg' || values[field] === undefined) continue;
        next[field] = values[field];
      }
    }
    return next;
  }

  function snapCountText(prompt, tag) {
    const text = String(prompt || '').trim();
    const wanted = String(tag || '').trim();
    if (!wanted) return text;
    const tokens = new Set(text.toLowerCase().split(/[\s,]+/).map(part => part.replace(/^\(+|:[\d.]+\)?$/g, '').replace(/\)+$/g, '')).filter(Boolean));
    const present = wanted.split(',').map(part => part.trim().toLowerCase()).every(part => tokens.has(part));
    if (present) return text;
    return text ? `${text}, ${wanted}` : wanted;
  }

  function applyGenerationStamps(options, picks, extractor) {
    const source = options || {};
    const chosen = picks || {};
    const api = extractor || (typeof globalThis !== 'undefined' ? globalThis.PromptExtractor : null);
    const rs = source.useRsSampler === true && (source.kind === 'anima' || source.kind === 'moss');
    const field = rs ? 'rsCommonPrompt' : 'prompt';
    let text = String(source[field] || '');
    const kind = source.kind;
    if (api && ['real', 'anima', 'qwen', 'moss', 'ming'].includes(kind)) {
      text = api.appendArtists(text, chosen.artists || [], kind);
      text = api.appendStyles(text, chosen.styles || [], kind);
      text = api.appendTags(text, chosen.tags || [], kind);
    }
    if (kind === 'anima' && source.useSnapRef === true) text = snapCountText(text, chosen.snapRefCount || '');
    return { field, text };
  }

  function stageSubmitKey(stage, index) {
    const n = Number(index) || 0;
    return n > 0 ? `${stage}#${n}` : stage;
  }

  class RequestLedger {
    constructor() {
      this.attempts = new Map();
      this.stageAttempts = new Map();
    }

    begin(request) {
      const current = request || {};
      if (current.canceled === true) return { ok: false, reason: 'canceled' };
      if (Number(current.formRevision) !== Number(current.currentFormRevision)) {
        return { ok: false, reason: 'stale-form' };
      }
      const previous = this.attempts.get(current.requestId);
      if (previous === 'sent' || previous === 'unknown') return { ok: false, reason: 'already-attempted' };
      return { ok: true };
    }

    markSent(requestId, queueId) {
      this.attempts.set(requestId, 'sent');
      return { status: 'sent', queueId: queueId || null };
    }

    markUnknown(requestId) {
      this.attempts.set(requestId, 'unknown');
      return { status: 'submission-unknown', resubmit: false };
    }

    stageId(requestId, submitKey) {
      return `${requestId}\u0000${submitKey}`;
    }

    beginStage(request) {
      const current = request || {};
      const submitKey = String(current.submitKey || '');
      if (!current.requestId || !submitKey) return { ok: false, reason: 'missing-stage', queued: 0 };
      if (current.canceled === true) return { ok: false, reason: 'canceled', queued: 0 };
      if (current.formRevision != null && current.currentFormRevision != null && Number(current.formRevision) !== Number(current.currentFormRevision)) {
        return { ok: false, reason: 'stale-form', queued: 0 };
      }
      if (current.dependsOn) {
        const dependency = this.stageAttempts.get(this.stageId(current.requestId, current.dependsOn));
        if (!dependency || dependency.status === 'unknown' || dependency.status === 'armed') {
          return {
            ok: false,
            reason: dependency && dependency.status === 'unknown' ? 'dependency-unknown' : 'dependency-waiting',
            queued: 0,
            resubmit: false
          };
        }
        if (dependency.status !== 'sent' && dependency.status !== 'reused') {
          return { ok: false, reason: 'dependency-waiting', queued: 0, resubmit: false };
        }
      }
      const id = this.stageId(current.requestId, submitKey);
      const previous = this.stageAttempts.get(id);
      if (previous && (previous.status === 'sent' || previous.status === 'unknown' || previous.status === 'reused' || previous.status === 'armed')) {
        return { ok: false, reason: 'already-attempted', queued: 0, resubmit: false, status: previous.status };
      }
      const row = {
        requestId: String(current.requestId),
        submitKey,
        status: 'armed',
        queueId: null,
        cacheId: null,
        queued: 0,
        consumed: null
      };
      this.stageAttempts.set(id, row);
      return { ok: true, requestId: row.requestId, submitKey, queued: 0 };
    }

    markStageSent(requestId, submitKey, queueId, consumed) {
      const id = this.stageId(requestId, submitKey);
      const row = this.stageAttempts.get(id) || { requestId: String(requestId), submitKey: String(submitKey) };
      row.status = 'sent';
      row.queueId = queueId || null;
      row.queued = 1;
      row.resubmit = false;
      if (consumed) row.consumed = consumed;
      this.stageAttempts.set(id, row);
      return { ok: true, status: 'sent', requestId: row.requestId, submitKey: row.submitKey, queueId: row.queueId, queued: 1, consumed: row.consumed || null };
    }

    markStageReused(requestId, submitKey, cacheId, consumed) {
      const id = this.stageId(requestId, submitKey);
      const previous = this.stageAttempts.get(id);
      if (previous && (previous.status === 'sent' || previous.status === 'unknown' || previous.status === 'armed')) {
        return { ok: false, reason: 'already-attempted', resubmit: false, queued: 0, status: previous.status, requestId: String(requestId), submitKey: String(submitKey) };
      }
      const row = {
        requestId: String(requestId),
        submitKey: String(submitKey),
        status: 'reused',
        queueId: null,
        cacheId: cacheId || null,
        queued: 0,
        resubmit: false,
        consumed: consumed || null
      };
      this.stageAttempts.set(id, row);
      return { ok: true, status: 'reused', requestId: row.requestId, submitKey: row.submitKey, cacheId: row.cacheId, queued: 0, consumed: row.consumed };
    }

    markStageUnknown(requestId, submitKey) {
      const id = this.stageId(requestId, submitKey);
      const row = this.stageAttempts.get(id) || { requestId: String(requestId), submitKey: String(submitKey), queued: 0 };
      row.status = 'unknown';
      row.resubmit = false;
      this.stageAttempts.set(id, row);
      return { ok: true, status: 'submission-unknown', resubmit: false, requestId: row.requestId, submitKey: row.submitKey, queued: 0 };
    }

    markStageCanceledUnsent(requestId, submitKey) {
      const id = this.stageId(requestId, submitKey);
      const row = this.stageAttempts.get(id) || { requestId: String(requestId), submitKey: String(submitKey), queued: 0 };
      row.status = 'canceled-unsent';
      row.queueId = null;
      row.queued = 0;
      row.resubmit = false;
      this.stageAttempts.set(id, row);
      return { ok: true, status: 'canceled-unsent', resubmit: true, requestId: row.requestId, submitKey: row.submitKey, queued: 0 };
    }

    releaseStage(requestId, submitKey) {
      const id = this.stageId(requestId, submitKey);
      const row = this.stageAttempts.get(id);
      if (row && row.status === 'armed') this.stageAttempts.delete(id);
      return { queued: 0 };
    }

    stage(requestId, submitKey) {
      return this.stageAttempts.get(this.stageId(requestId, submitKey)) || null;
    }

    stagesFor(requestId) {
      const rows = [];
      for (const row of this.stageAttempts.values()) {
        if (row.requestId === String(requestId)) rows.push(row);
      }
      return rows;
    }
  }

  async function runCreatorStages(ledger, plan, ports) {
    const source = plan || {};
    const requestId = String(source.requestId || '');
    const index = Number(source.sampleIndex) || 0;
    const sends = { conditioning: 0, sampling: 0 };
    const gateBase = {
      requestId,
      formRevision: source.formRevision,
      currentFormRevision: source.currentFormRevision,
      canceled: source.canceled === true
    };
    if (!requestId) return { ok: false, reason: 'missing-stage', sends, stages: [] };
    if (source.canceled === true) return { ok: false, reason: 'canceled', sends, stages: ledger.stagesFor(requestId) };
    if (source.kind === 'video') {
      const conditioningKey = stageSubmitKey('conditioning', index);
      if (source.conditioningCached === true) {
        const reused = ledger.markStageReused(requestId, conditioningKey, source.cacheId, source.conditioningConsumed || null);
        if (reused.ok === false) return { ok: false, reason: reused.reason, sends, stages: ledger.stagesFor(requestId) };
      } else {
        const gate = ledger.beginStage(Object.assign({}, gateBase, { submitKey: conditioningKey, canceled: false }));
        if (!gate.ok) return { ok: false, reason: gate.reason, sends, stages: ledger.stagesFor(requestId) };
        try {
          const queueId = await ports.queueConditioning();
          sends.conditioning += 1;
          ledger.markStageSent(requestId, conditioningKey, queueId, source.conditioningConsumed || null);
        } catch (error) {
          ledger.markStageUnknown(requestId, conditioningKey);
          return { ok: false, reason: 'submission-unknown', submitKey: conditioningKey, sends, stages: ledger.stagesFor(requestId), error };
        }
      }
      const samplingKey = stageSubmitKey('sampling', index);
      const sampleGate = ledger.beginStage(Object.assign({}, gateBase, { submitKey: samplingKey, dependsOn: conditioningKey, canceled: false }));
      if (!sampleGate.ok) return { ok: false, reason: sampleGate.reason, sends, stages: ledger.stagesFor(requestId) };
      try {
        const queueId = await ports.queueSampling();
        sends.sampling += 1;
        ledger.markStageSent(requestId, samplingKey, queueId, null);
      } catch (error) {
        ledger.markStageUnknown(requestId, samplingKey);
        return { ok: false, reason: 'submission-unknown', submitKey: samplingKey, sends, stages: ledger.stagesFor(requestId), error };
      }
      return { ok: true, requestId, sends, stages: ledger.stagesFor(requestId) };
    }
    const samplingKey = stageSubmitKey('sampling', index);
    const gate = ledger.beginStage(Object.assign({}, gateBase, { submitKey: samplingKey, canceled: false }));
    if (!gate.ok) return { ok: false, reason: gate.reason, sends, stages: ledger.stagesFor(requestId) };
    try {
      const queueId = await ports.queueSampling();
      sends.sampling += 1;
      ledger.markStageSent(requestId, samplingKey, queueId, null);
    } catch (error) {
      ledger.markStageUnknown(requestId, samplingKey);
      return { ok: false, reason: 'submission-unknown', submitKey: samplingKey, sends, stages: ledger.stagesFor(requestId), error };
    }
    return { ok: true, requestId, sends, stages: ledger.stagesFor(requestId) };
  }

  class FormRevision {
    constructor() {
      this.revision = 0;
    }

    note(kind) {
      if (kind === 'user') this.revision += 1;
      return this.revision;
    }
  }

  // Pure submit gate. bypass "continue-without-translation" is an explicit per-run choice.
  function queueDecision(input) {
    const value = input || {};
    if (value.bypass === 'continue-without-translation') {
      return { submit: true, mode: 'manual-bypass', via: 'manual-bypass' };
    }
    if (value.bypass === 'retry') return { submit: false, mode: 'retry', via: value.via || 'invalid' };
    if (value.requiresConversion !== true) return { submit: true, mode: 'passthrough', via: value.via || 'manual' };
    if (value.via === 'llm' && value.contractValidated === true) {
      return { submit: true, mode: 'converted', via: 'llm' };
    }
    return { submit: false, mode: 'blocked', via: value.via || 'invalid' };
  }

  function browserHash(text) {
    const input = String(text == null ? '' : text);
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < input.length; i += 1) {
      const code = input.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code + ((i + 1) & 255);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return ((h1 >>> 0).toString(16).padStart(8, '0')) + ((h2 >>> 0).toString(16).padStart(8, '0'));
  }

  const SAFETY_LABELS_KO = Object.freeze({ sfw: '전체이용가', mild: '약한 노출', nsfw: '성인', explicit: '노골적' });
  const FIDELITY_LABELS_KO = Object.freeze({ strict: '설명에 충실', balanced: '균형', creative: '창작 확장' });

  function normalizeConversionConfig(input = {}) {
    const s = input || {};
    const target = String(s.target || s.kind || '');
    const contextText = s.context == null ? '' : String(s.context).trim().slice(-16000);
    return {
      target,
      mode: String(s.mode || 'text'),
      rsPath: String(s.rsPath || (s.useRsSampler === true ? 'rs' : '')),
      modelName: String(s.modelName || ''),
      modelProfile: String(s.modelProfile || s.animaProfile || (target === 'anima' ? 'base' : '')),
      snapRefMode: String(s.snapRefMode || ''),
      snapRefAdapter: String(s.snapRefAdapter || ''),
      snapRefRoles: String(s.snapRefRoles || ''),
      snapRefHasChar: s.snapRefHasChar === true,
      snapRefHasStyle: s.snapRefHasStyle === true,
      snapRefImageDigest: String(s.snapRefImageDigest || ''),
      snapRefNodeRevision: String(s.snapRefNodeRevision || ''),
      ...snapRefV3PromptConfig(s),
      safety: String(s.safety || 'sfw'),
      fidelity: String(s.fidelity || 'balanced'),
      translateEnabled: s.translateEnabled !== false,
      appearance: s.appearanceEnabled != null ? s.appearanceEnabled === true : s.appearance === true,
      fcdb: s.fcdb === true,
      // Anima prompt grammar (tag / hybrid / natural); a record from before the option is hybrid.
      animaDialect: target === 'anima' ? (['tag', 'natural'].includes(String(s.animaDialect || '').toLowerCase()) ? String(s.animaDialect).toLowerCase() : 'hybrid') : '',
      pinPolicyVersion: s.pinPolicyVersion == null ? 1 : Number(s.pinPolicyVersion),
      pinsKey: Array.isArray(s.pins) ? s.pins.slice().sort().join('|') : String(s.pinsKey || ''),
      writerIdentity: String(s.writerIdentity || ''),
      contextHash: s.contextHash != null ? String(s.contextHash) : browserHash(contextText),
      contractVersion: `${SCHEMA_VERSION}:${CACHE_POLICY_VERSION}`,
      dataRevision: String(s.dataRevision || ''),
      mingFormat: String(s.mingFormat || ''),
      transparentBg: s.transparentBg === true,
      sourceImageDigest: String(s.sourceImageDigest || ''),
      mingRegions: String(s.mingRegions || ''),
      mingSize: String(s.mingSize || ''),
      mingLayers: s.mingLayers != null ? Number(s.mingLayers) : null
    };
  }

  function diffConversionConfigs(prevRaw, nextRaw) {
    if (!prevRaw || !nextRaw) return { stale: Boolean(nextRaw), reasons: ['initial'], labels: ['신규 변환'] };
    const prev = normalizeConversionConfig(prevRaw);
    const next = normalizeConversionConfig(nextRaw);
    const reasons = [];
    const labels = [];
    const add = (reason, label) => { reasons.push(reason); labels.push(label); };
    if (prev.safety !== next.safety) {
      add('safety', `수위 (${SAFETY_LABELS_KO[prev.safety] || prev.safety} → ${SAFETY_LABELS_KO[next.safety] || next.safety})`);
    }
    if (prev.fidelity !== next.fidelity) {
      add('fidelity', `충실도 (${FIDELITY_LABELS_KO[prev.fidelity] || prev.fidelity} → ${FIDELITY_LABELS_KO[next.fidelity] || next.fidelity})`);
    }
    if (prev.appearance !== next.appearance) add('appearance', `단부루 외형 자동 (${prev.appearance ? '켜짐' : '꺼짐'} → ${next.appearance ? '켜짐' : '꺼짐'})`);
    if (prev.fcdb !== next.fcdb) add('fcdb', `FCDB 보강 (${prev.fcdb ? '켜짐' : '꺼짐'} → ${next.fcdb ? '켜짐' : '꺼짐'})`);
    if (prev.animaDialect !== next.animaDialect && prev.target === next.target) {
      const name = { tag: '태그', hybrid: '혼합', natural: '자연어' };
      add('animaDialect', `문법 (${name[prev.animaDialect] || prev.animaDialect} → ${name[next.animaDialect] || next.animaDialect})`);
    }
    if (prev.pinPolicyVersion !== next.pinPolicyVersion) add('pinPolicyVersion', `고정 외 이름 찾기 정책 (${prev.pinPolicyVersion} → ${next.pinPolicyVersion})`);
    if (prev.pinsKey !== next.pinsKey) add('pins', '캐릭터 핀 목록 변경');
    if (prev.target !== next.target) add('target', `대상 모델 (${prev.target} → ${next.target})`);
    if (prev.modelName !== next.modelName) add('modelName', '체크포인트 변경');
    if (prev.modelProfile !== next.modelProfile) add('modelProfile', `프로필 (${prev.modelProfile} → ${next.modelProfile})`);
    if (prev.mode !== next.mode) add('mode', `생성 방식 (${prev.mode} → ${next.mode})`);
    if (prev.rsPath !== next.rsPath) add('rsPath', '다인 RS 경로 변경');
    if (prev.snapRefMode !== next.snapRefMode || prev.snapRefAdapter !== next.snapRefAdapter || prev.snapRefNodeRevision !== next.snapRefNodeRevision) {
      add('snapRef', 'SnapRef 모드/어댑터/노드 변경');
    }
    if (prev.snapRefRoles !== next.snapRefRoles || prev.snapRefHasChar !== next.snapRefHasChar || prev.snapRefHasStyle !== next.snapRefHasStyle) {
      add('snapRefRoles', 'SnapRef Mix 역할/구성 변경');
    }
    if (prev.snapRefImageDigest !== next.snapRefImageDigest) {
      add('snapRefImages', 'SnapRef 참조 이미지/활성 구성 변경');
    }
    if (prev.snapRefRolePolicy !== next.snapRefRolePolicy || prev.snapRefTwoCharacters !== next.snapRefTwoCharacters
      || prev.snapRefTextCompanion !== next.snapRefTextCompanion || prev.snapRefCount !== next.snapRefCount) {
      add('snapRefDuo', 'SnapRef 역할 정책/두 인물 구성 변경');
    }
    if (prev.mingFormat !== next.mingFormat) add('mingFormat', `출력 형식 (${prev.mingFormat || 'natural'} → ${next.mingFormat || 'natural'})`);
    if (prev.transparentBg !== next.transparentBg) add('transparentBg', `투명 배경 (${prev.transparentBg ? '켜짐' : '꺼짐'} → ${next.transparentBg ? '켜짐' : '꺼짐'})`);
    if (prev.sourceImageDigest !== next.sourceImageDigest) add('sourceImageDigest', '참조 이미지 변경');
    if (prev.mingRegions !== next.mingRegions) add('mingRegions', '영역·레이어 지정 변경');
    if (prev.mingSize !== next.mingSize) add('mingSize', `캔버스 해상도 (${prev.mingSize || ''} → ${next.mingSize || ''})`);
    if (prev.mode === 'layer' && next.mode === 'layer' && prev.mingLayers != null && next.mingLayers != null && prev.mingLayers !== next.mingLayers) {
      add('mingLayers', `레이어 수 (${prev.mingLayers} → ${next.mingLayers})`);
    }
    if (prev.writerIdentity && next.writerIdentity && prev.writerIdentity !== next.writerIdentity) {
      add('writerIdentity', `변환 LLM (${prev.writerIdentity} → ${next.writerIdentity})`);
    }
    if (prev.contextHash !== next.contextHash) add('context', '대화 컨텍스트 변경');
    if (
      prev.dataRevision !== next.dataRevision
      && ((prev.dataRevision && next.dataRevision)
        || String(next.dataRevision || '').includes('gs108-official-presets-'))
    ) {
      add('dataRevision', '프롬프트 데이터 리비전 변경');
    }
    if (prev.contractVersion !== next.contractVersion) add('contractVersion', '변환 계약 버전 변경');
    if (prev.translateEnabled !== next.translateEnabled && next.translateEnabled) add('translateEnabled', '자동 변환 켜짐');
    return { stale: reasons.length > 0, reasons, labels };
  }

  function splitPromptSegments(text) {
    const input = String(text == null ? '' : text);
    const out = [];
    let current = '';
    let quoteChar = '';
    let parenDepth = 0;
    let escape = false;
    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (quoteChar) {
        current += ch;
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === quoteChar) quoteChar = '';
        continue;
      }
      if (ch === '"' || ch === '“') {
        quoteChar = ch === '“' ? '”' : '"';
        current += ch;
        continue;
      }
      if (ch === '(') { parenDepth += 1; current += ch; continue; }
      if (ch === ')' && parenDepth > 0) { parenDepth -= 1; current += ch; continue; }
      if (ch === ',' && parenDepth === 0) {
        const trimmed = current.trim();
        if (trimmed) out.push(trimmed);
        current = '';
        continue;
      }
      current += ch;
    }
    const tail = current.trim();
    if (tail) out.push(tail);
    return out;
  }

  function parseSegmentToken(segment) {
    const raw = String(segment || '').trim();
    const match = raw.match(/^\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*):(-?\d+(?:\.\d+)?)\)$/);
    const bare = match ? match[1].trim() : raw;
    return {
      raw,
      bare,
      bareLower: bare.toLowerCase().replace(/\s+/g, ' '),
      weightText: match ? match[2] : ''
    };
  }

  function isMingStructuredJsonString(raw) {
    const trimmed = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    return trimmed.startsWith('{') && /"canvas_settings"\s*:/.test(trimmed) && /"layers"\s*:/.test(trimmed);
  }

  function splitMossJsonSuffix(text) {
    const raw = String(text == null ? '' : text);
    if (isMingStructuredJsonString(raw)) return { body: raw.trim(), jsonSuffix: '' };
    const idx = raw.search(/\n?\s*\{\s*"(?:summary|layout|regions|objects|elements)"\s*:/);
    if (idx >= 0) return { body: raw.slice(0, idx).trim(), jsonSuffix: raw.slice(idx) };
    if (/^\s*\{[\s\S]*\}\s*$/.test(raw)) return { body: '', jsonSuffix: raw };
    return { body: raw, jsonSuffix: '' };
  }

  const GENERIC_BOILERPLATE_TOKEN = /^(?:masterpiece|best quality|good quality|normal quality|high quality|amazing quality|great quality|top quality|highest quality|aesthetic|very aesthetic|best aesthetic|highres|absurdres|incredibly absurdres|ultra detailed|ultra-detailed|highly detailed|extremely detailed|super detailed|hyperdetailed|hyper detailed|intricately detailed|8k|4k|uhd|hdr|newest|recent|year \d{4}|score_\d+(?:_(?:up|down))?|safe|sensitive|questionable|nsfw|explicit|\d+(?:girl|girls|boy|boys|other|others)|solo|duo|trio|group|multiple girls|multiple boys|1girl 1boy|girl|boy)$/i;

  function analyzeManualEdits(baseAutoText, currentFieldText) {
    if (isMingStructuredJsonString(baseAutoText) || isMingStructuredJsonString(currentFieldText)) {
      const baseTrim = String(baseAutoText || '').trim();
      const currTrim = String(currentFieldText || '').trim();
      if (!baseTrim || !currTrim) {
        return { replacedAll: true, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {} };
      }
      if (isMingStructuredJsonString(baseTrim) !== isMingStructuredJsonString(currTrim)) {
        return { replacedAll: true, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {} };
      }
      // Both are structured JSON: track whether user edited fields directly inside JSON vs exact match.
      if (baseTrim === currTrim) {
        return { replacedAll: false, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {}, jsonEdited: false };
      }
      return { replacedAll: false, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {}, jsonEdited: true, rawEditedJson: currTrim };
    }
    const base = splitMossJsonSuffix(baseAutoText).body;
    const curr = splitMossJsonSuffix(currentFieldText).body;
    if (!base.trim() || !curr.trim() || /[가-힣]/.test(curr)) {
      return { replacedAll: true, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {} };
    }
    const baseSegs = splitPromptSegments(base).map(parseSegmentToken);
    const currSegs = splitPromptSegments(curr).map(parseSegmentToken);
    const baseSet = new Set(baseSegs.map(s => s.bareLower));
    const currSet = new Set(currSegs.map(s => s.bareLower));
    let shared = 0;
    for (const token of currSet) {
      if (baseSet.has(token)) shared += 1;
    }
    const baseSub = [...baseSet].filter(token => !GENERIC_BOILERPLATE_TOKEN.test(token));
    const currSub = [...currSet].filter(token => !GENERIC_BOILERPLATE_TOKEN.test(token));
    let subShared = 0;
    for (const token of currSub) {
      if (baseSet.has(token)) subShared += 1;
    }
    const maxSize = Math.max(1, baseSet.size, currSet.size);
    const minSize = Math.max(1, Math.min(baseSet.size, currSet.size));
    if (
      shared === 0
      || (baseSub.length > 0 && currSub.length > 0 && subShared === 0)
      || (maxSize >= 4 && shared / maxSize < 0.35 && shared / minSize < 0.6)
    ) {
      return { replacedAll: true, weightOnly: false, addedTags: [], removedTags: [], weightOverrides: {} };
    }
    const baseWeights = new Map();
    for (const s of baseSegs) {
      if (!baseWeights.has(s.bareLower)) baseWeights.set(s.bareLower, s.weightText);
    }
    const weightOverrides = {};
    const addedTags = [];
    for (const s of currSegs) {
      if (!baseSet.has(s.bareLower)) {
        addedTags.push(s.raw);
      } else if (s.weightText && baseWeights.get(s.bareLower) !== s.weightText) {
        weightOverrides[s.bareLower] = s.weightText;
      } else if (!s.weightText && baseWeights.get(s.bareLower)) {
        weightOverrides[s.bareLower] = '';
      }
    }
    const removedTags = [];
    for (const s of baseSegs) {
      if (!currSet.has(s.bareLower) && !removedTags.includes(s.bareLower)) {
        removedTags.push(s.bareLower);
      }
    }
    return {
      replacedAll: false,
      weightOnly: addedTags.length === 0 && removedTags.length === 0,
      addedTags,
      removedTags,
      weightOverrides
    };
  }

  function mergeConvertedEdits(newAutoText, edits, options = {}) {
    const rawNew = String(newAutoText == null ? '' : newAutoText);
    if (!rawNew.trim() || !edits || edits.replacedAll || options.preserveManualEdits === false) {
      return { text: rawNew, applied: false, added: [], removed: [], weighted: [] };
    }
    const { body, jsonSuffix } = splitMossJsonSuffix(rawNew);
    if (!body) return { text: rawNew, applied: false, added: [], removed: [], weighted: [] };
    const protectedSet = new Set([
      'safe', 'sensitive', 'questionable', 'nsfw', 'explicit', 'masterpiece', 'best quality',
      ...(Array.isArray(options.protectedTokens) ? options.protectedTokens.map(t => String(t).toLowerCase()) : [])
    ]);
    const removedSet = new Set(Array.isArray(edits.removedTags) ? edits.removedTags : []);
    const weights = edits.weightOverrides || {};
    const addedInput = Array.isArray(edits.addedTags) ? edits.addedTags : [];

    const segs = splitPromptSegments(body).map(parseSegmentToken);
    const seen = new Set();
    const removedApplied = [];
    const weightedApplied = [];
    const out = [];
    for (const seg of segs) {
      if (removedSet.has(seg.bareLower) && !protectedSet.has(seg.bareLower) && !/^score_\d+$/.test(seg.bareLower)) {
        removedApplied.push(seg.bareLower);
        continue;
      }
      if (seen.has(seg.bareLower)) continue;
      seen.add(seg.bareLower);
      if (Object.prototype.hasOwnProperty.call(weights, seg.bareLower)) {
        const w = weights[seg.bareLower];
        weightedApplied.push(w ? `(${seg.bare}:${w})` : seg.bare);
        out.push(w ? `(${seg.bare}:${w})` : seg.bare);
      } else {
        out.push(seg.raw);
      }
    }
    const addedApplied = [];
    for (const rawAdd of addedInput) {
      const parsed = parseSegmentToken(rawAdd);
      if (!parsed.bareLower || seen.has(parsed.bareLower)) continue;
      if (options.preserveAutoScores === false && /^score_\d+$/.test(parsed.bareLower)) continue;
      seen.add(parsed.bareLower);
      out.push(parsed.raw);
      addedApplied.push(parsed.raw);
    }
    const mergedBody = out.join(', ');
    const finalText = jsonSuffix ? (mergedBody ? `${mergedBody}${jsonSuffix}` : jsonSuffix.trim()) : mergedBody;
    return {
      text: finalText,
      applied: Boolean(addedApplied.length || removedApplied.length || weightedApplied.length),
      added: addedApplied,
      removed: removedApplied,
      weighted: weightedApplied
    };
  }

  function extractSearchQuery(text, selStart = null, selEnd = null, options = {}) {
    const raw = String(text == null ? '' : text);
    const len = raw.length;
    const origStart = Number.isInteger(selStart) ? Math.max(0, Math.min(selStart, len)) : len;
    const origEnd = Number.isInteger(selEnd) ? Math.max(origStart, Math.min(selEnd, len)) : origStart;
    const hasSelection = origEnd > origStart && raw.slice(origStart, origEnd).trim().length > 0;
    let start = origStart;
    let end = origEnd;
    let fromCaret = false;

    if (!hasSelection && options.preferCaretToken !== false) {
      fromCaret = true;
      const delimiters = /[,;\n\r]/;
      let s = start;
      let e = start;
      while (s > 0 && !delimiters.test(raw[s - 1])) s -= 1;
      while (e < len && !delimiters.test(raw[e])) e += 1;
      const clause = raw.slice(s, e);
      const isWeightedOrParenTag = /^\s*\([\s\S]+:-?\d+(?:\.\d+)?\)\s*$/.test(clause)
        || /^\s*[a-z0-9_'\s]+\([a-z0-9_'\s]+\)\s*$/i.test(clause);
      if (!isWeightedOrParenTag && (/[.!?]/.test(clause) || /\b(?:and|or|with)\b/i.test(clause) || clause.trim().length > 36)) {
        const relCaret = Math.max(0, Math.min(start - s, clause.length));
        let ws = relCaret;
        let we = relCaret;
        const wordBound = /[\s.,!?;:\n\r]/;
        while (ws > 0 && !wordBound.test(clause[ws - 1])) ws -= 1;
        while (we < clause.length && !wordBound.test(clause[we])) we += 1;
        // Include adjacent space-separated word when part of clean 2-word character name without connectors (e.g. "hatsune miku")
        const leftConn = clause.slice(0, ws);
        const connMatch = leftConn.match(/(?:^|\s)(?:and|or|with|then|in|on|at|by|of|the|a|an)\s*$/i);
        if (connMatch) {
          start = s + ws;
          end = s + we;
        } else {
          start = s + ws;
          end = s + we;
          const twoWord = clause.slice(Math.max(0, ws - 20), we);
          if (!/[.!?:]/.test(twoWord) && !/\b(?:and|or|with|then)\b/i.test(leftConn.trim())) {
            // Check previous word before ws if clause <= 40 chars and not prose sentence with period
            if (clause.trim().split(/\s+/).length <= 3 && !/[.!?]/.test(clause)) {
              start = s;
              end = e;
            }
          }
        }
      } else {
        start = s;
        end = e;
      }
    }

    while (start < end && /\s/.test(raw[start])) start += 1;
    while (end > start && /\s/.test(raw[end - 1])) end -= 1;

    // Trim leading English conjunctions (and/or/with/&) and trailing sentence punctuation (.,!?) from replace span & search query
    // while keeping weighted parenthesis bounds intact.
    const trimmedRaw = raw.slice(start, end);
    const isWeighted = /^\([\s\S]+:-?\d+(?:\.\d+)?\)$/.test(trimmedRaw);
    let replaceStart = start;
    let replaceEnd = end;
    if (!isWeighted) {
      const leadConn = trimmedRaw.match(/^(?:and|or|with|&)\s+/i);
      if (leadConn) {
        replaceStart += leadConn[0].length;
      }
      const afterLead = raw.slice(replaceStart, replaceEnd);
      const trailPunct = afterLead.match(/[.!?]+$/);
      if (trailPunct) {
        replaceEnd -= trailPunct[0].length;
      }
      if (replaceEnd <= replaceStart) {
        replaceStart = start;
        replaceEnd = end;
      }
    }

    const snippet = raw.slice(replaceStart, replaceEnd);
    let cleaned = snippet.trim();
    for (let pass = 0; pass < 3; pass += 1) {
      const m = cleaned.match(/^\(([\s\S]+?):(-?\d+(?:\.\d+)?)\)$/);
      if (m) {
        cleaned = m[1].trim();
        continue;
      }
      if (cleaned.startsWith('(') && cleaned.endsWith(')') && !cleaned.includes('(', 1)) {
        cleaned = cleaned.slice(1, -1).trim();
        continue;
      }
      break;
    }
    cleaned = cleaned.replace(/^«\s*|\s*»$/g, '').replace(/^@+/, '').replace(/^(?:and|or|with)\s+/i, '').replace(/[.!?]+$/, '').trim();
    return {
      query: cleaned,
      start: replaceStart,
      end: replaceEnd,
      replaceStart,
      replaceEnd,
      original: snippet,
      hasSelection,
      fromCaret
    };
  }

  function canonicalPromptTag(value) {
    const parsed = parseSegmentToken(String(value || '').replace(/^@+/, '').replace(/^«|»$/g, ''));
    return parsed.bareLower.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function applySearchInsertion(text, selStart, selEnd, token, options = {}) {
    const raw = String(text == null ? '' : text);
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return { ok: false, reason: 'empty', text: raw, caret: selStart || 0 };
    if (isMingStructuredJsonString(raw)) {
      return { ok: false, reason: 'json-guard', text: raw, caret: selStart || 0 };
    }
    const mossSplit = splitMossJsonSuffix(raw);
    const braceRel = mossSplit.jsonSuffix ? mossSplit.jsonSuffix.indexOf('{') : -1;
    const jsonOffset = mossSplit.jsonSuffix && braceRel >= 0 ? (raw.length - mossSplit.jsonSuffix.length + braceRel) : -1;
    const len = raw.length;
    const start = Number.isInteger(selStart) ? Math.max(0, Math.min(selStart, len)) : len;
    const end = Number.isInteger(selEnd) ? Math.max(start, Math.min(selEnd, len)) : start;
    const mode = options.mode === 'replace' && end >= start ? 'replace' : 'insert';
    if (jsonOffset >= 0 && (start >= jsonOffset || (mode === 'replace' && end > jsonOffset))) {
      return { ok: false, reason: 'json-guard', text: raw, caret: start };
    }
    let finalToken = cleanToken;
    if (options.preserveWeight === true && mode === 'replace') {
      const origSeg = parseSegmentToken(raw.slice(start, end));
      if (origSeg.weightText && !parseSegmentToken(finalToken).weightText) {
        finalToken = `(${finalToken}:${origSeg.weightText})`;
      }
    }
    const targetCanon = canonicalPromptTag(finalToken);
    if (options.dedupe !== false && targetCanon) {
      const beforeText = raw.slice(0, start);
      const afterText = raw.slice(mode === 'replace' ? end : start);
      const outsideSegs = splitPromptSegments(beforeText).concat(splitPromptSegments(afterText));
      if (outsideSegs.some(seg => canonicalPromptTag(seg) === targetCanon)) {
        return { ok: false, reason: 'duplicate', text: raw, caret: mode === 'replace' ? end : start, duplicate: cleanToken };
      }
    }
    const before = raw.slice(0, start);
    const after = raw.slice(mode === 'replace' ? end : start);
    const isProse = options.prose === true && !mossSplit.body.includes(',');
    const sepBefore = !before
      ? ''
      : isProse
        ? (/\s$/.test(before) ? '' : ' ')
        : (/[,;\n]\s*$/.test(before) ? (/\s$/.test(before) ? '' : ' ') : ', ');
    const sepAfter = !after
      ? ''
      : isProse
        ? (/^[\s.,!?;:)\]]/.test(after) ? '' : ' ')
        : (/^\s*(?:[,;\n]|[.!?](?:\s|$|\r|\n))/.test(after) ? '' : ', ');
    const inserted = `${sepBefore}${finalToken}${sepAfter}`;
    const nextText = before + inserted + after;
    const caret = before.length + inserted.length;
    return { ok: true, reason: mode, text: nextText, inserted, caret };
  }

  const api = {
    extractSearchQuery,
    applySearchInsertion,
    canonicalPromptTag,
    SCHEMA_VERSION,
    CACHE_POLICY_VERSION,
    DEFAULT_CACHE_CAPACITY,
    DEFAULT_CACHE_TTL_MS,
    digest,
    browserHash,
    weightNormalize,
    isWeightOnlyChange,
    extractWeights,
    reapplyWeights,
    normalizeConversionConfig, snapRefV3PromptConfig,
    diffConversionConfigs,
    splitPromptSegments,
    analyzeManualEdits,
    mergeConvertedEdits,
    parseModelEnvelope,
    validateModelPayload,
    interpretWriterContent,
    parseMingCoordinates,
    parseMingRegionsText,
    serializeMingRegions,
    validateMingSchema,
    repairMingSchema,
    extractMingQuotedLiterals,
    isMingStructuredJsonString,
    resolvePinPolicyVersion,
    pinPolicyForSave,
    captureCreatorRequest,
    requiresConversion,
    makeConversionKey,
    ConversionCache,
    RequestLedger,
    FormRevision,
    queueDecision,
    videoAmbient,
    DEFAULT_VIDEO_AMBIENCE,
    applySamplerRecommendation,
    applyGenerationStamps,
    stageSubmitKey,
    runCreatorStages
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptContract = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
