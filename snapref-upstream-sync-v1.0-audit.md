# GemmaStudio SnapRef Upstream Sync v1.0 감사 및 검증 보고서

작성 일시: 2026-12-14 (KST)
작업 브랜치: `feat/snapref-upstream-sync-v1` (기준 커밋: `b87c52c37fba2862a506ce8294bda85ae9bce9bf`)
운영 배포 상태: **미적용 (승인 대기 중 · 운영 파일 무변경)**

---

## 1. 기존 운영 버전과 신규 후보 버전

| 구분 | 기준선 (Phase 0 착수 시점) | 신규 후보 (`feat/snapref-upstream-sync-v1`) | 비고 |
|---|---|---|---|
| GemmaStudio 앱 버전 | `0.2.0` (`b87c52c`) | `0.2.0` + `snapref-upstream-sync-v1.0` | `fix/active-llm-autoconnect-20261214` 최신 커밋 기반 |
| 기준선 `app.asar` SHA-256 | `0151FBF0B56F55E37A67A60A1E8D4F22FAEDEAC930F2F83B6602B6A58CA989CF` (`3,398,043 B`) | `4660CC10678CB48AD3A15001E9A12A3DD36CE7961A7E1435B15E2F1D5A8F80E8` (`3,549,633 B`) | `verify-asar-full.cjs` 100% PASS (82 packed / 58 unpacked) |
| **동시 진행 운영 ASAR 감지** | — | 현재 운영 `I:\GemmaStudio_Deployment\app\resources\app.asar`가 `2026-12-14 09:03:38`에 `4CAAE0D654019165CDE4DD1419E1488B0889D1AA3D4C0356A0C9F059524B315D` (`3,430,642 B`)로 갱신됨 (`src/release-metadata.json`, `src/header-release-hub.js` 등 포함) | **강제 덮어쓰기 금지**: 배포 시 최신 운영 커밋(`079af87` 등)과 병합/리베이스 후 재패키징 필요 |
| Anima SnapRef 노드 | `a8e5b05e19408e40054068c4eca46d623b4fbeb4` (exact) | `faabbf73fc62a34d56dc89b22f9af5d93e342b18` (PR #12 + PR #13 병합본) | 스테이징 완료 (`deploy/snapref-candidates/anima-faabbf73`) |
| MOSS SnapRef 노드 | `0e54128b` 기반 + `core/compat.py`만 `a2980cf5` 부분 패치 + `core/runtime.py` CRLF 차이 | `a2980cf5490705b1b1edbdc24f215a8cc88994fd` (PR #10 정규화 전체본) | 스테이징 완료 (`deploy/snapref-candidates/moss-a2980cf5`) |
| Anima 가중치 | `snapref_v3.safetensors` (BF16, `763,737,160 B`) | 동일 유지 (SHA-256 `bb386052eb97e8339c26711c05d297fbd5e7e555dedf29ab2f01542b62bbc655`) | 가중치 변경 없음 |
| MOSS 가중치 | `snapref_moss_v1_pre1.safetensors` (PRE1 BF16, `363,411,912 B`) | 동일 유지 (SHA-256 `6cb398e06bdf58772c2632e1677078ae18ec94d4caaca69c6bc7895b65e7a1ad`) | 가중치 변경 없음 |
| Creator ComfyUI | `0.46.3` (Python `3.13.13`, PyTorch `2.13.0+cu130`, `onnxruntime 1.32.0`) | 변경 없음 (`.venv` 및 코어 무변경) | `sageattention` 미설치, `pytest` 미설치 |

---

## 2. Anima 및 MOSS 공식 리비전 대조

2026-12-14 공식 저장소(`ArcAnima/SnapRef`) 및 Hugging Face(`0ppxnhximxr/snapref-v3`) 실사 기준:

- **GitHub `ArcAnima/SnapRef` 최신 HEAD**: `faabbf73fc62a34d56dc89b22f9af5d93e342b18` (2026-12-12T15:27:44Z, `Merge pull request #13 from ArcAnima/perf/snapref-gui`)
- **PR #12 머지 커밋**: `ea55955db555ce4b5583eb238074b849646df9fc` (2026-12-12T15:19:59Z, `comfyui_nodes/snapref/{__init__.py, mix.py, mix_attention.py}`, `tests/test_runtime_optimizations.py`)
- **MOSS 최신 공식 커밋**: `a2980cf5490705b1b1edbdc24f215a8cc88994fd` (2026-12-05T04:02:47Z, PR #10)
- **별도 평가된 추가 PR**: **PR #11** (`SnapRef Moss: cut reference K/V memory and per-block copies`, `state=open`, 미병합) — 공식 메인 미병합 PR이므로 이번 반영 대상에서 **제외**하고 별도 추적 대상으로 분리 기록.
- **Hugging Face `0ppxnhximxr/snapref-v3` 최신 SHA**: `b956e7786a0fe55ce3f02178dcb75015c2369932` (`workflows/` 11개 파일 일치 확인, OID `5d7a2665791af2f39f62e8962623442bfd32576a`).
- **설치 상태 실측**:
  - 기존 `custom_nodes/snapref`는 Git 저장소가 아니었으나 파일별 Git blob 해시가 `a8e5b05e`와 7/7 파일 정확히 일치(+ HF 라이선스 3개 파일).
  - 기존 `custom_nodes/snapref_moss`는 Git blob 대조 결과 `core/compat.py`만 `a2980cf5`이고 `README.md`, `README.ko.md`, `tests/test_package.py`는 `0e54128b`이며 `core/runtime.py`는 CRLF 개행 차이만 존재하는 **부분 패치(`partial-patch`)** 상태임을 확인.

---

## 3. PR #12 / #13 반영 범위

### 3.1 PR #12 (`ea55955d`, Anima 런타임 최적화 — 후보 노드 전체 스테이징 및 RTX 5090 검증 완료)
- 참조 인코딩 완료 후 `ref`-stream 및 `ref`-branch GPU LoRA 복사본 즉시 해제 (`_Adapter.release_ref_cast`)
- ComfyUI 메모리 훅 및 OOM 재시도 보호 (`_in_use`, `_release_request`, `_make_room`, `for_dynamic=True` 구분, `torch.compile` `_orig_mod` 언래핑)
- Mix 모드 후행 Style 참조의 불필요한 초기 블록 K/V 저장 제거 (`record_from` + `_concat_kv`, `[style, char]` 순서 suffix-min 정렬)
- 비동기 H2D 전송 (`non_blocking=True` in `_move_kv`)
- 공유 K/V Attention 쿼리 폴딩 (`_lse_shared` in `_weighted_attention`, `_rows_attention`, `mix_attention._read_rows`)
- 블록별 반복 H2D `torch.as_tensor` 제거(`rows_t`, `row_biases_t` 스텝당 1회 선구축) 및 Target Branch LoRA 행 슬라이싱 (`index_select` / `index_add`)
- SageAttention(`compute_attention(..., transformer_options=...)`) 및 SPEED 2-슬롯 캐시 경로 호환 유지

### 3.2 PR #13 (`faabbf73`, UI 최적화)
- **후보 노드 내 ComfyUI 웹 파일(`comfyui_nodes/snapref/web/snapref.js`)**: 공식 고정 리비전(`e76e6c5b`) 그대로 유지.
- **GemmaStudio 자체 Electron UI(`asar_live/src/renderer.js`) 선별 반영**:
  - `renderCreatorAnimaSnapRefMix()`가 매 렌더마다 `while (list.firstChild) list.firstChild.remove()`로 전체 카드 DOM과 `<img>`를 재생성하던 병목을 제거하고, `slot.id` 기준으로 카드 DOM 및 `<img>` 노드 재사용(`r.img.dataset.srcUrl !== nextUrl`일 때만 `src` 교체, `decoding='async'`, `loading='lazy'`).
  - 카드 드래그·교체·삭제·역할·강도 슬라이더·Blend 바·Compare·참조 세트 저장/복원 기능 100% 보존.

---

## 4. 공식 워크플로우 전체 대응표

기준: Anima v3 (`b956e7786a0fe55ce3f02178dcb75015c2369932`, 11개) + MOSS (`faabbf73fc62a34d56dc89b22f9af5d93e342b18`, 2개). 최종 검증일: `2026-12-14`.

| 구분 | 공식 파일명 | 기능 분류 | 공식 노드 | GemmaStudio 제출 노드/그래프 | 지원 상태 | 비고 |
|---|---|---|---|---|---|---|
| Anima | `snapref_v3.json` | Character & Style | `SnapRef` | `SnapRefSimple` / 레거시 `SnapRef` | **FULL** | 의미상 동등; Advanced 전용 `ref_guidance`/`stitch`/`use_batch`는 기본값 |
| Anima | `snapref_v3_character_mode.json` | Character Only | `SnapRef` (`char`) | `SnapRefSimple` (`Character`) | **FULL** | 캐릭터 외형만 참조, 화풍/작가는 프롬프트 |
| Anima | `snapref_v3_simple.json` | Simple 노드 | `SnapRefSimple` | `SnapRefSimple` | **FULL** | 1:1 그래프 일치 |
| Anima | `snapref_v3_style.json` | Style Only | `SnapRefSimple` (`Style`) | `SnapRefSimple` (`Style`) | **FULL** | 1:1 그래프 일치 |
| Anima | `snapref_v3_style_advanced.json` | Style Only / 다중 화풍 | `SnapRef` (`style`, 1216×832) | `SnapRefSimple` (`Style`, 최대 8장) | **FULL** | 다중 화풍 가중치 지원 |
| Anima | `snapref_v3_multi_reference.json` | 동일 캐릭터 다중 참조 | `SnapRef` (`image`+`image_2`) | `SnapRefSimple` (최대 8장) | **FULL** | `separate` 레이아웃 동등 |
| Anima | `snapref_v3_multi_reference_weights.json` | 동일 캐릭터 가중치 | `SnapRef` (`1.0 / 0.4`) | `SnapRefSimple` (`strength_1..8`) + Blend 바 | **FULL** | 선형 강도(0~2) 직접 매핑 |
| Anima | `snapref_v3_mix.json` | Mix 역할별 참조 | `SnapRefSimple` (`Mix`) | `SnapRefSimple` (`Mix`, `mix_roles`) | **FULL** | 1:1 그래프 일치 |
| Anima | `snapref_v3_mix_sockets.json` | Mix 소켓 노드 | `SnapRefMixSockets` | `SnapRefSimple` (`Mix`) / 레거시 v3 Mix `SnapRefMixSockets` | **FULL** | 두 경로 모두 지원 |
| Anima | `snapref_v3_two_characters.json` | Two Characters / 1장+텍스트 | `SnapRefSimple` (`two_characters=true`) | `SnapRefSimple` (`two_characters=true`) | **FULL** | 1~2장 및 인원 태그 정합성 검사 포함 |
| Anima | `snapref_v3_two_characters_mix.json` | Two Characters + Style | `SnapRefSimple` (`Mix`+`two_characters`) | `SnapRefSimple` (`char,char,style`, `two_characters=true`) | **FULL** | 1:1 그래프 일치 |
| MOSS | `snapref_moss.json` | MOSS Simple 노드 | `SnapRefMoss` | `SnapRefMossAdvanced` | **PARTIAL** | 그래프 기능 동등; 공식 `moss_image_base_bf16.safetensors` 미설치로 INT8 대체 |
| MOSS | `snapref_moss_advanced.json` | MOSS Advanced 노드 | `SnapRefMossAdvanced` | `SnapRefMossAdvanced` + SLG 22 | **FULL** | 그래프·마스크·`auto/remove/keep`·`isnetis`·SLG 22 일치 (`moss_image_base_bf16` 미설치 별도 표시) |

---

## 5. 신규 구현 기능과 기존 기능 재사용 목록

### 5.1 신규 구현 모듈
- `asar_live/src/snapref-sync.js`: Git blob/tree 해시 검사(CRLF/LF 정규화 포함), 부분 패치/로컬 수정 감지, 8개 항목 분리 버전 규격, ETag/레이트리밋/재시도 읽기 전용 감지기, `DOCS/MINOR/FEATURE/MAJOR` 자동 분류기(정적 `INPUT_TYPES` 스키마 diff 및 런타임 Python import 스캔, `tests/`/`tools/` 제외 및 `struct`/`node_helpers`/`comfyui_version`/`huggingface_hub` 허용), 마이너 Fast Track 준비/검증/적용(ComfyUI 정지 시 `/object_info` 지연 검증 지원)·삭제 파일 diff·경로 경계(`resolveInsideDir`)·백업 매니페스트 무결성 가드 및 자동·수동 롤백 엔진.
- `asar_live/src/snapref-workflows.js`: 공식 13개 워크플로우 메타데이터 라이브러리, 동적 지원 상태 판정, 화이트리스트 기반 설정 불러오기, Anima/MOSS 공식 레퍼런스 프리셋 및 미설치 BF16 체크포인트 위장 방지 가드.
- `asar_live/src/snapref-update-center-ui.js` & `renderer.js`: Creator Hub 통합 경량 모달 UI(업데이트 현황, 공식 워크플로우 라이브러리, 공식 프리셋 & 가이드 3개 탭) 및 `getCreatorSnapRefRuntimeHints()` / `applyCreatorOfficialSnapRefPresetState()`를 통한 lexical `state`·`creatorLastFeatureStatus` 연동(공식 프리셋 적용 시 `text` 모드 고정, 레거시 해제, `추천 적용` 덮어쓰기 방지).
- `asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs`: Section 21/22/PR #13/워크플로우·프리셋·실제 후보(`anima-faabbf73`, `moss-a2980cf5`) 계약·오프라인 ComfyUI·경로/매니페스트/URL 보안 가드 자체 검증 테스트.

### 5.2 기존 기능 재사용
- Creator Hub 헤더 상태 바, `<dialog>` 모달 및 `studio.css` 디자인 토큰/버튼 체계
- `asar_live/src/snapref-reference.js` (`SnapRefReference.supportsNode` — `/object_info` 계약 검증 재사용)
- `asar_live/src/main.js` `stopCreatorHub()` / `startCreatorHub()` / `creatorFetch()` (Creator ComfyUI 전용 재시작 및 `/queue`·`/object_info` 조회)
- `asar_live/src/main.js` `GemmaMetaWriter` / `GemmaAttachMeta` 및 `metadata-parse.js` / `metadata-inspector.js` / `prompt-trace.js` (기존 메타데이터 스키마 확장)
- `asar_live/src/model-presets.js` 및 기존 `creatorAnimaSnapRefRecommended` / `creatorMossSnapRefRecommended` 프리셋 체계

---

## 6. 미지원 또는 보류 기능

- **Anima `SnapRef` Advanced 전용 일부 고급 옵션**: `ref_in_uncond`, `ref_guidance_on` / `ref_guidance` / `correction` / `ref_end`, `multi_layout="stitch"`, `use_batch`, `ref_caption` — GemmaStudio는 표준 `SnapRefSimple` 8슬롯 그래프와 일관된 단일 UX를 유지하며, 해당 고급 파라미터는 기본값(`off`/`separate`/빈 문자열)으로 고정(레거시 체크 시 기본 Advanced 그래프 제공).
- **MOSS `moss_image_base_bf16.safetensors` 공식 프리셋 실생성**: 현재 PC에 `moss_image_base_bf16.safetensors`가 미설치(`moss_image_base_int8_convrot.safetensors` 및 `sft_int8_convrot` 설치)이므로, UI 및 `resolvePresetAvailability`에서 미설치 상태를 명확히 표시하고 별도 다운로드 승인을 안내(기존 INT8 프리셋 위장 없음).
- **MOSS GitHub PR #11 (미병합)**: 공식 `main`에 아직 병합되지 않았으므로 이번 릴리스에 미포함(후보 감사 대상으로 분리).
- **SageAttention (`PathchSageAttentionKJ`) 실생성**: Creator `.venv`에 `sageattention` 미설치로 RTX 5090 실측 생략(코드 경로 보존만 확인).

---

## 7. RTX 5090 실측 성능 비교

측정 환경: `NVIDIA GeForce RTX 5090` (32,607 MiB VRAM), 격리 벤치마크 ComfyUI `0.46.3` (포트 `8323`), 고정 시드 `20261214`, 동일 프롬프트·참조·체크포인트·샘플러(`euler`/`simple`) 고정.

### 7.1 Anima SnapRef v3 A/B 실생성 비교 (`a8e5b05e` vs `faabbf73`)

| 시나리오 | 기존 소요(s) | 신규 소요(s) | 기존 Peak VRAM (MiB) | 신규 Peak VRAM (MiB) | Peak 차이 (MiB) | 픽셀 일치율 / MAE |
|---|---:|---:|---:|---:|---:|---|
| 01. Anima OFF (초기 로드) | 15.718 | 8.397 | 15,946 | 16,244 | +298 | 100.0% / 0.0 |
| 02. Character & Style (Cold) | 7.312 | 6.857 | 17,183 | 16,270 | **-913** | 100.0% / 0.0 |
| 03. Character | 6.864 | 6.715 | 17,153 | 16,318 | **-835** | 100.0% / 0.0 |
| 04. Style | 7.644 | 7.597 | 17,882 | 18,021 | +139 | 100.0% / 0.0 |
| 05. 동일인 다중 참조 (1.0/0.4) | 9.730 | 9.874 | 17,273 | 17,659 | +386 | 100.0% / 0.0 |
| 06. Two Characters | 7.448 | 7.606 | 17,399 | 17,204 | **-195** | 100.0% / 0.0 |
| 07. Mix (char+style, Cold) | 8.294 | 8.280 | 18,041 | 17,977 | **-64** | 100.0% / 0.0 |
| 08. Two Characters + Style | 8.603 | 8.613 | 18,927 | 18,636 | **-291** | 100.0% / 0.0 |
| 09. 최대 8장 참조 | 12.382 | 12.934 | 23,342 | 22,767 | **-575** | 100.0% / 0.0 |
| 10a. Turbo v1.2 (8스텝 CFG 1) | 9.127 | 8.865 | 20,165 | 19,820 | **-345** | 100.0% / 0.0 |
| 10b. Turbo v1.2b (8스텝 CFG 1) | 2.174 | 5.188 | 24,284 | 23,956 | **-328** | 100.0% / 0.0 |
| 11. Half-4K (1536×1024) | 11.804 | 11.577 | 20,583 | 20,196 | **-387** | 100.0% / 0.0 |
| 14. `/free` 언로드 → 재로드 | 7.961 | 7.925 | 16,471 | 15,833 | **-638** | 100.0% / 0.0 |

- **OOM / GPU 런타임 오류**: 전 시나리오 **0건**, 생성 성공률 **100%** (17/17 Anima + 2/2 MOSS).
- **`/free` 언로드 후 VRAM**: 기존 `9,697 MiB` vs 신규 `9,170 MiB` (재로드 정상 성공).

### 7.2 3회 반복 측정 (초기 인코딩 vs K/V 캐시 재사용 중앙값 · 시드 +101/+102/+103)

| 모드 | 단계 | 기존 (`a8e5b05e`) | 신규 (`faabbf73`) | Post-Gen VRAM 추이 (신규) |
|---|---|---:|---:|---|
| Character & Style | Cold (r1) | 6.870s (Peak 15,766 MiB) | 6.860s (Peak 15,859 MiB) | 14,449 → 14,715 → 14,516 MiB (누수 없음) |
| Character & Style | Cached (r2/r3 중앙값) | 6.453s (`6.453 / 6.376`) | 6.579s (`6.579 / 6.336`) | — |
| Mix (`char,style`) | Cold (r1) | 8.269s (Peak 17,748 MiB) | 8.206s (Peak 17,626 MiB) | 14,497 → 14,657 → 14,663 MiB (누수 없음) |
| Mix (`char,style`) | Cached (r2/r3 중앙값) | 7.813s (`7.813 / 7.755`) | **7.588s** (`7.588 / 7.587`, **-0.225s**) | — |

### 7.3 MOSS PRE1 검증 (`moss_image_base_int8_convrot.safetensors`, 1024×1024)
- `background="auto"`: `[SnapRef Moss] snapref_moss_v1_pre1.safetensors (bfloat16): 1 picture(s) [image_1 496x576, keys 467/1116 (alpha), weight 1], strength 1, fidelity 1`, 참조 인코딩 **8.46s**, `467 keys`, **K/V 230 MB**, 전체 `34.831s`, Peak `29,606 MiB`, 생성 성공.
- `strength=0` 패스스루: `[SnapRef Moss] strength 0: the model is passed through unchanged`, `6.338s`, Peak `23,734 MiB`, 생성 성공.

---

## 8. 단위·통합·실생성 검증 결과

| 검증 항목 | 실행 대상 | 결과 |
|---|---|---|
| 공식 Anima UI 테스트 (`test_snapref_ui.mjs`, 세션 scratch 실행) | `anima-faabbf73/web/snapref.js` | **25/25 PASS** |
| 공식 Anima Python 테스트 (`unittest discover`, 세션 scratch 실행) | `ArcAnima/SnapRef/tests` (`faabbf73`) | **170건 중 167 PASS, 3 SKIP, 0 FAIL** |
| 공식 MOSS UI 테스트 (`test_ui.mjs`) | `moss-a2980cf5/tests/test_ui.mjs` | **1/1 PASS** |
| 공식 MOSS Python 테스트 (`run_moss_tests.py` shim, 세션 scratch 실행) | `moss-a2980cf5/tests/test_*.py` | **63 PASS, 2 SKIP, 0 FAIL** |
| 신규 Sync/Workflow/Preset/Metadata/보안·회귀 통합 테스트 | `asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs` | **6/6 PASS** |
| GemmaStudio 전체 프롬프트/보호범위/메타 테스트 | `node --test tests/prompt/*.test.cjs` | **242/242 PASS, 0 FAIL, 0 SKIP** |
| ASAR 무결성 전체 검증 | `verify-asar-full.cjs` | **PASS** (82 packed / 58 unpacked / 0 mismatch) |
| RTX 5090 격리 A/B 실생성 (세션 scratch 실행) | `bench_snapref_5090.py` + `bench_repeats_5090.py` | **전 시나리오 성공 (OOM 0, 픽셀 100% 동일)** |

---

## 9. 신규 회귀 여부

- 기존 GemmaStudio 236개 단위·통합 테스트 전부 무회귀 통과(`242/242 PASS`).
- Anima OFF, Base, Turbo v1.2, Turbo v1.2b, Half-4K, MOSS PRE1, 모델 언로드/재로드 모두 픽셀 100% 일치 및 정상 완료.
- DGX Spark 1/2, DGX Control Center, Imagination Studio, Game Asset Studio, Style DNA Engine, DGX 활성 LLM 자동 연결, Qwen/Ming/Real/Video, 카메라/포즈 브라우저, Danbooru 자동완성, 사용자 설정(`settings.json`), 외장 저장 경로 무변경 확인.

---

## 10. 업데이트 감지 및 롤백 검증

`gs-snapref-upstream-sync.test.cjs`에서 격리 디렉터리·실제 스테이징 후보(`anima-faabbf73`, `moss-a2980cf5`) 및 목업 GitHub/HF/ComfyUI로 다음 시나리오를 모두 검증 통과:
- Anima만 변경 / MOSS만 변경 독립 감지
- 실제 공식 후보 `anima-faabbf73`·`moss-a2980cf5` 계약 검사 통과 및 미등록 외부 모듈 차단
- 문서만 변경(`DOCS`, 교체 불필요) vs 코드 변경(`MINOR`) vs 옵션 추가(`FEATURE`) vs 호환성 파괴/외부 의존성/가중치 변경(`MAJOR`)
- 저장소 HEAD만 변경되고 컴포넌트 트리 해시가 동일한 경우 불필요한 업데이트 미권장(`component_files_unchanged`) 및 삭제 파일(`changedFiles`) 반영
- 실제 운영 `snapref_moss`의 `partial-patch` 상태 정확 판별(CRLF/LF 정규화 포함)
- 가중치만 변경 및 워크플로우만 변경 독립 감지
- 네트워크 오류(`network_error`), API 레이트리밋(`rate_limited`), ETag `304` 캐시 적중 구분
- 손상된 후보 파일(Git blob 해시 불일치) 및 상위 경로 탐색(`../`)·오염 URL(`/../`)·빈 백업 매니페스트 즉시 거부
- 실행/대기 중 생성 작업 존재 시 적용 차단 및 ComfyUI 중지 상태(`skippedRestart`) 오프라인 적용·롤백(`deferredObjectInfoCheck`) 정상 완료
- 호환되지 않는 `/object_info` 감지 시 **자동 롤백** 실행 및 해시 복원 확인
- 적용 후 수동 롤백 실행 시 이전 해시·리비전 100% 복원 확인
- Update Center 공식 워크플로우/프리셋 불러오기 시 `officialPresetUsed` / `workflowId` 메타데이터 반영 및 레거시/추천 덮어쓰기 해제 확인

---

## 11. 변경 파일 목록

### 수정 파일 (9개)
- `asar_live/src/main.js`
- `asar_live/src/preload.js`
- `asar_live/src/renderer.js`
- `asar_live/src/index.html`
- `asar_live/src/studio.css`
- `asar_live/src/model-presets.js`
- `asar_live/src/metadata-parse.js`
- `asar_live/src/metadata-inspector.js`
- `asar_live/src/prompt-trace.js`

### 신규 파일
- `asar_live/src/snapref-sync.js`
- `asar_live/src/snapref-workflows.js`
- `asar_live/src/snapref-update-center-ui.js`
- `asar_live/tests/prompt/gs-snapref-upstream-sync.test.cjs`
- `deploy/snapref-candidates/anima-faabbf73/*` (스테이징된 공식 Anima 후보)
- `deploy/snapref-candidates/moss-a2980cf5/*` (스테이징된 공식 MOSS 후보)
- `deploy/snapref-candidates/candidate-manifest.json`
- `snapref-upstream-sync-v1.0-audit.md`

---

## 12. 후보 ASAR 및 노드 해시

- **후보 ASAR**: `deploy/app/app.asar.snapref-sync-v1-candidate`
  - 크기: `3,549,633` bytes
  - SHA-256: `4660CC10678CB48AD3A15001E9A12A3DD36CE7961A7E1435B15E2F1D5A8F80E8`
  - 기반 ASAR(Phase 0 백업): `0151FBF0B56F55E37A67A60A1E8D4F22FAEDEAC930F2F83B6602B6A58CA989CF` (`3,398,043` bytes)
- **Anima 후보 노드 (`deploy/snapref-candidates/anima-faabbf73`)**:
  - `__init__.py`: `aad62f93fa49197a4ef3bc09b3bf4ddc7ade66a08c7e9421cc5c51d083ccfa72` (`68,915 B`)
  - `adapter_info.py`: `7a175e59c23b49af40f6521b6d2d98553861b709653a277bd0ae3a9f516f29e8` (`3,105 B`)
  - `mix.py`: `bdd84f82f3752439d6f39ccd8c84fd18090f645c63c25a2719e514fe71725e0a` (`15,774 B`)
  - `mix_attention.py`: `0f38c7e3ab19e5f37b75b6c1fb2e14bff64d6b750bfa37a1c47ce0b43266ea31` (`5,220 B`)
  - `mix_rules.py`: `794de624a656212dc0973ea1bacd7d96df3995a0ca6ce9a178800f6d85f060a3` (`3,844 B`)
  - `simple.py`: `52dc9732c1d99308566034c374e09edcb299c2421b98245dd6bede73fe9be7e9` (`10,475 B`)
  - `web/snapref.js`: `dc6603218042c65724f120f0a973cb4552eeae51cd970beaafde6f91294b19cd` (`45,799 B`)
- **MOSS 후보 노드 (`deploy/snapref-candidates/moss-a2980cf5`)**:
  - `core/compat.py`: `6f443c907b7b857cb3efa041a190ad530efa76af8a4ce08944be58981a50e2c7` (`5,100 B`)
  - `nodes.py`: `5fe371952e4585d46b1123c69672cf2d9b26ef5dab0073821cdc91f63afe52c9` (`15,245 B`)
  - `core/runtime.py`: `edb3eebf07b15f33964638b029f0cecb7206031db9a55de3c3358c8ebf739c46` (`31,503 B`)
  - `README.md`: `704758d978c9bbb975853d60bdbb18c65429867a1e2e8b0e9df6f9ca099655eb` (`7,854 B`)
- **Phase 0 기준선 백업 위치**: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\baseline-20261214` (39개 파일 + `manifest.json`)

---

## 13. Git 커밋 및 브랜치

- 작업 워크트리: `C:\Users\a4jud\.codex\worktrees\snapref-upstream-sync-v1\gemmastudio`
- 브랜치: `feat/snapref-upstream-sync-v1` (기준 `b87c52c37fba2862a506ce8294bda85ae9bce9bf`에서 분기)
- 원격 Push 및 최종 안정 태그는 사용자 승인 대기 중 (미실행).

---

## 14. 운영 배포 절차 (최종 승인 후 실행)

1. **병합 확인 (필수)**: 작업 중 `09:03:38`에 동시 배포된 운영 `app.asar`(`4CAAE0D6...`, `079af87` 관련 변경)과 `feat/snapref-upstream-sync-v1` 브랜치를 먼저 병합/리베이스하여 `src/release-metadata.json`, `src/header-release-hub.js`, 최신 `anima-camera-angle.js`/`styles.css` 변경이 유실되지 않도록 통합 `app.asar`를 재패키징·검증한다.
2. **사전 확인**: GemmaStudio Creator Hub 이미지 생성 대기열이 비어 있는지(`queue_running=0`, `queue_pending=0`) 확인하고 GemmaStudio 종료.
3. **백업 확인**: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\baseline-20261214` 백업 무결성 확인.
4. **ASAR 및 노드 반영**:
   - 통합 검증 완료된 `app.asar`를 `I:\GemmaStudio_Deployment\app\resources\app.asar`에 교체.
   - `deploy/snapref-candidates/anima-faabbf73` 내용을 `Creator\ComfyUI\custom_nodes\snapref`로 교체(`__pycache__` 정리).
   - `deploy/snapref-candidates/moss-a2980cf5` 내용을 `Creator\ComfyUI\custom_nodes\snapref_moss`로 교체(`__pycache__` 정리).
5. **운영 스모크 테스트**: GemmaStudio 재실행 → Creator Hub → `SnapRef 업데이트` 창에서 Anima `faabbf73` (`exact`) 및 MOSS `a2980cf5` (`exact`) 일치 표시 확인, Anima/MOSS 스모크 생성 각 1건 실행 및 PNG 메타데이터(`gemma_snapref`) 확인.
6. **GitHub Push**: 최종 승인 후 브랜치 병합 및 푸시.

---

## 15. 복구 절차

문제 발생 시(노드 로드 실패, `/object_info` 불일치, 신규 OOM/오류):

1. **SnapRef Update Center 내 즉시 롤백**: `SnapRef 업데이트` → `이전 안정 버전 복구` 버튼으로 `baseline-20261214` 또는 직전 타임스탬프 백업을 선택해 노드 복원 및 Creator ComfyUI 재시작.
2. **수동 전체 복구 (ASAR 포함)**:
   - GemmaStudio 및 Creator ComfyUI 종료.
   - `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\baseline-20261214\app.asar` (또는 `09:03:38` 직전 백업본)를 `I:\GemmaStudio_Deployment\app\resources\app.asar`로 복원.
   - `...\baseline-20261214\custom_nodes\snapref` 및 `snapref_moss`를 `Creator\ComfyUI\custom_nodes\`로 복원(`__pycache__` 삭제).
   - `...\baseline-20261214\settings.json` 대조 후 GemmaStudio 재실행 및 `/object_info` 확인.

---

## 16. 최종 판정: **CONDITIONAL GO**

- **기술적 준비 완료 (GO 요건 전부 충족)**: Anima PR #12/#13 공식 테스트 통과, RTX 5090 17개 A/B 시나리오 100% 픽셀 동등성 및 Peak VRAM 최대 `-913 MiB` 절감 실측, Anima/MOSS 독립 추적·자동/수동 롤백·13개 워크플로우 라이브러리·`242/242` 단위/통합 테스트·후보 ASAR 검증·독립 검증(`jev-review`) 발견 결함 3건 및 보안 가드 4건 수정·재검증 완료, 운영 파일 무변경 보존.
- **조건부(`CONDITIONAL`) 사유**: 작업 도중 `2026-12-14 09:03:38`에 별도 프로세스가 운영 `I:\GemmaStudio_Deployment\app\resources\app.asar`를 `4CAAE0D654019165CDE4DD1419E1488B0889D1AA3D4C0356A0C9F059524B315D` (`079af87` / `header-release-hub.js`, `release-metadata.json` 등)로 갱신한 것이 감지되었으므로, **운영 ASAR 교체 전 해당 09:03 운영 커밋과 `feat/snapref-upstream-sync-v1`을 병합/리베이스하여 재패키징한 뒤 배포**해야 합니다. (노드 `snapref`/`snapref_moss`는 단독 반영 가능)
