# GemmaStudio 프롬프트 변환과 Danbooru 태그

이 문서는 GemmaStudio Creator가 자연어를 생성용 프롬프트로 바꾸고, 그 과정에 Danbooru 캐릭터 태그를 넣는 방식을 적는다. 기준 소스는 `I:\GemmaStudio_Deployment\_dgx_work\asar_live\src`다. 이 폴더는 Git 원격이 없다. 실행 파일에 들어가는 묶음은 `I:\GemmaStudio_Deployment\app\resources\app.asar`이고, 소스를 고친 뒤에는 `_dgx_work\repack-asar.js`로 그 파일을 다시 만든다.

변환과 그림 그래프는 분리되어 있다. 변환은 로컬 채팅 모델과 Danbooru 조회가 한다. 그림의 UNet, CLIP, VAE, KSampler는 변환이 끝난 문장을 받기만 한다.

## 1. 파일

| 파일 | 하는 일 |
|---|---|
| `src/main.js` | `expandCreatorPrompt`, Danbooru HTTP, 캐릭터 외형 조립, IPC |
| `src/prompt-extractor.js` | 모델별 지시문, 안전·충실도, Anima 프로필, 태그 필터, 외형 선별, 태그를 문장에 붙이는 함수 |
| `src/preload.js` | 렌더러가 부르는 IPC 이름 |
| `src/renderer.js` | 생성 버튼, 변환 켜기, 태그·작가·화풍 입력, 변환 뒤에 고른 태그를 붙이는 시점 |

로컬 데이터는 `I:\GemmaStudio_Deployment\GemmaStudio_Data` 아래다.

| 파일 | 내용 |
|---|---|
| `danbooru-characters.csv` | 캐릭터 이름 사전. 태그, 카테고리 4, 게시 수, 이름. 머리·눈·옷은 없다 |
| `fcdb-characters.csv` | 로컬 외형 보강. 기본은 꺼져 있다 |

## 2. 화면에서 생성까지

생성 버튼은 `renderer.js`의 `startCreatorGeneration`이다.

1. 프롬프트 자동 변환이 켜져 있으면(`creatorPromptTranslate`, 기본 켜짐) 입력 문장을 `expandCreatorPrompt`에 보낸다.
2. 랜덤 태그 모드, 영상 참조 모드, Anima 누드 필터는 이 변환을 타지 않는다.
3. 변환 결과가 칸에 복사된 뒤 가중치만 바꾼 경우에는 다시 번역하지 않는다.
4. JSON 파싱에 실패하면(`via === 'text'`) 생성하지 않는다. 변환되지 않은 한국어를 그림 프롬프트로 넣지 않는다.
5. 자동 변환이 꺼져 있고 외형 자동이 필요하면 `creator:appearance-only`만 호출한다. 문장 전체를 다시 쓰지는 않는다.
6. 그 다음 고른 작가, 화풍, 일반 태그를 프롬프트 끝에 붙인다. 함수는 `stampCreatorArtists`, `stampCreatorStyles`, `stampCreatorTags`다.
7. 변환된 네거티브를 생성에 넣을지는 `creatorUseConvertedNegative`다. 기본은 꺼져 있다. 켜져 있고 변환 네거티브가 비어 있지 않을 때만 칸의 네거티브를 바꾼다.

Anima는 외형 자동 스위치와 상관없이 캐릭터 외형을 항상 조회한다. Krea 2, Qwen, MOSS, 영상은 `creatorUseCharacterAppearance`가 켜져 있을 때만 조회한다. 이 판정은 `creatorAppearanceOption`이다.

다인 샘플러(Anima, MOSS)는 세 갈래다.

- 사용자가 이미 `;`로 2명에서 6명을 나눴으면 각 조각을 따로 변환하고 다시 `;`로 잇는다.
- `;`가 없고 다인 샘플러가 켜져 있으면 `rsLayout`으로 한 번에 인물 배열과 공통 장면을 받는다.
- 공통 장면 칸에 한글이 있으면 `rsScene`으로 장면만 변환한다. 이 호출은 외형 조회를 끈다.

## 3. IPC

`preload.js`가 렌더러에 여는 이름이다.

| 렌더러 | 채널 | 메인 |
|---|---|---|
| `expandCreatorPrompt` | `creator:expand-prompt` | `expandCreatorPrompt` |
| `appearanceOnly` | `creator:appearance-only` | `findCharacterAppearance` 후 원문 뒤에 외형 블록을 붙임 |
| `searchDanbooruTags` | `danbooru:tags` | `searchDanbooruTags` |
| `searchDanbooruArtists` | `danbooru:artists` | `searchDanbooruArtists` |
| `searchDanbooruStyles` | `danbooru:styles` | `searchDanbooruStyles` |

채팅 이미지 분석은 `prompt:extract`다. 생성용 자연어 변환과 다른 경로이고, `prompt-extractor.js`의 `messages()`와 `tagMessages()`를 쓴다.

## 4. expandCreatorPrompt

`main.js`의 `expandCreatorPrompt`가 변환 한 번이다. 대상은 `video`, `real`, `anima`, `qwen`, `moss`다. 그 외는 `real`로 본다.

입력은 이렇게 자른다.

- `request`: 최대 12000자
- `context`: 최근 대화의 끝 16000자
- `animaProfile`: 선택 파일 이름. `aesthetic`가 있으면 Aesthetic, `turbo`가 있으면 Turbo, 아니면 Base
- 안전 등급이 없으면 `sfw`, 충실도가 없으면 `balanced`

반환에는 `conversion.via`가 있다.

| via | 의미 |
|---|---|
| `llm` | 모델이 JSON을 돌려 줬고 파싱에 성공 |
| `text` | JSON이 없거나 파싱 실패. 프롬프트는 비운다 |
| `offline` | 로컬 채팅 서버가 1.8초 안에 응답하지 않음. 입력 문장을 그대로 둔다 |
| `error` | HTTP 실패 또는 예외. 입력 문장을 그대로 둔다 |
| `fallback` | 요청 문장이 비어 있음 |
| `rs-count` | 다인 변환인데 인물이 2명에서 6명이 아님 |

순서다.

1. 문장이 비면 모델을 부르지 않는다.
2. 로컬 채팅 서버를 확인한다. 호출 주소는 `http://${SERVER_HOST}:${SERVER_PORT}/v1/chat/completions`다.
3. 다인 장면 전용(`rsScene`)이 아니고 `appearance !== false`이면 `findCharacterAppearance`를 먼저 실행한다.
4. 모델별 한국어 스키마에 안전 문장, 충실도 문장, 외형 규칙을 붙여 시스템 프롬프트로 보낸다.
5. 사용자 메시지에는 현재 요청과, 외형이 있으면 `Character appearance from Danbooru:` 블록을 붙인다.
6. 온도 0.55, `top_p` 0.9, 시간 제한 45초다. 출력 토큰은 Qwen 1600, MOSS 1200, 나머지 700이다.
7. `<think>`와 코드 펜스를 지우고, 응답에서 처음 나오는 `{...}`만 `JSON.parse`한다.
8. Anima는 파싱 뒤에 `applyAnimaSafetyTag`와 `shapeAnimaPrompt`로 안전 태그와 체크포인트 품질 태그를 다시 맞춘다. 본문의 다른 문장은 태그로 다시 쓰지 않는다.
9. 캐릭터 외형이 있으면 `stabilizeAppearance`가 변환된 문장에 그 태그를 캐릭터 옆에 붙인다.

`prompt-extractor.js`의 `messages()`는 같은 규칙을 영문으로 갖고 있다. 생성 변환의 실제 시스템 프롬프트는 그 함수가 아니라 `main.js` 안의 한국어 `schemas`다.

## 5. 모델별 출력 계약

모두 JSON 한 줄만 요구한다. 설명, 마크다운, 코드 펜스는 금지다.

### Krea 2 (`real`)

`{"prompt":"..."}`. 하나의 영문 단락이다. 태그 나열이 아니다. 사용자가 말한 피사체, 행동, 색, 배치를 유지하고, 말하지 않은 사물·인물·의상·재질을 만들지 않는다. `masterpiece` 같은 품질 문구와 계획 태그를 넣지 않는다. 화면에 보일 글자는 큰따옴표로 인용한다.

### Qwen Image 2.1

`{"prompt":"..."}`. 완성된 화면을 관찰자가 묘사하는 긴 영문이다. 첫 문장에 매체와 피사체, 이후 위치 순서로 훑고, 조명은 별도 문장이다. `masterpiece`, `8K`, `highly detailed`, 해상도, 비율, `create` 같은 지시 동사는 금지다.

### MOSS

`{"prompt":"..."}`. 기본은 영문 캡션이다. 포스터, 여러 칸, 글자나 물체의 정확한 배치를 요청한 경우에만 Layout JSON을 쓴다. bbox는 왼쪽 위 기준 픽셀 `xyxy`다.

### 영상

`{"prompt":"...","audioPrompt":"..."}`. 움직임은 `prompt`, 환경음과 효과음은 `audioPrompt`다. 대사와 내레이션은 사용자가 말한 경우에만 넣는다.

### Anima

`{"prompt":"...","negativePrompt":"..."}`.

- 소문자 쉼표 태그.
- 일반 태그의 밑줄은 공백. `score_7`만 밑줄을 유지.
- 순서: 품질·메타·연도·안전, 인원(`1girl` 등), 캐릭터, 작품, `@작가`, 일반 태그.
- 작가 태그에는 `@`가 필요하다.
- 짧은 영문 문장을 섞는 것을 허용한다.
- 사용자가 말하지 않은 작가와 캐릭터를 만들지 않는다.
- 여러 사람이면 각 사람의 행동과 위치를 그 사람 옆에만 쓴다.

이 허용 때문에 모델이 `realistic skin texture`, `cinematic lighting`, `8k` 같은 문장을 쓰면 그 문장은 샘플러까지 간다. `shapeAnimaPrompt`는 그 문장을 지우지 않는다.

스키마에 적힌 네거티브 예시와 체크포인트 기본 네거티브는 문구가 조금 다르다. 스키마 예시는 `artist name`과 `chromatic aberration`을 포함한다. 실제 빈 네거티브를 채우는 값은 아래 프로필이다. 모델이 네거티브를 적어 주면 그 문장을 프로필 규칙으로 정리한다.

## 6. 안전 등급과 충실도

`prompt-extractor.js`의 `safetyLevels`, `fidelityLevels`.

| 안전 | Anima 태그 | 네거티브에 더하는 것 |
|---|---|---|
| `sfw` 전체이용가 | `safe` | 노출·성적 표현 어휘 |
| `mild` 약한 노출 | `sensitive` | 누드·성행위 어휘 |
| `nsfw` | `nsfw` | 네거티브가 완전히 비었을 때만 `bad anatomy, extra limbs` |
| `explicit` | `explicit` | 추가 어휘 없음 |

`applyAnimaSafetyTag`는 문장 안의 `safe`, `sensitive`, `nsfw`, `explicit`를 지운 뒤 설정 등급 하나를 맨 앞에 붙인다. 모델이 다른 등급을 적어도 설정값이 이긴다.

| 충실도 | 하는 일 |
|---|---|
| `strict` 설명에 충실 | 요청한 요소만. 구도·조명·매체처럼 그림에 꼭 필요한 것만 최소로 |
| `balanced` 균형 | 말한 내용은 유지하고, 비어 있는 구도·조명·배경만 조금만 채운다 |
| `creative` 창작 확장 | 핵심은 유지하고 분위기, 질감, 조명을 보탠다 |

외형 블록 규칙은 충실도와 별개다. 머리, 눈, 옷은 모델이 직접 쓰지 말고 변환 뒤에 코드가 붙인다고 시스템 프롬프트에 적는다.

## 7. Anima 체크포인트 뒤처리

`animaProfiles`와 `animaProfile()`.

| 프로필 | 파일 | 스텝 | CFG | 샘플러 | 긍정 앞부분 | 네거티브 |
|---|---|---|---|---|---|---|
| Base | `anima-base-v1.0.safetensors` | 40 | 4.5 | ER-SDE, Simple | `masterpiece, best quality, score_7` | `worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts` |
| Aesthetic | `anima-aesthetic-v1.1.safetensors` | 30 | 4 | ER-SDE, Simple | `masterpiece, best quality` | score 없음. `chromatic aberration` 포함 |
| Turbo | `anima-turbo-v1.1.safetensors` | 10 | 1 | Euler, Simple | Base와 같은 `score_7` | Base와 같은 score 네거티브 |

`shapeAnimaPrompt`는 쉼표로 나누고, 맨 앞의 품질 태그 덩어리와 안전 태그 하나를 걷어 낸 다음 프로필 긍정을 앞에 다시 붙인다. 장면 태그는 남긴다. Aesthetic는 `score_숫자`를 긍정과 네거티브에서 뺀다. Turbo CFG는 1이라 일반 KSampler는 네거티브를 샘플링에 쓰지 않는다. 네거티브 문장은 칸과 변환 결과에는 남긴다.

이 스텝, CFG, 샘플러는 변환 함수가 생성 요청에 덮어쓰지 않는다. 화면의 기본값 버튼과 추천 수치 표시가 이 프로필을 읽는다. 드롭다운으로 파일만 바꾸면 스텝과 CFG 칸은 그대로다.

선택 목록은 Base, Aesthetic v1.1, Turbo v1.1만 보여 준다. `anima_turboV11.safetensors`는 디스크에 있어도 목록에서 숨긴다. 그 이름이 저장돼 있으면 복원 때 Base로 비운다.

## 8. 캐릭터를 찾는 순서

`findCharacterAppearance`가 사용자 원문에서 최대 3명을 고른다.

1. `«태그»`가 있으면 그 태그만 쓴다. 사전 검색과 모델 추출은 하지 않는다. `pinnedCharacterTags`가 `« »` 안을 밑줄 태그로 만든다. 예: `«hatsune miku»`는 `hatsune_miku`.
2. 없으면 `danbooru-characters.csv`를 메모리 인덱스로 읽고 `matchCharacterNames`로 찾는다. 두 글자 버킷으로 후보를 줄이고, 한글은 조사 경계, 영문은 영숫자 경계를 본다. 더 긴 이름과 게시 수가 많은 태그를 우선한다. `소녀`, `애니메이션`, `실사` 같은 일반 명사는 `NAME_GENERIC`에서 제외한다.
3. 사전에서 한 명도 없으면 로컬 모델에게 Danbooru 태그를 JSON으로 묻는다. `extractAppearanceNames`. 최대 3명, 이름 없는 묘사로 캐릭터를 만들지 말라고 지시한다. 시간 제한은 그 호출 쪽에 있다.
4. 각 태그에 대해 Danbooru `related_tag.json`을 조회한다.

## 9. related_tag.json 에서 외형만 고르기

`lookupCharacterAppearance`.

- 주소: `https://danbooru.donmai.us/related_tag.json?search[query]=태그`
- User-Agent: `GemmaStudio/1.0`
- 같은 태그는 `characterAppearanceCache`에 프로세스 동안 남긴다.
- 응답의 대표 태그가 카테고리 4(캐릭터)가 아니면 버린다.
- `traitsFromRelated`는 빈도 0.3 이상만 본다.
- 작품(카테고리 3) 하나까지를 시리즈로 둔다.
- 일반 태그(카테고리 0) 중에서 머리 길이, 머리색 하나, 눈색 하나, 옷, 귀, 꼬리, 날개, 리본처럼 외형으로 인정한 것만 최대 14개 고른다.
- 표정, 시선, 구도, 배경, 가슴 크기, 서 있기, 앉아 있기는 `APPEARANCE_SKIP`이라 버린다.

fcdb 보강(`creatorFcdbAppearance`, 기본 꺼짐)이 켜져 있으면:

- Danbooru 결과가 있으면 그 특징 뒤에 로컬 특징을 더해 14개까지 맞춘다.
- Danbooru 조회가 실패하면 로컬 특징만으로 그 캐릭터를 만든다.
- 보강이 꺼져 있고 조회가 실패하면 그 캐릭터의 외형은 빠진다. 이름 사전만으로는 머리·눈·옷이 나오지 않는다.

원문에 전신 누드, 나체, 알몸, `nude`, `naked`가 있고 바로 뒤가 부정이 아니면 `omitClothingTraits`가 옷·속옷·신발 특징을 뺀다.

## 10. 외형 태그를 문장에 넣는 방법

자동 변환이 켜져 있으면 `stabilizeAppearance`다.

- Anima: 각 캐릭터를 `태그, 특징, 특징`으로 만들고, 사람 사이는 `;`다. 모델이 이미 적은 같은 이름·같은 특징 조각은 지운 뒤 그 묶음을 문장 끝에 붙인다.
- 다른 모델: `이름은 has 특징 and 특징.` 문장을 단락 끝에 붙인다. 특징의 밑줄은 공백이 된다.
- 원문이 머리색이나 눈색을 직접 말했으면 그 슬롯의 Danbooru 색은 넣지 않는다. 사용자가 말한 색이 남는다.
- 최대 3명이다.

자동 변환이 꺼져 있고 외형이 필요하면 `creator:appearance-only`다. `stabilizeAppearance`를 쓰지 않고, 원문 뒤에 외형 블록 텍스트를 줄바꿈으로 붙인다. 블록 형식은 `appearanceBlock`이다.

```
hatsune_miku (Hatsune Miku, vocaloid): long_hair, twintails, blue_eyes
```

Anima 다인에서 외형은 `assignCreatorRsLooks`가 각 인물 문장에 이름이 들어 있는 쪽으로 나눈다. 한 칸에 둘 이상이면 빈 칸으로 옮긴다.

## 11. 태그 검색창, 작가, 화풍

태그 입력은 `runCreatorTagSearch`다. 250ms 뒤에 검색하고, 새 입력이 오면 이전 요청을 무시한다.

`tagQuery` 조건:

- 앞뒤 공백 제거, 밑줄은 공백, 소문자
- 2자 이상 48자 이하
- `^[a-z0-9 ]+$`만 허용. 한글 검색어는 이 칸에서 나가지 않는다

`searchDanbooruTags` 순서:

1. `https://danbooru.donmai.us/autocomplete.json?search[query]=검색어&search[type]=tag&limit=20`
2. 응답이 실패했거나, 태그 칸이 받을 항목이 없으면 `https://danbooru.donmai.us/tags.json`
3. 검색식은 단어를 `*단어*단어*`로 잇고 `search[order]=count`, `limit=20`이다. 이 JSON이 `https://danbooru.donmai.us/tags` 목록과 같은 검색이다.

Danbooru 카테고리 번호:

| 번호 | 의미 | 쓰는 칸 |
|---|---|---|
| 0 | 일반 | 태그 |
| 1 | 작가 | 작가 |
| 3 | 작품 | 태그, 화풍 |
| 4 | 캐릭터 | 태그 칸에는 넣지 않음. 외형 조회만 |
| 5 | 메타 | 태그 |

`tagSuggestions`는 0, 3, 5만 남기고 8개에서 자른다. 작가 칸은 카테고리 1, 화풍 칸은 카테고리 3이다. 작가·화풍 칸이 비어 있으면 `tags.json`에서 그 카테고리의 인기 20개를 한 번 받아 `danbooruPopularReady`에 둔다. 검색 요청은 8초면 취소하고, 다음 입력이 오면 `AbortController`로 이전 요청을 끊는다.

고른 항목은 `localStorage`에 탭별로 남는다.

- 태그: `gemma-studio-creator-tags`, 최대 8개
- 작가: 최대 6개, 가중치 0.5에서 1.8
- 화풍: 최대 4개

붙이는 시점은 변환이 끝난 뒤다.

- Anima 태그는 밑줄 그대로 쉼표 뒤에 붙는다. 이미 같은 토큰이 있으면 중복하지 않는다.
- 다른 모델의 태그는 공백으로 풀어 `Additional details:` 문장으로 붙인다.
- Anima 작가는 `@이름`이다. 가중치가 1이 아니면 `( @이름:1.2 )` 형식이다.
- 다인 샘플러가 준비된 상태면 이 추가는 인물 프롬프트가 아니라 공통 장면 칸에 들어간다.

## 12. Danbooru 연결이 실패하는 지점

실패 지점은 프롬프트 변환 모델이 아니다. `danbooru.donmai.us`다.

앱이 부르는 주소:

| 용도 | 주소 | 실패하면 |
|---|---|---|
| 태그·작가·화풍 자동완성 | `/autocomplete.json` | `/tags.json`으로 한 번 더 시도 |
| 태그 목록 대체 | `/tags.json` | 빈 배열. 화면에 오류 문구 없음 |
| 인기 작가·화풍 | `/tags.json?search[category]=1 또는 3` | 빈 배열 또는 이전에 받아 둔 목록 |
| 캐릭터 외형 | `/related_tag.json` | 그 캐릭터 외형 생략. fcdb가 켜져 있으면 로컬 특징으로 대체 |

요청 헤더는 `Accept: application/json`, `User-Agent: GemmaStudio/1.0`이다. Cloudflare가 스크립트 요청에 403 인증 페이지(`Just a moment...`)를 주거나 연결을 리셋하면 `response.ok`가 아니거나 `fetch`가 예외가 된다. 검색 함수는 그 경우를 빈 배열로 삼킨다. 브라우저로 `/tags`를 여는 것과 앱의 `fetch`는 같은 대우를 받지 않는다.

`related_tag.json`에는 `tags.json` 대체가 없다. 태그 검색이 살아 있어도 캐릭터 머리·눈·옷은 이 주소가 실패하면 빠진다.

## 13. 변환 결과와 그림 그래프

변환이 만든 `prompt`와 `negativePrompt`만 생성 옵션으로 넘어간다. Anima 그래프 로더는 변환과 별개로 고정이다.

- UNet: 고른 `anima-*.safetensors`
- CLIP: `qwen_3_06b_base.safetensors`, 타입 `stable_diffusion`
- VAE: `qwen_image_vae.safetensors`
- 샘플: `KSampler`. 스텝, CFG, 샘플러, 스케줄러, 시드는 화면 값

Krea 2는 CLIP만 `qwen3vl_4b_fp8_scaled.safetensors`, 타입 `krea2`다. VAE 파일은 Anima와 같다. 실사처럼 보이는 Anima 결과는 이 로더가 Krea로 바뀌어서가 아니다. 변환문이 사진 표현을 포함하거나, 샘플러·체크포인트가 그 모델의 기본값과 다를 때 난다.

## 14. 손대지 않는 경로

- Anima 누드 필터는 선택한 UNet을 쓰지 않고 별도 그래프와 누드 프롬프트 칸을 쓴다. 일반 변환을 타지 않는다.
- 랜덤 태그 모드는 `AnimaRandomTags`가 만든 태그를 쓰고 자연어 변환을 하지 않는다.
- 채팅의 이미지 분석(`prompt:extract`)은 생성 변환 스키마를 쓰지 않는다.
