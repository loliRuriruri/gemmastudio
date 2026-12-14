/*
 * GemmaStudio local metadata parser.
 *
 * Original code. No ExifReader (MPL-2.0), exiftool (GPL), ffmpeg, or React
 * dropzone code is included. n0va39/ComfyUI-EXIF-viewer v0.1.5 (MIT) was
 * consulted for the public stealth-PNG signature strings and column-major
 * LSB scan order. That Python is not copied here.
 *
 * Reads bytes only. It never writes the source file and never fetches a URL.
 * Caps: image 64MB, text chunk 2MB, JSON 4MB, zlib text 4MB, stealth image
 * 2 megapixels, analysis deadline 8s. Seeds stay strings, including 0 and
 * integers above Number.MAX_SAFE_INTEGER.
 */
(function (root) {
  'use strict';

  const LIMITS = {
    maxImageBytes: 64 * 1024 * 1024,
    maxTextBytes: 2 * 1024 * 1024,
    maxJsonBytes: 4 * 1024 * 1024,
    maxInflateBytes: 4 * 1024 * 1024,
    maxStealthPixels: 2 * 1024 * 1024,
    maxStealthInflate: 32 * 1024 * 1024,
    maxTags: 400,
    maxExifIfds: 24,
    maxExifValueBytes: 64 * 1024,
    maxExifTotalBytes: 2 * 1024 * 1024,
    maxChunks: 4000,
    deadlineMs: 8000,
    displayText: 64 * 1024
  };

  const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const SAMPLER_TYPES = new Set(['KSampler', 'KSamplerAdvanced', 'SamplerCustom', 'KSamplerSelect', 'LanPaint_KSampler']);
  const CORE_NODES = new Set([
    'KSampler', 'KSamplerAdvanced', 'KSamplerSelect', 'SamplerCustom', 'SamplerCustomAdvanced',
    'LanPaint_KSampler', 'BasicScheduler', 'BasicGuider', 'RandomNoise', 'CFGGuider',
    'CheckpointLoaderSimple', 'CheckpointLoader', 'UNETLoader', 'UnetLoaderGGUF', 'VAELoader',
    'CLIPLoader', 'DualCLIPLoader', 'TripleCLIPLoader', 'CLIPTextEncode', 'CLIPTextEncodeSDXL',
    'CLIPTextEncodeSDXLRefiner', 'CLIPTextEncodeFlux', 'LoraLoader', 'LoraLoaderModelOnly',
    'VAEDecode', 'VAEEncode', 'EmptyLatentImage', 'EmptySD3LatentImage', 'SaveImage', 'PreviewImage',
    'LoadImage', 'ImageScale', 'ControlNetLoader', 'ControlNetApply', 'ControlNetApplyAdvanced',
    'CLIPSetLastLayer', 'ModelSamplingDiscrete', 'ModelSamplingAuraFlow', 'Krea2EditModelPatch',
    'Krea2EditGroundedEncode', 'ConditioningCombine', 'ConditioningSetArea', 'LatentUpscale',
    'ImageUpscaleWithModel', 'UpscaleModelLoader', 'Note', 'Reroute', 'PrimitiveNode'
  ]);

  function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    throw new Error('분석할 바이트가 없습니다.');
  }

  function viewAt(bytes, offset, length) {
    return new DataView(bytes.buffer, bytes.byteOffset + offset, length);
  }

  function u16be(bytes, offset) { return viewAt(bytes, offset, 2).getUint16(0); }
  function u16le(bytes, offset) { return viewAt(bytes, offset, 2).getUint16(0, true); }
  function u32be(bytes, offset) { return viewAt(bytes, offset, 4).getUint32(0); }
  function u32le(bytes, offset) { return viewAt(bytes, offset, 4).getUint32(0, true); }

  function ascii(bytes, offset, length) {
    let out = '';
    const end = Math.min(bytes.length, offset + length);
    for (let i = offset; i < end; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function decodeUtf8(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return new TextDecoder('latin1').decode(bytes); }
  }

  function clipText(text) {
    const value = String(text || '');
    if (value.length <= LIMITS.displayText) return { text: value, clipped: false, length: value.length };
    return { text: value.slice(0, LIMITS.displayText), clipped: true, length: value.length };
  }

  function checkDeadline(deadline) {
    if (deadline && Date.now() > deadline) {
      const error = new Error('분석 시간이 제한을 넘었습니다.');
      error.code = 'timeout';
      throw error;
    }
  }

  async function defaultInflate(data, cap, format) {
    if (typeof DecompressionStream !== 'function') throw new Error('이 환경에는 압축 해제가 없습니다.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream(format || 'deflate'));
    const reader = stream.getReader();
    const parts = [];
    let total = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        total += step.value.length;
        if (total > cap) {
          await reader.cancel();
          throw new Error('압축 해제 용량 제한');
        }
        parts.push(step.value);
      }
    } catch (error) {
      if (String(error && error.message) === '압축 해제 용량 제한') throw error;
      throw new Error('압축 데이터를 풀지 못했습니다.');
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  }

  function quoteUnsafeIntegers(text) {
    let out = '';
    let inString = false;
    let escaped = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        out += ch;
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; out += ch; continue; }
      if (ch === '-' || (ch >= '0' && ch <= '9')) {
        let j = i;
        if (text[j] === '-') j += 1;
        const start = j;
        while (j < text.length && text[j] >= '0' && text[j] <= '9') j += 1;
        const next = text[j];
        const digits = j - start;
        if (digits >= 16 && next !== '.' && next !== 'e' && next !== 'E') {
          out += '"' + text.slice(i, j) + '"';
          i = j - 1;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  function parseJson(text, warnings, label) {
    const raw = String(text || '');
    if (!raw.trim()) return null;
    if (raw.length > LIMITS.maxJsonBytes) {
      warnings.push((label || 'JSON') + '이 4MB를 넘어 해석하지 않았습니다.');
      return { unparsed: true, text: clipText(raw).text, length: raw.length };
    }
    try {
      const value = JSON.parse(quoteUnsafeIntegers(raw));
      if (!value || typeof value !== 'object') return { unparsed: true, text: clipText(raw).text, length: raw.length };
      return value;
    } catch (error) {
      warnings.push((label || 'JSON') + '을 읽지 못했습니다.');
      return { unparsed: true, text: clipText(raw).text, length: raw.length, error: String(error && error.message || error) };
    }
  }

  function seedString(value) {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'bigint') return value.toString();
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return '';
      if (Number.isSafeInteger(value)) return String(value);
      return '';
    }
    return String(value);
  }

  function isLink(value) {
    return Array.isArray(value) && value.length >= 2 && (typeof value[0] === 'string' || typeof value[0] === 'number');
  }

  function linkId(value) {
    return isLink(value) ? String(value[0]) : '';
  }

  function own(object) {
    if (!object || typeof object !== 'object') return [];
    return Object.keys(object).filter(key => key !== '__proto__' && key !== 'constructor' && key !== 'prototype');
  }

  function isApiPrompt(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.unparsed) return false;
    const keys = own(value);
    if (!keys.length) return false;
    let hits = 0;
    for (const key of keys) {
      const node = value[key];
      if (node && typeof node === 'object' && typeof node.class_type === 'string') hits += 1;
    }
    return hits > 0;
  }

  function isUiWorkflow(value) {
    return Boolean(value && typeof value === 'object' && !value.unparsed && Array.isArray(value.nodes));
  }

  function nodeText(node) {
    const inputs = node && node.inputs || {};
    const parts = [];
    for (const key of ['text', 'text_g', 'text_l', 'prompt']) {
      if (typeof inputs[key] === 'string' && inputs[key].trim()) parts.push(inputs[key]);
    }
    return parts.join('\n');
  }

  function pushResource(list, item) {
    if (!item || !item.name) return;
    const name = String(item.name);
    const key = item.kind + '|' + name + '|' + (item.used ? '1' : '0');
    if (list.some(entry => entry.kind + '|' + entry.name + '|' + (entry.used ? '1' : '0') === key)) return;
    list.push({ kind: item.kind, name, strength: item.strength == null ? '' : String(item.strength), used: Boolean(item.used), nodeId: item.nodeId || '' });
  }

  function resourceFromNode(node, id, used) {
    const type = String(node && node.class_type || '');
    const inputs = node && node.inputs || {};
    if (/CheckpointLoader/i.test(type) && inputs.ckpt_name) return { kind: 'checkpoint', name: inputs.ckpt_name, used, nodeId: id };
    if (/UNETLoader|UnetLoader/i.test(type) && (inputs.unet_name || inputs.model_name)) return { kind: 'unet', name: inputs.unet_name || inputs.model_name, used, nodeId: id };
    if (/VAELoader/i.test(type) && inputs.vae_name) return { kind: 'vae', name: inputs.vae_name, used, nodeId: id };
    if (/CLIPLoader/i.test(type) && (inputs.clip_name || inputs.clip_name1)) return { kind: 'clip', name: inputs.clip_name || inputs.clip_name1, used, nodeId: id };
    if (/ControlNetLoader/i.test(type) && inputs.control_net_name) return { kind: 'controlnet', name: inputs.control_net_name, used, nodeId: id };
    if (/LoraLoader/i.test(type) && inputs.lora_name) return { kind: 'lora', name: inputs.lora_name, strength: inputs.strength_model != null ? inputs.strength_model : inputs.strength, used, nodeId: id };
    return null;
  }

  function followModel(api, startId, resources, seen) {
    let id = startId;
    const guard = new Set();
    while (id && !guard.has(id)) {
      guard.add(id);
      const node = api[id];
      if (!node) break;
      seen.add(id);
      const found = resourceFromNode(node, id, true);
      if (found && found.kind !== 'lora') {
        pushResource(resources, found);
        if (found.kind === 'checkpoint' || found.kind === 'unet') return found.name;
      }
      if (found && found.kind === 'lora') pushResource(resources, found);
      const next = linkId(node.inputs && (node.inputs.model || node.inputs.unet));
      if (!next) break;
      id = next;
    }
    return '';
  }

  function conditioningText(api, startId, seen) {
    const parts = [];
    const guard = new Set();
    const queue = startId ? [startId] : [];
    while (queue.length && guard.size < 40) {
      const id = queue.shift();
      if (!id || guard.has(id)) continue;
      guard.add(id);
      seen.add(id);
      const node = api[id];
      if (!node) continue;
      const text = nodeText(node);
      if (text) parts.push(text);
      const inputs = node.inputs || {};
      for (const key of own(inputs)) {
        const link = inputs[key];
        if (!isLink(link)) continue;
        const next = api[linkId(link)];
        if (!next) continue;
        const type = String(next.class_type || '');
        if (/CLIPText|TextEncode|Conditioning|ControlNet|Wildcard|ShowText/i.test(type) || key === 'positive' || key === 'negative' || key === 'conditioning' || key === 'clip') {
          queue.push(linkId(link));
        }
      }
    }
    return parts.filter(Boolean).join('\n');
  }

  function analyzeApiPrompt(api) {
    const resources = [];
    const samplers = [];
    const nodeTypes = [];
    const seen = new Set();
    for (const id of own(api)) {
      const node = api[id];
      if (!node || typeof node.class_type !== 'string') continue;
      nodeTypes.push({ id, classType: node.class_type, core: CORE_NODES.has(node.class_type) });
    }
    for (const id of own(api)) {
      const node = api[id];
      if (!node || !SAMPLER_TYPES.has(node.class_type)) continue;
      const inputs = node.inputs || {};
      seen.add(id);
      let sampler = typeof inputs.sampler_name === 'string' ? inputs.sampler_name : '';
      let scheduler = typeof inputs.scheduler === 'string' ? inputs.scheduler : '';
      let steps = inputs.steps != null ? String(inputs.steps) : '';
      let cfg = inputs.cfg != null ? String(inputs.cfg) : '';
      let seed = seedString(inputs.seed != null ? inputs.seed : inputs.noise_seed);
      const selectId = linkId(inputs.sampler);
      if (selectId && api[selectId]) {
        seen.add(selectId);
        sampler = sampler || String(api[selectId].inputs && api[selectId].inputs.sampler_name || '');
      }
      const sigmaId = linkId(inputs.sigmas);
      if (sigmaId && api[sigmaId] && api[sigmaId].inputs) {
        seen.add(sigmaId);
        steps = steps || (api[sigmaId].inputs.steps != null ? String(api[sigmaId].inputs.steps) : '');
        scheduler = scheduler || String(api[sigmaId].inputs.scheduler || '');
      }
      const noiseId = linkId(inputs.noise);
      if (!seed && noiseId && api[noiseId] && api[noiseId].inputs) {
        seen.add(noiseId);
        seed = seedString(api[noiseId].inputs.noise_seed != null ? api[noiseId].inputs.noise_seed : api[noiseId].inputs.seed);
      }
      const modelId = linkId(inputs.model);
      const model = modelId ? followModel(api, modelId, resources, seen) : '';
      const positive = conditioningText(api, linkId(inputs.positive), seen);
      const negative = conditioningText(api, linkId(inputs.negative), seen);
      const latentId = linkId(inputs.latent_image);
      let width = '';
      let height = '';
      if (latentId && api[latentId] && api[latentId].inputs) {
        seen.add(latentId);
        width = api[latentId].inputs.width != null ? String(api[latentId].inputs.width) : '';
        height = api[latentId].inputs.height != null ? String(api[latentId].inputs.height) : '';
      }
      samplers.push({
        id, classType: node.class_type, seed, steps, cfg, sampler, scheduler,
        denoise: inputs.denoise != null ? String(inputs.denoise) : '',
        positive, negative, model, width, height
      });
    }
    if (samplers.length && samplers.every(item => !item.positive && !item.negative)) {
      for (const id of own(api)) {
        const node = api[id];
        if (!node || SAMPLER_TYPES.has(node.class_type)) continue;
        const title = String(node._meta && node._meta.title || '');
        const text = nodeText(node);
        if (!text) continue;
        if (/negative/i.test(title)) samplers[0].negative = samplers[0].negative || text;
        else if (/CLIPText|TextEncode/i.test(String(node.class_type || '')) || /positive|prompt/i.test(title)) samplers[0].positive = samplers[0].positive || text;
      }
    }
    if (!samplers.length) {
      for (const id of own(api)) {
        const node = api[id];
        if (!node) continue;
        const title = String(node._meta && node._meta.title || '');
        const text = nodeText(node);
        if (!text) continue;
        const negative = /negative/i.test(title);
        samplers.push({
          id, classType: node.class_type || 'CLIPTextEncode', seed: '', steps: '', cfg: '', sampler: '', scheduler: '',
          denoise: '', positive: negative ? '' : text, negative: negative ? text : '', model: '', width: '', height: ''
        });
      }
      for (const id of own(api)) {
        const node = api[id];
        if (!node || node.class_type !== 'KSampler') continue;
        const inputs = node.inputs || {};
        const slot = samplers[0] || { id, classType: 'KSampler', positive: '', negative: '', model: '', width: '', height: '' };
        slot.seed = seedString(inputs.seed);
        slot.steps = inputs.steps != null ? String(inputs.steps) : '';
        slot.cfg = inputs.cfg != null ? String(inputs.cfg) : '';
        slot.sampler = String(inputs.sampler_name || '');
        slot.scheduler = String(inputs.scheduler || '');
        if (!samplers.length) samplers.push(slot);
        if (inputs.ckpt_name) pushResource(resources, { kind: 'checkpoint', name: inputs.ckpt_name, used: true, nodeId: id });
      }
    }
    for (const id of own(api)) {
      if (seen.has(id)) continue;
      const found = resourceFromNode(api[id], id, false);
      if (found) pushResource(resources, found);
    }
    for (const id of own(api)) {
      const node = api[id];
      const clipId = linkId(node && node.inputs && node.inputs.clip);
      if (clipId && api[clipId]) {
        const found = resourceFromNode(api[clipId], clipId, seen.has(id));
        if (found) pushResource(resources, found);
      }
      const vaeId = linkId(node && node.inputs && node.inputs.vae);
      if (vaeId && api[vaeId]) {
        const found = resourceFromNode(api[vaeId], vaeId, seen.has(id));
        if (found) pushResource(resources, found);
      }
      const controlId = linkId(node && node.inputs && (node.inputs.control_net || node.inputs.controlnet));
      if (controlId && api[controlId]) {
        const found = resourceFromNode(api[controlId], controlId, seen.has(id));
        if (found) pushResource(resources, found);
      }
    }
    return { samplers, resources, nodeTypes };
  }

  function lorasInText(text) {
    const found = [];
    const pattern = /<lora:([^:>]+):([^>]+)>/gi;
    let match;
    while ((match = pattern.exec(String(text || '')))) found.push({ name: match[1].trim(), strength: match[2].trim() });
    return found;
  }

  function parseSettingLine(settings) {
    const names = ['Steps', 'Sampler', 'Schedule type', 'Schedule', 'CFG scale', 'Distilled CFG Scale', 'Seed', 'Size', 'Model hash', 'Model', 'VAE hash', 'VAE', 'Denoising strength', 'Clip skip', 'RNG', 'ENSD', 'Version', 'Hires upscaler', 'Hires upscale', 'Hires steps', 'Hires resize', 'Lora hashes', 'TI hashes', 'Hashes', 'Token merging ratio', 'Emphasis', 'Eta', 'Module'];
    const found = [];
    for (const name of names) {
      const pattern = new RegExp('(?:^|,\\s*)' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\s*', 'g');
      let match;
      while ((match = pattern.exec(settings))) found.push({ name, index: match.index, end: match.index + match[0].length });
    }
    found.sort((a, b) => a.index - b.index);
    const fields = {};
    for (let i = 0; i < found.length; i++) {
      const value = settings.slice(found[i].end, found[i + 1] ? found[i + 1].index : settings.length).replace(/,\s*$/, '').trim();
      if (fields[found[i].name] == null && value) fields[found[i].name] = value;
    }
    return fields;
  }

  function parseA1111(text) {
    const src = String(text || '').replace(/\r\n/g, '\n');
    if (!/\nSteps:\s*\d/.test(src) && !/^Steps:\s*\d/.test(src)) return null;
    let positive = src;
    let negative = '';
    let settings = '';
    const neg = src.match(/\nNegative prompt:\s*/);
    if (neg) {
      positive = src.slice(0, neg.index).trim();
      const after = src.slice(neg.index + neg[0].length);
      const stepsAt = after.search(/\nSteps:\s*/);
      if (stepsAt >= 0) {
        negative = after.slice(0, stepsAt).trim();
        settings = after.slice(stepsAt + 1);
      } else negative = after.trim();
    } else {
      const stepsAt = src.search(/(?:^|\n)Steps:\s*/);
      if (stepsAt > 0) {
        positive = src.slice(0, stepsAt).trim();
        settings = src.slice(stepsAt).replace(/^\n/, '');
      } else settings = src;
    }
    const fields = parseSettingLine(settings);
    const size = String(fields.Size || '').match(/(\d+)\s*x\s*(\d+)/i);
    return {
      kind: 'a1111',
      positive, negative, fields,
      seed: fields.Seed || '',
      steps: fields.Steps || '',
      cfg: fields['CFG scale'] || '',
      sampler: fields.Sampler || '',
      scheduler: fields['Schedule type'] || fields.Schedule || '',
      model: fields.Model || '',
      vae: fields.VAE || '',
      width: size ? size[1] : '',
      height: size ? size[2] : ''
    };
  }

  function parseGemmaParameters(text) {
    const src = String(text || '').replace(/\r\n/g, '\n');
    if (!/\[prompt\]/i.test(src) && !/^(model|sampler|seed|steps|cfg)\s*:/im.test(src)) return null;
    const fields = {};
    const lines = src.split('\n');
    let mode = '';
    const buffer = [];
    function flush() {
      if (mode === 'prompt') fields.positive = buffer.join('\n').trim();
      if (mode === 'negative') fields.negative = buffer.join('\n').trim();
      if (mode === 'memo') fields.memo = buffer.join('\n').trim();
      buffer.length = 0;
    }
    for (const line of lines) {
      if (/^\[prompt\]$/i.test(line.trim())) { flush(); mode = 'prompt'; continue; }
      if (/^\[negative\]$/i.test(line.trim())) { flush(); mode = 'negative'; continue; }
      if (/^\[memo\]$/i.test(line.trim())) { flush(); mode = 'memo'; continue; }
      const pair = line.match(/^([A-Za-z][A-Za-z0-9 _-]{0,40}):\s*(.*)$/);
      if (pair && !mode) { fields[pair[1].trim().toLowerCase()] = pair[2].trim(); continue; }
      if (mode) buffer.push(line);
    }
    flush();
    if (!fields.positive && !fields.model && !fields.seed) return null;
    const size = String(fields.size || '').match(/(\d+)\s*x\s*(\d+)/i);
    return {
      kind: 'gemma',
      positive: fields.positive || '',
      negative: fields.negative || '',
      memo: fields.memo || '',
      seed: fields.seed || '',
      steps: fields.steps || '',
      cfg: fields.cfg || '',
      sampler: fields.sampler || '',
      scheduler: fields.scheduler || '',
      model: fields.model || '',
      width: size ? size[1] : '',
      height: size ? size[2] : '',
      fields
    };
  }

  function parseNovelAi(value) {
    if (!value || value.unparsed || typeof value.prompt !== 'string' || !('uc' in value || value.sampler || value.steps)) return null;
    return {
      kind: 'novelai',
      positive: String(value.prompt || ''),
      negative: String(value.uc || value.negative_prompt || ''),
      seed: seedString(value.seed),
      steps: value.steps != null ? String(value.steps) : '',
      cfg: value.scale != null ? String(value.scale) : (value.cfg_rescale != null ? String(value.cfg_rescale) : ''),
      sampler: String(value.sampler || ''),
      scheduler: String(value.noise_schedule || ''),
      model: String(value.model || value.source || ''),
      width: value.width != null ? String(value.width) : '',
      height: value.height != null ? String(value.height) : ''
    };
  }

  function parseFooocus(value) {
    if (!value || value.unparsed) return null;
    const model = value.base_model_name || value.base_model || '';
    if (!model && !value.performance_selection) return null;
    return {
      kind: 'fooocus',
      positive: String(value.prompt || ''),
      negative: String(value.negative_prompt || ''),
      seed: seedString(value.seed),
      steps: value.steps != null ? String(value.steps) : '',
      cfg: value.guidance_scale != null ? String(value.guidance_scale) : '',
      sampler: String(value.sampler || ''),
      scheduler: String(value.scheduler || ''),
      model: String(model || ''),
      width: value.width != null ? String(value.width) : '',
      height: value.height != null ? String(value.height) : ''
    };
  }

  function parseInvoke(value) {
    if (!value || value.unparsed) return null;
    const positive = value.positive_prompt || value.prompt;
    if (!positive) return null;
    const image = value.image || {};
    return {
      kind: 'invokeai',
      positive: String(positive),
      negative: String(value.negative_prompt || ''),
      seed: seedString(value.seed),
      steps: value.steps != null ? String(value.steps) : '',
      cfg: value.cfg_scale != null ? String(value.cfg_scale) : '',
      sampler: String(value.scheduler || value.sampler || ''),
      scheduler: String(value.scheduler || ''),
      model: String(value.model || value.model_name || ''),
      width: image.width != null ? String(image.width) : '',
      height: image.height != null ? String(image.height) : ''
    };
  }

  function generationFromTexts(texts, warnings) {
    const byKey = {};
    for (const entry of texts) {
      if (byKey[entry.key] == null) byKey[entry.key] = entry.text;
    }
    const promptValue = byKey.prompt ? parseJson(byKey.prompt, warnings, 'prompt') : null;
    const workflowValue = byKey.workflow ? parseJson(byKey.workflow, warnings, 'workflow') : null;
    let api = isApiPrompt(promptValue) ? promptValue : null;
    let workflow = isUiWorkflow(workflowValue) ? workflowValue : (isUiWorkflow(promptValue) ? promptValue : null);
    if (!api && promptValue && promptValue.prompt && isApiPrompt(promptValue.prompt)) api = promptValue.prompt;
    if (!workflow && promptValue && isUiWorkflow(promptValue.workflow)) workflow = promptValue.workflow;
    if (!api || !workflow) {
      for (const entry of texts) {
        const trimmed = String(entry.text || '').trim();
        if (!trimmed.startsWith('{')) continue;
        const value = parseJson(entry.text, warnings, entry.key);
        if (!api && isApiPrompt(value)) api = value;
        else if (!api && value && isApiPrompt(value.prompt)) api = value.prompt;
        if (!workflow && isUiWorkflow(value)) workflow = value;
        else if (!workflow && value && isUiWorkflow(value.workflow)) workflow = value.workflow;
      }
    }
    const traced = api ? analyzeApiPrompt(api) : { samplers: [], resources: [], nodeTypes: [] };
    if (workflow && Array.isArray(workflow.nodes)) {
      for (const node of workflow.nodes) {
        if (node && node.type) traced.nodeTypes.push({ id: String(node.id != null ? node.id : ''), classType: String(node.type), core: CORE_NODES.has(String(node.type)), source: 'workflow' });
      }
    }
    const first = traced.samplers.find(item => item.positive || item.seed || item.sampler) || traced.samplers[0] || null;
    let simple = null;
    const parameterText = byKey.parameters || byKey.Generation || '';
    if (parameterText) simple = parseA1111(parameterText) || parseGemmaParameters(parameterText);
    const commentJson = byKey.Comment ? parseJson(byKey.Comment, warnings, 'Comment') : null;
    const stealthJson = byKey.stealth ? parseJson(byKey.stealth, warnings, 'stealth') : null;
    const novel = parseNovelAi(commentJson) || parseNovelAi(stealthJson) || parseNovelAi(promptValue);
    const parameterJson = byKey.parameters && String(byKey.parameters).trim().startsWith('{') ? parseJson(byKey.parameters, warnings, 'parameters') : null;
    const fooocus = parseFooocus(commentJson) || parseFooocus(parameterJson);
    const invokeRaw = byKey.invokeai_metadata || byKey['sd-metadata'] || '';
    const invoke = invokeRaw ? parseInvoke(parseJson(invokeRaw, warnings, 'invokeai')) : null;
    const gemmaSnapRefRaw = byKey.gemma_snapref ? parseJson(byKey.gemma_snapref, warnings, 'gemma_snapref') : null;
    const snapRefMeta = gemmaSnapRefRaw && typeof gemmaSnapRefRaw === 'object' && !Array.isArray(gemmaSnapRefRaw)
      ? {
        component: String(gemmaSnapRefRaw.component || ''),
        modelVersion: String(gemmaSnapRefRaw.modelVersion || ''),
        adapterName: String(gemmaSnapRefRaw.adapterName || '').split(/[\\/]/).pop(),
        adapterSha256: String(gemmaSnapRefRaw.adapterSha256 || ''),
        officialNodeRevision: String(gemmaSnapRefRaw.officialNodeRevision || ''),
        gemmaIntegrationRevision: String(gemmaSnapRefRaw.gemmaIntegrationRevision || ''),
        mode: String(gemmaSnapRefRaw.mode || ''),
        twoCharacters: Boolean(gemmaSnapRefRaw.twoCharacters),
        strength: gemmaSnapRefRaw.strength != null ? gemmaSnapRefRaw.strength : null,
        fidelity: gemmaSnapRefRaw.fidelity != null ? gemmaSnapRefRaw.fidelity : null,
        weights: Array.isArray(gemmaSnapRefRaw.weights)
          ? gemmaSnapRefRaw.weights.map(w => ({ slot: w.slot, role: String(w.role || ''), strength: w.strength }))
          : [],
        officialPresetUsed: Boolean(gemmaSnapRefRaw.officialPresetUsed),
        workflowId: String(gemmaSnapRefRaw.workflowId || '')
      }
      : null;
    let chosen = null;
    if (api) {
      chosen = {
        kind: 'comfyui',
        positive: first ? first.positive : '',
        negative: first ? first.negative : '',
        seed: first ? first.seed : '',
        steps: first ? first.steps : '',
        cfg: first ? first.cfg : '',
        sampler: first ? first.sampler : '',
        scheduler: first ? first.scheduler : '',
        model: first ? first.model : '',
        width: first ? first.width : '',
        height: first ? first.height : ''
      };
    } else if (simple && simple.kind === 'a1111') chosen = simple;
    else if (novel) chosen = novel;
    else if (fooocus) chosen = fooocus;
    else if (invoke) chosen = invoke;
    else if (simple) chosen = simple;
    const resources = traced.resources.slice();
    if (chosen && !chosen.model) {
      const found = resources.find(item => item.kind === 'checkpoint' || item.kind === 'unet');
      if (found) chosen.model = found.name;
    }
    if (chosen && chosen.model && !resources.some(item => item.name === chosen.model)) pushResource(resources, { kind: 'checkpoint', name: chosen.model, used: true });
    if (chosen && chosen.vae) pushResource(resources, { kind: 'vae', name: chosen.vae, used: true });
    for (const lora of lorasInText((chosen && chosen.positive) || '')) pushResource(resources, { kind: 'lora', name: lora.name, strength: lora.strength, used: true });
    const nodeTypes = [];
    const seenTypes = new Set();
    for (const node of traced.nodeTypes) {
      const key = node.classType + '|' + node.id + '|' + (node.source || '');
      if (seenTypes.has(key)) continue;
      seenTypes.add(key);
      nodeTypes.push(node);
    }
    return {
      kind: chosen ? chosen.kind : 'none',
      positive: chosen ? chosen.positive || '' : '',
      negative: chosen ? chosen.negative || '' : '',
      seed: chosen ? seedString(chosen.seed) : '',
      steps: chosen && chosen.steps != null ? String(chosen.steps) : '',
      cfg: chosen && chosen.cfg != null ? String(chosen.cfg) : '',
      sampler: chosen ? chosen.sampler || '' : '',
      scheduler: chosen ? chosen.scheduler || '' : '',
      width: chosen && chosen.width ? String(chosen.width) : '',
      height: chosen && chosen.height ? String(chosen.height) : '',
      model: chosen && chosen.model ? String(chosen.model) : '',
      memo: simple && simple.memo ? String(simple.memo) : '',
      samplers: traced.samplers,
      resources,
      nodeTypes,
      prompt: api,
      workflow,
      snapRefMeta,
      fields: chosen && chosen.fields ? chosen.fields : null,
      missing: !chosen && !texts.length
    };
  }

  async function inflateCapped(bytes, cap, options, format) {
    const fn = format === 'gzip' ? options.gunzip : options.inflate;
    if (fn) return bytesOf(await fn(bytes, cap, format));
    return defaultInflate(bytes, cap, format === 'gzip' ? 'gzip' : 'deflate');
  }

  function paeth(left, up, upLeft) {
    const estimate = left + up - upLeft;
    const pa = Math.abs(estimate - left);
    const pb = Math.abs(estimate - up);
    const pc = Math.abs(estimate - upLeft);
    if (pa <= pb && pa <= pc) return left;
    if (pb <= pc) return up;
    return upLeft;
  }

  function unfilterRows(scanlines, width, height, bpp, deadline) {
    const stride = width * bpp;
    const out = new Uint8Array(height * stride);
    let pos = 0;
    let prev = new Uint8Array(stride);
    for (let y = 0; y < height; y++) {
      if ((y & 15) === 0) checkDeadline(deadline);
      if (pos >= scanlines.length) throw new Error('PNG 픽셀이 잘렸습니다.');
      const filter = scanlines[pos++];
      if (pos + stride > scanlines.length) throw new Error('PNG 줄이 잘렸습니다.');
      const row = out.subarray(y * stride, (y + 1) * stride);
      for (let i = 0; i < stride; i++) {
        const raw = scanlines[pos + i];
        const left = i >= bpp ? row[i - bpp] : 0;
        const up = prev[i] || 0;
        const upLeft = i >= bpp ? prev[i - bpp] || 0 : 0;
        let value = raw;
        if (filter === 1) value = (raw + left) & 255;
        else if (filter === 2) value = (raw + up) & 255;
        else if (filter === 3) value = (raw + ((left + up) >> 1)) & 255;
        else if (filter === 4) value = (raw + paeth(left, up, upLeft)) & 255;
        else if (filter !== 0) throw new Error('PNG 필터를 읽지 못했습니다.');
        row[i] = value;
      }
      pos += stride;
      prev = row;
    }
    return out;
  }

  function bitsToText(bits) {
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return decodeUtf8(new Uint8Array(bytes));
  }

  async function readStealth(pixels, width, height, bpp, options, deadline) {
    const hasAlpha = bpp === 4;
    let mode = '';
    let compressed = false;
    let bufferA = '';
    let bufferRgb = '';
    let indexA = 0;
    let indexRgb = 0;
    let confirmed = false;
    let stage = 'signature';
    let paramLen = 0;
    let binary = '';
    const sigBits = 'stealth_pnginfo'.length * 8;
    for (let x = 0; x < width; x++) {
      checkDeadline(deadline);
      for (let y = 0; y < height; y++) {
        const at = (y * width + x) * bpp;
        const r = pixels[at] || 0;
        const g = pixels[at + 1] || 0;
        const b = pixels[at + 2] || 0;
        if (hasAlpha) { bufferA += String(pixels[at + 3] & 1); indexA += 1; }
        bufferRgb += String(r & 1) + String(g & 1) + String(b & 1);
        indexRgb += 3;
        if (stage === 'signature') {
          if (indexA === sigBits) {
            const sig = bitsToText(bufferA);
            if (sig === 'stealth_pnginfo' || sig === 'stealth_pngcomp') {
              confirmed = true;
              mode = 'alpha';
              compressed = sig === 'stealth_pngcomp';
              bufferA = '';
              indexA = 0;
              stage = 'length';
            } else return null;
          } else if (indexRgb === sigBits) {
            const sig = bitsToText(bufferRgb);
            if (sig === 'stealth_rgbinfo' || sig === 'stealth_rgbcomp') {
              confirmed = true;
              mode = 'rgb';
              compressed = sig === 'stealth_rgbcomp';
              bufferRgb = '';
              indexRgb = 0;
              stage = 'length';
            }
          }
        } else if (stage === 'length') {
          if (mode === 'alpha' && indexA === 32) {
            paramLen = parseInt(bufferA, 2);
            bufferA = '';
            indexA = 0;
            stage = 'data';
          } else if (mode === 'rgb' && indexRgb === 33) {
            const pop = bufferRgb.slice(-1);
            paramLen = parseInt(bufferRgb.slice(0, -1), 2);
            bufferRgb = pop;
            indexRgb = 1;
            stage = 'data';
          }
          if (stage === 'data' && (paramLen > LIMITS.maxTextBytes * 8 || !Number.isFinite(paramLen))) {
            throw new Error('스테일스 데이터가 제한을 넘습니다.');
          }
        } else if (stage === 'data') {
          if (mode === 'alpha' && indexA === paramLen) { binary = bufferA; x = width; break; }
          if (mode === 'rgb' && indexRgb >= paramLen) {
            binary = indexRgb > paramLen ? bufferRgb.slice(0, paramLen - indexRgb) : bufferRgb;
            x = width;
            break;
          }
        }
        if (!hasAlpha && stage === 'signature' && indexRgb > sigBits) return null;
      }
    }
    if (!confirmed || !binary) return null;
    const data = new Uint8Array(Math.floor(binary.length / 8));
    for (let i = 0; i < data.length; i++) data[i] = parseInt(binary.slice(i * 8, i * 8 + 8), 2);
    const text = compressed ? decodeUtf8(await inflateCapped(data, LIMITS.maxInflateBytes, options, 'gzip')) : decodeUtf8(data);
    return { text, compressed, mode };
  }

  async function parsePng(bytes, options, deadline) {
    const warnings = [];
    const texts = [];
    const exifTags = [];
    const exifBudget = newExifBudget();
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    let haveExif = false;
    const idat = [];
    let offset = 8;
    let chunks = 0;
    while (offset + 12 <= bytes.length && chunks < LIMITS.maxChunks) {
      checkDeadline(deadline);
      chunks += 1;
      const length = u32be(bytes, offset);
      const type = ascii(bytes, offset + 4, 4);
      if (length > bytes.length || offset + 12 + length > bytes.length) {
        warnings.push('PNG 청크 길이가 파일 끝을 넘습니다.');
        break;
      }
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      if (type === 'IHDR' && data.length >= 13) {
        width = u32be(data, 0);
        height = u32be(data, 4);
        bitDepth = data[8];
        colorType = data[9];
        interlace = data[12];
      } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
        try {
          const split = data.indexOf(0);
          if (split <= 0) warnings.push(type + ' 키를 읽지 못했습니다.');
          else if (type === 'tEXt') {
            const text = decodeUtf8(data.subarray(split + 1));
            if (text.length > LIMITS.maxTextBytes) warnings.push('tEXt가 2MB를 넘어 건너뛰었습니다.');
            else texts.push({ key: decodeUtf8(data.subarray(0, split)), text });
          } else if (type === 'zTXt') {
            if (data[split + 1] !== 0) warnings.push('지원하지 않는 zTXt 압축입니다.');
            else {
              const text = decodeUtf8(await inflateCapped(data.subarray(split + 2), LIMITS.maxInflateBytes, options, 'deflate'));
              if (text.length > LIMITS.maxTextBytes) warnings.push('zTXt가 2MB를 넘어 건너뛰었습니다.');
              else texts.push({ key: decodeUtf8(data.subarray(0, split)), text });
            }
          } else {
            const flag = data[split + 1];
            const method = data[split + 2];
            let cursor = split + 3;
            const lang = data.indexOf(0, cursor);
            const trans = lang >= 0 ? data.indexOf(0, lang + 1) : -1;
            if (lang < 0 || trans < 0) warnings.push('iTXt 구조를 읽지 못했습니다.');
            else {
              let payload = data.subarray(trans + 1);
              if (flag) {
                if (method !== 0) warnings.push('지원하지 않는 iTXt 압축입니다.');
                else payload = await inflateCapped(payload, LIMITS.maxInflateBytes, options, 'deflate');
              }
              const text = decodeUtf8(payload);
              if (text.length > LIMITS.maxTextBytes) warnings.push('iTXt가 2MB를 넘어 건너뛰었습니다.');
              else texts.push({ key: decodeUtf8(data.subarray(0, split)), text });
            }
          }
        } catch (error) {
          warnings.push(type + ' 처리 중 오류: ' + String(error && error.message || error));
        }
      } else if (type === 'eXIf' && !haveExif) {
        haveExif = true;
        if (data.length <= LIMITS.maxTextBytes) appendExifTags(exifTags, data, warnings, deadline, exifBudget);
        else warnings.push('PNG EXIF가 2MB를 넘어 건너뛰었습니다.');
      } else if (type === 'iCCP') {
        warnings.push('ICC 프로필 청크가 있습니다. 색변환은 하지 않습니다.');
      } else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      offset += 12 + length;
    }
    if (chunks >= LIMITS.maxChunks) warnings.push('PNG 청크 수가 제한을 넘었습니다.');
    let stealth = null;
    const pixels = width > 0 && height > 0 ? width * height : 0;
    if (idat.length && bitDepth === 8 && (colorType === 2 || colorType === 6) && interlace === 0 && pixels > 0 && pixels <= LIMITS.maxStealthPixels) {
      try {
        let total = 0;
        for (const part of idat) total += part.length;
        const packed = new Uint8Array(total);
        let cursor = 0;
        for (const part of idat) { packed.set(part, cursor); cursor += part.length; }
        const bpp = colorType === 6 ? 4 : 3;
        const scan = await inflateCapped(packed, LIMITS.maxStealthInflate, options, 'deflate');
        const raw = unfilterRows(scan, width, height, bpp, deadline);
        stealth = await readStealth(raw, width, height, bpp, options, deadline);
        if (stealth && stealth.text) texts.push({ key: 'stealth', text: stealth.text });
      } catch (error) {
        warnings.push('스테일스 PNG를 읽지 못했습니다: ' + String(error && error.message || error));
      }
    } else if (idat.length && pixels > LIMITS.maxStealthPixels) {
      warnings.push('이미지가 2메가픽셀을 넘어 스테일스 PNG는 확인하지 않았습니다.');
    }
    return { format: 'png', width, height, texts, warnings, stealth, exifTags, icc: warnings.some(item => item.indexOf('ICC') === 0) };
  }

  function tiffValue(bytes, order, type, count, valueOffset, tiffStart, budget) {
    const le = order === 'II';
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const size = sizes[type];
    if (!size) return null;
    const total = size * count;
    if (total > 8 * 1024 * 1024) return null;
    let data;
    let dataOffset;
    if (total <= 4) {
      data = bytes;
      dataOffset = valueOffset;
    } else {
      const pointer = le ? viewAt(bytes, valueOffset, 4).getUint32(0, true) : viewAt(bytes, valueOffset, 4).getUint32(0);
      dataOffset = tiffStart + pointer;
      if (dataOffset < 0 || dataOffset + total > bytes.length) return null;
      data = bytes;
    }
    if (type === 2 || (type === 7 && count > 4)) {
      const requested = type === 2 ? Math.max(0, count - 1) : count;
      const length = Math.min(LIMITS.maxExifValueBytes, budget.textRemaining, requested);
      budget.textRemaining -= length;
      if (length < requested) budget.clipped = true;
      const slice = bytes.subarray(dataOffset, dataOffset + length);
      return type === 2 ? decodeUtf8(slice) : slice;
    }
    const read = (index) => {
      const at = dataOffset + index * size;
      if (at + size > bytes.length) return null;
      if (type === 1 || type === 7) return bytes[at];
      if (type === 3) return le ? u16le(bytes, at) : u16be(bytes, at);
      if (type === 4) return le ? u32le(bytes, at) : u32be(bytes, at);
      if (type === 9) return le ? viewAt(bytes, at, 4).getInt32(0, true) : viewAt(bytes, at, 4).getInt32(0);
      if (type === 5 || type === 10) {
        const num = type === 5
          ? (le ? u32le(bytes, at) : u32be(bytes, at))
          : (le ? viewAt(bytes, at, 4).getInt32(0, true) : viewAt(bytes, at, 4).getInt32(0));
        const den = type === 5
          ? (le ? u32le(bytes, at + 4) : u32be(bytes, at + 4))
          : (le ? viewAt(bytes, at + 4, 4).getInt32(0, true) : viewAt(bytes, at + 4, 4).getInt32(0));
        return den ? (num + '/' + den) : String(num);
      }
      return null;
    };
    if (count === 1) return read(0);
    const values = [];
    const cap = Math.min(count, 64);
    for (let i = 0; i < cap; i++) values.push(read(i));
    return values;
  }

  const TIFF_TAGS = {
    0x0100: 'ImageWidth', 0x0101: 'ImageHeight', 0x010E: 'ImageDescription', 0x010F: 'Make', 0x0110: 'Model',
    0x0112: 'Orientation', 0x011A: 'XResolution', 0x011B: 'YResolution', 0x0128: 'ResolutionUnit', 0x0131: 'Software',
    0x0132: 'DateTime', 0x013B: 'Artist', 0x8298: 'Copyright', 0x8769: 'ExifIFD', 0x8825: 'GPSIFD',
    0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9286: 'UserComment', 0xA002: 'PixelXDimension',
    0xA003: 'PixelYDimension', 0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8827: 'ISOSpeedRatings',
    0x920A: 'FocalLength', 0xA405: 'FocalLengthIn35mmFilm', 0xA433: 'LensMake', 0xA434: 'LensModel', 0xA001: 'ColorSpace'
  };
  const GPS_TAGS = {
    1: 'GPSLatitudeRef', 2: 'GPSLatitude', 3: 'GPSLongitudeRef', 4: 'GPSLongitude', 5: 'GPSAltitudeRef',
    6: 'GPSAltitude', 7: 'GPSTimeStamp', 16: 'GPSImgDirectionRef', 17: 'GPSImgDirection', 29: 'GPSDateStamp'
  };

  function userComment(value) {
    const bytes = value instanceof Uint8Array ? value : null;
    if (!bytes || bytes.length < 8) return value == null ? '' : String(value);
    const label = ascii(bytes, 0, 8);
    const rest = bytes.subarray(8);
    if (label.startsWith('ASCII') || label.startsWith('UNICODE') === false && /^[\x20-\x7e]{4}/.test(label) && label.indexOf('UNICODE') !== 0) {
      if (label.startsWith('ASCII')) return decodeUtf8(rest);
    }
    if (label.startsWith('UNICODE')) {
      try { return new TextDecoder('utf-16be').decode(rest); }
      catch { return decodeUtf8(rest); }
    }
    return decodeUtf8(rest);
  }

  function readIfd(bytes, order, offset, tiffStart, tags, warnings, depth, gps, traversal) {
    if (depth > 6 || offset < tiffStart || offset + 2 > bytes.length || traversal.seen.has(offset)) return;
    if (!traversal.budget.remaining || traversal.seen.size >= LIMITS.maxExifIfds) return;
    checkDeadline(traversal.deadline);
    traversal.seen.add(offset);
    const le = order === 'II';
    const count = le ? u16le(bytes, offset) : u16be(bytes, offset);
    if (count > LIMITS.maxTags) { warnings.push('EXIF 태그 수가 제한을 넘었습니다.'); return; }
    let cursor = offset + 2;
    const nested = [];
    for (let i = 0; i < count && traversal.budget.remaining; i++) {
      traversal.budget.remaining -= 1;
      if (cursor + 12 > bytes.length) { warnings.push('EXIF IFD가 잘렸습니다.'); return; }
      const tag = le ? u16le(bytes, cursor) : u16be(bytes, cursor);
      const type = le ? u16le(bytes, cursor + 2) : u16be(bytes, cursor + 2);
      const n = le ? u32le(bytes, cursor + 4) : u32be(bytes, cursor + 4);
      const names = gps ? GPS_TAGS : TIFF_TAGS;
      const name = names[tag] || ('Tag_0x' + tag.toString(16));
      if (type === 4 && n === 1 && (tag === 0x8769 || tag === 0x8825)) {
        const pointer = le ? u32le(bytes, cursor + 8) : u32be(bytes, cursor + 8);
        nested.push({ tag, pointer });
      } else {
        const value = tiffValue(bytes, order, type, n, cursor + 8, tiffStart, traversal.budget);
        const shown = tag === 0x9286 ? userComment(value) : value instanceof Uint8Array ? '[바이너리 ' + value.length + ' B]' : value;
        tags.push({ ifd: gps ? 'GPS' : (depth ? 'Exif' : '0'), name, value: shown });
      }
      cursor += 12;
    }
    for (const item of nested) {
      readIfd(bytes, order, tiffStart + item.pointer, tiffStart, tags, warnings, depth + 1, item.tag === 0x8825, traversal);
    }
  }

  function readTiff(bytes, warnings, deadline, budget) {
    let start = 0;
    if (ascii(bytes, 0, 6) === 'Exif\0\0') start = 6;
    if (start + 8 > bytes.length) return [];
    const order = ascii(bytes, start, 2);
    if (order !== 'II' && order !== 'MM') { warnings.push('EXIF 바이트 순서를 알 수 없습니다.'); return []; }
    const magic = order === 'II' ? u16le(bytes, start + 2) : u16be(bytes, start + 2);
    if (magic !== 42) { warnings.push('EXIF TIFF 헤더가 아닙니다.'); return []; }
    const offset = order === 'II' ? u32le(bytes, start + 4) : u32be(bytes, start + 4);
    const tags = [];
    const traversal = { seen: new Set(), budget, deadline };
    try { readIfd(bytes, order, start + offset, start, tags, warnings, 0, false, traversal); }
    catch (error) { warnings.push('EXIF를 읽지 못했습니다: ' + String(error && error.message || error)); }
    return tags;
  }

  function newExifBudget() {
    return { remaining: LIMITS.maxTags, textRemaining: LIMITS.maxExifTotalBytes, clipped: false };
  }

  function appendExifTags(target, bytes, warnings, deadline, budget) {
    if (!budget.remaining) return;
    const wasClipped = budget.clipped;
    for (const tag of readTiff(bytes, warnings, deadline, budget)) target.push(tag);
    if (!wasClipped && budget.clipped) warnings.push('EXIF 텍스트가 표시 한도를 넘어 일부만 읽었습니다.');
  }

  function rationalNumber(value) {
    if (typeof value === 'number') return value;
    const text = String(value || '');
    const parts = text.split('/');
    if (parts.length === 2 && Number(parts[1])) return Number(parts[0]) / Number(parts[1]);
    const n = Number(text);
    return Number.isFinite(n) ? n : 0;
  }

  function gpsFromTags(tags) {
    const map = {};
    for (const tag of tags) if (tag.ifd === 'GPS') map[tag.name] = tag.value;
    if (!map.GPSLatitude || !map.GPSLongitude) return null;
    const latParts = [].concat(map.GPSLatitude);
    const lonParts = [].concat(map.GPSLongitude);
    let lat = rationalNumber(latParts[0]) + rationalNumber(latParts[1]) / 60 + rationalNumber(latParts[2]) / 3600;
    let lon = rationalNumber(lonParts[0]) + rationalNumber(lonParts[1]) / 60 + rationalNumber(lonParts[2]) / 3600;
    if (map.GPSLatitudeRef === 'S') lat = -lat;
    if (map.GPSLongitudeRef === 'W') lon = -lon;
    return { latitude: lat, longitude: lon, latitudeRef: map.GPSLatitudeRef || '', longitudeRef: map.GPSLongitudeRef || '', altitude: map.GPSAltitude || '' };
  }

  function readIptc(bytes, warnings) {
    const records = [];
    const marker = ascii(bytes, 0, 14);
    let cursor = marker.startsWith('Photoshop 3.0') ? 14 : 0;
    while (cursor + 8 <= bytes.length) {
      if (ascii(bytes, cursor, 4) !== '8BIM') break;
      const id = u16be(bytes, cursor + 4);
      const nameLen = bytes[cursor + 6];
      let pos = cursor + 7 + nameLen;
      if ((1 + nameLen) % 2 !== 0) pos += 1;
      if (pos + 4 > bytes.length) break;
      const size = u32be(bytes, pos);
      pos += 4;
      if (size > bytes.length || pos + size > bytes.length) { warnings.push('IPTC 블록 길이가 잘렸습니다.'); break; }
      if (id === 0x0404) {
        let at = pos;
        const end = pos + size;
        while (at + 5 <= end) {
          if (bytes[at] !== 0x1c) break;
          const record = bytes[at + 1];
          const dataset = bytes[at + 2];
          let len = u16be(bytes, at + 3);
          at += 5;
          if (len & 0x8000) { warnings.push('확장 IPTC 길이는 읽지 않았습니다.'); break; }
          if (at + len > end) break;
          const names = { '2:120': 'Caption', '2:80': 'By-line', '2:116': 'CopyrightNotice', '2:25': 'Keywords', '2:105': 'Headline', '2:5': 'ObjectName', '2:90': 'City', '2:101': 'CountryName', '2:85': 'By-lineTitle' };
          const key = record + ':' + dataset;
          records.push({ name: names[key] || ('IPTC_' + key), value: decodeUtf8(bytes.subarray(at, at + len)) });
          at += len;
        }
      }
      cursor = pos + size + (size % 2);
    }
    return records;
  }

  function parseJpeg(bytes, warnings, deadline) {
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) return null;
    const texts = [];
    const tags = [];
    const exifBudget = newExifBudget();
    const iptc = [];
    const comments = [];
    let xmp = '';
    let iccBytes = 0;
    let width = 0;
    let height = 0;
    let offset = 2;
    while (offset + 4 < bytes.length) {
      checkDeadline(deadline);
      if (bytes[offset] !== 0xff) { warnings.push('JPEG 마커가 어긋났습니다.'); break; }
      const marker = bytes[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      const size = u16be(bytes, offset + 2);
      if (size < 2 || offset + 2 + size > bytes.length) { warnings.push('JPEG 세그먼트 길이가 잘렸습니다.'); break; }
      const data = bytes.subarray(offset + 4, offset + 2 + size);
      if (marker >= 0xc0 && marker <= 0xc3 && data.length >= 5) {
        height = u16be(data, 1);
        width = u16be(data, 3);
      } else if (marker === 0xe1 && ascii(data, 0, 6) === 'Exif\0\0') {
        appendExifTags(tags, data, warnings, deadline, exifBudget);
        const comment = tags.find(tag => tag.name === 'UserComment');
        if (comment && comment.value) texts.push({ key: 'UserComment', text: String(comment.value) });
      } else if (marker === 0xe1 && ascii(data, 0, 29) === 'http://ns.adobe.com/xap/1.0/\0') {
        xmp = decodeUtf8(data.subarray(29));
        if (xmp.length > LIMITS.maxTextBytes) { warnings.push('XMP가 2MB를 넘어 앞부분만 보관합니다.'); xmp = xmp.slice(0, LIMITS.maxTextBytes); }
        texts.push({ key: 'XMP', text: xmp });
      } else if (marker === 0xed) {
        iptc.push(...readIptc(data, warnings));
      } else if (marker === 0xe2 && ascii(data, 0, 12) === 'ICC_PROFILE\0') {
        iccBytes += Math.max(0, data.length - 14);
      } else if (marker === 0xfe) {
        const text = decodeUtf8(data);
        comments.push(text);
        texts.push({ key: 'Comment', text });
      }
      offset += 2 + size;
    }
    return { format: 'jpeg', width, height, texts, warnings, exifTags: tags, iptc, xmp, iccBytes, comments };
  }

  function parseWebp(bytes, warnings, deadline) {
    if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
    let width = 0;
    let height = 0;
    let animated = false;
    const frames = [];
    const texts = [];
    const tags = [];
    const exifBudget = newExifBudget();
    let xmp = '';
    let offset = 12;
    let guard = 0;
    while (offset + 8 <= bytes.length && guard < LIMITS.maxChunks) {
      checkDeadline(deadline);
      guard += 1;
      const fourcc = ascii(bytes, offset, 4);
      const size = u32le(bytes, offset + 4);
      const start = offset + 8;
      if (size > bytes.length || start + size > bytes.length) { warnings.push('WebP 청크가 잘렸습니다.'); break; }
      const data = bytes.subarray(start, start + size);
      if (fourcc === 'VP8X' && data.length >= 10) {
        animated = Boolean(data[0] & 0x02);
        width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
        height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
        if (data[0] & 0x20) warnings.push('WebP ICC 프로필이 있습니다. 색변환은 하지 않습니다.');
      } else if (fourcc === 'VP8 ' && data.length >= 10 && !width) {
        width = u16le(data, 6) & 0x3fff;
        height = u16le(data, 8) & 0x3fff;
      } else if (fourcc === 'EXIF') {
        appendExifTags(tags, data, warnings, deadline, exifBudget);
      } else if (fourcc === 'XMP ') {
        xmp = decodeUtf8(data);
        texts.push({ key: 'XMP', text: xmp.length > LIMITS.maxTextBytes ? xmp.slice(0, LIMITS.maxTextBytes) : xmp });
      } else if (fourcc === 'ANMF' && data.length >= 16) {
        const duration = data[12] | (data[13] << 8) | (data[14] << 16);
        frames.push(duration);
      }
      offset = start + size + (size % 2);
    }
    const durationMs = frames.reduce((sum, item) => sum + item, 0);
    return {
      format: 'webp', width, height, texts, warnings, exifTags: tags, xmp, iptc: [], iccBytes: 0, comments: [],
      video: animated || frames.length ? { animated: true, frames: frames.length, durationMs, fps: durationMs ? Number((frames.length * 1000 / durationMs).toFixed(3)) : 0, codec: 'webp' } : null
    };
  }

  function walkBoxes(bytes, start, end, depth, out, deadline) {
    let offset = start;
    while (offset + 8 <= end && out.length < LIMITS.maxChunks) {
      checkDeadline(deadline);
      let size = u32be(bytes, offset);
      const type = ascii(bytes, offset + 4, 4);
      let header = 8;
      if (size === 1) {
        if (offset + 16 > end) break;
        const high = u32be(bytes, offset + 8);
        if (high !== 0) { break; }
        size = u32be(bytes, offset + 12);
        header = 16;
      } else if (size === 0) size = end - offset;
      if (!Number.isFinite(size) || size < header || offset + size > end) break;
      const box = { type, start: offset, header, size, children: [] };
      out.push(box);
      const containers = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1, udta: 1, edts: 1 };
      if (containers[type] && depth < 10) walkBoxes(bytes, offset + header, offset + size, depth + 1, box.children, deadline);
      if (type === 'meta' && depth < 10 && offset + header + 4 < offset + size) walkBoxes(bytes, offset + header + 4, offset + size, depth + 1, box.children, deadline);
      offset += size;
    }
  }

  function findBoxes(boxes, type, into) {
    for (const box of boxes) {
      if (box.type === type) into.push(box);
      if (box.children) findBoxes(box.children, type, into);
    }
    return into;
  }

  function parseMvhd(bytes, box) {
    const offset = box.start + box.header;
    if (offset >= bytes.length) return null;
    const version = bytes[offset];
    if (version === 1) {
      if (offset + 32 > bytes.length) return null;
      return { timescale: u32be(bytes, offset + 20), duration: u32be(bytes, offset + 24) };
    }
    if (offset + 20 > bytes.length) return null;
    return { timescale: u32be(bytes, offset + 12), duration: u32be(bytes, offset + 16) };
  }

  function parseTkhd(bytes, box) {
    const offset = box.start + box.header;
    const version = bytes[offset];
    const widthAt = offset + (version === 1 ? 88 : 76);
    if (widthAt + 8 > bytes.length) return null;
    return { width: u32be(bytes, widthAt) / 65536, height: u32be(bytes, widthAt + 4) / 65536 };
  }

  function parseMdhd(bytes, box) {
    const offset = box.start + box.header;
    const version = bytes[offset];
    if (version === 1) {
      if (offset + 32 > bytes.length) return null;
      return { timescale: u32be(bytes, offset + 20), duration: u32be(bytes, offset + 24) };
    }
    if (offset + 20 > bytes.length) return null;
    return { timescale: u32be(bytes, offset + 12), duration: u32be(bytes, offset + 16) };
  }

  function parseStsd(bytes, box) {
    const offset = box.start + box.header;
    if (offset + 16 > bytes.length) return '';
    return ascii(bytes, offset + 12, 4).replace(/\0/g, '');
  }

  function parseStts(bytes, box) {
    const offset = box.start + box.header;
    if (offset + 8 > bytes.length) return null;
    const count = u32be(bytes, offset + 4);
    let frames = 0;
    let firstDelta = 0;
    const entries = Math.min(count, 8);
    for (let i = 0; i < entries; i++) {
      const at = offset + 8 + i * 8;
      if (at + 8 > bytes.length) break;
      const samples = u32be(bytes, at);
      const delta = u32be(bytes, at + 4);
      frames += samples;
      if (!firstDelta) firstDelta = delta;
    }
    if (count > entries) frames = frames;
    return { frames, delta: firstDelta, truncated: count > entries };
  }

  function parseMp4(bytes, warnings, deadline, fileSize) {
    if (bytes.length < 12) return null;
    const boxes = [];
    walkBoxes(bytes, 0, bytes.length, 0, boxes, deadline);
    const ftyp = boxes.find(box => box.type === 'ftyp');
    if (!ftyp && !boxes.some(box => box.type === 'moov')) return null;
    const mvhd = findBoxes(boxes, 'mvhd', [])[0];
    const tkhd = findBoxes(boxes, 'tkhd', [])[0];
    const mdhd = findBoxes(boxes, 'mdhd', [])[0];
    const stsd = findBoxes(boxes, 'stsd', [])[0];
    const stts = findBoxes(boxes, 'stts', [])[0];
    const movie = mvhd ? parseMvhd(bytes, mvhd) : null;
    const track = mdhd ? parseMdhd(bytes, mdhd) : null;
    const size = tkhd ? parseTkhd(bytes, tkhd) : null;
    const time = track || movie;
    const samples = stts ? parseStts(bytes, stts) : null;
    const codec = stsd ? parseStsd(bytes, stsd) : '';
    let duration = 0;
    let fps = 0;
    if (time && time.timescale) {
      duration = time.duration / time.timescale;
      if (samples && samples.delta) fps = time.timescale / samples.delta;
    }
    const texts = [];
    const comments = findBoxes(boxes, '\u00a9cmt', []).concat(findBoxes(boxes, 'cmt ', []));
    for (const box of boxes) {
      const walk = list => {
        for (const item of list) {
          if (item.type === '\u00a9cmt' || item.type === 'data' || item.type.charCodeAt(0) === 0xa9) {
            const start = item.start + item.header;
            const text = decodeUtf8(bytes.subarray(start, item.start + item.size)).replace(/^\0+/, '').trim();
            if (text) texts.push({ key: 'video-comment', text: text.slice(0, LIMITS.maxTextBytes) });
          }
          if (item.children) walk(item.children);
        }
      };
      walk([box]);
    }
    if (!texts.length) {
      const raw = decodeUtf8(bytes);
      const at = raw.indexOf('{');
      if (at >= 0 && raw.indexOf('prompt') >= 0 && at < 200000) {
        const end = raw.lastIndexOf('}');
        if (end > at) texts.push({ key: 'video-json', text: raw.slice(at, Math.min(end + 1, at + LIMITS.maxJsonBytes)) });
      }
    }
    return {
      format: codec === 'vp09' || codec === 'vp08' ? 'mp4' : 'mp4',
      width: size ? Math.round(size.width) : 0,
      height: size ? Math.round(size.height) : 0,
      texts, warnings,
      video: {
        animated: true,
        duration, fps: Number(fps.toFixed(3)),
        frames: samples ? samples.frames : 0,
        codec: codec || (ftyp ? ascii(bytes, ftyp.start + ftyp.header + 4, 4) : ''),
        brands: ftyp ? ascii(bytes, ftyp.start + ftyp.header, Math.min(32, ftyp.size - ftyp.header)).replace(/[^\x20-\x7e]/g, '') : '',
        fileSize: fileSize || bytes.length,
        partial: Boolean(fileSize && fileSize > bytes.length)
      }
    };
  }

  function readVint(bytes, offset) {
    if (offset >= bytes.length || bytes[offset] === 0) return null;
    let mask = 0x80;
    let width = 1;
    while (width <= 8 && (bytes[offset] & mask) === 0) { width += 1; mask >>= 1; }
    if (offset + width > bytes.length) return null;
    let unknown = true;
    let value = bytes[offset] & (mask - 1);
    if ((bytes[offset] & (mask - 1)) !== (mask - 1)) unknown = false;
    for (let i = 1; i < width; i++) {
      value = value * 256 + bytes[offset + i];
      if (bytes[offset + i] !== 0xff) unknown = false;
    }
    return { width, value, unknown, total: width };
  }

  function parseWebm(bytes, warnings, deadline) {
    if (!(bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)) return null;
    const found = { docType: '', width: 0, height: 0, codec: '', duration: 0, scale: 1000000 };
    function readBEInt(slice) {
      let number = 0;
      for (let i = 0; i < slice.length && i < 6; i++) number = number * 256 + slice[i];
      return number;
    }
    function walk(start, end, depth) {
      let offset = start;
      while (offset + 2 < end && depth < 8) {
        checkDeadline(deadline);
        const id = readVint(bytes, offset);
        if (!id) break;
        const idBytes = bytes.subarray(offset, offset + id.width);
        offset += id.width;
        const size = readVint(bytes, offset);
        if (!size) break;
        offset += size.width;
        const dataEnd = size.unknown ? end : Math.min(end, offset + size.value);
        if (dataEnd < offset) break;
        const key = Array.from(idBytes).map(b => b.toString(16).padStart(2, '0')).join('');
        if (key === '4282') found.docType = ascii(bytes, offset, dataEnd - offset);
        else if (key === 'b0') found.width = readBEInt(bytes.subarray(offset, dataEnd));
        else if (key === 'ba') found.height = readBEInt(bytes.subarray(offset, dataEnd));
        else if (key === '86') found.codec = ascii(bytes, offset, Math.min(64, dataEnd - offset));
        else if (key === '2ad7b1' && dataEnd - offset <= 4) found.scale = readBEInt(bytes.subarray(offset, dataEnd));
        else if (key === '4489' && dataEnd - offset === 8) found.duration = viewAt(bytes, offset, 8).getFloat64(0);
        else if (key === '4489' && dataEnd - offset === 4) found.duration = viewAt(bytes, offset, 4).getFloat32(0);
        const containers = { '18538067': 1, '1549a966': 1, '1654ae6b': 1, ae: 1, e0: 1, '1a45dfa3': 1 };
        if (containers[key]) walk(offset, dataEnd, depth + 1);
        if (size.unknown) break;
        offset = dataEnd;
      }
    }
    try { walk(0, bytes.length, 0); }
    catch (error) { warnings.push('WebM을 읽지 못했습니다: ' + String(error && error.message || error)); }
    if (found.docType && found.docType.indexOf('webm') !== 0 && found.docType.indexOf('matroska') !== 0) return null;
    const seconds = found.scale ? (found.duration * found.scale) / 1e9 : 0;
    return {
      format: 'webm', width: found.width, height: found.height, texts: [], warnings,
      video: { animated: true, duration: seconds, fps: 0, frames: 0, codec: found.codec, fileSize: bytes.length }
    };
  }

  function packageResult(container, options) {
    const warnings = container.warnings || [];
    const texts = (container.texts || []).map(entry => {
      const clipped = clipText(entry.text);
      return { key: entry.key, text: clipped.text, fullText: entry.text, clipped: clipped.clipped, length: clipped.length };
    });
    const generation = generationFromTexts(texts.map(entry => ({ key: entry.key, text: entry.fullText })), warnings);
    const tags = container.exifTags || [];
    const software = tags.find(tag => tag.name === 'Software');
    if (software && /novelai/i.test(String(software.value)) && generation.kind === 'none') generation.kind = 'novelai';
    if (software && /comfy/i.test(String(software.value)) && generation.kind === 'none') generation.kind = 'comfyui';
    const stripped = generation.kind === 'none' && !texts.length && !tags.length && !(container.iptc || []).length && !container.xmp;
    if (stripped) warnings.push('메타데이터가 없습니다.');
    const video = container.video || null;
    if (video && generation.workflow) video.workflow = true;
    if (video && /minimax|h3/i.test(JSON.stringify(generation.nodeTypes || []).slice(0, 4000) + (generation.positive || ''))) video.h3 = true;
    return {
      ok: true,
      format: container.format,
      width: container.width || Number(generation.width) || 0,
      height: container.height || Number(generation.height) || 0,
      fileName: options.fileName || '',
      byteLength: options.byteLength || 0,
      warnings,
      texts: texts.map(entry => ({ key: entry.key, text: entry.text, clipped: entry.clipped, length: entry.length })),
      exif: {
        tags: tags.map(tag => ({ ifd: tag.ifd, name: tag.name, value: typeof tag.value === 'string' || typeof tag.value === 'number' ? tag.value : JSON.stringify(tag.value) })),
        gps: gpsFromTags(tags),
        iptc: container.iptc || [],
        xmp: container.xmp ? clipText(container.xmp).text : '',
        xmpLength: container.xmp ? container.xmp.length : 0,
        iccBytes: container.iccBytes || 0,
        comments: container.comments || []
      },
      stealth: container.stealth ? { found: true, mode: container.stealth.mode, compressed: container.stealth.compressed } : { found: false },
      video,
      generation: {
        kind: generation.kind,
        positive: generation.positive,
        negative: generation.negative,
        seed: generation.seed,
        steps: generation.steps,
        cfg: generation.cfg,
        sampler: generation.sampler,
        scheduler: generation.scheduler,
        width: generation.width,
        height: generation.height,
        model: generation.model || '',
        memo: generation.memo || '',
        samplers: generation.samplers,
        resources: generation.resources,
        nodeTypes: generation.nodeTypes,
        snapRefMeta: generation.snapRefMeta || null,
        missing: stripped,
        hasPromptJson: Boolean(generation.prompt),
        hasWorkflowJson: Boolean(generation.workflow)
      },
      promptJson: generation.prompt || null,
      workflowJson: generation.workflow || null,
      unsupported: [
        container.iccBytes ? 'ICC 프로필은 크기만 표시하고 색변환은 하지 않습니다.' : '',
        'URL 입력은 지원하지 않습니다.',
        video && video.partial ? '영상은 앞 8MB와 뒤 4MB만 검사했습니다. 가운데에만 있는 moov는 보이지 않습니다.' : ''
      ].filter(Boolean)
    };
  }

  function parseBmp(bytes) {
    if (bytes.length < 26) return null;
    const size = u32le(bytes, 14);
    const pixelOffset = u32le(bytes, 10);
    if ((size !== 12 && size < 40) || 14 + size > bytes.length || pixelOffset < 14 + size || pixelOffset >= bytes.length) return null;
    const core = size === 12;
    const width = core ? u16le(bytes, 18) : viewAt(bytes, 18, 4).getInt32(0, true);
    const height = core ? u16le(bytes, 20) : Math.abs(viewAt(bytes, 22, 4).getInt32(0, true));
    const planes = u16le(bytes, core ? 22 : 26);
    if (width < 1 || height < 1 || planes !== 1) return null;
    return { format: 'bmp', width, height, texts: [], warnings: [] };
  }

  async function parse(input, options) {
    const opts = options || {};
    const deadline = opts.deadline === 0 ? 0 : (opts.deadline || (Date.now() + LIMITS.deadlineMs));
    let bytes = null;
    let fileSize = opts.byteLength || 0;
    if (input && input.head) {
      const head = bytesOf(input.head);
      const tail = input.tail ? bytesOf(input.tail) : new Uint8Array();
      fileSize = input.size || fileSize || head.length + tail.length;
      const merged = new Uint8Array(head.length + tail.length);
      merged.set(head, 0);
      if (tail.length) merged.set(tail, head.length);
      bytes = merged;
    } else bytes = bytesOf(input);
    if (!fileSize) fileSize = bytes.length;
    if (bytes.length > LIMITS.maxImageBytes && !(input && input.head)) throw new Error('이미지는 64MB 이하만 분석합니다.');
    checkDeadline(deadline);
    const warnings = [];
    let container = null;
    if (bytes.length >= 8 && PNG_SIG.every((b, i) => bytes[i] === b)) container = await parsePng(bytes, opts, deadline);
    else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) container = parseJpeg(bytes, warnings, deadline);
    else if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') container = parseWebp(bytes, warnings, deadline);
    else if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) container = parseBmp(bytes);
    else if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) container = parseWebm(bytes, warnings, deadline);
    else container = parseMp4(bytes, warnings, deadline, fileSize);
    if (!container) {
      return { ok: false, error: '지원하지 않는 형식이거나 손상된 파일입니다.', warnings, format: '', generation: { kind: 'none', missing: true, positive: '', negative: '', resources: [], samplers: [], nodeTypes: [] }, texts: [], exif: { tags: [], iptc: [], xmp: '', iccBytes: 0 }, video: null };
    }
    if (container.warnings !== warnings) container.warnings = (container.warnings || []).concat(warnings);
    const report = packageResult(container, { fileName: opts.fileName || (input && input.name) || '', byteLength: fileSize });
    return report;
  }

  const api = { parse, quoteUnsafeIntegers, LIMITS, CORE_NODES };
  root.GemmaMetadata = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
