# GemmaStudio 종합 감사 (2026-12-14)

작업 트리: `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio` (브랜치 `fix/active-llm-autoconnect-20261214`, 기준 `c6e2b4b`).
운영 설치 `I:\GemmaStudio_Deployment`는 읽기 전용으로만 조회했다(해시·로그·설정 읽기, ASAR 임시 폴더 추출).

등급: **실장비** / **모의** / **정적** / **미검증**. 심각도 P0–P3는 Imagination Studio 보고서와 같다.

## 0. 기준점 대조 — 불일치 있음

| 항목 | 과거 보고 | 실제 (실장비) | 판정 |
|---|---|---|---|
| 운영 ASAR SHA-256 | `F4143EF5…CEE7E` (SnapRef v3 Complete) | **`16239C59…85C7B6`**, 3,344,636 B, 2026-12-14 00:28:50 | 불일치 |
| 운영 ASAR의 소스 | `9b011ee`/`5d6bdd1` | ASAR 추출본 `src/`·`package.json`이 **`c6e2b4b`의 `asar_live/src`와 동일**(차이는 unpacked sidecar `ocr.ps1`, `vendor/`뿐). `c6e2b4b` 커밋 시각도 00:28:50 | `c6e2b4b`(5d6bdd1 + 8 커밋) |
| 원격 | `feat/anima-snapref-v3-complete` → `5d6bdd1` | 원격은 그대로 `5d6bdd1`. `feat/half4k-single-row-cross-model-p4`는 **미push** | 운영 소스가 로컬에만 있음 |
| 기존 작업 트리 | `snapref-v3-complete\gemmastudio` = SnapRef 브랜치 | 같은 경로가 `feat/half4k-single-row-cross-model-p4` `c6e2b4b`를 체크아웃 중(미추적 `HANDOFF.md`) | 덮어쓰지 않음. 별도 작업 트리 사용 |
| 롤백 백업 | — | `_dgx_work\backup\app.asar.pre-ux-polish.F4143EF5`(SnapRef v3 Complete), `app.asar.pre-p4-single-row.783B4E5A`(직전) 존재 | 롤백 가능 |
| `app.asar.unpacked` | 58개 | 58개 파일 | 일치 |
| 실행 상태 | — | GemmaStudio·셰임 프로세스 없음, 18040 터널 없음(종료 후 잔여 프로세스 없음) | 실장비 |

## 1. 결함 목록

### GS-01 (P1, **수정·커밋**) GLM-5.3 TP1 경로 없음
### GS-02 (P1, **수정·커밋**) GS-24 선택이 셰임에 반영되지 않음
### GS-03 (P2, **수정·커밋**) 모델 전환 직후 오래된 모델 ID로 캐시 키·표시
### GS-04 (P2, **수정·커밋**) 셰임 교체 시 exit 경쟁으로 새 셰임 참조 소실
재현 조건·원인·증거는 `DGX1_ACTIVE_LLM_COMPATIBILITY_KO.md` §1–3. 회귀 위험: 자동 모드에서 상류 실패 시에만 셰임을 재기동하므로 정상 연결 중에는 동작이 같다. 수동 고정은 고정 대상만 쓴다.

### GS-05 (P2, 계획·승인 대기) 셰임 로그에 과거 프롬프트 원문이 남아 있고 회전되지 않음
- 증거(실장비): `_dgx_work\shim\_shim.log` 26 MB. 2026-10-31자 줄에 `REQ POST /v1/chat/completions body={"model":…` 원문이 있다. 현재 바이너리는 `body=<N bytes>`만 기록(최근 1,379줄 확인).
- 원인: 예전 셰임 빌드의 본문 기록 기본값(배포 폴더 `main.go`는 `!= "0"`, 저장소 소스는 `== "1"`). 로그 회전 없음.
- 계획: (승인 후) 기존 로그 보관/마스킹 방침 결정, 셰임에 크기 제한 회전 추가. **사용자 데이터 삭제 금지라 손대지 않았다.**

### GS-06 (P2, 계획) 외부 런처 셰임과 Go 셰임 후보
- `Start-GemmaStudio-DGX.ps1`이 띄운 셰임은 앱이 재기동할 수 없고, 셰임 후보(18020/18000)에 GLM이 없다.
- 배포 폴더 `_dgx_work\shim\main.go`(11-09)는 저장소 `shim/main.go`와 다르다(로그 정책). 배포 `llama-server-shim.exe`(12-11, SHA-256 `905ac7af…`)가 어느 소스에서 빌드됐는지 기록이 없다.
- 계획: 셰임 후보에 `http://192.168.0.70:8888` 추가, 재현 가능한 빌드·해시 기록 후 교체(승인 필요).

### GS-07 (P3, 계획) GS-24 후보와 Windows 터널 작업의 로컬 포트 충돌
- `dgx1` 후보(DGX1 :8020, 로컬 18000)·`dgx2` 후보(DGX2 :8888, 로컬 18020)가 `dgx1-tunnel.ps1`(18000→:8000, 18020→:8020)과 겹친다. 선택되면 앱 터널은 `ExitOnForwardFailure`로 실패하고 다른 대상에 붙는다.
- DGX2 :8888 후보의 현재 유효성은 미확인(DGX2에 :8888 LISTEN 없음, 실장비).
- 계획: 후보 정리(사용하지 않는 후보 제거 또는 고유 포트). 동작 변경이라 별도 승인.

### GS-08 (P3, 정보) 기존 테스트 실패 3건(기준과 동일)
- `gs108-entry` "Anima queue keeps one long hair, one escaped artist…", `gs108-mossyume-tagsearch-v110` "5. Renderer MOSS preset bar…"(`renderCreatorTabLoras is not defined`), `gs108-r-regression` "R3 exact quotes and RS score exclusion". 이번 변경과 무관(기준 `c6e2b4b`에서도 실패). `c6e2b4b`가 이 실패를 안고 배포됐다.

### GS-09 (P3, 정보) 테스트가 운영 데이터 경로를 읽음
- `evidence`, `gs108-entry`, `gs108-r-regression`, `pilot-data` 테스트가 `I:\GemmaStudio_Deployment\GemmaStudio_Data\prompt-v2\noob-wiki\active`를 **읽고** 임시 폴더로 복사한다. 쓰기는 `os.tmpdir()` 아래만 확인(정적). 운영 데이터가 바뀌면 테스트 결과가 바뀐다.

### GS-10 (P3, 계획) 테스트가 추적 중인 증거 파일을 덮어씀
- `gs108-entry.test.cjs:901`이 `docs/prompt-v2/evidence/gs108-r-queue-graphs.json`, `gs108-r-regression.test.cjs:779`가 `gs108-r-observations.json`을 다시 쓴다. 이번 실행에서 두 파일이 바뀌었고(6+/121−, 기준·수정 작업 트리 모두), 커밋하지 않고 되돌렸다.
- 계획: 테스트 출력은 임시 폴더로, 증거 갱신은 명시적 스크립트로 분리.

## 2. 영역별 감사

| 영역 | 확인 | 결과 | 등급 |
|---|---|---|---|
| A ASAR↔소스 | §0 | `c6e2b4b`와 일치 | 실장비 |
| A sidecar 58개 계약 | 개수 일치. 내용 대조는 기존 보고의 "57/58 저장소↔운영 OCR/vendor 차이" 이후 재실행 안 함 | 개수만 | 실장비 |
| A main/preload/renderer IPC | `dgxhost:list/select/auto`만 이번 변경에 관련. 운영 설정 변경 IPC는 QA 모드에서 거부(기존) | 정적 |
| A 운영·QA 프로필 격리 | `QA_MODE`는 `QA_CONFIG.remoteConfig`·`shimPath` 사용, GS-24 건너뜀(기존). 새 코드도 `readRemoteConfig()`만 써서 격리 유지 | 정적 |
| A 종료 후 잔여 프로세스 | 현재 셰임·앱 터널 잔여 없음 | 실장비 |
| A 터널·복구 | GS-01~04 | 모의 |
| B 한국어 → LLM → 프롬프트 → 태그 → UI → ComfyUI 그래프 | 변환 캐시 키에 `writerIdentity`·정책 버전·SnapRef 상태 포함(정적). 그래프까지의 실측 추적은 미실행 | 정적 / 미검증 |
| C SnapRef v3 Complete 보존 | 이번 변경은 SnapRef 코드에 손대지 않음. 관련 테스트(`gs108-snapref-*` 7개 파일) 기준과 동일 통과 | 모의 |
| D Style DNA 화풍 약함 | 재설계·품질 개선은 범위 밖. 새 이미지 분석은 DGX1 Qwen4 전용 서비스(`STYLE_DNA_EXTRACT_URL`)라 GLM 모드에서 `ANALYZER_UNAVAILABLE`(설계). `style-dna-*` 테스트 4개 파일 기준과 동일 통과 | 정적 / 모의 |
| E Anima·Real·Qwen Image·MOSS·Ming·H3·I2I·LoRA·품질 엔진 실생성 | GPU 생성 필요, 미실행 | 미검증 |

## 3. 공통 안전성 (Phase 5, 이 저장소)

| 항목 | 결과 | 등급 |
|---|---|---|
| 로그의 개인정보 | GS-05 | 실장비 |
| 새 네트워크 접근 | GLM LAN `:8888`(인증 없음, OpenCode와 동일 경로). 외부 클라우드 호출 없음 | 정적 |
| 동시성·오래된 응답 | 셰임 재기동은 상류 실패 확인 뒤에만. exit 경쟁 수정(GS-04) | 모의 |
| 테스트 격리 | 새 테스트는 가짜 서버만 사용, 실제 18000/18020 터널을 묻지 않음. 기존 테스트 GS-09 | 모의 / 정적 |
| 운영 설정 보존 | `dgx-remote.json`은 앱이 GS-24 자동 선택 때 다시 쓴다(기존 동작). 새 필드 `directUrl`은 GLM 선택 때만 추가 | 정적 |

## 4. 승인 대기 계획

1. **배포(승인 필요)**: 이 브랜치로 ASAR을 다시 패킹 → 기존 `verify-asar.js`·스모크 → 운영 `app.asar` 교체(직전 백업 `app.asar.pre-p4-single-row` 방식으로 현재 `16239C59…`를 먼저 보관).
   확인: GLM 모드에서 상태 문구 `DGX Spark 연결됨 · GLM-5.3-Flash · 직접 연결 192.168.0.70:8888`, `backend.log`의 `[GS-LLM] active upstream: http://192.168.0.70:8888`.
   롤백: 보관한 `16239C59…` ASAR 복원.
2. `feat/half4k-single-row-cross-model-p4`(운영 소스) 원격 보존 방침 결정(push 금지라 미실행).
3. GS-05 로그 처리, GS-06 셰임 재빌드, GS-07 후보 정리.
4. B·E 실생성 추적: GPU 생성 필요. 작업량·격리(QA 프로필 `QA_MODE`, 별도 출력 폴더) 제안 후 승인.
