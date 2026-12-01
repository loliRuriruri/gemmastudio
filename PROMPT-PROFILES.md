# 크리에이터 허브 프롬프트 프로필 (1단계 완료)

작성일: 2026-10-31
대상: `I:\GemmaStudio_Deployment`

---

## 1. 무엇을 했나

Creator Hub의 4개 모델에 대해 **공식 프롬프트 지침을 코드에 반영**했습니다.
이전에는 짧은 자체 규칙만 있었으나, 이제 각 모델 제작사가 공개한 지침을 따릅니다.

### 참조한 공식 자료

| 모델 | 공식 자료 |
|---|---|
| Krea 2 | `krea-ai/krea-2` → `docs/prompting.md`, `docs/expansion.txt` |
| MOSS-Image | `OpenMOSS/MOSS-Image` → `skills/moss-image-prompt-enhancer/SKILL.md` |
| Qwen-Image 2.1 | `QwenLM/Qwen-Image-2.1` → `system_prompt_t2i.txt`, `system_prompt_edit.txt` |
| Anima | Hugging Face `circlestone-labs/Anima` 모델 카드 "Prompting" |

### 반영된 핵심 규칙

**Krea 2** (`real`)
- 충실성 우선: 명시되지 않은 사물·소품·인물·동물 추가 금지
- 매체 지정("사진", "일러스트", "3D 렌더")을 그대로 따를 것
- 불릿·JSON·마크다운 없는 **하나의 응집된 영문 단락**
- 화면에 표시할 문자는 큰따옴표로 정확히 인용
- 이미 상세한 요청은 확장하지 말고 다듬기

**Anima** (`anima`)
- 소문자 쉼표 태그, 일반 태그의 밑줄은 공백으로 (단 `score_7`은 밑줄 유지)
- 태그 순서: `[품질/메타/연도/안전] [1girl/1boy] [캐릭터] [작품] [@아티스트] [일반]`
- 아티스트 태그는 **반드시 `@` 접두사**
- Danbooru/Gelbooru 표기가 다르면 **Gelbooru** 우선
- 기본 네거티브: `worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, chromatic aberration`

**Qwen-Image 2.1** (`qwen`)
- 생성: 완성된 화면을 **관찰자가 묘사**하듯 장문 한 단락
  - 첫 문장에 매체·스타일·피사체·배경 팔레트
  - 배경 → 상단 → 좌/중앙/우 → 하단 순으로 훑기
  - 문장의 약 1/3은 위치 표현으로 시작
  - **조명은 반드시 별도 문장**
  - `masterpiece`/`8K`/`highly detailed` **금지**
  - 마지막은 전체 구도·팔레트·분위기로 닫는 한 문장
- 편집: 지시문 형태, 지목한 속성만 강하게 변경, 나머지는 입력 충실도 유지
  - 유지할 것은 외형 재묘사 대신 **유형·위치·역할**로만 지칭
  - 얼굴 정체성·제품 디자인·원본 매체는 암묵적 불변
  - 다중 이미지는 `<image1>`, `<image2>`로 지칭하고 역할 명시

**MOSS-Image** (`moss`)
- 기본은 **캡션**(자연스러운 영문 산문, 공간 관계는 문장으로)
- 포스터·다중 패널·정밀 배치를 명시한 경우에만 **Layout JSON**
  - `bbox`는 좌상단 기준 실제 픽셀 `xyxy`
  - 캡션에 좌표·layout 필드를 넣지 말 것
- 품질 태그 남발 금지

---

## 2. 함께 고친 버그 3건

### (1) JSON 스키마 강제가 텍스트를 누락시킴

`llama-server`의 `response_format: json_schema` 문법 강제 모드에서 모델이
**따옴표 이스케이프를 회피하려고 문장을 중간에 끊었습니다.**

```
"prompt": "... Across the top center, the word "     ← 여기서 종료
```

`finish_reason: stop`이므로 토큰 부족이 아니라 스키마 제약 때문이었습니다.
→ **스키마 전달을 제거**하고 자유 텍스트로 받은 뒤 파서가 JSON을 추출하도록 변경.
→ 검증: `"COFFEE"` 보존 확인.

### (2) 토큰 한도 부족

Qwen은 400~500단어를 요구하는데 `max_tokens: 700`이었습니다.
→ 모델별 차등: **qwen 1800 / moss 1200 / 그 외 700~900**

### (3) 잘린 응답 복구

응답이 끊겨도 조용히 실패하지 않도록, 이미 출력된 `prompt` 문자열을 복구하는
`salvageTruncated()`를 추가하고 `truncated: true`로 표시합니다.

---

## 3. 검증 결과 (실제 DGX Qwen 호출)

| 모델 | 결과 | 길이 | 특징 |
|---|---|---|---|
| Krea 2 | ✅ | 459자 | 영문 단락, 네거티브 포함 |
| Anima | ✅ | 251자 | 품질·안전 태그 선두, 소문자 태그 |
| Qwen 2.1 | ✅ | 1,233자 | `"COFFEE"` 보존, 보일러플레이트 없음 |
| MOSS | ✅ | 453자 | 캡션 형식 |

**4/4 통과**

---

## 4. 수정 파일

| 파일 | 변경 |
|---|---|
| `src/prompt-extractor.js` | 4개 프로필 지침 전면 재작성, 편집 분기, `salvageTruncated`, `defaultNegative` |
| `src/main.js` | `expandCreatorPrompt` 스키마 강화 + 모델별 `max_tokens`, JSON 스키마 제거, anima 네거티브 연동 |

---

## 5. 2단계: 크리에이터 허브 한글 → 영문 변환 (완료)

### 문제였던 것

Creator Hub의 **생성하기** 버튼과 채팅 명령 모두, 한글 프롬프트를 그대로 생성 엔진에
넘기고 있었습니다.

```js
// renderer.js (수정 전)
const expanded = ... : ['qwen','moss'].includes(command.kind)
  ? { prompt: command.prompt || text }     // ← qwen/moss는 변환 자체를 건너뜀
  : await window.gemma.expandCreatorPrompt(...);
```

- `qwen`/`moss`는 **변환을 아예 건너뛰어** 한글이 영어 전용 모델로 들어갔습니다.
- Creator Hub의 `startCreatorGeneration()`은 **변환 단계가 아예 없었습니다**(채팅 명령에만 존재).

### 수정 내용

**1) 채팅 명령 (`executeCreatorCommand`)** — 4개 모델 전부 변환 경로로 통일.
변환 실패 시 원문을 그대로 보내되 사용자에게 이유를 표시합니다.

**2) Creator Hub 생성 (`startCreatorGeneration`)** — 변환 단계 신규 추가.
- 랜덤 태그 모드와 영상 v2v/controlnet(프롬프트 선택 사항)은 제외
- 변환된 `negativePrompt`가 비어 있을 때만 모델 기본값으로 채움
- 변환 실패는 생성 자체를 막지 않고 토스트로 알림

### 검증 (실제 DGX Qwen, 한글 요청 → 영문)

| 모델 | 한글 요청 | 결과 |
|---|---|---|
| Krea 2 | 노을 지는 해변에서 산책하는 커플, 따뜻한 역광, 얕은 심도 | ✅ 387자 영문 사진 묘사 + 네거티브 |
| Anima | 파란 트윈테일 소녀가 학교 옥상에서 바람을 맞고 있는 애니 일러스트 | ✅ 311자, `masterpiece, best quality, highres, safe, 1girl…` 태그 순서 준수 |
| Qwen 2.1 | 미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 크게 | ✅ 1,105자, `"COFFEE"` 보존 |
| MOSS | 겨울 산장 앞에서 눈사람을 만드는 아이들 사진 | ✅ 476자 캡션 |

**4/4 통과** (한글 잔존 없음, 길이 충분, 잘림 없음)

### 이제 되는 것

채팅창에 이렇게 입력하면:
```
크리에이터 허브에서 파란 트윈테일 소녀가 옥상에서 바람 맞는 애니 만들어줘
```
→ 모델 감지(`anima`) → Anima 공식 규칙으로 영문 태그 생성 → 생성 실행.

Creator Hub 탭에서 한글로 입력하고 **생성하기**를 눌러도 동일하게 변환됩니다.

### 남은 제약

- **영상(video)** 은 기존 규칙을 유지하며 변환 대상에 포함됩니다.
- 변환은 **DGX Qwen 호출**이므로 1~3초가 추가됩니다(생성 대기 중 상태 표시됨).
- DGX가 꺼져 있으면 변환이 실패하고 **원문 그대로** 생성이 진행됩니다(경고 토스트).

---

## 6. 프롬프트 자동 변환 ON/OFF 스위치 (완료)

손으로 쓴 태그를 그대로 쓰고 싶을 때가 있어, 변환을 끌 수 있게 했습니다.

### 위치 (2곳)

| 위치 | 용도 |
|---|---|
| **Creator Hub 하단 액션바** — `프롬프트 자동 변환` 체크박스 | 즉시 적용. 누르는 순간 저장되고 토스트로 확인 |
| **설정 다이얼로그** — `크리에이터 프롬프트 자동 변환` | 기본값 관리. "저장하고 적용" 시 반영 |

두 곳은 서로 동기화됩니다(액션바에서 바꾸면 다이얼로그 체크박스도 따라감).

### 동작

| 스위치 | Creator Hub "생성하기" | 채팅 명령 |
|---|---|---|
| **ON** (기본) | 한글 → 모델별 공식 규칙 영문 변환 | 동일 |
| **OFF** | 입력한 프롬프트를 **그대로** 전송 | 동일 |

꺼짐 상태에서는 진행 메시지도 `생성 요청을 준비하는 중`으로 바뀌어 변환을 건너뛴 것이 드러납니다.

### 저장

`settings.json`의 `creatorPromptTranslate`(기본 `true`).
`readSettings()`가 기본값과 병합하므로 기존 설정 파일에 키가 없어도 켜진 상태로 동작합니다.

### 랜덤 태그 모드

`creatorRandomMode`(태그 새로 뽑기)는 원래 자체 태그 소스를 쓰므로 스위치와 무관하게
변환을 거치지 않습니다.

---

## 7. 콘텐츠 수위(세이프티) 선택 (완료)

4단계 수위를 추가했습니다. 프롬프트 지침과 네거티브 프롬프트 양쪽에 반영됩니다.

### 단계

| 값 | 표시 | 설명 | Anima 태그 |
|---|---|---|---|
| `sfw` | 전체이용가 | 노출·성적 표현 없음 | `safe` |
| `mild` | 약한 노출 | 수영복·스포츠웨어 등, 성적 행위 없음 | `sensitive` |
| `nsfw` | 성인 | 성인 대상 노출·성적 표현 허용 | `nsfw` |
| `explicit` | 노골적 | 노골적 성적 묘사 허용 | `explicit` |

### 위치 (2곳, 동기화)

- **Creator Hub 하단 액션바** — `수위` 드롭다운 (즉시 적용·저장)
- **설정 다이얼로그** — `콘텐츠 수위` 셀렉트 (저장하고 적용 시 반영)

### 동작 방식

1. **지침 주입** — 시스템 프롬프트에 `CONTENT RATING: …` 블록을 붙여 생성 어조를 지시
2. **Anima 안전 태그 강제** — 모델이 다른 태그를 냈더라도 선택한 수위 태그로 **덮어씀**
   (예: `sfw` 선택 시 `nsfw` 태그가 나와도 `safe`로 교체)
3. **네거티브 자동 병합**
   - `sfw`/`mild` → `nsfw, nude, naked, topless, lingerie, …` 억제어를 네거티브에 추가
   - `nsfw`/`explicit` → 억제어를 넣지 않고, 기본 네거티브가 비었을 때만 안전 기준(`child, minor, …`)을 채움

### 검증 (실제 DGX 호출)

```
=== Anima 안전 태그 ===
  OK  sfw       → safe, masterpiece, best quality
  OK  mild      → sensitive, masterpiece, best quality
  OK  nsfw      → nsfw, masterpiece, best quality
  OK  explicit  → explicit, masterpiece, best quality

=== Krea 네거티브 ===
  sfw      → nsfw, nude, naked, topless, lingerie, …  (억제어 YES)
  explicit → child, minor, underage, teen, loli, shota (억제어 no)

=== 어조 비교 ===
  sfw      : "…wearing a modest one-piece swimsuit…"
  explicit : "…an adult woman wearing a swimsuit, standing confidently…"
```

### 안전 장치

- **미성년자 성적 묘사는 수위와 무관하게 차단** — 기존 `containsSexualMinorRequest()`가
  변환 단계에서 먼저 거부합니다.
- `nsfw`/`explicit` 단계에서도 네거티브에 `child, minor, underage, teen, loli, shota`를
  기본 포함해 성인 묘사를 전제로 합니다.

### 저장

`settings.json`의 `creatorSafetyLevel` (기본 `sfw`). `readSettings()`가 기본값과 병합하므로
기존 설정 파일에 키가 없어도 `sfw`로 동작합니다.

---

## 8. 프롬프트 변환 충실도(Fidelity) 조절 (완료)

자동 변환된 프롬프트가 **원래 설명에 얼마나 충실한지** 조절합니다.
"요청에 없는 것을 얼마나 지어낼 수 있는가"를 정하는 옵션입니다.

### 단계

| 값 | 표시 | 동작 |
|---|---|---|
| `strict` | 설명에 충실 | 요청한 요소만. 날씨·시간·조명·배경 디테일 등 **창작 추가 금지**. 구도·기본 조명처럼 이미지에 반드시 필요한 것만 중립적으로 |
| `balanced` | 균형 (기본) | 명시된 요소는 그대로 유지, **빈 곳만** 자연스럽게 보완. 주 피사체를 새로 만들지 않음 |
| `creative` | 창작 확장 | 핵심 피사체·개수·색·문자는 유지하되 **분위기·디테일을 적극적으로 풍부하게** |

### 위치 (2곳, 동기화)

- **Creator Hub 하단 액션바** — `변환` 드롭다운 (즉시 적용·저장)
- **설정 다이얼로그** — `프롬프트 변환 충실도`

### 동작 방식

시스템 프롬프트에 `FIDELITY: STRICT|BALANCED|CREATIVE` 블록을 붙입니다.
Creator Hub의 채팅 경로와 생성 버튼 경로 **양쪽 모두**에 적용됩니다.

### 검증 (실제 DGX 호출)

요청: `빨간 우산을 든 여성이 골목에 서 있다` (날씨·시간·조명·배경은 미지정)

| 단계 | 길이 | 창작어 | 결과 예시 |
|---|---|---|---|
| **strict** | 204자 | **0개** | "…with natural lighting, focusing on the subject and the red umbrella as the primary visual elements." |
| **balanced** | 611자 | 1개 | "…The alley features textured walls and **wet pavement, suggesting recent rain**." |
| **creative** | 761자 | 4개 | "…a narrow, **atmospheric** alleyway… **bokeh**, **shadow**, **texture** …" |

- 길이: strict 204 < balanced 611 < creative 761 ✅
- 창작어: strict 0 → creative 4 ✅
- 세 결과 모두 상이 ✅

즉 `strict`는 요청한 것만 담아 **태그에 가깝고**, `creative`는 장면을 풍부하게 채웁니다.

### 저장

`settings.json`의 `creatorFidelityLevel` (기본 `balanced`).
기존 설정 파일에 키가 없어도 `balanced`로 동작합니다.

### 참고

- 충실도는 **자동 변환이 켜져 있을 때만** 의미가 있습니다.
  `프롬프트 자동 변환`을 끄면 입력한 프롬프트가 그대로 전달되므로 충실도 설정도 적용되지 않습니다.
- 수위(Safety)와 충실도(Fidelity)는 **독립적**이며 함께 적용됩니다.

---

## 9. 한국어 프롬프트 처리 (검증 완료)

Creator Hub의 모든 모델은 **한국어 입력을 받아 영문 프롬프트로 변환**합니다.
언어 규칙은 `prompt-extractor.js`의 `messages()`에 명시되어 있습니다:

> The prompt must be in English (visible text inside the image keeps its own script).

### 규칙

| 구분 | 처리 |
|---|---|
| 장면 설명(본문) | **항상 영문**으로 변환 |
| 이미지에 그려질 문자 | **원문 언어 유지** (한국어면 한국어) |

즉 "서울 골목에 선 여성"은 영어 묘사로 바뀌지만,
"간판에 '커피'라고 써줘"는 `"커피"`가 그대로 인용됩니다.

### 실측 검증 (실제 DGX Qwen)

**1) 한국어 장면 → 영문 변환 (4/4)**

| 모델 | 결과 |
|---|---|
| Krea 2 | 528자 — "A photorealistic medium shot of a woman with long blue hair standing in a narrow Seoul alleyway during a rainy night…" |
| Anima | 351자 — `masterpiece, best quality, highres, newest, safe, 1girl, solo, silver hair…` |
| Qwen | 665자 — 본문 영문, `"커피"` 그대로 유지 |
| MOSS | 668자 — 영문 캡션 |

**2) 화면에 한국어가 들어가야 하는 경우**

| 항목 | 결과 |
|---|---|
| 인용 텍스트 | `"안녕하세요"` |
| 한국어 원문 유지 | ✅ |
| 본문(설명)은 영문 | ✅ |

**3) 수위 + 한국어 조합 (Anima, 4/4)**

```
sfw      → safe, …
mild     → sensitive, …
nsfw     → nsfw, …
explicit → explicit, …
```

**4) 충실도 + 한국어 조합**

| 단계 | 길이 | 내용 |
|---|---|---|
| strict | 637자 | 요청 요소 위주 |
| creative | 1,001자 | 분위기·질감 확장 |

### 참고: 수위 태그는 앱 경로에서만 적용됨

Anima 안전 태그 강제는 `main.js`의 `expandCreatorPrompt()`에서 수행됩니다.
`prompt-extractor.js`를 직접 호출하면 태그가 붙지 않으므로, 검증 시 앱 경로를 그대로 재현해야 합니다.
(실제 앱은 항상 `expandCreatorPrompt()`를 거치므로 문제 없음)