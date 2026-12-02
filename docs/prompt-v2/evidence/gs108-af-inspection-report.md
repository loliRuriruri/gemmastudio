# GS108 A–F 검수 보고서

기준 시각: 2026-12-02. 이 문서는 구현 전달본이다. 독립 검토 결과가 아니다.

검수 범위는 05 지시서 A–F의 연결 결함이다. 운영 앱에 설치하지 않았다. 상태 문서는 앱이 새 코드를 실행한다는 증거가 아니다.

코드, 모의 검사, 후보 패키지, 설치, 런타임, 이미지를 각각 따로 읽는다.

## 검수자가 먼저 볼 것

1. 설치 ASAR가 아직 gs107인지.
2. 수정 전 후보 `09d44b15…`와 새 후보 `8ad45810…`가 다른 파일인지.
3. Git 부모 `aa8e6ce`가 대규모 작업 전 스냅샷이고, `24f5dcf`가 그 위의 작업본인지.
4. `24f5dcf` 안의 `asar_live`와 `gs108-fix`는 같은 트리가 아니다. 패킹한 A–F 소스는 `gs108-fix`다.
5. 모의 검사 58건과 큐 그래프는 Electron·ComfyUI를 띄우지 않은 Node VM 결과다.
6. GS-32, GS-33, GS-34, 화면 클릭, 런타임 노드 CFG는 미실행이다.
7. 인용문 조건은 통과했고, 큐 끝의 마침표 토큰 `.`는 남아 있다.

재현:

```text
Set-Location -LiteralPath I:\GemmaStudio_Deployment\_dgx_work\gs108-fix
node --test tests/prompt
```

기대: TAP `1..58`, pass 58, fail 0. 기록된 실행은 Node v26.13.0, duration_ms 1136.1598이다. 감사 재현 `gs108_pipeline_repro.cjs`의 단언은 결함 재현용이다. 그 파일을 통과 시험으로 뒤집지 않았다.

해시:

```text
Get-FileHash -Algorithm SHA256 -LiteralPath @(
  'I:\GemmaStudio_Deployment\app\resources\app.asar',
  'I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-candidate',
  'I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-fix-candidate'
)
```

## 단계/기준 버전

| 구분 | 위치 | SHA-256 | 크기 | 시각 (UTC) |
| --- | --- | --- | --- | --- |
| 대규모 작업 전 커밋 | `aa8e6ce60b6e2c8b2df8e0f8dfd0d15c6f38666d` | Git 커밋 | gs107 소스와 당시 문서 | 2026-12-01 23:23:27 +0900 |
| 현재 작업 커밋 | `24f5dcfa680ca6a4431770b4e8f3e1e67e93db4c` | Git 커밋 | v2 작업본과 `gs108-fix` | 이 저장소 `master` |
| 수정 전 후보 | `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-candidate` | `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f` | 1,986,166 | 2026-12-01T16:19:02.020Z |
| 새 후보, 미설치 | `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-fix-candidate` | `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab` | 2,009,986 | 2026-12-01T22:27:01.592Z |
| 설치 ASAR, gs107 | `I:\GemmaStudio_Deployment\app\resources\app.asar` | `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37` | 1,857,557 | 2026-11-30T19:43:52.325Z |

원격: 비공개 `https://github.com/loliRuriruri/gemmastudio`, 브랜치 `master`. 두 커밋이 그 브랜치에 있다.

저장소: `I:\GemmaStudio_Deployment\_dgx_work`.

- `asar_live`: 격리 수정 전에 쓰던 v2 작업 트리. `24f5dcf`에 포함된다. 새 후보의 바이트와 같다고 보지 않는다.
- `gs108-fix`: A–F를 고친 격리 복제본. 새 후보에 넣은 소스다.
- 설치본 `app\resources\app.asar`는 이 커밋으로 바뀌지 않았다.

패킹 입력은 수정 전 후보이고, 출력은 새 후보 경로만이다. 패커는 `repack-asar.js`다. 이번 검수 문서를 쓰기 직전에 후보 내부를 다시 풀어 소스 해시와 바이트 단위로 대조하지는 않았다. 아래 소스 해시는 패킹에 넘긴 `gs108-fix\src` 작업 트리 기준이다.

원장: `docs/prompt-v2/evidence/gs108-af-ledger.md`  
TAP: `docs/prompt-v2/evidence/gs108-af-node-test-prompt.tap`  
큐 그래프: `docs/prompt-v2/evidence/gs108-af-queue-graphs.json`  
수정 전 관찰: `gs108-audit-pack/GemmaStudio_GS108_Audit_and_Fix_Pack/results/gs108_pipeline_repro.json` (Node v24.22.3)

폐기 후보 `48f57643…`, `0241668b…`는 현재 후보가 아니다.

## 확인한 현재 동작과 근거

수정 전 관찰은 감사 재현이다. 수정 후 관찰은 `gs108-fix/tests/prompt/gs108-entry.test.cjs`가 `startCreatorGeneration`, 검색 위젯, main 원함수, 가짜 HTTP 큐를 실행한 결과다. 버튼 click과 Ctrl+Enter가 소스에서 둘 다 `startCreatorGeneration`을 호출하는 줄은 검사했다. 그 클릭을 화면에서 누르지는 않았다.

세 사람 슬롯의 `s1 person` 같은 문장은 테스트 writer가 subject id를 메아리한 값이다.

### 수정 전

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| GS-05 | 취소, 편집, 180ms 뒤 편집, 자기 미러 | 취소·편집 POST 0. 자기 미러 POST 1 | 취소 POST 1, 칸 `stale cafe`. 즉시 편집 POST 1. 저장 편집 POST 0인데 칸은 `stale cafe` | pipeline `renderer lifetime` | 후보 VM | 결함 재현 |
| GS-07 | 네거티브 끔, 켬, 빈 변환 | `userNegative`는 저장값. 큐는 선택값 | 끔·빈 변환에서 비거나, 켠 경우 저장값 대신 `converted blur` | pipeline `renderer negative` | 후보 VM | 결함 재현 |
| GS-06 / GS-30 | `(long hair:1.1)` 다음 요청만 `1.9` | writer 1, 슬롯 `1.9`, 다른 사람 1.3 | 캐시 적중, 슬롯은 `(long hair:1.1)` | pipeline RS cache replay | 후보 VM | 결함 재현 |
| GS-06 | `red_hair` 다음 `blue_hair` | writer 2, 캐시 미스 | writer 1, 둘째도 red hair | pipeline appearance cache | 후보 VM | 결함 재현 |
| GS-11–13 | 스탬프, 제외 `score_7`, 인용 | long hair 1회, 괄호 1회 이스케이프, 인용 1회 | `long hair`와 `long_hair` 공존, 괄호 미이스케이프, `"Keep Out"` 2회 | pipeline stamped / exclusion / punctuation | 후보 VM | 결함 재현 |
| GS-26–30 | `감우와 미등록 OC` | ID 유지, writer 1, 큐 1 | POST 0, writer 0, via `invalid` | pipeline `RS unrecognized subject` | 후보 VM | 결함 재현 |
| GS-05 | 첫 큐 응답 유실 | 인스펙터 `submission-unknown`, 재전송 0 | stage `unknown`, 인스펙터 submission `null` | pipeline `response lost` | 후보 VM | 결함 재현 |
| GS-10 | v2v 참조 오디오 | 트레이스 오디오 빈 문자열, `include_audio` false | 트레이스에 `<Audio 1>, synchronized…`. 노드 `include_audio`는 false | pipeline `video reference audio` | 후보 VM | 결함 재현 |
| GS-09 | 영상 seed 0, 미스 2 POST, 적중 1 POST | seed와 단계 수가 큐와 같음 | 감사 재현에서 단계 수와 seed 0은 기대와 맞음 | pipeline video stages | 후보 VM | 이 항목은 유지 |

### 수정 후

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| GS-05 | 같은 `startCreatorGeneration`. 취소, 타이머 전·후 편집, 탭 변경, 자기 미러 | 취소·편집·탭 POST 0. 자기 미러 POST 1 | 취소·두 편집·탭 POST 0. 편집 칸 `새 프롬프트`. 취소·탭 칸 `카페에서 커피`. 자기 미러 POST 1, CLIP 4 `stale cafe` | entry lifetime | 진입점 VM. 화면 클릭 미실행 | 진입점 통과 |
| GS-05 | 컨디셔닝 중 취소, 샘플링 직전 취소 | 컨디셔닝 중 POST 0. 샘플링 직전은 컨디셔닝 1회 | 관찰이 기대와 같음. 남은 노드는 `GemmaH3SaveConditioning` | `video-cancel-after-conditioning` | 진입점 VM | 진입점 통과 |
| GS-05 | prompt_id 없이 끊긴 뒤 같은 requestId | POST 1, 재전송 0, `submission-unknown` | 예외 문장 `mock response lost after POST`. 작업 번호 없음 문장과 구분 | entry lost response | 진입점 VM | 진입점 통과 |
| GS-07 | 네거티브 끔 / 켬 `converted blur` / 켬 공백 | 큐는 선택값. `userNegative`는 `stored manual` | CLIP 5가 `stored manual`, `converted blur`, `stored manual` | negative 그래프 3건 | 진입점 VM | 진입점 통과 |
| GS-06 / GS-30 | 1.1 다음 1.9 | writer 1, 첫 슬롯 1.9, 둘째 1.3 | 슬롯 40 `(long hair:1.9), ganyu_(genshin_impact)`. 슬롯 41 `(white hair:1.3), hatsune_miku` | `rs-weight-replay` | 진입점 VM | 진입점 통과 |
| GS-06 | red_hair 다음 blue_hair | writer 2, 캐시 미스 | 둘째 CLIP 4에 `blue hair` | `appearance-digest-miss` | 진입점 VM | 진입점 통과 |
| GS-11–13 | 아티스트 괄호, `long_hair`, SnapRef | 범위당 long hair 1회, `(@test artist\(test circle\):1.2)`, 재조립 불변 | 큐 `safe, masterpiece, best quality, score_7, 1girl, long hair, (@test artist\(test circle\):1.2), (genshin_impact:1.1), 2girls` | `anima-stamps` | 진입점 VM | 진입점 통과 |
| GS-13 | 맨몸 `score_7` 제외, 가중·인용 유지 | 맨몸 토큰 없음 | 큐 `safe, masterpiece, best quality, "score_7", (score_7:1.2), 1girl` | `excluded-score` | 진입점 VM | 진입점 통과 |
| GS-12 / GS-15 | `"no red hair,  Keep Out".` | 인용 1회, 대소문자·쉼표·연속 공백 유지 | 큐 `safe, masterpiece, best quality, score_7, "no red hair,  Keep Out", 1girl, .` | `preserved-quote` | 진입점 VM | 인용 조건 통과. 남은 마침표 토큰은 관찰됨 |
| GS-16 | MOSS·Qwen·Krea | anima가 아니면 원문 유지 | `routeAssembly` 단위 통과. 이번 큐 캡처는 Anima만 | GS-16 단위 | 단위. 그 모델 큐는 미캡처 | 단위 통과 |
| GS-17–22 | `wlop`, `긴 머리`, `원신`, 일반 `감우`, `미쿠`, `없는이름` | ASCII도 v2. 파일럿이면 외부 0. 403·429·HTML·빈 배열·비배열은 각 1회 | `wlop` 카테고리 1, fetch 0. `긴 머리`→`long_hair` 0. `원신`→`genshin_impact` 3. 일반 `감우`에 카테고리 4 없음. `미쿠`는 후보로 남고 `ambiguousWith`에 `yuki_miku` | entry search. 읽기 전용 파일럿 사본 | 진입점 VM. 화면 클릭 미실행 | 진입점 통과 |
| GS-23 | 사용자 별칭 저장소 | 연결하지 않음 | 저장소를 만들지 않음 | 코드 | 코드 확인 | 미연결 |
| GS-26–30 | 감우, 하츠네 미쿠, 미등록 OC, 외형 끔 | ID 3, OC 미해결 | looks `s1` `s2` `s3`. 슬롯 42 `s3 person` | `rs-three-people` | 진입점 VM. 테스트 writer 메아리 | 진입점 통과 |
| GS-26–30 | 왼쪽·오른쪽 하츠네 미쿠 | 같은 정규 태그 2명 | 둘 다 `hatsune_miku`, subjectId는 서로 다름 | entry pair | 진입점 VM | 진입점 통과 |
| GS-26–30 | `유키 미쿠와 감우` | `yuki_miku`, `ganyu_(genshin_impact)` | 태그 순서가 기대와 같음 | entry yuki | 진입점 VM | 진입점 통과 |
| GS-26–28 | 미쿠 흰 머리·양쪽 눈·정장·방울 제외, 감우 코트 | 명시 특성이 원래 슬롯에 있음 | 미쿠 `pink_eyes, blue_eyes, white_hair, suit`. 감우 `coat`. bell 없음. `heterochromia` 리터럴 없음 | `rs-explicit-constraints` | 진입점 VM | 진입점 통과 |
| GS-28 | 미쿠 흰 머리와 미쿠 빨간 머리 | 미해결, source span 둘 | `sourceSpans.length` 2. 두 색이 explicitTraits에 없음 | entry conflict | 진입점 VM | 진입점 통과 |
| GS-30 | 일곱 이름, id `person-a` | POST 0 | writer 0, POST 0. 일곱 명은 via `invalid` | entry | 진입점 VM | 진입점 통과 |
| GS-30 | 수동 `girl one; girl two` | 세미콜론 슬롯 유지 | 슬롯 40 `girl one, blue hair`, 41 `girl two, red hair` | `manual-semicolon-slots` | 진입점 VM | 진입점 통과 |
| GS-30 | RS 없이 `감우; 미쿠는 카페` | 한 프롬프트 | 노드 8 `KSampler`. 노드 40 없음 | entry plain | 진입점 VM | 진입점 통과 |
| GS-30 | v1 people, 언급되지 않은 감우 룩 | 슬롯에 칠하지 않음 | 슬롯 `girl one`, `girl two` | `v1-unmatched-look` | expand 후 generate | 진입점 통과 |
| GS-08 | steps 30, CFG 5, euler, simple | 켜면 steps·CFG만 변경. 누드 유지 | 끔 30/5. 켬 8/1. 누드 30/5 | entry + GS-08 단위 | 함수 VM. UI 미실행 | 함수 통과. UI 미실행 |
| GS-10 | RS 그래프와 `nodes.py` | 노드 80에 `use_image_settings` 없음 | 단위 통과. 이 기계에서 nodes.py를 읽음. SHA-256 `130627d75ceea1cdbf07455510ff35a4cc726e0349f0bbeaf5b5a39dd3edcd8c` | `evidence.test.cjs` | 단위. 런타임 노드 미실행 | 그래프 단정 통과. 런타임 미실행 |
| GS-29 | 버전 없는 복제 폼에서 찾기 토글만 변경 | 체크 시 pinPolicyVersion 2. `pinPolicyForSave({}, false)`는 null | 복제 localStorage에서 기대와 같음. 침묵 저장은 revision을 올리지 않음 | entry pin | 복제 폼 VM. 라이브 폼 미실행 | 복제 폼 통과 |
| GS-09 | 영상 seed 0, audioPrompt 없음 / 빈 문자열 | 미스 POST 2, 적중 POST 1, `noise_seed` 0 | 기본 문장 `Natural location ambience and sound effects synchronized to the visible action.` 파일 `gemma-h3-v2-e3904625cccb0117f3c9117212a2c1014e076191ef5f8d383b2997e09bb84e59.cond.pt` | `video-miss`, `video-hit` | 진입점 VM | 진입점 통과 |
| GS-10 오디오 | v2v | 조건 오디오 `''`, `audioSource` `none`, `include_audio` false | 관찰이 기대와 같음 | entry video spec | 그래프 함수 VM. 엔진 미실행 | 진입점 통과 |
| GS-24 | 파일럿 해시, 성공 캐시 필터, FCDB 출처 | 캐릭터 다음 작가 해시. 자동 층 필터. `readSuccess`는 원본 | GS-23·24·25 단위 통과. 검색은 읽기 전용 임시 사본 | catalog/store + entry search | 단위와 읽기 전용 사본 | 단위 통과 |
| GS-32 | 설치 | 앱이 꺼진 뒤의 교체 | 설치하지 않음 | 설치 ASAR가 gs107과 같음 | 미실행 | 미실행 |
| GS-33 | 감우 커피, 의상 교체, 한 사람 색, 여러 사람 | 생성 이미지 | 이미지를 만들지 않음 | 없음 | 미실행 | 미실행 |
| GS-34 | 라이브 크리에이터 폼 | 실행 중 앱의 폼 | 라이브 폼을 열지 않음. `creatorFcdbAppearance` 저장값 true, settings 931 bytes | 그 키만 읽음 | 미실행 | 미실행 |

큐에 들어간 문장은 `gs108-af-queue-graphs.json`의 가짜 `creatorFetch` POST다. 라벨 15개: negative 3건, `rs-weight-replay`, `appearance-digest-miss`, `anima-stamps`, `excluded-score`, `preserved-quote`, `rs-three-people`, `rs-explicit-constraints`, `manual-semicolon-slots`, `v1-unmatched-look`, `video-miss`, `video-hit`, `video-cancel-after-conditioning`. 일곱 사람과 깨진 id는 POST 0이라 그래프에 없다. `observedWith`는 Node VM 가짜 HTTP 큐다.

## 바꾼 파일·함수

새 후보에 넣은 파일은 일곱 개다. 해시는 `gs108-fix\src`다.

| asar 경로 | SHA-256 | 크기 |
| --- | --- | --- |
| `src/main.js` | `e224eed26bb5cde4fd227fc28ed0d12027be2f81dc5352707f8467592c3e8913` | 432,357 |
| `src/renderer.js` | `fa265712442fb02bc70effc61adefd51d8711432110add003bb95c445f113178` | 560,392 |
| `src/character-profiles.js` | `74ee93f9b83666bfc0c5d0503d217412b7f4ee330fab65243af0eb8adca0a5ad` | 27,262 |
| `src/prompt-search.js` | `d5b80a5c9312ca9b555ad27ba0fff7a7f3b2b37663e28b81bcc865b4dab7e9c0` | 6,716 |
| `src/prompt-extractor.js` | `c4dde38764452e6ba9cb9676b2fd926972189268e07566264923f665ffa15552` | 60,998 |
| `src/anima-compiler.js` | `525b7959b6d08e3e8063f456b509e3f56d9050a6972b5e30cba33a75a2be41bc` | 10,948 |
| `src/prompt-contract.js` | `2f2c20c6130d7696f074e68cce712370156b9ddb25c9b2ac5251b55cd0776198` | 31,431 |

`preload.js` `41884ebec2366e3a335434430bf1371d5979d9ab746720a148e618086a3589a0`와 `prompt-trace.js` `4cb253be9a7431fed0a3417f6195e257d9d6ea540412f819cb210b4f4e6ae594`는 수정 전 후보와 같다. `index.html`과 `routeCreatorRequest`는 A–F에서 수정하지 않았다. GS-10의 `tests/prompt/evidence.test.cjs` 변경은 작업 트리에만 있고 후보에는 없다.

- A: `creatorRequestStillValid` (`renderer.js` 2378), `startCreatorGeneration`, `creatorStagePlan`, `claimCreatorStage`, `generateCreator`의 큐 직전 abort.
- B: 검색 위젯의 v2 호출, `danbooruV2Item` (`main.js` 5245). 비배열 본문은 `structure`.
- C: `planAutomaticRsSubjects` (`main.js` 5412), `mergeAliasCharacterMentions` (5383), `applyExplicitSubjectConstraints` (5777), `alignRsLooks`, `assignLooksBySubjectId`.
- D: `dropExcludedScoreTokens`, `dropPreservedFragments`, anima `artistToken`, `appendTags`, `applyGenerationStamps`.
- E: `reapplyWeights`, `makeConversionKey`의 `appearanceDigest`, `aliasDigest`, `pinPolicy`, `subjectPlan`.
- F: `selectNegative`, `storedUserNegative`, `noteLostQueueResponse` (`main.js` 2129), `creatorVideoConditioningSpec`, 찾기 토글 change 리스너, `getPilotCatalog` (5352), `successCacheLayer`, `mergeFcdbTraits`.

## 의도적으로 바뀐 정책

생성 시작 시 요청 id, 폼 revision, 취소, 현재 탭, 출력에 쓰는 값을 고정한다. 사용자 편집은 revision을 바로 올린다. 180ms 저장 지연은 유지한다. 자기 표시와 미러는 사용자 편집으로 치지 않는다. 반환값을 인스펙터·RS 공통·미러·저장에 적용하기 전과, 물리 제출 전에 같은 요청이 유효한지 확인한다.

검색 위젯은 ASCII 질의도 v2를 쓴다. 빈 배열은 `empty`, 비배열 본문은 `structure`다. 403과 429 뒤에 다른 호스트로 바로 넘기지 않는다. 카테고리 4는 캐릭터 경로에 둔다.

RS 자동 계획은 외형 조회 전에 subjectId와 source span을 만든다. 같은 정규 태그라도 위치 접두가 있으면 두 사람이다. 외형을 끄면 보강만 끄고 계획과 명시 조건은 남긴다. 7명 이상이거나 id가 깨지면 자동 POST는 0이다. 같은 순위 충돌은 미해결이고 source span을 둘 다 기록한다. 대응 없는 v1 배열은 슬롯에 칠하지 않는다.

변환 캐시 키는 실제로 보낸 외형과 RS 슬롯을 포함한다. 가중치 숫자만 다른 `(text:1.1)`과 `(text:1.9)`는 같은 키를 쓰고, 재생 때 현재 가중치를 다시 붙인다. 성공한 변환만 저장한다. 변환 캐시 64개·7일과 외형 성공 캐시 7일은 서로 다른 정책이다.

Anima에서 맨몸 `score_N`은 빼고 따옴표와 `:가중`은 남긴다. 아티스트 토큰의 안쪽 괄호는 한 번 이스케이프한다. 같은 범위의 `long hair`와 `long_hair`는 하나로 접는다.

버전 없는 옛 폼에서 `고정한 인물 외의 이름도 찾기`만 켜면 저장본은 pinPolicyVersion 2다. `pinPolicyForSave(..., false)`는 null이다. 추천을 켜면 steps와 CFG만 바뀌고 sampler와 scheduler는 유지된다.

영상 참조 오디오 문장은 조건 트레이스로 복사하지 않는다. `audioPrompt` 키가 없고 enableAudio이면 기본 환경음을 쓴다. 키가 `''`이면 빈 값이다. `include_audio: false`는 유지한다.

인용문 `"no red hair,  Keep Out".`의 횟수, 대소문자, 쉼표, 연속 공백은 통과했다. 큐 끝의 마침표 토큰 `.`는 그대로 기록했다.

## 유지한 기존 계약

유효한 JSON 펜스 하나, fail-closed via, 성공만 넣는 변환 캐시, seed 0은 0, 빈 seed는 무작위다. 검색 v1 배열 IPC는 남고 v2 객체를 추가했다. 괄호가 있는 한국어 별칭 정규 태그는 그대로 반환한다. 단계 상태는 armed, sent, reused, unknown이다. unknown은 자동 재전송하지 않는다. 이미지 샘플링은 1회, 영상 미스는 조건 1과 샘플링 1, 캐시 적중은 조건 0과 샘플링 1이다. 전송 전 취소는 POST 0이다. 새 클릭은 새 requestId다. 진행 중 중복 클릭은 `state.creatorGenerating`이 막는다.

`routeCreatorRequest`는 채팅 경로 그대로다. Anima 품질 태그는 장면 앞에 붙고, 드롭다운은 steps, CFG, sampler, 프롬프트를 다시 쓰지 않는다. Base는 빈 선택 기본값이다. 퇴역 `anima_turboV11.safetensors`는 숨긴 상태다. 누드 필터는 별도 모드다. SnapRef, 카메라, RS 다인 샘플러는 유지한다. 코드 기본 `creatorFcdbAppearance`는 false다. 저장된 사용자 값 true는 바꾸지 않았다. 스크립트 순서는 renderer, prompt-extractor, prompt-contract, prompt-extractor-ui다.

## 공개 자료 연결

상태 천장은 `contract-tested`다. `app-tested`와 `deployed`는 아니다. `runtimeStatus`는 `not-run`이다. Python 모듈과 A1111 확장은 복사하지 않았다. 자세한 열은 `docs/prompt-v2/evidence/ext-data-adoption.md`다. 그 문서의 후보 해시는 수정 전 후보 `09d44b15…`를 가리킨다. 이번 A–F 후보는 `8ad45810…`다.

- EXT-01 `8f0f4bc9556bfccaf75b0722c524e26ad96b3714` MIT. 대상 `src/character-profiles.js`.
- EXT-02 `4613b790790c14efbeeede43b2482c0414b30afb` Apache-2.0. 대상 `src/character-profiles.js`, `src/main.js`.
- EXT-03 `8291d9b65d56d65be55ee0f31df073d42b7d0eb6` GPL-3.0. 대상 `src/prompt-contract.js`, `src/prompt-parts.js`, `src/anima-compiler.js`, `src/prompt-trace.js`.
- EXT-04 `2706e306f65fb1d3f4a150e6eb57b874ab8ee240` MIT. 대상 `src/prompt-search.js`, `src/main.js`, `src/preload.js`, `src/renderer.js`.
- DATA-01 리비전 `929c972dcc8aeecde42b7cd8931afe82cd864424`, apache-2.0, coverage `pilot`. 업스트림 전체 CSV 체크섬은 미검산이다.
- 활성 파일럿 캐릭터 `fc2f681f0e9bf6537534d394f164f50ef35d4a1a33bc307fd37a852f3decead5` (786 bytes), 작가 `4752deb9aac8863519edbed78f053d0d1d6a675a029e4f1f3e37dc88bf6f32ae` (284 bytes).
- 캐릭터 다음 작가 연결 해시 `15bf80dfb01365ed78e79865f979b7f5a727c1ec9b0f16f5df8f9946830e5921`.
- 행: `ganyu_(genshin_impact)`, `hatsune_miku`, `yuki_miku`, `as109`, `wlop`, `chen_bin`, `ciloranko`. `ask`는 파일럿에 없다. `missingPilotKeys.artist=["ask"]`는 활성 매니페스트에만 있다. 스냅샷 `noob-wiki-pilot.json`에는 그 필드를 넣지 않았다.
- DATA-02는 적용 파일이 없다.
- 빈도 숫자는 만들지 않았다. 사용자 별칭 저장소와 reviewed-local 프로필은 미연결이다.

## 검사

| 층 | 한 일 | 결과 |
| --- | --- | --- |
| 코드 | `gs108-fix`에서 A–F 연결을 수정 | 작업 트리에 있음 |
| 모의 검사 | `node --test tests/prompt` | 58 pass, 0 fail, duration_ms 1136.1598, Node v26.13.0. 진입 11, 기존 단위 47 |
| 후보 | 수정 전 후보를 입력으로 새 경로에 패킹 | `8ad45810…`, 2,009,986 bytes. 미설치 |
| 설치 | 하지 않음 | 미실행. 설치본은 gs107 |
| 런타임 | Electron, Comfy, llama를 띄우지 않음 | 미실행 |
| 이미지 | 생성하지 않음 | 미실행 |

TAP 파일은 `TAP version 13`으로 시작해 `1..58`, `# pass 58`, `# fail 0`, `# duration_ms 1136.1598`으로 끝난다.

## 데이터 원본

수정 전 표는 `gs108_pipeline_repro.json`이다. 수정 후 표는 `gs108-entry.test.cjs`와 `gs108-fix/tests/prompt`다. 검색 테스트는 활성 파일럿을 임시 폴더로 복사해 읽고 그 임시 폴더만 지운다. 라이브 `gemma-studio-creator-form`, 체크포인트, `danbooru-characters.csv`, 모델은 바꾸지 않았다. settings에서는 `creatorFcdbAppearance`만 읽었고 값은 true, 파일 크기는 931 bytes, mtime `2026-12-01T15:32:02.877Z`다. `dgx-remote.json`과 SSH 키는 커밋과 이 보고서에 넣지 않았다.

## 패키지 상태

새 후보 `app.asar.gs108-prompt-v2-fix-candidate`. SHA-256 `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab`. 2,009,986 bytes. 패커가 보고한 입력은 1,986,166 bytes, 헤더 31,156, packed 62, 교체 소스 7개다. 설치 ASAR에는 복사하지 않았다. 설치는 미실행이다.

Git에 없는 것: `app.asar*`, 실행 파일, `dgx-remote.json`, 후보 ASAR가 들어 있는 evidence zip 두 개. 그 zip 제외는 `.gitignore`에 있다.

## 검토

이 문서의 작성은 구현 세션이다. 표시 모델은 grok-4.7이다. 세션 `01a22d77-011c-7221-ab1e-c88f66214723`.

이전 읽기 검토 `01a2322c-7e8c-7523-9f97-542e0806544a`는 05 수정 전이다. 그 검토는 후보 `09d44b15…`와 `8ad45810…`의 A–F 수정을 보지 않았다.

별도 검토 보고, 실제 모델·노력 수준 미확인.

검수자가 볼 열린 점:

- `24f5dcf`의 `asar_live`를 새 후보 소스로 보면 안 된다. 대조 대상은 `gs108-fix`다.
- 후보 내부 파일 해시를 패킹 직후 다시 추출해 대조하지 않았다.
- 인용 큐의 마침표 토큰 `.`는 남은 관찰이다.
- MOSS·Qwen·Krea 큐 그래프는 이번 캡처에 없다.
- 화면 클릭, 설치, 런타임 CFG, 이미지는 미실행이다.

## 남은 미확인

- GS-32 설치, GS-33 이미지, GS-34 라이브 폼, 생성 버튼·Ctrl+Enter·추천 토글의 화면 클릭은 미실행이다.
- 런타임 Comfy 노드 CFG는 미실행이다. `nodes.py` 읽기와 그래프에 `use_image_settings`가 없는지는 단위에서 확인했다.
- MOSS·Qwen·Krea 큐 그래프는 미캡처다. GS-16은 `routeAssembly` 단위만 통과했다.
- 사용자 별칭 저장소와 reviewed-local 프로필은 미연결이다.
- 업스트림 전체 CSV 체크섬은 미검산이다. 수정 전 후보의 unpacked payload 바이트 해시는 미확인이다.
- 새 후보 안의 일곱 소스와 작업 트리 해시의 바이트 일치는 패커 보고까지다. 이번 검수 문서 작성 시 재추출은 하지 않았다.
- 포토리얼 원인과 빈도는 이번 검사로 확정하지 않았다.

## 붙임

같은 디렉터리의 원본 증거:

- `gs108-af-ledger.md`
- `gs108-af-node-test-prompt.tap`
- `gs108-af-queue-graphs.json`

손 검수용 묶음은 `C:\Users\a4jud\Downloads\gs108-af-inspection-2026-12-02.zip`이다. 설정 원문, 키, `dgx-remote.json`은 넣지 않았다.
