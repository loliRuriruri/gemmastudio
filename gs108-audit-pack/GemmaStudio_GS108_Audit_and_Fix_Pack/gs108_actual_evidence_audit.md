# GS108 후보 증거 패킷 실물 검증

**후보 ASAR와 제공 소스 10개, 파일럿 CSV 2개는 해시와 바이트를 독립 대조했다.** Windows 제공 TAP에는 47건 통과가 기록되어 있다. 후보에서 추출한 코드와 원본 테스트를 Linux Node v24.22.3에서 실행한 결과는 44건 통과, 파일 경로 오류 3건이다. ZIP의 파일럿 데이터만 Windows 경로와 동일한 이름의 격리 디렉터리에 배치하면 46건이 통과한다. 남은 GS-10 1건은 패킷에 없는 Windows 설치의 RS `nodes.py`에 의존한다.

## 1. 후보와 증거 바이트

| 대상 | 바이트 | SHA-256 또는 결과 |
|---|---:|---|
| 원본 `gs108-evidence-2026-12-02.zip` | 858,480 | `7b118ee70e9f23de30ea02f802c28d2475b33107e6c4b29f0d73394eb4971180` |
| `candidate/app.asar.gs108-prompt-v2-candidate` | 1,986,166 | `09d44b15e7e627d1309dbab16f34c47ddf9c57e8e3663df51ee7d6bab8a2720f` |
| `data/danbooru_character.pilot.csv` | 786 | `fc2f681f0e9bf6537534d394f164f50ef35d4a1a33bc307fd37a852f3decead5` |
| `data/danbooru_artist.pilot.csv` | 284 | `4752deb9aac8863519edbed78f053d0d1d6a675a029e4f1f3e37dc88bf6f32ae` |
| character 다음 artist 순으로 원시 CSV 바이트 결합 | 1,070 | `15bf80dfb01365ed78e79865f979b7f5a727c1ec9b0f16f5df8f9946830e5921` |

ZIP 원본의 CRC 검사를 통과했다. ZIP의 Windows 백슬래시 경로를 정규화해 대조한 38개 파일은 이미 추출된 증거 디렉터리와 바이트 단위로 일치한다. ASAR는 길이 필드를 little-endian으로 파싱했다. 헤더 크기는 31,156바이트, JSON 길이는 31,147바이트, 데이터 시작 오프셋은 31,164다. 총 파일 엔트리 120개 중 62개가 내장되어 있고 58개는 `unpacked` 표시가 있다. 내장 62개는 본문 SHA-256과 블록 SHA-256 62개가 각각 헤더 `integrity`와 일치한다. 오프셋과 크기는 연속이며 마지막 파일은 ASAR 끝에서 끝난다. `unpacked` 58개는 헤더의 무결성 메타데이터만 제공된다. 해당 외부 파일 실물은 ZIP에 없다.

`source/`의 10개는 ASAR `src/`의 대응 파일과 바이트가 같다. SHA-256과 크기는 `pack-result.json`의 `sourceHashes`, `extractedOk` 및 ASAR 헤더와 모두 같다. `pack-result.json`상 추가 경로 6개의 후보 내 존재, 수정 경로 4개의 후보 측 해시와 크기, 설명 경로 5개의 후보 측 해시와 크기를 확인했다. 설명 경로 중 `prompt-extractor.js`, `qwen-workflow.js`, `moss-workflow.js`, `finev4-workflow.js`의 후보 측 해시는 `ledger/baseline.md`의 기준 기록과도 일치한다.

GS107 ASAR 원본은 ZIP에 없다. `1,857,557`바이트와 SHA-256 `3b3f25638348e58955f9015e53955ece8c1196dc810adde080956f25e2ceed37`, `114→120`, 동일 110, 추가 6, 삭제 0, 변경 4는 제공된 패킹 및 기준 기록이다. 독립 확인 범위는 후보 측 엔트리·해시·바이트와 서로 일치하는 제공 기록까지다. GS107의 전체 바이트 대조와 Windows 라이브 파일의 현재 SHA는 미확인이다.

CSV에는 캐릭터 3행과 작가 4행이 있다. 매니페스트상 요청한 작가 `ask`는 파일에 없으며 `missingPilotKeys.artist`에 표시된다. `localSha256`은 위 표의 순서와 일치하며 역순 SHA-256은 `9d7fcd9ba087e94053a82b597f4fdc6623e514a4f74624b8663577b1beb0cc23`이다. `manifest.json`과 `noob-wiki-pilot.json` 내부 매니페스트의 유일한 차이는 전자의 `missingPilotKeys`다. 리비전 `929c972dcc8aeecde42b7cd8931afe82cd864424`, 출처 파일명, 원본 해시 및 길이는 제공 기록 간 일치한다. 업스트림 CSV 본문은 이 패킷에서 독립 재해싱할 수 없다.

## 2. 47개 테스트 재실행

| 실행 | 대상 | 통과 | 실패 | 근거 |
|---|---:|---:|---:|---|
| 제공된 Windows TAP | 47 | 47 | 0 | 패킷 `tap/node-test-prompt.tap`, 152.9123ms |
| Linux 원문 실행 | 47 | 44 | 3 | `gs108_repro/node-unmodified.tap`, Node 종료 코드 1 |
| Linux에서 ZIP 파일럿 데이터 경로 제공 | 47 | 46 | 1 | `gs108_repro/node-zip-pilot-path.tap`, Node 종료 코드 1 |

세 TAP의 47개 테스트 이름과 순서가 일치한다. 독립 실행은 ASAR에서 직접 읽은 모듈과 패킷의 `.test.cjs` 11개 및 fixture를 사용했다. `evidence.test.cjs`가 읽는 `main.js`와 `renderer.js`는 소스 문자열이다. 테스트는 임시 디렉터리의 파일 I/O와 성공 캐시용 Node 자식 프로세스를 사용한다. 온라인 콜백과 큐는 스텁이다. 두 실행에서 `TMPDIR`을 각 재현 디렉터리로 설정했다.

- 원문 실패 3건은 GS-10의 `nodes.py`, GS-24 및 DATA-01의 파일럿 `manifest.json` 읽기에서 발생한 `ENOENT`다.
- 경로 보정 실행에서는 진단용 CWD 아래 Windows 파일럿 경로 문자열을 이름으로 갖는 디렉터리를 만들고 ZIP의 `manifest.json`과 두 CSV를 바이트 그대로 배치했다. `source/`, 후보 ASAR, 테스트 및 fixture 내용은 양쪽 실행 모두 원본이다. GS-24와 DATA-01이 통과했다.
- GS-10의 그래프 관련 단언까지는 실행이 진행됐다. 실패는 `evidence.test.cjs` 180행의 RS `nodes.py` 읽기에서 발생했다. 패킷에 이 파일이 없으므로 그 뒤의 두 소스 문자열 단언은 미확인이다. 별도의 `submission.test.cjs` CFG 1·RS·Qwen·영상 기록 시험은 두 실행에서 통과했다.

## 3. 테스트가 지지하는 범위

| 항목 | 독립 확인 | 확인 범위 |
|---|---|---|
| GS-05 단계 제출 | 실제 `PromptContract.runCreatorStages`와 공통 `RequestLedger`를 호출한 모의 테스트 통과 | `main.js`의 `generateCreator`는 공통 원장을 쓰면서 각 단계를 직접 호출한다. 기존 테스트에서 `claimCreatorStage`와 `queueCreatorGraph` 순서는 `indexOf`를 이용한 소스 단언이다. |
| 응답 유실 | 별도 스텁에서 큐 포트 1회 호출 직후 throw, `sends.conditioning=0`, `submission-unknown` 확인 | `sends`는 Promise가 반환된 뒤 증가한다. 0은 확인 응답이 없다는 값이며 POST의 네트워크 전달 여부는 미확인이다. |
| GS-08 추천 샘플러 | `evidence.test.cjs` 148행의 GS-08 모의 테스트 통과 | 공통 함수가 활성시에 steps와 CFG를 바꾸고 sampler와 scheduler를 유지함을 확인한다. `ext-data-adoption.md` 142행의 전용 fixture 부재 표기는 전용 단위 사례가 없다는 뜻이라면 148행과 충돌한다. 실제 드롭다운·클릭 증거는 없다. |
| GS-10 RS 설정 | `evidence.test.cjs` 178행은 `Object.prototype.hasOwnProperty.call(rs && {}, 'use_image_settings')`를 검사 | 정상적으로 생성된 `rs`가 참값이므로 빈 객체를 검사하게 된다. 합성 RS 그래프나 제출 결과에서 설정 유무를 검증하는 단언이 필요하다. 외부 `nodes.py` 검사도 문자열 존재 두 건이며 노드 실행이 없다. |
| GS-24 및 DATA-01 | 기본 CSV 파서, 캐시, 계층 병합과 파일럿 로컬 작가 후보 테스트 통과 | `evidence.test.cjs`와 `pilot-data.test.cjs`는 CSV를 직접 읽는다. 검증 근거에 있는 실제 별도 프로세스는 `store-process.test.cjs`의 임시 캐시 재로딩 시험이다. |
| GS-32–33 | ASAR 후보 측 무결성과 범위 확인 | 기준 ASAR 전체 비교, 외부 58개 실물, 후보 설치와 새 Electron 프로세스, 실제 GPU 이미지 비교는 미확인이다. |

기존 `queue-inspector-records.json`은 합성 값과 행을 제공한다. 생성 스크립트가 ZIP에 없어 그 JSON을 생성할 때 실제 렌더러가 호출됐다는 실행 증명은 없다. 추가 진단에서는 ASAR에서 읽은 `renderPromptInspector()` 함수 본문을 그대로 추출해 VM의 DOM 스텁에 실행했다. 기록의 여섯 행이 일치했고, 컨디셔닝 문장이 없으면 `미확인`, 명시적으로 빈 오디오는 `빈 값`을 표시했다. 실제 DOM 이벤트와 Electron IPC는 미검증이다.

ASAR의 `getPilotCatalog()` 역시 함수 본문을 그대로 추출해 실제 ZIP 파일을 읽는 VM 범위에서 확인했다. 정상 매니페스트에서는 캐릭터 3개와 작가 4개를 읽었고, 리비전을 바꾼 진단 복사본은 빈 결과를 반환했다. 매니페스트를 그대로 두고 작가 행 하나만 변경한 진단 복사본은 기존 `localSha256`과 실제 결합 SHA-256이 달라도 새 작가를 읽었다. 후보의 reader는 리비전과 `coverage`를 검사하며 CSV 해시 검증을 수행하지 않는다. 파일럿 바이트가 증거 매니페스트와 일치했다는 결과는 패킷에 대한 이번 외부 검증이다.

## 4. 재현 파일

- `gs108_repro/verify_packet.py`, `gs108_repro/recomputed.json`
- `gs108_repro/rerun.py`, `gs108_repro/node-unmodified.tap`, `gs108_repro/node-unmodified.json`
- `gs108_repro/node-zip-pilot-path.tap`, `gs108_repro/node-zip-pilot-path.json`
- `gs108_repro/check_scoped_functions.cjs`, `gs108_repro/scoped-functions.json`

감사 때와 같은 작업 디렉터리에서는 `research/gs108_repro`에서 환경변수 설정 없이 실행할 수 있다. 다른 환경에서는 원본 증거 ZIP과 새 결과 디렉터리를 지정한 뒤 재현 스크립트 3개가 있는 디렉터리에서 다음 명령을 실행한다. 원본 ZIP의 개별 파일을 미리 압축 해제할 필요는 없다. Linux 또는 WSL의 POSIX 경로에서 재실행한다.

```bash
export GS108_EVIDENCE_ZIP=/absolute/path/gs108-evidence-2026-12-02.zip
export GS108_AUDIT_OUTPUT=/absolute/path/gs108-reproduction
python3 verify_packet.py
python3 rerun.py unmodified
python3 rerun.py zip-pilot-path
node check_scoped_functions.cjs
```

`verify_packet.py`는 원본 ZIP을 검사해 `GS108_AUDIT_OUTPUT/evidence`에 별도 사본을, `GS108_AUDIT_OUTPUT/runtime`에 재현 실행 트리를 만든다. 기존에 압축을 푼 증거 디렉터리가 있다면 `GS108_EVIDENCE_ROOT`에 `candidate`, `data`, `tests`가 있는 디렉터리를 지정하면 ZIP과 읽기 전용으로 대조한다. 재실행 시 TAP과 실제 Node 종료 코드는 결과 디렉터리의 `.tap`과 `.json`에 남는다. 첫 검산에서 기록하는 `preexistingExtractionCompared`는 기존 추출본과 대조한 경우에만 참이다.
