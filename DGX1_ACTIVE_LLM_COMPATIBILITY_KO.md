# DGX1 활성 LLM 호환성 — GemmaStudio (2026-12-14)

대상: 운영 ASAR과 같은 소스 `c6e2b4b`(`feat/half4k-single-row-cross-model-p4`, 미push)에서 분기한 격리 작업 트리
`C:\Users\a4jud\.codex\worktrees\studio-glm-autoconnect\gemmastudio`, 브랜치 `fix/active-llm-autoconnect-20261214`.
운영 ASAR·EXE 교체, 운영 설정(`_dgx_work\dgx-remote.json`) 변경, Spark LLM 전환은 하지 않았다.

등급: **실장비** / **모의** / **정적** / **미검증**.

## 1. 원인

### 확인된 사실 (Observation)

| # | 사실 | 근거 | 등급 |
|---|---|---|---|
| O1 | DCC: Spark 1 `mode=GLM`, GLM `192.168.0.70:8888` `GLM-5.3-Flash`, Qwen 오프라인 | `GET /control/api/llm-mode` | 실장비 |
| O2 | GLM은 DGX1 LAN 주소에만 바인드. DGX1 내부 `127.0.0.1:8888`·`:8000`·`:8020` 모두 연결 실패 | DGX1 `ss`, `curl` | 실장비 |
| O3 | OpenCode는 `http://192.168.0.70:8888/v1`에 직접 연결 | `opencode.json` `dgx1-glm` | 정적(설정) |
| O4 | 앱 로그 `2026-12-13T15:15:30Z [GS-24] no alive DGX host - keep current config`, 이어서 `Remote tunnel spawn … 127.0.0.1:18040 -> 8000` (GLM 전환 직후) | `GemmaStudio_Data\data\backend.log` | 실장비 |
| O5 | 셰임 로그 `2026-12-14T00:35~00:37 KST`: `GET/POST http://127.0.0.1:18020/… forcibly closed` 반복, 사용자 `POST /v1/chat/completions` 실패 | `_dgx_work\shim\_shim.log` | 실장비 |
| O6 | 셰임(`shim/main.go`)은 `127.0.0.1:18020`, `:18000`만 시도하고 `dgx-remote.json`의 `tunnelPort`(18040)를 읽지 않는다. 18000·18020은 Windows `dgx1-tunnel.ps1`이 DGX1 loopback `:8000`·`:8020`으로 연다 | 소스, `~\.ssh\dgx1-tunnel.ps1`, `netstat` | 정적 + 실장비 |
| O7 | GS-24 후보 중 `GLM5.3-Cluster`는 실제로 DGX1 **:8000**(Qwen 포트)을 가리킨다. 로그에도 `picked: GLM5.3-Cluster (DevelopingDad/Qwen3.8-…)` | `main.js` `GS24_CANDIDATES`, `backend.log` | 정적 + 실장비 |
| O8 | GLM은 앱이 보내는 `reasoning_effort:"none"`, 앱의 모델 ID(`remote-qwen` 포함), `max_tokens`, `json_object`를 받아 정상 응답 | 직접 요청 | 실장비 |

### 원인 (확정)

1. **GLM 경로 없음 (P1)**: GS-24 후보·셰임 후보 어디에도 DGX1 LAN `:8888`이 없다. 모든 경로가 SSH 터널 → DGX1 loopback인데, GLM은 loopback에서 듣지 않는다(O2, O6, O7). 그래서 GLM 전환 직후 "살아 있는 호스트 없음"이 되고 예전 설정을 유지한다(O4).
2. **GS-24 선택이 실제 요청 경로에 반영되지 않음 (P1)**: 앱이 연 터널(18040)을 셰임이 쓰지 않는다. 셰임은 자체적으로 18020 → 18000만 시도한다(O5, O6). GS-24 선택은 표시용이었다.
3. **표시·캐시 키의 모델 ID가 늦게 갱신 (P2)**: `gs20ActiveModel()`은 연결이 끊긴 상태에서도 마지막 모델 ID(`remoteInfo.model`)를 먼저 돌려준다. 같은 포트에서 Qwen3.8 ↔ Qwen4가 바뀌면 최대 20 s 동안 이전 ID로 변환 캐시 키(`writerIdentity`)를 만든다.
4. **셰임 교체 시 exit 경쟁 (P2)**: `remoteShimProcess.on('exit', () => remoteShimProcess = null)`이 교체 후 늦게 오는 이전 셰임의 exit에도 실행돼 새 셰임 참조를 지운다(`dgxhost:select` 경로에 이미 있던 잠재 결함).

### 원인 아님 (확인)

`reasoning_effort:'none'`, 모델 ID, `max_tokens`, JSON 형식(O8). 변환 캐시는 이미 `writerIdentity`(모델 ID)를 키에 넣는다(`PromptContract.makeConversionKey`).

## 2. 수정 (커밋 대상)

| 위치 (`asar_live/src`) | 변경 |
|---|---|
| `main.js` `GS24_CANDIDATES` | `:8000` 후보를 `dgx1-qwen`("DGX1 Qwen (:8000)")으로 바로잡고, `glm` 후보를 GLM TP1 `remotePort 8888`, `directUrl http://192.168.0.70:8888`(터널 없음)로 교체 |
| `main.js` `gs24ProbeDirect` | LAN 후보는 ssh+curl 대신 PC에서 직접 같은 방식(모델 목록 + 8토큰 추론)으로 측정 |
| `main.js` `activeUpstreamCandidates` / `resolveActiveUpstream` | 설정 대상 → (자동 모드만) 18000·18020·18040 터널 → GLM LAN 순으로 `/v1/models`를 묻고 모델을 서빙하는 첫 엔드포인트를 고른다. 수동 고정(`autoSelect:false`)은 고정 대상만 |
| `main.js` `recoverRemote` | 셰임의 상류가 응답하지 않을 때만 활성 엔드포인트를 다시 찾아 셰임을 `GEMMASTUDIO_DGX_UPSTREAM`으로 재기동(앱 재시작 없음, 진행 중 요청을 끊지 않음) |
| `main.js` `ensureRemoteShim` / `pinnedUpstream` | 셰임에 상류를 명시해 전달, 수동 고정이면 고정 대상만. exit 경쟁 수정 |
| `main.js` `remoteTunnelSpec` / `ensureRemoteTunnel` | 직접(LAN) 대상은 터널을 열지 않는다. 자동 모드에서는 복귀 대비로 Qwen 터널(18040→8000)만 유지 |
| `main.js` `gs20ActiveModel` | 최근 10 s 안에 연결이 확인된 경우에만 기억된 모델 ID 사용, 아니면 즉시 조회 |
| `main.js` `backendStatus`, `dgxhost:list` | 상태 문구에 연결 경로(`SSH 터널 :18000` / `직접 연결 192.168.0.70:8888`), `active` 모델·경로 제공 |
| `renderer.js` GS-34 버튼 | 자동 모드에서 `DGX 자동 · <모델>`과 툴팁(모델·경로, 없으면 이유). IPC만 15 s 간격 갱신(추가 SSH·네트워크 폴링 없음) |
| `tests/prompt/gs-active-llm-autoconnect.test.cjs` | 회귀 8건(가짜 서버·VM, 실제 터널 포트 미사용) |

변경하지 않은 것: Go 셰임 바이너리·소스, `dgx-remote.json`, Windows 터널 작업, DCC, Style DNA, 프롬프트 변환 로직, `reasoning_effort` 등 요청 파라미터.

## 3. 검증

| 항목 | 결과 | 등급 |
|---|---|---|
| 새 회귀 테스트 8건 | 통과 | 모의 |
| `asar_live/tests/prompt` 전체 38개 파일: 기준(`c6e2b4b`)과 수정본의 통과·실패가 파일별로 동일. 기존 실패 3건(`gs108-entry` 작가 이스케이프, `gs108-mossyume-tagsearch-v110` `renderCreatorTabLoras is not defined`, `gs108-r-regression` R3 따옴표) | 회귀 없음 | 모의 |
| `node --check` main/renderer | 통과 | 정적 |
| PC → GLM LAN 직접 요청(앱과 같은 페이로드 형식) | 성공 | 실장비 |
| Electron 앱 실행 상태에서 GLM 자동 연결·셰임 재기동 | 미실행(운영 데이터·프로필 보호, 배포 금지) | 미검증 |
| Qwen 복귀 후 자동 재연결 | 가짜 서버로만 | 모의 |

## 4. 기능 × LLM 매트릭스

| 기능 | Qwen3.8 (:8000) | Qwen4 (:8000) | GLM-5.3 TP1 (:8888) |
|---|---|---|---|
| 한국어 → 모델별 프롬프트(Anima/Real/Qwen/MOSS/Ming) | 기존 운영 경로(로그상 사용 이력) | 기존(로그상 사용 이력) | **운영: 실패(O4·O5)** / 수정본: 요청 형식 호환 확인, 앱 경로 미검증 |
| Anima 태그 정규화 | 기존 | 기존 | 모델 무관(후처리). 품질 미검증 |
| 이미지 분석(채팅 Vision) | 미검증 | 미검증 | API 수준 지원(합성 이미지) / 앱 경로 미검증 |
| 구조화 JSON(Ming 등) | 기존 | 기존 | `json_object` 지원(실장비 API) |
| Style DNA 새 분석 | 미지원(Qwen4 전용 서비스) | 설계 경로 | **미지원**: DGX1 분석 서비스가 `ANALYZER_UNAVAILABLE`로 차단. 저장 JSON·오프라인 컴파일 유지 |
| 모델 변경 후 자동 연결 | 모의 | 모의 | 모의 |
| 오프라인·복구(앱 재시작 없음) | 모의 | 모의 | 모의 |

품질 A/B(같은 시드·해상도·샘플러로 생성 비교)는 GPU 생성과 모델 전환이 필요해 하지 않았다.

## 5. 남은 위험·한계

- `Start-GemmaStudio-DGX.ps1`로 띄운 **외부 셰임**은 앱이 재기동할 수 없다. 이 경우 셰임 자체 후보(18020/18000)에 GLM이 없어 GLM에 닿지 않는다. 계획: Go 셰임 후보에 LAN GLM 추가 후 재빌드(바이너리 교체라 승인 필요).
- 자동 모드 후보 18000·18020은 Windows 터널 작업이 있어야 의미가 있다. 없으면 18040(앱 터널)과 GLM LAN만 남는다.
- GS-24 `dgx1`(→8020, 터널 18000)·`dgx2`(→DGX2 8888, 터널 18020) 후보는 Windows 터널 작업과 로컬 포트가 겹친다(`ExitOnForwardFailure`로 앱 터널 실패). 감사 보고서 GS-07.
