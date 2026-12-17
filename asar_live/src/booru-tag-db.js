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

// Ordinary Korean words the Korean pack also lists as a character's name or keyword: as a hint they turned
// '안경 쓴 사서' (a librarian) into nugget_(project_moon) and '봄이 오는' (spring comes) into may_(pokemon).
// A character is still found by its other names; the words stay hints for general tags.
const KO_COMMON_WORDS_NOT_CHARACTERS = new Set(['사서', '박사', '제독', '봄이', '아처']);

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

// Korean tag pack built by scripts/fetch-danbooru-ko-tags.cjs from danbooru-tag.mephistopheles.moe:
// {schema:1, fields:[tag, ko, keywords, major, minor, count, description], groups:{major:{ko, minors:{minor:ko}}}, tags:[[...]]}.
// Site rows ({english_name, korean_name, keyword, major_categories, minor_categories, count, description}) are accepted too.
function parseKoreanTagPack(raw) {
  const map = new Map();
  const doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const groups = doc && typeof doc.groups === 'object' && doc.groups ? doc.groups : {};
  const rows = Array.isArray(doc) ? doc : (Array.isArray(doc?.tags) ? doc.tags : []);
  for (const row of rows) {
    const r = Array.isArray(row)
      ? { tag: row[0], ko: row[1], keywords: row[2], major: row[3], minor: row[4], count: row[5], description: row[6] }
      : { tag: row?.english_name, ko: row?.korean_name, keywords: row?.keyword, major: row?.major_categories, minor: row?.minor_categories, count: row?.count, description: row?.description };
    if (row && row.is_custom) continue;
    const tag = String(r.tag || '').trim().toLowerCase().replace(/\s+/g, '_');
    const ko = String(r.ko || '').trim();
    if (!tag || !/[가-힣]/.test(ko)) continue;
    const kwList = Array.isArray(r.keywords) ? r.keywords : String(r.keywords || '').split(',');
    const koKeywords = [...new Set([ko, ...kwList.map(k => String(k || '').trim()).filter(k => /[가-힣]/.test(k))])];
    const group = groups[r.major] || null;
    const koGroup = String((group && group.minors && group.minors[r.minor]) || (group && group.ko) || '').trim();
    const prev = map.get(tag);
    const count = Number(r.count) || 0;
    if (prev && prev.count >= count) continue;
    map.set(tag, { tag, ko, koKeywords, koDesc: String(r.description || '').trim(), koGroup, major: String(r.major || ''), count });
  }
  return map;
}

// Korean particles/endings allowed right after a matched term ("카우보이 샷으로", "모노크롬인").
const KO_TERM_TAIL_RE = /^(?:들)?(?:이|가|은|는|을|를|의|에|에서|에게|한테|와|과|도|로|으로|만|처럼|이랑|랑|하고|이고|이며|인|한|하게|스러운|풍|풍의|느낌|느낌의|같은|처럼)?$/;
const KO_WORD_RE = /[가-힣A-Za-z0-9]+/g;

function createBooruTagDb(options = {}) {
  const rootDir = String(options.rootDir || '');
  const activeDir = rootDir ? path.join(rootDir, 'active') : '';
  const activeCsvPath = activeDir ? path.join(activeDir, 'danbooru-tags.csv') : '';
  const manifestPath = activeDir ? path.join(activeDir, 'manifest.json') : '';
  const charactersCsvPath = String(options.charactersCsvPath || '');
  const fallbackTagsCsvPath = String(options.fallbackTagsCsvPath || '');
  const koTagsPath = String(options.koTagsPath || '');
  const koTagsManifestPath = koTagsPath ? path.join(path.dirname(koTagsPath), 'manifest.json') : '';
  // Pack refreshed from inside the app ("한글 DB" update): <koTagsUserDir>/ko-tags.json + manifest.json.
  const koTagsUserDir = String(options.koTagsUserDir || '');

  function readJsonFile(file) {
    try { return file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; } catch { return null; }
  }

  // The user-data pack wins when it is complete and its bytes match its manifest; otherwise the bundled
  // pack is used, so a broken or half-written update can never take Korean search away.
  function resolveKoPack() {
    if (koTagsUserDir) {
      const packFile = path.join(koTagsUserDir, 'ko-tags.json');
      const manifest = readJsonFile(path.join(koTagsUserDir, 'manifest.json'));
      if (manifest && manifest.coverage === 'full' && fs.existsSync(packFile)) {
        try {
          const bytes = fs.readFileSync(packFile);
          if (crypto.createHash('sha256').update(bytes).digest('hex') === manifest.localSha256) {
            return { source: 'user', text: bytes.toString('utf8'), manifest };
          }
        } catch {
          // Fall through to the bundled pack.
        }
      }
    }
    if (koTagsPath && fs.existsSync(koTagsPath)) {
      return { source: 'bundled', text: fs.readFileSync(koTagsPath, 'utf8'), manifest: readJsonFile(koTagsManifestPath) };
    }
    return null;
  }

  let koPackInfo = { loaded: false, tagCount: 0, merged: 0, added: 0, koNamesAdded: 0, sourceUrl: '', sha256: '', sourceRevision: '' };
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
    byAlias: null,
    byBareCharacter: null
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
          if (info.ko) entry.koName = info.ko;  // the character list's own name for it ([캐릭터 > 마리오])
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
    koPackInfo = { loaded: false, tagCount: 0, merged: 0, added: 0, koNamesAdded: 0, sourceUrl: '', sha256: '', sourceRevision: '', source: '', builtAt: '' };
    let resolvedKoPack = null;
    try { resolvedKoPack = resolveKoPack(); } catch { resolvedKoPack = null; }
    if (resolvedKoPack) {
      try {
        const pack = parseKoreanTagPack(resolvedKoPack.text);
        let appended = false;
        for (const [tag, info] of pack.entries()) {
          let entry = byTag.get(tag);
          if (!entry) {
            const display = displayForTag(tag);
            entry = {
              tag,
              tagLower: tag,
              display,
              spaceLower: display.toLowerCase(),
              category: 0,
              categoryLabel: CATEGORY_LABELS[0],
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
            koPackInfo.added += 1;
          } else {
            koPackInfo.merged += 1;
          }
          // Hand-written terms and the character CSV keep priority; the pack fills what is missing.
          if (!entry.ko) {
            entry.ko = info.ko;
            koPackInfo.koNamesAdded += 1;
          }
          entry.koKeywords = [...new Set([...entry.koKeywords, ...info.koKeywords])];
          entry.koLower = entry.koKeywords.join(' | ').toLowerCase();
          if (info.koDesc && !entry.koDesc) entry.koDesc = info.koDesc;
          if (info.koGroup && !entry.koGroup) entry.koGroup = info.koGroup;
          // The pack's 'Adult Content' group: the hints leave it out below the nsfw rating.
          if (info.major === 'Adult Content') entry.koAdult = true;
        }
        if (appended) entries.sort((a, b) => b.count - a.count);
        const manifest = resolvedKoPack.manifest;
        koPackInfo = {
          ...koPackInfo,
          loaded: true,
          tagCount: pack.size,
          sourceUrl: String(manifest?.sourceUrl || ''),
          sha256: String(manifest?.localSha256 || ''),
          sourceRevision: String(manifest?.sourceRevision || ''),
          source: resolvedKoPack.source,
          builtAt: String(manifest?.builtAt || '')
        };
      } catch {
        // A broken pack must not take the base tag list down.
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
      byAlias: null,
      byBareCharacter: null,
      koTermIndex: null
    };
    return state;
  }

  // Korean term -> most-used tag, longest terms first (built on first use).
  // A character's keywords also hold words many characters share ('승부복' racing outfit, '원신캐릭터', '캐릭터',
  // '기본 의상'). A word several characters list names the most-used of them only when that character (its costume
  // variants counted with it: gold_ship_(red_strife)_(umamusume) is gold_ship) has at least half of their posts
  // (푸리나, 하츠네 미쿠, 골드 쉽), or when it is the character list's own name of one character only (마리오, though
  // luigi lists it too). A word spread over many characters hints none of them, rather than the most-used
  // character for an ordinary word; it may still name a general tag whose own Korean name holds it (승부복 ->
  // racing_colors, 경마 승부복), never a work or a tag that only lists it as a keyword.
  function koTermIndex(loaded) {
    if (loaded.koTermIndex) return loaded.koTermIndex;
    const isCharacter = entry => entry.category === 4 || entry.koGroup === '캐릭터';
    const keyOf = term => String(term || '').trim().toLowerCase();
    const characterOf = tag => String(tag || '').replace(/(_\([^()]*\))+$/, '');
    const postsByCharacter = new Map();  // word -> Map(character -> posts of the tags of it that list the word)
    for (const entry of loaded.entries) {
      if (!entry.koKeywords || !isCharacter(entry)) continue;
      const posts = Math.max(0, Number(entry.count) || 0);
      const character = characterOf(entry.tag);
      for (const key of new Set(entry.koKeywords.map(keyOf))) {
        if (!postsByCharacter.has(key)) postsByCharacter.set(key, new Map());
        const byCharacter = postsByCharacter.get(key);
        byCharacter.set(character, (byCharacter.get(character) || 0) + posts);
      }
    }
    const topOf = byCharacter => {  // [the character with most posts, its posts, all posts]
      let top = '';
      let topPosts = -1;
      let all = 0;
      for (const [character, posts] of byCharacter) {
        all += posts;
        if (posts > topPosts) { top = character; topPosts = posts; }
      }
      return [top, topPosts, all];
    };
    // A word spread over many characters (top one under half of their posts).
    const sharedWord = key => {
      const byCharacter = postsByCharacter.get(key);
      if (!byCharacter || byCharacter.size < 2) return false;
      const [, top, all] = topOf(byCharacter);
      return all > 0 && top * 2 < all;
    };
    // The character list files some characters under their series ([캐릭터 > 마리오] for bowser too), so its name
    // counts for the character that has most posts both among those filed under it and among all listing the word.
    const listedUnder = new Map();  // word -> Map(character -> posts) of the characters the list files under it
    for (const entry of loaded.entries) {
      const key = entry.koName && isCharacter(entry) ? keyOf(entry.koName) : '';
      if (!key) continue;
      if (!listedUnder.has(key)) listedUnder.set(key, new Map());
      const byCharacter = listedUnder.get(key);
      const character = characterOf(entry.tag);
      byCharacter.set(character, (byCharacter.get(character) || 0) + Math.max(0, Number(entry.count) || 0));
    }
    const ownNameOf = (key, entry) => {
      const listed = listedUnder.get(key);
      if (!listed) return false;
      const [top, topPosts, all] = topOf(listed);
      return top === characterOf(entry.tag) && topPosts * 2 >= all && topOf(postsByCharacter.get(key) || new Map())[0] === top;
    };
    // A keyword several general tags list: the tag named exactly by it, with a tenth of the most used one's posts
    // ('뻗친 머리' cowlick, not messy_hair), else the tag whose own name starts with it, with a quarter ('샤워'
    // showering 샤워하기, 6.8K posts, not same-sex_bathing, 15K), is the word's tag. A word three or more of them
    // list with none holding a third of their posts ('장난치기') is no tag's word, and so are the words that say what
    // part a thing plays rather than the thing ('배경' in '해변을 배경으로' was tower).
    const generalListers = new Map();  // word -> general tags listing it, most posts first
    for (const entry of loaded.entries) {
      if (!entry.koKeywords || POPULAR_NOISE_TAG_RE.test(entry.tag) || entry.category === 1 || isCharacter(entry)) continue;
      for (const key of new Set(entry.koKeywords.map(keyOf))) {
        if (!generalListers.has(key)) generalListers.set(key, []);
        generalListers.get(key).push(entry);
      }
    }
    const KO_GENERIC_ROLE_WORDS = new Set(['배경', '배경으로']);
    const generalWordOwner = key => {
      if (KO_GENERIC_ROLE_WORDS.has(key)) return null;
      const listers = generalListers.get(key) || [];
      if (listers.length < 2) return undefined;
      const top = Number(listers[0].count) || 0;
      // ...when it is not far rarer than the most used one ('웃음' stays smile, 4.4M posts, not laughing, 24K).
      const exact = listers.find(item => keyOf(item.ko) === key);
      if (exact && (Number(exact.count) || 0) * 10 >= top) return exact;
      const own = listers.find(item => keyOf(item.ko).startsWith(key));
      if (own && (Number(own.count) || 0) * 4 >= top) return own;
      if (listers.length < 3) return undefined;
      const posts = listers.map(item => Math.max(0, Number(item.count) || 0));
      const all = posts.reduce((sum, value) => sum + value, 0);
      return all > 0 && Math.max(...posts) * 3 < all ? null : undefined;
    };
    const byTerm = new Map();
    for (const entry of loaded.entries) {
      if (!entry.koKeywords || !entry.koKeywords.length) continue;
      if (POPULAR_NOISE_TAG_RE.test(entry.tag) || entry.category === 1) continue;
      const character = isCharacter(entry);
      const ownName = keyOf(entry.ko);
      for (const term of entry.koKeywords) {
        const key = keyOf(term);
        if (key.length < 2 || !/[가-힣]/.test(key) || byTerm.has(key)) continue;
        if (character && KO_COMMON_WORDS_NOT_CHARACTERS.has(key)) continue;
        if (!character) {
          const owner = generalWordOwner(key);
          if (owner === null || (owner && owner !== entry)) continue;
        }
        if (sharedWord(key) && !(character ? ownNameOf(key, entry) : entry.category === 0 && ownName.includes(key))) continue;
        byTerm.set(key, entry);
      }
    }
    // A phrase a tag only lists as a keyword ('비 오는 밤' on totoro_bus_stop, 237 posts) would win as the longest
    // match over its own words ('비' rain, '밤' night): it gives way when one of them names a tag with ten times its posts.
    const wordPosts = new Map();  // word (one syllable too) -> posts of the most-used tag naming it
    for (const entry of loaded.entries) {
      if (!entry.koKeywords || POPULAR_NOISE_TAG_RE.test(entry.tag) || entry.category === 1 || isCharacter(entry)) continue;
      const posts = Math.max(0, Number(entry.count) || 0);
      for (const term of entry.koKeywords) {
        const key = keyOf(term);
        if (key && !key.includes(' ') && (wordPosts.get(key) || 0) < posts) wordPosts.set(key, posts);
      }
    }
    for (const [key, entry] of [...byTerm]) {
      if (!key.includes(' ')) continue;
      const posts = Math.max(0, Number(entry.count) || 0);
      // A general tag's own name ('나무 아래' under_tree) stays; a character's own name gives way only to far more used
      // words ('긴 머리 소녀' long-haired_girl_(motto_notto) to '긴 머리' long_hair).
      const ownName = keyOf(entry.ko) === key;
      if (ownName && !isCharacter(entry)) continue;
      const margin = ownName ? 100 : 10;
      if (key.split(/\s+/).some(word => (wordPosts.get(word) || 0) >= posts * margin)) byTerm.delete(key);
    }
    loaded.koTermIndex = [...byTerm.entries()].sort((a, b) => b[0].length - a[0].length);
    return loaded.koTermIndex;
  }

  // Korean words of a natural-language request that name a Danbooru tag, for the conversion prompt.
  // A term must start at a word start and may only be followed by a particle, so '사인' does not hit '디자인'.
  function koreanHints(text, opts = {}) {
    const loaded = ensureLoaded();
    const source = String(text || '');
    const limit = Math.max(1, Math.min(40, Number(opts.limit) || 12));
    if (!/[가-힣]/.test(source) || !loaded.entries.length) return { ok: true, items: [] };
    const lower = source.toLowerCase();
    const taken = new Array(lower.length).fill(false);
    const wordStart = new Set();
    let m;
    KO_WORD_RE.lastIndex = 0;
    while ((m = KO_WORD_RE.exec(lower))) wordStart.add(m.index);
    // Two terms written as one word ('전신누드' = 전신 full_body + 누드 nude, '전신샷'): the second starts a word
    // too, and the first may be followed by it. Both halves need two letters, so a particle is never a term.
    const index = koTermIndex(loaded);
    const terms = loaded.koTermMap || (loaded.koTermMap = new Map(index));
    const takesParticle = rest => {
      for (let k = rest.length; k >= 2; k -= 1) if (terms.has(rest.slice(0, k)) && KO_TERM_TAIL_RE.test(rest.slice(k))) return true;
      return false;
    };
    const joinedAt = new Set();
    for (const at of [...wordStart]) {
      const word = (/^[가-힣A-Za-z0-9]+/.exec(lower.slice(at)) || [''])[0];
      if (terms.has(word)) continue;
      for (let i = word.length - 2; i >= 2; i -= 1) {
        if (terms.has(word.slice(0, i)) && takesParticle(word.slice(i))) { wordStart.add(at + i); joinedAt.add(at + i); break; }
      }
    }
    const found = [];
    const seenTags = new Set();
    for (const [term, entry] of index) {
      let at = lower.indexOf(term);
      while (at >= 0) {
        const end = at + term.length;
        if (wordStart.has(at) && !taken.slice(at, end).some(Boolean)) {
          const tailMatch = /^[가-힣A-Za-z0-9]*/.exec(lower.slice(end));
          const tail = tailMatch ? tailMatch[0] : '';
          if (KO_TERM_TAIL_RE.test(tail) || joinedAt.has(end)) {
            for (let i = at; i < end; i += 1) taken[i] = true;
            if (!seenTags.has(entry.tag)) {
              seenTags.add(entry.tag);
              found.push({ at, term: source.slice(at, end), tag: entry.tag, display: entry.display, ko: entry.ko, koGroup: entry.koGroup || '', category: entry.category, count: entry.count, adult: entry.koAdult === true });
            }
            break;
          }
        }
        at = lower.indexOf(term, at + 1);
      }
    }
    found.sort((a, b) => a.at - b.at);
    return { ok: true, items: found.slice(0, limit).map(({ at, ...item }) => item) };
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
  // A character written by its bare name (furina, gentildonna) -> its tag with qualifiers (furina_(genshin_impact)),
  // when the most-used character tag of that name has two thirds of the posts of all of them, so a name two
  // characters share (kaga_(kancolle), kaga_(azur_lane)) stays unknown (built on first use).
  function bareCharacterIndex(loaded) {
    if (loaded.byBareCharacter) return loaded.byBareCharacter;
    const byName = new Map();  // name -> { entry: most-used character tag of it, all: posts of all of them }
    for (const entry of loaded.entries) {
      if (entry.category !== 4) continue;
      const name = String(entry.tagLower || entry.tag || '').replace(/(_\([^()]*\))+$/, '');
      if (!name || name === entry.tagLower) continue;
      const posts = Math.max(0, Number(entry.count) || 0);
      const seen = byName.get(name);
      if (seen) seen.all += posts;
      else byName.set(name, { entry, all: posts });
    }
    const byBare = new Map();
    for (const [name, { entry, all }] of byName) {
      if (all > 0 && (Number(entry.count) || 0) * 3 >= all * 2) byBare.set(name, entry);
    }
    loaded.byBareCharacter = byBare;
    return byBare;
  }

  function lookupTag(name) {
    const loaded = ensureLoaded();
    const key = lookupKey(name);
    if (!key || !loaded.entries.length) return null;
    const hit = loaded.byTag.get(key);
    if (hit) return { tag: hit.tag, category: hit.category, count: hit.count, alias: false };
    const target = aliasIndex(loaded).get(key) || (key.includes('(') ? null : bareCharacterIndex(loaded).get(key));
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
      activeCsvPath,
      koPack: { ...koPackInfo }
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
        koDesc: entry.koDesc || '',
        koGroup: entry.koGroup || '',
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

  // After the in-app Korean pack update: rebuild the merged list so the new pack is used right away.
  function reloadKoPack() {
    ensureLoaded(true);
    return status();
  }

  return {
    ensureLoaded,
    reloadKoPack,
    status,
    search,
    popular,
    lookupTag,
    koreanHints,
    checkForUpdate,
    updateFromHuggingFace
  };
}

module.exports = {
  CATEGORY_LABELS,
  KOREAN_GENERAL_TERMS,
  parseDanbooruCsv,
  parseKoreanCharacters,
  parseKoreanTagPack,
  createBooruTagDb
};
