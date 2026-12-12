# GemmaStudio SnapRef v3 · 승인된 범위와 검증표

기준 커밋 `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8` · Phase 0 승인 2026-12-13 KST · 최종 독립 검수 마감 2026-12-13 KST
감사 수정 커밋: `bf3e9c5`, `f3dea3d`, `9b011ee` (`feat/anima-snapref-v3-complete`)
최종 후보 ASAR: `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar` (`3,092,779` B, SHA-256 `F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E`)

이 문서는 기존 작업 지시서에서 아래 네 항목을 대체한다. [Phase 0 감사 보고서](file:///C:/TEST/snapref-v3-complete-audit.md)의 기준점과 [최종 독립 검수 보고서](file:///C:/Users/a4jud/.codex/worktrees/snapref-v3-complete/gemmastudio/docs/snapref-v3-complete-final-audit.md)의 최종 증거를 따른다.

| 기존 조항 | 승인된 변경 |
|---|---|
| §7.4 Compare | SnapRef 활성 상태에서의 Style DNA OFF/ON 비교는 **DEFERRED**. 참조 설정 단독 비교와 최종 프롬프트까지 달라질 수 있는 실사용 비교를 지원한다. |
| §9 Style DNA | SnapRef 활성 상태는 기존 `SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`을 적용한다. v1.2.0, Retake, 기존 저장 스키마, DGX 분석 연결, 기존 테스트를 보존한다. |
| SR16 | SnapRef 활성 시 기존 Style DNA 차단과 최종 프롬프트 보호, 비활성 시 기존 Anima Style DNA 적용·Retake 동작을 회귀 검증한다. |
| 최종 Gate | 기존 Style DNA 동작 보호와 SR16 통과가 필수다. SnapRef와 Style DNA 병용은 Gate에서 제외한다. |

## 검증 매트릭스 (최종 판정: `GO`)

판정 기준: `PASS`(후보 코드+단위/통합+필요 실생성/실제 Electron UI 검증 완료), `PARTIAL`, `FAIL`, `NOT RUN`, `DEFERRED`(정책상 연기).

| ID | 합격 조건 | 상태 | 검증 근거 및 실측 요약 |
|---|---|---|---|
| SR01–03 | C&S, Character, Style 각 대표 생성 성공 | **PASS** | RTX 5090 ComfyUI 실생성 완료: `AUDIT-01` (C&S, `65650027...`), `SR02-base-char` (Char, `DC6BB428...`), `SR03-SR09-base-multi-style` (Style, `529F6D1C...`), `AUDIT-09/10` (Mix Style). 모두 `SnapRefSimple` 및 `[SnapRef]` stderr 로그 확인. |
| SR04 | 같은 인물 한 장과 얼굴·전신 다중 참조 비교 | **PASS** | 동일 모드·시드(`6121212`)·프롬프트 통제 대조 완료: `AUDIT-01-SR04-1ref-charA` (`65650027...`) vs `AUDIT-02-SR04-2ref-samechar` (`C09A4A3E...`, `[1.0, 0.8]`), 디코딩 RGB 픽셀 `MAE=44.166`, `px>5%=77.50%`. |
| SR05–06 | 두 인물 이미지 조합과 이미지 1장+텍스트 상대 검증 | **PASS** | 실제 인물 A·B 조합 `AUDIT-04-SR05-duo-1.0-1.0` (`773C5ADC...`, `two_characters=True`) & 1장+텍스트 `AUDIT-07-SR06-1img-text-miku` (`44005BF8...`, 미쿠+인물 A 2인 생성 확인) + `P0-C` VM 검증 완료. |
| SR07–09 | 캐릭터+화풍, 두 인물+화풍, 화풍 여러 장의 제출 및 생성 | **PASS** | `SR07-base-mix` (`15FD1CF9...`), `SR08-turbo12-mix-3slot-duo` (`FBCA551F...`, Turbo v1.2 3슬롯 duo), `SR08-turbo12b-mix-zero-excluded` (`F231B6F8...`, Turbo v1.2b 3슬롯+0제외), `SR03-SR09-base-multi-style` (`529F6D1C...`, 1.0/0.35 다중 화풍) 실생성 통과. |
| SR10–12 | 고정 시드에서 이미지별 0/0.4/0.5/1, 0 제외와 Fidelity 적용을 확인. Base와 Turbo CFG 1을 구별 | **PASS** | Base Duo 독립 강도 (`AUDIT-04/05/06`: `1.0/1.0` vs `1.0/0.4` `MAE=21.088`, vs `0.4/1.0` `MAE=41.540`), Mix 화풍 단독 강도 (`AUDIT-08/09/10`: `0.0` vs `0.5` `MAE=32.152`, vs `1.0` `MAE=39.239`), Base Fidelity `1.0 vs 0.5` (`AUDIT-01` vs `AUDIT-03`: `MAE=40.269`). Turbo v1.2b CFG 1 (`SR08` vs `SR12-cfg1`)은 디코딩 RGB `rgbSame=True`(`MAE=0.000`, 파일 6B 메타 차이)로 CFG 1 특성 확인. |
| SR13–14 | UI·IPC·그래프에서 8장, 9번째, 세 번째 활성 캐릭터, 0·빈 칸·재정렬·삭제·교체·누락 검증 | **PASS** | `gs108-snapref-reference.test.cjs` + `P0` 단위 검증 및 **실제 Electron UI 감사**(`03_8slot_dnd_paste.png`, `04_...`, `electron-ui-audit-results.json`)에서 8/8장, 9번째 차단 토스트, 3번째 캐릭터 경고, 0 비활성 배지, 재정렬·삭제·교체·누락 확인. |
| SR15 | 역할별 자연어·태그 처리와 최종 제출 양성 프롬프트 검증 | **PASS** | `gs108-snapref-v3-p0-integration.test.cjs` (`P0-C`)에서 `expandCreatorPrompt` + `snapRefV3Instruction` + `snapRefV3WriterPrompt` + `AnimaCompiler`가 추정 외형·화풍·`@fake_artist` 제거, 명시 의상 유지, 상대 외형 검증 주입, 양수 강도 캐시 유지 및 0 경계 무효화 통과. |
| SR16 | 활성 시 v1.2.0 Style DNA 차단 및 동결 요청 거부, 비활성 시 기존 프롬프트·Retake 검증. 병용 비교는 DEFERRED | **PASS** (병용 **DEFERRED**) | `style-dna-compiler.test.cjs`, `style-dna-stage-g.test.cjs`, `P0-D`에서 `SNAPREF_BYPASS`·`SNAPSHOT_INELIGIBLE` 확인; Live GPU `SR16-SR20` SnapRef OFF 시 Style DNA OFF vs ON 정상 분기 및 픽셀 차이(`MAE=72.301`) 확인. SnapRef+Style DNA 동시 병용 비교는 B안 기준 **DEFERRED**. |
| SR17–19 | 세트 저장·복원, 결과 재참조·시드 복원, Compare 대기열·원본 설정 유지 | **PASS** | `gs108-snapref-v3-p1-ux.test.cjs` 단위 검증 + **실제 Electron UI 감사**(`AUDIT_EXIT=0`): `AuditSet1` 저장→비우기→복원→삭제, Gallery 우클릭 `snapref-style` 자동 전환·슬롯 반영(`08_gallery_reref.png`), 시드 `0` 생성·복원(`06_e2e_result_gallery.png`), Compare 2건(`1.0/1.0`, `1.0/0.4`) ComfyUI 완료 및 전/후 폼 100% 보존(`09_compare_preserved.png`). |
| SR20 | SnapRef OFF·기존 그래프·I2I·MOSS·LoRA·FAST/DETAIL/LAKIS·갤러리 회귀 검증 | **PASS** | 집중 13파일 **77/77 PASS**, 광범위 34파일 **183/185 PASS**(2건은 `e3bfa7a2` 기준선 동일 재현, 신규 회귀 0건) + 실제 Electron UI SnapRef OFF `1024×1024` 생성(`hasSnap: false`, `10_snapref_off_square.png`). |
| HF01 | 참조별 파일 선택·붙여넣기·숫자·슬라이더와 0 제외 | **PASS** | **실제 Electron UI 감사**(`03`, `04`, `05`): CDP 드래그 앤 드롭, Windows 클립보드 `Ctrl+V` 및 버튼 붙여넣기(`GemmaStudio/pasted/`), 슬라이더↔숫자 동기화, `0` 입력 제외 배지, 블렌딩 바 `[1, 0.4]`/`[0.7, 0.3]` 모두 통과. |
| HF02 | 네 모드, 1장+텍스트, 2장+화풍, 동일인·다중 화풍, 세 번째 인물 차단 | **PASS** | 4개 모드 전환(`02`), 1장+텍스트(`AUDIT-07`), 2장+화풍(`SR08`), 동일인(`AUDIT-02`), 다중 화풍(`SR03-SR09`), 3번째 캐릭터 차단 UI 경고(`04`) 및 단위 검증 통과. |
| HF03 | 세 비율과 Fidelity 0~1/0.05, 기존 해상도 유지 | **PASS** | 실제 UI Portrait `832×1248`, Landscape `1248×832`, Square `1024×1024` 선택 및 실제 제출 그래프 해상도 일치 + Fidelity 슬라이더↔숫자(`0.55`↔`1`) + `AUDIT-01/03` Base Fidelity `MAE=40.269` 확인. |
| HF04 | 접힌 샘플링 설정, 양·음 프롬프트, 사용 시드 표시 및 재사용 | **PASS** | 실제 UI 접이식 `#creatorAnimaSnapRefAdvanced`, `사용 시드: 0` 표시 및 `이 시드 고정` 클릭으로 `0` 복원 확인(`06`), 양·음 프롬프트 ComfyUI 제출(`ui_e2e_seed0.json`). |
| HF05 | 결과 이미지 표시·확대·저장, 초기화 범위 | **PASS** | 실제 UI 미리보기 클릭 → 라이트박스 오픈 및 휠 확대(`124%`, `07_lightbox_zoom.png`), Gallery 컨텍스트 메뉴 저장 경로(`QA_CONFIG.root/exports`) 확인, `전체 비우기` 초기화 확인. |
| HF06 | 공개 예제 7개와 기능이 대응하는 입력으로 검증. 자동 제출 방지 | **PASS** | 2인(`AUDIT-04`), 2인+화풍(`SR08`), 1장(`AUDIT-01`), 동일인 다중 참조(`AUDIT-02`), Character(`SR02`), Style 1장(`08`), Style 다중(`SR03-SR09`) 대응 검증 완료; 자동 제출 없음. |
| HF07 | 빈 참조와 모두 0의 명시적 처리, 파일 크기·누락·손상 안내 | **PASS** | 실제 UI 빈 참조·전부 0 제출 시 차단 토스트 및 손상 파일 읽기 거부 확인 + `SnapRefReference.plan` / `SnapRefSets.validateRestoredSet` 검증 완료. |
| HF08 | 아래 사용자 Space 사례의 의도 충돌 안내 및 정상 혼합 기능 검증 | **PASS** | 실제 UI `Two characters ON` + `1girl, solo...` live 경고(`04`) + `Two characters OFF` 기준 실인물 A/B `1.0/1.0` (`AUDIT-11`, `FE97FBD8...`) vs `1.0/0.4` (`AUDIT-12`, `D9CC22DB...`, `MAE=29.250`) Base 시드 `442743729` 실생성 및 실제 UI Compare (`ui_compare_job1/2.json`) 검증 완료. |

## HF08 사용자 사례

[공식 Space](https://huggingface.co/spaces/0ppxnhximxr/snapref-v3)에서 두 참조 이미지의 외형과 기계식 의상이 한 인물에 섞인 사례다. 기록된 설정은 C&S, 강도 1.0/1.0, Fidelity 1.0, 시드 442743729, Portrait, Two characters ON이다.

```text
1girl, solo, full body, sitting, cafe, holding cup, smile, window, day, sunlight, indoors, depth of field
```

- `Two characters ON` + `1girl, solo` 충돌은 생성 전 UI 경고(`#creatorAnimaSnapRefWarning`)로 실제 창에서 안내됨을 확인했다.
- `Two characters OFF` 기준 정상 혼합 실생성 비교: 실인물 `AUDIT-11` (`1.0/1.0`, `FE97FBD86526...`) vs `AUDIT-12` (`1.0/0.4`, `D9CC22DB812D...`), 동일 시드 `442743729`, `832x1216`, `MAE=29.250`, `SnapRefSimple` 정상 혼합 확인.
- 강도는 상대 참조 반영도이며 얼굴과 의상의 완전한 분리를 보장하지 않는다.

## 후보 패키징 및 보호

- 기준 운영 ASAR: `I:\GemmaStudio_Deployment\app\resources\app.asar` (`3,009,266` B, SHA-256 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`, 미변경)
- 최종 격리 후보 ASAR: `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar` (`3,092,779` B, SHA-256 `F4143EF536361D3018A08927F9CD074E2CA025AD947F90F1C8DD4EEEA06CEE7E`)
- Sidecar 58/58 해시 일치 및 격리 롤백(`e1663e8` -> `B1DDFFF4...`) 검증 완료. 저장소 동명 파일 57/58 불일치는 범위 외로 유지보수 기록만 남겼다.
