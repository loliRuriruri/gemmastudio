(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ModelPresets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const APPLY_MODES = Object.freeze(['steps_cfg', 'full']);
  const CHECKED_DATE = '2026-12-03';

  const PROVENANCE_LABELS = Object.freeze({
    official: '공식',
    operational: '기존 운영',
    experimental: '실험'
  });

  const PROVENANCE_TIER_LABELS = Object.freeze({
    official: '공식',
    official_workflow: '공식 워크플로',
    official_template: '공식 템플릿',
    derivative: '파생 모델 권장',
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
    baseShift: { label: 'Base Shift', type: 'number', min: 0, max: 5, step: 0.05, integer: false },
    maxShift: { label: 'Max Shift', type: 'number', min: 0.1, max: 10, step: 0.05, integer: false },
    layers: { label: '레이어 수', type: 'number', min: 1, max: 12, step: 1, integer: true },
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
    { value: 'er_sde', label: 'ER-SDE' },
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
  const MING_SAMPLER_OPTIONS = Object.freeze([
    { value: 'euler', label: 'Euler' },
    { value: 'lcm', label: 'SamplerLCM' }
  ]);
  const MING_SCHEDULER_OPTIONS = Object.freeze([
    { value: 'simple', label: 'Simple' }
  ]);

  function animaSnapRefMode(modeKey, label, { steps, cfg, shift = 3, provenance, provenanceTier, basis, legacyOperational }) {
    const isMix = modeKey === 'snapref_mix';
    return {
      modeKey,
      label,
      provenance,
      provenanceTier: provenanceTier || (provenance === 'official' ? 'official' : 'experimental'),
      basis,
      ...(legacyOperational ? { legacyOperational } : {}),
      defaults: isMix ? {
        steps,
        cfg,
        sampler: 'euler',
        scheduler: 'simple',
        shift,
        snapRefMixStrength: 1,
        snapRefFidelity: 1
      } : {
        steps,
        cfg,
        sampler: 'euler',
        scheduler: 'simple',
        shift,
        snapRefStrength: 0,
        snapRefFidelity: 1
      },
      editableFields: isMix
        ? ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'snapRefFidelity']
        : ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'snapRefStrength', 'snapRefFidelity'],
      fixedFields: isMix ? {
        nodeClass: 'SnapRefSimple',
        mode: 'Mix',
        strengthScale: 'linear',
        defaultSlotStrength: 1,
        slotStrengthRange: '0..2',
        styleFromBlockFraction: '10/28',
        singleForwardCfg: true
      } : {
        ref_in_uncond: false,
        ref_megapixels: 1
      },
      unsupportedFields: isMix ? ['slg', 'snapRefBackground', 'snapRefStrength', 'rsSampler', 'cameraLora'] : ['slg', 'snapRefBackground'],
      constraints: {
        steps: { min: 1, max: 100, step: 1, integer: true },
        cfg: cfg === 1 ? { min: 0, max: 10, step: 0.1 } : { min: 0, max: 30, step: 0.1 },
        sampler: { options: ANIMA_SAMPLER_OPTIONS },
        scheduler: { options: ANIMA_SCHEDULER_OPTIONS },
        shift: { label: 'Shift (AuraFlow)', min: 1, max: 8, step: 0.25 },
        ...(isMix
          ? { snapRefMixStrength: { label: 'Mix 슬롯별 선형 강도 (0~2 · 1=기본 · 0=비활성)', min: 0, max: 2, step: 0.05 } }
          : { snapRefStrength: { label: 'SnapRef 참조 강도 (−3~3 로그 · 0=기본)', min: -3, max: 3, step: 0.1 } }),
        snapRefFidelity: { min: 0, max: 1, step: 0.05 }
      }
    };
  }

  function animaModelEntry(modelKey, label, checkpoints, { textSteps, textCfg, textSampler, textBasis, snapSteps, snapCfg, snapProvenance, snapProvenanceTier, snapBasis, mixProvenance, mixProvenanceTier, mixBasis, textShift = 3, meta = {}, textLegacy, snapLegacy }) {
    const baseConstraints = {
      steps: { min: 1, max: 100, step: 1, integer: true },
      cfg: { min: 0, max: 30, step: 0.1 },
      sampler: { options: ANIMA_SAMPLER_OPTIONS },
      scheduler: { options: ANIMA_SCHEDULER_OPTIONS },
      shift: { label: 'Shift (AuraFlow)', min: 1, max: 8, step: 0.25 }
    };
    return {
      modelKey,
      tab: 'anima',
      label,
      checkpoints,
      meta: { checkedDate: CHECKED_DATE, ...meta },
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance: 'official',
          provenanceTier: meta.provenanceTier || 'official',
          basis: textBasis,
          ...(textLegacy ? { legacyOperational: textLegacy } : {}),
          defaults: { steps: textSteps, cfg: textCfg, sampler: textSampler, scheduler: 'simple', shift: textShift },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: baseConstraints
        },
        image: {
          modeKey: 'image',
          label: '이미지 → 이미지 (i2i)',
          provenance: 'experimental',
          provenanceTier: 'experimental',
          basis: textCfg <= 1
            ? `${label} T2I 8스텝 CFG 1 + 실측 스윕(0.15~1.0) 기반 i2i denoise 0.70 (≤0.40 시 잔류 노이즈 주의 · 정밀 원본 보존은 Base/Aesthetic 0.25~0.55 권장 · 자동 추천은 사용자 Denoise 유지)`
            : `${label} 기본 프로필 + 실측 스윕(0.15~1.0) 기반 i2i denoise 0.55 (원본 보존 0.25 / 균형 0.55 / 강한 재해석 0.80 · 자동 추천은 사용자 Denoise 유지)`,
          ...(textLegacy ? { legacyOperational: { ...textLegacy, defaults: { ...textLegacy.defaults, denoise: 0.55 } } } : {}),
          defaults: { steps: textSteps, cfg: textCfg, sampler: textSampler, scheduler: 'simple', shift: textShift, denoise: textCfg <= 1 ? 0.7 : 0.55 },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'denoise'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: { ...baseConstraints, denoise: { min: 0.1, max: 1, step: 0.05 } }
        },
        random: {
          modeKey: 'random',
          label: '기존 랜덤 태그 생성',
          provenance: 'operational',
          provenanceTier: 'operational',
          basis: `${label} 기본 샘플링 파라미터 기반 랜덤 태그 조합 (자동 품질태그 정책 동일 적용)`,
          ...(textLegacy ? { legacyOperational: textLegacy } : {}),
          defaults: { steps: textSteps, cfg: textCfg, sampler: textSampler, scheduler: 'simple', shift: textShift },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: baseConstraints
        },
        snapref_cs: animaSnapRefMode('snapref_cs', 'SnapRef · 캐릭터와 화풍 (cs)', { steps: snapSteps, cfg: snapCfg, shift: textShift, provenance: snapProvenance, provenanceTier: snapProvenanceTier, basis: snapBasis, legacyOperational: snapLegacy }),
        snapref_char: animaSnapRefMode('snapref_char', 'SnapRef · 캐릭터만 (char)', { steps: snapSteps, cfg: snapCfg, shift: textShift, provenance: snapProvenance, provenanceTier: snapProvenanceTier, basis: snapBasis, legacyOperational: snapLegacy }),
        snapref_style: animaSnapRefMode('snapref_style', 'SnapRef · 화풍만 (style)', { steps: snapSteps, cfg: snapCfg, shift: textShift, provenance: 'experimental', provenanceTier: 'experimental', basis: `${snapBasis} · Style 모드는 v2s PRE1 프리뷰`, legacyOperational: snapLegacy }),
        snapref_mix: animaSnapRefMode('snapref_mix', 'SnapRef · 캐릭터·화풍 혼합 (mix · 실험)', {
          steps: snapSteps,
          cfg: snapCfg,
          shift: textShift,
          provenance: mixProvenance || 'experimental',
          provenanceTier: mixProvenanceTier || 'experimental',
          basis: mixBasis || `${snapBasis} · Mix(SnapRefSimple · 슬롯별 선형 강도 0~2 · 기본 1 · Fidelity 1)`,
          legacyOperational: snapLegacy
        }),
        nude: {
          modeKey: 'nude',
          label: '누드 필터 (고정 파이프라인)',
          provenance: 'operational',
          provenanceTier: 'operational',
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

  function mossModelEntry(modelKey, label, checkpoints, {
    snapProvenance,
    snapBasis,
    textProvenance = 'official',
    textProvenanceTier,
    textBasis,
    textDefaults,
    imageDefaults,
    inpaintDefaults,
    snapDefaults,
    imageProvenance = 'operational',
    imageBasis,
    inpaintProvenance = 'operational',
    inpaintBasis,
    meta = {}
  }) {
    const baseConstraints = {
      steps: { min: 1, max: 100, step: 1, integer: true },
      cfg: { min: 1, max: 10, step: 0.1 },
      sampler: { options: MOSS_SAMPLER_OPTIONS },
      scheduler: { options: MOSS_SCHEDULER_OPTIONS },
      shift: { min: 0.1, max: 20, step: 0.1 }
    };
    const tDef = textDefaults || { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'sgm_uniform', shift: 5, slg: true };
    const iDef = imageDefaults || { ...tDef, denoise: 0.55 };
    const pDef = inpaintDefaults || { ...tDef, scheduler: 'normal' };
    const sDef = snapDefaults || {
      steps: 28,
      cfg: 4,
      sampler: 'euler',
      scheduler: 'simple',
      shift: 5,
      slg: true,
      snapRefStrength: 1,
      snapRefFidelity: 1,
      snapRefBackground: 'auto'
    };
    return {
      modelKey,
      tab: 'moss',
      label,
      checkpoints,
      meta: { checkedDate: CHECKED_DATE, ...meta },
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance: textProvenance,
          provenanceTier: textProvenanceTier || textProvenance,
          basis: textBasis,
          defaults: tDef,
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: baseConstraints
        },
        image: {
          modeKey: 'image',
          label: '이미지 → 이미지 (i2i)',
          provenance: imageProvenance,
          provenanceTier: imageProvenance,
          basis: imageBasis || `${label} 기본값 + 기존 운영 i2i denoise 0.55`,
          defaults: iDef,
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg', 'denoise'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: { ...baseConstraints, denoise: { min: 0.05, max: 1, step: 0.05 } }
        },
        inpaint: {
          modeKey: 'inpaint',
          label: '이미지 편집 · 인페인트',
          provenance: inpaintProvenance,
          provenanceTier: inpaintProvenance,
          basis: inpaintBasis || 'MOSS 인페인트 워크플로 기준 (50스텝 · CFG 3 · Shift 5 · Euler · Normal)',
          defaults: pDef,
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'slg'],
          fixedFields: {},
          unsupportedFields: ['snapRefStrength'],
          constraints: baseConstraints
        },
        snapref: {
          modeKey: 'snapref',
          label: 'MOSS SnapRef (PRE1)',
          provenance: snapProvenance,
          provenanceTier: snapProvenance === 'official' ? 'official' : 'experimental',
          basis: snapBasis,
          defaults: sDef,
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

  function realModelEntry(modelKey, label, checkpoints, { raw, meta = {} }) {
    const provenance = 'official';
    const provenanceTier = raw ? 'official' : 'official_template';
    const stepsRange = raw ? { min: 20, max: 80, step: 1, integer: true } : { min: 8, max: 12, step: 1, integer: true };
    const cfgRange = raw ? { min: 2, max: 8, step: 0.1 } : { min: 0, max: 1, step: 1, integer: true, allowedValues: [0, 1] };
    const defSteps = raw ? 52 : 8;
    const defEditSteps = raw ? 52 : 8;
    const defCfg = raw ? 3.5 : 1;
    const kindLabel = raw ? 'Krea 2 Raw (비증류)' : 'Krea 2 Turbo (증류 · CFG 0/1 전용)';
    const commonConstraints = {
      steps: stepsRange,
      cfg: cfgRange,
      sampler: { options: REAL_SAMPLER_OPTIONS },
      scheduler: { options: REAL_SCHEDULER_OPTIONS },
      ...(!raw ? { shift: { label: 'Shift / mu (Krea Flux)', min: 0.5, max: 2.0, step: 0.05 } } : {})
    };
    const turboLegacy = raw ? null : {
      defaults: { steps: 10, cfg: 1, sampler: 'euler', scheduler: 'beta', shift: 1.15 },
      note: '기존 GS108 운영값 (10스텝 · CFG 1 · Euler + Beta)'
    };
    return {
      modelKey,
      tab: 'real',
      label,
      checkpoints,
      meta: { checkedDate: CHECKED_DATE, ...meta },
      modes: {
        text: {
          modeKey: 'text',
          label: '텍스트 → 이미지',
          provenance,
          provenanceTier,
          basis: raw
            ? `${kindLabel} · krea-ai/krea-2 CLI 공식 기준 (52스텝 · CFG 3.5 · Euler · Simple)`
            : `${kindLabel} · Comfy-Org 공식 템플릿 및 krea-ai CLI 기준 (8스텝 · CFG 1[가이던스 OFF] · Euler · Simple · mu 1.15; A/B 실측 검증 완료)`,
          ...(turboLegacy ? { legacyOperational: turboLegacy } : {}),
          defaults: raw
            ? { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple' }
            : { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple', shift: 1.15 },
          editableFields: raw ? ['steps', 'cfg', 'sampler', 'scheduler'] : ['steps', 'cfg', 'sampler', 'scheduler', 'shift'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: commonConstraints
        },
        reference: {
          modeKey: 'reference',
          label: '레퍼런스 (R2I)',
          provenance,
          provenanceTier,
          basis: raw
            ? `${kindLabel} R2I 기준 (52스텝 · CFG 3.5 · referenceStrength 0.85)`
            : `${kindLabel} Comfy-Org Style Reference 템플릿 기준 (8스텝 · CFG 1 · Euler · Simple · mu 1.15 · referenceStrength 0.85)`,
          ...(turboLegacy ? { legacyOperational: { ...turboLegacy, defaults: { ...turboLegacy.defaults, referenceStrength: 0.85 } } } : {}),
          defaults: raw
            ? { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple', referenceStrength: 0.85 }
            : { steps: defSteps, cfg: defCfg, sampler: 'euler', scheduler: 'simple', shift: 1.15, referenceStrength: 0.85 },
          editableFields: raw ? ['steps', 'cfg', 'sampler', 'scheduler', 'referenceStrength'] : ['steps', 'cfg', 'sampler', 'scheduler', 'shift', 'referenceStrength'],
          fixedFields: {},
          unsupportedFields: ['denoise', 'snapRefStrength'],
          constraints: { ...commonConstraints, referenceStrength: { min: 0, max: 1.2, step: 0.05 } }
        },
        edit: {
          modeKey: 'edit',
          label: '이미지 편집 (Edit V2)',
          provenance,
          provenanceTier: raw ? 'official' : 'operational',
          basis: raw
            ? `${kindLabel} 편집 모드 (Euler · Simple 고정 · Raw 20~80스텝)`
            : `${kindLabel} 편집 모드 (8스텝 · Euler · Simple · CFG 1 고정 · Edit V2)`,
          ...(!raw ? { legacyOperational: { defaults: { steps: 10, cfg: 1, editFidelity: 1, editGrounding: 1024 }, note: '기존 편집 10스텝 운영값' } } : {}),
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
          provenance: raw ? 'experimental' : 'operational',
          provenanceTier: raw ? 'experimental' : 'operational',
          basis: raw
            ? `${kindLabel} LanPaint (Euler · Normal 고정 · Raw 20~80스텝)`
            : `${kindLabel} LanPaint (8스텝 · Euler · Normal · CFG 1 고정)`,
          ...(!raw ? { legacyOperational: { defaults: { steps: 10, cfg: 1 }, note: '기존 인페인트 10스텝 운영값' } } : {}),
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
        textShift: 3,
        textBasis: 'Anima Base v1.0 공식 기준 (30~50스텝 · 기본 40스텝 · CFG 4.5 · ER-SDE · Simple · Shift 3)',
        snapSteps: 28,
        snapCfg: 4.5,
        snapProvenance: 'official',
        snapProvenanceTier: 'official',
        snapBasis: 'ArcAnima/SnapRef v2s/v2a 공식 워크플로 기준 (커밋 0bf68558 / 50403066 · 28스텝 · CFG 4.5 · Euler · Simple · Shift 3 · strength 0 [-3~3 로그] · fidelity 1)',
        mixProvenance: 'official',
        mixProvenanceTier: 'official_workflow',
        mixBasis: 'ArcAnima/SnapRef v2s PRE1 공식 Mix 워크플로 기준 (커밋 50403066 · 28스텝 · CFG 4.5 · Euler · Simple · Shift 3 · 이미지별 선형 Strength 1 [0~2] · Fidelity 1 · 스타일 10/28 블록부터 적용 · 노드 기능 자체는 실험 프리뷰)',
        snapLegacy: { defaults: { steps: 40, cfg: 4.5, sampler: 'euler', scheduler: 'simple', shift: 3, snapRefStrength: 0, snapRefFidelity: 1 }, note: '40스텝 고스텝 변형 (공식 SnapRef 28스텝 대비 개선 근거 미확정 · 샘플링 수치만 별도 보존)' },
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/circlestone-labs/Anima',
          teVae: { textEncoders: ['qwen_3_06b_base.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 4.5 · score_1~score_3 포함 권장)' },
          promptPolicySummary: '소문자 쉼표 단부루 태그+문장 혼합 · 자동 prefix "masterpiece, best quality, score_7" + 수위 태그'
        }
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
        textShift: 3,
        textBasis: 'Anima Aesthetic v1.1 공식 기준 (30스텝 · CFG 4 · ER-SDE · Simple · Shift 3 · score_* 태그 미사용)',
        snapSteps: 30,
        snapCfg: 4,
        snapProvenance: 'experimental',
        snapProvenanceTier: 'experimental',
        snapBasis: 'SnapRef v2s/v2a 실험 조합 (어댑터는 Base 학습 · Aesthetic 30스텝 · CFG 4 · Euler · Simple · Shift 3 · strength 0)',
        mixProvenance: 'experimental',
        mixProvenanceTier: 'experimental',
        mixBasis: 'GS108 Aesthetic 운영 설정 기반 SnapRef Mix 실험 조합 (30스텝 · CFG 4 · Euler · Simple · Shift 3 · 선형 Strength 1 · Fidelity 1)',
        snapLegacy: { defaults: { steps: 28, cfg: 4, sampler: 'euler', scheduler: 'simple', shift: 3, snapRefStrength: 0, snapRefFidelity: 1 }, note: '기존 GS108 운영값 (28스텝)' },
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/circlestone-labs/Anima',
          teVae: { textEncoders: ['qwen_3_06b_base.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 4 · Aesthetic은 score_* 태그 제외)' },
          promptPolicySummary: '자동 prefix "masterpiece, best quality" (score_* 자동 삽입 금지)'
        }
      }
    ),
    'anima:turbo': animaModelEntry(
      'anima:turbo',
      'Anima Turbo v1.2',
      ['anima-turbo-v1.2.safetensors', 'anima-turbo-v1.1.safetensors'],
      {
        textSteps: 8,
        textCfg: 1,
        textSampler: 'euler',
        textShift: 3,
        textBasis: 'Anima Turbo v1.2 공식 기준 (8~12스텝 · 권장 8스텝 · CFG 1 · Euler · Simple · Shift 3 · 자동 품질태그 OFF; A/B 실측 검증)',
        textLegacy: {
          defaults: { steps: 10, cfg: 1, sampler: 'euler', scheduler: 'simple', shift: 3 },
          note: '기존 GS108 샘플링 운영값 (10스텝 · 샘플링 파라미터만 복원, 현재 자동 품질태그 OFF 프롬프트 정책은 유지)'
        },
        snapSteps: 8,
        snapCfg: 1,
        snapProvenance: 'experimental',
        snapProvenanceTier: 'experimental',
        snapBasis: 'Turbo v1.2 + SnapRef 실험 권장 (8스텝 · CFG 1 · Euler · Simple · Shift 3 · strength 0; A/B 의상·디테일 보존 개선)',
        mixProvenance: 'experimental',
        mixProvenanceTier: 'experimental',
        mixBasis: 'Turbo v1.2 + SnapRef Mix 실험 조합 (8스텝 · CFG 1 · Euler · Simple · Shift 3 · 선형 Strength 1 · Fidelity 1 · 자동 품질태그 OFF)',
        snapLegacy: {
          defaults: { steps: 10, cfg: 1, sampler: 'euler', scheduler: 'simple', shift: 3, snapRefStrength: 0, snapRefFidelity: 1 },
          note: '기존 GS108 샘플링 운영값 (10스텝 · 샘플링 파라미터만 복원)'
        },
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/circlestone-labs/Anima',
          teVae: { textEncoders: ['qwen_3_06b_base.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: false, mode: 'ignored_cfg1', summary: 'CFG=1에서는 KSampler가 네거티브 분기를 건너뜀 (수동 CFG 상향 시 작동 · 기본값 유지)' },
          promptPolicySummary: 'Turbo v1.2 품질 증류 반영: 자동 "masterpiece, best quality, score_7" 생략 (수동 입력만 유지)'
        }
      }
    ),
    'anima:turbo_b': animaModelEntry(
      'anima:turbo_b',
      'Anima Turbo v1.2b',
      ['anima-turbo-v1.2b.safetensors'],
      {
        textSteps: 8,
        textCfg: 1,
        textSampler: 'euler',
        textShift: 3,
        textBasis: 'Anima Turbo v1.2b 공식 기준 (v1.2 동일 증류 · RL/미적 강도 완화 · 8~12스텝 · 기본 8스텝 · CFG 1 · Euler [Euler A 선택] · Simple · Shift 3 · 자동 품질태그 OFF)',
        snapSteps: 8,
        snapCfg: 1,
        snapProvenance: 'experimental',
        snapProvenanceTier: 'experimental',
        snapBasis: 'Turbo v1.2b + SnapRef 실험 권장 (8스텝 · CFG 1 · Euler · Simple · Shift 3 · strength 0)',
        mixProvenance: 'experimental',
        mixProvenanceTier: 'experimental',
        mixBasis: 'Turbo v1.2b + SnapRef Mix 실험 조합 (8스텝 · CFG 1 · Euler · Simple · Shift 3 · 선형 Strength 1 · Fidelity 1 · 자동 품질태그 OFF)',
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/circlestone-labs/Anima/blob/main/split_files/diffusion_models/anima-turbo-v1.2b.safetensors',
          teVae: { textEncoders: ['qwen_3_06b_base.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: false, mode: 'ignored_cfg1', summary: 'CFG=1에서는 KSampler가 네거티브 분기를 건너뜀 (수동 CFG 상향 시 작동 · 기본값 유지)' },
          promptPolicySummary: 'Turbo v1.2b 중립 화풍 정책: 자동 "masterpiece, best quality, score_7" 및 무의미한 스타일 과장 태그 자동 삽입 제외 (수동/LoRA 트리거 유지)'
        }
      }
    ),
    'moss:sft_int8': mossModelEntry(
      'moss:sft_int8',
      'MOSS-Image SFT INT8 ConvRot',
      ['moss_image_sft_int8_convrot.safetensors'],
      {
        textProvenance: 'official',
        textProvenanceTier: 'official',
        textBasis: 'OpenMOSS/MOSS-Image 공식 ComfyUI 가이드 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG 레이어 22; Comfy-Org 경량 템플릿은 25스텝 · CFG 2.5 · ER-SDE)',
        snapProvenance: 'experimental',
        snapBasis: 'SFT INT8에서 SnapRef PRE1 사용 시 실험 권장 (28스텝 · CFG 4 · strength 1 [0~2 선형]; 공식 SnapRef는 Base 권장)',
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT',
          teVae: { textEncoders: ['qwen3.5_9b_int8_convrot.safetensors'], vae: 'flux2-vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 3 / SnapRef CFG 4 · SLG 단일 레이어 22 스킵)' },
          promptPolicySummary: '자연스러운 영문 캡션 산문 (배치 명시 시에만 xyxy Layout JSON · SnapRef 모드에서는 SNAPREF_CONCISE 간결 문장)'
        }
      }
    ),
    'moss:base_int8': mossModelEntry(
      'moss:base_int8',
      'MOSS-Image Base INT8 ConvRot',
      ['moss_image_base_int8_convrot.safetensors'],
      {
        textProvenance: 'official',
        textProvenanceTier: 'official',
        textBasis: 'OpenMOSS/MOSS-Image-Base 공식 ComfyUI 가이드 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG; Comfy-Org 템플릿 25스텝 · CFG 2.5)',
        snapProvenance: 'official',
        snapBasis: 'SnapRef-Moss-PRE1 공식 기준 (MOSS Base 권장 · 28스텝 · CFG 4 · Euler · Simple · Shift 5 · strength 1 [0~2 선형] · fidelity 1 · background auto)',
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/0ppxnhximxr/SnapRef-Moss-PRE1',
          teVae: { textEncoders: ['qwen3.5_9b_int8_convrot.safetensors'], vae: 'flux2-vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (일반 CFG 3 / SnapRef CFG 4 · SLG 레이어 22)' },
          promptPolicySummary: '일반: 영문 산문 캡션 · SnapRef: SNAPREF_CONCISE 15~45단어 장면 중심(원본 외형/실사 미사여구 금지)'
        }
      }
    ),
    'moss:base_bf16': mossModelEntry(
      'moss:base_bf16',
      'MOSS-Image Base BF16',
      ['moss_image_base_bf16.safetensors'],
      {
        textProvenance: 'official',
        textProvenanceTier: 'official',
        textBasis: 'MOSS-Image Base BF16 공식 기준 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG)',
        snapProvenance: 'official',
        snapBasis: 'SnapRef-Moss-PRE1 공식 Base BF16 기준 (28스텝 · CFG 4 · Euler · Simple · strength 1 [0~2 선형])',
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/OpenMOSS-Team/MOSS-Image-Base',
          teVae: { textEncoders: ['qwen3.5_9b_int8_convrot.safetensors'], vae: 'flux2-vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 3 / SnapRef CFG 4)' },
          promptPolicySummary: '일반: 영문 산문 캡션 · SnapRef: SNAPREF_CONCISE 간결 장면 문장'
        }
      }
    ),
    'moss:sft_bf16': mossModelEntry(
      'moss:sft_bf16',
      'MOSS-Image SFT BF16',
      ['moss_image_sft_bf16.safetensors'],
      {
        textProvenance: 'official',
        textProvenanceTier: 'official',
        textBasis: 'MOSS-Image SFT BF16 공식 기준 (50스텝 · CFG 3 · Shift 5 · Euler · SGM Uniform · SLG)',
        snapProvenance: 'experimental',
        snapBasis: 'MOSS SFT BF16 SnapRef 실험 권장 (28스텝 · CFG 4 · strength 1)',
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT',
          teVae: { textEncoders: ['qwen3.5_9b_int8_convrot.safetensors'], vae: 'flux2-vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 3 / SnapRef CFG 4)' },
          promptPolicySummary: '영문 산문 캡션 (품질 태그 억제)'
        }
      }
    ),
    'moss:yume_int8': mossModelEntry(
      'moss:yume_int8',
      'MossYume v0.2 INT8 ConvRot',
      [
        'MossYume_v02_int8_convrot.safetensors',
        'MossYume_v01_int8_convrot.safetensors',
        'MossYume_v02.safetensors',
        'MossYume_v01.safetensors'
      ],
      {
        textProvenance: 'official',
        textProvenanceTier: 'official',
        textBasis: 'Civitai 3504438 · duongve/MossYume v0.2 제작자 권장: 30스텝 · CFG 3~5(기본 4.0) · ER-SDE · Simple · 최대 2048×2048. (Shift 5 · SLG 22는 MOSS 아키텍처 기반 비교 후보 · 제작자 명시값 아님)',
        textDefaults: { steps: 30, cfg: 4, sampler: 'er_sde', scheduler: 'simple', shift: 5, slg: true },
        imageProvenance: 'experimental',
        imageBasis: 'MossYume v0.2 실험적 i2i 프리셋 (30스텝 · CFG 4 · ER-SDE · Simple · Denoise 0.55)',
        imageDefaults: { steps: 30, cfg: 4, sampler: 'er_sde', scheduler: 'simple', shift: 5, slg: true, denoise: 0.55 },
        inpaintProvenance: 'experimental',
        inpaintBasis: 'MossYume v0.2 실험적 인페인트 프리셋 (30스텝 · CFG 4 · ER-SDE · Normal)',
        inpaintDefaults: { steps: 30, cfg: 4, sampler: 'er_sde', scheduler: 'normal', shift: 5, slg: true },
        snapProvenance: 'experimental',
        snapBasis: 'MossYume v0.2 SnapRef 실험 프로필 (검증 전 비공식 상태 · 공식 SnapRef는 MOSS Base 권장)',
        meta: {
          checkedDate: '2026-12-06',
          provenanceTier: 'official',
          sourceUrl: 'https://huggingface.co/duongve/MossYume',
          teVae: { textEncoders: ['qwen3.5_9b_int8_convrot.safetensors'], vae: 'flux2-vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 4.0 [범위 3~5] · ER-SDE · Simple · Shift 5/SLG 22 비교 후보)' },
          promptPolicySummary: '태그 + 상세 영문 자연어 혼합 (Danbooru·자연어·v0.2 Layout JSON 지원 · Anima 품질태그 복제 금지)'
        }
      }
    ),
    'real:turbo': realModelEntry(
      'real:turbo',
      'Krea 2 Turbo (INT8 / FP8 파생)',
      [
        'krea2_turbo_int8_convrot.safetensors',
        'krea2anime_v30_fp8.safetensors',
        'krea2_anime_tuned_turbo_fp8_scaled.safetensors',
        'krea2_coloss_turbo_nsfw_int8_convrot.safetensors',
        'pornmasterkrea2_turbov2fp8.safetensors'
      ],
      {
        raw: false,
        meta: {
          provenanceTier: 'official_template',
          sourceUrl: 'https://github.com/krea-ai/krea-2',
          teVae: { textEncoders: ['qwen3vl_4b_fp8_scaled.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: false, mode: 'ignored_cfg1', summary: 'ComfyUI CFG=1(가이던스 비활성 = CLI --cfg 0.0)으로 네거티브 무시 -> 긍정 문장에 원치 않는 요소 회피 서술' },
          promptPolicySummary: '자연어 한 단락 산문 (태그 나열 금지 · 표시 문구 큰따옴표 · 매체 보존 · 무관 소품 창작 금지)',
          derivativeFiles: [
            'krea2anime_v30_fp8.safetensors',
            'krea2_anime_tuned_turbo_fp8_scaled.safetensors',
            'krea2_coloss_turbo_nsfw_int8_convrot.safetensors',
            'pornmasterkrea2_turbov2fp8.safetensors'
          ]
        }
      }
    ),
    'real:raw': realModelEntry(
      'real:raw',
      'Krea 2 Raw',
      ['krea2_raw_int8_convrot.safetensors'],
      {
        raw: true,
        meta: {
          provenanceTier: 'official',
          sourceUrl: 'https://github.com/krea-ai/krea-2',
          teVae: { textEncoders: ['qwen3vl_4b_fp8_scaled.safetensors'], vae: 'qwen_image_vae.safetensors' },
          negativeSupport: { supported: true, mode: 'active', summary: '네거티브 활성 (CFG 3.5 · 20~80스텝 비증류 모델)' },
          promptPolicySummary: '자연어 한 단락 산문 + 네거티브 프롬프트 지원 (Raw 체크포인트 필요)'
        }
      }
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
      meta: {
        provenanceTier: 'official_template',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_qwen_image_2_1_t2i.json',
        teVae: { textEncoders: ['qwen3vl_8b_int8_convrot.safetensors'], vae: 'qwen_image_2.1_vae_bf16.safetensors' },
        negativeSupport: { supported: false, mode: 'ignored_cfg1', summary: 'ConditioningZeroOut · CFG=1 고정으로 네거티브 미사용 -> 긍정 서술로 배제 조건 표현' },
        promptPolicySummary: '관찰자 시점 영문 장문(배경->부위/위치 ~1/3->별도 조명 문장->문자 큰따옴표 · RGBA 투명 지원) / 편집은 불변·변경만 지시',
        installedLoras: ['fusal-qwen-image-2.1-turbo-e6-preview-r128.safetensors', 'fusal-qwen-image-2.1-v2-exact-r80.safetensors', 'qwen-image-2.1-uncensored-lora.safetensors']
      },
      modes: {
        text: {
          modeKey: 'text',
          label: '이미지 생성',
          provenance: 'official',
          provenanceTier: 'official_template',
          basis: 'Comfy-Org 공식 템플릿 기준 (25스텝 · Simple · CFG=1 · Euler · denoise=1 · A/B 실측 완료). 제작자 Python 공식은 40스텝 정밀 모드',
          legacyOperational: { defaults: { steps: 40, scheduler: 'simple' }, note: '기존 GS108 운영값 및 Qwen Python num_inference_steps=40 (정밀 모드)' },
          defaults: { steps: 25, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: ['denoise'],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        image: {
          modeKey: 'image',
          label: '이미지 편집',
          provenance: 'official',
          provenanceTier: 'official_template',
          basis: 'Comfy-Org 공식 Qwen 2.1 편집 템플릿 (25스텝 · Simple · CFG=1 · Euler · denoise=1; 정밀 40스텝 선택 가능)',
          legacyOperational: { defaults: { steps: 40, scheduler: 'simple' }, note: '기존 GS108 운영값 (40스텝)' },
          defaults: { steps: 25, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        composite: {
          modeKey: 'composite',
          label: '이미지 합성',
          provenance: 'official',
          provenanceTier: 'official_template',
          basis: 'Comfy-Org 공식 Qwen 2.1 다중 참조 합성 템플릿 (25스텝 · Simple · CFG=1 · Euler · denoise=1; 정밀 40스텝 선택 가능)',
          legacyOperational: { defaults: { steps: 40, scheduler: 'simple' }, note: '기존 GS108 운영값 (40스텝)' },
          defaults: { steps: 25, scheduler: 'simple' },
          editableFields: ['steps', 'scheduler'],
          fixedFields: { cfg: 1, sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        }
      }
    },
    'qwen:noctq': {
      modelKey: 'qwen:noctq',
      tab: 'qwen',
      label: 'Noct-Q V3/V4 Uncensored (Qwen 2.1 파생)',
      checkpoints: [
        'noctq_v4_int8_convrot.safetensors',
        'noctq_v3_base_int8_convrot.safetensors'
      ],
      meta: {
        provenanceTier: 'derivative',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/Noctaluna/Noct-Q-Uncensored-Qwen-Image-2.1',
        teVae: { textEncoders: ['qwen3vl_8b_int8_convrot.safetensors'], vae: 'qwen_image_2.1_vae_bf16.safetensors' },
        negativeSupport: { supported: true, mode: 'active', summary: '제작자 권장 CFG 3에서 네거티브 프롬프트 활성 (CFG 1은 2배 빠르나 네거티브 무시)' },
        promptPolicySummary: 'Qwen 2.1 영문 산문 캡션 (성인/언센서드 LoRA 불필요 · 전체 파라미터 적용 시 CFG 3 사용)'
      },
      modes: {
        text: {
          modeKey: 'text',
          label: '이미지 생성',
          provenance: 'official',
          provenanceTier: 'derivative',
          basis: 'Noctaluna 공식 권장 (25스텝 · CFG 3 · Euler · Simple · denoise 1; CFG 1 고속 대비 디테일·텍스트 A/B 우수)',
          legacyOperational: { defaults: { steps: 40, cfg: 1, scheduler: 'simple' }, note: '기존 Qwen 범용 운영값 (40스텝 · CFG 1)' },
          defaults: { steps: 25, cfg: 3, scheduler: 'simple' },
          editableFields: ['steps', 'cfg', 'scheduler'],
          fixedFields: { sampler: 'euler', denoise: 1 },
          unsupportedFields: ['denoise'],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, cfg: { min: 1, max: 5, step: 0.5 }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        image: {
          modeKey: 'image',
          label: '이미지 편집',
          provenance: 'official',
          provenanceTier: 'derivative',
          basis: 'Noctaluna 공식 Qwen 2.1 편집 권장 (25스텝 · CFG 3 · Euler · Simple)',
          legacyOperational: { defaults: { steps: 40, cfg: 1, scheduler: 'simple' }, note: '기존 Qwen 범용 운영값 (40스텝 · CFG 1)' },
          defaults: { steps: 25, cfg: 3, scheduler: 'simple' },
          editableFields: ['steps', 'cfg', 'scheduler'],
          fixedFields: { sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, cfg: { min: 1, max: 5, step: 0.5 }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        },
        composite: {
          modeKey: 'composite',
          label: '이미지 합성',
          provenance: 'official',
          provenanceTier: 'derivative',
          basis: 'Noctaluna 공식 Qwen 2.1 합성 권장 (25스텝 · CFG 3 · Euler · Simple)',
          legacyOperational: { defaults: { steps: 40, cfg: 1, scheduler: 'simple' }, note: '기존 Qwen 범용 운영값 (40스텝 · CFG 1)' },
          defaults: { steps: 25, cfg: 3, scheduler: 'simple' },
          editableFields: ['steps', 'cfg', 'scheduler'],
          fixedFields: { sampler: 'euler', denoise: 1 },
          unsupportedFields: [],
          constraints: { steps: { min: 1, max: 80, step: 1, integer: true }, cfg: { min: 1, max: 5, step: 0.5 }, scheduler: { options: QWEN_SCHEDULER_OPTIONS } }
        }
      }
    },
    'ming:design_02': {
      modelKey: 'ming:design_02',
      tab: 'ming',
      label: 'Ming-Image 0.2 Design (INT8/BF16)',
      checkpoints: [
        'ming_image_0.2_design_int8_convrot.safetensors',
        'ming_image_0.2_design_bf16.safetensors',
        'ming_image_0.1_design_int8_convrot.safetensors',
        'ming_image_0.1_design_bf16.safetensors'
      ],
      meta: {
        provenanceTier: 'official_template',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/Comfy-Org/Ming-Image',
        teVae: { textEncoders: ['ming_image_0.2_ling_mini_2.0_int8_convrot.safetensors'], vae: 'ming_image_vae_bf16.safetensors (4채널 RGBA)' },
        negativeSupport: { supported: false, mode: 'basic_guider', summary: 'BasicGuider(T2I/Edit) 적용 시 CFG=1 단일 분기이므로 Negative Prompt가 무시됩니다. 원치 않는 요소는 긍정 조건에 작성하세요.' },
        promptPolicySummary: '자연어 디자인 설명 또는 공식 Figma 구조화 JSON (canvas_settings · layers · coordinates · color_specs); 투명 배경 시 공식 RGBA 접두어 1종 사용'
      },
      modes: {
        text: {
          modeKey: 'text',
          label: '디자인 생성 (T2I)',
          provenance: 'official',
          provenanceTier: 'official_template',
          basis: 'Comfy-Org 공식 T2I 템플릿 (Euler · Simple · 12스텝 · BasicGuider CFG=1 · ModelSamplingFlux Base Shift 0.5 / Max Shift 1.15 · 1MP 1024×1024 기본 / 2048×2048 고해상도 옵션)',
          legacyOperational: { defaults: { steps: 12, sampler: 'euler', scheduler: 'simple', baseShift: 0.5, maxShift: 1.15 }, note: '공식 스크립트 2048×2048 기준(동일 12스텝 · 1MP 기본값은 1024×1024)' },
          defaults: { steps: 12, sampler: 'euler', scheduler: 'simple', baseShift: 0.5, maxShift: 1.15 },
          editableFields: ['steps', 'sampler', 'scheduler', 'baseShift', 'maxShift'],
          fixedFields: { cfg: 1, guider: 'BasicGuider', denoise: 1 },
          unsupportedFields: ['cfg', 'denoise', 'slg'],
          constraints: {
            steps: { min: 1, max: 50, step: 1, integer: true },
            sampler: { options: MING_SAMPLER_OPTIONS },
            scheduler: { options: MING_SCHEDULER_OPTIONS },
            baseShift: { min: 0, max: 5, step: 0.05 },
            maxShift: { min: 0.1, max: 10, step: 0.05 }
          }
        },
        image: {
          modeKey: 'image',
          label: '이미지 편집 (Edit)',
          provenance: 'official',
          provenanceTier: 'official_template',
          basis: 'Comfy-Org 공식 Edit 템플릿 (SamplerLCM s_noise 1.02 · Simple · 12스텝 · BasicGuider CFG=1 · ModelSamplingFlux Base 0.5 / Max 1.15)',
          legacyOperational: { defaults: { steps: 12, sampler: 'lcm', scheduler: 'simple', baseShift: 0.5, maxShift: 1.15 }, note: '공식 Edit 기본값 (SamplerLCM · 12스텝)' },
          defaults: { steps: 12, sampler: 'lcm', scheduler: 'simple', baseShift: 0.5, maxShift: 1.15 },
          editableFields: ['steps', 'sampler', 'scheduler', 'baseShift', 'maxShift'],
          fixedFields: { cfg: 1, guider: 'BasicGuider', denoise: 1 },
          unsupportedFields: ['cfg', 'denoise', 'slg'],
          constraints: {
            steps: { min: 1, max: 50, step: 1, integer: true },
            sampler: { options: MING_SAMPLER_OPTIONS },
            scheduler: { options: MING_SCHEDULER_OPTIONS },
            baseShift: { min: 0, max: 5, step: 0.05 },
            maxShift: { min: 0.1, max: 10, step: 0.05 }
          }
        }
      }
    },
    'ming:design_layer_02': {
      modelKey: 'ming:design_layer_02',
      tab: 'ming',
      label: 'Ming-Image 0.2 Design Layer (INT8 실험)',
      checkpoints: [
        'ming_image_0.2_design_layer_int8_convrot.safetensors',
        'ming_image_0.2_design_layer_bf16.safetensors',
        'ming_image_0.1_design_layer_int8_convrot.safetensors',
        'ming_image_0.1_design_layer_bf16.safetensors'
      ],
      meta: {
        provenanceTier: 'experimental',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/inclusionAI/Ming-Image-0.2-Design-Layer',
        teVae: { textEncoders: ['ming_image_0.2_ling_mini_2.0_layer_int8_convrot.safetensors'], vae: 'ming_image_vae_bf16.safetensors (4채널 RGBA)' },
        negativeSupport: { supported: true, mode: 'cfg_guider', summary: 'Design Layer는 CFGGuider (공식 기본 CFG 2.0)로 동작하며 빈 네거티브 분기를 사용합니다. RTX 5090 INT8 + LatentCutToBatch 실험 검증됨.' },
        promptPolicySummary: '레이어별 명시 명세("Decompose this image into N layers... Layer 1: ... Layer N: The remaining background.") 또는 0–999 xyxy bbox 템플릿'
      },
      modes: {
        layer: {
          modeKey: 'layer',
          label: '레이어 분해 (Design Layer)',
          provenance: 'experimental',
          provenanceTier: 'experimental',
          basis: 'inclusionAI 공식 CFG 2.0 / 12스텝 / 긴 변 512·768·1024 원본 비율 보존(16px 정렬) + ComfyUI 0.46.3 LatentCutToBatch(dim=t) 프레임 분리 디코딩 (RTX 5090 INT8 실험 검증)',
          defaults: { steps: 12, cfg: 2, sampler: 'euler', scheduler: 'simple', baseShift: 0.5, maxShift: 1.15, layers: 5 },
          editableFields: ['steps', 'cfg', 'sampler', 'scheduler', 'baseShift', 'maxShift', 'layers'],
          fixedFields: { guider: 'CFGGuider', denoise: 1 },
          unsupportedFields: ['denoise', 'slg'],
          constraints: {
            steps: { min: 1, max: 50, step: 1, integer: true },
            cfg: { min: 1, max: 5, step: 0.5 },
            sampler: { options: MING_SAMPLER_OPTIONS },
            scheduler: { options: MING_SCHEDULER_OPTIONS },
            baseShift: { min: 0, max: 5, step: 0.05 },
            maxShift: { min: 0.1, max: 10, step: 0.05 },
            layers: { min: 1, max: 12, step: 1, integer: true }
          }
        }
      }
    },
    'video:h3': {
      modelKey: 'video:h3',
      tab: 'video',
      label: 'MiniMax H3 (기본)',
      checkpoints: ['h3', 'minimax_h3_fl2va_pruned_int8_convrot.safetensors', 'minimax_h3_ref2va_pruned_int8_convrot.safetensors'],
      meta: {
        provenanceTier: 'official',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/Comfy-Org/MiniMax-H3',
        teVae: { textEncoders: ['qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors'], vae: 'minimax_h3_video_vae_fp16.safetensors + minimax_h3_audio_vae_fp32.safetensors' },
        negativeSupport: { supported: false, mode: 'unused_guider', summary: 'BasicGuider 단일 분기로 네거티브 프롬프트 미사용 -> 원치 않는 요소를 긍정 제약으로 서술' },
        promptPolicySummary: '시간대 [Shot 1 | 00:00.000-...] 구조 + <Picture 1>/<Video 1>/<Audio 1> 참조 구분 + 오디오 분리',
        installedLoras: ['minimax_h3_pdmd_4nfe_lora_bf16.safetensors (FL2VA 4스텝)', 'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors (Ref2VA 4스텝)', 'H3_Motion_BoosterV2.safetensors', 'minimax_h3_turbo_v4_step600_ema.safetensors'],
        videoSpecs: { fps: 24, lengthFormula: '5 + 17k 프레임', resolutions: ['768x768', '1024x576', '1280x768', '1344x768'] }
      },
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
      meta: {
        provenanceTier: 'derivative',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/TenStrip/10Eros-Max',
        teVae: { textEncoders: ['qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors'], vae: 'minimax_h3_video_vae_fp16.safetensors + minimax_h3_audio_vae_fp32.safetensors' },
        negativeSupport: { supported: false, mode: 'unused_guider', summary: 'BasicGuider 단일 분기 · 참조 모드에서 캐시/스펙트럼 비권장' },
        promptPolicySummary: 'Beta5 하이브리드 Turbo 내장(외부 Turbo LoRA 없음 · 6~8스텝 res_multistep/simple · 동작/해부학 직접 서술)',
        videoSpecs: { fps: 24, lengthFormula: '5 + 17k 프레임', resolutions: ['768x768', '1024x576', '1280x768'] }
      },
      modes: {
        text_turbo: videoModeEntry('text_turbo', '텍스트 → 영상 · Beta5 Turbo', { provenance: 'official', basis: '10Eros Beta5 TURBO 기준 (텍스트 · 8스텝 [6~8 권장] · res_multistep · Simple 고정 · R2V/V2V/ControlNet 미지원)', steps: 8, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple', turboLora: 'none' } }),
        image_turbo: videoModeEntry('image_turbo', '이미지 → 영상 · Beta5 Turbo', { provenance: 'official', basis: '10Eros Beta5 TURBO 기준 (시작 이미지 · 8스텝 [6~8 권장] · res_multistep · Simple 고정)', steps: 8, fixedFields: { quality: 'turbo', sampler: 'res_multistep', scheduler: 'simple', turboLora: 'none' } })
      }
    },
    'video:h3-singularity': {
      modelKey: 'video:h3-singularity',
      tab: 'video',
      label: 'H3 Singularity Ref2VA (INT8)',
      checkpoints: ['h3-singularity', 'minimax-h3_singularity_ref2va_pruned_v1.3_int8.safetensors'],
      meta: {
        provenanceTier: 'derivative',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/WarmBloodAban/Minimax-h3_Singularity',
        teVae: { textEncoders: ['qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors'], vae: 'minimax_h3_video_vae_fp16.safetensors + minimax_h3_audio_vae_fp32.safetensors' },
        negativeSupport: { supported: false, mode: 'unused_guider', summary: 'BasicGuider 단일 분기 · 반복/상충 지시 회피' },
        promptPolicySummary: '5,000자 이내 명확한 피사체·행동·환경·카메라·스타일 키워드(photorealistic, East Asian realism, 3D CG, cinematic CG)',
        videoSpecs: { fps: 24, lengthFormula: '5 + 17k 프레임', resolutions: ['768x768', '1024x576', '1280x768'] }
      },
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
      meta: {
        provenanceTier: 'derivative',
        checkedDate: CHECKED_DATE,
        sourceUrl: 'https://huggingface.co/OliviaRossi/Minimax-H3-Sulphur3-10Erosmax-SingularityV2-TriPrism-TurboFusion',
        teVae: { textEncoders: ['qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors'], vae: 'minimax_h3_video_vae_fp16.safetensors + minimax_h3_audio_vae_fp32.safetensors' },
        negativeSupport: { supported: false, mode: 'unused_guider', summary: 'BasicGuider 단일 분기 · MiniMaxH3SigmaShift(12, 3) 고정' },
        promptPolicySummary: '실사/영화적 장면·시간 흐름·카메라·조명 영문 묘사 (8스텝 Euler/Simple 내장 TurboFusion)',
        videoSpecs: { fps: 24, lengthFormula: '5 + 17k 프레임', resolutions: ['768x768', '1024x576', '1280x768'] }
      },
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
    ming: 'ming:design_02',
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
      if (file.includes('turbo_b') || file === 'anima-turbo-v1.2b.safetensors' || file.includes('1.2b')) return { modelKey: 'anima:turbo_b', baseModelKey: 'anima:turbo_b', isUnknownCustom: false, checkpointFile: file };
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
      if (file.includes('mossyume') || file.includes('yume')) return { modelKey: 'moss:yume_int8', baseModelKey: 'moss:yume_int8', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('base') && file.includes('bf16')) return { modelKey: 'moss:base_bf16', baseModelKey: 'moss:base_bf16', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('base') && file.includes('moss')) return { modelKey: 'moss:base_int8', baseModelKey: 'moss:base_int8', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('sft') && file.includes('bf16')) return { modelKey: 'moss:sft_bf16', baseModelKey: 'moss:sft_bf16', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('sft') && file.includes('moss')) return { modelKey: 'moss:sft_int8', baseModelKey: 'moss:sft_int8', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'real') {
      if (/(?:^|[_\-.])raw(?:$|[_\-.])/i.test(file)) return { modelKey: 'real:raw', baseModelKey: 'real:raw', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('turbo') || file.startsWith('krea2')) return { modelKey: 'real:turbo', baseModelKey: 'real:turbo', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'qwen' && file.includes('noctq')) {
      return { modelKey: 'qwen:noctq', baseModelKey: 'qwen:noctq', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'qwen' && file.includes('qwen')) {
      return { modelKey: 'qwen:default', baseModelKey: 'qwen:default', isUnknownCustom: false, checkpointFile: file };
    }
    if (cleanTab === 'ming') {
      if (file.includes('layer')) return { modelKey: 'ming:design_layer_02', baseModelKey: 'ming:design_layer_02', isUnknownCustom: false, checkpointFile: file };
      if (file.includes('ming')) return { modelKey: 'ming:design_02', baseModelKey: 'ming:design_02', isUnknownCustom: false, checkpointFile: file };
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
      if (rawMode === 'random' && modes.random) return 'random';
      if (context.useSnapRef) {
        const snap = String(context.snapRefMode || 'cs').toLowerCase();
        const key = snap === 'mix' ? 'snapref_mix' : snap === 'char' ? 'snapref_char' : snap === 'style' ? 'snapref_style' : 'snapref_cs';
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
    if (model.tab === 'ming') {
      if (modes[rawMode]) return rawMode;
      return modes.layer ? 'layer' : 'text';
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
    for (const tab of ['real', 'anima', 'qwen', 'moss', 'ming']) {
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
      const passedCp = context.checkpointFile ? baseName(context.checkpointFile) : '';
      if (Object.prototype.hasOwnProperty.call(MODEL_CATALOG, keyStr)) {
        modelRes = { modelKey: keyStr, baseModelKey: keyStr, isUnknownCustom: false, checkpointFile: passedCp };
      } else {
        const customMatch = keyStr.match(/^(anima|moss|real|qwen|ming|video):custom:(.+)$/);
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
    const isRealDerivative = catalogModel.tab === 'real'
      && Array.isArray(catalogModel.meta?.derivativeFiles)
      && catalogModel.meta.derivativeFiles.includes(modelRes.checkpointFile);
    const provenanceTier = modelRes.isUnknownCustom
      ? 'experimental'
      : isRealDerivative
        ? 'derivative'
        : (modeSpec.provenanceTier || (provenance === 'official' ? catalogModel.meta?.provenanceTier : provenance) || provenance);
    const basis = modelRes.isUnknownCustom
      ? `미인식 커스텀 체크포인트 (${modelRes.checkpointFile}) — ${catalogModel.label} 기본값을 기준으로 동작합니다. 제작자 권장 수치를 확인해 수정하세요.`
      : isRealDerivative
        ? `${modeSpec.basis} (설치된 파생 체크포인트: ${modelRes.checkpointFile})`
        : modeSpec.basis;
    const catalogMeta = catalogModel.meta || {};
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
      provenanceTier,
      provenanceTierLabel: PROVENANCE_TIER_LABELS[provenanceTier] || PROVENANCE_LABELS[provenance] || provenance,
      provenanceLabel: PROVENANCE_LABELS[provenance] || provenance,
      checkedDate: catalogMeta.checkedDate || CHECKED_DATE,
      sourceUrl: catalogMeta.sourceUrl || '',
      teVae: catalogMeta.teVae ? cloneValue(catalogMeta.teVae) : null,
      negativeSupport: catalogMeta.negativeSupport ? cloneValue(catalogMeta.negativeSupport) : null,
      promptPolicySummary: catalogMeta.promptPolicySummary || '',
      installedLoras: Array.isArray(catalogMeta.installedLoras) ? catalogMeta.installedLoras.slice() : [],
      videoSpecs: catalogMeta.videoSpecs ? cloneValue(catalogMeta.videoSpecs) : null,
      legacyOperational: modeSpec.legacyOperational ? cloneValue(modeSpec.legacyOperational) : null,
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

  function restoreLegacyPreset(userStore, targetOrContext) {
    const target = targetOrContext?.editableFields ? targetOrContext : resolveTarget(targetOrContext);
    if (!target || !target.legacyOperational?.defaults) {
      return { ok: false, errors: ['이 모델/모드에는 비교·복원할 이전 운영값이 없습니다.'], store: cloneValue(userStore || {}) };
    }
    return saveUserOverride(userStore, target, target.legacyOperational.defaults);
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
        if (field === 'denoise' && next.kind === 'anima' && next.mode === 'image' && options.explicitDenoiseApply !== true) continue;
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
    if (modePolicy === 'full') {
      if (recommended.tab === 'anima' && recommended.modeKey === 'image') {
        return recommended.editableFields.filter(f => f !== 'denoise');
      }
      return recommended.editableFields.slice();
    }
    return recommended.editableFields.filter(f => f === 'steps' || f === 'cfg');
  }

  return {
    APPLY_MODES,
    CHECKED_DATE,
    PROVENANCE_LABELS,
    PROVENANCE_TIER_LABELS,
    FIELD_SPECS,
    MOSS_SAMPLER_OPTIONS,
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
    restoreLegacyPreset,
    resetModelOverrides,
    resetAllOverrides,
    applyToOptions,
    appliedFieldNames
  };
});
