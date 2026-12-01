# 공개 자료 도입 기록 (gs108 후보)

기준 시각: 2026-12-02. 이 문서는 고정 리비전, 실제 적용 파일, 모의 검사, 결과 증거를 묶는다. 참고 링크만 있는 항목은 도입 완료가 아니다.

상태 천장: `contract-tested`. `app-tested`와 `deployed`는 아니다. `runtimeStatus`는 `not-run`. 실행 중인 `app.asar`에는 이 코드가 들어 있지 않다.

Python·확장 원문은 복사하지 않았다. 동작 계약만 현재 JS에 다시 구현했다. 라이선스 고지와 코드 재사용은 별개다.

## 공통 패키지 증거

| 구분 | 경로 | SHA-256 | 바이트 |
|---|---|---|---|
| 설치본 | `I:\GemmaStudio_Deployment\app\resources\app.asar` | `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37` | 1857557 |
| 후보 패키지 | `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-candidate` | `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f` | 1986166 |

이전 후보 `48f5764309c9ada35b3f271b41d7aa5dd68400cfdede91f7e48f3f57cb81aeee`(1,961,904바이트)는 후속 수정 전 바이트다. 현재 후보로 인용하지 않는다. 후보를 설치본 위에 복사하지 않았다. 패키지 직후 설치본 해시와 수정 시각(2026-12-01 04:43:52)은 그대로다. 아래 10개 파일의 소스 SHA-256과 후보에서 추출한 SHA-256은 같다. 전체 asar 해시와 개별 소스 해시는 다른 값이다.

| asar 경로 | 소스 SHA-256 | 바이트 |
|---|---|---|
| `src/main.js` | `493c0c9091e43af7524cae5f74eef955bd4c29ebd74cd1cec1ebdab9caac35a6` | 417634 |
| `src/renderer.js` | `51ffb027ab6352e800a03accb1739d28ce82e5eb57ca659bcc76a6db8d9b1a65` | 557059 |
| `src/preload.js` | `41884ebec2366e3a335434430bf1371d5979d9ab746720a148e618086a3589a0` | 7446 |
| `src/index.html` | `37f1ef80fd53219ad030b605b38c65fb91a72cc068f7e6bc098c7349cd80fd8f` | 176499 |
| `src/prompt-contract.js` | `26776471d54be96eca92142aff72638865419e35bc11fd1bda2747a4581b9270` | 31140 |
| `src/prompt-trace.js` | `4cb253be9a7431fed0a3417f6195e257d9d6ea540412f819cb210b4f4e6ae594` | 5266 |
| `src/prompt-parts.js` | `2ffeeeeaa32053e7dd1527799be209dece63bc0f6b6d36193d611c3f44e31628` | 7875 |
| `src/anima-compiler.js` | `4e55c80b34707da8d2d62ca32f0cab539705bd661a2182629ead99a738984e63` | 10407 |
| `src/character-profiles.js` | `a0f9f5399491ce8ae51cbdf267f83551b3fdf19c91a9b8945b3341eac2ecb1b5` | 24553 |
| `src/prompt-search.js` | `c88805c86e4d5f244bffdbb8248580bf66edc4e6fdaa68638820e1d7256a2830` | 6169 |

`src/prompt-extractor.js`는 이번 단계에서 수정하지 않았고 후보 교체 목록에 없다. 가져오기 스크립트와 시험 CSV 원본은 asar 밖에 둔다.

## EXT-01

- sourceId: `EXT-01`
- pinnedRevision: `8f0f4bc9556bfccaf75b0722c524e26ad96b3714`
- file: `anima_core/tag_browser.py` blob `7f19ccbe16faf6d772e2688c19dff8bcadaec368`
- licenseLabel: MIT (설계서에 기록된 저장소 표시). 이번 턴에 원문 파일을 다시 받지 않음.
- adaptation: 카탈로그 읽기와 활성 교체를 분리. 캐릭터 CSV와 작가 CSV 스키마를 분리. 검증 실패 시 이전 디렉터리를 유지. Forge, WD Tagger, LLM 런타임, core_tags 전체 부착은 가져오지 않음.
- targetFile: `src/character-profiles.js` (`readCharacterCsv`, `readArtistCsv`, `activateDataset`, `profileFromCharacter`)
- dataArtifact: `I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active\`
- testIds: GS-23, GS-24
- implementationStatus: `contract-tested`
- verificationEvidence: `tests/prompt/catalog.test.cjs`. 잘못된 헤더는 활성화하지 않는다. 필수 필드가 빠진 매니페스트는 `keep.txt`를 유지한다.
- runtimeStatus: `not-run`

## EXT-02

- sourceId: `EXT-02`
- pinnedRevision: `4613b790790c14efbeeede43b2482c0414b30afb`
- file: `vrs_int/TAG_DICTIONARY.md` blob `bc8da23982c8470915a18c5448a329d51ce33abf`
- licenseLabel: Apache-2.0 (설계서 기록). 이번 턴에 원문 파일을 다시 받지 않음.
- adaptation: 인물별 keep/replace/add/exclude와 subjectId 귀속. 이미지 메모리, 추가 모델, 단일 인물 `--resolve`의 다인 적용은 가져오지 않음.
- targetFile: `src/character-profiles.js` (`parseSubjectConstraints`, `applySubjectConstraints`, `assignLooksBySubjectId`), `src/main.js` (`applyExplicitSubjectConstraints`, `finishRsLayoutV2`)
- dataArtifact: 없음. 별도 사전 파일을 배포하지 않음.
- testIds: GS-26, GS-27, GS-28, GS-29, GS-30
- implementationStatus: `contract-tested`
- verificationEvidence: `tests/prompt/subjects.test.cjs`, `tests/prompt/rs-layout.test.cjs`
- runtimeStatus: `not-run`
- 설치 노드: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\custom_nodes\ComfyUI_RS_MultiCharacter_Sampler\nodes.py` SHA-256 `130627d75ceea1cdbf07455510ff35a4cc726e0349f0bbeaf5b5a39dd3edcd8c` (2026-12-02 재계산). 그래프는 `use_image_settings`를 넘기지 않는다. 공개 최신 노드를 설치하거나 기존 노드를 교체하지 않음. RS CFG 적용 여부는 샘플러 내부가 이번 턴에 실행되지 않아 `rs-unconfirmed`로 남긴다.

## EXT-03

- sourceId: `EXT-03`
- pinnedRevision: `8291d9b65d56d65be55ee0f31df073d42b7d0eb6`
- file: `nodes/image_prompter.py` blob `0e878c5dc55ff203147b996d2da5a048f8ccd25b`; `nodes/anima_tags.py` blob `b5948d125fa10b1e9677f71618f08d6327b3dced`; `nodes/anima_text.py` blob `becffa3b74c6250be3aec9157a6b74dbc7c36cbb`
- licenseLabel: GPL-3.0 (설계서 기록). Python 노드 묶음은 복사하지 않음.
- adaptation: 단일 JSON 객체·코드펜스 수용, 타입 실패와 `finish_reason=length` 거절, 태그·산문·인용·가중치 보존, 실패 시 원문 자동 제출 금지. 길이·시작어로 산문을 추정하지 않고, 금칙어로 산문을 지우지 않음.
- targetFile: `src/prompt-contract.js`, `src/prompt-parts.js`, `src/anima-compiler.js`, `src/prompt-trace.js`
- dataArtifact: 없음
- testIds: GS-01, GS-02, GS-03, GS-04, GS-05, GS-06, GS-09, GS-11, GS-12, GS-13, GS-14, GS-15, GS-16, GS-31
- implementationStatus: `contract-tested`
- verificationEvidence: `tests/prompt/contracts.test.cjs`, `cache.test.cjs`, `anima-compiler.test.cjs`, `submission.test.cjs`, `rs-layout.test.cjs`
- runtimeStatus: `not-run`

## EXT-04

- sourceId: `EXT-04`
- pinnedRevision: `2706e306f65fb1d3f4a150e6eb57b874ab8ee240`
- file: README translations blob `d495692e1a2ebc08dc69bd2cb9d329e1b3dd1b4b`
- licenseLabel: MIT (설계서 기록). A1111 확장과 출처 미확인 번역 CSV는 배포하지 않음.
- adaptation: 한국어 별칭을 카테고리별 canonical로 반환. 괄호가 있는 canonical을 ASCII `tagQuery`에 다시 넣지 않음. 모호한 별칭은 자동 선택하지 않음. 캐릭터 카테고리 4는 일반 칩이 아님.
- targetFile: `src/prompt-search.js`, `src/main.js` (`searchDanbooruTagsV2`), `src/preload.js`, `src/renderer.js`
- dataArtifact: 별칭 표는 모듈 안에 있다. 외부 번역 CSV는 적용 파일이 아님.
- testIds: GS-17, GS-18, GS-19, GS-20, GS-21, GS-22
- implementationStatus: `contract-tested`
- verificationEvidence: `tests/prompt/search.test.cjs`. v1 배열 IPC 핸들러는 남겨 두었다.
- runtimeStatus: `not-run`

## DATA-01

- sourceId: `DATA-01`
- pinnedRevision: `929c972dcc8aeecde42b7cd8931afe82cd864424`
- file: `danbooru_character.csv`, `danbooru_artist.csv`
- sourceUrl: `https://huggingface.co/datasets/Laxhar/noob-wiki`
- licenseLabel: `apache-2.0` (활성 매니페스트)
- adaptation: 고정 리비전의 두 CSV를 스트리밍하고 시험 행만 저장. 인용된 `core_tags`는 CSV 필드로 읽은 뒤 쉼표로 나누고, 토큰 안의 공백은 밑줄로 바꾼다. `count`/`solo_count`로 빈도를 만들지 않는다. 체형·구도·머리 길이 태그는 자동 프로필에서 뺀다. 작가는 검색 후보이며 프롬프트에 자동 삽입하지 않는다.
- targetFile: `src/character-profiles.js`, `src/main.js` (`getPilotCatalog`, `findCharacterAppearance`, `searchDanbooruTagsV2`)
- dataArtifact:
  - `I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active\manifest.json`
  - `I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active\danbooru_character.pilot.csv`
  - `I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active\danbooru_artist.pilot.csv`
  - 가져오기 기록: `docs/prompt-v2/evidence/noob-wiki-pilot.json`
- upstreamSha256 (2026-12-02 Hugging Face blob 페이지와 매니페스트가 일치):
  - character `ba36d636bf7c63468c41a7423e93e6de70a1fde9979510154e877bde621f848f`, Content-Length 38747817, Xet `79b8a10260c3d0a0e899b2575fa9e7ab432af6e2a621a0282753b86f1743bfa5`
  - artist `5314020291893008687c7ea3b785e9e63a0bad7c2cfc4dfda87e4a7b5bdd502c`, Content-Length 32648625, Xet `306d2de3a5302f42d12d83241c9682de57a7b57f983d94a47b8e20594648f4d1`
- localSha256: `15bf80dfb01365ed78e79865f979b7f5a727c1ec9b0f16f5df8f9946830e5921`. 이것은 시험 CSV 두 개를 이은 값이며 upstream 해시나 asar 해시가 아니다.
- rowCounts: character 3, artist 4
- coverage: `pilot`
- builtAt: `2026-12-01T15:04:21.687Z`
- pilotKeys.character: `ganyu_(genshin_impact)`, `hatsune_miku`, `yuki_miku`
- pilotKeys.artist: `wlop`, `ciloranko`, `as109`, `chen_bin`, `ask`
- missingPilotKeys.artist: `ask`. 이 리비전의 작가 CSV에 `ask` 행이 없다. `pilotKeys`에 요청 이름이 남아 있고, 활성 매니페스트의 `missingPilotKeys`가 부재를 기록한다. `noob-wiki-pilot.json`은 가져오기 직후 스냅샷이라 `missingPilotKeys`가 없다.
- testIds: GS-23, GS-25, 파일 시험 `pilot-data.test.cjs`, 프로세스 시험 `store-process.test.cjs` (공식 GS 번호 없음)
- implementationStatus: `contract-tested`
- verificationEvidence: 2026-12-02 후속 `node --test .\tests\prompt` 47 pass / 0 fail, duration_ms 152.9123. 그 전 40 pass는 후속 시험 파일을 넣기 전이다. 파일 시험은 활성 시험 CSV를 읽기만 한다. 새 프로세스가 성공 캐시를 유지하고, `writeFailure`는 성공 레코드를 만들지 않는다.
- runtimeStatus: `not-run`
- 공급원 우선순위: `resolveAppearanceTraits`. 이번 요청의 명시 조건은 병합 뒤에 적용한다. 저장 사용자 편집이 있으면 그 다음이다. 유효한 성공 캐시(7일, `storedAt` 없음 또는 `stale`이면 오래된 캐시)가 필터된 CSV보다 앞이다. 온라인은 머리·눈 슬롯이 비었거나 로컬 형질이 전혀 없을 때만 그 빈자리를 채운다. 온라인 성공은 다음 요청의 캐시로 저장하며, 이번 요청에서 더 높은 슬롯을 다른 색으로 바꾸지 않는다.
- 검토한 로컬 프로필(`reviewed-local`)을 담는 별도 저장소는 없다. 이 층은 함수에는 있고 제품 데이터는 없다.
- 사용자 편집 층은 `AppearanceStore.readUserEdit`로 읽는다. 그 값을 쓰는 화면은 이번 단계에서 추가하지 않았다.
- 게이트: `coverage === 'pilot'`이고 `sourceRevision`이 위 리비전일 때만 카탈로그를 읽는다. 더 큰 반입은 이 게이트를 바꾸기 전까지 사용되지 않는다. 전체 사전 도입이 아니다.

## DATA-02

- sourceId: `DATA-02`
- pinnedRevision: README 확인 commit `e81b8d2e62fc46dfe70ebbb0223420d6bb94cafe`
- file: 적용한 파일 없음
- adaptation: 선택 항목. canonical/active alias와 SQLite 전량 배포는 하지 않음.
- targetFile: 없음
- dataArtifact: 없음
- testIds: 없음
- implementationStatus: `inspected` (채택하지 않음)
- verificationEvidence: 설계서의 확장 후보 표시. 링크를 도입으로 세지 않음.
- runtimeStatus: `not-run`

## 모의 검사 한 줄

2026-12-02 후속 수정 뒤 `I:\GemmaStudio_Deployment\_dgx_work\asar_live`에서 `node --test .\tests\prompt`: tests 47, pass 47, fail 0, duration_ms 152.9123. TAP은 `node-test-prompt.tap`. 이 결과는 앱 클릭, 설치, 이미지 생성이 아니다. 직전 40 pass / duration_ms 221.0265는 후속 시험이 없던 실행이다.

별도 검토에서 지적한 뒤 소스에 반영한 항목: 가중치 비교가 문장 전체를 소문자로 접지 않음, Qwen `TextEncodeQwenImage21`과 영상 `RandomNoise.noise_seed`를 전송 기록에 포함, 같은 구의 머리색과 눈색을 나누어 읽음, 복장 교체 때 의상 태그를 빼고 추가는 유지, `bell` 제외가 `neck_bell`에 적용, 색 충돌이면 그 슬롯의 기존 색을 남기지 않음, 성공 캐시 저장이 실패하면 메모리 기록도 되돌림, Anima 변환 결과에 원문의 인용·가중치·점수 토큰을 한 번 붙임. 모델이 `audioPrompt` 키를 생략하면 기존 환경음 문장을 유지하고, 빈 문자열만 빈 값으로 둔다. 오드아이 예외는 기존 눈 색을 지우지 않으며 `heterochromia`라는 태그를 새로 넣지 않는다.

GS-08 전용 fixture는 없다. GS-32의 설치·실행과 GS-33 이미지 비교는 실행하지 않았다.
