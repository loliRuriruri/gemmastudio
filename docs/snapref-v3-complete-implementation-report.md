# GemmaStudio SnapRef v3 Complete · 구현 보고서

작성: 2026-12-13 KST | 브랜치: `feat/anima-snapref-v3-complete` | 기준 커밋: `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8`

## 1. 인계 및 구현 이력

Codex(Astra/Sol/Luna)가 사용량 한도로 중단한 시점의 격리 worktree(`C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\gemmastudio`) 미커밋 구현을 100% 보존한 상태에서 Antigravity가 인계 Gate, P0 미완료 연결(UI·Prompt·통합), P1 UX 완성, 격리 후보 ASAR 패키징 및 RTX 5090 실생성 QA를 완료했다.

| 단계 | 로컬 커밋 | 주요 내용 |
|---|---|---|
| Phase 0 기준 | `e3bfa7a27da08a327ad78621dc2141d2ac15d0e8` | B안 승인, 공식 `SnapRefSimple` 노드 리비전 `a8e5b05e19408e40054068c4eca46d623b4fbeb4` 기준 |
| P0 통합 | `35dc0cfbc6b08c838061f039d1ac216e7663881e` | Codex P0 Graph/IPC/Trace + Antigravity P0-A 방어 가드, P0-B UI 연결 마감, P0-C 프롬프트·캐시 연결 마감, P0-D 통합 테스트 (`gs108-snapref-v3-p0-integration.test.cjs`) |
| P1 UI/UX | `db5455f77f1e2d70a4b767b740489698e255dc9f` | 클립보드 붙여넣기 IPC, 카드/Fidelity 슬라이더 동기화, 동일인 블렌딩 바, 이름 있는 참조 세트, 갤러리/미리보기 재참조·시드 복원, 사용 시드 고정 버튼, Compare(2~4건, 설정 단독 vs 실사용), 접이식 고급 설정 및 `gs108-snapref-v3-p1-ux.test.cjs` |

## 2. 변경 및 신규 파일 목록

- 신규 소스 모듈:
  - `asar_live/src/snapref-reference.js` — 최대 8슬롯 검증, 0/빈칸 제외, 연속 슬롯 재구성, 두 캐릭터(1~2인물·중복 차단), `SnapRefSimple` 입력 생성 및 `/object_info` 검증
  - `asar_live/src/snapref-sets.js` — 이름 있는 참조 세트 직렬화(`schemaVersion: 1`), 파싱, 누락/SHA-256 변조 복원 검사
  - `asar_live/src/snapref-compare.js` — 2~4건 고정 시드 비교 계획(`settings-only` vs `live`, 원본 폼 불변)
- 수정 소스 파일:
  - `asar_live/src/main.js` — `SnapRefSimple` 그래프·SHA-256 업로드 검증·런타임 파싱·`creator:feature-status`(`snapRefV3Simple`), `expandCreatorPrompt` v3 정책·텍스트 상대 `limit:1` 조회·라이터 후처리, `creator:paste-image` (`savePastedCreatorImageBuffer`)
  - `asar_live/src/preload.js` — `pasteCreatorImage` 브리지 추가
  - `asar_live/src/prompt-trace.js` — `SnapRefSimple` 0-강도 제외, `SnapRefMixSockets`·`SnapRef` `two_characters` 판독 보강
  - `asar_live/src/prompt-contract.js` — `snapRefV3PromptConfig` 캐시 키·변경 비교(`twoCharacters`, `textCompanion`, `count`, `rolePolicy`)
  - `asar_live/src/prompt-extractor.js` — `snapRefV3Instruction`, `snapRefV3WriterPrompt` (추정 외형/화풍/@artist 제거, `solo` 제거 및 인원 태그 보존, 명시 의상/외형 보존)
  - `asar_live/src/index.html`, `asar_live/src/styles.css`, `asar_live/src/renderer.js` — 8슬롯 v3 UI 활성화, P0 UI·프롬프트 미러링 정합성, P1 UX(붙여넣기, 슬라이더, 블렌딩, 세트, 갤러리 재참조, 사용 시드 고정, Compare, 접이식 고급 설정) 및 인스펙터 선형 강도 표시 보정
- 테스트 및 문서:
  - `asar_live/tests/prompt/gs108-snapref-reference.test.cjs` (3건)
  - `asar_live/tests/prompt/gs108-snapref-submitted-trace.test.cjs` (2건)
  - `asar_live/tests/prompt/gs108-snapref-v3-p0-integration.test.cjs` (4건)
  - `asar_live/tests/prompt/gs108-snapref-v3-p1-ux.test.cjs` (4건)
  - `docs/snapref-v3-complete-test-matrix.md`

## 3. Style DNA B안 및 보호 범위 준수

- Style DNA v1.2.0, `SNAPREF_BYPASS`, `SNAPSHOT_INELIGIBLE`, Retake, 저장 스키마, DGX 분석 연결 및 기존 테스트를 수정·약화하지 않았다.
- SnapRef 활성 상태의 Style DNA 병용 비교는 `DEFERRED`로 유지했다.
- MOSS PRE1, Krea 2/Qwen/Ming/Video, I2I, LoRA 시스템, FAST/DETAIL/LAKIS 품질 엔진, 운영 ASAR·모델·노드는 일절 변경하지 않았다.

## 4. 단위·통합 검증 결과 (중복 합산 없음)

- 구문 검사 (`node --check` 9개 JS 파일): 9/9 exit 0
- 집중 테스트 13개 파일 (P1 커밋 기준): **76/76 PASS, 0 FAIL**
  - `gs108-snapref-reference.test.cjs`: 3
  - `gs108-snapref-submitted-trace.test.cjs`: 2
  - `gs108-snapref-v3-p0-integration.test.cjs`: 4
  - `gs108-snapref-v3-p1-ux.test.cjs`: 4
  - `gs108-snapref-v3-duo.test.cjs`: 10
  - `gs108-snapref-mix-v18.test.cjs`: 2
  - `gs108-snapref-moss-turbo.test.cjs`: 9
  - `creator-image-metadata.test.cjs`: 7
  - `gs108-model-presets.test.cjs`: 6
  - `gs108-official-presets.test.cjs`: 6
  - `qa-isolation.test.cjs`: 8
  - `style-dna-compiler.test.cjs`: 7
  - `style-dna-stage-g.test.cjs`: 8
- 광범위 회귀(P0 시점 32개 파일, `gs108-r-regression.test.cjs` 제외): 178/180 PASS, 기존 `e3bfa7a2` 기준 VM harness 2건(`gs108-mossyume-tagsearch-v110.test.cjs:455` `renderCreatorTabLoras`, `gs108-entry.test.cjs:400`)만 기존 재현.

## 5. 에이전트 운영 기록

- Planner / 통합 검토: Gemini 4 Neon (High) — 인계 감사, P0/P1/Phase 3 설계 및 계약·충돌 검토
- Executor / 구현·QA·문서화: 실행 모델(Execution model) — P0/P1 코드 구현, 단위·통합 테스트 작성 및 실행, 후보 ASAR 빌드, RTX 5090 ComfyUI 실생성 QA 및 문서 갱신
