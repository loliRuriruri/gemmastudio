
'use strict';
// Matches Comfy-Org's Qwen Image 2.1 native workflow (2026-09-20).
const files = [
  ['diffusion_models', 'qwen_image_2.1_int8_convrot.safetensors'],
  ['text_encoders', 'qwen3vl_8b_int8_convrot.safetensors'],
  ['vae', 'qwen_image_2.1_vae_bf16.safetensors']
];
function build(options, prefix, image = '') {
  const composite = options.mode === 'composite';
  const edit = options.mode === 'image' || composite;
  const images = composite ? image : image ? [image] : [];
  if (composite && (!Array.isArray(images) || images.length < 2 || images.length > 4 || images.some(v => typeof v !== 'string' || !v))) throw new Error('합성할 이미지 2~4장을 선택해 주세요.');
  if (edit && !image) throw new Error('편집할 원본 이미지를 선택해 주세요.');
  if (!String(options.prompt || '').trim()) throw new Error('프롬프트를 입력해 주세요.');
  const bounded = (v, fallback, min, max) => Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Math.round(Number(v)))) : fallback;
  const [w, h] = String(options.size || '1024x1024').split('x');
  const width = Math.round(bounded(w, 1024, 256, 2048) / 32) * 32;
  const height = Math.round(bounded(h, 1024, 256, 2048) / 32) * 32;
  const seed = options.randomSeed || options.seed === '' || options.seed == null ? Math.floor(Math.random() * 1e15) : bounded(options.seed, 1, 0, Number.MAX_SAFE_INTEGER);
  const node = (class_type, inputs) => ({class_type, inputs});
  const cfg = Number.isFinite(Number(options.cfg)) && Number(options.cfg) > 1 ? Math.min(5, Math.max(1, Number(options.cfg))) : 1;
  const graph = {
    '1': node('UNETLoader', {unet_name: options.modelName || files[0][1], weight_dtype: 'default'}),
    '2': node('CLIPLoader', {clip_name: files[1][1], type: 'qwen_image', device: 'default'}),
    '3': node('VAELoader', {vae_name: files[2][1]}),
    '4': node('TextEncodeQwenImage21', {clip: ['2', 0], vae: ['3', 0], prompt: options.prompt, negative_prompt: String(options.negativePrompt || options.negative || ''), resolution: 1024, ...(edit ? {'images.image_1': ['10', 0]} : {})}),
    '6': node('EmptyLatentImage', {width, height, batch_size: 1}),
    '7': node('KSampler', {model: ['1', 0], positive: ['4', 0], negative: ['4', 1], latent_image: edit ? ['4', 2] : ['6', 0], seed, steps: bounded(options.steps, 25, 1, 80), cfg, sampler_name: 'euler', scheduler: ['simple', 'beta', 'sgm_uniform', 'normal'].includes(options.scheduler) ? options.scheduler : 'simple', denoise: 1}),
    '8': node('VAEDecode', {samples: ['7', 0], vae: ['3', 0]}),
    '9': node('SaveImage', {images: ['8', 0], filename_prefix: prefix})
  };
  if (edit) images.forEach((file, index) => {
    graph[String(10 + index)] = node('LoadImage', {image:file});
    // LoadImage separates transparency into MASK; restore it for Qwen's RGBA-aware encoder.
    graph[String(20 + index)] = node('JoinImageWithAlpha', {image:[String(10 + index),0], alpha:[String(10 + index),1]});
    graph['4'].inputs[`images.image_${index + 1}`] = [String(20 + index), 0];
  });
  // LoRA chain (MODEL only). Qwen LoRA files carry no text-encoder weights.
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
  graph['7'].inputs.model = modelRef;
  return {graph, seed, width, height};
}
module.exports = {files, build};
