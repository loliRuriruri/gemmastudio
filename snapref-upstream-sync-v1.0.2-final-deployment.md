# GemmaStudio SnapRef Upstream Sync v1.0.2 Final Deployment & Agent Runbook

## 1. 최종 운영 배포 기준

- **작업 브랜치**: `feat/snapref-upstream-sync-v1`
- **v1.0.2 코드 커밋**: `933257723e96482b897cb2d3ecd7ad795494d1d5` (`9332577`)
- **안정 태그 계보 (기존 태그 보존)**:
  - `gemmastudio-snapref-upstream-sync-v1.0-stable` → `37962ace893408158d6ad1069e6841102318ab86` (무변경 유지)
  - `gemmastudio-snapref-upstream-sync-v1.0.1-stable` → `e67a7364f5d901c4dba3e7ac0e80799709eedcba` (무변경 유지)
  - `gemmastudio-snapref-upstream-sync-v1.0.2-stable` → 본 문서 커밋 HEAD (`feat/snapref-upstream-sync-v1` 최신 커밋)
- **운영 배포 ASAR**:
  - 배포 경로: `I:\GemmaStudio_Deployment\app\resources\app.asar`
  - 아카이브 후보: `deploy\app\app.asar.snapref-sync-v1.0.2-final`
  - 파일 크기: `3,619,650` bytes
  - SHA-256: `C22F7067B238E46890D03F6D0053A64A0878451D63BF1FE5FF83283A1B031E5C`
- **Header Release Hub & 통합 버전 표시**:
  - `asar_live/src/release-metadata.json`: `v0.2.0 · SnapRef Sync v1.0.2 · 2026-12-14`, `commitHash: 9332577`
  - `asar_live/src/main.js` / `asar_live/src/snapref-sync.js`: `SNAPREF_INTEGRATION_REVISION = 'snapref-upstream-sync-v1.0.2'`
- **운영 노드 및 가중치 보존 (무변경)**:
  - Anima SnapRef: `faabbf73` (`exact`, tree hash `5e775f7e92f5c5c694423ae95fb1fc9f3b1628d618eb31464dc8aac25761f514`)
  - MOSS SnapRef: `a2980cf5` (`exact`, tree hash `b4f0571c58ff8e20526b40a50700a9ea12dafd5f4401ed9c8211d51372fe63b9`)

## 2. 배포 직전 백업 및 긴급 롤백 절차

- **배포 직전 백업 위치**: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\pre-deploy-v1.0.2-20261214-101004\app.asar`
  - 원본 크기: `3,587,275` bytes
  - 원본 SHA-256: `1A55976C637711021AFFC7EBFA3742892C9EDBA2C3B78A20DDFB811346FDDC1B`
- **롤백 방법 (문제 발생 시)**:
  1. 실행 중인 `Gemma Studio Deployment.exe` 및 Creator ComfyUI 프로세스를 종료하고 대기열이 비어 있는지 확인합니다.
  2. 아래 명령으로 직전 안정 백업을 복원하고 해시를 대조합니다.
     ```powershell
     Copy-Item "I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\pre-deploy-v1.0.2-20261214-101004\app.asar" "I:\GemmaStudio_Deployment\app\resources\app.asar" -Force
     (Get-FileHash "I:\GemmaStudio_Deployment\app\resources\app.asar" -Algorithm SHA256).Hash
     # 기대값: 1A55976C637711021AFFC7EBFA3742892C9EDBA2C3B78A20DDFB811346FDDC1B
     ```

## 3. 향후 에이전트 검증 증거(Verification Evidence) 등록 절차

`v1.0.2`부터 Fast Track(`applyPreparedUpdate`)은 다음 **모든 조건**을 만족하는 경우에만 적용을 허용합니다.

1. 업데이트 등급이 `MINOR` (`classification.type === 'MINOR'`, `classification.fastTrackEligible === true`)이고 모델 가중치 변경(`weightChanged`)이 없어야 합니다.
2. `verification.syntax.status === 'passed'` (`execPythonCompile` 실제 실행 통과 필수 — `skipped`·`unverified`·`failed` 모두 차단).
3. `verification.nodeCompatibility.status === 'passed'` (외부 비인가 Python import 및 호환성 깨짐 없음).
4. `verification.officialTests.status === 'passed'` 및 `verification.isolatedGeneration.status === 'passed'`가 **반드시 준비된 후보의 `targetRevision`과 `treeHash`에 정확히 바인딩**되어 있어야 합니다.
5. `applyPreparedUpdate` 직전 스테이징 디렉터리 내 모든 파일의 SHA-256이 `staged-manifest.json`과 일치해야 하며, **`confirmApply: true` 없이 무인 자동 적용은 금지**됩니다.

### 표준 실행 절차 (에이전트용)

1. **후보 준비 및 `targetRevision` · `treeHash` 확보**
   - `prepareUpdate(component, { targetRevision })` 실행 (또는 UI에서 "후보 준비" 실행).
   - 반환된 `prep.prepared.targetRevision`, `prep.prepared.treeHash`, `prep.prepared.stageDir`를 확인하고 `prep.prepared.verification.syntax.status === 'passed'`인지 점검합니다.
2. **독립 검증 실행 (구문 외 공식 테스트 + 격리 실생성)**
   - 후보 `stageDir` 기준으로 공식 단위/계약 테스트를 실행하고 결과를 요약합니다.
   - 운영 환경과 분리된 격리 환경(QA 루트 / 임시 ComfyUI 노드 디렉터리)에서 고정 시드 대표 이미지 실생성을 수행합니다.
3. **대상 커밋·후보 해시 바인딩 증거 등록 (`recordVerificationEvidence`)**
   - 아래 형식으로 정확히 `targetRevision`과 `treeHash`를 명시하여 증거를 등록합니다. (`recordVerificationEvidence`만으로는 운영 노드를 절대 수정하지 않습니다.)
   ```powershell
   Set-Location "I:\GemmaStudio_Deployment\app"
   node -e "
     const path = require('path');
     const SnapRefSync = require('C:/Users/a4jud/.codex/worktrees/snapref-upstream-sync-v1/gemmastudio/asar_live/src/snapref-sync.js');
     const sync = SnapRefSync.createSnapRefSync({
       customNodesRoot: 'I:\\\\GemmaStudio_Deployment\\\\GemmaStudio_Data\\\\Creator\\\\ComfyUI\\\\custom_nodes',
       modelsRoot: 'I:\\\\GemmaStudio_Deployment\\\\GemmaStudio_Data\\\\Creator\\\\ComfyUI\\\\models',
       dataDir: 'I:\\\\GemmaStudio_Deployment\\\\GemmaStudio_Data\\\\data',
       backupRoot: 'I:\\\\GemmaStudio_Deployment\\\\GemmaStudio_Data\\\\Creator\\\\SnapRefBackups'
     });
     const st = sync.getStatus().anima.prepared;
     const res = sync.recordVerificationEvidence('anima', {
       targetRevision: st.targetRevision,
       treeHash: st.treeHash,
       officialTests: { passed: true, detail: 'pytest 12/12 passed on stageDir' },
       isolatedGeneration: { passed: true, detail: 'RTX 5090 isolated seed 20261214 OK' }
     });
     console.log(JSON.stringify({ ok: res.ok, fastTrackReady: res.prepared?.fastTrackReady, error: res.error }, null, 2));
   "
   ```
   - `targetRevision`이나 `treeHash`가 누락되거나 다른 커밋/후보의 값이면 `ok: false`로 거부되며, 스테이징 파일이 검증 후 1바이트라도 수정되면 적용 단계에서 차단됩니다.
4. **사용자 명시 승인 후 적용 (`confirmApply: true`)**
   - 에이전트가 무인 적용을 수행하지 않고, Update Center UI의 **검증 완료 패치 적용** 버튼 또는 사용자 승인 후 `snapref-sync:apply` (`confirmApply: true`)로 반영합니다.

## 4. 최종 v1.0.2 검증 증적

### 4.1 구문 · CRLF · IPC · 단위/통합 테스트
- `node --check`: `src/main.js`, `src/snapref-sync.js`, `src/snapref-workflows.js`, `src/snapref-update-center-ui.js` 전원 통과 (`exit 0`)
- CRLF 순수도: `src/main.js` (`crlf=11942`, `bare_lf=0`), `src/preload.js` (`crlf=173`, `bare_lf=0`), `src/renderer.js` (`crlf=20394`, `bare_lf=0`)
- IPC 중복 검사: `ipc_channels=128`, `dups=[]`
- 전체 테스트 (`node --test tests/prompt/*.test.cjs`): **250 / 250 통과** (`fail=0`, `cancelled=0`, `skipped=0`, v1.0.2 엄격 구문 `passed` + 커밋/해시 바인딩 + 스테이징 무결성 테스트 포함)

### 4.2 ASAR 패키징 및 무결성 검증
- `verify-asar-full.cjs` (`--replaced src/snapref-workflows.js,src/snapref-sync.js,src/snapref-update-center-ui.js,src/main.js,src/release-metadata.json`):
  - `ok: true`, `mismatches: []`
  - `packedTotal: 84`, `replacedMatched: 5`, `preservedMatched: 79`, `unpackedSidecarMatched: 58/58`, `criticalModulesPresent: 10/10`

### 4.3 실제 운영 Electron UI + GitHub + 대표 실생성 스모크 테스트
- **실시간 Electron CDP UI 검증** (`GITHUB_RATE_REMAINING=60`, `consoleErrors: []`, `pageErrors: []`, exit `0`):
  - Header Release Hub: `megaOpen: true`, `megaTabs: 4`, `v0.2.0 · SnapRef Sync v1.0.2`, 커밋 `9332577` 표시 확인
  - SnapRef Update Center: `modalOpen: true`, `checkStatus: "ok"`
  - Anima SnapRef: `installedNodeShortRevision: "faabbf73"`, `installIntegrityStatus: "exact"`, `localPatchRevision: "snapref-upstream-sync-v1.0.2"`
  - MOSS SnapRef: `installedNodeShortRevision: "a2980cf5"`, `installIntegrityStatus: "exact"`
  - 공식 워크플로우 13종(`workflowsCountIpc: 13`, `wfCount: 13`) 및 `snapref_v3_two_characters_mix` 프리셋 불러오기(기존 프롬프트 `KEEP_USER_PROMPT_TOKEN` 보존, `28` steps / `4.5` CFG / `mix` 적용) 확인
- **대표 Anima SnapRef 실생성 확인**:
  - 생성 파일: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\output\CreatorHub\Anima_20261214011112_00001_.png` (`1,269,584` bytes)
  - PNG `gemma_snapref` 메타데이터 파싱 결과:
    - `component: "anima"`, `modelVersion: "SnapRef v3"`, `adapterName: "snapref_v3.safetensors"`
    - `officialNodeRevision: "faabbf73fc62a34d56dc89b22f9af5d93e342b18"`
    - `gemmaIntegrationRevision: "snapref-upstream-sync-v1.0.2"`
    - `officialPresetUsed: true`, `workflowId: "snapref_v3_simple"`
  - 사용자 `settings.json` 설정값 동일 보존 확인

## 5. 보호 범위 준수 확인

- 기존 Anima(`faabbf73`) / MOSS(`a2980cf5`) 노드·가중치, `settings.json` 사용자 설정, Style DNA Engine, 카메라·포즈 브라우저, DGX 연결 및 활성 LLM 추적, FAST/DETAIL/LAKIS 품질 엔진, 다른 작업 브랜치 및 워크트리는 일체 변경하지 않았습니다.
