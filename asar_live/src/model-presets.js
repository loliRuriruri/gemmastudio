(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ModelPresets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const APPLY_MODES = Object.freeze(['steps_cfg', 'full']);

  const PROVENANCE_LABELS = Object.freeze({
    official: '공식',
    operational: '기존 운영',
    experimental: '실험'
  });

  const FIELD_SPECS = Object.freeze({
    steps: { label: '스텝', type: 'number', min: 1, max: 100, step: 1, integer: true },
    cfg: { label: 'CFG', type: 'number', min: 0, max: 30, step: 0.1, integer: false },
    sampler: { label: '샘플러', type: 'select', options: [] },
    scheduler: { label: '스케줄러', type: 'select', options: [] },
    denoise: { label: 'Denoise (변경 강도)', type: 'number', min: 0.05, max: 1, step: 0.05, integer: false },
    shift: { label: 'Shift', type: 'number', min: 0.1, max: 20, step: 0.1, integer: false },
    slg: { label: 'SLG (레이어 22)', type: 'boolean' },
    snapRefStrength: { label: 'SnapRef 참조 강도', type: 'number', min: 0, max: 2, step: 0.05, integer: false },
    snapRefFidelity: { label: 'SnapRef Fidelity', type: 'number', min: 0, max: 1, step: 0.05, integer: false },
    snapRefBackground: {
      label: '배경 처리',
      type: 'select',
      options: [
        { value: 'auto', label: '자동 (auto)' },
        { value: 'remove', label: '배경 제거 (remove)' },
        { value: 'keep', label: '원본 유지 (keep)' }
      ]
    },
    referenceStrength: { label: '레퍼런스 강도', type: 'number', min: 0, max: 1.2, step: 0.05, integer: false },
    editFidelity: { label: '편집 Fidelity', type: 'number', min: 0.5, max: 2, step: 0.05, integer: false },
    editGrounding: {
      label: 'Grounding 해상도',
      type: 'select',
      options: [
        { value: 512, label: '512' },
        { value: 768, label: '768' },
        { value: 1024, label: '1024 (기본)' }
      ]
    },
    controlStrength: { label: '동작 반영 강도', type: 'number', min: 0.1, max: 2, step: 0.1, integer: false },
    motionBoosterStrength: { label: 'Motion Booster 강도', type: 'number', min: 0, max: 2, step: 0.05, integer: false }
  });

  const ANIMA_SAMPLER_OPTIONS = Object.freeze([
    { value: 'er_sde', label: 'ER-SDE' },
    { value: 'euler', label: 'Euler' },
    { value: 'euler_ancestral', label: 'Euler A' },
    { value: 'dpmpp_2m_sde_gpu', label: 'DPM++ 2M SDE GPU' }
  ]);
  const ANIMA_SCHEDULER_OPTIONS = Object.freeze([
    { value: 'simple', label: 'Simple' },
    { value: 'beta', label: 'Beta' },
    { value: 'sgm_uniform', label: 'SGM Uniform' }
  ]);
  const MOSS_SAMPLER_OPTIONS = Object.freeze([
    { value: 'euler', label: 'Euler' },
    { value: 'heun', label: 'Heun' },
    { value: 'dpmpp_2m', label: 'DPM++ 2M' }
  ]);
  const MOSS_SCHEDULER_OPTIONS = Object.freeze([
    { value: 'sgm_uniform', label: 'SGM Uniform' },
    { value: 'simple', label: 'Simple' },
    { value: 'beta', label: 'Beta' },
    { value: 'normal', label: 'Normal' }
  ]);
  const REAL_SAMPLER_OPTIONS = Object.freeze([
    { value: 'euler', label: 'Euler' },
    { value: 'res_multistep', label: 'Res Multistep' },
    { value: 'er_sde', label: 'ER-SDE' }
  ]);
  const REAL_SCHEDULER_OPTIONS = Object.freeze([
    { value: 'beta', label: 'Beta' },
    { value: 'simple', label: 'Simple' },
    { value: 'linear_quadratic', label: 'Linear Quadratic' },
    { value: 'sgm_uniform', label: 'SGM Uniform' },
    { value: 'normal', label: 'Normal' }
  ]);
  const QWEN_SCHEDULER_OPTIONS = Object.freeze([
    { value: 'simple', label: 'Simple' },
    { value: 'beta', label: 'Beta' },
    { value: 'sgm_uniform', label: 'SGM Uniform' },
    { value: 'normal', label: 'Normal' }
  ]);

  function animaSnapRefMode(modeKey, label, { steps, cfg, provenance, basis }) {
    return {
      modeKey,
      label,
      provenance,
      basis,
      defaults: {
        steps,
        cfg,
        sampler: 'euler',
        scheduler: 'simple',
        snapRefStrength: 0,
        snapRefFidelity: 1
      },
      editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'snapRefStrength', 'snapRefFidelity'],
      fixedFields: {
        ref_in_uncond: false,
        ref_megapixels: 1
      },
      unsupportedFields: ['shift', 'slg', 'snapRefBackground'],
      constraints: {
        steps: { min: 1, max: 100, step: 1, integer: true },
        cfg: cfg === 1 ? { min: 0, max: 10, step: 0.1 } : { min: 0, max: 30, step: 0.1 },
        sampler: { options: ANIMA_SAMPLER_OPTIONS },
        scheduler: { options: ANIMA_SCHEDULER_OPTIONS },
        snapRefStrength: { label: 'SnapRef 참조 강도 (−3~3 로그 · 0=기본)', min: -3, max: 3, step: 0.1 },
        snapRefFidelity: { min: 0, max: 1, step: 0.05 }
      }
    };
  }

  function animaModelEntry(modelKey, label, checkpoints, { textSteps, textCfg, textSampler, textBasis, snapSteps, snapCfg, snapProvenance, snapBasis }) {
    const baseConstraints = {
      steps: { min: 1, max: 100, step: 1, integer: true },
      cfg: { min: 0, max: 30, step: 0.1 },
      sampler: { options: ANIMA_SAMPLER_OPTIONS },
      scheduler: { options: ANIMA_SCHEDULER_OPTIONS }
    };
    return {
      modelKey,
      tab: 'anima',
      label,
      checkpoints,
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance: 'official',
          basis: textBasis,
          defaults: { steps: textSteps, cfg: textCfg, sampler: textSampler, scheduler: 'simple' },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: baseConstraints
        },
        image: {
          modeKey: 'image',
          label: '이미지 → 이미지 (i2i)',
          provenance: 'operational',
          basis: `${label} 기본 프로필 + 기존 운영 i2i denoise 0.55`,
          defaults: { steps: textSteps, cfg: textCfg, sampler: textSampler, scheduler: 'simple', denoise: 0.55 },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'denoise'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: { ...baseConstraints, denoise: { min: 0.1, max: 1, step: 0.05 } }
        },
        snapref_cs: animaSnapRefMode('snapref_cs', 'SnapRef · 캐릭터와 화풍 (cs)', { steps: snapSteps, cfg: snapCfg, provenance: snapProvenance, basis: snapBasis }),
        snapref_char: animaSnapRefMode('snapref_char', 'SnapRef · 캐릭터만 (char)', { steps: snapSteps, cfg: snapCfg, provenance: snapProvenance, basis: snapBasis }),
        snapref_style: animaSnapRefMode('snapref_style', 'SnapRef · 화풍만 (style)', { steps: snapSteps, cfg: snapCfg, provenance: snapProvenance, basis: snapBasis }),
        nude: {
          modeKey: 'nude',
          label: '누드 필터 (고정 파이프라인)',
          provenance: 'operational',
          basis: 'CosmosReferencePatch 누드 필터 전용 고정 파이프라인입니다. 파라미터는 수정할 수 없습니다.',
          defaults: { steps: 3, cfg: 1, sampler: 'euler_ancestral', scheduler: 'simple', denoise: 1 },
          editableFields: [],
          fixedFields: { steps: 3, cfg: 1, sampler: 'euler_ancestral', scheduler: 'simple', denoise: 1 },
          unsupportedFields: ['snapRefStrength'],
          constraints: {}
        }
      }
    };
  }

  function mossModelEntry(modelKey, label, checkpoints, { snapProvenance, snapBasis, textProvenance = 'official', textBasis }) {
    const baseConstraints = {
      steps: { min: 1, max: 100, step: 1, integer: true },
      cfg: { min: 1, max: 10, step: 0.1 },
      sampler: { options: MOSS_SAMPLER_OPTIONS },
      scheduler: { options: MOSS_SCHEDULER_OPTIONS },
      shift: { min: 0.1, max: 20, step: 0.1 }
    };
    return {
      modelKey,
      tab: 'moss',
      label,
      checkpoints,
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance: textProvenance,
          basis: textBasis,
          defaults: { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'sgm_uniform', shift: 5, slg: true },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: baseConstraints
        },
        image: {
          modeKey: 'image',
          label: '이미지 → 이미지 (i2i)',
          provenance: 'operational',
          basis: `${label} 기본값 + 기존 운영 i2i denoise 0.55`,
          defaults: { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'sgm_uniform', shift: 5, slg: true, denoise: 0.55 },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg', 'denoise'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: { ...baseConstraints, denoise: { min: 0.05, max: 1, step: 0.05 } }
        },
        inpaint: {
          modeKey: 'inpaint',
          label: '이미지 편집 · 인페인트',
          provenance: 'operational',
          basis: 'MOSS 인페인트 워크플로 기준 (50스텝 · CFG 3 · Shift 5 · Euler · Normal)',
          defaults: { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'normal', shift: 5, slg: true },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: baseConstraints
        },
        snapref: {
          modeKey: 'snapref',
          label: 'MOSS SnapRef (PRE1)',
          provenance: snapProvenance,
          basis: snapBasis,
          defaults: {
            steps: 28,
            cfg: 4,
            sampler: 'euler',
            scheduler: 'simple',
            shift: 5,
            slg: true,
            snapRefStrength: 1,
            snapRefFidelity: 1,
            snapRefBackground: 'auto'
          },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg', 'snapRefStrength', 'snapRefFidelity', 'snapRefBackground'],
          fixedFields: {},
          unsupportedFields: ['denoise'],
          constraints: {
            ...baseConstraints,
            snapRefStrength: { label: 'SnapRef 참조 강도 (0~2 선형 · 1=기본)', min: 0, max: 2, step: 0.05 },
            snapRefFidelity: { min: 0, max: 1, step: 0.05 },
            snapRefBackground: { options: FIELD_SPECS.snapRefBackground.options }
          }
        }
      }
    };
  }

  function realModelEntry(modelKey, label, checkpoints, { raw }) {
    const provenance = raw ? 'experimental' : 'operational';
    const stepsRange = raw ? { min: 20, max: 80, step: 1, integer: true } : { min: 8, max: 12, step: 1, integer: true };
    const cfgRange = raw ? { min: 2, max: 8, step: 0.1 } : { min: 0, max: 1, step: 1, integer: true, allowedValues: [0, 1] };
    const defSteps = raw ? 52 : 8;
    const defEditSteps = raw ? 52 : 10;
    const defCfg = raw ? 3.5 : 1;
    const kindLabel = raw ? 'Krea 2 Raw (비증류)' : 'Krea 2 Turbo (증류 · CFG 0/1 전용)';
    const commonConstraints = {
      steps: stepsRange,
      cfg: cfgRange,
      sampler: { options: REAL_SAMPLER_OPTIONS },
      scheduler: { options: REAL_SCHEDULER_OPTIONS }
    };
    return {
      modelKey,
      tab: 'real',
      label,
      checkpoints,
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance,
          basis: raw
            ? `${kindLabel} · finev4-workflow Raw 분기 기준 (52스텝 · CFG 3.5 · Euler · Simple)`
            : `${kindLabel} · ComfyUI Krea 2 Turbo 공식 블루프린트 기준 (8스텝 · CFG 1 · Euler · Simple; UI 직접 입력 기본은 10 · Beta)`,
          defaults: { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple' },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler'],
          fixedFields: raw ? {} : {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: commonConstraints
        },
        reference: {
          modeKey: 'reference',
          label: '레퍼런스 (R2I)',
          provenance,
          basis: `${kindLabel} R2I 기준 (기본 referenceStrength 0.85)`,
          defaults: { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple', referenceStrength: 0.85 },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'referenceStrength'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: { ...commonConstraints, referenceStrength: { min: 0, max: 1.2, step: 0.05 } }
        },
        edit: {
          modeKey: 'edit',
          label: '이미지 편집 (Edit V2)',
          provenance,
          basis: raw
            ? `${kindLabel} 편집 모드 (Euler · Simple 고정 · Raw 20~80스텝)`
            : `${kindLabel} 편집 모드 (Euler · Simple · CFG 1 고정 · 8~12스텝)`,
          defaults: { steps: defEditSteps, cfg: defCfg, editFidelity: 1, editGrounding: 1024 },
          editableFields: raw ? ['steps', 'cfg', 'editFidelity', 'editGrounding'] : ['steps', 'editFidelity', 'editGrounding'],
          fixedFields: raw ? { sampler: 'euler', scheduler: 'simple' } : { cfg: 1, sampler: 'euler', scheduler: 'simple' },
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: {
            steps: stepsRange,
            cfg: cfgRange,
            editFidelity: { min: 0.5, max: 2, step: 0.05 },
            editGrounding: { options: FIELD_SPECS.editGrounding.options }
          }
        },
        inpaint: {
          modeKey: 'inpaint',
          label: '이미지 편집 · 인페인트 (LanPaint)',
          provenance,
          basis: raw
            ? `${kindLabel} LanPaint (Euler · Normal 고정 · Raw 20~80스텝)`
            : `${kindLabel} LanPaint (Euler · Normal · CFG 1 고정 · 8~12스텝)`,
          defaults: { steps: defEditSteps, cfg: defCfg },
          editableFields: raw ? ['steps', 'cfg'] : ['steps'],
          fixedFields: raw ? { sampler: 'euler', scheduler: 'normal' } : { cfg: 1, sampler: 'euler', scheduler: 'normal' },
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: { steps: stepsRange, cfg: cfgRange }
        }
      }
    };
  }

  function videoModeEntry(modeKey, label, { provenance, basis, steps, fixedFields, booster = false, control = false }) {
    const editableFields = ['steps'];
    const defaults = { steps };
    const constraints = { steps: { min: 1, max: 100, step: 1, integer: true } };
    if (control) {
      editableFields.push('controlStrength');
      defaults.controlStrength = 1;
      constraints.controlStrength = { min: 0.1, max: 2, step: 0.1 };
    }
    if (booster) {
      editableFields.push('motionBoosterStrength');
      defaults.motionBoosterStrength = 0.7;
      constraints.motionBoosterStrength = { min: 0, max: 2, step: 0.05 };
    }
    return {
      modeKey,
      label,
      provenance,
      basis,
      defaults,
      editableFields,
      fixedFields,
      unsupportedFields: ['cfg', 'sampler', 'scheduler'],
      constraints
    };
  }

  const MODEL_CATALOG = Object.freeze({
    'anima:base': animaModelEntry(
      'anima:base',
      'Anima Base v1.0',
      ['anima-base-v1.0.safetensors'],
      {
        textSteps: 40,
        textCfg: 4.5,
        textSampler: 'er_sde',
        textBasis: 'Anima Base v1.0 공식/앱 기본 프로필 (40스텝 · CFG 4.5 · ER-SDE · Simple)',
        snapSteps: 28,
        snapCfg: 4.5,
        snapProvenance: 'experimental',
        snapBasis: 'SnapRef v2s/v2a 운영 권장 (28스텝 · CFG 4.5 · Euler · Simple · strength 0 [-3~3 로그] · fidelity 1)'
      }
    ),
    'anima:aesthetic': animaModelEntry(
      'anima:aesthetic',
      'Anima Aesthetic v1.1',
      ['anima-aesthetic-v1.1.safetensors'],
      {
        textSteps: 30,
        textCfg: 4,
        textSampler: 'er_sde',
        textBasis: 'Anima Aesthetic v1.1 공식/앱 기본 프로필 (30스텝 · CFG 4 · ER-SDE · Simple)',
        snapSteps: 28,
        snapCfg: 4,
        snapProvenance: 'experimental',
        snapBasis: 'SnapRef v2s/v2a 운영 권장 + Aesthetic CFG 4 (28스텝 · Euler · Simple · strength 0)'
      }
    ),
    'anima:turbo': animaModelEntry(
      'anima:turbo',
      'Anima Turbo v1.2',
      ['anima-turbo-v1.2.safetensors', 'anima-turbo-v1.1.safetensors'],
      {
        textSteps: 10,
        textCfg: 1,
        textSampler: 'euler',
        textBasis: 'Anima Turbo v1.2 공식 기준 (10스텝 · CFG 1 · Euler · Simple)',
        snapSteps: 10,
        snapCfg: 1,
        snapProvenance: 'experimental',
        snapBasis: 'Turbo v1.2 증류 모델 권장 (10스텝 · CFG 1 · Euler · Simple · strength 0)'
      }
    ),
    'moss:sft_int8': mossModelEntry(
      'moss:sft_int8',
      'MOSS-Image SFT INT8 ConvRot',
      ['moss_image_sft_int8_convrot.safetensors'],
      {
        textProvenance: 'official',
        textBasis: 'MOSS-Image SFT 공식 가이드 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG)',
        snapProvenance: 'experimental',
        snapBasis: 'SFT INT8에서 SnapRef PRE1 사용 시 실험 권장 (28스텝 · CFG 4 · strength 1 [0~2 선형]; 공식 SnapRef는 Base 권장)'
      }
    ),
    'moss:base_int8': mossModelEntry(
      'moss:base_int8',
      'MOSS-Image Base INT8 ConvRot',
      ['moss_image_base_int8_convrot.safetensors'],
      {
        textProvenance: 'operational',
        textBasis: 'MOSS Base INT8 일반 생성 운영값 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG)',
        snapProvenance: 'official',
        snapBasis: 'SnapRef-Moss-PRE1 공식 기준 (MOSS Base 권장 · 28스텝 · CFG 4 · Euler · Simple · strength 1 [0~2 선형] · fidelity 1 · background auto)'
      }
    ),
    'moss:base_bf16': mossModelEntry(
      'moss:base_bf16',
      'MOSS-Image Base BF16',
      ['moss_image_base_bf16.safetensors'],
      {
        textProvenance: 'experimental',
        textBasis: 'MOSS Base BF16 일반 생성 실험 권장 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform)',
        snapProvenance: 'official',
        snapBasis: 'SnapRef-Moss-PRE1 공식 Base 계열 기준 (28스텝 · CFG 4 · Euler · Simple · strength 1 [0~2 선형])'
      }
    ),
    'moss:sft_bf16': mossModelEntry(
      'moss:sft_bf16',
      'MOSS-Image SFT BF16',
      ['moss_image_sft_bf16.safetensors'],
      {
        textProvenance: 'official',
        textBasis: 'MOSS-Image SFT BF16 공식 기준 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform)',
        snapProvenance: 'experimental',
        snapBasis: 'MOSS SFT BF16 SnapRef 실험 권장 (28스텝 · CFG 4 · strength 1)'
      }
    ),
    'real:turbo': realModelEntry(
      'real:turbo',
      'Krea 2 Turbo (INT8 / FP8 파생)',
      [
        'krea2_turbo_int8_convrot.safetensors',
        'krea2anime_v30_fp8.safetensors',
        'krea2_anime_tuned_turbo_fp8_scaled.safetensors',
        'krea2_coloss_turbo_nsfw_int8_convrot.safetensors'
      ],
      { raw: false }
    ),
    'real:raw': realModelEntry(
      'real:raw',
      'Krea 2 Raw',
      ['krea2_raw_int8_convrot.safetensors'],
      { raw: true }
    ),
    'qwen:default': {
      modelKey: 'qwen:default',
      tab: 'qwen',
      label: 'Qwen Image 2.1 (INT8 / 파생)',
      checkpoints: [
        'qwen_image_2.1_int8_convrot.safetensors',
        'qwen-image-2.1-step90000-int8-convrot-comfy.safetensors',
        'qwen-image-2.1-uc-int8_convrot.safetensors'
      ],
      modes: {
        text: {
          modeKey: 'text',
          label: '이미지 생성',
          provenance: 'official',
          basis: 'Qwen Image 2.1 워크플로 기준 (40스텝 · Simple · CFG=1 · Euler · denoise=1 고정)',
          defaults: { steps: 40, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: ['denoise'],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        image: {
          modeKey: 'image',
          label: '이미지 편집',
          provenance: 'official',
          basis: 'Qwen Image 2.1 편집 워크플로 기준 (40스텝 · Simple · CFG=1 · Euler · denoise=1 고정)',
          defaults: { steps: 40, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        composite: {
          modeKey: 'composite',
          label: '이미지 합성',
          provenance: 'official',
          basis: 'Qwen Image 2.1 합성 워크플로 기준 (40스텝 · Simple · CFG=1 · Euler · denoise=1 고정)',
          defaults: { steps: 40, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        }
      }
    },
    'video:h3': {
      modelKey: 'video:h3',
      tab: 'video',
      label: 'MiniMax H3 (기본)',
      checkpoints: ['h3', 'minimax_h3_fl2va_pruned_int8_convrot.safetensors', 'minimax_h3_ref2va_pruned_int8_convrot.safetensors'],
      modes: {
        text_quality: videoModeEntry('text_quality', '텍스트 → 영상 · 표준', { provenance: 'operational', basis: 'MiniMax H3 FL2VA 표준 기준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        text_turbo: videoModeEntry('text_turbo', '텍스트 → 영상 · Turbo', { provenance: 'official', basis: 'H3 PDMD 4NFE Turbo 기준 (4스텝 · Euler · Simple · BlockCache 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'euler', scheduler: 'simple' } }),
        image_quality: videoModeEntry('image_quality', '이미지 → 영상 · 표준', { provenance: 'operational', basis: 'MiniMax H3 FL2VA I2V 표준 기준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        image_turbo: videoModeEntry('image_turbo', '이미지 → 영상 · Turbo', { provenance: 'official', basis: 'H3 PDMD 4NFE I2V Turbo 기준 (4스텝 · Euler · Simple · BlockCache 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'euler', scheduler: 'simple' } }),
        r2v_quality: videoModeEntry('r2v_quality', '레퍼런스 R2V · 표준', { provenance: 'operational', basis: 'MiniMax H3 Ref2VA 표준 기준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        r2v_turbo: videoModeEntry('r2v_turbo', '레퍼런스 R2V · Turbo', { provenance: 'official', basis: 'H3 Ref2V 4step Turbo 기준 (4스텝 · res_multistep · Simple 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' } }),
        v2v_quality: videoModeEntry('v2v_quality', '이미지+영상 V2V · 표준', { provenance: 'operational', basis: 'MiniMax H3 V2V 표준 기준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        v2v_turbo: videoModeEntry('v2v_turbo', '이미지+영상 V2V · Turbo', { provenance: 'official', basis: 'H3 Ref2V 4step Turbo V2V 기준 (4스텝 · res_multistep · Simple 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' } }),
        controlnet_quality: videoModeEntry('controlnet_quality', 'ControlNet · 표준', { provenance: 'operational', basis: 'MiniMax H3 ControlNet 표준 (20스텝 · res_multistep · Simple · controlStrength 1)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, control: true }),
        controlnet_turbo: videoModeEntry('controlnet_turbo', 'ControlNet · Turbo', { provenance: 'operational', basis: 'MiniMax H3 ControlNet Turbo (4스텝 · res_multistep · Simple · controlStrength 1)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' }, control: true }),
        text_booster_quality: videoModeEntry('text_booster_quality', '텍스트 · Motion Booster · 표준', { provenance: 'operational', basis: 'H3 + H3_Motion_BoosterV2 표준 (20스텝 · res_multistep · Simple · LoRA 0.7)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        text_booster_turbo: videoModeEntry('text_booster_turbo', '텍스트 · Motion Booster · Turbo', { provenance: 'operational', basis: 'H3 + H3_Motion_BoosterV2 Turbo (4스텝 · Euler · Simple · LoRA 0.7)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'euler', scheduler: 'simple' }, booster: true }),
        image_booster_quality: videoModeEntry('image_booster_quality', '이미지 · Motion Booster · 표준', { provenance: 'operational', basis: 'H3 I2V + Motion Booster 표준 (20스텝 · LoRA 0.7)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        image_booster_turbo: videoModeEntry('image_booster_turbo', '이미지 · Motion Booster · Turbo', { provenance: 'operational', basis: 'H3 I2V + Motion Booster Turbo (4스텝 · LoRA 0.7)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'euler', scheduler: 'simple' }, booster: true }),
        v2v_booster_quality: videoModeEntry('v2v_booster_quality', 'V2V · Motion Booster · 표준', { provenance: 'operational', basis: 'H3 V2V + Motion Booster 표준 (20스텝 · LoRA 0.7)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        v2v_booster_turbo: videoModeEntry('v2v_booster_turbo', 'V2V · Motion Booster · Turbo', { provenance: 'operational', basis: 'H3 V2V + Motion Booster Turbo (4스텝 · res_multistep · LoRA 0.7)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        controlnet_booster_quality: videoModeEntry('controlnet_booster_quality', 'ControlNet + Booster · 표준', { provenance: 'operational', basis: 'H3 ControlNet + Booster 표준 (20스텝)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true, control: true }),
        controlnet_booster_turbo: videoModeEntry('controlnet_booster_turbo', 'ControlNet + Booster · Turbo', { provenance: 'operational', basis: 'H3 ControlNet + Booster Turbo (4스텝 · res_multistep · Simple)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' }, booster: true, control: true })
      }
    },
    'video:10eros-beta5-turbo': {
      modelKey: 'video:10eros-beta5-turbo',
      tab: 'video',
      label: '10Eros-Max Beta5 TURBO (INT8)',
      checkpoints: ['10eros-beta5-turbo', '10eros_max_h3_turbo-hybrid_beta5_int8.safetensors'],
      modes: {
        text_turbo: videoModeEntry('text_turbo', '텍스트 → 영상 · Beta5 Turbo', { provenance: 'official', basis: '10Eros Beta5 TURBO 기준 (텍스트 · 8스텝 [UI 6~8 권장] · res_multistep · Simple 고정 · R2V/V2V/ControlNet 미지원)', steps: 8, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple', turboLora: 'none' } }),
        image_turbo: videoModeEntry('image_turbo', '이미지 → 영상 · Beta5 Turbo', { provenance: 'official', basis: '10Eros Beta5 TURBO 기준 (시작 이미지 · 8스텝 [UI 6~8 권장] · res_multistep · Simple 고정)', steps: 8, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple', turboLora: 'none' } })
      }
    },
    'video:h3-singularity': {
      modelKey: 'video:h3-singularity',
      tab: 'video',
      label: 'H3 Singularity Ref2VA (INT8)',
      checkpoints: ['h3-singularity', 'minimax-h3_singularity_ref2va_pruned_v1.3_int8.safetensors'],
      modes: {
        text_quality: videoModeEntry('text_quality', '텍스트 → 영상 · 표준', { provenance: 'experimental', basis: 'H3 Singularity Ref2VA 표준 (20스텝 · res_multistep · Simple 고정 · 이미지 I2V/ControlNet 미지원)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        text_turbo: videoModeEntry('text_turbo', '텍스트 → 영상 · Turbo', { provenance: 'experimental', basis: 'H3 Singularity + H3 Ref2V 4step Turbo (4스텝 · res_multistep · Simple 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' } }),
        r2v_quality: videoModeEntry('r2v_quality', '레퍼런스 R2V · 표준', { provenance: 'experimental', basis: 'H3 Singularity Ref2VA R2V 표준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        r2v_turbo: videoModeEntry('r2v_turbo', '레퍼런스 R2V · Turbo', { provenance: 'experimental', basis: 'H3 Singularity Ref2VA R2V Turbo (4스텝 · res_multistep · Simple 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' } }),
        v2v_quality: videoModeEntry('v2v_quality', '이미지+영상 V2V · 표준', { provenance: 'experimental', basis: 'H3 Singularity Ref2VA V2V 표준 (20스텝 · res_multistep · Simple 고정)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' } }),
        v2v_turbo: videoModeEntry('v2v_turbo', '이미지+영상 V2V · Turbo', { provenance: 'experimental', basis: 'H3 Singularity Ref2VA V2V Turbo (4스텝 · res_multistep · Simple 고정)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' } }),
        text_booster_quality: videoModeEntry('text_booster_quality', '텍스트 · Motion Booster · 표준', { provenance: 'experimental', basis: 'H3 Singularity + Motion Booster 표준 (20스텝 · res_multistep · Simple · LoRA 0.7)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        text_booster_turbo: videoModeEntry('text_booster_turbo', '텍스트 · Motion Booster · Turbo', { provenance: 'experimental', basis: 'H3 Singularity + Motion Booster Turbo (4스텝 · res_multistep · Simple · LoRA 0.7)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        v2v_booster_quality: videoModeEntry('v2v_booster_quality', 'V2V · Motion Booster · 표준', { provenance: 'experimental', basis: 'H3 Singularity V2V + Motion Booster 표준 (20스텝 · res_multistep · Simple · LoRA 0.7)', steps: 20, fixedFields: { quality: 'quality', sampler: 'res_multistep', scheduler: 'simple' }, booster: true }),
        v2v_booster_turbo: videoModeEntry('v2v_booster_turbo', 'V2V · Motion Booster · Turbo', { provenance: 'experimental', basis: 'H3 Singularity V2V + Motion Booster Turbo (4스텝 · res_multistep · Simple · LoRA 0.7)', steps: 4, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple' }, booster: true })
      }
    },
    'video:h3-triprism': {
      modelKey: 'video:h3-triprism',
      tab: 'video',
      label: 'Tri-PRISM TurboFusion (INT8)',
      checkpoints: ['h3-triprism', 'sulphur3_10erosmax_singularityv2_triprism_turbofusion_realism_int8_convrot.safetensors'],
      modes: {
        text_quality: videoModeEntry('text_quality', '텍스트 → 영상', { provenance: 'official', basis: 'Tri-PRISM TurboFusion 기준 (8스텝 · Euler · Simple · SigmaShift(12, 3) 고정)', steps: 8, fixedFields: { quality: 'quality', sampler: 'euler', scheduler: 'simple', sigmaShift: '12/3' } }),
        image_quality: videoModeEntry('image_quality', '이미지 → 영상', { provenance: 'official', basis: 'Tri-PRISM TurboFusion I2V 기준 (8스텝 · Euler · Simple · SigmaShift(12, 3) 고정)', steps: 8, fixedFields: { quality: 'quality', sampler: 'euler', scheduler: 'simple', sigmaShift: '12/3' } }),
        r2v_quality: videoModeEntry('r2v_quality', '레퍼런스 R2V', { provenance: 'official', basis: 'Tri-PRISM TurboFusion R2V 기준 (8스텝 · Euler · Simple · SigmaShift(12, 3) 고정)', steps: 8, fixedFields: { quality: 'quality', sampler: 'euler', scheduler: 'simple', sigmaShift: '12/3' } }),
        v2v_quality: videoModeEntry('v2v_quality', '이미지+영상 V2V', { provenance: 'official', basis: 'Tri-PRISM TurboFusion V2V 기준 (8스텝 · Euler · Simple · SigmaShift(12, 3) 고정)', steps: 8, fixedFields: { quality: 'quality', sampler: 'euler', scheduler: 'simple', sigmaShift: '12/3' } })
      }
    }
  });

  const DEFAULT_MODEL_BY_TAB = Object.freeze({
    anima: 'anima:base',
    moss: 'moss:sft_int8',
    real: 'real:turbo',
    qwen: 'qwen:default',
    video: 'video:h3'
  });

  function baseName(value) {
    return String(value || '').trim().split(/[\\/]/).pop().toLowerCase();
  }

  function cloneValue(value) {
    if (!value || typeof value !== 'object') return value;
    return JSON.parse(JSON.stringify(value));
  }

  function resolveModelKey(tab, modelName) {
    const cleanTab = String(tab || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_MODEL_BY_TAB, cleanTab)) return null;
    const file = baseName(modelName);
    if (!file) {
      return {
        modelKey: DEFAULT_MODEL_BY_TAB[cleanTab],
        baseModelKey: DEFAULT_MODEL_BY_TAB[cleanTab],
        isUnknownCustom: false,
        checkpointFile: ''
      };
    }
    if (cleanTab === 'anima') {
      if (file === 'aesthetic' || file.includes('aesthetic')) return { modelKey: 'anima:aesthetic', baseModelKey: 'anima:aesthetic', isUnknownCustom: false, checkpointFile: file };
      if (file === 'turbo' || file.includes('turbo')) return { modelKey: 'anima:turbo', baseModelKey: 'anima:turbo', isUnknownCustom: false, checkpointFile: file };
      if (file === 'base' || file.includes('anima-base')) return { modelKey: 'anima:base', baseModelKey: 'anima:base', isUnknownCustom: false, checkpointFile: file };
    }
    for (const [modelKey, entry] of Object.entries(MODEL_CATALOG)) {
      if (entry.tab !== cleanTab) continue;
      if (entry.checkpoints.some(cp => cp.toLowerCase() === file)) {
        return { modelKey, baseModelKey: modelKey, isUnknownCustom: false, checkpointFile: file };
      }
    }
    if (cleanTab === 'moss') {
      if (file.includes('base') && file.includes('bf16')) return { modelKey: 'moss:base_bf16', baseModelKey: 'moss:base_bf16', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('base') && file.includes('moss')) return { modelKey: 'moss:base_int8', baseModelKey: 'moss:base_int8', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('sft') && file.includes('bf16')) return { modelKey: 'moss:sft_bf16', baseModelKey: 'moss:sft_bf16', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('sft') && file.includes('moss')) return { modelKey: 'moss:sft_int8', baseModelKey: 'moss:sft_int8', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'real') {
      if (/(?:^|[_\-.])raw(?:$|[_\-.])/i.test(file)) return { modelKey: 'real:raw', baseModelKey: 'real:raw', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('turbo') || file.startsWith('krea2')) return { modelKey: 'real:turbo', baseModelKey: 'real:turbo', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'qwen' && file.includes('qwen')) {
      return { modelKey: 'qwen:default', baseModelKey: 'qwen:default', isUnknownCustom: false, checkpointFile: file };
    }
    return {
      modelKey: `${cleanTab}:custom:${file}`,
      baseModelKey: DEFAULT_MODEL_BY_TAB[cleanTab],
      isUnknownCustom: true,
      checkpointFile: file
    };
  }

  function resolveModeKey(baseModelKey, context = {}) {
    const model = MODEL_CATALOG[baseModelKey];
    if (!model) return '';
    const modes = model.modes;
    const rawMode = String(context.mode || 'text').toLowerCase();
    if (model.tab === 'anima') {
      if (rawMode === 'nude') return 'nude';
      if (rawMode === 'image') return 'image';
      if (context.useSnapRef) {
        const snap = String(context.snapRefMode || 'cs').toLowerCase();
        const key = snap === 'char' ? 'snapref_char' : snap === 'style' ? 'snapref_style' : 'snapref_cs';
        if (modes[key]) return key;
      }
      return 'text';
    }
    if (model.tab === 'moss') {
      if (rawMode === 'text' && context.useSnapRef) return 'snapref';
      if (modes[rawMode]) return rawMode;
      return 'text';
    }
    if (model.tab === 'real') {
      if (rawMode === 'random') return 'text';
      return modes[rawMode] ? rawMode : 'text';
    }
    if (model.tab === 'qwen') {
      return modes[rawMode] ? rawMode : 'text';
    }
    if (model.tab === 'video') {
      if (rawMode === 'motion') return modes.text_quality ? 'text_quality' : Object.keys(modes)[0];
      const booster = context.motionBoosterMode === true || rawMode.endsWith('_booster');
      const stripped = rawMode === 'random' ? 'text' : rawMode.replace(/_booster$/, '');
      const effectiveBase = stripped === 'text' && context.useReference ? 'r2v' : stripped;
      const quality = baseModelKey === 'video:10eros-beta5-turbo'
        ? 'turbo'
        : baseModelKey === 'video:h3-triprism'
          ? 'quality'
          : (String(context.quality || 'quality').toLowerCase() === 'turbo' ? 'turbo' : 'quality');
      const exactKey = `${effectiveBase}${booster ? '_booster' : ''}_${quality}`;
      if (modes[exactKey]) return exactKey;
      const withoutBooster = `${effectiveBase}_${quality}`;
      if (modes[withoutBooster]) return withoutBooster;
      const firstMatch = Object.keys(modes).find(k => k.startsWith(`${effectiveBase}_`)) || Object.keys(modes)[0];
      return firstMatch || '';
    }
    return Object.keys(modes)[0] || '';
  }

  function listCatalogModels(extraChoices = {}) {
    const list = Object.values(MODEL_CATALOG).map(entry => ({
      modelKey: entry.modelKey,
      baseModelKey: entry.modelKey,
      tab: entry.tab,
      label: entry.label,
      isUnknownCustom: false,
      modes: Object.values(entry.modes).map(m => ({ modeKey: m.modeKey, label: m.label }))
    }));
    const rawKnown = new Set();
    Object.values(MODEL_CATALOG).forEach(entry => {
      entry.checkpoints.forEach(cp => rawKnown.add(`${entry.tab}:${cp.toLowerCase()}`));
    });
    for (const tab of ['real', 'anima', 'qwen', 'moss']) {
      const models = Array.isArray(extraChoices?.[tab]?.models) ? extraChoices[tab].models : [];
      for (const item of models) {
        const name = String(item?.name || '').trim();
        if (!name) continue;
        const resolved = resolveModelKey(tab, name);
        if (!resolved.isUnknownCustom) continue;
        if (list.some(entry => entry.modelKey === resolved.modelKey)) continue;
        const baseModel = MODEL_CATALOG[resolved.baseModelKey];
        list.push({
          modelKey: resolved.modelKey,
          baseModelKey: resolved.baseModelKey,
          tab,
          label: `${item.label || name} (커스텀)`,
          checkpointFile: resolved.checkpointFile,
          isUnknownCustom: true,
          modes: baseModel ? Object.values(baseModel.modes).map(m => ({ modeKey: m.modeKey, label: m.label })) : []
        });
      }
    }
    return list;
  }

  function resolveTarget(context = {}) {
    let modelRes = null;
    if (context.modelKey) {
      const keyStr = String(context.modelKey);
      if (Object.prototype.hasOwnProperty.call(MODEL_CATALOG, keyStr)) {
        modelRes = { modelKey: keyStr, baseModelKey: keyStr, isUnknownCustom: false, checkpointFile: '' };
      } else {
        const customMatch = keyStr.match(/^(anima|moss|real|qwen|video):custom:(.+)$/);
        if (customMatch) {
          modelRes = resolveModelKey(customMatch[1], customMatch[2]);
        } else {
          return null;
        }
      }
    } else {
      const tab = String(context.kind || context.tab || 'anima').toLowerCase();
      const rawModel = tab === 'video' ? (context.videoModel || context.modelName || 'h3') : (context.modelName || '');
      modelRes = resolveModelKey(tab, rawModel);
    }
    if (!modelRes) return null;
    const catalogModel = MODEL_CATALOG[modelRes.baseModelKey];
    if (!catalogModel) return null;
    let modeKey = '';
    if (context.modeKey) {
      if (Object.prototype.hasOwnProperty.call(catalogModel.modes, context.modeKey)) {
        modeKey = context.modeKey;
      } else if (context.strictMode) {
        return null;
      } else {
        modeKey = resolveModeKey(modelRes.baseModelKey, context);
      }
    } else {
      modeKey = resolveModeKey(modelRes.baseModelKey, context);
    }
    const modeSpec = catalogModel.modes[modeKey];
    if (!modeSpec) return null;
    const provenance = modelRes.isUnknownCustom ? 'experimental' : modeSpec.provenance;
    const basis = modelRes.isUnknownCustom
      ? `미인식 커스텀 체크포인트 (${modelRes.checkpointFile}) — ${catalogModel.label} 기본값을 기준으로 동작합니다. 제작자 권장 수치를 확인해 수정하세요.`
      : modeSpec.basis;
    return {
      tab: catalogModel.tab,
      modelKey: modelRes.modelKey,
      baseModelKey: modelRes.baseModelKey,
      modelLabel: modelRes.isUnknownCustom ? `${modelRes.checkpointFile} (커스텀)` : catalogModel.label,
      isUnknownCustom: modelRes.isUnknownCustom,
      checkpointFile: modelRes.checkpointFile,
      modeKey: modeSpec.modeKey,
      modeLabel: modeSpec.label,
      provenance,
      provenanceLabel: PROVENANCE_LABELS[provenance] || provenance,
      basis,
      defaults: cloneValue(modeSpec.defaults),
      editableFields: modeSpec.editableFields.slice(),
      fixedFields: cloneValue(modeSpec.fixedFields),
      unsupportedFields: modeSpec.unsupportedFields.slice(),
      constraints: cloneValue(modeSpec.constraints)
    };
  }

  function fieldSpecFor(target, field) {
    const base = FIELD_SPECS[field] || { label: field, type: 'text' };
    const override = target?.constraints?.[field] || {};
    return { ...base, ...override };
  }

  function validatePreset(target, candidate = {}) {
    const resolved = target?.editableFields ? target : resolveTarget(target);
    if (!resolved) return { ok: false, errors: ['지원하지 않는 모델 또는 모드입니다.'], normalized: {} };
    if (!resolved.editableFields.length) {
      return { ok: true, errors: [], normalized: {} };
    }
    const errors = [];
    const normalized = {};
    for (const field of resolved.editableFields) {
      if (candidate[field] === undefined || candidate[field] === null || candidate[field] === '') continue;
      const spec = fieldSpecFor(resolved, field);
      const raw = candidate[field];
      if (spec.type === 'boolean') {
        if (typeof raw !== 'boolean') {
          errors.push(`${spec.label}: 참/거짓 값이어야 합니다.`);
          continue;
        }
        normalized[field] = raw;
        continue;
      }
      if (spec.type === 'select') {
        const opts = Array.isArray(spec.options) ? spec.options : [];
        const matched = opts.find(opt => String(opt.value) === String(raw));
        if (!matched) {
          errors.push(`${spec.label}: 허용되지 않는 값입니다 (${String(raw)}).`);
          continue;
        }
        normalized[field] = matched.value;
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        errors.push(`${spec.label}: 유효한 숫자를 입력하세요.`);
        continue;
      }
      if (spec.integer && !Number.isInteger(num)) {
        errors.push(
          Array.isArray(spec.allowedValues)
            ? `${spec.label}: 허용값(${spec.allowedValues.join(', ')}) 중 하나여야 합니다.`
            : `${spec.label}: 정수만 허용됩니다.`
        );
        continue;
      }
      if (Array.isArray(spec.allowedValues) && !spec.allowedValues.includes(num)) {
        errors.push(`${spec.label}: 허용값(${spec.allowedValues.join(', ')}) 중 하나여야 합니다.`);
        continue;
      }
      if (spec.min != null && num < spec.min) {
        errors.push(`${spec.label}: 최소값 ${spec.min} 이상이어야 합니다.`);
        continue;
      }
      if (spec.max != null && num > spec.max) {
        errors.push(`${spec.label}: 최대값 ${spec.max} 이하여야 합니다.`);
        continue;
      }
      normalized[field] = num;
    }
    // Cross-field guard for Krea Turbo vs Raw separation
    if (resolved.baseModelKey === 'real:turbo') {
      const cfg = normalized.cfg ?? resolved.defaults.cfg;
      if (cfg !== 0 && cfg !== 1) errors.push('Krea 2 Turbo 모델의 CFG는 0 또는 1만 허용됩니다.');
      const steps = normalized.steps ?? resolved.defaults.steps;
      if (steps < 8 || steps > 12) errors.push('Krea 2 Turbo 모델의 스텝은 8~12 범위여야 합니다.');
    } else if (resolved.baseModelKey === 'real:raw') {
      const cfg = normalized.cfg ?? resolved.defaults.cfg;
      if (cfg < 2 || cfg > 8) errors.push('Krea 2 Raw 모델의 CFG는 2~8 범위여야 합니다.');
      const steps = normalized.steps ?? resolved.defaults.steps;
      if (steps < 20 || steps > 80) errors.push('Krea 2 Raw 모델의 스텝은 20~80 범위여야 합니다.');
    }
    return { ok: errors.length === 0, errors, normalized };
  }

  function sanitizeUserStore(rawStore) {
    if (!rawStore || typeof rawStore !== 'object' || Array.isArray(rawStore)) return {};
    const clean = {};
    for (const [modelKey, modesMap] of Object.entries(rawStore)) {
      if (!modesMap || typeof modesMap !== 'object' || Array.isArray(modesMap)) continue;
      for (const [modeKey, fields] of Object.entries(modesMap)) {
        const target = resolveTarget({ modelKey, modeKey, strictMode: true });
        if (!target || !fields || typeof fields !== 'object') continue;
        const checked = validatePreset(target, fields);
        if (!checked.ok || !Object.keys(checked.normalized).length) continue;
        const diff = diffFromDefault(target, checked.normalized);
        if (!Object.keys(diff).length) continue;
        if (!clean[target.modelKey]) clean[target.modelKey] = {};
        clean[target.modelKey][target.modeKey] = diff;
      }
    }
    return clean;
  }

  function diffFromDefault(target, candidate = {}) {
    const out = {};
    for (const field of target?.editableFields || []) {
      if (candidate[field] === undefined) continue;
      if (candidate[field] !== target.defaults[field]) out[field] = candidate[field];
    }
    return out;
  }

  function getEffectiveRecommendation(contextOrTarget, userStore = {}, applyMode = 'steps_cfg') {
    const target = contextOrTarget?.editableFields ? contextOrTarget : resolveTarget(contextOrTarget);
    if (!target) return null;
    const modePolicy = APPLY_MODES.includes(applyMode) ? applyMode : 'steps_cfg';
    const saved = userStore?.[target.modelKey]?.[target.modeKey];
    const validatedSaved = saved ? validatePreset(target, saved) : { ok: true, normalized: {} };
    const override = validatedSaved.ok ? validatedSaved.normalized : {};
    const hasOverride = Object.keys(override).length > 0;
    const values = { ...target.defaults, ...override };
    const cfgPart = values.cfg != null ? ` · CFG ${values.cfg}` : '';
    const extraParts = [];
    if (modePolicy === 'full') {
      if (values.sampler) extraParts.push(String(values.sampler));
      if (values.scheduler) extraParts.push(String(values.scheduler));
      if (values.denoise != null && target.editableFields.includes('denoise')) extraParts.push(`denoise ${values.denoise}`);
      if (values.shift != null && target.editableFields.includes('shift')) extraParts.push(`shift ${values.shift}`);
      if (target.editableFields.includes('snapRefStrength')) extraParts.push(`강도 ${values.snapRefStrength}`);
    }
    return {
      ...target,
      applyMode: modePolicy,
      source: hasOverride ? 'user' : 'default',
      userOverride: override,
      values,
      steps: values.steps ?? target.fixedFields?.steps ?? null,
      cfg: values.cfg ?? target.fixedFields?.cfg ?? null,
      text: values.steps != null ? `${values.steps}스텝${cfgPart}` : (target.fixedFields?.steps != null ? `${target.fixedFields.steps}스텝${target.fixedFields?.cfg != null ? ` · CFG ${target.fixedFields.cfg}` : ''}` : ''),
      fullSummary: extraParts.length ? `${values.steps}스텝${cfgPart} · ${extraParts.join(' · ')}` : `${values.steps}스텝${cfgPart}`,
      detail: `${target.modelLabel} · ${target.modeLabel} (${hasOverride ? '사용자 수정' : PROVENANCE_LABELS[target.provenance]})`
    };
  }

  function saveUserOverride(userStore, targetOrContext, candidate) {
    const target = targetOrContext?.editableFields ? targetOrContext : resolveTarget(targetOrContext);
    if (!target) return { ok: false, errors: ['대상 모델/모드를 찾을 수 없습니다.'], store: cloneValue(userStore || {}) };
    if (!target.editableFields.length) {
      return { ok: false, errors: ['고정 파이프라인 모드는 사용자 권장값을 저장할 수 없습니다.'], store: cloneValue(userStore || {}) };
    }
    const checked = validatePreset(target, candidate);
    if (!checked.ok) {
      return { ok: false, errors: checked.errors, store: cloneValue(userStore || {}) };
    }
    const nextStore = cloneValue(userStore || {});
    const diff = diffFromDefault(target, checked.normalized);
    if (!Object.keys(diff).length) {
      if (nextStore[target.modelKey]) {
        delete nextStore[target.modelKey][target.modeKey];
        if (!Object.keys(nextStore[target.modelKey]).length) delete nextStore[target.modelKey];
      }
    } else {
      if (!nextStore[target.modelKey]) nextStore[target.modelKey] = {};
      nextStore[target.modelKey][target.modeKey] = diff;
    }
    return { ok: true, errors: [], store: nextStore, diff };
  }

  function resetModelOverrides(userStore, modelKey, modeKey = '') {
    const nextStore = cloneValue(userStore || {});
    if (!modelKey || !nextStore[modelKey]) return nextStore;
    if (modeKey) {
      delete nextStore[modelKey][modeKey];
      if (!Object.keys(nextStore[modelKey]).length) delete nextStore[modelKey];
    } else {
      delete nextStore[modelKey];
    }
    return nextStore;
  }

  function resetAllOverrides() {
    return {};
  }

  // Applies either Steps/CFG only (default) or full editable preset fields when enabled.
  // Never overwrites prompt, negativePrompt, images, LoRAs, seed, or resolution.
  function applyToOptions(options, recommended, enabled, applyModeOverride) {
    if (!options) return options;
    if (enabled !== true || !recommended) return options;
    if (options.kind === 'anima' && options.mode === 'nude') return options;
    const modePolicy = APPLY_MODES.includes(applyModeOverride || recommended.applyMode)
      ? (applyModeOverride || recommended.applyMode)
      : 'steps_cfg';
    const values = recommended.values || recommended;
    const next = { ...options };
    const appliedFields = [];
    if (values.steps != null && (!recommended.editableFields || recommended.editableFields.includes('steps'))) {
      next.steps = values.steps;
      appliedFields.push('steps');
    }
    if (values.cfg != null && (!recommended.editableFields || recommended.editableFields.includes('cfg'))) {
      next.cfg = values.cfg;
      appliedFields.push('cfg');
    }
    if (recommended.baseModelKey === 'real:raw') {
      next.promptStrength = true;
    }
    if (modePolicy === 'full' && Array.isArray(recommended.editableFields)) {
      for (const field of recommended.editableFields) {
        if (field === 'steps' || field === 'cfg') continue;
        if (values[field] === undefined) continue;
        next[field] = values[field];
        appliedFields.push(field);
      }
    }
    return next;
  }

  function appliedFieldNames(recommended, enabled) {
    if (enabled !== true || !recommended) return [];
    if (!recommended.editableFields || !recommended.editableFields.length) return [];
    const modePolicy = recommended.applyMode === 'full' ? 'full' : 'steps_cfg';
    if (modePolicy === 'full') return recommended.editableFields.slice();
    return recommended.editableFields.filter(f => f === 'steps' || f === 'cfg');
  }

  return {
    APPLY_MODES,
    PROVENANCE_LABELS,
    FIELD_SPECS,
    MODEL_CATALOG,
    DEFAULT_MODEL_BY_TAB,
    resolveModelKey,
    resolveModeKey,
    resolveTarget,
    listCatalogModels,
    fieldSpecFor,
    validatePreset,
    sanitizeUserStore,
    diffFromDefault,
    getEffectiveRecommendation,
    saveUserOverride,
    resetModelOverrides,
    resetAllOverrides,
    applyToOptions,
    appliedFieldNames
  };
});
