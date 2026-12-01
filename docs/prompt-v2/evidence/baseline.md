# G0 기준선 — GemmaStudio 프롬프트 경로

작성: 2026-12-01. 읽기 전용. 소스 수정, 프로세스 종료, `app.asar` 덮어쓰기, 런처 재빌드, 체크포인트 삭제, localStorage 초기화는 하지 않았다. 이미지 생성과 `node --test` 실행도 하지 않았다.

대조한 gs107 보고는 다음 둘이다. 설계서 01–03은 사실이 아니라 가설로만 읽었다.

- `I:\GemmaStudio_Deployment\_dgx_work\docs\prompt-conversion.md`
- `I:\GemmaStudio_Deployment\_dgx_work\docs\prompt-review-adopt-2026-12-01.md`

판정: **확인** = 그 문장의 동작이 소스와 같다. **불일치** = 그 문장이 소스와 다르다. **미확인** = 이번 조사로 닫지 못했다.

실행 중인 앱이 읽는 묶음과 읽은 소스가 같은지, asar 헤더의 SHA-256 integrity와 `asar_live\src` 파일을 비교했다. 아래 8개는 크기와 해시가 같다. 따라서 이 문서의 줄 번호는 지금 배포 asar 안의 그 파일에 대한 것이다.

| 파일 | 바이트 | SHA-256 |
|---|---:|---|
| `src/main.js` | 390048 | `e8d8666acd1d223f4a796963a374a45cc491d7eaf398bb007009df7817ee5432` |
| `src/renderer.js` | 544099 | `3885debcc6d037ad09e62d1204e3b76e6f97a53a77c6ba68efd1d39d2c5e8999` |
| `src/prompt-extractor.js` | 59322 | `2451697450b801bdf6f1f76549865d10f5d754def25247bc5ec8bf79405b6bbe` |
| `src/preload.js` | 7359 | `d53c8a9e82d9a5082247f31b2983711b46ed1340d3b5abbc2a3f2f94f218ec34` |
| `src/qwen-workflow.js` | 3546 | `6e28f2495c207bd76114a1ae3ba3fdebb156f0e0ce6ef4dd77b933c504e78490` |
| `src/moss-workflow.js` | 9541 | `0e84b35d9719aebdc1497e2f1840c8f0fc556dc4839c92281cef21c943738402` |
| `src/finev4-workflow.js` | 10985 | `9ff92150dbfcea99d566483f7c61d384ebf4a6e0a4c51f21e6db7498af562d30` |
| `src/index.html` | 175497 | `e8f29b314fd0cd73afc7aa39ff678b82af8bad37b4e9fbb664ef707e8573590f` |

asar 전체와 소스 트리 전체를 파일마다 다시 풀어서 비교하지는 않았다. 위 8개 외 파일의 일치는 **미확인**이다.

## 1. 라이브 `app.asar`

| 항목 | 값 |
|---|---|
| 경로 | `I:\GemmaStudio_Deployment\app\resources\app.asar` |
| 크기 | 1,857,557바이트 |
| SHA-256 | `3B3F25638348E58955F9015E53955ECE8C1196DC810ADDE080956F25E2CEED37` |
| 기록 시각(UTC) | 2026-11-30T19:43:52.3254072Z |
| 보고된 gs107 해시 | 같음. **확인** |

파일은 다른 프로세스가 열고 있다. 배타 읽기는 공유 위반으로 실패했다. Restart Manager는 프로세스를 멈추지 않고 PID **44576** `Gemma Studio Deployment`를 잠금 프로세스로 돌려줬다. 부모는 PID 12836 `GemmaStudio.exe`이다. 자식으로 gpu, utility, renderer가 있다. 프로세스는 종료하지 않았다. llama 심(`llama-server-shim.exe`, 포트 표기 46454)도 그대로 두었다.

## 2. Node

- `node -v` → `v26.13.0`
- `node --help`에 `--test`가 있다. “launch test runner on startup”. 테스트 러너는 **있다**. 스위트는 실행하지 않았다.

## 3. 생성 클릭부터 큐까지

클릭과 단축키는 둘 다 `startCreatorGeneration`이다.

- `index.html`의 `#creatorGenerateButton`
- `renderer.js` `elements.creatorGenerateButton.addEventListener('click', startCreatorGeneration)` 약 6739행
- Ctrl+Enter도 같은 함수, 약 6750행

`startCreatorGeneration` (`renderer.js` 5595) 순서:

1. `creatorGenerationOptions()` (4922)로 폼을 읽는다. 시드는 `creatorSeedChoice` (2786).
2. `applyCreatorSamplerRecommendation(options)` (1225, 호출은 5612). 토글 `creatorUseRecommendedSampler`의 코드 기본값은 `false` (`main.js` `defaults` 294). 켜져 있으면 스텝과 CFG만 바꾼다. Anima 누드 모드는 추천을 건너뛴다. 추천은 변환 **앞**에 한 번만 적용된다.
3. 자동 변환이 켜져 있고, 랜덤 태그·영상 v2v/controlnet·Anima 누드가 아니면 변환한다.
   - 다인 샘플러가 켜져 있고 `;`/`；`로 2–6조각이면 `expandCreatorRsPeople` (5498).
   - 다인이고 조각이 아니면 `expandCreatorRsNatural` (5534, `rsLayout: true`).
   - 그 외 단일 경로는 `window.gemma.expandCreatorPrompt` (5650).
4. 가중치만 바뀐 칸은 변환을 건너뛴다. 아래 6절.
5. 도장 순서 (5784–5787): `stampCreatorArtists` → `stampCreatorStyles` → `stampCreatorTags` → `stampCreatorSnapRefCount`. 보고의 도장 순서와 **확인**.
6. `window.gemma.generateCreator(call)` (5824) → preload `generateCreator` → IPC `creator:generate` → `generateCreator` (`main.js` 2444, 핸들 5870).
7. 이미지는 `buildCreatorImageGraph` (1722). 영상은 `creatorVideoConditioningSpec` 후 필요하면 `buildCreatorVideoConditioningGraph`를 먼저 큐에 넣고, 이어서 `buildCreatorVideoGraph` (2068).
8. 큐 함수는 **`queueCreatorGraph`** (`main.js` 2121). `POST http://${SERVER_HOST}:${CREATOR_PORT}/prompt`, 본문 `{ prompt: graph, client_id, extra_pnginfo }`. 반환은 `prompt_id`. 영상은 컨디셔닝 캐시가 없으면 이 함수가 **두 번** 호출된다 (2618, 2703). 시드가 들어가는 것은 두 번째 샘플 그래프다.

채팅의 `executeCreatorCommand` (1279)는 생성 버튼 경로가 아니다. 같은 IPC를 쓴다.

## 4. IPC 소비자

preload가 여는 이름 (`preload.js` 54–58):

| preload 이름 | 채널 | main |
|---|---|---|
| `expandCreatorPrompt` | `creator:expand-prompt` | `expandCreatorPrompt` (5752) |
| `appearanceOnly` | `creator:appearance-only` | 익명 핸들러 (3215). `findCharacterAppearance` 후 블록을 붙임 |
| `searchDanbooruArtists` | `danbooru:artists` | `searchDanbooruArtists` (5753) |
| `searchDanbooruTags` | `danbooru:tags` | `searchDanbooruTags` (5754) |
| `searchDanbooruStyles` | `danbooru:styles` | `searchDanbooruStyles` (5755) |

`appearanceOnly`의 preload 줄은 들여쓰기가 한 칸 빠져 있다. 채널 문자열은 맞다. **확인**.

렌더러 호출:

| 채널 | 함수 | 줄 |
|---|---|---:|
| `creator:expand-prompt` | `executeCreatorCommand` | 1338 |
| | `expandCreatorRsPeople` | 5505 |
| | `expandCreatorRsNatural` | 5535 |
| | `applyCreatorRsScene` | 5568 |
| | `startCreatorGeneration` | 5650 |
| | `rewriteViaLlm` (`GemmaCharReplaceLLM.rewrite`) | 8634 |
| `creator:appearance-only` | `window.gs50ApplyAppearanceOnly` | 10810. 호출자는 `startCreatorGeneration` 5753–5765 |
| `danbooru:tags` | `runCreatorTagSearch` | 3791, 3798 |
| `danbooru:artists` | `runCreatorArtistSearch` | 3927 |
| `danbooru:styles` | `runCreatorStyleSearch` | 3693 |

다른 `src` 파일에서 이 다섯 채널을 호출하는 곳은 없었다.

## 5. JSON 추출과 단일 인물 큐

생성 변환의 추출은 `expandCreatorPrompt` 5242–5248이다. `PromptExtractor.parse`가 아니다. `parse` (prompt-extractor.js 173)는 `prompt:extract`의 `parseExtraction` (main.js 5773) 전용이다.

생성 변환 알고리즘:

1. `choices[0].message.content`를 문자열로 만든다.
2. 닫힌 `<think…</think>`만 지운다. 플래그는 `i`. 닫히지 않은 think는 남는다.
3. 문자열 **맨 앞**의 ```` ```json ```` 또는 **맨 끝**의 ```` ``` ````만 지운다. 정규식은 `/^```(?:json)?\s*|\s*```$/gi`. 중간의 펜스는 남는다.
4. `/\{[\s\S]*\}/`로 첫 `{`부터 **마지막** `}`까지 한 덩어리를 잡는다. 탐욕이다. 첫 균형 객체가 아니다.
5. 그 덩어리를 `JSON.parse`한다. 타입 검사는 없다.
6. 실패하면 `via: 'text'`이고 `prompt`는 빈 문자열이다 (`rejected`, 5245).

`prompt-review` 3.1의 “첫 `{`부터 마지막 `}`”는 **확인**이다. `prompt-conversion` 4절 7번의 “처음 나오는 `{...}`만”은 **불일치**다. 둘 이상의 최상위 객체는 한 덩어리로 잡혀 파싱이 실패하고 `text`가 된다. 첫 객체를 골라 쓰지 않는다.

`main.js` 5173 주석은 `text`를 “JSON 파싱 실패로 원문 사용”이라고 적는다. 실행은 원문을 비운다. 주석은 **불일치**다. 보고 본문(파싱 실패 시 중단)은 **확인**이다.

`expandCreatorPrompt`가 실제로 넣는 `via`:

| via | 조건 | 단일 인물 `startCreatorGeneration`이 큐에 넣는 것 |
|---|---|---|
| `fallback` | 요청이 비어 모델을 안 부름 (5192) | 이 분기는 `request`가 있을 때만 호출되므로 도달하지 않음 |
| `offline` | `checkServer(1800)` 실패 (5194) | **원문**. `creatorPromptFallback`의 `prompt` |
| `error` | HTTP 실패 (5241) 또는 `catch` (5293) | **원문** |
| `text` | 괄호 없음, `JSON.parse` 실패, rsScene에서 prompt가 빔 | **큐에 넣지 않음**. 5657–5669에서 return |
| `rs-count` | `rsLayout`인데 인물이 2–6이 아님 | 단일 호출은 `rsLayout`을 안 넘긴다. 다인 경로만 중단 |
| `llm` | 객체가 파싱됨 | 아래 |

`llm`인데 원문이 다시 나가는 경우 (`String(parsed.prompt || fallback.prompt)`, 5282):

- `prompt`가 없음, 빈 문자열, 공백만, 숫자 `0`: falsy라 **원문**. `via`는 그대로 `llm`.
- 0이 아닌 숫자: `String(숫자)`. 예: `123` → `"123"`. 보고의 그 예는 **확인**.
- 배열·객체처럼 truthy인 비문자열: `String(...)`으로 강제된 뒤 큐에 들어간다. 보고는 숫자를 말했고 배열·객체는 따로 말하지 않았다. 소스에는 그 강제가 있다.

단일 경로의 IPC 예외 (`startCreatorGeneration` catch, 5733)는 return하지 않는다. 칸의 원문을 유지하고 도장 후 `generateCreator`로 간다. 인스펙터 `via`만 `'error'`로 기록한다. 보고 3.1의 IPC 예외 계속 제출은 **확인**이다.

다인 `expandCreatorRsNatural`은 `via !== 'llm'`이면 `skipped`로 **큐에 넣지 않는다** (5549, 5677). 이것은 단일 경로가 아니다.

자동 변환이 꺼진 경로는 expand의 `via`를 쓰지 않는다. 인스펙터에는 `manual` 또는 `manual+appearance`가 기록된다.

채팅 `executeCreatorCommand`도 `text`만 막고, `offline`/`error`와 IPC catch의 대체 문장은 생성으로 넘긴다. 생성 버튼과 같은 계열이다.

## 6. 변환 재사용 키

함수는 `creatorPromptWords` (`renderer.js` 2382). `prompt-extractor.js` `promptWords` (850)와 같은 식이다. 해시가 아니다.

```
공백으로 접기 전의 치환: /\(([^()\n]+):(\d+(?:\.\d+)?)\)/g → 안쪽 텍스트
그 다음 \s+ → 한 칸, trim, toLowerCase
```

비교는 `creatorPromptWords(request) === field.dataset.mirroredWords` (5641). 완전 일치이다. `mirroredWords`는 `mirrorConvertedPrompt`가 `via === 'llm'`이고 원문과 다를 때만 심는다 (2564). `offline`은 칸에 복사할 수 있지만 이 데이터셋은 안 심는다.

키에 없는 것: 모델, 프로필, 등급, 충실도, 외형 스위치, fcdb, 핀, 대화 맥락, 다인 경로. 보고의 “가중치 괄호를 뺀 소문자 문장”은 **확인**이다. 문장부호와 따옴표는 남는다. 단어 가방이 아니다.

## 7. 모델 payload 소비자

KSampler 노드 자체에는 문장 필드가 없다. 문장은 인코드 노드에 있다.

### Anima (`buildCreatorImageGraph`, real 분기는 바로 return)

- UNet `anima-*.safetensors`, CLIP `qwen_3_06b_base.safetensors` / `stable_diffusion`, VAE `qwen_image_vae.safetensors` (1776–1778).
- 일반: `CLIPTextEncode` 4 `text` = `options.prompt`, 5 `text` = `options.negativePrompt` (1791–1792). `KSampler` 8은 positive/negative 링크, `seed`, `cfg` (1921).
- RS: 4·5를 만들지 않는다. 인물 문장은 `PrimitiveStringMultiline` 40+i. `RSMultiCharacterSampler` 8의 입력은 `prompt`(공통 장면, 비면 고정 영어 문장), `negative_prompt`, `seed`, `cfg`, `steps`, `sampler_name`, `scheduler`, `layout_method: 'regional'` (1881–1898). `use_image_settings`는 안 넣는다.
- 카메라만: 60이 문장 문자열, 4의 `text`는 카메라 출력 링크 (1840–1844).

### Real / Krea (`finev4-workflow.js` `build`)

- 텍스트: `CLIPTextEncode` 4 `text` = prompt, 5 `text` = `options.negativePrompt` (88–89). `KSampler` 7은 시드·CFG만 (91). CLIP은 `qwen3vl_4b_fp8_scaled.safetensors`, type `krea2`.
- 참조: 4가 `KGTextEncodeKreaImageReferencesV10`, 필드 `'Final image prompt'`.
- 편집: 4·5가 `Krea2EditGroundedEncode`. 5의 prompt는 빈 문자열 (30).

`creatorGenerationOptions`의 real CFG는 폼이 아니라 상수 `cfg: 1` (4959)이다. Raw 전환은 FineV4가 `promptStrength` 또는 `cfg > 1`일 때다.

### Qwen (`qwen-workflow.js` `build`)

- `TextEncodeQwenImage21`의 `prompt`, `negative_prompt` (26). negative는 `options.negativePrompt || options.negative || ''`.
- `KSampler` 7의 `cfg`는 코드에서 **1로 고정** (28). 시드는 20행.
- `creatorGenerationOptions` (4958)는 Qwen 네거티브 칸을 넣지 않는다. 변환 네거티브를 켠 경우에만 `startCreatorGeneration`이 `negative`와 `negativePrompt`를 같이 채운다 (5695–5697).

### MOSS (`moss-workflow.js` `build`)

- 일반: `CLIPTextEncode` 4 `text` = prompt, 5 `text` = `options.negative` (62–63). `negativePrompt` 키는 안 읽는다. 폼은 `creatorGenerationOptions`의 `negative`이다. 변환 네거티브를 켜면 렌더러가 `negative`도 같이 넣는다.
- `KSampler` 7: `seed`, `cfg` (68).
- RS: 4·5·6·7·8을 지우고 `RSMultiCharacterSampler` 80에 `prompt` = 공통 장면, `negative_prompt` = `options.negative`, `seed`, `cfg` (143–160). `layout_method: 'regional'`.

### 영상 `audioPrompt`

- `creatorGenerationOptions`는 생성 오디오가 꺼지면 `audioPrompt`를 `''`로 만든다 (4946).
- 소비자는 `creatorVideoConditioningSpec` (1994). `generateAudio`일 때만 `creatorH3StructuredPrompt`의 `overall_soundscape`에 들어간다 (1982, 2000–2002). 비어 있으면 영어 기본 환경음 문장이다.
- 그 문자열이 `MiniMaxH3ImageToVideo` 또는 `MiniMaxH3ReferenceToVideo`의 `prompt`가 된다. 샘플 그래프(`buildCreatorVideoGraph`)에는 `audioPrompt` 입력이 없다.
- v2v/controlnet은 참조 음원 플래그만 보고, 이 `audioPrompt` 칸을 사운드스케이프로 넣지 않는다 (1997–2000).

### MOSS Layout JSON

LLM에게 주는 문장은 `schemas.moss` (`main.js` 5202) 한 곳이다. 형태는 지시문 안의 예시일 뿐이고, 그 예시를 파싱하는 그래프 코드는 없다. 파서는 바깥 JSON의 `prompt` 문자열만 본다. 옆에 Layout 객체를 더 쓰면 탐욕 정규식 때문에 `text`가 되기 쉽다. `prompt` 문자열 안에 Layout이 들어 있으면 CLIP 텍스트로 그대로 간다.

설치 RS의 `moss_layout_prompt` (`layout.py` 95)는 다른 생산자다. `summary.canvas`, `summary.caption`, `items[].label/caption/bbox`, `bbox_coord_space: abs_centralized`, `bbox_format: yxyx`. GS 그래프는 `layout_method: 'regional'`이라 이 함수를 타지 않는다. LLM 지시의 Layout을 이 함수가 읽는다고 보지 않는다. 정상 Layout fixture는 이번 조사에서 실행하지 않았다. 지시문 예시를 계약으로 채택하는 것은 설계서도 금지한다.

`GemmaCharReplace.supported`는 kind `layout`을 거부한다 (renderer.js 8498). 좌표를 파싱하지는 않는다.

## 8. 시드

빈 칸과 0은 다르다. **확인**.

`creatorSeedChoice` (2786):

- 칸이 비면 `{ seed: 1, randomSeed: true }`. `Number("") === 0`을 피하려는 주석이 2784에 있다. 1은 자리표시자이다.
- 입력 `0`이고 랜덤 체크가 꺼져 있으면 `{ seed: 0, randomSeed: false }`.

그래프에서 실제 난수는 빌드당 한 번이다.

| 경로 | 함수 | 줄 | 빈/랜덤 | 고정 0 |
|---|---|---:|---|---|
| Anima, 영상 | `creatorSeed` | main.js 1563 | `Math.random() * 1e15`의 floor | 0 유지 |
| Qwen | `Qwen.build` | qwen-workflow.js 20 | `Math.random() * 1e15` | `Math.round(0)` → 0 |
| Real | `FineV4.build` | finev4-workflow.js 81 | `Math.random() * Number.MAX_SAFE_INTEGER` | `Number(0)` → 0 |
| MOSS | `Moss.build` | moss-workflow.js 54 | `crypto.randomInt(0, 2**48 - 1)` | 0 유지 |

`buildCreatorImageGraph`는 Qwen·MOSS·Real에서 각 `build`로 바로 return하므로 `creatorSeed`와 겹치지 않는다. 한 장에 난수를 두 번 만들지 않는다.

영상을 준비하는 동안 `emit`은 `options.seed`를 보낸다 (2615). 빈 칸이면 그 값은 1이다. 샘플 시드는 그 뒤 `buildCreatorVideoGraph`의 `built.seed` 한 번이다. 1은 두 번째 난수가 아니다.

`restoreCreatorForm` (5124)은 칸이 비고 랜덤이 꺼져 있으면 랜덤을 켠다. 0을 쓰지 않는다.

GS-4 `onRandomToggle` (9654)은 랜덤을 **끌 때** 기억된 시드가 없고 칸이 비어 있으면 `Math.random() * 1e9`을 칸에 넣는다. 그 다음 생성은 `randomSeed: false`라 그 정수를 그대로 쓴다. 생성 클릭 자체가 두 번 뽑지는 않는다.

배치에서 `randomSeed`가 아니면 `startCreatorGeneration`이 2장째부터 `seed + index`를 넣은 뒤 IPC한다 (5820). 그래프는 그 값을 다시 뽑지 않는다. `randomSeed`이면 장마다 빌드가 한 번씩 새로 뽑는다.

RS 노드가 그 시드를 다시 바꾸는지는 13절이다. GS 그래프는 `use_image_settings`를 넘기지 않는다.

## 9. appearance-only

`stabilizeAppearance`를 호출하지 않는다. **확인**.

핸들러 (`main.js` 3215)는 `findCharacterAppearance` 뒤 `PromptExtractor.appearanceBlock` 문자열을 원문 뒤에 `\n\n`으로 붙인다. 그 문자열이 이미 있으면 한 번만 둔다. 못 찾으면 원문만 돌려준다.

`gs50ApplyAppearanceOnly` (10799)는 자동 변환이 꺼져 있고, Anima이거나 외형 토글이 켜져 있을 때만 IPC를 부른다. 실패하면 `null`이고 원문을 유지한다.

`stabilizeAppearance` (802)는 자동 변환이 켜진 `expandCreatorPrompt`와, `prompt:extract`에서 `payload.appearance === true`일 때만 쓴다 (5794).

## 10. 핀 `« »`

`pinnedCharacterTags` (prompt-extractor.js 636). `«…»`를 밑줄 태그로 만들고 최대 3개.

`findCharacterAppearance` (5073): `pinned.length`이면 `named = pinned`이고 `matchCharacterNames`와 `extractAppearanceNames`를 호출하지 않는다. 핀이 하나여도 사전의 다른 이름은 보지 않는다. 보고와 **확인**.

## 11. `explicitAppearanceSlots`

755행. 반환은 `{ hair, eyes, nude }` 불리언뿐이다. 요청한 색 문자열을 태그로 만들지 않는다.

`traitsForPrompt` (763)는 `hair`/`eyes`가 참이면 그 슬롯의 Danbooru 색 태그를 뺀다. 누드면 옷 특징도 뺀다. 뺀 자리에 사용자 색을 다시 넣지 않는다.

검토 보고 “기본 색만 빼고 요청 색을 태그로 다시 넣지 않는다”는 **확인**이다. `prompt-conversion` 10절 “사용자가 말한 색이 남는다”는 **불일치**다. 그 단어가 변환문 문자열에 아직 있을 때만 남고, 함수가 복원하지는 않는다.

## 12. `assignCreatorRsLooks`

`main.js` 5141. `rsLookMentioned` (5133)는 태그, 괄호 앞, 이름을 밑줄 없는 소문자로 만들어 인물 문장에 `includes`한다. 길이 2 미만은 무시한다. 첫 번째 인물 칸에 넣는다.

그 다음:

1. 어디에도 안 걸린 외형은 `placeLeftover`로 **첫 빈 칸**에 넣는다.
2. 한 칸이 둘 이상이면 `pop`한 것을 다시 첫 빈 칸으로 보낸다.
3. 빈 칸이 없으면 `placeLeftover`는 아무것도 하지 않아 그 외형은 **버려진다**.

“남은 외형을 빈 슬롯으로 옮긴다”는 빈 칸이 있을 때 **확인**이다. 가득 찬 경우의 버림은 보고가 말하지 않은 추가 동작이다. `subjectId`는 없다. **확인**.

이 함수는 `rsLayout` 성공 분기에서만 호출된다 (5263). 인물당 `buckets[index].slice(0, 1)`만 `stabilizeAppearance`에 넘긴다.

## 13. 설치된 RS 노드

이름 그대로인 `RSMultiCharacterSampler.py`는 `I:\GemmaStudio_Deployment` 아래에서 찾지 못했다. 클래스는 다음 파일에 있다.

- 패키지: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\custom_nodes\ComfyUI_RS_MultiCharacter_Sampler`
- `pyproject.toml` version `1.1.7`
- 클래스 파일: `nodes.py`. 43,486바이트. SHA-256 `130627D75CEEA1CDBF07455510FF35A4CC726E0349F0BBEAF5B5A39DD3EDCD8C`
- 프롬프트 교체: `pipe_compat.py` `sampling_pipe`. 6,463바이트. SHA-256 `DD39B963CB71681D52071AC8CD13BF1A1448854FFFE0263AE93F894C9BA1FCAD`

`RSMultiCharacterSampler.generate` (`nodes.py` 115):

- 선택 입력 `use_image_settings` 기본값 `False` (93–94).
- `True`이면 `character_pipe.generation_json`의 `settings`로 width, height, steps, cfg, sampler, scheduler, feather류, **seed**를 바꾼다 (159–165). 이 블록은 `negative_prompt`를 대입하지 않는다.
- 그와 별도로 `sampling_pipe` (pipe_compat.py 35)는 `pipe.prompt is not None`이면 샘플러에 연결된 prompt와 negative를 **파이프 값으로 바꾼다**. NovelAI일 때만 샘플러 negative를 extra로 합친다. `pipe.prompt`가 `None`이면 샘플러 인자의 prompt·negative를 쓴다.
- 빌더 `finalize`가 만드는 `CharacterPipe`는 `prompt` 인자를 넘기지 않아 기본값 `None`이다 (character_builder.py 130, characters.py 89).

GS의 Anima·MOSS 그래프는 `use_image_settings`를 넣지 않고, 빌더 파이프를 새로 만든다. 그 경로에서는 이미지 설정이 시드와 네거티브를 다시 쓰지 않는다. **확인**. 사용자가 다른 워크플로에서 이미지 파이프를 연결하고 `pipe.prompt`가 있거나 플래그를 켜면 위 분기가 적용된다.

CFG 1일 때 이 노드가 네거티브 텐서를 샘플에서 빼는지는 수학 경로를 따라가지 않았다. 검토 보고와 같이 **미확인**이다. `control_after_generate: True`는 노드 정의에 있으나, GS가 넘기는 시드 값이 큐 이후 Comfy 위젯에 의해 한 번 더 바뀌는지는 실행으로 보지 않았다. 그 런타임 재기록은 **미확인**이다.

## 14. fcdb

- 코드 기본값 `creatorFcdbAppearance: false` (`main.js` `defaults` 300).
- `index.html` 1852의 `#creatorFcdbAppearanceToggle`에는 `checked`가 없다.
- `syncCreatorFcdbAppearance` (1179)는 `=== true`일 때만 켠다.
- 저장된 `settings.json`의 현재 값은 열지 않았다. 사용자 설정이 기본값을 덮었는지는 **미확인**이다.

병합은 `findCharacterAppearance` (5087–5114)다. 스위치가 켜져 있을 때만:

- Danbooru hit가 있으면 `fcdbLookup` 특징을 뒤에 이어 붙이고 14개로 자른다. `traitsFromRelated`를 다시 통과시키지 않는다. 그래서 `fcdbTraitsFromText`가 만든 `flat_chest`, `large_breasts`, `huge_breasts`, `medium_breasts`, `wide_hips`가 Danbooru 필터 밖에 다시 들어갈 수 있다. 검토 보고의 그 위험은 **확인**이다.
- Danbooru가 실패하면 fcdb만으로 hit를 만든다. 끄고 실패하면 그 인물은 빠진다. **확인**.

`fcdbTraitsFromText` (4739)는 머리색, 가슴, 엉덩이, `의상:` 목록만 뽑는다. 주석(4751)대로 머리 길이는 만들지 않는다. `FCDB_BLOCKLIST`에 `long_hair`, `short_hair`, `medium_hair`가 있다. **확인**.

이름 인덱스 `getCharacterAppearanceIndex` (4792)는 fcdb 스위치와 무관하게 `fcdb-characters.csv`의 **이름**을 사전에 더한다. 외형 태그 병합과는 별개다.

## 15. 제안 모듈

`asar_live\src`에 다음 파일은 없다. 스펙이 “있다”고 하지 않은 것과 **확인**이다.

- `prompt-contract.js`
- `prompt-parts.js`
- `anima-compiler.js`
- `prompt-search.js`
- `character-profiles.js`
- `prompt-trace.js`

## 보고 대비 요약

| 주장 | 판정 |
|---|---|
| asar SHA-256이 보고된 gs107과 같다 | 확인 |
| `via: text`는 프롬프트를 비우고 단일 생성을 멈춘다 | 확인 |
| `offline` / `error` / IPC 예외의 단일 경로는 원문을 큐에 넣는다 | 확인 |
| `{}`와 빈 prompt는 `via: llm`으로 원문을 큐에 넣는다 | 확인 |
| 0이 아닌 숫자 prompt는 문자열이 되어 큐에 들어간다 | 확인 |
| 재사용은 가중치 괄호를 뺀 소문자 문자열 일치이다 | 확인 |
| 핀이 하나라도 있으면 다른 이름을 찾지 않는다 | 확인 |
| `explicitAppearanceSlots`는 색을 복원하지 않고 기본 색만 뺀다 | 확인 |
| appearance-only는 `stabilizeAppearance` 없이 `appearanceBlock`을 붙인다 | 확인 |
| 도장 순서가 작가, 화풍, 태그, SnapRef 인원이다 | 확인 |
| 빈 시드는 랜덤, 0은 고정이다 | 확인 |
| fcdb 코드 기본값은 꺼짐이고, 켜면 Danbooru 필터 없이 특징을 잇는다 | 확인 |
| `prompt-conversion`의 “처음 나오는 `{...}`만” | 불일치. 첫 `{`부터 마지막 `}` |
| `expandCreatorPrompt` 주석의 “text면 원문 사용” | 불일치. 실행은 빈 prompt와 중단 |
| `prompt-conversion`의 “사용자가 말한 색이 남는다” | 불일치. 복원 코드가 없다 |
| 변환 재사용 키에 모델·등급·외형이 들어 있다 | 해당 없음. 보고도 없다고 했고 소스도 없다 |
| RS가 CFG 1에서 네거티브를 무시하는지 | 미확인 |
| Comfy `control_after_generate`가 큐 이후 시드를 바꾸는지 | 미확인 |
| 디스크 `settings.json`의 fcdb 현재 값 | 미확인 |
| asar 안 8개 핵심 파일 외의 소스 일치 | 미확인 |
| 제안 여섯 모듈이 이미 있다 | 아님. 파일 없음 |

## G1에 넣을 함수

새 모듈 파일은 아직 없다. 아래 기존 함수에 연결하면 파일 전체를 다시 읽지 않아도 된다. 줄 번호는 이번 소스에서 본 것이다.

1. `main.js` `expandCreatorPrompt` (5164). JSON 추출과 `via` 결정은 5242–5294의 `done(...)`. 계약 검사는 `JSON.parse` 직후, `llm`을 주기 전에 둔다. 5173 주석은 고치되 동작의 근거로 쓰지 않는다.
2. `renderer.js` `startCreatorGeneration` (5595). 단일 경로의 제출 차단은 5657–5743과, return이 없는 catch 5733이다. 도장(5784)과 `generateCreator`(5824) 앞에 둔다.
3. `renderer.js` `creatorPromptWords` (2382), 비교 5641, 저장 `mirrorConvertedPrompt` (2555). 가중치 재사용 키를 여기서 바꾸면 된다. 모델·등급·외형·맥락은 지금 이 비교에 없다.
4. `renderer.js` `recordPromptConversion` (2614)와 도장 직후 5788–5792. 인스펙터에 보이는 문장은 여기까지다. 샘플러·시드·UNet은 아직 없다.
5. `main.js` `generateCreator` (2444). 그래프가 생긴 직후(이미지 2695, 영상 2647)와 `queueCreatorGraph` (2121, 호출 2618과 2703) 사이에서 실제 노드 입력을 읽는다. 영상은 큐가 두 번일 수 있다.
6. 시드 한 곳을 스냅샷과 공유하려면 `creatorSeed` (1563), `qwen-workflow.js` `build` (20), `finev4-workflow.js` `build` (81), `moss-workflow.js` `build` (54)를 각각 본다. 렌더러의 자리표시자 1을 시드로 기록하면 안 된다. 입력 구분은 `creatorSeedChoice` (2786).
7. appearance-only를 같은 계약으로 붙이려면 `main.js` 3215 핸들러와 `renderer.js` `gs50ApplyAppearanceOnly` (10799). 지금은 `appearanceBlock` 원문 결합이다.
8. RS 시드·네거티브의 그래프 값은 `buildCreatorImageGraph` 1881과 `moss-workflow.js` 143이다. 설치 노드의 재기록 조건은 `nodes.py` `generate` 159와 `pipe_compat.py` `sampling_pipe` 35이다. GS 기본 그래프는 그 재기록을 켜지 않는다.
