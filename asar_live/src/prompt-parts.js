'use strict';

// Record tag, prose, and opaque at the producer. Length and whitespace do not decide the kind.
(function (root) {
  let seq = 0;

  function nextId() {
    seq += 1;
    return `part-${seq}`;
  }

  function part(fields) {
    const source = fields || {};
    const origin = source.origin === 'user' && source.claimedByModel === true ? 'llm' : source.origin;
    return {
      id: source.id || nextId(),
      kind: source.kind,
      scope: source.scope || 'scene',
      origin,
      text: String(source.text == null ? '' : source.text),
      canonicalTag: source.canonicalTag,
      category: source.category,
      weightText: source.weightText,
      sourceSpan: source.sourceSpan,
      sourceRef: source.sourceRef
    };
  }

  function findQuotes(text) {
    const spans = [];
    const input = String(text || '');
    let i = 0;
    while (i < input.length) {
      const ch = input[i];
      if (ch === '"' || ch === '\'' || ch === '“' || ch === '”') {
        const closer = ch === '“' ? '”' : (ch === '”' ? '“' : ch);
        const end = input.indexOf(closer, i + 1);
        if (end > i) {
          spans.push({ start: i, end: end + 1, quote: input.slice(i, end + 1) });
          i = end + 1;
          continue;
        }
      }
      i += 1;
    }
    return spans;
  }

  function maskedPieces(text) {
    const input = String(text || '');
    const quotes = findQuotes(input);
    const covered = [];
    let cursor = 0;
    const pieces = [];
    for (const span of quotes) {
      if (span.start < cursor) continue;
      if (span.start > cursor) pieces.push({ text: input.slice(cursor, span.start), quoted: false, start: cursor });
      pieces.push({ text: span.quote, quoted: true, start: span.start });
      cursor = span.end;
      covered.push(span);
    }
    if (cursor < input.length) pieces.push({ text: input.slice(cursor), quoted: false, start: cursor });
    return pieces;
  }

  function lookupKnown(piece, knownTags) {
    const trimmed = String(piece || '').trim();
    if (!trimmed || !knownTags) return null;
    if (knownTags instanceof Map) return knownTags.get(trimmed) || knownTags.get(trimmed.toLowerCase()) || null;
    return knownTags[trimmed] || knownTags[trimmed.toLowerCase()] || null;
  }

  function splitWeighted(piece) {
    const match = String(piece || '').trim().match(/^\(([^()\n]+):(-?\d+(?:\.\d+)?)\)$/);
    if (!match) return null;
    return { inner: match[1].trim(), weightText: match[2] };
  }

  function piecesFromUser(text, knownTags, scope) {
    const out = [];
    for (const chunk of maskedPieces(text)) {
      if (!chunk.text.trim()) continue;
      if (chunk.quoted) {
        out.push(part({
          kind: 'opaque',
          scope,
          origin: 'user',
          text: chunk.text,
          sourceSpan: { start: chunk.start, end: chunk.start + chunk.text.length, quote: chunk.text }
        }));
        continue;
      }
      const bits = chunk.text.split(',');
      let local = chunk.start;
      for (const bit of bits) {
        const start = local;
        local += bit.length + 1;
        const trimmed = bit.trim();
        if (!trimmed) continue;
        const lead = bit.indexOf(trimmed);
        const span = { start: start + lead, end: start + lead + trimmed.length, quote: trimmed };
        const weighted = splitWeighted(trimmed);
        const probe = weighted ? weighted.inner : trimmed;
        const known = lookupKnown(probe, knownTags)
          || (/^score_\d+$/i.test(probe) ? { canonicalTag: probe.toLowerCase(), category: 5, sourceRef: 'score-tag' } : null);
        if (known) {
          out.push(part({
            kind: 'tag',
            scope,
            origin: 'user',
            text: probe,
            canonicalTag: known.canonicalTag || probe,
            category: known.category,
            weightText: weighted ? weighted.weightText : undefined,
            sourceSpan: span,
            sourceRef: known.sourceRef
          }));
        } else {
          out.push(part({
            kind: 'opaque',
            scope,
            origin: 'user',
            text: trimmed,
            sourceSpan: span
          }));
        }
      }
    }
    return out;
  }

  function collectPromptParts(input) {
    const source = input || {};
    const scope = source.scope || 'scene';
    const parts = [];
    if (source.profile && Array.isArray(source.profile.positive)) {
      for (const tag of source.profile.positive) {
        parts.push(part({
          kind: 'tag',
          scope: 'global',
          origin: 'profile',
          text: tag,
          canonicalTag: String(tag).replace(/ /g, '_'),
          sourceRef: 'anima-profile'
        }));
      }
    }
    if (source.userText) parts.push(...piecesFromUser(source.userText, source.knownTags, scope));
    for (const chip of source.chips || []) {
      parts.push(part({
        kind: 'tag',
        scope: chip.scope || 'scene',
        origin: 'user-chip',
        text: chip.text || chip.canonicalTag,
        canonicalTag: chip.canonicalTag || chip.text,
        category: chip.category,
        weightText: chip.weightText,
        sourceRef: 'chip'
      }));
    }
    for (const item of source.llmParts || []) {
      parts.push(part(Object.assign({}, item, { origin: 'llm', claimedByModel: true })));
    }
    for (const look of source.appearance || []) {
      const subjectScope = look.subjectId ? `subject:${look.subjectId}` : scope;
      for (const trait of look.traits || []) {
        parts.push(part({
          kind: 'tag',
          scope: subjectScope,
          origin: 'appearance',
          text: trait.text || trait.canonicalTag,
          canonicalTag: trait.canonicalTag,
          category: trait.category,
          sourceRef: trait.sourceRef || look.sourceRef || 'appearance'
        }));
      }
    }
    if (source.snaprefCount) {
      parts.push(part({
        kind: 'tag',
        scope: 'scene',
        origin: 'snapref',
        text: String(source.snaprefCount),
        canonicalTag: String(source.snaprefCount),
        sourceRef: 'snapref-count'
      }));
    }
    return parts;
  }

  function excludedScoreTokens(text) {
    const found = [];
    for (const chunk of maskedPieces(text)) {
      if (chunk.quoted) continue;
      const input = chunk.text.replace(/\([^()\n]+:-?\d+(?:\.\d+)?\)/g, ' ');
      const re = /score_\d+/gi;
      let match;
      while ((match = re.exec(input))) {
        const token = match[0].toLowerCase();
        const around = input.slice(Math.max(0, match.index - 16), match.index + match[0].length + 20);
        const excluded = /(?:넣지\s*말|제외|빼)/.test(around) || /(?:without|exclude|do not include|don't include)/i.test(around);
        if (excluded && !found.includes(token)) found.push(token);
      }
    }
    return found;
  }

  // Keep manual quotes, weights, and score tokens. A score the source tells us to leave out is not restored.
  function preservableUserFragments(text, options) {
    const input = String(text || '');
    const excluded = new Set(excludedScoreTokens(input));
    const ignored = new Set(
      (options && Array.isArray(options.ignoreBareScores) ? options.ignoreBareScores : [])
        .map(item => String(item || '').trim().toLowerCase().replace(/ /g, '_'))
        .filter(Boolean)
    );
    const found = [];
    const take = (full) => {
      if (full && !found.includes(full)) found.push(full);
    };
    const hasUnquotedScore = (lower) => found.some(item => !/^["'“”]/.test(item) && item.toLowerCase().includes(lower));
    for (const chunk of maskedPieces(input)) {
      if (chunk.quoted) {
        if (!chunk.text.includes('\n')) take(chunk.text);
        continue;
      }
      chunk.text.replace(/\(([^()\n]+):(-?\d+(?:\.\d+)?)\)/g, (full) => { take(full); return full; });
      chunk.text.replace(/(?:^|[\s,])(score_\d+)(?=$|[\s,)])/gi, (full, token) => {
        const lower = String(token).toLowerCase();
        if (excluded.has(lower) || ignored.has(lower)) return full;
        if (!hasUnquotedScore(lower)) take(token);
        return full;
      });
    }
    return found.join(', ');
  }

  const api = { part, findQuotes, collectPromptParts, piecesFromUser, preservableUserFragments, excludedScoreTokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptParts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
