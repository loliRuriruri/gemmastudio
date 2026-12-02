# GS108 R1–R6 검수 보고서

기준 시각: 2026-12-02. 이 문서는 구현 전달본이다. 독립 검토 결과가 아니다.

검수 범위는 06 지시서의 R1–R6과 검색 회귀이다. 운영 앱에 설치하지 않았다. 이 문서는 앱이 새 코드를 실행한다는 증거가 아니다.

코드, 모의 검사, 후보 패키지, 설치, 런타임, 이미지를 각각 따로 읽는다.

## 검수자가 먼저 볼 것

1. 설치 ASAR가 아직 gs107인지. 기대 SHA-256 `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37`, 1,857,557바이트.
2. 이전 후보 두 개와 이번 후보가 서로 다른 파일인지.
   - `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f`, 1,986,166바이트.
   - `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab`, 2,009,986바이트. 이번 패킹의 입력이다.
   - `149c10f47b9de16b1931d91a0a55ebe2da00dde71b68e6676b036c516d6d3f6b`, 2,031,425바이트. 이번 후보. 미설치.
3. Git HEAD는 `24f5dcfa680ca6a4431770b4e8f3e1e67e93db4c`이다. R1–R6 수정은 그 커밋 위의 작업 트리이고 커밋되지 않았다.
4. `24f5dcf` 안의 `asar_live`와 `gs108-fix`는 같은 트리가 아니다. 이번 소스는 `gs108-fix`다.
5. 모의 검사 65건은 Electron·ComfyUI·llama를 띄우지 않은 Node VM 결과다. 기록은 Node v26.13.0, `1..65`, pass 65, fail 0, duration_ms 1441.6086이다.
6. GS-32 설치, GS-33 이미지, GS-34 라이브 폼, 화면 클릭, 런타임 노드 CFG는 미실행이다.
7. 진단 스크립트의 옛 단언은 수정 전 재현용이다. 통과하도록 뒤집지 않는다.
8. 이전 A–F 증거 `gs108-af-ledger.md`, `gs108-af-node-test-prompt.tap`, `gs108-af-queue-graphs.json`, `gs108-af-inspection-report.md`는 이번 결과로 덮어쓰지 않는다.

재현:

```text
Set-Location -LiteralPath I:\GemmaStudio_Deployment\_dgx_work\gs108-fix
node --test --test-reporter spec tests/prompt
```

해시:

```text
Get-FileHash -Algorithm SHA256 -LiteralPath @(
  'I:\GemmaStudio_Deployment\app\resources\app.asar',
  'I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-candidate',
  'I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-prompt-v2-fix-candidate',
  'I:\GemmaStudio_Deployment\_dgx_work\app.asar.gs108-r1-r6-candidate'
)
```

후보 안 여덟 소스의 SHA-256은 아래 표와 작업 트리 `gs108-fix\src`가 같아야 한다. 전체 엔트리 차이는 `gs108-r-candidate-diff.json`이다. 엔트리 120개, 추가 0, 삭제 0, 유지 112, 교체 8.

## 단계와 기준 버전

| 구분 | 위치 | SHA-256 | 크기 | 시각 (UTC) |
| --- | --- | --- | --- | --- |
| 작업 커밋 | `24f5dcfa680ca6a4431770b4e8f3e1e67e93db4c` | Git 커밋 | v2 작업본과 당시 `gs108-fix` | 이 저장소 `master` HEAD |
| 수정 전 후보 | `_dgx_work\app.asar.gs108-prompt-v2-candidate` | `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f` | 1,986,166 | 2026-12-01T16:19:02.020Z |
| A–F 후보, 패킹 입력 | `_dgx_work\app.asar.gs108-prompt-v2-fix-candidate` | `8ad45810d8b473bb2216fb5da2eeddeb8af8e935ff004668b44ef2d9134ba1ab` | 2,009,986 | 2026-12-01T22:27:01.592Z |
| R1–R6 후보, 미설치 | `_dgx_work\app.asar.gs108-r1-r6-candidate` | `149c10f47b9de16b1931d91a0a55ebe2da00dde71b68e6676b036c516d6d3f6b` | 2,031,425 | 2026-12-02 패킹 |
| 설치 ASAR, gs107 | `app\resources\app.asar` | `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37` | 1,857,557 | 2026-11-30T19:43:52.325Z |

경로는 `I:\GemmaStudio_Deployment\` 아래다. 원격은 비공개 `https://github.com/loliRuriruri/gemmastudio`, 브랜치 `master`. R1–R6은 푸시하지 않았다.

저장소: `I:\GemmaStudio_Deployment\_dgx_work`.

- `asar_live`: 격리 수정 전에 쓰던 트리. 이번 후보의 소스가 아니다.
- `gs108-fix`: 이번 소스. HEAD 대비 수정된 파일은 아래 작업 트리 목록이다.
- 패커: `node I:\GemmaStudio_Deployment\_dgx_work\repack-asar.js <입력.asar> <출력.asar> <replacements.json>`. 입력은 A–F 후보고, 출력은 새 파일명만 쓴다.

작업 트리에서 커밋되지 않은 경로:

- 수정: `gs108-fix\src`의 `main.js`, `renderer.js`, `preload.js`, `prompt-contract.js`, `anima-compiler.js`, `character-profiles.js`, `prompt-search.js`, `prompt-extractor.js`, `tests\prompt\gs108-entry.test.cjs`
- 새 파일: `gs108-fix\tests\prompt\gs108-r-regression.test.cjs`
- 새 증거: `docs\prompt-v2\evidence\gs108-r-ledger.md`, `gs108-r-observations.json`, `gs108-r-candidate-diff.json`, `gs108-r-node-test-prompt.tap`, `gs108-r-queue-graphs.json`, 이 보고서

`settings.json`은 931바이트, mtime `2026-12-01T15:32:02.877Z`이다. 내용은 이 보고서에 넣지 않았다. `dgx-remote.json`과 SSH 키도 넣지 않는다.

## 교체된 후보 내부 파일

재추출 해시가 작업 트리와 같다.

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

## 수준

| 구분 | 상태 |
| --- | --- |
| 코드 | `gs108-fix` 작업 트리에 R1–R6와 검색 회귀가 있다. 커밋되지 않음 |
| 모의검사 | Node v26.13.0, 65/65. 진입점 VM, preload의 `creator:generate`·`creator:invalidate` 한 줄, main 원함수, 가짜 HTTP 큐 |
| 후보 | `app.asar.gs108-r1-r6-candidate` 생성. 미설치 |
| 설치 | 미실행. 설치본은 gs107 |
| 런타임 | 미실행. Comfy 노드 CFG와 `nodes.py` 실행 없음 |
| 이미지 | 미실행. GS-33, GS-34 라이브 폼도 미실행 |

## 모의 큐

이전 15개 그래프 파일 `gs108-af-queue-graphs.json`의 SHA-256은 `3854270c2bcc38949dc845d2dbb09d30727d9753c49f2f458a2b118ff47fc36b`이다. 시험이 이 해시를 유지하는지 확인했다. 새 캡처는 `gs108-r-queue-graphs.json`이다. 15개 중 13개는 문자열이 같다. 달라진 두 개는 새 기대값이다.

| 라벨 | 이전 | 이후 |
| --- | --- | --- |
| `preserved-quote` | `safe, masterpiece, best quality, score_7, "no red hair,  Keep Out", 1girl, .` | `safe, masterpiece, best quality, score_7, 1girl, "no red hair,  Keep Out".` |
| `rs-explicit-constraints` | 슬롯 40 `pink_eyes, blue_eyes` | 슬롯 40 `pink_eyes:right, blue_eyes:left` |

인용은 한 번이고 연속 공백이 유지된다. 고립 마침표는 인용 뒤 `.`로 붙었다. 06은 그 마침표를 차단 조건으로 두지 않았다.

## 수정 후 관찰

원장 형식은 `GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태`이다. 전후 JSON은 `gs108-r-observations.json`이다. 수정 전 파이프라인 관찰은 `docs\prompt-v2\evidence\gs108-r-before\`이다.

| GS-ID | 입력 | 기대 | 관찰 | 증거 | 검증 수준 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | 사전검증 대기 중 취소 | POST 0, 취소 시점에 컨트롤러가 있음 | 컨트롤러 있음, POST 0 | observations R1 readiness cancel | 진입점 VM | 모의 통과 |
| R1 | 첫 POST 전 편집 | POST 0, 칸 `새 프롬프트` | POST 0, 칸 유지, positive 빈 문자열 | R1 edit after entry. preload `creator:invalidate` | 진입점과 IPC 한 줄 | 모의 통과 |
| R1 | RS 공통의 늦은 응답 | 편집값 유지, POST 0 | POST 0, 칸 `새로운 공통 장면`, 인스펙터 키 없음 | R1 late RS common | 진입점 VM | 모의 통과 |
| R1 | 변환 중 일반 취소 | POST 0, 칸 `카페에서 커피` | 관찰이 기대와 같음 | R1 ordinary cancel stays | 진입점 VM | 모의 통과 |
| R2 | `감우와 OC 아리나` | 계획 2, 이름 `아리나`, POST 1 | 같음 | R2 ordinary OC | 진입점 VM | 모의 통과 |
| R2 | `이름 모를 소녀가` | 두 번째 이름은 `소녀` | 계획 2, 이름 `소녀`, POST 1 | R2 unnamed person | 진입점 VM | 모의 통과 |
| R2 | 포스터와 간판 속 이름 | 계획 1, POST 0 | 둘 다 계획 1, POST 0 | R2 poster, R2 sign | 진입점 VM | 모의 통과 |
| R2 | `왼쪽에서 미쿠` 재언급 | 계획 2, POST 1 | 같음 | R2 positional re-mention | 진입점 VM | 모의 통과 |
| R2 | 같은 미쿠의 좌우 머리색 | 슬롯별 흰 머리, 빨간 머리 | 슬롯 0 `white_hair`, 슬롯 1 `red_hair` | R2 same-character hair sides | 진입점 VM | 모의 통과 |
| R2 | 좌우 눈과 반전 | 슬롯에 `:left` `:right` | `blue_eyes:left` `pink_eyes:right`와 반전 | R2 eye direction | 진입점 VM | 모의 통과 |
| R2 | 작성기가 되살린 제외 태그 | 미쿠 슬롯에서 제거, 감우 코트 유지 | 미쿠는 흰 머리·눈 방향·정장. 감우는 코트. 공통은 `cafe` | R2 revived traits | 진입점 VM | 모의 통과 |
| R2 | 상대 canonical | 슬롯 소유자가 맞음 | 슬롯 0 감우, 슬롯 1 미쿠 | R2 foreign canonical | 진입점 VM | 모의 통과 |
| R2 | 같은 절의 원래 모습과 코트 | 유지와 추가가 같이 남음 | `keptDefault` true, 코트 있음 | R2 keep and coat | 진입점 VM | 모의 통과 |
| R2 | 핀 v1과 v2 | v1 미쿠는 카탈로그를 건너뜀 | traits 0 대 `aqua_eyes` 등. 인물 2명 | R2 pin. 라이브 파일럿의 임시 복사본 | 임시 폴더 | 모의 통과 |
| R3 | `"Night, score_7,  Cafe"` | 인용 1회, 맨몸 `score_7` 없음 | `the sign reads "Night, score_7,  Cafe"., white hair` | R3 night quote | 진입점 VM | 모의 통과 |
| R3 | `"Very long hairstyle"`와 `long_hair` | 인용과 칩이 같이 있음 | 둘 다 큐에 있음 | R3 chip | 진입점 VM | 모의 통과 |
| R3 | RS 점수 제외 | 공통과 슬롯에 맨몸 `score_7` 없음 | 공통 `cafe`. 슬롯은 머리색 | R3 RS score | 진입점 VM | 모의 통과 |
| R4 | 감우 가중치만 1.9, 미쿠는 1.3 | 작성기 1, 미쿠 슬롯 1.3 | 슬롯 41 `(long hair:1.3)` | R4 per-subject weight | 진입점 VM | 모의 통과 |
| R4 | `"(Gate:1.1)"` 다음 `"(Gate:1.9)"` | 작성기 2, 캐시 미스 | 작성기 2, hit false. 큐에 대역 `"(Gate:1.1)"`, 인용 `"(Gate:1.9)"`, 별도 조각 `(Gate:1.9)` | R4 quoted number | 진입점 VM | 미스는 통과. 추가 조각은 관찰됨 |
| R4 | 미러 뒤 Base에서 Aesthetic | 작성기 2, 현재 네거티브 | 작성기 2. 네거티브는 `converted blur`로 시작. positive에 `score_7`이 남음 | R4 mirrored profile | 진입점 VM | 재요청은 통과. `score_7`은 남음 |
| R5 | 응답 유실의 IPC | 인스펙터 `접수 상태` `submission-unknown`, 재전송 0 | 상태와 메타 행이 있고 POST 1, 재호출 `already-attempted` | R5 IPC inspector | IPC 한 줄 VM. 창 미실행 | 모의 통과 |
| R5 | 영상 캐시 적중 | 텍스트·오디오 `미확인` | 빈 문자열, metadata null, cache ID 유지, seed 0 | R5 video cache hit | 진입점 VM | 모의 통과 |
| R5 | POST 전 취소 | 미전송은 `canceled-unsent`, 전송분은 `sent` | 취소 1: POST 0, conditioning `canceled-unsent`. 취소 2: POST 1, conditioning `sent`, sampling `canceled-unsent` | R5 abort | 진입점 VM | 모의 통과 |
| R6 | 행 수 999, 카테고리 4, 틀린 revision | 활성화 실패, 좋은 active 유지 | 작가 4 유지 | R6. 파일럿 임시 복사 | 임시 폴더 | 모의 통과 |
| R6 | 나쁜 매니페스트가 디스크에 있음 | 이전 자료를 읽지 않음 | 작가 0 | 같은 시험 | 임시 폴더 | 모의 통과 |
| R6 | active 없고 `-previous`만 있음 | 작가 4, 캐릭터 3 | 같음. active는 그대로 없음 | R6 previous catalog | 임시 폴더 | 모의 통과 |
| R6 | `@wlop`, `[null, 3]`, 빈 배열 | 로컬 적중, structure, empty, 목록을 닫지 않음 | fetch 0, 토스트 `검색 응답 형식 오류` | R6 search status | 진입점 VM | 모의 통과 |
| GS-32 | 설치 | 앱 종료 후 교체 | 하지 않음 | 설치 해시가 gs107 | 파일 해시 | 미실행 |
| GS-33 | 실제 이미지 | 후보와 기준 비교 | 생성하지 않음 | 없음 | 없음 | 미실행 |
| GS-34 | 라이브 폼 | 저장값 유지 | 열지 않음 | settings 크기와 mtime만 | 파일 상태 | 미실행 |
| GS-10 | 런타임 CFG | 실행 중 노드 | 실행하지 않음 | 없음 | 없음 | 미실행 |

기존 58개도 같은 실행에서 통과했다. 단일 가중치, 인용 1회, 핀 정책, 시드 0, 403·429 한 호스트는 그 시험이 그대로 본다.

## 남긴 관찰

- `"(Gate:1.1)"`과 `"(Gate:1.9)"`는 캐시 미스다. 작성기는 2회다. 큐에는 인용과 함께 `(Gate:1.9)` 조각이 한 번 더 있다. 대역 작성기는 `"(Gate:1.1)"`을 돌려준다.
- Aesthetic 재요청의 네거티브는 `converted blur`로 시작한다. positive의 `score_7`은 미러된 이전 문장이 다음 요청 원문이 된 결과로 남아 있다.
- `preserved-quote`의 고립 마침표는 인용 뒤 `.`로 붙었다.
- 06 진단 스크립트는 수정 전 단언을 유지한다. 그 종료 코드 0은 결함 재현이지 수정 통과가 아니다.

## 하지 말 것

- 설치 ASAR, 런처, llama, ComfyUI, 모델, 체크포인트, 라이브 폼, `settings.json`, `noob-wiki\active\manifest.json`을 바꾸지 않는다.
- `09d44b15` 후보, `8ad45810` 후보, A–F 증거 파일을 덮어쓰지 않는다.
- 앱을 켜거나 노드 프로세스를 죽이지 않는다.
- `dgx-remote.json`과 키를 출력하거나 커밋하지 않는다.
- 사용자가 커밋을 말하기 전에는 커밋하거나 푸시하지 않는다.
- 전체 정상이라고 쓰지 않는다. 설치와 이미지를 모의 시험 통과와 섞지 않는다.

## 검토

이 문서의 작성은 구현 세션이다. 표시 모델은 Grok 4.7이다. 세션 `01a22d77-011c-7221-ab1e-c88f66214723`.

별도 검토 보고, 실제 모델·노력 수준 미확인.

## 안티그라비티에 붙일 요청

안티그라비티는 이 대화가 없다. 작업 폴더는 `I:\GemmaStudio_Deployment\_dgx_work`로 연다. 아래 글을 그대로 준다. 설치나 이미지 생성은 이 글에 없다.

```text
GS108 R1–R6 검수 보고서를 독립적으로 다시 확인해 줘. 보고서는 I:\GemmaStudio_Deployment\_dgx_work\docs\prompt-v2\evidence\gs108-r-inspection-report.md 이다.

기준 소스는 I:\GemmaStudio_Deployment\_dgx_work\gs108-fix 이고, Git HEAD 24f5dcfa680ca6a4431770b4e8f3e1e67e93db4c 위의 커밋되지 않은 작업 트리다. asar_live는 대조 대상이 아니다.

확인할 것:
1. 설치 ASAR I:\GemmaStudio_Deployment\app\resources\app.asar 가 3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37, 1857557바이트인지.
2. 후보 세 개의 SHA-256과 크기가 보고서 표와 같은지. 파일을 덮어쓰지 마.
3. app.asar.gs108-r1-r6-candidate 를 다시 풀어 교체 8개 파일의 SHA-256이 보고서와 같은지. 엔트리 추가·삭제가 없는지.
4. gs108-fix에서 node --test tests/prompt 가 65 pass, 0 fail 인지. 기존 gs108-af-queue-graphs.json 바이트를 바꾸지 마.
5. 코드, 모의검사, 후보, 설치, 런타임, 이미지를 따로 써 줘. 설치·Electron·ComfyUI·이미지·라이브 폼은 실행하지 마. 전체 정상이라고 쓰지 마.

관찰로 남겨 둔 두 가지는 이번 확인에서 고치지 마. 인용 안 (Gate:1.9) 추가 조각, 미러 뒤 Aesthetic positive의 score_7. 사용자가 고치라고 하기 전에는 코드도 커밋도 하지 마. settings.json, 라이브 매니페스트, dgx-remote.json, 키는 열어서 보고하지 마.
```

그 확인이 끝난 뒤에만, 사용자가 따로 시키면 남은 두 관찰을 고친다. GS-32 설치, GS-33 이미지, GS-34 라이브 폼은 그 요청이 생기기 전까지 미실행으로 둔다.
