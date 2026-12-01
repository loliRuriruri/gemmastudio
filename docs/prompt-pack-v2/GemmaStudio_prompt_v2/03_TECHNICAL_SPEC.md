# GemmaStudio 프롬프트 파이프라인 기술설계서

문서 버전: 2.0 / 작성일: 2026-12-01 / 상태: 구현 지시를 위한 설계, 앱 미수정

함께 읽을 문서: `01_IMPLEMENTATION_DIRECTIVE.md`, `02_ROADMAP_AND_ACCEPTANCE.md`.

## 1. 범위와 근거

이번 설계는 복구된 gs107의 변환·생성 경로를 유지하면서 출력 계약, 요청별 상태, 최종 조립, 검색 공급원, 인물별 외형을 보완한다. 기존 네 파일을 일괄 재작성하지 않고 공용 처리를 분리해 연결한다.

기준 자료는 사용자가 제공한 [채택 검토 보고서](https://chatgpt.com/library?file_id=libfile_ba822dd8e8488191abe29f668a4079cb&account_id=12205604-766d-4549-b99b-b14d3cd8b32a), [로드맵](https://chatgpt.com/library?file_id=libfile_a26a8e10f6dc819191c714b418a62033&account_id=12205604-766d-4549-b99b-b14d3cd8b32a), 앞선 [구현 설명](https://chatgpt.com/library?file_id=libfile_6f9c379dee908191863854c398096ddb&account_id=12205604-766d-4549-b99b-b14d3cd8b32a)이다. 이 문서에서 “소스 대조 보고로 확인”은 보고자가 Windows 소스를 읽었다는 의미이며, 이번 작성자가 Windows 실행본을 직접 검사했다는 의미가 아니다.

보고된 배포 기준은 gs107, `app.asar` SHA-256 `3B3F25638348E58955F9015E53955ECE8C1196DC810ADDE080956F25E2CEED37`이다. 이 값은 제공된 기록이며 여기서 재계산하지 않았다. 구현 시작 시 실제 파일과 대조하고 다르면 최신 변경을 조사한다. 이전 버전으로 자동 되돌리지 않는다.

### 1.1 새 보고에서 확정된 범위

| 항목 | 소스 대조 보고의 내용 | 설계상 처리 |
|---|---|---|
| 단일 변환 실패 | offline/error 및 IPC 예외에서 원문으로 제출 가능 | 요청별 실패 차단과 명시적 회당 우회 |
| 잘못된 JSON 필드 | 빈 객체는 원문 폴백, 숫자 prompt는 문자열로 변환 | 자료형·필드 계약 검증, 강제 문자열화 금지 |
| 재사용 키 | 가중치를 뺀 소문자 단어열만 사용 | 실제 변환 입력의 의미에 따른 키 |
| 요청 색상 | 기본 색을 제거하는 불리언만 있음 | 인물별 명시 값 보존·적용 |
| 핀과 부분 이름 | 핀 하나면 요청 전체의 다른 이름 생략 | 단계적으로 인물별 핀 정책으로 전환 |
| 외형 캐시 | 성공만 메모리에 저장 | 성공 캐시 원칙 유지, 영속화 추가 |
| fcdb | 이미 존재하며 선택적으로 병합·대체 | 기존 기능 재사용, 필터·출처를 공용화 |
| RS | 이름 포함 여부와 빈 슬롯 이동 | 명시적인 인물 ID 결합 |
| 실사풍 원인 | 비교 생성과 설치 RS 코드 확인 없음 | 원인 후보로만 기록, 재현 후 판정 |

### 1.2 설계 선택

전체 외부 앱 도입은 현재 Electron UI·운영 경로와 겹친다. 문자열 치환만 확대하는 방식은 출처와 인물 귀속을 보존하기 어렵다. 본 설계는 **현재 함수 재사용 + 작은 구조화 자료 + 모델별 출력 처리 + 로컬 공급원**을 선택한다. 이 선택은 본 지시서의 권고안이며, 이미 배포되었거나 사용자가 세부 구현을 승인했다는 뜻은 아니다.

## 2. 파일과 책임

실제 소스 루트: `I:\GemmaStudio_Deployment\_dgx_work\asar_live\src`.

| 파일 | 책임 | 상태 |
|---|---|---|
| `main.js` | 기존 변환·조회·IPC·그래프 조립과 공용 모듈 연결 | 기존 파일 |
| `renderer.js` | 요청 스냅샷, 사용자 편집·재시도, 검색 상태, 인스펙터 | 기존 파일 |
| `preload.js` | 기존 IPC 호환과 검색 v2 연결 | 기존 파일 |
| `prompt-extractor.js` | 기존 프로필·외형 분류·모델별 지시문 | 기존 파일 |
| `prompt-contract.js` | 응답 추출·검증, 변환 재사용 키 | 새 모듈 제안 |
| `prompt-parts.js` | 태그/산문/불명확 구간, 출처·범위·사용자 가중치 보존 | 새 모듈 제안 |
| `anima-compiler.js` | Anima 표기·프로필·범위 내 중복 정리 | 새 모듈 제안 |
| `prompt-search.js` | 검색 v2, 로컬 후보, 온라인 상태·쿨다운 | 새 모듈 제안 |
| `character-profiles.js` | 외형 공급원, 인물별 명시 조건·기본값 병합 | 새 모듈 제안 |
| `prompt-trace.js` | 제출 그래프에서 인스펙터용 스냅샷 추출 | 새 모듈 제안 |

동일 책임을 맡는 기존 모듈이 있으면 그 모듈을 확장하고 변경 매핑표에 실제 파일명을 기록한다. 위 이름은 현재 존재한다는 주장이 아니다. 공용 모듈을 만들기 위해 무관한 UI나 그래프 코드를 이동하지 않는다.

검사 파일은 `asar_live\tests\prompt` 아래에 둔다. 배포 패키지의 검사 파일 포함 정책은 기존 패킹 방식을 확인해 따른다. Node/Electron 버전과 기존 검사 도구를 먼저 확인하며, 문서의 예시 명령을 위해 런타임을 교체하지 않는다.

## 3. 목표 흐름과 요청 수명

```mermaid
flowchart TD
    A[생성 요청 스냅샷] --> B[인물·명시 조건 해석]
    C[로컬 자료와 성공 캐시] --> B
    D[온라인 보완 조회] --> B
    B --> E[로컬 LLM과 출력 계약]
    E --> F[출처를 보존한 생성 재료]
    G[사용자 태그·작가·작품] --> F
    F --> H[모델별 최종 조립]
    I[실효 네거티브·샘플러 설정] --> J[생성 그래프 확정]
    H --> J
    J --> K[제출 스냅샷과 큐 요청]
```

### 3.1 요청 스냅샷

생성 클릭마다 `requestId`와 폼의 `formRevision`을 부여한다. 확정 시점은 둘이다. 클릭 시 원문·옵션·인물 선택·활성 로컬 매니페스트와 캐시 읽기 버전을 고정한다. 이후 해당 요청의 외형 조회가 끝나거나 정해진 조회 예산에 도달하면 실제 채택한 외형과 해시를 확정하고, 그 자료로 변환 캐시 키와 작성기 입력을 만든다. 작성기 호출 뒤 도착한 조회 결과는 현재 문장을 바꾸지 않으며 다음 요청의 자료 후보로만 저장한다. 비동기 처리 중 전역 UI 값을 다시 읽어 서로 다른 시점의 설정을 섞지 않는다.

필수 정보는 다음과 같다.

- `sourceText`: 사용자가 작성한 원문.
- `renderedBaseline`: 이전 변환 결과를 편집창에 반영했다면 그 기준본과 출처 지도. 원문과 별개다.
- `target`: real/anima/qwen/moss/video 및 single/rs-manual/rs-layout/rs-scene/appearance-only 등 실제 경로.
- `modelProfile`, `writerIdentity`, `contextDigest`, `schemaVersion`.
- `safety`, `fidelity`, 실효 외형 옵션, fcdb 사용 여부, 핀·선택 인물.
- 실제 변환에 전달되는 외형 자료의 리비전/해시.
- 선택 작가·작품·태그, 사용자 네거티브, 변환 네거티브 적용 여부.
- 시드 입력의 원래 형태, 샘플러·추천 토글 등 최종 그래프 조립에 필요한 값.

사용자가 원문·생성 옵션을 바꾸면 formRevision을 올린다. 요청 자신의 변환문 표시나 인스펙터 갱신으로는 올리지 않는다. 아직 제출하지 않은 요청은 제출 직전에 폼 버전과 취소 상태를 확인한다. 폼 버전이 달라졌거나 취소된 요청은 제출하지 않으며, 뒤늦게 도착한 응답으로 현재 편집창·인스펙터를 갱신하지 않는다.

현행 UI가 동시에 한 작업만 허용하면 그 규칙을 유지한다. 별도 생성 요청을 허용하는 경로에서는 같은 폼 버전의 요청들이 서로 다른 ID로 독립적일 수 있다. 단순히 최신 ID가 아니라는 이유로 첫 요청을 취소하지 않는다. 화면의 표시 대상 ID와 제출 가능한 요청의 상태를 구분한다.

동일 요청 ID의 로컬 큐 전송 시도는 최대 한 번이다. 전송 시작 전 취소는 제출을 막는다. 전송 시작 후 응답이 끊겼으면 서버에서 생성되지 않았다고 단정하지 않고 `submission-unknown`으로 남긴다. 자동 재제출하지 않으며, 기존 큐 조회로 식별할 수 있을 때 확인한다. 이미 제출된 작업의 취소는 기존 큐 취소 기능의 범위로 처리한다. 검색은 생성 폼 버전과 독립적인 위젯별 requestId·kind·query 수명을 사용한다.

### 3.2 최소 인터페이스

아래는 구현할 함수의 제안 계약이다. 기존 함수명을 바꿔야 한다는 뜻은 아니다.

```ts
captureCreatorRequest(form: CreatorForm, revision: number): CreatorRequest;
parseModelEnvelope(raw: string): ParsedEnvelope | ParseFailure;
validateModelPayload(route: ModelRoute, value: unknown): ValidationResult;
makeConversionKey(input: ConversionInputs): string;
collectPromptParts(input: AssemblyInputs): PromptPart[];
compileAnimaParts(parts: PromptPart[], policy: AnimaPolicy): CompileResult;
searchTagsV2(request: SearchRequestV2): Promise<SearchResponseV2>;
resolveCharacterProfiles(request: ProfileRequest): Promise<ProfileResult>;
applySubjectConstraints(input: SubjectAssembly): SubjectResult;
captureSubmission(graph: WorkflowGraph, request: CreatorRequest): SubmissionTrace;
```

`CreatorForm`, `WorkflowGraph` 등 기존 앱 타입은 실제 코드의 자료형을 따른다. 검사 가능한 결과 타입과 공용 필드명은 이 설계에 맞춘다. TypeScript 도입을 요구하지 않으며 JS/JSDoc으로 표현해도 된다.

## 4. 변환 결과 계약과 실패 처리

### 4.1 응답 추출

원문 응답은 진단 자료로 보존한다. 운송용 래퍼만 걷어 내고 JSON을 추출한다.

| 응답 | 처리 |
|---|---|
| 유효한 JSON 객체 하나 | 모델별 계약 검사 |
| 완결된 단독 JSON 코드펜스 안의 객체 하나 | 호환 입력으로 허용 후 계약 검사 |
| 내용 없는 펜스, 잘린 JSON, JSON 아님 | 실패 |
| 서로 독립적인 JSON 객체가 둘 이상 | 모호한 응답으로 실패; 첫 객체를 임의 채택하지 않음 |
| JSON 문자열 값 안의 중괄호·인용·이스케이프 | 문자열의 일부로 보존 |
| 선행 설명 또는 think 래퍼 | 기존 지원 범위를 검사해 제한적으로 호환; JSON 문자열 내부의 같은 문자를 지우지 않음 |

프롬프트 지시에서 “JSON만 출력”을 요구하는 것과 파서가 유효한 단독 코드펜스를 수용하는 것은 별개다. 단순 탐욕 정규식으로 처음 `{`부터 마지막 `}`까지 잡는 기존 방식을 유일한 추출 수단으로 두지 않는다. JSON 문자열·이스케이프를 인식하는 작은 추출기 또는 검증된 기존 유틸을 사용한다.

### 4.2 모델별 검증

| 경로 | 확정할 검증 |
|---|---|
| Anima 단일 | `prompt`는 비어 있지 않은 문자열. `negativePrompt`는 없거나 문자열; 빈 값은 기존 프로필 기본값 정책으로 처리 |
| real / qwen | `prompt`는 비어 있지 않은 문자열 |
| video | `prompt` 필수 문자열. `audioPrompt`는 없거나 문자열이며 빈 값 허용 |
| rs-layout | 현행 `people`은 2–6개의 비어 있지 않은 문자열, `scene`은 문자열이며 빈 값 허용. 단계 4에서 ID 객체 계약으로 이행 |
| rs-scene | 실제 호출 스키마의 prompt/scene 필드를 확인해 필수 문자열 검사 |
| MOSS caption | `prompt` 필수 문자열 |
| MOSS Layout | 현행 지시문과 그래프 소비자가 지원하는 Layout 형태를 단계 0에서 추출하고 전용 검사 적용. 임의로 문자열 전용 계약으로 축소하지 않음 |

선택 필드가 제공되었는데 숫자·배열·객체인 경우 문자열로 강제 변환하지 않는다. MOSS Layout의 정확한 키·좌표·직렬화 위치는 첨부 보고만으로 확정되지 않았다. 구현자는 실제 정상 Layout fixture와 이를 소비하는 코드를 먼저 연결해야 하며, 이 절의 표를 근거로 정상 Layout을 거부하면 안 된다.

정상 결과에는 `contractValidated: true`, 경로, 요청 ID, 검증된 payload를 남긴다. 기존 `via` 필드는 호환을 유지하되 더 이상 JSON 파싱만으로 성공을 확정하지 않는다. `finish_reason=length`는 별도 진단 코드로 남기고, 잘린 출력의 일부를 성공 결과로 쓰지 않는다. 길어진 6인 요청은 작성기 예산·문맥 한도·전체 시간 예산을 함께 측정한 뒤 조정한다. 무제한 재시도나 무조건적인 토큰 한도 증가는 하지 않는다.

### 4.3 큐 제출 정책

`requiresConversion(request)`인 경로는 성공 상태와 계약 통과가 모두 필요하다. 유효한 변환 캐시도 같은 계약을 만족해야 한다. offline/error/invalid JSON/invalid schema/rs-count/IPC reject는 자동 제출하지 않는다. 원문과 저장된 폼은 유지한다.

복구 UI는 기존 화면 안에서 `다시 변환`과 `이번만 번역 없이 계속`을 제공한다. 회당 선택으로 저장된 자동 변환 토글을 바꾸지 않는다. 후자는 기존 수동 입력 경로를 사용하므로 외형·선택 태그 등 적용되는 보강을 최종 표시에서 확인할 수 있어야 한다. “원문 그대로”라고 오해하게 표기하지 않는다.

RS 자동 분리 실패는 임의 문자열을 다인 입력으로 제출하지 않는다. 유효한 수동 2–6인 슬롯을 갖춘 경우에만 그 수동 경로로 계속한다. 랜덤 태그·영상 참조·기존 전용 필터 등 변환을 원래 요구하지 않는 경로에는 `via=llm`을 강제하지 않는다. 최종 조립 후 필요한 prompt/slot이 비어 있는지도 다시 검사한다.

## 5. 변환 캐시 계약

캐시는 최종 그래프가 아니라 검증된 변환 결과를 저장한다. 도장·추천 샘플러·실효 네거티브 선택과 최종 조립은 생성마다 다시 수행한다.

키에 포함할 항목:

- 원문과 실제 전달한 대화 맥락의 다이제스트.
- 대상 모델/프로필, 작성 LLM 식별, 스키마와 변환 정책 버전.
- 등급·충실도·실효 외형 옵션과 fcdb 옵션.
- 핀·인물 순서·선택 인물·RS 경로.
- 실제 작성기 입력에 쓰인 외형·별칭 자료의 리비전과 해시.

LLM 입력과 무관한 최종 시드·CFG·사후 작가 가중치 변경은 변환을 불필요하게 무효화하지 않는다. 다만 해당 값이 실제 작성기 입력에도 쓰이는 구현이라면 포함한다.

가중치만 변경한 재사용은 인식된 가중치 숫자 구간만 다르고 나머지 내용·문맥·정책이 같을 때 허용한다. 소문자 단어열 비교로 따옴표 문구, 대소문자, 문장부호, 인물 순서 변경까지 같은 것으로 취급하지 않는다. 가중치 전용 변경임을 확인하지 못하면 재변환한다. 최초 원문과 변환 결과를 편집한 기준본을 혼동하지 않는다.

실패 결과는 성공 캐시를 덮지 않는다. 캐시 용량·수명을 제한하고 채택 값을 설정과 검사 증거에 기록한다. 같은 키의 진행 중 변환을 공유하는 최적화를 넣는 경우 한 호출자의 취소가 다른 유효 요청까지 취소하지 않게 한다. 이 최적화는 필수가 아니다. 자료 버전이 갱신되어도 이미 시작한 요청은 시작 시점의 자료를 사용하고, 다음 요청부터 새 키를 사용한다.

## 6. 생성 재료의 출처와 범위

### 6.1 PromptPart

```ts
type PromptPart = {
  id: string;
  kind: "tag" | "prose" | "opaque";
  scope: "global" | "scene" | `subject:${string}`;
  origin: "user" | "user-chip" | "llm" | "profile" |
          "appearance" | "snapref" | "legacy-unknown";
  text: string;
  canonicalTag?: string;
  category?: 0 | 1 | 3 | 4 | 5;
  weightText?: string;
  sourceSpan?: { start: number; end: number; quote: string };
  sourceRef?: string;
};
```

`sourceSpan`은 보존한 JS 원문 문자열의 UTF-16 위치다. 입력 정규화로 인덱스를 바꾼 경우 원문 대응을 유지한다. LLM이 돌려준 인용은 원문 구간과 일치하는지 확인한다. 외부 데이터에 있는 태그가 사용자의 명시 입력으로 바뀌어 기록되지 않게 한다.

### 6.2 분류 원칙

공백 수나 문장 길이만으로 tag/prose를 판정하지 않는다. 선택 칩, 프로필, 이미 검증한 외형, 명시적인 태그 구문, 구조화된 작성기 응답 등 **형식을 아는 지점에서** 종류와 출처를 부여한다.

기존 평문 결과는 확실히 인식한 태그 구간만 구조화한다. 나머지는 `opaque`로 보존한다. 모르는 사용자 태그는 사용자 정의 표현으로 남긴다. LLM이 임의로 확장한 태그 후보는 사전 확인 실패 시 제외·진단할 수 있으나, 원문에 근거한 묘사까지 사전 미등록을 이유로 삭제하지 않는다.

레거시 어댑터는 인용·가중치 구문 밖의 구간에서 실제 선택 칩·프로필·외형 또는 사전의 정식 태그와 정확히 대응하고 범위가 확정된 경우만 태그로 승격한다. `long hair`와 선택 칩 `long_hair`의 정리는 이 확인을 거쳐 수행한다. 긴 태그나 짧은 산문을 길이만으로 승격하지 않는다. 새 작성기 parts를 쓰면 앱이 origin을 `llm`으로 부여하며, 모델이 자신을 user 출처라고 주장한 값을 신뢰하지 않는다.

수동 점수·가중치는 변환 전에 확보한다. 변환 후 편집된 범위를 수동 출처로 갱신하고, 아직 자동인 나머지 구간은 자동으로 유지한다. 경계를 판정하기 어려운 편집은 보존을 우선한다. 앞단 `shapeAnimaPrompt`가 이미 삭제한 수동 값을 마지막 함수만으로 복원하려 하지 않는다.

출처 변경의 기본 정책은 다음과 같다. 사용자가 인식된 태그의 가중치 숫자만 수정해도 **그 태그 조각 전체를 명시 입력으로 취급**한다. 예를 들어 자동 `score_7`을 `(score_7:1.2)`로 직접 수정하면 Aesthetic에서도 수동 점수로 보존·안내한다. 가중치 전용 캐시 재사용 뒤에도 이 편집 출처를 재적용한다. 프로필 버튼·추천 토글로 붙은 값은 여전히 profile 출처다. 자동 점수와 수동 동일 점수가 겹치면 수동 조각 한 건을 남긴다. 인용문 속 score 문자열은 이 정책의 태그 대상이 아니다.

### 6.3 Anima 최종 조립

Anima 공식 문법에 맞춰 태그는 공백 표기, 점수 태그는 밑줄, 작가는 `@`를 사용한다. 태그와 자연어의 혼합을 유지한다. Aesthetic 자동 생성분에서는 점수 태그를 제외한다. [S1]

정리 순서:

1. 명시 입력·칩·프로필·외형·LLM·SnapRef의 범위와 출처를 확인한다.
2. 정식 키와 활성 정확 별칭으로 같은 태그를 식별한다.
3. 같은 scope의 중복만 병합한다. 두 인물의 같은 머리색을 전역 중복으로 지우지 않는다.
4. Aesthetic의 자동 점수는 제거하고 수동 점수는 유지하며 권장값과 다름을 알린다. 자동·수동 동일 태그가 겹치면 수동 출처와 가중치를 보존한다.
5. 등급은 기존 설정 우선 정책을 유지하고 실제 적용 결과를 표시한다. 산문·인용 속 단어를 등급으로 추출하지 않는다.
6. 기존 SnapRef 인원 결정과 사용자 가중치를 보존하며 프로필 품질 태그가 누적되지 않게 한다.
7. 해당 인코더 경로에 맞게 문자 괄호를 이스케이프한다. 예: `ganyu \(genshin impact\)`, `(@artist \(qualifier\):1.2)`.
8. 산문과 opaque 구간은 내용과 순서를 보존해 결합한다.

괄호 규칙은 실제 ComfyUI 가중치 파서를 사용하는 Anima 경로에 적용한다. RS 노드의 문자열 전처리가 이스케이프를 다시 바꾸는지는 설치 코드를 확인한다. 다른 모델과 전용 모드에 Anima 정리를 적용하지 않는다. [S2]

이스케이프의 우선순위는 확인된 canonical 문자 괄호 → 확인된 가중치 구문 → 이미 이스케이프된 문자 괄호 → 불명확 구간 보존이다. canonical은 내부 키에서 매번 렌더링하고, 이미 이스케이프된 입력은 확인 가능한 태그의 문자 이스케이프만 한 번 해석한다. 출처·구문이 불명확한 `(text)`는 그대로 두고 필요하면 진단한다. 이를 모두 문자 괄호로 바꾸면 기존 암묵 강조가 달라질 수 있다.

`compileAnimaParts`의 결과는 다시 처리해도 내용·가중치·역슬래시·@가 누적되지 않아야 한다. 미리보기용 문자열을 재료로 다시 읽는 대신 같은 구조화 자료에서 렌더링한다.

### 6.4 기존 후처리의 책임 정리

프로필 기본값과 기존 외형 필터는 재사용한다. 문자열 전체를 손상시키는 앞단 후처리는 구조화 결과에 대한 처리로 옮기거나, 호환 경로에서만 제한적으로 유지한다. 최종 컴파일러와 앞단 정리가 같은 품질·등급 태그를 각각 추가하는 이중 소유를 없앤다.

자동 변환 OFF의 `appearance-only`도 구조화된 외형 결과를 반환해 같은 조립 경로를 사용한다. 사용자 원문은 prose/opaque로 보존한다. 인물 설명용 `appearanceBlock`을 최종 생성 문법으로 취급하지 않는다. 이 변경은 단계 2에 포함한다.

선택된 변환 네거티브에도 자동 점수 정책을 적용한다. 순서는 변환 네거티브의 기존 기본값 보완, 프로필 규칙 처리, 기존 비어 있지 않은 값 선택 규칙이다. 처리 뒤 사용할 변환 값이 비면 기존 사용자 네거티브를 유지한다. 수동 네거티브에는 자동 점수 삭제를 적용하지 않는다. 편집창 값과 실제 선택된 값은 항상 분리한다.

## 7. 최종 그래프와 인스펙터

그래프를 확정한 뒤 그 객체에서 인스펙터 값을 읽는다. UI 설정으로 별도의 “예상 그래프”를 만들어 실제 전송과 다르게 표시하지 않는다. 무작위 시드는 한 번만 결정하고 같은 값을 그래프·스냅샷에 사용한다.

필수 항목:

- `requestId`, 처리 경로, 변환 via, 계약 통과·캐시 사용·회당 수동 우회 여부.
- 실제 전송 positive/negative. 사용자 저장 negative, 변환 negative, 적용된 출처는 구별.
- UNet, CLIP/타입, VAE, LoRA 등 재현에 필요한 실제 그래프 자산.
- width/height, steps, cfg, sampler, scheduler.
- `seedMode`, 큐가 받는 `submittedSeed` 또는 슬롯별 시드. 빈 값은 랜덤, 숫자 0은 고정.
- RS 슬롯·공통 장면·인물 ID, 데이터 리비전, 추가/제외한 외형과 이유.
- 제출 시각과 큐 응답의 식별자. 큐가 실패했다면 성공 상태로 남기지 않음.

“큐 전송값”과 “노드 내부 적용값”을 구분한다. 공개 RS 노드에는 이미지 설정을 복원하거나 별도 경로를 선택하는 처리가 있으므로, 설치판의 동일 분기를 확인하기 전 `submittedSeed`를 최종 내부 시드라고 단정하지 않는다. `runtimeSeed`를 확인하지 못하면 미확인으로 둔다. [S3]

일반 CFG 경로에서는 실제 CFG=1일 때의 네거티브 안내를 제공하되 모델 파일명으로 판단하지 않는다. custom hook/guider/RS는 확인 상태를 따로 표시한다. CFG>1이 곧 특정 이미지 차이를 보장한다는 뜻도 아니다. [S4]

기존 인스펙터에 `최종 생성 입력` 블록을 추가하고 원문·변환문·전송문을 구분한다. 클릭 후 만들어진 제출 스냅샷은 “생성 전 미리 확인 기능”이 이미 제공된 것으로 설명하지 않는다. 별도 사전 미리보기는 나중에 필요할 때 구현한다.

## 8. 검색 IPC v2와 한국어 검색

### 8.1 계약

기존 `danbooru:tags`, `danbooru:artists`, `danbooru:styles`의 배열 계약은 호환용으로 유지한다. 새 소비자는 하나의 객체를 받는 `danbooru:search-v2`를 사용한다. 실제 preload API 이름은 기존 네임스페이스에 맞추되 채널·필드 계약은 함께 변경한다.

```ts
type SearchRequestV2 = {
  version: 2;
  requestId: string;
  kind: "general" | "artist" | "work" | "character";
  query: string;
  mode?: "on-miss" | "refresh";
};

type SearchResponseV2 = {
  version: 2;
  requestId: string;
  kind: SearchRequestV2["kind"];
  query: string;
  status: "ok" | "empty" | "unmapped" | "invalid" |
          "unavailable" | "cancelled";
  items: Array<{
    canonicalTag: string;
    category: 0 | 1 | 3 | 4 | 5;
    label: string;
    matchedAlias?: string;
    sourceRef: string;
  }>;
  providers: Array<{
    source: "local" | "cache" | "autocomplete" | "tag-index";
    state: "ok" | "empty" | "not-used" | "blocked" |
           "rate-limited" | "timeout" | "invalid-response" |
           "network-error" | "cancelled";
    errorCode?: "http-forbidden" | "http-error" | "html" |
                "bad-json" | "schema" | "network" | "aborted";
    retryAt?: string;
  }>;
};
```

배열에 임의 속성을 붙여 상태를 전달하지 않는다. 배열 필터링·JSON 변환·기존 소비자에서 계약이 쉽게 갈리기 때문이다. Electron의 structured clone이 모든 배열 속성을 무조건 버린다고 설명하지는 않는다. [S5]

### 8.2 카테고리와 정식 태그

- general은 기존 0·3·5, artist는 1, work는 3을 유지한다.
- character는 4이며 자연어 인물 해석·인물 확인에서 사용한다. 감우를 일반 태그 칸에서 자동으로 채택하도록 카테고리 필터를 풀지 않는다.
- 조회용 정규화와 프롬프트 출력 표기를 분리한다. 원문은 유지하고 별칭 조회용으로만 NFKC·공백·대소문자 정리를 적용한다.
- 검증된 로컬 `ganyu_(genshin_impact)`는 로컬 후보로 바로 돌려준다. 이 값을 다시 기존 ASCII 사용자 검색 정규식에 넣지 않는다.
- 온라인 보완이 필요하면 공급원에서 확인한 canonical 값만 별도 인코딩 경로로 전달한다. URL을 문자열로 이어 붙이지 않는다.
- 알려지지 않은 한글 별칭은 `unmapped`로 안내한다. 모호한 별칭은 후보를 보존하고 인기순으로 다른 캐릭터를 확정하지 않는다.

작품·시리즈는 기존 스타일 저장 키를 유지하며 화면 이름만 고친다. 1차 별칭은 캐릭터·작품뿐 아니라 기존 일반 태그 칸에서 검증할 일반 용어도 포함한다. 작가 칸은 확인된 별칭 또는 사용자 별칭이 있는 범위에서 지원하고 전체 한국어 작가명 지원을 약속하지 않는다.

### 8.3 상태와 재시도

로컬에서 유효한 항목이 나오면 결과 상태는 ok다. 온라인 실패를 공급원 상태로 함께 표시할 수 있다. empty는 적용 가능한 공급원에서 정상적으로 검색해 결과가 없는 경우다. 실패로 인한 빈 배열과 구별한다.

검색 v2는 요청당 객체 하나를 반환한다. 기본 mode는 `on-miss`이며 로컬·캐시 적중 시 즉시 반환하고 온라인 공급원은 not-used로 기록한다. 로컬에 없을 때만 기존 온라인 검색을 수행한다. 사용자가 명시적으로 온라인 갱신을 요청한 `refresh`에서는 새 requestId로 제한된 온라인 조회를 하고 한 번 반환한다. UI는 그동안 기존 로컬 목록을 유지할 수 있다. 갱신이 실패하면 확보된 로컬 항목과 온라인 오류를 함께 반환한다. 한 Promise에서 로컬 목록과 나중 온라인 결과를 두 번 반환하는 설계는 사용하지 않는다.

403, 429, 200 HTML, 잘못된 JSON/응답 구조, 시간 초과, 취소, 정상 빈 배열을 구분한다. 정상 자동완성 결과가 비거나 해당 카테고리 항목이 없을 때 같은 호스트의 태그 색인을 보완 조회할 수 있다. 호스트 거부·요청 제한으로 실패했는데 같은 호스트의 다른 주소를 즉시 반복 호출하지 않는다.

429의 Retry-After는 초 단위와 HTTP 날짜를 해석한다. 같은 호스트를 쓰는 검색·관련 태그 조회의 쿨다운 정보를 공유하고, 이미 취소되거나 오래된 요청은 재시도하지 않는다. UI를 막는 긴 대기는 하지 않는다. 현재 User-Agent와 요청 속도 정책을 공식 API 안내에 맞게 검토한다. [S6]

renderer는 requestId·kind·query가 현재 입력과 맞을 때만 목록과 상태를 함께 갱신한다. 응답을 무시하는 동작과 실제 fetch 취소는 별도 검증한다. 탭 변경·입력 삭제·인기 목록 응답도 같은 요청 식별 규칙을 따른다.

## 9. 로컬 자료 공급원과 영속 캐시

### 9.1 공급원 계약

```ts
type ProfileTrait = {
  canonicalTag: string;
  slot?: "hairColor" | "eyeColor" | "hairStyle" | "identity" |
         "clothing" | "accessory";
  evidenceKind: "curated" | "cooccurrence" | "csv-candidate";
  frequency?: number;
  sourceRef: string;
};

type CharacterProfile = {
  character: string;
  works: string[];
  traits: ProfileTrait[];
  defaultOutfit: ProfileTrait[];
  variants: Array<{ id: string; traits: ProfileTrait[] }>;
  revision: string;
};
```

사용자 프로필, 검토한 로컬 프로필, 최근 성공 기록, 온라인 보완 자료를 출처와 함께 다룬다. 각 공급원 결과를 같은 품질의 공식 설정으로 취급하지 않는다. 캐시 자료는 age/stale을 기록한다.

기본 외형의 슬롯별 우선순위는 `이번 요청의 명시 조건 > 저장한 사용자 프로필 > 검토한 로컬 프로필 > 유효한 성공 캐시 > 필터를 통과한 CSV 후보 > 오래된 성공 캐시 > 온라인의 미해결 슬롯 보완`으로 정한다. 높은 순위에서 정한 값을 낮은 순위의 다른 색으로 덮지 않는다. 온라인 갱신 결과는 검증 후 다음 요청의 캐시 후보로 반영한다. 같은 우선순위에서 해결되지 않는 상충 값은 미확정으로 남기고 출처·제외 사유를 표시한다. 각 공급원의 내부 태그 선택은 기존 필터를 재사용하며, 이 순위를 공식 설정의 신뢰 확률로 해석하지 않는다.

온라인 related의 실제 frequency만 0.3 필터에 사용한다. fcdb·noob-wiki에 없는 frequency를 만들어 넣지 않는다. 이들 자료에는 기존 외형 분류·허용/제외·충돌·상한을 적용한다. 자동 보강에서 제외한 체형·구도·인원 태그를 다른 공급원이 다시 넣지 않게 하되, 사용자의 명시 요청까지 자동 외형 필터로 삭제하지 않는다.

### 9.2 이번 로드맵의 필수 데이터 도입

단계 3에서 다음을 실제로 작동시키는 것을 필수로 한다.

1. 사용자·로컬 한국어 별칭 자료의 읽기와 카테고리별 검색.
2. 기존 fcdb 공급원을 공용 필터에 연결하되 기본 OFF 유지.
3. noob-wiki 캐릭터·작가 CSV를 따로 읽는 어댑터와 검증된 시험 묶음. 캐릭터는 최소 감우·미쿠를 포함하고, 작가는 설치할 소형 목록을 명시한다. 캐릭터·작가별 지원 범위를 기록.
4. 성공한 온라인 외형의 영속 캐시. 외부 연결 없이 앱을 시작한 경우도 검사.
5. 데이터 매니페스트와 활성 버전 교체·복구.

이 단계는 “기존 메모리 캐시가 남아 있어서 된다”로 합격할 수 없다. 사전 설치된 로컬 묶음과 과거 성공 캐시가 각각 독립적으로 동작해야 한다. 설치된 작가 목록도 외부 조회 실패·빈 캐시 상태에서 category 1로 검색되어야 한다. 사용자가 고르기 전 작가를 자동 추가하지 않으며, 미등록 대상은 자료 없음으로 남기고 이름·외형을 임의 생성하지 않는다.

대량 전체 색인이나 SQLite 사용 여부는 저장 형식 선택이다. 기본 제품 기능의 완료를 SQLite 도입에 묶지 않는다. 현행 CSV/JSON으로 시험 묶음을 완성하고, 실제 검색 지연·메모리·Electron 패키지 호환 결과에 따라 확장한다. 전체 데이터셋을 반입하지 않은 단계는 `pilot coverage`로 표시하며 전체 캐릭터 지원이라고 보고하지 않는다.

### 9.3 데이터 매니페스트

필수 필드: `sourceUrl`, `sourceRevision`, `upstreamFile`, `upstreamSha256`(공개 값이 있으면), `localSha256`, `schemaVersion`, `exportPolicyVersion`, `rowCounts`, `categories`, `builtAt`, `licenseLabel`, `noticeFiles`, `coverage`.

Git commit, Git blob SHA, 다운로드 파일 SHA-256은 서로 다른 값이다. 공개 파일 페이지의 해시는 원격 고지값으로 기록하고 다운로드한 실제 바이트의 검산값과 구별한다.

새 자료는 버전별 임시 디렉터리에서 검증한 뒤 활성 매니페스트를 교체한다. 열 구조·카테고리·중복·대표 검색·파일 해시가 틀리면 기존 자료를 유지한다. 실패·빈 조회로 기존 성공 캐시를 덮지 않는다. Windows의 열린 파일·잠금에 대한 교체 실패도 기존 버전으로 계속 읽을 수 있어야 한다. 사용자 수정분은 공급원 갱신과 분리한다.

## 10. 인물별 의도와 RS 계약

### 10.1 인물 결정

수동 슬롯, 명시 핀, 정확한 이름 사전, 미해결 구간의 모델 추출을 순서대로 사용한다. 핀은 해당 인물을 확정한다. 다른 이름까지 생략하는 구동 방식은 단계 1–3에서는 유지하고, 단계 4부터 새로 만든 폼의 `pinPolicyVersion=2`에서 핀 의미를 `이 인물 고정`으로 바꾼다. 버전이 없는 기존 폼·프리셋은 1로 읽는다. 열기·일반 편집·다시 저장만으로 2로 바꾸지 않는다. 기존 폼에는 `고정한 인물 외의 이름도 찾기`를 명시적으로 켜는 전환을 제공하고, 그 선택 뒤 2를 저장한다. 설정을 초기화하지 않는다.

`subjectId`는 외형 부착과 최종 작성 전에 부여한다. 같은 캐릭터 두 명도 서로 다른 ID다. 작성기에는 ID와 입력 이름을 함께 주고, 반환의 누락·중복·알 수 없는 ID를 검사한다. 이름 문자열을 찾거나 남은 외형을 빈 슬롯에 이동해 대응시키지 않는다.

현행 `people: string[]`는 호환 경로로 유지하고 내부에서 슬롯 식별 ID를 붙인다. 이 ID만으로 원문의 어느 캐릭터인지 추정하지 않는다. 수동 구획 등 대응이 확정된 범위만 외형을 연결하고, 자동 레거시 응답의 대응이 불명확하면 외형은 미할당으로 둔다. ID를 지원하는 새 작성기 계약은 `people: [{subjectId, prompt}], scene`으로 구분된 버전에서만 활성화한다. 새 버전을 알리지 않고 기존 배열 항목을 객체로 바꾸지 않는다.

G4의 자동 다인 경로는 구현·검사한 ID 지원 스키마 버전을 요청에 명시해 사용한다. 반환 순서가 달라도 ID로 원래 슬롯에 매핑한다. 그 v2 요청에서 ID가 누락·중복·미등록이면 실패이며, 응답을 v1 문자열 배열로 조용히 재해석해 제출하지 않는다. 재시도 또는 유효한 수동 슬롯 경로를 사용한다. 레거시 스키마를 쓰는 별도 호환 경로는 시작부터 그 버전을 명시한다.

### 10.2 명시 조건

조건은 `{subjectId, slot, operation, value, sourceSpan}`으로 전달한다. operation은 keep/replace/add/exclude다. 사전 검색 결과 자체는 `unresolved`로 남기며 문장 의도 판정을 대신하지 않는다.

사용자 명시 조건을 먼저 적용하고, 지정하지 않은 속성만 기본 외형으로 채운다. 기본색을 빼는 것과 요청색을 넣는 것을 한 변경으로 처리한다. LLM 지시문도 자동 기본 외형 추측을 제한하되 사용자 명시 색·복장을 생략하지 않도록 맞춘다.

복장 교체는 기본복과 그 복장에 연결된 부속 후보를 교체한다. 복장 추가는 기본복을 유지한다. 제외 조건은 로컬·온라인·LLM 보강의 재삽입보다 우선한다. 다색 머리·오드아이는 단색 규칙의 명시 예외다. 상충하는 두 명시 조건을 게시 수로 해결하지 않는다.

### 10.3 다인 범위

앱의 지원 범위 2–6명을 유지한다. 자동 rs-layout은 모든 subjectId에 대해 외형 해결을 시도하고 3명에서 조용히 자르지 않는다. 네트워크 예산 안에서 로컬·캐시를 우선하며 자료가 없는 인물은 그 인물의 미확인 상태로 남긴다. 수동 세미콜론 경로는 슬롯별 호출이라는 기존 의미를 유지한다.

공통 장면에는 특정 인물의 외형을 자동 삽입하지 않는다. 일반 단일 프롬프트 다인 장면에서는 인물별 관계 문장으로 결합하고, RS 경로에서만 기존 노드의 슬롯·구분자 계약을 사용한다. 세미콜론 자체가 Anima의 영역 분리를 보장한다고 취급하지 않는다.

설치된 `RSMultiCharacterSampler`의 경로·리비전/파일 해시와 실제 prompt/negative/seed·image settings 처리부터 읽는다. 공개 최신 버전을 자동 설치하거나 사용자 노드를 교체하지 않는다.

## 11. 공개 구현 도입 명세

아래는 이번 작업에서 구현할 대상과 인수 증거다. DATA-02는 확장 후보로 구분한다. 현재 확인 상태는 공개 원문 검토와 도입 계획이며, 두 첨부 보고서에서 외부 코드·데이터 도입 완료 증거는 확인되지 않았다.

| ID | 선행 자료·고정 리비전 | 적용 대상과 완료 증거 | 그대로 가져오지 않을 부분 |
|---|---|---|---|
| EXT-01 | Anima Prompt Studio `8f0f4bc9556bfccaf75b0722c524e26ad96b3714`, `anima_core/tag_browser.py` | 단계 3 카탈로그: 읽기·가져오기 분리, 캐릭터/작가 스키마 분리, 검증 후 교체. 교체 실패와 이전 버전 조회 검사 | Forge·WD Tagger·LLM 런타임, `core_tags` 전체 자동 부착 |
| EXT-02 | RS Seasonal `4613b790790c14efbeeede43b2482c0414b30afb`, `vrs_int/TAG_DICTIONARY.md`, `tag_dictionary.py`, `text_knowledge.py`, `generation_state.py` | 단계 3 한국어 사전, 단계 4 원문 구간·후보·명시 제어 분리. 부정 표현과 인물 격리 검사 | 이미지 메모리·추가 모델, 단일 인물 `--resolve`를 다인에 그대로 적용 |
| EXT-03 | toyxyz `8291d9b65d56d65be55ee0f31df073d42b7d0eb6`, `nodes/image_prompter.py`, `nodes/anima_tags.py`, `nodes/anima_text.py`, `nodes/image_prompt_weights.py` | 단계 1 타입 검사, 단계 2 태그/문장·출처·가중치 보존과 결정 기록. 구조·가중치·반복 정리 검사 | 전체 노드 묶음, 추가 Qwen, 실패 원문 자동 제출, 쉼표 전면 분할·길이/시작어 추정·금칙어 기반 산문 삭제 |
| EXT-04 | tagcomplete `2706e306f65fb1d3f4a150e6eb57b874ab8ee240`, README translations | 단계 3 별칭 표시와 정식 키 삽입, 한국어 자료 어댑터. 괄호·모호한 별칭·카테고리 검사 | A1111 확장 전체, 출처 미확인 번역 CSV의 일괄 배포 |
| DATA-01 | noob-wiki `929c972dcc8aeecde42b7cd8931afe82cd864424`, `danbooru_character.csv`, `danbooru_artist.csv` | 단계 3 분리된 가져오기 어댑터, 외형·작가 검색 시험 묶음. 스키마·필터·차가운 캐시 오프라인 검사 | count/solo_count로 태그 빈도 생성, 캐릭터 trigger/core_tags 통째 삽입, 작가 자동 선택 |
| DATA-02 | hlibr metadata snapshot, README 확인 commit `e81b8d2e62fc46dfe70ebbb0223420d6bb94cafe` | 확장 후보: canonical/active alias. 채택 시 파일 리비전·해시 재검증, 색인 성능·패키지 검사 | implication 무조건 확장, 준비 전 전량 SQLite 배포 |

직접 읽은 대표 파일 blob SHA:

- EXT-01 `tag_browser.py`: `7f19ccbe16faf6d772e2688c19dff8bcadaec368`.
- EXT-02 `TAG_DICTIONARY.md`: `bc8da23982c8470915a18c5448a329d51ce33abf`.
- EXT-03 `image_prompter.py`: `0e878c5dc55ff203147b996d2da5a048f8ccd25b`; `anima_tags.py`: `b5948d125fa10b1e9677f71618f08d6327b3dced`; `anima_text.py`: `becffa3b74c6250be3aec9157a6b74dbc7c36cbb`.
- EXT-04 README: `d495692e1a2ebc08dc69bd2cb9d329e1b3dd1b4b`.

확인한 저장소 라이선스 표시는 EXT-01 MIT, EXT-02 Apache-2.0, EXT-03 GPL-3.0, EXT-04 MIT다. DATA-01 카드 표시는 Apache-2.0, DATA-02는 MIT다. 코드 파일과 외부 데이터 고지는 별도로 기록한다. 현재 결정은 필요한 동작·자료 계약을 참고해 현행 JS 구조에 구현하는 것이다. 실제 소스 재사용 시에는 해당 파일과 고지의 적용 범위를 도입 기록에 남긴다.

DATA-01의 캐릭터 열은 `character,copyright,trigger,core_tags,count,solo_count,url`, 작가 열은 `artist,trigger,count,url`이다. 작가 파일에 캐릭터 외형 열을 요구하지 않는다. 캐릭터의 core_tags에는 개별 태그 빈도가 없다. 작가 목록에 있다는 사실과 선택 체크포인트의 화풍 재현 성능은 별도다.

### 11.1 도입 기록 필수 열

`sourceId / pinnedRevision / file / adaptation / targetFile / dataArtifact / testIds / implementationStatus / verificationEvidence / runtimeStatus`.

상태는 `inspected → selected → implemented → contract-tested → app-tested → deployed`로 구분한다. 단계별 변경 파일·자료 해시·검사 결과가 없으면 다음 상태로 올리지 않는다. 공개 프로젝트 링크를 문서에 적은 것만으로 구현 완료 비율을 계산하지 않는다.

## 12. 출처

- S1: [Anima 공식 모델 카드](https://huggingface.co/circlestone-labs/Anima).
- S2: [ComfyUI 가중치·문자 처리](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy/sd1_clip.py).
- S3: [공개 RS MultiCharacter Sampler](https://github.com/raspie10032/ComfyUI_RS_MultiCharacter_Sampler). 설치판과 동일하다고 가정하지 않음.
- S4: [ComfyUI CFG 처리](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy/samplers.py).
- S5: [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc#object-serialization).
- S6: [Danbooru API](https://safebooru.donmai.us/wiki_pages/help:api), [태그 설명](https://safebooru.donmai.us/wiki_pages/help:tags), [관련 태그 계산](https://github.com/danbooru/danbooru/blob/master/app/logical/related_tag_calculator.rb).
- EXT-01: [tag_browser.py 고정 버전](https://github.com/sbaurizio/anima-prompt-studio/blob/8f0f4bc9556bfccaf75b0722c524e26ad96b3714/anima_core/tag_browser.py).
- EXT-02: [개인 사전 명세 고정 버전](https://github.com/raspie10032/RS-Seasonal-Prompt-Generator/blob/4613b790790c14efbeeede43b2482c0414b30afb/vrs_int/TAG_DICTIONARY.md).
- EXT-03: [image_prompter.py](https://github.com/toyxyz/ComfyUI_toyxyz_test_nodes/blob/8291d9b65d56d65be55ee0f31df073d42b7d0eb6/nodes/image_prompter.py), [anima_tags.py](https://github.com/toyxyz/ComfyUI_toyxyz_test_nodes/blob/8291d9b65d56d65be55ee0f31df073d42b7d0eb6/nodes/anima_tags.py), [anima_text.py](https://github.com/toyxyz/ComfyUI_toyxyz_test_nodes/blob/8291d9b65d56d65be55ee0f31df073d42b7d0eb6/nodes/anima_text.py).
- EXT-04: [번역 CSV 명세 고정 버전](https://github.com/DominikDoom/a1111-sd-webui-tagcomplete/blob/2706e306f65fb1d3f4a150e6eb57b874ab8ee240/README.md#translations).
- DATA-01: [noob-wiki 고정 리비전](https://huggingface.co/datasets/Laxhar/noob-wiki/tree/929c972dcc8aeecde42b7cd8931afe82cd864424), [작가 CSV](https://huggingface.co/datasets/Laxhar/noob-wiki/blob/929c972dcc8aeecde42b7cd8931afe82cd864424/danbooru_artist.csv), [데이터 카드](https://huggingface.co/datasets/Laxhar/noob-wiki).
- DATA-02: [metadata snapshot README](https://huggingface.co/datasets/hlibr/danbooru-tag-metadata-snapshot/blob/main/README.md), [확인한 README commit](https://huggingface.co/datasets/hlibr/danbooru-tag-metadata-snapshot/commit/e81b8d2e62fc46dfe70ebbb0223420d6bb94cafe).

