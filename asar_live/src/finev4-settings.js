(function (root) {
  function migrate(input = {}) {
    const values = { ...input };
    if (values.fineV4IntegrationVersion === 1) return values;
    if (values.creatorRealMode === 'image') {
      values.creatorRealMode = values.creatorRealEditMethod === 'identity' ? 'edit' : 'reference';
      if (String(values.creatorRealImagePrompt || '').trim()) values.creatorRealPrompt = values.creatorRealImagePrompt;
    }
    if (!['text', 'random', 'reference', 'inpaint', 'edit'].includes(values.creatorRealMode)) values.creatorRealMode = 'text';
    const steps = Number(values.creatorRealSteps);
    values.creatorRealSteps = String(Number.isInteger(steps) && steps >= 8 && steps <= 12 ? steps : 10);
    values.creatorRealCfg = '1';
    if (!['euler', 'er_sde', 'res_multistep'].includes(values.creatorRealSampler)) values.creatorRealSampler = 'euler';
    values.creatorRealUseTextFusionLora = false;
    values.fineReferenceStrength ??= '0.85';
    // The old 4.0 fidelity scale is not the new FineV4 edit default.
    values.fineEditFidelity ??= '1';
    values.fineEditGrounding ??= '1024';
    for (const key of ['creatorRealWidth', 'creatorRealHeight']) {
      const fallback = key.endsWith('Width') ? 832 : 1216;
      const size = Number(values[key]);
      values[key] = String(Number.isFinite(size) && size >= 256 && size <= 4096 ? Math.round(size / 8) * 8 : fallback);
    }
    values.creatorRealSize = `${values.creatorRealWidth}x${values.creatorRealHeight}`;
    values.fineV4R2IVersion = 1;
    values.fineV4IntegrationVersion = 1;
    return values;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { migrate };
  else root.FineV4Settings = { migrate };
})(globalThis);
