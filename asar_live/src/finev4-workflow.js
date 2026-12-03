
// Port of krea2SimpleFine_v10.json. User-selected sampler pairs take precedence.
const MODEL = 'krea2_turbo_int8_convrot.safetensors';
// Krea 2 ships two checkpoints with very different guidance behaviour:
//   Turbo (8-step distilled) -> CFG 0/1, guidance effectively off
//   Raw   (undistilled)      -> CFG 3.5, 52 steps, prompt instructions actually followed
// Prompt adherence on Turbo is inherently weak because CFG is disabled, so a
// "prompt strength" mode is offered that switches to the Raw checkpoint.
const RAW_MODEL = 'krea2_raw_int8_convrot.safetensors';
const TEXTFUSION_LORA = 'Krea2/Krea2_TextFusion_Refusal_Reduction.safetensors';
function build(options, prefix, uploadedImage = '', uploadedMask = '') {
  const mode = options.mode || 'text';
  if (mode === 'edit') {
    if (!uploadedImage) throw new Error('편집할 원본 이미지를 선택해 주세요.');
    const fidelity = Number(options.editFidelity ?? 1);
    const grounding = Number(options.editGrounding ?? 1024);
    if (!Number.isFinite(fidelity) || fidelity < 0.5 || fidelity > 8 || ![384,512,768,1024].includes(grounding)) throw new Error('이미지 편집 참조 설정을 확인해 주세요.');
    const built = build({...options,shift:undefined,mode:'text',sampler:'euler'},prefix);
    if (built.width * built.height > 2097152) throw new Error('이미지 편집은 2메가픽셀 이하로 설정해 주세요.');
    const task = options.editTask === 'general' ? 'general' : 'identity';
    const placementNames = ['aligned (trained)', 'beside (right of target)', 'bag of features'];
    const placement = placementNames.includes(options.editPlacement) ? options.editPlacement : (task === 'general' ? 'aligned (trained)' : 'beside (right of target)');
    const loraFile = task === 'general' ? 'krea2_general_edit_v2.safetensors' : 'krea2_identity_edit_v2.safetensors';
    const g=built.graph;
    g['10']={class_type:'LoadImage',inputs:{image:uploadedImage}};
    g['11']={class_type:'VAEEncode',inputs:{pixels:['10',0],vae:['3',0]}};
    g['12']={class_type:'LoraLoaderModelOnly',inputs:{model:['1',0],lora_name:require('path').join('Krea2',loraFile),strength_model:1}};
    g['6'].class_type='EmptySD3LatentImage';
    g['13']={class_type:'Krea2EditModelPatch',inputs:{model:['12',0],source_latent:['11',0],ref_boost:fidelity,ref_boost_a:1,fit_mode:'fit',vae:['3',0],source_image:['10',0],target_latent:['6',0],ref_position:placement}};
    for (const id of ['4','5']) g[id]={class_type:'Krea2EditGroundedEncode',inputs:{clip:['2',0],image:['10',0],prompt:id==='4'?String(options.prompt).trim():'',grounding_px:grounding,system_prompt:''}};
    Object.assign(g['7'].inputs,{model:['13',0],sampler_name:'euler',scheduler:'simple',denoise:1});
    return {...built,mode,scheduler:'simple',editFidelity:fidelity,editGrounding:grounding,editTask:task,editPlacement:placement,editLora:loraFile};
  }
  if (mode === 'inpaint') {
    if (!uploadedImage || !(uploadedMask || options.maskDataUrl)) throw new Error('원본 이미지를 선택하고 수정할 영역을 칠해 주세요.');
    const denoise = Number(options.inpaintDenoise ?? 0.6);
    const inner = Number(options.inpaintInnerSteps ?? 4);
    const promptMode = options.inpaintPromptMode || 'Image First';
    if (!Number.isFinite(denoise) || denoise < 0.1 || denoise > 1 || !Number.isInteger(inner) || inner < 1 || inner > 8 || !['Image First','Prompt First'].includes(promptMode)) throw new Error('인페인트 설정을 확인해 주세요.');
    const built = build({...options, mode:'text', sampler:'euler'}, prefix);
    const g = built.graph;
    g['10'] = {class_type:'LoadImage', inputs:{image:uploadedImage}};
    g['11'] = {class_type:'LoadImage', inputs:{image:uploadedMask || 'mask.png'}};
    g['12'] = {class_type:'FineV4InpaintPrepare', inputs:{image:['10',0], mask_image:['11',0], width:built.width, height:built.height}};
    g['6'] = {class_type:'VAEEncodeForInpaint', inputs:{pixels:['12',0], mask:['12',1], vae:['3',0], grow_mask_by:16}};
    g['7'].class_type = 'LanPaint_KSampler';
    Object.assign(g['7'].inputs, {scheduler:'normal', denoise, LanPaint_NumSteps:inner, LanPaint_PromptMode:promptMode, LanPaint_Info:'', Inpainting_mode:'🖼️ Image Inpainting'});
    g['13'] = {class_type:'FineV4InpaintComposite', inputs:{original:['10',0], mask_image:['11',0], generated:['8',0], feather:8}};
    g['9'].inputs.images = ['13',0];
    return {...built, mode, denoise, scheduler:'normal'};
  }
  if (!['text', 'reference'].includes(mode)) throw new Error('Krea 2는 텍스트 생성과 R2I 레퍼런스 생성을 지원합니다.');
  const referenceStrength = Number(options.referenceStrength ?? 0.85);
  if (mode === 'reference' && (!Number.isFinite(referenceStrength) || referenceStrength < 0 || referenceStrength > 1.2)) throw new Error('참조 강도는 0~1.2 사이여야 합니다.');
  const useReference = mode === 'reference' && referenceStrength > 0;
  if (useReference && !uploadedImage) throw new Error('레퍼런스 이미지를 선택해 주세요.');
  const referenceMethod = options.referenceMethod || 'appearance';
  if (useReference && !['whole','appearance'].includes(referenceMethod)) throw new Error('참조 방식을 확인해 주세요.');
  const crop = options.referenceCrop || {x:15,y:0,width:70,height:65};
  if (useReference && referenceMethod === 'appearance' && (!['x','y','width','height'].every(k=>Number.isFinite(crop[k])) || crop.x<0 || crop.y<0 || crop.width<=0 || crop.height<=0 || crop.x+crop.width>100 || crop.y+crop.height>100)) throw new Error('외형 참조 영역을 이미지 안으로 맞춰 주세요.');
  const denoise = 1;
  const [width, height] = String(options.size || '832x1216').split('x').map(Number);
  if (![width, height].every(n => Number.isInteger(n) && n >= 256 && n <= 4096 && n % 8 === 0)) throw new Error('해상도는 256~4096 사이의 8 배수로 입력해 주세요.');
  const steps = Number(options.steps ?? 10), cfg = Number(options.cfg ?? 1);
  // Turbo is distilled for CFG 0/1. Raw needs real guidance (~3.5) and many more steps.
  const useRaw = options.promptStrength === true || cfg > 1;
  if (useRaw) {
    if (!Number.isFinite(cfg) || cfg < 2 || cfg > 8) throw new Error('Krea 2 Raw는 CFG 2~8(권장 3.5)을 사용합니다.');
    if (!Number.isInteger(steps) || steps < 20 || steps > 80) throw new Error('Krea 2 Raw는 20~80 스텝(권장 52)을 사용합니다.');
  } else {
    if (!Number.isInteger(steps) || steps < 8 || steps > 12) throw new Error('Krea 2 Turbo는 8~12스텝을 사용합니다.');
    if (cfg !== 0 && cfg !== 1) throw new Error('Krea 2 Turbo는 CFG 0 또는 1만 사용합니다. 프롬프트 반영을 높이려면 "프롬프트 강하게" 옵션(Raw)을 켜세요.');
  }
  const sampler = options.sampler || 'euler';
  if (!['euler', 'er_sde', 'res_multistep'].includes(sampler)) throw new Error('Euler, Res Multistep, 또는 ER-SDE를 선택해 주세요.');
  const scheduler = ['simple', 'beta', 'sgm_uniform', 'normal', 'linear_quadratic'].includes(options.scheduler)
    ? options.scheduler
    : (sampler === 'euler' ? 'beta' : 'simple');
  const prompt = String(options.prompt || '').trim();
  if (!prompt) throw new Error('프롬프트를 입력해 주세요.');
  const seed = options.randomSeed || options.seed === '' || options.seed == null ? Math.floor(Math.random() * Number.MAX_SAFE_INTEGER) : Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('시드를 확인해 주세요.');
  const n = (class_type, inputs) => ({class_type, inputs}), r = id => [String(id), 0];
  const graph = {
    '1': n('UNETLoader', {unet_name: options.modelName || (useRaw ? RAW_MODEL : MODEL), weight_dtype: 'default'}),
    '2': n('CLIPLoader', {clip_name: 'qwen3vl_4b_fp8_scaled.safetensors', type: 'krea2', device: 'default'}),
    '3': n('VAELoader', {vae_name: 'qwen_image_vae.safetensors'}),
    '4': n('CLIPTextEncode', {clip: r(2), text: prompt}),
    '5': n('CLIPTextEncode', {clip: r(2), text: String(options.negativePrompt || '')}),
    '6': n('EmptyLatentImage', {width, height, batch_size: 1}),
    '7': n('KSampler', {model: r(1), positive: r(4), negative: r(5), latent_image: r(6), seed, steps, cfg, sampler_name: sampler, scheduler, denoise}),
    '8': n('VAEDecode', {samples: r(7), vae: r(3)}),
    '9': n('SaveImage', {images: r(8), filename_prefix: prefix})
  };
  if (useReference) {
    graph['10'] = n('LoadImage', {image: uploadedImage});
    graph['11'] = n('KGKrea2ImageGuideCardV10', {
      'Reference image':r(10), 'How strongly this image guides':referenceStrength,
      'Use image for':'keep the same subject', 'Manual mode borrows':'overall image',
      'Prepare image by':'use image as-is', 'Color kept':1, 'Small details kept':1,
      'Study this image at':'use stack setting', 'Frame this reference by':'use stack setting',
      'Subject copying':'recipe decides', 'Early layout guidance':1, 'Final detail copying':1,
      'Maximum image pull':3, 'Shape copied':1, 'Overall style reach':1,
      'Guide direction':'toward this image', 'When this card guides':'recipe decides',
      'Structure layers pull':1, 'Finish layers pull':1
    });
    graph['4'] = n('KGTextEncodeKreaImageReferencesV10', {
      'Krea CLIP':r(2), 'Final image prompt':prompt, 'Written prompt strength':1.15,
      'Image slider feel':'artist friendly - soft at low values',
      'Image detail level':'medium - balanced default (384)', 'Image framing':'keep full image shape',
      'When images guide':'smart per-card timing', 'Early-to-final handoff':0.4,
      'Text/logo guard prompt handling':'gentle guard - keep my prompt words',
      'Balance strong cards':'off - use my values', 'Reuse image studies':'reuse between runs - faster tuning',
      'Reference 1 guide card':r(11)
    });
  }
  if (useReference && referenceMethod === 'appearance') {
    graph['12'] = n('FineV4ReferenceCrop', {image:r(10), ...crop});
    graph['13'] = n('KGKrea2ImageGuideCardV10', {...graph['11'].inputs,
      'Reference image':r(12), 'Use image for':'FineV4 appearance detail'});
    graph['11'].inputs['How strongly this image guides'] = referenceStrength * 0.35;
    graph['4'].inputs['Reference 2 guide card'] = r(13);
  }
  // TextFusion LoRA lifts prompt adherence / reduces refusal drift on the Turbo
  // checkpoint, which runs with CFG disabled and otherwise follows the prompt weakly.
  if (options.useTextFusionLora) {
    const strength = Number(options.textFusionStrength ?? 0.35);
    if (!Number.isFinite(strength) || strength < 0 || strength > 1.5) throw new Error('TextFusion 강도는 0~1.5로 설정해 주세요.');
    graph['20'] = n('LoraLoaderModelOnly', {
      model: r(1), lora_name: TEXTFUSION_LORA, strength_model: strength
    });
    graph['7'].inputs.model = r(20);
  }
  if (options.shift != null && Number.isFinite(Number(options.shift)) && Math.abs(Number(options.shift) - 1.15) > 0.001) {
    const maxShift = Math.max(0.5, Math.min(2.0, Number(options.shift)));
    graph['91'] = n('ModelSamplingFlux', { model: graph['7'].inputs.model, max_shift: maxShift, base_shift: 0.5, width, height });
    graph['7'].inputs.model = r(91);
  }
  return {graph, seed, width, height, mode, denoise, referenceStrength:useReference ? referenceStrength : 0, sampler, scheduler};
}
module.exports = {MODEL, build};