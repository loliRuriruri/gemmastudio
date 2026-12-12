'use strict';

// SnapRef Compare queue planning (2..4 variants, fixed seed, settings-only vs live comparison).
(function (root) {
  const MIN_VARIANTS = 2;
  const MAX_VARIANTS = 4;
  const VALID_MODES = new Set(['cs', 'char', 'style', 'mix']);

  const MODE_LABELS_KO = {
    cs: '캐릭터+화풍',
    char: '캐릭터만',
    style: '화풍만',
    mix: '혼합'
  };
  const ROLE_LABELS_KO = {
    cs: '캐릭터+화풍',
    char: '캐릭터',
    style: '화풍'
  };

  function cloneRefs(refs) {
    return (Array.isArray(refs) ? refs : []).map(ref => ({ ...ref }));
  }

  function resolveCompareSeed(baseOptions = {}, explicitSeed, rng = Math.random) {
    if (explicitSeed !== undefined && explicitSeed !== null && explicitSeed !== '') {
      const n = Number(explicitSeed);
      if (Number.isSafeInteger(n) && n >= 0) return n;
    }
    if (baseOptions.randomSeed !== true) {
      const baseSeed = Number(baseOptions.seed);
      if (Number.isSafeInteger(baseSeed) && baseSeed >= 0) return baseSeed;
    }
    return Math.floor(rng() * 4294967295);
  }

  function formatStrengths(refs, snapRefMode = 'cs') {
    return (refs || []).map((r, i) => {
      const roleTag = snapRefMode === 'mix' ? `(${ROLE_LABELS_KO[r.role] || r.role || '참조'})` : '';
      return `${i + 1}번${roleTag} ${r.strength}`;
    }).join(', ');
  }

  function buildComparePlan(baseOptions = {}, variants = [], config = {}) {
    if (!Array.isArray(variants) || variants.length < MIN_VARIANTS || variants.length > MAX_VARIANTS) {
      throw new Error('SnapRef Compare는 2~4개의 비교 구성을 지정해야 합니다.');
    }
    const compareMode = config.compareMode === 'live' ? 'live' : 'settings-only';
    const seed = resolveCompareSeed(baseOptions, config.seed, config.rng);
    const baseRefs = cloneRefs(baseOptions.snapRefReferences);
    const baseMode = VALID_MODES.has(String(baseOptions.snapRefMode || '').toLowerCase())
      ? String(baseOptions.snapRefMode).toLowerCase()
      : 'cs';
    const baseFidelity = Number.isFinite(Number(baseOptions.snapRefFidelity))
      ? Math.max(0, Math.min(1, Number(baseOptions.snapRefFidelity)))
      : 1;
    const baseTwoChars = baseMode !== 'style' && baseOptions.snapRefTwoCharacters === true;

    const jobs = variants.map((variant, index) => {
      const v = variant && typeof variant === 'object' ? variant : {};
      const modeRaw = v.snapRefMode != null ? String(v.snapRefMode).trim().toLowerCase() : baseMode;
      const snapRefMode = VALID_MODES.has(modeRaw) ? modeRaw : baseMode;
      const snapRefTwoCharacters = snapRefMode !== 'style'
        && (v.snapRefTwoCharacters != null ? v.snapRefTwoCharacters === true : baseTwoChars);
      const snapRefFidelity = v.snapRefFidelity != null && Number.isFinite(Number(v.snapRefFidelity))
        ? Math.max(0, Math.min(1, Number(v.snapRefFidelity)))
        : baseFidelity;

      let refs = baseRefs.map(r => ({ ...r }));
      if (Array.isArray(v.references) && v.references.length) {
        refs = v.references.map(r => ({ ...r }));
      } else if (Array.isArray(v.strengths) && v.strengths.length) {
        refs = refs.map((r, slotIdx) => {
          const override = v.strengths[slotIdx];
          if (override == null || !Number.isFinite(Number(override))) return r;
          return { ...r, strength: Math.max(0, Math.min(2, Number(override))) };
        });
      }
      if (snapRefMode !== 'mix') {
        refs = refs.map(r => ({ ...r, role: snapRefMode }));
      }

      const label = String(v.label || `비교 ${index + 1}`).trim();
      const diffParts = [MODE_LABELS_KO[snapRefMode] || snapRefMode, `유지도 ${snapRefFidelity}`];
      if (snapRefTwoCharacters) diffParts.push('두 캐릭터');
      if (refs.length) diffParts.push(formatStrengths(refs, snapRefMode));

      const clonedOptions = {
        ...baseOptions,
        useSnapRef: true,
        snapRefVersion: 'v3',
        snapRefMode,
        snapRefTwoCharacters,
        snapRefFidelity,
        snapRefReferences: refs,
        seed,
        randomSeed: false,
        compareVariantLabel: label,
        compareMode
      };
      if (compareMode === 'settings-only') {
        clonedOptions.prompt = String(baseOptions.prompt || '');
        clonedOptions.negativePrompt = String(baseOptions.negativePrompt != null ? baseOptions.negativePrompt : (baseOptions.negative || ''));
        clonedOptions.negative = clonedOptions.negativePrompt;
      } else {
        const sourcePrompt = String(baseOptions.promptSource || baseOptions.prompt || '');
        clonedOptions.prompt = sourcePrompt;
      }

      return {
        index,
        label,
        compareMode,
        skipPromptConversion: compareMode === 'settings-only',
        diffSummary: diffParts.join(' · '),
        options: clonedOptions
      };
    });

    const modeLabel = compareMode === 'settings-only'
      ? '설정 단독 비교 (최종 프롬프트·시드 고정)'
      : '실사용 비교 (변환 차이 포함 · 시드 고정)';
    const summaryLines = [
      `${jobs.length}개 비교 작업을 순차 제출합니다.`,
      `방식: ${modeLabel}`,
      `고정 시드: ${seed}`,
      ...jobs.map((job, idx) => `${idx + 1}. ${job.label} — ${job.diffSummary}`)
    ];

    return {
      count: jobs.length,
      compareMode,
      seed,
      jobs,
      summaryText: summaryLines.join('\n')
    };
  }

  const api = {
    MIN_VARIANTS,
    MAX_VARIANTS,
    resolveCompareSeed,
    buildComparePlan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SnapRefCompare = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
