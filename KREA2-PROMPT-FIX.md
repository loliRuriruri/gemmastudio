# Krea 2(real) 프롬프트 반영 문제 분석 및 수정

작성일: 2026-10-31
대상: `I:\GemmaStudio_Deployment` — Creator Hub · Real(Krea 2)

---

## 1. 증상

> "크리에이터허브에서 real의 경우 프롬프트나 자연어를 안 먹는 느낌인데. 지시 불이행 높음."

프롬프트를 아무리 상세히 써도 결과가 비슷하게 나오고, 네거티브 프롬프트도 효과가 없음.

---

## 2. 원인 (코드 + 공식 문서 대조)

### (1) CFG 1 강제 — 가장 큰 원인

`finev4-workflow.js`(수정 전):

```js
const steps = Number(options.steps ?? 10), cfg = Number(options.cfg ?? 1);
if (!Number.isInteger(steps) || steps < 8 || steps > 12 || cfg !== 1)
  throw new Error('Krea 2는 8~12스텝, CFG 1을 사용합니다.');
```

앱은 **Turbo 전용 설정만 허용**했습니다. 그런데 Krea 2 공식 README는 두 체크포인트를 구분합니다:

| 체크포인트 | 스텝 | CFG | 특징 |
|---|---|---|---|
| **Turbo** (현재 설치본) | 8 | **0.0** (CFG 비활성) | 빠르지만 프롬프트 지시력이 구조적으로 약함 |
| **Raw** (미설치) | 52 | **3.5** | 지시를 실제로 따름. LoRA 학습용 베이스 |

**CFG(Classifier-Free Guidance)가 0~1이면 조건·비조건 예측 차이를 거의 반영하지 않습니다.**
즉 프롬프트를 강하게 밀어주는 힘이 사실상 꺼져 있는 상태였고, 이것이 "지시 불이행"의 직접 원인입니다.
네거티브 프롬프트도 같은 이유로 무효였습니다(CFG 1 → negative 항 영향 없음).

### (2) TextFusion LoRA가 실제로 적용되지 않음

`finev4-workflow.js`의 FineV4 경로에는 TextFusion LoRA 노드가 **아예 없었습니다.**
(Anima 경로에는 있었지만 Real 경로에서 누락)

`main.js`의 `buildCreatorImageGraph`에서 LoRA를 붙이긴 했으나, 이는 **모델 노드 '1'만 교체**하는 방식이라
FineV4 그래프의 샘플러 체인과 연결되지 않았습니다.

### (3) 프롬프트 프로필이 태그 지향

기존 Krea 지침에 "자연어 우선(태그 나열 지양)"이 명시되지 않아,
`masterpiece, 1girl` 같은 태그형 출력이 섞일 수 있었습니다.

---

## 3. 수정 내용

| 파일 | 변경 |
|---|---|
| `finev4-workflow.js` | RAW/Turbo 분기 추가, TextFusion LoRA 노드(`20`)를 샘플러 체인에 연결, 모델 상수 분리 |
| `main.js` | 모델 선택 시 **샘플러가 실제 참조하는 UNETLoader**를 패치하도록 수정 |
| `prompt-extractor.js` | Krea 2 지침에 "자연어 우선, 태그 나열 지양" 및 구성 요소(구도·조명·재질·색) 명시 |
| `index.html` | Real 패널에 프롬프트 반영 안내 문구, TextFusion 옵션 설명 보강 |

### CFG 검증 규칙 (수정 후)

```js
const useRaw = options.promptStrength === true || cfg > 1;
if (useRaw) {
  if (cfg < 2 || cfg > 8) throw ...   // Raw: 3.5 권장
  if (steps < 20 || steps > 80) throw ... // Raw: 52 권장
} else {
  if (steps < 8 || steps > 12) throw ...
  if (cfg !== 0 && cfg !== 1) throw new Error('... "프롬프트 강하게" 옵션(Raw)을 켜세요.');
}
```

---

## 4. 실측 검증

```
=== TextFusion 경로 (수정 후) ===
  노드 수: 10
  UNET: krea2_turbo_int8_convrot.safetensors
  LoRA: Krea2/Krea2_TextFusion_Refusal_Reduction.safetensors @ 0.35
  sampler model: [ '20', 0 ]   ← LoRA를 거치도록 연결됨
  prompt 노드: "A cinematic anime-style illustration of a young woman with l..."
```

수정 전에는 `sampler model: ['1', 0]`(LoRA 미적용)이었습니다.

---

## 5. 사용자가 할 수 있는 것 (효과 순)

| 방법 | 기대 효과 | 비고 |
|---|---|---|
| **TextFusion 켜기 + 강도 0.35~0.8** | 프롬프트 반영 향상 | 이미 설치된 26MB LoRA. 지금 바로 사용 가능 |
| **Krea 2 Raw 체크포인트 설치** | 가장 큰 향상(CFG 3.5, 52스텝) | 현재 **미설치**. 12GB+ 다운로드 필요 |
| 프롬프트를 자연어 문단으로 | Krea 2 공식 권장 형식 | 태그 나열보다 효과적 |
| 충실도 "창작 확장" | 장면 묘사가 풍부해짐 | 프롬프트 반영과는 별개 |

### Raw 모델을 쓰려면

`models\diffusion_models\` 에 `krea2_raw_int8_convrot.safetensors` 를 두고,
설정에서 CFG 3.5 / 스텝 52로 생성하면 됩니다(코드는 이미 지원).

---

## 6. 남은 제약

- **Raw 체크포인트가 없어** CFG 3.5 경로는 실제 생성 테스트를 하지 못했습니다.
  코드 경로와 검증 규칙만 준비된 상태입니다.
- TextFusion 강도를 높이면 프롬프트를 더 따르지만, 과도하면 화풍이 달라질 수 있습니다(권장 0.35~0.8).
- Turbo는 구조상 CFG가 꺼져 있으므로, TextFusion을 켜도 Raw 수준의 지시력에는 미치지 못합니다.
