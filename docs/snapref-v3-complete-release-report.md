# GemmaStudio SnapRef v3 Complete · 릴리스 후보 및 QA 보고서

작성: 2026-12-13 KST | 상태: **격리 후보 검증 완료 · 운영 배포 보류 (Codex Astra Extra High 독립 검수 인계)**

## 1. 후보 ASAR 및 Sidecar 무결성 검증

- **작업 worktree / 브랜치:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\gemmastudio` / `feat/anima-snapref-v3-complete`
- **구현 HEAD 커밋:** `db5455f77f1e2d70a4b767b740489698e255dc9f` (P0 `35dc0cfbc6b08c838061f039d1ac216e7663881e` + P1 `db5455f77f1e2d70a4b767b740489698e255dc9f`)
- **격리 후보 ASAR 경로:** `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\qa-candidate\app.asar`
- **격리 후보 ASAR 크기 / SHA-256:** `3,094,459` bytes / `C3EE5E42239199ADEC9195C55438775FC1946726AB58C6F8C902727E69C6FE74`
- **패키징 검증 (`repack-asar.js` + `verify-asar.js` + 전수 대조 `verify-candidate-full.cjs`):**
  - `verify-asar.js`: `ALL CHECKS PASSED` (핵심 15/15 일치)
  - 신규·수정 `src/*` 11/11 파일 SHA-256 작업 트리 일치
  - 비변경 packed 60/60 파일 기준 운영 ASAR 바이트 일치
  - `app.asar.unpacked` sidecar **58/58** 헤더 무결성 해시와 운영 `I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked` 바이트 일치 (저장소 동명 57/58 불일치 파일 복사 금지 원칙 준수)

## 2. RTX 5090 격리 실생성 QA 결과 (후보 ASAR 직접 로드)

- 실행 방식: `qa-candidate\run-live-gpu-qa.cjs`가 `qa-candidate\app.asar`에서 `snapref-reference.js`, `main.js`, `prompt-trace.js`, `style-dna-compiler.js`, `metadata-parse.js`를 직접 로드하고, 포트 `8299`의 격리 ComfyUI(`input`/`output`/`temp`/`user`/`previews` 모두 `qa-candidate\comfy-qa\` 격리)로 15개 작업을 순차 제출·수집.
- `/object_info/SnapRefSimple` 호환성 확인: `SnapRefReference.supportsNode(..., 'snapref_v3.safetensors') === true`.

| 작업 ID | 모델 | 모드 / 조건 | 시드 | 크기 | 출력 SHA-256 | PromptTrace / Comfy 로그 요약 |
|---|---|---|---|---|---|---|
| `HF08-A-base-cs-1.0-1.0` | Base v1.0 | C&S, `1.0 / 1.0`, duo=false, F=1.0 | 442743729 | 832x1216 | `2055DFC945618F83BEF8429188E0D887ED8250B03C2E129F78C7DA9CEB4F89D7` | `SnapRefSimple`, 2장, `[1.0, 1.0]` |
| `HF08-B-base-cs-1.0-0.4` | Base v1.0 | C&S, `1.0 / 0.4`, duo=false, F=1.0 | 442743729 | 832x1216 | `056ECA82771B2D871B76D359EC62782A6767A03F847F91C706E96B16C08F8C1D` | `SnapRefSimple`, 2장, `[1.0, 0.4]` (HF08-A와 상이) |
| `SR02-base-char` | Base v1.0 | Character, `1.0`, F=1.0 | 6121212 | 832x1216 | `DC6BB4282D867E5746709AB0E3C3E3A3F0D103E39F9BBD4B5032A00BB541730F` | `SnapRefSimple`, 1장, `[1.0]` |
| `SR03-SR09-base-multi-style` | Base v1.0 | Style, `1.0 / 0.35`, F=1.0 | 6121212 | 832x1216 | `529F6D1C47AE672BD1E7C82DBE6A4068B6B20643BC1FD67E9B22165F2E4E194E` | `SnapRefSimple`, 2장, `[1.0, 0.35]` |
| `SR05-base-two-characters` | Base v1.0 | C&S, `1.0 / 1.0`, duo=true, F=1.0 | 6121212 | 1152x832 | `6468366BD9A76CA40DD3BA5A4B90CFA9BE6E9151F12C1862876848BB0CFC5531` | `SnapRefSimple`, 2장, `two characters` |
| `SR06-base-1img-text-companion` | Base v1.0 | Char, `1.0` + 텍스트 상대, duo=true | 6121212 | 1152x832 | `6C8A3FAC5D3D8E2185849791C9A4C3E5CF83A269A646093F2A6231B12CC94D9B` | `SnapRefSimple`, 1장, `two characters` |
| `SR12-base-fidelity-0.5` | Base v1.0 | C&S, `1.0`, F=0.5 | 6121212 | 832x1216 | `4CAA133B676B4B5FE25EE9B83C2F60B9FD72CEF3A60FAD20BEADA01598F4CC88` | `SnapRefSimple`, `fidelity 0.5` |
| `SR12-base-fidelity-1.0` | Base v1.0 | C&S, `1.0`, F=1.0 | 6121212 | 832x1216 | `E5CEF9742C9999D20F15520EA3994C0F5BF916F0E99705A1BEE92EA209262F28` | `SnapRefSimple`, `fidelity 1.0` (0.5와 상이) |
| `SR07-base-mix` | Base v1.0 | Mix, char `1.0` + style `0.5` | 6121212 | 1152x832 | `15FD1CF9588A9759B8A18BDEC7745B994669E46567FFB43FDD44C9AE8BEE723B` | `[SnapRef Mix] char 1, style 0.5 (from block 10)` |
| `SR08-turbo12-mix-3slot-duo` | Turbo v1.2 | Mix, `1.0/0.9` char + `0.6` style, duo | 6121212 | 1152x832 | `FBCA551F1EE4DE7E39EAD6B5F884482D8A7FA9E14519C32016082F1F13C8C691` | `[SnapRef Mix] char_duo 1, char_duo 0.9, style 0.6` |
| `SR08-turbo12b-mix-zero-excluded` | Turbo v1.2b | Mix, 3활성 + 4번째 강도 0 제외, duo | 6121212 | 1152x832 | `F231B6F8BFA32AA04D1014257128DAB0D4B7DDC626A9230C00D05E1472E14392` | `refCount=3`, 4번째 0슬롯 제외 확인 |
| `SR10-turbo12b-mix-no-style` | Turbo v1.2b | Mix, char `1.0/0.9` + style `0` 제외 | 6121212 | 1152x832 | `A5FCBF5E76E75BD5AC040ADC644552FC7A89E3B99C178D57949443EB3E9DD4D0` | `[SnapRef Mix] char_duo 1, char_duo 0.9` (0.6과 상이) |
| `SR12-turbo12b-cfg1-fid0.5` | Turbo v1.2b | Mix, CFG 1, F=0.5 | 6121212 | 1152x832 | `EAED913FAD5D54C399459B0ECF4B5891D35DC17E030F73375DE8A42BD7B8EE55` | `fidelity 0.5` (F=1.0 대비 6B 미세 차이) |
| `SR16-SR20-snapref-off-dna-off` | Turbo v1.2b | SnapRef OFF, Style DNA OFF | 6121212 | 832x1216 | `65E1A56C374757D48D6BB142F7C24CD1FDDB5021578B0D249FDE1D8B774D6D3D` | `SnapRef` 노드 없음 |
| `SR16-SR20-snapref-off-dna-on` | Turbo v1.2b | SnapRef OFF, Style DNA v1.2.0 ON | 6121212 | 832x1216 | `115025E12D93BD4A0473F1497EF7F9C86482A06445DEA204A42C2311D384AC55` | Style DNA 정상 반영 (OFF와 상이) |

## 3. 운영 보호 및 롤백 절차

- **운영 변경 없음:** 운영 ASAR(`I:\GemmaStudio_Deployment\app\resources\app.asar`, `3,009,266` B, SHA-256 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`) 및 `snapref_v3.safetensors` (`763,737,160` B, SHA-256 `BB386052EB97E8339C26711C05D297FBD5E7E555DEDF29AB2F01542B62BBC655`) 동일 유지. GitHub Push·태그·모델 다운로드 없음.
- **프로세스 정리:** 포트 `8299` 격리 ComfyUI 종료 완료(리스닝 0건).
- **롤백 방법:** 운영 반영 전 단계이므로 롤백 필요 없음. 추후 운영 반영 후 되돌릴 경우 앱·ComfyUI 종료 상태에서 기존 백업 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`(또는 `I:\GemmaStudio_Deployment\_dgx_work\backup\` 및 `style-dna-stage-g-gemma\deploy\app.asar.anima-snapref-unified-e1663e8`)로 `app.asar`를 단독 복원하고 `app.asar.unpacked` 58개 sidecar는 유지한다.

## 4. Codex Astra Extra High 독립 검수 인계 체크리스트

1. 격리 worktree `C:\Users\a4jud\.codex\worktrees\snapref-v3-complete\gemmastudio` HEAD 및 커밋(`35dc0cf`, `db5455f`, 본 문서 커밋) 검토
2. 후보 ASAR `qa-candidate\app.asar` (`C3EE5E42...`) 및 58/58 sidecar 해시 재확인
3. `qa-candidate\live-gpu-qa-results.json`, `qa-candidate\comfy-qa\graphs\*.json`, `qa-candidate\comfy-qa\output\QA\*.png`, `qa-candidate\comfy-qa\logs\comfy-8299.err.log` 독립 대조
4. 필요 시 격리 Electron QA 창에서 `PARTIAL` 항목(`HF01`/`HF04`/`HF05`/`SR17–19`) 대화형 클릭 확인 후 최종 운영 GO/NO-GO 판정
