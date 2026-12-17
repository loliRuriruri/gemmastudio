'use strict';

// Anima prompt core: the part of "Korean request -> Anima prompt" that needs no Electron, no network and
// no files. main.js (Gemma Studio) and the Imagination Studio Anima engine both call it, so the writer
// instructions, the request sent to the writer model and the final prompt assembly stay identical.
//
// The host does the rest: finding characters and their appearance, calling the writer model, caching.
//
//   const core = require('./anima-prompt-core');
//   const step = core.prepare({ request, looks, koreanHints, ... });   // -> { messages, options, ... }
//   const content = await callWriter({ model, messages: step.messages, ...step.options });
//   const out = core.finish({ content, ...sameInputs });               // -> { ok, prompt, negativePrompt, ... }
//
// tests/prompt/anima-golden.test.cjs pins the output of both main.js and this module to one record.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AnimaPromptCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  const inNode = typeof module === 'object' && module.exports && typeof require === 'function';
  let loaded = null;
  function libs() {
    if (!loaded) {
      loaded = inNode
        ? {
          PromptExtractor: require('./prompt-extractor'),
          PromptContract: require('./prompt-contract'),
          PromptParts: require('./prompt-parts'),
          AnimaCompiler: require('./anima-compiler')
        }
        : { PromptExtractor: root.PromptExtractor, PromptContract: root.PromptContract, PromptParts: root.PromptParts, AnimaCompiler: root.AnimaCompiler };
    }
    return loaded;
  }

  const ANIMA_SCHEMA = 'JSON 한 줄로만 답하세요: {"prompt":"...","negativePrompt":"..."}. Anima(애니 특화, Danbooru 태그·짧은 영문 혼합 학습) 프롬프트를 작성하세요. 소문자 쉼표 태그를 쓰고 일반 태그의 밑줄은 공백으로 바꾸되 score_7 같은 점수 태그만 밑줄을 유지하세요. 태그 순서는 [품질/메타/연도/안전] [인원(1girl, solo 등)] [캐릭터] [작품] [@아티스트] [의상/자세/배경/조명 일반 태그] 순서를 지키고, 창작 확장 시 자연어 보강 문장은 맨 뒤에만 최대 1~2문장으로 붙이세요. 아티스트 태그는 반드시 @를 앞에 붙이세요. 실사 카메라 블러·렌즈 플레어·컬러 그레이딩(shallow depth of field, lens flare, color grading, bokeh, film grain)은 사용자가 요청하지 않으면 넣지 마세요. Danbooru 외형 블록이 주어지면 캐릭터명(특히 밑줄 태그)·머리·눈·귀·꼬리 태그나 산문을 중복 출력하지 마세요. 체크포인트 정책(Base v1.0: masterpiece/best quality/score_7, Aesthetic v1.1: masterpiece/best quality만 허용·score_* 금지, Turbo v1.2 / v1.2b: 자동 품질·점수 태그 및 high quality·good quality·very aesthetic·absurdres·highres·ultra detailed·highly detailed·8K 같은 과도한 품질 강조 자동 삽입 금지)을 따르고 안전 태그(safe/sensitive/nsfw/explicit 중 하나. questionable은 Anima 등급 태그가 아니므로 쓰지 마세요)를 포함하세요. 사용자가 직접 적은 수동 태그·인용문·가중치·의도적 화풍 묘사는 유지하세요. 여러 캐릭터가 있으면 각 사람의 행동과 위치를 그 사람 옆에만 쓰고, 서로의 특징 태그를 한 목록으로 섞지 마세요. 사용자가 언급하지 않은 아티스트명·캐릭터를 지어내지 마세요. negativePrompt 기본값은 "worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts"이며 Aesthetic에서는 score_*를 빼고 사용자 고유 결함만 추가하세요.';
  const ANIMA_RS_LAYOUT_SCHEMA = 'JSON 한 줄로만 답하세요: {"people":["...","..."],"scene":"...","negativePrompt":"..."}. 다인 샘플러용으로 인물을 나눕니다. people는 2개 이상 6개 이하입니다. 각 항목은 서로 다른 한 사람만 담습니다. 소문자 쉼표 태그로 그 사람의 이름, 작품, 1girl 또는 1boy, 위치, 행동만 적으세요. 다른 사람의 이름이나 특징은 같은 항목에 넣지 마세요. 세미콜론은 쓰지 마세요. scene은 배경, 조명, 시간, 모두가 함께 있는 상황만 적고 캐릭터 이름, 머리, 눈, 옷은 넣지 마세요. negativePrompt 기본값은 "worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts"이며 사용자 고유 결함만 추가하세요.';
  const ANIMA_RS_SCENE_SCHEMA = 'JSON 한 줄로만 답하세요: {"prompt":"..."}. 다인 샘플러의 공통 장면만 소문자 쉼표 태그로 적으세요. 배경, 조명, 시간, 구도, 모두가 공유하는 상황만 포함하고 캐릭터 이름, 머리, 눈, 옷, 1girl, 1boy는 빼세요. 세미콜론은 쓰지 마세요.';
  const ANIMA_IMAGE_NOTE = ' 이미지→이미지(일반 img2img · VLM 자동 분석 없음) 모드: 목표 화풍·색감·조명·분위기와 유지할 핵심 외형만 간결한 소문자 쉼표 태그로 변환하세요. 사용자가 인물/성별(소녀·소년·여성·남성 등)을 명시하지 않은 풍경·사물·배경 요청에 1girl/1boy를 임의로 추가하지 말고, 원본에 없는 의상·머리카락·배경 소품을 지어내지 마세요.';
  const SNAPREF_STYLE_NOTE = ' SnapRef 화풍 모드: 화풍과 질감·채색은 참조 이미지가 담당합니다. 사용자가 명시하지 않은 아티스트 태그(@artist)나 화풍·매체·채색 스타일 태그(anime coloring, painterly, watercolor, oil painting, sketch 등)는 추가하지 말고, 인물·의상·행동·배경·구도만 작성하세요.';
  const SNAPREF_CHARACTER_NOTE = ' SnapRef 인물 참조 모드: 인물의 기본 외형은 참조 이미지가 담당합니다. 캐릭터 고유 머리색·눈색 등을 길게 나열하지 말고, 사용자가 명시한 의상·머리·눈 색상 변경과 행동·표정·포즈·배경·구도 중심으로 작성하세요.';
  const SNAPREF_MIX_BOTH_NOTE = ' SnapRef Mix(캐릭터+화풍 혼합) 모드: 캐릭터 기본 외형과 아티스트/화풍은 참조 이미지가 담당합니다. 임의의 캐릭터 외형 묘사나 @artist·화풍 태그를 새로 덧붙이지 말고 장면·행동·표정·구도·배경·조명 중심으로 작성하세요. 사용자가 직접 명시한 의상·머리·표정 변경이나 화풍 표현은 그대로 유지하세요.';
  const SNAPREF_MIX_CHARACTER_NOTE = ' SnapRef Mix(캐릭터 참조) 모드: 캐릭터 기본 외형은 참조 이미지가 담당합니다. 임의의 외형 태그를 새로 붙이지 말고 장면·행동·구도 중심으로 작성하며, 화풍이나 아티스트 태그는 사용자가 직접 요청한 경우에만 포함하세요.';
  const SNAPREF_MIX_STYLE_NOTE = ' SnapRef Mix(화풍 참조) 모드: 화풍·질감은 참조 이미지가 담당하고 캐릭터는 프롬프트가 담당합니다. 사용자가 묘사한 캐릭터 외형과 장면을 모두 작성하되 임의 @artist 태그는 추가하지 마세요.';
  const WRITER_RETRY_NOTE = ' 이전 응답 JSON 구문이 손상되었거나 문자열 내부 큰따옴표(") 이스케이프가 누락되었습니다. 문자열 내부의 큰따옴표는 반드시 \\" 로 이스케이프하고 닫는 괄호까지 유효한 단일 JSON 객체로 한 줄로 출력하세요.';
  const MOSS_SNAPREF_FIDELITY = ' FIDELITY: SNAPREF_CONCISE. Keep every user-stated subject token, action, clothing/hair/color edit, setting, framing and quoted text concisely. Never invent photography, lens, bokeh, film or colour-grading prose that suppresses the reference illustration style.';
  const POSE_TAGS_NOTE = ' 사용자가 프롬프트에 영문 포즈·구도·카메라 시점·시선·표정 태그(예: high angle, from above, cowboy shot, contrapposto, looking back, dutch angle, wink 등)를 함께 적었다면 누락하지 말고 해당 모델의 자연스러운 영문 묘사 안에 정확히 녹여 반영하세요.';
  const WRITER_CLOSING = ' 설명, 마크다운은 쓰지 마세요. JSON은 하나의 코드펜스 또는 코드펜스 없는 객체 하나로만 답하세요.';

  // The Anima part of the writer's system prompt.
  //   rsPeopleIds: subject ids for the RS v2 people sampler (2-6), else null.
  //   looksCount: how many characters were resolved (SnapRef v3 says verified/unverified).
  // The writer's part for each prompt grammar (dialect) of a single Anima prompt.
  const ANIMA_DIALECT_NOTES = Object.freeze({
    tag: ' 문법: 태그. 프롬프트 전체를 Danbooru 태그로만 쓰세요. 문장이나 태그가 아닌 여러 단어 묘사(performing on stage, joyful expression 같은)는 쓰지 말고 가장 가까운 태그(stage, smile 등)로 쓰세요.',
    hybrid: ' 문법: 혼합. 태그로 말할 수 있는 것은 모두 Danbooru 태그로 쓰고, 태그로 말하기 어려운 관계·분위기·구도만 맨 뒤에 짧은 영어 문장 1~2개로 덧붙이세요. 태그로 이미 쓴 내용은 문장에서 반복하지 마세요. 태그가 아닌 여러 단어 묘사를 쉼표 태그처럼 쓰지 마세요.',
    natural: ' 문법: 자연어. 품질·등급 태그 뒤에 장면 전체를 영어 문장 1~3개로 쓰세요. 캐릭터는 태그가 아니라 "Furina from Genshin Impact"처럼 이름과 작품으로, 인원은 one girl처럼 단어로 쓰고, Danbooru 외형 블록의 머리·눈·의상도 문장 속 단어로 쓰세요. 쉼표 태그 나열은 하지 마세요.'
  });

  function animaSchema(input = {}) {
    const { PromptExtractor } = libs();
    const mode = String(input.mode || 'text');
    const snapRefMode = String(input.snapRefMode || '');
    if (Array.isArray(input.rsPeopleIds)) {
      const ids = input.rsPeopleIds;
      let schema = `JSON 한 객체만 답하세요: {"people":[{"subjectId":"...","prompt":"..."}],"scene":"...","negativePrompt":"..."}. people는 ${ids.length}명이고 subjectId는 다음만 사용합니다: ${ids.join(', ')}. 각 prompt는 그 subjectId의 한 사람만 담습니다. 다른 사람의 이름이나 특징은 넣지 마세요. 세미콜론은 쓰지 마세요. scene은 배경, 조명, 공유 상황만 적고 특정 인물의 외모는 넣지 마세요.`;
      schema += PromptExtractor.animaInstruction(input.profileId);
      if (mode === 'image') schema += ANIMA_IMAGE_NOTE;
      if (snapRefMode === 'style') schema += SNAPREF_STYLE_NOTE;
      else if (snapRefMode === 'cs' || snapRefMode === 'char') schema += SNAPREF_CHARACTER_NOTE;
      return schema;
    }
    let schema = input.rsLayout ? ANIMA_RS_LAYOUT_SCHEMA : (input.rsSceneOnly ? ANIMA_RS_SCENE_SCHEMA : ANIMA_SCHEMA);
    schema += PromptExtractor.animaInstruction(input.profileId);
    if (!input.rsLayout && !input.rsSceneOnly && input.dialect) schema += ANIMA_DIALECT_NOTES[libs().AnimaCompiler.animaDialect(input.dialect)];
    if (mode === 'image') schema += ANIMA_IMAGE_NOTE;
    const policy = input.snapRefV3Policy || null;
    if (policy && !input.rsLayout && !input.rsSceneOnly && typeof PromptExtractor.snapRefV3Instruction === 'function') {
      schema += PromptExtractor.snapRefV3Instruction(policy, { status: Number(input.looksCount) > 0 ? 'verified' : 'unverified' });
    } else if (snapRefMode === 'style') {
      schema += SNAPREF_STYLE_NOTE;
    } else if (snapRefMode === 'cs' || snapRefMode === 'char') {
      schema += SNAPREF_CHARACTER_NOTE;
    } else if (snapRefMode === 'mix') {
      if (input.snapRefHasChar && input.snapRefHasStyle) schema += SNAPREF_MIX_BOTH_NOTE;
      else if (input.snapRefHasChar) schema += SNAPREF_MIX_CHARACTER_NOTE;
      else if (input.snapRefHasStyle) schema += SNAPREF_MIX_STYLE_NOTE;
    }
    return schema;
  }

  // The writer's system prompt for any image/video kind, around that kind's schema.
  function systemPrompt(input = {}) {
    const { PromptExtractor } = libs();
    const kind = input.kind;
    const dialect = kind === 'anima' && input.dialect ? libs().AnimaCompiler.animaDialect(input.dialect) : '';
    const fidelityNote = (kind === 'moss' && input.snapRefMode === 'moss')
      ? MOSS_SNAPREF_FIDELITY
      : (kind === 'anima' && typeof PromptExtractor.animaFidelityInstruction === 'function'
        ? PromptExtractor.animaFidelityInstruction(input.fidelity, input.profileId, dialect)
        : PromptExtractor.fidelityInstruction(input.fidelity));
    const poseNote = ['real', 'moss', 'qwen', 'ming'].includes(kind) && !(kind === 'ming' && input.mingFormat === 'json') && !input.rsLayout && !input.rsSceneOnly
      ? POSE_TAGS_NOTE
      : '';
    return `당신은 로컬 생성 모델용 프롬프트 설계자입니다. ${input.schema}`
      + `${PromptExtractor.safetyInstruction(input.safety, dialect)}`
      + `${fidelityNote}`
      + poseNote
      + (input.appearanceText ? PromptExtractor.appearanceRule(kind, dialect) : '')
      + WRITER_CLOSING + (Number(input.attempt) > 0 ? WRITER_RETRY_NOTE : '');
  }

  function userMessages(input = {}) {
    const context = String(input.context || '');
    const appearanceText = String(input.appearanceText || '');
    const koTagHintText = String(input.koTagHintText || '');
    return [
      ...(context ? [{ role: 'user', content: `참고할 최근 대화입니다. 이 안의 가장 최근 사용자 확정 프롬프트를 우선하세요.\n\n${context}` }] : []),
      { role: 'user', content: `현재 생성 요청:\n${input.request}` + (appearanceText ? `\n\nCharacter appearance from Danbooru:\n${appearanceText}` : '') + (koTagHintText ? `\n\n${koTagHintText}` : '') }
    ];
  }

  // Sampling options of the writer request (everything but model and messages).
  // The fidelity setting also sets how freely the writer samples: strict 0.3, balanced 0.55, creative 0.75
  // (a retry stays at 0, the Ming layout JSON at 0.2).
  const FIDELITY_TEMPERATURE = Object.freeze({ strict: 0.3, balanced: 0.55, creative: 0.75 });
  function requestOptions(input = {}) {
    const kind = input.kind;
    const mingJson = kind === 'ming' && input.mingFormat === 'json';
    const fidelity = input.fidelity ? libs().PromptExtractor.fidelityLevel(input.fidelity) : 'balanced';
    return {
      stream: false,
      reasoning_effort: 'none',
      temperature: Number(input.attempt) > 0 ? 0.0 : (mingJson ? 0.2 : FIDELITY_TEMPERATURE[fidelity] ?? 0.55),
      top_p: 0.9,
      // Qwen's contract asks for a ~400-500 word observed-frame description, and Moss
      // may emit a Layout JSON, so both need more room than the tag-based models.
      max_tokens: kind === 'ming' ? (mingJson ? 3200 : 1800) : kind === 'qwen' ? 1600 : kind === 'moss' ? 1200 : 700,
      repeat_penalty: 1.04
    };
  }

  // Korean words of the request that name Danbooru tags (local Korean tag pack), given to the writer model
  // so '카우보이 샷' becomes cowboy shot and '뒷모습' from behind instead of a loose guess. Video prompts skip it.
  //   koreanHints(text, { limit }) -> { items: [{ term, display, koGroup, category, adult }] } (booru-tag-db)
  // A character is hinted only when the appearance lookup named it too (characters: its tags, from the looks and
  // from the lookups that failed): everyday words the pack also lists as a character's name ('보이는' ->
  // inkling_boy) are not characters the lookup finds, and a character whose looks could not be fetched still
  // reaches the writer under its tag. Below nsfw, the pack's adult-content words are not hinted either.
  function koreanHintText(request, kind, koreanHints, safety, characters) {
    if (kind === 'video' || !/[가-힣]/.test(String(request || ''))) return '';
    try {
      if (typeof koreanHints !== 'function') return '';
      const level = libs().PromptExtractor.safetyLevel(safety);
      const named = new Set((Array.isArray(characters) ? characters : []).map(tag => String(tag || '').toLowerCase().replace(/ /g, '_')));
      const items = (koreanHints(request, { limit: 16 }).items || [])
        .filter(item => (item.category !== 4 || named.has(String(item.tag || '').toLowerCase()))
          && !(item.adult && (level === 'sfw' || level === 'mild')))
        .slice(0, 12);
      if (!items.length) return '';
      const lines = items.map(item => `- ${item.term} → ${item.display}${item.koGroup ? ` (${item.koGroup})` : ''}`);
      const use = kind === 'anima'
        ? 'Use these Danbooru tags for those words.'
        : 'Use these as the meaning of those words and write them in the model\'s own English wording.';
      return `Danbooru tags for Korean words in this request (${use} Do not add tags for words the request does not contain):\n${lines.join('\n')}`;
    } catch {
      return '';
    }
  }

  function safetyTag(safety) {
    return libs().PromptExtractor.safetyLevels[safety]?.animaTag || 'safe';
  }

  function looksForCompiler(looks) {
    const { PromptExtractor } = libs();
    return (looks || []).map(hit => {
      const expanded = typeof PromptExtractor.expandAnimaAppearanceTraits === 'function'
        ? PromptExtractor.expandAnimaAppearanceTraits(hit)
        : [{ canonicalTag: hit.tag, category: 4 }]
          .concat(hit.copyright ? [{ canonicalTag: hit.copyright, category: 3 }] : [])
          .concat((hit.traits || []).map(tag => (typeof tag === 'string' ? { canonicalTag: tag } : tag)));
      return {
        subjectId: hit.subjectId || hit.tag,
        traits: expanded
      };
    });
  }

  function fallbackNegative(profileId) {
    return libs().PromptExtractor.defaultNegative('anima', profileId);
  }

  // Final negative prompt: Anima picks between the user's and the writer's negative, then every kind
  // gets the safety terms of its rating.
  function negative(input = {}) {
    const { PromptExtractor, AnimaCompiler } = libs();
    let base = input.fallbackNegative;
    if (input.kind === 'anima') {
      const converted = input.parsedNegative == null ? '' : String(input.parsedNegative);
      const chosen = AnimaCompiler.selectNegative({
        profile: input.profileId,
        userNegative: input.fallbackNegative,
        convertedNegative: converted,
        useConverted: converted.trim() !== ''
      });
      base = chosen.text;
    }
    return PromptExtractor.safetyNegative(input.safety, base, input.request);
  }

  // A shared scene (RS sampler) compiled as Anima tags, with no subject of its own.
  function finishScene(scene, input = {}) {
    return libs().AnimaCompiler.assembleConvertedAnima({
      llmText: scene,
      tagLookup: input.tagLookup,
      profile: input.profileId,
      safety: safetyTag(input.safety),
      userText: '',
      sourceText: input.request || ''
    }).text;
  }

  // The writer's Anima prompt compiled into the final prompt: quality/safety prefix, appearance of the
  // resolved characters, the user's own weights and quotes, tag lint against the local DB.
  function finishPrompt(input = {}) {
    const { PromptExtractor, PromptParts, AnimaCompiler } = libs();
    const policy = input.snapRefV3Policy || null;
    const writerText = (policy && typeof PromptExtractor.snapRefV3WriterPrompt === 'function')
      ? PromptExtractor.snapRefV3WriterPrompt(input.llmPrompt, input.request, policy, [])
      : input.llmPrompt;
    const dialect = AnimaCompiler.animaDialect(input.dialect);
    const assemble = llmText => AnimaCompiler.assembleConvertedAnima({
      llmText,
      dialect,
      tagLookup: input.tagLookup,
      profile: input.profileId,
      safety: safetyTag(input.safety),
      appearance: looksForCompiler(input.looks),
      snapRefTwoCharacters: Boolean(policy?.snapRefTwoCharacters),
      userText: PromptParts.preservableUserFragments(input.request, { ignoreBareScores: input.mirroredAutoScores }),
      sourceText: input.request
    });
    let compiled = assemble(writerText);
    // Detail expansion (balanced, creative): drawn with this conversion's nonce from what the prompt lacks, then
    // compiled with the writer's tags so it is ordered, linted and deduplicated like them. (Tags: not in natural.)
    const details = typeof AnimaCompiler.proposeDetails === 'function' && dialect !== 'natural'
      ? AnimaCompiler.proposeDetails({ text: compiled.text, sourceText: input.request, fidelity: input.fidelity, profile: input.profileId, nonce: input.nonce, safety: safetyTag(input.safety) })
      : [];
    if (details.length) compiled = assemble([writerText, ...details].filter(Boolean).join(', '));
    const autoOrigins = new Set(['llm', 'profile', 'appearance']);
    const autoScores = [...new Set(
      (compiled.parts || [])
        .filter(item => item && item.kind === 'tag' && autoOrigins.has(item.origin) && !item.weightText)
        .map(item => String(item.canonicalTag || item.text || '').toLowerCase().replace(/ /g, '_'))
        .filter(tag => /^score_\d+$/.test(tag))
    )];
    return {
      text: compiled.text,
      dialect,
      autoScores,
      details,
      tagLint: compiled.tagLint || null,
      // C7: origin ranges plus the text they index, so the inspector can tell if the prompt changed later.
      promptSegments: Array.isArray(compiled.segments) ? { text: compiled.text, items: compiled.segments } : null,
      parts: compiled.parts || []
    };
  }

  function policyRevision() {
    const { PromptExtractor } = libs();
    return PromptExtractor.ANIMA_PROMPT_POLICY_REVISION || PromptExtractor.PROMPT_POLICY_REVISION || '';
  }

  // One Anima conversion for a host other than Gemma Studio's main process (single prompt; the RS
  // multi-person paths stay in main.js for now). The host finds the characters (looks) and calls the
  // writer model with { messages, ...options }.
  //   request, context, profile ('base'|'aesthetic'|'turbo'|'turbo_b'), safety, fidelity, mode ('text'|'image'),
  //   dialect ('tag'|'hybrid'|'natural', default hybrid),
  //   looks, appearance (false = no appearance block), koreanHints(text, opts), snapRefMode, snapRefRolePolicy,
  //   snapRefRoles, snapRefTwoCharacters, snapRefCount
  function resolve(input = {}) {
    const { PromptExtractor, PromptContract } = libs();
    const kind = 'anima';
    const request = String(input.request || '').trim().slice(0, 12000);
    const safety = PromptExtractor.safetyLevel(input.safety);
    const fidelity = PromptExtractor.fidelityLevel(input.fidelity);
    const profile = PromptExtractor.animaProfile(input.profile);
    const rawSnapMode = String(input.snapRefMode || '').trim().toLowerCase();
    const snapRefMode = ['cs', 'char', 'style', 'mix'].includes(rawSnapMode) ? rawSnapMode : '';
    const snapRefV3Policy = PromptContract.snapRefV3PromptConfig({
      target: kind,
      snapRefMode,
      snapRefRolePolicy: input.snapRefRolePolicy,
      snapRefRoles: input.snapRefRoles,
      snapRefTwoCharacters: input.snapRefTwoCharacters,
      snapRefCount: input.snapRefCount
    });
    const snapRefRoles = snapRefV3Policy ? snapRefV3Policy.snapRefRoles : (snapRefMode === 'mix' ? String(input.snapRefRoles || '').trim() : '');
    const snapRefHasChar = snapRefV3Policy
      ? snapRefV3Policy.snapRefHasChar
      : (snapRefMode === 'mix' ? snapRefRoles.split(',').some(r => r === 'char' || r === 'cs') : (snapRefMode === 'cs' || snapRefMode === 'char'));
    const snapRefHasStyle = snapRefV3Policy
      ? snapRefV3Policy.snapRefHasStyle
      : (snapRefMode === 'mix' ? snapRefRoles.split(',').some(r => r === 'style' || r === 'cs') : (snapRefMode === 'style' || snapRefMode === 'cs'));
    const snapAppearanceAllowed = snapRefV3Policy
      ? (!snapRefV3Policy.snapRefHasChar || snapRefV3Policy.snapRefTextCompanion)
      : !(snapRefMode === 'cs' || snapRefMode === 'char' || (snapRefMode === 'mix' && snapRefHasChar));
    const appearanceAllowed = input.appearance !== false && snapAppearanceAllowed;
    return {
      kind, request, safety, fidelity, profileId: profile.id, mode: String(input.mode || 'text'),
      dialect: libs().AnimaCompiler.animaDialect(input.dialect),
      context: String(input.context || '').trim().slice(-16000),
      snapRefMode, snapRefV3Policy, snapRefHasChar, snapRefHasStyle, appearanceAllowed,
      // How many characters the host should look up for this request.
      appearanceLimit: snapRefV3Policy?.snapRefTextCompanion ? 1 : 3,
      looks: appearanceAllowed && Array.isArray(input.looks) ? input.looks : [],
      mirroredAutoScores: Array.isArray(input.mirroredAutoScores) ? input.mirroredAutoScores : [],
      tagLookup: input.tagLookup
    };
  }

  function prepare(input = {}) {
    const { PromptExtractor } = libs();
    const r = resolve(input);
    const appearanceText = PromptExtractor.appearanceBlock(r.looks);
    // Characters the lookup found (even with the appearance block off, as main.js passes them) and characterTags:
    // those it named but found no looks for (its issues).
    const named = (Array.isArray(input.looks) ? input.looks : []).map(hit => hit && hit.tag)
      .concat(Array.isArray(input.characterTags) ? input.characterTags : []).filter(Boolean);
    const koTagHintText = koreanHintText(r.request, r.kind, input.koreanHints, r.safety, named);
    const schema = animaSchema({
      profileId: r.profileId, mode: r.mode, dialect: r.dialect, snapRefV3Policy: r.snapRefV3Policy, snapRefMode: r.snapRefMode,
      snapRefHasChar: r.snapRefHasChar, snapRefHasStyle: r.snapRefHasStyle, looksCount: r.looks.length
    });
    const attempt = Number(input.attempt) > 0 ? 1 : 0;
    return {
      ...r,
      schema,
      appearanceText,
      koTagHintText,
      messages: [
        { role: 'system', content: systemPrompt({ kind: r.kind, schema, safety: r.safety, fidelity: r.fidelity, profileId: r.profileId, dialect: r.dialect, appearanceText, attempt }) },
        ...userMessages({ context: r.context, request: r.request, appearanceText, koTagHintText })
      ],
      options: requestOptions({ kind: r.kind, attempt, fidelity: r.fidelity }),
      policyRevision: policyRevision()
    };
  }

  // content: the writer's raw reply. Returns { ok, prompt, negativePrompt, autoScores, tagLint, promptSegments }
  // or { ok: false, code, errors } when the reply breaks the contract.
  function finish(input = {}) {
    const { PromptContract } = libs();
    const r = resolve(input);
    const interpreted = PromptContract.interpretWriterContent(String(input.content || ''), {
      route: r.kind,
      finishReason: input.finishReason || '',
      structuredJson: false,
      aspectRatio: '1:1, 1024 × 1024 px',
      sourceText: r.request,
      requireSourceQuotes: false
    });
    if (!interpreted.ok) {
      return { ok: false, code: interpreted.code || (interpreted.via === 'invalid' ? 'invalid' : 'text'), errors: Array.isArray(interpreted.errors) ? interpreted.errors : [] };
    }
    const parsed = interpreted.payload;
    const envelopeValue = interpreted.envelope && interpreted.envelope.value ? interpreted.envelope.value : {};
    const parsedNegative = typeof envelopeValue.negativePrompt === 'string' ? envelopeValue.negativePrompt : parsed.negativePrompt;
    const compiled = finishPrompt({
      llmPrompt: parsed.prompt, request: r.request, looks: r.looks, profileId: r.profileId, safety: r.safety,
      snapRefV3Policy: r.snapRefV3Policy, mirroredAutoScores: r.mirroredAutoScores, tagLookup: r.tagLookup,
      fidelity: r.fidelity, nonce: input.nonce, dialect: r.dialect
    });
    return {
      ok: true,
      prompt: compiled.text,
      negativePrompt: negative({ kind: r.kind, parsedNegative, fallbackNegative: fallbackNegative(r.profileId), profileId: r.profileId, safety: r.safety, request: r.request }),
      autoScores: compiled.autoScores,
      details: compiled.details,
      tagLint: compiled.tagLint,
      promptSegments: compiled.promptSegments,
      subjectIds: r.looks.map(hit => hit.subjectId).filter(Boolean),
      profileId: r.profileId,
      safety: r.safety,
      fidelity: r.fidelity,
      dialect: compiled.dialect,
      policyRevision: policyRevision()
    };
  }

  return {
    animaSchema,
    systemPrompt,
    userMessages,
    requestOptions,
    koreanHintText,
    safetyTag,
    looksForCompiler,
    fallbackNegative,
    negative,
    finishScene,
    finishPrompt,
    policyRevision,
    resolve,
    prepare,
    finish
  };
});
