# 배포 계획 — GemmaStudio DGX1 활성 LLM 자동 연결

상태: **승인 대기**. 이 문서의 명령은 아직 하나도 실행하지 않았다.

| 항목 | 값 |
|---|---|
| 대상 | `I:\GemmaStudio_Deployment\app\resources\app.asar` |
| 현재 운영 | SHA-256 `16239C598F1C2FD83E25553752E0C6313D0C4EBA14F8BA39EC4FD0CF4985C7B6`, 3,344,636 B (소스 `c6e2b4b`) |
| 배포할 소스 | 브랜치 `fix/active-llm-autoconnect-20261214` `3c52224` (`0e22a51` 기능 + CRLF 복원) |
| 바뀌는 ASAR 항목 | `src/main.js`, `src/renderer.js` **2개뿐**. 나머지 항목·순서·unpacked 플래그는 현재 운영 ASAR에서 그대로 복사(`repack-asar.js`) |
| 바뀌지 않는 것 | `app.asar.unpacked`(58개), `GemmaStudio.exe`, 셰임 exe, `_dgx_work\dgx-remote.json`, `GemmaStudio_Data`, Windows 터널 작업 |
| 다운타임 | 앱 종료 → 파일 교체 → 재실행 |

## 0. 사전 조건
- 사용자 승인: 운영 `app.asar` 교체.
- 교체는 **앱이 꺼진 상태**에서만. 후보 ASAR이나 빌드 폴더의 실행 파일을 직접 띄우지 않는다(운영을 넘겨받는 문제).

## 1. 후보 ASAR 만들기 (운영 파일 읽기만)
```powershell
$wt   = 'C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio'
$prod = 'I:\GemmaStudio_Deployment\app\resources\app.asar'
$cand = 'C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gs-candidate'
New-Item -ItemType Directory -Force $cand | Out-Null
(Get-FileHash $prod -Algorithm SHA256).Hash   # 16239C59… 이어야 함. 다르면 중단
Copy-Item $prod "$cand\app.asar.base"
@{ 'src/main.js' = "$wt\asar_live\src\main.js"; 'src/renderer.js' = "$wt\asar_live\src\renderer.js" } |
  ConvertTo-Json | Set-Content -Encoding utf8 "$cand\replacements.json"
node "$wt\repack-asar.js" "$cand\app.asar.base" "$cand\app.asar" "$cand\replacements.json"
node "$wt\verify-asar.js" "$cand\app.asar" "$wt\asar_live"   # ALL CHECKS PASSED 이어야 함
(Get-FileHash "$cand\app.asar" -Algorithm SHA256).Hash        # 후보 해시 기록
```
추가 확인: 후보 ASAR을 임시 폴더에 풀어 `src/` 전체가 `asar_live/src`(sidecar 제외)와 같은지 비교한다. 감사 때 쓴 추출 방식과 같다.

### 1.1 사전 실행 결과 (2026-12-14, 스크래치 폴더, 운영 파일은 읽기만)
- 기준 해시 `16239C59…` 확인 → `repack-asar.js`: `replaced: src/renderer.js, src/main.js`, packedFiles 78
- `verify-asar.js`: 15개 항목 `shaMatchSource=true`, **ALL CHECKS PASSED**
- 후보: SHA-256 `3B37FE339B35FB07FF66D38A8FDD67D8FB324B716E94D3F88F6E2E3932E4956C`, 3,352,775 B
- 실제 배포 때 같은 입력이면 같은 해시가 나와야 한다. 다르면 원인을 확인하기 전까지 교체하지 않는다.

## 2. 교체 (앱 종료 후)
```powershell
Get-Process | Where-Object { $_.Path -like 'I:\GemmaStudio_Deployment*' -or $_.ProcessName -eq 'llama-server-shim' }   # 아무것도 없어야 함
$bk = 'I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-active-llm.16239C59'
Copy-Item $prod $bk
(Get-FileHash $bk -Algorithm SHA256).Hash   # 16239C59…
Copy-Item "$cand\app.asar" $prod -Force
(Get-FileHash $prod -Algorithm SHA256).Hash # 후보 해시와 같아야 함
(Get-ChildItem 'I:\GemmaStudio_Deployment\app\resources\app.asar.unpacked' -Recurse -File).Count   # 58
```

## 3. 배포 후 확인 (사용자가 앱 실행)
- `GemmaStudio_Data\data\backend.log`에 다음이 나타나야 한다(GLM 모드):
  `[GS-24] picked: DGX1 GLM-5.3 TP1 (:8888) (GLM-5.3-Flash, …ms)`, 그 뒤 `Remote shim spawn … -> http://192.168.0.70:8888` 또는 `[GS-LLM] active upstream: http://192.168.0.70:8888 (GLM-5.3-Flash)`.
- 상단 상태: `DGX Spark 연결됨 · GLM-5.3-Flash · 직접 연결 192.168.0.70:8888`. 호스트 버튼: `DGX 자동 · GLM-5.3-Flash`.
- `_dgx_work\shim\_shim.log` 최근 줄에 `http://192.168.0.70:8888` 상류로 `REQ POST /v1/chat/completions`가 성공.
- 짧은 한국어 프롬프트 1개를 Anima 변환(생성은 하지 않아도 됨) → 변환 성공.
- 수동 고정 확인(선택): 호스트 목록에서 `DGX1 Qwen (:8000)` 고정 → GLM 모드에서는 연결 없음으로 표시되고 GLM으로 넘어가지 않아야 한다 → `자동`으로 되돌린다.
- Qwen 복귀 확인: 다음에 DCC에서 Qwen으로 바꿨을 때 앱 재시작 없이 약 8–30 s 안에 `SSH 터널 :18000`(또는 `:18040`)으로 다시 연결되는지 본다.

## 4. 롤백 (앱 종료 후)
```powershell
Copy-Item 'I:\GemmaStudio_Deployment\_dgx_work\backup\app.asar.pre-active-llm.16239C59' 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Force
(Get-FileHash 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Algorithm SHA256).Hash   # 16239C59…
```
`dgx-remote.json`: 새 버전이 GLM을 고르면 `directUrl`이 들어간다. 예전 버전은 이 필드를 무시하고 `tunnelPort 0`이면 18000을 쓰므로 롤백 후에도 동작한다. 원래 값으로 되돌리려면 교체 전 파일을 같이 보관한다(1단계에서 `Copy-Item I:\GemmaStudio_Deployment\_dgx_work\dgx-remote.json "$cand\dgx-remote.json.before"` 추가).

## 5. 위험과 대응
| 위험 | 대응 |
|---|---|
| `Start-GemmaStudio-DGX.ps1`로 띄운 외부 셰임이 46454를 차지 | 앱이 셰임을 바꾸지 못해 GLM에 닿지 않는다(GS-06). 배포 확인은 `GemmaStudio.exe`로 실행 |
| 기존 테스트 실패 3건(GS-08) | 현재 운영에도 있는 실패. 이번 배포로 늘지 않음 |
| 이미 열린 창 | 교체 전에 앱을 완전히 종료하므로 해당 없음 |
| GS-24 시작 시 실제 추론 1회(8토큰)를 후보마다 보냄 | 기존 동작. GLM에도 1회 추가된다 |
