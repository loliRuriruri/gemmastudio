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

function alignDim(v, minDim = 16, maxDim = 1024, stepAlign = 16) {
  return Math.max(minDim, Math.min(maxDim, Math.round(v / stepAlign) * stepAlign));
}

function planLayerCanvas(origW, origH, options = {}) {
  const stepAlign = Math.max(8, Math.round(clampNumber(options.stepAlign, 16, 8, 64)));
  const minDim = Math.max(stepAlign, 64);
  const longEdgeRaw = Number(options.longEdge ?? 1024);
  const longEdge = [512, 768, 1024].includes(longEdgeRaw)
    ? longEdgeRaw
    : alignDim(clampNumber(longEdgeRaw, 1024, 256, 1024), 256, 1024, stepAlign);
  const keepAspect = options.keepAspect !== false;
  const wIn = Number(origW);
  const hIn = Number(origH);

  if (!keepAspect || !Number.isFinite(wIn) || !Number.isFinite(hIn) || wIn <= 0 || hIn <= 0) {
    const parsed = parseDimensions(options.explicitSize || `${longEdge}x${longEdge}`, 'layer');
    return {
      originalWidth: Number.isFinite(wIn) && wIn > 0 ? Math.round(wIn) : null,
      originalHeight: Number.isFinite(hIn) && hIn > 0 ? Math.round(hIn) : null,
      longEdge,
      keepAspect: false,
      aspectPreserved: Number.isFinite(wIn) && Number.isFinite(hIn) && wIn > 0 && hIn > 0
        ? Math.abs((wIn / hIn) - (parsed.width / parsed.height)) < 0.02
        : false,
      scaledWidth: parsed.width,
      scaledHeight: parsed.height,
      modelWidth: parsed.width,
      modelHeight: parsed.height,
      padLeft: 0,
      padTop: 0,
      padRight: 0,
      padBottom: 0,
      needsPad: false,
      stepAlign,
      coordRestore: {
        cropBoxPx: [0, 0, parsed.width, parsed.height],
        normContentBox: [0, 0, 1, 1]
      }
    };
  }

  const scale = longEdge / Math.max(wIn, hIn);
  const scaledW = Math.max(minDim, Math.min(longEdge, Math.round(wIn * scale)));
  const scaledH = Math.max(minDim, Math.min(longEdge, Math.round(hIn * scale)));
  const modelWidth = Math.min(1024, Math.max(minDim, Math.ceil(scaledW / stepAlign) * stepAlign));
  const modelHeight = Math.min(1024, Math.max(minDim, Math.ceil(scaledH / stepAlign) * stepAlign));
  const padRight = Math.max(0, modelWidth - scaledW);
  const padBottom = Math.max(0, modelHeight - scaledH);
  return {
    originalWidth: Math.round(wIn),
    originalHeight: Math.round(hIn),
    longEdge,
    keepAspect: true,
    aspectPreserved: true,
    scaledWidth: scaledW,
    scaledHeight: scaledH,
    modelWidth,
    modelHeight,
    padLeft: 0,
    padTop: 0,
    padRight,
    padBottom,
    needsPad: padRight > 0 || padBottom > 0,
    stepAlign,
    coordRestore: {
      scaleX: Number((scaledW / wIn).toFixed(6)),
      scaleY: Number((scaledH / hIn).toFixed(6)),
      cropBoxPx: [0, 0, scaledW, scaledH],
      normContentBox: [
        0,
        0,
        Number((scaledW / modelWidth).toFixed(4)),
        Number((scaledH / modelHeight).toFixed(4))
      ]
    }
  };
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
  return { width: alignDim(wNum, minDim, maxDim, stepAlign), height: alignDim(hNum, minDim, maxDim, stepAlign) };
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
  const layerPlan = mode === 'layer'
    ? (options.layerPlan && Number(options.layerPlan.modelWidth) > 0
      ? options.layerPlan
      : (options.sourceDimensions?.width > 0 && options.sourceDimensions?.height > 0
        ? planLayerCanvas(options.sourceDimensions.width, options.sourceDimensions.height, {
          longEdge: options.layerLongEdge ?? 1024,
          keepAspect: options.layerKeepAspect !== false,
          explicitSize: options.size
        })
        : null))
    : null;
  const { width, height } = layerPlan
    ? { width: layerPlan.modelWidth, height: layerPlan.modelHeight }
    : parseDimensions(options.size, mode);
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
    if (options.layerPrePadded === true) {
      graph['4'] = node('TextEncodeMingImageEdit', { clip: ['2', 0], vae: ['3', 0], prompt, 'images.image_1': ['20', 0] });
    } else {
      graph['21'] = node('ImageScale', { image: ['20', 0], upscale_method: 'lanczos', width, height, crop: 'disabled' });
      graph['4'] = node('TextEncodeMingImageEdit', { clip: ['2', 0], vae: ['3', 0], prompt, 'images.image_1': ['21', 0] });
    }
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
    guider: mode === 'layer' ? 'CFGGuider' : 'BasicGuider',
    ...(layerPlan ? { layerPlan } : {})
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

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePngRgba(width, height, rgba) {
  const w = Math.max(1, Math.round(Number(width)));
  const h = Math.max(1, Math.round(Number(height)));
  const stride = w * 4;
  if (!rgba || rgba.length < w * h * 4) throw new Error('RGBA 픽셀 버퍼 크기가 부족합니다.');
  const raw = Buffer.allocUnsafe(h * (1 + stride));
  for (let y = 0; y < h; y += 1) {
    const dst = y * (1 + stride);
    raw[dst] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, dst + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function cropRgbaPixels(pixels, srcW, srcH, cropX, cropY, cropW, cropH) {
  const x0 = Math.max(0, Math.min(srcW - 1, Math.round(cropX)));
  const y0 = Math.max(0, Math.min(srcH - 1, Math.round(cropY)));
  const w = Math.max(1, Math.min(srcW - x0, Math.round(cropW)));
  const h = Math.max(1, Math.min(srcH - y0, Math.round(cropH)));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const srcStart = ((y0 + y) * srcW + x0) * 4;
    out.set(pixels.subarray(srcStart, srcStart + w * 4), y * w * 4);
  }
  return { width: w, height: h, pixels: out };
}

function padRgbaCanvas(pixels, srcW, srcH, targetW, targetH) {
  const w = Math.max(srcW, Math.round(targetW));
  const h = Math.max(srcH, Math.round(targetH));
  const out = new Uint8Array(w * h * 4); // Zero-initialized => transparent black outside scaled content.
  for (let y = 0; y < srcH; y += 1) {
    const srcStart = y * srcW * 4;
    out.set(pixels.subarray(srcStart, srcStart + srcW * 4), y * w * 4);
  }
  return { width: w, height: h, pixels: out };
}

function cropPngFileInPlace(filePath, cropX, cropY, cropW, cropH) {
  const decoded = inspectPngRgba(filePath, true);
  if (!decoded.pixels || (decoded.width === cropW && decoded.height === cropH && cropX === 0 && cropY === 0)) {
    return { width: decoded.width, height: decoded.height, cropped: false };
  }
  const cropped = cropRgbaPixels(decoded.pixels, decoded.width, decoded.height, cropX, cropY, cropW, cropH);
  fs.writeFileSync(filePath, writePngRgba(cropped.width, cropped.height, cropped.pixels));
  return { width: cropped.width, height: cropped.height, cropped: true };
}

function computeLayerBbox(rgbaPixels, width, height, alphaThreshold = 8) {
  if (!rgbaPixels || !width || !height) return { empty: true, bboxPx: null, bboxNormalized: null };
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgbaPixels[(y * width + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return { empty: true, bboxPx: null, bboxNormalized: null };
  return {
    empty: false,
    bboxPx: [minX, minY, maxX + 1, maxY + 1],
    bboxNormalized: [
      Number((minX / width).toFixed(4)),
      Number((minY / height).toFixed(4)),
      Number(((maxX + 1) / width).toFixed(4)),
      Number(((maxY + 1) / height).toFixed(4))
    ]
  };
}

function recompositeLayerPixels(layerBuffers, width, height) {
  const n = width * height;
  const accum = new Float32Array(n * 4);
  // Stack back-to-front (Layer N background ... Layer 1 front-most).
  for (let li = layerBuffers.length - 1; li >= 0; li -= 1) {
    const lp = layerBuffers[li];
    if (!lp || lp.length < n * 4) continue;
    for (let i = 0; i < n; i += 1) {
      const idx = i * 4;
      const sa = lp[idx + 3] / 255;
      const da = accum[idx + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA > 1e-6) {
        accum[idx] = (lp[idx] * sa + accum[idx] * da * (1 - sa)) / outA;
        accum[idx + 1] = (lp[idx + 1] * sa + accum[idx + 1] * da * (1 - sa)) / outA;
        accum[idx + 2] = (lp[idx + 2] * sa + accum[idx + 2] * da * (1 - sa)) / outA;
        accum[idx + 3] = outA * 255;
      }
    }
  }
  const pixels = new Uint8Array(n * 4);
  for (let i = 0; i < accum.length; i += 1) {
    pixels[i] = Math.max(0, Math.min(255, Math.round(accum[i])));
  }
  return { accum, pixels };
}

function computeMaeRgb(pixelsA, pixelsB, pixelCount) {
  if (!pixelsA || !pixelsB || !pixelCount) return null;
  let absSum = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    absSum += Math.abs(pixelsA[idx] - pixelsB[idx]);
    absSum += Math.abs(pixelsA[idx + 1] - pixelsB[idx + 1]);
    absSum += Math.abs(pixelsA[idx + 2] - pixelsB[idx + 2]);
  }
  return Number((absSum / (pixelCount * 3)).toFixed(2));
}

function verifyLayeredExports(filePaths, expectedLayers = null, options = {}) {
  const paths = Array.isArray(filePaths) ? filePaths.filter(Boolean) : [];
  if (!paths.length) return { ok: false, reason: 'no-files', frames: [], warnings: ['분해 결과 파일이 없습니다.'] };
  const decoded = paths.map(p => inspectPngRgba(p, true));
  const composite = decoded[0];
  const layers = decoded.slice(1);
  const orderValid = expectedLayers == null || layers.length === Number(expectedLayers);
  const w = composite.width;
  const h = composite.height;
  const dimensionsValid = Boolean(composite.pixels && w > 0 && h > 0 && layers.every(l => l.pixels && l.width === w && l.height === h));
  const allHasAlpha = decoded.every(d => d.hasAlphaChannel);
  let recompositeMae = null;
  let recompositePixels = null;
  let sourceFidelityMae = null;
  if (dimensionsValid && layers.length >= 1) {
    const recomp = recompositeLayerPixels(layers.map(l => l.pixels), w, h);
    recompositePixels = recomp.pixels;
    recompositeMae = computeMaeRgb(composite.pixels, recomp.accum, w * h);
  }
  if (dimensionsValid && options.sourceRefPath && fs.existsSync(options.sourceRefPath)) {
    try {
      const refPng = inspectPngRgba(options.sourceRefPath, true);
      if (refPng.pixels && refPng.width === w && refPng.height === h) {
        sourceFidelityMae = computeMaeRgb(composite.pixels, refPng.pixels, w * h);
      }
    } catch {}
  } else if (dimensionsValid && options.sourceRefPixels && options.sourceRefPixels.length >= w * h * 4) {
    sourceFidelityMae = computeMaeRgb(composite.pixels, options.sourceRefPixels, w * h);
  }
  const transparentLayerCount = layers.filter(l => l.isTransparent).length;
  const warnings = [];
  if (!orderValid) warnings.push(`레이어 수 불일치: 예상 ${expectedLayers}개 중 ${layers.length}개만 수신되었습니다.`);
  if (!allHasAlpha) warnings.push('알파 채널 검증 실패: 일부 레이어가 RGB 불투명 포맷입니다.');
  if (layers.length > 1 && transparentLayerCount === 0) warnings.push('투명 배경이 감지된 레이어가 없습니다.');
  if (!dimensionsValid) warnings.push('레이어 간 해상도가 일치하지 않습니다.');

  const summarize = ({ pixels, ...rest }) => rest;
  const layerSummaries = layers.map((l, idx) => ({
    index: idx + 1,
    ...summarize(l),
    ...computeLayerBbox(l.pixels, l.width, l.height)
  }));
  const recompositeInfo = recompositePixels
    ? (() => {
      let minA = 255;
      let maxA = 0;
      let tr = 0;
      for (let i = 3; i < recompositePixels.length; i += 4) {
        const a = recompositePixels[i];
        if (a < minA) minA = a;
        if (a > maxA) maxA = a;
        if (a < 250) tr += 1;
      }
      const ratio = Number((tr / Math.max(1, w * h)).toFixed(4));
      return {
        width: w,
        height: h,
        bitDepth: 8,
        colorType: 6,
        colorMode: 'RGBA',
        hasAlphaChannel: true,
        isTransparent: tr > 0 && minA < 250 && ratio >= 0.005,
        alphaMin: minA,
        alphaMax: maxA,
        transparentRatio: ratio
      };
    })()
    : null;
  const result = {
    ok: orderValid && dimensionsValid && recompositeMae !== null && allHasAlpha,
    composite: summarize(composite),
    recompositeInfo,
    layers: layerSummaries,
    layerCount: layers.length,
    expectedLayers,
    orderValid,
    dimensionsValid,
    allHasAlpha,
    transparentLayerCount,
    recompositeMae,
    sourceFidelityMae,
    warnings
  };
  if (options.returnRecompositeBuffer === true && recompositePixels) {
    result.recompositePngBuffer = writePngRgba(w, h, recompositePixels);
  }
  return result;
}

function buildLayeredManifest({ compositeItem, actualRecompositeItem, layerItems, verification, layerPlan, prompt }) {
  return {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    prompt: String(prompt || ''),
    sourceImage: layerPlan ? {
      originalWidth: layerPlan.originalWidth ?? null,
      originalHeight: layerPlan.originalHeight ?? null,
      workingWidth: layerPlan.scaledWidth ?? compositeItem?.alphaInfo?.width ?? null,
      workingHeight: layerPlan.scaledHeight ?? compositeItem?.alphaInfo?.height ?? null,
      modelWidth: layerPlan.modelWidth ?? null,
      modelHeight: layerPlan.modelHeight ?? null,
      aspectPreserved: layerPlan.aspectPreserved !== false,
      padding: { right: layerPlan.padRight || 0, bottom: layerPlan.padBottom || 0 },
      coordRestore: layerPlan.coordRestore || null
    } : null,
    generatedComposite: compositeItem ? {
      filename: compositeItem.name || 'composite.png',
      role: 'generated_composite',
      note: '모델이 직접 디코딩한 기준 합성본 (프레임 0)',
      width: verification?.composite?.width || compositeItem.alphaInfo?.width || null,
      height: verification?.composite?.height || compositeItem.alphaInfo?.height || null,
      alphaChannel: Boolean(verification?.composite?.hasAlphaChannel),
      isTransparent: Boolean(verification?.composite?.isTransparent),
      transparentRatio: verification?.composite?.transparentRatio ?? null
    } : null,
    actualRecomposite: actualRecompositeItem ? {
      filename: actualRecompositeItem.name || 'recomposite.png',
      role: 'actual_recomposite',
      note: '분해된 L1..LN 레이어를 Alpha-Over로 실제 재합성한 이미지',
      width: verification?.recompositeInfo?.width || verification?.composite?.width || null,
      height: verification?.recompositeInfo?.height || verification?.composite?.height || null,
      alphaChannel: true,
      isTransparent: Boolean(verification?.recompositeInfo?.isTransparent),
      transparentRatio: verification?.recompositeInfo?.transparentRatio ?? null
    } : null,
    metrics: {
      recompositeMae: verification?.recompositeMae ?? null,
      recompositeMaeNote: '분해 레이어 L1..LN 재합성 대비 모델 기준 합성본 오차 (자가 일관성)',
      sourceFidelityMae: verification?.sourceFidelityMae ?? null,
      sourceFidelityMaeNote: '모델 기준 합성본 대비 비율 보존 입력 이미지 오차 (원본 충실도)',
      expectedLayers: verification?.expectedLayers ?? null,
      actualLayers: verification?.layerCount ?? layerItems.length,
      layerCountMatch: verification?.orderValid !== false,
      allHasAlpha: verification?.allHasAlpha !== false,
      transparentLayerCount: verification?.transparentLayerCount ?? 0,
      warnings: Array.isArray(verification?.warnings) ? verification.warnings : []
    },
    layers: (layerItems || []).map((entry, idx) => {
      const vLayer = verification?.layers?.[idx] || entry.alphaInfo || {};
      return {
        index: idx + 1,
        order: idx + 1,
        name: entry.layerRole || `layer_${idx + 1}`,
        filename: entry.name || `layer_${String(idx + 1).padStart(2, '0')}.png`,
        width: vLayer.width || null,
        height: vLayer.height || null,
        alphaChannel: Boolean(vLayer.hasAlphaChannel),
        colorType: vLayer.colorType ?? null,
        colorMode: vLayer.colorMode || null,
        isTransparent: Boolean(vLayer.isTransparent),
        transparentRatio: vLayer.transparentRatio ?? null,
        bboxPx: vLayer.bboxPx || null,
        bboxNormalized: vLayer.bboxNormalized || null
      };
    })
  };
}

function buildZipBuffer(entries = []) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  for (const rawEntry of entries) {
    const name = String(rawEntry?.name || 'file.bin').replace(/^[/\\]+/, '');
    const data = Buffer.isBuffer(rawEntry?.data) ? rawEntry.data : Buffer.from(rawEntry?.data || '');
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data);
    const useStore = compressed.length >= data.length;
    const body = useStore ? data : compressed;
    const method = useStore ? 0 : 8;
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32BE(0x504b0304, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(body.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localChunks.push(localHeader, nameBuf, body);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32BE(0x504b0102, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(body.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralChunks.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32BE(0x504b0506, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localChunks, centralBuf, eocd]);
}

module.exports = {
  files,
  layerFiles,
  RGBA_PREFIX,
  applyTransparentPrefix,
  planLayerCanvas,
  parseDimensions,
  resolveTextEncoder,
  build,
  readPngBuffer,
  inspectPngRgba,
  writePngRgba,
  cropRgbaPixels,
  padRgbaCanvas,
  cropPngFileInPlace,
  computeLayerBbox,
  recompositeLayerPixels,
  verifyLayeredExports,
  buildLayeredManifest,
  buildZipBuffer
};
