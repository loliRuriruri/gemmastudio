# gs108 프롬프트 v2 상태 (후속 증거)

기준 시각: 2026-12-02. 작업 ID `gs108-prompt-v2-evidence-2026-12-02`. 설치, 실행, 이미지 생성은 하지 않았다. 사용자 설정과 체크포인트는 지우거나 덮지 않았다.

## 단계와 기준 버전

- 설계: `docs/prompt-pack-v2/GemmaStudio_prompt_v2` 01–03. 후속 지시 `04_GS108_REVIEW_AND_FOLLOWUP_2026-12-02.md`가 요청 ID당 큐 한 번, 그리고 핀 없는 새 폼만 버전 2라는 이전 문장을 대체한다.
- G0 감사: `docs/prompt-v2/evidence/baseline.md`.
- 설치본: `I:\GemmaStudio_Deployment\app\resources\app.asar`. SHA-256 `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37`, 1,857,557바이트, 수정 시각 2026-12-01 04:43:52. 같은 해시의 복사본 `app.asar.gs107-danbooru-tags-index`와 같다. 패키지 작성 뒤에도 같다.
- 작업 소스: `I:\GemmaStudio_Deployment\_dgx_work\asar_live`. 실행 중 앱이 읽는 묶음이 아니다.
- 후보: `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-candidate`. SHA-256 `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f`, 1,986,166바이트. 이전 후보 `48f5764309c9ada35b3f271b41d7aa5dd68400cfdede91f7e48f3f57cb81aeee`는 폐기된 바이트다.
- 이번 확인에서 프로세스 이름 `Gemma`, `electron`, `llama`는 보이지 않았다. 그 관찰만으로 설치하지 않았다.

## 확인한 현재 동작과 근거

모의 검사 `node --test .\tests\prompt`: 47 pass, 0 fail, duration_ms 152.9123. TAP은 `node-test-prompt.tap`. 첫 실행은 2건이 실패했다. 같은 순위 `mergeSlot`이 첫 값만 남겨 `set`이 되었고, 이미 보존된 `(score_7:1.2)`가 재조립에서 두 번 붙었다. 그 두 함수만 수정한 뒤 47건이 통과했다.

생성 버튼과 Ctrl+Enter의 함수는 `startCreatorGeneration`이다. 순서는 폼 읽기, 추천 샘플러, 변환 또는 수동 경로, `applyCreatorGenerationStamps`, `generateCreator`다. 도장은 작가, 화풍, 태그, SnapRef 인원이다. 영상은 논리 `requestId`와 단계 `submitKey`를 나눈다. 인덱스 0은 `conditioning`과 `sampling`, 그 다음 인덱스는 `conditioning#N`과 `sampling#N`이다. 같은 단계의 두 번째 전송은 `already-attempted`다. 응답을 잃으면 `submission-unknown`이고 그 단계를 자동으로 다시 보내지 않는다. 컨디셔닝이 이미 sent이면 샘플링이 unknown이어도 컨디셔닝을 다시 보내지 않는다. 전송 전 취소는 남은 단계 0이다. `claimCreatorStage`는 각 `queueCreatorGraph`보다 앞에 있다. `routeCreatorRequest`는 `sendMessage`와 `startCreatorGeneration` 사이에 있고, 이번 수정 대상이 아니다.

인스펙터 행 규칙은 `renderPromptInspector`에 요청, 제출 단계, 단계 원장, 컨디셔닝 출처·문장·오디오가 있다. DOM 클릭은 하지 않았다. 같은 규칙의 합성 기록은 `queue-inspector-records.json`이다.

`audioPrompt` 키가 없고 오디오가 켜져 있으면 기본 문장 `Natural location ambience and sound effects synchronized to the visible action.`이다. 빈 문자열은 빈 값이다.

새 폼 `resolvePinPolicyVersion(null)`은 2다. 버전 키가 없는 객체는 1이다. 저장된 2는 핀을 바꿔도 2다. `pinPolicyForSave(..., false)`는 null이다. 화면에서 체크를 켜야 기존 폼이 2가 된다. 화면 저장 클릭은 미실행이다.

인용 `"no red hair,  Keep Out"`은 외형 조건이 아니다. `(red hair:1.2)`는 한 번 남는다. `score_7은 넣지 말고 (white hair:1.1)만 적용`은 재조립 뒤 `score_7`이 없다. 수동 `(score_7:1.2)`와 인용 `"score_7"`은 남고, 프로필이 그 점수를 다시 넣지 않는다. 이미 모델 문장에 있는 같은 조각은 한 번만 남긴다.

활성 pilot은 캐릭터 3행, 작가 4행이다. `wlop`는 로컬 작가다. `ask`는 없다. 빈 성공 캐시에서 `ganyu_(genshin_impact)`의 온라인 출처는 없다. 별도 `AppearanceStore`가 성공 캐시를 다시 읽고, `writeFailure`는 그 값을 바꾸지 않는다. `mergeFcdbTraits(..., true)`는 `ahoge`를 두고 `very_long_hair`와 `large_breasts`를 뺀다. `false`는 기존 특성만 돌려준다. 코드 기본값 `creatorFcdbAppearance`는 false다. 저장값 true는 읽기만 했고 바꾸지 않았다. `reviewed-local`은 시험 입력으로 순위가 확인된다. 제품에 연결된 검토 프로필은 없다.

같은 출처의 서로 다른 머리색은 `mergeSlot` 상태가 `unresolved`다. 빈도는 만들지 않는다. 사용자 문장 `long hair`는 조립 문에 남는다. 카탈로그 `very_long_hair`의 제외 이유는 `hair-length-filtered`, 범위는 `automatic-catalog`다.

CFG 1 KSampler는 `cfg1-comfy-ignores-negative`다. CFG 4.5는 `cfg-applied`다. RS 그래프 기록에는 `use_image_settings`가 없다. 설치 노드 소스에는 그 키와 `RSMultiCharacterSampler`가 있다. 노드를 실행하지 않았다.

## 바꾼 파일과 함수

후보에 넣은 파일 10개. 이번 후속에서 다시 고친 파일은 `main.js`, `renderer.js`, `prompt-contract.js`, `prompt-parts.js`, `anima-compiler.js`, `character-profiles.js`, `prompt-search.js`다. `preload.js`, `index.html`, `prompt-trace.js`는 이전 후보와 같은 해시로 다시 넣었다. `prompt-extractor.js`는 넣지 않았다.

후속 함수: `runCreatorStages`, `stageSubmitKey`, `videoAmbient`, `applyGenerationStamps`, `applyCreatorGenerationStamps`, `claimCreatorStage`, `excludedScoreTokens`, `dropPreservedFragments`, `clausesBySubject`, `mergeSlot`, `mergeFcdbTraits`, `localPilotArtists`.

가져오기 스크립트와 시험 CSV는 asar 밖에 있다.

## 의도적으로 바뀐 정책

- 논리 요청 한 건 안에 단계 `submitKey`당 전송 시도는 한 번이다. 정상 영상은 컨디셔닝 한 번과 샘플링 한 번이다. 캐시 hit는 컨디셔닝 전송 0과 샘플링 1이다.
- 새 폼은 첫 저장 전에 핀이 있어도 핀 정책 버전 2다. 버전 없는 기존 폼은 1이다. 사용자가 `고정한 인물 외의 이름도 찾기`를 켜면 2가 된다. 체크를 끄면 저장값은 null이다.
- 같은 순위의 서로 다른 값은 고르지 않고 `unresolved`다.
- 제외하라고 한 `score_7`은 조각 재조립으로 돌아가지 않는다. 이미 보존된 수동 가중치는 두 번 붙지 않는다.
- 자동 카탈로그의 머리 길이 제외 이유는 `hair-length-filtered`다.

## 유지한 기존 계약

- 코드 기본값 `creatorFcdbAppearance: false`. 저장된 true는 유지한다.
- `heterochromia` 리터럴 태그를 만들지 않는다. 왼쪽과 오른쪽 눈 색은 각각 남긴다.
- 유효한 JSON 펜스 하나, 시드 0 고정, 빈 시드 랜덤, 변환 실패는 원문을 큐에 넣지 않음, v1 검색 배열, 카테고리 4는 일반 칩이 아님.
- SnapRef, Real CFG 1, 누드 필터, 랜덤 태그, 영상 v2v/controlnet의 기존 분기.
- `prompt-extractor.js`, 워크플로 3개, `package.json` 해시는 gs107과 같다.
- 설치 ASAR, 설정 파일, 체크포인트, llama 서버는 이번 작업에서 쓰지 않았다.

## 공개 자료 연결

자세한 열은 `ext-data-adoption.md`.

- EXT-01 `8f0f4bc9556bfccaf75b0722c524e26ad96b3714` MIT. 적용 파일 `src/character-profiles.js`.
- EXT-02 `4613b790790c14efbeeede43b2482c0414b30afb` Apache-2.0. 적용 파일 `src/character-profiles.js`, `src/main.js`.
- EXT-03 `8291d9b65d56d65be55ee0f31df073d42b7d0eb6` GPL-3.0. 적용 파일 `src/prompt-contract.js`, `src/prompt-parts.js`, `src/anima-compiler.js`, `src/prompt-trace.js`.
- EXT-04 `2706e306f65fb1d3f4a150e6eb57b874ab8ee240` MIT. 적용 파일 `src/prompt-search.js`, `src/main.js`, `src/preload.js`, `src/renderer.js`.
- 상태 천장은 `contract-tested`다. `app-tested`와 `deployed`는 아니다. `runtimeStatus`는 `not-run`이다. Python과 확장 원문은 복사하지 않았다.
- DATA-01 리비전 `929c972dcc8aeecde42b7cd8931afe82cd864424`, coverage `pilot`, license `apache-2.0`. 적용 디렉터리 `GemmaStudio_Data\prompt-v2\noob-wiki\active`.
- DATA-02는 적용 파일이 없다. `inspected`.

## 검사

원장 형식의 전체 행은 `gs-ledger.md`다.

| ID | 입력 요지 | 기대 | 실제 | 증거 |
|---|---|---|---|---|
| GS-01–06, 09, 11–23, 25–31 | 기존 40개에 해당 | 각 시험 이름 | 47개 안에 포함되어 pass | `tests/prompt`, TAP |
| GS-05 단계 | 영상 miss, hit, 유실, 취소 | 단계당 한 번 | pass | `evidence.test.cjs` |
| GS-07, 08, 10, 34 | 네거티브, steps·CFG, CFG 쌍, 임시 폼 | 각 단정 | pass. 버튼과 운영 폼은 미실행 | `evidence.test.cjs` |
| GS-24 | 활성 pilot, fcdb true/false, 성공 캐시 | 로컬 검색과 캐시 유지 | pass | `evidence.test.cjs`, `pilot-data.test.cjs` |
| GS-32 | gs107과 후보 전체 엔트리 | 추가 6, 삭제 0, 변경 4 | 패키지 대조 완료 | `asar-entry-diff.txt` |
| GS-33 | 감우 커피, 복장 교체, 한 사람 색, 다인 | 전후 이미지 | 이미지를 만들지 않음 | 미실행 |

## 데이터 원본

- sourceRevision `929c972dcc8aeecde42b7cd8931afe82cd864424`
- 업스트림 캐릭터 SHA-256 `ba36d636bf7c63468c41a7423e93e6de70a1fde9979510154e877bde621f848f`, 38,747,817바이트. 업스트림 작가 SHA-256 `5314020291893008687c7ea3b785e9e63a0bad7c2cfc4dfda87e4a7b5bdd502c`, 32,648,625바이트. 전체 스트림 수신 바이트와 EOF는 미검산.
- 활성 `danbooru_character.pilot.csv` SHA-256 `fc2f681f0e9bf6537534d394f164f50ef35d4a1a33bc307fd37a852f3decead5`, 786바이트.
- 활성 `danbooru_artist.pilot.csv` SHA-256 `4752deb9aac8863519edbed78f053d0d1d6a675a029e4f1f3e37dc88bf6f32ae`, 284바이트.
- 로컬 연결 해시는 캐릭터 파일 바이트 뒤에 작가 파일 바이트를 붙인 SHA-256 `15bf80dfb01365ed78e79865f979b7f5a727c1ec9b0f16f5df8f9946830e5921`이다. 매니페스트 `localSha256`과 같다. 업스트림 해시도 asar 해시도 아니다.
- 활성 매니페스트 `missingPilotKeys.artist`는 `["ask"]`다. 가져오기 스냅샷 `noob-wiki-pilot.json`에는 그 필드가 없다. 스냅샷은 고치지 않았다.
- 행: `ganyu_(genshin_impact)`, `hatsune_miku`, `yuki_miku`. 작가 `as109`, `wlop`, `chen_bin`, `ciloranko`.

## 패키지 상태

| 구분 | 상태 |
|---|---|
| 코드 | 작업 소스에 반영. `node --check` 7개 파일 통과 |
| 모의검사 | 47 pass, 0 fail |
| 후보 | `app.asar.gs108-prompt-v2-candidate`, SHA-256 `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f`, 1,986,166바이트. 추출 해시 10개 일치 |
| 설치 | 미실행. 설치본은 gs107 |
| 실행 | 미실행. 이번 확인에서 해당 프로세스는 보이지 않았고, 앱을 시작하지 않음 |
| 이미지 | 미실행 |

엔트리: 기존 114, 후보 120, 동일 110, 추가 6, 삭제 0, 변경 4. 추가된 경로는 `src/anima-compiler.js`, `src/character-profiles.js`, `src/prompt-contract.js`, `src/prompt-parts.js`, `src/prompt-search.js`, `src/prompt-trace.js`다. 변경된 경로는 `src/index.html`, `src/main.js`, `src/preload.js`, `src/renderer.js`다. `src/prompt-extractor.js`, `src/qwen-workflow.js`, `src/moss-workflow.js`, `src/finev4-workflow.js`, `package.json`은 해시가 같다. asar 헤더의 unpacked 58개는 변경 목록에 없다. `app.asar.unpacked` 파일 바이트는 대조하지 않아 미확인이다. 실행 엔트리는 `package.json`의 `main`이 `src/main.js`인 점과 후보에 넣은 `src/main.js`다. Electron 실행 파일은 asar 밖에 있고 이번 대조에 없다.

## 검토

- 주 작업: 이 세션 `01a22d77-011c-7221-ab1e-c88f66214723`, 표시 모델 grok-4.7. 공용 파일을 직접 고쳤다.
- 이전 검토 작업 `01a2322c-7e8c-7523-9f97-542e0806544a`는 이번 후속 수정 전의 읽기 검토다.
- 이번 후속 수정에 대한 별도 검토 보고, 실제 모델·노력 수준 미확인.

## 남은 미확인과 다음 작업

- 설치, 새 프로세스 로드, 화면 버튼·드롭다운·인스펙터 DOM, 운영 폼 내용, 이미지 비교는 미실행이다.
- unpacked 실제 파일, 업스트림 CSV 전체 스트림, RS 노드 런타임 CFG, `routeCreatorRequest`의 채팅 동작, 검토 로컬 제품 프로필, 사용자 별칭 저장소는 미확인이다. 별칭 저장소는 이 제품에 연결되어 있지 않다.
- 배포 시점에 운영 앱이 이미 닫혀 있음을 다시 확인한 뒤에만 설치한다. 그 전에는 후보를 설치본 위에 복사하지 않는다.
- GS-33 비교 입력은 감우 커피, 복장 교체, 한 사람 색 변경, 다인 상호작용이다. 모델, LoRA, 인코더, VAE, 시드, 크기, steps, CFG, sampler, scheduler를 고정한다.
