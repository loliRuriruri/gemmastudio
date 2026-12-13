# DGX Control Center · Imagination Studio · GemmaStudio 최종 연동 안정화 통합 보고서 (2026-12-14)

- 판정: **CONDITIONAL GO** (격리 환경 구현·패키징·회귀·백업 완료, 운영 반영 및 실장비 모델 왕복 전환/실생성 검증은 운영 배포 승인 후 사후 검증 항목으로 분리)
- 작성 대상 프로젝트: **GemmaStudio** (`C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio`)
- 작업 브랜치: `fix/active-llm-autoconnect-20261214`
- 최종 코드 커밋: `a4282cc1451ae0e0f83572b6051656e54c9b4827` (`a4282cc`)
- 운영 기준 커밋: `c6e2b4b` (미변경 유지 확인)

---

## 1. Phase별 구현 및 검증 결과 (GemmaStudio + 연동 범위)

### Phase 1 — 파일 삭제·바탕화면 복사 경로 보안 (`asar_live/src/main.js`)
- `validatedCreatorOutputPath()`에서 호출자 `payload.roots` 신뢰를 완전히 제거(격리 재현 테스트로 취약점 확인 후 제거).
- main 프로세스 신뢰 경로(`creatorTrustedOutputRoots`, 네이티브 `creator:pick-output`으로만 저장되는 `settings.trustedCreatorOutputRoots`, `copyCreatorResult`가 등록하는 `creatorTrustedOutputResults`)만 허용; `settings:save` 시 렌더러 측 `trustedCreatorOutputRoots` 덮어쓰기 차단.
- `assertValidOutputCandidateSyntax`, 경로 세그먼트 단위 심볼릭 링크/Windows junction 검사(`hasSymlinkOrJunctionSegment`), `realpathSync.native` 및 `nlink === 1` 검증 적용, `deleteCreatorOutput`과 `copyCreatorOutputToDesktop` 실행 직전 이중 재검증.
- `gs-creator-output-guard.test.cjs` + `creator-image-metadata.test.cjs`: **8/8 PASS**.

### Phase 2/3 — Active-LLM Descriptor v1 및 셰임·런처 통합 (`main.js`, `shim/main.go`)
- `main.js`:
  - `isApprovedUpstreamUrl()`로 미승인 외부 URL 차단.
  - `isActiveLlmDescriptorFresh()`로 만료 Descriptor 맹신 및 전환 중 우회 차단.
  - `/v1/models`와 Descriptor `model_id` 불일치 시 안전 차단 및 상태 반영.
  - `gs20ActiveRevision()` 도입 및 `expandCreatorPrompt` 캐시 키(`writerRevision`) 반영 → 동일 `model_id` 가중치/리비전 변경 시 캐시 무효화.
  - `node --check main.js` OK, CRLF 유지(`lfOnly=0`).
- `shim/main.go`:
  - `isApprovedUpstreamURL()`, `isDescriptorFresh()`, `/v1/models` 일치 검증, `/health`의 `revision`/`generation`/`mismatch_detected` 노출.
  - 비멱등 `POST`는 연결 수립 후(`transientUpstreamError`) 자동 재전송·폴백 금지, 전달 전 `isPreDeliveryDialError`에 한해서만 재탐지.
  - 기동 시 `>= 10MB` 레거시 `_shim.log`를 `_shim.log.legacy-YYYYMMDD-HHMMSS.bak`으로 안전 보존 후 5MB 순환 로그 개시.
- 교차 연동(`ActiveLlmPublisher` → `resolveActiveUpstream`, Mock `FutureOrg/Nova-90B`): `CROSS_NODE_OK port=4423 rev1=db7c2aae7f2a6105 rev2=cfc25f40a5e00edb`.

---

## 2. 최종 회귀·패키지·격리 실행 검증 (GemmaStudio `a4282cc`)

| 검증 항목 | 결과 | 세부 근거 |
|---|---|---|
| 전체 프롬프트/경로/Active-LLM 회귀 | **42개 스위트, 232 PASS, 0 FAIL** | 기존 41스위트 + `gs-creator-output-guard` 포함, 테스트 수행 후 작업트리 깨끗 |
| Go 셰임 단위/계약 테스트 (`go test -v ./...`) | **5/5 PASS** (0.810s) | URL allowlist, descriptor freshness, mismatch, pre-delivery-only failover, log rotation |
| ASAR 재패키징 & 전수 무결성 (`verify-asar-full.cjs`) | **ALL MATCH (mismatches: [])** | `packedTotal: 78`, `replacedMatched: 3/3`, `preservedMatched: 75/75`, `unpackedSidecarMatched: 58/58`, `criticalModulesPresent: 10/10` |
| 12MB 레거시 `_shim.log` 보존 스모크 | **PASS** | `origBytes=12000000`, `bakExists=True` (`bakBytes=12000000`), 신규 `_shim.log=437 B` |
| 격리 Electron 후보 Mode 1 (외부 셰임 선기동 + 후보 ASAR) | **PASS** | `title=Gemma Studio`, `extDuring=True`, `extAfter=True` (비소유 PID 무종료), `healthModel=GLM-5.3-Flash`, `modelsId=GLM-5.3-Flash` |
| 격리 Electron 후보 Mode 2 (후보 ASAR가 내부 후보 셰임 직접 스폰) | **PASS** | `title=Gemma Studio`, `shimPathMatch=True` (`qa-root\shim\llama-server-shim.exe`), `modelsId=GLM-5.3-Flash`, `[GS-LLM] active upstream: http://192.168.0.70:8888 (GLM-5.3-Flash)` |

---

## 3. 후보 산출물·Bundle·운영 원본 무결성 (코드 기준점)

> 참고: 아래 Git Bundle은 보고서 커밋 직전 **최종 검증 코드 커밋** 전체 히스토리를 포함합니다.

- **GemmaStudio 후보 `app.asar`:** `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\candidates\gemmastudio\app.asar` (`3,374,137` B, SHA-256 `7EEE761F5287C2A44B7E4614089010034A9A10B237947E6B25BB9F45F4275CB5`)
- **GemmaStudio 후보 `llama-server-shim.exe`:** `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\candidates\gemmastudio\llama-server-shim.exe` (`6,827,520` B, SHA-256 `73AA2ECFD0D18069EAFF45DC2894A54FE0D8F6BE9C9C193F1D1886560E0C6A85`)
- **GemmaStudio 최종 코드 Bundle:** `C:\Users\a4jud\spark-backups\studio-glm-autoconnect-20261214\gemmastudio-final-20261214.bundle` (`2,290,341` B, SHA-256 `90B9CE4ED2D66C80942D97B8E6D877162F664BAE5E7B9106B95363D3977FF799`, `git bundle verify` PASS)
- **연동 파트너 커밋/후보 요약:**
  - Imagination Studio (`e74f81f`): Bundle `image-studio-final-20261214.bundle` (`87,738,905` B, `9D1532C09A471F09745D43FF6B2322D66DA535B8C855FB3E408E6C0532370BB2`)
  - DGX Control Center (`0487bdc`): `DGX-Control-Center-candidate.exe` (`68,884,480` B, `095B0C5E78E82A6384BD69A7722FB4F015768A33EAA67E5EC1EDEE785517CBFF`), Bundle `dgx-control-center-final-20261214.bundle` (`43,652,268` B, `8C31F18A69ED5645C51B57E901A607181AC92E6A79B7B27CBA23DDDAC63509B9`)
- **운영 파일 보존 재확인 (전수 무변경):**
  - `I:\GemmaStudio_Deployment\app\resources\app.asar`: `3,344,636` B, SHA-256 `16239C598F1C2FD83E25553752E0C6313D0C4EBA14F8BA39EC4FD0CF4985C7B6`
  - `I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked`: `58`개 파일, `571,425` B
  - `I:\GemmaStudio_Deployment\_dgx_work\shim\llama-server-shim.exe`: `9,629,696` B, SHA-256 `905AC7AF129D9DD377E877B3C7D007790726F3BBB4A55A0C0482272969DB0DDF`
  - `I:\GemmaStudio_Deployment\_dgx_work\shim\_shim.log`: `26,344,589` B
  - `C:\DGX_Control_Center_v0.1.0\DGX-Control-Center.exe`: `68,891,136` B, SHA-256 `5E132F4AD9DE4FC35468688966779D9D1A6C66B5370D329A36CB04B43A305DAE`
  - `%USERPROFILE%\config\control-center\active-llm.json`: 미존재(`False`)

---

## 4. 레거시 26MB `_shim.log` 보존 절차 및 배포·롤백 순서

### 26MB `_shim.log` 안전 보관 절차
1. 신규 `llama-server-shim.exe`는 시작 시 `_shim.log`가 `10MB` 이상이면 `_shim.log.legacy-YYYYMMDD-HHMMSS.bak`으로 자동 이동해 기존 내용을 유실 없이 보존하고 5MB 순환 신규 로그를 생성합니다.
2. 추가 안전장치로 배포 전 `I:\GemmaStudio_Deployment\_dgx_work\shim\_shim.log`를 백업 폴더에 사본 보관한 후 실행합니다.

### 운영 배포 순서 (별도 승인 후)
1. 실행 중인 GemmaStudio, `llama-server-shim.exe`, DGX Control Center 프로세스 정상 종료.
2. 기존 `app.asar`, `llama-server-shim.exe`, `_shim.log`, `DGX-Control-Center.exe` 별도 백업 및 SHA-256 확인.
3. Control Center → `DGX-Control-Center-candidate.exe` 교체 후 기동 확인 (`active-llm.json` 생성 확인).
4. GemmaStudio → `app.asar` (`7EEE761F...`) 및 `llama-server-shim.exe` (`73AA2ECF...`) 교체 (`app.asar.unpacked` 58개 및 사용자 데이터·설정 무변경 유지).
5. 외부 런처(`Start-GemmaStudio-DGX.ps1`) 및 앱 직접 실행 양쪽 모두 연결 확인.
6. Imagination Studio (DGX2) `e74f81f` 반영 및 서비스 기동.

### 롤백 순서
1. GemmaStudio / 셰임 종료 → 백업해 둔 원본 `app.asar`(`16239C59...`)과 `llama-server-shim.exe`(`905AC7AF...`) 복원.
2. 필요 시 `_shim.log.legacy-*.bak`을 `_shim.log`로 복원.
3. Control Center 및 DGX2도 각각 원본 `5E132F4A...`, `db2b5ef`로 복원.

---

## 5. 운영 배포 후 실장비 검증 계획 & 최종 판정
- **사후 실장비 검증 순서:**
  1) 두 Studio 실제 `GLM-5.3-Flash` 연결 확인 → 2) Control Center에서 `Qwen4` 전환 및 전환 중 요청 차단 확인 → 3) 두 Studio 무재시작 자동 재연결 + Style DNA Qwen4 이미지 분석 확인 → 4) `Qwen3.8` 전환 및 자동 재연결 확인 → 5) 최초 모델(`GLM-5.3-Flash`) 복귀 → 6) 대표 이미지/영상 생성 및 결과 삭제/바탕화면 복사 안전 가드 확인.
- **검증 완료 vs 미검증:** 격리 환경 전체 회귀·ASAR 78+58 전수 해시·Mode 1/Mode 2 Electron 스모크·12MB 로그 백업·Cross-project Mock은 **완료**. 운영 바이너리 교체·실제 모델 왕복 전환·GPU 실생성은 금지 범위에 따라 **미검증**.
- **최종 판정:** **CONDITIONAL GO** (운영 반영 및 배포 후 실장비 왕복 테스트 승인을 조건으로 배포 준비 완료).
