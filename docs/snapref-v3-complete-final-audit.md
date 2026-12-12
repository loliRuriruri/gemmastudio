# GemmaStudio SnapRef v3 Complete — 최종 독립 검수 보고서 (Astra Final Audit)

**최종 판정: `GO`** (사용자 명시 승인 전 운영 배포·GitHub Push·태그 생성 금지)

- **검수 일시:** 2026-12-13 KST
- **작업 공간:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\gemmastudio` (`feat/anima-snapref-v3-complete`)
- **기준 및 변경 커밋 계보:**
  - Phase 0 기준 커밋: `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8`
  - P0 구현 커밋: `35dc0cfbc6b08c838061f039d1ac216e7663881e`
  - P1 구현 커밋: `db5455f77f1e2d70a4b767b740489698e255dc9f`
  - 이전 QA 문서 커밋: `6e23df13b6179d1e13c720944cd3f1edefa1d95a`
  - **[신규 감사 수정 #1]** `bf3e9c53cdc97f9f3e7c5ba3e64f592c7af6a08f`: `main.js` 중복 `creator:paste-image` IPC 핸들러 2건 제거(기동 치명 결함 수정) + 중복 IPC 회귀 가드 추가
  - **[신규 감사 수정 #2]** `f3dea3ddde5ca944f017a6b1dd67b9e567812f06`: `renderer.js` 카드 강도 입력 blur/change 시 `NotFoundError`(`replaceChildren`) 수정 + `styles.css` 카드 배지/해상도 레이아웃 잘림 수정
  - **[신규 감사 수정 #3]** `9b011eeb0b8439521fda0500f2f7c4f60b7dffee`: `renderer.js` `addAnimaSnapRefMixImages()` 및 `applySnapRefBlendWeights()`가 활성 `cs`/`char` 모드를 반영하도록 수정 (동일 캐릭터 블렌딩 바 동작 수정) + 회귀 테스트 추가
- **최종 후보 ASAR:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar`
  - 크기: **`3,092,779` bytes**
  - SHA-256: **`F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E`**
  - *(이전 보고서의 `C3EE5E42...` 후보 ASAR는 위 3건의 실UI 감사 결함 수정 및 재검증으로 대체됨)*

---

## 1. 독립 감사에서 추가 발견·수정한 결함

실제 격리 Electron 창 실행과 PNG 디코딩 픽셀/입력 대조 과정에서 보고서상 미발견 상태였던 **코드 결함 3건**과 **기존 GPU 증거 보완 2건**을 직접 확인·수정했다.

| 구분 | 발견 내용 | 원인 및 영향 | 조치 및 재검증 |
|---|---|---|---|
| **코드 결함 #1 (치명·차단)** | 이전 후보 ASAR(`C3EE5E42...`) 기동 시 `TARGETS` 비어 있음(창 미생성) | `db5455f7`에서 `main.js`에 `savePastedCreatorImageBuffer` 및 `ipcMain.handle('creator:paste-image')`가 3회 중복 삽입됨 (`9399`, `9433`, `9617`). `app.whenReady()`(`10403`) 이전 2번째 등록에서 동기 예외 발생. | `bf3e9c5`에서 1건만 남기고 중복 2건 제거. `gs108-snapref-v3-p1-ux.test.cjs`에 전 채널 중복 검사 추가. 이후 Electron 정상 기동 및 창 오픈 확인. |
| **코드 결함 #2 (실UI 콘솔·시각)** | 강도 숫자·슬라이더 변경/포커스 이탈 시 `Uncaught NotFoundError` (`renderer.js:6494`) + 참조 카드 버튼/해상도 겹침 | `strengthRange`/`strengthInput` `change` 핸들러가 동기적으로 `list.replaceChildren()` 호출(`NotFoundError`). `styles.css` `minmax(175px)` 폭 부족으로 `삭제`·`832×832`가 인접 카드로 넘침. | `f3dea3d`에서 `change` 시 카드 DOM 재파괴 제거 및 `minmax(215px, 1fr)`·ellipsis·`overflow: hidden` 적용. 이후 콘솔 오류 0건 및 시각 정렬 확인(`03`~`05`). |
| **코드 결함 #3 (P1 블렌딩 바)** | `cs`/`char` 모드에서 이미지 2장 추가 후 블렌딩 프리셋(`1.0/0.4`)·슬라이더가 `[1, 1]`로 무반응 | `addAnimaSnapRefMixImages`가 `mix` 외 모드에서도 2번 슬롯에 `role: 'style'` 저장, `applySnapRefBlendWeights`가 정규화 전 raw `slot.role !== 'style'`만 필터링하여 `false` 반환. | `9b011ee`에서 비-Mix 모드 기본 역할을 현재 모드로 저장하고, `applySnapRefBlendWeights`도 유효 모드/역할 기준으로 계산하도록 수정 + 단위 테스트 추가. 실제 UI `[1, 0.4]`/`[0.7, 0.3]` 반영 확인(`05`). |
| **기존 증거 결함 #4** | Turbo v1.2b CFG 1 Fidelity `1.0 vs 0.5` 바이트 6B 차이가 픽셀 차이로 해석됨 | `PIL/numpy` 디코딩 RGB 대조 결과 PNG 파일 해시는 다르지만 **디코딩 RGB 픽셀은 100% 동일(`MAE=0.000`, `maxDiff=0`)** 확인(PNG 청크/메타 6B 차이). Turbo CFG 1에서는 Fidelity 무효라는 특성과 일치. | 매트릭스(`SR10–12`)에 실제 픽셀 동일(`rgbSame=True, MAE=0.000`) 및 Base CFG 4.5(`MAE=40.269`) 대조를 명확히 분리 기록. |
| **기존 증거 결함 #5** | 초기 15건 중 `HF08-A/B`, `SR02`, `SR05`, `SR06`에서 `files.sort()`로 기하 도형(`5f763f...`)이 캐릭터 슬롯 1에 배정됨 | `run-live-gpu-qa.cjs`가 파일명 알파벳순으로 `rCharA`를 선택함. (`SR03-SR09` 다중 화풍, `SR16` Style DNA OFF/ON은 정상 입력 사용). | 실제 인물/화풍 12건(`QA_AUDIT`)을 Base v1.0으로 보충 실생성하여 `SR04`, `SR05`, `SR06`, `SR10`, `SR12`, `HF08`을 실제 캐릭터·화풍으로 재검증. |

*(참고: Lightbox 테마 전환 시 `stderr`에 `theme:apply` → `image:meta` 중복 등록 로그가 2회 관측되었으나, `git diff e3bfa7a2` 대조 결과 `e3bfa7a2` 기준선(`main.js:9607`, `10075`)부터 존재하던 비-SnapRef 기존 코드이며 UI/생성 동작에 영향 없음을 확인했다.)*

---

## 2. 실제 격리 Electron UI 검증 (최종 후보 ASAR `F4143EF5...`)

운영 `GemmaStudio_Deployment\app` 및 `GemmaStudio_Data`를 전혀 건드리지 않고 `qa-candidate\electron-stage\app\` + `GEMMASTUDIO_STYLE_DNA_QA=1`(`electron-qa-data\`) + 격리 ComfyUI(:8313) + `playwright-core` CDP(:9222)로 실제 창을 구동·검증했다.

- **실행 결과:** `AUDIT_EXIT=0`, 렌더러 콘솔 오류 **`0`건** (`consoleErrors: []`)
- **구조화 증거:** [`qa-candidate/electron-ui-audit-results.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/electron-ui-audit-results.json)
- **실제 UI 스크린샷 (10종):** `qa-candidate/ui-screenshots/01_anima_models_sizes.png` ~ `10_snapref_off_square.png`
- **실제 UI 제출 그래프 (4종):** `qa-candidate/ui-graphs/ui_e2e_seed0.json`, `ui_compare_job1.json`, `ui_compare_job2.json`, `ui_e2e_snapref_off_square.json`

| 검증 항목 (Section 3) | 실제 UI 검증 내용 및 실측 | 증거 |
|---|---|---|
| Anima Base / Turbo & 3비율 해상도 | Base 기본(`""`, 40/4.5), Turbo v1.2 / v1.2b 선택; Portrait `832×1248`, Landscape `1248×832`, Square `1024×1024` 선택 및 실제 제출 그래프 해상도 일치 확인 | [`01_anima_models_sizes.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/01_anima_models_sizes.png), `ui_e2e_seed0.json`, `ui_e2e_snapref_off_square.json` |
| SnapRef v3 ON/OFF & 4모드 | ON/OFF 토글, `cs` / `char` / `style` / `mix` 4개 모드 안내 문구·역할 셀렉터·패널 표시 전환 확인 | [`02_snapref_modes.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/02_snapref_modes.png) |
| 8슬롯·9번째 차단·재정렬·교체·삭제·DnD·Ctrl+V | 실제 CDP 파일 드래그 앤 드롭(1장), Windows 클립보드 `Ctrl+V` 및 `붙여넣기` 버튼(`electron-qa-data/Creator/ComfyUI/input/GemmaStudio/pasted/` 저장), 8/8장 채움 + 9번째 토스트(`SnapRef 참조는 최대 8장까지 추가할 수 있습니다.`), 이동(`◀`/`▶`), 교체·삭제 확인 | [`03_8slot_dnd_paste.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/03_8slot_dnd_paste.png) |
| 역할·강도(슬라이더+숫자)·0 제외·Fidelity·두 캐릭터·3번째 차단·1장+텍스트·HF08 경고 | `mix` 3번째 `char` 추가 후 Two characters ON 시 차단 경고; `0.6` 슬라이더↔숫자 동기화; `0` 입력 시 `(비활성)` 배지; Fidelity `0.55`↔`1` 동기화; `1girl, solo` + Two characters ON 시 `#creatorAnimaSnapRefWarning` 표시 및 OFF 시 소멸 | [`04_roles_strength_fidelity_hf08warn.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/04_roles_strength_fidelity_hf08warn.png) |
| 블렌딩 슬라이더·세트 저장/복원/삭제·고급 접기·초기화·경계값 | `1.0 / 0.4` 프리셋(`blendPresetVals: [1, 0.4]`) & `0.7` 슬라이더(`[0.7, 0.3]`) 실반영; 세트 `AuditSet1` 저장→전체 비우기→복원(`cs`, `0.7/0.3`)→삭제; 고급 설정 펼침; Legacy v2s 왕복; 빈 참조/모두 0 제출 차단 토스트; 손상 파일 읽기 거부 | [`05_blend_sets_advanced.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/05_blend_sets_advanced.png) |
| **UI→IPC→Graph→ComfyUI→갤러리 E2E (Seed 0)** & 시드 복원 | Turbo v1.2b, `832×1248`, `cs`, `Seed 0` UI 생성 완료 → `ui_e2e_seed0.json` (`SnapRefSimple`, `seed: 0`)·`사용 시드: 0` 표시 → 시드 `999` 변경 후 `이 시드 고정` 클릭 시 **`0` 복원** | [`06_e2e_result_gallery.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/06_e2e_result_gallery.png), [`ui_e2e_seed0.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-graphs/ui_e2e_seed0.json) |
| 결과 라이트박스 확대 & 갤러리 재참조 | 미리보기 클릭으로 라이트박스 오픈 + 휠 줌(`124%`) 확인; 통합 Gallery 탭 우클릭 컨텍스트 메뉴 4종(`snapref-char`, `snapref-style`, `snapref-add`, `snapref-seed`) 표시 및 `snapref-style` 클릭 시 Anima `style` 1번 자동 입력 확인 | [`07_lightbox_zoom.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/07_lightbox_zoom.png), [`08_gallery_reref.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/08_gallery_reref.png) |
| **Compare 2건 제출 & 원본 폼 유지** | `cs` `1.0/0.8`, 시드 `442743729` 스냅샷 상태에서 HF08 비교 실행 → ComfyUI 2건(`strength_2: 1` vs `0.4`, 동일 시드 `442743729`·동일 프롬프트) 완료 후 **전/후 사용자 폼 스냅샷 100% 일치** | [`09_compare_preserved.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/09_compare_preserved.png), [`ui_compare_job1.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-graphs/ui_compare_job1.json), [`ui_compare_job2.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-graphs/ui_compare_job2.json) |
| SnapRef OFF 기존 생성 (1024×1024) | 체크 해제 + Square `1024×1024` 생성 완료, 그래프 내 `SnapRef` 노드 없음(`hasSnap: false`) 및 `1024×1024` 전달 확인 | [`10_snapref_off_square.png`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-screenshots/10_snapref_off_square.png), [`ui_e2e_snapref_off_square.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/ui-graphs/ui_e2e_snapref_off_square.json) |

---

## 3. GPU 시각 평가 및 디코딩 픽셀 대조 (Section 4)

기존 15건의 시각 점검에 더해, 최종 후보 ASAR(`F4143EF5...`)에서 실제 인물 A(파란 단발·노란 베레모·노란 코트 `dea98d83...`), 인물 B(빨간 포니테일·안경·초록 재킷 `e295a11c...`), 소프트 화풍(`style_soft_painterly.png`)으로 Base v1.0(28스텝, CFG 4.5) **보충 12건(`QA_AUDIT`)**을 격리 ComfyUI(:8299)에서 실생성했다. 12/12 모두 `stderr`에 `[SnapRef]`/`[SnapRef Mix]` 런타임 로그가 기록되었다.

### 3.1 보충 12건 시각 평가 및 디코딩 RGB 픽셀 대조

- **SR04 (`AUDIT-01` vs `AUDIT-02`, 동일인 1장 vs 정면+전신 2장):** 1장(`1.0`) 대비 동일인 전신 참조 추가(`[1.0, 0.8]`) 시 파란 단발·노란 베레모·더플코트·커피 컵 정체성을 유지한 채 구도·배경 대비·톤이 변화함 (`MAE=44.166`, `px>5%=77.50%`).
- **SR12 Base Fidelity (`AUDIT-01` `F=1.0` vs `AUDIT-03` `F=0.5`, CFG 4.5):** Base 모델에서는 Fidelity `1.0 -> 0.5` 시 벨트·소매 주름·배경 가구·신발 등 프롬프트 변형 여지가 분명히 증가함 (`MAE=40.269`, `px>5%=82.18%`).
- **SR12 Turbo v1.2b CFG 1 Fidelity (기존 `SR08-turbo12b` vs `SR12-turbo12b-cfg1-fid0.5`):** 파일 크기 6B 차이(`fileSame=False`)와 달리 **디코딩 RGB 픽셀은 완전 동일 (`rgbSame=True`, `MAE=0.000`, `maxDiff=0`)** — Turbo CFG 1.0 경로에서의 Fidelity 효과 제한 특성이 실측 확인됨.
- **SR05 / SR10 Duo 독립 강도 (`AUDIT-04` `1.0/1.0` vs `AUDIT-05` `1.0/0.4` vs `AUDIT-06` `0.4/1.0`):**
  - `1.0/1.0`: 좌측 빨간 포니테일·초록 재킷(인물 B), 우측 파란 단발·노란 코트(인물 A) 2인 정상 분리 생성(약간의 안경 교차 전이).
  - `0.4/1.0`(인물 A 약화): 인물 A 특징이 약해지고 양쪽 모두 빨간 머리/초록 재킷 쪽으로 쏠림 (`MAE=41.540`, `px>5%=81.61%`).
  - `1.0/0.4`(인물 B 약화): 2인 정체성 분포 변화 (`MAE=21.088`, `px>5%=74.40%`).
- **SR06 이미지 1장+텍스트 상대 (`AUDIT-07`):** 인물 A(`char` 1.0) + `hatsune miku, aqua hair, twintails` 입력 시 좌측에 하츠네 미쿠, 우측에 노란 코트 인물 A가 정확히 한 테이블에 생성됨.
- **SR10 Style 강도 단독 변화 (`AUDIT-08` `0.0` vs `AUDIT-09` `0.5` vs `AUDIT-10` `1.0`):** `0.0`(스타일 제외, 단일 `[SnapRef Mix] char 1` 로그) 대비 `0.5`(포즈·부드러운 하이라이트·수채 색감 유입, `MAE=32.152`), `1.0`(배경 창·빛·터치 추가 변화, `MAE=39.239`, `0.5 vs 1.0 MAE=20.477`) 확인.
- **HF08 실제 2인물 의상 혼합 (`AUDIT-11` `1.0/1.0` vs `AUDIT-12` `1.0/0.4`, Two characters OFF, 시드 `442743729`):** `1.0/1.0`에서는 빨간 머리+안경+초록 재킷(단 두 인물의 후드·토글 혼합), `1.0/0.4`에서는 1번 인물(파란 머리+노란 베레모+노란 더플코트) 주도 + 2번 안경 특징만 혼합 (`MAE=29.250`, `px>5%=73.99%`).

| 비교 쌍 | 파일 동일 | RGB 동일 | MAE | Max Diff | px>0% | px>5% |
|---|---|---|---|---|---|---|
| `AUDIT-01` vs `AUDIT-02` (SR04 1장 vs 동일인 2장) | False | False | `44.166` | `255` | `83.93%` | `77.50%` |
| `AUDIT-01` vs `AUDIT-03` (SR12 Base Fidelity `1.0 vs 0.5`) | False | False | `40.269` | `255` | `87.44%` | `82.18%` |
| `AUDIT-04` vs `AUDIT-05` (SR10 Duo `1.0/1.0 vs 1.0/0.4`) | False | False | `21.088` | `255` | `96.75%` | `74.40%` |
| `AUDIT-04` vs `AUDIT-06` (SR10 Duo `1.0/1.0 vs 0.4/1.0`) | False | False | `41.540` | `255` | `95.28%` | `81.61%` |
| `AUDIT-05` vs `AUDIT-06` (SR10 Duo `1.0/0.4 vs 0.4/1.0`) | False | False | `45.047` | `255` | `91.78%` | `83.99%` |
| `AUDIT-08` vs `AUDIT-09` (SR10 Style `0.0 vs 0.5`) | False | False | `32.152` | `255` | `95.25%` | `88.93%` |
| `AUDIT-08` vs `AUDIT-10` (SR10 Style `0.0 vs 1.0`) | False | False | `39.239` | `255` | `96.59%` | `94.03%` |
| `AUDIT-09` vs `AUDIT-10` (SR10 Style `0.5 vs 1.0`) | False | False | `20.477` | `255` | `94.72%` | `83.98%` |
| `AUDIT-11` vs `AUDIT-12` (HF08 실인물 `1.0/1.0 vs 1.0/0.4`) | False | False | `29.250` | `255` | `84.15%` | `73.99%` |
| `SR08-turbo12b` vs `SR12-turbo12b-cfg1-fid0.5` (Turbo CFG 1) | False (6B) | **True** | **`0.000`** | **`0`** | **`0.00%`** | **`0.00%`** |
| `SR16-SR20` SnapRef OFF: Style DNA OFF vs ON | False | False | `72.301` | `255` | `99.70%` | `98.21%` |

*(상세 JSON: [`qa-candidate/audit-gpu-supplement-results.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/audit-gpu-supplement-results.json), [`qa-candidate/audit-gpu-pixel-diffs.json`](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/qa-candidate/audit-gpu-pixel-diffs.json))*

---

## 4. 회귀 테스트, 경계 조건 및 제외 사유 (Section 5)

- **집중 테스트 (13파일, 최종 커밋 `9b011ee` 기준):** **77 / 77 PASS, 0 FAIL** (`p1-focused-13-post-blend-fix.log`)
- **광범위 회귀 테스트 (34/35파일, `gs108-r-regression.test.cjs` 제외, 최종 커밋 `9b011ee` 기준):** **185건 중 183 PASS / 2 FAIL** (`p1-broad-regression-final.log`).
  - 실패 2건은 `git archive e3bfa7a2` 격리 추출 환경에서도 100% 동일하게 재현됨(`baseline-e3bfa7a2-2failures.log`) → **신규 회귀 0건**:
    1. `gs108-entry.test.cjs:400`: `mockMain` 픽스처가 `e3bfa7a2` 이후 추가된 `isCreatorSnapRefV3Adapter`를 slice하지 않아 `clipText(mock)`가 빈 문자열. *(주의: `gs108-entry.test.cjs` `after()` 훅이 `docs/prompt-v2/evidence/gs108-r-queue-graphs.json`을 덮어쓰므로 `git checkout --` 복구 확인)*
    2. `gs108-mossyume-tagsearch-v110.test.cjs:455`: `ReferenceError: renderCreatorTabLoras is not defined at syncMossModeCheckpoint` (`e3bfa7a2` 기존 VM 픽스처 누락).
- **`gs108-r-regression.test.cjs` 제외 사유 및 대체 증거:**
  - 제외 사유: 메인 저장소 `HANDOFF.md:259-316`에 기록된 기존 일괄 실행 멈춤(hang) 결함(R1~R6 통합 대기 시나리오).
  - 대체 증거:
    - R1(취소/재준비/생명주기): `gs108-entry.test.cjs` (`request lifetime keeps a valid mirror and drops cancel, edit, and tab changes`, `video audio, stage counts, seed 0, and cancel-before-queue stay on the graph`)
    - R2(다중 인물/포스터 참조/방향 슬롯): `subjects.test.cjs`, `rs-layout.test.cjs`, `gs108-entry.test.cjs:452`
    - R3/R4(인용·스코어 제외·가중치·프로필): `gs108-entry.test.cjs:400/841`, `contracts.test.cjs`, `submission.test.cjs`
    - R5/R6(제출 미확인·매니페스트 복구·검색 상태): `gs108-entry.test.cjs:588/670`, `search.test.cjs`, `pilot-data.test.cjs`
    - SnapRef v3 신규 통합·UX: `gs108-snapref-v3-p0-integration.test.cjs`, `gs108-snapref-v3-p1-ux.test.cjs`, 실제 Electron E2E 감사(`AUDIT_EXIT=0`).
- **경계 조건 요약:** Portrait/Square/Landscape 실그래프 확인, 빈 참조·전부 0 차단, 누락·해시 불일치·손상 파일 거부, 3번째 활성 캐릭터 차단, 9번째 슬롯 차단, 기존 v2s/Advanced Sockets 회귀 가드(`gs108-snapref-submitted-trace.test.cjs`), SnapRef OFF 정상 생성(`1024×1024`, `hasSnap: false`) 모두 통과.

---

## 5. 보호 범위, 패키지 무결성 및 격리 롤백 검증 (Sections 6–7)

- **Style DNA B안 유지:** `SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`, Style DNA v1.2.0, Retake, 기존 저장 스키마, DGX 분석 서버 유지. SnapRef 활성 상태의 Style DNA 병용 비교는 **DEFERRED**.
- **절대 변경 금지 대상 보호:** MOSS PRE1, I2I, FAST/DETAIL/LAKIS, LoRA, DGX 1·2호기, Control Center, Imagination Studio, Game Asset Studio, 운영 ComfyUI/CUDA/모델/노드, 기존 저장 시스템 일체 미수정.
- **패키지 및 Sidecar 58/58 대조 (`verify-candidate-full.cjs` & `verify-asar.js`):**
  - 최종 후보 ASAR (`F4143EF5...`, `3,092,779` B): 작업 트리 `src/*` 11/11 SHA-256 일치, 미변경 60/60 보존, `app.asar.unpacked` sidecar **58/58** 운영본과 1:1 일치, `verify-asar.js` **15/15 PASS**.
  - 저장소 외부 불일치 sidecar 57개 미복사·미수정.
- **운영 보호 실측:**
  - 운영 ASAR (`I:\GemmaStudio_Deployment\app\resources\app.asar`): **`3,009,266` bytes**, SHA-256 **`B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`** (불변)
  - 운영 `snapref_v3.safetensors`: **`763,737,160` bytes**, SHA-256 **`BB386052EB97E8339C26711C05D297FBD5E7E555DEDF29AB2F01542B62BBC655`** (불변)
  - QA 종료 후 활성 포트 `8299`, `8313`, `9222` 리스너 **`0`개**.
- **격리 롤백 검증 (`qa-candidate\rollback-test\resources\`):**
  - 후보 ASAR + 58 sidecar 배치 후 백업본(`I:\GemmaStudio_Deployment\style-dna-stage-g-gemma\deploy\app.asar.anima-snapref-unified-e1663e8`)으로 덮어쓰기 시 크기 `3,009,266` B, SHA-256 `B1DDFFF4...`, 유효 ASAR 헤더(packed 68개) 및 sidecar 58/58 정확 일치 확인.

### 사용자 승인 후 수동 운영 반영 및 롤백 절차 (미실행)

```powershell
# [승인 후 반영] 운영 ASAR 백업 후 최종 후보 ASAR 교체 (unpacked는 운영 58개 유지)
Copy-Item 'I:\GemmaStudio_Deployment\app\resources\app.asar' 'I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-snapref-v3-complete.B1DDFFF4'
Copy-Item 'C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar' 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Force

# [문제 시 롤백] 백업본 복원 및 해시 확인 (B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A)
Copy-Item 'I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-snapref-v3-complete.B1DDFFF4' 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Force
Get-FileHash 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Algorithm SHA256
```

---

## 6. 최종 판정 요약

- **판정:** **`GO`**
- **근거:** 최종 후보 ASAR(`F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E`) 기준 집중 77/77, 회귀 183/185(신규 회귀 0), sidecar 58/58, 격리 롤백 통과, 실제 Electron 창 UI·IPC·ComfyUI E2E(`AUDIT_EXIT=0`, 콘솔 오류 0), 보충 12건 Base GPU 실생성 및 픽셀 대조 완료. 상세 검증표는 [snapref-v3-complete-test-matrix.md](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/gemmastudio/docs/snapref-v3-complete-test-matrix.md) 참조.
