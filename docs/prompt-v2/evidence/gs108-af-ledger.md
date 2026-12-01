# GS108 A–F 원장 (2026-12-02)

수정 전 후보는 `app.asar.gs108-prompt-v2-candidate`이다. SHA-256 `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f`, 1,986,166 bytes. 수정 전 관찰은 `gs108-audit-pack/GemmaStudio_GS108_Audit_and_Fix_Pack/results/gs108_pipeline_repro.json` (Node v24.22.3, 후보와 바이트가 같은 함수)이다.

수정 후 후보는 `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-fix-candidate`이다. SHA-256 `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab`, 2,009,986 bytes. 수정 후 관찰은 Node v26.13.0에서 `gs108-fix/tests/prompt/gs108-entry.test.cjs`가 생성 버튼·Ctrl+Enter와 같은 `startCreatorGeneration`, 검색 위젯, main 원함수, 가짜 HTTP 큐를 실행한 결과이다. Electron, ComfyUI, llama, 설치 ASAR는 실행하지 않았다.

설치 ASAR `I:\GemmaStudio_Deployment\app\resources\app.asar`는 패킹 뒤에도 SHA-256 `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37`, 1,857,557 bytes, mtime `2026-11-30T19:43:52.325Z`이다. 감사 후보 `09d44b15…`도 바이트가 같다.

상태 값은 이 원장의 검증 수준 안에서의 상태이다. 설치와 화면 클릭은 미실행이다.

## 수정 전

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| GS-05 | 취소, 편집, 180ms 뒤 편집, 자기 미러 | 취소·편집 POST 0, 칸과 인스펙터 유지. 자기 미러 POST 1 | 취소 POST 1, 칸 `stale cafe`. 즉시 편집 POST 1, 칸 `stale cafe`. 저장 편집 POST 0, 칸은 `stale cafe`. 자기 미러 POST 1 | pipeline repro `renderer lifetime` | 후보 VM | 결함 재현 |
| GS-07 | 변환 네거티브 끔, 켬, 빈 변환 | 트레이스 `userNegative`는 저장값. 큐 네거티브는 선택값 | 끔과 빈 변환에서 `userNegative`가 비거나, 켠 경우 저장값 대신 `converted blur` | pipeline repro `renderer negative` | 후보 VM | 결함 재현 |
| GS-06 / GS-30 | `(long hair:1.1)` 다음 요청만 `1.9`. 같은 캐시, 두 사람 | writer 1회, 캐시 적중, 슬롯 `(long hair:1.9)`, 다른 사람 1.3 유지 | 캐시 적중, 슬롯은 `(long hair:1.1), ganyu_(genshin_impact)` | pipeline repro `renderer RS cache replay` | 후보 VM | 결함 재현 |
| GS-06 | 외형 `red_hair` 다음 `blue_hair` | writer 2회, 캐시 미스, 둘째 positive에 blue hair | writer 1회, 캐시 적중, 둘째도 red hair | pipeline repro `conversion cache ignores changed adopted appearance` | 후보 VM | 결함 재현 |
| GS-11–13 | 스탬프, 제외 `score_7`, 인용문 | long hair 1회, 아티스트 이스케이프 1회, score_7 제외, 인용 1회 | positive에 `long hair`와 `long_hair`가 같이 있고 아티스트 괄호가 이스케이프되지 않음. base/aesthetic에 `score_7` 잔존. `"Keep Out"` 2회 | pipeline repro `stamped graph`, `compiler inline exclusion`, `compiler punctuation` | 후보 VM | 결함 재현 |
| GS-26–30 | `감우와 미등록 OC` | ID 2개, 미등록 외형은 미확인, writer 호출, 큐 1회 | POST 0, writer 0, via `invalid` | pipeline repro `RS unrecognized subject` | 후보 VM | 결함 재현 |
| GS-05 | 첫 큐 응답 유실 | POST 1, 재전송 0, 인스펙터 `submission-unknown` | 내부 stage `unknown`, 인스펙터 submission `null`, 재전송 0 | pipeline repro `response lost` | 후보 VM | 결함 재현 |
| GS-10 | v2v 참조 오디오 | 트레이스 오디오 빈 문자열, `audioSource` `none`, `include_audio` false | 트레이스 오디오가 `<Audio 1>, synchronized…`. 노드 `include_audio`는 false | pipeline repro `video reference audio` | 후보 VM | 결함 재현 |
| GS-09 | 영상 seed 0, 미스 2 POST, 적중 1 POST | seed 0과 단계 수가 큐와 같음 | 감사 재현에서 단계 수와 seed 0은 기대와 맞음 | pipeline repro `video physical stages and seed` | 후보 VM | 이 항목은 유지 |

## 수정 후

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| GS-05 | 같은 버튼 진입 `startCreatorGeneration`. 취소, 타이머 전 편집, 180ms 후 편집, 변환 중 탭 변경, 자기 미러 | 취소·편집·탭 변경 POST 0, 칸은 사용자 값, 인스펙터에 `stale cafe` 없음. 자기 미러 POST 1 | 취소·두 편집·탭 변경 POST 0. 편집 칸 `새 프롬프트`, 취소·탭 변경 칸 `카페에서 커피`. 자기 미러 POST 1, 칸과 CLIP 4가 `stale cafe` | `gs108-entry.test.cjs` lifetime. 소스에 버튼 click과 Ctrl+Enter가 둘 다 `startCreatorGeneration` | 진입점 VM. 화면 클릭 미실행 | 진입점 통과 |
| GS-05 | 영상 컨디셔닝 진행 중 취소, 컨디셔닝 후 샘플링 진행 중 취소 | 남은 POST 0. 샘플링 직전 취소는 컨디셔닝 1회만 | 컨디셔닝 중 취소 POST 0, `canceled` true. 샘플링 중 취소 POST 1이고 그 노드는 `GemmaH3SaveConditioning` | `video-cancel-after-conditioning` | 진입점 VM | 진입점 통과 |
| GS-05 | 첫 POST가 prompt_id 없이 끊김. 같은 requestId 재호출 | POST 1, 재전송 0, stage `unknown`, 인스펙터 `submission-unknown`. 작업 번호 없음 메시지와 구분 | 관찰이 기대와 같음. 예외 문장은 `mock response lost after POST` | entry `lost queue response` | 진입점 VM | 진입점 통과 |
| GS-07 | 네거티브 끔 / 켬 `converted blur` / 켬 공백 | 큐 네거티브와 `negativeSource`는 선택값. `userNegative`는 항상 `stored manual` | CLIP 5가 각각 `stored manual`, `converted blur`, `stored manual`. 트레이스 `userNegative`는 세 경우 모두 `stored manual` | `negative-false`, `negative-true`, `negative-true` 공백 그래프 | 진입점 VM | 진입점 통과 |
| GS-06 / GS-30 | `감우는 (long hair:1.1), 미쿠는 (white hair:1.3)` 다음 1.1만 1.9 | writer 1, 캐시 적중, 첫 슬롯 1.9, 둘째 슬롯 1.3, 공통 장면에 long hair 없음 | writer 1, cacheHit true. 슬롯 40 `(long hair:1.9), ganyu_(genshin_impact)`. 슬롯 41 `(white hair:1.3), hatsune_miku`. 샘플러 prompt에 long hair 없음 | `rs-weight-replay` | 진입점 VM | 진입점 통과 |
| GS-06 | 같은 문장, 외형만 red_hair 다음 blue_hair | 캐시 미스, writer 2, 둘째 큐에 blue hair | writer 2, cacheHit false. 둘째 CLIP 4에 `blue hair` | `appearance-digest-miss` | 진입점 VM | 진입점 통과 |
| GS-11–13 | 아티스트 `test_artist(test_circle)` 1.2, 작품 `genshin_impact`, 태그 `long_hair`, SnapRef `2girls`, writer `1girl, long hair` | 범위당 long hair 1회, 아티스트 `(@test artist\(test circle\):1.2)`, 두 번째 조립은 덧붙지 않음 | 큐 문장 `safe, masterpiece, best quality, score_7, 1girl, long hair, (@test artist\(test circle\):1.2), (genshin_impact:1.1), 2girls`. `long hair` 1회. 같은 스탬프를 다시 적용해도 문장이 같음 | `anima-stamps` | 진입점 VM | 진입점 통과 |
| GS-13 | `score_7은 넣지 말고 (score_7:1.2)와 "score_7"은 유지` | 맨몸 `score_7` 없음. 가중·인용은 유지 | 큐 `safe, masterpiece, best quality, "score_7", (score_7:1.2), 1girl` | `excluded-score` | 진입점 VM | 진입점 통과 |
| GS-12 / GS-15 | 사용자 문장에 `"no red hair,  Keep Out".` | 인용 1회, 대소문자·쉼표·연속 공백 유지. 인용은 외형 제약이 아님 | 큐 `safe, masterpiece, best quality, score_7, "no red hair,  Keep Out", 1girl, .`. 인용 1회. 제거 뒤에 마침표 토큰 `.`가 남아 있음 | `preserved-quote` | 진입점 VM | 인용 조건 통과. 남은 마침표 토큰은 관찰됨 |
| GS-16 | MOSS·Qwen·Krea는 Anima 문장 규칙을 받지 않음 | `routeAssembly`가 anima가 아니면 원문을 유지 | 기존 `GS-16` 단위 테스트 통과. 이번 진입 큐는 Anima 그래프만 캡처 | `tests/prompt` GS-16 | 단위. MOSS·Qwen 큐 그래프는 이번 진입 캡처에 없음 | 단위 통과. 그 두 모델의 큐 그래프는 미캡처 |
| GS-17–22 | 작가 칸 `wlop`. 태그 `긴 머리`. 작품 `원신`. 일반 칸 `감우`. 캐릭터 `ganyu_(genshin_impact)`, `미쿠`, `없는이름` | v2를 ASCII에도 사용. 파일럿 작가면 외부 호출 0. 403·429·HTML·빈 배열·비배열은 각 1회이고 서로 다른 상태. 취소는 목록을 덮지 않음. 일반 칸에 카테고리 4를 넣지 않음 | `wlop` 카테고리 1, fetch 0, v1 호출 0. `긴 머리`는 `long_hair` 0, `원신`은 `genshin_impact` 3, fetch 0. 일반 `감우`는 카테고리 4 행 없음, fetch 1. 캐릭터 정규 태그는 fetch 0. `미쿠`는 후보로 남고 `ambiguousWith`에 `yuki_miku`. `없는이름`은 항목 0이고 status가 `ok`가 아님. 403·429·html·empty·structure가 각 1회, 호스트는 `danbooru.donmai.us` 하나. autocomplete `value`만 있는 행은 `scenery` | entry search test. 읽기 전용 파일럿 사본 | 진입점 VM. 화면 클릭 미실행 | 진입점 통과 |
| GS-23 | 사용자 별칭 저장소 | 연결하지 않음 | 저장소를 만들지 않음 | 코드에 사용자 별칭 저장소 없음 | 코드 확인 | 미연결 |
| GS-26–30 | `감우와 하츠네 미쿠, 미등록 OC 아리나`, 외형 끔 | ID 3개, OC는 미해결, `유키 미쿠` 안의 `미쿠`는 새 사람이 아님, writer 1, POST 1 | looks `s1` `s2` `s3`. 셋째 `unresolvedAppearance` true. `sourceName` `미쿠`이면서 `hatsune_miku`인 항목 없음. 슬롯 42 값 `s3 person` | `rs-three-people` | 진입점 VM. 테스트 writer가 id를 메아리함 | 진입점 통과 |
| GS-26–30 | `왼쪽의 하츠네 미쿠와 오른쪽의 하츠네 미쿠` | 같은 정규 태그 2명 | 태그 둘 다 `hatsune_miku`, subjectId는 서로 다름, POST 1 | entry pair case | 진입점 VM | 진입점 통과 |
| GS-26–30 | `유키 미쿠와 감우`, 외형 끔 | `yuki_miku`, `ganyu_(genshin_impact)` | 태그 순서가 기대와 같음 | entry yuki case | 진입점 VM | 진입점 통과 |
| GS-26–28 | `미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에` | 명시 특성이 원래 슬롯에 있고 공통 장면에는 없음. `heterochromia` 리터럴을 요구하지 않음 | 미쿠 슬롯 `pink_eyes, blue_eyes, white_hair, suit`. 감우 슬롯 `coat`. bell은 슬롯에 없음. 공통 prompt에 white hair 없음. `explicitTraits`에 `heterochromia` 없음 | `rs-explicit-constraints` | 진입점 VM. 외형 룩업은 끄고 계획과 명시 제약만 적용 | 진입점 통과 |
| GS-28 | `미쿠는 흰 머리, 미쿠는 빨간 머리, 감우는 파란 머리` | 같은 순위 충돌은 미해결이고 source span 둘을 기록. 어느 머리색도 확정하지 않음 | hairColor unresolved, `sourceSpans.length` 2. white_hair·red_hair가 explicitTraits에 없음 | entry conflict case | 진입점 VM | 진입점 통과 |
| GS-30 | 일곱 이름, 또는 subjectId `person-a` | 자동 POST 0, writer 0 | 둘 다 writer 0, POST 0. 일곱 명은 via `invalid` | entry seven / bad id | 진입점 VM | 진입점 통과 |
| GS-30 | 수동 `girl one; girl two` | 세미콜론 슬롯은 기존 의미. 자연어 재분할이 아님 | writer 2회. 슬롯 40 `girl one, blue hair`, 슬롯 41 `girl two, red hair` | `manual-semicolon-slots` | 진입점 VM | 진입점 통과 |
| GS-30 | 세미콜론 없는 `감우; 미쿠는 카페`를 RS 없이 | 일반 한 프롬프트는 RS 슬롯으로 나누지 않음 | 노드 8은 `KSampler`. 노드 40 없음 | entry plain case | 진입점 VM | 진입점 통과 |
| GS-30 | v1 `people` 문자열 둘, 룩은 언급되지 않은 감우 `blue_hair` | 대응 없는 v1 외형은 슬롯에 칠하지 않음 | 슬롯 값이 `girl one`, `girl two`. ganyu·blue hair 없음 | `v1-unmatched-look` | main `expandCreatorPrompt` 후 `generateCreator` | 진입점 통과 |
| GS-08 | 추천 함수에 steps 30, CFG 5, sampler euler, scheduler simple | 켜면 steps·CFG만 바뀜. 누드 필터는 그대로 | 끔은 30/5. 켬은 8/1. sampler·scheduler는 euler/simple. 누드는 30/5 | entry pin/sampler test. 기존 GS-08 단위도 통과 | 함수 VM. 화면 토글 클릭 미실행 | 함수 통과. UI 미실행 |
| GS-10 | RS 그래프와 설치된 `nodes.py` | 제출 그래프 80번 입력에 `use_image_settings` 없음. 런타임 CFG는 단정하지 않음 | `evidence.test.cjs` GS-10 통과. 이 기계에서 nodes.py를 읽음 | 단위 테스트 | 단위. 런타임 노드 미실행 | 그래프 단정 통과. 런타임 미실행 |
| GS-29 | 버전 없는 복제 폼에서 `고정한 인물 외의 이름도 찾기`만 변경 | 체크되면 pinPolicyVersion 2. 칸이 없으면 키를 만들지 않음. `pinPolicyForSave({}, false)`는 null | 관찰이 기대와 같음. 침묵 저장은 revision을 올리지 않음. 리스너는 `creatorFindOtherNamesToggle`의 change | entry pin test. 라이브 `gemma-studio-creator-form`은 열지 않음 | 복제 폼 VM. 라이브 폼 미실행 | 복제 폼 통과 |
| GS-09 | 영상 텍스트, seed 0, enableAudio, audioPrompt 키 없음 / 빈 문자열 | 미스 POST 2, 적중 POST 1. `noise_seed` 0. 없는 키는 기본 환경음. 빈 문자열은 empty. 캐시 id가 노드 6 `file_name`과 같음 | 관찰이 기대와 같음. 기본 문장은 `Natural location ambience and sound effects synchronized to the visible action.` 파일명 `gemma-h3-v2-e3904625cccb0117f3c9117212a2c1014e076191ef5f8d383b2997e09bb84e59.cond.pt` | `video-miss`, `video-hit` | 진입점 VM | 진입점 통과 |
| GS-10 오디오 | v2v, enableAudio, includeReferenceAudio | 조건 트레이스 오디오 `''`, audioSource `none`, 노드 `include_audio` false, 인코더 prompt에 `<Audio 1>` 없음 | 관찰이 기대와 같음 | entry video spec | 그래프 함수 VM. 엔진 미실행 | 진입점 통과 |
| GS-24 | 파일럿 해시, 성공 캐시 필터, FCDB 출처 | 캐릭터 다음 작가 해시가 아니면 빈 목록. 자동 층은 머리 길이·신체 태그를 버림. 빈 층은 null. `readSuccess`는 그대로 | 기존 GS-23·GS-24·GS-25 단위 통과. 검색 진입은 활성 파일럿의 읽기 전용 임시 사본을 사용 | `tests/prompt` catalog/store. entry search | 단위와 읽기 전용 사본. 라이브 사전은 쓰지 않음 | 단위 통과 |
| GS-32 | 설치 | 앱이 꺼진 뒤의 교체 | 설치하지 않음 | 설치 ASAR 해시가 gs107과 같음 | 미실행 | 미실행 |
| GS-33 | 감우 커피, 의상 교체, 한 사람 색, 여러 사람 이미지 | 생성 이미지 | 이미지를 만들지 않음 | 없음 | 미실행 | 미실행 |
| GS-34 | 라이브 크리에이터 폼 | 실행 중 앱의 폼 | 라이브 폼을 읽거나 쓰지 않음. `creatorFcdbAppearance` 저장값은 true인 채로 둠 | settings의 그 키만 확인 | 미실행 | 미실행 |

## 큐에 들어간 문장

가짜 `creatorFetch` `prompt` POST의 입력만 남겼다. 파일은 `gs108-af-queue-graphs.json`이다.

- 네거티브 끔: CLIP 5 `stored manual`
- 네거티브 켬: CLIP 5 `converted blur`
- 네거티브 켬·빈 변환: CLIP 5 `stored manual`
- RS 가중치 재적용: 40 `(long hair:1.9), ganyu_(genshin_impact)` / 41 `(white hair:1.3), hatsune_miku`
- 외형 미스: CLIP 4 `… ganyu \(genshin impact\), blue hair`
- 스탬프: `… long hair, (@test artist\(test circle\):1.2), (genshin_impact:1.1), 2girls`
- 제외 점수: `… "score_7", (score_7:1.2), 1girl`
- 인용: `… "no red hair,  Keep Out", 1girl, .`
- 세 사람: 40 `s1 person, ganyu_(genshin_impact)` / 41 `s2 person, hatsune_miku` / 42 `s3 person`
- 명시 제약: 40 `s1 person, hatsune_miku, pink_eyes, blue_eyes, white_hair, suit` / 41 `s2 person, ganyu_(genshin_impact), coat`
- 수동 세미콜론: 40 `… girl one, blue hair` / 41 `… girl two, red hair`
- v1 미대응: 40 `girl one` / 41 `girl two`
- 영상 미스·적중: RandomNoise `noise_seed` 0, 노드 6 파일명이 서로 같음

## 검사 기록

`node --test tests/prompt` : 58 pass, 0 fail, duration_ms 1136.1598, Node v26.13.0. TAP `gs108-af-node-test-prompt.tap`. 그중 11개가 이번 진입 테스트이고 47개는 기존 프롬프트 단위 테스트이다.

감사 재현 `gs108_pipeline_repro.cjs`의 단언은 결함 재현용이라 뒤집지 않았다.
