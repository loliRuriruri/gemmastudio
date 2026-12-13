# GemmaStudio 독립 검수 후속 수정 및 안정화 보고서 (2026-12-14)

- **작성 기준일:** 2026-12-14
- **작업 트리:** `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio`
- **브랜치:** `fix/active-llm-autoconnect-20261214`
- **최종 판정:** **CONDITIONAL GO** (41개 스위트 230/230·Go 4/4·전체 ASAR 78/78 + 사이드카 58/58·격리 Electron 외부/내부 셰임 및 Spark 1 `GLM-5.3-Flash` 실연동 통과; 운영 ASAR/셰임 교체·실제 Qwen 왕복 전환·GPU 실생성·`_shim.log` 정리는 별도 승인 후 진행)

---

## 1. 기준점, 운영 보존 확인, 백업 및 후보 아티팩트 무결성

| 항목 | 경로 / 커밋 / SHA-256 | 비고 |
|---|---|---|
| 운영 기준 커밋 | `c6e2b4b` | 변경 없음 |
| Claude 인계 시점 HEAD (`0e22a51` + `3c52224`) | `f954f33` | 기준 |
| 본 작업 코드·테스트·도구 커밋 | `526caafec9416a0aaf530bb72ae65b91efbacc4a` (`526caaf`) | 16 files changed (`+1193 / -182`, 신규 5) |
| Git 백업 번들 | `C:\Users\a4jud\spark-backups\studio-glm-autoconnect-20261214\gemmastudio-pre-stabilization-20261214.bundle` | `2,256,924` B / SHA-256 `78E433CA2FA6E34B5B270D43ABDE1EFDE8EF9366F5C7BD2BBF4C255CFD6C49BA` (`git bundle verify` + clone 통과) |
| 운영 `app.asar` (**보존 확인**) | `I:\GemmaStudio_Deployment\app\resources\app.asar` | `3,344,636` B / `16239C598F1C2FD83E25553752E0C6313D0C4EBA14F8BA39EC4FD0CF4985C7B6` |
| 운영 사이드카 (**보존 확인**) | `I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked` | `58`개 파일 (`571,425` B) 무변경 |
| 운영 외부 셰임 (**보존 확인**) | `I:\GemmaStudio_Deployment\_dgx_work\shim\llama-server-shim.exe` | `9,629,696` B / `905AC7AF129D9DD377E877B3C7D007790726F3BBB4A55A0C0482272969DB0DDF` |
| 운영 `_shim.log` (**보존 확인**) | `I:\GemmaStudio_Deployment\_dgx_work\shim\_shim.log` | `26,342,473` B 무변경 (삭제·커밋·외부전송 금지 준수) |
| **격리 후보 ASAR** | `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\candidates\gemmastudio\app.asar` | `3,360,982` B / SHA-256 `350DDBF7BC6F8AFA6E018F1005CB70E9C9E5D382CC1A638253C039427D570303` |
| **격리 후보 셰임 EXE** (`go1.26.5 windows/amd64`, `CGO_ENABLED=0 go build -trimpath -ldflags '-s -w'`) | `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\candidates\gemmastudio\llama-server-shim.exe` | `6,822,400` B / SHA-256 `1F57575758D467B0B59A48B9EA7F6BC9306F864E7CDC4007EA81F1FFAE81533A` |
| CRLF 줄바꿈 보존 | `asar_live/src/main.js`, `asar_live/src/renderer.js` | `lfOnly = 0` (`main.js` 617,946 B / `renderer.js` 1,011,173 B) |
| GitHub Push / Tag / 운영 교체 | **미실행 (금지 준수)** | — |

---

## 2. 해결된 결함 및 변경 파일

### 수정 및 신규 파일 (총 16개 — 커밋 `526caaf`)
- 런타임·셰임·런처·검증기: [main.js](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/src/main.js), [renderer.js](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/src/renderer.js), [anima-compiler.js](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/src/anima-compiler.js), [main.go](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/shim/main.go), [Start-GemmaStudio-DGX.ps1](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/Start-GemmaStudio-DGX.ps1), [verify-asar-full.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/verify-asar-full.cjs)
- 테스트·픽스처: [main_test.go](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/shim/main_test.go), [gs-active-llm-autoconnect.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/gs-active-llm-autoconnect.test.cjs), [gs108-entry.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/gs108-entry.test.cjs), [gs108-mossyume-tagsearch-v110.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/gs108-mossyume-tagsearch-v110.test.cjs), [gs108-r-regression.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/gs108-r-regression.test.cjs), [evidence.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/evidence.test.cjs), [pilot-data.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/studio-glm-autoconnect/gemmastudio/asar_live/tests/prompt/pilot-data.test.cjs), `asar_live/tests/prompt/fixtures/noob-wiki-active/{manifest.json,danbooru_character.pilot.csv,danbooru_artist.pilot.csv}`

| 결함 ID | 내용 및 조치 | 검증 구분 |
|---|---|---|
| **GS-REV-1** | `main.js`에 `remoteGeneration` 및 `bumpRemoteGeneration()` 도입, 수동 호스트·자동 업스트림 전환 시 `gs20ModelCache` 초기화; `probeRemote()`, `gs20ActiveModel()`, `expandCreatorPrompt()`, `rememberConversion()` 세대 가드로 이전 모델 캐시/지연 응답 오염 방지. `renderer.js` 고정 호스트 버튼에도 활성 모델 표시. | **모의 검증 + 격리 Electron** |
| **GS-REV-2** | `verify-asar-full.cjs` 작성: 운영 ASAR 대비 78/78 packed 파일 전수 비교(`replaced 3/3 + preserved 75/75`), `app.asar.unpacked` 58/58 사이드카 일치, SnapRef v3·TagCanvas·품질엔진 핵심 10개 모듈 존재 확인. | **실패키지 전수 검증** |
| **GS-REV-3** | GLM LAN 직접 엔드포인트(`192.168.0.70:8888`) 오프라인 시 SSH 터널 안내 대신 실제 직접 LAN 연결 오류 메시지 출력. | **모의 검증 + 정적 검토** |
| **GS-05** | `shim/main.go`: 요청·응답 원문 로깅을 `GEMMASTUDIO_SHIM_LOG_BODIES == "1"` opt-in으로 제한, Authorization/Cookie/X-API-Key/프롬프트 본문 마스킹 강화, `_shim.log` 5MB 이상 시 `_shim.log.1`로 순환. 기존 운영 26MB 로그는 무손실 보존. | **Go 단위 테스트 + 모의 검증** |
| **GS-06 / GS-07** | 외부 셰임(`shim/main.go`)·런처(`Start-GemmaStudio-DGX.ps1`)·Electron 내부 셰임(`main.js`) 정책 통합. Windows 기존 `18000`/`18020` 터널과의 충돌을 피해 `dgx1-qwen` 터널 포트를 `18040`으로 분리하고 죽은 `dgx2:8888` 제거. Electron이 비소유 외부 셰임을 강제 종료하지 않고 `/health` 메타데이터를 읽어 재사용하며, `Start-GemmaStudio-DGX.ps1` `Stop-OwnedShim`도 `runtime-pids.json` 기록 PID만 종료. | **Go 테스트 + 격리 포트/Electron 검증** |
| **Phase 3 (범용 신규 LLM)** | Active-LLM Descriptor v1(`switching` → 503 차단), 다중 엔드포인트 동시 응답 `ambiguous` 감지, 셰임 TCP 연결 실패 시 1회 전송 전 페일오버(`modelCache` 초기화), 신규 모델·신규 포트(`FutureOrg/Nova-72B`) 동적 인식. | **모의 검증 + 격리 포트 스모크** |
| **GS-08** | 실패 3건 원인 규명 후 테스트 약화 없이 해결: 1) `anima-compiler.js` `isProseSentencePiece`가 따옴표 내부 `_`를 태그로 오인하던 **실제품 결함** 수정, 2) `gs108-entry.test.cjs` 및 `gs108-mossyume-tagsearch-v110.test.cjs` VM 하네스 누락 심볼(`isCreatorSnapRefV3Adapter`, `renderCreatorTabLoras` 등) 보강. | **전수 스위트 통과** |
| **GS-09 / GS-10** | `asar_live/tests/prompt/fixtures/noob-wiki-active/` 경량 픽스처 추가 및 `pilot-data.test.cjs`/`evidence.test.cjs`/`gs108-r-regression.test.cjs`가 운영 데이터 경로에 의존하거나 추적 `docs/prompt-v2/evidence/*.json`을 덮어쓰지 않도록 `os.tmpdir()` 기본 출력(`GS_UPDATE_EVIDENCE=1` opt-in) 적용. 테스트 후 `git status --short docs` 깨끗함 확인. | **전수 스위트 통과 + Git 상태 확인** |

---

## 3. 회귀 테스트 및 격리 후보 실행 결과 (검증 성격 구분)

| 대상 / 실행 | 환경 | 결과 | 검증 성격 |
|---|---|---|---|
| `node --check` (`main.js`, `renderer.js`, `anima-compiler.js`) | Windows | 통과 (0) | **정적 검토** |
| 프롬프트 전체 스위트 (**41개 파일** 개별 실행) | Windows | **`41 suites, 230 pass, 0 fail`** (`docs/` 무변경) | **모의 검증 (GS-08/09/10)** |
| `go test -v ./...` (`shim/main_test.go`) | Windows | **`4/4 PASS`** | **모의 검증 (GS-05/06/Phase3)** |
| `verify-asar-full.cjs` (`candidates\gemmastudio\app.asar` vs 운영) | Windows | `packedTotal: 78`, `replacedMatched: 3/3`, `preservedMatched: 75/75`, `unpackedSidecarMatched: 58/58`, `criticalModulesPresent: 10/10`, `mismatches: []` | **패키지 무결성 실검증 (GS-REV-2)** |
| 격리 후보 셰임 포트(`46494`) 스모크 | Windows | `switching` → `/health` `state:"switching"` & 채팅 HTTP `503`; 신규 모델/포트 모의(`FutureOrg/Nova-72B`) 정상; **실장비 Spark 1 `GLM-5.3-Flash` 조회 통과** | **모의 검증 + 실장비 읽기 전용 조회** |
| 격리 Electron 후보 실행 (`%TEMP%\gs-cand-electron-20261214`, `GEMMASTUDIO_STYLE_DNA_QA=1`) | Windows | **모드 1(외부 셰임)**: `ExtShimSamePid=True`, 비소유 셰임 미종료 + `GLM-5.3-Flash` 정상; **모드 2(내부 셰임)**: `InternalShimCount=1` + `GLM-5.3-Flash` 정상 후 `%TEMP%` 정리 | **실앱 격리 실행 + 실장비 Spark 1 조회** |
| Qwen 왕복 전환 (`GLM → Qwen3.8/4 → GLM`) | 실장비 | **미검증** | 실 모델 전환 금지 준수 (`go test`·`.cjs` 모의 대체) |
| 실 GPU 이미지·영상 생성 (SnapRef/FAST/DETAIL/LAKIS/MOSS) | 실장비 | **미검증** | 절대 금지 준수 |

---

## 4. Phase 3 범용 신규 LLM & Control Center 연동 설계안

- **현재 지원 범위:** 셰임(`shim/main.go`), 런처(`Start-GemmaStudio-DGX.ps1`), 앱(`main.js`) 모두 **Active-LLM Descriptor v1**(`%USERPROFILE%\config\control-center\active-llm.json` 또는 `GEMMASTUDIO_ACTIVE_LLM_DESCRIPTOR`)과 후보 엔드포인트 `/v1/models` 탐지를 통해 소스 수정 없이 신규 OpenAI 호환 모델 및 포트를 지원합니다. 다중 응답 모호성(`ambiguous`)과 `switching` 503 차단이 적용되어 있습니다.
- **Control Center 연동 설계안 (별도 승인 필요 — 미수정):** `C:\DGX_Control_Center_v0.1.0\server\control-center\llm-mode-manager.js`가 전환 시 `%USERPROFILE%\config\control-center\active-llm.json`을 원자적으로 쓰도록 추가하면 두 Studio가 즉시 zero-probe로 전환 상태와 신규 포트를 인지합니다. 루프백(`127.0.0.1:5655`) 관리 API와 `controller.token`은 절대 LAN 공개·공유하지 않습니다.

---

## 5. Phase 7 8대 영역 감사 요약, 범위 밖 발견 결함 및 GPU 시나리오

- **보존 확인:** SnapRef v3 Complete(`snapref-reference.js`), Style DNA r3(`style-dna-service.js`), MOSS PRE1(`moss-workflow.js`), Anima `FAST/DETAIL/LAKIS` 파이프라인(`anima-pipeline.js` 및 `main.js:4381-4475`), 최근 GemmaStudio UI·TagCanvasDB가 모두 보존·동작 계약 유지됨을 확인했습니다.
- **범위 밖 발견 결함 (임의 수정 금지 준수 — 보고만 수행):**
  - `asar_live/src/main.js:4855-4867` `validatedCreatorOutputPath(payload)`가 `payload.roots`로 전달된 임의의 절대 경로를 `roots` 허용 목록에 그대로 추가한 뒤 `creator:delete-output`(line 10120 `shell.trashItem`) 및 `creator:copy-to-desktop`(line 10121)에서 사용합니다. IPC 호출자(렌더러)가 `roots`를 지정할 수 있으므로 신뢰된 설정 디렉터리(`creatorOutputDirs`) 외 임의 경로가 휴지통 이동·복사 대상에 포함될 수 있는 방어 취약점입니다. 후속 보안 패치 과제로 별도 승인 후 `payload.roots` 신뢰 경계 제거를 권장합니다.
- **대표 격리 GPU 검증 시나리오 (미실행, 승인 후 실행 권장):**
  1. 격리 `USER_DATA` + 후보 `app.asar` + 후보 `llama-server-shim.exe`로 앱 기동 후 Anima Base / Turbo v1.2b에서 한국어 입력 → Spark 1 `GLM-5.3-Flash` 자동 변환 → ComfyUI 제출 그래프 및 FAST/DETAIL 모드 전환(SAM3 없을 시 FAST 무음 폴백 금지 확인) 검증.
  2. SnapRef v3(8슬롯) + Mix + Style DNA 비활성(`SNAPREF_BYPASS`) 1장 생성 및 결과 메타데이터 저장·갤러리 로드 확인.

---

## 6. 운영 배포 계획 및 롤백 계획 (승인 후 실행)

- **배포 계획:**
  1. 운영 중인 GemmaStudio 및 기존 외부 셰임 정상 종료 확인.
  2. 기존 운영 `app.asar` (`16239C59...`)와 외부 `llama-server-shim.exe` (`905AC7AF...`)를 별도 타임스탬프 백업 폴더로 복사·해시 기록. (기존 `app.asar.unpacked` 58개 파일과 `_shim.log` 정리 여부는 별도 승인에 따름.)
  3. 후보 `app.asar` (`350DDBF7...`)와 후보 `llama-server-shim.exe` (`1F575757...`) 및 `Start-GemmaStudio-DGX.ps1` 배치 후 `verify-asar-full.cjs`로 운영 경로 무결성 확인.
  4. 외부 런처 실행 방식과 앱 직접 실행 방식 각 1회 기동 및 Spark 1 활성 LLM 표시·한국어 변환 Smoke Test 수행.
- **롤백 계획:**
  1. 백업해 둔 원본 `app.asar` (`16239C59...`)와 원본 `llama-server-shim.exe` (`905AC7AF...`)로 즉시 복원 (`app.asar.unpacked` 58개 파일은 변경 없으므로 유지).
  2. Git 작업 트리에서는 `c6e2b4b` 또는 `gemmastudio-pre-stabilization-20261214.bundle` 기준으로 복구.
