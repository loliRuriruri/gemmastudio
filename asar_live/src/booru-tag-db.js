'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HF_TREE_URL = 'https://huggingface.co/api/datasets/HDiffusion/historical-danbooru-tag-counts/tree/main';
const HF_RESOLVE_BASE = 'https://huggingface.co/datasets/HDiffusion/historical-danbooru-tag-counts/resolve/main/';
const CATEGORY_LABELS = Object.freeze({
  0: '일반',
  1: '작가',
  3: '작품',
  4: '캐릭터',
  5: '메타',
  9: '등급'
});

const POPULAR_NOISE_TAG_RE = /^(?:commentary|commentary_request|english_commentary|partial_commentary|translated|translation_request|check_translation|bad_id|bad_pixiv_id|bad_twitter_id|bad_source|bad_link|md5_mismatch|duplicate|third-party_edit|annotated|revision|pixel-perfect_duplicate|sample_watermark|web_address|artist_name|signature|dated|watermark|username|twitter_username|pixiv_id|patreon_username|fanbox_username|paid_reward|paid_reward_available|commission|check_character|character_request|tagme|copyright_request|artist_request|source_request|meta|score_\d+(?:_(?:up|down))?)$/i;

const KOREAN_GENERAL_TERMS = Object.freeze([
  ['swimsuit', '수영복', ['스윔수트']],
  ['bikini', '비키니', ['비키니 수영복']],
  ['one-piece_swimsuit', '원피스 수영복', ['학교 수영복']],
  ['school_swimsuit', '학교 수영복', ['스쿨미즈']],
  ['frilled_swimsuit', '프릴 수영복', []],
  ['beach', '해변', ['바닷가', '백사장']],
  ['ocean', '바다', ['대양', '수평선']],
  ['sand', '모래', ['모래사장']],
  ['beach_towel', '비치 타월', ['비치타월', '해변 타월']],
  ['sunbathing', '일광욕', ['선탠']],
  ['blue_sky', '푸른 하늘', ['파란 하늘', '맑은 하늘']],
  ['clouds', '구름', ['뭉게구름']],
  ['sunlight', '햇빛', ['햇살', '일광']],
  ['sunset', '노을', ['석양', '해질녘', '황혼']],
  ['night_sky', '밤하늘', ['야경', '별밤']],
  ['starry_sky', '별하늘', ['별이 빛나는 하늘']],
  ['rain', '비', ['빗속', '우천']],
  ['snow', '눈', ['눈 내리는', '설경']],
  ['cherry_blossoms', '벚꽃', ['사쿠라']],
  ['backlighting', '역광', ['후광']],
  ['bokeh', '보케', ['빛망울']],
  ['lens_flare', '렌즈 플레어', ['빛번짐']],
  ['depth_of_field', '심도', ['아웃포커싱']],
  ['lying', '눕기', ['누워있는', '누움']],
  ['on_back', '바로 누움', ['누워서 하늘 보기', '위 보고 눕기']],
  ['on_side', '옆으로 누움', ['모로 눕기']],
  ['on_stomach', '엎드림', ['엎드려 눕기']],
  ['sitting', '앉기', ['앉아있는']],
  ['standing', '서기', ['서있는']],
  ['walking', '걷기', ['산책']],
  ['running', '달리기', ['뛰기']],
  ['jumping', '점프', ['도약']],
  ['kneeling', '무릎 꿇기', ['무릎꿇기']],
  ['squatting', '쪼그려 앉기', []],
  ['hugging', '포옹', ['껴안기']],
  ['holding_hands', '손잡기', []],
  ['arms_behind_head', '머리 뒤로 팔', ['팔베개']],
  ['arms_behind_back', '뒷짐', []],
  ['hand_on_hip', '허리에 손', []],
  ['crossed_arms', '팔짱', []],
  ['peace_sign', '브이 포즈', ['피스 사인']],
  ['waving', '손 흔들기', []],
  ['looking_at_viewer', '정면 시선', ['카메라 보기', '바라보기']],
  ['looking_away', '시선 회피', ['딴 곳 보기']],
  ['looking_back', '뒤돌아보기', []],
  ['smile', '미소', ['웃음', '웃는 얼굴']],
  ['grin', '활짝 웃음', ['씨익']],
  ['open_mouth', '입 벌림', []],
  ['closed_eyes', '눈 감음', ['감은 눈']],
  ['wink', '윙크', []],
  ['blush', '홍조', ['수줍음', '볼 붉힘']],
  ['crying', '울음', ['눈물']],
  ['angry', '화남', ['분노']],
  ['surprised', '놀람', []],
  ['expressionless', '무표정', []],
  ['portrait', '초상화 구도', ['인물화']],
  ['upper_body', '상반신', ['상반신 샷']],
  ['cowboy_shot', '카우보이 샷', ['무릎 위']],
  ['full_body', '전신', ['전신 샷']],
  ['close-up', '클로즈업', ['얼굴 확대']],
  ['from_above', '하이 앵글', ['위에서 본', '부감']],
  ['from_below', '로우 앵글', ['아래에서 본', '앙각']],
  ['from_behind', '뒷모습', ['등 뒤']],
  ['profile', '옆모습', ['측면']],
  ['dutch_angle', '더치 앵글', ['기울어진 구도']],
  ['long_hair', '긴 머리', ['장발']],
  ['very_long_hair', '초장발', ['아주 긴 머리']],
  ['short_hair', '단발', ['짧은 머리']],
  ['medium_hair', '중간 머리', ['미디엄 헤어']],
  ['twintails', '트윈테일', ['양갈래']],
  ['ponytail', '포니테일', []],
  ['braid', '땋은 머리', ['브레이드']],
  ['bob_cut', '보브컷', ['똑단발']],
  ['ahoge', '바보털', ['아호게']],
  ['blonde_hair', '금발', ['노란 머리']],
  ['black_hair', '흑발', ['검은 머리']],
  ['silver_hair', '은발', ['흰 머리']],
  ['white_hair', '백발', ['하얀 머리']],
  ['brown_hair', '갈색 머리', ['갈발']],
  ['blue_hair', '파란 머리', ['청발']],
  ['red_hair', '빨간 머리', ['적발']],
  ['pink_hair', '분홍 머리', ['핑발']],
  ['green_hair', '초록 머리', ['녹발']],
  ['purple_hair', '보라 머리', ['자발']],
  ['red_eyes', '붉은 눈', ['적안', '빨간 눈']],
  ['blue_eyes', '파란 눈', ['청안']],
  ['golden_eyes', '금안', ['노란 눈']],
  ['green_eyes', '초록 눈', ['녹안']],
  ['purple_eyes', '자안', ['보라 눈']],
  ['heterochromia', '오드아이', ['짝눈']],
  ['animal_ears', '동물 귀', ['케모미미']],
  ['cat_ears', '고양이 귀', ['네코미미']],
  ['horse_ears', '말 귀', ['우마미미']],
  ['fox_ears', '여우 귀', ['키츠네미미']],
  ['rabbit_ears', '토끼 귀', []],
  ['dog_ears', '강아지 귀', []],
  ['tail', '꼬리', []],
  ['horse_tail', '말 꼬리', []],
  ['wings', '날개', []],
  ['halo', '헤일로', ['천사 고리']],
  ['horns', '뿔', []],
  ['glasses', '안경', []],
  ['sunglasses', '선글라스', []],
  ['straw_hat', '밀짚모자', ['여름 모자']],
  ['sun_hat', '햇빛 모자', []],
  ['school_uniform', '교복', ['학생복']],
  ['serafuku', '세라복', []],
  ['maid', '메이드복', ['메이드']],
  ['dress', '드레스', ['원피스']],
  ['sundress', '선드레스', ['여름 원피스']],
  ['kimono', '기모노', []],
  ['yukata', '유카타', []],
  ['hoodie', '후드티', []],
  ['suit', '정장', ['수트']],
  ['cafe', '카페', ['커피숍']],
  ['coffee', '커피', []],
  ['classroom', '교실', []],
  ['library', '도서관', []],
  ['bedroom', '침실', []],
  ['street', '거리', ['길거리']],
  ['forest', '숲', ['삼림']],
  ['flower', '꽃', []],
  ['umbrella', '우산', []],
  ['sword', '검', ['칼']],
  ['wind', '바람', []],
  ['water', '물', ['물가']],
  ['moon', '달', ['보름달']],
  ['lantern', '등불', ['랜턴']],
  ['watercolor_(medium)', '수채화', ['수채화풍']],
  ['oil_painting_(medium)', '유화', ['유화풍']],
  ['pixel_art', '픽셀 아트', ['도트']],
  ['monochrome', '흑백', ['모노크롬']]
]);

function displayForTag(rawTag) {
  const tag = String(rawTag || '').trim();
  if (/^score_\d+/i.test(tag)) return tag.toLowerCase();
  return tag.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseCsvLine4(line) {
  const fields = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === ',' && !quoted) {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseDanbooruCsv(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const entries = [];
  let isWdFormat = false;
  let checkedHeader = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = parseCsvLine4(line);
    if (!checkedHeader) {
      checkedHeader = true;
      if (cols[0] === 'tag_id' && cols[1] === 'name') {
        isWdFormat = true;
        continue;
      }
      if (cols[0] === 'name' && cols[1] === 'category') {
        continue;
      }
    }
    let tag = '';
    let category = 0;
    let count = 0;
    let aliasRaw = '';
    if (isWdFormat) {
      if (cols.length < 4) continue;
      tag = String(cols[1] || '').trim().toLowerCase();
      category = Number(cols[2]) || 0;
      count = Number(cols[3]) || 0;
    } else {
      if (cols.length < 3) continue;
      tag = String(cols[0] || '').trim().toLowerCase();
      category = Number(cols[1]) || 0;
      count = Number(cols[2]) || 0;
      aliasRaw = String(cols[3] || '').trim();
    }
    if (!tag) continue;
    const display = displayForTag(tag);
    const aliases = aliasRaw
      ? aliasRaw.split(',').map(a => a.trim()).filter(Boolean)
      : [];
    const aliasSearch = aliases
      .map(a => `${a.toLowerCase()} ${a.toLowerCase().replace(/_/g, ' ')}`)
      .join(' | ');
    entries.push({
      tag,
      tagLower: tag,
      display,
      spaceLower: display.toLowerCase(),
      category,
      categoryLabel: CATEGORY_LABELS[category] || '기타',
      count,
      aliases,
      aliasLower: aliasSearch,
      ko: '',
      koKeywords: [],
      koLower: ''
    });
  }
  entries.sort((a, b) => b.count - a.count);
  return entries;
}

function parseKoreanCharacters(csvText) {
  const map = new Map();
  for (const rawLine of String(csvText || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = parseCsvLine4(line);
    if (cols.length < 4) continue;
    const rawTag = String(cols[0] || '').trim().toLowerCase();
    if (!rawTag) continue;
    const tag = rawTag.replace(/\s+/g, '_');
    const count = Number(cols[2]) || 0;
    const desc = String(cols[3] || '').trim();
    const pathMatch = /^\[([^\]]+)\]/.exec(desc);
    const pathTail = pathMatch ? pathMatch[1].split('>').pop().trim() : '';
    const kwMatch = /키워드\s*[:：]\s*([\s\S]*)$/.exec(desc);
    const rawKws = kwMatch
      ? kwMatch[1].split(',').map(k => k.replace(/^<|>$/g, '').trim()).filter(Boolean)
      : [];
    const koList = [];
    if (/[가-힣]/.test(pathTail)) koList.push(pathTail);
    for (const kw of rawKws) {
      if (/[가-힣]/.test(kw) && !koList.includes(kw)) koList.push(kw);
    }
    const primaryKo = koList[0] || '';
    if (!primaryKo && !koList.length) continue;
    map.set(tag, { tag, count, ko: primaryKo, koKeywords: koList });
  }
  return map;
}

function createBooruTagDb(options = {}) {
  const rootDir = String(options.rootDir || '');
  const activeDir = rootDir ? path.join(rootDir, 'active') : '';
  const activeCsvPath = activeDir ? path.join(activeDir, 'danbooru-tags.csv') : '';
  const manifestPath = activeDir ? path.join(activeDir, 'manifest.json') : '';
  const charactersCsvPath = String(options.charactersCsvPath || '');
  const fallbackTagsCsvPath = String(options.fallbackTagsCsvPath || '');

  let state = {
    loaded: false,
    dbSource: 'unloaded',
    versionDate: '',
    filename: '',
    sourceUrl: '',
    sha256: '',
    updatedAt: '',
    entries: [],
    byTag: new Map(),
    byAlias: null
  };

  function readManifest() {
    if (!manifestPath || !fs.existsSync(manifestPath)) return null;
    try {
      return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      return null;
    }
  }

  function applyEnrichment(entries) {
    const byTag = new Map();
    for (const entry of entries) {
      if (!byTag.has(entry.tagLower)) byTag.set(entry.tagLower, entry);
    }
    for (const [tag, ko, extra] of KOREAN_GENERAL_TERMS) {
      const target = byTag.get(tag);
      if (!target) continue;
      if (!target.ko) target.ko = ko;
      const merged = [...new Set([ko, ...extra, ...target.koKeywords])];
      target.koKeywords = merged;
      target.koLower = merged.join(' | ').toLowerCase();
    }
    if (charactersCsvPath && fs.existsSync(charactersCsvPath)) {
      try {
        const charMap = parseKoreanCharacters(fs.readFileSync(charactersCsvPath, 'utf8'));
        let appended = false;
        for (const [tag, info] of charMap.entries()) {
          let entry = byTag.get(tag);
          if (!entry) {
            const display = displayForTag(tag);
            entry = {
              tag,
              tagLower: tag,
              display,
              spaceLower: display.toLowerCase(),
              category: 4,
              categoryLabel: CATEGORY_LABELS[4],
              count: info.count,
              aliases: [],
              aliasLower: '',
              ko: '',
              koKeywords: [],
              koLower: ''
            };
            entries.push(entry);
            byTag.set(tag, entry);
            appended = true;
          }
          if (!entry.ko && info.ko) entry.ko = info.ko;
          if (info.koKeywords.length) {
            entry.koKeywords = [...new Set([...entry.koKeywords, ...info.koKeywords])];
            entry.koLower = entry.koKeywords.join(' | ').toLowerCase();
          }
        }
        if (appended) entries.sort((a, b) => b.count - a.count);
      } catch {
        // Keep base tag list if character CSV cannot be read.
      }
    }
    return byTag;
  }

  function ensureLoaded(forceReload = false) {
    if (state.loaded && !forceReload) return state;
    const manifest = readManifest();
    let entries = [];
    let dbSource = 'empty';
    let versionDate = '';
    let filename = '';
    let sourceUrl = '';
    let sha256 = '';
    let updatedAt = '';

    if (activeCsvPath && fs.existsSync(activeCsvPath)) {
      entries = parseDanbooruCsv(fs.readFileSync(activeCsvPath, 'utf8'));
      dbSource = 'hdiffusion-local';
      versionDate = String(manifest?.versionDate || '');
      filename = String(manifest?.filename || path.basename(activeCsvPath));
      sourceUrl = String(manifest?.sourceUrl || '');
      sha256 = String(manifest?.sha256 || '');
      updatedAt = String(manifest?.updatedAt || '');
    } else if (fallbackTagsCsvPath && fs.existsSync(fallbackTagsCsvPath)) {
      entries = parseDanbooruCsv(fs.readFileSync(fallbackTagsCsvPath, 'utf8'));
      dbSource = 'wd-fallback';
    }

    const byTag = applyEnrichment(entries);
    state = {
      loaded: true,
      dbSource,
      versionDate,
      filename,
      sourceUrl,
      sha256,
      updatedAt,
      entries,
      byTag,
      byAlias: null
    };
    return state;
  }

  // Alias index is built on first lookup; entries are sorted by post count, so the most used target wins.
  function aliasIndex(loaded) {
    if (loaded.byAlias) return loaded.byAlias;
    const byAlias = new Map();
    for (const entry of loaded.entries) {
      for (const alias of entry.aliases) {
        const key = alias.toLowerCase();
        if (key && !loaded.byTag.has(key) && !byAlias.has(key)) byAlias.set(key, entry);
      }
    }
    loaded.byAlias = byAlias;
    return byAlias;
  }

  function lookupKey(name) {
    return String(name || '').trim().toLowerCase().replace(/^@/, '').replace(/\\([()])/g, '$1').replace(/\s+/g, '_');
  }

  // Exact tag lookup for the post-conversion linter: canonical hit, alias hit (with its canonical tag) or null.
  function lookupTag(name) {
    const loaded = ensureLoaded();
    const key = lookupKey(name);
    if (!key || !loaded.entries.length) return null;
    const hit = loaded.byTag.get(key);
    if (hit) return { tag: hit.tag, category: hit.category, count: hit.count, alias: false };
    const target = aliasIndex(loaded).get(key);
    return target ? { tag: target.tag, category: target.category, count: target.count, alias: true } : null;
  }

  function status() {
    const loaded = ensureLoaded();
    return {
      ok: true,
      loaded: loaded.loaded,
      dbSource: loaded.dbSource,
      rowCount: loaded.entries.length,
      versionDate: loaded.versionDate,
      filename: loaded.filename,
      sourceUrl: loaded.sourceUrl,
      sha256: loaded.sha256,
      updatedAt: loaded.updatedAt,
      activeCsvPath
    };
  }

  function search(rawQuery, opts = {}) {
    const loaded = ensureLoaded();
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) {
      return { ok: true, query: '', items: [], dbSource: loaded.dbSource, versionDate: loaded.versionDate, rowCount: loaded.entries.length };
    }
    const artistMode = trimmed.startsWith('@');
    const cleanRaw = artistMode ? trimmed.slice(1).trim() : trimmed;
    if (!cleanRaw) {
      return { ok: true, query: trimmed, items: [], dbSource: loaded.dbSource, versionDate: loaded.versionDate, rowCount: loaded.entries.length };
    }

    const needleSpace = cleanRaw.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    const needleUnder = needleSpace.replace(/ /g, '_');
    const isKorean = /[가-힣]/.test(cleanRaw);
    const limit = Math.max(1, Math.min(25, Number(opts.limit) || 12));
    const categoryFilter = artistMode
      ? 1
      : (opts.category != null && opts.category !== '' ? Number(opts.category) : null);

    const t0Exact = [];
    const t1Prefix = [];
    const t2WordOrKo = [];
    const t3Alias = [];
    const t4Substr = [];
    const cap = limit * 3;

    for (let i = 0; i < loaded.entries.length; i += 1) {
      const entry = loaded.entries[i];
      if (categoryFilter != null && entry.category !== categoryFilter) continue;

      let matchedTier = -1;
      let matchedVia = 'tag';

      if (isKorean) {
        if (!entry.koLower) continue;
        if (entry.ko && entry.ko.toLowerCase() === needleSpace) {
          matchedTier = 0;
          matchedVia = 'ko-exact';
        } else if (entry.koKeywords.some(k => k.toLowerCase().startsWith(needleSpace))) {
          matchedTier = 1;
          matchedVia = 'ko-prefix';
        } else if (entry.koLower.includes(needleSpace)) {
          matchedTier = 2;
          matchedVia = 'ko';
        }
      } else {
        if (entry.spaceLower === needleSpace || entry.tagLower === needleUnder) {
          matchedTier = 0;
          matchedVia = 'exact';
        } else if (entry.spaceLower.startsWith(needleSpace) || entry.tagLower.startsWith(needleUnder)) {
          matchedTier = 1;
          matchedVia = 'prefix';
        } else if (
          entry.spaceLower.includes(` ${needleSpace}`)
          || entry.spaceLower.includes(`(${needleSpace}`)
        ) {
          matchedTier = 2;
          matchedVia = 'word';
        } else if (entry.aliasLower && entry.aliasLower.includes(needleSpace)) {
          matchedTier = 3;
          matchedVia = 'alias';
        } else if (entry.spaceLower.includes(needleSpace) && needleSpace.length >= 2) {
          matchedTier = 4;
          matchedVia = 'contains';
        }
      }

      if (matchedTier < 0) continue;
      const wrapped = {
        tag: entry.tag,
        display: entry.display,
        category: entry.category,
        categoryLabel: entry.categoryLabel,
        count: entry.count,
        aliases: entry.aliases,
        ko: entry.ko,
        matchedVia,
        insertPrefix: artistMode ? '@' : ''
      };
      if (matchedTier === 0) t0Exact.push(wrapped);
      else if (matchedTier === 1 && t1Prefix.length < cap) t1Prefix.push(wrapped);
      else if (matchedTier === 2 && t2WordOrKo.length < cap) t2WordOrKo.push(wrapped);
      else if (matchedTier === 3 && t3Alias.length < cap) t3Alias.push(wrapped);
      else if (matchedTier === 4 && t4Substr.length < cap) t4Substr.push(wrapped);
    }

    // byPopularity (B5 action-bar search): rank prefix and word matches together by post count, like Danbooru
    // autocomplete, so 'miku' finds hatsune_miku first. Each tier keeps its highest-count matches, so this is exact.
    const middle = opts.byPopularity === true
      ? [...t1Prefix, ...t2WordOrKo].sort((a, b) => b.count - a.count)
      : [...t1Prefix, ...t2WordOrKo];
    const items = [...t0Exact, ...middle, ...t3Alias, ...t4Substr].slice(0, limit);
    return {
      ok: true,
      query: trimmed,
      artistMode,
      items,
      dbSource: loaded.dbSource,
      versionDate: loaded.versionDate,
      rowCount: loaded.entries.length
    };
  }

  function popular(opts = {}) {
    const loaded = ensureLoaded();
    const limit = Math.max(1, Math.min(100, Number(opts.limit) || 30));
    const catList = Array.isArray(opts.categories)
      ? opts.categories.map(Number).filter(Number.isFinite)
      : (opts.category != null && opts.category !== '' ? [Number(opts.category)].filter(Number.isFinite) : []);
    const catSet = catList.length ? new Set(catList) : null;
    const excludeNoise = opts.excludeNoise === true;
    const items = [];

    for (let i = 0; i < loaded.entries.length; i += 1) {
      const entry = loaded.entries[i];
      if (catSet && !catSet.has(entry.category)) continue;
      if (excludeNoise && POPULAR_NOISE_TAG_RE.test(entry.tag)) continue;
      items.push({
        tag: entry.tag,
        display: entry.display,
        category: entry.category,
        categoryLabel: entry.categoryLabel,
        count: entry.count,
        aliases: entry.aliases,
        ko: entry.ko,
        matchedVia: 'popular',
        insertPrefix: entry.category === 1 && opts.artistPrefix ? '@' : ''
      });
      if (items.length >= limit) break;
    }

    return {
      ok: true,
      items,
      dbSource: loaded.dbSource,
      versionDate: loaded.versionDate,
      rowCount: loaded.entries.length
    };
  }

  async function checkForUpdate(fetchImpl = globalThis.fetch) {
    const cur = status();
    if (typeof fetchImpl !== 'function') {
      return { ok: false, error: 'fetch is unavailable', currentDate: cur.versionDate, updateAvailable: false };
    }
    try {
      const res = await fetchImpl(HF_TREE_URL, { signal: AbortSignal.timeout(10000) });
      if (!res || !res.ok) {
        return { ok: false, error: `HTTP ${res?.status || 'ERR'}`, currentDate: cur.versionDate, updateAvailable: false };
      }
      const files = await res.json();
      const snapshots = (Array.isArray(files) ? files : [])
        .filter(item => item && typeof item.path === 'string' && /^danbooru-(\d{4}-\d{2}-\d{2})\.csv$/i.test(item.path))
        .sort((a, b) => b.path.localeCompare(a.path));
      if (!snapshots.length) {
        return { ok: false, error: 'No Danbooru snapshot CSV found', currentDate: cur.versionDate, updateAvailable: false };
      }
      const latest = snapshots[0];
      const m = /^danbooru-(\d{4}-\d{2}-\d{2})\.csv$/i.exec(latest.path);
      const latestDate = m ? m[1] : '';
      const updateAvailable = cur.dbSource !== 'hdiffusion-local' || (Boolean(latestDate) && latestDate > String(cur.versionDate || ''));
      return {
        ok: true,
        latestFilename: latest.path,
        latestDate,
        latestSize: Number(latest.size) || 0,
        downloadUrl: `${HF_RESOLVE_BASE}${encodeURIComponent(latest.path)}?download=true`,
        currentDate: cur.versionDate,
        dbSource: cur.dbSource,
        updateAvailable
      };
    } catch (error) {
      return {
        ok: false,
        error: error?.message || String(error),
        currentDate: cur.versionDate,
        dbSource: cur.dbSource,
        updateAvailable: false
      };
    }
  }

  async function updateFromHuggingFace(opts = {}) {
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const minRows = opts.minRows != null ? Number(opts.minRows) : 10000;
    if (!activeDir || !activeCsvPath || !manifestPath) {
      return { ok: false, error: 'Tag DB storage directory is not configured.' };
    }
    const check = await checkForUpdate(fetchImpl);
    if (!check.ok || !check.downloadUrl) return check;
    if (!opts.force && !check.updateAvailable) {
      return { ...status(), updated: false, alreadyLatest: true, latestDate: check.latestDate };
    }
    try {
      const res = await fetchImpl(check.downloadUrl, { signal: AbortSignal.timeout(45000) });
      if (!res || !res.ok) {
        return { ok: false, error: `Download failed: HTTP ${res?.status || 'ERR'}` };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const csvText = buf.toString('utf8');
      const parsed = parseDanbooruCsv(csvText);
      if (parsed.length < minRows) {
        return { ok: false, error: `Downloaded CSV has too few rows (${parsed.length} < ${minRows}).` };
      }
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
      fs.mkdirSync(activeDir, { recursive: true });
      const tmpCsv = `${activeCsvPath}.tmp`;
      const tmpManifest = `${manifestPath}.tmp`;
      const manifest = {
        schemaVersion: 1,
        source: 'HDiffusion/historical-danbooru-tag-counts',
        license: 'Apache-2.0',
        filename: check.latestFilename,
        versionDate: check.latestDate,
        sourceUrl: check.downloadUrl,
        sizeBytes: buf.length,
        sha256,
        rowCount: parsed.length,
        updatedAt: new Date().toISOString()
      };
      fs.writeFileSync(tmpCsv, buf);
      fs.writeFileSync(tmpManifest, JSON.stringify(manifest, null, 2), 'utf8');
      fs.renameSync(tmpCsv, activeCsvPath);
      fs.renameSync(tmpManifest, manifestPath);
      ensureLoaded(true);
      return { ...status(), updated: true, alreadyLatest: false };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  }

  return {
    ensureLoaded,
    status,
    search,
    popular,
    lookupTag,
    checkForUpdate,
    updateFromHuggingFace
  };
}

module.exports = {
  CATEGORY_LABELS,
  KOREAN_GENERAL_TERMS,
  parseDanbooruCsv,
  parseKoreanCharacters,
  createBooruTagDb
};
