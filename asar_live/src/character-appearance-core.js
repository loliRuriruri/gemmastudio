'use strict';

// Character appearance core: finds the characters a Korean request names and their Danbooru appearance
// tags, with no Electron, files or network of its own. Gemma Studio's main.js and the Imagination Studio
// Anima engine both call it; the host passes in what lives outside (the character index it built from its
// CSV files, the writer model, the online lookup, the success cache, the pilot catalog, fcdb).
//
//   const core = require('./character-appearance-core');
//   const index = core.buildIndex({ mainCsv, extras: [{ name: 'fcdb-characters.csv', text }], generalTags });
//   const looks = await core.findAppearance(request, { limit: 3 }, { index, lookupOnline, successStore, ... });
//
// tests/prompt/appearance-golden.test.cjs pins main.js and this module to one record.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CharacterAppearanceCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  const inNode = typeof module === 'object' && module.exports && typeof require === 'function';
  let loaded = null;
  function libs() {
    if (!loaded) {
      loaded = inNode
        ? {
          PromptExtractor: require('./prompt-extractor'),
          CharacterProfiles: require('./character-profiles'),
          PromptSearch: require('./prompt-search')
        }
        : { PromptExtractor: root.PromptExtractor, CharacterProfiles: root.CharacterProfiles, PromptSearch: root.PromptSearch };
    }
    return loaded;
  }

  // ===== fcdb: local appearance text (GS-48 / GS-51) =====
  // GS-48b: 의상 추출에 섞여 들어오는 작품명·일반어를 막는다
  const FCDB_BLOCKLIST = new Set([
    'nier_automata', 'goddess_of_victory_nikke', 'street_fighter', 'azur_lane',
    'genshin_impact', 'honkai_star_rail', 'honkai_impact', 'girls_frontline',
    'blue_archive', 'arknights', 'fate_grand_order', 'kantai_collection',
    'league_of_legends', 'overwatch', 'valorant', 'apex_legends', 'dota',
    'final_fantasy', 'kingdom_hearts', 'resident_evil', 'silent_hill',
    'the_last_of_us', 'house_of_the_dragon', 'game_of_thrones',
    'original', 'original_character', 'oc',
    'hair', 'long_hair', 'short_hair', 'medium_hair',
    'big_breasts', 'small_breasts',
    'character', 'female', 'anime', 'style'
  ]);

  function fcdbKeyAliases(raw) {
    const base = String(raw || '').trim().toLowerCase();
    if (!base) return [];
    const out = [];
    const add = (v) => {
      const s = String(v || '').trim().toLowerCase();
      if (s && out.indexOf(s) < 0) out.push(s);
    };
    // 1) 원본
    add(base);
    // 2) 언더스코어 → 공백, 공백 → 언더스코어
    add(base.replace(/_/g, ' ').replace(/\s+/g, ' '));
    add(base.replace(/\s+/g, '_'));
    // 3) 괄호 앞부분만 ("gentildonna (umamusume)" / "ganyu_(genshin_impact)" → "gentildonna" / "ganyu")
    const noParen = base.replace(/\([^)]*\)/g, ' ').replace(/[_\s]+/g, ' ').trim();
    if (noParen) {
      add(noParen);
      add(noParen.replace(/\s+/g, '_'));
    }
    return out;
  }

  function fcdbLookup(map, tag) {
    if (!map || !tag) return null;
    for (const key of fcdbKeyAliases(tag)) {
      const hit = map.get(key);
      if (hit && hit.length) return hit;
    }
    return null;
  }

  function fcdbLookupWithMeta(map, tag) {
    if (!map || !tag) return null;
    for (const key of fcdbKeyAliases(tag)) {
      const hit = map.get(key);
      if (hit && hit.length) {
        return { key, traits: hit, meta: map._meta?.get(key) || null };
      }
    }
    return null;
  }

  function fcdbTraitsFromText(text) {
    const out = [];
    const push = (t) => {
      const s = String(t || '').trim().toLowerCase()
        .replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
      if (s.length < 2 || s.length > 34) return;
      if (!/^[a-z0-9_]+$/.test(s)) return;
      if (FCDB_BLOCKLIST.has(s)) return;
      if (out.indexOf(s) < 0) out.push(s);
    };

    // ── 머리색: "머리색 white" / "머리색 platinum blonde"
    //   주의: 머리 "길이" 정보는 fcdb 에 없다. long_hair 같은 추측을 넣지 않는다.
    const hair = /머리색\s+([a-z][a-z\s]*?)(?=[.]|\s*가슴|\s*엉덩이|\s*의상|$)/i.exec(text);
    if (hair) {
      const c = hair[1].trim().toLowerCase().replace(/\s+/g, '_');
      if (/^[a-z0-9_]+$/.test(c)) push(c + '_hair');
    }

    // ── 가슴
    const breast = /가슴\s+(very large|large|medium|small)/i.exec(text);
    if (breast) {
      const size = breast[1].toLowerCase().replace(/\s+/g, '_');
      if (size === 'small') push('flat_chest');
      else if (size === 'medium') push('medium_breasts');
      else if (size === 'large') push('large_breasts');
      else push('huge_breasts');
    }

    // ── 엉덩이
    const ass = /엉덩이\s+(very large|large|medium|small)/i.exec(text);
    if (ass) {
      const size = ass[1].toLowerCase().replace(/\s+/g, '_');
      if (size === 'large' || size === 'very_large') push('wide_hips');
    }

    // ── 의상: "의상: a, b, c"  — 출신/머리색/가슴/엉덩이 앞에서만 자른다
    const outfit = /의상\s*[:：]\s*([\s\S]*?)(?=\s*(?:출신|머리색|가슴|엉덩이)|$)/i.exec(text);
    if (outfit) {
      for (const p of outfit[1].split(',')) {
        const s = p.trim();
        if (s.length < 3 || s.length > 34) continue;
        if (!/^[a-z][a-z\s_-]*$/i.test(s)) continue;
        if (s.split(/\s+/).length > 5) continue;
        push(s.replace(/-/g, '_'));
        if (out.length >= 10) break;
      }
    }

    return out.slice(0, 10);
  }

  function addFcdbCsv(map, csv) {
    for (const line of csv.split(/\r?\n/)) {
      if (!line.trim()) continue;
      // CSV 필드 분해
      const fields = [];
      let cur = '';
      let q = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (q && line[i + 1] === '"') { cur += '"'; i += 1; }
          else q = !q;
        } else if (ch === ',' && !q) { fields.push(cur); cur = ''; }
        else cur += ch;
      }
      fields.push(cur);
      if (fields.length < 4) continue;
      const tag = String(fields[0] || '').trim().toLowerCase();
      if (!tag) continue;
      const raw = String(fields[3] || '').replace(/^"|"$/g, '');
      const traits = fcdbTraitsFromText(raw);
      if (!traits.length) continue;
      // GS-51: 공백/언더스코어/괄호제거 별칭을 모두 등록한다.
      //   단부루 태그는 언더스코어 형식이라 원본 키만으로는 절대 매칭되지 않았다.
      for (const alias of fcdbKeyAliases(tag)) {
        if (!map.has(alias)) map.set(alias, traits);
        if (!map._meta) map._meta = new Map();
        if (!map._meta.has(alias)) {
          const wMatch = /\]\s*([^\n]+?)\s*출신(?=[.\s]|$)/i.exec(raw);
          map._meta.set(alias, { workRaw: wMatch ? wMatch[1].trim() : '', workLower: wMatch ? wMatch[1].trim().toLowerCase() : '' });
        }
      }
    }
    return map;
  }

  // ===== Character index =====
  // The danbooru character CSV plus extra CSVs (fcdb, characters-extra), danbooru rows first.
  //   extras: [{ name, text }] in order, each the first non-empty copy of that file the host found.
  function mergeIndexCsv(mainCsv, extras, log) {
    let csv = String(mainCsv || '');
    for (const item of extras || []) {
      const name = item && item.name;
      const extra = item && item.text;
      if (!extra) continue;
      // GS-52: 기존(danbooru) 태그를 먼저 넣어 우선권을 준다.
      //   buildCharacterIndex 는 중복 키를 count 로 정리하므로
      //   새 파일은 뒤에 붙이기만 하면 danbooru 가 자연스럽게 우선한다.
      const seen = new Set();
      for (const line of csv.split(/\r?\n/)) {
        const k = line.split(',')[0].trim().toLowerCase();
        if (k) seen.add(k);
      }
      const keep = [];
      for (const line of extra.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const k = line.split(',')[0].trim().toLowerCase();
        if (!k || seen.has(k)) continue;
        seen.add(k);
        keep.push(line);
      }
      if (keep.length) {
        csv += '\n' + keep.join('\n');
        if (typeof log === 'function') log('[GS-52] appearance index +' + keep.length + ' from ' + name);
      }
    }
    return csv;
  }

  // The character index matchCharacterNames uses.
  //   mainCsv: danbooru-characters.csv; extras: [{ name, text }]; generalTags: general tag CSV text.
  function buildIndex(input = {}) {
    const csv = mergeIndexCsv(input.mainCsv, input.extras, input.log);
    return libs().PromptExtractor.buildCharacterIndex(csv, input.generalTags || '');
  }

  // ===== Request text =====
  // Spans of the request that name a picture, a sign or a quote rather than a person in the scene.
  function referenceZones(text) {
    const input = String(text || '');
    const zones = [];
    const quoteRe = /"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’/g;
    let match;
    while ((match = quoteRe.exec(input))) {
      zones.push({ start: match.index, end: match.index + match[0].length });
    }
    const posterRe = /(?:가|이)\s+([\s\S]{1,80}?)(?:을|를)\s*(?:그린|그려진)/g;
    while ((match = posterRe.exec(input))) {
      const start = match.index + match[0].indexOf(match[1]);
      zones.push({ start, end: start + match[1].length });
    }
    const signRe = /([가-힣A-Za-z0-9_]{1,24})(?:라는|이라고)/g;
    while ((match = signRe.exec(input))) {
      zones.push({ start: match.index, end: match.index + match[1].length });
    }
    const mediaNounRe = /(?:^|[\s,.'“"(])([가-힣A-Za-z0-9_]{1,24}(?:\s+[가-힣A-Za-z0-9_]{1,16})?)\s*(?:의\s+)?(?:포스터|초상화|액자|간판|스티커|브로마이드|태피스트리|배너|벽화)/g;
    while ((match = mediaNounRe.exec(input))) {
      const captured = String(match[1] || '').trim();
      if (!captured) continue;
      const words = captured.split(/\s+/);
      let target = captured;
      if (words.length === 2 && /(?:에는|에|은|는|이|가|와|과|들|랑|하고)$/.test(words[0])) {
        target = words[1];
      }
      if (!target || /(?:에는|에|은|는|이|가|와|과|들)$/.test(target)) continue;
      const matchStart = match.index + match[0].indexOf(captured);
      const start = target === captured ? matchStart : matchStart + captured.lastIndexOf(target);
      zones.push({ start, end: start + target.length });
    }
    const insideMediaClauseRe = /(?:포스터|그림|사진|액자|간판|화면|배너|벽화)\s*(?:안|속|위)?(?:에|에는|에서)?\s*([\s\S]{1,40}?)(?:가|이)\s*(?:그려져|그려진|담겨|묘사|나와|보이|적혀|쓰여)/g;
    while ((match = insideMediaClauseRe.exec(input))) {
      const start = match.index + match[0].indexOf(match[1]);
      zones.push({ start, end: start + match[1].length });
    }
    const insideMediaModifierRe = /(?:포스터|그림|사진|액자|간판|화면|배너|벽화)\s*(?:안|속|위)(?:의|에|에는|에서)?\s*([가-힣A-Za-z0-9_]{1,24}(?:\s+[가-힣A-Za-z0-9_]{1,16})?)/g;
    while ((match = insideMediaModifierRe.exec(input))) {
      const captured = String(match[1] || '').trim();
      if (!captured) continue;
      const start = match.index + match[0].indexOf(captured);
      zones.push({ start, end: start + captured.length });
    }
    return zones;
  }

  // Character aliases (category 4 of prompt-search's alias table, or aliasList) found in the request.
  function mergeAliasMentions(korean, named, aliasList) {
    const found = Array.isArray(named) ? named.slice() : [];
    const hay = String(korean || '').toLowerCase();
    const source = aliasList === undefined ? libs().PromptSearch.ALIASES : aliasList;
    const aliases = Array.isArray(source)
      ? source.filter(item => item && item.category === 4 && item.alias)
      : [];
    const ranked = aliases.slice().sort((a, b) => String(b.alias).length - String(a.alias).length);
    const taken = [];
    for (const alias of ranked) {
      const needle = String(alias.alias).toLowerCase();
      if (needle.length < 2) continue;
      const at = hay.indexOf(needle);
      if (at < 0) continue;
      const end = at + needle.length;
      if (taken.some(span => at >= span.at && end <= span.end)) continue;
      taken.push({ at, end });
      if (found.some(item => item && item.tag === alias.canonicalTag)) continue;
      if (found.length >= 6) break;
      found.push({
        tag: alias.canonicalTag,
        name: alias.label || alias.canonicalTag,
        sourceName: alias.alias,
        at,
        end
      });
    }
    return found;
  }

  // Per-subject constraints the request states (hair, glasses, "no hat") applied to the looks in place.
  function applyExplicitSubjectConstraints(korean, looks) {
    const subjects = (looks || []).map(hit => ({
      subjectId: hit.subjectId || hit.tag,
      name: hit.sourceName || hit.name || '',
      tag: hit.tag || '',
      sourceName: hit.sourceName || hit.name || '',
      sourceSpan: hit.sourceSpan && typeof hit.sourceSpan === 'object' ? hit.sourceSpan : null
    }));
    if (!subjects.length) return [];
    const constraints = libs().CharacterProfiles.parseSubjectConstraints(korean, subjects);
    const defaults = [];
    for (const hit of looks || []) {
      for (const trait of hit.traits || []) {
        const tag = String(trait || '');
        let slot = '';
        if (/_hair$/.test(tag)) slot = 'hairColor';
        else if (/_eyes$/.test(tag)) slot = 'eyeColor';
        else if (/bell$/.test(tag)) slot = 'accessory';
        if (!slot) continue;
        const recorded = (hit.traitSources || []).find(item => item.tag === tag);
        defaults.push({ subjectId: hit.subjectId || hit.tag, slot, canonicalTag: tag, source: recorded ? recorded.source : 'csv-candidate' });
      }
    }
    const applied = libs().CharacterProfiles.applySubjectConstraints({ subjects, constraints, defaults });
    const notes = [];
    for (const row of applied.subjects || []) {
      const hit = (looks || []).find(item => (item.subjectId || item.tag) === row.subjectId);
      if (!hit) continue;
      hit.constraintNotes = {
        keptDefault: row.keptDefault === true,
        excluded: row.excluded || [],
        unresolved: row.unresolved || []
      };
      const explicitValues = [];
      for (const item of row.traits || []) {
        if (item.source !== 'explicit') continue;
        const values = Array.isArray(item.canonicalTag) ? item.canonicalTag : [item.canonicalTag];
        for (const value of values) if (value) explicitValues.push(value);
      }
      hit.explicitTraits = explicitValues;
      const spans = (constraints || []).filter(item => item.subjectId === row.subjectId).map(item => item.sourceSpan).filter(Boolean);
      if (spans.length) hit.sourceSpan = spans.join(', ');
      if (row.unresolved && row.unresolved.length) {
        let traits = (hit.traits || []).filter(tag => !libs().CharacterProfiles.traitMatchesExclusion(tag, row.excluded || []));
        if (row.unresolved.some(item => item.slot === 'hairColor')) traits = traits.filter(tag => !/_hair$/.test(String(tag)));
        if (row.unresolved.some(item => item.slot === 'eyeColor')) traits = traits.filter(tag => !/_eyes$/.test(String(tag)));
        hit.traits = traits.slice(0, 14);
        notes.push({ subjectId: row.subjectId, status: 'unresolved', unresolved: row.unresolved });
        continue;
      }
      const explicitHair = (row.traits || []).filter(item => item.slot === 'hairColor' && item.source === 'explicit' && item.exception !== 'multi-color-hair');
      const multiHair = (row.traits || []).filter(item => item.slot === 'hairColor' && item.exception === 'multi-color-hair');
      const explicitEyes = (row.traits || []).filter(item => item.slot === 'eyeColor' && item.source === 'explicit' && item.canonicalTag !== 'heterochromia');
      const sidedEyes = explicitEyes.filter(item => item.side);
      const added = (row.traits || []).filter(item => item.operation === 'add');
      const clothing = (row.traits || []).filter(item => item.slot === 'clothing' && item.source === 'explicit');
      if (clothing.some(item => item.operation !== 'add')) hit.clothingMode = 'replace';
      else if (clothing.length) hit.clothingMode = 'add';
      let traits = (hit.traits || []).filter(tag => !libs().CharacterProfiles.traitMatchesExclusion(tag, row.excluded || []));
      if (clothing.some(item => item.operation !== 'add')) traits = traits.filter(tag => !libs().CharacterProfiles.isOutfitTag(tag));
      if (explicitHair.length === 1) {
        traits = traits.filter(tag => !/_hair$/.test(String(tag)));
        traits.unshift(explicitHair[0].canonicalTag);
      } else if (multiHair.length) {
        traits = traits.filter(tag => !/_hair$/.test(String(tag)));
        for (const item of multiHair) {
          const values = Array.isArray(item.canonicalTag) ? item.canonicalTag : [item.canonicalTag];
          for (const value of values) if (value && !traits.includes(value)) traits.unshift(value);
        }
      }
      if (sidedEyes.length) {
        traits = traits.filter(tag => !/_eyes$/.test(String(tag)));
        hit.eyeSides = [];
        for (const item of sidedEyes) {
          if (item.canonicalTag && !traits.includes(item.canonicalTag)) traits.unshift(item.canonicalTag);
          hit.eyeSides.push({
            side: item.side,
            tag: item.canonicalTag,
            perspective: item.perspective || 'subject',
            source: item.source || 'explicit'
          });
        }
      } else if (explicitEyes.length === 1) {
        traits = traits.filter(tag => !/_eyes$/.test(String(tag)));
        traits.unshift(explicitEyes[0].canonicalTag);
      }
      for (const item of added.concat(clothing)) {
        const value = item.canonicalTag;
        if (!value || value === 'requested-outfit' || value === 'requested-layer' || value === 'requested-exclusion') continue;
        if (!traits.includes(value)) traits.push(value);
      }
      hit.traits = traits.slice(0, 14);
      notes.push({ subjectId: row.subjectId, keptDefault: row.keptDefault === true, excluded: row.excluded || [] });
    }
    return notes;
  }

  // ===== Lookup =====
  const NO_STORE = Object.freeze({
    readSuccess: () => null,
    readUserEdit: () => null,
    writeSuccess: () => {},
    writeFailure: () => null
  });

  // What the host provides. Everything but index is optional.
  //   index                      buildIndex() result
  //   extractNames(text)         async; the writer model's name list (PromptExtractor.parseCharacterList), [] if none
  //   lookupOnline(tag, name)    async; { hit: { traits, name, copyright } | null, error: '' }
  //   successStore()             { readSuccess, readUserEdit, writeSuccess, writeFailure } (CharacterProfiles.AppearanceStore)
  //   catalogCharacter(tag)      pilot catalog profile { traits, works } or undefined
  //   fcdbEnabled, fcdbIndex()   fcdb on, and its map (addFcdbCsv)
  //   fcdbFallback               fcdb only for a character the online lookup and the saved looks could not give
  //   knownTag(tag)              true for a tag in the tag list: fcdb traits outside it (description words) are left out
  //   referenceZones, mergeAliasMentions, applyConstraints, fcdbLookup: override this module's own
  function withDefaults(io) {
    const given = io || {};
    return {
      index: given.index || libs().PromptExtractor.buildCharacterIndex('', ''),
      extractNames: typeof given.extractNames === 'function' ? given.extractNames : async () => [],
      lookupOnline: typeof given.lookupOnline === 'function' ? given.lookupOnline : async () => ({ hit: null, error: '' }),
      successStore: typeof given.successStore === 'function' ? given.successStore : () => NO_STORE,
      catalogCharacter: typeof given.catalogCharacter === 'function' ? given.catalogCharacter : () => undefined,
      fcdbEnabled: given.fcdbEnabled === true,
      fcdbFallback: given.fcdbFallback === true,
      knownTag: typeof given.knownTag === 'function' ? given.knownTag : null,
      fcdbIndex: typeof given.fcdbIndex === 'function' ? given.fcdbIndex : () => new Map(),
      fcdbLookup: typeof given.fcdbLookup === 'function' ? given.fcdbLookup : fcdbLookup,
      referenceZones: given.referenceZones === undefined ? referenceZones : given.referenceZones,
      mergeAliasMentions: typeof given.mergeAliasMentions === 'function' ? given.mergeAliasMentions : (text, named) => mergeAliasMentions(text, named),
      applyConstraints: typeof given.applyConstraints === 'function' ? given.applyConstraints : applyExplicitSubjectConstraints
    };
  }

  // The characters the request names, each with its appearance tags.
  //   appearanceOptions: { limit (3), pinPolicyVersion (1|2), subjects (RS plan), issues (array, filled in) }
  async function findAppearance(korean, appearanceOptions = {}, hostIo = {}) {
    const { PromptExtractor, CharacterProfiles } = libs();
    const io = withDefaults(hostIo);
    const index = io.index;
    const pinVersion = Number(appearanceOptions.pinPolicyVersion) === 2 ? 2 : 1;
    const limit = Number.isInteger(appearanceOptions.limit) ? appearanceOptions.limit : 3;
    // «tag»는 검색에서 고른 작품이다. 버전 1은 핀이 있으면 다른 이름을 찾지 않는다.
    // 버전 2는 그 인물만 고정하고 나머지 이름을 계속 찾는다.
    const pinned = PromptExtractor.pinnedCharacterTags(korean);
    let named;
    if (Array.isArray(appearanceOptions.subjects) && appearanceOptions.subjects.length) {
      const pinnedTags = new Set(pinned.map(item => item && item.tag).filter(Boolean));
      const pinOnly = pinned.length > 0 && pinVersion !== 2;
      named = appearanceOptions.subjects.map(item => {
        const tag = item.tag || '';
        return {
          tag,
          name: item.name || item.sourceName || '',
          sourceName: item.sourceName || item.name || '',
          subjectId: item.subjectId,
          sourceSpan: item.sourceSpan || null,
          unresolvedAppearance: item.unresolvedAppearance === true || !tag,
          skipCatalog: pinOnly && Boolean(tag) && !pinnedTags.has(tag)
        };
      });
    } else if (pinned.length && pinVersion !== 2) {
      named = pinned;
    } else {
      let lookupText = korean;
      if (typeof io.referenceZones === 'function') {
        const zones = io.referenceZones(korean);
        if (zones.length) {
          const raw = String(korean || '');
          const chars = raw.split('');
          for (const zone of zones) {
            for (let idx = Math.max(0, zone.start); idx < Math.min(chars.length, zone.end); idx += 1) {
              chars[idx] = ' ';
            }
          }
          lookupText = chars.join('');
        }
      }
      named = PromptExtractor.matchCharacterNames(lookupText, index);
      named = PromptExtractor.confirmExtractedCharacters(lookupText, io.mergeAliasMentions(lookupText, named), index);
      if (pinVersion === 2 && pinned.length) named = PromptExtractor.mergeCharacterNames(pinned, named);
      // Short quoted names such as 감우 are in the dictionary. Qwen runs only when
      // nothing matched, so one known character does not add another model call.
      if (!named.length) {
        const extracted = await io.extractNames(lookupText);
        const confirmed = PromptExtractor.confirmExtractedCharacters(lookupText, extracted, index)
          .map(item => {
            const tag = PromptExtractor.resolveCharacterTag(item.tag, index);
            return tag && tag !== item.tag && index.byTag[tag] ? { ...item, tag, name: index.byTag[tag].name } : item;
          });
        named = PromptExtractor.mergeCharacterNames([], confirmed);
      }
    }
    if (!named.some(item => item && item.subjectId)) {
      const planned = CharacterProfiles.planSubjects(named.map(item => ({ name: item.sourceName || item.name, tag: item.tag, sourceSpan: item.sourceSpan })));
      named = named.map((item, index) => ({ ...item, subjectId: planned[index] ? planned[index].subjectId : `s${index + 1}` }));
    }
    const looks = [];
    // GS-48: fcdb 보강이 켜져 있으면 로컬 DB 도 함께 쓴다.
    const useFcdb = io.fcdbEnabled === true;
    const fcdbFallback = useFcdb || io.fcdbFallback === true;
    let fcdbMap = null;
    const fcdb = () => fcdbMap || (fcdbMap = io.fcdbIndex());
    // fcdb hair colours are its words ('light blue' -> light_blue_hair): not a tag, the first colour word that is.
    const knownHair = trait => {
      if (!io.knownTag || io.knownTag(trait) || !/_hair$/.test(trait)) return trait;
      const word = trait.replace(/_hair$/, '').split('_').find(item => io.knownTag(`${item}_hair`));
      return word ? `${word}_hair` : trait;
    };
    // (fcdb also lists the character's own bare name, 'furina': a name, not a look.)
    const fcdbTraits = tag => [...new Set((io.fcdbLookup(fcdb(), tag) || []).map(knownHair))]
      .filter(trait => (!io.knownTag || io.knownTag(trait)) && trait !== String(tag).replace(/_\([^()]*\)$/, ''));
    // Saved looks, also under the bare name an older lookup kept them by (ganyu for ganyu_(genshin_impact)) when
    // their work matches the tag's.
    const readSaved = (store, tag) => {
      const exact = store.readSuccess(tag);
      const bare = String(tag).match(/^(.+?)_\(([^()]+)\)$/);
      if (exact || !bare) return exact;
      const older = store.readSuccess(bare[1]);
      return older && String(older.copyright || '').toLowerCase() === bare[2].toLowerCase() ? older : null;
    };
    for (const character of named.slice(0, Math.max(0, limit))) {
      if (!character.tag) {
        looks.push({
          tag: '',
          subjectId: character.subjectId,
          name: character.name || character.sourceName || '',
          sourceName: character.sourceName || character.name || '',
          sourceSpan: character.sourceSpan || null,
          traits: [],
          unresolvedAppearance: true
        });
        continue;
      }
      if (character.skipCatalog) {
        looks.push({
          tag: character.tag,
          subjectId: character.subjectId,
          name: character.name || character.sourceName || '',
          sourceName: character.sourceName || '',
          sourceSpan: character.sourceSpan || null,
          traits: [],
          unresolvedAppearance: false,
          skipCatalog: true
        });
        continue;
      }
      const known = index.byTag[character.tag];
      const store = io.successStore();
      const saved = readSaved(store, character.tag);
      const userEdit = store.readUserEdit(character.tag);
      const csvProfile = io.catalogCharacter(character.tag);
      const localPlan = CharacterProfiles.resolveAppearanceTraits({
        userProfile: userEdit && userEdit.traits,
        success: saved,
        csv: csvProfile && csvProfile.traits
      });
      let onlineHit = null;
      let appearanceLookupError = '';
      if (localPlan.needsOnline) {
        const online = (await io.lookupOnline(character.tag, known?.name || character.name)) || {};
        onlineHit = online.hit || null;
        appearanceLookupError = onlineHit ? '' : String(online.error || '');
        if (onlineHit) {
          store.writeSuccess(character.tag, {
            traits: onlineHit.traits,
            name: onlineHit.name,
            copyright: onlineHit.copyright || '',
            source: 'success-cache'
          });
        } else {
          store.writeFailure(character.tag);
        }
      }
      const resolved = onlineHit
        ? CharacterProfiles.resolveAppearanceTraits({
          userProfile: userEdit && userEdit.traits,
          success: saved,
          csv: csvProfile && csvProfile.traits,
          online: onlineHit.traits
        })
        : localPlan;
      let hit = null;
      if (resolved.traits.length) {
        hit = {
          tag: character.tag,
          name: known?.name || character.name,
          sourceName: character.sourceName || '',
          sourceSpan: character.sourceSpan || null,
          copyright: (csvProfile && (csvProfile.works || [])[0]) || (saved && saved.copyright) || (onlineHit && onlineHit.copyright) || '',
          traits: resolved.traits,
          traitSources: resolved.sources,
          cache: resolved.cache
        };
        if (resolved.sources.some(item => item.source === 'success-cache' || item.source === 'stale-success-cache')) {
          hit.fromSuccessCache = true;
        }
      }
      if (appearanceLookupError && Array.isArray(appearanceOptions.issues)) {
        appearanceOptions.issues.push({
          tag: character.tag,
          name: known?.name || character.name || character.sourceName || character.tag,
          reason: appearanceLookupError,
          fallback: hit ? 'saved' : (fcdbFallback ? 'fcdb' : 'none')
        });
      }
      if (hit) {
        hit.subjectId = character.subjectId;
        // 단부루 결과가 빈약하면 fcdb 로 뒤를 채운다
        if (useFcdb) {
          const merged = CharacterProfiles.mergeFcdbTraits(hit.traits || [], fcdbTraits(hit.tag), true);
          if (merged.fcdbApplied) {
            hit.traits = merged.traits;
            hit.fcdbFilled = true;
            hit.fcdbExcluded = merged.excluded;
            hit.traitSources = (hit.traitSources || []).concat((merged.added || []).map(tag => ({ tag, source: 'fcdb' })));
          }
        }
        looks.push(hit);
      } else if (fcdbFallback) {
        // 단부루 조회 실패(오프라인 등) → fcdb 만으로 만든다
        const only = CharacterProfiles.mergeFcdbTraits([], fcdbTraits(character.tag), true);
        if (only.traits.length) {
          looks.push({
            tag: character.tag,
            subjectId: character.subjectId,
            name: known?.name || character.name,
            sourceName: character.sourceName || '',
            sourceSpan: character.sourceSpan || null,
            copyright: '',
            traits: only.traits,
            traitSources: (only.added || []).map(tag => ({ tag, source: 'fcdb' })),
            fcdbExcluded: only.excluded,
            fcdbOnly: true
          });
        } else if (Array.isArray(appearanceOptions.subjects) && appearanceOptions.subjects.length) {
          looks.push({
            tag: character.tag,
            subjectId: character.subjectId,
            name: character.name || character.sourceName || '',
            sourceName: character.sourceName || '',
            sourceSpan: character.sourceSpan || null,
            traits: [],
            unresolvedAppearance: true
          });
        }
      } else if (Array.isArray(appearanceOptions.subjects) && appearanceOptions.subjects.length) {
        looks.push({
          tag: character.tag,
          subjectId: character.subjectId,
          name: character.name || character.sourceName || '',
          sourceName: character.sourceName || '',
          sourceSpan: character.sourceSpan || null,
          traits: [],
          unresolvedAppearance: true
        });
      }
    }
    io.applyConstraints(korean, looks);
    if (PromptExtractor.requestsNoClothing(korean)) return PromptExtractor.omitClothingTraits(looks);
    return looks;
  }

  return {
    FCDB_BLOCKLIST,
    fcdbKeyAliases,
    fcdbLookup,
    fcdbLookupWithMeta,
    fcdbTraitsFromText,
    addFcdbCsv,
    mergeIndexCsv,
    buildIndex,
    referenceZones,
    mergeAliasMentions,
    applyExplicitSubjectConstraints,
    findAppearance
  };
});
