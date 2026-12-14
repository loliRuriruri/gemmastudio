
'use strict';
const MossLayout = require('./moss-layout');
// Official MOSS inference recipe, with Comfy-Org INT8 weights for 12 GB GPUs.
const files = [
  ['diffusion_models', 'moss_image_sft_int8_convrot.safetensors'],
  ['text_encoders', 'qwen3.5_9b_int8_convrot.safetensors'],
  ['vae', 'flux2-vae.safetensors']
];
function clampCamera(value, min, max, fallback) {
  const number = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
}

function mossRsParts(prompt) {
  const parts = String(prompt || '').split(/\s*[;；]\s*/).map(part => part.trim()).filter(Boolean);
  return parts.length >= 2 && parts.length <= 6 ? parts : null;
}

function mossCameraInputs(options, modelRef, basePromptRef, pipeRef, aspect) {
  const node = {
    model: modelRef,
    azimuth: clampCamera(options.cameraAzimuth, -180, 180, 0),
    elevation: clampCamera(options.cameraElevation, -90, 90, 0),
    distance: clampCamera(options.cameraDistance, 0, 1, 0.5),
    roll: clampCamera(options.cameraRoll, -45, 45, 0),
    strength: clampCamera(options.cameraStrength, 0, 5, 1.2),
    weighting: 'weighted',
    prompt_syntax: 'ComfyUI',
    enabled: true,
    scope: pipeRef ? 'scene_and_characters' : 'scene_only',
    base_prompt: basePromptRef,
    random_mode: 'off',
    layout_sync: 'fixed',
    canvas_aspect: Number(aspect) > 0 ? Number(aspect) : 1,
    lora_strength: clampCamera(options.cameraLoraStrength, 0, 2, 1)
  };
  if (pipeRef) node.building_pipe = pipeRef;
  return node;
}

function build(options = {}, prefix = 'CreatorHub/MOSS', image = '', mask = '') {
  const mode = options.mode || 'text';
  if (!['text','image','inpaint'].includes(mode)) throw new Error('MOSS 생성 방식을 확인해 주세요.');
  if (mode !== 'text' && (options.useRsSampler === true || options.useCamera === true)) throw new Error('다인 샘플러와 카메라 테스트는 MOSS 텍스트 생성에서만 사용할 수 있습니다.');
  if (mode !== 'text' && !image) throw new Error('원본 이미지를 선택해 주세요.');
  if (mode === 'inpaint' && !mask) throw new Error('수정할 영역을 칠해 주세요.');
  const rawPrompt = String(options.prompt || '').trim();
  if (!rawPrompt) throw new Error('프롬프트를 입력해 주세요.');
  const cameraExtra = mode === 'text' ? String(options.cameraExtra || '').trim() : '';
  let prompt = [cameraExtra, rawPrompt].filter(Boolean).join(', ');
  const number = (value, fallback, min, max) => value === undefined || value === '' || !Number.isFinite(Number(value)) ? fallback : Math.max(min, Math.min(max, Number(value)));
  const dimensions = /^(\d+)x(\d+)$/.exec(String(options.size || '1024x1024'));
  if (!dimensions) throw new Error('해상도 형식을 확인해 주세요.');
  const [width, height] = dimensions.slice(1).map(v => Number(v));
  if ([width, height].some(v => v < 256 || v > 2048 || v % 16) || width * height > 4194304) throw new Error('해상도는 256~2048 범위의 16 배수여야 합니다.');
  // Layout prompts must reach the encoder as pure JSON in MOSS's own coordinate space
  // (centre origin, yxyx). Drafts written top-left/xyxy are compiled and scaled here.
  if (MossLayout.detectLayout(rawPrompt)) {
    if (options.useRsSampler === true || options.useCamera === true) throw new Error('MOSS 레이아웃 JSON은 다인 샘플러·카메라 테스트와 함께 사용할 수 없습니다. 둘 중 하나를 꺼 주세요.');
    const layout = MossLayout.compileMossLayout(rawPrompt, width, height, { captionExtra: cameraExtra });
    if (!layout.ok) throw new Error('MOSS 레이아웃 JSON에 유효한 bbox 항목이 없습니다. items[].bbox를 확인해 주세요.');
    prompt = layout.prompt;
  }
  const seed = options.randomSeed || options.seed === '' || options.seed == null ? require('crypto').randomInt(0, 2 ** 48 - 1) : Math.floor(number(options.seed, 1, 0, Number.MAX_SAFE_INTEGER));
  const node = (class_type, inputs) => ({class_type, inputs});
  const sampler = options.sampler || 'euler', scheduler = options.scheduler || 'sgm_uniform';
  if (!['euler','er_sde','heun','dpmpp_2m'].includes(sampler) || !['sgm_uniform','simple','normal','beta'].includes(scheduler)) throw new Error('샘플러 또는 스케줄러를 확인해 주세요.');
  const graph = {
    '1': node('UNETLoader', {unet_name: options.modelName || files[0][1], weight_dtype: 'default'}),
    '2': node('CLIPLoader', {clip_name: files[1][1], type: 'moss_image', device: 'default'}),
    '3': node('VAELoader', {vae_name: files[2][1]}),
    '4': node('CLIPTextEncode', {clip: ['2', 0], text: prompt}),
    '5': node('CLIPTextEncode', {clip: ['2', 0], text: String(options.negative || '')}),
    '6': node('EmptyFlux2LatentImage', {width, height, batch_size: 1}),
    // Native MOSS expects t in [0,1]; SD3 uses a 1000 multiplier and produces noise.
    '10': node('ModelSamplingAuraFlow', {model: ['1', 0], shift: number(options.shift, 5, 0.1, 20)}),
    '11': node('SkipLayerGuidanceDiTSimple', {model: ['10', 0], double_layers: '', single_layers: options.slg === false ? '' : '22', start_percent: 0, end_percent: 1}),
    '7': node('KSampler', {model: ['11', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0], seed, steps: Math.round(number(options.steps, 50, 1, 100)), cfg: number(options.cfg, 3, 1, 10), sampler_name: sampler, scheduler, denoise: mode === 'text' ? 1 : number(options.denoise, .55, .05, 1)}),
    '8': node('VAEDecode', {samples: ['7', 0], vae: ['3', 0]}),
    '9': node('SaveImage', {images: ['8', 0], filename_prefix: prefix})
  };
  if (mode !== 'text') {
    graph['12'] = node('LoadImage', {image});
    graph['13'] = node('ImageScale', {image:['12',0],upscale_method:'lanczos',width,height,crop:'disabled'});
    graph['14'] = node('VAEEncode', {pixels:['13',0],vae:['3',0]});
    graph['7'].inputs.latent_image = ['14',0];
    delete graph['6'];
    if (mode === 'inpaint') {
      graph['15'] = node('LoadImage',{image:mask});
      graph['16'] = node('ImageScale',{image:['15',0],upscale_method:'nearest-exact',width,height,crop:'disabled'});
      graph['17'] = node('ImageToMask',{image:['16',0],channel:'red'});
      graph['18'] = node('SetLatentNoiseMask',{samples:['14',0],mask:['17',0]});
      graph['7'].inputs.latent_image = ['18',0];
      graph['19'] = node('ImageCompositeMasked',{destination:['13',0],source:['8',0],mask:['17',0],x:0,y:0,resize_source:false});
      graph['9'].inputs.images = ['19',0];
    }
  }
  // LoRA chain (MODEL only). MOSS LoRA files carry no text-encoder weights.
  const loraList = options.useLoras && Array.isArray(options.loras) ? options.loras.slice(0, 3) : [];
  let modelRef = ['1', 0];
  loraList.forEach((lora, index) => {
    const id = String(30 + index);
    graph[id] = node('LoraLoaderModelOnly', {
      model: modelRef,
      lora_name: String(lora.name || ''),
      strength_model: Number.isFinite(Number(lora.strength)) ? Number(lora.strength) : 1
    });
    modelRef = [id, 0];
  });
  const useRs = mode === 'text' && options.useRsSampler === true;
  const useCamera = mode === 'text' && options.useCamera === true;
  const useSnapRef = options.useSnapRef === true;
  if (useSnapRef) {
    if (mode !== 'text') throw new Error('MOSS SnapRef는 텍스트 생성에서만 사용할 수 있습니다.');
    if (useRs || useCamera) throw new Error('MOSS SnapRef는 다인 샘플러·카메라 테스트와 함께 사용할 수 없습니다.');
    const snapImages = [
      options.uploadedSnapImage,
      options.uploadedSnapImage2,
      options.uploadedSnapImage3,
      options.uploadedSnapImage4
    ].map(value => String(value || '').trim());
    if (!snapImages[0]) throw new Error('MOSS SnapRef에는 1번 참조 이미지를 선택해 주세요.');
    const adapter = String(options.snapRefAdapter || '').trim();
    if (!adapter) throw new Error('MOSS SnapRef 어댑터 파일이 필요합니다.');
    const background = ['auto', 'remove', 'keep'].includes(options.snapRefBackground) ? options.snapRefBackground : 'auto';
    const snapInputs = {
      model: modelRef,
      vae: ['3', 0],
      adapter,
      image_1: ['71', 0],
      mask_1: ['71', 1],
      strength: number(options.snapRefStrength, 1, 0, 2),
      fidelity: number(options.snapRefFidelity, 1, 0, 1),
      background,
      weight_1: number(options.snapRefWeight1, 1, 0, 2)
    };
    let activeSnapCount = 0;
    snapImages.forEach((img, index) => {
      if (!img) return;
      const slot = index + 1;
      const weight = number(options[`snapRefWeight${slot}`], 1, 0, 2);
      if (weight > 0) activeSnapCount += 1;
      const loadId = String(71 + index);
      graph[loadId] = node('LoadImage', { image: img });
      if (index > 0) {
        snapInputs[`image_${slot}`] = [loadId, 0];
        snapInputs[`mask_${slot}`] = [loadId, 1];
        snapInputs[`weight_${slot}`] = weight;
      }
    });
    if (!activeSnapCount) throw new Error('MOSS SnapRef 참조 사진의 비중이 모두 0입니다. 한 장은 0보다 커야 합니다.');
    graph['70'] = node('SnapRefMossAdvanced', snapInputs);
    graph['10'].inputs.model = ['70', 0];
    graph['7'].inputs.model = ['11', 0];
    return {graph, seed, width, height};
  }
  if (!useRs && !useCamera) {
    graph['7'].inputs.model = modelRef;
    return {graph, seed, width, height};
  }
  const baseScene = String(options.rsCommonPrompt || '').trim() || 'A single scene in one image, with no collage, panels, or border.';
  const scene = [cameraExtra, baseScene].filter(Boolean).join(', ');
  let samplingModel = modelRef;
  if (useRs) {
    const parts = mossRsParts(prompt);
    if (!parts) throw new Error('다인 샘플러 테스트는 세미콜론(;)으로 나뉜 2~6명의 문장이 필요합니다.');
    const rsSteps = Math.round(number(options.steps, 50, 1, 100));
    if (rsSteps < 2) throw new Error('다인 샘플러는 스텝이 2 이상이어야 합니다.');
    parts.forEach((text, index) => {
      graph[String(40 + index)] = node('PrimitiveStringMultiline', { value: text });
    });
    const position = { character_count: parts.length, mask_transforms: '{}' };
    const lora = { character_count: parts.length, building_pipe: ['50', 0], lora_application_mode: 'precision' };
    const promptNode = { character_count: parts.length, building_pipe: ['51', 0] };
    for (let slot = 1; slot <= 10; slot += 1) {
      const active = slot <= parts.length;
      position[`character${slot}_geometry`] = 'point';
      position[`character${slot}_x`] = active ? Number(((slot - 0.5) / parts.length).toFixed(2)) : 0.5;
      position[`character${slot}_y`] = active ? 0.6 : 0.5;
      position[`character${slot}_width`] = 0.4;
      position[`character${slot}_height`] = 0.8;
      lora[`character${slot}_lora`] = 'None';
      lora[`character${slot}_lora_strength`] = 1;
      lora[`character${slot}_lora_clip_strength`] = 1;
      promptNode[`character${slot}_enable`] = active;
      promptNode[`character${slot}_kind`] = 'character';
      if (active) promptNode[`character${slot}`] = [String(40 + slot - 1), 0];
    }
    graph['50'] = node('RSMultiCharacterPosition', position);
    graph['51'] = node('RSMultiCharacterLoRA', lora);
    graph['52'] = node('RSMultiCharacterPrompt', promptNode);
    let pipeRef = ['52', 0];
    if (useCamera) {
      graph['60'] = node('PrimitiveStringMultiline', { value: scene });
      graph['61'] = node('RSAtelierSphereCameraControl', mossCameraInputs(options, samplingModel, ['60', 0], ['52', 0], width / height));
      pipeRef = ['61', 0];
      samplingModel = ['61', 3];
    }
    graph['53'] = node('RSMultiCharacterFinalize', { building_pipe: pipeRef });
    graph['10'].inputs.model = samplingModel;
    graph['80'] = node('RSMultiCharacterSampler', {
      model: ['11', 0],
      clip: ['2', 0],
      vae: ['3', 0],
      character_pipe: ['53', 0],
      prompt: scene,
      negative_prompt: String(options.negative || '').trim(),
      width,
      height,
      seed,
      steps: rsSteps,
      cfg: number(options.cfg, 3, 1, 10),
      sampler_name: sampler,
      scheduler,
      autosave: false,
      save_format: 'PNG',
      webp_quality: 90,
      prompt_syntax: 'ComfyUI',
      layout_method: 'regional'
    });
    graph['9'].inputs.images = ['80', 0];
    delete graph['4'];
    delete graph['5'];
    delete graph['6'];
    delete graph['7'];
    delete graph['8'];
    return {graph, seed, width, height, mode: 'text'};
  }
  graph['60'] = node('PrimitiveStringMultiline', { value: prompt });
  graph['61'] = node('RSAtelierSphereCameraControl', mossCameraInputs(options, modelRef, ['60', 0], null, width / height));
  graph['4'].inputs.text = ['61', 1];
  graph['10'].inputs.model = ['61', 3];
  graph['7'].inputs.model = ['11', 0];
  return {graph, seed, width, height};
}
module.exports = {files, build, compileLayout: MossLayout.compileMossLayout};