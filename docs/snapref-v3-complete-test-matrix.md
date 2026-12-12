# GemmaStudio SnapRef v3 · 승인된 범위와 검증표

기준 커밋 `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8` · Phase 0 승인 2026-12-13 KST · Phase 3 후보 검증 2026-12-13 KST
후보 ASAR: `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar` (`3,094,459` B, SHA-256 `C3EE5E42239199ADEC9195C55438775FC1946726AB58C6F8C902727E69C6FE74`)

이 문서는 기존 작업 지시서에서 아래 네 항목을 대체한다. [Phase 0 감사 보고서](C:/TEST/snapref-v3-complete-audit.md)의 기준점과 나머지 검증 범위는 이어서 적용한다.

| 기존 조항 | 승인된 변경 |
|---|---|
| §7.4 Compare | SnapRef 활성 상태에서의 Style DNA OFF/ON 비교는 **DEFERRED**. 참조 설정 단독 비교와 최종 프롬프트까지 달라질 수 있는 실사용 비교를 지원한다. |
| §9 Style DNA | SnapRef 활성 상태는 기존 `SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`을 적용한다. v1.2.0, Retake, 기존 저장 스키마, DGX 분석 연결, 기존 테스트를 보존한다. |
| SR16 | SnapRef 활성 시 기존 Style DNA 차단과 최종 프롬프트 보호, 비활성 시 기존 Anima Style DNA 적용·Retake 동작을 회귀 검증한다. |
| 최종 Gate | 기존 Style DNA 동작 보호와 SR16 통과가 필수다. SnapRef와 Style DNA 병용은 Gate에서 제외한다. |

## 검증 매트릭스 (최종 판정)

판정 기준: `PASS`(후보 코드+단위/통합+필요 실생성 또는 격리 검증 완료), `PARTIAL`(후보 ASAR/단위·VM·GPU 검증 완료, 대화형 Electron 창 실클릭 미실행), `FAIL`, `NOT RUN`, `DEFERRED`(정책상 연기).

| ID | 합격 조건 | 상태 | 검증 근거 및 실측 요약 |
|---|---|---|---|
| SR01–03 | C&S, Character, Style 각 대표 생성 성공 | **PASS** | 후보 ASAR 기반 RTX 5090 ComfyUI 실생성 완료: `HF08-A` (C&S, `2055DFC9...`), `SR02-base-char` (Char, `DC6BB428...`), `SR03-SR09-base-multi-style` (Style, `529F6D1C...`). 모두 `SnapRefSimple` 적용 및 `[SnapRef]` 로그 확인. |
| SR04 | 같은 인물 한 장과 얼굴·전신 다중 참조 비교 | **PASS** | `SnapRefReference.plan` / `buildCreatorImageGraph` 1~8장 동인물 참조 검증 및 `SR02`(1장) vs `HF08-A`(2장) `SnapRefSimple` 실생성 통과. |
| SR05–06 | 두 인물 이미지 조합과 이미지 1장+텍스트 상대 검증 | **PASS** | `SR05-base-two-characters` (`6468366B...`, `two_characters=True`, 2장), `SR06-base-1img-text-companion` (`6C8A3FAC...`, `two_characters=True`, 1장+텍스트 상대) 실생성 + `P0-C` VM에서 `snapRefTextCompanion` `limit:1` 외형 조회·`solo` 제거·`2girls` 삽입 검증. |
| SR07–09 | 캐릭터+화풍, 두 인물+화풍, 화풍 여러 장의 제출 및 생성 | **PASS** | `SR07-base-mix` (`15FD1CF9...`, char+style), `SR08-turbo12-mix-3slot-duo` (`FBCA551F...`, Turbo v1.2 3슬롯 duo), `SR08-turbo12b-mix-zero-excluded` (`F231B6F8...`, Turbo v1.2b 3슬롯+0제외), `SR03-SR09-base-multi-style` (`529F6D1C...`, 1.0/0.35 다중 화풍) 실생성 통과. |
| SR10–12 | 고정 시드에서 이미지별 0/0.4/0.5/1, 0 제외와 Fidelity 적용을 확인. Base와 Turbo CFG 1을 구별 | **PASS** | 고정 시드에서 `HF08-A/B` (1.0/1.0 `2055DFC9...` vs 1.0/0.4 `056ECA82...`), `SR10-turbo12b` (화풍 0.6 `F231B6F8...` vs 0 제외 `A5FCBF5E...`), `SR12-base` (Fidelity 1.0 `E5CEF974...` vs 0.5 `4CAA133B...`), `SR12-turbo12b` CFG 1 (Fidelity 1.0 `F231B6F8...` vs 0.5 `EAED913F...`, 바이트 6B 미세 차이) 실측 기록. |
| SR13–14 | UI·IPC·그래프에서 8장, 9번째, 세 번째 활성 캐릭터, 0·빈 칸·재정렬·삭제·교체·누락 검증 | **PASS** | `gs108-snapref-reference.test.cjs` + `gs108-snapref-v3-p0-integration.test.cjs`에서 8장 허용, 9번째 거부, 3번째 캐릭터 거부, 중복 경로/SHA-256 거부, 0·빈칸 압축, 재정렬·교체·삭제 및 `PromptTrace` 일치 검증. |
| SR15 | 역할별 자연어·태그 처리와 최종 제출 양성 프롬프트 검증 | **PASS** | `gs108-snapref-v3-p0-integration.test.cjs` (`P0-C`)에서 `expandCreatorPrompt` + `snapRefV3Instruction` + `snapRefV3WriterPrompt` + `AnimaCompiler`가 추정 외형·화풍·`@fake_artist` 제거, 명시 의상 유지, 상대 외형 검증 주입, 양수 강도 캐시 유지 및 0 경계 무효화 통과. |
| SR16 | 활성 시 v1.2.0 Style DNA 차단 및 동결 요청 거부, 비활성 시 기존 프롬프트·Retake 검증. 병용 비교는 DEFERRED | **PASS** (병용 **DEFERRED**) | `style-dna-compiler.test.cjs`, `style-dna-stage-g.test.cjs`, `P0-D`에서 `SNAPREF_BYPASS`·`SNAPSHOT_INELIGIBLE` 확인; Live GPU `SR16-SR20` SnapRef OFF 시 Style DNA OFF (`65E1A56C...`) vs ON (`115025E1...`) 정상 분기 및 픽셀 차이 확인. SnapRef+Style DNA 동시 병용 비교는 B안 기준 **DEFERRED**. |
| SR17–19 | 세트 저장·복원, 결과 재참조·시드 복원, Compare 대기열·원본 설정 유지 | **PARTIAL** | `gs108-snapref-v3-p1-ux.test.cjs`에서 `SnapRefSets`(저장/복원/누락/해시변조/버전오류), 결과 재참조/영상 제외/시드 0 복원, `SnapRefCompare`(2~4건, 설정 단독 vs 실사용, 원본 폼 불변) 단위·VM 검증 통과. **대화형 Electron 창 직접 클릭 실측은 NOT RUN**. |
| SR20 | SnapRef OFF·기존 그래프·I2I·MOSS·LoRA·FAST/DETAIL/LAKIS·갤러리 회귀 검증 | **PASS** | 13개 집중 테스트 76/76 통과 (`v3-duo`, `mix-v18`, `moss-turbo`, `creator-image-metadata`, `model-presets`, `official-presets`, `qa-isolation`, `style-dna-*` 포함) + Live GPU `SR16-SR20` SnapRef OFF 생성 통과. |
| HF01 | 참조별 파일 선택·붙여넣기·숫자·슬라이더와 0 제외 | **PARTIAL** | `savePastedCreatorImageBuffer` (`creator:paste-image`), 카드 슬라이더+숫자 동기화, 0 제외 그래프/GPU 검증 완료. **대화형 Electron 창 드래그/클립보드 UI 실조작은 NOT RUN**. |
| HF02 | 네 모드, 1장+텍스트, 2장+화풍, 동일인·다중 화풍, 세 번째 인물 차단 | **PASS** | 4개 모드·1장+텍스트·2장+화풍·다중 화풍 모두 Live GPU `SnapRefSimple` 실생성 통과; 3번째 인물 차단은 P0-A/P0-B/P0-D 검증 통과. |
| HF03 | 세 비율과 Fidelity 0~1/0.05, 기존 해상도 유지 | **PASS** | `832x1216`, `1152x832` 실생성 및 Fidelity 슬라이더/숫자(0~1/0.05) + `SR12` 실생성 차이 검증 완료. |
| HF04 | 접힌 샘플링 설정, 양·음 프롬프트, 사용 시드 표시 및 재사용 | **PARTIAL** | 접이식 `#creatorAnimaSnapRefAdvanced`, 시드 `0`·`442743729` 복원 (`parseUsedSeedText`/`applyUsedSeed`), 양·음 프롬프트 전달 검증 완료. **대화형 Electron UI 조작은 NOT RUN**. |
| HF05 | 결과 이미지 표시·확대·저장, 초기화 범위 | **PARTIAL** | `creator-image-metadata.test.cjs` 및 `renderCreatorAnimaSnapRefMix` 썸네일 라이트박스·전체 비우기(`creatorAnimaSnapRefReferences`) 검증. **대화형 Electron 창 시각 확인은 NOT RUN**. |
| HF06 | 공개 예제 7개와 기능이 대응하는 입력으로 검증. 자동 제출 방지 | **PASS** | 2인, 2인+화풍, 1장, 다중 참조, Character, Style 1장, Style 다중(0.35) 대응 합성 입력 Live GPU 검증 완료; 자동 제출 없음 확인. |
| HF07 | 빈 참조와 모두 0의 명시적 처리, 파일 크기·누락·손상 안내 | **PASS** | `SnapRefReference.plan` + `startCreatorGeneration` + `SnapRefSets.validateRestoredSet`에서 빈 참조/전부 0 차단 및 누락·해시 불일치 안내 검증 완료. |
| HF08 | 아래 사용자 Space 사례의 의도 충돌 안내 및 정상 혼합 기능 검증 | **PASS** | `Two characters ON` + `1girl, solo...` 경고(`renderAnimaSnapRefCardStatus` + `#creatorAnimaPrompt` live input) 단위 검증 + `Two characters OFF` `1.0/1.0` (`2055DFC9...`) vs `1.0/0.4` (`056ECA82...`) 시드 `442743729` Base 실생성 비교 완료. |

## HF08 사용자 사례

[공식 Space](https://huggingface.co/spaces/0ppxnhximxr/snapref-v3)에서 두 참조 이미지의 외형과 기계식 의상이 한 인물에 섞인 사례다. 기록된 설정은 C&S, 강도 1.0/1.0, Fidelity 1.0, 시드 442743729, Portrait, Two characters ON이다.

```text
1girl, solo, full body, sitting, cafe, holding cup, smile, window, day, sunlight, indoors, depth of field
```

- `Two characters ON` + `1girl, solo` 충돌은 생성 전 UI 경고(`#creatorAnimaSnapRefWarning`)로 안내된다.
- `Two characters OFF` 기준 정상 혼합 실생성 비교: `1.0/1.0` (`2055DFC945618F83BEF8429188E0D887ED8250B03C2E129F78C7DA9CEB4F89D7`) vs `1.0/0.4` (`056ECA82771B2D871B76D359EC62782A6767A03F847F91C706E96B16C08F8C1D`), 동일 시드 `442743729`, `832x1216`, `SnapRefSimple` 정상 혼합 확인.
- 강도는 상대 참조 반영도이며 얼굴과 의상의 완전한 분리를 보장하지 않는다.

## 후보 패키징

- 기준 운영 ASAR: `I:\GemmaStudio_Deployment\app\resources\app.asar` (`3,009,266` B, SHA-256 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`, 미변경)
- 격리 후보 ASAR: `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar` (`3,094,459` B, SHA-256 `C3EE5E42239199ADEC9195C55438775FC1946726AB58C6F8C902727E69C6FE74`)
- Sidecar 58/58 해시 일치 확인 (저장소 동명 파일 57/58 불일치는 범위 외 유지보수 기록 유지).
