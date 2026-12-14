'use strict';

(function (root) {
  const Core = root.GemmaImageAnalysisCore;

  function $(id) { return document.getElementById(id); }
  function toast(msg) {
    if (typeof root.showToast === 'function') root.showToast(String(msg || ''));
  }
  function hooks() { return root.GemmaRendererHooks || {}; }
  function wbApi() { return root.gemma && root.gemma.workbench ? root.gemma.workbench : null; }

  const state = {
    metaSubMode: 'meta', // 'meta' | 'analysis' | 'compare'
    viewerPrefs: { clickAction: 'internal', externalEditorPath: '' },
    // Analysis state
    analysisImage: null, // { path, url, name, dataUrl, width, height, embeddedPrompt }
    analysisCropRect: null, // normalized 0..1 { x, y, w, h }
    analysisCropping: false,
    analysisRecord: null,
    analysisRecords: [],
    analysisKeepLimit: 50,
    analysisStarOnly: false,
    analysisBusy: false,
    analysisSelectedParts: [...(Core ? Core.PARTS : ['character', 'outfit', 'pose', 'view', 'background', 'mood'])],
    analysisExcludeStyle: false,
    analysisSelectedCharacter: null, // { name, tag, work }
    analysisTimerId: null,
    analysisStartedAt: 0,
    // A/B Compare state
    compareA: null, // { path, url, name, width, height, byteLength, meta }
    compareB: null,
    compareMode: 'slider', // 'slider' | 'side' | 'blink' | 'diff'
    compareSplitPct: 50,
    compareHoverFollow: true,
    compareZoom: 1,
    comparePanX: 0,
    comparePanY: 0,
    compareBlinkShowB: false,
    // Viewer state
    viewerCurrentItem: null,
    viewerCompareItem: null,
    viewerCompareActive: false,
    viewerCropActive: false,
    viewerCropRect: null, // normalized 0..1 on image
    viewerUndoStack: []
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function isImageItem(item) {
    if (!item) return false;
    if (item.isVideo || item.kind === 'video') return false;
    const target = item.path || item.url || item.name || '';
    if (/^data:image\//i.test(target)) return true;
    return !/\.(mp4|webm|mov|mkv)$/i.test(target);
  }

  function fileUrlFromPath(p) {
    if (!p) return '';
    if (/^(?:file|data|blob|https?):/i.test(p)) return p;
    const norm = String(p).replace(/\\/g, '/');
    return norm.startsWith('/') ? `file://${norm}` : `file:///${norm}`;
  }

  async function copyPlainText(text, successMsg = '복사했습니다.') {
    const clean = String(text || '').trim();
    if (!clean) { toast('복사할 내용이 없습니다.'); return false; }
    try {
      if (clean.length <= 20000 && root.gemma?.copyPromptText) {
        await root.gemma.copyPromptText(clean);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(clean);
      } else {
        throw new Error('클립보드를 사용할 수 없습니다.');
      }
      toast(successMsg);
      return true;
    } catch (err) {
      toast(`복사 실패: ${err.message || err}`);
      return false;
    }
  }

  async function readImageMetaQuick(item) {
    if (!item?.path || !root.gemma?.readImageMeta) return null;
    try {
      const res = await root.gemma.readImageMeta({ url: item.path });
      return res && res.ok ? res : null;
    } catch {
      return null;
    }
  }

  async function extractEmbeddedPrompt(item) {
    if (item?.embeddedPrompt) return item.embeddedPrompt;
    const quick = await readImageMetaQuick(item);
    const positive = quick?.comfy?.positive || quick?.meta?.positive || quick?.meta?.parameters || '';
    if (positive) return String(positive).trim();
    if (item?.path && root.gemma?.readCreatorImageMetadata) {
      try {
        const rep = await root.gemma.readCreatorImageMetadata(item.path);
        const pos = rep?.generation?.positive || '';
        if (pos) return String(pos).trim();
      } catch {}
    }
    return '';
  }

  function loadHtmlImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      img.src = src;
    });
  }

  async function itemToDataUrl(item) {
    if (item?.dataUrl) return item.dataUrl;
    const src = item?.url || fileUrlFromPath(item?.path);
    if (!src) throw new Error('이미지 소스가 없습니다.');
    const img = await loadHtmlImage(src);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function sendPromptToCreatorTab(kind, promptText, negativeText = '', dims = null) {
    const map = {
      anima: { prompt: 'creatorAnimaPrompt', neg: 'creatorAnimaNegative', w: 'creatorAnimaWidth', h: 'creatorAnimaHeight' },
      real: { prompt: 'creatorRealPrompt', neg: 'fineNegativePrompt', w: 'creatorRealWidth', h: 'creatorRealHeight' },
      moss: { prompt: 'creatorMossPrompt', neg: 'creatorMossNegative', w: 'creatorMossWidth', h: 'creatorMossHeight' },
      qwen: { prompt: 'creatorQwenPrompt', neg: '', w: '', h: '' },
      ming: { prompt: 'creatorMingPrompt', neg: 'creatorMingNegative', w: '', h: '' }
    };
    const cfg = map[kind];
    if (!cfg) return;
    const pEl = $(cfg.prompt);
    if (pEl && promptText) {
      pEl.value = promptText;
      pEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (cfg.neg && negativeText && $(cfg.neg)) {
      $(cfg.neg).value = negativeText;
      $(cfg.neg).dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (dims && cfg.w && cfg.h && $(cfg.w) && $(cfg.h)) {
      $(cfg.w).value = String(dims.width);
      $(cfg.h).value = String(dims.height);
      $(cfg.w).dispatchEvent(new Event('input', { bubbles: true }));
      $(cfg.h).dispatchEvent(new Event('input', { bubbles: true }));
    }
    hooks().saveCreatorForm?.();
    hooks().setCreatorTab?.(kind);
    toast(`${kind.toUpperCase()} 탭에 프롬프트를 적용했습니다.`);
  }

  function routeImageToImg2Img(targetKind, filePath) {
    if (!filePath) {
      toast('파일 경로가 있는 이미지만 img2img로 보낼 수 있습니다.');
      return;
    }
    if (targetKind === 'real-edit') {
      hooks().applyReferenceImage?.('edit', filePath);
      toast('Real 편집 원본으로 넣었습니다.');
    } else if (targetKind === 'real-ref') {
      hooks().applyReferenceImage?.('reference', filePath);
      toast('Real 레퍼런스로 넣었습니다.');
    } else if (targetKind === 'qwen') {
      hooks().applyReferenceImage?.('qwen', filePath);
      toast('Qwen 편집 원본으로 넣었습니다.');
    } else if (targetKind === 'anima') {
      hooks().setAnimaSourceImage?.(filePath);
      toast('Anima img2img 원본으로 넣었습니다.');
    } else if (targetKind === 'moss') {
      hooks().setMossSourceImage?.(filePath);
      toast('MOSS 편집 원본으로 넣었습니다.');
    } else if (targetKind === 'ming') {
      hooks().setMingSourceImage?.(filePath);
      toast('Ming 레이어 원본으로 넣었습니다.');
    }
  }

  function openImg2ImgRoutePicker(anchorEl, filePath) {
    if (!filePath) { toast('파일 경로가 있는 이미지만 img2img로 보낼 수 있습니다.'); return; }
    const existing = $('wbImg2ImgPopover');
    if (existing) existing.remove();
    const pop = el('div', 'wb-popover-menu');
    pop.id = 'wbImg2ImgPopover';
    const routes = [
      ['anima', '◇ Anima img2img로 열기'],
      ['real-edit', '◉ Real 편집으로 열기'],
      ['real-ref', '◉ Real 레퍼런스로 열기'],
      ['moss', '❋ MOSS 편집으로 열기'],
      ['qwen', '✦ Qwen 편집으로 열기'],
      ['ming', '◈ Ming 레이어로 열기']
    ];
    for (const [key, label] of routes) {
      const btn = el('button', 'wb-ctx-item', label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        pop.remove();
        hooks().closeLightbox?.();
        routeImageToImg2Img(key, filePath);
      });
      pop.append(btn);
    }
    document.body.append(pop);
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : { left: innerWidth / 2 - 90, top: innerHeight - 180 };
    pop.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - pop.offsetWidth - 8))}px`;
    pop.style.top = `${Math.max(8, rect.top - pop.offsetHeight - 8)}px`;
    setTimeout(() => {
      const closeOnOutside = (e) => {
        if (!pop.contains(e.target) && e.target !== anchorEl) {
          pop.remove();
          document.removeEventListener('pointerdown', closeOnOutside, true);
        }
      };
      document.addEventListener('pointerdown', closeOnOutside, true);
    }, 0);
  }

  // =========================================================================
  // 1. LEFT-CLICK VIEWER ACTION + RIGHT-CLICK CONTEXT MENU + SETTINGS MODAL
  // =========================================================================

  async function loadViewerPrefs() {
    try {
      const prefs = await wbApi()?.getViewerPrefs?.();
      if (prefs) {
        state.viewerPrefs = {
          clickAction: prefs.clickAction || 'internal',
          externalEditorPath: prefs.externalEditorPath || ''
        };
      }
    } catch {}
  }

  async function handleImageLeftClick(item) {
    if (!item || !isImageItem(item)) {
      hooks().openLightbox?.(item);
      return;
    }
    const mode = state.viewerPrefs.clickAction || 'internal';
    if (mode === 'system' && item.path) {
      try {
        await wbApi().openSystem({ path: item.path });
        return;
      } catch (err) {
        toast(err.message || 'Windows 기본 뷰어 실행 실패');
      }
    } else if (mode === 'external' && item.path) {
      try {
        const res = await wbApi().openExternal({ path: item.path });
        if (res && res.ok) return;
        if (res && res.needsConfig) {
          toast('외부 편집기가 지정되지 않아 설정 창을 엽니다.');
          openViewerSettingsDialog();
          return;
        }
      } catch (err) {
        toast(err.message || '외부 편집기 실행 실패');
      }
    }
    openIndependentViewer(item);
  }

  function ensureContextMenuEl() {
    let menu = $('wbRichContextMenu');
    if (menu) return menu;
    menu = el('div', 'wb-context-menu');
    menu.id = 'wbRichContextMenu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    document.body.append(menu);
    document.addEventListener('pointerdown', event => {
      if (!menu.hidden && !menu.contains(event.target)) menu.hidden = true;
    }, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !menu.hidden) menu.hidden = true;
    });
    return menu;
  }

  function openContextMenu(event, item, { onLegacyAction } = {}) {
    if (!item?.path && !item?.url) return;
    event.preventDefault();
    event.stopPropagation();
    const legacyMenu = $('creatorResultContextMenu');
    if (legacyMenu) legacyMenu.hidden = true;

    const menu = ensureContextMenuEl();
    menu.textContent = '';
    const isImg = isImageItem(item);

    const addBtn = (label, onClick, { disabled = false, danger = false } = {}) => {
      const btn = el('button', `wb-ctx-item${danger ? ' danger' : ''}`, label);
      btn.type = 'button';
      btn.disabled = disabled;
      btn.addEventListener('click', async () => {
        menu.hidden = true;
        await onClick();
      });
      menu.append(btn);
      return btn;
    };
    const addSep = () => menu.append(el('div', 'wb-ctx-sep'));

    // Prompt Copy (TagCanvas Screenshot 1 & 3 top item)
    const promptBtn = addBtn('프롬프트 복사', async () => {
      const prompt = await extractEmbeddedPrompt(item);
      if (!prompt) { toast('이 그림에는 저장된 프롬프트가 없습니다.'); return; }
      await copyPlainText(prompt, '프롬프트를 복사했습니다.');
    }, { disabled: !isImg });

    if (isImg) {
      extractEmbeddedPrompt(item).then(p => {
        if (!p) {
          promptBtn.disabled = true;
          promptBtn.textContent = '프롬프트 복사 (없음)';
        } else {
          item.embeddedPrompt = p;
        }
      });
    }

    addSep();
    if (isImg) {
      addBtn('🖼️ 독립된 내장 뷰어로 열기 (줌/드래그 지원)', () => openIndependentViewer(item));
      addBtn('🚀 Windows 기본 뷰어로 열기', async () => {
        try { await wbApi().openSystem({ path: item.path }); }
        catch (e) { toast(e.message || '실행 실패'); }
      }, { disabled: !item.path });
      addBtn('🔧 지정된 외부 편집기로 열기', async () => {
        try {
          const res = await wbApi().openExternal({ path: item.path });
          if (res?.needsConfig) {
            toast('먼저 외부 편집기 실행 파일을 지정해 주세요.');
            openViewerSettingsDialog();
          }
        } catch (e) { toast(e.message || '실행 실패'); }
      }, { disabled: !item.path });

      addSep();
      addBtn('🎨 img2img로 열기', () => routeImageToImg2Img('anima', item.path), { disabled: !item.path });
      addBtn('🔍 업스케일', () => openUpscaleDialog(item), { disabled: !item.path && !item.url });
      addBtn('✂️ 배경 지우기', () => openBgRemovalDialog(item), { disabled: !item.path && !item.url });

      addSep();
      addBtn('🔎 이미지 분석으로 보내기', () => sendItemToAnalysis(item));
      addBtn('🔀 A/B 비교 — A 이미지로 설정', () => sendItemToCompare('A', item));
      addBtn('🔀 A/B 비교 — B 이미지로 설정', () => sendItemToCompare('B', item));
      addBtn('⚙️ 좌클릭 뷰어 연결 동작 설정', () => openViewerSettingsDialog());
    }

    if (onLegacyAction && item.path) {
      addSep();
      if (isImg) {
        addBtn('ℹ️ 이미지 정보 보기', () => onLegacyAction('metadata-view', item));
        addBtn('📋 이미지 정보 복사', () => onLegacyAction('metadata-copy', item));
        addBtn('👤 SnapRef 캐릭터로 참조', () => onLegacyAction('snapref-char', item));
        addBtn('🎨 SnapRef 화풍으로 참조', () => onLegacyAction('snapref-style', item));
        addBtn('➕ SnapRef 슬롯에 추가', () => onLegacyAction('snapref-add', item));
        addBtn('🌱 사용 시드 Anima에 복원', () => onLegacyAction('snapref-seed', item));
      }
      addBtn('💾 바탕화면으로 다운로드', () => onLegacyAction('desktop', item));
      addBtn('🗑️ 최근 결과 삭제', () => onLegacyAction('delete', item), { danger: true });
    }

    menu.hidden = false;
    const x = Math.max(4, Math.min(event.clientX, innerWidth - menu.offsetWidth - 4));
    const y = Math.max(4, Math.min(event.clientY, innerHeight - menu.offsetHeight - 4));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  function openViewerSettingsDialog() {
    let dlg = $('wbViewerSettingsDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'wbViewerSettingsDialog';
      dlg.className = 'wb-dialog compact';
      dlg.innerHTML = `
        <div class="wb-dialog-shell">
          <header class="wb-dialog-header">
            <h3>좌클릭 뷰어 연결 동작 설정</h3>
            <button type="button" class="wb-btn" data-wb-close>✕</button>
          </header>
          <div class="wb-dialog-body">
            <p style="margin:0;font-size:12.5px;opacity:0.85;">갤러리 카드나 최근 결과 이미지를 좌클릭했을 때 열릴 뷰어를 선택합니다.</p>
            <label class="wb-pill-check"><input type="radio" name="wbClickAction" value="internal"> 내장 뷰어 (독립 줌/드래그 · 자르기 · 검열 · 업스케일 지원)</label>
            <label class="wb-pill-check"><input type="radio" name="wbClickAction" value="system"> Windows 기본 뷰어 (사진 앱 등)</label>
            <label class="wb-pill-check"><input type="radio" name="wbClickAction" value="external"> 지정된 외부 편집기 (포토샵 · 클립스튜디오 · 꿀뷰 등)</label>
            <div class="wb-field-label">
              <span>외부 편집기 실행 파일 경로 (.exe)</span>
              <div class="wb-toolbar-row">
                <input id="wbExternalEditorInput" class="wb-input" style="flex:1;" type="text" placeholder="예: C:\\Program Files\\Honeyview\\Honeyview.exe">
                <button type="button" class="wb-btn" id="wbPickExternalBtn">찾기...</button>
              </div>
            </div>
          </div>
          <footer class="wb-dialog-footer">
            <button type="button" class="wb-btn" data-wb-close>취소</button>
            <button type="button" class="wb-btn primary" id="wbSaveViewerPrefsBtn">저장</button>
          </footer>
        </div>
      `;
      document.body.append(dlg);
      dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));
      $('wbPickExternalBtn').addEventListener('click', async () => {
        const res = await wbApi()?.pickExternalApp?.();
        if (res?.ok && res.path) $('wbExternalEditorInput').value = res.path;
      });
      $('wbSaveViewerPrefsBtn').addEventListener('click', async () => {
        const chosen = dlg.querySelector('input[name="wbClickAction"]:checked')?.value || 'internal';
        const editorPath = $('wbExternalEditorInput').value.trim();
        const saved = await wbApi()?.saveViewerPrefs?.({ clickAction: chosen, externalEditorPath: editorPath });
        if (saved?.ok) {
          state.viewerPrefs = { clickAction: saved.clickAction, externalEditorPath: saved.externalEditorPath };
          toast('좌클릭 뷰어 설정을 저장했습니다.');
          dlg.close();
        }
      });
    }
    const radio = dlg.querySelector(`input[name="wbClickAction"][value="${state.viewerPrefs.clickAction || 'internal'}"]`);
    if (radio) radio.checked = true;
    $('wbExternalEditorInput').value = state.viewerPrefs.externalEditorPath || '';
    dlg.showModal();
  }

  // =========================================================================
  // 2. 3-MODE INSPECTOR HUB ([메타데이터] [분석] [A/B 비교])
  // =========================================================================

  function switchMetaSubMode(mode) {
    state.metaSubMode = ['meta', 'analysis', 'compare'].includes(mode) ? mode : 'meta';
    const panel = $('creatorMetaPanel');
    if (!panel) return;
    panel.querySelectorAll('[data-wb-mode]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.wbMode === state.metaSubMode);
    });
    const metaHeading = panel.querySelector('.creator-section-heading');
    const metaDrop = $('metaDrop');
    const metaLayout = panel.querySelector('.meta-layout');
    const showMeta = state.metaSubMode === 'meta';
    if (metaHeading) metaHeading.hidden = !showMeta;
    if (metaDrop) metaDrop.hidden = !showMeta;
    if (metaLayout) metaLayout.hidden = !showMeta;

    const analysisEl = $('wbAnalysisWorkbench');
    const compareEl = $('wbCompareWorkbench');
    if (analysisEl) analysisEl.hidden = state.metaSubMode !== 'analysis';
    if (compareEl) compareEl.hidden = state.metaSubMode !== 'compare';

    if (state.metaSubMode === 'analysis') refreshAnalysisHistory();
    if (state.metaSubMode === 'compare') renderCompareStage();
  }

  function mountInspectorHub() {
    const panel = $('creatorMetaPanel');
    if (!panel || $('wbModeSwitcher')) return;

    const switcher = el('div', 'wb-mode-switcher');
    switcher.id = 'wbModeSwitcher';
    const modes = [
      ['meta', '메타데이터'],
      ['analysis', '분석'],
      ['compare', '🔀 A/B 비교']
    ];
    for (const [id, label] of modes) {
      const btn = el('button', `wb-mode-btn${id === 'meta' ? ' is-active' : ''}`, label);
      btn.type = 'button';
      btn.dataset.wbMode = id;
      btn.addEventListener('click', () => switchMetaSubMode(id));
      switcher.append(btn);
    }
    panel.prepend(switcher);

    const analysisRoot = buildAnalysisWorkbenchDom();
    const compareRoot = buildCompareWorkbenchDom();
    panel.append(analysisRoot, compareRoot);
    switchMetaSubMode('meta');
  }

  // ---------- Image Analysis Workbench ----------

  function buildAnalysisWorkbenchDom() {
    const wrap = el('section', 'wb-analysis-shell');
    wrap.id = 'wbAnalysisWorkbench';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="wb-analysis-grid">
        <aside class="wb-card wb-history-panel">
          <div class="wb-toolbar-row" style="justify-content:space-between;">
            <strong style="font-size:13px;">최근 분석</strong>
            <button type="button" class="wb-btn" id="wbHistStarFilter" title="즐겨찾기한 항목만 보기">☆ 즐겨찾기</button>
          </div>
          <div class="wb-history-controls">
            <label style="font-size:11.5px;">보관
              <select id="wbHistKeepSelect" class="wb-select">
                <option value="20">20개</option>
                <option value="50" selected>50개</option>
                <option value="100">100개</option>
                <option value="unlimited">무제한</option>
              </select>
            </label>
            <button type="button" class="wb-btn" id="wbHistClearBtn">기록 삭제</button>
          </div>
          <div class="wb-history-list" id="wbHistList"></div>
        </aside>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="wb-card wb-analysis-top">
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div class="wb-preview-box" id="wbAnalysisDrop">
                <span id="wbAnalysisEmptyHint" style="font-size:12px;opacity:0.8;">이미지를 드래그 앤 드롭하거나<br>Ctrl+V로 붙여넣으세요</span>
                <img id="wbAnalysisPreviewImg" alt="분석 대상 이미지" hidden>
              </div>
              <div class="wb-toolbar-row">
                <button type="button" class="wb-btn" id="wbAnalysisPickBtn">파일 선택</button>
                <button type="button" class="wb-btn" id="wbAnalysisCropToggleBtn" disabled>자르기</button>
                <button type="button" class="wb-btn" id="wbAnalysisCropResetBtn" hidden>되돌리기</button>
                <button type="button" class="wb-btn" id="wbAnalysisClearBtn">닫기</button>
              </div>
              <small id="wbAnalysisImageInfo" style="font-size:11px;opacity:0.75;"></small>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px;">
              <div class="wb-toolbar-row">
                <label style="font-size:12px;display:flex;align-items:center;gap:6px;">분석 방식
                  <select id="wbAnalysisModeSelect" class="wb-select">
                    <option value="hybrid">하이브리드 (WD + 비전 LLM)</option>
                    <option value="vision">정밀 비전 분석 (LLM)</option>
                    <option value="tagger">빠른 WD 태그 분석 (오프라인)</option>
                  </select>
                </label>
                <label class="wb-pill-check"><input type="checkbox" id="wbAnalysisAdultCheck"> NSFW 자세히</label>
                <label class="wb-pill-check"><input type="checkbox" id="wbAnalysisExcludeStyleCheck"> 그림체 제외</label>
                <button type="button" class="wb-btn primary" id="wbAnalysisStartBtn">분석 시작</button>
                <button type="button" class="wb-btn danger" id="wbAnalysisStopBtn" hidden>멈춤</button>
              </div>

              <div id="wbAnalysisStatusBar" style="font-size:12px;opacity:0.85;">이미지를 넣고 [분석 시작]을 누르세요.</div>
              <div id="wbAnalysisEmbeddedBanner" class="wb-banner" hidden>
                <span id="wbAnalysisEmbeddedText"></span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" id="wbAnalysisCopyEmbeddedBtn">임베디드 프롬프트 복사</button>
                  <button type="button" class="wb-btn" id="wbAnalysisSendEmbeddedBtn">Anima에 넣기</button>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;gap:6px;">
                <strong style="font-size:12px;">가져올 내용 (체크 시 즉시 재조합)</strong>
                <div class="wb-check-pills" id="wbAnalysisPartChecks"></div>
              </div>

              <div class="wb-char-suggest">
                <div class="wb-toolbar-row">
                  <input id="wbAnalysisCharInput" class="wb-input" style="flex:1;" type="text" placeholder="캐릭터 이름 검색/입력 (예: hatsune_miku, 아스나) — 치환 시 그림 재전송 없음">
                  <button type="button" class="wb-btn" id="wbAnalysisCharApplyBtn" disabled>이 캐릭터로 바꾸기</button>
                  <button type="button" class="wb-btn" id="wbAnalysisCharClearBtn" hidden>×</button>
                </div>
                <div id="wbAnalysisCharSuggest" class="wb-suggest-menu" hidden></div>
              </div>

              <div id="wbAnalysisAspectBar" class="wb-toolbar-row" hidden>
                <span style="font-size:11.5px;opacity:0.8;" id="wbAnalysisAspectInfo"></span>
                <div id="wbAnalysisAspectButtons" class="wb-toolbar-row"></div>
              </div>
            </div>
          </div>

          <div class="wb-card" id="wbAnalysisConceptCard" hidden>
            <div class="wb-format-head">
              <span>한국어 컨셉 요약</span>
              <button type="button" class="wb-btn" id="wbAnalysisCopyConceptBtn">복사</button>
            </div>
            <p id="wbAnalysisConceptText" style="margin:6px 0 0;font-size:13px;line-height:1.5;"></p>
          </div>

          <div class="wb-format-grid" id="wbAnalysisFormatsGrid">
            <div class="wb-card wb-format-card">
              <div class="wb-format-head">
                <span>태그형 (Anima / Illustrious)</span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" data-wb-copy-fmt="tag">복사</button>
                  <button type="button" class="wb-btn primary" data-wb-send-fmt="tag" data-wb-target="anima">Anima 적용</button>
                </div>
              </div>
              <textarea id="wbAnalysisOutTag" class="wb-textarea" readonly placeholder="태그형 프롬프트가 여기에 표시됩니다."></textarea>
            </div>

            <div class="wb-card wb-format-card">
              <div class="wb-format-head">
                <span>자연어형 (Real / Qwen / MOSS)</span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" data-wb-copy-fmt="natural">복사</button>
                  <button type="button" class="wb-btn" data-wb-send-fmt="natural" data-wb-target="real">Real</button>
                  <button type="button" class="wb-btn" data-wb-send-fmt="natural" data-wb-target="moss">MOSS</button>
                  <button type="button" class="wb-btn" data-wb-send-fmt="natural" data-wb-target="qwen">Qwen</button>
                </div>
              </div>
              <textarea id="wbAnalysisOutNatural" class="wb-textarea" readonly placeholder="자연어 문장 프롬프트가 여기에 표시됩니다."></textarea>
            </div>

            <div class="wb-card wb-format-card">
              <div class="wb-format-head">
                <span>혼합형 (태그 + 세부 묘사)</span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" data-wb-copy-fmt="hybrid">복사</button>
                  <button type="button" class="wb-btn" data-wb-send-fmt="hybrid" data-wb-target="ming">Ming 적용</button>
                </div>
              </div>
              <textarea id="wbAnalysisOutHybrid" class="wb-textarea" readonly placeholder="혼합형 프롬프트가 여기에 표시됩니다."></textarea>
            </div>
          </div>
        </div>
      </div>
    `;

    // Build 6 part checkboxes
    const partBox = wrap.querySelector('#wbAnalysisPartChecks');
    for (const partKey of (Core ? Core.PARTS : ['character', 'outfit', 'pose', 'view', 'background', 'mood'])) {
      const label = Core ? Core.PART_LABELS[partKey] : partKey;
      const lbl = el('label', 'wb-pill-check');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = true;
      chk.dataset.wbPart = partKey;
      chk.addEventListener('change', () => {
        state.analysisSelectedParts = Array.from(partBox.querySelectorAll('input:checked')).map(i => i.dataset.wbPart);
        recomposeAnalysisView();
      });
      lbl.append(chk, document.createTextNode(label));
      partBox.append(lbl);
    }

    // Bind drop / paste / pick
    const drop = wrap.querySelector('#wbAnalysisDrop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', async e => {
      e.preventDefault();
      drop.classList.remove('drag');
      const file = e.dataTransfer?.files?.[0];
      if (file) await loadAnalysisFromFile(file);
    });
    root.addEventListener('paste', async e => {
      const panel = $('creatorMetaPanel');
      if (!panel || panel.hidden || state.metaSubMode !== 'analysis') return;
      for (const item of (e.clipboardData?.items || [])) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) { e.preventDefault(); await loadAnalysisFromFile(f); break; }
        }
      }
    });

    wrap.querySelector('#wbAnalysisPickBtn').addEventListener('click', async () => {
      const picked = await wbApi()?.pickImageFile?.();
      if (picked?.ok) await setAnalysisImage({ path: picked.path, url: picked.url, name: picked.name });
    });
    wrap.querySelector('#wbAnalysisClearBtn').addEventListener('click', () => {
      state.analysisImage = null;
      state.analysisRecord = null;
      state.analysisCropRect = null;
      renderAnalysisPreview();
      recomposeAnalysisView();
    });
    wrap.querySelector('#wbAnalysisCropToggleBtn').addEventListener('click', openInlineAnalysisCrop);
    wrap.querySelector('#wbAnalysisCropResetBtn').addEventListener('click', async () => {
      if (!state.analysisImage?.origUrl) return;
      state.analysisImage.url = state.analysisImage.origUrl;
      state.analysisImage.dataUrl = null;
      state.analysisCropRect = null;
      await setAnalysisImage(state.analysisImage);
    });

    wrap.querySelector('#wbAnalysisExcludeStyleCheck').addEventListener('change', e => {
      state.analysisExcludeStyle = Boolean(e.target.checked);
      recomposeAnalysisView();
    });

    wrap.querySelector('#wbAnalysisStartBtn').addEventListener('click', runImageAnalysis);
    wrap.querySelector('#wbAnalysisStopBtn').addEventListener('click', () => wbApi()?.cancelJob?.());

    wrap.querySelector('#wbAnalysisCopyEmbeddedBtn').addEventListener('click', () => {
      copyPlainText(state.analysisImage?.embeddedPrompt || '', '임베디드 프롬프트를 복사했습니다.');
    });
    wrap.querySelector('#wbAnalysisSendEmbeddedBtn').addEventListener('click', () => {
      sendPromptToCreatorTab('anima', state.analysisImage?.embeddedPrompt || '');
    });
    wrap.querySelector('#wbAnalysisCopyConceptBtn').addEventListener('click', () => {
      copyPlainText($('wbAnalysisConceptText').textContent, '컨셉 설명을 복사했습니다.');
    });

    wrap.querySelectorAll('[data-wb-copy-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.wbCopyFmt;
        const map = { tag: 'wbAnalysisOutTag', natural: 'wbAnalysisOutNatural', hybrid: 'wbAnalysisOutHybrid' };
        copyPlainText($(map[fmt])?.value || '', '프롬프트를 복사했습니다.');
      });
    });
    wrap.querySelectorAll('[data-wb-send-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.wbSendFmt;
        const target = btn.dataset.wbTarget;
        const map = { tag: 'wbAnalysisOutTag', natural: 'wbAnalysisOutNatural', hybrid: 'wbAnalysisOutHybrid' };
        sendPromptToCreatorTab(target, $(map[fmt])?.value || '');
      });
    });

    // Character search & rewrite
    const charInput = wrap.querySelector('#wbAnalysisCharInput');
    const charSuggest = wrap.querySelector('#wbAnalysisCharSuggest');
    let charSearchTimer = null;
    charInput.addEventListener('input', () => {
      clearTimeout(charSearchTimer);
      const q = charInput.value.trim();
      if (!q) {
        state.analysisSelectedCharacter = null;
        charSuggest.hidden = true;
        wrap.querySelector('#wbAnalysisCharClearBtn').hidden = true;
        return;
      }
      wrap.querySelector('#wbAnalysisCharClearBtn').hidden = false;
      state.analysisSelectedCharacter = { name: q, tag: '', work: '' };
      charSearchTimer = setTimeout(async () => {
        if (!root.gemma?.searchDanbooruTagsV2) return;
        try {
          const res = await root.gemma.searchDanbooruTagsV2({ query: q, category: 4, limit: 10 });
          const items = res?.items || res?.results || (Array.isArray(res) ? res : []);
          if (!items.length) { charSuggest.hidden = true; return; }
          charSuggest.textContent = '';
          for (const it of items) {
            const tag = it.tag || it.name || '';
            const label = it.ko || it.label || tag;
            const work = it.work || it.series || '';
            const rowBtn = el('button', '');
            rowBtn.type = 'button';
            rowBtn.append(el('span', '', label), el('small', '', work || tag));
            rowBtn.addEventListener('click', () => {
              state.analysisSelectedCharacter = { name: label, tag, work };
              charInput.value = work ? `${label} (${work})` : label;
              charSuggest.hidden = true;
            });
            charSuggest.append(rowBtn);
          }
          charSuggest.hidden = false;
        } catch {
          charSuggest.hidden = true;
        }
      }, 180);
    });

    wrap.querySelector('#wbAnalysisCharClearBtn').addEventListener('click', () => {
      charInput.value = '';
      state.analysisSelectedCharacter = null;
      charSuggest.hidden = true;
      wrap.querySelector('#wbAnalysisCharClearBtn').hidden = true;
    });

    wrap.querySelector('#wbAnalysisCharApplyBtn').addEventListener('click', runCharacterRewrite);

    // History controls
    wrap.querySelector('#wbHistStarFilter').addEventListener('click', () => {
      state.analysisStarOnly = !state.analysisStarOnly;
      const btn = wrap.querySelector('#wbHistStarFilter');
      btn.textContent = state.analysisStarOnly ? '★ 즐겨찾기만' : '☆ 즐겨찾기';
      btn.classList.toggle('is-active', state.analysisStarOnly);
      renderAnalysisHistory();
    });
    wrap.querySelector('#wbHistKeepSelect').addEventListener('change', async e => {
      const res = await wbApi()?.recordsSetLimit?.(e.target.value);
      if (res?.ok) {
        state.analysisRecords = res.entries || [];
        state.analysisKeepLimit = res.keepLimit;
        renderAnalysisHistory();
      }
    });
    wrap.querySelector('#wbHistClearBtn').addEventListener('click', async () => {
      if (typeof root.showConfirmDialog === 'function') {
        const ok = await root.showConfirmDialog('즐겨찾기를 제외한 분석 기록을 모두 삭제하시겠습니까?', { title: '분석 기록 삭제' });
        if (!ok || ok === 'cancel') return;
      }
      const res = await wbApi()?.recordsClear?.();
      if (res?.ok) {
        state.analysisRecords = res.entries || [];
        renderAnalysisHistory();
        toast('즐겨찾기를 제외한 분석 기록을 삭제했습니다.');
      }
    });

    wbApi()?.onAnalysisProgress?.(upd => {
      const bar = $('wbAnalysisStatusBar');
      if (bar && state.analysisBusy && upd?.detail) {
        const sec = Math.max(0, Math.floor((Date.now() - state.analysisStartedAt) / 1000));
        bar.textContent = `${upd.detail} (${sec}초)`;
      }
    });

    return wrap;
  }

  async function loadAnalysisFromFile(file) {
    let p = '';
    try { p = root.gemma?.getDroppedFilePath?.(file) || ''; } catch {}
    if (p) {
      await setAnalysisImage({ path: p, url: fileUrlFromPath(p), name: file.name });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      await setAnalysisImage({ path: '', url: String(reader.result), dataUrl: String(reader.result), name: file.name || '붙여넣은 이미지' });
    };
    reader.readAsDataURL(file);
  }

  async function setAnalysisImage(item) {
    const src = item.dataUrl || item.url || fileUrlFromPath(item.path);
    const imgObj = {
      path: item.path || '',
      url: src,
      origUrl: item.origUrl || src,
      dataUrl: item.dataUrl || null,
      name: item.name || (item.path ? item.path.split(/[\\/]/).pop() : '이미지'),
      width: item.width || 0,
      height: item.height || 0,
      embeddedPrompt: item.embeddedPrompt || ''
    };
    try {
      const loaded = await loadHtmlImage(src);
      imgObj.width = loaded.naturalWidth;
      imgObj.height = loaded.naturalHeight;
    } catch {}
    if (!imgObj.embeddedPrompt && imgObj.path) {
      imgObj.embeddedPrompt = await extractEmbeddedPrompt(imgObj);
    }
    state.analysisImage = imgObj;
    renderAnalysisPreview();
  }

  function renderAnalysisPreview() {
    const imgEl = $('wbAnalysisPreviewImg');
    const hint = $('wbAnalysisEmptyHint');
    const info = $('wbAnalysisImageInfo');
    const cropBtn = $('wbAnalysisCropToggleBtn');
    const resetBtn = $('wbAnalysisCropResetBtn');
    const banner = $('wbAnalysisEmbeddedBanner');
    const item = state.analysisImage;
    if (!imgEl) return;
    if (!item) {
      imgEl.hidden = true;
      imgEl.removeAttribute('src');
      if (hint) hint.hidden = false;
      if (info) info.textContent = '';
      if (cropBtn) cropBtn.disabled = true;
      if (resetBtn) resetBtn.hidden = true;
      if (banner) banner.hidden = true;
      return;
    }
    imgEl.src = item.dataUrl || item.url;
    imgEl.hidden = false;
    if (hint) hint.hidden = true;
    if (info) info.textContent = `${item.name}${item.width ? ` · ${item.width}×${item.height}` : ''}`;
    if (cropBtn) cropBtn.disabled = false;
    if (resetBtn) resetBtn.hidden = !item.dataUrl || item.url === item.origUrl;
    if (banner) {
      banner.hidden = !item.embeddedPrompt;
      if (item.embeddedPrompt) {
        $('wbAnalysisEmbeddedText').textContent = `이 그림에 저장된 프롬프트가 있습니다 (${item.embeddedPrompt.slice(0, 72)}${item.embeddedPrompt.length > 72 ? '…' : ''})`;
      }
    }
    renderAnalysisAspectPresets();
  }

  function renderAnalysisAspectPresets() {
    const bar = $('wbAnalysisAspectBar');
    const info = $('wbAnalysisAspectInfo');
    const btns = $('wbAnalysisAspectButtons');
    const item = state.analysisImage || state.analysisRecord;
    if (!bar || !btns || !Core || !item?.width || !item?.height) {
      if (bar) bar.hidden = true;
      return;
    }
    const aspect = Core.computeAspectSizes(item.width, item.height);
    info.textContent = `비율 ${aspect.orientation} (${aspect.ratioLabel}) · 8배수 추천:`;
    btns.textContent = '';
    for (const preset of aspect.presets) {
      const b = el('button', 'wb-btn', preset.label);
      b.type = 'button';
      b.title = 'Anima / Real 생성 크기 칸에 적용';
      b.addEventListener('click', () => {
        const aw = $('creatorAnimaWidth');
        const ah = $('creatorAnimaHeight');
        const rw = $('creatorRealWidth');
        const rh = $('creatorRealHeight');
        if (aw && ah) { aw.value = preset.width; ah.value = preset.height; }
        if (rw && rh) { rw.value = preset.width; rh.value = preset.height; }
        hooks().saveCreatorForm?.();
        toast(`생성 크기를 ${preset.label}로 맞췄습니다.`);
      });
      btns.append(b);
    }
    bar.hidden = false;
  }

  function recomposeAnalysisView() {
    const rec = state.analysisRecord;
    const conceptCard = $('wbAnalysisConceptCard');
    const conceptText = $('wbAnalysisConceptText');
    const charBtn = $('wbAnalysisCharApplyBtn');
    if (!rec || !rec.fields || !Core) {
      if (conceptCard) conceptCard.hidden = true;
      if ($('wbAnalysisOutTag')) $('wbAnalysisOutTag').value = '';
      if ($('wbAnalysisOutNatural')) $('wbAnalysisOutNatural').value = '';
      if ($('wbAnalysisOutHybrid')) $('wbAnalysisOutHybrid').value = '';
      if (charBtn) charBtn.disabled = true;
      return;
    }
    const formats = Core.composeFormats(rec.fields, state.analysisSelectedParts, {
      excludeStyle: state.analysisExcludeStyle,
      characterTag: rec.character?.tag || ''
    });
    if (conceptCard && conceptText) {
      conceptText.textContent = formats.koreanConcept || '(컨셉 요약 없음)';
      conceptCard.hidden = false;
    }
    $('wbAnalysisOutTag').value = formats.tag || '';
    $('wbAnalysisOutNatural').value = formats.natural || '';
    $('wbAnalysisOutHybrid').value = formats.hybrid || '';
    if (charBtn) charBtn.disabled = false;
    renderAnalysisAspectPresets();
  }

  async function runImageAnalysis() {
    if (state.analysisBusy) return;
    if (!state.analysisImage) { toast('먼저 분석할 이미지를 넣어 주세요.'); return; }
    state.analysisBusy = true;
    state.analysisStartedAt = Date.now();
    $('wbAnalysisStartBtn').disabled = true;
    $('wbAnalysisStopBtn').hidden = false;
    $('wbAnalysisStatusBar').textContent = '이미지를 분석하고 있습니다…';
    clearInterval(state.analysisTimerId);
    state.analysisTimerId = setInterval(() => {
      const sec = Math.max(0, Math.floor((Date.now() - state.analysisStartedAt) / 1000));
      const cur = $('wbAnalysisStatusBar').textContent.replace(/\s*\(\d+초\)$/, '');
      $('wbAnalysisStatusBar').textContent = `${cur} (${sec}초)`;
    }, 1000);

    try {
      const payload = {
        mode: $('wbAnalysisModeSelect').value,
        adult: Boolean($('wbAnalysisAdultCheck').checked),
        excludeStyle: state.analysisExcludeStyle,
        selectedParts: state.analysisSelectedParts,
        character: state.analysisSelectedCharacter,
        name: state.analysisImage.name
      };
      if (state.analysisImage.dataUrl) payload.dataUrl = state.analysisImage.dataUrl;
      else payload.imagePath = state.analysisImage.path;

      const res = await wbApi().analyzeImage(payload);
      if (res?.ok) {
        state.analysisRecord = res.record;
        recomposeAnalysisView();
        await refreshAnalysisHistory();
        const sec = ((res.durationMs || 0) / 1000).toFixed(1);
        $('wbAnalysisStatusBar').textContent = `완료 (${sec}초 · ${res.engineUsed})${res.fallbackNote ? ` · ${res.fallbackNote}` : ''}`;
        toast('이미지 분석을 완료했습니다.');
      }
    } catch (err) {
      $('wbAnalysisStatusBar').textContent = `실패: ${err.message || err}`;
      toast(err.message || '이미지 분석에 실패했습니다.');
    } finally {
      clearInterval(state.analysisTimerId);
      state.analysisBusy = false;
      $('wbAnalysisStartBtn').disabled = false;
      $('wbAnalysisStopBtn').hidden = true;
    }
  }

  async function runCharacterRewrite() {
    if (!state.analysisRecord?.fields) return;
    const rawName = $('wbAnalysisCharInput').value.trim();
    const charChoice = state.analysisSelectedCharacter?.name
      ? state.analysisSelectedCharacter
      : { name: rawName, tag: '', work: '' };
    if (!charChoice.name) { toast('바꿀 캐릭터 이름을 입력해 주세요.'); return; }
    $('wbAnalysisCharApplyBtn').disabled = true;
    $('wbAnalysisStatusBar').textContent = `'${charChoice.name}'(으)로 바꾸는 중 (그림은 다시 보내지 않습니다)…`;
    try {
      const res = await wbApi().rewriteCharacter({
        recordId: state.analysisRecord.id,
        fields: state.analysisRecord.fields,
        character: charChoice,
        selectedParts: state.analysisSelectedParts,
        excludeStyle: state.analysisExcludeStyle
      });
      if (res?.ok) {
        state.analysisRecord.fields = res.fields;
        state.analysisRecord.character = charChoice;
        recomposeAnalysisView();
        await refreshAnalysisHistory();
        $('wbAnalysisStatusBar').textContent = `'${charChoice.name}'(으)로 바꿨습니다 (그림 재전송 없음).`;
        toast('캐릭터 치환을 완료했습니다.');
      }
    } catch (err) {
      $('wbAnalysisStatusBar').textContent = `캐릭터 치환 실패: ${err.message || err}`;
      toast(err.message || '캐릭터 치환 실패');
    } finally {
      $('wbAnalysisCharApplyBtn').disabled = false;
    }
  }

  async function refreshAnalysisHistory() {
    try {
      const res = await wbApi()?.recordsList?.();
      if (res?.ok) {
        state.analysisRecords = res.entries || [];
        state.analysisKeepLimit = res.keepLimit;
        const sel = $('wbHistKeepSelect');
        if (sel) sel.value = String(res.keepLimit || 50);
        renderAnalysisHistory();
      }
    } catch {}
  }

  function renderAnalysisHistory() {
    const list = $('wbHistList');
    if (!list) return;
    list.textContent = '';
    const items = state.analysisStarOnly
      ? state.analysisRecords.filter(r => r.starred)
      : state.analysisRecords;
    if (!items.length) {
      list.append(el('p', '', state.analysisStarOnly ? '즐겨찾기한 분석 기록이 없습니다.' : '아직 분석 기록이 없습니다.'));
      return;
    }
    for (const rec of items) {
      const row = el('div', `wb-history-item${state.analysisRecord?.id === rec.id ? ' is-active' : ''}`);
      const img = document.createElement('img');
      img.className = 'wb-history-thumb';
      img.alt = '';
      if (rec.thumbUrl) img.src = rec.thumbUrl;

      const meta = el('div', 'wb-history-meta');
      meta.append(
        el('strong', '', rec.fields?.korean_concept || rec.name || '(컨셉 없음)'),
        el('small', '', `${rec.engineUsed || ''} · ${rec.width || 0}×${rec.height || 0}`)
      );

      const btns = el('div', 'wb-history-btns');
      const starBtn = el('button', `wb-icon-btn${rec.starred ? ' starred' : ''}`, rec.starred ? '★' : '☆');
      starBtn.type = 'button';
      starBtn.title = rec.starred ? '즐겨찾기 빼기' : '즐겨찾기 추가';
      starBtn.addEventListener('click', async e => {
        e.stopPropagation();
        await wbApi().recordsStar({ id: rec.id, starred: !rec.starred });
        await refreshAnalysisHistory();
      });
      const delBtn = el('button', 'wb-icon-btn', '×');
      delBtn.type = 'button';
      delBtn.title = '삭제';
      delBtn.addEventListener('click', async e => {
        e.stopPropagation();
        try {
          await wbApi().recordsDelete(rec.id);
          await refreshAnalysisHistory();
        } catch (err) {
          toast(err.message || '삭제할 수 없습니다.');
        }
      });
      btns.append(starBtn, delBtn);

      row.append(img, meta, btns);
      row.addEventListener('click', async () => {
        state.analysisRecord = rec;
        if (rec.sourcePath) {
          await setAnalysisImage({ path: rec.sourcePath, url: fileUrlFromPath(rec.sourcePath), name: rec.name });
        } else if (rec.thumbUrl) {
          state.analysisImage = { path: '', url: rec.thumbUrl, origUrl: rec.thumbUrl, name: rec.name, width: rec.width, height: rec.height };
          renderAnalysisPreview();
        }
        recomposeAnalysisView();
        renderAnalysisHistory();
      });
      list.append(row);
    }
  }

  function openInlineAnalysisCrop() {
    if (!state.analysisImage) return;
    openCropModal(state.analysisImage, {
      onSendToAnalysis: async (croppedDataUrl, w, h) => {
        await setAnalysisImage({
          path: '',
          url: croppedDataUrl,
          origUrl: state.analysisImage.origUrl,
          dataUrl: croppedDataUrl,
          name: `${state.analysisImage.name} · 자름`,
          width: w,
          height: h
        });
        toast('잘라낸 부분을 분석 대상으로 넣었습니다.');
      }
    });
  }

  async function sendItemToAnalysis(item) {
    if (!item) return;
    hooks().closeLightbox?.();
    hooks().setCreatorTab?.('meta');
    switchMetaSubMode('analysis');
    await setAnalysisImage({
      path: item.path || '',
      url: item.url || fileUrlFromPath(item.path),
      dataUrl: item.dataUrl || null,
      name: item.name
    });
  }

  // ---------- A/B Compare Workbench ----------

  function buildCompareWorkbenchDom() {
    const wrap = el('section', 'wb-compare-shell');
    wrap.id = 'wbCompareWorkbench';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="wb-card">
        <div class="wb-toolbar-row" style="justify-content:space-between;">
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn" id="wbCmpPickA">A 파일 선택</button>
            <select id="wbCmpGalleryA" class="wb-select"><option value="">갤러리에서 A 선택…</option></select>
            <button type="button" class="wb-btn" id="wbCmpSwapBtn">A ↔ B 교체</button>
            <button type="button" class="wb-btn" id="wbCmpPickB">B 파일 선택</button>
            <select id="wbCmpGalleryB" class="wb-select"><option value="">갤러리에서 B 선택…</option></select>
          </div>
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn is-active" data-wb-cmp-mode="slider">슬라이더</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="side">나란히</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="blink">교차 깜빡임</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="diff">차이 강조 (Diff)</button>
          </div>
        </div>
        <div class="wb-toolbar-row" style="margin-top:8px;justify-content:space-between;">
          <div class="wb-toolbar-row">
            <label class="wb-pill-check"><input type="checkbox" id="wbCmpHoverToggle" checked> 마우스 따라가기</label>
            <button type="button" class="wb-btn" id="wbCmpBlinkHoldBtn" hidden>누르고 B 보기 (Space)</button>
          </div>
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn" data-wb-cmp-zoom="1">맞춤</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="1.5">150%</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="2">200%</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="4">400%</button>
          </div>
        </div>
      </div>

      <div class="wb-compare-stage" id="wbCompareStage"></div>
      <div class="wb-card" id="wbCompareMetaSummary" style="font-size:12px;">A와 B 이미지를 넣으면 해상도, 파일 크기, 메타데이터 차이를 비교합니다.</div>
    `;

    wrap.querySelector('#wbCmpPickA').addEventListener('click', async () => {
      const p = await wbApi()?.pickImageFile?.();
      if (p?.ok) await setCompareSlot('A', p);
    });
    wrap.querySelector('#wbCmpPickB').addEventListener('click', async () => {
      const p = await wbApi()?.pickImageFile?.();
      if (p?.ok) await setCompareSlot('B', p);
    });
    wrap.querySelector('#wbCmpSwapBtn').addEventListener('click', () => {
      const tmp = state.compareA;
      state.compareA = state.compareB;
      state.compareB = tmp;
      renderCompareStage();
    });
    wrap.querySelectorAll('[data-wb-cmp-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.compareMode = btn.dataset.wbCmpMode;
        wrap.querySelectorAll('[data-wb-cmp-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
        $('wbCmpBlinkHoldBtn').hidden = state.compareMode !== 'blink';
        $('wbCmpHoverToggle').closest('label').hidden = state.compareMode !== 'slider';
        renderCompareStage();
      });
    });
    wrap.querySelector('#wbCmpHoverToggle').addEventListener('change', e => {
      state.compareHoverFollow = Boolean(e.target.checked);
    });
    wrap.querySelectorAll('[data-wb-cmp-zoom]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.compareZoom = Number(btn.dataset.wbCmpZoom) || 1;
        state.comparePanX = 0;
        state.comparePanY = 0;
        applyCompareZoomTransform();
      });
    });

    const blinkBtn = wrap.querySelector('#wbCmpBlinkHoldBtn');
    blinkBtn.addEventListener('pointerdown', () => { state.compareBlinkShowB = true; renderCompareStage(); });
    blinkBtn.addEventListener('pointerup', () => { state.compareBlinkShowB = false; renderCompareStage(); });
    blinkBtn.addEventListener('pointerleave', () => { if (state.compareBlinkShowB) { state.compareBlinkShowB = false; renderCompareStage(); } });

    const selA = wrap.querySelector('#wbCmpGalleryA');
    const selB = wrap.querySelector('#wbCmpGalleryB');
    const refreshGalleryDropdowns = () => {
      const items = (hooks().getState?.()?.creatorGalleryItems || []).filter(isImageItem).slice(0, 40);
      for (const [sel, lbl] of [[selA, '갤러리에서 A 선택…'], [selB, '갤러리에서 B 선택…']]) {
        sel.textContent = '';
        sel.append(el('option', '', lbl));
        items.forEach((it, idx) => {
          const opt = el('option', '', it.name || `이미지 ${idx + 1}`);
          opt.value = String(idx);
          sel.append(opt);
        });
      }
    };
    selA.addEventListener('focus', refreshGalleryDropdowns);
    selB.addEventListener('focus', refreshGalleryDropdowns);
    selA.addEventListener('change', () => {
      const it = (hooks().getState?.()?.creatorGalleryItems || []).filter(isImageItem)[Number(selA.value)];
      if (it) setCompareSlot('A', it);
    });
    selB.addEventListener('change', () => {
      const it = (hooks().getState?.()?.creatorGalleryItems || []).filter(isImageItem)[Number(selB.value)];
      if (it) setCompareSlot('B', it);
    });

    const stage = wrap.querySelector('#wbCompareStage');
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', async e => {
      e.preventDefault();
      const dropped = Array.from(e.dataTransfer?.files || []);
      if (!dropped.length) return;
      const toSlot = (file, slot) => {
        const p = root.gemma?.getDroppedFilePath?.(file) || '';
        if (p) return setCompareSlot(slot, { path: p, url: fileUrlFromPath(p), name: file.name });
        return new Promise(res => {
          const fr = new FileReader();
          fr.onload = async () => { await setCompareSlot(slot, { path: '', url: String(fr.result), name: file.name }); res(); };
          fr.readAsDataURL(file);
        });
      };
      if (dropped.length >= 2) {
        await toSlot(dropped[0], 'A');
        await toSlot(dropped[1], 'B');
      } else {
        const rect = stage.getBoundingClientRect();
        const slot = (e.clientX - rect.left) < rect.width / 2 ? 'A' : 'B';
        await toSlot(dropped[0], slot);
      }
    });

    return wrap;
  }

  async function setCompareSlot(slot, item) {
    const src = item.dataUrl || item.url || fileUrlFromPath(item.path);
    const info = {
      path: item.path || '',
      url: src,
      name: item.name || (item.path ? item.path.split(/[\\/]/).pop() : `이미지 ${slot}`),
      width: 0,
      height: 0,
      meta: null
    };
    try {
      const img = await loadHtmlImage(src);
      info.width = img.naturalWidth;
      info.height = img.naturalHeight;
    } catch {}
    if (info.path) info.meta = await readImageMetaQuick(info);
    if (slot === 'A') state.compareA = info;
    else state.compareB = info;
    renderCompareStage();
  }

  async function sendItemToCompare(slot, item) {
    hooks().closeLightbox?.();
    hooks().setCreatorTab?.('meta');
    switchMetaSubMode('compare');
    await setCompareSlot(slot, item);
  }

  function applyCompareZoomTransform() {
    const stage = $('wbCompareStage');
    if (!stage) return;
    const t = `translate3d(${state.comparePanX}px, ${state.comparePanY}px, 0) scale(${state.compareZoom})`;
    stage.querySelectorAll('img, canvas').forEach(node => { node.style.transform = t; });
  }

  function renderCompareStage() {
    const stage = $('wbCompareStage');
    const summary = $('wbCompareMetaSummary');
    if (!stage) return;
    stage.textContent = '';

    const a = state.compareA;
    const b = state.compareB;
    if (!a && !b) {
      const empty = el('div', '', '이미지 2장을 드래그해 놓거나 위에서 A / B를 고르세요.');
      empty.style.cssText = 'display:grid;place-items:center;height:380px;color:#cbd5e1;font-size:13px;';
      stage.append(empty);
      return;
    }

    if (summary) {
      const desc = (label, it) => it
        ? `${label}: ${it.name} (${it.width || '?'}×${it.height || '?'}${it.meta?.comfy?.seed ? ` · seed ${it.meta.comfy.seed}` : ''})`
        : `${label}: 미지정`;
      summary.textContent = `${desc('A', a)}   |   ${desc('B', b)}`;
    }

    if (state.compareMode === 'slider') {
      const wrap = el('div', 'wb-compare-split-wrap');
      wrap.style.setProperty('--wb-split', `${state.compareSplitPct}%`);
      if (b) {
        const lB = el('div', 'wb-compare-layer');
        const imgB = document.createElement('img');
        imgB.src = b.url;
        lB.append(imgB);
        wrap.append(lB);
      }
      if (a) {
        const lA = el('div', 'wb-compare-layer is-a');
        const imgA = document.createElement('img');
        imgA.src = a.url;
        lA.append(imgA);
        wrap.append(lA);
      }
      const div = el('div', 'wb-compare-divider');
      div.append(el('span', 'wb-compare-handle', '↔'));
      wrap.append(
        div,
        el('span', 'wb-compare-badge left', `A · ${a ? a.name : '비어 있음'}`),
        el('span', 'wb-compare-badge right', `B · ${b ? b.name : '비어 있음'}`)
      );

      let dragging = false;
      const updatePct = clientX => {
        const rect = wrap.getBoundingClientRect();
        const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
        state.compareSplitPct = pct;
        wrap.style.setProperty('--wb-split', `${pct.toFixed(2)}%`);
      };
      wrap.addEventListener('pointerdown', e => { dragging = true; updatePct(e.clientX); });
      wrap.addEventListener('pointermove', e => {
        if (dragging || state.compareHoverFollow) updatePct(e.clientX);
      });
      window.addEventListener('pointerup', () => { dragging = false; }, { once: true });
      stage.append(wrap);
    } else if (state.compareMode === 'side') {
      const grid = el('div', 'wb-compare-sidebyside');
      for (const [label, it] of [['A', a], ['B', b]]) {
        const pane = el('div', 'wb-compare-pane');
        pane.append(el('span', 'wb-compare-badge left', `${label} · ${it ? it.name : '비어 있음'}`));
        if (it) {
          const img = document.createElement('img');
          img.src = it.url;
          pane.append(img);
        }
        let panDrag = null;
        pane.addEventListener('pointerdown', e => {
          if (state.compareZoom <= 1) return;
          panDrag = { x: e.clientX, y: e.clientY };
        });
        pane.addEventListener('pointermove', e => {
          if (!panDrag) return;
          state.comparePanX += e.clientX - panDrag.x;
          state.comparePanY += e.clientY - panDrag.y;
          panDrag = { x: e.clientX, y: e.clientY };
          applyCompareZoomTransform();
        });
        pane.addEventListener('pointerup', () => { panDrag = null; });
        grid.append(pane);
      }
      stage.append(grid);
    } else if (state.compareMode === 'blink') {
      const wrap = el('div', 'wb-compare-split-wrap');
      const showingB = state.compareBlinkShowB && b;
      const active = showingB ? b : (a || b);
      if (active) {
        const img = document.createElement('img');
        img.src = active.url;
        img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;';
        wrap.append(img);
      }
      wrap.append(el('span', 'wb-compare-badge left', showingB ? `B · ${b.name}` : `A · ${a ? a.name : ''}`));
      wrap.addEventListener('pointerdown', () => { state.compareBlinkShowB = true; renderCompareStage(); });
      wrap.addEventListener('pointerup', () => { state.compareBlinkShowB = false; renderCompareStage(); });
      stage.append(wrap);
    } else if (state.compareMode === 'diff') {
      const wrap = el('div', 'wb-compare-split-wrap');
      if (!a || !b) {
        wrap.append(el('div', '', '차이 강조(Diff)는 A와 B 이미지가 모두 필요합니다.'));
        stage.append(wrap);
      } else {
        const canvas = document.createElement('canvas');
        canvas.className = 'wb-compare-diff-canvas';
        wrap.append(canvas, el('span', 'wb-compare-badge left', 'Diff (차이 × 4 강조)'));
        stage.append(wrap);
        Promise.all([loadHtmlImage(a.url), loadHtmlImage(b.url)]).then(([ia, ib]) => {
          const w = Math.max(ia.naturalWidth, ib.naturalWidth);
          const h = Math.max(ia.naturalHeight, ib.naturalHeight);
          const ca = document.createElement('canvas');
          const cb = document.createElement('canvas');
          ca.width = cb.width = canvas.width = w;
          ca.height = cb.height = canvas.height = h;
          const xa = ca.getContext('2d');
          const xb = cb.getContext('2d');
          xa.drawImage(ia, 0, 0, w, h);
          xb.drawImage(ib, 0, 0, w, h);
          const da = xa.getImageData(0, 0, w, h);
          const db = xb.getImageData(0, 0, w, h);
          const out = xa.createImageData(w, h);
          for (let i = 0; i < da.data.length; i += 4) {
            const dr = Math.abs(da.data[i] - db.data[i]);
            const dg = Math.abs(da.data[i + 1] - db.data[i + 1]);
            const dbv = Math.abs(da.data[i + 2] - db.data[i + 2]);
            out.data[i] = Math.min(255, dr * 4);
            out.data[i + 1] = Math.min(255, dg * 4);
            out.data[i + 2] = Math.min(255, dbv * 4);
            out.data[i + 3] = 255;
          }
          canvas.getContext('2d').putImageData(out, 0, 0);
        }).catch(() => {});
      }
    }
    applyCompareZoomTransform();
  }

  // =========================================================================
  // 3. INDEPENDENT VIEWER + INLINE CROP + 5 BOTTOM ACTIONS
  // =========================================================================

  function openIndependentViewer(item) {
    if (!item) return;
    state.viewerCurrentItem = { ...item };
    state.viewerCompareActive = false;
    state.viewerCropActive = false;
    state.viewerCropRect = null;
    state.viewerUndoStack = [];
    hooks().openLightbox?.(state.viewerCurrentItem);
    ensureViewerChrome();
    syncViewerChrome();
  }

  function ensureViewerChrome() {
    const lb = $('creatorLightbox');
    if (!lb || $('wbViewerHud')) return;

    const hud = el('div', 'wb-viewer-hud');
    hud.id = 'wbViewerHud';
    hud.innerHTML = `
      <button type="button" class="wb-btn" id="wbViewPrevBtn" title="이전 이미지">←</button>
      <button type="button" class="wb-btn" id="wbViewNextBtn" title="다음 이미지">→</button>
      <span id="wbViewResLabel" style="font-size:11.5px;opacity:0.85;"></span>
      <button type="button" class="wb-btn" data-wb-vzoom="fit">맞춤</button>
      <button type="button" class="wb-btn" data-wb-vzoom="0.3">30%</button>
      <button type="button" class="wb-btn" data-wb-vzoom="0.5">50%</button>
      <button type="button" class="wb-btn" data-wb-vzoom="0.7">70%</button>
      <button type="button" class="wb-btn" data-wb-vzoom="1">100%</button>
      <button type="button" class="wb-btn" data-wb-vzoom="2">200%</button>
      <button type="button" class="wb-btn" id="wbViewCopyPromptBtn">프롬프트 복사</button>
      <button type="button" class="wb-btn" id="wbViewAnalyzeBtn">분석</button>
      <button type="button" class="wb-btn" id="wbViewAbBtn">🔀 A/B 비교</button>
    `;

    const bar = el('div', 'wb-viewer-actions-bar');
    bar.id = 'wbViewerActionsBar';
    bar.innerHTML = `
      <button type="button" class="wb-viewer-action-btn" id="wbActImg2Img">img2img로 열기</button>
      <button type="button" class="wb-viewer-action-btn" id="wbActUpscale">업스케일</button>
      <button type="button" class="wb-viewer-action-btn" id="wbActBgRemove">배경 지우기</button>
      <button type="button" class="wb-viewer-action-btn" id="wbActCrop">자르기</button>
      <button type="button" class="wb-viewer-action-btn" id="wbActFinish">검열·서명</button>
    `;

    const cropBar = el('div', 'wb-viewer-crop-bar');
    cropBar.id = 'wbViewerCropBar';
    cropBar.hidden = true;
    cropBar.innerHTML = `
      <span style="font-size:12px;">그림 위를 끌어 남길 영역을 고르세요</span>
      <label style="font-size:12px;">비율
        <select id="wbViewerCropRatio" class="wb-select">
          <option value="free">자유</option>
          <option value="1:1">1:1</option>
          <option value="2:3">2:3</option>
          <option value="3:2">3:2</option>
          <option value="3:4">3:4</option>
          <option value="4:3">4:3</option>
          <option value="9:16">9:16</option>
          <option value="16:9">16:9</option>
        </select>
      </label>
      <button type="button" class="wb-btn primary" id="wbCropApplyBtn">적용</button>
      <button type="button" class="wb-btn" id="wbCropUndoBtn">되돌리기</button>
      <button type="button" class="wb-btn" id="wbCropSaveBtn">새 파일로 저장</button>
      <button type="button" class="wb-btn" id="wbCropToAnalysisBtn">분석 창으로</button>
      <button type="button" class="wb-btn" id="wbCropCancelBtn">자르기 취소</button>
    `;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.id = 'wbViewerCropCanvas';
    cropCanvas.className = 'wb-crop-overlay';
    cropCanvas.hidden = true;

    lb.append(hud, cropBar, bar, cropCanvas);

    // Stop clicks on HUD / action bars from closing lightbox
    [hud, bar, cropBar].forEach(node => {
      node.addEventListener('click', e => e.stopPropagation());
    });

    hud.querySelector('#wbViewPrevBtn').addEventListener('click', () => navigateViewer(-1));
    hud.querySelector('#wbViewNextBtn').addEventListener('click', () => navigateViewer(1));
    hud.querySelectorAll('[data-wb-vzoom]').forEach(btn => {
      btn.addEventListener('click', () => setViewerZoomPreset(btn.dataset.wbVzoom));
    });
    hud.querySelector('#wbViewCopyPromptBtn').addEventListener('click', async () => {
      const p = await extractEmbeddedPrompt(state.viewerCurrentItem);
      if (!p) toast('이 그림에는 저장된 프롬프트가 없습니다.');
      else await copyPlainText(p, '프롬프트를 복사했습니다.');
    });
    hud.querySelector('#wbViewAnalyzeBtn').addEventListener('click', () => {
      sendItemToAnalysis(state.viewerCurrentItem);
    });
    hud.querySelector('#wbViewAbBtn').addEventListener('click', () => {
      sendItemToCompare('A', state.viewerCurrentItem);
      toast('A/B 비교의 A 이미지로 보냈습니다.');
    });

    bar.querySelector('#wbActImg2Img').addEventListener('click', e => {
      openImg2ImgRoutePicker(e.currentTarget, state.viewerCurrentItem?.path);
    });
    bar.querySelector('#wbActUpscale').addEventListener('click', () => openUpscaleDialog(state.viewerCurrentItem));
    bar.querySelector('#wbActBgRemove').addEventListener('click', () => openBgRemovalDialog(state.viewerCurrentItem));
    bar.querySelector('#wbActCrop').addEventListener('click', () => toggleViewerCrop());
    bar.querySelector('#wbActFinish').addEventListener('click', () => openFinishDialog(state.viewerCurrentItem));

    cropBar.querySelector('#wbCropApplyBtn').addEventListener('click', applyViewerCrop);
    cropBar.querySelector('#wbCropUndoBtn').addEventListener('click', undoViewerCrop);
    cropBar.querySelector('#wbCropSaveBtn').addEventListener('click', saveViewerCrop);
    cropBar.querySelector('#wbCropToAnalysisBtn').addEventListener('click', () => sendItemToAnalysis(state.viewerCurrentItem));
    cropBar.querySelector('#wbCropCancelBtn').addEventListener('click', () => toggleViewerCrop(false));

    bindViewerCropCanvas(cropCanvas);

    // Keep HUD visibility synced when lightbox opens/closes
    new MutationObserver(() => syncViewerChrome()).observe(lb, { attributes: true, attributeFilter: ['hidden'] });
    const lbImg = $('creatorLightboxImage');
    if (lbImg) {
      lbImg.addEventListener('load', () => syncViewerChrome());
      lbImg.addEventListener('contextmenu', e => {
        if (state.viewerCurrentItem) openContextMenu(e, state.viewerCurrentItem);
      });
    }
  }

  function syncViewerChrome() {
    const lb = $('creatorLightbox');
    const hud = $('wbViewerHud');
    const bar = $('wbViewerActionsBar');
    const cropBar = $('wbViewerCropBar');
    const cropCanvas = $('wbViewerCropCanvas');
    if (!lb || !hud || !bar) return;

    const imgVisible = !lb.hidden && $('creatorLightboxImage') && !$('creatorLightboxImage').hidden;
    hud.hidden = !imgVisible;
    bar.hidden = !imgVisible;
    if (cropBar) cropBar.hidden = !imgVisible || !state.viewerCropActive;
    if (cropCanvas) cropCanvas.hidden = !imgVisible || !state.viewerCropActive;
    $('wbActCrop')?.classList.toggle('is-active', Boolean(state.viewerCropActive));

    const img = $('creatorLightboxImage');
    const resLbl = $('wbViewResLabel');
    if (resLbl && img && img.naturalWidth) {
      resLbl.textContent = `${img.naturalWidth}×${img.naturalHeight}`;
    }
    if (imgVisible && state.viewerCropActive) {
      requestAnimationFrame(positionViewerCropCanvas);
    }
  }

  function navigateViewer(delta) {
    const items = (hooks().getState?.()?.creatorGalleryItems || []).filter(isImageItem);
    if (!items.length || !state.viewerCurrentItem) return;
    const idx = items.findIndex(it => it.path && it.path === state.viewerCurrentItem.path);
    const nextIdx = idx < 0 ? 0 : (idx + delta + items.length) % items.length;
    openIndependentViewer(items[nextIdx]);
  }

  function setViewerZoomPreset(preset) {
    const view = hooks().getLightboxView?.();
    const img = $('creatorLightboxImage');
    if (!view || !img || !img.naturalWidth) return;
    if (preset === 'fit') {
      hooks().resetLightboxView?.();
      hooks().fitLightboxImage?.();
      return;
    }
    const targetRatio = Number(preset) || 1;
    const baseScale = img.clientWidth / img.naturalWidth;
    view.scale = Math.max(0.5, Math.min(8, targetRatio / Math.max(0.05, baseScale)));
    view.x = 0;
    view.y = 0;
    hooks().applyLightboxView?.();
  }

  function toggleViewerCrop(forceState) {
    state.viewerCropActive = forceState !== undefined ? Boolean(forceState) : !state.viewerCropActive;
    if (!state.viewerCropActive) state.viewerCropRect = null;
    syncViewerChrome();
  }

  function positionViewerCropCanvas() {
    const img = $('creatorLightboxImage');
    const canvas = $('wbViewerCropCanvas');
    if (!img || !canvas || img.hidden) return;
    const rect = img.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    canvas.style.left = `${rect.left}px`;
    canvas.style.top = `${rect.top}px`;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    canvas.width = Math.round(rect.width);
    canvas.height = Math.round(rect.height);
    drawCropSelection(canvas, state.viewerCropRect);
  }

  function drawCropSelection(canvas, normRect) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!normRect || normRect.w <= 0.005 || normRect.h <= 0.005) return;
    const x = normRect.x * canvas.width;
    const y = normRect.y * canvas.height;
    const w = normRect.w * canvas.width;
    const h = normRect.h * canvas.height;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.clearRect(x, y, w, h);
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }

  function parseAspectRatioString(val) {
    if (!val || val === 'free') return 0;
    const [rw, rh] = val.split(':').map(Number);
    return rw > 0 && rh > 0 ? rw / rh : 0;
  }

  function bindViewerCropCanvas(canvas) {
    let startPt = null;
    canvas.addEventListener('pointerdown', e => {
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      startPt = {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
      };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!startPt) return;
      const rect = canvas.getBoundingClientRect();
      const curX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const curY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      let x = Math.min(startPt.x, curX);
      let y = Math.min(startPt.y, curY);
      let w = Math.abs(curX - startPt.x);
      let h = Math.abs(curY - startPt.y);

      const targetRatio = parseAspectRatioString($('wbViewerCropRatio')?.value);
      if (targetRatio > 0 && rect.width > 0 && rect.height > 0) {
        const pxW = w * rect.width;
        const pxH = pxW / targetRatio;
        h = Math.min(1 - y, pxH / rect.height);
        w = Math.min(1 - x, (h * rect.height * targetRatio) / rect.width);
      }
      state.viewerCropRect = { x, y, w, h };
      drawCropSelection(canvas, state.viewerCropRect);
    });
    canvas.addEventListener('pointerup', () => { startPt = null; });
  }

  async function applyViewerCrop() {
    const r = state.viewerCropRect;
    const img = $('creatorLightboxImage');
    if (!r || r.w < 0.01 || r.h < 0.01 || !img?.naturalWidth) {
      toast('자를 영역을 그림 위에서 끌어 선택해 주세요.');
      return;
    }
    const sx = Math.round(r.x * img.naturalWidth);
    const sy = Math.round(r.y * img.naturalHeight);
    const sw = Math.max(1, Math.round(r.w * img.naturalWidth));
    const sh = Math.max(1, Math.round(r.h * img.naturalHeight));

    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    off.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = off.toDataURL('image/png');

    state.viewerUndoStack.push({
      url: state.viewerCurrentItem.url,
      dataUrl: state.viewerCurrentItem.dataUrl || null
    });
    state.viewerCurrentItem.url = dataUrl;
    state.viewerCurrentItem.dataUrl = dataUrl;
    state.viewerCropRect = null;
    img.src = dataUrl;
    toast(`${sw}×${sh}로 잘랐습니다.`);
  }

  function undoViewerCrop() {
    const prev = state.viewerUndoStack.pop();
    if (!prev) { toast('되돌릴 자르기 내역이 없습니다.'); return; }
    state.viewerCurrentItem.url = prev.url;
    state.viewerCurrentItem.dataUrl = prev.dataUrl;
    state.viewerCropRect = null;
    $('creatorLightboxImage').src = prev.url;
    toast('자르기를 되돌렸습니다.');
  }

  async function saveViewerCrop() {
    try {
      const dataUrl = await itemToDataUrl(state.viewerCurrentItem);
      const res = await wbApi().saveDerived({
        dataUrl,
        sourcePath: state.viewerCurrentItem?.path || '',
        suffix: 'crop',
        keepMetadata: false
      });
      if (res?.ok) {
        toast(`새 파일로 저장했습니다: ${res.name}`);
        await hooks().loadGallery?.();
      }
    } catch (err) {
      toast(`저장 실패: ${err.message || err}`);
    }
  }

  // =========================================================================
  // 4. DEDICATED TOOL MODALS (CROP, UPSCALE, BG-REMOVE + TOUCHUP, FINISH)
  // =========================================================================

  function openCropModal(item, { onSendToAnalysis } = {}) {
    let dlg = $('wbCropModal');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbCropModal';
    dlg.className = 'wb-dialog';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>이미지 자르기</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-toolbar-row">
            <span style="font-size:12px;">그림 위를 끌어 남길 부분을 고르세요.</span>
            <label style="font-size:12px;">비율
              <select id="wbModalCropRatio" class="wb-select">
                <option value="free">자유</option><option value="1:1">1:1</option>
                <option value="2:3">2:3</option><option value="3:2">3:2</option>
                <option value="3:4">3:4</option><option value="4:3">4:3</option>
                <option value="9:16">9:16</option><option value="16:9">16:9</option>
              </select>
            </label>
            <button type="button" class="wb-btn primary" id="wbModalCropApply">적용</button>
            <button type="button" class="wb-btn" id="wbModalCropUndo">되돌리기</button>
          </div>
          <div class="wb-canvas-stage">
            <canvas id="wbModalCropCanvas"></canvas>
          </div>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn" id="wbModalCropSave">새 파일로 저장</button>
          <button type="button" class="wb-btn primary" id="wbModalCropSend">분석 창으로</button>
          <button type="button" class="wb-btn" data-wb-close>닫기</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const canvas = dlg.querySelector('#wbModalCropCanvas');
    const ctx = canvas.getContext('2d');
    const history = [];
    let currentImg = null;
    let sel = null;
    let dragStart = null;

    const redraw = () => {
      if (!currentImg) return;
      canvas.width = currentImg.width;
      canvas.height = currentImg.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(currentImg, 0, 0);
      if (sel && sel.w > 4 && sel.h > 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(sel.x, sel.y, sel.w, sel.h);
        ctx.clip();
        ctx.drawImage(currentImg, 0, 0);
        ctx.restore();
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = Math.max(2, Math.round(canvas.width / 400));
        ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      }
    };

    const toCanvasPt = e => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(canvas.width, ((e.clientX - r.left) / r.width) * canvas.width)),
        y: Math.max(0, Math.min(canvas.height, ((e.clientY - r.top) / r.height) * canvas.height))
      };
    };

    canvas.addEventListener('pointerdown', e => {
      dragStart = toCanvasPt(e);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragStart) return;
      const pt = toCanvasPt(e);
      let x = Math.min(dragStart.x, pt.x);
      let y = Math.min(dragStart.y, pt.y);
      let w = Math.abs(pt.x - dragStart.x);
      let h = Math.abs(pt.y - dragStart.y);
      const ratio = parseAspectRatioString(dlg.querySelector('#wbModalCropRatio').value);
      if (ratio > 0) {
        h = w / ratio;
        if (y + h > canvas.height) { h = canvas.height - y; w = h * ratio; }
      }
      sel = { x, y, w, h };
      redraw();
    });
    canvas.addEventListener('pointerup', () => { dragStart = null; });

    dlg.querySelector('#wbModalCropApply').addEventListener('click', async () => {
      if (!sel || sel.w < 8 || sel.h < 8) { toast('자를 영역을 선택해 주세요.'); return; }
      const off = document.createElement('canvas');
      off.width = Math.round(sel.w);
      off.height = Math.round(sel.h);
      off.getContext('2d').drawImage(currentImg, Math.round(sel.x), Math.round(sel.y), off.width, off.height, 0, 0, off.width, off.height);
      history.push(currentImg);
      currentImg = await loadHtmlImage(off.toDataURL('image/png'));
      sel = null;
      redraw();
    });
    dlg.querySelector('#wbModalCropUndo').addEventListener('click', () => {
      const prev = history.pop();
      if (!prev) return;
      currentImg = prev;
      sel = null;
      redraw();
    });
    dlg.querySelector('#wbModalCropSave').addEventListener('click', async () => {
      const off = document.createElement('canvas');
      off.width = currentImg.width;
      off.height = currentImg.height;
      off.getContext('2d').drawImage(currentImg, 0, 0);
      const res = await wbApi().saveDerived({ dataUrl: off.toDataURL('image/png'), sourcePath: item.path || '', suffix: 'crop', keepMetadata: false });
      if (res?.ok) { toast(`새 파일로 저장했습니다: ${res.name}`); await hooks().loadGallery?.(); }
    });
    dlg.querySelector('#wbModalCropSend').addEventListener('click', async () => {
      const off = document.createElement('canvas');
      off.width = currentImg.width;
      off.height = currentImg.height;
      off.getContext('2d').drawImage(currentImg, 0, 0);
      const dataUrl = off.toDataURL('image/png');
      dlg.close();
      if (typeof onSendToAnalysis === 'function') await onSendToAnalysis(dataUrl, off.width, off.height);
    });

    loadHtmlImage(item.dataUrl || item.url || fileUrlFromPath(item.path)).then(img => {
      currentImg = img;
      redraw();
      dlg.showModal();
    }).catch(e => toast(e.message));
  }

  async function openUpscaleDialog(item) {
    if (!item) return;
    let dlg = $('wbUpscaleDialog');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbUpscaleDialog';
    dlg.className = 'wb-dialog';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>이미지 업스케일</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-toolbar-row">
            <label class="wb-field-label" style="min-width:240px;"><span>업스케일 모델</span>
              <select id="wbUpModelSelect" class="wb-select"></select>
            </label>
            <label class="wb-field-label"><span>배율</span>
              <select id="wbUpScaleSelect" class="wb-select">
                <option value="2">2배</option>
                <option value="4">4배</option>
                <option value="custom">직접 입력</option>
              </select>
            </label>
            <label class="wb-field-label" id="wbUpWWrap" hidden><span>너비</span><input id="wbUpW" class="wb-input" type="number" min="64" max="8192" value="2048"></label>
            <label class="wb-field-label" id="wbUpHWrap" hidden><span>높이</span><input id="wbUpH" class="wb-input" type="number" min="64" max="8192" value="2048"></label>
            <label class="wb-field-label"><span>비율 맞춤</span>
              <select id="wbUpFitSelect" class="wb-select">
                <option value="preserve">전체 보존</option>
                <option value="crop">잘라 맞추기</option>
              </select>
            </label>
          </div>
          <div id="wbUpStatus" style="font-size:12px;opacity:0.85;">원본 이미지를 불러왔습니다. [업스케일 실행]을 눌러 주세요.</div>
          <div class="wb-canvas-stage" id="wbUpStage">
            <img id="wbUpPreviewImg" alt="업스케일 미리보기">
          </div>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn primary" id="wbUpRunBtn">업스케일 실행 및 저장</button>
          <button type="button" class="wb-btn" id="wbUpCancelBtn" hidden>중지</button>
          <button type="button" class="wb-btn" data-wb-close>닫기</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const previewImg = dlg.querySelector('#wbUpPreviewImg');
    previewImg.src = item.dataUrl || item.url || fileUrlFromPath(item.path);

    const scaleSel = dlg.querySelector('#wbUpScaleSelect');
    scaleSel.addEventListener('change', () => {
      const custom = scaleSel.value === 'custom';
      dlg.querySelector('#wbUpWWrap').hidden = !custom;
      dlg.querySelector('#wbUpHWrap').hidden = !custom;
    });

    const listRes = await wbApi()?.listUpscalers?.();
    const modelSel = dlg.querySelector('#wbUpModelSelect');
    for (const m of (listRes?.models || [{ id: '', name: 'Lanczos' }])) {
      const opt = el('option', '', m.name);
      opt.value = m.id;
      modelSel.append(opt);
    }

    dlg.querySelector('#wbUpCancelBtn').addEventListener('click', () => wbApi()?.cancelJob?.());
    dlg.querySelector('#wbUpRunBtn').addEventListener('click', async () => {
      const runBtn = dlg.querySelector('#wbUpRunBtn');
      const cancelBtn = dlg.querySelector('#wbUpCancelBtn');
      runBtn.disabled = true;
      cancelBtn.hidden = false;
      dlg.querySelector('#wbUpStatus').textContent = '업스케일 처리 중입니다… (첫 실행 시 모델 로드에 수 초 걸릴 수 있습니다)';
      try {
        const payload = {
          modelPath: modelSel.value,
          fit: dlg.querySelector('#wbUpFitSelect').value,
          sourcePath: item.path || ''
        };
        if (item.path && !item.dataUrl) payload.imagePath = item.path;
        else payload.dataUrl = await itemToDataUrl(item);

        if (scaleSel.value === 'custom') {
          payload.width = Number(dlg.querySelector('#wbUpW').value) || 2048;
          payload.height = Number(dlg.querySelector('#wbUpH').value) || 2048;
        } else {
          payload.scale = Number(scaleSel.value) || 2;
        }
        const res = await wbApi().upscale(payload);
        if (res?.ok) {
          previewImg.src = res.url;
          dlg.querySelector('#wbUpStatus').textContent = `완료: ${res.origWidth}×${res.origHeight} → ${res.width}×${res.height} (${res.model}, ${res.device}) · 저장됨: ${res.name}`;
          toast(`업스케일 완료: ${res.name}`);
          await hooks().loadGallery?.();
        }
      } catch (err) {
        dlg.querySelector('#wbUpStatus').textContent = `실패: ${err.message || err}`;
        toast(err.message || '업스케일 실패');
      } finally {
        runBtn.disabled = false;
        cancelBtn.hidden = true;
      }
    });

    dlg.showModal();
  }

  async function openBgRemovalDialog(item) {
    if (!item) return;
    let dlg = $('wbBgDialog');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbBgDialog';
    dlg.className = 'wb-dialog';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>배경 지우기 (투명 PNG)</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-toolbar-row" style="justify-content:space-between;">
            <div class="wb-toolbar-row">
              <label style="font-size:12px;">결과 바탕
                <select id="wbBgBackdrop" class="wb-select">
                  <option value="checker">체크무늬 (투명 확인)</option>
                  <option value="white">흰색</option>
                  <option value="black">검은색</option>
                </select>
              </label>
              <label class="wb-pill-check"><input type="checkbox" id="wbBgTidy" checked> 희미하게 남은 배경 정리</label>
            </div>
            <div class="wb-toolbar-row">
              <button type="button" class="wb-btn primary" id="wbBgRunBtn">배경 지우기 실행</button>
              <button type="button" class="wb-btn" id="wbBgTouchupBtn" disabled>수동 터치업 편집</button>
              <button type="button" class="wb-btn danger" id="wbBgCancelBtn" hidden>취소</button>
            </div>
          </div>
          <div id="wbBgStatus" style="font-size:12px;opacity:0.85;">원본은 그대로 두고 배경이 투명한 새 PNG로 저장합니다.</div>
          <div class="wb-canvas-stage checker" id="wbBgStage">
            <img id="wbBgPreviewImg" alt="배경 제거 결과">
          </div>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn primary" id="wbBgSaveBtn" disabled>투명 PNG로 저장</button>
          <button type="button" class="wb-btn" data-wb-close>닫기</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const stage = dlg.querySelector('#wbBgStage');
    const previewImg = dlg.querySelector('#wbBgPreviewImg');
    const sourceUrl = item.dataUrl || item.url || fileUrlFromPath(item.path);
    previewImg.src = sourceUrl;

    let resultDataUrl = '';
    let alphaDataUrl = '';

    dlg.querySelector('#wbBgBackdrop').addEventListener('change', e => {
      stage.className = `wb-canvas-stage ${e.target.value}`;
    });
    dlg.querySelector('#wbBgCancelBtn').addEventListener('click', () => wbApi()?.cancelJob?.());

    const runBg = async () => {
      const runBtn = dlg.querySelector('#wbBgRunBtn');
      const cancelBtn = dlg.querySelector('#wbBgCancelBtn');
      runBtn.disabled = true;
      cancelBtn.hidden = false;
      dlg.querySelector('#wbBgStatus').textContent = '배경을 분리하는 중입니다…';
      try {
        const payload = { tidy: Boolean(dlg.querySelector('#wbBgTidy').checked) };
        if (item.path && !item.dataUrl) payload.imagePath = item.path;
        else payload.dataUrl = await itemToDataUrl(item);
        const res = await wbApi().bgRemove(payload);
        if (res?.ok) {
          resultDataUrl = res.resultDataUrl;
          alphaDataUrl = res.alphaDataUrl;
          previewImg.src = resultDataUrl;
          dlg.querySelector('#wbBgTouchupBtn').disabled = false;
          dlg.querySelector('#wbBgSaveBtn').disabled = false;
          dlg.querySelector('#wbBgStatus').textContent = `완료 (${res.width}×${res.height} · ${res.provider}) — 가장자리를 확인하거나 [수동 터치업 편집]으로 다듬으세요.`;
        }
      } catch (err) {
        dlg.querySelector('#wbBgStatus').textContent = `실패: ${err.message || err}`;
        toast(err.message || '배경 지우기 실패');
      } finally {
        runBtn.disabled = false;
        cancelBtn.hidden = true;
      }
    };

    dlg.querySelector('#wbBgRunBtn').addEventListener('click', runBg);
    dlg.querySelector('#wbBgTouchupBtn').addEventListener('click', () => {
      if (!alphaDataUrl) return;
      openAlphaTouchupDialog(sourceUrl, alphaDataUrl, nextResultUrl => {
        resultDataUrl = nextResultUrl;
        previewImg.src = resultDataUrl;
        toast('수동 터치업을 적용했습니다.');
      });
    });
    dlg.querySelector('#wbBgSaveBtn').addEventListener('click', async () => {
      if (!resultDataUrl) return;
      const res = await wbApi().saveDerived({
        dataUrl: resultDataUrl,
        sourcePath: item.path || '',
        suffix: 'nobg',
        keepMetadata: false
      });
      if (res?.ok) {
        toast(`투명 PNG를 저장했습니다: ${res.name}`);
        await hooks().loadGallery?.();
        dlg.close();
      }
    });

    dlg.showModal();
  }

  function openAlphaTouchupDialog(sourceUrl, alphaUrl, onApply) {
    let dlg = $('wbTouchupDialog');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbTouchupDialog';
    dlg.className = 'wb-dialog';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>배경 지우기 수동 터치업</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-toolbar-row">
            <select id="wbTouchTool" class="wb-select">
              <option value="restore">복원 (인물 살리기)</option>
              <option value="erase">지우기 (배경 제거)</option>
            </select>
            <label style="font-size:12px;">크기 <input id="wbTouchSize" type="range" min="4" max="200" value="36"><span id="wbTouchSizeVal">36</span>px</label>
            <label style="font-size:12px;">부드러움 <input id="wbTouchSoft" type="range" min="0" max="100" value="35"><span id="wbTouchSoftVal">35</span>%</label>
            <label class="wb-pill-check"><input type="checkbox" id="wbTouchOverlay"> 마스크 강조</label>
            <button type="button" class="wb-btn" id="wbTouchUndo">되돌리기</button>
            <button type="button" class="wb-btn" id="wbTouchReset">초기화</button>
          </div>
          <div class="wb-canvas-stage checker">
            <canvas id="wbTouchCanvas" style="cursor:crosshair;"></canvas>
          </div>
          <small style="font-size:11.5px;opacity:0.78;">단축키: [ / ] 붓 크기 · Ctrl+Z 되돌리기</small>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn" data-wb-close>취소</button>
          <button type="button" class="wb-btn primary" id="wbTouchApply">적용</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const canvas = dlg.querySelector('#wbTouchCanvas');
    const ctx = canvas.getContext('2d');
    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d');
    const undoStack = [];
    let srcImg = null;
    let initAlphaImg = null;
    let showOverlay = false;

    const render = () => {
      if (!srcImg) return;
      const w = srcImg.naturalWidth;
      const h = srcImg.naturalHeight;
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(srcImg, 0, 0);
      const srcData = ctx.getImageData(0, 0, w, h);
      const alphaData = maskCtx.getImageData(0, 0, w, h);
      for (let i = 0; i < srcData.data.length; i += 4) {
        const a = alphaData.data[i];
        if (showOverlay && a < 128) {
          srcData.data[i] = Math.min(255, Math.round(srcData.data[i] * 0.5 + 120));
          srcData.data[i + 1] = Math.round(srcData.data[i + 1] * 0.4);
          srcData.data[i + 2] = Math.round(srcData.data[i + 2] * 0.4);
          srcData.data[i + 3] = 200;
        } else {
          srcData.data[i + 3] = a;
        }
      }
      ctx.putImageData(srcData, 0, 0);
    };

    const paintBrush = (pt) => {
      const size = Number(dlg.querySelector('#wbTouchSize').value) || 36;
      const soft = (Number(dlg.querySelector('#wbTouchSoft').value) || 0) / 100;
      const restore = dlg.querySelector('#wbTouchTool').value === 'restore';
      const r = size / 2;
      const g = maskCtx.createRadialGradient(pt.x, pt.y, r * (1 - soft * 0.85), pt.x, pt.y, r);
      const val = restore ? 255 : 0;
      g.addColorStop(0, `rgba(${val},${val},${val},1)`);
      g.addColorStop(1, `rgba(${val},${val},${val},0)`);
      maskCtx.fillStyle = g;
      maskCtx.beginPath();
      maskCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      maskCtx.fill();
    };

    const toPt = e => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height
      };
    };

    let painting = false;
    canvas.addEventListener('pointerdown', e => {
      undoStack.push(maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height));
      if (undoStack.length > 25) undoStack.shift();
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      paintBrush(toPt(e));
      render();
    });
    canvas.addEventListener('pointermove', e => {
      if (!painting) return;
      paintBrush(toPt(e));
      render();
    });
    canvas.addEventListener('pointerup', () => { painting = false; });

    dlg.querySelector('#wbTouchSize').addEventListener('input', e => { dlg.querySelector('#wbTouchSizeVal').textContent = e.target.value; });
    dlg.querySelector('#wbTouchSoft').addEventListener('input', e => { dlg.querySelector('#wbTouchSoftVal').textContent = e.target.value; });
    dlg.querySelector('#wbTouchOverlay').addEventListener('change', e => { showOverlay = Boolean(e.target.checked); render(); });
    dlg.querySelector('#wbTouchUndo').addEventListener('click', () => {
      const prev = undoStack.pop();
      if (!prev) return;
      maskCtx.putImageData(prev, 0, 0);
      render();
    });
    dlg.querySelector('#wbTouchReset').addEventListener('click', () => {
      if (!initAlphaImg) return;
      maskCtx.drawImage(initAlphaImg, 0, 0);
      render();
    });
    dlg.querySelector('#wbTouchApply').addEventListener('click', () => {
      showOverlay = false;
      render();
      onApply(canvas.toDataURL('image/png'));
      dlg.close();
    });

    Promise.all([loadHtmlImage(sourceUrl), loadHtmlImage(alphaUrl)]).then(([sImg, aImg]) => {
      srcImg = sImg;
      initAlphaImg = aImg;
      maskCanvas.width = sImg.naturalWidth;
      maskCanvas.height = sImg.naturalHeight;
      maskCtx.drawImage(aImg, 0, 0, maskCanvas.width, maskCanvas.height);
      render();
      dlg.showModal();
    }).catch(e => toast(e.message));
  }

  function openFinishDialog(item) {
    if (!item) return;
    let dlg = $('wbFinishDialog');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbFinishDialog';
    dlg.className = 'wb-dialog';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>검열 · 서명 · 메타데이터 제거</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-finish-layout">
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div class="wb-toolbar-row">
                <button type="button" class="wb-btn" id="wbFinUndo">되돌리기</button>
                <button type="button" class="wb-btn primary" id="wbFinApplyMask">검열 적용</button>
                <button type="button" class="wb-btn" id="wbFinClearMask">칠한 영역 지우기</button>
                <button type="button" class="wb-btn" id="wbFinPreviewToggle">저장 결과 보기</button>
              </div>
              <div class="wb-canvas-stage">
                <canvas id="wbFinCanvas" style="cursor:crosshair;"></canvas>
              </div>
            </div>

            <div class="wb-card" style="display:flex;flex-direction:column;gap:10px;">
              <strong style="font-size:13px;">검열 도구</strong>
              <div class="wb-field-grid">
                <label class="wb-field-label"><span>방식</span>
                  <select id="wbFinMode" class="wb-select">
                    <option value="mosaic">모자이크</option>
                    <option value="bar">막대 검열</option>
                    <option value="eraser">마스크 지우개</option>
                  </select>
                </label>
                <label class="wb-field-label"><span>붓 크기</span><input id="wbFinBrush" class="wb-input" type="number" min="4" max="300" value="44"></label>
                <label class="wb-field-label"><span>픽셀 크기/두께</span><input id="wbFinCell" class="wb-input" type="number" min="4" max="120" value="18"></label>
                <label class="wb-field-label"><span>막대 색상</span><input id="wbFinBarColor" class="wb-input" type="color" value="#111111"></label>
              </div>
              <div class="wb-area-list" id="wbFinAreaList"></div>

              <hr style="border-color:rgba(255,255,255,0.12);width:100%;">
              <strong style="font-size:13px;">서명 · 워터마크</strong>
              <label class="wb-pill-check"><input type="checkbox" id="wbFinSigOn"> 서명 표시 (그림 위 드래그 이동)</label>
              <input id="wbFinSigText" class="wb-input" type="text" placeholder="제작 · 이름 또는 서명 문구" value="Gemma Studio">
              <div class="wb-field-grid">
                <label class="wb-field-label"><span>크기</span><input id="wbFinSigSize" class="wb-input" type="number" min="10" max="180" value="32"></label>
                <label class="wb-field-label"><span>불투명도(%)</span><input id="wbFinSigOpacity" class="wb-input" type="number" min="10" max="100" value="75"></label>
                <label class="wb-field-label"><span>글자 색상</span><input id="wbFinSigColor" class="wb-input" type="color" value="#ffffff"></label>
                <label class="wb-field-label"><span>테두리 색상</span><input id="wbFinSigStroke" class="wb-input" type="color" value="#000000"></label>
              </div>

              <hr style="border-color:rgba(255,255,255,0.12);width:100%;">
              <strong style="font-size:13px;">메타데이터 처리</strong>
              <label class="wb-pill-check"><input type="radio" name="wbFinMeta" value="strip" checked> 메타데이터 제거 (추천 · 프롬프트/EXIF 삭제)</label>
              <label class="wb-pill-check"><input type="radio" name="wbFinMeta" value="keep"> 메타데이터 유지</label>
            </div>
          </div>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn" data-wb-close>닫기</button>
          <button type="button" class="wb-btn primary" id="wbFinSaveBtn">새 PNG 저장</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const canvas = dlg.querySelector('#wbFinCanvas');
    const ctx = canvas.getContext('2d');
    let baseImg = null;
    let bakedCanvas = document.createElement('canvas');
    let bakedCtx = bakedCanvas.getContext('2d');
    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d');
    const undoStack = [];
    const appliedBatches = [];
    let hasPendingMask = false;
    let outputPreview = false;
    let sigPos = { x: 0.85, y: 0.92 };
    let sigDragging = false;

    const drawSignature = (targetCtx, w, h) => {
      if (!dlg.querySelector('#wbFinSigOn').checked) return;
      const text = dlg.querySelector('#wbFinSigText').value.trim();
      if (!text) return;
      const fontSize = Math.max(10, Number(dlg.querySelector('#wbFinSigSize').value) || 32);
      const opacity = Math.max(0.1, Math.min(1, (Number(dlg.querySelector('#wbFinSigOpacity').value) || 75) / 100));
      targetCtx.save();
      targetCtx.globalAlpha = opacity;
      targetCtx.font = `700 ${fontSize}px "Malgun Gothic", sans-serif`;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      const px = sigPos.x * w;
      const py = sigPos.y * h;
      targetCtx.lineWidth = Math.max(2, Math.round(fontSize / 10));
      targetCtx.strokeStyle = dlg.querySelector('#wbFinSigStroke').value || '#000000';
      targetCtx.strokeText(text, px, py);
      targetCtx.fillStyle = dlg.querySelector('#wbFinSigColor').value || '#ffffff';
      targetCtx.fillText(text, px, py);
      targetCtx.restore();
    };

    const renderAreaList = () => {
      const box = dlg.querySelector('#wbFinAreaList');
      box.textContent = '';
      if (hasPendingMask) box.append(el('div', 'wb-area-chip', '칠한 영역 · 적용 대기'));
      appliedBatches.forEach((b, idx) => {
        box.append(el('div', 'wb-area-chip', `${idx + 1}. ${b} · 적용됨`));
      });
    };

    const render = () => {
      if (!baseImg) return;
      const w = bakedCanvas.width;
      const h = bakedCanvas.height;
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bakedCanvas, 0, 0);
      if (!outputPreview && hasPendingMask) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.drawImage(maskCanvas, 0, 0);
        ctx.restore();
      }
      drawSignature(ctx, w, h);
      renderAreaList();
    };

    const applyMaskToBaked = () => {
      if (!hasPendingMask) return;
      const w = bakedCanvas.width;
      const h = bakedCanvas.height;
      undoStack.push(bakedCtx.getImageData(0, 0, w, h));
      const mode = dlg.querySelector('#wbFinMode').value;
      const cell = Math.max(4, Number(dlg.querySelector('#wbFinCell').value) || 18);
      const maskData = maskCtx.getImageData(0, 0, w, h).data;

      if (mode === 'bar') {
        const barCanvas = document.createElement('canvas');
        barCanvas.width = w;
        barCanvas.height = h;
        const bctx = barCanvas.getContext('2d');
        bctx.fillStyle = dlg.querySelector('#wbFinBarColor').value || '#111111';
        for (let y = 0; y < h; y += cell * 2) {
          bctx.fillRect(0, y, w, cell);
        }
        const barImg = bctx.getImageData(0, 0, w, h);
        const cur = bakedCtx.getImageData(0, 0, w, h);
        for (let i = 0; i < maskData.length; i += 4) {
          if (maskData[i + 3] > 20) {
            cur.data[i] = barImg.data[i];
            cur.data[i + 1] = barImg.data[i + 1];
            cur.data[i + 2] = barImg.data[i + 2];
          }
        }
        bakedCtx.putImageData(cur, 0, 0);
        appliedBatches.push('막대 검열');
      } else {
        // Mosaic pixelation
        const sw = Math.max(1, Math.floor(w / cell));
        const sh = Math.max(1, Math.floor(h / cell));
        const tiny = document.createElement('canvas');
        tiny.width = sw;
        tiny.height = sh;
        tiny.getContext('2d').drawImage(bakedCanvas, 0, 0, sw, sh);
        const pix = document.createElement('canvas');
        pix.width = w;
        pix.height = h;
        const pctx = pix.getContext('2d');
        pctx.imageSmoothingEnabled = false;
        pctx.drawImage(tiny, 0, 0, w, h);
        const pixData = pctx.getImageData(0, 0, w, h).data;
        const cur = bakedCtx.getImageData(0, 0, w, h);
        for (let i = 0; i < maskData.length; i += 4) {
          if (maskData[i + 3] > 20) {
            cur.data[i] = pixData[i];
            cur.data[i + 1] = pixData[i + 1];
            cur.data[i + 2] = pixData[i + 2];
          }
        }
        bakedCtx.putImageData(cur, 0, 0);
        appliedBatches.push('모자이크');
      }

      maskCtx.clearRect(0, 0, w, h);
      hasPendingMask = false;
      render();
    };

    const toPt = e => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * canvas.width,
        y: ((e.clientY - r.top) / r.height) * canvas.height
      };
    };

    let painting = false;
    canvas.addEventListener('pointerdown', e => {
      const pt = toPt(e);
      if (dlg.querySelector('#wbFinSigOn').checked) {
        const dx = pt.x - sigPos.x * canvas.width;
        const dy = pt.y - sigPos.y * canvas.height;
        if (Math.hypot(dx, dy) < 60) { sigDragging = true; canvas.setPointerCapture(e.pointerId); return; }
      }
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      const r = (Number(dlg.querySelector('#wbFinBrush').value) || 44) / 2;
      const mode = dlg.querySelector('#wbFinMode').value;
      maskCtx.save();
      maskCtx.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
      maskCtx.fillStyle = '#3b82f6';
      maskCtx.beginPath();
      maskCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      maskCtx.fill();
      maskCtx.restore();
      hasPendingMask = true;
      render();
    });
    canvas.addEventListener('pointermove', e => {
      const pt = toPt(e);
      if (sigDragging) {
        sigPos = { x: Math.max(0.05, Math.min(0.95, pt.x / canvas.width)), y: Math.max(0.05, Math.min(0.95, pt.y / canvas.height)) };
        render();
        return;
      }
      if (!painting) return;
      const r = (Number(dlg.querySelector('#wbFinBrush').value) || 44) / 2;
      const mode = dlg.querySelector('#wbFinMode').value;
      maskCtx.save();
      maskCtx.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
      maskCtx.fillStyle = '#3b82f6';
      maskCtx.beginPath();
      maskCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      maskCtx.fill();
      maskCtx.restore();
      hasPendingMask = true;
      render();
    });
    canvas.addEventListener('pointerup', () => { painting = false; sigDragging = false; });

    dlg.querySelector('#wbFinApplyMask').addEventListener('click', applyMaskToBaked);
    dlg.querySelector('#wbFinClearMask').addEventListener('click', () => {
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      hasPendingMask = false;
      render();
    });
    dlg.querySelector('#wbFinUndo').addEventListener('click', () => {
      const prev = undoStack.pop();
      if (!prev) return;
      bakedCtx.putImageData(prev, 0, 0);
      appliedBatches.pop();
      render();
    });
    dlg.querySelector('#wbFinPreviewToggle').addEventListener('click', e => {
      outputPreview = !outputPreview;
      e.currentTarget.textContent = outputPreview ? '편집으로 돌아가기' : '저장 결과 보기';
      render();
    });
    ['#wbFinSigOn', '#wbFinSigText', '#wbFinSigSize', '#wbFinSigOpacity', '#wbFinSigColor', '#wbFinSigStroke'].forEach(sel => {
      dlg.querySelector(sel).addEventListener('input', render);
      dlg.querySelector(sel).addEventListener('change', render);
    });

    dlg.querySelector('#wbFinSaveBtn').addEventListener('click', async () => {
      if (hasPendingMask) applyMaskToBaked();
      const out = document.createElement('canvas');
      out.width = bakedCanvas.width;
      out.height = bakedCanvas.height;
      const octx = out.getContext('2d');
      octx.drawImage(bakedCanvas, 0, 0);
      drawSignature(octx, out.width, out.height);
      const keepMetadata = dlg.querySelector('input[name="wbFinMeta"]:checked')?.value === 'keep';
      const res = await wbApi().saveDerived({
        dataUrl: out.toDataURL('image/png'),
        sourcePath: item.path || '',
        suffix: 'finished',
        keepMetadata
      });
      if (res?.ok) {
        toast(`새 PNG로 저장했습니다: ${res.name}`);
        await hooks().loadGallery?.();
        dlg.close();
      }
    });

    loadHtmlImage(item.dataUrl || item.url || fileUrlFromPath(item.path)).then(img => {
      baseImg = img;
      bakedCanvas.width = maskCanvas.width = img.naturalWidth;
      bakedCanvas.height = maskCanvas.height = img.naturalHeight;
      bakedCtx.drawImage(img, 0, 0);
      render();
      dlg.showModal();
    }).catch(e => toast(e.message));
  }

  // =========================================================================
  // INIT
  // =========================================================================

  async function init() {
    await loadViewerPrefs();
    mountInspectorHub();

    // Also attach rich context menu to Meta Inspector preview & Analysis preview
    document.addEventListener('contextmenu', e => {
      const metaPreviewImg = e.target.closest?.('#metaPreview img');
      if (metaPreviewImg && metaPreviewImg.src) {
        openContextMenu(e, { url: metaPreviewImg.src, path: '', name: metaPreviewImg.alt || '미리보기' });
        return;
      }
      const analysisImg = e.target.closest?.('#wbAnalysisPreviewImg');
      if (analysisImg && state.analysisImage) {
        openContextMenu(e, state.analysisImage);
      }
    });
  }

  root.GemmaImageWorkbench = {
    init,
    handleImageLeftClick,
    openContextMenu,
    openIndependentViewer,
    openViewerSettingsDialog,
    openUpscaleDialog,
    openBgRemovalDialog,
    openFinishDialog,
    sendItemToAnalysis,
    sendItemToCompare,
    switchMetaSubMode
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
