# GemmaStudio 작업·배포·검증 상세 보고서

기준: 2026-12-12 22:20 KST 이후 마감 점검. 대상: Windows GemmaStudio와 같은 날의 Style DNA 연동 기록(DGX1·DGX2·Control Center). 이 문서는 운영 파일을 바꾸는 지시서가 아니다.

## 1. 결론과 기준점

- **현재 운영:** 이미지 정보 보기/복사와 Anima SnapRef v3 통합판이 적용돼 있다. 일반 SnapRef 메뉴에서 Base v1.0, Turbo v1.2, Turbo v1.2b를 지원한다. MOSS는 PRE1 유지, Style DNA r3 및 Anima 화풍 문장 보완은 적용 상태에서 추가 작업만 보류했다.
- **코드 기준:** `feat/style-dna-stage-g`의 `e1663e8f136ddaf27e9b1c2acd61a208ea39fdd1`. 운영 `app/resources/app.asar`는 3,009,266 B, SHA-256 `B1DDFFF46F127CA88C2B77CF90B8492C592136432F0F01278A12C67E4F127B3A`. 보존 후보 `deploy/app.asar.anima-snapref-unified-e1663e8`와 마감 때 재대조했다.
- **마감 변경:** 기능 소스는 이미 아래 커밋으로 보존돼 있었다. 이번에는 이 보고서만 로컬 커밋한다. 재배포·재빌드·앱 강제 종료·GitHub push/tag는 범위 밖이다. 운영 패키지, 모델, 합성 QA 이미지/로그, 개인 데이터, 미추적 HANDOFF는 커밋에 넣지 않는다.
- **판정:** 현재 통합판의 설치 및 검증된 경로는 유지 가능. 화풍 참조가 미치는 효과의 크기, 의상·소품 보존, 모든 조합의 실생성은 승인·통과한 것으로 해석하지 않는다.

## 2. 작업 순서와 변경 내용

| KST | 변경 | 소스·운영 식별 |
|---|---|---|
| 15–16시 | Style DNA r3 실사용 QA 재개. 지정 v5는 필수 런타임 파일 7개 누락으로 실패; 기존 보정본과 저장소 준비 보정본을 별개로 검증 | 원본 `186E7FB4…A850` FAIL → 진단 `78A6CFBB…E5AB` → 저장소 준비 보정 `74A6D62C…935B` |
| 17:31 | 승인된 r3 운영 적용. Windows와 DGX2가 DGX1의 기존 Qwen4를 경량 분석 API로 공유. 전용 인증과 자동 연결 반영 | Gemma `cdc7baa622e453f4054ba6717b31fdcc718dca88`; DGX1 `c941e69bc366334d62399f72ad02369e1e824772`; DGX2 `db2b5efbd6f01f588a6d8277ba3d24c4cc751334`; Control Center `8f87576e01265cd2da8b33e7532424c88c85bc54` |
| 19:20–19:34 | Style DNA Anima 컴파일러를 v1.2.0으로 보완: 얇은 선·그라데이션 음영·부드러운 조명 같은 제한된 시각 단서를 실제 양성 프롬프트에 유지. 기존 사용자 명시 조건 우선, 기존 v1.1.0 Retake 및 MOSS 경로 유지. 이후 사용자가 추가 작업 중단·인계 요청 | `20a5fb2`, `0d754eb`; 당시 ASAR `3D856AB7…393B` |
| 20:10 | 생성된 정지 이미지 우클릭에서 **이미지 정보 보기 / 이미지 정보 복사** 추가. Real·Anima·Qwen·MOSS·Ming 및 갤러리 공용 메뉴 적용. 다운로드·삭제 유지, 영상 메뉴 제외 | `252f9cc`, `8ac15cf`; 당시 ASAR `34A64C58…F3C` |
| 20:07–20:10 | Windows MOSS SnapRef의 구형 ComfyUI 호환 안내 수정. PRE1 BF16 유지, 가중치 신규 다운로드 없음 | HF 가중치 `6CB398E0…A1AD`; upstream `a2980cf5490705b1b1edbdc24f215a8cc88994fd`, `core/compat.py` SHA-256 `6F443C907B7B857CB3EFA041A190AD530EFA76AF8A4CE08944BE58981A50E2C7` |
| 21:31 | Anima SnapRef v3 BF16과 공식 노드를 설치. 초기판은 Base 한정, 기본 모델 선택값이 비어 있어도 Base로 일치하는 경우를 보완 | `74f329e`, `72038e7`; ASAR `85312BB4…9DB4` |
| 21:48 | 별도 버전 선택 없이 일반 SnapRef를 v3로 통합. 두 캐릭터 및 별도 화풍 Mix, 검증된 두 Turbo 모델 적용. 검사기와 프리셋 안내를 버전에 맞게 수정 | `f092643`, `022acf8`, `e1663e8`; 현재 ASAR `B1DDFFF4…7B3A` |

### 이미지 정보/복사 범위

- 파일 규격·크기, 파일에 있는 EXIF, 내장된 Comfy 생성 설정을 보여 준다. 값이 없으면 추정해 채우지 않는다. 0 및 큰 정수 시드 표기를 보존한다.
- ‘복사’는 허용된 요약 필드만 기록한다. GPS, 절대 경로, 원본 프롬프트·전체 워크플로는 요약 복사에서 제외된다. 읽기는 생성 출력, 사용자가 기본 파일 대화상자에서 선택한 폴더 또는 정확히 등록된 생성 결과로 한정한다. 임의 경로·경로 이탈·링크·크기 제한을 검사한다.
- 20:10 격리 실행에서 실제 PNG/JPEG 경로, EXIF, 큰 시드, CFG 0, 영상·삭제 메뉴 보존을 확인했다. 클립보드는 테스트 대역만 사용해 사용자 클립보드는 바꾸지 않았다. 당시 집중 22/22 및 설치 15/15. 이번 마감은 아래 정적·단위 회귀만 재실행했다.

### SnapRef v3 사용법과 호환 범위

1. **Anima → 텍스트→이미지 → SnapRef v3 → 참조 범위 → 캐릭터·화풍 혼합 (Mix · 실험)**.
2. 캐릭터 1을 고르고, 두 사람이라면 **두 캐릭터**를 켜서 서로 다른 캐릭터 2를 고른다. 따로 화풍을 줄 경우 **별도 화풍**에 다른 이미지를 넣는다. 한 캐릭터 Mix에는 별도 화풍 이미지 및 양의 화풍 비중이 필요하고, 두 캐릭터 Mix는 화풍 이미지를 생략할 수 있다. 일반적으로 캐릭터 참조 범위는 ‘캐릭터만’부터 시작한다.
3. **캐릭터+화풍을 같은 이미지에서 가져오는 모드**와 **별도 화풍 소켓을 쓰는 Mix**는 다르다. 새 Mix는 `SnapRefMixSockets`에 캐릭터/화풍을 분리해 전달한다. ‘화풍만’에는 두 캐릭터를 쓸 수 없고, Mix는 RS 다인 샘플러/카메라 테스트와 동시 사용을 차단한다. Aesthetic 등 미검증 모델로 조용히 대체하지 않는다.
4. 신작 생성 메뉴에 v2s 선택지를 따로 두지 않는다. 기존 명시적 v2s 그래프/가중치는 유지했으나, 과거 갤러리의 원클릭 재생성이나 v2s와 v3의 픽셀 일치를 약속하지 않는다.
5. MOSS SnapRef는 별도 계열이다. PRE1의 동일 인물 다중 참조는 Anima v3의 두 캐릭터/별도 화풍과 동일하지 않다. Anima v3 변경을 MOSS나 DGX2에 적용한 것은 아니다.

공급자 기준: [SnapRef 공식 README 고정본](https://github.com/ArcAnima/SnapRef/blob/9b9a17a0611378caa88ad67191478147f35072e9/README.md), [v3 가중치 고정본](https://huggingface.co/0ppxnhximxr/snapref-v3/tree/b5afbafe78da7fe16aeb90deeba467005919811a). 노드 리비전 `a8e5b05e19408e40054068c4eca46d623b4fbeb4`, `snapref_v3.safetensors` BF16 763,737,160 B / SHA-256 `BB386052EB97E8339C26711C05D297FBD5E7E555DEDF29AB2F01542B62BBC655`. 선택 FP8은 설치하지 않았다. Anima v3 가중치의 비상업 조건은 공급자 문서 기준이며, 상용 사용 권한 검토는 별개다.

## 3. 이전 실행에서 실제로 검증한 것

| 항목 | 증거와 판정 |
|---|---|
| r3 Windows 패키징·격리 | 최초 v5의 실패 유지. 보정본 QA에서 지정 운영 경로 지문 유지·종료 확인. 78A6…에서 대표 Anima/MOSS OFF/ON, LoRA, FAST/DETAIL/LAKIS 실제 격리 출력 및 MOSS 오프라인 재제출. 동일 PNG 재제출에는 캐시가 관여해 샘플러 전부를 재실행했다는 뜻이 아니다. 74A6…의 저장소 준비·인증 분석 증거와 분리한다. |
| r3 양 Studio 운영 연동 | 각각 다른 합성 입력으로 prompt 2.2 캐시 미스 인증 분석 성공: Windows 설치본을 격리 프로필로 실행 7.829초, DGX2 운영 분석 7.659초. 원문 보존 및 저장 프리셋 오프라인 컴파일 확인. 앞선 DGX2 QA에서 Anima/MOSS OFF/ON 4장과 오프라인 MOSS Retake 실생성. 운영 전환에서 GPU 렌더를 다시 돌린 것은 아니다. |
| r3 서비스·기존 기능 | DGX1 기존 Qwen4 PID 유지, 추가 모델·서버 없이 양쪽 연결 health 200, 무인증 제어 401. DGX2 Game Asset 기존 프로젝트·설정·저장소 지문과 104항목 기록 보존; 편집·신규 생성 전수 검증 아님. Control Center 오류 시 상태 표시 수정 및 제한된 회귀, 실제 운영 취소/모델 전환 미실행. Windows 자동 연결은 해당 계정 로그인 뒤 동작하며 실제 로그아웃·재부팅은 미검증. 외부 텍스트 요청은 분석 중간 선점 불가. |
| Style DNA Anima v1.2.0 | 19:20 고정 seed 7021/Turbo B, 기존 OFF와 기존 JSON ON은 해당 합성 입력에서 그래프 동일. 새 ON은 실제 샘플러 입력에 단서 전달, 더 가는 윤곽과 부드러운 음영 차이 관찰. 청록 컵·빨간 리본·크림색 테이블은 유지됐지만 리본 위치는 달라짐. 집중 19/19, 이전 Anima/MOSS 비교 540건 일치. 범용 화풍 재현을 검증한 것은 아니다. |
| Anima Base 초기 v3 | seed 6121212, 1152×832 동일 조건에서 standalone과 21:31 Gemma 후보 결과의 디코딩된 픽셀 SHA `B70F7DED…E210` 일치. v2s 고정 사례 PNG `438492B1…FB82`도 동일. 해당 조건의 두 캐릭터 실제 생성 근거이며 별도 화풍 Mix 실생성이 아니다. |
| Anima Turbo 표준 두 캐릭터 | 격리 ComfyUI에서 공식 Turbo v1.2 및 v1.2b 모델 해시 대조 후 둘 다 실제 생성. 1152×832, seed 6121212, Euler/simple, 8 steps, CFG 1. 서로 다른 머리 특성은 구분됐지만 안경과 겉옷 등 일부는 섞였다. |
| Gemma Turbo B 두 캐릭터+화풍 Mix | **실생성 성공**: 격리 ASAR `37F69C20…BA98` / `022acf8`, 실제 UI/IPC, 세 참조 해시, `SnapRefMixSockets` → KSampler 확인. 1152×832, seed 6121212, 8 steps, CFG 1, 8.7초. QA PNG SHA-256 `776543BCAFC9FE2AF2B6298DC3444CB1BE7DCC56434BDF37D33AAAE1B1ACE2D8`. 두 머리는 구분됐지만 안경·모자·의상·눈/옷 색 일부가 교차했다. 세 입력을 전달했다는 증거이며 화풍 강도의 효과를 따로 측정한 것은 아니다. |
| 최종 통합판 `e1663e8` | 실생성본 이후 renderer의 표시/안내 문구 세 줄만 수정, 나머지 packed 항목 67개 동일. 당시 집중 29/29, 구 그래프 비교 87/87, packed 68/68·sidecar 58/58 확인. Base·Turbo v1.2 Mix는 UI/그래프 연결만 확인. 최종 정확한 ASAR 및 이 두 Mix 조합의 별도 실생성은 하지 않았다. QA 앱 정상 종료·스테이징 링크 복원, QA 포트 종료. |
| MOSS PRE1 패치 | 호환 안내 변경을 대상으로 CPU 집중 5/5. 기존 Windows mmap 관련 실패 2건이 남아 있으며, 이번 MOSS 패치로 GPU 재생성은 하지 않았다. |

17시 운영 판정과 16시 QA 결과를 섞지 않는다. DGX2 전역 경로 검사 **53→47**은 16시 기록, 후속 `db2b5ef`에서는 정해진 추적 파일 패턴 기준 **0건** 및 집중 28개 통과가 기록돼 있다. 이는 모든 런타임 개인정보를 검사했다는 뜻이 아니다. 초기 휴지통 계약 실패는 후속 사전·휴지통 집중 8/8과 분리한다. 초기 `test_sparks.py` 9개 실패는 실환경 의존 사례이며 후속 mock 13/13은 실장비 재검증을 대체하지 않는다. 18:56 분석기 연결 시간 초과는 18:57 상태 조회 응답을 확인했지만 사용자 재시도 성공이나 정확한 원인은 확인하지 않았다.

## 4. 마감 시점에 다시 확인한 것

- Git 추적 소스 및 스테이징이 수정되지 않은 상태에서 기존 커밋 9개를 확인했다. Windows CRLF를 고려하는 `git -c core.whitespace=cr-at-eol diff --check cdc7baa..e1663e8` 통과. 소스 개행은 재정규화하지 않았다.
- Node v26.13.0 집중 회귀 **36/36 PASS**: 이미지 메타데이터·SnapRef v3 Duo/Mix·기존 Mix/MOSS/Turbo·Style DNA 컴파일러. 전체 테스트나 GPU 테스트를 다시 돌린 결과가 아니다.
- 운영 ASAR의 SHA-256/크기를 직접 읽고, 보존 후보와 일치 확인. `verify-asar.js`를 운영 ASAR와 `asar_live`를 인수로 실행해 핵심 파일 15개 소스 일치 및 마커 확인 **PASS**. 앞선 독립 packed/sidecar 전수 대조와 이번 집중 검사는 범위가 다르다.
- QA 출력과 모델을 새로 만들지 않았으며 DGX 서비스 상태를 이 마감에서 다시 측정하지 않았다. DGX 결과는 당시 운영/QA 증거로만 수록했다.

```powershell
node --test asar_live/tests/prompt/creator-image-metadata.test.cjs asar_live/tests/prompt/gs108-snapref-v3-duo.test.cjs asar_live/tests/prompt/gs108-snapref-mix-v18.test.cjs asar_live/tests/prompt/gs108-snapref-moss-turbo.test.cjs asar_live/tests/prompt/style-dna-compiler.test.cjs
node verify-asar.js 'I:/GemmaStudio_Deployment/app/resources/app.asar' asar_live
```

## 5. 남은 검증과 인계

- **우선순위 1: Mix의 화풍 효과.** Turbo B에서 체크포인트·시드·두 캐릭터·프롬프트·샘플러를 고정하고 별도 화풍 비중 0→1만 비교한다. 색감/선화와 별개로 안경·옷·소품 유입을 평가한다. 이번에는 실시하지 않았다. 제작자의 머리 구분 평가를 의상 보존이나 Turbo 화풍 점수로 인용하지 않는다.
- **우선순위 2: 실제 사용 조합.** 필요할 때만 Base/Turbo v1.2 Mix 및 최종 정확한 패키지의 실사용을 재검증한다. Aesthetic 등 미검증 변형은 독립 근거 없이 지원 목록에 추가하지 않는다. MOSS PRE1과 Style DNA 추가 튜닝은 별개 과제다.
- **롤백.** 21:48 변경만 되돌릴 때는 이전 ASAR `_dgx_work/backup/app.asar.pre-snapref-unified.85312BB4` 단독(마감 때 SHA-256 `85312BB4F7A71DCAD0F1E19A85DBE2800933044C87D0B2218F63B7F253069DB4` 재확인). 21:31의 v3 도입 자체를 되돌릴 때는 ASAR `34A64C58…F3C`, v3 가중치의 활성 경로 분리, 이전 Anima 노드 복구가 한 세트다. 기존 앱/대기열/공유 자원을 먼저 확인하고 작업 승인을 받은 뒤 실행한다. 지금은 실행하지 않았다.
- **원자료 위치.** 로컬 `HANDOFF.md` 21:48/21:31/20:10/19:20 최신 절과 기존 `style-dna-final-integration-recovery-report.md` §0.11. 자격 증명, 사용자 이미지, 원본 운영 로그는 이 문서에 담지 않았다.

## 6. 보존한 기능 커밋

```text
20a5fb2  Preserve visual cues in Anima Style DNA prompts
0d754eb  Respect Korean source style overrides before adding Anima cues
252f9cc  Add scoped metadata actions to Creator image results
8ac15cf  Limit Creator image metadata to approved outputs
74f329e  Add explicit Anima SnapRef v3 two-character references
72038e7  Resolve SnapRef v3 built-in Base selection
f092643  Unify Anima SnapRef v3 and add distinct Mix references
022acf8  Enable SnapRef v3 on verified Anima Turbo checkpoints
e1663e8  Correct SnapRef Mix inspector and preset guidance
```

문서 커밋은 위 코드 커밋 위에 있으며 운영 ASAR의 빌드 SHA를 바꾸지 않는다.
