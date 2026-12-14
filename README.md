[분류: 오픈 소스 프로젝트] [분류: 생성형 인공지능] [분류: Electron 기반 소프트웨어] [분류: 로컬 LLM] [분류: ComfyUI]

# Gemma Studio

> **로컬 Gemma 4 채팅 도우미로 시작해, DGX 원격 LLM과 ComfyUI 멀티모델 스튜디오, TagCanvas급 이미지 워크벤치까지 통합한 올인원 크리에이티브 워크스테이션**

---

## 현재 최신 버전 한눈에 보기 (2026-12-15 기준)

| 구분 | 버전 / 식별자 | 기준 브랜치 · 커밋 | 비고 |
| :--- | :--- | :--- | :--- |
| **패키지 공식 버전** | `v0.2.0` | `asar_live/package.json` | Electron `38.8.6` 앱 버전 |
| **GitHub `master` 최신** | **`GS108 R7 v1.10.1`** | `origin/master` (`b175780`, 2026-12-06) | 태그 `gs108-r7-tagsearch-fix-v1.10.1-20261206` |
| **Header Release Hub 공식 최신** | **`v0.2.0 · SnapRef Sync v1.0.2`** | `origin/feat/snapref-upstream-sync-v1` (`82ba963` / `9332577`, 2026-12-14) | `release-metadata.json` · 태그 `gemmastudio-snapref-upstream-sync-v1.0.2-stable` |
| **현재 로컬 · 운영 최신 빌드** | **`TagCanvas 워크벤치 + 인기순 TOP 30 (2026-12-15)`** | `feat/tagcanvas-image-workbench` (`3f2b950`, 2026-12-15) | 운영 `app.asar` (`92`파일, `4,127,466` B, SHA-256 `6E0846AC...958`) |
| **내부 프롬프트·통합 리비전** | `PROMPT_POLICY_REVISION`: `gs108-official-presets-v3.3-20261214`<br>`ANIMA_PROMPT_POLICY_REVISION`: `gs108-anima-hybrid-v2.1-20261213`<br>`MOSS_YUME_POLICY_REVISION`: `gs108-mossyume-v1.10-20261206`<br>`SNAPREF_INTEGRATION_REVISION`: `snapref-upstream-sync-v1.0.2` | `main.js` · `prompt-extractor.js` | 라이브 ASAR(`2026-12-14 23:56` + `2026-12-15 00:15`) 기준 |

---

| 항목 | 내용 |
| :--- | :--- |
| **프로젝트명** | Gemma Studio (`gemma-studio`) |
| **GitHub 저장소** | https://github.com/loliRuriruri/gemmastudio |
| **최신 앱 버전** | `0.2.0` (`SnapRef Sync v1.0.2` · 운영 로컬 선행 `3f2b950`) |
| **플랫폼 / 런타임** | Windows (Electron `38.8.6`) + Go 런처·프록시 심 + Python (`ComfyUI`) |
| **주요 연동 백엔드** | DGX Spark (`vLLM` / LAN `Active-LLM`), Creator ComfyUI (`127.0.0.1:8313`) |
| **라이선스** | MIT License |
| **주요 지원 모델** | **LLM**: GLM-5.3-Flash, Qwen4, Qwen3.8<br>**이미지·영상**: MiniMax H3, Krea 2, Anima 2D, MOSS-Image / MossYume v0.2, Qwen Image 2.1, Ming-Image 0.2 Design |

```text
[목차]
1. 개요
2. 제작 배경 및 아키텍처 진화
3. 지원 모델 라인업 및 탭 구성
4. 핵심 기능 및 사용 가이드
5. 주요 개선점 및 알려진 한계
6. 버전별 패치노트 (연표)
7. 여담
```

---

## 1. 개요

**Gemma Studio**는 초기 설명(`Portable local writing and research assistant powered by Gemma 4`)에서 알 수 있듯, 본래 Windows PC에서 로컬 GGUF 모델(Gemma 4)을 돌려 글쓰기와 리서치를 보조하던 포터블 Electron 앱에서 출발했다.

그러나 후속 개발을 거치며 **"로컬 PC의 무거운 LLM을 원격 DGX Spark로 오프로딩"**하고, **"한국어 자연어를 6종의 이기종 로컬 이미지·영상 확산 모델(ComfyUI) 전용 공식 프롬프트로 자동 컴파일하는 Creator Hub"**가 결합되면서 사실상 **로컬 AI 종합 제작 스튜디오**로 탈바꿈했다.

특히 단일 모델 래퍼에 그치지 않고, 외부 도구였던 **TagCanvas Studio**의 이미지 분석·배경 제거·img2img 워크벤치를 흡수하고, **15만 4천 건 규모의 로컬 Danbooru 태그 DB**와 **한국어 캐릭터·일반 태그 사전**, **Lucian UX/UI 컴포넌트**를 통합한 점이 가장 큰 특징이다. ~~이름만 Gemma Studio지 정작 내부는 Qwen/GLM/Anima/MOSS/Ming/Krea/MiniMax가 다 들어있는 종합 선물세트다.~~

---

## 2. 제작 배경 및 아키텍처 진화

### 2.1. 1단계: 로컬 Gemma 4 → DGX Spark 원격 추론 전환 (`2026-10-31`)

초기 버전은 Windows PC 메모리에 약 17.3GB 크기의 Gemma 4 GGUF(`llama-server.exe`)를 직접 올려 구동했기 때문에 UI 포함 **Windows RAM을 18~20GB씩 점유**하는 문제가 있었다. 이를 해결하기 위해 **기존 앱의 요청 경로(`127.0.0.1:46454`)를 그대로 둔 채 중간에 Go 기반 호환 심(`llama-server-shim.exe`)을 끼워 넣는 방식**이 도입되었다.

```text
GemmaStudio.exe (Go 런처, ~1.8MB)
 └─ app\Gemma Studio Deployment.exe (Electron 38.8.6 · RAM ~0.6GB)
      ├─ [LLM API] HTTP → 127.0.0.1:46454 (llama-server-shim.exe)
      │                    ├─ SSH 터널 (18000 → DGX :8000 vLLM)
      │                    └─ 또는 LAN 직접 연결 (192.168.0.70:8888 GLM 등)
      └─ [생성 백엔드] HTTP → 127.0.0.1:8313 (Creator ComfyUI)
                                └─ RTX 5090 등 로컬 GPU 이미지·영상 생성
```

* **메모리 절감**: 로컬 `llama-server.exe` 상주(18~20GB)를 제거해 클라이언트 RAM 사용량을 **약 0.6GB** 수준으로 낮추면서도 SSE 토큰 스트리밍과 기존 대화 UI를 그대로 유지했다.
* **Go 런처 도입**: 원본 NSIS 인스톨러가 실행 시마다 `%TEMP%`에 수백 MB를 풀던 문제를 없애고, `ELECTRON_RUN_AS_NODE` 환경변수를 제거한 뒤 `app\` 폴더에서 즉시 실행하도록 개선했다.
* **패키징 구조 (`asar_live`)**: Electron 앱 소스를 `asar_live/` 단일 정규(Canonical) 트리로 통합하고, `pack-gs108.js` + `repack-asar.js` 스크립트로 92개 런타임 파일을 `app.asar`(4,127,466 bytes)에 패킹하는 배포 파이프라인을 구축했다.

### 2.2. 2단계: 무재시작 Active-LLM 추적과 Creator Hub 확장

이후 DGX 서버에서 여러 LLM(`GLM-5.3-Flash`, `Qwen4`, `Qwen3.8`)을 전환할 때 앱을 껐다 켜지 않아도 되도록 **Active-LLM Descriptor v1** 연동이 추가되었다. Control Center가 모델 전환 상태를 게시하면 심과 `main.js`가 `/v1/models` 일치 여부를 검증하고, 모델 리비전(`writerRevision`)이 바뀌었을 때 프롬프트 변환 캐시를 자동 무효화한다.

### 2.3. 3단계: `GS108` 프롬프트 계약 및 `TagCanvas` 워크벤치 이식

초기 한국어→영문 번역이 모델별 특성(Anima의 Danbooru 태그 순서 vs Qwen의 장문 관찰자 묘사 vs MOSS의 Layout JSON 등)을 뭉개는 문제를 해결하기 위해 `prompt-extractor.js`, `prompt-contract.js`, `anima-compiler.js`로 이어지는 **모델별 공식 프롬프트 계약(Prompt Contract) 계층**이 설계되었다. 최근에는 **TagCanvas Studio**의 강점이었던 이미지 메타데이터 분석, A/B 비교 뷰어, BiRefNet 기반 배경 제거, 상세 img2img 스튜디오까지 내재화했다.

---

## 3. 지원 모델 라인업 및 탭 구성

Creator Hub 상단 탭(`index.html`)은 생성 목적과 엔진에 따라 **9개 메인 탭 + 독립 img2img 워크벤치**로 나뉜다.

| 탭 이름 | 대상 엔진 / 모델 | 프롬프트 입력 철학 & 특징 |
| :--- | :--- | :--- |
| **MiniMax H3** | MiniMax H3 영상 | `<Picture 1>` / `<Video 1>` / `<Audio 1>` 슬롯 기반 시간축·카메라 워크 영상 생성. 효과음·환경음용 `audioPrompt` 동시 생성. |
| **Real** | Krea 2 (Turbo / Raw) | 자연어 영문 단락 프롬프트, `CFG=1`(Turbo) 및 `CFG 3.5`(Raw) 분기, `krea2_identity_edit_v2` 편집, `Hires.fix` 업스케일. |
| **Anima** | **Anima 2D** (`Base v1.0`, `Aesthetic v1.1`, `Turbo v1.2`, `Turbo v1.2b`) | Danbooru 태그 + 짧은 자연어 하이브리드. 체크포인트별 `score_*`/부스터 태그 자동 필터링. **품질 엔진(FAST/DETAIL)**, **SnapRef v3(최대 8슬롯)**, **다인 샘플러(2~6인 분할)**, **3D 카메라 각도 UI**, **Style DNA** 집약. |
| **MOSS** | MOSS-Image (`SFT`, `Base`, **MossYume v0.2 INT8**) | 영문 캡션 또는 태그+산문 하이브리드(`MossYume`). `CFG 3 / Shift 5 / SLG 레이어 22`. **`moss-layout.js`**로 좌상단 `xyxy` 초안을 중앙 원점 `yxyx` JSON으로 컴파일. MOSS SnapRef PRE1 지원. |
| **QWEN** | Qwen Image 2.1 (`Noct-Q V3/V4` 포함) | 관찰자 시점의 장문 영문 묘사(위치 기반 서술 + 조명 별도 문장 + 원문 문자 인용) 및 원본 불변성 기반 정밀 이미지 편집. |
| **Ming Design** | Ming-Image 0.2 Design | 포스터·UI·인포그래픽 특화. **Figma 스타일 JSON 레이어 모드**, 8장 참조 편집, **Layer 분해 모드 + ZIP 내보내기**, **`RGBA` 4채널 투명 배경 생성**. |
| **Comic Studio** | 만화 페이지 제작기 | 다컷 만화 구성 및 애니메이션 코믹 페이지(`animated_comic_page.py`) 출력. |
| **메타데이터** | TagCanvas 이식 분석 워크벤치 | PNG 청크/EXIF 조회, **하이브리드(WD+비전) 분석**, A/B 비교, 크롭, **자연어→Danbooru 태그 기반 "이 캐릭터로 바꾸기"**. |
| **Gallery** | 생성 결과 캐러셀 & 뷰어 | Lucian #058 캐러셀, 우클릭 컨텍스트 메뉴(독립 뷰어·img2img·업스케일·배경 지우기). |

---

## 4. 핵심 기능 및 사용 가이드

### 4.1. 한국어 → 모델별 공식 프롬프트 자동 변환

* **동작 방식**: 한글로 장면(`예: 젠틸돈나가 야외에서 온천욕을 즐기는 장면`)을 입력하면, 활성 LLM이 대상 모델의 공식 프롬프트 규격에 맞춰 영문/태그로 변환한다.
* **캐릭터 외형 DB 자동 보강 & 고정(Pin)**: Danbooru 캐릭터 CSV와 로컬 태그 DB를 조회해 `gentildonna \(umamusume\)`, `horse ears`, `braid` 같은 외형 태그를 자동 주입한다. 단, 사용자가 프롬프트에 다른 머리색·눈색·의상을 명시하면(`applyExplicitSubjectConstraints`) 기본 외형을 덮어쓰도록 충돌을 방지한다.
* **수위(4단계) × 충실도(3단계)**:
  * **수위**: `전체이용가(safe)` · `약한 노출(sensitive)` · `성인(nsfw)` · `노골적(explicit)`
  * **충실도**: `설명 충실(strict)` · `균형(balanced)` · `창작 확장(creative)`
* **수동 태그 유지 & 슬롯 격리**: 변환 결과에서 직접 가중치(`Ctrl+위/아래` 또는 `−/+`)를 조정하거나 수동 태그를 추가한 뒤 설정만 바꿔 재변환해도, 수동으로 넣은 태그·가중치는 사라지지 않고 병합 유지된다.

### 4.2. 155K 로컬 Danbooru 태그 DB & 인기 TOP 30 빠른 삽입 (`로컬 선행`)

* **로컬 DB (`booru-tag-db.js`)**: HDiffusion historical Danbooru 태그 데이터(**154,958건**)와 한글 캐릭터·일반 태그 사전을 결합해 오프라인 0ms 검색을 제공한다. 설정에서 HuggingFace 스냅샷 최신화도 가능하다.
* **빈 칸 클릭 인기순 TOP 30**: 크리에이터 하단 액션바의 **`작가`** / **`작품·시리즈`** / **`태그`** 입력칸을 비운 채 클릭·포커스하면, `commentary_request`·`bad_id` 같은 관리용 노이즈를 제외한 **인기순 TOP 30** 목록이 즉시 열린다. 선택한 칩은 `0.5~1.8` 범위의 가중치 버튼을 달고 생성 시 프롬프트 뒤에 자동 합성된다.
* **커서 위치 자동완성 & `Ctrl+K` 통합 팔레트**: 프롬프트 입력창에서 `@`로 작가를 부르거나 영문/한글 태그를 타이핑하면 커서 위치에 즉시 삽입되며(Anima일 때는 괄호 `\( \)` 자동 이스케이프, 산문형 모델은 자연어 치환), `Ctrl+K`(Lucian #471/#429)로 태그·작품·포즈 통합 검색이 가능하다.

### 4.3. Anima 특화 기능 (SnapRef v3 · 다인 샘플러 · 3D 카메라 · 품질 엔진)

* **Anima SnapRef v3**: 최대 **8장**의 참조 이미지를 넣고 카드마다 강도(`0~2`)와 역할(`캐릭터`/`화풍`/`혼합`)을 지정한다. 자주 쓰는 조합은 **참조 세트**로 저장하고, 동일 시드 기준 `설정 단독 비교` vs `실사용 비교`로 2~4장을 한 번에 생성해 강도(`1.0 vs 0.4`)와 `Fidelity`(`1.0 vs 0.5`) 차이를 대조할 수 있다.
* **다인 샘플러 (RS Sampler)**: 프롬프트에 세미콜론(`;`)으로 인물을 나누면(2~6명) 화면 왼쪽부터 영역을 분할해 렌더링한다. 자연어로 여러 인물을 적어도 자동 변환 시 인물별 슬롯과 `공통 장면`으로 자동 분리해 준다.
* **3D 카메라 각도 조절**: 3D 오빗 캔버스를 마우스로 돌려 방향·높이·거리·기울기를 잡으면 `camera`, `DSLR` 같은 소품 명사 대신 순수 시점·구도 토큰만 삽입해 엉뚱한 카메라 물체가 그려지는 현상을 막는다.
* **Anima 품질 엔진 (`anima-pipeline.js`)**: 단순 Lanczos 확대를 넘어 `FAST(전용/일반)` / `DETAIL 일반(DetailerForEach + UltimateSDUpscale)` / `DETAIL 전용(SAM3_Detect + LAKIS_DETAIL + LAKIS_SCOPE)` 파이프라인을 선택해 1.5x / 2x 고해상도 보정을 수행한다.

### 4.4. TagCanvas 스타일 이미지 워크벤치 (`로컬 선행`)

* **이미지 분석 & A/B 비교**: 우클릭 메뉴나 `메타데이터` 탭에서 이미지를 열어 PNG 메타데이터를 읽거나, `WD 태그 + 비전` 하이브리드 분석으로 역프롬프트를 뽑는다. 상단의 `이 캐릭터로 바꾸기` 입력칸에 캐릭터명이나 한글 묘사를 적으면 기존 구도·의상·배경을 유지한 채 해당 캐릭터의 Danbooru 태그로 치환해 준다.
* **배경 지우기**: `애니·일러스트` 엔진과 `사진·일반` 엔진(BiRefNet 기반)을 전환하며 투명 PNG를 저장한다.
* **img2img - 그림으로 다시 그리기**: `간단`/`상세` 모드를 분리해 `다듬기`, `분위기·그림체 바꾸기`(수채화·유화·픽셀 아트 등 **18종 스타일 칩** + AI 영문 변환), `부분 수정`(브러시/지우개/모습선택/배경선택), `많이 바꾸기`를 지원한다.

---

## 5. 주요 개선점 및 알려진 한계

저장소의 종합 감사 문서(`STUDIO_FULL_SYSTEM_AUDIT_KO.md`) 및 최근 코드 분석에서 확인된 구조적 특징과 개선 과제는 다음과 같다.

1. **`성인` / `노골적` + `창작 확장` 변환 시 품질 편차**:
   * `main.js`의 프롬프트 변환 호출 시 `strict`/`balanced`/`creative`에 관계없이 LLM **`temperature: 0.55`**가 고정되어 있어 `창작 확장` 특유의 어휘 다양성이 충분히 올라가지 않는 편이다.
   * 특히 `anima-turbo-v1.2` / `v1.2b`는 8스텝 `CFG=1` 환경이라 네거티브 프롬프트가 반영되지 않으며, 창작 확장 시 `~18~26`개 태그 상한이 걸려 있어 캐릭터 외형 태그가 자리를 차지하고 나면 구도·조명 확장이 빈약해지거나 고수위 태그 충돌로 해부학이 뭉개질 수 있다.
2. **원격 LLM 의존과 Style DNA 제약**:
   * 로컬 Gemma 4를 제거하고 DGX 원격 추론 구조로 전환한 만큼, DGX 서버 또는 LAN Active-LLM(`192.168.0.70:8888` 등)이 연결되어 있어야 자연어→프롬프트 자동 변환이 동작한다.
   * **Style DNA** 신규 이미지 분석 기능은 DGX1 `Qwen4` 전용 엔드포인트(`STYLE_DNA_EXTRACT_URL`)를 사용하므로 `GLM` 연결 모드에서는 비활성화(`ANALYZER_UNAVAILABLE`)된다.
3. **네트워크 포트 및 레거시 로그 관리**:
   * 감사 문서(`GS-07`)에 따르면 `dgx1`/`dgx2` 자동 터널 후보와 수동 PowerShell 터널 스크립트의 로컬 포트(`18000`/`18020`)가 겹칠 경우 폴백 전환이 일어날 수 있다.
   * 과거 초기 심 빌드에서 남긴 대용량 `_shim.log`는 `GS-05` 패치로 기동 시 `10MB` 이상이면 `.legacy-*.bak`으로 자동 아카이빙하고 `5MB` 단위로 순환하도록 개선되었다.
4. **레거시 테스트 스위트 격리 문제 (`GS-08`~`GS-10`)**:
   * `gs108-entry.test.cjs`와 `gs108-r-regression.test.cjs` 등 일부 구형 테스트 파일은 VM 목업 누락(`AnimaCameraAngle` 미정의)이나 핸들 미종료, 운영 데이터 경로 참조 문제를 안고 있어 최신 기능 테스트(`gs108-booru-tag-db-autocomplete`, `gs108-anima-hybrid-tagging-v2`, `image-workbench` 등)와 분리해 운용 중이다.
5. **로컬 선행 브랜치 vs GitHub `origin/master` 간 격차**:
   * GitHub `origin/master`는 `GS108 R7 v1.10.1` (`b175780`)에 머물러 있으며, `SnapRef v3`·`Prompt Studio v3`·`SnapRef Upstream Sync v1.0.2`는 별도 원격 브랜치에, **`TagCanvas 워크벤치`·`UI/UX 감사`·`인기순 TOP 30`은 로컬 `feat/tagcanvas-image-workbench` 브랜치에만** 커밋되어 있다.

---

## 6. 버전별 패치노트 (연표)

### 원격 `master` 계보 (GS107 → GS108 R7)
* **초기 기반 (`aa8e6ce`, `24f5dcf`, `2384a03`)**:
  * `GS107` 소스 스냅샷 및 `GS108` A–F 격리 수정 반영.
  * 정규 소스·테스트·ASAR 패커를 `asar_live/` 단일 디렉터리로 통합 (`pack-gs108.js`).
* **`v1.6.1` (`935008a`, `a96c3a5` · `2026-12-03`)**:
  * 모델별 공식 프리셋·프롬프트 정책 재확립, 프롬프트 재변환 무효화 및 수동 편집 병합(`GS108 R7`) 수정.
* **`v1.7` ~ `v1.7.1` (`8ef4d51`, `147e8ca` · `2026-12-03`)**:
  * **Ming-Image 0.2 Design** 통합(Design / 8장 참조 Edit / 실험적 Layer 분해 · BBox UI · ZIP 내보내기).
* **`v1.8` ~ `v1.8.2` (`9375e0b`, `215ebf8`, `9f904ee` · `2026-12-04`)**:
  * **SnapRef Mix**(`PRE1 Mix` 노드) 도입 및 **Anima Turbo v1.2 / v1.2b** 독립 프리셋·중립 프롬프트 정책 분리.
  * 레거시 Anima IP-Adapter 제거 및 Anima i2i 파이프라인 수정.
* **`v1.9` ~ `v1.9.1` (`94171b6`, `9f57f33` · `2026-12-04`)**:
  * **LAKIS DETAIL / SCOPE** 및 Task 0 기반 Anima 품질 엔진(FAST/DETAIL) 통합, `_original` 페어링 보존.
* **UI 대개편 (`4b5a712`, `dc04d76`, `f133641`, `ecc7213`, `624bada`, `5f6bb15` · `2026-12-04`)**:
  * Lucian UI 팩(`#001` 자석 버튼, `#471` Ctrl+K 팔레트, `#063/#070/#072/#056`, `#087` 비교 슬라이더, `#058` 캐러셀, `#094` 마키), 1열 컴팩트 레이아웃 및 호버 툴팁 도입.
* **`v1.10` ~ `v1.10.1` (`206adb0`, `b175780` · `2026-12-06`)**:
  * **MossYume v0.2 INT8** 카탈로그·ER-SDE 허용 목록 등록, 프롬프트 태그 검색·가중치 팝오버·캐릭터 외형 조회 통합.

### 기능 브랜치 확장 (`2026-12-10` ~ `2026-12-14`)
* **Style DNA Stage G (`c875343`, `fdd23a3`)**:
  * 모델별 LoRA 그룹핑 및 Style DNA 비전 분석·적용 파이프라인 구축.
* **Anima SnapRef v3 Complete (`35dc0cf`, `db5455f`, `5d6bdd1` · `2026-12-13`)**:
  * 최대 8슬롯 참조 계약, 붙여넣기/갤러리 연동, 블렌드/세트 저장, 고정 시드 2~4장 비교 생성 구현.
* **Prompt Studio v3 (`634e787`, `cf51c1e`, `4114f07`, `24fec5f` · `2026-12-13`~`14`)**:
  * **Anima Tag-First Hybrid v2** 태깅(중복 제거·인원 가드·실사 노이즈 차단).
  * **Phase 1**: 155K Danbooru 로컬 DB + HuggingFace 업데이터 + 캐럿 Booru 자동완성.
  * **Phase 2**: Dynamic Prompts 엔진 & 와일드카드 관리자.
  * **Phase 3**: TagCanvas 포즈/구도 카드 브라우저 & 카메라 시점 필터.
* **Active-LLM Auto-Connect & Camera Angle Fix (`526caaf`, `a4282cc`, `079af87`, `53b2a60` · `2026-12-14`)**:
  * DGX 활성 LLM 무재시작 자동 추적(`Descriptor v1`), 출력 파일 삭제·복사 경로 보안 가드, Anima 카메라 각도 DSLR 물체 생성 방지, 상단 **Header Release Hub (`#057/#061/#067`)** 추가.
* **SnapRef Upstream Sync `v1.0.2` (`6827a01`, `9332577`, `82ba963` · `2026-12-14`)**:
  * Anima(`faabbf73`)·MOSS(`a2980cf5`) 업스트림 동기화, Update Center UI, 구문 `passed` 필수 및 커밋/해시 결합 Fast Track 검증 게이트 적용.

### 최신 TagCanvas 워크벤치 & UX 패치 (`로컬 선행`: `feat/tagcanvas-image-workbench` · `2026-12-14`~`15`)
* **TagCanvas 이미지 워크벤치 이식 (`f3998ac` ~ `35c75fc`)**:
  * 우클릭 컨텍스트 메뉴, A/B 비교, 독립 줌/드래그 뷰어, BiRefNet 배경 제거(애니/사진 일반 엔진), 18종 스타일 칩 & 인페인트 마스크 도구를 갖춘 `img2img` 스튜디오 이식.
* **UI/UX 감사 및 Lucian #433/#429/#412 적용 (`3ec46ac`)**:
  * 불필요한 2열 배치 1열화, 설명문구의 호버 도움말 전환, 뷰어·검색창·토글 UI 개선.
* **분석 탭 캐릭터 치환 & 감사 동기화 (`4b8e250`, `7530200`)**:
  * 분석 탭 `"이 캐릭터로 바꾸기"` 한글/영문 자동완성 및 자연어→Danbooru 태그 치환 + 폴백 구현, `moss-layout.js`·`audit b1~b11` 라이브 빌드 동기화(`nsfw` 태그 일관성 및 `gs108-official-presets-v3.3`).
* **빈 칸 인기순 TOP 30 즉시 오픈 (`3f2b950` · `2026-12-15`)**:
  * 크리에이터 액션바 `작가`/`작품·시리즈`/`태그` 빈 입력칸 클릭 시 로컬 155K DB에서 노이즈를 제외한 인기순 TOP 30 목록이 오프라인 즉시 표시되도록 개선.

---

## 7. 여담

* 프로젝트의 이름과 `package.json`은 여전히 `gemma-studio` / `powered by Gemma 4`를 유지하고 있지만, 실제 런타임은 DGX 원격의 `GLM-5.3`이나 `Qwen` 계열 LLM이 프롬프트 설계자 역할을 맡고 생성은 `ComfyUI`의 다종 모델이 처리하는 철저한 분업 구조로 진화했다.
* 로컬 작업 폴더 루트와 보고서 파일명(`.codex/worktrees/...`, `*_KO.md`)을 보면 **실장비(RTX 5090 + DGX Spark) 테스트와 여러 AI 코딩 에이전트(Codex, Claude Code, Antigravity)의 감사·패치 워크플로**를 적극 병행하며 단기간에 기능을 폭발적으로 확장해 온 흔적이 곳곳에 남아 있다.
* 그 덕분에 UI/UX 컴포넌트는 한국 오픈소스 디자인 토큰(Lucian Labs UI Prompt `#001`, `#058`, `#412`, `#429`, `#433`, `#471` 등)이 촘촘히 녹아들어 있으며, 한·영 혼용 Danbooru 태그 생태계에 맞춘 디테일(가중치 단축키, 괄호 이스케이프, 캐릭터 외형 충돌 방지)이 매우 세밀하게 다듬어져 있다.
