'use strict';

// Local character and artist adapters, appearance priority, and per-person constraints.
// This file does not call Danbooru or ComfyUI.
(function (root) {
  const fs = typeof require === 'function' ? require('fs') : null;
  const path = typeof require === 'function' ? require('path') : null;
  const crypto = typeof require === 'function' ? require('crypto') : null;

  const BODY_OR_FRAMING = new Set([
    'breasts', 'large_breasts', 'medium_breasts', 'small_breasts', 'huge_breasts', 'flat_chest',
    'wide_hips', 'ass', 'thighs', 'navel', 'midriff', 'collarbone', 'cleavage',
    'cowboy_shot', 'upper_body', 'full_body', 'portrait', 'solo', '1girl', '1boy', '2girls'
  ]);
  const HAIR_LENGTH = new Set(['long_hair', 'very_long_hair', 'short_hair', 'medium_hair', 'absurdly_long_hair']);

  function parseCsv(text) {
    const source = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quoted) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 1; }
          else quoted = false;
        } else field += ch;
        continue;
      }
      if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch !== '\r') field += ch;
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(item => item.some(cell => String(cell).trim() !== ''));
  }

  function headerIndex(header, required) {
    const map = {};
    header.forEach((name, index) => { map[String(name || '').trim()] = index; });
    const missing = required.filter(name => map[name] == null);
    return { map, missing };
  }

  function cell(row, map, name) {
    const index = map[name];
    return index == null ? '' : String(row[index] == null ? '' : row[index]).trim();
  }

  function splitTagField(value) {
    return String(value || '').split(',').map(item => item.trim()).filter(Boolean);
  }

  function readTable(csvText, required) {
    const rows = parseCsv(csvText);
    if (!rows.length) return { ok: false, code: 'empty', rows: [] };
    const header = headerIndex(rows[0], required);
    if (header.missing.length) return { ok: false, code: 'bad-header', missing: header.missing, rows: [] };
    const records = [];
    const errors = [];
    const seen = new Set();
    for (let i = 1; i < rows.length; i += 1) {
      const row = rows[i];
      if (row.length < required.length) {
        errors.push({ row: i + 1, code: 'short-row' });
        continue;
      }
      const record = {};
      for (const name of Object.keys(header.map)) record[name] = cell(row, header.map, name);
      const key = record[required[0]];
      if (!key) {
        errors.push({ row: i + 1, code: 'empty-key' });
        continue;
      }
      if (seen.has(key)) errors.push({ row: i + 1, code: 'duplicate-key', key });
      seen.add(key);
      records.push(record);
    }
    return { ok: errors.length === 0, code: errors.length ? 'row-errors' : 'ok', rows: records, errors, header: rows[0] };
  }

  function readCharacterCsv(csvText) {
    const table = readTable(csvText, ['character', 'copyright', 'trigger', 'core_tags', 'count', 'solo_count', 'url']);
    if (!table.rows) return table;
    table.rows = table.rows.map(row => ({
      character: row.character,
      copyright: row.copyright,
      trigger: row.trigger,
      coreTags: splitTagField(row.core_tags).map(tag => tag.replace(/ /g, '_')),
      count: row.count,
      soloCount: row.solo_count,
      url: row.url
    }));
    return table;
  }

  function readArtistCsv(csvText) {
    const table = readTable(csvText, ['artist', 'trigger', 'count', 'url']);
    if (!table.rows) return table;
    table.rows = table.rows.map(row => ({
      artist: row.artist,
      trigger: row.trigger,
      count: row.count,
      url: row.url
    }));
    return table;
  }

  function filterAutomaticTraits(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const kept = [];
    const excluded = [];
    let hairColor = 0;
    let eyeColor = 0;
    for (const raw of list) {
      const tag = String(raw || '').trim();
      if (!tag) continue;
      const reason = BODY_OR_FRAMING.has(tag) ? 'body-or-framing'
        : HAIR_LENGTH.has(tag) ? 'hair-length-filtered'
        : null;
      if (reason) {
        excluded.push({ tag, reason, scope: 'automatic-catalog' });
        continue;
      }
      if (/_hair$/.test(tag) && !HAIR_LENGTH.has(tag)) {
        hairColor += 1;
        if (hairColor > 1) {
          excluded.push({ tag, reason: 'extra-hair-color' });
          continue;
        }
      }
      if (/_eyes$/.test(tag)) {
        eyeColor += 1;
        if (eyeColor > 1) {
          excluded.push({ tag, reason: 'extra-eye-color' });
          continue;
        }
      }
      if (kept.length >= 14) {
        excluded.push({ tag, reason: 'cap-14' });
        continue;
      }
      kept.push({
        canonicalTag: tag,
        evidenceKind: 'csv-candidate',
        sourceRef: 'local-csv'
      });
    }
    return { traits: kept, excluded };
  }

  function profileFromCharacter(row) {
    const filtered = filterAutomaticTraits(row.coreTags || []);
    return {
      character: row.character,
      works: row.copyright ? [row.copyright] : [],
      traits: filtered.traits,
      defaultOutfit: [],
      variants: [],
      revision: row.revision || '',
      excluded: filtered.excluded
    };
  }

  const PRIORITY = ['explicit', 'user-profile', 'reviewed-local', 'success-cache', 'csv-candidate', 'stale-success-cache', 'online'];

  function mergeSlot(slot, sources) {
    const list = (Array.isArray(sources) ? sources : []).filter(item => item && item.slot === slot && PRIORITY.includes(item.source));
    if (!list.length) return { slot, status: 'missing' };
    const topName = PRIORITY.find(name => list.some(item => item.source === name));
    const topItems = list.filter(item => item.source === topName);
    const distinct = [];
    for (const item of topItems) {
      if (!distinct.some(kept => kept.value === item.value)) distinct.push(item);
    }
    if (distinct.length > 1) return { slot, status: 'unresolved', values: distinct };
    const top = distinct[0];
    return { slot, status: 'set', value: top.value, source: top.source, frequency: top.frequency };
  }

  const APPEARANCE_SUCCESS_FRESH_MS = 7 * 24 * 60 * 60 * 1000;

  function appearanceSlot(tag) {
    const name = String(tag || '');
    if (HAIR_LENGTH.has(name)) return '';
    if (/_hair$/.test(name)) return 'hairColor';
    if (/_eyes$/.test(name)) return 'eyeColor';
    return '';
  }

  function appearanceTagList(value) {
    const list = Array.isArray(value) ? value : [];
    return list.map(item => (typeof item === 'string' ? item : (item && item.canonicalTag))).filter(Boolean);
  }

  function successCacheLayer(record, now, validMs) {
    if (!record || !Array.isArray(record.traits) || !record.traits.length) return null;
    const stored = Date.parse(record.storedAt || '');
    const dated = Number.isFinite(stored);
    const ageMs = dated ? Math.max(0, now - stored) : null;
    const stale = record.stale === true || !dated || ageMs > validMs;
    const filtered = filterAutomaticTraits(appearanceTagList(record.traits));
    const tags = filtered.traits.map(item => item.canonicalTag);
    if (!tags.length) return null;
    return {
      source: stale ? 'stale-success-cache' : 'success-cache',
      tags,
      ageMs,
      stale
    };
  }

  // Local layers fill slots first. Online only fills a color slot that is still empty,
  // or the whole look when every local layer is empty. A fresh success cache outranks CSV.
  function resolveAppearanceTraits(input) {
    const source = input || {};
    const now = source.now == null ? Date.now() : Number(source.now);
    const validMs = source.validMs == null ? APPEARANCE_SUCCESS_FRESH_MS : Number(source.validMs);
    const layers = [];
    const addLayer = (name, tags) => {
      const list = appearanceTagList(tags);
      if (list.length) layers.push({ source: name, tags: list });
    };
    addLayer('user-profile', source.userProfile);
    addLayer('reviewed-local', source.reviewedLocal);
    const cached = successCacheLayer(source.success, now, validMs);
    if (cached && cached.source === 'success-cache') layers.push(cached);
    addLayer('csv-candidate', source.csv);
    if (cached && cached.source === 'stale-success-cache') layers.push(cached);
    const ordered = ['user-profile', 'reviewed-local', 'success-cache', 'csv-candidate', 'stale-success-cache']
      .map(name => layers.find(item => item.source === name))
      .filter(Boolean);
    const traits = [];
    const sources = [];
    const filled = { hairColor: '', eyeColor: '' };
    for (const layer of ordered) {
      for (const tag of layer.tags) {
        const slot = appearanceSlot(tag);
        if (slot && filled[slot]) continue;
        if (traits.includes(tag)) continue;
        if (slot) filled[slot] = tag;
        traits.push(tag);
        sources.push({ tag, source: layer.source });
      }
    }
    const localCount = traits.length;
    const needsOnline = !filled.hairColor || !filled.eyeColor || localCount === 0;
    if (source.online != null) {
      const onlineTags = appearanceTagList(filterAutomaticTraits(source.online).traits);
      for (const tag of onlineTags) {
        const slot = appearanceSlot(tag);
        if (localCount > 0 && !slot) continue;
        if (slot && filled[slot]) continue;
        if (traits.includes(tag)) continue;
        if (slot) filled[slot] = tag;
        traits.push(tag);
        sources.push({ tag, source: 'online' });
      }
    }
    return {
      traits: traits.slice(0, 14),
      sources,
      filled,
      needsOnline,
      cache: cached ? { ageMs: cached.ageMs, stale: cached.stale, source: cached.source } : null
    };
  }

  class AppearanceStore {
    constructor(file) {
      this.file = file;
      this.data = { successes: {}, userEdits: {} };
      if (fs && file && fs.existsSync(file)) {
        try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.data = { successes: {}, userEdits: {} }; }
      }
      if (!this.data.successes) this.data.successes = {};
      if (!this.data.userEdits) this.data.userEdits = {};
    }

    save() {
      if (!fs || !this.file) return;
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify(this.data));
      fs.renameSync(temporary, this.file);
    }

    readSuccess(key) {
      return this.data.successes[key] || null;
    }

    readUserEdit(key) {
      return this.data.userEdits[key] || null;
    }

    writeSuccess(key, value) {
      const previous = Object.prototype.hasOwnProperty.call(this.data.successes, key) ? this.data.successes[key] : undefined;
      this.data.successes[key] = Object.assign({ storedAt: new Date().toISOString(), stale: false }, value);
      try {
        this.save();
      } catch (error) {
        if (previous === undefined) delete this.data.successes[key];
        else this.data.successes[key] = previous;
        throw error;
      }
    }

    writeFailure(key) {
      return this.readSuccess(key);
    }

    writeUserEdit(key, value) {
      this.data.userEdits[key] = value;
      this.save();
    }
  }

  function sha256File(file) {
    if (!fs || !crypto) return '';
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }

  function activateDataset(activeDir, stagingDir, manifest) {
    if (!fs) return { ok: false, code: 'no-fs' };
    const required = ['sourceUrl', 'sourceRevision', 'upstreamFile', 'localSha256', 'schemaVersion', 'exportPolicyVersion', 'rowCounts', 'categories', 'builtAt', 'licenseLabel', 'coverage'];
    const missing = required.filter(name => manifest[name] == null || manifest[name] === '');
    if (missing.length) return { ok: false, code: 'bad-manifest', missing, activeDir };
    const stagingManifest = path.join(stagingDir, 'manifest.json');
    if (!fs.existsSync(stagingDir)) return { ok: false, code: 'missing-staging', activeDir };
    const verified = verifyStagedCatalog(stagingDir, manifest);
    if (!verified.ok) return Object.assign({ ok: false, activeDir }, verified);
    fs.writeFileSync(stagingManifest, JSON.stringify(manifest, null, 2));
    const next = path.join(path.dirname(activeDir), `${path.basename(activeDir)}-next`);
    let backup = '';
    try {
      fs.rmSync(next, { recursive: true, force: true });
      fs.cpSync(stagingDir, next, { recursive: true });
      if (fs.existsSync(activeDir)) {
        backup = path.join(path.dirname(activeDir), `${path.basename(activeDir)}-previous`);
        fs.rmSync(backup, { recursive: true, force: true });
        fs.renameSync(activeDir, backup);
      }
      fs.renameSync(next, activeDir);
      return { ok: true, activeDir };
    } catch (error) {
      if (backup && !fs.existsSync(activeDir) && fs.existsSync(backup)) {
        try { fs.renameSync(backup, activeDir); } catch { /* the previous tree stays beside the failed replacement */ }
      }
      return { ok: false, code: 'replace-failed', message: String(error && error.message || error), activeDir, previousKept: fs.existsSync(activeDir) };
    }
  }

  function verifyStagedCatalog(stagingDir, manifest) {
    const characterName = 'danbooru_character.pilot.csv';
    const artistName = 'danbooru_artist.pilot.csv';
    const characterPath = path.join(stagingDir, characterName);
    const artistPath = path.join(stagingDir, artistName);
    if (!fs.existsSync(characterPath) || !fs.existsSync(artistPath)) return { ok: false, code: 'missing-csv' };
    const characterBytes = fs.readFileSync(characterPath);
    const artistBytes = fs.readFileSync(artistPath);
    const localSha256 = crypto.createHash('sha256').update(Buffer.concat([characterBytes, artistBytes])).digest('hex');
    if (String(manifest.localSha256 || '').toLowerCase() !== localSha256) return { ok: false, code: 'hash-mismatch', localSha256 };
    const characters = readCharacterCsv(characterBytes.toString('utf8'));
    const artists = readArtistCsv(artistBytes.toString('utf8'));
    if (!characters.ok || !artists.ok) return { ok: false, code: characters.ok ? artists.code : characters.code, errors: (characters.errors || []).concat(artists.errors || []) };
    const counts = manifest.rowCounts || {};
    if (counts.character != null && Number(counts.character) !== characters.rows.length) return { ok: false, code: 'row-count', kind: 'character' };
    if (counts.artist != null && Number(counts.artist) !== artists.rows.length) return { ok: false, code: 'row-count', kind: 'artist' };
    return { ok: true, localSha256 };
  }

  function planSubjects(entries) {
    return (Array.isArray(entries) ? entries : []).map((entry, index) => {
      const item = typeof entry === 'string' ? { name: entry } : (entry || {});
      return {
        subjectId: item.subjectId || `s${index + 1}`,
        slot: index + 1,
        name: String(item.name || ''),
        tag: String(item.tag || ''),
        sourceSpan: item.sourceSpan || null
      };
    });
  }

  const COLOR_RULES = [
    { re: /흰|하얀|백발|은발/, hair: 'white_hair', eyes: 'white_eyes' },
    { re: /빨간|빨강|적발/, hair: 'red_hair', eyes: 'red_eyes' },
    { re: /금발|노란|노랑/, hair: 'blonde_hair', eyes: 'yellow_eyes' },
    { re: /파란|푸른|파랑/, hair: 'blue_hair', eyes: 'blue_eyes' },
    { re: /검은|흑발/, hair: 'black_hair', eyes: 'black_eyes' },
    { re: /초록|녹색|녹발/, hair: 'green_hair', eyes: 'green_eyes' },
    { re: /분홍|핑크/, hair: 'pink_hair', eyes: 'pink_eyes' },
    { re: /보라/, hair: 'purple_hair', eyes: 'purple_eyes' }
  ];

  function colorsIn(text, slot) {
    const found = [];
    const parts = String(text || '').split(/,|，|그리고|와|과/);
    for (const rule of COLOR_RULES) {
      if (slot === 'hairColor' && rule.hair) {
        const hit = parts.some(part => rule.re.test(part) && /머리|발/.test(part) && !/눈/.test(part));
        if (hit) found.push(rule.hair);
      }
      if (slot === 'eyeColor' && rule.eyes) {
        const hit = parts.some(part => rule.re.test(part) && /눈/.test(part));
        if (hit) found.push(rule.eyes);
      }
    }
    return [...new Set(found)];
  }

  function traitMatchesExclusion(tag, excluded) {
    const name = String(tag || '');
    return (excluded || []).some(value => {
      const token = String(value || '');
      if (!token || token === 'requested-exclusion') return false;
      return name === token || name.endsWith(`_${token}`);
    });
  }

  function isOutfitTag(tag) {
    return /(?:dress|suit|coat|skirt|shirt|jacket|gloves|sleeves|bodystocking|pantyhose|thighhighs|shoes|boots|hat|uniform|apron|leotard|bikini|bra|panties|socks|vest|necktie|ribbon|cape|hood|scarf|collar|neckwear)$/i.test(String(tag || ''));
  }

  function sidedEyeColors(span) {
    const text = String(span || '');
    if (!/눈/.test(text) || !/왼쪽|오른쪽|좌안|우안/.test(text)) return null;
    const leftMatch = text.match(/(?:왼쪽|좌안)([\s\S]{0,16}?)(?:오른쪽|우안|$)/);
    const rightMatch = text.match(/(?:오른쪽|우안)([\s\S]{0,16})/);
    const left = leftMatch ? colorsIn(leftMatch[0], 'eyeColor')[0] : '';
    const right = rightMatch ? colorsIn(rightMatch[0], 'eyeColor')[0] : '';
    if (!left || !right || left === right) return null;
    return { left, right };
  }

  function clauseFor(text, subject) {
    const names = [subject.name, subject.tag].filter(Boolean);
    const chunks = String(text || '').split(/,|，|그리고/);
    return chunks.find(chunk => names.some(name => name && chunk.includes(name))) || '';
  }

  function clausesBySubject(text, subjects) {
    const people = Array.isArray(subjects) ? subjects : [];
    const chunks = String(text || '').split(/,|，|그리고/);
    const map = new Map(people.map(subject => [subject.subjectId, []]));
    let current = people.length === 1 ? people[0] : null;
    for (const chunk of chunks) {
      const owner = people.find(subject => [subject.name, subject.tag].filter(Boolean).some(name => chunk.includes(name)));
      if (owner) current = owner;
      if (current) map.get(current.subjectId).push(chunk);
    }
    return map;
  }

  function parseSubjectConstraints(text, subjects) {
    const constraints = [];
    const grouped = clausesBySubject(text, subjects);
    for (const subject of subjects || []) {
      const spans = grouped.get(subject.subjectId) || [];
      for (const span of spans) {
      if (/원래\s*모습|기본\s*모습|그대로/.test(span)) {
        constraints.push({ subjectId: subject.subjectId, slot: 'identity', operation: 'keep', value: 'catalog-default', sourceSpan: span });
        continue;
      }
      const sided = sidedEyeColors(span);
      if (sided) {
        constraints.push({
          subjectId: subject.subjectId,
          slot: 'eyeColor',
          operation: 'replace',
          value: [sided.left, sided.right],
          sides: sided,
          exception: 'heterochromia',
          sourceSpan: span
        });
      } else if (/오드아이|서로\s*다른\s*눈/.test(span)) {
        constraints.push({ subjectId: subject.subjectId, slot: 'eyeColor', operation: 'replace', value: 'heterochromia', sourceSpan: span, exception: 'heterochromia' });
      }
      const hair = colorsIn(span, 'hairColor');
      if (/다색|여러\s*색/.test(span) && hair.length) {
        constraints.push({ subjectId: subject.subjectId, slot: 'hairColor', operation: 'replace', value: hair, sourceSpan: span, exception: 'multi-color-hair' });
      } else if (hair.length === 1 && /머리|발/.test(span)) {
        constraints.push({ subjectId: subject.subjectId, slot: 'hairColor', operation: 'replace', value: hair[0], sourceSpan: span });
      } else if (hair.length > 1 && /머리|발/.test(span)) {
        constraints.push({ subjectId: subject.subjectId, slot: 'hairColor', operation: 'replace', value: hair, sourceSpan: span, status: 'unresolved' });
      }
      const eyes = colorsIn(span, 'eyeColor');
      if (!sided && eyes.length === 1 && /눈/.test(span)) {
        constraints.push({ subjectId: subject.subjectId, slot: 'eyeColor', operation: 'replace', value: eyes[0], sourceSpan: span });
      }
      if (/대신|바꿔|갈아입/.test(span)) {
        const outfit = (/정장/.test(span) && 'suit') || (/드레스/.test(span) && 'dress') || 'requested-outfit';
        constraints.push({ subjectId: subject.subjectId, slot: 'clothing', operation: 'replace', value: outfit, sourceSpan: span });
      } else if (/위에|걸치/.test(span)) {
        const outfit = (/코트/.test(span) && 'coat') || 'requested-layer';
        constraints.push({ subjectId: subject.subjectId, slot: 'clothing', operation: 'add', value: outfit, sourceSpan: span });
      }
      if (/없이|제외|빼/.test(span)) {
        const item = (/목방울|방울/.test(span) && 'bell') || 'requested-exclusion';
        constraints.push({ subjectId: subject.subjectId, slot: 'accessory', operation: 'exclude', value: item, sourceSpan: span });
      }
      }
    }
    return constraints;
  }

  function applySubjectConstraints(input) {
    const source = input || {};
    const subjects = source.subjects || [];
    const constraints = source.constraints || [];
    const results = [];
    for (const subject of subjects) {
      const own = constraints.filter(item => item.subjectId === subject.subjectId);
      const traits = [];
      const excluded = [];
      const unresolved = [];
      const slots = ['hairColor', 'eyeColor', 'clothing', 'accessory'];
      for (const slot of slots) {
        const relevant = own.filter(item => item.slot === slot);
        const conflict = relevant.filter(item => item.status === 'unresolved' || (Array.isArray(item.value) && !item.exception));
        if (conflict.length) {
          unresolved.push({ slot, values: conflict.map(item => item.value) });
          continue;
        }
        const replaces = relevant.filter(item => item.operation === 'replace' && !item.exception && !item.sides);
        const distinctReplaces = [];
        for (const item of replaces) {
          const key = Array.isArray(item.value) ? JSON.stringify(item.value) : String(item.value);
          if (!distinctReplaces.some(kept => kept.key === key)) distinctReplaces.push({ key, item });
        }
        if (distinctReplaces.length > 1) {
          unresolved.push({
            slot,
            values: distinctReplaces.map(entry => entry.item.value),
            sourceSpans: distinctReplaces.map(entry => entry.item.sourceSpan).filter(Boolean)
          });
          continue;
        }
        const replace = relevant.find(item => item.operation === 'replace');
        const add = relevant.filter(item => item.operation === 'add');
        const exclude = relevant.filter(item => item.operation === 'exclude');
        if (replace && replace.sides && replace.sides.left && replace.sides.right) {
          traits.push({ slot, canonicalTag: replace.sides.left, source: 'explicit', side: 'left', exception: 'heterochromia' });
          traits.push({ slot, canonicalTag: replace.sides.right, source: 'explicit', side: 'right', exception: 'heterochromia' });
        } else if (replace) {
          const values = Array.isArray(replace.value) ? replace.value : [replace.value];
          for (const value of values) traits.push({ slot, canonicalTag: value, source: 'explicit', exception: replace.exception || '' });
        } else if (slot !== 'accessory') {
          const fallback = (source.defaults || []).find(item => item.subjectId === subject.subjectId && item.slot === slot);
          if (fallback) traits.push(Object.assign({ source: fallback.source || 'csv-candidate' }, fallback));
        }
        for (const item of add) traits.push({ slot, canonicalTag: item.value, source: 'explicit', operation: 'add' });
        for (const item of exclude) excluded.push(item.value);
      }
      const kept = own.some(item => item.operation === 'keep');
      const finalTraits = traits.filter(item => !excluded.includes(item.canonicalTag));
      results.push({
        subjectId: subject.subjectId,
        keptDefault: kept,
        traits: finalTraits,
        excluded,
        unresolved
      });
    }
    return { subjects: results };
  }

  function mergeFcdbTraits(baseTraits, fcdbTags, enabled) {
    const base = Array.isArray(baseTraits) ? baseTraits.slice() : [];
    if (enabled !== true) return { traits: base, fcdbApplied: false, excluded: [] };
    const filtered = filterAutomaticTraits(fcdbTags || []);
    const extra = filtered.traits.map(item => item.canonicalTag);
    const merged = base.slice();
    const added = [];
    const hasHair = merged.some(tag => /_hair$/.test(String(tag)));
    const hasEyes = merged.some(tag => /_eyes$/.test(String(tag)));
    for (const tag of extra) {
      if (merged.indexOf(tag) >= 0) continue;
      if (hasHair && /_hair$/.test(tag)) continue;
      if (hasEyes && /_eyes$/.test(tag)) continue;
      merged.push(tag);
      added.push(tag);
    }
    return { traits: merged.slice(0, 14), fcdbApplied: extra.length > 0, excluded: filtered.excluded, added };
  }

  function assignLooksBySubjectId(people, looks) {
    const slots = Array.isArray(people) ? people : [];
    if (slots.some(item => !item || typeof item !== 'object' || !item.subjectId)) {
      return { ok: false, code: 'missing-subject-id', buckets: [] };
    }
    const ids = slots.map(item => item.subjectId);
    if (new Set(ids).size !== ids.length) return { ok: false, code: 'duplicate-subject-id', buckets: [] };
    const known = new Set(ids);
    const buckets = slots.map(item => ({ subjectId: item.subjectId, prompt: item.prompt || '', traits: [], unassigned: [] }));
    for (const look of looks || []) {
      if (!look || !known.has(look.subjectId)) {
        buckets.forEach(bucket => bucket.unassigned.push(look));
        return { ok: false, code: 'unknown-subject-id', buckets };
      }
      const bucket = buckets.find(item => item.subjectId === look.subjectId);
      bucket.traits.push(look);
    }
    return { ok: true, buckets };
  }

  const api = {
    BODY_OR_FRAMING,
    PRIORITY,
    parseCsv,
    readCharacterCsv,
    readArtistCsv,
    splitTagField,
    filterAutomaticTraits,
    profileFromCharacter,
    mergeSlot,
    resolveAppearanceTraits,
    AppearanceStore,
    sha256File,
    activateDataset,
    planSubjects,
    parseSubjectConstraints,
    applySubjectConstraints,
    traitMatchesExclusion,
    isOutfitTag,
    assignLooksBySubjectId,
    mergeFcdbTraits
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CharacterProfiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
