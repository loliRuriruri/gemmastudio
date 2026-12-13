'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.DynamicPrompts = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const ESC_LBRACE = '\uE001';
  const ESC_RBRACE = '\uE002';
  const ESC_PIPE = '\uE003';
  const ESC_UNDER = '\uE004';
  const WILDCARD_RE = /__([A-Za-z0-9가-힣_\-./ ]+?)__/g;

  function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
      return (Math.floor(seed) >>> 0) || 1;
    }
    const str = String(seed);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }

  function createRng(seed) {
    if (seed === undefined || seed === null || seed === '') {
      return () => Math.random();
    }
    let state = hashSeed(seed);
    return function nextRandom() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function protectEscapes(text) {
    return String(text || '')
      .replace(/\\\{/g, ESC_LBRACE)
      .replace(/\\\}/g, ESC_RBRACE)
      .replace(/\\\|/g, ESC_PIPE)
      .replace(/\\_/g, ESC_UNDER);
  }

  function restoreEscapes(text) {
    return String(text || '')
      .replace(/\uE001/g, '{')
      .replace(/\uE002/g, '}')
      .replace(/\uE003/g, '|')
      .replace(/\uE004/g, '_');
  }

  function looksLikeJsonObject(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed.startsWith('{')) return false;
    if (/^\{\s*"/.test(trimmed)) return true;
    try {
      const parsed = JSON.parse(trimmed);
      return Boolean(parsed && typeof parsed === 'object');
    } catch {
      return false;
    }
  }

  function splitTopLevelPipes(str) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (ch === '{') depth += 1;
      else if (ch === '}' && depth > 0) depth -= 1;
      else if (ch === '|' && depth === 0) {
        parts.push(str.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(str.slice(start));
    return parts;
  }

  function findInnermostChoiceSpan(str) {
    const stack = [];
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (ch === '{') {
        stack.push(i);
      } else if (ch === '}' && stack.length) {
        const openIdx = stack.pop();
        const inner = str.slice(openIdx + 1, i);
        if (inner.includes('|') || /^\s*\d+(?:\s*-\s*\d+)?\s*\$\$/.test(inner)) {
          return { start: openIdx, end: i + 1, inner };
        }
      }
    }
    return null;
  }

  function parseChoiceBlock(rawInner) {
    const inner = String(rawInner == null ? '' : rawInner);
    let body = inner;
    let minCount = 1;
    let maxCount = 1;
    let isMulti = false;
    let separator = ', ';

    const countMatch = inner.match(/^\s*(\d+)(?:\s*-\s*(\d+))?\s*\$\$(?:([^$|{}\n]{0,24})\$\$)?([\s\S]*)$/);
    if (countMatch) {
      isMulti = true;
      const a = Math.max(0, Number(countMatch[1]) || 0);
      const b = countMatch[2] != null ? Math.max(0, Number(countMatch[2]) || 0) : a;
      minCount = Math.min(a, b);
      maxCount = Math.max(a, b);
      if (countMatch[3] !== undefined) {
        separator = restoreEscapes(countMatch[3]);
      }
      body = countMatch[4];
    }

    const rawOptions = splitTopLevelPipes(body);
    const options = rawOptions.map(raw => {
      const weightMatch = raw.match(/^\s*(\d+(?:\.\d+)?)\s*::([\s\S]*)$/);
      if (weightMatch) {
        const w = Number(weightMatch[1]);
        return {
          weight: Number.isFinite(w) && w >= 0 ? w : 1,
          value: weightMatch[2]
        };
      }
      return {
        weight: 1,
        value: raw
      };
    });

    return {
      isMulti,
      minCount,
      maxCount,
      separator,
      options
    };
  }

  function pickWeightedIndex(pool, rng) {
    if (!pool.length) return -1;
    let total = 0;
    for (const entry of pool) {
      if (entry.weight > 0) total += entry.weight;
    }
    if (total <= 0) {
      return Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    }
    let roll = rng() * total;
    for (let i = 0; i < pool.length; i += 1) {
      const w = pool[i].weight > 0 ? pool[i].weight : 0;
      if (w <= 0) continue;
      if (roll < w) return i;
      roll -= w;
    }
    for (let i = pool.length - 1; i >= 0; i -= 1) {
      if (pool[i].weight > 0) return i;
    }
    return pool.length - 1;
  }

  function evaluateChoiceBlock(rawInner, rng) {
    const parsed = parseChoiceBlock(rawInner);
    const pool = parsed.options.map((opt, idx) => ({ ...opt, idx }));
    if (!pool.length) return '';

    if (!parsed.isMulti) {
      const hasPositive = pool.some(item => item.weight > 0);
      const candidates = hasPositive ? pool.filter(item => item.weight > 0) : pool;
      const chosenIdx = pickWeightedIndex(candidates, rng);
      return candidates[chosenIdx]?.value ?? '';
    }

    const span = parsed.maxCount - parsed.minCount;
    const desired = parsed.minCount + (span > 0 ? Math.floor(rng() * (span + 1)) : 0);
    const targetCount = Math.min(pool.length, Math.max(0, desired));
    if (targetCount === 0) return '';

    const remaining = pool.slice();
    const chosen = [];
    for (let n = 0; n < targetCount && remaining.length > 0; n += 1) {
      const hasPositive = remaining.some(item => item.weight > 0);
      const pickPool = hasPositive ? remaining : remaining.map(item => ({ ...item, weight: 1 }));
      const idx = pickWeightedIndex(pickPool, rng);
      const [picked] = remaining.splice(idx, 1);
      if (picked) {
        const cleaned = String(picked.value || '').trim();
        if (cleaned) chosen.push(cleaned);
      }
    }
    return chosen.join(parsed.separator);
  }

  function normalizeWildcardLines(rawLines) {
    if (!Array.isArray(rawLines)) return [];
    const out = [];
    for (const item of rawLines) {
      const line = String(item == null ? '' : item).trim();
      if (!line || line.startsWith('#')) continue;
      out.push(line);
    }
    return out;
  }

  function cleanupEmptyBranchArtifacts(text) {
    return String(text || '')
      .replace(/,\s*(?:,\s*)+/g, ', ')
      .replace(/^\s*,\s+/g, '')
      .replace(/,\s*$/g, '')
      .replace(/ {2,}/g, ' ')
      .trim();
  }

  function hasDynamicSyntax(text) {
    if (!text || typeof text !== 'string') return false;
    if (looksLikeJsonObject(text)) return false;
    const masked = protectEscapes(text);
    if (findInnermostChoiceSpan(masked)) return true;
    WILDCARD_RE.lastIndex = 0;
    let m;
    while ((m = WILDCARD_RE.exec(masked)) !== null) {
      const name = String(m[1] || '').trim();
      if (name) return true;
    }
    return false;
  }

  function expandDynamicPrompt(template, options = {}) {
    const rawInput = String(template == null ? '' : template);
    if (!rawInput || looksLikeJsonObject(rawInput)) {
      return { text: rawInput, changed: false, picks: [], warnings: [] };
    }

    const maxDepth = Math.max(1, Math.min(20, Number(options.maxDepth) || 8));
    const maxExpansions = Math.max(8, Math.min(500, Number(options.maxExpansions) || 128));
    const resolveWildcard = typeof options.resolveWildcard === 'function' ? options.resolveWildcard : null;
    const rng = createRng(options.seed);
    const picks = [];
    const warnings = [];
    const warnedMissing = new Set();

    let current = protectEscapes(rawInput);
    let anyEmptyPick = false;
    let changed = false;
    let ops = 0;

    for (let pass = 0; pass < maxDepth && ops < maxExpansions; pass += 1) {
      let didPass = false;

      // 1. Expand innermost balanced {a|b} / {N$$a|b} blocks
      let span;
      while (ops < maxExpansions && (span = findInnermostChoiceSpan(current)) !== null) {
        const chosen = evaluateChoiceBlock(span.inner, rng);
        const protectedChosen = protectEscapes(chosen);
        if (!chosen.trim()) anyEmptyPick = true;
        current = current.slice(0, span.start) + protectedChosen + current.slice(span.end);
        changed = true;
        didPass = true;
        ops += 1;
        if (picks.length < 40) {
          picks.push({
            kind: 'choice',
            source: restoreEscapes(`{${span.inner}}`),
            chosen: restoreEscapes(protectedChosen)
          });
        }
      }

      // 2. Expand __wildcard__ tokens
      if (ops < maxExpansions) {
        WILDCARD_RE.lastIndex = 0;
        let wcDidReplace = false;
        current = current.replace(WILDCARD_RE, (full, rawName) => {
          if (ops >= maxExpansions) return full;
          const name = String(rawName || '').trim();
          if (!name) return full;
          if (!resolveWildcard) {
            if (!warnedMissing.has(name)) {
              warnedMissing.add(name);
              warnings.push(`와일드카드 해석기가 연결되지 않아 '${name}'을(를) 치환하지 못했습니다.`);
            }
            return full;
          }
          const lines = normalizeWildcardLines(resolveWildcard(name));
          if (!lines.length) {
            if (!warnedMissing.has(name)) {
              warnedMissing.add(name);
              warnings.push(`와일드카드 '${name}' 파일이 없거나 비어 있습니다.`);
            }
            return full;
          }
          const chosenIdx = Math.min(lines.length - 1, Math.floor(rng() * lines.length));
          const chosenLine = protectEscapes(lines[chosenIdx]);
          ops += 1;
          changed = true;
          wcDidReplace = true;
          if (picks.length < 40) {
            picks.push({
              kind: 'wildcard',
              source: `__${name}__`,
              chosen: restoreEscapes(chosenLine)
            });
          }
          return chosenLine;
        });
        if (wcDidReplace) didPass = true;
      }

      if (!didPass) break;
    }

    if (ops >= maxExpansions || (findInnermostChoiceSpan(current) !== null) || hasRemainingWildcard(current, resolveWildcard, warnedMissing)) {
      warnings.push('중첩 깊이 또는 최대 치환 횟수 제한에 도달해 일부 토큰이 남았습니다.');
    }

    let result = restoreEscapes(current);
    if (anyEmptyPick) {
      result = cleanupEmptyBranchArtifacts(result);
    }

    return {
      text: result,
      changed: changed || result !== rawInput,
      picks,
      warnings
    };
  }

  function hasRemainingWildcard(str, resolveWildcard, warnedMissing) {
    if (!resolveWildcard) return false;
    WILDCARD_RE.lastIndex = 0;
    let m;
    while ((m = WILDCARD_RE.exec(str)) !== null) {
      const name = String(m[1] || '').trim();
      if (name && !warnedMissing.has(name)) return true;
    }
    return false;
  }

  return {
    createRng,
    hasDynamicSyntax,
    parseChoiceBlock,
    expandDynamicPrompt,
    normalizeWildcardLines
  };
});
