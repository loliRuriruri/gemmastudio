# 인계 — GemmaStudio DGX1 활성 LLM 자동 연결 (2026-12-14)

## 상태
- 작업 트리: `C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio` (원본 저장소 `I:\GemmaStudio_Deployment\_dgx_work`의 worktree)
- 브랜치: `fix/active-llm-autoconnect-20261214`, 기준 `c6e2b4b` = 현재 운영 ASAR(`16239C59…`)의 소스 — **로컬 커밋만, push 안 함, ASAR 미교체**
- 비교용 기준 작업 트리: `..\gemmastudio-baseline` (detached `c6e2b4b`, 수정 없음)
- 기존 작업 트리 `snapref-v3-complete\gemmastudio`(현재 `feat/half4k-single-row-cross-model-p4`)와 미추적 `HANDOFF.md`는 건드리지 않았다.

## 문서
- `DGX1_ACTIVE_LLM_COMPATIBILITY_KO.md` — 원인, 수정, 검증, 기능×LLM 매트릭스
- `STUDIO_FULL_SYSTEM_AUDIT_KO.md` — 기준점 불일치(운영 ASAR 해시·소스), 결함 GS-01~09, 승인 대기 계획

## 다음 사람이 할 일
1. 배포 승인 요청 → 승인 시 ASAR 재패킹·검증·교체(감사 §4). 교체 전 현재 운영 ASAR 보관.
2. 앱 실행 상태에서 GLM 모드 자동 연결, Qwen 복귀 시 자동 재연결, 수동 고정 유지 확인(실장비).
3. GS-05(셰임 로그 원문), GS-06(셰임 후보·재빌드), GS-07(포트 충돌) 처리 방침 결정.

## 검증 명령 (격리)
```powershell
cd C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio
node --test asar_live/tests/prompt/gs-active-llm-autoconnect.test.cjs
```
전체 `asar_live/tests/prompt`는 파일별로 기준과 같은 결과(기존 실패 3건, GS-08).
