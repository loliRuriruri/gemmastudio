'use strict';

// Anima final assembly. The same structured parts render again without stacking escapes or quality tags.
(function (root) {
  const PROFILES = {
    base: { id: 'base', positive: ['masterpiece', 'best quality', 'score_7'], dropAutoScore: false },
    aesthetic: { id: 'aesthetic', positive: ['masterpiece', 'best quality'], dropAutoScore: true },
    turbo: { id: 'turbo', positive: ['masterpiece', 'best quality', 'score_7'], dropAutoScore: false }
  };
  const AUTO = new Set(['llm', 'profile', 'appearance']);
  const MANUAL = new Set(['user', 'user-chip']);

  function profileOf(policy) {
    const id = String(policy && policy.profile || 'base');
    return PROFILES[id] || PROFILES.base;
  }

  function displayTag(part) {
    const raw = String(part.canonicalTag || part.text || '').trim();
    if (/^score_\d+$/i.test(raw)) return raw.toLowerCase();
    return raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function canonicalKey(part) {
    return displayTag(part).toLowerCase();
  }

  function isScore(part) {
    return /^score_\d+$/i.test(canonicalKey(part).replace(/ /g, '_'));
  }

  function escapeCharacterParens(text) {
    const plain = String(text || '').replace(/\\([()])/g, '$1');
    return plain.replace(/[()]/g, mark => `\\${mark}`);
  }

  function renderTag(part, policy) {
    let text = displayTag(part);
    const artistQualifier = String(part.canonicalTag || '').startsWith('@') && /[()]/.test(text);
    const confirmedCharacter = part.category === 4 || part.characterParen === true || artistQualifier;
    if (policy && policy.escapeCharacters !== false && confirmedCharacter && /[()]/.test(text)) {
      text = escapeCharacterParens(text);
    }
    if (part.weightText) return `(${text}:${part.weightText})`;
    if (text.startsWith('@')) return text;
    return text;
  }

  function compileAnimaParts(parts, policy) {
    const profile = profileOf(policy);
    const reasons = [];
    const excludedScores = new Set((policy && policy.excludedScores || []).map(item => String(item).toLowerCase().replace(/ /g, '_')));
    const incoming = Array.isArray(parts) ? parts.map(item => Object.assign({}, item)) : [];
    let list = incoming.filter(item => {
      const scoreName = canonicalKey(item).replace(/ /g, '_');
      if (item.kind === 'tag' && isScore(item) && excludedScores.has(scoreName) && !MANUAL.has(item.origin)) {
        reasons.push({ action: 'drop-excluded-score', scope: item.scope, text: item.text, origin: item.origin });
        return false;
      }
      if (profile.dropAutoScore && item.kind === 'tag' && isScore(item) && AUTO.has(item.origin)) {
        reasons.push({ action: 'drop-auto-score', scope: item.scope, text: item.text, origin: item.origin });
        return false;
      }
      return true;
    });
    const kept = [];
    const seen = new Map();
    for (const item of list) {
      if (item.kind !== 'tag') {
        kept.push(item);
        continue;
      }
      const key = `${item.scope || 'scene'}|${canonicalKey(item)}`;
      if (!seen.has(key)) {
        seen.set(key, kept.length);
        kept.push(item);
        continue;
      }
      const at = seen.get(key);
      const previous = kept[at];
      const previousManual = MANUAL.has(previous.origin);
      const nextManual = MANUAL.has(item.origin);
      if (nextManual && !previousManual) {
        reasons.push({ action: 'prefer-manual', scope: item.scope, text: item.text, replaced: previous.text });
        kept[at] = item;
      } else {
        reasons.push({ action: 'dedupe', scope: item.scope, text: item.text, kept: previous.text });
      }
    }
    const present = new Set(kept.filter(item => item.kind === 'tag').map(item => `${item.scope || 'scene'}|${canonicalKey(item)}`));
    const head = [];
    for (const tag of profile.positive) {
      if (excludedScores.has(String(tag).toLowerCase().replace(/ /g, '_'))) continue;
      const keys = [`global|${tag}`, `scene|${tag}`];
      if (keys.some(key => present.has(key))) continue;
      head.push({
        id: `profile-${tag}`,
        kind: 'tag',
        scope: 'global',
        origin: 'profile',
        text: tag,
        canonicalTag: tag.replace(/ /g, '_')
      });
      reasons.push({ action: 'add-profile', text: tag });
    }
    if (policy && policy.safety && /^(safe|sensitive|nsfw|explicit)$/.test(policy.safety)) {
      const safetyKey = `global|${policy.safety}`;
      const already = kept.some(item => item.kind === 'tag' && canonicalKey(item) === policy.safety);
      if (!already && !present.has(safetyKey)) {
        head.push({
          id: `safety-${policy.safety}`,
          kind: 'tag',
          scope: 'global',
          origin: 'profile',
          text: policy.safety,
          canonicalTag: policy.safety,
          sourceRef: 'safety-setting'
        });
        reasons.push({ action: 'add-safety', text: policy.safety });
      }
    }
    const ordered = head.concat(kept);
    const text = ordered.map(item => (item.kind === 'tag' ? renderTag(item, policy) : item.text)).filter(Boolean).join(', ');
    const notices = [];
    if (profile.dropAutoScore) {
      const manualScore = ordered.find(item => item.kind === 'tag' && isScore(item) && MANUAL.has(item.origin));
      if (manualScore) notices.push(`수동 점수 ${displayTag(manualScore)} 는 Aesthetic 자동 점수와 별도로 유지됩니다.`);
    }
    return { text, parts: ordered, reasons, notices, profile: profile.id };
  }

  function selectNegative(input) {
    const source = input || {};
    const profile = profileOf(source);
    const user = String(source.userNegative == null ? '' : source.userNegative);
    const converted = String(source.convertedNegative == null ? '' : source.convertedNegative).trim();
    if (source.useConverted !== true || !converted) {
      return { text: user, source: 'user' };
    }
    let pieces = converted.split(',').map(item => item.trim()).filter(Boolean);
    if (profile.dropAutoScore) {
      pieces = pieces.filter(item => !/^score_\d+$/i.test(item) && !/^\(score_\d+:-?\d+(?:\.\d+)?\)$/i.test(item));
    }
    if (!pieces.length) return { text: user, source: 'user' };
    return { text: pieces.join(', '), source: 'converted' };
  }

  // appearance-only uses the same compiler. The display block is not a prompt sentence.
  function compileAppearanceOnly(input) {
    const source = input || {};
    const partsApi = root.PromptParts || (typeof require === 'function' ? require('./prompt-parts') : null);
    const parts = partsApi.collectPromptParts({
      userText: source.userText,
      knownTags: source.knownTags,
      appearance: source.appearance,
      profile: profileOf(source),
      scope: source.scope || 'scene'
    });
    const compiled = compileAnimaParts(parts, source);
    return Object.assign({}, compiled, { rawBlockUsedAsPrompt: false });
  }

  const AUTOMATIC_PREFIX = /^(?:masterpiece|best quality|high quality|highres|absurdres|newest|recent|year \d{4}|score_\d+|safe|sensitive|nsfw|explicit)$/i;

  function peelAutomaticPrefix(text) {
    let rest = String(text || '').trim();
    const peeled = [];
    while (rest && !rest.startsWith('"') && !rest.startsWith("'")) {
      const comma = rest.indexOf(',');
      const piece = (comma < 0 ? rest : rest.slice(0, comma)).trim();
      if (!AUTOMATIC_PREFIX.test(piece)) break;
      peeled.push(piece);
      rest = comma < 0 ? '' : rest.slice(comma + 1).trim();
    }
    return { peeled, rest };
  }

  function preservedFragments(text) {
    const input = String(text || '');
    const found = [];
    const take = (full) => {
      if (full && !found.includes(full)) found.push(full);
    };
    input.replace(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”/g, (full) => { take(full); return full; });
    input.replace(/\(([^()\n]+):(-?\d+(?:\.\d+)?)\)/g, (full) => { take(full); return full; });
    input.replace(/(?:^|[\s,])(score_\d+)(?=$|[\s,)])/gi, (full, token) => { take(token); return full; });
    if (!found.length && input.trim()) found.push(input.trim());
    return found;
  }

  // A fragment already copied into the model text stays once, as the structured user part.
  function dropPreservedFragments(rest, userText) {
    let text = String(rest || '');
    for (const fragment of preservedFragments(userText)) {
      let guard = 0;
      while (text.includes(fragment) && guard < 8) {
        const at = text.indexOf(fragment);
        const beforeOk = at === 0 || /[\s,]/.test(text[at - 1]);
        const afterAt = at + fragment.length;
        const afterOk = afterAt >= text.length || /[\s,.]/.test(text[afterAt]);
        if (!beforeOk || !afterOk) break;
        text = `${text.slice(0, at)} ${text.slice(afterAt)}`;
        guard += 1;
      }
    }
    return text.replace(/[ \t]*,[ \t]*/g, ', ').replace(/(?:,\s*){2,}/g, ', ').replace(/^\s*,\s*|\s*,\s*$/g, '').replace(/[ \t]{2,}/g, ' ').trim();
  }

  function dropExcludedScoreTokens(text, excluded) {
    const banned = new Set((excluded || []).map(item => String(item).toLowerCase().replace(/ /g, '_')));
    if (!banned.size) return String(text || '');
    return String(text || '').split(',').map(part => part.trim()).filter(part => {
      if (!part || /["“”']/.test(part) || part.includes(':')) return true;
      return !banned.has(part.toLowerCase().replace(/ /g, '_'));
    }).join(', ');
  }

  function assembleConvertedAnima(input) {
    const source = input || {};
    const partsApi = root.PromptParts || require('./prompt-parts');
    const excludedScores = partsApi.excludedScoreTokens(source.sourceText || '');
    const peeled = peelAutomaticPrefix(source.llmText || '');
    const withoutScores = dropExcludedScoreTokens(peeled.rest, excludedScores);
    const rest = dropPreservedFragments(withoutScores, source.userText || '');
    const llmParts = rest ? [{ kind: 'opaque', scope: 'scene', text: rest }] : [];
    const parts = partsApi.collectPromptParts({
      profile: profileOf(source),
      llmParts,
      appearance: source.appearance,
      chips: source.chips,
      snaprefCount: source.snaprefCount,
      knownTags: source.knownTags,
      userText: source.userText || ''
    });
    return Object.assign(compileAnimaParts(parts, Object.assign({}, source, { excludedScores })), { peeled: peeled.peeled, excludedScores });
  }

  function routeAssembly(kind, animaText, originalText) {
    if (kind !== 'anima') return { text: String(originalText || ''), bypassed: true, kind };
    return { text: String(animaText || ''), bypassed: false, kind: 'anima' };
  }

  const api = {
    PROFILES,
    compileAnimaParts,
    peelAutomaticPrefix,
    assembleConvertedAnima,
    selectNegative,
    compileAppearanceOnly,
    escapeCharacterParens,
    displayTag,
    routeAssembly
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AnimaCompiler = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
