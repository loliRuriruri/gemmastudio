# GemmaStudio GS108 감사·수정 전달 묶음

기준일: 2026-12-02 KST

## 먼저 읽을 문서

1. `05_GS108_SOURCE_AUDIT_AND_FIX_DIRECTIVE_2026-12-02.md`: 이번 실물 검증 판정, A–F 수정 범위, 재현과 인수 조건.
2. `gs108_actual_pipeline_audit.md`: 요청·취소·최종 프롬프트·캐시·큐 기록 관찰.
3. `gs108_actual_character_audit.md`: 검색·인물 구분·한국어 조건·pilot·핀·자료 교체 관찰.
4. `gs108_actual_evidence_audit.md`: ASAR/CSV 검산 및 원문 검사 재실행.

`reference/`의 01–04는 앞선 지시서·로드맵·기술설계다. 충돌하는 최신 검증 상태와 수정 지시는 05를 우선하며, 요청과 제출 단계의 정의는 04의 정정을 따른다. 과거 문서의 후보 해시는 당시 기록이다.

## 감사 대상

- 원본 ZIP: `input/gs108-evidence-2026-12-02.zip`, 858,480바이트, SHA-256 `7b118ee70e9f23de30ea02f802c28d2475b33107e6c4b29f0d73394eb4971180`.
- 후보 ASAR: 1,986,166바이트, SHA-256 `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f`.
- 입력 ZIP은 받은 원본 바이트를 그대로 포함한다. 그 안의 후보는 감사 대상이며, 이번 감사에서 수정한 설치 후보가 아니다.
- 운영 설치본과 실행 프로세스는 접근하지 않았다. gs107 설치 상태와 그 해시는 제공 보고의 기록이다.

## 무엇을 실행했는가

원본 ASAR와 소스의 바이트 대조, 원본 47개 테스트의 Linux 재실행, 원본 함수의 Node VM 재현을 수행했다. DOM·타이머·IPC·모델·HTTP 경계는 대역이다. pilot CSV는 실제 제공 파일, 이름 사전과 FCDB 추가 자료·캐시 실패·파일 잠금은 별도 fixture다. 일부 생성 사례는 실제 `queueCreatorGraph`의 POST 직렬화까지 실행해 대역 전송에서 기록했다. Electron 설치·실행과 실제 이미지 생성은 수행하지 않았다.

제공 Windows TAP은 47 통과다. Linux 원문은 44 통과 및 `ENOENT` 3건, ZIP pilot 경로를 제공한 실행은 46 통과 및 미첨부 RS `nodes.py`로 인한 `ENOENT` 1건이다. 이 숫자는 `results/`의 TAP과 JSON에 각각 보존했다.

**재현 스크립트의 성공은 현재 결함 관측을 재현했다는 뜻이다.** 현 후보의 잘못된 동작을 단정하는 진단도 포함한다. 수정 후 합격 검사는 05와 JSON의 `expected` 값을 기준으로 별도 단정하고, 새 후보 SHA-256에 연결해야 한다. 원본 후보의 해시를 검사하는 스크립트에서 해시 검사를 삭제해 새 후보가 합격한 것으로 기록하지 않는다.

## 독립 재현: Linux 또는 WSL

묶음 루트에서 아래 경로를 실제 절대경로로 지정한다. 결과 경로는 운영 앱과 다른 빈 디렉터리를 사용한다. Python 3와 Node.js가 필요하다. 이 감사의 Node 버전은 `v24.22.3`이었다.

```bash
export GS108_EVIDENCE_ZIP=/absolute/path/to/this-pack/input/gs108-evidence-2026-12-02.zip
export GS108_AUDIT_OUTPUT=/absolute/path/to/isolated-gs108-audit

python3 repro/gs108_repro/verify_packet.py
python3 repro/gs108_repro/rerun.py unmodified
python3 repro/gs108_repro/rerun.py zip-pilot-path
node repro/gs108_repro/check_scoped_functions.cjs

export EVIDENCE_ROOT="$GS108_AUDIT_OUTPUT/evidence"
node repro/gs108_pipeline_repro.cjs "$EVIDENCE_ROOT"
node repro/character-repro/verify.cjs
```

`verify_packet.py`가 입력 ZIP을 검증하고 진단 경로에 `evidence/`와 `runtime/`을 생성한다. `rerun.py`는 Windows 절대 경로 문자열을 Linux의 격리 경로 안에서만 취급하도록 Linux/WSL로 제한했다. 노드 테스트의 종료 코드는 결과 JSON의 `status`, 통과·실패는 `counts`에서 확인한다. 설치 RS 노드를 합성해 누락된 검사를 통과시키지 않는다.

Node VM 재현 두 개는 별도로 압축 해제한 증거를 `EVIDENCE_ROOT`로 지정할 수도 있다. 캐릭터 재현의 `CANDIDATE_ASAR`는 선택 입력이다. 각 스크립트는 작업 소스가 후보의 대응 원본과 일치하는지 확인한다. 현 후보에 대한 진단이며 새 구현의 회귀 시험은 수정 기대값과 새 해시를 사용한다.

## 파일 배치

| 경로 | 내용 |
|---|---|
| 루트 05 및 감사 MD 3개 | 판정과 수정 지시, 분야별 근거 |
| `gs108_danbooru_api_reference.json` | 공식 GitHub의 고정 커밋·blob과 자동완성 행 구조 |
| `input/` | 사용자 제공 원본 증거 ZIP |
| `repro/` | 원본 검산, 원문 테스트 재실행, 함수 재현 코드 |
| `results/` | 제공 Windows TAP, 독립 Linux TAP/JSON, 관측 JSON 및 텍스트 |
| `reference/` | 이전 01–04 지시서·로드맵·기술설계 |
| `MANIFEST.json` | 이 전달 묶음 구성 파일의 크기와 SHA-256 |

자료에 기록된 임시 디렉터리와 시각은 당시 실행 기록이며 재실행 시 달라질 수 있다. `MANIFEST.json`은 자신을 제외한 구성 파일을 열거한다. 전체 ZIP 해시와 개별 파일 해시는 구분한다.

## 구현 담당자에게 전달할 문장

> 05 지시서의 A–F와 실제 재현 결과를 읽고, 현재 후보를 기준으로 확인된 연결 결함을 격리 복제본에서 수정해 주세요. 기존 보조 함수 시험과 함께 실제 생성·검색 진입점에서 기대값을 검증하고, 수정 전후 GS 원장·TAP·큐 그래프·새 후보 해시를 제출해 주세요. 운영 앱, llama 서버, 설치 ASAR, 사용자 설정과 모델은 현재 상태로 유지하고 후보 준비까지 진행해 주세요.

