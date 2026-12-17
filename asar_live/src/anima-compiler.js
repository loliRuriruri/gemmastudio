'use strict';

// Anima final assembly. The same structured parts render again without stacking escapes or quality tags.
(function (root) {
  const PROFILES = {
    base: { id: 'base', positive: ['masterpiece', 'best quality', 'score_7'], dropAutoScore: false, dropAutoQuality: false },
    aesthetic: { id: 'aesthetic', positive: ['masterpiece', 'best quality'], dropAutoScore: true, dropAutoQuality: false },
    turbo: { id: 'turbo', positive: [], dropAutoScore: true, dropAutoQuality: true },
    turbo_b: { id: 'turbo_b', positive: [], dropAutoScore: true, dropAutoQuality: true }
  };
  const AUTO = new Set(['llm', 'profile', 'appearance']);
  const MANUAL = new Set(['user', 'user-chip']);
  const SAFETY_TOKEN = /^(?:safe|sensitive|questionable|nsfw|explicit)$/i;
  const WEIGHTED_SAFETY = /^\((safe|sensitive|questionable|nsfw|explicit):-?\d+(?:\.\d+)?\)$/i;
  const AUTO_QUALITY_TOKEN = /^(?:masterpiece|best quality|good quality|normal quality|high quality|amazing quality|great quality|top quality|highest quality|aesthetic|very aesthetic|best aesthetic|highres|absurdres|incredibly absurdres|ultra detailed|ultra-detailed|highly detailed|extremely detailed|super detailed|hyperdetailed|hyper detailed|intricately detailed|8k|4k|uhd|hdr)$/i;

  function safetyToken(text) {
    const value = String(text || '').trim();
    return SAFETY_TOKEN.test(value) || WEIGHTED_SAFETY.test(value);
  }

  function isQualityToken(part) {
    const key = canonicalKey(part);
    return AUTO_QUALITY_TOKEN.test(key) || /^score_\d+(?:_(?:up|down))?$/i.test(key.replace(/ /g, '_'));
  }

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
    const manualSafety = incoming.some(item => MANUAL.has(item.origin)
      && (safetyToken(item.text) || safetyToken(item.canonicalTag)));
    let list = incoming.filter(item => {
      if (AUTO.has(item.origin) && safetyToken(item.text || item.canonicalTag)) return false;
      const scoreName = canonicalKey(item).replace(/ /g, '_');
      if (item.kind === 'tag' && isScore(item) && excludedScores.has(scoreName) && !MANUAL.has(item.origin)) {
        reasons.push({ action: 'drop-excluded-score', scope: item.scope, text: item.text, origin: item.origin });
        return false;
      }
      if (profile.dropAutoScore && item.kind === 'tag' && isScore(item) && AUTO.has(item.origin)) {
        reasons.push({ action: 'drop-auto-score', scope: item.scope, text: item.text, origin: item.origin });
        return false;
      }
      if (profile.dropAutoQuality && item.kind === 'tag' && isQualityToken(item) && AUTO.has(item.origin)) {
        reasons.push({ action: 'drop-auto-quality', scope: item.scope, text: item.text, origin: item.origin });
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
    if (!manualSafety && policy && SAFETY_TOKEN.test(policy.safety || '')) {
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
    const llmText = kept.filter(item => item.origin === 'llm').map(item => String(item.text || '')).join('\n');
    const visible = llmText
      ? kept.filter(item => {
        if (item.origin === 'user' && item.kind === 'opaque' && item.text && llmText.includes(item.text)) {
          reasons.push({ action: 'drop-duplicate-user-fragment', text: item.text });
          return false;
        }
        return true;
      })
      : kept;
    const ordered = head.concat(visible);
    let text = '';
    // C7: character ranges of each rendered part in the final text, for the inspector's origin colours.
    const marks = [];
    const mark = (item, start, length) => marks.push({ s: start, e: start + length, o: item.origin || '', ...(item.lint ? { l: item.lint } : {}) });
    for (let i = 0; i < ordered.length; i += 1) {
      const item = ordered[i];
      const rendered = item.kind === 'tag' ? renderTag(item, policy) : String(item.text || '').trim();
      if (!rendered) continue;
      if (!text) {
        text = rendered;
        mark(item, 0, rendered.length);
        continue;
      }
      const isProse = item.kind === 'opaque' && item.sourceRef === 'hybrid-prose';
      const prevItem = ordered[i - 1];
      const prevProse = prevItem && prevItem.kind === 'opaque' && prevItem.sourceRef === 'hybrid-prose';
      if (isProse && !prevProse) {
        const cleanHead = text.replace(/[,.\s]+$/, '');
        const sep = /^[A-Z]/.test(rendered) ? '. ' : ', ';
        text = cleanHead + sep + rendered;
      } else if (prevProse && isProse && /[.!?]$/.test(text)) {
        text += ' ' + rendered;
      } else {
        text += ', ' + rendered;
      }
      mark(item, text.length - rendered.length, rendered.length);
    }
    // Trimming before prose may shorten the previous part; clamp each range to the next one.
    const segments = marks.map((m, i) => Object.assign({}, m, { e: Math.min(m.e, i + 1 < marks.length ? marks[i + 1].s : text.length, text.length) }))
      .filter(m => m.e > m.s);
    const notices = [];
    if (profile.dropAutoScore) {
      const manualScore = ordered.find(item => item.kind === 'tag' && isScore(item) && MANUAL.has(item.origin));
      if (manualScore) notices.push(`수동 점수 ${displayTag(manualScore)} 는 Aesthetic 자동 점수와 별도로 유지됩니다.`);
    }
    return { text, parts: ordered, reasons, notices, profile: profile.id, segments };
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
      pieces = pieces.filter(item => !/^score_\d+(?:_(?:up|down))?$/i.test(item) && !/^\(score_\d+(?:_(?:up|down))?:-?\d+(?:\.\d+)?\)$/i.test(item));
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

  const AUTOMATIC_PREFIX = /^(?:masterpiece|best quality|high quality|highres|absurdres|newest|recent|year \d{4}|score_\d+|safe|sensitive|questionable|nsfw|explicit)$/i;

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
    const pieces = [];
    let cursor = 0;
    let i = 0;
    while (i < input.length) {
      const ch = input[i];
      if (ch === '"' || ch === "'" || ch === '“' || ch === '”') {
        const closer = ch === '“' ? '”' : (ch === '”' ? '“' : ch);
        const end = input.indexOf(closer, i + 1);
        if (end > i && !input.slice(i, end + 1).includes('\n')) {
          if (i > cursor) pieces.push({ text: input.slice(cursor, i), quoted: false });
          pieces.push({ text: input.slice(i, end + 1), quoted: true });
          cursor = end + 1;
          i = end + 1;
          continue;
        }
      }
      i += 1;
    }
    if (cursor < input.length) pieces.push({ text: input.slice(cursor), quoted: false });
    for (const chunk of pieces) {
      if (chunk.quoted) {
        take(chunk.text);
        continue;
      }
      chunk.text.replace(/\(([^()\n]+):(-?\d+(?:\.\d+)?)\)/g, (full) => { take(full); return full; });
      chunk.text.replace(/(?:^|[\s,])(score_\d+)(?=$|[\s,)])/gi, (full, token) => { take(token); return full; });
    }
    if (!found.length && input.trim()) found.push(input.trim());
    return found;
  }

  function splitCommaOutsideQuotes(text) {
    const source = String(text || '');
    const parts = [];
    let current = '';
    let quote = '';
    let escape = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quote) {
        current += ch;
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === '“') {
        quote = ch === '“' ? '”' : ch;
        current += ch;
        continue;
      }
      if (ch === '\'' && !(i > 0 && /[A-Za-z0-9]/.test(source[i - 1])) && source.indexOf('\'', i + 1) > i) {
        quote = '\'';
        current += ch;
        continue;
      }
      if (ch === ',') {
        parts.push(current);
        current = '';
        continue;
      }
      current += ch;
    }
    parts.push(current);
    return parts;
  }

  // Drop a comma-piece only when it is exactly the preserved fragment.
  // A longer writer sentence that contains the quote stays intact.
  function dropPreservedFragments(rest, userText) {
    const exact = new Set(preservedFragments(userText).map(item => String(item).trim()).filter(Boolean));
    return splitCommaOutsideQuotes(rest).map(part => part.trim()).filter(part => part && !exact.has(part)).join(', ');
  }

  function dropExcludedScoreTokens(text, excluded) {
    const banned = new Set((excluded || []).map(item => String(item).toLowerCase().replace(/ /g, '_')));
    if (!banned.size) return String(text || '');
    return splitCommaOutsideQuotes(text).map(part => part.trim()).filter(part => {
      if (!part || /["“”']/.test(part) || part.includes(':')) return true;
      return !banned.has(part.toLowerCase().replace(/ /g, '_'));
    }).join(', ');
  }

  function explicitUserQualityTokens(sourceText) {
    const raw = String(sourceText || '');
    if (!raw.trim()) return [];
    const found = [];
    for (const piece of splitCommaOutsideQuotes(raw)) {
      const trimmed = piece.trim();
      if (!trimmed || /["“”']/.test(trimmed) || /^\([^()\n]+:-?\d+(?:\.\d+)?\)$/.test(trimmed)) continue;
      if (/(?:넣지\s*말|제외|빼|\b(?:without|exclude|do not include|don't include)\b)/i.test(trimmed)) continue;
      const norm = trimmed.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      if (AUTO_QUALITY_TOKEN.test(norm) && !found.some(item => item.toLowerCase() === norm.toLowerCase())) {
        found.push(norm.toLowerCase());
      }
    }
    return found;
  }

  const ANIMA_SINGLE_COUNT = /^(?:1girl|1boy|1other)$/i;
  const ANIMA_MULTI_COUNT = /^(?:[2-9]|6\+|multiple)[ _]?(?:girls?|boys?|others?)$|^two[ _]characters$/i;
  const ANIMA_ANY_COUNT = /^(?:solo|1girl|1boy|1other|(?:[2-9]|6\+|multiple)[ _]?(?:girls?|boys?|others?)|two[ _]characters)$/i;
  // Words writer models add that say nothing to Anima ('detailed', 'anime style', a bare 'eyes' or 'hair'); only
  // the whole tag is matched, so 'detailed background' or 'blue eyes' stay.
  const LLM_FILLER = /^(?:detailed|anime|anime style|anime art|anime art style|anime illustration|illustration style|art style|ears|eyes|hair|face|body|skin|beautiful|stunning|aesthetic)$/i;
  const USER_PHOTO_REQUEST = /(?:실사|사진풍|포토|보케|아웃포커싱|피사계\s*심도|심도\s*얕|렌즈\s*플레어|색보정|컬러\s*그레이딩|필름\s*그레인|색수차|\b(?:photorealistic|hyperrealistic|dslr|bokeh|shallow depth of field|depth of field|lens flare|colou?r grading|film grain|chromatic aberration|raw photo)\b)/i;
  const LLM_PHOTO_NOISE = /^(?:(?:warm|cool|golden|cinematic|soft|subtle|natural|rich|vibrant|muted|dramatic)\s+)*(?:colou?r grading|shallow depth of field|depth of field|lens flare(?:\s+from\s+(?:the\s+)?sun)?|bokeh|film grain|chromatic aberration|photorealistic|hyperrealistic|dslr|raw photo)$/i;
  const USER_MULTI_PEOPLE = /(?:둘이|둘이서|두\s*(?:사람|명|인물|소녀|소년)|세\s*(?:사람|명)|네\s*(?:사람|명)|다섯\s*(?:사람|명)|여러\s*(?:사람|명)|함께|같이|커플|(?:남자|남성|남친|남자친구|여자|여성|여친|여자친구|애인|연인|상대|파트너)\s*(?:와|과|랑|이랑|하고|한테|에게)|\b(?:2girls|2boys|3girls|3boys|multiple[ _]girls|multiple[ _]boys|two\s+(?:characters|girls|boys|people)|hetero|yuri|yaoi|with\s+(?:a\s+)?(?:man|boy|woman|girl|partner))\b)/i;
  // A man named as the other person (남자와, 남성과, with a man): the prompt gets 1boy when the writer left it out.
  const USER_MALE_PARTNER = /(?:남자|남성|남친|남자친구|아저씨|오빠)\s*(?:와|과|랑|이랑|하고|한테|에게)|\bwith\s+(?:a\s+)?(?:man|boy)\b/i;
  const USER_FEMALE_PARTNER = /(?:여자|여성|여친|여자친구)\s*(?:와|과|랑|이랑|하고|한테|에게)|\bwith\s+(?:a\s+)?(?:woman|girl)\b/i;
  // Nudity or a sexual act asked for; with an nsfw/explicit rating the writer's cover-ups are dropped unless asked.
  const USER_BARE_REQUEST = /전신\s*누드|누드|전라|나체|알몸|벌거|옷\s*(?:을|를)?\s*(?:다\s*)?벗|탈의|섹스|성관계|성교|정상위|후배위|기승위|삽입|펠라|오럴|파이즈리|\b(?:nude|naked|sex|vaginal|anal|missionary|doggystyle|fellatio|paizuri|intercourse)\b/i;
  const USER_COVER_REQUEST = /김이|김\s*(?:서린|오르|나는)|수증기|증기|안개|거품|비누|수건|타월|모자이크|검열|가림|\b(?:steam|mist|fog|foam|bubbles?|towel|censor\w*)\b/i;
  const LLM_COVER = /\b(?:steam\w*|mist|misty|fog|foggy|foam|bubbles?|towel|censor\w*|light rays|god rays|sunbeams?|light beams?)\b/i;

  function normTagText(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/\\([()])/g, '$1')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function splitHybridLlmPieces(text) {
    const out = [];
    for (const rawPiece of splitCommaOutsideQuotes(text)) {
      const piece = rawPiece.trim();
      if (!piece) continue;
      if (/^["'“].*["'”]$/.test(piece) || /^\([^()\n]+:-?\d+(?:\.\d+)?\)$/.test(piece)) {
        out.push(piece);
        continue;
      }
      const splitBoundary = piece.match(/^([^.!?]+?)\.\s+([A-Z][\s\S]+)$/);
      if (splitBoundary) {
        const head = splitBoundary[1].trim();
        const tail = splitBoundary[2].trim();
        const headWords = head.split(/\s+/).filter(Boolean);
        if (head && tail && headWords.length <= 5 && !/\b(?:is|are|was|were|she|he|they)\b/i.test(head)) {
          out.push(head);
          out.push(tail);
          continue;
        }
      }
      out.push(piece);
    }
    return out;
  }

  // The writer model sometimes drops the commas ('1girl solo furina genshin impact stage spotlight'): the run is then one
  // piece of prose the linter never checks. With a tag lookup, a run of at least four words with no sentence words
  // or punctuation is split at known tags, longest first (up to four words), when they hold two thirds of its words.
  const RUN_ON_SENTENCE_WORD = /\b(?:a|an|the|is|are|was|were|be|of|in|on|at|to|from|with|and|or|but|her|his|their|its|she|he|they|it|this|that|while|into|under|over|by|for)\b/i;
  function splitRunOnTagPieces(pieces, lookup) {
    if (typeof lookup !== 'function') return pieces;
    const known = phrase => {
      try { const hit = lookup(phrase); return !!(hit && hit.tag); } catch { return false; }
    };
    const out = [];
    for (const piece of pieces) {
      const words = String(piece || '').trim().split(/\s+/).filter(Boolean);
      if (words.length < 4 || /[.!?:;"“”()\[\]{}<>]/.test(piece) || RUN_ON_SENTENCE_WORD.test(piece)) {
        out.push(piece);
        continue;
      }
      const split = [];
      let loose = [];
      let covered = 0;
      for (let i = 0; i < words.length;) {
        let size = Math.min(4, words.length - i);
        while (size > 0 && !known(words.slice(i, i + size).join(' '))) size -= 1;
        if (!size) {
          loose.push(words[i]);
          i += 1;
          continue;
        }
        if (loose.length) split.push(loose.join(' '));
        loose = [];
        split.push(words.slice(i, i + size).join(' '));
        covered += size;
        i += size;
      }
      if (loose.length) split.push(loose.join(' '));
      if (covered * 3 >= words.length * 2 && split.length >= 3) out.push(...split);
      else out.push(piece);
    }
    return out;
  }

  function isProseSentencePiece(piece) {
    const trimmed = String(piece || '').trim();
    const outsideQuotes = trimmed.replace(/"[^"\n]*"|“[^”\n]*”/g, '""');
    if (!trimmed || outsideQuotes.startsWith('@') || outsideQuotes.includes('_')) return false;
    if (/^["'“].*["'”]$/.test(trimmed) || /^\([^()\n]+:-?\d+(?:\.\d+)?\)$/.test(trimmed)) return false;
    if (/["“][^"”\n]+["”]/.test(trimmed)) return true;
    if (/[.!?]$/.test(trimmed) || /\.\s+[A-Za-z]/.test(trimmed)) return true;
    const words = outsideQuotes.split(/\s+/).filter(Boolean);
    if (words.length >= 6) return true;
    const hasProseGrammar = /\b(?:is|are|was|were|feels|seems|looks|casts|casting|lapping|circling|enjoying|draped|wearing|relaxing|resting|she|he|her|his|their|they|while|in the distance)\b/i.test(outsideQuotes);
    return words.length >= 4 && hasProseGrammar;
  }

  function collectAppearanceDedupKeys(appearance) {
    const exactKeys = new Set();
    const bareCharKeys = new Set();
    for (const look of Array.isArray(appearance) ? appearance : []) {
      for (const trait of (look && Array.isArray(look.traits) ? look.traits : [])) {
        const raw = typeof trait === 'string' ? trait : (trait && (trait.canonicalTag || trait.text));
        const key = normTagText(raw);
        if (!key) continue;
        exactKeys.add(key);
        if (trait && trait.category === 4) {
          const parenAt = key.indexOf(' (');
          if (parenAt > 0) bareCharKeys.add(key.slice(0, parenAt).trim());
        }
      }
    }
    return { exactKeys, bareCharKeys };
  }

  function isAppearanceProseDebris(piece, hasAppearance) {
    if (!hasAppearance) return false;
    const norm = normTagText(piece).replace(/[.!?]+$/, '').trim();
    if (/^(?:(?:horse|animal|cat|fox|wolf|rabbit|dog)\s+ears(?:\s+and\s+(?:horse\s+)?tail)?|ears\s+and\s+tail)(?:\s+(?:are\s+)?visible)?$/i.test(norm)) {
      return true;
    }
    return /^(?:brown|black|blonde|white|silver|blue|red|pink|green|purple)\s+hair\s+and\s+(?:[a-z]+\s+)*eyes$/i.test(norm);
  }

  // Post-conversion tag linter (B4). Checks LLM-written tags against the local Danbooru DB through an
  // injected lookup: aliases become canonical tags, artist tags get '@', literal parentheses are marked for
  // escaping, character/series/artist tags move ahead of general tags, and tags missing from the DB or with
  // few posts are reported. Unknown tags are kept: they may be short natural-language phrases.
  const LINT_WEAK_BELOW = 50;
  const LINT_RANK = { 4: 0, 3: 1, 1: 2 };
  function lintLlmSceneParts(items, lookup) {
    const report = { checked: 0, weakBelow: LINT_WEAK_BELOW, aliases: [], artists: [], escaped: [], unknown: [], weak: [], reordered: false };
    for (const item of items) {
      if (!item || item.kind !== 'tag' || item.origin !== 'llm' || item.weightText) continue;
      const raw = String(item.canonicalTag || item.text || '').trim();
      if (!raw || /^score_\d+/i.test(raw)) continue;
      let hit = null;
      try { hit = lookup(raw); } catch { hit = null; }
      report.checked += 1;
      const before = displayTag(item);
      if (!hit || !hit.tag) {
        item.lint = 'unknown';
        report.unknown.push(before);
        continue;
      }
      const display = String(hit.tag).replace(/_/g, ' ');
      if (hit.alias) report.aliases.push({ from: before.replace(/^@/, ''), to: display });
      item.category = Number(hit.category) || 0;
      if (item.category === 1) {
        if (!raw.startsWith('@')) report.artists.push(display);
        item.text = '@' + display;
        item.canonicalTag = '@' + hit.tag;
      } else {
        item.text = display;
        item.canonicalTag = hit.tag;
      }
      if (/[()]/.test(display)) {
        item.characterParen = true;
        report.escaped.push(display);
      }
      if (Number(hit.count) < LINT_WEAK_BELOW) {
        item.lint = 'weak';
        report.weak.push({ tag: display, count: Number(hit.count) || 0 });
      }
    }
    const rank = item => (item && item.kind === 'tag' && item.origin === 'llm' && Object.prototype.hasOwnProperty.call(LINT_RANK, item.category)) ? LINT_RANK[item.category] : 3;
    const sorted = items.map((item, index) => ({ item, index })).sort((a, b) => (rank(a.item) - rank(b.item)) || (a.index - b.index)).map(entry => entry.item);
    report.reordered = sorted.some((item, index) => item !== items[index]);
    items.splice(0, items.length, ...sorted);
    return report;
  }

  function assembleConvertedAnima(input) {
    const source = input || {};
    const profile = profileOf(source);
    const partsApi = root.PromptParts || require('./prompt-parts');
    const excludedScores = partsApi.excludedScoreTokens(source.sourceText || '');
    const explicitQuality = profile.dropAutoQuality ? explicitUserQualityTokens(source.sourceText || '') : [];
    const userTokenNorms = new Set(
      splitCommaOutsideQuotes(source.userText || '')
        .map(part => normTagText(part))
        .filter(Boolean)
    );
    const missingExplicitQuality = explicitQuality.filter(item => !userTokenNorms.has(item));
    const peeled = peelAutomaticPrefix(source.llmText || '');
    const withoutScores = dropExcludedScoreTokens(peeled.rest, excludedScores);
    const filteredPieces = splitRunOnTagPieces(splitHybridLlmPieces(withoutScores), source.tagLookup).filter(part => {
      if (!part) return false;
      if (safetyToken(part)) return false;
      const norm = normTagText(part);
      if (profile.dropAutoScore && /^score_\d+(?:_(?:up|down))?$/i.test(norm.replace(/ /g, '_'))) return false;
      if (profile.dropAutoQuality && AUTO_QUALITY_TOKEN.test(norm)) return false;
      return true;
    }).join(', ');
    const manualSafetyTokens = splitCommaOutsideQuotes(source.sourceText || '').map(part => part.trim()).filter(safetyToken);
    const mergedUserParts = [source.userText || '', ...missingExplicitQuality];
    for (const token of manualSafetyTokens) {
      if (!mergedUserParts.some(item => String(item).toLowerCase().includes(token.toLowerCase()))) {
        mergedUserParts.push(token);
      }
    }
    const mergedUserText = mergedUserParts.filter(Boolean).join(', ');
    const rest = dropPreservedFragments(filteredPieces, mergedUserText);

    const allowPhotoTerms = USER_PHOTO_REQUEST.test(source.sourceText || '');
    const adultRating = /^(?:nsfw|explicit)$/i.test(String(source.safety || ''));
    const dropCovers = adultRating && USER_BARE_REQUEST.test(source.sourceText || '') && !USER_COVER_REQUEST.test(source.sourceText || '');
    const appearanceList = Array.isArray(source.appearance) ? source.appearance : [];
    const { exactKeys: appExact, bareCharKeys: appBare } = collectAppearanceDedupKeys(appearanceList);
    const hasAppearance = appExact.size > 0;

    const llmCountTags = [];
    const llmSceneParts = [];
    const llmProseParts = [];
    // The writer's pieces in the order it wrote them (natural grammar).
    const llmOrder = [];
    const llmRaw = new Map();  // part -> the writer's own text (tags are kept lower-cased)
    const userHasToken = norm => userTokenNorms.has(norm);

    for (const piece of splitHybridLlmPieces(rest)) {
      const trimmed = piece.trim();
      if (!trimmed) continue;
      if (/^["'“].*["'”]$/.test(trimmed) || /["“][^"”\n]+["”]/.test(trimmed) || /^\([^()\n]+:-?\d+(?:\.\d+)?\)$/.test(trimmed)) {
        llmSceneParts.push(partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'llm', text: trimmed }));
        llmOrder.push(llmSceneParts[llmSceneParts.length - 1]); llmRaw.set(llmSceneParts[llmSceneParts.length - 1], trimmed);
        continue;
      }
      if (!/^score_\d+(?:_(?:up|down))?$/i.test(trimmed) && /^[a-z0-9-]+_\d+[a-z0-9_-]*$/i.test(trimmed) && !ANIMA_ANY_COUNT.test(normTagText(trimmed))) {
        llmSceneParts.push(partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'llm', text: trimmed }));
        llmOrder.push(llmSceneParts[llmSceneParts.length - 1]); llmRaw.set(llmSceneParts[llmSceneParts.length - 1], trimmed);
        continue;
      }
      const normNoPunct = normTagText(trimmed).replace(/[.!?]+$/, '').trim();
      if (!allowPhotoTerms && LLM_PHOTO_NOISE.test(normNoPunct)) continue;
      if (LLM_FILLER.test(normNoPunct)) continue;
      if (dropCovers && LLM_COVER.test(normNoPunct)) continue;
      if (isAppearanceProseDebris(trimmed, hasAppearance)) continue;
      if (isProseSentencePiece(trimmed)) {
        llmProseParts.push(partsApi.part({
          kind: 'opaque',
          scope: 'scene',
          origin: 'llm',
          text: trimmed,
          sourceRef: 'hybrid-prose'
        }));
        llmOrder.push(llmProseParts[llmProseParts.length - 1]); llmRaw.set(llmProseParts[llmProseParts.length - 1], trimmed);
        continue;
      }
      const norm = normTagText(trimmed);
      if (!norm) continue;
      if (ANIMA_ANY_COUNT.test(norm)) {
        const canonicalCount = norm.replace(/ /g, '_');
        llmCountTags.push(partsApi.part({
          kind: 'tag',
          scope: 'scene',
          origin: 'llm',
          text: norm,
          canonicalTag: canonicalCount
        }));
        continue;
      }
      if (appExact.has(norm) || appBare.has(norm) || userHasToken(norm)) continue;
      const canonical = /^score_\d+$/i.test(norm.replace(/ /g, '_'))
        ? norm.replace(/ /g, '_')
        : norm.replace(/ /g, '_');
      llmSceneParts.push(partsApi.part({
        kind: 'tag',
        scope: 'scene',
        origin: 'llm',
        text: norm,
        canonicalTag: canonical
      }));
      llmOrder.push(llmSceneParts[llmSceneParts.length - 1]); llmRaw.set(llmSceneParts[llmSceneParts.length - 1], trimmed);
    }

    const singleCounts = new Set();
    let hasMultiCount = source.snapRefTwoCharacters === true || USER_MULTI_PEOPLE.test(source.sourceText || '');
    const snapCountNorm = normTagText(source.snaprefCount);
    if (snapCountNorm) {
      if (ANIMA_MULTI_COUNT.test(snapCountNorm)) hasMultiCount = true;
      else if (ANIMA_SINGLE_COUNT.test(snapCountNorm)) singleCounts.add(snapCountNorm);
    }
    for (const item of llmCountTags) {
      const n = normTagText(item.text);
      if (ANIMA_MULTI_COUNT.test(n)) hasMultiCount = true;
      else if (ANIMA_SINGLE_COUNT.test(n)) singleCounts.add(n);
    }
    if (USER_MALE_PARTNER.test(source.sourceText || '') && !llmCountTags.some(item => /boys?$/.test(normTagText(item.text)))) {
      llmCountTags.push(partsApi.part({ kind: 'tag', scope: 'scene', origin: 'llm', text: '1boy', canonicalTag: '1boy', sourceRef: 'count-guard' }));
      singleCounts.add('1boy');
    }
    if (USER_FEMALE_PARTNER.test(source.sourceText || '') && !llmCountTags.some(item => /^(?:[2-9]|6\+|multiple)[ _]?girls?$/i.test(normTagText(item.text)))) {
      const singleGirlIdx = llmCountTags.findIndex(item => normTagText(item.text) === '1girl');
      if (singleGirlIdx >= 0) {
        llmCountTags[singleGirlIdx] = partsApi.part({ kind: 'tag', scope: 'scene', origin: 'llm', text: '2girls', canonicalTag: '2girls', sourceRef: 'count-guard' });
      } else {
        llmCountTags.push(partsApi.part({ kind: 'tag', scope: 'scene', origin: 'llm', text: '2girls', canonicalTag: '2girls', sourceRef: 'count-guard' }));
      }
      singleCounts.delete('1girl');
      hasMultiCount = true;
    }
    if (singleCounts.size > 1) hasMultiCount = true;

    const keptCountTags = llmCountTags.filter(item => !(hasMultiCount && normTagText(item.text) === 'solo'));
    if (!hasMultiCount && appearanceList.length === 1 && singleCounts.size === 1) {
      const hasSolo = keptCountTags.some(item => normTagText(item.text) === 'solo') || userHasToken('solo');
      if (!hasSolo) {
        const firstSingleIdx = keptCountTags.findIndex(item => ANIMA_SINGLE_COUNT.test(normTagText(item.text)));
        const soloPart = partsApi.part({
          kind: 'tag',
          scope: 'scene',
          origin: 'llm',
          text: 'solo',
          canonicalTag: 'solo',
          sourceRef: 'count-guard'
        });
        if (firstSingleIdx >= 0) keptCountTags.splice(firstSingleIdx + 1, 0, soloPart);
        else keptCountTags.push(soloPart);
      }
    }

    const tagLint = typeof source.tagLookup === 'function' ? lintLlmSceneParts(llmSceneParts, source.tagLookup) : null;
    const dialect = animaDialect(source.dialect);
    const isProseLikeUnknownTag = text => {
      const trimmed = String(text || '').trim();
      const words = trimmed.split(/\s+/).filter(Boolean);
      if (words.length >= 4) return true;
      return words.length >= 2 && /\b(?:is|are|was|were|be|being|a|an|the|in|on|at|to|from|with|over|under|by|for|of|while|through|overlooking|rising|performing|standing|sitting|holding|wearing|looking)\b/i.test(trimmed);
    };
    // Phrases the tag DB does not know ('performing on stage', 'joyful expression') are the writer's words, not
    // tags: tag leaves prose-like phrases out (and keeps tagLint.unknown aligned), hybrid moves prose-like phrases
    // into the closing sentence while keeping clean 2-3 word scene tags, natural keeps its sentences.
    // (Only when the caller names the grammar: the multi-person shared scene keeps its tags as they are.)
    if (tagLint && source.dialect && dialect !== 'natural') {
      const phrases = llmSceneParts.filter(item => item.kind === 'tag' && item.lint === 'unknown'
        && isProseLikeUnknownTag(item.text)
        && !AUTO_QUALITY_TOKEN.test(normTagText(item.text)));
      if (phrases.length) {
        const droppedSet = new Set(phrases.map(item => String(item.text || '').trim().toLowerCase()));
        llmSceneParts.splice(0, llmSceneParts.length, ...llmSceneParts.filter(item => !phrases.includes(item)));
        if (dialect === 'tag' && Array.isArray(tagLint.unknown)) {
          tagLint.unknown = tagLint.unknown.filter(u => !droppedSet.has(String(u || '').trim().toLowerCase()));
        }
        if (dialect === 'hybrid') {
          const words = phrases.map(item => String(item.text || '').trim()).join(', ');
          llmProseParts.push(partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'llm', text: words.charAt(0).toUpperCase() + words.slice(1) + '.', sourceRef: 'hybrid-prose' }));
        }
      }
    }
    if (dialect === 'tag') llmProseParts.length = 0;

    const baseParts = partsApi.collectPromptParts({
      profile,
      llmParts: [],
      appearance: source.appearance,
      chips: source.chips,
      snaprefCount: source.snaprefCount,
      knownTags: source.knownTags,
      userText: mergedUserText
    });
    const frontParts = [];
    const snapParts = [];
    const appParts = [];
    for (const p of baseParts) {
      if (p.origin === 'appearance') appParts.push(p);
      else if (p.origin === 'snapref') snapParts.push(p);
      else frontParts.push(p);
    }
    // Natural: the quality and rating tags, then sentences. Counts and looks are the writer's words there; a
    // character its sentences do not name is said first as 'Furina from Genshin Impact with white hair.'.
    if (dialect === 'natural') {
      // The writer's words in its own order (a writer that lists words anyway gets them joined into sentences),
      // each sentence starting with a capital and the last one closed.
      const words = llmOrder.filter(item => llmSceneParts.includes(item) || llmProseParts.includes(item))
        .filter(item => !(item.kind === 'tag' && (item.category === 4 || item.category === 3)))
        .map(item => String(llmRaw.get(item) || item.text || '').trim()).filter(Boolean);
      let body = '';
      for (const piece of words) body = !body ? piece : (/[.!?]$/.test(body) ? `${body} ${piece}` : (/^[A-Z][a-z]/.test(piece) ? `${body}. ${piece}` : `${body}, ${piece}`));
      if (body && !/[.!?]$/.test(body)) body += '.';
      body = body.replace(/(^|[.!?]\s+)([a-z])/g, (m, gap, letter) => gap + letter.toUpperCase());
      const proseParts = body ? [partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'llm', text: body, sourceRef: 'hybrid-prose' })] : [];
      const identities = [];
      const bodyLower = body.toLowerCase();
      for (const item of naturalIdentities(appearanceList)) {
        if (!bodyLower.includes(item.name.toLowerCase())) {
          identities.push(partsApi.part({ kind: 'opaque', scope: 'scene', origin: 'appearance', text: item.sentence, sourceRef: 'hybrid-prose' }));
        } else if (item.looks && item.looks.length) {
          const missingLooks = item.looks.filter(t => !bodyLower.includes(t.toLowerCase()));
          if (missingLooks.length) {
            const workPart = item.work && !bodyLower.includes(item.work.toLowerCase()) ? ` from ${item.work}` : '';
            identities.push(partsApi.part({
              kind: 'opaque',
              scope: 'scene',
              origin: 'appearance',
              text: `${item.name}${workPart} has ${missingLooks.join(', ')}.`,
              sourceRef: 'hybrid-prose'
            }));
          }
        }
      }
      return Object.assign(compileAnimaParts(frontParts.concat(snapParts).concat(identities).concat(proseParts),
        Object.assign({}, source, { excludedScores })), { peeled: peeled.peeled, excludedScores, tagLint, dialect });
    }
    const orderedInput = frontParts
      .concat(snapParts)
      .concat(keptCountTags)
      .concat(appParts)
      .concat(llmSceneParts)
      .concat(llmProseParts);
    return Object.assign(compileAnimaParts(orderedInput, Object.assign({}, source, { excludedScores })), { peeled: peeled.peeled, excludedScores, tagLint, dialect });
  }

  // Prompt grammar of an Anima prompt: tag (Danbooru tags only), hybrid (tags, then at most a sentence or two for
  // what tags cannot say; the default) or natural (quality and rating tags, then sentences).
  const ANIMA_DIALECTS = ['tag', 'hybrid', 'natural'];
  function animaDialect(value) {
    const key = String(value || '').trim().toLowerCase();
    return ANIMA_DIALECTS.includes(key) ? key : 'hybrid';
  }

  // 'furina_(genshin_impact)' with white_hair -> { name: 'Furina', sentence: 'Furina from Genshin Impact with white hair.' }
  function naturalIdentities(appearance) {
    const words = tag => String(tag || '').replace(/^@/, '').replace(/_/g, ' ').replace(/\\/g, '').trim();
    const title = text => text.replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
    const out = [];
    for (const look of Array.isArray(appearance) ? appearance : []) {
      const traits = (look && Array.isArray(look.traits) ? look.traits : []).map(trait => (typeof trait === 'string' ? { canonicalTag: trait } : trait || {}));
      const character = traits.find(trait => trait.category === 4);
      if (!character) continue;
      const match = words(character.canonicalTag || character.text).match(/^(.+?)(?:\s*\(([^()]+)\))?$/);
      const name = title(match[1]);
      const workTrait = traits.find(trait => trait.category === 3);
      const work = match[2] ? title(match[2]) : (workTrait ? title(words(workTrait.canonicalTag || workTrait.text)) : '');
      const looks = traits.filter(trait => trait.category !== 4 && trait.category !== 3).map(trait => words(trait.canonicalTag || trait.text)).filter(Boolean);
      out.push({ name, work, looks, sentence: `${name}${work ? ` from ${work}` : ''}${looks.length ? ` with ${looks.join(', ')}` : ''}.` });
    }
    return out;
  }

  // ---- Detail expansion: presentation details added after the writer, drawn anew for each conversion ----
  // Balanced adds 2, creative 4 on Turbo and 6 otherwise, strict none: light, angle, depth and air only (never a
  // subject, garment, object, action, place, time or weather). A detail is drawn from what fits the scene (night,
  // day, dusk, indoors, outdoors) and a slot is skipped when the prompt already says it (any lighting, any angle
  // or framing, any blur). Nothing that hides a body (steam, light rays) and no photo terms the compiler drops.
  // Without a nonce it adds nothing, so a recorded conversion compiles as before.
  const DETAIL_SCENE = [
    ['night', /\b(?:night|night sky|midnight|moon|full moon|crescent moon|moonlight|starry sky|stars|fireworks)\b/],
    ['dusk', /\b(?:sunset|sunrise|dusk|dawn|twilight|evening|golden hour|orange sky)\b/],
    ['day', /\b(?:day|daytime|morning|noon|afternoon|sunlight|blue sky|clear sky|sunny|daylight)\b/],
    ['indoor', /\b(?:indoors|room|bedroom|kitchen|bathroom|classroom|library|office|cafe|restaurant|bar|shop|hallway|corridor|church|stage|train interior|living room)\b/],
    ['outdoor', /\b(?:outdoors|street|road|alley|forest|beach|ocean|sea|field|park|mountain|garden|rooftop|city|river|lake|meadow|onsen|sky|shore)\b/],
    ['wet', /\b(?:rain|raining|underwater|snow|snowing|fog|foggy|storm)\b/],
    ['water', /\b(?:onsen|bath|bathing|bathtub|bathroom|shower|showering|pool|hot spring|partially submerged|wading|swimming|wet)\b/],
    ['sex', /\b(?:sex|vaginal|anal|missionary|doggystyle|cowgirl position|fellatio|paizuri|hetero)\b/]
  ];
  // A bare body in the prompt; with an nsfw/explicit rating the details then show skin, not cover it.
  const DETAIL_BARE = /\b(?:nude|naked|completely nude|topless|bottomless|nipples|pussy|sex|vaginal|anal|missionary|doggystyle|fellatio|paizuri)\b/;
  const DETAIL_STATED = {
    lighting: /\b(?:lighting|backlighting|backlit|sidelighting|sunlight|sunbeam|moonlight|candlelight|lamplight|spotlight|neon|glow|glowing|light rays|light particles|rim light|chiaroscuro|shadow|shade|silhouette|dappled)\b/,
    angle: /\b(?:from (?:above|below|side|behind)|dutch angle|pov|profile|upper body|lower body|cowboy shot|full body|portrait|close-up|wide shot|feet out of frame|head out of frame|straight-on|from outside|from inside)\b/,
    depth: /\b(?:blurry|blurred|bokeh|depth of field|defocused)\b/,
    accent: /\b(?:sparkle|light particles|floating hair|wind|glint|shine)\b/
  };
  // Korean framing and angle words in the request (and camera or pose picks the host wrote into it).
  const DETAIL_SOURCE_ANGLE = /전신|상반신|하반신|반신|클로즈업|얼굴\s*위주|바스트\s*샷|카우보이\s*샷|위에서|아래에서|올려다|내려다|옆모습|뒷모습|정면|측면|시점|앵글|각도|구도|부감|앙각|로우\s*앵글|하이\s*앵글/;
  const DETAIL_CATALOG = [
    { slot: 'lighting', tag: 'backlighting' },
    { slot: 'lighting', tag: 'rim lighting' },
    { slot: 'lighting', tag: 'sidelighting' },
    { slot: 'lighting', tag: 'dappled sunlight', needs: ['day'], avoid: ['wet', 'indoor', 'night'] },
    { slot: 'source', tag: 'sunlight', needs: ['day'], avoid: ['wet', 'night'] },
    { slot: 'source', tag: 'moonlight', needs: ['night'], avoid: ['indoor'] },
    { slot: 'source', tag: 'lamplight', needs: ['night', 'indoor'], any: true },
    { slot: 'angle', tag: 'from side' },
    { slot: 'angle', tag: 'from below' },
    { slot: 'angle', tag: 'from above' },
    { slot: 'angle', tag: 'dutch angle', modes: ['creative'] },
    { slot: 'depth', tag: 'blurry background' },
    { slot: 'depth', tag: 'blurry foreground', modes: ['creative'], clothed: true },
    { slot: 'accent', tag: 'light particles', clothed: true },
    { slot: 'accent', tag: 'sparkle', clothed: true },
    { slot: 'accent', tag: 'wet skin', needs: ['water'], bare: true },
    { slot: 'accent', tag: 'water drop', needs: ['water'], bare: true },
    { slot: 'accent', tag: 'shiny skin', bare: true },
    { slot: 'accent', tag: 'sweat', needs: ['sex'], bare: true },
    { slot: 'accent', tag: 'collarbone', bare: true },
    { slot: 'accent', tag: 'floating hair', avoid: ['indoor'] },
    { slot: 'accent', tag: 'wind', avoid: ['indoor', 'wet'] },
    { slot: 'accent', tag: 'glint' }
  ];
  const DETAIL_SLOTS = {
    balanced: ['lighting', 'accent'],
    creative: ['lighting', 'depth', 'angle', 'accent', 'source', 'accent']
  };

  function detailRandom(nonce) {  // mulberry32 seeded from the nonce text
    let h = 1779033703;
    for (const ch of String(nonce)) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), h = (h << 13) | (h >>> 19);
    let a = h >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  //   text: the compiled prompt, sourceText: the request, fidelity ('strict'|'balanced'|'creative'), profile, nonce
  function proposeDetails(input) {
    const source = input || {};
    const fidelity = String(source.fidelity || 'balanced');
    if (!source.nonce || !DETAIL_SLOTS[fidelity]) return [];
    const text = String(source.text || '').toLowerCase().replace(/\\([()])/g, '$1').replace(/_/g, ' ');
    const sourceText = String(source.sourceText || '');
    const scene = new Set(DETAIL_SCENE.filter(([, re]) => re.test(text)).map(([name]) => name));
    const stated = new Set(Object.keys(DETAIL_STATED).filter(slot => DETAIL_STATED[slot].test(text)));
    if (stated.has('lighting')) stated.add('source');
    if (DETAIL_SOURCE_ANGLE.test(sourceText)) stated.add('angle');
    const bare = /^(?:nsfw|explicit)$/i.test(String(source.safety || '')) && DETAIL_BARE.test(text);
    const isTurbo = /^turbo/.test(String(source.profile || ''));
    const slots = DETAIL_SLOTS[fidelity].slice(0, fidelity === 'creative' && isTurbo ? 4 : undefined);
    const rand = detailRandom(source.nonce);
    const taken = new Set();
    const picked = [];
    for (const slot of slots) {
      if (stated.has(slot)) continue;
      const options = DETAIL_CATALOG.filter(item => item.slot === slot && !taken.has(item.tag)
        && !(item.modes && !item.modes.includes(fidelity))
        && !(item.bare && !bare) && !(item.clothed && bare)
        && !(item.avoid || []).some(name => scene.has(name))
        && (!item.needs || (item.any ? item.needs.some(name => scene.has(name)) : item.needs.every(name => scene.has(name))))
        && !new RegExp(`\\b${item.tag}\\b`).test(text));
      if (!options.length) continue;
      const choice = options[Math.floor(rand() * options.length)];
      taken.add(choice.tag);
      picked.push(choice.tag);
    }
    return picked;
  }

  function routeAssembly(kind, animaText, originalText) {
    if (kind !== 'anima') return { text: String(originalText || ''), bypassed: true, kind };
    return { text: String(animaText || ''), bypassed: false, kind: 'anima' };
  }

  const api = {
    PROFILES,
    compileAnimaParts,
    peelAutomaticPrefix,
    dropExcludedScoreTokens,
    dropPreservedFragments,
    assembleConvertedAnima,
    selectNegative,
    compileAppearanceOnly,
    escapeCharacterParens,
    displayTag,
    proposeDetails,
    routeAssembly,
    ANIMA_DIALECTS,
    animaDialect,
    naturalIdentities
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AnimaCompiler = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
