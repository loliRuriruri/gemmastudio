/* Provisional workload estimates, not benchmark claims. Completed local runs
   replace these priors; only comparable workloads on the same device are used. */
(function (root) {
  const positive = (n, fallback) => Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : fallback;
  function videoSteps(options = {}) {
    const fallback = options.videoModel === '10eros-beta5-turbo' || options.videoModel === 'h3-triprism' ? 8 : options.quality === 'turbo' ? 4 : 20;
    const raw = options.steps;
    return raw === undefined || raw === null || String(raw).trim() === '' || !Number.isFinite(Number(raw))
      ? fallback : Math.max(1, Math.min(100, Math.round(Number(raw))));
  }
  function percentile(sorted, fraction) {
    const index = (sorted.length - 1) * fraction;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  }
  function workload(options = {}) {
    const kind = ['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(options.kind) ? options.kind : 'real';
    const [width, height] = String(options.size || '1024x1024').split('x').map(Number);
    const mp = positive(width, 1024) * positive(height, 1024) / 1e6;
    const mode = ['v2v', 'controlnet', 'motion', 'image', 'inpaint', 'layer'].includes(options.mode) ? options.mode : 'text';
    const seconds = mode === 'controlnet' ? Math.max(5, Math.min(15, positive(options.duration, 5))) : Math.min(149, positive(options.duration, 5));
    const steps = kind === 'video' ? videoSteps(options) : positive(options.steps, kind === 'ming' ? 12 : kind === 'real' ? 15 : 30);
    const sampler = /heun|sde/.test(options.sampler || '') ? 1.2 : 1;
    const units = kind === 'video'
      ? (mp / .4) ** 1.15 * (seconds / 5) ** 1.1 * steps / 8 * (['v2v', 'controlnet', 'motion'].includes(mode) ? 1.4 : 1) * (options.enableAudio ? 1.15 : 1) * (options.saveAnimatedWebp ? 1.08 : 1)
      : mp ** 1.1 * steps / (kind === 'real' ? 15 : 30) * sampler * (mode === 'image' ? 1.2 : 1) * (options.useLoras || options.useTextFusionLora ? 1.1 : 1);
    return { key: `${kind}:${mode}:${options.hires ? 'hires' : 'generate'}:${kind === 'video' ? mode === 'controlnet' ? `controlnet-fit-timing-v5:${options.quality || 'quality'}` : mode === 'v2v' ? options.quality === 'turbo' ? 'ref2va-timing-v5:turbo4-v01' : 'ref2va-timing-v5:quality' : options.quality || 'quality' : kind === 'anima' ? 'anima-base-v1' : options.model || 'default'}`, units, mp, kind };
  }
  const baseWorkload = workload;
  function motionWorkload(options = {}) {
    const beta5 = options.kind === 'video' && options.videoModel === '10eros-beta5-turbo';
    const work = baseWorkload(beta5 ? { ...options, quality: 'turbo' } : options);
    if (beta5) work.key += ':10eros-beta5-turbo-int8-v1';
    if (options.kind === 'video' && options.videoModel === 'h3-singularity') work.key += ':singularity-ref2va-pruned-v13';
    if (options.kind === 'video' && options.videoModel === 'h3-triprism') work.key += ':triprism-turbofusion-int8-v1';
    if (options.kind === 'qwen') work.key += ':qwen21:direct';
    if (options.kind === 'moss') {
      const mm = String(options.modelName || options.model || '').toLowerCase();
      if (mm.includes('mossyume') || mm.includes('yume')) work.key += ':mossyume';
      else if (mm.includes('base')) work.key += ':base';
      else work.key += ':sft';
      if (options.useSnapRef && options.mode === 'text') work.key += ':snapref';
    }
    if (options.kind === 'ming') work.key += `:ming02:${options.mode || 'text'}`;
    if (options.kind === 'real' && ['reference', 'edit', 'inpaint'].includes(options.mode)) {
      work.key += `:finev4-${options.mode}-v1`;
      if (options.mode === 'reference') work.key += `:${options.referenceMethod || 'appearance'}`;
      if (options.mode === 'inpaint') work.units *= positive(options.inpaintInnerSteps, 4);
    }
    if (options.kind === 'real' && options.mode === 'image' && options.editMethod !== 'identity') work.key += ':standard-i2i-v1';
    if (options.kind === 'video' && options.mode === 'text' && options.useReference) { work.key += ':r2v-v1'; work.units *= 1.4; }
    if (options.kind === 'anima' && options.mode !== 'nude') {
      const m = String(options.modelName || (String(options.model || '').toLowerCase().includes('anima') ? options.model : '') || '').toLowerCase();
      const prof = String(options.animaProfile || '').toLowerCase();
      if (prof !== 'base') {
        if (m.includes('1.2b') || prof === 'turbo_b') work.key += ':turbo_b';
        else if (m.includes('turbo') || prof === 'turbo') work.key += ':turbo';
        else if (m.includes('aesthetic') || prof === 'aesthetic') work.key += ':aesthetic';
      }
      if (options.animaQuality?.mode === 'detail') {
        const q = options.animaQuality;
        work.key += `:detail:${q.method === 'dedicated' ? 'dedicated' : 'general'}:${q.upscale ? `ai${q.scale || 1.5}` : q.hires ? `hr${q.scale || 1.5}` : 'face'}`;
        work.units *= q.upscale || q.hires ? 1.55 : 1.2;
      } else if (options.mode === 'image' && options.animaPostprocess === 'upscale') work.key += ':upscale';
      if (options.mode !== 'image' && options.useSnapRef) {
        work.key += `:snapref-${String(options.snapRefMode || 'cs').toLowerCase()}`;
      }
    }
    if (options.kind === 'video' && options.motionBoosterMode && options.useMotionBooster !== false && Number(options.motionBoosterStrength ?? 0.7) !== 0) work.key += ':motion-bypass-v1';
    return work;
  }
  function estimate(options, context = {}) {
    const work = motionWorkload(options);
    const hardware = context.hardware || {};
    const samples = (Array.isArray(context.samples) ? context.samples : []).filter(s => s && s.key === work.key && s.hardware === hardware.id && s.version === 1 && positive(s.units, 0) && positive(s.ms, 0) && work.units / s.units >= .25 && work.units / s.units <= 4).slice(-12);
    const rates = samples.map(s => s.ms / s.units).sort((a, b) => a - b);
    const measured = rates.length > 0;
    const vram = Math.round(positive(hardware.vramGB, 0) * 10) / 10;
    // Memory pressure can cause offloading; VRAM capacity is not compute speed.
    const pressure = /\bcpu\b/i.test(hardware.name || '') ? 15 : vram ? work.kind === 'video' ? vram < 12 ? 3 : vram < 20 ? 1.7 : 1 : vram < 8 ? 2.5 : vram < 12 ? 1.4 : 1 : 1.8;
    const median = measured ? percentile(rates, .5) : (work.kind === 'video' ? 240000 : work.kind === 'real' ? 45000 : 90000) * pressure;
    const center = measured ? median * work.units : median * work.units + (work.kind === 'video' ? 60000 : 20000);
    // Show observed typical variation, not a speculative worst-case multiplier.
    const typicalRange = rates.length >= 4;
    const low = typicalRange ? percentile(rates, .25) * work.units : center;
    const high = typicalRange ? percentile(rates, .75) * work.units : center;
    return { center, low, high, measured, typicalRange, count: samples.length };
  }
  function duration(ms) {
    const seconds = Math.max(5, Math.round(ms / 5000) * 5);
    if (seconds < 60) return `${seconds}초`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}분`;
    return `${(seconds / 3600).toFixed(1)}시간`;
  }
  const api = { videoSteps, workload: motionWorkload, estimate, duration, range: value => duration(value.low) === duration(value.high) ? duration(value.low) : `${duration(value.low)}~${duration(value.high)}` };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CreatorEstimates = api;
})(globalThis);
