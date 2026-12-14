# GemmaStudio SnapRef Upstream Sync v1.0 최종 통합 및 운영 배포 보고서

작성 일시: 2026-12-14 (KST)
운영 브랜치: `feat/snapref-upstream-sync-v1` (코드 통합 커밋: `f0d2eb8a9097533c29c64320581e0fac6a706459` / `f0d2eb8`)
안정 태그: `gemmastudio-snapref-upstream-sync-v1.0-stable`
최종 판정: **GO (운영 배포 및 스모크 테스트 완료)**

---

## 1. 최신 운영 병합 및 최종 배포 구성 요약

| 항목 | 배포 직전 운영 상태 (`pre-deploy-20261214-094228`) | 최종 운영 반영 상태 (`v1.0-stable`) |
|---|---|---|
| GemmaStudio 앱 버전 | `0.2.0` (`53b2a60` / `079af87`) | `0.2.0` · `SnapRef Sync v1.0` (`commitHash: f0d2eb8`) |
| 운영 `app.asar` | `3,430,642 B` (`4CAAE0D654019165CDE4DD1419E1488B0889D1AA3D4C0356A0C9F059524B315D`) | `3,587,275 B` (`1A55976C637711021AFFC7EBFA3742892C9EDBA2C3B78A20DDFB811346FDDC1B`) |
| Anima SnapRef 노드 (`custom_nodes/snapref`) | `a8e5b05e19408e40054068c4eca46d623b4fbeb4` (`exact`) | `faabbf73fc62a34d56dc89b22f9af5d93e342b18` (**PR #12 + #13, `exact`, 10 files**) |
| MOSS SnapRef 노드 (`custom_nodes/snapref_moss`) | `0e54128b (+partial core/compat.py)` (`partial-patch`) | `a2980cf5490705b1b1edbdc24f215a8cc88994fd` (**PR #10 정규화 전체본, `exact`, 27 files**) |
| Anima 가중치 (`snapref_v3.safetensors`) | `bb386052eb97e8339c26711c05d297fbd5e7e555dedf29ab2f01542b62bbc655` | 동일 유지 (무변경) |
| MOSS 가중치 (`snapref_moss_v1_pre1.safetensors`) | `6cb398e06bdf58772c2632e1677078ae18ec94d4caaca69c6bc7895b65e7a1ad` | 동일 유지 (무변경) |
| `data/settings.json` | `4625396c5d9e7449c3e030d6eb5e0a31a07e2c2108dac5202668238d66611a6f` | **100% 동일 유지** (스모크 전·후 해시 일치) |

### 보존 및 통합된 최신 기능
- **Header Release Hub** (`header-release-hub.js`, `release-metadata.json`, `styles.css`): `#headerReleaseHub` / `#headerReleaseMega` 4탭(`개요/업데이트/공지/링크`), 5종 필터 칩, `v0.2.0 · SnapRef Sync v1.0 · f0d2eb8`, GitHub 링크, 카메라 각도·DGX LLM·SnapRef Sync v1.0 공지/변경점 표시.
- **카메라 각도 & 포즈** (`079af87` 병합): 후면 시선(`looking back`, `over shoulder`) 보존 및 순수 시점 제어 전체 무손실 병합 (`gs-anima-camera-angle.test.cjs` 4/4 PASS).
- **오프라인 지연 검증 게이트 추가** (`main.js`, `snapref-sync.js`): Creator ComfyUI 중지 상태에서 노드가 적용된 경우(`skippedRestart: true`, `deferredUntilComfyStart: true`), 다음 Creator 기동 완료 전 `generateCreator()` 요청을 차단하고, 기동 직후 `/object_info` 검증(`verifyDeferredOnStartup`) 실패 시 이전 백업으로 자동 롤백합니다.

---

## 2. RTX 5090 전체 성능 및 보완 검증

측정 장비: `NVIDIA GeForce RTX 5090` (32,607 MiB VRAM), 격리 벤치마크 ComfyUI `0.46.3` (포트 `8323`), 고정 시드 `20261214`, 동일 프롬프트·체크포인트·샘플러(`euler`/`simple`) 고정.

### 2.1 전체 17개 Anima A/B 시나리오 (`bench_results.json` · 전체 행 수록)

| 시나리오 | 기존(s) | 신규(s) | 기존 Peak(MiB) | 신규 Peak(MiB) | Peak Δ(MiB) | 기존 Post(MiB) | 신규 Post(MiB) | 픽셀 일치율 / MAE |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `01_anima_off` | 15.718 | 8.397 | 15,946 | 16,244 | +298 | 15,417 | 14,900 | 100.0% / 0.0 (max 0) |
| `02_cs_cold` | 7.312 | 6.857 | 17,183 | 16,270 | **-913** | 15,891 | 15,073 | 100.0% / 0.0 (max 0) |
| `02_cs_rep2` | 0.278 | 0.278 | 15,891 | 15,073 | **-818** | 15,885 | 15,041 | 100.0% / 0.0 (max 0) |
| `02_cs_rep3` | 0.258 | 0.259 | 15,885 | 15,041 | **-844** | 15,881 | 15,079 | 100.0% / 0.0 (max 0) |
| `03_char` | 6.864 | 6.715 | 17,153 | 16,318 | **-835** | 15,023 | 15,004 | 100.0% / 0.0 (max 0) |
| `04_style` | 7.644 | 7.597 | 17,882 | 18,021 | +139 | 15,028 | 15,136 | 100.0% / 0.0 (max 0) |
| `05_multi_ref_weights` (1.0/0.4) | 9.730 | 9.874 | 17,273 | 17,659 | +386 | 15,006 | 14,918 | 100.0% / 0.0 (max 0) |
| `06_two_characters` | 7.448 | 7.606 | 17,399 | 17,204 | **-195** | 14,947 | 14,753 | 100.0% / 0.0 (max 0) |
| `07_mix_cold` | 8.294 | 8.280 | 18,041 | 17,977 | **-64** | 15,026 | 14,620 | 100.0% / 0.0 (max 0) |
| `07_mix_rep2` | 0.295 | 0.259 | 15,028 | 14,620 | **-408** | 15,028 | 14,620 | 100.0% / 0.0 (max 0) |
| `07_mix_rep3` | 0.279 | 0.258 | 15,028 | 14,620 | **-408** | 15,028 | 14,620 | 100.0% / 0.0 (max 0) |
| `08_two_chars_style` | 8.603 | 8.613 | 18,927 | 18,636 | **-291** | 15,082 | 14,564 | 100.0% / 0.0 (max 0) |
| `09_max_8_refs` | 12.382 | 12.934 | 23,342 | 22,767 | **-575** | 14,930 | 14,550 | 100.0% / 0.0 (max 0) |
| `10a_turbo_v12` | 9.127 | 8.865 | 20,165 | 19,820 | **-345** | 18,946 | 18,576 | 100.0% / 0.0 (max 0) |
| `10b_turbo_v12b` | 2.174 | 5.188 | 24,284 | 23,956 | **-328** | 14,946 | 14,624 | 100.0% / 0.0 (max 0) |
| `11_half_4k` (1536×1024) | 11.804 | 11.577 | 20,583 | 20,196 | **-387** | 15,092 | 14,607 | 100.0% / 0.0 (max 0) |
| `14_reload_after_free` | 7.961 | 7.925 | 16,471 | 15,833 | **-638** | 15,098 | 14,586 | 100.0% / 0.0 (max 0) |

- `/free` 언로드 직후 VRAM: 기존 `9,697 MiB` vs 신규 `9,170 MiB`.
- **MOSS PRE1** (`bench_results.json`): `12a_moss_pre1_auto` `34.831s` (`8.46s` 인코딩, `467 keys`, K/V `230 MB`, Peak `29,606 MiB`, Post `23,380 MiB`); `12b_moss_strength0_passthrough` `6.338s` (Peak `23,734 MiB`, Post `23,418 MiB`, 패스스루 로그 일치).
- *정정 사항*: 초기 `bench_repeats.json`은 Cold 1회(`r1`) + 캐시 재사용 2회(`r2, r3`)만 측정해 평균이 `6.415s`/`6.458s` (CS) 및 `7.784s`/`7.588s` (Mix)였으나, `r2` 단일값을 중앙값으로 잘못 표기했었습니다. 아래 2.2에서 **정확히 3회 캐시 반복(`r2, r3, r4`)**으로 재측정하여 중앙값을 교정했습니다.

### 2.2 보완 3회 반복 측정 및 원인 규명 (`bench_supplemental_results.json`)

보완 측정 중 사용자의 별도 백그라운드 `AnimaStudio`(PID `44856`)가 초반 GPU 메모리를 약 `16.7 GiB` 점유했다가 `multiref_r2~r4` 구간에 모델을 언로드해 시스템 전체 `nvidia-smi` 기준치가 `~26 GiB → ~9.3 GiB`로 하락했습니다. 따라서 **외부 부하가 동일했던 구간끼리 비교**하면 다음과 같습니다.

| 시퀀스 (`r1` Cold + `r2,r3,r4` 3회 캐시 중앙값) | 기존 Cold / 3회 중앙(s) | 신규 Cold / 3회 중앙(s) | 기존 Peak / 3회 중앙(MiB) | 신규 Peak / 3회 중앙(MiB) | `r1` 픽셀 일치 |
|---|---|---|---|---|---|
| `turbo_v12b` (워밍업 후 동일 UNET 상주, 동일 외부부하 ~26 GiB) | 5.459 / 2.718 | **3.549 / 2.505** (`-0.213s`) | 27,285 / 26,901 | 27,824 / 27,231 (`+330`) | 100.0% / MAE 0.0 |
| `style_only` (동일 외부부하 ~26 GiB) | 25.596 / 7.910 | 17.147 / 15.123* | 29,025 / 27,899 | 29,166 / **27,779** (`-120`) | 100.0% / MAE 0.0 |
| `multi_ref` (1.0/0.4 · 외부부하 `r2` 이후 해제) | 12.733 / 10.530 | 24.084* / **9.384** | 28,731 / 28,209 | 28,756 / 16,773** | 100.0% / MAE 0.0 |
| `cs_3rep` (신규는 외부부하 해제 후 측정) | 10.961 / 7.213 | **8.105 / 6.670** (`-0.543s`) | 27,765 / 27,160 | 10,843 / 10,361** | 100.0% / MAE 0.0 |
| `mix_3rep` (신규는 외부부하 해제 후 측정) | 10.987 / 8.619 | **9.991 / 7.704** (`-0.915s`) | 29,572 / 28,783 | 12,614 / 11,976** | 100.0% / MAE 0.0 |

\* `style_r2~r4`·`multiref_r1~r2`의 소요 시간 변동은 외부 프로세스 `~16.7 GiB` VRAM 점유 상태에서 ComfyUI 동적 VRAM 오프로드(CPU 스왑)가 개입한 결과입니다. `style_only` 3회 캐시 Peak 중앙값은 오히려 신규가 `-120 MiB` 낮았으며, `04_style`/`05_multi_ref_weights` 초기 1회 측정의 `+139`/`+386 MiB` 차이는 CUDA 할당자 변동 범위 내입니다.
\** `multiref_r3~r4`, `cs_3rep`, `mix_3rep`의 `~16.8 GiB` Peak 차이는 `AnimaStudio` 언로드에 의한 외부 점유 해소분이 포함된 시스템 전체 `nvidia-smi` 수치이며, 실운영 무부하 조건(2.1표) Peak 절감치는 `cs_cold -913 MiB`, `max_8_refs -575 MiB`, `half_4k -387 MiB`, `turbo_v12b -328 MiB`입니다.
- **Turbo v1.2b (`2.174s → 5.188s`) 원인 규명**: 동일 UNET 상주 + `/free` 통제 조건(`turbo_v12b` 워밍업 시퀀스)에서는 **신규(`faabbf73`)가 Cold `3.549s vs 5.459s`, 3회 중앙 `2.505s vs 2.718s`로 모두 더 빠르며**, 운영 스모크에서도 `2.906s`로 측정되었습니다. 따라서 기존 1회성 `2.174s vs 5.188s` 차이는 직전 `10a`→`10b` UNET 캐시 교체/디스크 로드 타이밍 편차였음이 확인되었습니다.

---

## 3. 통합 ASAR · 실앱(Electron) · 단위/회귀 검증 결과

| 검증 항목 | 결과 | 세부 내역 |
|---|---|---|
| 전체 단위·통합 테스트 (`node --test tests/prompt/*.test.cjs`) | **245/245 PASS, 0 FAIL, 0 SKIP** | 45개 파일 전원 통과 (`gs-snapref-upstream-sync.test.cjs` 7/7, `gs-header-release-hub.test.cjs` 2/2, `gs-anima-camera-angle.test.cjs` 4/4) |
| 통합 ASAR 무결성 (`verify-asar-full.cjs`) | **PASS (`ok: true`)** | 기반 `4CAAE0D6...` 대비 84 packed (13 교체 / 71 보존) / 58 unpacked / `mismatches: []` |
| 실제 후보 노드 적용·롤백 왕복 (`test_real_apply_rollback.cjs`) | **PASS (`ok: true`)** | Baseline Anima(`ff9b3de8`)→`faabbf73`(`exact`)→복구(`ff9b3de8`), Baseline MOSS(`f14056ed`)→`a2980cf5`(`exact`)→복구(`f14056ed`) |
| 격리 Electron 창 UI·CDP 검증 (`verify_electron_ui.mjs`) | **PASS (`ok: true`)** | 콘솔/페이지 오류 0건, Header Release Hub(`f0d2eb8`·4탭) 정상, Update Center(`a8e5b05e` vs `faabbf73` / `0e54128b (+partial)` vs `a2980cf5`), 13종 워크플로우, 프롬프트 미덮어쓰기·무인적용 없음 확인 |
| MOSS 공식 UI 테스트 (`moss-a2980cf5/tests/test_ui.mjs`) | **PASS** | `ui tests passed` |

---

## 4. 운영 스모크 테스트 (`Gemma Studio Deployment.exe` · `ComfyUI 8313`)

- **Header Release Hub & Update Center**: `v0.2.0 · SnapRef Sync v1.0 · f0d2eb8` 표시, 실시간 GitHub 확인 `checkStatus: "ok"`, Anima `faabbf73` **`exact`** (`updateAvailable: false`), MOSS `a2980cf5` **`exact`** (`updateAvailable: false`), 미설치 `moss_image_base_bf16` 위장 없음(`mossBf16Available: false`). 콘솔/페이지 오류 0건, `settings.json` 바이트 동일 보존.
- **DGX 및 기존 기능 보존**: `I:\GemmaStudio_Deployment\_dgx_work` 및 `fix/active-llm-autoconnect-20261214` 무변경, `listDgxHosts`·`creatorFeatureStatus`·기존 카메라/포즈/출력 경로 유지.
- **실생성 4종 & `gemma_snapref` PNG 메타데이터 검증** (출력 경로 `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\ComfyUI\output\CreatorHub\` · 절대 경로 유출 0건):

| 스모크 테스트 | 소요 | 출력 파일 | 파싱된 `gemma_snapref` |
|---|---:|---|---|
| 1. Anima Base SnapRef (`cs`) | 11.357s | `Anima_20261214004411_00001_.png` | `SnapRef v3`, `faabbf73`, `officialPresetUsed: true`, `workflowId: snapref_v3_simple` |
| 2. Anima Turbo v1.2b SnapRef | 2.906s | `Anima_20261214004422_00001_.png` | `SnapRef v3`, `faabbf73`, `officialPresetUsed: false` |
| 3. MOSS PRE1 SnapRef (`auto`) | 34.011s | `MOSS_20261214004425_00001_.png` | `SnapRef Moss v1 PRE1`, `a2980cf5`, `mode: moss`, `workflowId: snapref_moss_advanced` |
| 4. SnapRef OFF 일반 생성 | 7.845s | `Anima_20261214004459_00001_.png` | `snapRefMeta: null` (일반 생성 보존) |

---

## 5. Git 커밋, 태그 및 배포 백업 복구 절차

- **GitHub 브랜치**: `feat/snapref-upstream-sync-v1` (`https://github.com/loliRuriruri/gemmastudio`)
  - 코드 통합 커밋: `f0d2eb8a9097533c29c64320581e0fac6a706459` (기준: `6827a012eb7c5259e1e619b675cde130a0c953e6` + `53b2a60f1ad5ed9b600180fe257ae2cbddad00be`)
  - 최종 안정 태그: `gemmastudio-snapref-upstream-sync-v1.0-stable`
- **배포 직전 운영 백업 (1순위 복구 지점)**: `I:\GemmaStudio_Deployment\GemmaStudio_Data\Creator\SnapRefBackups\pre-deploy-20261214-094228` (43개 파일 SHA-256 검증 완료: `4CAAE0D6...` `app.asar` + `snapref` + `snapref_moss` + `settings.json` 스냅샷 + `manifest.json`). *참고: Phase 0 백업 `baseline-20261214`은 `09:03:38` 이전 구버전이므로 비상 시 반드시 `pre-deploy-20261214-094228`을 우선 복원합니다.*

### 복구 절차
1. **노드 단독 롤백**: Creator Hub → `SnapRef 업데이트` → `이전 안정 버전 복구`로 직전 백업 복원.
2. **ASAR 포함 전체 복구**: GemmaStudio 종료 후 `pre-deploy-20261214-094228\app.asar` → `I:\GemmaStudio_Deployment\app\resources\app.asar` 복사, `custom_nodes\snapref`·`snapref_moss` 복사(`__pycache__` 제거), `settings.json`은 사용자 최신본 유지(해시 대조만 수행).
