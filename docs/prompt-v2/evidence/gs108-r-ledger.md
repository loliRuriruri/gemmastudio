# GS108 R1–R6 원장 (2026-12-02)

기준 소스는 커밋 `24f5dcfa680ca6a4431770b4e8f3e1e67e93db4c`의 `gs108-fix`이고, 패킹 입력은 그 위의 A–F 후보 `app.asar.gs108-prompt-v2-fix-candidate`이다. 이번 후보는 설치하지 않았다. Electron, llama, ComfyUI, 운영 앱은 실행하지 않았다.

수정 전 관찰은 `docs/prompt-v2/evidence/gs108-r-before/`와 06 진단이다. 수정 후 관찰은 Node v26.13.0의 `gs108-fix/tests/prompt`이다. 기존 58개와 새 회귀 7개가 한 번에 65/65로 통과했다. TAP는 `gs108-r-node-test-prompt.tap`이다. 새 큐는 `gs108-r-queue-graphs.json`이다. 이전 큐 `gs108-af-queue-graphs.json`의 SHA-256은 `3854270c2bcc38949dc845d2dbb09d30727d9753c49f2f458a2b118ff47fc36b`로 유지됐다. 반례 전후는 `gs108-r-observations.json`이다.

상태 값은 해당 검증 수준 안에서의 상태이다. 설치, 화면, 런타임, 이미지는 미실행이다.

## 수준

| 구분 | 상태 |
| --- | --- |
| 코드 | `gs108-fix`에 R1–R6와 검색 회귀를 반영 |
| 모의검사 | Node v26.13.0, prompt 시험 65/65. 진입점 VM, preload 한 줄, main 원함수, 가짜 HTTP 큐 |
| 후보 | 생성됨. 미설치 |
| 설치 | 미실행. 설치 ASAR는 gs107과 같음 |
| 런타임 | 미실행. Comfy 노드 CFG와 `nodes.py` 실행은 미실행 |
| 이미지 | 미실행. GS-33 미실행 |

별도 검토 보고, 실제 모델·노력 수준 미확인.

## 후보

| 파일 | SHA-256 | 크기 | 비고 |
| --- | --- | --- | --- |
| `I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-r1-r6-candidate` | `149c10f47b9de16b1931d91a0a55ebe2da00dde71b68e6676b036c516d6d3f6b` | 2,031,425 | 이번 후보. 미설치 |
| `app.asar.gs108-prompt-v2-fix-candidate` | `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab` | 2,009,986 | 패킹 입력. 패킹 뒤에도 같음. mtime `2026-12-01T22:27:01.592Z` |
| `app.asar.gs108-prompt-v2-candidate` | `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f` | 1,986,166 | 이전 후보. 같음. mtime `2026-12-01T16:19:02.020Z` |
| `I:\GemmaStudio_Deployment\app\resources\app.asar` | `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37` | 1,857,557 | 설치본 gs107. 같음. mtime `2026-11-30T19:43:52.325Z` |

엔트리 120개. 추가 0, 삭제 0, 유지 112, 교체 8. 재추출 해시가 작업 트리 소스와 같다. 차이 표는 `gs108-r-candidate-diff.json`이다.

| 엔트리 | 이전 크기 | 이전 SHA-256 | 새 크기 | 새 SHA-256 |
| --- | --- | --- | --- | --- |
| `src/main.js` | 432,357 | `e224eed26bb5cde4fd227fc28ed0d12027be2f81dc5352707f8467592c3e8913` | 441,848 | `881864db25c8c29c874d5ef88eb5be0b25e4531787dad813dba3fa9e79c2dee2` |
| `src/renderer.js` | 560,392 | `fa265712442fb02bc70effc61adefd51d8711432110add003bb95c445f113178` | 564,656 | `9cead629de98311e7ce535d6d40185ab2dbeaf6b4ff4f3bfda23c002d95d7dd8` |
| `src/preload.js` | 7,446 | `41884ebec2366e3a335434430bf1371d5979d9ab746720a148e618086a3589a0` | 7,541 | `213c222a11cf12b483547745b4d509192fe9d9a1c715b9df0d8bfe6606f5e11a` |
| `src/prompt-contract.js` | 31,431 | `2f2c20c6130d7696f074e68cce712370156b9ddb25c9b2ac5251b55cd0776198` | 33,235 | `2c707f67ef0f6ffd8f0775924015739c41c3281a80f2f617023ccfa6df8b9e52` |
| `src/anima-compiler.js` | 10,948 | `525b7959b6d08e3e8063f456b509e3f56d9050a6972b5e30cba33a75a2be41bc` | 11,795 | `5268396fb67543331bbaf421dfdaa9c8bf392160c5e2b3738264aa8b45ac53e3` |
| `src/character-profiles.js` | 27,262 | `74ee93f9b83666bfc0c5d0503d217412b7f4ee330fab65243af0eb8adca0a5ad` | 31,533 | `c1652cb05e89fbf468ca8edf37076a744cab21e1145cfe0deee471056e62ac97` |
| `src/prompt-search.js` | 6,716 | `d5b80a5c9312ca9b555ad27ba0fff7a7f3b2b37663e28b81bcc865b4dab7e9c0` | 6,735 | `15617f21423ada979ae75f59e013e597ffca2c0f194a1591981b2471443e49cd` |
| `src/prompt-extractor.js` | 60,998 | `c4dde38764452e6ba9cb9676b2fd926972189268e07566264923f665ffa15552` | 61,646 | `44c8ddac4e412ae8c0741632a81c0dac4b20d54c5991eb329e2c04972abfa489` |

`settings.json`은 931 bytes, mtime `2026-12-01T15:32:02.877Z`이다. 내용은 읽지 않았다. 라이브 폼, 체크포인트, 모델, 런처는 쓰지 않았다.

## 바뀐 모의 큐

기존 15개 중 13개는 문자열이 같다. 두 개는 이번 수정으로 달라졌고, 새 기대값은 `gs108-r-queue-graphs.json`에 있다.

| 라벨 | 이전 | 이후 |
| --- | --- | --- |
| `preserved-quote` | `safe, masterpiece, best quality, score_7, "no red hair,  Keep Out", 1girl, .` | `safe, masterpiece, best quality, score_7, 1girl, "no red hair,  Keep Out".` |
| `rs-explicit-constraints` | 슬롯 40 `pink_eyes, blue_eyes` | 슬롯 40 `pink_eyes:right, blue_eyes:left` |

`preserved-quote`의 인용은 한 번이고 연속 공백이 유지된다. 고립 마침표 토큰 `, .`는 이번 큐에서 인용 뒤의 `.`로 붙었다. 06은 그 마침표를 차단 조건으로 두지 않았다. 눈 방향은 슬롯 텍스트의 `:left`와 `:right`이다.

## 수정 후

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | 사전검증 대기 중 취소 | POST 0, 취소 시점에 컨트롤러가 있음 | 컨트롤러 있음, POST 0, positive 빈 문자열 | `gs108-r-observations.json` R1 readiness cancel | 진입점 VM | 모의 통과 |
| R1 | main 진입 후 첫 POST 전 편집 | POST 0, 칸은 `새 프롬프트` | POST 0, 칸 `새 프롬프트`, positive 빈 문자열 | 같은 파일 R1 edit after entry. preload `creator:invalidate` | 진입점과 IPC 한 줄 | 모의 통과 |
| R1 | RS 공통의 늦은 응답 | 편집값 유지, POST 0, 인스펙터에 옛 값 없음 | POST 0, 칸 `새로운 공통 장면`, 인스펙터 키 없음 | R1 late RS common | 진입점 VM | 모의 통과 |
| R1 | 변환 중 일반 취소 | POST 0, 칸 `카페에서 커피` | 관찰이 기대와 같음 | R1 ordinary cancel stays | 진입점 VM | 모의 통과 |
| R2 | `감우와 OC 아리나` | 계획 2, 이름 `아리나`, POST 1 | 계획 2, 이름 `아리나`, POST 1 | R2 ordinary OC | 진입점 VM | 모의 통과 |
| R2 | `감우와 이름 모를 소녀가 카페에 있다` | 미해결 두 번째 ID의 이름은 `소녀` | 계획 2, 이름 `소녀`, POST 1 | R2 unnamed person | 진입점 VM | 모의 통과 |
| R2 | 포스터 `미쿠와 유키 미쿠`, 간판 `미쿠미쿠라는` | 계획 1, POST 0 | 둘 다 계획 1, 태그는 감우, POST 0 | R2 poster, R2 sign | 진입점 VM | 모의 통과 |
| R2 | `왼쪽에서 미쿠` 재언급 | 계획 2, POST 1 | 계획 2, POST 1 | R2 positional re-mention | 진입점 VM | 모의 통과 |
| R2 | 같은 미쿠의 좌우 머리색 | 슬롯별 `white_hair`와 `red_hair` | 슬롯 0 `white_hair`, 슬롯 1 `red_hair` | R2 same-character hair sides | 진입점 VM | 모의 통과 |
| R2 | 왼쪽 파란 눈, 오른쪽 분홍 눈과 반전 | 슬롯에 `:left` `:right` | `blue_eyes:left, pink_eyes:right`와 반전 `pink_eyes:left, blue_eyes:right` | R2 eye direction. 큐 `rs-explicit-constraints` | 진입점 VM | 모의 통과 |
| R2 | 작성기가 넣은 `red_hair`, `green_eyes`, `detached_sleeves`, `neck_bell` | 미쿠 슬롯에서 제거. 감우 코트 유지. 공통에 그 태그 없음 | 미쿠 슬롯은 흰 머리와 눈 방향과 정장. 감우 슬롯은 코트. 공통은 `cafe` | R2 revived traits | 진입점 VM | 모의 통과 |
| R2 | 상대 canonical을 넣은 작성기 | 슬롯 소유자가 맞음 | 슬롯 0 감우, 슬롯 1 미쿠 | R2 foreign canonical | 진입점 VM | 모의 통과 |
| R2 | `감우는 원래 모습 위에 코트를 걸친다` | 기본 유지와 코트 추가 | `keptDefault` true, 감우 슬롯에 `coat` | R2 keep and coat | 진입점 VM | 모의 통과 |
| R2 | 핀 v1 `«ganyu»`와 미쿠. 파일럿 사본 | 인물 2명. v1 미쿠는 카탈로그를 건너뜀. v2 미쿠는 카탈로그 형질 | v1 미쿠 traits 0, `skipCatalog` true. v2 미쿠는 `aqua_eyes` 등. 감우 v1 형질은 비어 있지 않음 | R2 pin. 라이브 파일럿을 임시 폴더로 복사 | 진입점 VM. 라이브 매니페스트는 쓰지 않음 | 모의 통과 |
| R3 | 간판 `"Night, score_7,  Cafe"`와 맨몸 `score_7` 제외 | 인용 1회, 대소문자·쉼표·연속 공백 유지, 맨몸 `score_7` 없음 | positive `safe, masterpiece, best quality, 1girl, the sign reads "Night, score_7,  Cafe"., white hair` | R3 night quote | 진입점 VM | 모의 통과 |
| R3 | `"Very long hairstyle"`과 `long_hair` 칩 | 인용과 칩이 같이 있음 | 둘 다 큐에 있음 | R3 quote does not hide a chip | 진입점 VM | 모의 통과 |
| R3 | RS `score_7은 넣지 말아 줘` | 공통과 해당 슬롯에 맨몸 `score_7` 없음 | 공통 `cafe`. 슬롯은 `long hair`와 `white hair` | R3 RS score exclusion | 진입점 VM | 모의 통과 |
| R4 | 감우 `(long hair:1.1)`만 1.9. 미쿠는 1.3 | 작성기 1, 적중, 미쿠 슬롯은 1.3 | 작성기 1, hit true, 슬롯 41 `(long hair:1.3), hatsune_miku` | R4 per-subject weight | 진입점 VM | 모의 통과 |
| R4 | `"(Gate:1.1)"` 다음 `"(Gate:1.9)"` | 작성기 2, 캐시 미스. 대역은 계속 `"(Gate:1.1)"` | 작성기 2, hit false. 큐에는 대역의 `"(Gate:1.1)"`, 사용자 인용 `"(Gate:1.9)"`, 그리고 인용 안에서 따로 뽑힌 `(Gate:1.9)`가 함께 있음 | R4 quoted number | 진입점 VM | 미스는 통과. 인용 안 숫자의 추가 조각은 관찰됨 |
| R4 | 미러 뒤 Base에서 Aesthetic, 변환 네거티브 켬 | 작성기 2, 네거티브는 현재 변환값 | 작성기 2. 네거티브는 `converted blur`로 시작. positive에는 `score_7`이 남아 있음 | R4 mirrored profile change | 진입점 VM | 재요청과 네거티브는 통과. 미러된 원문의 `score_7`은 큐에 남음 |
| R5 | 첫 POST 뒤 응답 유실. IPC 한 줄 | 인스펙터 `접수 상태` `submission-unknown`, 재전송 0 | 상태 `submission-unknown`, POST 1, 재호출 `already-attempted`, 메타 행 렌더 | R5 IPC inspector. `creator:generate` 한 줄 | IPC 경계 VM. Electron 창 미실행 | 모의 통과 |
| R5 | 영상 캐시 적중, 메타데이터 읽기 실패 | 텍스트·오디오 `미확인`, positive와 audio는 빈 문자열, cache ID는 유지 | 관찰이 기대와 같음. file read 0, seed 0 | R5 video cache hit. 큐 `video-hit` | 진입점 VM | 모의 통과 |
| R5 | 컨디셔닝 POST 전 취소, 컨디셔닝 후 샘플링 전 취소 | 미전송 단계는 `canceled-unsent`. 전송된 컨디셔닝은 `sent` | 1회: POST 0, conditioning `canceled-unsent`. 2회: POST 1, conditioning `sent`, sampling `canceled-unsent` | R5 abort before POST | 진입점 VM | 모의 통과 |
| R6 | 작가 행 수 999, 카테고리 4, 다른 revision | 활성화 실패. 좋은 active는 작가 4 | 세 경우 모두 활성화 실패. 작가 4 유지 | `gs108-r-regression.test.cjs` R6. 라이브 파일럿 사본 | 임시 폴더. 라이브 active는 쓰지 않음 | 모의 통과 |
| R6 | 나쁜 매니페스트가 active에 있음 | 이전 자료를 읽지 않고 작가 0 | 작가 0 | 같은 시험 | 임시 폴더 | 모의 통과 |
| R6 | active가 없고 `-previous`만 있음 | 작가 4, 캐릭터 3 | 작가 4, 캐릭터 3. active는 그대로 없음 | R6 previous catalog | 임시 폴더 | 모의 통과 |
| R6 | `@wlop`, `[null, 3]`, 빈 배열 | 로컬 `wlop` 호출 0, 구조 오류, 빈 결과는 empty. 위젯은 토스트하고 목록을 닫지 않음 | `@wlop` ok, fetch 0. 상태 `structure`와 `empty`. 토스트 `검색 응답 형식 오류`. closed와 shown 없음 | R6 search status | 진입점 VM. 화면 클릭 미실행 | 모의 통과 |
| GS-32 | 후보 설치 | 앱을 끈 뒤 교체 | 설치하지 않음 | 설치 ASAR 해시가 패킹 뒤에도 gs107 | 파일 해시 | 미실행 |
| GS-33 | 감우 커피, 복장, 다인 이미지 | 후보와 기준의 실제 이미지 | 생성하지 않음 | 없음 | 없음 | 미실행 |
| GS-34 | 라이브 폼 저장과 재개방 | 프롬프트, 핀, 시드, LoRA 유지 | 폼을 열지 않음 | settings 크기와 mtime만 확인 | 파일 상태 | 미실행 |
| GS-10 | RS `nodes.py` 런타임 CFG | 실행 중 노드의 CFG | 실행하지 않음 | 이번 세션에서 노드 파일을 실행하지 않음 | 없음 | 미실행 |

기존 58개 시험은 같은 실행에서 통과했다. 그 시험이 지키던 단일 가중치, 인용 1회, 핀 정책, 시드 0, 검색의 403·429 1회는 그대로다.

## 남긴 관찰

- R4 인용 숫자 미스는 작성기 2회로 확인했다. 큐에는 인용 안의 `(Gate:1.9)`가 별도 조각으로도 들어간다.
- R4 Aesthetic 재요청의 네거티브는 `converted blur`로 시작한다. positive의 `score_7`은 미러된 이전 문장이 다음 원문이 된 결과로 남아 있다.
- `preserved-quote`의 고립 마침표는 인용 뒤 `.`로 붙었다. 인용 원문과 연속 공백은 유지된다.
- 진단 스크립트의 옛 기대값은 고치지 않았다. 그 스크립트는 수정 전 재현용이다.
