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

  function openImg2ImgRoutePicker(anchorEl, itemOrPath) {
    const item = typeof itemOrPath === 'string'
      ? { path: itemOrPath, url: fileUrlFromPath(itemOrPath), name: itemOrPath.split(/[\\/]/).pop() || 'image' }
      : itemOrPath;
    const filePath = item?.path || '';
    if (!item?.path && !item?.url && !item?.dataUrl) {
      toast('img2img로 보낼 이미지를 먼저 선택해 주세요.');
      return;
    }
    const existing = $('wbImg2ImgPopover');
    if (existing) existing.remove();
    const pop = el('div', 'wb-popover-menu');
    pop.id = 'wbImg2ImgPopover';

    const studioBtn = el('button', 'wb-ctx-item', '🎨 img2img 스튜디오 열기 (추천)');
    studioBtn.type = 'button';
    studioBtn.addEventListener('click', () => {
      pop.remove();
      hooks().closeLightbox?.();
      openImg2ImgStudio(item);
    });
    pop.append(studioBtn);

    if (filePath) {
      const sep = el('div', 'wb-ctx-sep');
      pop.append(sep);
      const routes = [
        ['anima', '◇ Anima 기존 탭으로 보내기'],
        ['real-edit', '◉ Real 편집 탭으로 보내기'],
        ['real-ref', '◉ Real 레퍼런스 탭으로 보내기'],
        ['moss', '❋ MOSS 편집 탭으로 보내기'],
        ['qwen', '✦ Qwen 편집 탭으로 보내기'],
        ['ming', '◈ Ming 레이어 탭으로 보내기']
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
      addBtn('🎨 img2img로 열기', () => openImg2ImgStudio(item), { disabled: !item.path && !item.url });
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

    const tabsNav = document.querySelector('#creatorStudio .creator-tabs');
    if (tabsNav && !$('wbOpenImg2ImgTabBtn')) {
      const i2iBtn = document.createElement('button');
      i2iBtn.className = 'creator-tab';
      i2iBtn.type = 'button';
      i2iBtn.id = 'wbOpenImg2ImgTabBtn';
      i2iBtn.dataset.hoverHelpTitle = 'img2img 스튜디오';
      i2iBtn.dataset.hoverHelp = '이미지를 불러와 다듬기·분위기 전환·부분 수정(인페인트)·재창작을 수행합니다.';
      i2iBtn.innerHTML = '<span>🎨</span><strong>img2img</strong><small>다시 그리기</small>';
      i2iBtn.addEventListener('click', () => {
        const curItem = state.viewerCurrentItem || state.analysisImage || state.compareA || null;
        openImg2ImgStudio(curItem);
      });
      tabsNav.append(i2iBtn);
    }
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
              <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:4px;">
                <button type="button" class="wb-btn" id="wbAnalysisPickBtn" style="padding:4px 7px;font-size:11px;white-space:nowrap;">파일 선택</button>
                <button type="button" class="wb-btn" id="wbAnalysisCropToggleBtn" disabled style="padding:4px 7px;font-size:11px;white-space:nowrap;">자르기</button>
                <button type="button" class="wb-btn" id="wbAnalysisCropResetBtn" hidden style="padding:4px 7px;font-size:11px;white-space:nowrap;">되돌리기</button>
                <button type="button" class="wb-btn" id="wbAnalysisClearBtn" style="padding:4px 7px;font-size:11px;white-space:nowrap;">닫기</button>
              </div>
              <small id="wbAnalysisImageInfo" style="font-size:11px;opacity:0.75;"></small>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;min-width:0;">
              <div class="wb-analysis-runbar">
                <select id="wbAnalysisModeSelect" class="wb-select" aria-label="분석 방식">
                  <option value="hybrid">하이브리드 (WD+비전)</option>
                  <option value="vision">정밀 비전 (LLM)</option>
                  <option value="tagger">빠른 WD 태그</option>
                </select>
                <label class="wb-pill-check"><input type="checkbox" id="wbAnalysisAdultCheck"> NSFW</label>
                <label class="wb-pill-check" data-hover-help="그림체·화풍 태그를 제외하고 인물·의상·배경만 추출합니다."><input type="checkbox" id="wbAnalysisExcludeStyleCheck"> 화풍 제외</label>
                <button type="button" class="wb-btn primary" id="wbAnalysisStartBtn" style="white-space:nowrap;">분석 시작</button>
                <button type="button" class="wb-btn danger" id="wbAnalysisStopBtn" hidden style="white-space:nowrap;">멈춤</button>
                <button type="button" class="gs-help-btn" data-help-title="이미지 분석 안내" data-help="• 하이브리드: 오프라인 WD 태그와 비전 LLM 요약을 합쳐 가장 정확한 프롬프트를 추출합니다.\n• 가져올 내용 6개 부위를 체크·해제하면 3가지 포맷이 즉시 재조합됩니다." aria-label="분석 도움말" aria-expanded="false">?</button>
              </div>

              <div id="wbAnalysisStatusBar" style="font-size:11.5px;opacity:0.84;">이미지를 넣고 [분석 시작]을 누르세요.</div>
              <div id="wbAnalysisEmbeddedBanner" class="wb-banner" hidden>
                <span id="wbAnalysisEmbeddedText"></span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" id="wbAnalysisCopyEmbeddedBtn">임베디드 프롬프트 복사</button>
                  <button type="button" class="wb-btn" id="wbAnalysisSendEmbeddedBtn">Anima에 넣기</button>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;gap:5px;">
                <div class="wb-i2i-label-title" style="font-size:11.5px;"><span>가져올 내용</span><button type="button" class="gs-help-btn" data-help-title="부위별 필터" data-help="체크하거나 해제하면 재분석 없이 아래 3가지 프롬프트 포맷을 즉시 재조합합니다." aria-label="가져올 내용 도움말" aria-expanded="false">?</button></div>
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
                <span class="wb-format-title">태그형 <button type="button" class="gs-help-btn" data-help-title="태그형 프롬프트" data-help="Anima / Illustrious 등 Danbooru 태그 기반 2D 모델에 바로 적용할 수 있는 쉼표 구분 태그 목록입니다." aria-label="태그형 설명" aria-expanded="false">?</button></span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" data-wb-copy-fmt="tag">복사</button>
                  <button type="button" class="wb-btn primary" data-wb-send-fmt="tag" data-wb-target="anima">Anima</button>
                </div>
              </div>
              <textarea id="wbAnalysisOutTag" class="wb-textarea" readonly placeholder="태그형 프롬프트가 여기에 표시됩니다."></textarea>
            </div>

            <div class="wb-card wb-format-card">
              <div class="wb-format-head">
                <span class="wb-format-title">자연어형 <button type="button" class="gs-help-btn" data-help-title="자연어형 프롬프트" data-help="Real(Krea 2) · Qwen · MOSS 등 자연어 문장 프롬프트 모델에 최적화된 영어 문장 묘사입니다." aria-label="자연어형 설명" aria-expanded="false">?</button></span>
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
                <span class="wb-format-title">혼합형 <button type="button" class="gs-help-btn" data-help-title="혼합형 프롬프트" data-help="핵심 태그와 세부 문장 묘사를 결합한 포맷으로 Ming Design 및 범용 참고용으로 적합합니다." aria-label="혼합형 설명" aria-expanded="false">?</button></span>
                <div class="wb-toolbar-row">
                  <button type="button" class="wb-btn" data-wb-copy-fmt="hybrid">복사</button>
                  <button type="button" class="wb-btn" data-wb-send-fmt="hybrid" data-wb-target="ming">Ming</button>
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

    // Character search & rewrite (#429 sliding highlight + <mark> + ↵)
    const charInput = wrap.querySelector('#wbAnalysisCharInput');
    const charSuggest = wrap.querySelector('#wbAnalysisCharSuggest');
    let charSearchTimer = null;
    let charItems = [];
    let charActiveIdx = -1;

    const appendCharHl = (parent, text, query) => {
      const s = String(text || '');
      const clean = String(query || '').trim().toLowerCase();
      if (!clean) { parent.append(document.createTextNode(s)); return; }
      const i = s.toLowerCase().indexOf(clean);
      if (i < 0) { parent.append(document.createTextNode(s)); return; }
      if (i > 0) parent.append(document.createTextNode(s.slice(0, i)));
      const mk = document.createElement('mark');
      mk.textContent = s.slice(i, i + clean.length);
      parent.append(mk);
      if (i + clean.length < s.length) parent.append(document.createTextNode(s.slice(i + clean.length)));
    };

    const paintCharSuggest = (jump = false) => {
      const pill = charSuggest.querySelector('.wb-suggest-pill');
      const btns = Array.from(charSuggest.querySelectorAll('button'));
      let target = null;
      btns.forEach((b, i) => {
        const on = i === charActiveIdx;
        b.classList.toggle('is-active', on);
        if (on) target = b;
      });
      if (!pill) return;
      if (jump) { pill.style.transition = 'none'; void pill.offsetWidth; }
      if (target) {
        pill.style.setProperty('--py', `${target.offsetTop}px`);
        pill.style.setProperty('--ph', `${Math.max(26, target.offsetHeight)}px`);
        pill.style.setProperty('--po', '1');
      } else {
        pill.style.setProperty('--po', '0');
      }
      if (jump) { void pill.offsetWidth; pill.style.transition = ''; }
    };

    const pickCharItem = (it) => {
      if (!it) return;
      if (it.isNaturalFallback) {
        charSuggest.hidden = true;
        runCharacterRewrite();
        return;
      }
      const tag = it.tag || it.name || '';
      const workMatch = String(tag).match(/\(([^)]+)\)$/);
      const work = it.work || it.series || (workMatch ? workMatch[1].replace(/_/g, ' ') : '');
      const displayName = String(it.display || tag).replace(/_/g, ' ').trim();
      const label = it.ko ? `${it.ko.split('·')[0].trim()} · ${displayName}` : (it.label || displayName);
      state.analysisSelectedCharacter = { name: it.ko || displayName, tag, work, ko: it.ko || '' };
      charInput.value = work && !label.includes(work) ? `${label} (${work})` : label;
      charSuggest.hidden = true;
    };

    charSuggest.addEventListener('mousedown', e => e.preventDefault());
    charSuggest.addEventListener('pointermove', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      if (Number.isInteger(idx) && idx !== charActiveIdx) {
        charActiveIdx = idx;
        paintCharSuggest(false);
      }
    });

    charInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (charSuggest.hidden || charActiveIdx < 0 || !charItems.length)) {
        if (charInput.value.trim() && state.analysisRecord?.fields) {
          e.preventDefault();
          runCharacterRewrite();
        }
        return;
      }
      if (charSuggest.hidden || !charItems.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        charActiveIdx = (charActiveIdx + 1) % charItems.length;
        paintCharSuggest(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        charActiveIdx = (charActiveIdx - 1 + charItems.length) % charItems.length;
        paintCharSuggest(false);
      } else if (e.key === 'Enter' && charActiveIdx >= 0) {
        e.preventDefault();
        pickCharItem(charItems[charActiveIdx]);
      } else if (e.key === 'Escape') {
        charSuggest.hidden = true;
      }
    });

    const queryCharSuggest = async (q) => {
      if (!root.gemma?.booruDb?.search) return;
      try {
        let res = await root.gemma.booruDb.search(q, { category: 4, limit: 12 });
        let items = Array.isArray(res?.items) ? res.items : [];
        let fallbackGeneral = false;
        if (!items.length) {
          res = await root.gemma.booruDb.search(q, { limit: 8 });
          items = Array.isArray(res?.items) ? res.items : [];
          fallbackGeneral = items.length > 0;
        }
        if (charInput.value.trim() !== q) return;
        charSuggest.textContent = '';
        if (!items.length) {
          charItems = [{ isNaturalFallback: true, name: q, tag: '' }];
          charActiveIdx = 0;
          const pill = el('i', 'wb-suggest-pill');
          pill.setAttribute('aria-hidden', 'true');
          const rowBtn = el('button', 'is-active');
          rowBtn.type = 'button';
          rowBtn.dataset.idx = '0';
          const titleEl = el('span', '', `✨ "${q}" 자연어 → Danbooru 태그 자동 치환`);
          const subEl = el('small', '', '[이 캐릭터로 바꾸기]');
          const enterEl = el('span', 'wb-suggest-enter', '↵');
          enterEl.setAttribute('aria-hidden', 'true');
          rowBtn.append(titleEl, subEl, enterEl);
          rowBtn.addEventListener('click', () => pickCharItem(charItems[0]));
          charSuggest.append(pill, rowBtn);
          charSuggest.hidden = false;
          paintCharSuggest(true);
          return;
        }
        charItems = items;
        charActiveIdx = 0;
        const pill = el('i', 'wb-suggest-pill');
        pill.setAttribute('aria-hidden', 'true');
        charSuggest.append(pill);
        items.forEach((it, idx) => {
          const tag = it.tag || it.name || '';
          const disp = it.display || tag.replace(/_/g, ' ');
          const workMatch = String(tag).match(/\(([^)]+)\)$/);
          const work = it.work || it.series || (workMatch ? workMatch[1].replace(/_/g, ' ') : '');
          const koMain = it.ko ? String(it.ko).split('·')[0].trim() : '';
          const primaryText = koMain ? `${koMain} · ${disp}` : disp;
          const metaText = work || (fallbackGeneral ? (it.categoryLabel || '태그') : tag);
          const rowBtn = el('button', idx === 0 ? 'is-active' : '');
          rowBtn.type = 'button';
          rowBtn.dataset.idx = String(idx);
          const titleEl = el('span', '');
          appendCharHl(titleEl, primaryText, q);
          const subEl = el('small', '', metaText);
          const enterEl = el('span', 'wb-suggest-enter', '↵');
          enterEl.setAttribute('aria-hidden', 'true');
          rowBtn.append(titleEl, subEl, enterEl);
          rowBtn.addEventListener('click', () => pickCharItem(it));
          charSuggest.append(rowBtn);
        });
        charSuggest.hidden = false;
        paintCharSuggest(true);
      } catch {
        charSuggest.hidden = true;
      }
    };

    charInput.addEventListener('input', () => {
      clearTimeout(charSearchTimer);
      const q = charInput.value.trim();
      if (!q) {
        state.analysisSelectedCharacter = null;
        charItems = [];
        charActiveIdx = -1;
        charSuggest.hidden = true;
        wrap.querySelector('#wbAnalysisCharClearBtn').hidden = true;
        return;
      }
      wrap.querySelector('#wbAnalysisCharClearBtn').hidden = false;
      state.analysisSelectedCharacter = { name: q, tag: '', work: '' };
      charSearchTimer = setTimeout(() => queryCharSuggest(q), 120);
    });
    charInput.addEventListener('focus', () => {
      const q = charInput.value.trim();
      if (q && charSuggest.hidden) queryCharSuggest(q);
    });
    charInput.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement !== charInput) charSuggest.hidden = true;
      }, 140);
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
      ? { ...state.analysisSelectedCharacter }
      : { name: rawName, tag: '', work: '' };
    if (!charChoice.name) { toast('바꿀 캐릭터 이름을 입력해 주세요.'); return; }
    $('wbAnalysisCharSuggest').hidden = true;
    $('wbAnalysisCharApplyBtn').disabled = true;
    $('wbAnalysisStopBtn').hidden = false;
    const startedAt = Date.now();
    $('wbAnalysisStatusBar').textContent = `'${charChoice.name}'(으)로 바꾸는 중 (그림은 다시 보내지 않습니다)…`;
    clearInterval(state.analysisTimerId);
    state.analysisTimerId = setInterval(() => {
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const cur = $('wbAnalysisStatusBar').textContent.replace(/\s*\(\d+초\)$/, '');
      $('wbAnalysisStatusBar').textContent = `${cur} (${sec}초)`;
    }, 1000);

    try {
      const res = await wbApi().rewriteCharacter({
        recordId: state.analysisRecord.id,
        fields: state.analysisRecord.fields,
        character: charChoice,
        selectedParts: state.analysisSelectedParts,
        excludeStyle: state.analysisExcludeStyle
      });
      if (res?.ok) {
        const appliedChar = res.character || charChoice;
        state.analysisRecord.fields = res.fields;
        state.analysisRecord.character = appliedChar;
        state.analysisSelectedCharacter = appliedChar;
        recomposeAnalysisView();
        await refreshAnalysisHistory();
        const tagNote = appliedChar.tag ? ` · 태그: ${appliedChar.tag}` : '';
        const fbNote = res.fallbackNote ? ` · ${res.fallbackNote}` : '';
        $('wbAnalysisStatusBar').textContent = `'${appliedChar.name}'(으)로 바꿨습니다${tagNote}${fbNote}`;
        toast('캐릭터 치환을 완료했습니다.');
      }
    } catch (err) {
      $('wbAnalysisStatusBar').textContent = `캐릭터 치환 실패: ${err.message || err}`;
      toast(err.message || '캐릭터 치환 실패');
    } finally {
      clearInterval(state.analysisTimerId);
      $('wbAnalysisStopBtn').hidden = true;
      $('wbAnalysisCharApplyBtn').disabled = !state.analysisRecord?.fields;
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
      <div class="wb-card" style="display:flex;flex-direction:column;gap:7px;">
        <div class="wb-cmp-pick-row">
          <button type="button" class="wb-btn" id="wbCmpPickA">A 파일</button>
          <select id="wbCmpGalleryA" class="wb-select"><option value="">갤러리 A…</option></select>
          <button type="button" class="wb-btn" id="wbCmpSwapBtn" data-hover-help-title="슬롯 교체" data-hover-help="A 이미지와 B 이미지를 서로 맞바꿉니다.">A↔B</button>
          <button type="button" class="wb-btn" id="wbCmpPickB">B 파일</button>
          <select id="wbCmpGalleryB" class="wb-select"><option value="">갤러리 B…</option></select>
        </div>
        <div class="wb-cmp-modebar">
          <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:5px;">
            <button type="button" class="wb-btn is-active" data-wb-cmp-mode="slider" style="padding:4px 9px;font-size:11.5px;">슬라이더</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="side" style="padding:4px 9px;font-size:11.5px;">나란히</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="blink" style="padding:4px 9px;font-size:11.5px;">깜빡임</button>
            <button type="button" class="wb-btn" data-wb-cmp-mode="diff" style="padding:4px 9px;font-size:11.5px;">차이(Diff)</button>
            <label class="wb-pill-check"><input type="checkbox" id="wbCmpHoverToggle" checked> 마우스 추적</label>
            <button type="button" class="wb-btn" id="wbCmpBlinkHoldBtn" hidden style="padding:4px 8px;font-size:11.5px;">누르고 B (Space)</button>
          </div>
          <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:4px;">
            <button type="button" class="wb-btn" data-wb-cmp-zoom="1" style="padding:4px 8px;font-size:11.5px;">맞춤</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="1.5" style="padding:4px 8px;font-size:11.5px;">150%</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="2" style="padding:4px 8px;font-size:11.5px;">200%</button>
            <button type="button" class="wb-btn" data-wb-cmp-zoom="4" style="padding:4px 8px;font-size:11.5px;">400%</button>
            <button type="button" class="gs-help-btn" data-help-title="A/B 비교 사용법" data-help="• 이미지 파일 두 장을 드래그해 놓거나 위 드롭다운에서 고를 수 있습니다.\n• 휠 확대 · 드래그 이동 · Space 키로 B 전환(깜빡임 모드)." aria-label="A/B 비교 도움말" aria-expanded="false">?</button>
          </div>
        </div>
      </div>

      <div class="wb-compare-stage" id="wbCompareStage"></div>
      <div class="wb-card" id="wbCompareMetaSummary" style="font-size:11.5px;">A와 B 이미지를 넣으면 해상도, 파일 크기, 메타데이터 차이를 비교합니다.</div>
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

    // Lucian #412 expandable viewer tool card
    const menuCard = el('div', 'u412-viewer');
    menuCard.id = 'wbViewerMenuCard';
    menuCard.innerHTML = `
      <header class="u412-cd">
        <div class="u412-br">
          <span class="u412-viewer-title">도구</span>
          <button class="u412-bg" type="button" id="wbViewerMenuToggle" aria-expanded="false" aria-controls="wbViewerMenuNav" aria-label="도구 메뉴 열기"><i></i><i></i></button>
        </div>
        <nav class="u412-sh" id="wbViewerMenuNav" aria-label="뷰어 빠른 도구"><div>
          <ul class="u412-ln">
            <li style="--i:0"><button type="button" data-wb-vmenu="img2img">🎨 img2img로 열기<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
            <li style="--i:1"><button type="button" data-wb-vmenu="upscale">🔍 업스케일<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
            <li style="--i:2"><button type="button" data-wb-vmenu="bg">✂️ 배경 지우기<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
            <li style="--i:3"><button type="button" data-wb-vmenu="crop">📐 자르기<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
            <li style="--i:4"><button type="button" data-wb-vmenu="finish">🛡 검열 · 서명<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
            <li style="--i:5"><button type="button" data-wb-vmenu="compare">🔀 A/B 비교 보내기<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3 4 4-4 4"/></svg></button></li>
          </ul>
          <button type="button" class="u412-go" data-wb-vmenu="analyze" style="--i:6">✨ 이미지 분석 탭에서 열기</button>
        </div></nav>
      </header>
    `;

    lb.append(hud, menuCard, cropBar, bar, cropCanvas);

    const menuNav = menuCard.querySelector('#wbViewerMenuNav');
    const menuToggle = menuCard.querySelector('#wbViewerMenuToggle');
    if (menuNav) menuNav.inert = true;
    const setMenuOpen = (open, focusBack = false) => {
      menuCard.classList.toggle('is-open', open);
      menuToggle?.setAttribute('aria-expanded', String(open));
      menuToggle?.setAttribute('aria-label', open ? '도구 메뉴 닫기' : '도구 메뉴 열기');
      if (menuNav) menuNav.inert = !open;
      if (focusBack) menuToggle?.focus({ preventScroll: true });
    };
    menuToggle?.addEventListener('click', () => setMenuOpen(!menuCard.classList.contains('is-open')));
    menuCard.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menuCard.classList.contains('is-open')) {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false, true);
      }
    });
    menuCard.querySelectorAll('[data-wb-vmenu]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.wbVmenu;
        setMenuOpen(false);
        if (act === 'img2img') openImg2ImgStudio(state.viewerCurrentItem);
        else if (act === 'upscale') openUpscaleDialog(state.viewerCurrentItem);
        else if (act === 'bg') openBgRemovalDialog(state.viewerCurrentItem);
        else if (act === 'crop') toggleViewerCrop();
        else if (act === 'finish') openFinishDialog(state.viewerCurrentItem);
        else if (act === 'compare') {
          sendItemToCompare('A', state.viewerCurrentItem);
          toast('A/B 비교의 A 이미지로 보냈습니다.');
        } else if (act === 'analyze') sendItemToAnalysis(state.viewerCurrentItem);
      });
    });

    // Stop clicks and pointer gestures on HUD / action bars from closing or panning lightbox
    [hud, menuCard, bar, cropBar].forEach(node => {
      node.addEventListener('pointerdown', e => e.stopPropagation());
      node.addEventListener('mousedown', e => e.stopPropagation());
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
      openImg2ImgRoutePicker(e.currentTarget, state.viewerCurrentItem || state.viewerCurrentItem?.path);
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
    const menuCard = $('wbViewerMenuCard');
    if (menuCard) menuCard.hidden = !imgVisible;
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
    const curPath = state.viewerCurrentItem.path || '';
    const curUrl = String(state.viewerCurrentItem.url || '').split('?')[0];
    const idx = items.findIndex(it =>
      (curPath && it.path === curPath) ||
      (curUrl && String(it.url || '').split('?')[0] === curUrl)
    );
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
    view.scale = Math.max(0.2, Math.min(8, targetRatio / Math.max(0.05, baseScale)));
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
          <div class="wb-upscale-bar">
            <label class="wb-field-label"><span>모델</span>
              <select id="wbUpModelSelect" class="wb-select"></select>
            </label>
            <label class="wb-field-label"><span>배율</span>
              <select id="wbUpScaleSelect" class="wb-select">
                <option value="2">2배</option>
                <option value="4">4배</option>
                <option value="custom">직접 입력</option>
              </select>
            </label>
            <label class="wb-field-label" id="wbUpWWrap" hidden><span>너비</span><input id="wbUpW" class="wb-input" type="number" min="64" max="8192" value="2048" style="width:82px;"></label>
            <label class="wb-field-label" id="wbUpHWrap" hidden><span>높이</span><input id="wbUpH" class="wb-input" type="number" min="64" max="8192" value="2048" style="width:82px;"></label>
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

  async function applyClientTidyToRgba(sourceUrl, rawAlphaUrl, tidy) {
    const [srcImg, rawImg] = await Promise.all([loadHtmlImage(sourceUrl), loadHtmlImage(rawAlphaUrl)]);
    const w = srcImg.naturalWidth;
    const h = srcImg.naturalHeight;

    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = w;
    alphaCanvas.height = h;
    const alphaCtx = alphaCanvas.getContext('2d');
    alphaCtx.drawImage(rawImg, 0, 0, w, h);
    const alphaData = alphaCtx.getImageData(0, 0, w, h);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    outCtx.drawImage(srcImg, 0, 0, w, h);
    const outData = outCtx.getImageData(0, 0, w, h);

    const low = Math.round(0.15 * 255);
    const high = Math.round(0.85 * 255);
    const span = Math.max(1, high - low);

    for (let i = 0; i < outData.data.length; i += 4) {
      let a = alphaData.data[i];
      if (tidy) {
        if (a <= low) a = 0;
        else if (a >= high) a = 255;
        else a = Math.max(0, Math.min(255, Math.round(((a - low) / span) * 255)));
      }
      alphaData.data[i] = a;
      alphaData.data[i + 1] = a;
      alphaData.data[i + 2] = a;
      alphaData.data[i + 3] = 255;
      outData.data[i + 3] = a;
    }

    alphaCtx.putImageData(alphaData, 0, 0);
    outCtx.putImageData(outData, 0, 0);
    return {
      resultDataUrl: outCanvas.toDataURL('image/png'),
      alphaDataUrl: alphaCanvas.toDataURL('image/png')
    };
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
          <div class="wb-toolbar-row" style="gap:6px;">
            <h3>배경 지우기</h3>
            <button type="button" class="gs-help-btn" data-help-title="배경 지우기 안내" data-help="• 그림에서 인물·피사체만 남기고 배경을 투명 PNG로 저장합니다(원본 보존).\n• 체크무늬는 투명 영역이며 저장 파일에는 포함되지 않습니다.\n• 머리카락·흰 옷 경계가 아쉽다면 그림 종류를 바꾸거나 [마스크 수정]으로 보정하세요." aria-label="배경 지우기 도움말" aria-expanded="false">?</button>
          </div>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-bg-toolbar">
            <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:8px;">
              <label style="font-size:12px;display:flex;align-items:center;gap:6px;white-space:nowrap;">그림 종류
                <select id="wbBgModelKind" class="wb-select" style="padding:4px 8px;font-size:12px;">
                  <option value="anime">애니·일러스트</option>
                </select>
              </label>
              <label class="wb-pill-check" data-hover-help-title="희미한 배경 정리" data-hover-help="경계 주변의 반투명 잔여 픽셀(헤일로)을 깔끔하게 정리합니다. 끄면 모델 원본 알파 마스크를 유지합니다."><input type="checkbox" id="wbBgTidy" checked> 희미한 배경 정리</label>
            </div>
            <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:5px;font-size:11.5px;">
              <span style="opacity:0.82;white-space:nowrap;">결과 바탕</span>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="checker" checked> 체크무늬</label>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="white"> 흰색</label>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="black"> 검은색</label>
            </div>
          </div>
          <div class="wb-bg-split">
            <div class="wb-bg-pane">
              <div class="wb-bg-pane-title">원본</div>
              <div class="wb-bg-stage" id="wbBgOrigStage">
                <img id="wbBgOrigImg" alt="원본 그림">
              </div>
            </div>
            <div class="wb-bg-pane">
              <div class="wb-bg-pane-title">결과 (휠 확대 · 드래그 이동)</div>
              <div class="wb-bg-stage checker" id="wbBgStage">
                <span id="wbBgHint" style="font-size:12px;opacity:0.82;">배경 지우기 준비 중…</span>
                <img id="wbBgPreviewImg" alt="배경 제거 결과" hidden>
              </div>
            </div>
          </div>
          <div id="wbBgStatusText" style="font-size:11.5px;opacity:0.88;">모델 상태를 확인하는 중…</div>
        </div>
        <footer class="wb-dialog-footer" style="justify-content:space-between;">
          <div class="wb-toolbar-row" style="flex-wrap:nowrap;gap:6px;">
            <button type="button" class="wb-btn primary" id="wbBgRunBtn">배경 지우기</button>
            <button type="button" class="wb-btn" id="wbBgCancelBtn" disabled>취소</button>
            <button type="button" class="wb-btn" id="wbBgTouchBtn" disabled>마스크 수정</button>
            <button type="button" class="wb-btn primary" id="wbBgSaveBtn" disabled>투명 PNG 저장</button>
          </div>
          <button type="button" class="wb-btn" data-wb-close>닫기</button>
        </footer>
      </div>
    `;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => {
      wbApi()?.cancelJob?.().catch?.(() => {});
      dlg.close();
    }));

    const modelSelect = dlg.querySelector('#wbBgModelKind');
    const tidyCheck = dlg.querySelector('#wbBgTidy');
    const origImg = dlg.querySelector('#wbBgOrigImg');
    const previewImg = dlg.querySelector('#wbBgPreviewImg');
    const hintEl = dlg.querySelector('#wbBgHint');
    const statusText = dlg.querySelector('#wbBgStatusText');
    const runBtn = dlg.querySelector('#wbBgRunBtn');
    const cancelBtn = dlg.querySelector('#wbBgCancelBtn');
    const touchBtn = dlg.querySelector('#wbBgTouchBtn');
    const saveBtn = dlg.querySelector('#wbBgSaveBtn');
    const stage = dlg.querySelector('#wbBgStage');

    const sourceUrl = item.dataUrl || item.url || fileUrlFromPath(item.path);
    origImg.src = sourceUrl;

    let lastResultDataUrl = '';
    let lastAlphaDataUrl = '';
    let lastRawAlphaDataUrl = '';
    let lastModelKind = '';
    let zoom = 1;
    let panX = 0;
    let panY = 0;

    const applyStageTransform = () => {
      previewImg.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    };

    stage.addEventListener('wheel', e => {
      if (previewImg.hidden) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      zoom = Math.max(0.5, Math.min(8, zoom * factor));
      applyStageTransform();
    }, { passive: false });

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragPanX = 0;
    let dragPanY = 0;
    stage.addEventListener('pointerdown', e => {
      if (previewImg.hidden) return;
      dragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragPanX = panX;
      dragPanY = panY;
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', e => {
      if (!dragging) return;
      panX = dragPanX + (e.clientX - dragStartX);
      panY = dragPanY + (e.clientY - dragStartY);
      applyStageTransform();
    });
    stage.addEventListener('pointerup', () => { dragging = false; });
    stage.addEventListener('dblclick', () => {
      zoom = 1;
      panX = 0;
      panY = 0;
      applyStageTransform();
    });

    dlg.querySelectorAll('input[name="wbBgStageColor"]').forEach(r => {
      r.addEventListener('change', () => {
        stage.className = `wb-bg-stage ${r.value}`;
      });
    });

    const runRemoval = async () => {
      runBtn.disabled = true;
      cancelBtn.disabled = false;
      saveBtn.disabled = true;
      touchBtn.disabled = true;
      hintEl.hidden = false;
      hintEl.textContent = '배경을 분석하고 지우는 중…';
      statusText.textContent = '인물과 배경을 분리하는 중입니다…';
      try {
        const chosenKind = modelSelect.value || 'anime';
        const dataUrl = item.path && !item.dataUrl ? '' : await itemToDataUrl(item);
        const res = await wbApi().bgRemove({
          imagePath: item.path && !item.dataUrl ? item.path : '',
          dataUrl,
          modelKind: chosenKind,
          tidy: Boolean(tidyCheck.checked)
        });
        lastModelKind = res.modelKind || chosenKind;
        lastResultDataUrl = res.resultDataUrl;
        lastAlphaDataUrl = res.alphaDataUrl;
        lastRawAlphaDataUrl = res.rawAlphaDataUrl || '';
        previewImg.src = lastResultDataUrl;
        previewImg.hidden = false;
        hintEl.hidden = true;
        touchBtn.disabled = false;
        saveBtn.disabled = false;
        statusText.textContent = `다 됐습니다. 가장자리를 확인하고 마음에 들면 투명 PNG로 저장하세요. (${res.width}×${res.height} · ${res.provider})`;
      } catch (err) {
        if (/aborted|중단|취소/i.test(String(err.message || err))) {
          hintEl.textContent = '배경 지우기가 취소되었습니다.';
          statusText.textContent = '취소되었습니다.';
        } else {
          hintEl.textContent = err.message || '배경 지우기 실패';
          statusText.textContent = `오류: ${err.message || err}`;
        }
      } finally {
        runBtn.disabled = false;
        cancelBtn.disabled = true;
      }
    };

    tidyCheck.addEventListener('change', async () => {
      if (!lastRawAlphaDataUrl || lastModelKind !== (modelSelect.value || 'anime')) return;
      try {
        const updated = await applyClientTidyToRgba(sourceUrl, lastRawAlphaDataUrl, Boolean(tidyCheck.checked));
        lastResultDataUrl = updated.resultDataUrl;
        lastAlphaDataUrl = updated.alphaDataUrl;
        previewImg.src = lastResultDataUrl;
        statusText.textContent = tidyCheck.checked
          ? '희미하게 남은 배경 정리를 적용했습니다.'
          : '희미하게 남은 배경 정리를 껐습니다 (원본 마스크 유지).';
      } catch {}
    });

    modelSelect.addEventListener('change', runRemoval);
    runBtn.addEventListener('click', runRemoval);
    cancelBtn.addEventListener('click', async () => {
      await wbApi()?.cancelJob?.();
    });

    touchBtn.addEventListener('click', () => {
      if (!lastAlphaDataUrl) return;
      openAlphaTouchupDialog(sourceUrl, lastAlphaDataUrl, editedDataUrl => {
        lastResultDataUrl = editedDataUrl;
        previewImg.src = editedDataUrl;
        statusText.textContent = '마스크 수정을 반영했습니다. 투명 PNG로 저장하세요.';
      });
    });

    saveBtn.addEventListener('click', async () => {
      if (!lastResultDataUrl) return;
      try {
        const saved = await wbApi().saveDerived({
          dataUrl: lastResultDataUrl,
          sourcePath: item.path || '',
          suffix: 'nobg',
          keepMetadata: false
        });
        if (saved?.ok) {
          toast(`투명 PNG를 저장했습니다: ${saved.name}`);
          await hooks().loadGallery?.();
          dlg.close();
        }
      } catch (err) {
        toast(`저장 실패: ${err.message || err}`);
      }
    });

    dlg.showModal();

    try {
      const status = await wbApi().bgStatus();
      if (Array.isArray(status?.models) && status.models.length) {
        modelSelect.textContent = '';
        for (const m of status.models) {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = m.label || m.id;
          modelSelect.append(opt);
        }
      }
      if (!status?.available) {
        statusText.textContent = '배경 지우기 모델(isnetis.onnx) 또는 Python 환경을 찾을 수 없습니다.';
        hintEl.textContent = statusText.textContent;
        runBtn.disabled = true;
        return;
      }
      await runRemoval();
    } catch (err) {
      statusText.textContent = err.message || '모델 확인 실패';
    }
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
          <div class="wb-toolbar-row" style="gap:6px;">
            <h3>배경 지우기 수동 터치업</h3>
            <button type="button" class="gs-help-btn" data-help-title="터치업 단축키" data-help="• [ / ] 키: 붓 크기 조절\n• Ctrl+Z: 되돌리기\n• 복원(인물 살리기) / 지우기(배경 제거) 도구를 선택해 세밀하게 보정하세요." aria-label="터치업 도움말" aria-expanded="false">?</button>
          </div>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-toolbar-row" style="flex-wrap:nowrap;font-size:11.5px;">
            <select id="wbTouchTool" class="wb-select" style="padding:4px 7px;font-size:11.5px;">
              <option value="restore">복원 (인물)</option>
              <option value="erase">지우기 (배경)</option>
            </select>
            <label style="white-space:nowrap;">크기 <input id="wbTouchSize" type="range" min="4" max="200" value="36" style="width:76px;"><span id="wbTouchSizeVal">36</span>px</label>
            <label style="white-space:nowrap;">부드러움 <input id="wbTouchSoft" type="range" min="0" max="100" value="35" style="width:72px;"><span id="wbTouchSoftVal">35</span>%</label>
            <label class="wb-pill-check" style="padding:3px 8px;font-size:11.5px;white-space:nowrap;"><input type="checkbox" id="wbTouchOverlay"> 마스크 강조</label>
            <button type="button" class="wb-btn" id="wbTouchUndo" style="padding:4px 8px;font-size:11.5px;white-space:nowrap;">되돌리기</button>
            <button type="button" class="wb-btn" id="wbTouchReset" style="padding:4px 8px;font-size:11.5px;white-space:nowrap;">초기화</button>
          </div>
          <div class="wb-canvas-stage checker">
            <canvas id="wbTouchCanvas" style="cursor:crosshair;"></canvas>
          </div>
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
  // IMG2IMG STUDIO (TAGCANVAS-INSPIRED COMFYUI WORKFLOW)
  // =========================================================================

  const IMG2IMG_HELP_CHAPTERS = [
    {
      id: 'tour',
      title: '창 둘러보기',
      html: `<h4>img2img 창 둘러보기</h4>
        <p>왼쪽 설정과 오른쪽 그림으로 나뉩니다. 위에서부터 번호 순서대로 고르면 됩니다.</p>
        <ol>
          <li><b>[간단] · [상세]</b>: 간단은 자주 쓰는 설정만 보여 주고, 상세는 WebUI / ComfyUI와 같은 세부 설정까지 보여 줍니다.</li>
          <li><b>① 바꿀 그림 고르기</b>: 갤러리, 파일 선택, 드래그·붙여넣기로 그림을 불러옵니다.</li>
          <li><b>② 어떻게 바꿀지 고르기</b>: 다듬기, 분위기·그림체 바꾸기, 부분 수정, 많이 바꾸기 4가지 중 목적을 고릅니다.</li>
          <li><b>불러온 그림</b>: 마우스 휠 확대 / Space+드래그 이동을 지원하며, 부분 수정 시 여기서 붓·요술봉·인물 선택으로 영역을 칠합니다.</li>
          <li><b>결과 및 아래 버튼</b>: 그리기, 취소, 덜/더 바뀌게 다시, 새 파일 저장, 결과 재수정, 업스케일로 보내기를 쓸 수 있습니다.</li>
        </ol>`
    },
    {
      id: 'refine',
      title: '다듬기',
      html: `<h4>다듬기 (Refine)</h4>
        <p>원본의 구도, 인물 외형, 배경 배치를 최대한 유지하면서 선과 디테일·해상감을 또렷하게 다시 그립니다.</p>
        <p>변화 정도를 <b>0.15~0.40</b> 사이로 두면 원본과 거의 같은 구도를 유지하며 품질만 개선됩니다.</p>`
    },
    {
      id: 'restyle',
      title: '분위기·그림체 바꾸기',
      html: `<h4>분위기·그림체 바꾸기 (Restyle)</h4>
        <p>구도는 유지한 채 수채화, 유화, 90년대 애니, 실사풍, 밤, 노을, 비 등 18가지 프리셋 칩이나 원하는 한글/영문 설명으로 색감·조명·화풍을 바꿉니다.</p>
        <p>한글로 적어도 AI가 선택한 모델 형식(Anima 태그 / MOSS·Qwen 자연어)에 맞춰 영문 프롬프트로 자동 변환하고 모순되는 기존 태그를 정리합니다.</p>`
    },
    {
      id: 'inpaint',
      title: '부분 수정: 바꾸기',
      html: `<h4>부분 수정: 바꾸기</h4>
        <p>고치고 싶은 부분만 붓이나 요술봉·인물 선택·배경 선택으로 칠한 뒤, 칠한 곳에 새로 들어갈 모습만 적습니다.</p>
        <ul>
          <li>칠한 영역 외부는 원래 그림이 그대로 유지되며, 원래 설명에서는 그림체(화풍·작가 태그)만 함께 전달됩니다.</li>
          <li>상세 설정의 <b>칠한 곳만 크게 그리기 (Only masked)</b>를 켜면 칠한 부분만 크게 확대해 그린 뒤 원래 그림과 자연스럽게 합성합니다.</li>
        </ul>`
    },
    {
      id: 'erase',
      title: '부분 수정: 지우기',
      html: `<h4>부분 수정: 지우기</h4>
        <p>원하지 않는 소품, 글자, 사람 등을 붓으로 칠하고 <b>[지우기]</b>를 선택하면 별도 프롬프트 없이 주변 배경처럼 자연스럽게 지운 뒤 그림체에 맞춰 살짝 다듬습니다.</p>`
    },
    {
      id: 'background',
      title: '배경 바꾸기',
      html: `<h4>인물만 두고 배경 바꾸기</h4>
        <p>부분 수정에서 <b>[배경 선택]</b> 버튼을 누르면 AI가 인물을 제외한 배경 영역만 한 번에 칠해 줍니다. 그 상태에서 바꾸고 싶은 배경 설명을 적고 그리면 됩니다.</p>`
    },
    {
      id: 'reimagine',
      title: '많이 바꾸기',
      html: `<h4>많이 바꾸기 (Reimagine)</h4>
        <p>높은 변화 정도(0.75~0.90)로 원본을 느슨한 구도 가이드로 삼아 새로운 그림에 가깝게 다시 구성합니다.</p>`
    },
    {
      id: 'detail',
      title: '[상세] 설정',
      html: `<h4>[상세] 설정 안내</h4>
        <ul>
          <li><b>부분 수정 세부 (Inpaint)</b>: 칠한 곳 채우기 방식(원래 남기기/주변 색/빈 바탕), 그릴 범위(칠한 곳만/전체), 둘레 패딩, 마스크 경계 흐림, 마스크 반전(칠하지 않은 곳 그리기), 부드러운 합성을 조절합니다.</li>
          <li><b>크기 맞추기 (Resize mode)</b>: 늘려 맞추기 / 잘라서 맞추기 / 채워서 맞추기 / 비율 지키기 4종을 선택합니다.</li>
          <li><b>샘플링 (Sampling)</b>: Sampler, Scheduler, Steps, CFG scale, Seed를 직접 지정할 수 있습니다. (CFG 1에서는 네거티브 프롬프트가 무시됩니다.)</li>
          <li><b>다른 모델로 마무리 (Refiner)</b>: 같은 계열의 다른 체크포인트로 후반 스텝을 마무리합니다.</li>
          <li><b>와일드카드 펼치기</b>: <code>{a|b}</code>, <code>__name__</code> 구문을 실행 시 무작위 전개합니다.</li>
        </ul>`
    },
    {
      id: 'trouble',
      title: '잘 안 될 때',
      html: `<h4>자주 겪는 문제 해결</h4>
        <ul>
          <li><b>바꾸고 싶은 부분이 덜 바뀔 때</b>: <b>[더 바뀌게 다시]</b>를 누르거나 변화 정도를 0.5~0.75로 올려 보세요.</li>
          <li><b>인물 얼굴·몸까지 너무 변할 때</b>: <b>[덜 바뀌게 다시]</b>를 누르거나 [부분 수정]으로 고칠 곳만 칠하세요.</li>
          <li><b>메모리가 부족하거나 느릴 때</b>: 결과 크기를 <b>[작은 크기]</b>나 <b>[작은 크기 업스케일]</b>로 선택하세요.</li>
        </ul>`
    }
  ];

  function openImg2ImgHelpDialog(startChapter = 'tour') {
    let hdlg = $('wbImg2ImgHelpDialog');
    if (hdlg) hdlg.remove();
    hdlg = document.createElement('dialog');
    hdlg.id = 'wbImg2ImgHelpDialog';
    hdlg.className = 'wb-dialog';
    hdlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header">
          <h3>img2img 도움말</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div class="wb-help-layout">
            <div class="wb-help-chapters" id="wbHelpChapters"></div>
            <div class="wb-help-body" id="wbHelpBody"></div>
          </div>
        </div>
        <footer class="wb-dialog-footer">
          <button type="button" class="wb-btn primary" data-wb-close>닫기</button>
        </footer>
      </div>
    `;
    document.body.append(hdlg);
    hdlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => hdlg.close()));

    const chapEl = hdlg.querySelector('#wbHelpChapters');
    const bodyEl = hdlg.querySelector('#wbHelpBody');
    const selectChapter = (id) => {
      const ch = IMG2IMG_HELP_CHAPTERS.find(c => c.id === id) || IMG2IMG_HELP_CHAPTERS[0];
      bodyEl.innerHTML = ch.html;
      chapEl.querySelectorAll('button').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.chap === ch.id);
      });
    };
    for (const ch of IMG2IMG_HELP_CHAPTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.chap = ch.id;
      btn.textContent = ch.title;
      btn.addEventListener('click', () => selectChapter(ch.id));
      chapEl.append(btn);
    }
    selectChapter(startChapter);
    hdlg.showModal();
  }

  function floodFillWandMask(imgData, width, height, startX, startY, tolerance = 32, spread = 2) {
    const px = Math.max(0, Math.min(width - 1, Math.floor(startX)));
    const py = Math.max(0, Math.min(height - 1, Math.floor(startY)));
    const d = imgData.data;

    // Median colour around clicked 3x3 patch (reduces single-pixel noise)
    const rs = [], gs = [], bs = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const sx = Math.max(0, Math.min(width - 1, px + dx));
        const sy = Math.max(0, Math.min(height - 1, py + dy));
        const o = (sy * width + sx) * 4;
        rs.push(d[o]);
        gs.push(d[o + 1]);
        bs.push(d[o + 2]);
      }
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const mid = Math.floor(rs.length / 2);
    const refR = rs[mid], refG = gs[mid], refB = bs[mid];
    const tol = Math.max(0, Math.min(255, Number(tolerance) || 32));

    const match = idx => {
      const o = idx * 4;
      return Math.abs(d[o] - refR) <= tol && Math.abs(d[o + 1] - refG) <= tol && Math.abs(d[o + 2] - refB) <= tol;
    };

    const total = width * height;
    const selected = new Uint8Array(total);
    const startIdx = py * width + px;
    if (!match(startIdx)) return selected;

    // 4-connected scanline stack flood fill
    const stack = [px, py];
    while (stack.length) {
      const y = stack.pop();
      const x = stack.pop();
      let lx = x;
      while (lx > 0 && !selected[y * width + lx - 1] && match(y * width + lx - 1)) lx -= 1;
      let rx = x;
      while (rx < width - 1 && !selected[y * width + rx + 1] && match(y * width + rx + 1)) rx += 1;

      let aboveOpen = false;
      let belowOpen = false;
      for (let cx = lx; cx <= rx; cx += 1) {
        selected[y * width + cx] = 1;
        if (y > 0) {
          const up = (y - 1) * width + cx;
          if (!selected[up] && match(up)) {
            if (!aboveOpen) { stack.push(cx, y - 1); aboveOpen = true; }
          } else {
            aboveOpen = false;
          }
        }
        if (y < height - 1) {
          const dn = (y + 1) * width + cx;
          if (!selected[dn] && match(dn)) {
            if (!belowOpen) { stack.push(cx, y + 1); belowOpen = true; }
          } else {
            belowOpen = false;
          }
        }
      }
    }

    // Morphological square grow (spread pixels, matching TagCanvas region_select.grow)
    let cur = selected;
    for (let step = 0; step < Math.max(0, Math.min(4, Number(spread) || 0)); step += 1) {
      const next = new Uint8Array(cur);
      for (let y = 0; y < height; y += 1) {
        const y0 = Math.max(0, y - 1);
        const y1 = Math.min(height - 1, y + 1);
        const row = y * width;
        for (let x = 0; x < width; x += 1) {
          if (!cur[row + x]) continue;
          const x0 = Math.max(0, x - 1);
          const x1 = Math.min(width - 1, x + 1);
          for (let ny = y0; ny <= y1; ny += 1) {
            const nrow = ny * width;
            for (let nx = x0; nx <= x1; nx += 1) next[nrow + nx] = 1;
          }
        }
      }
      cur = next;
    }
    return cur;
  }

  async function openImg2ImgStudio(initialItem = null) {
    const Img2Img = root.GemmaImg2ImgWorkflow;
    if (!Img2Img) {
      toast('img2img 워크플로우 모듈을 찾을 수 없습니다.');
      return;
    }

    let dlg = $('wbImg2ImgDialog');
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.id = 'wbImg2ImgDialog';
    dlg.className = 'wb-dialog i2i';
    dlg.innerHTML = `
      <div class="wb-dialog-shell">
        <header class="wb-dialog-header" style="gap:10px;padding:10px 14px;">
          <div class="wb-toolbar-row" style="gap:10px;">
            <h3>img2img · 다시 그리기</h3>
            <div class="wb-i2i-seg" role="tablist">
              <button type="button" id="wbI2IModeSimple" class="is-active" data-hover-help-title="간단 모드" data-hover-help="자주 쓰는 핵심 설정만 표시하고, 샘플링·크기 맞춤 등 세부 옵션은 모델에 맞춰 자동 설정합니다.">간단</button>
              <button type="button" id="wbI2IModeDetail" data-hover-help-title="상세 모드" data-hover-help="ComfyUI / WebUI의 세부 설정을 묶음별로 확인하고 직접 제어할 수 있습니다.">상세</button>
            </div>
          </div>
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn" id="wbI2IHelpBtn" style="padding:5px 10px;">? 도움말</button>
            <button type="button" class="wb-btn" data-wb-close style="padding:5px 10px;">✕</button>
          </div>
        </header>
        <div class="wb-dialog-body" style="padding:10px 12px;">
          <div class="wb-i2i-grid">
            <div class="wb-i2i-left">
              <div id="wbI2IModeNote" hidden>
                자주 쓰는 설정만 보여 줍니다. 나머지는 프로그램이 정합니다.
              </div>

              <section class="wb-i2i-section">
                <div class="wb-i2i-banner">
                  <span>▼ ① 바꿀 그림</span>
                  <button type="button" class="wb-q-btn" id="wbI2IPicHelp" data-hover-help-title="바꿀 그림 불러오기" data-hover-help="원본 이미지를 선택하거나 오른쪽 화면으로 드래그·붙여넣기(Ctrl+V)하세요. 생성 메타데이터가 있으면 원래 설명도 자동 추출됩니다.">?</button>
                </div>
                <div class="wb-toolbar-row" style="justify-content:space-between;flex-wrap:nowrap;">
                  <span id="wbI2ISourceInfo" style="font-size:11.5px;opacity:0.9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">선택된 그림 없음</span>
                  <button type="button" class="wb-btn primary" id="wbI2IPickSourceBtn" style="padding:4px 10px;font-size:11.5px;white-space:nowrap;">다른 그림</button>
                </div>
              </section>

              <section class="wb-i2i-section">
                <div class="wb-i2i-banner">
                  <span>▼ ② 어떻게 바꿀지</span>
                  <button type="button" class="wb-q-btn" id="wbI2IHowHelp" data-hover-help-title="변경 목적 선택" data-hover-help="• 다듬기: 구도와 모습을 유지하며 선명도·디테일 보완\n• 분위기·화풍: 구도만 남기고 색감·그림체·계절 전환\n• 부분 수정: 붓/요술봉으로 칠한 영역만 수정·제거\n• 많이 바꾸기: 전체적인 구도를 새로 해석해 재창작">?</button>
                </div>
                <div class="wb-i2i-purpose-grid" id="wbI2IPurposeRow">
                  <label class="wb-pill-check" data-hover-help-title="다듬기" data-hover-help="구도와 모습을 최대한 유지하면서 디테일과 화질을 다듬습니다."><input type="radio" name="wbI2IPurpose" value="refine" checked> 다듬기</label>
                  <label class="wb-pill-check" data-hover-help-title="분위기·화풍" data-hover-help="원본 구도를 참고해 색감, 시간대, 그림체를 전환합니다."><input type="radio" name="wbI2IPurpose" value="restyle"> 분위기·화풍</label>
                  <label class="wb-pill-check" data-hover-help-title="부분 수정" data-hover-help="오른쪽 원본 위에서 바꿀 부분만 칠해 수정하거나 지웁니다."><input type="radio" name="wbI2IPurpose" value="inpaint"> 부분 수정</label>
                  <label class="wb-pill-check" data-hover-help-title="많이 바꾸기" data-hover-help="높은 변화 강도로 원본을 과감하게 재해석해 다시 그립니다."><input type="radio" name="wbI2IPurpose" value="reimagine"> 많이 바꾸기</label>
                </div>
                <div id="wbI2IPurposeDesc" hidden>구도와 모습을 최대한 유지하면서 다시 그립니다.</div>

                <div id="wbI2IEraseBox" style="display:none;flex-direction:row;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;background:rgba(255,255,255,0.04);">
                  <div class="wb-i2i-inline-row" style="font-size:11.5px;">
                    <span style="opacity:0.86;white-space:nowrap;">칠한 곳</span>
                    <label class="wb-pill-check"><input type="radio" name="wbI2IEraseMode" value="change" checked> 바꾸기</label>
                    <label class="wb-pill-check"><input type="radio" name="wbI2IEraseMode" value="erase"> 지우기</label>
                  </div>
                  <button type="button" class="gs-help-btn" id="wbI2IEraseTipBtn" data-help-title="부분 수정 모드" data-help="칠한 곳에 들어갈 모습을 적어 주세요. 원래 설명에서는 그림체만 함께 보냅니다." aria-label="부분 수정 안내" aria-expanded="false">?</button>
                  <div id="wbI2IEraseNote" hidden>칠한 곳에 들어갈 모습을 적어 주세요. 원래 설명에서는 그림체만 함께 보냅니다.</div>
                </div>

                <div id="wbI2IStyleChipsBox" style="display:none;flex-direction:column;gap:4px;">
                  <div class="wb-i2i-chips" id="wbI2IStyleChipsGrid"></div>
                </div>

                <div class="wb-field-label" id="wbI2IChangeWrap" style="display:none;gap:4px;">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title">바꿀 내용 <button type="button" class="gs-help-btn" data-help-title="바꿀 내용 입력" data-help="한국어나 영문·Danbooru 태그로 변경 사항을 적으세요. [자동 변환] 켜짐 시 모델 형식에 맞춰 AI가 자동 변환합니다." aria-label="바꿀 내용 도움말" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <label class="wb-pill-check" data-hover-help-title="AI 자동 변환" data-hover-help="켜면 한글 입력 시 [그리기] 전에 AI가 영문 프롬프트로 자동 변환합니다. 끄면 자동 변환 없이 보낼 프롬프트 그대로 그립니다.">
                        <input type="checkbox" id="wbI2IAutoTranslateChk" checked> 자동 변환
                      </label>
                      <button type="button" class="wb-btn" id="wbI2ITranslateBtn" style="padding:3px 8px;font-size:11px;white-space:nowrap;">✨ AI 영문 변환</button>
                    </div>
                  </div>
                  <input id="wbI2IChangePrompt" class="wb-input" type="text" placeholder="예: 드레스를 파란색으로, 배경을 밤으로 (태그/한글 가능)">
                  <small id="wbI2IChangeHint" hidden>한국어로 적으면 [자동 변환] 켜짐 시 모델 형식(태그/영문)에 맞춰 AI가 변환합니다.</small>
                </div>

                <div class="wb-field-label" style="gap:4px;">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title">그릴 모델 <button type="button" class="gs-help-btn" data-help-title="모델 선택 기준" data-help="원본 그림과 같은 계열 모델을 고르면 일관성이 높고, 다른 계열(실사 ↔ 2D)로 바꾸면 화풍 전환 효과가 큽니다." aria-label="그릴 모델 도움말" aria-expanded="false">?</button></span>
                  </div>
                  <select id="wbI2IModelSelect" class="wb-select">
                    <option value="">모델 목록을 불러오는 중…</option>
                  </select>
                </div>
                <div id="wbI2IModelGuide" class="wb-i2i-model-guide">모델 설명을 불러오는 중…</div>

                <div style="display:flex;flex-direction:column;gap:5px;" id="wbI2ISizeGroup">
                  <div class="wb-i2i-inline-row" style="justify-content:space-between;font-size:11.5px;">
                    <span class="wb-i2i-label-title">결과 크기 <button type="button" class="gs-help-btn" id="wbI2ISizeTipBtn" data-help-title="출력 해상도 안내" data-help="• 원래 크기: 원본 픽셀 해상도 유지\n• 작은 크기: 1MP 내외로 빠르게 생성\n• 작은→확대: 1MP 생성 후 AI 업스케일로 선명하게 확대" aria-label="결과 크기 도움말" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="orig"> 원래</label>
                      <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="small"> 작게</label>
                      <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="small_upscale" checked> 작게→확대</label>
                    </div>
                  </div>
                  <div id="wbI2IUpscaleSubPanel" style="padding:6px 8px;border-radius:7px;background:rgba(255,255,255,0.04);display:flex;flex-direction:column;gap:5px;">
                    <div class="wb-i2i-inline-row" style="font-size:11px;">
                      <label class="wb-pill-check"><input type="radio" name="wbI2IUpscaleMode" value="hires" checked> 생성과 동시에 업스케일</label>
                      <label class="wb-pill-check"><input type="radio" name="wbI2IUpscaleMode" value="post"> 생성 후 업스케일</label>
                    </div>
                    <div class="wb-i2i-inline-row" style="justify-content:space-between;">
                      <label class="wb-field-label" style="flex:1;min-width:0;">
                        <select id="wbI2IUpscalerSelect" class="wb-select"></select>
                      </label>
                      <div class="wb-i2i-inline-row" id="wbI2IHiresRow" style="font-size:11px;flex-shrink:0;">
                        <label>디노이즈 <input id="wbI2IHiresDenoise" class="wb-input" type="number" step="0.05" min="0.05" max="0.85" value="0.35" style="width:54px;padding:3px 5px;"></label>
                        <label>스텝 <input id="wbI2IHiresSteps" class="wb-input" type="number" step="1" min="0" max="60" value="0" style="width:46px;padding:3px 5px;" data-hover-help="0이면 자동 설정"></label>
                      </div>
                    </div>
                  </div>
                  <div id="wbI2ISizeAdvisory" hidden></div>
                </div>

                <label class="wb-field-label" style="gap:3px;">
                  <span class="wb-i2i-label-title">원래 설명 <button type="button" class="gs-help-btn" data-help-title="원래 설명 (Source Prompt)" data-help="이 그림을 만들 때 사용한 원본 프롬프트/태그입니다. 수정하면 최종 프롬프트에도 반영됩니다." aria-label="원래 설명 도움말" aria-expanded="false">?</button></span>
                  <textarea id="wbI2IOrigPrompt" class="wb-textarea" rows="3" placeholder="원본 그림 설명이나 태그를 입력하거나 수정하세요"></textarea>
                </label>

                <label class="wb-field-label" style="gap:3px;">
                  <span class="wb-i2i-label-title">보낼 프롬프트 <button type="button" class="gs-help-btn" data-help-title="보낼 프롬프트 (Final Prompt)" data-help="실제로 ComfyUI에 전송되는 최종 영문 프롬프트입니다. 직접 수정하면 수동 편집 상태로 유지됩니다." aria-label="보낼 프롬프트 도움말" aria-expanded="false">?</button></span>
                  <textarea id="wbI2ISendPrompt" class="wb-textarea" rows="3" placeholder="ComfyUI로 전송할 최종 프롬프트"></textarea>
                </label>

                <div class="wb-field-label" style="gap:3px;">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><span id="wbI2IDenoiseLabel">변화 정도</span> <button type="button" class="gs-help-btn" id="wbI2IDenoiseTipBtn" data-help-title="변화 정도 (Denoise)" data-help="원본에서 얼마나 벗어나 다시 그릴지 조절합니다. 낮을수록 원본 유지, 높을수록 크게 변합니다." aria-label="변화 정도 도움말" aria-expanded="false">?</button></span>
                    <span id="wbI2IDenoiseRec" style="font-size:11px;opacity:0.8;">권장 0.30~0.50</span>
                  </div>
                  <div class="wb-i2i-inline-row">
                    <input id="wbI2IDenoiseRange" type="range" min="0.10" max="1.0" step="0.01" value="0.40" style="flex:1;">
                    <input id="wbI2IDenoiseNum" class="wb-input" type="number" min="0.10" max="1.0" step="0.01" value="0.40" style="width:64px;padding:3px 6px;">
                  </div>
                </div>

                <label class="wb-field-label" style="gap:3px;">
                  <span class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title">네거티브 <button type="button" class="gs-help-btn" data-help-title="네거티브 프롬프트" data-help="결과에서 제외하고 싶은 요소(오류·화질 저하·원치 않는 소품 등)를 적습니다." aria-label="네거티브 도움말" aria-expanded="false">?</button></span>
                    <span id="wbI2INegBadge" class="wb-i2i-warn-badge" hidden data-hover-help-title="CFG 1 알림" data-hover-help="현재 설정은 유도 강도(CFG)가 1이라 네거티브 프롬프트를 거의 읽지 않습니다.">⚠ CFG 1</span>
                  </span>
                  <textarea id="wbI2INegative" class="wb-textarea" rows="2" placeholder="제외하고 싶은 요소 (선택)"></textarea>
                  <small id="wbI2INegNote" hidden></small>
                </label>
              </section>

              <section class="wb-i2i-section" id="wbI2IDetailSection" hidden>
                <div class="wb-i2i-label-row">
                  <strong style="font-size:12.5px;">상세 설정 <button type="button" class="gs-help-btn" data-help-title="상세 설정 안내" data-help="WebUI / ComfyUI와 같은 칸입니다. [자동]이면 모델·목적에 맞춰 자동 설정되고, [직접]을 누르면 적은 값 그대로 전송됩니다." aria-label="상세 설정 도움말" aria-expanded="false">?</button></strong>
                </div>

                <!-- 1. Inpaint Detail -->
                <div class="wb-i2i-detail-group">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><strong style="font-size:11.5px;">부분 수정 세부 (Inpaint)</strong> <button type="button" class="gs-help-btn" data-help-title="부분 수정 세부 설정" data-help="부분 수정(Inpaint) 목적에서만 사용됩니다. 칠한 곳을 기존 그림과 어떻게 자연스럽게 합성할지 제어합니다." aria-label="Inpaint 설정 안내" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <div class="wb-i2i-seg">
                        <button type="button" id="wbI2IInpaintAutoBtn" class="is-active">자동</button>
                        <button type="button" id="wbI2IInpaintManualBtn">직접</button>
                      </div>
                      <button type="button" class="wb-q-btn" id="wbI2IHelpInpaint" data-hover-help="도움말 챕터 열기">?</button>
                    </div>
                  </div>
                  <div class="wb-field-grid">
                    <label class="wb-field-label"><span>칠한 곳 채우기</span>
                      <select id="wbI2IMaskedContent" class="wb-select" disabled>
                        <option value="original">원래 그림 남기기 (original)</option>
                        <option value="fill">주변 색으로 메우기 (fill)</option>
                        <option value="latent_nothing">빈 바탕에서 그리기 (latent nothing)</option>
                      </select>
                    </label>
                    <label class="wb-field-label"><span>다시 그릴 범위</span>
                      <select id="wbI2IInpaintArea" class="wb-select" disabled>
                        <option value="only_masked">칠한 곳만 크게 (Only masked)</option>
                        <option value="whole">그림 전체 (Whole picture)</option>
                      </select>
                    </label>
                    <label class="wb-field-label"><span>여유 둘레 (Padding, px)</span>
                      <input id="wbI2IInpaintPadding" class="wb-input" type="number" min="0" max="1024" step="8" value="0" placeholder="0=자동" disabled>
                    </label>
                    <label class="wb-field-label"><span>경계 흐림 (Mask blur)</span>
                      <input id="wbI2IMaskBlur" class="wb-input" type="number" min="0" max="64" value="8" disabled>
                    </label>
                  </div>
                  <div class="wb-i2i-inline-row" style="gap:8px;font-size:11px;">
                    <label class="wb-pill-check"><input type="checkbox" id="wbI2IInpaintInvert" disabled> 칠한 곳 반대로</label>
                    <label class="wb-pill-check"><input type="checkbox" id="wbI2ISoftInpainting" disabled> 부드러운 수정 (Soft)</label>
                  </div>
                </div>

                <!-- 2. Resize Mode (All 4 modes from Screenshot 4) -->
                <div class="wb-i2i-detail-group">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><strong style="font-size:11.5px;">크기 맞추기 (Resize mode)</strong> <button type="button" class="gs-help-btn" data-help-title="크기 맞추기 안내" data-help="다듬기·분위기 바꾸기·많이 바꾸기에서 사용합니다. 기본값은 그림 비율을 지킵니다." aria-label="크기 맞추기 안내" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <div class="wb-i2i-seg">
                        <button type="button" id="wbI2IResizeAutoBtn" class="is-active">자동</button>
                        <button type="button" id="wbI2IResizeManualBtn">직접</button>
                      </div>
                      <button type="button" class="wb-q-btn" id="wbI2IHelpResize" data-hover-help="도움말 챕터 열기">?</button>
                    </div>
                  </div>
                  <label class="wb-field-label">
                    <select id="wbI2IResizeModeSelect" class="wb-select" disabled>
                      <option value="just_resize">늘려 맞추기 (Just resize)</option>
                      <option value="crop">잘라서 맞추기 (Crop and resize)</option>
                      <option value="fill">채워서 맞추기 (Resize and fill)</option>
                      <option value="preserve" selected>비율 지키기 (Preserve aspect ratio)</option>
                    </select>
                  </label>
                </div>

                <!-- 3. Sampling -->
                <div class="wb-i2i-detail-group">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><strong style="font-size:11.5px;">샘플링 (Sampling)</strong> <button type="button" class="gs-help-btn" data-help-title="샘플링 설정" data-help="모델에 최적화된 Sampler / Scheduler / Steps / CFG와 시드를 지정합니다." aria-label="샘플링 안내" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <div class="wb-i2i-seg">
                        <button type="button" id="wbI2ISampAutoBtn" class="is-active">자동</button>
                        <button type="button" id="wbI2ISampManualBtn">직접</button>
                      </div>
                      <button type="button" class="wb-q-btn" id="wbI2IHelpSampling" data-hover-help="도움말 챕터 열기">?</button>
                    </div>
                  </div>
                  <div class="wb-field-grid">
                    <label class="wb-field-label">
                      <span>Sampler</span>
                      <select id="wbI2ISamplerSelect" class="wb-select" disabled>
                        <option value="euler">euler</option>
                        <option value="er_sde">er_sde</option>
                        <option value="dpmpp_2m">dpmpp_2m</option>
                        <option value="dpmpp_2m_sde">dpmpp_2m_sde</option>
                        <option value="res_multistep">res_multistep</option>
                      </select>
                    </label>
                    <label class="wb-field-label">
                      <span>Scheduler</span>
                      <select id="wbI2ISchedulerSelect" class="wb-select" disabled>
                        <option value="simple">simple</option>
                        <option value="sgm_uniform">sgm_uniform</option>
                        <option value="normal">normal</option>
                        <option value="karras">karras</option>
                        <option value="beta">beta</option>
                      </select>
                    </label>
                    <label class="wb-field-label">
                      <span>Steps</span>
                      <input id="wbI2IStepsInput" class="wb-input" type="number" min="1" max="100" value="30" disabled>
                    </label>
                    <label class="wb-field-label">
                      <span>CFG scale</span>
                      <input id="wbI2ICfgInput" class="wb-input" type="number" min="1" max="15" step="0.5" value="3.5" disabled>
                    </label>
                  </div>
                  <label class="wb-field-label">
                    <span>Seed (-1 = 무작위)</span>
                    <input id="wbI2ISeedInput" class="wb-input" type="number" placeholder="-1 (무작위)">
                  </label>
                </div>

                <!-- 4. Refiner -->
                <div class="wb-i2i-detail-group">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><strong style="font-size:11.5px;">다른 모델로 마무리 (Refiner)</strong> <button type="button" class="gs-help-btn" data-help-title="Refiner 전환" data-help="초반 구도 후 지정 시점(Switch at)부터 같은 계열의 다른 모델로 세부 질감을 마무리합니다." aria-label="Refiner 안내" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <div class="wb-i2i-seg">
                        <button type="button" id="wbI2IRefinerOffBtn" class="is-active">끄기</button>
                        <button type="button" id="wbI2IRefinerOnBtn">켜기</button>
                      </div>
                      <button type="button" class="wb-q-btn" id="wbI2IHelpRefiner" data-hover-help="도움말 챕터 열기">?</button>
                    </div>
                  </div>
                  <div class="wb-field-grid">
                    <label class="wb-field-label"><span>마무리 모델</span>
                      <select id="wbI2IRefinerModelSelect" class="wb-select" disabled></select>
                    </label>
                    <label class="wb-field-label"><span>Switch at</span>
                      <input id="wbI2IRefinerSwitch" class="wb-input" type="number" min="0.20" max="0.95" step="0.05" value="0.80" disabled>
                    </label>
                  </div>
                </div>

                <!-- 5. Dynamic Prompts -->
                <div class="wb-i2i-detail-group">
                  <div class="wb-i2i-label-row">
                    <span class="wb-i2i-label-title"><strong style="font-size:11.5px;">와일드카드 펼치기</strong> <button type="button" class="gs-help-btn" data-help-title="Dynamic Prompts" data-help="{빨강|파랑}처럼 적은 후보 중 하나를 무작위로 골라 그립니다. 끄면 적은 그대로 전달합니다." aria-label="Dynamic Prompts 안내" aria-expanded="false">?</button></span>
                    <div class="wb-i2i-inline-row">
                      <div class="wb-i2i-seg">
                        <button type="button" id="wbI2IDynOffBtn">끄기</button>
                        <button type="button" id="wbI2IDynOnBtn" class="is-active">켜기</button>
                      </div>
                      <button type="button" class="wb-q-btn" id="wbI2IHelpDynamic" data-hover-help="도움말 챕터 열기">?</button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div class="wb-i2i-right">
              <div class="wb-i2i-pane">
                <div class="wb-i2i-pane-head">
                  <span>불러온 그림</span>
                  <span id="wbI2ISourceBadge" style="font-size:11px;opacity:0.78;">휠 확대 · 드래그·붙여넣기</span>
                </div>
                <div class="wb-i2i-mask-bar" id="wbI2IMaskBar" style="display:none;">
                  <div class="wb-i2i-mask-row">
                    <button type="button" class="wb-btn primary" id="wbI2IToolBrush">붓</button>
                    <button type="button" class="wb-btn" id="wbI2IToolEraser">지우개</button>
                    <button type="button" class="wb-btn" id="wbI2IToolWand" data-hover-help-title="요술봉 선택" data-hover-help="클릭한 색과 비슷한 영역을 한 번에 선택합니다. Ctrl+클릭 시 선택에서 뺍니다.">요술봉</button>
                    <button type="button" class="wb-btn" id="wbI2IPickFigureBtn">인물 선택</button>
                    <button type="button" class="wb-btn" id="wbI2IPickBgBtn">배경 선택</button>
                    <span id="wbI2IBrushSizeWrap" style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;">크기 <input id="wbI2IMaskBrush" type="range" min="4" max="200" value="48" style="width:68px;"><span id="wbI2IMaskBrushVal">48</span></span>
                    <span id="wbI2IWandTolWrap" style="display:none;align-items:center;gap:4px;white-space:nowrap;">범위 <input id="wbI2IWandTol" type="range" min="1" max="100" value="32" style="width:64px;"><span id="wbI2IWandTolVal">32</span></span>
                  </div>
                  <div class="wb-i2i-mask-row">
                    <button type="button" class="wb-btn" id="wbI2IMaskUndoBtn" disabled>되돌리기</button>
                    <button type="button" class="wb-btn" id="wbI2IMaskClearBtn">전체 지우기</button>
                    <button type="button" class="wb-btn" id="wbI2IMaskFitBtn">맞춤</button>
                    <button type="button" class="wb-btn" id="wbI2ILoadMaskBtn">마스크 불러오기</button>
                    <label class="wb-pill-check" style="padding:2px 8px;font-size:11px;white-space:nowrap;"><input type="checkbox" id="wbI2IShowMaskChk" checked> 영역 보기</label>
                  </div>
                </div>
                <div class="wb-i2i-pane-body" id="wbI2ISourceStage">
                  <span id="wbI2ISourceEmpty" style="font-size:12px;opacity:0.75;">왼쪽에서 그림을 선택하거나 여기에 끌어다 놓으세요</span>
                  <div id="wbI2IImgWrap" style="position:relative;display:none;max-width:100%;max-height:100%;transform-origin:center center;">
                    <img id="wbI2ISourceImg" alt="불러온 그림" style="display:block;max-width:100%;max-height:100%;object-fit:contain;">
                    <canvas id="wbI2IMaskCanvas" style="position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;display:none;"></canvas>
                  </div>
                </div>
              </div>

              <div class="wb-i2i-pane">
                <div class="wb-i2i-pane-head">
                  <span>결과</span>
                  <div class="wb-toolbar-row" style="gap:6px;">
                    <button type="button" class="wb-btn" id="wbI2IComparePeekBtn" disabled>원본 보기</button>
                    <button type="button" class="wb-btn" id="wbI2ISendCompareBtn" disabled>A/B 비교</button>
                  </div>
                </div>
                <div class="wb-i2i-pane-body" id="wbI2IResultStage">
                  <span id="wbI2IResultEmpty" style="font-size:12px;opacity:0.75;">[그리기]를 누르면 생성된 그림이 여기에 표시됩니다</span>
                  <img id="wbI2IResultImg" alt="img2img 결과" hidden>
                </div>
              </div>

              <div id="wbI2IStatusText" style="font-size:11.5px;opacity:0.88;">그림을 불러와 목적과 모델을 고른 뒤 [그리기]를 누르세요.</div>
              <progress id="wbI2IProgress" value="0" max="100" hidden style="width:100%;height:6px;"></progress>

              <div class="wb-i2i-footer-btns">
                <button type="button" class="wb-btn primary" id="wbI2IRunBtn">그리기</button>
                <button type="button" class="wb-btn" id="wbI2ICancelBtn" disabled>취소</button>
                <button type="button" class="wb-btn" id="wbI2ILessBtn" disabled data-hover-help="변화 정도를 0.12 낮춰 더 원본에 가깝게 다시 그립니다.">덜 바뀌게</button>
                <button type="button" class="wb-btn" id="wbI2IMoreBtn" disabled data-hover-help="변화 정도를 0.12 높여 더 과감하게 다시 그립니다.">더 바뀌게</button>
                <button type="button" class="wb-btn" id="wbI2ISaveBtn" disabled>새 파일 저장</button>
                <button type="button" class="wb-btn" id="wbI2IReuseBtn" disabled data-hover-help="방금 만든 결과를 새 원본으로 올려 연속 편집합니다.">재수정</button>
                <button type="button" class="wb-btn" id="wbI2IUpscaleBtn" disabled>업스케일</button>
                <button type="button" class="wb-btn" data-wb-close>닫기</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.append(dlg);

    let sourceItem = null;
    let sourceImgData = null;
    let cachedFigureAlpha = null; // ImageData matching sourceItem dimensions
    let catalogModels = [];
    let resultItem = null;
    let sendPromptDirty = false;
    let strengthByUser = false;
    let lastTranslatedChange = '';
    let lastAiRepaint = false;
    let userPickedModel = false;
    let translatingPrompt = false;
    let busy = false;
    let maskTool = 'brush'; // 'brush' | 'eraser' | 'wand'
    let hasPaintedMask = false;
    const maskUndoStack = [];
    let srcZoom = 1;
    let srcPanX = 0;
    let srcPanY = 0;
    let unsubProgress = null;
    let i2iAcCtrl = null;

    const cleanup = () => {
      if (i2iAcCtrl) { i2iAcCtrl.destroy?.(); i2iAcCtrl = null; }
      if (unsubProgress) { unsubProgress(); unsubProgress = null; }
      if (busy) wbApi()?.img2imgCancel?.().catch?.(() => {});
    };
    dlg.addEventListener('close', cleanup);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const q = sel => dlg.querySelector(sel);
    const modelSelect = q('#wbI2IModelSelect');
    const upscalerSelect = q('#wbI2IUpscalerSelect');
    const refinerSelect = q('#wbI2IRefinerModelSelect');
    const origPromptEl = q('#wbI2IOrigPrompt');
    const changePromptEl = q('#wbI2IChangePrompt');
    const sendPromptEl = q('#wbI2ISendPrompt');
    const denoiseRange = q('#wbI2IDenoiseRange');
    const denoiseNum = q('#wbI2IDenoiseNum');
    const denoiseRec = q('#wbI2IDenoiseRec');
    const negativeEl = q('#wbI2INegative');
    const statusText = q('#wbI2IStatusText');
    const progressEl = q('#wbI2IProgress');
    const srcImg = q('#wbI2ISourceImg');
    const imgWrap = q('#wbI2IImgWrap');
    const srcEmpty = q('#wbI2ISourceEmpty');
    const maskCanvas = q('#wbI2IMaskCanvas');
    const maskCtx = maskCanvas.getContext('2d');
    const resImg = q('#wbI2IResultImg');
    const resEmpty = q('#wbI2IResultEmpty');

    const getPurpose = () => q('input[name="wbI2IPurpose"]:checked')?.value || 'refine';
    const isEraseMode = () => getPurpose() === 'inpaint' && q('input[name="wbI2IEraseMode"]:checked')?.value === 'erase';
    const getSizeChoice = () => q('input[name="wbI2ISizeChoice"]:checked')?.value || 'small_upscale';
    const getUpscaleMode = () => q('input[name="wbI2IUpscaleMode"]:checked')?.value || 'hires';
    const isDetailView = () => q('#wbI2IModeDetail').classList.contains('is-active');
    const isInpaintAuto = () => !isDetailView() || q('#wbI2IInpaintAutoBtn').classList.contains('is-active');
    const isResizeAuto = () => !isDetailView() || q('#wbI2IResizeAutoBtn').classList.contains('is-active');
    const isSamplingAuto = () => !isDetailView() || q('#wbI2ISampAutoBtn').classList.contains('is-active');
    const isRefinerOn = () => isDetailView() && q('#wbI2IRefinerOnBtn').classList.contains('is-active');
    const isDynamicOn = () => !isDetailView() || q('#wbI2IDynOnBtn').classList.contains('is-active');

    const selectedModelInfo = () => {
      const opt = modelSelect.selectedOptions?.[0];
      return {
        name: modelSelect.value || '',
        family: opt?.dataset?.family || ''
      };
    };

    const applySrcTransform = () => {
      imgWrap.style.transform = `translate(${srcPanX}px, ${srcPanY}px) scale(${srcZoom})`;
    };

    const refreshMaskPresence = () => {
      if (!sourceItem || !maskCanvas.width) { hasPaintedMask = false; return; }
      const d = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
      let painted = false;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] > 10) { painted = true; break; }
      }
      hasPaintedMask = painted;
      q('#wbI2IMaskUndoBtn').disabled = maskUndoStack.length === 0;
      maskCanvas.style.opacity = q('#wbI2IShowMaskChk').checked ? '1' : '0';
    };

    const pushMaskUndo = () => {
      if (!maskCanvas.width) return;
      maskUndoStack.push(maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height));
      if (maskUndoStack.length > 20) maskUndoStack.shift();
      q('#wbI2IMaskUndoBtn').disabled = false;
    };

    const fillRefinerOptions = (family) => {
      refinerSelect.textContent = '';
      const sameFam = catalogModels.filter(m => m.family === family && m.name !== modelSelect.value);
      if (!sameFam.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '같은 계열 모델 없음';
        refinerSelect.append(opt);
        return;
      }
      for (const m of sameFam) {
        const opt = document.createElement('option');
        opt.value = m.name;
        opt.textContent = m.label || m.name;
        refinerSelect.append(opt);
      }
    };

    // Build 18 TagCanvas STYLE_CHIPS inside 4-col grid
    const chipsGrid = q('#wbI2IStyleChipsGrid');
    const chipButtons = [];
    const normTagKey = s => String(s || '').replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const refreshActiveStyleChips = () => {
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const curKeys = new Set(Img2Img.splitTags(changePromptEl.value).map(normTagKey).filter(Boolean));
      const curRaw = changePromptEl.value.toLowerCase();
      for (const { btn, chip } of chipButtons) {
        const tagKeys = Img2Img.splitTags(chip.tag).map(normTagKey);
        const natKeys = Img2Img.splitTags(chip.natural).map(normTagKey);
        const tagActive = tagKeys.length > 0 && tagKeys.every(k => curKeys.has(k));
        const natActive = (natKeys.length > 0 && natKeys.every(k => curKeys.has(k))) || (chip.natural && curRaw.includes(chip.natural.toLowerCase()));
        btn.classList.toggle('is-active', Boolean(tagActive || natActive));
      }
    };

    const renderModelGuide = (modelName, explicitFamily) => {
      const box = q('#wbI2IModelGuide');
      if (!box) return;
      const info = Img2Img.describeModel(modelName, explicitFamily);
      const famLabels = { moss: 'MOSS 계열', anima: 'Anima 계열', real: 'Krea2 실사 계열', qwen: 'Qwen 2.1 계열' };
      const dialectLabel = info.dialect === 'tag' ? 'Danbooru 태그형' : '영문 자연어형';
      box.innerHTML = '';
      const badges = el('div', 'wb-i2i-model-badges');
      badges.append(
        el('span', 'wb-i2i-model-badge', famLabels[info.family] || info.family),
        el('span', 'wb-i2i-model-badge', dialectLabel),
        el('span', 'wb-i2i-model-badge', info.speedLabel)
      );
      const tipBtn = document.createElement('button');
      tipBtn.type = 'button';
      tipBtn.className = 'gs-help-btn wb-i2i-model-tip-btn';
      tipBtn.setAttribute('aria-label', '모델 상세 안내');
      tipBtn.setAttribute('aria-expanded', 'false');
      tipBtn.dataset.helpTitle = modelName || (famLabels[info.family] || '모델 안내');
      tipBtn.dataset.help = `${info.summary}\n• 유리한 용도: ${info.bestFor}`;
      tipBtn.textContent = 'ℹ 모델 안내';
      box.append(badges, tipBtn);
    };

    for (const chip of Img2Img.STYLE_CHIPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-i2i-chip';
      btn.textContent = chip.ko;
      btn.title = `${chip.tag} / ${chip.natural}`;
      btn.addEventListener('click', () => {
        const mInfo = selectedModelInfo();
        const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
        const addition = Img2Img.styleChipText(chip, meta.dialect);
        const parts = Img2Img.splitTags(changePromptEl.value);
        const tagKeys = Img2Img.splitTags(chip.tag).map(normTagKey);
        const natKeys = Img2Img.splitTags(chip.natural).map(normTagKey);
        const curKeys = new Set(parts.map(normTagKey));
        const activeTag = tagKeys.length > 0 && tagKeys.every(k => curKeys.has(k));
        const activeNat = natKeys.length > 0 && natKeys.every(k => curKeys.has(k));
        let nextParts;
        if (activeTag || activeNat) {
          const dropSet = new Set([...tagKeys, ...natKeys]);
          nextParts = parts.filter(p => !dropSet.has(normTagKey(p)));
        } else {
          const seen = new Set(parts.map(normTagKey));
          nextParts = [...parts];
          for (const ap of Img2Img.splitTags(addition)) {
            const k = normTagKey(ap);
            if (!seen.has(k)) {
              seen.add(k);
              nextParts.push(ap);
            }
          }
        }
        changePromptEl.value = nextParts.join(', ');
        lastTranslatedChange = '';
        sendPromptDirty = false;
        syncSendPrompt(true);
        refreshActiveStyleChips();
        changePromptEl.focus();
      });
      chipsGrid.append(btn);
      chipButtons.push({ btn, chip });
    }

    const syncSendPrompt = (force = false) => {
      if (sendPromptDirty && !force) return;
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const purpose = getPurpose();
      const chg = changePromptEl.value.trim();
      const orig = origPromptEl.value.trim();
      const autoTranslate = Boolean(q('#wbI2IAutoTranslateChk')?.checked);

      if (purpose === 'inpaint') {
        const styleOnly = Img2Img.styleOf(orig);
        if (isEraseMode()) {
          sendPromptEl.value = styleOnly || '';
          return;
        }
        if (chg && Img2Img.hasKorean(chg) && autoTranslate) {
          sendPromptEl.value = styleOnly;
          sendPromptEl.placeholder = '한글 수정 사항은 [✨ AI 영문 변환] 또는 [그리기] 시 영문으로 자동 변환됩니다.';
          return;
        }
        sendPromptEl.placeholder = 'ComfyUI로 전송할 최종 프롬프트';
        sendPromptEl.value = chg ? Img2Img.combinePrompts(chg, styleOnly, meta.dialect) : styleOnly;
        return;
      }

      if (chg && Img2Img.hasKorean(chg) && autoTranslate) {
        sendPromptEl.value = orig;
        sendPromptEl.placeholder = '한글 수정 사항은 [✨ AI 영문 변환] 또는 [그리기] 시 영문으로 자동 변환됩니다.';
        return;
      }
      sendPromptEl.placeholder = 'ComfyUI로 전송할 최종 프롬프트';
      sendPromptEl.value = Img2Img.combinePrompts(chg, orig, meta.dialect);
    };

    const syncEraseBox = () => {
      const purpose = getPurpose();
      const erase = isEraseMode();
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);

      q('#wbI2IEraseBox').style.display = purpose === 'inpaint' ? 'flex' : 'none';
      if (purpose === 'inpaint') {
        changePromptEl.disabled = erase;
        q('#wbI2ITranslateBtn').disabled = erase || translatingPrompt;
        q('#wbI2IDenoiseLabel').textContent = erase ? '다듬는 정도' : '변화 정도';
        const eraseNoteText = erase
          ? '칠한 곳을 주변(머리카락·배경)처럼 메운 뒤, 그림체에 맞게 살짝 다듬습니다. 적을 것은 없습니다.'
          : '칠한 곳에 들어갈 모습을 적어 주세요. 원래 설명에서는 그림체만 함께 보냅니다.';
        q('#wbI2IEraseNote').textContent = eraseNoteText;
        const eraseTipBtn = q('#wbI2IEraseTipBtn');
        if (eraseTipBtn) eraseTipBtn.dataset.help = eraseNoteText;
        const denoiseTipBtn = q('#wbI2IDenoiseTipBtn');
        if (denoiseTipBtn) {
          denoiseTipBtn.dataset.help = erase
            ? '높이면 지운 것이 다시 생길 수 있습니다 (권장 0.20~0.40).'
            : '원본에서 얼마나 벗어나 다시 그릴지 조절합니다. 낮을수록 원본 유지, 높을수록 크게 변합니다.';
        }
        changePromptEl.placeholder = erase ? '지우기에서는 쓰지 않습니다' : '예: 은색 긴 머리카락';
        const preset = Img2Img.purposePreset('inpaint', meta.dialect, erase);
        if (!strengthByUser) {
          denoiseRange.value = preset.defaultDenoise.toFixed(2);
          denoiseNum.value = preset.defaultDenoise.toFixed(2);
        }
        denoiseRec.textContent = erase
          ? '권장 0.20~0.40'
          : `권장 ${preset.range[0].toFixed(2)}~${preset.range[1].toFixed(2)}`;
      } else {
        changePromptEl.disabled = false;
        q('#wbI2ITranslateBtn').disabled = translatingPrompt;
        q('#wbI2IDenoiseLabel').textContent = '변화 정도';
        const denoiseTipBtn = q('#wbI2IDenoiseTipBtn');
        if (denoiseTipBtn) denoiseTipBtn.dataset.help = '원본에서 얼마나 벗어나 다시 그릴지 조절합니다. 낮을수록 원본 유지, 높을수록 크게 변합니다.';
        changePromptEl.placeholder = '예: 드레스를 파란색으로, 배경을 밤으로 (태그/한글 가능)';
      }

      if (isInpaintAuto()) {
        q('#wbI2IMaskedContent').value = (erase || meta.dialect === 'natural') ? 'original' : 'original';
        q('#wbI2IInpaintArea').value = 'only_masked';
        q('#wbI2IInpaintPadding').value = '0';
        q('#wbI2IMaskBlur').value = '8';
        q('#wbI2IInpaintInvert').checked = false;
        q('#wbI2ISoftInpainting').checked = false;
      }
      q('#wbI2IChangeWrap').style.display = purpose === 'refine' ? 'none' : 'flex';
    };

    const syncPurposeAndSampling = () => {
      const purpose = getPurpose();
      const erase = isEraseMode();
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const preset = Img2Img.purposePreset(purpose, meta.dialect, erase);

      q('#wbI2IPurposeDesc').textContent = preset.description;
      if (!strengthByUser) {
        denoiseRange.value = String(preset.defaultDenoise.toFixed(2));
        denoiseNum.value = String(preset.defaultDenoise.toFixed(2));
      }
      denoiseRec.textContent = `권장 ${preset.range[0].toFixed(2)}~${preset.range[1].toFixed(2)}`;

      if (isSamplingAuto()) {
        q('#wbI2ISamplerSelect').value = meta.sampler;
        q('#wbI2ISchedulerSelect').value = meta.scheduler;
        q('#wbI2IStepsInput').value = String(meta.steps);
        q('#wbI2ICfgInput').value = String(meta.cfg);
      }
      const cfgVal = Number(q('#wbI2ICfgInput').value) || 1;
      const negNote = q('#wbI2INegNote');
      const negBadge = q('#wbI2INegBadge');
      const isCfgOne = Math.abs(cfgVal - 1) <= 0.01;
      negNote.hidden = true;
      negNote.textContent = isCfgOne ? '지금 설정은 유도 강도(CFG)가 1이라 네거티브를 거의 읽지 않습니다.' : '';
      if (negBadge) negBadge.hidden = !isCfgOne;

      fillRefinerOptions(meta.family);
      renderModelGuide(mInfo.name, mInfo.family);
      refreshActiveStyleChips();

      const isInpaint = purpose === 'inpaint';
      q('#wbI2IStyleChipsBox').style.display = purpose === 'restyle' ? 'flex' : 'none';
      q('#wbI2IMaskBar').style.display = isInpaint ? 'flex' : 'none';
      maskCanvas.style.display = isInpaint && sourceItem ? 'block' : 'none';
      q('#wbI2ISizeGroup').style.display = isInpaint ? 'none' : 'flex';

      syncEraseBox();
      syncSizePlan();
      syncSendPrompt(true);
    };

    const syncSizePlan = () => {
      const purpose = getPurpose();
      const sizeChoice = getSizeChoice();
      const upscaleMode = getUpscaleMode();
      const plan = Img2Img.computeSizePlan({
        origWidth: sourceItem?.width || 1024,
        origHeight: sourceItem?.height || 1024,
        sizeChoice,
        upscaleMode,
        purpose
      });
      const showSub = !plan.isSmall && purpose !== 'inpaint' && sizeChoice === 'small_upscale';
      q('#wbI2IUpscaleSubPanel').style.display = showSub ? 'flex' : 'none';
      q('#wbI2IHiresRow').style.display = upscaleMode === 'hires' ? 'flex' : 'none';
      const advMsg = sourceItem ? plan.advisory : '그림을 고르면 계산된 출력 크기가 표시됩니다.';
      q('#wbI2ISizeAdvisory').textContent = advMsg;
      const sizeTipBtn = q('#wbI2ISizeTipBtn');
      if (sizeTipBtn) {
        sizeTipBtn.dataset.help = `${advMsg}\n• 원래: 원본 픽셀 유지 · 작게: 1MP 내외 빠른 생성 · 작게→확대: 1MP 생성 후 AI 업스케일`;
      }
    };

    const translateAndComposePrompt = async () => {
      if (translatingPrompt || isEraseMode()) return true;
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const changeReq = changePromptEl.value.trim();
      const origPrompt = (origPromptEl.value || '').trim();
      const fallbackBase = origPrompt || sendPromptEl.value.trim();
      if (!changeReq && !Img2Img.hasKorean(fallbackBase)) {
        return true;
      }
      const translateBtn = q('#wbI2ITranslateBtn');
      translatingPrompt = true;
      if (translateBtn) translateBtn.disabled = true;
      statusText.textContent = '바꾸고 싶은 내용을 모델에 맞는 영문 프롬프트로 변환하는 중…';
      try {
        const res = await wbApi().img2imgComposePrompt({
          originalPrompt: origPrompt,
          changeRequest: changeReq || fallbackBase,
          purpose: getPurpose(),
          dialect: meta.dialect,
          modelName: mInfo.name,
          family: meta.family
        });
        if (!res?.ok || !res?.prompt) {
          throw new Error(res?.error || '영문 프롬프트 변환 결과를 받지 못했습니다.');
        }
        sendPromptEl.value = res.prompt;
        sendPromptDirty = true;
        lastTranslatedChange = changeReq;
        lastAiRepaint = Boolean(res.repaint);
        if (getPurpose() === 'inpaint' && lastAiRepaint && !strengthByUser) {
          const boost = meta.dialect === 'tag' ? 0.75 : 0.80;
          denoiseRange.value = boost.toFixed(2);
          denoiseNum.value = boost.toFixed(2);
        }
        statusText.textContent = meta.dialect === 'tag'
          ? '모델 형식(Danbooru 태그)에 맞춰 영문 프롬프트로 변환했습니다.'
          : '모델 형식(영문 자연어)에 맞춰 영문 프롬프트로 변환했습니다.';
        return true;
      } catch (err) {
        statusText.textContent = `영문 프롬프트 변환 실패: ${err.message || err}`;
        toast(`영문 변환 실패: ${err.message || err}`);
        return false;
      } finally {
        translatingPrompt = false;
        if (translateBtn) translateBtn.disabled = isEraseMode();
      }
    };

    const setBusy = (flag) => {
      busy = flag;
      q('#wbI2IRunBtn').disabled = flag;
      q('#wbI2ICancelBtn').disabled = !flag;
      q('#wbI2ILessBtn').disabled = flag || !resultItem;
      q('#wbI2IMoreBtn').disabled = flag || !resultItem;
      q('#wbI2ISaveBtn').disabled = flag || !resultItem;
      q('#wbI2IReuseBtn').disabled = flag || !resultItem;
      q('#wbI2IUpscaleBtn').disabled = flag || !resultItem;
      q('#wbI2IComparePeekBtn').disabled = !resultItem;
      q('#wbI2ISendCompareBtn').disabled = !resultItem;
    };

    const clearMask = (withUndo = true) => {
      if (withUndo) pushMaskUndo();
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      refreshMaskPresence();
    };

    const exportMaskDataUrl = () => {
      refreshMaskPresence();
      if (!hasPaintedMask || !sourceItem) return '';
      const out = document.createElement('canvas');
      out.width = maskCanvas.width;
      out.height = maskCanvas.height;
      const oCtx = out.getContext('2d');
      oCtx.fillStyle = '#000000';
      oCtx.fillRect(0, 0, out.width, out.height);
      const src = maskCtx.getImageData(0, 0, out.width, out.height);
      const dst = oCtx.getImageData(0, 0, out.width, out.height);
      let any = false;
      for (let i = 0; i < src.data.length; i += 4) {
        if (src.data[i + 3] > 10) {
          dst.data[i] = 255;
          dst.data[i + 1] = 255;
          dst.data[i + 2] = 255;
          dst.data[i + 3] = 255;
          any = true;
        }
      }
      if (!any) return '';
      oCtx.putImageData(dst, 0, 0);
      return out.toDataURL('image/png');
    };

    const applyMaskBitmap = (boolArray, subtract = false) => {
      if (!sourceItem) return;
      pushMaskUndo();
      const cur = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
      const d = cur.data;
      let changed = 0;
      for (let i = 0; i < boolArray.length; i += 1) {
        if (!boolArray[i]) continue;
        const o = i * 4;
        if (subtract) {
          if (d[o + 3] > 0) { d[o] = 0; d[o + 1] = 0; d[o + 2] = 0; d[o + 3] = 0; changed += 1; }
        } else if (d[o + 3] === 0) {
          d[o] = 239; d[o + 1] = 68; d[o + 2] = 68; d[o + 3] = 148; changed += 1;
        }
      }
      if (!changed) {
        maskUndoStack.pop();
        statusText.textContent = '이미 그렇게 골라져 있습니다.';
        refreshMaskPresence();
        return;
      }
      maskCtx.putImageData(cur, 0, 0);
      refreshMaskPresence();
    };

    const loadSource = async (item, { keepPrompts = false } = {}) => {
      if (!item) return;
      const src = item.dataUrl || item.url || fileUrlFromPath(item.path);
      if (!src) return;
      try {
        const img = await loadHtmlImage(src);
        sourceItem = {
          path: item.path || '',
          url: src,
          dataUrl: item.dataUrl || '',
          name: item.name || (item.path ? item.path.split(/[\\/]/).pop() : 'image.png'),
          width: img.naturalWidth,
          height: img.naturalHeight
        };
        cachedFigureAlpha = null;
        const off = document.createElement('canvas');
        off.width = img.naturalWidth;
        off.height = img.naturalHeight;
        const oCtx = off.getContext('2d');
        oCtx.drawImage(img, 0, 0);
        sourceImgData = oCtx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);

        srcImg.src = src;
        srcEmpty.hidden = true;
        imgWrap.style.display = 'inline-flex';
        srcZoom = 1; srcPanX = 0; srcPanY = 0;
        applySrcTransform();

        maskCanvas.width = img.naturalWidth;
        maskCanvas.height = img.naturalHeight;
        maskUndoStack.length = 0;
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        refreshMaskPresence();
        maskCanvas.style.display = getPurpose() === 'inpaint' ? 'block' : 'none';

        q('#wbI2ISourceInfo').textContent = `${sourceItem.name} · ${sourceItem.width}×${sourceItem.height}`;
        syncSizePlan();

        if (!keepPrompts) {
          const embedded = await extractEmbeddedPrompt({ ...sourceItem, embeddedPrompt: item.embeddedPrompt || '' });
          origPromptEl.value = embedded || '';
          sendPromptDirty = false;
          syncSendPrompt(true);
          statusText.textContent = embedded
            ? '그림에서 원래 프롬프트를 불러왔습니다. 필요한 부분만 수정하고 [그리기]를 누르세요.'
            : '이 그림에는 생성 정보가 없습니다. 어떤 그림인지 직접 적어 주세요.';
        }
      } catch (err) {
        toast(`그림 불러오기 실패: ${err.message || err}`);
      }
    };

    // Mask brush / eraser / wand + zoom & pan interaction
    let paintingMask = false;
    let panningSrc = false;
    let panStartX = 0, panStartY = 0, panOrigX = 0, panOrigY = 0;
    const spaceHeld = { active: false };

    const setMaskTool = (tool) => {
      maskTool = tool;
      q('#wbI2IToolBrush').classList.toggle('primary', tool === 'brush');
      q('#wbI2IToolEraser').classList.toggle('primary', tool === 'eraser');
      q('#wbI2IToolWand').classList.toggle('primary', tool === 'wand');
      q('#wbI2IBrushSizeWrap').style.display = tool === 'wand' ? 'none' : 'inline-flex';
      q('#wbI2IWandTolWrap').style.display = tool === 'wand' ? 'inline-flex' : 'none';
      maskCanvas.style.cursor = tool === 'wand' ? 'crosshair' : 'crosshair';
    };

    const paintMaskPt = (e) => {
      const rect = maskCanvas.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return;
      const x = ((e.clientX - rect.left) / rect.width) * maskCanvas.width;
      const y = ((e.clientY - rect.top) / rect.height) * maskCanvas.height;
      const brushCss = Number(q('#wbI2IMaskBrush').value) || 48;
      const radius = (brushCss / 2) * (maskCanvas.width / rect.width);
      maskCtx.save();
      maskCtx.globalCompositeOperation = maskTool === 'eraser' ? 'destination-out' : 'source-over';
      maskCtx.fillStyle = 'rgba(239, 68, 68, 0.58)';
      maskCtx.beginPath();
      maskCtx.arc(x, y, Math.max(2, radius), 0, Math.PI * 2);
      maskCtx.fill();
      maskCtx.restore();
    };

    const srcStage = q('#wbI2ISourceStage');
    srcStage.addEventListener('wheel', e => {
      if (!sourceItem) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      srcZoom = Math.max(0.5, Math.min(10, srcZoom * factor));
      applySrcTransform();
    }, { passive: false });
    srcStage.addEventListener('contextmenu', e => e.preventDefault());
    srcStage.addEventListener('pointerdown', e => {
      if (!sourceItem) return;
      const shouldPan = e.button === 1 || e.button === 2 || spaceHeld.active || getPurpose() !== 'inpaint';
      if (shouldPan) {
        panningSrc = true;
        panStartX = e.clientX; panStartY = e.clientY;
        panOrigX = srcPanX; panOrigY = srcPanY;
        srcStage.setPointerCapture(e.pointerId);
      }
    });
    srcStage.addEventListener('pointermove', e => {
      if (!panningSrc) return;
      srcPanX = panOrigX + (e.clientX - panStartX);
      srcPanY = panOrigY + (e.clientY - panStartY);
      applySrcTransform();
    });
    srcStage.addEventListener('pointerup', () => { panningSrc = false; });

    dlg.addEventListener('keydown', e => { if (e.code === 'Space' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') spaceHeld.active = true; });
    dlg.addEventListener('keyup', e => { if (e.code === 'Space') spaceHeld.active = false; });

    maskCanvas.addEventListener('pointerdown', e => {
      if (getPurpose() !== 'inpaint' || !sourceItem) return;
      if (e.button === 1 || e.button === 2 || spaceHeld.active) return;
      e.stopPropagation();
      if (maskTool === 'wand') {
        if (!sourceImgData) return;
        const rect = maskCanvas.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / rect.width) * maskCanvas.width;
        const py = ((e.clientY - rect.top) / rect.height) * maskCanvas.height;
        const tol = Number(q('#wbI2IWandTol').value) || 32;
        const region = floodFillWandMask(sourceImgData, maskCanvas.width, maskCanvas.height, px, py, tol, 2);
        applyMaskBitmap(region, e.ctrlKey || e.metaKey);
        statusText.textContent = (e.ctrlKey || e.metaKey) ? '비슷한 색 영역을 뺐습니다.' : '비슷한 색 영역을 골랐습니다. 다른 곳을 클릭해 추가할 수 있습니다.';
        return;
      }
      pushMaskUndo();
      paintingMask = true;
      maskCanvas.setPointerCapture(e.pointerId);
      paintMaskPt(e);
      refreshMaskPresence();
    });
    maskCanvas.addEventListener('pointermove', e => {
      if (paintingMask) paintMaskPt(e);
    });
    maskCanvas.addEventListener('pointerup', () => {
      if (paintingMask) {
        paintingMask = false;
        refreshMaskPresence();
      }
    });

    q('#wbI2IMaskBrush').addEventListener('input', e => { q('#wbI2IMaskBrushVal').textContent = e.target.value; });
    q('#wbI2IWandTol').addEventListener('input', e => { q('#wbI2IWandTolVal').textContent = e.target.value; });
    q('#wbI2IToolBrush').addEventListener('click', () => setMaskTool('brush'));
    q('#wbI2IToolEraser').addEventListener('click', () => setMaskTool('eraser'));
    q('#wbI2IToolWand').addEventListener('click', () => setMaskTool('wand'));
    q('#wbI2IMaskUndoBtn').addEventListener('click', () => {
      const prev = maskUndoStack.pop();
      if (!prev) return;
      maskCtx.putImageData(prev, 0, 0);
      refreshMaskPresence();
    });
    q('#wbI2IMaskClearBtn').addEventListener('click', () => clearMask(true));
    q('#wbI2IMaskFitBtn').addEventListener('click', () => { srcZoom = 1; srcPanX = 0; srcPanY = 0; applySrcTransform(); });
    q('#wbI2IShowMaskChk').addEventListener('change', refreshMaskPresence);

    const pickFigureOrBg = async (selectBackground) => {
      if (!sourceItem) return;
      const figBtn = q('#wbI2IPickFigureBtn');
      const bgBtn = q('#wbI2IPickBgBtn');
      figBtn.disabled = true; bgBtn.disabled = true;
      try {
        if (!cachedFigureAlpha) {
          statusText.textContent = '배경 지우기 모델로 인물과 배경을 나누는 중입니다…';
          const res = await wbApi().bgRemove({
            imagePath: sourceItem.path && !sourceItem.dataUrl ? sourceItem.path : '',
            dataUrl: sourceItem.dataUrl || '',
            modelKind: 'isnet-anime',
            tidy: true
          });
          const aImg = await loadHtmlImage(res.alphaDataUrl);
          const ac = document.createElement('canvas');
          ac.width = sourceItem.width;
          ac.height = sourceItem.height;
          const actx = ac.getContext('2d');
          actx.drawImage(aImg, 0, 0, sourceItem.width, sourceItem.height);
          cachedFigureAlpha = actx.getImageData(0, 0, sourceItem.width, sourceItem.height);
        }
        const total = sourceItem.width * sourceItem.height;
        const boolArr = new Uint8Array(total);
        const ad = cachedFigureAlpha.data;
        for (let i = 0; i < total; i += 1) {
          const v = ad[i * 4];
          boolArr[i] = selectBackground ? (v < 128 ? 1 : 0) : (v >= 128 ? 1 : 0);
        }
        applyMaskBitmap(boolArr, false);
        statusText.textContent = selectBackground ? '배경을 골랐습니다.' : '인물을 골랐습니다.';
      } catch (err) {
        statusText.textContent = `선택 실패: ${err.message || err}`;
      } finally {
        figBtn.disabled = false; bgBtn.disabled = false;
      }
    };
    q('#wbI2IPickFigureBtn').addEventListener('click', () => pickFigureOrBg(false));
    q('#wbI2IPickBgBtn').addEventListener('click', () => pickFigureOrBg(true));

    q('#wbI2ILoadMaskBtn').addEventListener('click', async () => {
      if (!sourceItem) return;
      const picked = await wbApi()?.pickImageFile?.();
      if (!picked?.ok) return;
      try {
        const mImg = await loadHtmlImage(picked.url);
        const srcRatio = sourceItem.width / sourceItem.height;
        const mRatio = mImg.naturalWidth / mImg.naturalHeight;
        if (Math.abs(srcRatio - mRatio) / Math.max(srcRatio, mRatio) > 0.02) {
          toast(`마스크 비율(${mImg.naturalWidth}×${mImg.naturalHeight})이 그림(${sourceItem.width}×${sourceItem.height})과 다릅니다.`);
          return;
        }
        const mc = document.createElement('canvas');
        mc.width = sourceItem.width;
        mc.height = sourceItem.height;
        const mctx = mc.getContext('2d');
        mctx.drawImage(mImg, 0, 0, mc.width, mc.height);
        const md = mctx.getImageData(0, 0, mc.width, mc.height).data;
        const total = mc.width * mc.height;
        const boolArr = new Uint8Array(total);
        let hasAlpha = false;
        for (let i = 3; i < md.length; i += 4) { if (md[i] < 250) { hasAlpha = true; break; } }
        let count = 0;
        for (let i = 0; i < total; i += 1) {
          const o = i * 4;
          const lum = hasAlpha ? md[o + 3] : (md[o] * 0.299 + md[o + 1] * 0.587 + md[o + 2] * 0.114);
          if (lum > 127) { boolArr[i] = 1; count += 1; }
        }
        if (!count) {
          toast('불러온 마스크에 흰색(또는 칠한) 영역이 없습니다.');
          return;
        }
        pushMaskUndo();
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        const cur = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
        for (let i = 0; i < total; i += 1) {
          if (boolArr[i]) {
            const o = i * 4;
            cur.data[o] = 239; cur.data[o + 1] = 68; cur.data[o + 2] = 68; cur.data[o + 3] = 148;
          }
        }
        maskCtx.putImageData(cur, 0, 0);
        refreshMaskPresence();
        statusText.textContent = `마스크를 불러왔습니다 (${Math.round((count / total) * 100)}% 칠해짐).`;
      } catch (err) {
        toast(`마스크 불러오기 실패: ${err.message || err}`);
      }
    });

    // Drag & drop onto source pane
    srcStage.addEventListener('dragover', e => { e.preventDefault(); });
    srcStage.addEventListener('drop', async e => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      const p = root.gemma?.getDroppedFilePath?.(f) || '';
      if (p) await loadSource({ path: p, url: fileUrlFromPath(p), name: f.name });
      else {
        const fr = new FileReader();
        fr.onload = () => loadSource({ path: '', dataUrl: String(fr.result), name: f.name });
        fr.readAsDataURL(f);
      }
    });

    q('#wbI2IPickSourceBtn').addEventListener('click', async () => {
      const picked = await wbApi()?.pickImageFile?.();
      if (picked?.ok) await loadSource(picked);
    });

    const resetDetailToAuto = () => {
      q('#wbI2IInpaintAutoBtn').click();
      q('#wbI2IResizeAutoBtn').click();
      q('#wbI2ISampAutoBtn').click();
      q('#wbI2IRefinerOffBtn').click();
      q('#wbI2IDynOnBtn').click();
    };

    q('#wbI2IModeSimple').addEventListener('click', () => {
      q('#wbI2IModeSimple').classList.add('is-active');
      q('#wbI2IModeDetail').classList.remove('is-active');
      q('#wbI2IDetailSection').hidden = true;
      q('#wbI2IModeNote').textContent = '자주 쓰는 설정만 보여 줍니다. 나머지는 프로그램이 정합니다.';
      resetDetailToAuto();
    });
    q('#wbI2IModeDetail').addEventListener('click', () => {
      q('#wbI2IModeDetail').classList.add('is-active');
      q('#wbI2IModeSimple').classList.remove('is-active');
      q('#wbI2IDetailSection').hidden = false;
      q('#wbI2IModeNote').textContent = 'ComfyUI/WebUI와 같은 설정을 아래에 더 보여 줍니다. 묶음마다 프로그램이 정하거나 직접 정합니다.';
    });

    // Help buttons
    q('#wbI2IHelpBtn').addEventListener('click', () => openImg2ImgHelpDialog('tour'));
    q('#wbI2IPicHelp').addEventListener('click', () => openImg2ImgHelpDialog('tour'));
    q('#wbI2IHowHelp').addEventListener('click', () => {
      const p = getPurpose();
      openImg2ImgHelpDialog(p === 'inpaint' && isEraseMode() ? 'erase' : p);
    });
    q('#wbI2IHelpInpaint').addEventListener('click', () => openImg2ImgHelpDialog('detail'));
    q('#wbI2IHelpResize').addEventListener('click', () => openImg2ImgHelpDialog('detail'));
    q('#wbI2IHelpSampling').addEventListener('click', () => openImg2ImgHelpDialog('detail'));
    q('#wbI2IHelpRefiner').addEventListener('click', () => openImg2ImgHelpDialog('detail'));
    q('#wbI2IHelpDynamic').addEventListener('click', () => openImg2ImgHelpDialog('detail'));

    dlg.querySelectorAll('input[name="wbI2IPurpose"]').forEach(r => r.addEventListener('change', () => {
      strengthByUser = false;
      sendPromptDirty = false;
      lastTranslatedChange = '';
      syncPurposeAndSampling();
    }));
    dlg.querySelectorAll('input[name="wbI2IEraseMode"]').forEach(r => r.addEventListener('change', () => {
      strengthByUser = false;
      sendPromptDirty = false;
      syncPurposeAndSampling();
    }));
    dlg.querySelectorAll('input[name="wbI2ISizeChoice"]').forEach(r => r.addEventListener('change', syncSizePlan));
    dlg.querySelectorAll('input[name="wbI2IUpscaleMode"]').forEach(r => r.addEventListener('change', syncSizePlan));
    modelSelect.addEventListener('change', () => {
      userPickedModel = true;
      sendPromptDirty = false;
      syncPurposeAndSampling();
    });

    origPromptEl.addEventListener('input', () => {
      sendPromptDirty = false;
      syncSendPrompt(true);
    });
    changePromptEl.addEventListener('input', () => {
      if (changePromptEl.value.trim() !== lastTranslatedChange) {
        lastTranslatedChange = '';
      }
      sendPromptDirty = false;
      syncSendPrompt(true);
      refreshActiveStyleChips();
    });
    sendPromptEl.addEventListener('input', () => {
      sendPromptDirty = sendPromptEl.value.trim().length > 0;
    });
    q('#wbI2ITranslateBtn').addEventListener('click', translateAndComposePrompt);
    q('#wbI2IAutoTranslateChk').addEventListener('change', () => {
      sendPromptDirty = false;
      syncSendPrompt(true);
    });

    if (root.BooruAutoComplete && root.gemma?.booruDb?.search) {
      i2iAcCtrl = root.BooruAutoComplete.init({
        popupId: 'wbI2IBooruAc',
        mountEl: dlg,
        search: (query, opts) => root.gemma.booruDb.search(query, opts),
        listWildcards: () => root.gemma?.wildcards?.list?.(),
        isEnabled: () => true,
        getKind: () => selectedModelInfo().family || 'anima',
        fieldIds: ['wbI2IChangePrompt', 'wbI2IOrigPrompt', 'wbI2ISendPrompt', 'wbI2INegative']
      });
    }

    denoiseRange.addEventListener('input', () => {
      strengthByUser = true;
      denoiseNum.value = Number(denoiseRange.value).toFixed(2);
    });
    denoiseNum.addEventListener('input', () => {
      strengthByUser = true;
      const v = Math.max(0.10, Math.min(1.0, Number(denoiseNum.value) || 0.4));
      denoiseRange.value = String(v);
    });

    // Detail groups toggles
    const setInpaintControlsDisabled = (dis) => {
      ['#wbI2IMaskedContent', '#wbI2IInpaintArea', '#wbI2IInpaintPadding', '#wbI2IMaskBlur', '#wbI2IInpaintInvert', '#wbI2ISoftInpainting'].forEach(sel => {
        q(sel).disabled = dis;
      });
    };
    q('#wbI2IInpaintAutoBtn').addEventListener('click', () => {
      q('#wbI2IInpaintAutoBtn').classList.add('is-active');
      q('#wbI2IInpaintManualBtn').classList.remove('is-active');
      setInpaintControlsDisabled(true);
      syncEraseBox();
    });
    q('#wbI2IInpaintManualBtn').addEventListener('click', () => {
      q('#wbI2IInpaintManualBtn').classList.add('is-active');
      q('#wbI2IInpaintAutoBtn').classList.remove('is-active');
      setInpaintControlsDisabled(false);
    });

    q('#wbI2IResizeAutoBtn').addEventListener('click', () => {
      q('#wbI2IResizeAutoBtn').classList.add('is-active');
      q('#wbI2IResizeManualBtn').classList.remove('is-active');
      q('#wbI2IResizeModeSelect').value = 'preserve';
      q('#wbI2IResizeModeSelect').disabled = true;
    });
    q('#wbI2IResizeManualBtn').addEventListener('click', () => {
      q('#wbI2IResizeManualBtn').classList.add('is-active');
      q('#wbI2IResizeAutoBtn').classList.remove('is-active');
      q('#wbI2IResizeModeSelect').disabled = false;
    });

    q('#wbI2ISampAutoBtn').addEventListener('click', () => {
      q('#wbI2ISampAutoBtn').classList.add('is-active');
      q('#wbI2ISampManualBtn').classList.remove('is-active');
      ['#wbI2ISamplerSelect', '#wbI2ISchedulerSelect', '#wbI2IStepsInput', '#wbI2ICfgInput'].forEach(sel => { q(sel).disabled = true; });
      syncPurposeAndSampling();
    });
    q('#wbI2ISampManualBtn').addEventListener('click', () => {
      q('#wbI2ISampManualBtn').classList.add('is-active');
      q('#wbI2ISampAutoBtn').classList.remove('is-active');
      ['#wbI2ISamplerSelect', '#wbI2ISchedulerSelect', '#wbI2IStepsInput', '#wbI2ICfgInput'].forEach(sel => { q(sel).disabled = false; });
    });
    q('#wbI2ICfgInput').addEventListener('input', () => {
      const cfgVal = Number(q('#wbI2ICfgInput').value) || 1;
      const negNote = q('#wbI2INegNote');
      const negBadge = q('#wbI2INegBadge');
      const isCfgOne = Math.abs(cfgVal - 1) <= 0.01;
      negNote.hidden = true;
      negNote.textContent = '지금 설정은 유도 강도(CFG)가 1이라 네거티브를 거의 읽지 않습니다.';
      if (negBadge) negBadge.hidden = !isCfgOne;
    });

    q('#wbI2IRefinerOffBtn').addEventListener('click', () => {
      q('#wbI2IRefinerOffBtn').classList.add('is-active');
      q('#wbI2IRefinerOnBtn').classList.remove('is-active');
      refinerSelect.disabled = true;
      q('#wbI2IRefinerSwitch').disabled = true;
    });
    q('#wbI2IRefinerOnBtn').addEventListener('click', () => {
      q('#wbI2IRefinerOnBtn').classList.add('is-active');
      q('#wbI2IRefinerOffBtn').classList.remove('is-active');
      refinerSelect.disabled = false;
      q('#wbI2IRefinerSwitch').disabled = false;
    });

    q('#wbI2IDynOffBtn').addEventListener('click', () => {
      q('#wbI2IDynOffBtn').classList.add('is-active');
      q('#wbI2IDynOnBtn').classList.remove('is-active');
    });
    q('#wbI2IDynOnBtn').addEventListener('click', () => {
      q('#wbI2IDynOnBtn').classList.add('is-active');
      q('#wbI2IDynOffBtn').classList.remove('is-active');
    });

    if (typeof wbApi()?.onImg2ImgProgress === 'function') {
      unsubProgress = wbApi().onImg2ImgProgress(p => {
        if (!p) return;
        progressEl.hidden = false;
        if (typeof p.percent === 'number') progressEl.value = Math.max(0, Math.min(100, p.percent));
        if (p.message) statusText.textContent = p.message;
      });
    }

    const executeRun = async (overrideDenoise = null) => {
      if (busy) return;
      if (!sourceItem) { toast('먼저 바꿀 그림을 선택해 주세요.'); return; }
      const purpose = getPurpose();
      const erase = isEraseMode();
      const chgTrim = changePromptEl.value.trim();

      if (!erase) {
        const autoTranslateEnabled = Boolean(q('#wbI2IAutoTranslateChk')?.checked);
        const needAutoTranslate = autoTranslateEnabled && (
          (Img2Img.hasKorean(chgTrim) && chgTrim !== lastTranslatedChange) ||
          Img2Img.hasKorean(sendPromptEl.value) ||
          (Img2Img.hasKorean(origPromptEl.value) && !sendPromptDirty)
        );
        if (needAutoTranslate) {
          const translatedOk = await translateAndComposePrompt();
          if (!translatedOk) return;
        }
      }

      const mInfo = selectedModelInfo();
      let prompt = (sendPromptEl.value || (purpose === 'inpaint' ? Img2Img.styleOf(origPromptEl.value) : origPromptEl.value) || '').trim();
      if (erase && !prompt) {
        prompt = Img2Img.styleOf(origPromptEl.value) || 'high quality, seamless natural texture';
      }
      if (!prompt) {
        toast('원래 설명 또는 보낼 프롬프트를 입력해 주세요.');
        origPromptEl.focus();
        return;
      }
      if (Img2Img.hasKorean(prompt)) {
        statusText.textContent = '프롬프트에 한글이 남아 있습니다. 영문으로 변환한 뒤 다시 실행해 주세요.';
        toast('프롬프트에 한글이 남아 있습니다.');
        return;
      }

      let maskDataUrl = '';
      if (purpose === 'inpaint') {
        if (q('#wbI2IInpaintInvert').checked && !erase) {
          // If invert is on, ensure there's painted figure mask
          maskDataUrl = exportMaskDataUrl();
        } else {
          maskDataUrl = exportMaskDataUrl();
        }
        if (!maskDataUrl) {
          toast('바꿀 부분을 먼저 붓이나 요술봉·인물 선택으로 칠해 주세요.');
          return;
        }
      }

      if (overrideDenoise !== null) {
        strengthByUser = true;
        denoiseNum.value = overrideDenoise.toFixed(2);
        denoiseRange.value = String(overrideDenoise.toFixed(2));
      }

      setBusy(true);
      progressEl.hidden = false;
      progressEl.value = 3;
      statusText.textContent = 'ComfyUI img2img 작업을 준비하는 중…';
      try {
        const seedRaw = String(q('#wbI2ISeedInput').value || '').trim();
        const seedVal = seedRaw === '' || Number(seedRaw) < 0 ? null : Number(seedRaw);
        const res = await wbApi().img2imgRun({
          imagePath: sourceItem.path && !sourceItem.dataUrl ? sourceItem.path : '',
          dataUrl: sourceItem.dataUrl || (sourceItem.path ? '' : await itemToDataUrl(sourceItem)),
          maskDataUrl,
          eraseMode: erase,
          maskedContent: isInpaintAuto() ? 'original' : q('#wbI2IMaskedContent').value,
          inpaintArea: isInpaintAuto() ? 'only_masked' : q('#wbI2IInpaintArea').value,
          inpaintPadding: isInpaintAuto() ? 0 : (Number(q('#wbI2IInpaintPadding').value) || 0),
          inpaintInvert: isInpaintAuto() ? false : (!erase && Boolean(q('#wbI2IInpaintInvert').checked)),
          softInpainting: isInpaintAuto() ? false : Boolean(q('#wbI2ISoftInpainting').checked),
          maskBlur: isInpaintAuto() ? 8 : (Number(q('#wbI2IMaskBlur').value) || 8),
          origWidth: sourceItem.width,
          origHeight: sourceItem.height,
          purpose,
          modelName: mInfo.name,
          family: mInfo.family,
          sizeChoice: getSizeChoice(),
          upscaleMode: getUpscaleMode(),
          upscaler: upscalerSelect.value || '',
          hiresDenoise: Number(q('#wbI2IHiresDenoise').value) || 0.35,
          hiresSteps: Number(q('#wbI2IHiresSteps').value) || 0,
          originalPrompt: origPromptEl.value.trim(),
          prompt,
          negative: negativeEl.value.trim(),
          denoise: Number(denoiseNum.value) || 0.4,
          resizeMode: isResizeAuto() ? 'preserve' : q('#wbI2IResizeModeSelect').value,
          samplingAuto: isSamplingAuto(),
          sampler: q('#wbI2ISamplerSelect').value,
          scheduler: q('#wbI2ISchedulerSelect').value,
          steps: Number(q('#wbI2IStepsInput').value) || 30,
          cfg: Number(q('#wbI2ICfgInput').value) || 3.5,
          seed: seedVal,
          randomSeed: seedVal === null,
          refinerEnabled: isRefinerOn(),
          refinerModel: isRefinerOn() ? (refinerSelect.value || '') : '',
          refinerSwitch: Number(q('#wbI2IRefinerSwitch').value) || 0.8,
          dynamicPrompts: isDynamicOn()
        });
        resultItem = {
          path: res.path,
          url: res.url,
          dataUrl: res.dataUrl || '',
          name: res.name,
          width: res.width,
          height: res.height,
          seed: res.seed,
          denoise: res.denoise
        };
        resImg.src = res.dataUrl || res.url;
        resImg.hidden = false;
        resEmpty.hidden = true;
        progressEl.hidden = true;
        statusText.textContent = `다 그렸습니다 · ${res.name} (${res.width}×${res.height}) · seed ${res.seed} · ${(res.durationMs / 1000).toFixed(1)}s`;
        await hooks().loadGallery?.();
      } catch (err) {
        progressEl.hidden = true;
        statusText.textContent = /aborted|중단|취소/i.test(String(err.message || err))
          ? 'img2img 작업이 취소되었습니다.'
          : `그리지 못했습니다: ${err.message || err}`;
      } finally {
        setBusy(false);
      }
    };

    q('#wbI2IRunBtn').addEventListener('click', () => executeRun(null));
    q('#wbI2ICancelBtn').addEventListener('click', () => wbApi()?.img2imgCancel?.());
    q('#wbI2ILessBtn').addEventListener('click', () => {
      const cur = Number(denoiseNum.value) || 0.4;
      executeRun(Math.max(0.10, Number((cur - 0.10).toFixed(2))));
    });
    q('#wbI2IMoreBtn').addEventListener('click', () => {
      const cur = Number(denoiseNum.value) || 0.4;
      executeRun(Math.min(0.95, Number((cur + 0.10).toFixed(2))));
    });
    q('#wbI2ISaveBtn').addEventListener('click', async () => {
      if (!resultItem) return;
      try {
        const saved = await wbApi().saveDerived({
          dataUrl: resultItem.dataUrl || await itemToDataUrl(resultItem),
          sourcePath: resultItem.path || sourceItem?.path || '',
          suffix: 'img2img',
          keepMetadata: true,
          saveAs: true
        });
        if (!saved?.canceled) {
          toast(`저장했습니다: ${saved.name}`);
          await hooks().loadGallery?.();
        }
      } catch (err) {
        toast(`저장 실패: ${err.message || err}`);
      }
    });
    q('#wbI2IReuseBtn').addEventListener('click', async () => {
      if (!resultItem) return;
      await loadSource({ ...resultItem }, { keepPrompts: true });
      toast('결과 그림을 불러왔습니다. 이어서 수정할 수 있습니다.');
    });
    q('#wbI2IUpscaleBtn').addEventListener('click', () => {
      if (!resultItem) return;
      openUpscaleDialog(resultItem);
    });
    q('#wbI2IComparePeekBtn').addEventListener('pointerdown', () => {
      if (sourceItem && resultItem) resImg.src = sourceItem.dataUrl || sourceItem.url;
    });
    const restoreResultImg = () => {
      if (resultItem) resImg.src = resultItem.dataUrl || resultItem.url;
    };
    q('#wbI2IComparePeekBtn').addEventListener('pointerup', restoreResultImg);
    q('#wbI2IComparePeekBtn').addEventListener('pointerleave', restoreResultImg);
    q('#wbI2ISendCompareBtn').addEventListener('click', () => {
      if (!sourceItem || !resultItem) return;
      dlg.close();
      setCompareSlot('A', sourceItem);
      setCompareSlot('B', resultItem);
      hooks().setCreatorTab?.('meta');
      switchMetaSubMode('compare');
    });

    dlg.showModal();

    const applyFallbackCatalog = () => {
      catalogModels = [
        { name: 'moss_image_sft_int8_convrot.safetensors', label: 'moss_image_sft_int8_convrot.safetensors (MOSS)', family: 'moss' },
        { name: 'anima-base-v1.0.safetensors', label: 'anima-base-v1.0.safetensors (Anima)', family: 'anima' }
      ];
      modelSelect.textContent = '';
      for (const m of catalogModels) {
        const opt = document.createElement('option');
        opt.value = m.name;
        opt.textContent = m.label;
        opt.dataset.family = m.family;
        modelSelect.append(opt);
      }
      upscalerSelect.textContent = '';
      const upOpt = document.createElement('option');
      upOpt.value = '';
      upOpt.textContent = '기본 Lanczos 확대';
      upscalerSelect.append(upOpt);
    };

    const pickDefaultModelForSource = () => {
      if (userPickedModel || !sourceItem || !modelSelect.options.length) return;
      const hint = String(sourceItem.name || sourceItem.path || '').toLowerCase();
      let wantFamily = '';
      if (/^anima/i.test(hint)) wantFamily = 'anima';
      else if (/^moss/i.test(hint)) wantFamily = 'moss';
      else if (/^(qwen|noctq)/i.test(hint)) wantFamily = 'qwen';
      else if (/^(real|fine|krea)/i.test(hint)) wantFamily = 'real';
      else if ((origPromptEl.value.match(/,/g) || []).length >= 5) wantFamily = 'anima';
      if (!wantFamily) return;
      const match = Array.from(modelSelect.options).find(o => o.dataset.family === wantFamily);
      if (match) modelSelect.value = match.value;
    };

    try {
      const catalog = await wbApi().img2imgCatalog();
      if (!catalog?.ok) throw new Error(catalog?.error || '모델 목록 응답이 올바르지 않습니다.');
      catalogModels = Array.isArray(catalog.models) ? catalog.models : [];
      modelSelect.textContent = '';
      for (const m of catalogModels) {
        const opt = document.createElement('option');
        opt.value = m.name;
        opt.textContent = m.label || m.name;
        opt.dataset.family = m.family;
        modelSelect.append(opt);
      }
      if (!modelSelect.options.length) applyFallbackCatalog();
      upscalerSelect.textContent = '';
      for (const u of (catalog.upscalers || [])) {
        const opt = document.createElement('option');
        opt.value = u.name;
        opt.textContent = u.name;
        upscalerSelect.append(opt);
      }
      if (!upscalerSelect.options.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '기본 Lanczos 확대';
        upscalerSelect.append(opt);
      }
    } catch (err) {
      applyFallbackCatalog();
      statusText.textContent = `모델 목록 불러오기 실패 (기본 목록 사용): ${err?.message || err}`;
    }

    if (initialItem) await loadSource(initialItem);
    pickDefaultModelForSource();
    syncPurposeAndSampling();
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
    openImg2ImgStudio,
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
