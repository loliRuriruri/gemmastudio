# GemmaStudio SnapRef Upstream Sync v1.0.1 Maintenance Audit

## 1. 기준선 및 운영 보존 확인

- **기준 브랜치**: `feat/snapref-upstream-sync-v1`
- **기준 v1.0 커밋 / 태그**: `37962ace893408158d6ad1069e6841102318ab86` / `gemmastudio-snapref-upstream-sync-v1.0-stable` (tag object `cbe2496fd1c3e099d606bad37f1a75447d6388da` — **무변경 보존**)
- **운영 ASAR 무변경 확인**: `I:\GemmaStudio_Deployment\app\resources\app.asar` (`3,587,275` bytes, SHA-256 `1A55976C637711021AFFC7EBFA3742892C9EDBA2C3B78A20DDFB811346FDDC1B`, mtime `2026-12-14T00:38:59.4548956Z`)
- **운영 노드·가중치·설정 무변경 확인**:
  - `custom_nodes\snapref` (`faabbf73`, tree hash `5e775f7e92f5c5c694423ae95fb1fc9f3b1628d618eb31464dc8aac25761f514`)
  - `custom_nodes\snapref_moss` (`a2980cf5`, tree hash `b4f0571c58ff8e20526b40a50700a9ea12dafd5f4401ed9c8211d51372fe63b9`)
  - `GemmaStudio_Data\data\settings.json` (mtime `2026-12-13T18:32:41.2997672Z`)
- **보호 범위 무변경**: Header Release Hub (`header-release-hub.js`, `release-metadata.json`, `styles.css`), 카메라/포즈 (`anima-camera-angle.js`, `pose-catalog.js`, `pose-browser.js`), Style DNA Engine, DGX 연결 및 기존 창작 기능 미수정.

## 2. 4개 유지보수 보완 내역

1. **동적 공식 리비전 관리 ([snapref-sync.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js))**
   - 정적 `KNOWN_REVISIONS` 목록 외에도 공식 GitHub에서 검증된 신규 리비전 및 파일 blob 해시 매니페스트를 `snapref-sync-state.json`의 `verifiedRevisions`에 영구 저장 (`recordVerifiedRevision`).
   - `inspectComponent` 및 `matchInstalledRevision`에서 저장된 `verifiedRevisions`를 결합 판별하여, 앱 재시작·오프라인 상태(`fetchImpl` 차단)에서도 신규 공식 버전을 `local-modified`로 오판하지 않고 `exact`로 식별. 로컬 1바이트 수정 시에는 `local-modified`로 전환.

2. **Fast Track 4단계 검증 및 등급 게이트 ([snapref-sync.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js), [snapref-update-center-ui.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-update-center-ui.js))**
   - `DOCS`, `FEATURE`, `MAJOR` 및 가중치 변경(`weightChanged`)은 별도 감사 대상으로 분리하고 Fast Track 자동 적용(`applyPreparedUpdate`)을 차단.
   - `MINOR` 등급이면서 `syntax`, `nodeCompatibility`, `officialTests`, `isolatedGeneration` 4단계 검증이 모두 `passed` 상태인 후보만 Fast Track 적용 허용 (`isFastTrackEligibleAndVerified`, `recordVerificationEvidence`).
   - SnapRef Update Center UI에서 4단계 검증 상태(`구문`, `노드 호환`, `공식 테스트`, `격리 실생성`)를 구분 표시하고 미달 시 적용 버튼을 비활성화.

3. **생성 대기열 안전 가드 · 오프라인 종료 확인 · 동시성 뮤텍스 ([snapref-sync.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js), [main.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/main.js))**
   - `probeComfyQueueHttp()` 및 `ensureQueueIdle()`에서 HTTP 오류·타임아웃·비정상 JSON/비유한 카운트 시 Fail-Closed 차단.
   - 오프라인 `skippedRestart` 패치·복구는 `comfyConfirmedStopped: true` 또는 `queueCheck.comfyRunning === false`가 확인된 경우에만 허용하고, 미확인 시 차단/롤백.
   - `activeMutation` 뮤텍스(`isMutationInProgress()`, `status.mutationInProgress`)로 패치/복구 진행 중 다른 `prepareUpdate`/`applyPreparedUpdate`/`rollbackComponent` 및 `generateCreator` 이미지 생성 요청을 차단.

4. **동적 공식 워크플로우 카탈로그 ([snapref-workflows.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-workflows.js), [snapref-sync.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js), [snapref-update-center-ui.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-update-center-ui.js), [main.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/main.js))**
   - 13종 기본 `OFFICIAL_WORKFLOWS`에 실측 고정 해시(`pinnedHash`: Hugging Face Anima 11종 OID + GitHub MOSS 2종 blob SHA)를 기록.
   - `checkForUpdates` 실행 시 Hugging Face / GitHub 워크플로우 파일 목록과 해시를 `state.workflowCatalog`에 동적 저장.
   - `mergeDynamicCatalog`가 신규 추가 또는 해시 변경 워크플로우를 자동으로 `UNVERIFIED`로 등록하고, `mapWorkflowToFormPatch` 및 UI 프리셋 로드를 차단하며 외부 JSON/스크립트 자동 실행·임의 노드 설치를 금지.
   - `verifyWorkflowCompatibility(id, { hash, status, note })` 완료 후에만 해당 해시에 한해 지원을 활성화하고, 이후 해시가 다시 변경되면 자동으로 `UNVERIFIED`로 강등.

## 3. 검증 결과 요약

### 3.1 구문 · CRLF · IPC · 회귀 테스트
- `node --check` (`src/main.js`, `src/snapref-sync.js`, `src/snapref-workflows.js`, `src/snapref-update-center-ui.js`): 통과 (exit `0`)
- CRLF 순수도 검증: `src/main.js` (`crlf=11942`, `bare_lf=0`), `src/preload.js` (`crlf=173`, `bare_lf=0`), `src/renderer.js` (`crlf=20394`, `bare_lf=0`)
- IPC 채널 중복 검사: `ipc_channels=128`, `dups=[]`
- 전체 테스트 (`node --test tests/prompt/*.test.cjs`): **249 / 249 통과** (`fail=0`, `cancelled=0`, `skipped=0`)
  - 기존 회귀 테스트 245개 전원 통과
  - 신규 v1.0.1 집중 회귀 테스트 4개([gs-snapref-upstream-sync.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs)) 전원 통과

### 3.2 후보 ASAR 패키징 및 무결성 검증
- 후보 ASAR: `deploy\app\app.asar.snapref-sync-v1.0.1-candidate`
  - 크기: `3,614,994` bytes
  - SHA-256: `A974A08506A99D14CE901F22BA8E5A30383F760F158B4E5DBECE5894503885BB`
- `verify-asar-full.cjs` (`--replaced src/snapref-workflows.js,src/snapref-sync.js,src/snapref-update-center-ui.js,src/main.js`):
  - `ok: true`, `mismatches: []`
  - `packedTotal: 84`, `replacedMatched: 4`, `preservedMatched: 80`, `unpackedSidecarMatched: 58/58`, `criticalModulesPresent: 10/10`

### 3.3 격리 Electron CDP UI 검증
- 임시 격리 환경(`electron-qa-v101`, CDP `--remote-debugging-port=9230`, 테스트 후 자동 정리)에서 후보 ASAR 기동 검증 (`ok: true`, exit `0`):
  - `consoleErrors: []`, `pageErrors: []`
  - Header Release Hub 정상(`megaOpen: true`, `megaTabs: 4`)
  - SnapRef Update Center 정상(`modalOpen: true`, `checkStatus: "ok"`, `animaInstalledShort: "faabbf73"` exact, `mossInstalledShort: "a2980cf5"` exact, `mutationInProgress: false`)
  - 워크플로우 카탈로그 IPC 및 UI 목록 일치(`workflowsCountIpc: 13`, `wfCount: 13`), 프리셋 로드 시 기존 프롬프트 보존(`KEEP_USER_PROMPT_TOKEN`) 및 설정 적용(`28` steps, `4.5` CFG, `mix`) 확인

## 4. 변경 파일 목록 (Worktree)

- [asar_live/src/snapref-workflows.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-workflows.js)
- [asar_live/src/snapref-sync.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js)
- [asar_live/src/snapref-update-center-ui.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-update-center-ui.js)
- [asar_live/src/main.js](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/main.js)
- [asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs)
- [snapref-upstream-sync-v1.0.1-audit.md](file:///C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/snapref-upstream-sync-v1.0.1-audit.md)

(비고: 운영 반영은 지시에 따라 보류하여 기존 v1.0 운영 ASAR/노드/안정 태그를 그대로 유지함.)
