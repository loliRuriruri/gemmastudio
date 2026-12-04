'use strict';

const UPSCALER = 'RealESRGAN_x4plus_anime_6B.pth';
const SAM_MODELS = ['sam3.1_multiplex_fp16.safetensors', 'sam3_fp16.safetensors'];
const AESTHETIC_REFINER_MODEL = 'anima-aesthetic-v1.1.safetensors';

const SCOPE_PROFILES = {
  fast_freq: {
    id: 'fast_freq',
    label: '고속 주파수 정밀 보정 (Candidate B · 권장)',
    steps: 2,
    denoise: 0.06,
    tileSize: 768,
    overlap: 192,
    tileBatchSize: 2,
    qualityMode: true,
    pathKind: 'learned_freq_bypass'
  },
  fast_freq_soft: {
    id: 'fast_freq_soft',
    label: '고속 주파수 부드러운 보정 (Quality OFF)',
    steps: 2,
    denoise: 0.06,
    tileSize: 768,
    overlap: 192,
    tileBatchSize: 1,
    qualityMode: false,
    pathKind: 'learned_freq_bypass'
  },
  fine_diffusion: {
    id: 'fine_diffusion',
    label: '정밀 확산 타일 보정 (Candidate C · 실험)',
    steps: 4,
    denoise: 0.12,
    tileSize: 768,
    overlap: 192,
    tileBatchSize: 1,
    qualityMode: true,
    pathKind: 'tiled_diffusion'
  }
};

function combo(info, node, name) {
  const spec = info?.[node]?.input?.required?.[name];
  return Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options || [];
}

function capabilities(info = {}) {
  const have = (...classes) => classes.every(name => info?.[name]?.input?.required);
  const detector = SAM_MODELS.find(name => combo(info, 'CheckpointLoaderSimple', 'ckpt_name').includes(name)) || '';
  const unets = combo(info, 'UNETLoader', 'unet_name');
  const aestheticRefiner = unets.includes(AESTHETIC_REFINER_MODEL) ? AESTHETIC_REFINER_MODEL : '';
  const detection = Boolean(detector && have('CheckpointLoaderSimple', 'CLIPTextEncode', 'SAM3_Detect', 'MaskToSEGS'));
  const upscaler = combo(info, 'UpscaleModelLoader', 'model_name').includes(UPSCALER) ? UPSCALER : '';
  const scopeUpscaler = combo(info, 'LAKISScopeUpscaleModelLoader', 'model_name').includes(UPSCALER) ? UPSCALER : '';
  return {
    detector,
    upscaler,
    aestheticRefiner,
    generalFace: Boolean(detection && have('DetailerForEach')),
    generalEyes: Boolean(detection && have('DetailerForEach')),
    dedicatedFace: Boolean(detection && have('LAKIS_DETAIL')),
    generalUpscale: Boolean(upscaler && have('UltimateSDUpscale')),
    dedicatedUpscale: Boolean((scopeUpscaler || upscaler) && have('LAKISScopeUpscaleModelLoader', 'LAKIS_SCOPE')),
    hires: have('ImageScale', 'VAEEncode', 'KSampler', 'VAEDecode'),
    spectrum: have('DiTSpectrumPatch')
  };
}

function normalize(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Anima 품질 설정을 확인해 주세요.');
  }
  const mode = value.mode === 'detail' ? 'detail' : (value.mode === 'fast' || value.mode === undefined ? 'fast' : '');
  const method = value.method === 'dedicated' ? 'dedicated' : (value.method === 'general' || value.method === undefined ? 'general' : '');
  const scale = value.scale === undefined ? 1.5 : Number(value.scale);
  if (!mode || !method || ![1.5, 2].includes(scale)) {
    throw new Error('Anima 품질 모드 또는 확대 배율을 확인해 주세요.');
  }
  const hiresDenoise = value.hiresDenoise ?? 0.15;
  if (typeof hiresDenoise !== 'number' || !Number.isFinite(hiresDenoise) || hiresDenoise < 0.08 || hiresDenoise > 0.30) {
    throw new Error('HighRez 디노이즈 범위는 0.08–0.30입니다.');
  }
  const facePolicyRaw = value.facePolicy || 'auto';
  if (!['auto', 'frequency_eye', 'aesthetic_refiner', 'self_diffusion'].includes(facePolicyRaw)) {
    throw new Error('얼굴 보정 정책 값이 올바르지 않습니다.');
  }
  const scopeProfileRaw = value.scopeProfile || 'fast_freq';
  if (!Object.prototype.hasOwnProperty.call(SCOPE_PROFILES, scopeProfileRaw)) {
    throw new Error('LAKIS_SCOPE 프로필 값이 올바르지 않습니다.');
  }
  const faceGuideSize = [512, 768].includes(Number(value.faceGuideSize)) ? Number(value.faceGuideSize) : 768;
  const faceMaxSize = [768, 1280].includes(Number(value.faceMaxSize)) ? Number(value.faceMaxSize) : 1280;
  const multiFaceQuality = value.multiFaceQuality === undefined ? true : Boolean(value.multiFaceQuality);

  const output = {
    mode,
    method,
    productionMode: mode === 'fast' ? 'fast' : method,
    scale,
    hiresDenoise,
    facePolicy: facePolicyRaw,
    scopeProfile: scopeProfileRaw,
    faceGuideSize,
    faceMaxSize,
    multiFaceQuality
  };
  for (const key of ['face', 'eyes', 'upscale', 'hires', 'spectrum']) {
    if (value[key] !== undefined && typeof value[key] !== 'boolean') {
      throw new Error('Anima 품질 설정 값이 올바르지 않습니다.');
    }
    output[key] = value[key] === true;
  }
  if (mode === 'fast' && (output.face || output.eyes || output.upscale || output.hires)) {
    throw new Error('얼굴·눈 보정, HighRez 및 AI 확대를 사용하려면 DETAIL을 선택해 주세요.');
  }
  if (mode === 'detail' && !(output.face || output.eyes || output.upscale || output.hires)) {
    throw new Error('DETAIL 작업을 하나 이상 선택해 주세요.');
  }
  if (method === 'dedicated' && output.eyes && !output.face) {
    throw new Error('LAKIS_DETAIL 눈 보정에는 얼굴 보정이 필요합니다.');
  }
  if (output.hires && output.upscale) {
    throw new Error('HighRez와 AI 확대 중 하나를 선택해 주세요.');
  }
  return output;
}

function isTurboOptions(options = {}) {
  const m = String(options.modelName || '').toLowerCase();
  return m.includes('turbo') || Number(options.cfg) <= 1;
}

function resolveFacePlan(pipeline, options = {}, available = {}) {
  const turbo = isTurboOptions(options);
  let effectivePolicy = pipeline.facePolicy || 'auto';
  if (effectivePolicy === 'auto') {
    if (turbo) {
      effectivePolicy = pipeline.method === 'dedicated'
        ? 'frequency_eye'
        : (available?.aestheticRefiner ? 'aesthetic_refiner' : 'self_diffusion');
    } else {
      effectivePolicy = 'self_diffusion';
    }
  }
  if (effectivePolicy === 'frequency_eye' && pipeline.method !== 'dedicated') {
    effectivePolicy = available?.aestheticRefiner ? 'aesthetic_refiner' : 'self_diffusion';
  }
  const sourceModel = String(options.modelName || 'anima-base-v1.0.safetensors');
  if (effectivePolicy === 'frequency_eye') {
    return {
      policy: 'frequency_eye',
      refinerModel: sourceModel,
      refinerSwapped: false,
      steps: 1,
      cfg: Math.max(1, Number(options.cfg) || 1),
      samplerName: String(options.sampler || 'euler'),
      faceDenoise: 0.0001,
      guideSize: pipeline.faceGuideSize || 768,
      maxSize: pipeline.faceMaxSize || 1280,
      eyeStrength: 0.22,
      eyeColorPreservation: 0.85,
      multiFaceQuality: pipeline.multiFaceQuality !== false
    };
  }
  if (effectivePolicy === 'aesthetic_refiner') {
    return {
      policy: 'aesthetic_refiner',
      refinerModel: available?.aestheticRefiner || AESTHETIC_REFINER_MODEL,
      refinerSwapped: true,
      steps: 8,
      cfg: 4.0,
      samplerName: 'er_sde',
      faceDenoise: 0.24,
      eyeDenoise: 0.14,
      guideSize: pipeline.faceGuideSize || 768,
      maxSize: pipeline.faceMaxSize || 1280,
      eyeStrength: 0.22,
      eyeColorPreservation: 0.85,
      multiFaceQuality: pipeline.multiFaceQuality !== false
    };
  }
  return {
    policy: 'self_diffusion',
    refinerModel: sourceModel,
    refinerSwapped: false,
    steps: 8,
    cfg: Number(options.cfg) || 4.0,
    samplerName: String(options.sampler || (turbo ? 'euler' : 'er_sde')),
    faceDenoise: 0.24,
    eyeDenoise: 0.14,
    guideSize: pipeline.faceGuideSize || 768,
    maxSize: pipeline.faceMaxSize || 1280,
    eyeStrength: 0.22,
    eyeColorPreservation: 0.85,
    multiFaceQuality: pipeline.multiFaceQuality !== false
  };
}

function resolveScopePlan(pipeline) {
  return SCOPE_PROFILES[pipeline.scopeProfile || 'fast_freq'] || SCOPE_PROFILES.fast_freq;
}

function assertAvailable(pipeline, available, options = {}) {
  const { mode, method, face, eyes, upscale, hires, spectrum } = pipeline;
  if (mode !== 'detail' && !spectrum) return;
  if (options.kind !== 'anima' || !['text', 'image', 'random'].includes(options.mode || 'text')) {
    throw new Error('Anima DETAIL 및 Spectrum은 텍스트 · 이미지→이미지 · 랜덤 생성에서만 사용할 수 있습니다.');
  }
  if (options.useCamera) {
    throw new Error('카메라 제어(Sphere Camera)와의 DETAIL/Spectrum 결합은 아직 검증되지 않았습니다. FAST 모드를 사용해 주세요.');
  }
  if (mode === 'detail' && options.animaPostprocess === 'upscale') {
    throw new Error('Lanczos 출력 확대, AI 확대, HighRez 가운데 하나만 선택해 주세요.');
  }
  if (face && !available[method === 'dedicated' ? 'dedicatedFace' : 'generalFace']) {
    throw new Error('얼굴 검출 가중치(SAM3)와 DETAIL 노드가 준비되지 않았습니다. (조용히 FAST로 전환하지 않음)');
  }
  if (eyes && !available[method === 'dedicated' ? 'dedicatedFace' : 'generalEyes']) {
    throw new Error('눈 영역 보정에 필요한 검출 모델과 DETAIL 노드가 없습니다.');
  }
  if (upscale && !available[method === 'dedicated' ? 'dedicatedUpscale' : 'generalUpscale']) {
    throw new Error('AI 확대 노드와 애니메이션 확대 가중치(RealESRGAN_x4plus_anime_6B.pth)가 필요합니다.');
  }
  if (hires && !available.hires) {
    throw new Error('현재 Creator 엔진에 HighRez 기본 노드가 없습니다.');
  }
  const facePlan = (face || eyes) ? resolveFacePlan(pipeline, options, available) : null;
  if (facePlan?.policy === 'aesthetic_refiner' && !available?.aestheticRefiner) {
    throw new Error(`명시적 정밀 보정 모델(${AESTHETIC_REFINER_MODEL})이 models/diffusion_models에 없습니다.`);
  }
  if (spectrum) {
    const turbo = isTurboOptions(options);
    if (!available.spectrum || mode !== 'fast' || (options.mode && options.mode !== 'text') || turbo || options.useLoras || options.useSnapRef || options.useRsSampler) {
      throw new Error('Spectrum은 LoRA · SnapRef · RS가 없는 Base/Aesthetic FAST 텍스트 생성에서만 지원됩니다.');
    }
  }
}

function patchSampler(graph, model, steps) {
  graph.pp_spectrum = {
    class_type: 'DiTSpectrumPatch',
    _meta: { title: 'Spectrum 모델 준비' },
    inputs: {
      model,
      steps,
      window_size: 2,
      flex_window: 0.25,
      warmup_steps: 6,
      tail_actual_steps: 3,
      blend_w: 0.3,
      cheby_degree: 3,
      ridge_lambda: 0.1,
      history_size: 100,
      enabled: true,
      one_sampler_only: true,
      verbose: true
    }
  };
  return ['pp_spectrum', 0];
}

function addPostprocess(graph, image, context) {
  const { pipeline, models, width, height, model, clip, vae, positive, negative, seed, cfg, sampler_name, scheduler, options = {} } = context;
  const add = (id, class_type, title, inputs) => {
    graph[id] = { class_type, _meta: { title }, inputs };
    return [id, 0];
  };
  const sampler = { model, vae, positive, negative, seed, cfg, sampler_name, scheduler };
  const out = { width, height, nodes: [], facePlan: null, scopePlan: null };
  if (pipeline.hires || pipeline.upscale) {
    out.width = Math.round(width * pipeline.scale);
    out.height = Math.round(height * pipeline.scale);
  }
  if (pipeline.hires) {
    const expanded = add('pp_hires_scale', 'ImageScale', 'HighRez 입력 확대', {
      image, width: out.width, height: out.height, upscale_method: 'lanczos', crop: 'disabled'
    });
    const encoded = add('pp_hires_encode', 'VAEEncode', 'HighRez 입력 인코딩', { pixels: expanded, vae });
    const { vae: unused, ...sampling } = sampler;
    const samples = add('pp_hires_sample', 'KSampler', 'HighRez 2차 샘플링', {
      ...sampling,
      latent_image: encoded,
      steps: Math.max(10, Math.floor(context.steps / 2)),
      denoise: pipeline.hiresDenoise
    });
    image = add('pp_hires_decode', 'VAEDecode', 'HighRez 디코딩', { samples, vae });
    out.nodes.push('ImageScale', 'VAEEncode', 'KSampler', 'VAEDecode');
  }
  if (pipeline.face || pipeline.eyes) {
    const facePlan = resolveFacePlan(pipeline, options, models);
    out.facePlan = facePlan;
    let faceModelRef = model;
    if (facePlan.refinerSwapped) {
      const refUnet = add('pp_refiner_unet', 'UNETLoader', '정밀 얼굴 보정 모델 불러오기', {
        unet_name: facePlan.refinerModel,
        weight_dtype: 'default'
      });
      faceModelRef = add('pp_refiner_shift', 'ModelSamplingAuraFlow', '정밀 보정 모델 Shift 3', {
        model: refUnet,
        shift: 3
      });
      out.nodes.push('UNETLoader');
    }
    const faceSampler = {
      ...sampler,
      model: faceModelRef,
      steps: facePlan.steps,
      cfg: facePlan.cfg,
      sampler_name: facePlan.samplerName
    };
    const load = add('pp_detector', 'CheckpointLoaderSimple', 'SAM3 검출 모델 불러오기', { ckpt_name: models.detector });
    const find = (part, text, threshold, crop_factor, drop_size) => {
      const title = part === 'face' ? '얼굴' : '눈';
      const conditioning = add(`pp_${part}_prompt`, 'CLIPTextEncode', `${title} 검출 조건 준비`, { clip: [load[0], 1], text });
      const mask = add(`pp_${part}_mask`, 'SAM3_Detect', `${title} 영역 검출`, {
        model: load, image, conditioning, threshold, refine_iterations: 1, individual_masks: false
      });
      return add(`pp_${part}_segs`, 'MaskToSEGS', `${title} 영역 마스크 준비`, {
        mask, combined: false, crop_factor, bbox_fill: false, drop_size, contour_fill: false
      });
    };
    out.nodes.push('SAM3_Detect', 'MaskToSEGS');
    const generic = (part, title, segs, guide_size, max_size, denoise) => add(`pp_${part}`, 'DetailerForEach', title, {
      ...faceSampler,
      image,
      segs,
      clip,
      guide_size,
      guide_size_for: false,
      max_size,
      denoise,
      feather: 8,
      noise_mask: true,
      force_inpaint: true,
      wildcard: '',
      cycle: 1,
      inpaint_model: false,
      noise_mask_feather: 10,
      tiled_encode: false,
      tiled_decode: false
    });
    if (pipeline.face) {
      const segs = find('face', 'face', 0.65, 2.2, 24);
      if (pipeline.method === 'dedicated') {
        image = add('pp_face', 'LAKIS_DETAIL', pipeline.eyes ? 'LAKIS 얼굴·눈 보정' : 'LAKIS 얼굴 보정', {
          ...faceSampler,
          image,
          face_segs: segs,
          clip,
          face_guide_size: facePlan.guideSize,
          face_max_size: facePlan.maxSize,
          face_denoise: facePlan.faceDenoise,
          face_feather: 8,
          eye_refine: pipeline.eyes,
          eye_strength: facePlan.eyeStrength,
          eye_y: 0.42,
          eye_spacing: 0.34,
          eye_width: 0.24,
          eye_height: 0.14,
          eye_radius: 2,
          eye_color_preservation: facePlan.eyeColorPreservation,
          unload_after: false,
          multi_face_quality: facePlan.multiFaceQuality,
          multi_face_crop_factor: 2.2,
          multi_face_guide_size: facePlan.guideSize,
          multi_face_steps: facePlan.steps,
          multi_face_denoise: facePlan.faceDenoise,
          multi_face_eye_strength: facePlan.eyeStrength
        });
        out.nodes.push('LAKIS_DETAIL');
      } else {
        image = generic('face', '얼굴 확산 보정', segs, facePlan.guideSize, facePlan.maxSize, facePlan.faceDenoise);
        out.nodes.push('DetailerForEach');
      }
    }
    if (pipeline.eyes && pipeline.method === 'general') {
      image = generic('eye', '눈 영역 확산 보정', find('eye', 'eye', 0.60, 2.0, 16), 384, 768, facePlan.eyeDenoise ?? 0.14);
      if (!out.nodes.includes('DetailerForEach')) out.nodes.push('DetailerForEach');
    }
  }
  if (pipeline.upscale) {
    const scopePlan = resolveScopePlan(pipeline);
    out.scopePlan = scopePlan;
    const upscale_model = add(
      'pp_upscale_model',
      pipeline.method === 'dedicated' ? 'LAKISScopeUpscaleModelLoader' : 'UpscaleModelLoader',
      '애니메이션 확대 가중치 불러오기',
      { model_name: models.upscaler }
    );
    if (pipeline.method === 'dedicated') {
      image = add('pp_ai', 'LAKIS_SCOPE', 'LAKIS 학습형 확대 및 보정', {
        ...sampler,
        image,
        upscale_model,
        upscale_by: pipeline.scale,
        steps: scopePlan.steps,
        denoise: scopePlan.denoise,
        tile_size: scopePlan.tileSize,
        overlap: scopePlan.overlap,
        tile_batch_size: scopePlan.tileBatchSize,
        quality_mode: scopePlan.qualityMode
      });
      out.nodes.push('LAKISScopeUpscaleModelLoader', 'LAKIS_SCOPE');
    } else {
      image = add('pp_ai', 'UltimateSDUpscale', '학습형 확대 및 Ultimate SD 타일 보정', {
        ...sampler,
        image,
        upscale_model,
        upscale_by: pipeline.scale,
        steps: 4,
        denoise: 0.12,
        tile_width: 512,
        tile_height: 512,
        tile_padding: 48,
        mask_blur: 8,
        mode_type: 'Linear',
        seam_fix_mode: 'None',
        seam_fix_denoise: 0.12,
        seam_fix_width: 64,
        seam_fix_mask_blur: 8,
        seam_fix_padding: 32,
        force_uniform_tiles: true,
        tiled_decode: false,
        batch_size: 1
      });
      out.nodes.push('UpscaleModelLoader', 'UltimateSDUpscale');
    }
  }
  return { image, ...out };
}

module.exports = {
  UPSCALER,
  SAM_MODELS,
  AESTHETIC_REFINER_MODEL,
  SCOPE_PROFILES,
  capabilities,
  normalize,
  resolveFacePlan,
  resolveScopePlan,
  assertAvailable,
  patchSampler,
  addPostprocess
};
