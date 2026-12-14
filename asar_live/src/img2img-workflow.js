'use strict';

(function (root) {
  const SMALL_MAX_PIXELS = 1048576; // 1 MP
  const MIN_SIDE = 256;
  const MAX_SIDE = 2048;

  const PURPOSES = {
    refine: {
      id: 'refine',
      label: '다듬기',
      description: '구도와 모습을 최대한 유지하면서 다시 그립니다.',
      tag: { defaultDenoise: 0.25, range: [0.15, 0.35] },
      natural: { defaultDenoise: 0.40, range: [0.30, 0.50] }
    },
    restyle: {
      id: 'restyle',
      label: '분위기·그림체 바꾸기',
      description: '구도는 두고 색감, 조명, 그림체를 새롭게 바꿉니다.',
      tag: { defaultDenoise: 0.55, range: [0.40, 0.65] },
      natural: { defaultDenoise: 0.75, range: [0.65, 0.85] }
    },
    inpaint: {
      id: 'inpaint',
      label: '부분 수정',
      description: '그림 위에서 고칠 부분만 칠해서 부분적으로 다시 그립니다.',
      tag: { defaultDenoise: 0.75, range: [0.55, 0.90] },
      natural: { defaultDenoise: 0.75, range: [0.50, 0.90] }
    },
    reimagine: {
      id: 'reimagine',
      label: '많이 바꾸기',
      description: '전체 느낌이나 구도까지 크게 새로 구성합니다.',
      tag: { defaultDenoise: 0.75, range: [0.65, 0.85] },
      natural: { defaultDenoise: 0.85, range: [0.80, 0.95] }
    }
  };

  function detectModelFamily(modelName = '', explicitFamily = '') {
    const raw = String(modelName || '').trim();
    const low = raw.toLowerCase();
    let family = ['moss', 'anima', 'real', 'qwen'].includes(explicitFamily) ? explicitFamily : '';
    if (!family) {
      if (low.includes('moss')) family = 'moss';
      else if (low.includes('qwen') || low.includes('noctq')) family = 'qwen';
      else if (low.includes('krea') || low.includes('finev4') || low.includes('real')) family = 'real';
      else family = 'anima';
    }

    if (family === 'moss') {
      const isYume = low.includes('mossyume');
      return {
        family: 'moss',
        dialect: 'natural',
        sampler: isYume ? 'er_sde' : 'euler',
        scheduler: 'sgm_uniform',
        steps: isYume ? 30 : 50,
        cfg: isYume ? 4.0 : 3.0,
        shift: 5.0,
        slg: true,
        modelName: raw || 'moss_image_sft_int8_convrot.safetensors'
      };
    }
    if (family === 'real') {
      const isRaw = low.includes('raw');
      return {
        family: 'real',
        dialect: 'natural',
        sampler: 'euler',
        scheduler: 'simple',
        steps: isRaw ? 28 : 8,
        cfg: isRaw ? 3.5 : 1.0,
        modelName: raw || 'krea2_turbo_int8_convrot.safetensors'
      };
    }
    if (family === 'qwen') {
      return {
        family: 'qwen',
        dialect: 'natural',
        sampler: 'euler',
        scheduler: 'simple',
        steps: 25,
        cfg: 1.0,
        modelName: raw || 'qwen_image_2.1_int8_convrot.safetensors'
      };
    }
    const isTurbo = low.includes('turbo');
    return {
      family: 'anima',
      dialect: 'tag',
      sampler: isTurbo ? 'euler' : 'er_sde',
      scheduler: 'simple',
      steps: isTurbo ? 8 : 30,
      cfg: isTurbo ? 1.0 : 4.5,
      modelName: raw || 'anima-base-v1.0.safetensors'
    };
  }

  function purposePreset(purpose = 'refine', dialect = 'natural') {
    const p = PURPOSES[purpose] || PURPOSES.refine;
    const d = dialect === 'tag' ? p.tag : p.natural;
    return {
      id: p.id,
      label: p.label,
      description: p.description,
      defaultDenoise: d.defaultDenoise,
      range: d.range
    };
  }

  function alignSide(v, step = 16, min = MIN_SIDE, max = MAX_SIDE) {
    const num = Math.round(Number(v || 0) / step) * step;
    return Math.max(min, Math.min(max, num));
  }

  function computeSizePlan({
    origWidth = 1024,
    origHeight = 1024,
    sizeChoice = 'small_upscale', // 'orig' | 'small' | 'small_upscale'
    upscaleMode = 'hires',        // 'hires' | 'post'
    purpose = 'refine'
  } = {}) {
    const w = Math.max(64, Math.round(Number(origWidth) || 1024));
    const h = Math.max(64, Math.round(Number(origHeight) || 1024));
    const origScale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const finalWidth = alignSide(w * origScale, 16);
    const finalHeight = alignSide(h * origScale, 16);

    const pixels = w * h;
    const isSmall = pixels <= SMALL_MAX_PIXELS && w <= MAX_SIDE && h <= MAX_SIDE;
    const smallScale = Math.min(1, Math.sqrt(SMALL_MAX_PIXELS / Math.max(1, pixels)));
    const smallWidth = alignSide(w * smallScale, 16);
    const smallHeight = alignSide(h * smallScale, 16);

    if (purpose === 'inpaint' || sizeChoice === 'orig' || isSmall) {
      return {
        origWidth: w,
        origHeight: h,
        isSmall,
        drawWidth: finalWidth,
        drawHeight: finalHeight,
        finalWidth,
        finalHeight,
        smallWidth,
        smallHeight,
        needsHiresPass: false,
        needsPostUpscale: false,
        advisory: isSmall
          ? `이 그림은 작아서 어느 쪽을 골라도 ${finalWidth}×${finalHeight}로 그립니다.`
          : purpose === 'inpaint'
            ? `부분 수정은 원본 크기(${finalWidth}×${finalHeight})를 그대로 유지합니다.`
            : `원래 크기(${finalWidth}×${finalHeight})로 바로 그립니다.`
      };
    }

    if (sizeChoice === 'small') {
      return {
        origWidth: w,
        origHeight: h,
        isSmall: false,
        drawWidth: smallWidth,
        drawHeight: smallHeight,
        finalWidth: smallWidth,
        finalHeight: smallHeight,
        smallWidth,
        smallHeight,
        needsHiresPass: false,
        needsPostUpscale: false,
        advisory: `빠른 처리: 약 1MP 크기(${smallWidth}×${smallHeight})로 그립니다.`
      };
    }

    const isHires = upscaleMode !== 'post';
    return {
      origWidth: w,
      origHeight: h,
      isSmall: false,
      drawWidth: smallWidth,
      drawHeight: smallHeight,
      finalWidth,
      finalHeight,
      smallWidth,
      smallHeight,
      needsHiresPass: isHires,
      needsPostUpscale: !isHires,
      advisory: isHires
        ? `${smallWidth}×${smallHeight}로 먼저 그린 뒤 업스케일러로 키우고 한 번 더 다듬어 ${finalWidth}×${finalHeight}를 만듭니다.`
        : `${smallWidth}×${smallHeight}로 그린 뒤 업스케일러로 ${finalWidth}×${finalHeight}까지 키웁니다.`
    };
  }

  function resizeCropMode(resizeMode = 'preserve') {
    if (resizeMode === 'crop') return 'center';
    return 'disabled';
  }

  function combinePrompts(changeText, originalText, dialect = 'natural') {
    const chg = String(changeText || '').trim();
    const orig = String(originalText || '').trim();
    if (chg && !orig) return chg;
    if (orig && !chg) return orig;
    if (!chg && !orig) return '';
    if (dialect === 'tag') {
      const seen = new Set();
      const out = [];
      for (const part of `${chg}, ${orig}`.split(',')) {
        const clean = part.trim();
        const key = clean.toLowerCase().replace(/_/g, ' ');
        if (!clean || seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
      }
      return out.join(', ');
    }
    const end = /[.!?。]$/.test(chg) ? '' : '.';
    return `${chg}${end} ${orig}`;
  }

  function buildImg2ImgGraph(options = {}, ctx = {}) {
    const uploadedImage = String(ctx.uploadedImage || '').trim();
    const uploadedMask = String(ctx.uploadedMask || '').trim();
    const prefix = String(ctx.prefix || 'CreatorHub/Img2Img');
    if (!uploadedImage) throw new Error('바꿀 원본 이미지를 선택해 주세요.');

    const purpose = PURPOSES[options.purpose] ? options.purpose : 'refine';
    if (purpose === 'inpaint' && !uploadedMask) {
      throw new Error('부분 수정을 위해 수정할 영역을 그림 위에 칠해 주세요.');
    }

    const modelMeta = detectModelFamily(options.modelName, options.family);
    const family = modelMeta.family;
    const dialect = modelMeta.dialect;
    const preset = purposePreset(purpose, dialect);

    const promptText = String(options.prompt || '').trim();
    if (!promptText) throw new Error('보낼 프롬프트 또는 원래 설명을 입력해 주세요.');
    const negativeText = String(options.negative || '').trim();

    const clamp = (val, min, max, fallback) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const denoise = clamp(options.denoise, 0.05, 1.0, preset.defaultDenoise);
    const steps = options.samplingAuto !== false
      ? modelMeta.steps
      : Math.round(clamp(options.steps, 1, 100, modelMeta.steps));
    const cfg = options.samplingAuto !== false
      ? modelMeta.cfg
      : clamp(options.cfg, 1, 15, modelMeta.cfg);
    const samplerName = options.samplingAuto !== false
      ? modelMeta.sampler
      : String(options.sampler || modelMeta.sampler);
    const scheduler = options.samplingAuto !== false
      ? modelMeta.scheduler
      : String(options.scheduler || modelMeta.scheduler);

    const seedRaw = options.seed;
    const seed = options.randomSeed !== false || seedRaw === '' || seedRaw == null
      ? Math.floor(Math.random() * 2 ** 48)
      : Math.max(0, Math.floor(Number(seedRaw) || 0));

    const sizePlan = computeSizePlan({
      origWidth: options.origWidth,
      origHeight: options.origHeight,
      sizeChoice: options.sizeChoice || 'small_upscale',
      upscaleMode: options.upscaleMode || 'hires',
      purpose
    });

    const resizeMode = ['preserve', 'crop', 'fill'].includes(options.resizeMode) ? options.resizeMode : 'preserve';
    const upscalerName = String(options.upscaler || '').trim();
    const hiresDenoise = clamp(options.hiresDenoise, 0.05, 0.85, 0.35);
    const hiresSteps = Math.round(clamp(options.hiresSteps, 0, 60, 0)) || Math.max(4, Math.min(20, Math.round(steps * 0.5)));

    // Delegate Real / Qwen through their verified ComfyUI builders when requested
    if (family === 'real' && ctx.fineV4 && typeof ctx.fineV4.build === 'function') {
      const fineMode = purpose === 'inpaint' ? 'inpaint' : (purpose === 'refine' ? 'edit' : 'reference');
      const built = ctx.fineV4.build({
        mode: fineMode,
        prompt: promptText,
        negative: negativeText,
        size: `${sizePlan.drawWidth}x${sizePlan.drawHeight}`,
        steps,
        cfg,
        sampler: samplerName,
        scheduler,
        seed,
        randomSeed: false,
        denoise,
        inpaintDenoise: denoise,
        referenceStrength: clamp(1 - denoise * 0.4, 0.3, 1.0, 0.85),
        maskBlur: Number(options.maskBlur) || 8,
        modelName: modelMeta.modelName
      }, prefix, uploadedImage, uploadedMask);
      return { ...built, family, dialect, denoise, steps, cfg, sizePlan };
    }

    if (family === 'qwen' && ctx.qwenWorkflow && typeof ctx.qwenWorkflow.build === 'function') {
      const built = ctx.qwenWorkflow.build({
        mode: 'image',
        prompt: promptText,
        negative: negativeText,
        size: `${sizePlan.drawWidth}x${sizePlan.drawHeight}`,
        steps,
        cfg,
        scheduler,
        seed,
        randomSeed: false,
        modelName: modelMeta.modelName
      }, prefix, uploadedImage);
      return { ...built, family, dialect, denoise, steps, cfg, sizePlan };
    }

    const node = (class_type, inputs) => ({ class_type, inputs });
    const isMoss = family === 'moss';

    const graph = {
      '1': node('UNETLoader', { unet_name: modelMeta.modelName, weight_dtype: 'default' }),
      '2': node('CLIPLoader', {
        clip_name: isMoss ? 'qwen3.5_9b_int8_convrot.safetensors' : 'qwen_3_06b_base.safetensors',
        type: isMoss ? 'moss_image' : 'stable_diffusion',
        device: 'default'
      }),
      '3': node('VAELoader', {
        vae_name: isMoss ? 'flux2-vae.safetensors' : 'qwen_image_vae.safetensors'
      }),
      '4': node('CLIPTextEncode', { clip: ['2', 0], text: promptText }),
      '5': node('CLIPTextEncode', { clip: ['2', 0], text: negativeText }),
      '12': node('LoadImage', { image: uploadedImage }),
      '13': node('ImageScale', {
        image: ['12', 0],
        upscale_method: 'lanczos',
        width: sizePlan.drawWidth,
        height: sizePlan.drawHeight,
        crop: resizeCropMode(resizeMode)
      }),
      '14': node('VAEEncode', { pixels: ['13', 0], vae: ['3', 0] })
    };

    let modelRef = ['1', 0];
    if (isMoss) {
      graph['10'] = node('ModelSamplingAuraFlow', { model: modelRef, shift: modelMeta.shift || 5 });
      graph['11'] = node('SkipLayerGuidanceDiTSimple', {
        model: ['10', 0],
        double_layers: '',
        single_layers: '22',
        start_percent: 0,
        end_percent: 1
      });
      modelRef = ['11', 0];
    }

    let latentInput = ['14', 0];
    if (purpose === 'inpaint') {
      graph['15'] = node('LoadImage', { image: uploadedMask });
      graph['16'] = node('ImageScale', {
        image: ['15', 0],
        upscale_method: 'nearest-exact',
        width: sizePlan.drawWidth,
        height: sizePlan.drawHeight,
        crop: resizeCropMode(resizeMode)
      });
      graph['17'] = node('ImageToMask', { image: ['16', 0], channel: 'red' });
      graph['18'] = node('SetLatentNoiseMask', { samples: ['14', 0], mask: ['17', 0] });
      latentInput = ['18', 0];
    }

    graph['7'] = node('KSampler', {
      model: modelRef,
      positive: ['4', 0],
      negative: ['5', 0],
      latent_image: latentInput,
      seed,
      steps,
      cfg,
      sampler_name: samplerName,
      scheduler,
      denoise
    });

    graph['8'] = node('VAEDecode', { samples: ['7', 0], vae: ['3', 0] });
    let finalImageRef = ['8', 0];

    if (purpose === 'inpaint') {
      graph['19'] = node('ImageCompositeMasked', {
        destination: ['13', 0],
        source: finalImageRef,
        mask: ['17', 0],
        x: 0,
        y: 0,
        resize_source: false
      });
      finalImageRef = ['19', 0];
    } else if (sizePlan.needsHiresPass || sizePlan.needsPostUpscale) {
      let upscaledRef = finalImageRef;
      if (upscalerName) {
        graph['20'] = node('UpscaleModelLoader', { model_name: upscalerName });
        graph['21'] = node('ImageUpscaleWithModel', { upscale_model: ['20', 0], image: finalImageRef });
        upscaledRef = ['21', 0];
      }
      graph['22'] = node('ImageScale', {
        image: upscaledRef,
        upscale_method: 'lanczos',
        width: sizePlan.finalWidth,
        height: sizePlan.finalHeight,
        crop: 'disabled'
      });
      finalImageRef = ['22', 0];

      if (sizePlan.needsHiresPass) {
        graph['23'] = node('VAEEncode', { pixels: finalImageRef, vae: ['3', 0] });
        graph['24'] = node('KSampler', {
          model: modelRef,
          positive: ['4', 0],
          negative: ['5', 0],
          latent_image: ['23', 0],
          seed,
          steps: hiresSteps,
          cfg,
          sampler_name: samplerName,
          scheduler,
          denoise: hiresDenoise
        });
        graph['25'] = node('VAEDecode', { samples: ['24', 0], vae: ['3', 0] });
        finalImageRef = ['25', 0];
      }
    }

    graph['9'] = node('SaveImage', { images: finalImageRef, filename_prefix: prefix });

    return {
      graph,
      seed,
      width: sizePlan.finalWidth,
      height: sizePlan.finalHeight,
      family,
      dialect,
      denoise,
      steps,
      cfg,
      sizePlan
    };
  }

  function hasKorean(text = '') {
    return /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(String(text || ''));
  }

  function sanitizeComposedPrompt(raw = '') {
    let text = String(raw || '').trim();
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = /^```[a-zA-Z0-9_-]*\s*([\s\S]*?)\s*```$/.exec(text);
    if (fence) text = fence[1].trim();
    text = text.replace(/^(?:final\s+)?(?:positive\s+)?prompt\s*:\s*/i, '').trim();
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
      text = text.slice(1, -1).trim();
    }
    return text.replace(/\r?\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function buildPromptComposeMessages({
    originalPrompt = '',
    changeRequest = '',
    purpose = 'refine',
    dialect = 'natural',
    modelName = ''
  } = {}) {
    const orig = String(originalPrompt || '').trim();
    const chg = String(changeRequest || '').trim();
    const purposeMeta = PURPOSES[purpose] || PURPOSES.refine;
    const isTag = dialect === 'tag';

    const system = isTag
      ? [
          'You are an expert Stable Diffusion / Anima Danbooru-tag prompt editor for img2img.',
          'Output ONLY the final English Danbooru tag prompt (lowercase comma-separated tags). Never output markdown, code fences, labels, Korean characters, or explanations.',
          'Translate the user change request into precise English Danbooru tags (e.g., "raining outside, rain, wet window, overcast sky" for rain).',
          'If an original prompt is given, merge the new tags cleanly into it, preserving character identity, pose, outfit, and scene unless contradicted by the change request; remove or replace directly contradicting tags.',
          `Target editing goal: ${purposeMeta.label} (${purposeMeta.description}).`
        ].join('\n')
      : [
          'You are an expert image-generation prompt editor for MOSS / Krea2 / Qwen natural-language img2img models.',
          'Output ONLY the final English natural-language image prompt. Never output markdown, code fences, labels, Korean characters, or explanations.',
          'Translate any Korean descriptions or requested edits into vivid, concrete English visual language.',
          'If an original prompt is given, integrate the requested change seamlessly into a single coherent English description, preserving unaffected subjects and composition while updating or removing contradicting details.',
          `Target editing goal: ${purposeMeta.label} (${purposeMeta.description}).`
        ].join('\n');

    const userParts = [
      `Model: ${String(modelName || (isTag ? 'Anima (Danbooru tags)' : 'MOSS / Natural English'))}`,
      `Original prompt: ${orig || '(none — describe the requested image concisely in English)'}`,
      `Requested change (Korean or English): ${chg || '(refine and polish clean English prompt)'}`,
      'Return ONLY the final English prompt:'
    ];

    return [
      { role: 'system', content: system },
      { role: 'user', content: userParts.join('\n') }
    ];
  }

  const api = {
    PURPOSES,
    detectModelFamily,
    purposePreset,
    computeSizePlan,
    combinePrompts,
    hasKorean,
    sanitizeComposedPrompt,
    buildPromptComposeMessages,
    buildImg2ImgGraph
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GemmaImg2ImgWorkflow = api;
})(typeof window !== 'undefined' ? window : globalThis);
