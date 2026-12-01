# GemmaStudio → DGX Spark Qwen 원격 추론 전환

작성일: 2026-10-31
대상: `I:\GemmaStudio_Deployment`

---

## 1. 무엇이 바뀌었나

| 항목 | 변경 전 | 변경 후 |
|---|---|---|
| LLM 위치 | Windows 로컬 (Gemma4 17.3GB GGUF) | DGX Spark vLLM (Qwen3.8-Flash-Next NVFP4) |
| Windows RAM | 약 18~20 GB (모델 상주) | **약 0.6 GB** (Electron UI만) |
| 추론 엔진 | 로컬 `llama-server.exe` | DGX `vllm serve` (127.0.0.1:8000) |
| 앱이 보는 주소 | `127.0.0.1:46454` (로컬) | `127.0.0.1:46454` (동일) → 프록시 → SSH 터널 18000 |
| 앱 코드 수정 | — | **없음** (원본 asar 그대로) |
| 로컬 Gemma4 파일 | 17.25 GB | **삭제됨** (2026-10-31) |

핵심: **앱은 전혀 수정하지 않았습니다.** 앱이 기동 시 `/health`를 먼저 확인하고 이미 응답하면
모델을 로드하지 않는 구조(`main.js` `startBackend()`)를 이용해, 46454에 호환 프록시를 먼저 띄웁니다.

> **UI 표기 변경 완료 (2026-10-31).**
> 사이드바 `Qwen 3.8 Flash Next`, 채팅창 `Qwen(DGX)에게 메시지 보내기`,
> 설정 `Qwen (DGX) 런타임` 으로 교체했습니다. 설정의 "준비됨"은 shim의 `/health` 응답,
> 즉 "추론 서버 연결됨"을 뜻합니다.

> **중요 — `ELECTRON_RUN_AS_NODE` 환경변수**
> 이 값이 `1`인 셸에서 앱을 실행하면 Electron이 Node 모드로 동작해 창이 뜨지 않고 즉시 종료됩니다
> (`bad option:` 메시지만 출력). 런처는 시작 시 이 변수를 자동으로 제거합니다.
> 자동화/스크립트에서 직접 실행할 때도 반드시 제거하세요.

---

## 2. 구조

```
GemmaStudio.exe (Go 런처, 1.8MB)          ← 원본 NSIS 대체
 └─ app\Gemma Studio Deployment.exe (Electron 38.8.6)
      └─ HTTP → 127.0.0.1:46454
           └─ llama-server-shim.exe  (Go, 6.7MB)   ← 로컬 llama-server 대체
                └─ HTTP → 127.0.0.1:18000
                     └─ SSH 터널 → DGX 127.0.0.1:8000
                          └─ vLLM 0.30.0 / Qwen3.8-Flash-Next-Uncensored-NVFP4
```

원본 `GemmaStudio.exe`(NSIS)는 `GemmaStudio.nsis.exe`로 백업했습니다.
새 런처는 매번 `%TEMP%`에 341MB를 푸는 대신 `app\` 폴더에서 바로 실행하므로
시작이 빠르고 임시 폴더가 쌓이지 않습니다.

---

## 3. 사용법

### 실행
```powershell
I:\GemmaStudio_Deployment\_dgx_work\Start-GemmaStudio-DGX.ps1
```
순서대로: SSH 터널 확인/생성 → DGX 모델 확인 → shim 기동 → GemmaStudio 실행 → 상태 출력

### 상태 확인
```powershell
I:\GemmaStudio_Deployment\_dgx_work\Start-GemmaStudio-DGX.ps1 -Status
```

### 종료
```powershell
I:\GemmaStudio_Deployment\_dgx_work\Start-GemmaStudio-DGX.ps1 -Stop
```
GemmaStudio와 shim을 종료합니다. SSH 터널은 재실행 속도를 위해 유지됩니다.

---

## 4. 앱이 사용하는 엔드포인트 (Phase 1 REA 분석 결과)

REA로 `app.asar`를 추출해 확인한 실제 호출 목록입니다. **llama.cpp 전용 엔드포인트는 쓰지 않습니다.**

| 엔드포인트 | 용도 | vLLM 지원 | shim 처리 |
|---|---|---|---|
| `GET /health` | 기동 준비 확인 | ❌ 200이지만 형식 다름 | 자체 응답 `{"status":"ok"}` |
| `GET /v1/models` | 모델 목록 | ✅ | 그대로 프록시 |
| `POST /v1/chat/completions` | 채팅 (스트리밍) | ✅ | 모델명 재작성 후 프록시 |
| `GET /props` | (미사용) | ❌ 404 | 호환 스텁 제공 |
| `POST /completion` | (미사용, 번역 구현) | ❌ 404 | `/v1/completions`로 변환 |

### shim이 하는 일
1. **모델명 재작성** — 앱은 `G4-MeroMero-26B-...gguf`를 보내지만 vLLM은 모델명이 다르면 404를 반환합니다. shim이 DGX 모델 ID로 치환합니다.
2. **llama.cpp 전용 필드 제거** — `cache_prompt`, `n_keep`, `mirostat` 등. 400 응답 시 자동 재시도.
3. **`n_predict` → `max_tokens`** 변환.
4. **SSE 스트리밍** 그대로 통과 (버퍼링 없이 flush).
5. **DGX 다운 시 503 JSON** 반환 — 앱은 크래시하지 않고 오류 메시지만 표시.

---

## 5. 검증 결과

| # | 검증 기준 | 결과 | 근거 |
|---|---|---|---|
| 1 | GemmaStudio 정상 실행 | ✅ | Electron 프로세스 6개, 창 표시 |
| 2 | 기존 기능 유지 | ✅ | UI/채팅/대화제목 생성 모두 동작 |
| 3 | 로컬 Gemma4 미로드 | ✅ | `llama-server.exe` 프로세스 0개 |
| 4 | DGX Qwen으로 추론 전달 | ✅ | shim 로그에 요청+모델명 재작성 기록 |
| 5 | 스트리밍 정상 | ✅ | 토큰 단위 SSE 수신 확인 |
| 6 | DGX 단절 시 앱 생존 | ✅ | upstream 차단 상태에서 6개 프로세스 유지 |
| 7 | RAM 절감 | ✅ | 18~20GB → 0.6GB |

---

## 6. 원본 보존 및 복원

| 파일 | 원본 SHA-256 | 현재 상태 |
|---|---|---|
| `GemmaStudio.nsis.exe` (원본 NSIS) | `2441710BB6F6E29020FAFA86F039A566D6DF0E37BFE1C7BA096F7F8DF3E6C347` | 백업으로 보존 |
| `app\resources\app.asar.orig` | 원본 asar (1,184,012 bytes) | 백업으로 보존 |
| `GemmaStudio_Data\runtime\llama\llama-server.exe` | `23F1FA1F7FC673768B10FBA736E3BC34BA6AE03187F94C37EB70D9699617EE9D` | 미수정 |
| `GemmaStudio_Data\data\settings.json` | `3DC1E8BCBD52DE29604CAC438B49D4D40FF3C3A2F2F70313C0E1C91F9A6FF36C` | 미수정 |

**복원 방법 (원래 UI/동작으로)**
```powershell
Copy-Item 'I:\GemmaStudio_Deployment\GemmaStudio.nsis.exe' 'I:\GemmaStudio_Deployment\GemmaStudio.exe' -Force
Copy-Item 'I:\GemmaStudio_Deployment\app\resources\app.asar.orig' 'I:\GemmaStudio_Deployment\app\resources\app.asar' -Force
```

### UI 표기 변경 내역

| 위치 | 변경 전 | 변경 후 |
|---|---|---|
| 사이드바 모델 라벨 | `Gemma 4 26B-A4B` | `Qwen 3.8 Flash Next` |
| 사이드바 아바타 | `G4` | `Q` |
| 채팅 입력창 placeholder | `Gemma에게 메시지 보내기` | `Qwen(DGX)에게 메시지 보내기` |
| 설정 제목 | `Gemma 4 런타임` | `Qwen (DGX) 런타임` |
| 설정 설명 | `로컬 모델의 실행 방식과...` | `DGX Spark 원격 모델의 연결과...` |

수정 파일은 `app.asar` 내부의 `src/index.html`, `src/renderer.js` 두 개뿐이며,
원본 asar의 `unpacked` 엔트리 58개는 그대로 유지했습니다.

> 참고: `GemmaStudio.nsis.exe`(원본 설치본)를 다시 실행하면 예전 UI로 되돌아갑니다.

---

## 7. 문제 해결

**"포트 46454 을 다른 프로세스가 사용 중"**
→ GemmaStudio를 완전히 종료한 뒤 다시 실행하세요. 또는 `Stop-Process -Name 'Gemma Studio Deployment' -Force`

**"DGX Qwen 서버가 응답하지 않습니다"**
→ DGX에서 서비스 확인:
```bash
ssh -i ~/.ssh/id_ed25519_dgx1 a2katsu2@192.168.0.70 'systemctl status qwen-dgx.service'
```

**응답이 느림**
→ DGX vLLM은 현재 `--max-model-len 131072`로 설정되어 있습니다. 짧은 대화 위주라면 DGX 쪽
`--max-model-len 32768`로 낮추면 KV 캐시 메모리가 줄어 속도가 개선됩니다.

**로컬 Gemma4로 되돌리기**
→ 로컬 모델 파일을 삭제했으므로 되돌리려면 재다운로드가 필요합니다.
(앱 상단 **모델 다운로드**에서 `chat-gemma4` 선택)

---

## 8. 삭제된 파일 (2026-10-31)

**GemmaStudio 로컬 Gemma4**

| 크기 | 파일 | 비고 |
|---|---|---|
| 16.14 GB | `GemmaStudio_Data\models\G4-MeroMero-...-Q4_K_M.gguf` | 삭제 |
| 1.11 GB | `GemmaStudio_Data\models\G4-MeroMero-...-mmproj-BF16.gguf` | 삭제 |
| **17.25 GB** | 합계 (I: 여유 149.6 → 166.9 GB) | |

**Ollama gemma4** (사용자 요청으로 추가 삭제)

| 크기 | 모델 | 비고 |
|---|---|---|
| 7.04 GB | `gemma4:12b` | 매니페스트 + 전용 blob 삭제 |
| 16.75 GB | `gemma4:26b` | 동일 |
| 18.50 GB | `gemma4:31b` | 동일 |
| **42.29 GB** | 합계 (C: 여유 414.8 → 457.1 GB) | |

공유 blob(qwen3.5·ornith와 겹치는 것)은 건드리지 않았고, 삭제 후
`qwen3.5:9b`, `qwen3.5:35b`, `ornith-1.5:9b`, `Ornith-1.5-9B-uncensored`가 정상 유지됨을 API로 확인했습니다.

**보존한 것**
- `models\wd-swinv2-v2\` (434MB ONNX 태거) — 빠른 이미지 분석에 계속 사용
- Ollama의 다른 모델 4종 (약 27.8GB)

**삭제 후 영향**
- `settings.json`의 `modelPath`는 삭제된 경로를 가리키지만, shim이 `/health`에 응답하는 한
  앱은 로컬 모델을 찾지 않습니다. shim이 없을 때는 `모델 파일이 없습니다` 상태를 표시하고
  크래시하지 않습니다(`main.js` `startBackend()`).
- 로컬 폴백은 사라졌으므로 DGX가 꺼져 있으면 채팅은 불가합니다(앱은 정상 동작).

---

## 9. 알려진 제약

- **이미지 분석(비전)**: 기존 로컬 Gemma4의 `mmproj`(비전 프로젝터)를 사용하던 기능입니다.
  DGX Qwen은 텍스트 전용으로 서빙 중이므로 **상세 이미지 분석은 동작하지 않습니다.**
  빠른 이미지 분석(WD SwinV2 태거)은 로컬 ONNX로 계속 동작합니다.
- **Comic Director**: 앱 내부에서 로컬 Gemma를 직접 기동하는 경로가 있어, 사용 시 로컬 모델이
  로드될 수 있습니다. (일반 채팅과 무관)
- **DGX 재부팅 시**: SSH 터널이 끊깁니다. 런처를 다시 실행하면 자동 복구됩니다.

---

## 10. 웹 리서치: Tavily 추가 (2026-10-31)

기존에는 DuckDuckGo HTML 스크래핑(키 불필요)과 SearXNG(자체 서버) 두 가지만 지원했습니다.
검색은 **모델이 아니라 앱(main.js)이 수행**하고, 결과 텍스트를 system 프롬프트에 넣어
모델이 요약·인용하게 하는 구조입니다.

### 추가된 것

| 항목 | 내용 |
|---|---|
| 엔진 | **Tavily** (`https://api.tavily.com/search`) |
| 설정 UI | 웹 검색 라디오 3번째 + API 키 입력칸(`#tavilyApiKeyInput`) |
| 저장 위치 | `settings.json` 의 `tavilyApiKey` (평문) |
| 요청 옵션 | `search_depth: basic`, `include_raw_content: true`, `max_results: 5` |

### 기존 대비 개선점

- **페이지 수집 단계 제거** — 기존에는 결과 상위 4개를 각각 `fetchReadablePage` 로 긁었으나,
  Tavily가 `raw_content`(본문)를 함께 주므로 추가 요청이 필요 없습니다.
- Tavily가 LLM용으로 정리한 `content` 를 스니펫으로 사용해 잡음이 적습니다.
- 결과는 기존과 동일하게 **상위 4개**만 프롬프트에 들어갑니다(토큰 사용량 유지).

### 수정 파일

`src/main.js`(함수·기본값·분기), `src/index.html`(설정 UI), `src/renderer.js`(로드·저장·토글).

### 사용법

1. https://tavily.com 에서 API 키 발급 (무료 월 1,000회)
2. GemmaStudio → 설정 → 웹 검색 → **Tavily** 선택
3. `tvly-...` 키 입력 → 저장하고 적용
4. 키가 없으면 검색 시 "Tavily API 키를 설정에 입력해 주세요." 오류가 납니다.

### 주의

- 키는 `GemmaStudio_Data\data\settings.json` 에 **평문 저장**됩니다.
  이 파일을 공유/백업하면 키도 함께 노출됩니다.
- Tavily 장애 시 자동 폴백은 없습니다(기존 DDG 폴백은 이미지 검색에만 해당).
  필요하면 설정에서 DuckDuckGo로 되돌리면 됩니다.

---

## 변경 이력 (2026-10-31)

### 1) 설정 화면이 삭제된 로컬 GGUF 를 표시하던 문제

로컬 추론 엔진과 GGUF 를 제거한 뒤에도 설정 창은 `settings.json` 에 남아 있던
`G4-MeroMero-26B-...-Q4_K_M.gguf` 경로와 `중지됨` 상태를 그대로 보여 주었습니다.
원인은 앱의 상태 머신이 **로컬 llama-server 프로세스** 기준이었기 때문입니다
(`llama-server.exe` 와 모델 파일이 없으니 `stopped`/`missing` 에 머묾).

수정 내용:

- `src/main.js`
  - `REMOTE_INFERENCE` 플래그와 `remoteInfo` 상태 추가, `probeRemote()` 로
    셰임의 `/health` + `/v1/models` 를 확인해 **실제 서빙 중인 모델 ID** 를 읽습니다.
  - `backendStatus()` 가 상태를 연결 여부에서 파생: `ready` / `loading` / `offline`.
  - `startBackend()` 는 로컬 파일 검사 대신 DGX 연결을 확인합니다.
  - `stopBackend()`/`restartBackend()` 가 더 이상 `중지됨` 으로 떨어뜨리지 않습니다.
  - `scheduleRemoteReconnect()` 로 8초(끊김)/20초(정상) 주기 재연결을 수행하므로
    터널이 끊겼다 살아나면 **사용자 조작 없이 자동 복구**됩니다.
  - 존재하지 않는 `settings.modelPath` 를 기동 시 1회 정리합니다.
  - `chat-gemma4` / `chat-vision` 을 다운로드 목록에서 제외하고 `vision` 기능을 제거
    (원격 vLLM 은 비전 미지원). `chat` 기능의 준비 상태는 DGX 연결 여부를 따릅니다.
- `src/renderer.js`
  - 상태 라벨: `연결됨` / `연결 중` / `DGX 오프라인`.
  - 설정 카드에 `DGX Spark 연결됨 · <모델 ID> · http://127.0.0.1:46454` 표시.
  - 모델 경로 입력을 읽기 전용 원격 모델 ID 표시로 교체, `찾기` → `복사`.
  - `모델 다시 시작` → `DGX 연결 다시 확인`.
  - 오프라인 배너 추가(누르면 즉시 재확인).
  - 어시스턴트 표시 이름/아바타 `Gemma`/`G` → `Qwen`/`Q`.
- `src/index.html`
  - 컨텍스트·GPU 레이어·CPU 스레드는 원격 추론에서 의미가 없으므로 비활성화하고
    안내 문구를 DGX 기준으로 교체(원격 컨텍스트 131,072 토큰).

### 2) 스트리밍 요청이 간헐적으로 `EOF` 로 실패하던 문제

증상: `추론 서버 오류 (503): DGX Spark 연결 실패: ... /v1/chat/completions: EOF`
(비스트리밍은 정상, 스트리밍만 간헐 실패)

원인: vLLM 은 uvicorn 위에서 동작하며 기본 keep-alive 유휴 한도가 약 5초입니다.
셰임의 커넥션 풀은 90초까지 소켓을 재사용했기 때문에, **5초 이상 쉰 뒤의 첫 요청**
이 서버가 이미 닫은 소켓으로 나가 `EOF` 가 났습니다. 또 셰임이 정규화 전 원본
payload 를 먼저 보내고 실패 시 503 으로 끝나, 재시도 경로를 타지 못했습니다.

수정 (`shim/main.go`):

- `IdleConnTimeout` 90초 → **3초** (uvicorn 유휴 한도보다 짧게).
- `sendUpstream()` 추가: `EOF` / connection reset / broken pipe 등 연결성 오류를
  최대 3회(200ms·400ms 백오프) 재시도. 클라이언트에 아직 아무 바이트도 쓰지 않은
  시점이므로 안전합니다.
- `proxy()` 를 **정규화 후 1회 전송** 구조로 변경(기존에는 원본 전송 → 정규화 재전송
  으로 낭비 + 첫 실패 시 503). 400 응답 시 필드 제거 재시도는 유지.
- SSE 중계부를 `relay()` 로 분리.

검증: 7초 간격 스트리밍 요청 6/6 성공(수정 전 동일 조건에서 간헐 EOF),
앱 채팅 2회 연속 정상 응답.

### 3) 진단 도구

- `probe-ui.js` / `probe-read.js` — Electron 메인 프로세스 인스펙터(`--inspect=9229`)
  경유로 렌더러 DOM 을 읽어 설정 화면 표시를 검증합니다.
- `probe-chat.js` — 앱의 실제 채팅 경로로 메시지를 보내 응답을 확인합니다.
- `verify-asar.js` — 재패킹된 `app.asar` 의 파일 해시가 소스와 일치하는지 검사합니다.

사용 예:
```
node _dgx_work\probe-ui.js 9229
node _dgx_work\probe-chat.js 9229 "안녕하세요"
node _dgx_work\verify-asar.js app\resources\app.asar _dgx_work\asar2
```

롤백 자산: `app\resources\app.asar.orig`(최초 원본), `app\resources\app.asar.prev`
(직전 빌드), `_dgx_work\shim\llama-server-shim.pre-retry.exe`(재시도 로직 이전 셰임).

### 4) 프롬프트 변환 결과 인스펙터 (Creator 하단 탭)

자연어 요청이 각 모델 지침에 맞는 영문 프롬프트로 **어떻게** 바뀌었는지 확인할 수 있는
패널을 Creator 화면 하단에 추가했습니다. 생성 버튼 아래, 페이지 푸터 위에 붙습니다.

구성:

- 헤더: `프롬프트 변환 결과` + 마지막 변환 시각 + `복사` / `기록 지우기`,
  헤더를 누르면 접기/펼치기(▾).
- 모델 탭: **Real · Anima · QWEN · MOSS · H3**. 결과가 있는 탭에는 점이 표시되고,
  방금 변환한 모델 탭으로 자동 전환됩니다. 빈 탭을 직접 고르면 그 탭이 유지되며
  "○○ 변환 기록이 없습니다" 안내가 나옵니다.
- 본문: `입력한 자연어` / `변환된 영문 프롬프트`(+ 변환 방식 배지) /
  `네거티브 프롬프트` / `오디오 프롬프트`(H3 전용).
- 메타: 모델 · 적용 지침 · 수위 · 충실도 · 방식 · 글자 수.

변환 방식 배지는 다음을 구분합니다:

| 배지 | 의미 |
|---|---|
| 모델 변환 | DGX Qwen 이 실제로 지침에 맞게 재작성 (`via: llm`) |
| 원문 사용 · JSON 파싱 실패 | 응답에서 JSON 을 못 뽑아 원문 유지 (`text`) |
| DGX 오프라인 / 변환 실패 · 대체 프롬프트 | 폴백 프롬프트 사용 (`offline` / `error`) |
| 자동 변환 꺼짐 · 입력 그대로 | 액션바 토글이 꺼져 있어 손으로 쓴 태그를 그대로 전송 (`manual`) |

구현:

- `main.js` — `expandCreatorPrompt()` 가 `conversion` 메타(`via`, `safety`,
  `fidelity`, `profile.label|guidance`, `at`)를 함께 반환합니다. 기존 반환 필드는
  그대로라 호출부 호환성은 유지됩니다.
- `renderer.js` — `recordPromptConversion()` / `renderPromptInspector()` 추가.
  `executeCreatorCommand`(채팅 경로)와 `startCreatorGeneration`(생성 버튼 경로) 양쪽에서
  호출되며, 기록은 `localStorage` 의 `gemma-studio-prompt-conversions` 에 모델별
  1건씩 저장되어 앱을 다시 열어도 남습니다.
- `index.html` / `styles.css` — `.cpi` 패널. 작업 영역이 밀려 겹치지 않도록
  `.creator-studio-main` 에 `overflow: hidden`, 미리보기 열에 `overflow-y: auto` 를
  추가하고 본문 높이를 `min(22vh, 208px)` 로 제한했습니다(스크롤).

검증: DGX 실변환으로 Real 295자 · Anima 229자 · Qwen 914자 생성 확인, 탭 전환/접기/
복사/기록 지우기 동작 확인, Anima 안전 태그 제거 후 `, ,` 중복 쉼표 정리 확인.
진단 도구는 `probe-inspector.js`(변환+스크린샷), `probe-inspector-actions.js`(탭·복사·지우기),
`verify-inspector-wiring.js`(배포된 asar 에서 호출 순서 검사) 입니다.

### 5) 연결 끊김 원인 표시 + 앱 자체 복구

증상: 몇 시간 뒤 설정 창이 `DGX 오프라인` 이 되고 모델 경로 칸이 비어 있었습니다.

원인은 두 가지였습니다.

1. **셰임(46454) 프로세스가 사라짐.** SSH 터널과 DGX 는 멀쩡했고 셰임만 죽어 있었습니다.
   셰임은 런처 스크립트로만 기동되던 구조라, 한 번 죽으면 스크립트를 다시 돌리기 전까지
   복구되지 않았습니다.
2. **`/health` 만 보고 연결됨으로 판단.** 셰임의 `/health` 는 정적 스텁이라 DGX 가 죽어도
   `{"status":"ok"}` 를 돌려줍니다. 그래서 터널이 끊겨도 화면에는 `연결됨` 으로 보였습니다.
3. 모델 경로 칸은 `remoteInfo.model` 이 메모리에만 있어서, 오프라인 상태로 앱을 켜면
   빈 칸이 되었습니다.

수정:

- `probeRemote()` 를 2단계로 변경 — `/health`(셰임 생존) **그리고** `/v1/models`(DGX 도달)
  가 모두 성공해야 `연결됨`. 실패 시 `remoteInfo.shim` 으로 어느 구간이 죽었는지 구분해
  `DGX 응답 없음 · SSH 터널(127.0.0.1:18000)을 확인하세요` 처럼 표시합니다.
- `ensureRemoteShim()` — 셰임이 없으면 앱이 직접 `llama-server-shim.exe` 를 기동합니다.
- `ensureRemoteTunnel()` — 터널 포트가 닫혀 있으면 앱이 직접 `ssh -L` 을 엽니다.
  접속 정보는 `_dgx_work\dgx-remote.json`(키 경로만, 비밀값 없음)에서 읽습니다.
- `recoverRemote()` — 끊김 감지 시 셰임 → 터널 순서로 되살리고 재확인.
  `startBackend()`, `scheduleRemoteReconnect()`(8초 주기), `backend:status`(설정 창 열 때)
  세 경로에서 호출됩니다.
- 마지막 모델 ID를 `GemmaStudio_Data\data\remote-model.json` 에 저장 → 오프라인이어도
  설정 창에 모델 ID가 남고, ID가 아예 없을 때는 placeholder 로 안내합니다.

실측:

| 시나리오 | 결과 |
|---|---|
| 셰임만 죽인 뒤 앱 실행 | 2초 만에 앱이 셰임을 직접 기동, `연결됨` |
| 앱 실행 중 셰임 강제 종료 | 8~12초 내 자동 복구 |
| 앱 실행 중 SSH 터널만 강제 종료 | `DGX 응답 없음 · SSH 터널(…)` 표시 → 12~14초 내 앱이 터널 재생성 후 `연결됨` |
| 오프라인 상태 UI | 모델 ID는 캐시에서 유지, 채팅 기능은 `연결 안 됨` |

진단: `GemmaStudio_Data\data\backend.log` 에 `Remote shim spawn:` / `Remote tunnel spawn:`
기록이 남습니다.