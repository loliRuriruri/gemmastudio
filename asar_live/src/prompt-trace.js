'use strict';

// Read a graph object that was already built. Do not invent a second graph or a second seed.
(function (root) {
  function nodesOf(graph) {
    return Object.entries(graph || {}).map(([id, node]) => ({
      id,
      classType: String(node && node.class_type || ''),
      inputs: (node && node.inputs) || {}
    }));
  }

  function firstOf(nodes, type) {
    return nodes.find(node => node.classType === type) || null;
  }

  function allOf(nodes, type) {
    return nodes.filter(node => node.classType === type);
  }

  function textOf(value) {
    if (Array.isArray(value)) return '';
    return value == null ? '' : String(value);
  }

  function captureSubmission(graph, request) {
    const source = request || {};
    const nodes = nodesOf(graph);
    const unet = firstOf(nodes, 'UNETLoader');
    const clip = firstOf(nodes, 'CLIPLoader');
    const vae = firstOf(nodes, 'VAELoader');
    const loras = allOf(nodes, 'LoraLoader').concat(allOf(nodes, 'LoraLoaderModelOnly')).map(node => ({
      id: node.id,
      name: textOf(node.inputs.lora_name),
      strength: node.inputs.strength_model != null ? node.inputs.strength_model : node.inputs.strength
    }));
    const encodes = allOf(nodes, 'CLIPTextEncode');
    const ksampler = firstOf(nodes, 'KSampler') || firstOf(nodes, 'KSamplerAdvanced');
    const rs = firstOf(nodes, 'RSMultiCharacterSampler');
    const latent = firstOf(nodes, 'EmptyLatentImage') || firstOf(nodes, 'EmptySD3LatentImage') || firstOf(nodes, 'EmptyFlux2LatentImage') || firstOf(nodes, 'EmptyQwenImageLayeredLatentImage');
    const camNode = firstOf(nodes, 'RSCameraControl') || firstOf(nodes, 'RSAtelierSphereCameraControl');
    let camera = null;
    if (source.cameraDebug && typeof source.cameraDebug === 'object') {
      const d = source.cameraDebug;
      camera = {
        enabled: d.enabled !== false,
        conditioningSource: d.conditioningSource || 'prompt-only',
        viewpointPrompt: String(d.viewpointPrompt || ''),
        originalPositive: String(d.originalPositive || ''),
        finalPositive: String(d.finalPositive || ''),
        negativeGuardApplied: d.negativeGuardApplied === true,
        negativeGuardTags: Array.isArray(d.negativeGuardTags) ? d.negativeGuardTags.slice() : [],
        rearFaceFiltered: d.rearFaceFiltered === true,
        removedFaceTags: Array.isArray(d.removedFaceTags) ? d.removedFaceTags.slice() : [],
        loraName: String(d.loraName || ''),
        loraStrength: d.angles && d.angles.loraStrength != null ? Number(d.angles.loraStrength) : 0,
        nodeClass: String(d.nodeClass || ''),
        controlImage: null,
        angles: d.angles ? { ...d.angles } : null
      };
    } else if (camNode) {
      const ci = camNode.inputs || {};
      camera = {
        enabled: ci.enabled !== false,
        conditioningSource: Number(ci.lora_strength || 0) > 0 ? 'node+lora' : 'node-only',
        viewpointPrompt: '',
        originalPositive: '',
        finalPositive: '',
        negativeGuardApplied: false,
        negativeGuardTags: [],
        rearFaceFiltered: false,
        removedFaceTags: [],
        loraName: '',
        loraStrength: Number(ci.lora_strength || 0),
        nodeClass: camNode.classType,
        controlImage: null,
        angles: {
          azimuth: ci.azimuth,
          elevation: ci.elevation,
          distance: ci.distance,
          roll: ci.roll,
          strength: ci.strength,
          loraStrength: Number(ci.lora_strength || 0)
        }
      };
    }
    const rsPrompts = allOf(nodes, 'PrimitiveStringMultiline');
    const snapSimple = firstOf(nodes, 'SnapRefSimple');
    const snapSockets = firstOf(nodes, 'SnapRefMixSockets');
    const snapAnima = firstOf(nodes, 'SnapRef');
    const snapMoss = firstOf(nodes, 'SnapRefMossAdvanced');
    const snapNode = snapSimple || snapSockets || snapAnima || snapMoss;
    let snapRef = null;
    if (snapNode) {
      const snapInputs = snapNode.inputs || {};
      const weights = [];
      let strengthScale = snapMoss ? 'linear' : 'log';
      let mixRoles = [];
      if (snapSockets && snapNode === snapSockets) {
        const characterRole = snapInputs.character_mode === 'Character & Style' ? 'cs' : 'char';
        const socketRefs = [
          ['character', characterRole], ['character_2', characterRole],
          ['style', 'style'], ['style_2', 'style']
        ];
        for (const [socket, role] of socketRefs) {
          const connection = snapInputs[socket];
          const weight = Number((role === 'style' ? snapInputs.style_strength : snapInputs.character_strength) ?? 1);
          if (!Array.isArray(connection) || !Number.isFinite(weight) || weight <= 0) continue;
          const loadImage = nodes.find(node => node.id === String(connection[0]) && node.classType === 'LoadImage');
          const reference = textOf(loadImage?.inputs.image);
          weights.push({ slot: weights.length + 1, role, weight, ...(reference ? { reference } : {}) });
        }
        snapRef = {
          nodeClass: snapNode.classType,
          adapter: textOf(snapInputs.adapter),
          mode: 'mix',
          refCount: weights.length,
          weights,
          mixRoles: weights.map(ref => ref.role),
          strengthScale: 'linear',
          strength: null,
          twoCharacters: snapInputs.two_characters === true,
          fidelity: snapInputs.fidelity != null ? Number(snapInputs.fidelity) : null,
          background: ''
        };
      } else if (snapSimple) {
        strengthScale = 'linear';
        const rawMode = textOf(snapInputs.mode || 'Mix').toLowerCase();
        const modeKey = rawMode === 'mix' ? 'mix' : rawMode === 'character' ? 'char' : rawMode === 'style' ? 'style' : 'cs';
        const roleParts = textOf(snapInputs.mix_roles || '').split(',').map(s => s.trim()).filter(Boolean);
        for (let slot = 1; slot <= 8; slot += 1) {
          const refKey = slot === 1 ? 'reference' : `reference_${slot}`;
          const strKey = slot === 1 ? 'strength' : `strength_${slot}`;
          const refVal = textOf(snapInputs[refKey]);
          if (refVal && refVal !== 'none') {
            const w = snapInputs[strKey] != null ? Number(snapInputs[strKey]) : 1;
            if (!Number.isFinite(w) || w <= 0) continue;
            const role = modeKey === 'mix'
              ? (['cs', 'char', 'style'].includes(roleParts[slot - 1]) ? roleParts[slot - 1] : (slot === 1 ? 'char' : 'style'))
              : modeKey;
            weights.push({ slot, weight: w, role, reference: refVal });
            mixRoles.push(role);
          }
        }
        snapRef = {
          nodeClass: snapNode.classType,
          adapter: textOf(snapInputs.adapter),
          mode: modeKey,
          refCount: weights.length,
          weights,
          mixRoles,
          strengthScale,
          strength: null,
          ...(snapInputs.two_characters === true ? { twoCharacters: true } : {}),
          fidelity: snapInputs.fidelity != null ? Number(snapInputs.fidelity) : null,
          background: '',
          ...(source.snapRefNodeRevision ? { officialNodeRevision: String(source.snapRefNodeRevision) } : {}),
          ...(source.snapRefWorkflowId ? { workflowId: String(source.snapRefWorkflowId) } : {})
        };
      } else {
        if (snapAnima) {
          if (snapInputs.image != null) weights.push({ slot: 1, weight: snapInputs.weight_1 != null ? Number(snapInputs.weight_1) : 1 });
          if (snapInputs.image_2 != null) weights.push({ slot: 2, weight: snapInputs.weight_2 != null ? Number(snapInputs.weight_2) : 1 });
          if (snapInputs.image_3 != null) weights.push({ slot: 3, weight: snapInputs.weight_3 != null ? Number(snapInputs.weight_3) : 1 });
        } else {
          for (let slot = 1; slot <= 4; slot += 1) {
            if (snapInputs[`image_${slot}`] != null) weights.push({ slot, weight: snapInputs[`weight_${slot}`] != null ? Number(snapInputs[`weight_${slot}`]) : 1 });
          }
        }
        snapRef = {
          nodeClass: snapNode.classType,
          adapter: textOf(snapInputs.adapter),
          mode: snapAnima ? textOf(snapInputs.mode || 'cs') : 'moss',
          refCount: weights.length,
          weights,
          strength: snapInputs.strength != null ? Number(snapInputs.strength) : null,
          ...(snapAnima && snapInputs.two_characters === true ? { twoCharacters: true } : {}),
          fidelity: snapInputs.fidelity != null ? Number(snapInputs.fidelity) : null,
          background: snapMoss ? textOf(snapInputs.background || 'auto') : '',
          ...(source.snapRefNodeRevision ? { officialNodeRevision: String(source.snapRefNodeRevision) } : {}),
          ...(source.snapRefWorkflowId ? { workflowId: String(source.snapRefWorkflowId) } : {})
        };
      }
    }
    let positive = '';
    let negative = '';
    let width = null;
    let height = null;
    let steps = null;
    let cfg = null;
    let sampler = '';
    let scheduler = '';
    let submittedSeed = null;
    let seedField = '';
    if (rs) {
      positive = textOf(rs.inputs.prompt);
      negative = textOf(rs.inputs.negative_prompt);
      width = rs.inputs.width;
      height = rs.inputs.height;
      steps = rs.inputs.steps;
      cfg = rs.inputs.cfg;
      sampler = textOf(rs.inputs.sampler_name);
      scheduler = textOf(rs.inputs.scheduler);
      submittedSeed = rs.inputs.seed;
      seedField = 'seed';
    } else if (ksampler) {
      positive = textOf(encodes[0] && encodes[0].inputs.text);
      negative = textOf(encodes[1] && encodes[1].inputs.text);
      steps = ksampler.inputs.steps;
      cfg = ksampler.inputs.cfg;
      sampler = textOf(ksampler.inputs.sampler_name);
      scheduler = textOf(ksampler.inputs.scheduler);
      if (Object.prototype.hasOwnProperty.call(ksampler.inputs, 'noise_seed')) {
        submittedSeed = ksampler.inputs.noise_seed;
        seedField = 'noise_seed';
      } else {
        submittedSeed = ksampler.inputs.seed;
        seedField = 'seed';
      }
      width = latent && latent.inputs.width;
      height = latent && latent.inputs.height;
    } else {
      const ksel = firstOf(nodes, 'KSamplerSelect');
      const lcm = firstOf(nodes, 'SamplerLCM');
      const bsched = firstOf(nodes, 'BasicScheduler');
      const basicGuider = firstOf(nodes, 'BasicGuider');
      const cfgGuider = firstOf(nodes, 'CFGGuider');
      const fluxShift = firstOf(nodes, 'ModelSamplingFlux');
      const mingEditNode = firstOf(nodes, 'TextEncodeMingImageEdit');
      if (mingEditNode) {
        positive = textOf(mingEditNode.inputs.prompt);
        if (cfgGuider && Array.isArray(cfgGuider.inputs.negative)) {
          const negId = String(cfgGuider.inputs.negative[0]);
          const negNode = nodes.find(node => node.id === negId);
          if (negNode) negative = textOf(negNode.inputs.text);
        }
      } else {
        if (encodes.length && !positive) positive = textOf(encodes[0].inputs.text);
        if (encodes.length > 1 && !negative) negative = textOf(encodes[1].inputs.text);
      }
      if (ksel) sampler = textOf(ksel.inputs.sampler_name);
      else if (lcm) sampler = 'lcm';
      if (bsched) {
        if (bsched.inputs.steps != null) steps = bsched.inputs.steps;
        if (bsched.inputs.scheduler != null) scheduler = textOf(bsched.inputs.scheduler);
      }
      if (cfgGuider && cfgGuider.inputs.cfg != null) cfg = cfgGuider.inputs.cfg;
      else if (basicGuider) cfg = 1;
      if (latent) {
        if (latent.inputs.width != null) width = latent.inputs.width;
        if (latent.inputs.height != null) height = latent.inputs.height;
      } else if (fluxShift) {
        if (fluxShift.inputs.width != null) width = fluxShift.inputs.width;
        if (fluxShift.inputs.height != null) height = fluxShift.inputs.height;
      }
    }
    if (!positive) {
      const qwen = firstOf(nodes, 'TextEncodeQwenImage21');
      if (qwen) {
        positive = textOf(qwen.inputs.prompt);
        negative = textOf(qwen.inputs.negative_prompt);
      }
    }
    if (!seedField) {
      const noise = firstOf(nodes, 'RandomNoise');
      if (noise && Object.prototype.hasOwnProperty.call(noise.inputs, 'noise_seed')) {
        submittedSeed = noise.inputs.noise_seed;
        seedField = 'noise_seed';
      }
    }
    const cfgNumber = Number(cfg);
    let negativeGuidance = 'unconfirmed';
    if (rs) negativeGuidance = 'rs-unconfirmed';
    else if (ksampler && ksampler.classType === 'KSampler' && cfgNumber === 1) negativeGuidance = 'cfg1-comfy-ignores-negative';
    else if (ksampler && cfgNumber > 1) negativeGuidance = 'cfg-applied';
    return {
      requestId: String(source.requestId || ''),
      path: String(source.path || source.target || ''),
      via: source.via || '',
      contractValidated: source.contractValidated === true,
      cacheHit: source.cacheHit === true,
      bypass: source.bypass || '',
      positive,
      negative,
      negativeSource: source.negativeSource || '',
      userNegative: source.userNegative == null ? '' : String(source.userNegative),
      convertedNegative: source.convertedNegative == null ? '' : String(source.convertedNegative),
      unet: unet ? textOf(unet.inputs.unet_name) : '',
      clip: clip ? { name: textOf(clip.inputs.clip_name), type: textOf(clip.inputs.type) } : null,
      vae: vae ? textOf(vae.inputs.vae_name) : '',
      loras,
      snapRef,
      camera,
      width,
      height,
      steps,
      cfg,
      sampler,
      scheduler,
      seedMode: source.seedMode || '',
      seedField,
      submittedSeed,
      runtimeSeed: null,
      runtimeSeedStatus: 'unconfirmed',
      rsSlots: rsPrompts.map(node => ({ id: node.id, text: textOf(node.inputs.value) })),
      subjectIds: Array.isArray(source.subjectIds) ? source.subjectIds.slice() : [],
      dataRevision: String(source.dataRevision || ''),
      appearanceNotes: Array.isArray(source.appearanceNotes) ? source.appearanceNotes.slice() : [],
      negativeGuidance,
      recommendation: source.recommendation || null,
      conversionMeta: source.conversionMeta || null,
      queueId: source.queueId || null,
      submittedAt: source.submittedAt || null
    };
  }

  const api = { captureSubmission };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptTrace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
