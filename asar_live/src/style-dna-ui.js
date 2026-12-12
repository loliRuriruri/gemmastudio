'use strict';

(function (root) {
  const ALLOWED_LAYERS = ['overview', 'palette', 'lighting', 'materials_geometry'];
  const LAYER_LABELS = {
    overview: '개요·매체',
    palette: '색감·명암',
    lighting: '조명·분위기',
    materials_geometry: '선화·질감',
  };
  const STRENGTH_LABELS = {
    weak: '약함 (최대 2)',
    balanced: '균형 (최대 4)',
    strong: '강함 (최대 7)',
  };

  function sha256FallbackClient(text) {
    // Browser never creates authoritative snapshot hashes; main/IPC returns authoritative sha256.
    return `client:${String(text || '').length}`;
  }

  function createStyleDnaController({
    api,
    getContext,
    setHostTab,
    showToast = () => {},
    debounceMs = 180,
  }) {
    const state = {
      enabled: false,
      collapsed: true,
      style: null,
      styleHash: '',
      presetId: null,
      presetRevision: null,
      presetName: '',
      presets: [],
      enabledLayers: [...ALLOWED_LAYERS],
      strength: 'balanced',
      bypassCache: false,
      selectedImagePath: '',
      selectedImageName: '',
      isExtracting: false,
      extractReqSeq: 0,
      extractRequestId: '',
      canceledExtractIds: new Set(),
      dirtyJsonText: false,
      dirtyJsonNeedsConfirm: false,
      lastPreview: null,
      statusInfo: null,
      statusMessage: '',
      statusTone: 'info', // info | warn | err | ok
      pendingConfirmResolver: null,
    };

    let els = null;
    let debounceTimer = null;
    let compileSeq = 0;

    function byId(id) {
      return typeof document !== 'undefined' ? document.getElementById(id) : null;
    }

    function captureEls() {
      els = {
        panel: byId('creatorStyleDnaPanel'),
        animaHost: byId('creatorAnimaStyleDnaHost'),
        mossHost: byId('creatorMossStyleDnaHost'),
        unsupportedBanner: byId('creatorStyleDnaUnsupportedNotice'),
        enabled: byId('sdnaEnabled'),
        foldBtn: byId('sdnaFoldBtn'),
        summary: byId('sdnaSummary'),
        modelBadge: byId('sdnaModelBadge'),
        body: byId('sdnaBody'),
        presetSearch: byId('sdnaPresetSearch'),
        presetSelect: byId('sdnaPresetSelect'),
        presetName: byId('sdnaPresetName'),
        savePresetBtn: byId('sdnaSavePresetBtn'),
        renamePresetBtn: byId('sdnaRenamePresetBtn'),
        replacePresetBtn: byId('sdnaReplacePresetBtn'),
        deletePresetBtn: byId('sdnaDeletePresetBtn'),
        exportCopyBtn: byId('sdnaExportCopyBtn'),
        exportFileBtn: byId('sdnaExportFileBtn'),
        pickImageBtn: byId('sdnaPickImageBtn'),
        clearImageBtn: byId('sdnaClearImageBtn'),
        imageName: byId('sdnaImageName'),
        bypassCache: byId('sdnaBypassCache'),
        extractBtn: byId('sdnaExtractBtn'),
        cancelExtractBtn: byId('sdnaCancelExtractBtn'),
        extractBanner: byId('sdnaExtractBanner'),
        importFileBtn: byId('sdnaImportFileBtn'),
        jsonInput: byId('sdnaJsonInput'),
        applyJsonBtn: byId('sdnaApplyJsonBtn'),
        jsonDirtyBadge: byId('sdnaJsonDirtyBadge'),
        summaryCard: byId('sdnaSummaryCard'),
        measurements: byId('sdnaMeasurements'),
        swatches: byId('sdnaSwatches'),
        layerSummary: byId('sdnaLayerSummary'),
        readOnlyBadges: byId('sdnaReadOnlyBadges'),
        layerChecks: typeof document !== 'undefined' ? [...document.querySelectorAll('[data-sdna-layer]')] : [],
        strengthBtns: typeof document !== 'undefined' ? [...document.querySelectorAll('[data-sdna-strength]')] : [],
        confirmGate: byId('sdnaConfirmGate'),
        confirmApplyBtn: byId('sdnaConfirmApplyBtn'),
        confirmCancelBtn: byId('sdnaConfirmCancelBtn'),
        previewSlot: byId('sdnaPreviewSlot'),
        previewStatus: byId('sdnaPreviewStatus'),
        finalPromptPreview: byId('sdnaFinalPromptPreview'),
        appliedChips: byId('sdnaAppliedChips'),
        skippedChips: byId('sdnaSkippedChips'),
      };
    }

    function setBanner(message, tone = 'info') {
      state.statusMessage = String(message || '');
      state.statusTone = tone;
      if (els?.extractBanner) {
        els.extractBanner.textContent = state.statusMessage || '참조 이미지를 고르거나 저장된 프리셋·JSON을 선택하세요. (원본 이미지·썸네일은 디스크에 저장되지 않습니다)';
        els.extractBanner.dataset.tone = tone;
      }
    }

    function currentContext() {
      const ctx = typeof getContext === 'function' ? (getContext() || {}) : {};
      return {
        kind: String(ctx.kind || '').toLowerCase(),
        modelName: String(ctx.modelName || ''),
        mode: String(ctx.mode || 'text').toLowerCase(),
        presetMode: String(ctx.presetMode || ''),
        useSnapRef: Boolean(ctx.useSnapRef),
        useRsSampler: Boolean(ctx.useRsSampler),
        structuredJson: Boolean(ctx.structuredJson),
        basePrompt: String(ctx.basePrompt || ''),
        sourcePrompt: String(ctx.sourcePrompt || ''),
        negativePrompt: String(ctx.negativePrompt || ''),
        randomMode: Boolean(ctx.randomMode),
      };
    }

    function localEligibility(ctx) {
      if (ctx.kind !== 'anima' && ctx.kind !== 'moss') {
        return { eligible: false, modelId: null, reason: 'UNSUPPORTED_TAB', detail: `${ctx.kind || '현재'} 탭은 Style DNA 미지원 · 기본 생성 유지` };
      }
      if (ctx.mode !== 'text' || ctx.randomMode || ctx.presetMode === 'random') {
        return { eligible: false, modelId: null, reason: 'UNSUPPORTED_MODE', detail: '텍스트 → 이미지 모드에서만 Style DNA가 동작합니다 · 기본 생성 유지' };
      }
      if (ctx.useSnapRef) {
        return { eligible: false, modelId: null, reason: 'SNAPREF_BYPASS', detail: 'SnapRef 사용 중 · Style DNA 비활성(기존 경로 유지)' };
      }
      if (ctx.useRsSampler) {
        return { eligible: false, modelId: null, reason: 'RS_BYPASS', detail: '다인 샘플러(RS) 사용 중 · Style DNA 비활성(기존 경로 유지)' };
      }
      if (ctx.structuredJson || (ctx.kind === 'moss' && ctx.basePrompt.trim().startsWith('{'))) {
        return { eligible: false, modelId: null, reason: 'LAYOUT_JSON_BYPASS', detail: '레이아웃 JSON 입력 · Style DNA 비활성' };
      }
      const baseFile = ctx.modelName.split(/[\\/]/).pop().toLowerCase();
      let modelId = null;
      if (ctx.kind === 'anima') {
        if (!baseFile || baseFile === 'anima-base-v1.0.safetensors') modelId = 'anima:base';
        else if (baseFile === 'anima-aesthetic-v1.1.safetensors') modelId = 'anima:aesthetic';
        else if (baseFile === 'anima-turbo-v1.2.safetensors') modelId = 'anima:turbo';
        else if (baseFile === 'anima-turbo-v1.2b.safetensors') modelId = 'anima:turbo_b';
      } else if (ctx.kind === 'moss') {
        if (!baseFile || baseFile === 'moss_image_sft_int8_convrot.safetensors') modelId = 'moss:sft_int8';
        else if (baseFile === 'moss_image_base_int8_convrot.safetensors') modelId = 'moss:base_int8';
        else if (baseFile === 'mossyume_v02_int8_convrot.safetensors' || baseFile === 'mossyume_v01_int8_convrot.safetensors') modelId = 'moss:yume_int8';
        else if (baseFile === 'moss_image_sft_bf16.safetensors') modelId = 'moss:sft_bf16';
        else if (baseFile === 'moss_image_base_bf16.safetensors') modelId = 'moss:base_bf16';
      }
      if (!modelId) {
        return { eligible: false, modelId: null, reason: 'UNSUPPORTED_MODEL', detail: `미지원 모델(${ctx.modelName || 'custom'}) · 기본 생성 유지` };
      }
      const catalog = state.statusInfo?.supportedModels;
      if (catalog && catalog[modelId] && catalog[modelId].installed !== true) {
        return { eligible: false, modelId, reason: 'MODEL_NOT_INSTALLED', detail: `미설치 모델(${catalog[modelId].checkpointFile}) · 기본 생성 유지` };
      }
      return { eligible: true, modelId, reason: '', detail: `지원: ${modelId}` };
    }

    function mountToTab(tab) {
      if (!els?.panel) return;
      const target = tab === 'anima' ? els.animaHost : tab === 'moss' ? els.mossHost : null;
      if (target) {
        if (els.panel.parentElement !== target) {
          target.appendChild(els.panel);
        }
        els.panel.hidden = false;
        if (els.unsupportedBanner) els.unsupportedBanner.hidden = true;
      } else {
        els.panel.hidden = true;
        if (els.unsupportedBanner) {
          els.unsupportedBanner.hidden = !state.enabled;
        }
      }
      if (typeof setHostTab === 'function') setHostTab(tab);
    }

    function renderSummaryCard() {
      if (!els?.summaryCard) return;
      if (!state.style) {
        els.summaryCard.hidden = true;
        return;
      }
      els.summaryCard.hidden = false;
      const s = state.style;
      const m = s.measurements || {};
      const dims = m.width && m.height ? `${m.width}×${m.height} (${m.aspect_ratio || ''})` : '실측 대기';
      if (els.measurements) {
        els.measurements.textContent = `CPU 실측: ${dims} · hash=${String(state.styleHash || '').slice(0, 12)}`;
      }
      if (els.swatches) {
        els.swatches.replaceChildren();
        const palette = Array.isArray(m.colors) ? m.colors : [];
        for (const item of palette.slice(0, 6)) {
          const chip = document.createElement('span');
          chip.className = 'sdna-swatch';
          const box = document.createElement('i');
          box.className = 'sdna-swatch-box';
          const hex = /^#[0-9a-fA-F]{6}$/.test(String(item.hex || '')) ? item.hex : '#888888';
          box.style.backgroundColor = hex;
          const label = document.createElement('span');
          const pctVal = Number.isFinite(Number(item.share_bp)) ? (Number(item.share_bp) / 100) : item.percent;
          const pct = Number.isFinite(Number(pctVal)) ? ` (${Number(pctVal).toFixed(1)}%)` : '';
          label.textContent = `${hex.toUpperCase()}${pct}`;
          chip.append(box, label);
          els.swatches.appendChild(chip);
        }
      }
      if (els.layerSummary) {
        const ov = s.overview || {};
        const pal = s.palette || {};
        const lgt = s.lighting || {};
        const mat = s.materials_geometry || {};
        const lines = [
          `[개요] 매체 ${ov.medium ?? '-'} / 렌더링 ${ov.rendering ?? '-'}`,
          `[색감] 배색 ${pal.scheme ?? '-'} / 채도 ${pal.saturation ?? '-'} / 색온도 ${pal.temperature ?? '-'} / 대비 ${pal.contrast ?? '-'}`,
          `[조명] 방향 ${lgt.direction ?? '-'} / 질 ${lgt.quality ?? '-'} / 분위기 ${lgt.atmosphere ?? '-'} / 그레인 ${lgt.film_grain ?? '-'}`,
          `[선화·질감] 선 ${mat.linework ?? '-'} / 음영 ${mat.shading ?? '-'} / 표면 ${mat.surface ?? '-'} / 양식화 ${mat.stylization ?? '-'}`,
        ];
        els.layerSummary.replaceChildren(...lines.map((line) => {
          const p = document.createElement('div');
          p.className = 'sdna-layer-line';
          p.textContent = line;
          return p;
        }));
      }
      if (els.readOnlyBadges) {
        els.readOnlyBadges.textContent = '구도(composition) · 타이포(typography) · 재현요약(reproduction) · v1 조회 전용 (컴파일 미반영)';
      }
    }

    function renderPreview() {
      if (!els?.previewSlot) return;
      const p = state.lastPreview;
      const ctx = currentContext();
      const elig = localEligibility(ctx);

      if (els.modelBadge) {
        els.modelBadge.textContent = elig.detail;
        els.modelBadge.dataset.eligible = elig.eligible ? 'true' : 'false';
      }

      if (!state.enabled) {
        els.previewStatus && (els.previewStatus.textContent = 'Style DNA OFF · 기존 생성 경로 그대로 사용 (네트워크 호출 0회)');
        if (els.finalPromptPreview) els.finalPromptPreview.textContent = '';
        if (els.appliedChips) els.appliedChips.replaceChildren();
        if (els.skippedChips) els.skippedChips.replaceChildren();
        return;
      }

      if (!elig.eligible) {
        els.previewStatus && (els.previewStatus.textContent = `${elig.detail}`);
        if (els.finalPromptPreview) els.finalPromptPreview.textContent = ctx.basePrompt;
        if (els.appliedChips) els.appliedChips.replaceChildren();
        if (els.skippedChips) els.skippedChips.replaceChildren();
        return;
      }

      if (!state.style) {
        els.previewStatus && (els.previewStatus.textContent = '적용할 스타일 프리셋을 고르거나 이미지를 분석·JSON 입력해 주세요.');
        if (els.finalPromptPreview) els.finalPromptPreview.textContent = ctx.basePrompt;
        if (els.appliedChips) els.appliedChips.replaceChildren();
        if (els.skippedChips) els.skippedChips.replaceChildren();
        return;
      }

      if (!p) {
        els.previewStatus && (els.previewStatus.textContent = '미리보기 계산 중...');
        return;
      }

      const appliedCount = Array.isArray(p.applied_items) ? p.applied_items.length : 0;
      const proseCount = Array.isArray(p.applied_items) ? p.applied_items.filter((item) => item.format === 'prose').length : 0;
      const skippedCount = Array.isArray(p.skipped) ? p.skipped.length : 0;
      if (els.previewStatus) {
        const appliedLabel = proseCount ? `태그 ${appliedCount - proseCount}개 · 문장 단서 ${proseCount}개` : `적용 ${appliedCount}개`;
        els.previewStatus.textContent = `${p.compiler_version} · ${p.model_id} · ${appliedLabel} · 생략 ${skippedCount}개`;
      }
      if (els.finalPromptPreview) {
        els.finalPromptPreview.textContent = p.final_prompt || '';
      }
      if (els.appliedChips) {
        els.appliedChips.replaceChildren(...(p.applied_items || []).map((item) => {
          const span = document.createElement('span');
          span.className = 'sdna-chip is-applied';
          span.title = `${item.layer}.${item.field}=${item.value}`;
          span.textContent = item.format === 'prose' ? `+ [문장] ${item.candidate}` : `+ ${item.candidate}`;
          return span;
        }));
      }
      if (els.skippedChips) {
        els.skippedChips.replaceChildren(...(p.skipped || []).map((item) => {
          const span = document.createElement('span');
          span.className = 'sdna-chip is-skipped';
          span.title = item.detail || item.reason || '';
          const valLabel = item.candidate || `${item.field || ''}:${item.value ?? ''}`;
          span.textContent = `× ${valLabel} (${item.reason})`;
          return span;
        }));
      }
    }

    function renderControls() {
      if (!els?.panel) return;
      if (els.enabled) els.enabled.checked = state.enabled;
      if (els.body) els.body.hidden = state.collapsed;
      if (els.foldBtn) {
        els.foldBtn.textContent = state.collapsed ? '펼치기' : '접기';
        els.foldBtn.setAttribute('aria-expanded', String(!state.collapsed));
      }
      if (els.summary) {
        const ctx = currentContext();
        const elig = localEligibility(ctx);
        if (!state.enabled) {
          els.summary.textContent = state.style ? `OFF · 선택된 스타일: ${state.presetName || String(state.styleHash).slice(0, 10)}` : 'OFF · 꺼짐 (기존 생성 100% 동일)';
        } else {
          const styleDesc = state.presetName || (state.styleHash ? `직접 JSON (${String(state.styleHash).slice(0, 10)})` : '스타일 미선택');
          els.summary.textContent = `ON · ${styleDesc} · ${STRENGTH_LABELS[state.strength] || state.strength} · ${elig.eligible ? elig.modelId : elig.reason}`;
        }
      }

      if (els.presetSelect) {
        const currentVal = state.presetId || '';
        els.presetSelect.replaceChildren();
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = state.presets.length ? '프리셋 선택...' : '저장된 프리셋 없음';
        els.presetSelect.appendChild(emptyOpt);
        for (const p of state.presets) {
          const opt = document.createElement('option');
          opt.value = p.preset_id;
          opt.textContent = `${p.name} (rev ${p.revision})`;
          els.presetSelect.appendChild(opt);
        }
        els.presetSelect.value = [...els.presetSelect.options].some((o) => o.value === currentVal) ? currentVal : '';
      }

      const hasPreset = Boolean(state.presetId);
      if (els.savePresetBtn) els.savePresetBtn.disabled = !state.style || state.dirtyJsonText;
      if (els.renamePresetBtn) els.renamePresetBtn.disabled = !hasPreset;
      if (els.replacePresetBtn) els.replacePresetBtn.disabled = !hasPreset || !state.style || state.dirtyJsonText;
      if (els.deletePresetBtn) els.deletePresetBtn.disabled = !hasPreset;
      if (els.exportCopyBtn) els.exportCopyBtn.disabled = !state.style;
      if (els.exportFileBtn) els.exportFileBtn.disabled = !state.style;

      if (els.imageName) {
        els.imageName.textContent = state.selectedImageName || '선택된 이미지 없음';
      }
      if (els.clearImageBtn) els.clearImageBtn.disabled = !state.selectedImagePath || state.isExtracting;
      if (els.pickImageBtn) els.pickImageBtn.disabled = state.isExtracting;
      if (els.extractBtn) {
        els.extractBtn.disabled = state.isExtracting || !state.selectedImagePath;
        els.extractBtn.textContent = state.isExtracting ? '분석 중...' : '자동 분석 실행';
      }
      if (els.cancelExtractBtn) {
        els.cancelExtractBtn.hidden = !state.isExtracting;
        els.cancelExtractBtn.disabled = !state.isExtracting;
      }
      if (els.bypassCache) els.bypassCache.checked = state.bypassCache;

      if (els.jsonDirtyBadge) {
        els.jsonDirtyBadge.hidden = !state.dirtyJsonText;
      }

      for (const chk of els.layerChecks || []) {
        chk.checked = state.enabledLayers.includes(chk.dataset.sdnaLayer);
      }
      for (const btn of els.strengthBtns || []) {
        btn.classList.toggle('is-active', btn.dataset.sdnaStrength === state.strength);
        btn.setAttribute('aria-pressed', String(btn.dataset.sdnaStrength === state.strength));
      }

      renderSummaryCard();
      renderPreview();
    }

    async function refreshStatus() {
      if (!api?.status) return null;
      const res = await api.status();
      if (res?.ok) {
        state.statusInfo = res;
      }
      renderControls();
      return state.statusInfo;
    }

    async function refreshPresets(query = '') {
      if (!api?.listPresets) return [];
      const res = await api.listPresets(query);
      if (res?.ok) {
        state.presets = Array.isArray(res.presets) ? res.presets : [];
      }
      renderControls();
      return state.presets;
    }

    async function selectPreset(presetId) {
      if (!presetId) {
        state.presetId = null;
        state.presetRevision = null;
        state.presetName = '';
        renderControls();
        return;
      }
      const res = await api.getPreset(presetId);
      if (!res?.ok) {
        setBanner(res?.message || '프리셋을 불러오지 못했습니다.', 'err');
        renderControls();
        return;
      }
      const rec = res.preset;
      state.presetId = rec.preset_id;
      state.presetRevision = rec.revision;
      state.presetName = rec.name;
      state.style = rec.style;
      state.styleHash = rec.style_hash;
      state.dirtyJsonText = false;
      state.dirtyJsonNeedsConfirm = false;
      if (els?.presetName) els.presetName.value = rec.name;
      if (els?.jsonInput) els.jsonInput.value = `${JSON.stringify(rec.style, null, 2)}\n`;
      setBanner(`프리셋 로드: ${rec.name} (rev ${rec.revision})`, 'ok');
      renderControls();
      await compilePreviewNow();
    }

    async function compilePreviewNow() {
      const ctx = currentContext();
      const elig = localEligibility(ctx);
      if (!state.enabled || !elig.eligible || !state.style) {
        state.lastPreview = null;
        renderPreview();
        return null;
      }
      const mySeq = ++compileSeq;
      const res = await api.compile({
        basePrompt: ctx.basePrompt,
        kind: ctx.kind,
        modelName: ctx.modelName,
        mode: ctx.mode,
        presetMode: ctx.presetMode,
        structuredJson: ctx.structuredJson,
        presetId: state.presetId,
        revision: state.presetRevision,
        style: state.style,
        styleEnabled: true,
        sourcePrompt: ctx.sourcePrompt,
        negativePrompt: ctx.negativePrompt,
        enabledLayers: state.enabledLayers,
        strength: state.strength,
        useSnapRef: ctx.useSnapRef,
        useRsSampler: ctx.useRsSampler,
      });
      if (mySeq !== compileSeq) return state.lastPreview;
      if (res?.ok) {
        state.lastPreview = res;
      } else {
        setBanner(res?.message || '컴파일 미리보기에 실패했습니다.', 'err');
      }
      renderPreview();
      return state.lastPreview;
    }

    function schedulePreview({ preserveFocus = true } = {}) {
      if (preserveFocus && typeof document !== 'undefined') {
        // Keep focus untouched while debouncing compiles in-place
      }
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        compilePreviewNow().catch(() => {});
      }, debounceMs);
    }

    async function applyJsonText(rawText) {
      const res = await api.importText(rawText);
      if (!res?.ok) {
        setBanner(res?.message || '유효한 Style DNA JSON 1.0 형식이 아닙니다.', 'err');
        renderControls();
        return false;
      }
      state.style = res.style;
      state.styleHash = res.style_hash;
      state.dirtyJsonText = false;
      state.dirtyJsonNeedsConfirm = false;
      if (els?.jsonInput) els.jsonInput.value = res.json_text;
      if (!state.presetId) state.presetName = '';
      setBanner(`수동 JSON v1.0 검증 통과 (hash=${String(res.style_hash).slice(0, 12)})`, 'ok');
      renderControls();
      await compilePreviewNow();
      return true;
    }

    async function pickAndImportJsonFile() {
      const res = await api.importFile();
      if (!res || res.canceled) return false;
      if (!res.ok) {
        setBanner(res.message || 'JSON 파일을 불러오지 못했습니다.', 'err');
        renderControls();
        return false;
      }
      state.style = res.style;
      state.styleHash = res.style_hash;
      state.presetId = null;
      state.presetRevision = null;
      state.presetName = res.fileName ? res.fileName.replace(/\.json$/i, '') : '';
      state.dirtyJsonText = false;
      state.dirtyJsonNeedsConfirm = false;
      if (els?.jsonInput) els.jsonInput.value = res.json_text;
      if (els?.presetName && state.presetName) els.presetName.value = state.presetName;
      setBanner(`JSON 파일 적용 완료: ${res.fileName || 'style.json'}`, 'ok');
      renderControls();
      await compilePreviewNow();
      return true;
    }

    async function runExtract({ bypassCacheOverride = null } = {}) {
      if (state.isExtracting) {
        setBanner('이미 분석이 진행 중입니다. 완료 또는 취소 후 다시 시도하세요.', 'warn');
        return null;
      }
      if (!state.selectedImagePath) {
        setBanner('먼저 참조 이미지를 선택해 주세요.', 'warn');
        return null;
      }
      const seq = ++state.extractReqSeq;
      const reqId = `sdna-${Date.now().toString(36)}-${seq}`;
      state.extractRequestId = reqId;
      state.isExtracting = true;
      const bypass = bypassCacheOverride !== null ? Boolean(bypassCacheOverride) : Boolean(state.bypassCache);
      setBanner('DGX1 공용 Qwen4 Vision으로 Style DNA 추출 중... (취소 시 이 요청만 중단)', 'info');
      renderControls();

      let res;
      try {
        res = await api.extract({
          imagePath: state.selectedImagePath,
          bypassCache: bypass,
          requestId: reqId,
        });
      } catch (err) {
        res = { ok: false, code: err.code || 'EXTRACT_FAILED', message: err.message || String(err) };
      }

      if (seq !== state.extractReqSeq || state.canceledExtractIds.has(reqId)) {
        state.canceledExtractIds.delete(reqId);
        return { ok: false, canceled: true, lateDiscarded: true };
      }

      state.isExtracting = false;
      state.extractRequestId = '';

      if (res?.canceled || res?.code === 'CANCELLED') {
        setBanner('분석이 취소되었습니다. 취소된 응답은 캐시·프리셋에 저장되지 않습니다.', 'warn');
        renderControls();
        return res;
      }

      if (!res?.ok) {
        const offlineNote = res?.code === 'ANALYZER_UNAVAILABLE'
          ? 'DGX1 분석기에 연결할 수 없습니다. 저장된 프리셋·수동 JSON은 오프라인으로 계속 사용 가능합니다.'
          : res?.code === 'ANALYZER_BUSY'
            ? 'DGX1 Qwen4 대화 또는 다른 분석이 우선 실행 중입니다(409 BUSY). 잠시 후 다시 시도하거나 오프라인 프리셋을 사용하세요.'
            : res?.code === 'VISION_UNSUPPORTED'
              ? '현재 활성 모델은 Vision을 지원하지 않습니다. 새 참조 이미지 분석만 비활성화됩니다. 텍스트 LLM, 저장된 프리셋, 수동 JSON, 이미지 생성, Retake는 계속 사용할 수 있습니다.'
              : (res?.message || 'Style DNA 추출에 실패했습니다.');
        setBanner(`[${res?.code || 'ERR'}] ${offlineNote}`, 'err');
        renderControls();
        return res;
      }

      state.style = res.style;
      state.styleHash = res.style_hash;
      state.presetId = null;
      state.presetRevision = null;
      state.presetName = '';
      state.dirtyJsonText = false;
      state.dirtyJsonNeedsConfirm = false;
      if (els?.jsonInput) els.jsonInput.value = `${JSON.stringify(res.style, null, 2)}\n`;
      if (els?.presetName && !els.presetName.value.trim()) {
        const stem = (state.selectedImageName || 'extracted-style').replace(/\.[^.]+$/, '');
        els.presetName.value = `${stem}-style`.slice(0, 48);
      }
      setBanner(res.cacheHit
        ? `7키 캐시 적중 (DGX1 재호출 0회 · hash=${String(res.style_hash).slice(0, 12)})`
        : `DGX1 추출 완료 (${res.latencyMs || '?'}ms · Schema v1.0 통과 · hash=${String(res.style_hash).slice(0, 12)})`,
      'ok');
      renderControls();
      await compilePreviewNow();
      return res;
    }

    async function cancelActiveExtract() {
      if (!state.isExtracting || !state.extractRequestId) {
        return { ok: true, canceled: false };
      }
      const reqId = state.extractRequestId;
      state.canceledExtractIds.add(reqId);
      state.extractReqSeq += 1;
      state.isExtracting = false;
      state.extractRequestId = '';
      setBanner('분석을 취소했습니다. 늦은 응답은 자동으로 폐기됩니다.', 'warn');
      renderControls();
      try {
        return await api.cancelExtract(reqId);
      } catch (err) {
        return { ok: true, canceled: true };
      }
    }

    async function saveNewPreset() {
      if (!state.style) return setBanner('저장할 Style JSON이 없습니다.', 'warn');
      if (state.dirtyJsonText) return setBanner('먼저 [JSON 검증 · 적용]을 눌러 편집 내용을 반영해 주세요.', 'warn');
      const name = String(els?.presetName?.value || '').trim();
      if (!name) return setBanner('프리셋 이름을 입력해 주세요.', 'warn');
      const res = await api.importPreset({
        jsonOrStyle: state.style,
        name,
        origin: 'imported',
      });
      if (!res?.ok) return setBanner(res?.message || '프리셋 저장 실패', 'err');
      await refreshPresets(els?.presetSearch?.value || '');
      await selectPreset(res.preset.preset_id);
      showToast(`Style DNA 프리셋 저장: ${res.preset.name}`);
    }

    async function renameCurrentPreset() {
      if (!state.presetId) return;
      const newName = String(els?.presetName?.value || '').trim();
      if (!newName) return setBanner('새 프리셋 이름을 입력해 주세요.', 'warn');
      const res = await api.renamePreset({
        presetId: state.presetId,
        newName,
        expectedRevision: state.presetRevision,
      });
      if (!res?.ok) return setBanner(res?.message || '프리셋 이름 변경 실패', 'err');
      state.presetRevision = res.preset.revision;
      state.presetName = res.preset.name;
      await refreshPresets(els?.presetSearch?.value || '');
      setBanner(`프리셋 이름 변경됨: ${res.preset.name} (rev ${res.preset.revision})`, 'ok');
      renderControls();
    }

    async function replaceCurrentPreset() {
      if (!state.presetId || !state.style) return;
      if (state.dirtyJsonText) return setBanner('먼저 [JSON 검증 · 적용]을 눌러 편집 내용을 반영해 주세요.', 'warn');
      const res = await api.replacePresetJson({
        presetId: state.presetId,
        jsonOrStyle: state.style,
        expectedRevision: state.presetRevision,
        origin: 'imported',
      });
      if (!res?.ok) return setBanner(res?.message || '프리셋 덮어쓰기 실패', 'err');
      state.presetRevision = res.preset.revision;
      state.styleHash = res.preset.style_hash;
      await refreshPresets(els?.presetSearch?.value || '');
      setBanner(`프리셋 갱신됨: ${res.preset.name} (rev ${res.preset.revision})`, 'ok');
      renderControls();
      await compilePreviewNow();
    }

    async function deleteCurrentPreset() {
      if (!state.presetId) return;
      const res = await api.deletePreset({
        presetId: state.presetId,
        expectedRevision: state.presetRevision,
      });
      if (!res?.ok) return setBanner(res?.message || '프리셋 삭제 실패', 'err');
      state.presetId = null;
      state.presetRevision = null;
      state.presetName = '';
      if (els?.presetName) els.presetName.value = '';
      await refreshPresets(els?.presetSearch?.value || '');
      setBanner('프리셋을 삭제했습니다.', 'warn');
      renderControls();
    }

    async function exportCurrentJson({ toFile = false } = {}) {
      if (!state.style) return;
      const text = `${JSON.stringify(state.style, null, 2)}\n`;
      if (els?.jsonInput) els.jsonInput.value = text;
      if (!toFile) {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
          }
          setBanner(`Schema v1.0 JSON을 클립보드에 복사했습니다 (hash=${String(state.styleHash).slice(0, 12)}).`, 'ok');
          showToast('Style DNA JSON 복사 완료 (DGX2 호환)');
        } catch (_) {
          setBanner('JSON 텍스트 칸에 출력했습니다. 복사해 DGX2에서 그대로 붙여넣기 할 수 있습니다.', 'ok');
        }
        return;
      }
      const res = await api.exportFile({
        jsonText: text,
        presetId: state.presetId,
        suggestedName: state.presetName || `style-dna-${String(state.styleHash || '').slice(0, 8)}`,
      });
      if (res && !res.canceled) {
        if (res.ok) setBanner(`JSON 파일 저장 완료: ${res.filePath}`, 'ok');
        else setBanner(res.message || 'JSON 저장 실패', 'err');
      }
    }

    function waitForConfirmGate() {
      if (!els?.confirmGate) return Promise.resolve(true);
      els.confirmGate.hidden = false;
      return new Promise((resolve) => {
        state.pendingConfirmResolver = resolve;
      });
    }

    function resolveConfirmGate(accepted) {
      if (els?.confirmGate) els.confirmGate.hidden = true;
      const r = state.pendingConfirmResolver;
      state.pendingConfirmResolver = null;
      if (r) r(Boolean(accepted));
    }

    /**
     * Single-merge submission preparation hook invoked once before generateCreator loop.
     */
    async function prepareSubmission(options = {}, { randomMode = false, sourcePrompt = '' } = {}) {
      const kind = String(options.kind || '').toLowerCase();
      const mode = String(options.mode || 'text').toLowerCase();
      const basePrompt = String(options.prompt || '');
      const negativePrompt = String(options.negativePrompt || options.negative || '');
      const effectiveSource = String(sourcePrompt || options.promptSource || options.memo || '');

      if (!state.enabled) {
        return { active: false, finalPrompt: basePrompt, snapshot: null };
      }

      const elig = localEligibility({
        kind,
        modelName: String(options.modelName || ''),
        mode,
        presetMode: String(options.presetMode || ''),
        useSnapRef: options.useSnapRef === true,
        useRsSampler: options.useRsSampler === true,
        structuredJson: options.structuredJson === true,
        basePrompt,
        randomMode: randomMode || options.presetMode === 'random',
      });

      if (!elig.eligible) {
        return { active: false, skippedReason: elig.reason, detail: elig.detail, finalPrompt: basePrompt, snapshot: null };
      }

      if (state.dirtyJsonText) {
        state.collapsed = false;
        renderControls();
        const proceed = await waitForConfirmGate();
        if (!proceed) {
          return { aborted: true, message: '미적용 Style JSON 편집이 있어 생성을 취소했습니다.' };
        }
        const ok = await applyJsonText(els?.jsonInput?.value || '');
        if (!ok) {
          return { aborted: true, message: '수동 Style JSON 검증에 실패해 생성을 중단했습니다.' };
        }
      }

      if (!state.style) {
        return { aborted: true, message: 'Style DNA가 켜져 있지만 적용할 프리셋 또는 스타일 JSON이 없습니다.' };
      }

      const res = await api.compile({
        basePrompt,
        kind,
        modelName: String(options.modelName || ''),
        mode,
        presetMode: String(options.presetMode || ''),
        structuredJson: options.structuredJson === true,
        presetId: state.presetId,
        revision: state.presetRevision,
        style: state.style,
        styleEnabled: true,
        sourcePrompt: effectiveSource,
        negativePrompt,
        enabledLayers: [...state.enabledLayers],
        strength: state.strength,
        useSnapRef: false,
        useRsSampler: false,
      });

      if (!res?.ok) {
        return { aborted: true, message: res?.message || 'Style DNA 컴파일에 실패했습니다.' };
      }

      state.lastPreview = res;
      renderPreview();

      if (!res.style_enabled) {
        return { active: false, skippedReason: res.eligibility?.reason || 'INACTIVE', finalPrompt: basePrompt, snapshot: null };
      }

      const snapshot = {
        compiler_version: res.compiler_version,
        model_id: res.model_id,
        adapter_id: res.adapter_id,
        style_enabled: true,
        preset_id: res.preset_id,
        revision: res.revision,
        style_hash: res.style_hash,
        style_snapshot_hash: res.style_snapshot_hash,
        base_prompt: res.base_prompt,
        base_hash: res.base_hash,
        final_prompt: res.final_prompt,
        final_hash: res.final_hash,
        source_prompt: effectiveSource,
        enabled_layers: [...state.enabledLayers],
        strength: state.strength,
        applied_items: res.applied_items,
        skipped: res.skipped,
        boundary_status: res.boundary_status,
        style: res.style || state.style,
      };

      return {
        active: true,
        finalPrompt: res.final_prompt,
        snapshot,
        traceMeta: {
          model_id: res.model_id,
          style_hash: res.style_hash,
          final_hash: res.final_hash,
          strength: state.strength,
          applied_count: (res.applied_items || []).length,
        },
      };
    }

    function bindEvents() {
      if (!els?.panel) return;
      els.enabled?.addEventListener('change', async () => {
        state.enabled = Boolean(els.enabled.checked);
        if (state.enabled && state.collapsed) state.collapsed = false;
        renderControls();
        if (state.enabled) await compilePreviewNow();
      });
      els.foldBtn?.addEventListener('click', () => {
        state.collapsed = !state.collapsed;
        renderControls();
      });
      els.presetSearch?.addEventListener('input', () => {
        refreshPresets(els.presetSearch.value).catch(() => {});
      });
      els.presetSelect?.addEventListener('change', () => {
        selectPreset(els.presetSelect.value).catch(() => {});
      });
      els.savePresetBtn?.addEventListener('click', () => { saveNewPreset().catch(() => {}); });
      els.renamePresetBtn?.addEventListener('click', () => { renameCurrentPreset().catch(() => {}); });
      els.replacePresetBtn?.addEventListener('click', () => { replaceCurrentPreset().catch(() => {}); });
      els.deletePresetBtn?.addEventListener('click', () => { deleteCurrentPreset().catch(() => {}); });
      els.exportCopyBtn?.addEventListener('click', () => { exportCurrentJson({ toFile: false }).catch(() => {}); });
      els.exportFileBtn?.addEventListener('click', () => { exportCurrentJson({ toFile: true }).catch(() => {}); });

      els.pickImageBtn?.addEventListener('click', async () => {
        const res = await api.pickImage();
        if (res?.ok && !res.canceled && res.imagePath) {
          state.selectedImagePath = res.imagePath;
          state.selectedImageName = res.fileName || res.imagePath.split(/[\\/]/).pop();
          setBanner(`참조 이미지 선택됨: ${state.selectedImageName}`, 'info');
          renderControls();
        }
      });
      els.clearImageBtn?.addEventListener('click', () => {
        state.selectedImagePath = '';
        state.selectedImageName = '';
        renderControls();
      });
      els.bypassCache?.addEventListener('change', () => {
        state.bypassCache = Boolean(els.bypassCache.checked);
      });
      els.extractBtn?.addEventListener('click', () => { runExtract().catch(() => {}); });
      els.cancelExtractBtn?.addEventListener('click', () => { cancelActiveExtract().catch(() => {}); });

      els.importFileBtn?.addEventListener('click', () => { pickAndImportJsonFile().catch(() => {}); });
      els.jsonInput?.addEventListener('input', () => {
        state.dirtyJsonText = true;
        renderControls();
      });
      els.applyJsonBtn?.addEventListener('click', () => {
        applyJsonText(els.jsonInput?.value || '').catch(() => {});
      });

      for (const chk of els.layerChecks || []) {
        chk.addEventListener('change', () => {
          const next = [];
          for (const box of els.layerChecks) {
            if (box.checked) next.push(box.dataset.sdnaLayer);
          }
          state.enabledLayers = next;
          renderControls();
          compilePreviewNow().catch(() => {});
        });
      }

      for (const btn of els.strengthBtns || []) {
        btn.addEventListener('click', () => {
          const next = btn.dataset.sdnaStrength;
          if (!next) return;
          state.strength = next;
          renderControls();
          compilePreviewNow().catch(() => {});
        });
      }

      els.confirmApplyBtn?.addEventListener('click', () => resolveConfirmGate(true));
      els.confirmCancelBtn?.addEventListener('click', () => resolveConfirmGate(false));
    }

    async function init({ tab = 'video' } = {}) {
      captureEls();
      bindEvents();
      mountToTab(tab);
      await Promise.all([refreshStatus(), refreshPresets('')]);
      renderControls();
    }

    return {
      init,
      mountToTab,
      refreshStatus,
      refreshPresets,
      selectPreset,
      applyJsonText,
      pickAndImportJsonFile,
      runExtract,
      cancelActiveExtract,
      compilePreviewNow,
      schedulePreview,
      prepareSubmission,
      onContextChanged: ({ tab, preserveFocus = true } = {}) => {
        if (tab) mountToTab(tab);
        renderControls();
        schedulePreview({ preserveFocus });
      },
      setSelectedImagePath: (imagePath) => {
        state.selectedImagePath = String(imagePath || '');
        state.selectedImageName = state.selectedImagePath ? state.selectedImagePath.split(/[\\/]/).pop() : '';
        renderControls();
      },
      setStrength: (strength) => {
        if (!STRENGTH_LABELS[strength]) return;
        state.strength = strength;
        renderControls();
      },
      setEnabled: (enabled) => {
        state.enabled = Boolean(enabled);
        renderControls();
      },
      setCollapsed: (collapsed) => {
        state.collapsed = Boolean(collapsed);
        renderControls();
      },
      getState: () => ({
        ...state,
        enabledLayers: [...state.enabledLayers],
        canceledExtractIds: Array.from(state.canceledExtractIds),
        lastPreview: state.lastPreview ? { ...state.lastPreview } : null,
      }),
    };
  }

  root.GemmaStyleDnaFactory = { createStyleDnaController };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GemmaStyleDnaFactory: root.GemmaStyleDnaFactory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
