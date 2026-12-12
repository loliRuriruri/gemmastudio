# GemmaStudio SnapRef v3 Complete — 운영 배포 및 최종 마감 보고서

> **상태:** **DEPLOYED & SMOKE TEST PASSED** (유지보수 단계 전환 완료)
> **작업 공간:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\gemmastudio` (`feat/anima-snapref-v3-complete`)
> **최종 구현 커밋:** `9b011eeb0b8439521fda0500f2f7c4f60b7dffee` (`9b011ee`)
> **최종 감사 문서 커밋:** `b57efd8`
> **작성일:** 2026-12-13 (실생성 스모크 테스트 실행: 2026-12-12)

---

## 1. 운영 반영 전후 ASAR 및 백업 무결성

| 구분 | 경로 | 크기 (bytes) | SHA-256 |
| :--- | :--- | ---: | :--- |
| **배포 전 운영 ASAR (기준)** | `I:\GemmaStudio_Deployment\app\resources\app.asar` (교체 전) | `3,009,266` | `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A` |
| **기존 복구본 (참조)** | `I:\GemmaStudio_Deployment\style-dna-stage-g-gemma\deploy\app.asar.anima-snapref-unified-e1663e8` | `3,009,266` | `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A` |
| **신규 운영 백업본** | `I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-snapref-v3-complete.B1DDFFF4` | `3,009,266` | `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A` |
| **후보 ASAR (배포 원본)** | `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar` | `3,092,779` | `F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E` |
| **배포 후 운영 ASAR** | `I:\GemmaStudio_Deployment\app\resources\app.asar` | `3,092,779` | `F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E` |

### 배포 검증 결과

- `verify-candidate-full.cjs` 배포 전 교차 검증 통과 (`replacedMatched: 11/11`, `unpackedSidecarMatched: 58/58`, `otherPackedPreserved: 60/60`)
- 구버전 기동 결함 후보 (`C3EE5E42239199ADEC9195C55438775FC1946726AB58C6F8C902727E69C6FE74`) 미사용 확인
- 배포 직전 실행 중인 `Gemma` / `electron` / `comfy` 프로세스 `0`건 확인 후 교체
- 운영 ASAR 대상 `verify-asar.js` 검증 통과: `15/15 ALL CHECKS PASSED`
- 운영 `app.asar.unpacked` sidecar 무결성: ASAR 헤더 unpacked 엔트리 `58`개, 운영 `I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked` 내 파일 `58/58` 일치 유지
- `snapref_v3.safetensors` 모델 파일 (`I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\models\loras\snapref_v3.safetensors`): `763,737,160` bytes, SHA-256 `BB386052EB97E8339C26711C05D297FBD5E7E555DEDF29AB2F01542B62BBC655` 변경 없음
- 과대 이미지 입력 보호 정책 확인 (`src/main.js`): `CREATOR_IMAGE_METADATA_MAX_BYTES = 64 * 1024 * 1024`, `inspectCreatorImageMeta` `128 * 1024 * 1024`, `META_IMAGE_CAP = 64 * 1024 * 1024`, 이미지당 상한 `25 * 1024 * 1024`

---

## 2. 실제 운영 GemmaStudio Smoke Test 결과

- **실행 바이너리:** `I:\GemmaStudio_Deployment\app\Gemma Studio Deployment.exe` (`DEPLOYMENT_MODE=true`, ComfyUI 포트 `8313`)
- **실행 스크립트:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\run-prod-smoke.cjs`
- **결과 요약 JSON:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-results.json`
- **종료 상태:** `PROD_SMOKE_EXIT=0`, `consoleErrorsCount: 0`, `prod-smoke-v5.err.log` 오류 `0`건, 종료 후 포트 `8213` / `8313` / `9222` 정상 해제

| 검증 항목 | 결과 | 실측 및 확인 내용 |
| :--- | :--- | :--- |
| **앱 정상 기동 및 모델 선택** | **PASS** | Base 기본값(`""`), Turbo v1.2b (`anima-turbo-v1.2b.safetensors`), `anima-aesthetic-v1.1.safetensors`, `anima-turbo-v1.2.safetensors` 선택 확인 |
| **SnapRef v3 8슬롯 UI 및 개별 강도** | **PASS** | 슬롯 카운터 `2/8장 · 생성에 사용 2장`, 개별 강도 `0.65` 슬라이더↔숫자 입력 동기화 확인 |
| **의상 블렌딩(Blend Bar)** | **PASS** | 프리셋 `[1, 0.4]` 및 슬라이더 `[0.7, 0.3]` (`1번 0.70 · 2번 0.30`) 반영 확인 |
| **Mix 참조 모드** | **PASS** | `char @ 0.7` + `style @ 0.5` 역할별 가중치 구성 확인 |
| **자연어 변환 및 최종 프롬프트 전달** | **PASS** | 한국어 입력(`"햇살 드는 카페 창가에 앉아 커피 컵을 들고 미소 짓는 모습"`)을 `"llm"` 경로로 변환해 인물 외형·머리·화풍 덮어쓰기 없이 장면 프롬프트 전달 확인 |
| **대표 이미지 실제 생성 및 저장** | **PASS** | `SnapRefSimple` (`snapref_v3.safetensors`, `"Character & Style"`, `seed: 442743729`, `832x1248`) 제출 후 생성 PNG 저장 확인 |
| **SnapRef OFF & Style DNA B안 보존** | **PASS** | SnapRef ON 시 `"SnapRef 사용 중 · Style DNA 비활성(기존 경로 유지)"`, SnapRef OFF 시 `"지원: anima:turbo_b"` 복원 및 `snapPanelOffHidden: true` 확인 |
| **MOSS & FAST/DETAIL/LAKIS 보존** | **PASS** | 품질 프리셋 `["FAST", "DETAIL 일반", "DETAIL 전용"]` 유지, MOSS 탭 `"MossYume v0.2 INT8 · 준비됨"` 정상 로딩 확인 |

### 실제 운영 UI 캡처 (`prod-smoke-screenshots`)

- `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-screenshots\prod_01_snapref_8slot_strength.png` (8슬롯 UI 및 개별 Strength 0.65 확인)
- `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-screenshots\prod_02_blend_bar.png` (의상 블렌딩 Blend Bar `1번 0.70 · 2번 0.30` 확인)
- `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-screenshots\prod_03_mix_mode.png` (Mix 모드 `char @ 0.7` + `style @ 0.5` 확인)
- `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-screenshots\prod_04_korean_convert_and_live_gen.png` (한국어 자연어 변환 결과 및 운영 라이브 생성 화면 확인)
- `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-screenshots\prod_05_moss_and_quality_preserved.png` (MOSS 및 FAST/DETAIL 품질 프리셋 보존 확인)

### 대표 생성 결과 및 제출 그래프

- **생성 PNG:** `I:\GemmaStudio_Deployment\GemmaStudio_Data\ComfyUI\output\Anima_20261212164803_00001_.png` (`1,007,662` bytes)
- **실제 제출 그래프:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\prod-smoke-graph.json`
  - 사용 노드: `SnapRefSimple` (`snapref_v3.safetensors`, `"Character & Style"`, `seed: 442743729`, 해상도 `832x1248`)
  - 자연어 변환 프롬프트 (`"llm"`): `"explicit, 1girl, sitting by a large cafe window, warm sunlight streaming through glass, holding a coffee cup with both hands, gentle smile, soft lighting on face, latte art in the cup, wooden table, cozy interior, bokeh background of cafe shelves, warm golden hour tones, shallow depth of field"`
- 참고: Smoke Test 실행 전 사용자 `localStorage` 및 `settings.json` 내 `creatorPromptTranslate: false` 상태는 `finally` 블록에서 원복되었으며, 스크립트 보완 이전 초기 시도에서 생성된 `I:\GemmaStudio_Deployment\GemmaStudio_Data\ComfyUI\output\Anima_20261212164402_00001_.png` 산출물은 사용자 출력 디렉터리 보존 원칙에 따라 임의 삭제하지 않았다.

---

## 3. 보호 대상 변경 여부

다음 운영 및 기능 보호 항목은 이번 배포에서 변경되지 않았음을 확인했다.

| 보호 대상 | 변경 여부 | 비고 |
| :--- | :--- | :--- |
| `app.asar.unpacked` (58개 sidecar) | **미변경** | 배포 후 `58/58` 유지 확인 |
| `snapref_v3.safetensors` 및 공식 노드 | **미변경** | SHA-256 `BB386052...` 동일 |
| Style DNA B안 (`SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`, v1.2.0, Retake) | **미변경** | SnapRef ON 시 차단 / OFF 시 정상 복원 확인 |
| MOSS PRE1 및 MOSS 탭 | **미변경** | `"MossYume v0.2 INT8 · 준비됨"` 정상 표시 |
| FAST / DETAIL / LAKIS 품질 엔진 | **미변경** | `["FAST", "DETAIL 일반", "DETAIL 전용"]` 보존 |
| LoRA 시스템 / I2I / 기타 생성 모델 | **미변경** | 코드 및 모델 미수정 |
| DGX Spark 1·2호기 / Control Center / Imagination Studio / Game Asset Studio | **미변경** | 비대상 유지 |
| 사용자 설정(`settings.json`) 및 기존 저장 경로 | **미변경** | Smoke Test 종료 시 원상 복구 완료 |

---

## 4. 롤백 방법

운영 앱 종료 후 아래 명령으로 배포 전 백업본을 `app.asar` 경로에 덮어쓰고 해시를 대조하면 즉시 원복할 수 있다.

```powershell
Copy-Item -LiteralPath 'I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-snapref-v3-complete.B1DDFFF4' `
          -Destination 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Force
Get-FileHash -LiteralPath 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Algorithm SHA256
```

- **기대 SHA-256:** `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A` (`3,009,266` bytes)
- 기존 복구본 `I:\GemmaStudio_Deployment\style-dna-stage-g-gemma\deploy\app.asar.anima-snapref-unified-e1663e8` 역시 동일 해시로 보존되어 있다.

---

## 5. 남은 기존 유지보수 사항 및 향후 승인 절차

이번 배포 범위 밖의 기존 유지보수 항목은 다음과 같다.

1. `gs108-r-regression.test.cjs`: 기존 배치 실행 hang 이슈 (별도 격리 실행 필요)
2. 기준 커밋(`e3bfa7a2`) 기원 VM harness 기존 실패 2건 (`gs108-entry.test.cjs:400`, `gs108-mossyume-tagsearch-v110.test.cjs:455`)
3. 저장소 외부 파일과 운영 `app.asar.unpacked` 간 기존 57/58 OCR/vendor 해시 불일치
4. `src/main.js` 기존 `theme:apply` -> `image:meta` 중복 등록 stderr 로그 (Lightbox 다크 테마 전환 시 발생, 이번 배포와 무관)
5. Style DNA + SnapRef 동시 사용 (`DEFERRED`, Style DNA B안 정책 유지)

**마감 상태:**
- SnapRef v3 Complete는 이번 운영 ASAR 교체(`F4143EF5...`) 및 운영 Smoke Test 통과(`PROD_SMOKE_EXIT=0`)를 끝으로 기능 개발을 종료하고 **유지보수 단계**로 전환한다.
- GitHub Push 및 안정 릴리스 태그 생성은 운영 사용 확인 이후 **별도 사용자 승인**을 받아 진행한다.
