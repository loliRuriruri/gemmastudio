'use strict';

const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const files = [
  ['diffusion_models', 'ming_image_0.2_design_int8_convrot.safetensors'],
  ['text_encoders', 'ming_image_0.2_ling_mini_2.0_int8_convrot.safetensors'],
  ['vae', 'ming_image_vae_bf16.safetensors']
];

const layerFiles = [
  ['diffusion_models', 'ming_image_0.2_design_layer_int8_convrot.safetensors'],
  ['text_encoders', 'ming_image_0.2_ling_mini_2.0_layer_int8_convrot.safetensors'],
  ['vae', 'ming_image_vae_bf16.safetensors']
];

const DEFAULT_MODEL = files[0][1];
const LAYER_MODEL = layerFiles[0][1];
const DEFAULT_TE = files[1][1];
const LAYER_TE = layerFiles[1][1];
const DEFAULT_VAE = files[2][1];

const RGBA_PREFIX = 'RGBA, 4-channel, transparent background';
const RGBA_KNOWN_PREFIXES = [
  /^RGBA,\s*4-channel,\s*transparent background[.,:\s]*/i,
  /^isolated subject,\s*alpha matte,\s*no background[.,:\s]*/i,
  /^cutout PNG,\s*alpha=0 outside the object[.,:\s]*/i,
  /^transparent canvas,\s*not white,\s*not checkerboard[.,:\s]*/i,
  /^production RGBA layer for compositing[.,:\s]*/i,
  /^带透明通道，4通道RGBA图像[，,。:\s]*/i,
  /^透明背景，alpha通道，无底图[，,。:\s]*/i,
  /^抠图素材，背景alpha=0[，,。:\s]*/i,
  /^孤立主体，透明PNG图层[，,。:\s]*/i,
  /^不要白底，不要棋盘格，只要透明通道[，,。:\s]*/i
];

function applyTransparentPrefix(promptText, enableRgba = false) {
  let raw = String(promptText || '').trim();
  if (!raw || !enableRgba) return raw;
  const unwrapped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // Never corrupt a structured Figma JSON object with a non-JSON prefix outside it.
  if (unwrapped.startsWith('{') && unwrapped.endsWith('}')) {
    try {
      const parsed = JSON.parse(unwrapped);
      if (parsed && typeof parsed === 'object' && parsed.canvas_settings && Array.isArray(parsed.layers)) {
        const style = String(parsed.canvas_settings.image_style || '').trim();
        if (!/transparent background|4-channel|rgba/i.test(style)) {
          parsed.canvas_settings.image_style = `${RGBA_PREFIX}. ${style}`.trim();
        }
        return JSON.stringify(parsed);
      }
    } catch {
      // Fall through: downstream validator will reject malformed JSON.
    }
  }
  let matched = false;
  let stripped = raw;
  while (true) {
    let changed = false;
    for (const re of RGBA_KNOWN_PREFIXES) {
      if (re.test(stripped)) {
        stripped = stripped.replace(re, '').trim();
        matched = true;
        changed = true;
      }
    }
    if (!changed) break;
  }
  if (matched) return `${RGBA_PREFIX}. ${stripped}`.replace(/\.\s*$/, '').trim();
  return `${RGBA_PREFIX}. ${raw}`;
}

function clampNumber(value, fallback, min, max) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : fallback;
}

function parseDimensions(sizeText, mode = 'text') {
  const raw = String(sizeText || (mode === 'layer' ? '640x480' : '1024x1024')).trim();
  const match = /^(\d+)\s*[x×*]\s*(\d+)$/i.exec(raw);
  const stepAlign = mode === 'layer' ? 16 : 32;
  const maxDim = mode === 'layer' ? 1024 : 2560;
  const minDim = 256;
  const defaultDim = mode === 'layer' ? 512 : 1024;
  if (!match) return { width: defaultDim, height: defaultDim };
  let wNum = clampNumber(match[1], defaultDim, minDim, 8192);
  let hNum = clampNumber(match[2], defaultDim, minDim, 8192);
  // Preserve input aspect ratio by scaling down proportionally BEFORE per-axis maxDim clamp/align.
  const maxPixels = mode === 'layer' ? 1024 * 1024 : 2048 * 2048;
  const maxAxis = Math.max(wNum, hNum);
  if (maxAxis > maxDim) {
    const s = maxDim / maxAxis;
    wNum *= s;
    hNum *= s;
  }
  if (wNum * hNum > maxPixels) {
    const scale = Math.sqrt(maxPixels / (wNum * hNum));
    wNum *= scale;
    hNum *= scale;
  }
  const align = v => Math.max(minDim, Math.min(maxDim, Math.round(v / stepAlign) * stepAlign));
  return { width: align(wNum), height: align(hNum) };
}

function resolveTextEncoder(modelName, mode) {
  const base = String(modelName || '').toLowerCase();
  if (mode === 'layer' || base.includes('design_layer') || base.includes('_layer')) return LAYER_TE;
  return DEFAULT_TE;
}

function build(options = {}, prefix = 'CreatorHub/Ming', image = '') {
  const mode = ['text', 'image', 'layer'].includes(options.mode) ? options.mode : 'text';
  let rawPrompt = String(options.prompt || '').trim();
  if (!rawPrompt) throw new Error('Ming 프롬프트를 입력해 주세요.');

  // Reject malformed structured JSON or invalid Figma schema before queueing to ComfyUI,
  // and unwrap valid fenced JSON so CLIPTextEncode never receives markdown backticks.
  const unwrappedFence = rawPrompt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (options.structuredJson === true || unwrappedFence.startsWith('{')) {
    const PromptContract = require('./prompt-contract');
    const check = PromptContract.validateMingSchema(rawPrompt, { requireValidJson: true });
    if (!check.ok) {
      throw new Error(`Ming 구조화 JSON 스키마 오류: ${check.errors.join('; ')}`);
    }
    rawPrompt = unwrappedFence;
  }

  const images = Array.isArray(image)
    ? image.filter(v => typeof v === 'string' && v.trim())
    : (typeof image === 'string' && image.trim() ? [image.trim()] : []);

  if ((mode === 'image' || mode === 'layer') && !images.length) {
    throw new Error(mode === 'layer' ? '레이어 분해할 원본 이미지를 선택해 주세요.' : '편집할 원본 이미지를 선택해 주세요.');
  }

  const prompt = mode === 'text' ? applyTransparentPrefix(rawPrompt, options.transparentBg === true) : rawPrompt;
  const { width, height } = parseDimensions(options.size, mode);
  const seed = options.randomSeed || options.seed === '' || options.seed == null
    ? crypto.randomInt(0, 2 ** 48 - 1)
    : Math.floor(clampNumber(options.seed, 1, 0, Number.MAX_SAFE_INTEGER));
  const steps = Math.round(clampNumber(options.steps, 12, 1, 50));
  const baseShift = Number(clampNumber(options.baseShift ?? 0.5, 0.5, 0.0, 5.0).toFixed(2));
  const maxShift = Number(clampNumber(options.maxShift ?? 1.15, 1.15, 0.1, 10.0).toFixed(2));
  const scheduler = options.scheduler === 'simple' ? 'simple' : 'simple';
  const attention = options.attentionBackend === 'pytorch attention' ? 'pytorch attention' : 'comfy kitchen attention';
  const defaultModel = mode === 'layer' ? LAYER_MODEL : DEFAULT_MODEL;
  const modelName = String(options.modelName || defaultModel).trim() || defaultModel;
  const teName = String(options.textEncoder || resolveTextEncoder(modelName, mode));
  const defaultSampler = mode === 'image' ? 'lcm' : 'euler';
  const sampler = ['euler', 'lcm'].includes(String(options.sampler || defaultSampler).toLowerCase())
    ? String(options.sampler || defaultSampler).toLowerCase()
    : defaultSampler;
  const layers = Math.round(clampNumber(options.layers, 5, 1, 12));
  const cfg = mode === 'layer' ? clampNumber(options.cfg, 2.0, 1.0, 5.0) : 1;

  const node = (class_type, inputs) => ({ class_type, inputs });
  const graph = {
    '1': node('UNETLoader', { unet_name: modelName, weight_dtype: 'default' }),
    '2': node('CLIPLoader', { clip_name: teName, type: 'qwen_image', device: 'default' }),
    '3': node('VAELoader', { vae_name: DEFAULT_VAE })
  };

  let modelRef = ['1', 0];
  const loraList = options.useLoras && Array.isArray(options.loras) ? options.loras.slice(0, 3) : [];
  loraList.forEach((lora, idx) => {
    const id = String(80 + idx);
    graph[id] = node('LoraLoaderModelOnly', {
      model: modelRef,
      lora_name: String(lora.name || ''),
      strength_model: clampNumber(lora.strength, 1, -2, 2)
    });
    modelRef = [id, 0];
  });

  graph['5'] = node('ModelAttentionBackend', { model: modelRef, attention });
  graph['6'] = node('ModelSamplingFlux', { model: ['5', 0], max_shift: maxShift, base_shift: baseShift, width, height });
  graph['7'] = node('BasicScheduler', { model: ['6', 0], scheduler, steps, denoise: 1 });
  graph['8'] = sampler === 'lcm'
    ? node('SamplerLCM', { s_noise: 1.02, s_noise_end: 1.0, noise_clip_std: 0.0 })
    : node('KSamplerSelect', { sampler_name: 'euler' });
  graph['9'] = node('RandomNoise', { noise_seed: seed });

  if (mode === 'text') {
    graph['4'] = node('CLIPTextEncode', { clip: ['2', 0], text: prompt });
    graph['10'] = node('BasicGuider', { model: ['6', 0], conditioning: ['4', 0] });
    graph['11'] = node('EmptyLatentImage', { width, height, batch_size: 1 });
    graph['12'] = node('SamplerCustomAdvanced', {
      noise: ['9', 0],
      guider: ['10', 0],
      sampler: ['8', 0],
      sigmas: ['7', 0],
      latent_image: ['11', 0]
    });
    graph['13'] = node('VAEDecode', { samples: ['12', 0], vae: ['3', 0] });
    graph['14'] = node('SaveImage', { images: ['13', 0], filename_prefix: prefix });
  } else if (mode === 'image') {
    const editNode = { clip: ['2', 0], vae: ['3', 0], prompt };
    images.slice(0, 8).forEach((file, idx) => {
      const loadId = String(20 + idx * 2);
      const joinId = String(21 + idx * 2);
      graph[loadId] = node('LoadImage', { image: file });
      graph[joinId] = node('JoinImageWithAlpha', { image: [loadId, 0], alpha: [loadId, 1] });
      editNode[`images.image_${idx + 1}`] = [joinId, 0];
    });
    graph['4'] = node('TextEncodeMingImageEdit', editNode);
    graph['10'] = node('BasicGuider', { model: ['6', 0], conditioning: ['4', 0] });
    graph['11'] = node('EmptyLatentImage', { width, height, batch_size: 1 });
    graph['12'] = node('SamplerCustomAdvanced', {
      noise: ['9', 0],
      guider: ['10', 0],
      sampler: ['8', 0],
      sigmas: ['7', 0],
      latent_image: ['11', 0]
    });
    graph['13'] = node('VAEDecode', { samples: ['12', 0], vae: ['3', 0] });
    graph['14'] = node('SaveImage', { images: ['13', 0], filename_prefix: prefix });
  } else {
    // Design Layer: keep spatial dimensions matched & decode frames independently via LatentCutToBatch(dim="t").
    graph['20'] = node('LoadImage', { image: images[0] });
    graph['21'] = node('ImageScale', { image: ['20', 0], upscale_method: 'lanczos', width, height, crop: 'disabled' });
    graph['4'] = node('TextEncodeMingImageEdit', { clip: ['2', 0], vae: ['3', 0], prompt, 'images.image_1': ['21', 0] });
    graph['4n'] = node('CLIPTextEncode', { clip: ['2', 0], text: String(options.negativePrompt || '').trim() });
    graph['10'] = node('CFGGuider', { model: ['6', 0], positive: ['4', 0], negative: ['4n', 0], cfg });
    graph['11'] = node('EmptyQwenImageLayeredLatentImage', { width, height, layers, batch_size: 1 });
    graph['12'] = node('SamplerCustomAdvanced', {
      noise: ['9', 0],
      guider: ['10', 0],
      sampler: ['8', 0],
      sigmas: ['7', 0],
      latent_image: ['11', 0]
    });
    graph['12b'] = node('LatentCutToBatch', { samples: ['12', 0], dim: 't', slice_size: 1 });
    graph['13'] = node('VAEDecode', { samples: ['12b', 0], vae: ['3', 0] });
    graph['14'] = node('SaveImage', { images: ['13', 0], filename_prefix: prefix });
  }

  return {
    graph,
    seed,
    width,
    height,
    mode,
    sampler,
    scheduler,
    steps,
    cfg,
    baseShift,
    maxShift,
    attention,
    layers: mode === 'layer' ? layers : 0,
    guider: mode === 'layer' ? 'CFGGuider' : 'BasicGuider'
  };
}

// Pure-Node PNG RGBA inspector (no native deps) so RGB PNGs are never mislabeled as transparent.
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function readPngBuffer(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(sig)) {
    throw new Error('유효한 PNG 파일이 아닙니다.');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  let interlace = 0;
  const idatParts = [];
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) break;
    if (type === 'IHDR' && length >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf.readUInt8(dataStart + 8);
      colorType = buf.readUInt8(dataStart + 9);
      interlace = buf.readUInt8(dataStart + 12);
    } else if (type === 'IDAT') {
      idatParts.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  const hasAlphaChannel = colorType === 6 || colorType === 4;
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const bytesPerChannel = bitDepth === 16 ? 2 : 1;
  const bpp = channels * bytesPerChannel;
  const result = {
    width,
    height,
    bitDepth,
    colorType,
    colorMode: colorType === 6 ? 'RGBA' : colorType === 2 ? 'RGB' : colorType === 4 ? 'LA' : colorType === 3 ? 'P' : 'L',
    hasAlphaChannel,
    isTransparent: false,
    alphaMin: hasAlphaChannel ? 255 : null,
    alphaMax: hasAlphaChannel ? 255 : null,
    transparentRatio: 0,
    pixels: null
  };
  if (interlace !== 0 || (bitDepth !== 8 && bitDepth !== 16) || !idatParts.length || ![6, 4, 2].includes(colorType)) {
    return result;
  }
  if (!width || !height || width * height > 67108864) {
    throw new Error(`유효하지 않거나 허용 크기(64MP)를 초과한 PNG 해상도입니다: ${width}x${height}`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = width * bpp;
  const expectedRawBytes = height * (stride + 1);
  if (raw.length < expectedRawBytes) {
    throw new Error(`손상되거나 잘린 PNG IDAT 스트림입니다 (${raw.length} < ${expectedRawBytes}).`);
  }
  const pixels = new Uint8Array(width * height * 4);
  let prevRow = new Uint8Array(stride);
  let alphaMin = 255;
  let alphaMax = 0;
  let transparentCount = 0;
  const totalPixels = Math.max(1, width * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const currRow = new Uint8Array(stride);
    for (let x = 0; x < stride; x += 1) {
      const byte = raw[rowStart + 1 + x];
      const left = x >= bpp ? currRow[x - bpp] : 0;
      const up = prevRow[x];
      const upLeft = x >= bpp ? prevRow[x - bpp] : 0;
      if (filter === 0) currRow[x] = byte;
      else if (filter === 1) currRow[x] = (byte + left) & 0xff;
      else if (filter === 2) currRow[x] = (byte + up) & 0xff;
      else if (filter === 3) currRow[x] = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) currRow[x] = (byte + paethPredictor(left, up, upLeft)) & 0xff;
      else currRow[x] = byte;
    }
    for (let px = 0; px < width; px += 1) {
      const dst = (y * width + px) * 4;
      const src = px * bpp;
      if (colorType === 4) {
        const gray = currRow[src];
        pixels[dst] = gray;
        pixels[dst + 1] = gray;
        pixels[dst + 2] = gray;
        const alpha = currRow[src + bytesPerChannel];
        pixels[dst + 3] = alpha;
        if (alpha < alphaMin) alphaMin = alpha;
        if (alpha > alphaMax) alphaMax = alpha;
        if (alpha < 250) transparentCount += 1;
      } else {
        pixels[dst] = currRow[src];
        pixels[dst + 1] = currRow[src + bytesPerChannel];
        pixels[dst + 2] = currRow[src + bytesPerChannel * 2];
        const alpha = hasAlphaChannel ? currRow[src + bytesPerChannel * 3] : 255;
        pixels[dst + 3] = alpha;
        if (hasAlphaChannel) {
          if (alpha < alphaMin) alphaMin = alpha;
          if (alpha > alphaMax) alphaMax = alpha;
          if (alpha < 250) transparentCount += 1;
        }
      }
    }
    prevRow = currRow;
  }

  result.pixels = pixels;
  if (hasAlphaChannel) {
    result.alphaMin = alphaMin;
    result.alphaMax = alphaMax;
    result.transparentRatio = Number((transparentCount / totalPixels).toFixed(4));
    result.isTransparent = transparentCount > 0 && alphaMin < 250 && result.transparentRatio >= 0.005;
  }
  return result;
}

function inspectPngRgba(filePath, includePixels = false) {
  const buf = fs.readFileSync(filePath);
  const parsed = readPngBuffer(buf);
  if (!includePixels) parsed.pixels = null;
  return { filePath, ...parsed };
}

function verifyLayeredExports(filePaths, expectedLayers = null) {
  const paths = Array.isArray(filePaths) ? filePaths.filter(Boolean) : [];
  if (!paths.length) return { ok: false, reason: 'no-files', frames: [] };
  const decoded = paths.map(p => inspectPngRgba(p, true));
  const composite = decoded[0];
  const layers = decoded.slice(1);
  const orderValid = expectedLayers == null || layers.length === Number(expectedLayers);
  const w = composite.width;
  const h = composite.height;
  const dimensionsValid = Boolean(composite.pixels && w > 0 && h > 0 && layers.every(l => l.pixels && l.width === w && l.height === h));
  let recompositeMae = null;
  if (dimensionsValid && layers.length >= 1) {
    const n = w * h;
    const canvas = new Float32Array(n * 4);
    // Stack layers back-to-front (Layer N background ... Layer 1 front-most)
    for (let li = layers.length - 1; li >= 0; li -= 1) {
      const lp = layers[li].pixels;
      for (let i = 0; i < n; i += 1) {
        const idx = i * 4;
        const sa = lp[idx + 3] / 255;
        const da = canvas[idx + 3] / 255;
        const outA = sa + da * (1 - sa);
        if (outA > 1e-6) {
          canvas[idx] = (lp[idx] * sa + canvas[idx] * da * (1 - sa)) / outA;
          canvas[idx + 1] = (lp[idx + 1] * sa + canvas[idx + 1] * da * (1 - sa)) / outA;
          canvas[idx + 2] = (lp[idx + 2] * sa + canvas[idx + 2] * da * (1 - sa)) / outA;
          canvas[idx + 3] = outA * 255;
        }
      }
    }
    let absSum = 0;
    for (let i = 0; i < n; i += 1) {
      const idx = i * 4;
      absSum += Math.abs(composite.pixels[idx] - canvas[idx]);
      absSum += Math.abs(composite.pixels[idx + 1] - canvas[idx + 1]);
      absSum += Math.abs(composite.pixels[idx + 2] - canvas[idx + 2]);
    }
    recompositeMae = Number((absSum / (n * 3)).toFixed(2));
  }
  const summarize = ({ pixels, ...rest }) => rest;
  return {
    ok: orderValid && dimensionsValid && recompositeMae !== null && decoded.every(d => d.hasAlphaChannel),
    composite: summarize(composite),
    layers: layers.map((l, idx) => ({ index: idx + 1, ...summarize(l) })),
    layerCount: layers.length,
    expectedLayers,
    orderValid,
    dimensionsValid,
    transparentLayerCount: layers.filter(l => l.isTransparent).length,
    recompositeMae
  };
}

module.exports = {
  files,
  layerFiles,
  RGBA_PREFIX,
  applyTransparentPrefix,
  parseDimensions,
  resolveTextEncoder,
  build,
  readPngBuffer,
  inspectPngRgba,
  verifyLayeredExports
};
