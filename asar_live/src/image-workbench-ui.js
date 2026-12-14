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
      const i2iBtn = el('button', 'creator-tab', '🎨 img2img');
      i2iBtn.type = 'button';
      i2iBtn.id = 'wbOpenImg2ImgTabBtn';
      i2iBtn.title = '그림으로 다시 그리기 스튜디오 열기';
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
          <h3>배경 지우기</h3>
          <button type="button" class="wb-btn" data-wb-close>✕</button>
        </header>
        <div class="wb-dialog-body">
          <div style="font-size:12px;opacity:0.86;">그림에서 인물·물건만 남기고 배경을 투명하게 만듭니다. 원본은 그대로 두고 새 PNG로 저장합니다.</div>
          <div class="wb-toolbar-row" style="justify-content:space-between;">
            <label style="font-size:12px;display:flex;align-items:center;gap:6px;">그림 종류
              <select id="wbBgModelKind" class="wb-select">
                <option value="anime">애니·일러스트</option>
              </select>
            </label>
            <div class="wb-toolbar-row" style="font-size:12px;">
              <span style="opacity:0.82;">결과 바탕</span>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="checker" checked> 체크무니</label>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="white"> 흰색</label>
              <label class="wb-pill-check"><input type="radio" name="wbBgStageColor" value="black"> 검은색</label>
            </div>
          </div>
          <div class="wb-toolbar-row">
            <label class="wb-pill-check"><input type="checkbox" id="wbBgTidy" checked> 희미하게 남은 배경 정리</label>
          </div>
          <div class="wb-bg-split">
            <div class="wb-bg-pane">
              <div class="wb-bg-pane-title">원본</div>
              <div class="wb-bg-stage" id="wbBgOrigStage">
                <img id="wbBgOrigImg" alt="원본 그림">
              </div>
            </div>
            <div class="wb-bg-pane">
              <div class="wb-bg-pane-title">결과 (휠 확대, 끌어서 이동)</div>
              <div class="wb-bg-stage checker" id="wbBgStage">
                <span id="wbBgHint" style="font-size:12px;opacity:0.82;">배경 지우기 준비 중…</span>
                <img id="wbBgPreviewImg" alt="배경 제거 결과" hidden>
              </div>
            </div>
          </div>
          <div style="font-size:11.5px;opacity:0.78;">체크무니 부분은 투명합니다. 저장한 그림에는 체크무니가 들어가지 않습니다. 머리카락과 흰 옷 주변을 확대해서 확인해 주세요. 결과가 아쉬우면 그림 종류를 바꿔 다시 해 보세요.</div>
          <div id="wbBgStatusText" style="font-size:12px;opacity:0.9;">모델 상태를 확인하는 중…</div>
          <button type="button" class="wb-btn wb-full-btn" id="wbBgTouchBtn" disabled>마스크 수정</button>
        </div>
        <footer class="wb-dialog-footer" style="justify-content:space-between;">
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn primary" id="wbBgRunBtn">배경 지우기</button>
            <button type="button" class="wb-btn" id="wbBgCancelBtn" disabled>취소</button>
            <button type="button" class="wb-btn" id="wbBgSaveBtn" disabled>투명 PNG로 저장</button>
          </div>
          <button type="button" class="wb-btn primary" data-wb-close>닫기</button>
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
  // IMG2IMG STUDIO (TAGCANVAS-INSPIRED COMFYUI WORKFLOW)
  // =========================================================================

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
        <header class="wb-dialog-header" style="gap:10px;">
          <div class="wb-toolbar-row" style="gap:12px;">
            <h3>img2img - 그림으로 다시 그리기</h3>
            <div class="wb-i2i-seg" role="tablist">
              <button type="button" id="wbI2IModeSimple" class="is-active">간단</button>
              <button type="button" id="wbI2IModeDetail">상세</button>
            </div>
          </div>
          <div class="wb-toolbar-row">
            <button type="button" class="wb-btn" id="wbI2IHelpBtn">? 도움말</button>
            <button type="button" class="wb-btn" data-wb-close>✕</button>
          </div>
        </header>
        <div class="wb-dialog-body" style="padding:12px 14px;">
          <div class="wb-i2i-grid">
            <div class="wb-i2i-left">
              <div id="wbI2IDetailIntro" style="font-size:11.5px;opacity:0.8;" hidden>
                ComfyUI 생성 설정을 아래에 더 보여 줍니다. 묶음마다 프로그램이 정하거나 직접 정합니다.
              </div>

              <section class="wb-i2i-section">
                <div class="wb-i2i-banner">
                  <span>▼ ① 바꿀 그림을 고르세요</span>
                  <span style="opacity:0.85;font-weight:400;" title="갤러리, 탐색기, 클립보드 이미지를 불러올 수 있습니다.">?</span>
                </div>
                <div class="wb-toolbar-row" style="justify-content:space-between;">
                  <span id="wbI2ISourceInfo" style="font-size:12px;opacity:0.9;word-break:break-all;">선택된 그림 없음</span>
                  <button type="button" class="wb-btn primary" id="wbI2IPickSourceBtn">다른 그림</button>
                </div>
              </section>

              <section class="wb-i2i-section">
                <div class="wb-i2i-banner">
                  <span>▼ ② 어떻게 바꿀지 고르세요</span>
                  <span style="opacity:0.85;font-weight:400;" title="목적에 맞춰 디노이즈·샘플러·크기 전략이 자동 조정됩니다.">?</span>
                </div>
                <div class="wb-toolbar-row" style="gap:10px;font-size:12px;">
                  <label class="wb-pill-check"><input type="radio" name="wbI2IPurpose" value="refine" checked> 다듬기</label>
                  <label class="wb-pill-check"><input type="radio" name="wbI2IPurpose" value="restyle"> 분위기·그림체 바꾸기</label>
                  <label class="wb-pill-check"><input type="radio" name="wbI2IPurpose" value="inpaint"> 부분 수정</label>
                  <label class="wb-pill-check"><input type="radio" name="wbI2IPurpose" value="reimagine"> 많이 바꾸기</label>
                </div>
                <div id="wbI2IPurposeDesc" style="font-size:11.5px;opacity:0.82;">구도와 모습을 최대한 유지하면서 다시 그립니다.</div>

                <label class="wb-field-label">
                  <span>그림 모델</span>
                  <select id="wbI2IModelSelect" class="wb-select">
                    <option value="">모델 목록을 불러오는 중…</option>
                  </select>
                </label>

                <div style="display:flex;flex-direction:column;gap:6px;" id="wbI2ISizeGroup">
                  <div class="wb-toolbar-row" style="gap:10px;font-size:12px;">
                    <span style="opacity:0.85;">결과 크기</span>
                    <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="orig"> 원래 크기</label>
                    <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="small"> 작은 크기</label>
                    <label class="wb-pill-check"><input type="radio" name="wbI2ISizeChoice" value="small_upscale" checked> 작은 크기 업스케일</label>
                  </div>
                  <div id="wbI2IUpscaleSubPanel" style="padding:8px 10px;border-radius:7px;background:rgba(255,255,255,0.04);display:flex;flex-direction:column;gap:6px;">
                    <div class="wb-toolbar-row" style="gap:10px;font-size:11.5px;">
                      <label class="wb-pill-check"><input type="radio" name="wbI2IUpscaleMode" value="hires" checked> 생성과 동시에 업스케일</label>
                      <label class="wb-pill-check"><input type="radio" name="wbI2IUpscaleMode" value="post"> 생성된 후 업스케일</label>
                    </div>
                    <label class="wb-field-label">
                      <span>업스케일러</span>
                      <select id="wbI2IUpscalerSelect" class="wb-select"></select>
                    </label>
                    <div class="wb-toolbar-row" id="wbI2IHiresRow" style="gap:10px;font-size:11.5px;">
                      <label>디노이즈 <input id="wbI2IHiresDenoise" class="wb-input" type="number" step="0.05" min="0.05" max="0.85" value="0.35" style="width:70px;"></label>
                      <label>스텝 (0=자동) <input id="wbI2IHiresSteps" class="wb-input" type="number" step="1" min="0" max="60" value="0" style="width:70px;"></label>
                    </div>
                  </div>
                  <div id="wbI2ISizeAdvisory" style="font-size:11.5px;opacity:0.78;"></div>
                </div>

                <div id="wbI2IInpaintTools" style="padding:8px 10px;border-radius:7px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);display:none;flex-direction:column;gap:6px;">
                  <div class="wb-toolbar-row" style="justify-content:space-between;font-size:12px;">
                    <strong>부분 수정 마스크 (오른쪽 위 그림에 직접 칠하기)</strong>
                    <div class="wb-toolbar-row">
                      <button type="button" class="wb-btn primary" id="wbI2IMaskPaintBtn">칠하기</button>
                      <button type="button" class="wb-btn" id="wbI2IMaskEraseBtn">지우개</button>
                      <button type="button" class="wb-btn" id="wbI2IMaskClearBtn">전체 지우기</button>
                    </div>
                  </div>
                  <div class="wb-toolbar-row" style="gap:12px;font-size:11.5px;">
                    <label>붓 크기 <input id="wbI2IMaskBrush" type="range" min="6" max="200" value="44"> <span id="wbI2IMaskBrushVal">44</span>px</label>
                    <label>흐림 <input id="wbI2IMaskBlur" class="wb-input" type="number" min="0" max="32" value="8" style="width:56px;"></label>
                  </div>
                </div>

                <label class="wb-field-label">
                  <span>원래 설명 (이 그림을 만들 때 쓴 프롬프트, 수정할 수 있습니다)</span>
                  <textarea id="wbI2IOrigPrompt" class="wb-textarea" rows="2" placeholder="원본 그림 설명이나 태그를 입력하거나 수정하세요"></textarea>
                </label>

                <div class="wb-field-label">
                  <div class="wb-toolbar-row" style="justify-content:space-between;">
                    <span>바꾸고 싶은 내용 (선택 — 보낼 프롬프트에 자동 반영)</span>
                    <button type="button" class="wb-btn" id="wbI2ITranslateBtn" style="padding:2px 8px;font-size:11px;">✨ AI 영문 변환</button>
                  </div>
                  <input id="wbI2IChangePrompt" class="wb-input" type="text" placeholder="예: 배경에 비가 옴, 조명 따뜻하게, 은발로 변경">
                  <small style="font-size:11px;opacity:0.74;">한글 입력 시 [✨ AI 영문 변환] 또는 [그리기]에서 모델 형식(태그/영문)에 맞게 자동 변환됩니다.</small>
                </div>

                <label class="wb-field-label">
                  <span>보낼 프롬프트 (그릴 때 만들어집니다, 수정할 수 있습니다)</span>
                  <textarea id="wbI2ISendPrompt" class="wb-textarea" rows="3" placeholder="ComfyUI로 전송할 최종 프롬프트"></textarea>
                </label>

                <div class="wb-field-label">
                  <span>변화 정도 (원본에서 얼마나 벗어나 다시 그릴지)</span>
                  <div class="wb-toolbar-row" style="gap:8px;">
                    <input id="wbI2IDenoiseRange" type="range" min="0.05" max="1.0" step="0.01" value="0.40" style="flex:1;">
                    <input id="wbI2IDenoiseNum" class="wb-input" type="number" min="0.05" max="1.0" step="0.01" value="0.40" style="width:74px;">
                    <span id="wbI2IDenoiseRec" style="font-size:11.5px;opacity:0.8;">권장 0.30~0.50</span>
                  </div>
                </div>

                <label class="wb-field-label">
                  <span>피하고 싶은 것 (네거티브)</span>
                  <textarea id="wbI2INegative" class="wb-textarea" rows="2" placeholder="제외하고 싶은 요소 (선택)"></textarea>
                </label>
              </section>

              <section class="wb-i2i-section" id="wbI2IDetailSection" hidden>
                <strong style="font-size:13px;">상세 설정</strong>
                <div style="font-size:11px;opacity:0.78;">[프로그램이 정하기]면 고른 모델과 바꿀 내용에 맞춰 자동 설정합니다. [직접 정하기]를 누르면 직접 고릅니다.</div>

                <div class="wb-toolbar-row" style="justify-content:space-between;">
                  <strong style="font-size:12px;">크기 맞추기 (Resize mode)</strong>
                  <div class="wb-i2i-seg">
                    <button type="button" id="wbI2IResizeAutoBtn" class="is-active">프로그램이 정하기</button>
                    <button type="button" id="wbI2IResizeManualBtn">직접 정하기</button>
                  </div>
                </div>
                <label class="wb-field-label">
                  <span>맞추는 방법</span>
                  <select id="wbI2IResizeModeSelect" class="wb-select" disabled>
                    <option value="preserve">비율 지키기 (Preserve aspect ratio)</option>
                    <option value="crop">가운데 맞춰 자르기 (Crop and resize)</option>
                  </select>
                </label>

                <div class="wb-toolbar-row" style="justify-content:space-between;margin-top:4px;">
                  <strong style="font-size:12px;">샘플링 (Sampling)</strong>
                  <div class="wb-i2i-seg">
                    <button type="button" id="wbI2ISampAutoBtn" class="is-active">프로그램이 정하기</button>
                    <button type="button" id="wbI2ISampManualBtn">직접 정하기</button>
                  </div>
                </div>
                <div class="wb-field-grid">
                  <label class="wb-field-label">
                    <span>샘플링 방법 (Sampler)</span>
                    <select id="wbI2ISamplerSelect" class="wb-select" disabled>
                      <option value="euler">euler</option>
                      <option value="er_sde">er_sde</option>
                      <option value="dpmpp_2m">dpmpp_2m</option>
                      <option value="dpmpp_2m_sde">dpmpp_2m_sde</option>
                      <option value="res_multistep">res_multistep</option>
                    </select>
                  </label>
                  <label class="wb-field-label">
                    <span>노이즈 일정 (Scheduler)</span>
                    <select id="wbI2ISchedulerSelect" class="wb-select" disabled>
                      <option value="simple">simple</option>
                      <option value="sgm_uniform">sgm_uniform</option>
                      <option value="normal">normal</option>
                      <option value="karras">karras</option>
                      <option value="beta">beta</option>
                    </select>
                  </label>
                  <label class="wb-field-label">
                    <span>스텝 (Steps)</span>
                    <input id="wbI2IStepsInput" class="wb-input" type="number" min="1" max="100" value="30" disabled>
                  </label>
                  <label class="wb-field-label">
                    <span>CFG</span>
                    <input id="wbI2ICfgInput" class="wb-input" type="number" min="1" max="15" step="0.5" value="3.5" disabled>
                  </label>
                </div>
                <label class="wb-field-label">
                  <span>시드 (Seed · -1 또는 비우면 매번 랜덤)</span>
                  <input id="wbI2ISeedInput" class="wb-input" type="number" placeholder="-1 (랜덤)">
                </label>
              </section>
            </div>

            <div class="wb-i2i-right">
              <div class="wb-i2i-pane">
                <div class="wb-i2i-pane-head">
                  <span>불러온 그림</span>
                  <span id="wbI2ISourceBadge" style="font-size:11px;opacity:0.78;">드래그·붙여넣기 가능</span>
                </div>
                <div class="wb-i2i-pane-body" id="wbI2ISourceStage">
                  <span id="wbI2ISourceEmpty" style="font-size:12px;opacity:0.75;">왼쪽에서 그림을 선택하거나 여기에 끌어다 놓으세요</span>
                  <div id="wbI2IImgWrap" style="position:relative;display:none;max-width:100%;max-height:100%;">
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

              <div id="wbI2IStatusText" style="font-size:12px;opacity:0.88;">이 그림에는 생성 정보가 없습니다. 어떤 그림인지 직접 적어 주세요.</div>
              <progress id="wbI2IProgress" value="0" max="100" hidden style="width:100%;height:6px;"></progress>

              <div class="wb-i2i-footer-btns">
                <button type="button" class="wb-btn primary" id="wbI2IRunBtn">그리기</button>
                <button type="button" class="wb-btn" id="wbI2ICancelBtn" disabled>취소</button>
                <button type="button" class="wb-btn" id="wbI2ILessBtn" disabled>덜 바뀌게 다시</button>
                <button type="button" class="wb-btn" id="wbI2IMoreBtn" disabled>더 바뀌게 다시</button>
                <button type="button" class="wb-btn" id="wbI2ISaveBtn" disabled>새 파일로 저장</button>
                <button type="button" class="wb-btn" id="wbI2IReuseBtn" disabled>이 결과를 다시 수정</button>
                <button type="button" class="wb-btn" id="wbI2IUpscaleBtn" disabled>업스케일로 보내기</button>
                <button type="button" class="wb-btn" data-wb-close>닫기</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.append(dlg);

    let sourceItem = null;
    let resultItem = null;
    let sendPromptDirty = false;
    let lastTranslatedChange = '';
    let userPickedModel = false;
    let translatingPrompt = false;
    let busy = false;
    let maskTool = 'paint';
    let hasPaintedMask = false;
    let unsubProgress = null;

    const cleanup = () => {
      if (unsubProgress) { unsubProgress(); unsubProgress = null; }
      if (busy) wbApi()?.img2imgCancel?.().catch?.(() => {});
    };
    dlg.addEventListener('close', cleanup);
    dlg.querySelectorAll('[data-wb-close]').forEach(b => b.addEventListener('click', () => dlg.close()));

    const q = sel => dlg.querySelector(sel);
    const modelSelect = q('#wbI2IModelSelect');
    const upscalerSelect = q('#wbI2IUpscalerSelect');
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
    const getSizeChoice = () => q('input[name="wbI2ISizeChoice"]:checked')?.value || 'small_upscale';
    const getUpscaleMode = () => q('input[name="wbI2IUpscaleMode"]:checked')?.value || 'hires';
    const isResizeAuto = () => q('#wbI2IResizeAutoBtn').classList.contains('is-active');
    const isSamplingAuto = () => q('#wbI2ISampAutoBtn').classList.contains('is-active');

    const selectedModelInfo = () => {
      const opt = modelSelect.selectedOptions?.[0];
      return {
        name: modelSelect.value || '',
        family: opt?.dataset?.family || ''
      };
    };

    const syncSendPrompt = (force = false) => {
      if (sendPromptDirty && !force) return;
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const chg = changePromptEl.value.trim();
      const orig = origPromptEl.value.trim();
      if (chg && Img2Img.hasKorean(chg)) {
        sendPromptEl.value = orig;
        sendPromptEl.placeholder = '한글 수정 사항은 [✨ AI 영문 변환] 또는 [그리기] 시 영문으로 자동 변환됩니다.';
        return;
      }
      sendPromptEl.placeholder = 'ComfyUI로 전송할 최종 프롬프트';
      sendPromptEl.value = Img2Img.combinePrompts(chg, orig, meta.dialect);
    };

    const translateAndComposePrompt = async () => {
      if (translatingPrompt) return false;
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
          originalPrompt: origPrompt || (!changeReq ? '' : ''),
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
        if (translateBtn) translateBtn.disabled = false;
      }
    };

    const syncPurposeAndSampling = () => {
      const purpose = getPurpose();
      const mInfo = selectedModelInfo();
      const meta = Img2Img.detectModelFamily(mInfo.name, mInfo.family);
      const preset = Img2Img.purposePreset(purpose, meta.dialect);

      q('#wbI2IPurposeDesc').textContent = preset.description;
      denoiseRange.value = String(preset.defaultDenoise.toFixed(2));
      denoiseNum.value = String(preset.defaultDenoise.toFixed(2));
      denoiseRec.textContent = `권장 ${preset.range[0].toFixed(2)}~${preset.range[1].toFixed(2)}`;

      if (isSamplingAuto()) {
        q('#wbI2ISamplerSelect').value = meta.sampler;
        q('#wbI2ISchedulerSelect').value = meta.scheduler;
        q('#wbI2IStepsInput').value = String(meta.steps);
        q('#wbI2ICfgInput').value = String(meta.cfg);
      }

      const isInpaint = purpose === 'inpaint';
      q('#wbI2IInpaintTools').style.display = isInpaint ? 'flex' : 'none';
      maskCanvas.style.display = isInpaint && sourceItem ? 'block' : 'none';
      q('#wbI2ISizeGroup').style.opacity = isInpaint ? '0.55' : '1';
      syncSizePlan();
      syncSendPrompt(false);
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
      q('#wbI2ISizeAdvisory').textContent = sourceItem ? plan.advisory : '그림을 고르면 계산된 출력 크기가 표시됩니다.';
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

    const clearMask = () => {
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      hasPaintedMask = false;
    };

    const exportMaskDataUrl = () => {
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

    const loadSource = async (item) => {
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
        srcImg.src = src;
        srcEmpty.hidden = true;
        imgWrap.style.display = 'inline-flex';
        maskCanvas.width = img.naturalWidth;
        maskCanvas.height = img.naturalHeight;
        clearMask();
        maskCanvas.style.display = getPurpose() === 'inpaint' ? 'block' : 'none';

        q('#wbI2ISourceInfo').textContent = `${sourceItem.name} · ${sourceItem.width}×${sourceItem.height}`;
        syncSizePlan();

        const embedded = await extractEmbeddedPrompt({ ...sourceItem, embeddedPrompt: item.embeddedPrompt || '' });
        if (embedded) {
          origPromptEl.value = embedded;
          sendPromptDirty = false;
          syncSendPrompt(true);
          statusText.textContent = '그림에서 원래 프롬프트를 불러왔습니다. 필요한 부분만 수정하고 [그리기]를 누르세요.';
        } else {
          origPromptEl.value = '';
          sendPromptDirty = false;
          syncSendPrompt(true);
          statusText.textContent = '이 그림에는 생성 정보가 없습니다. 어떤 그림인지 직접 적어 주세요.';
        }
      } catch (err) {
        toast(`그림 불러오기 실패: ${err.message || err}`);
      }
    };

    // Mask painting interaction
    let paintingMask = false;
    const paintMaskPt = (e) => {
      const rect = maskCanvas.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return;
      const x = ((e.clientX - rect.left) / rect.width) * maskCanvas.width;
      const y = ((e.clientY - rect.top) / rect.height) * maskCanvas.height;
      const brushCss = Number(q('#wbI2IMaskBrush').value) || 44;
      const radius = (brushCss / 2) * (maskCanvas.width / rect.width);
      maskCtx.save();
      maskCtx.globalCompositeOperation = maskTool === 'erase' ? 'destination-out' : 'source-over';
      maskCtx.fillStyle = 'rgba(239, 68, 68, 0.58)';
      maskCtx.beginPath();
      maskCtx.arc(x, y, Math.max(2, radius), 0, Math.PI * 2);
      maskCtx.fill();
      maskCtx.restore();
      if (maskTool === 'paint') hasPaintedMask = true;
    };
    maskCanvas.addEventListener('pointerdown', e => {
      if (getPurpose() !== 'inpaint') return;
      paintingMask = true;
      maskCanvas.setPointerCapture(e.pointerId);
      paintMaskPt(e);
    });
    maskCanvas.addEventListener('pointermove', e => {
      if (paintingMask) paintMaskPt(e);
    });
    maskCanvas.addEventListener('pointerup', () => { paintingMask = false; });

    q('#wbI2IMaskBrush').addEventListener('input', e => { q('#wbI2IMaskBrushVal').textContent = e.target.value; });
    q('#wbI2IMaskPaintBtn').addEventListener('click', () => {
      maskTool = 'paint';
      q('#wbI2IMaskPaintBtn').classList.add('primary');
      q('#wbI2IMaskEraseBtn').classList.remove('primary');
    });
    q('#wbI2IMaskEraseBtn').addEventListener('click', () => {
      maskTool = 'erase';
      q('#wbI2IMaskEraseBtn').classList.add('primary');
      q('#wbI2IMaskPaintBtn').classList.remove('primary');
    });
    q('#wbI2IMaskClearBtn').addEventListener('click', clearMask);

    // Drag & drop onto source pane
    const srcStage = q('#wbI2ISourceStage');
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

    q('#wbI2IModeSimple').addEventListener('click', () => {
      q('#wbI2IModeSimple').classList.add('is-active');
      q('#wbI2IModeDetail').classList.remove('is-active');
      q('#wbI2IDetailSection').hidden = true;
      q('#wbI2IDetailIntro').hidden = true;
    });
    q('#wbI2IModeDetail').addEventListener('click', () => {
      q('#wbI2IModeDetail').classList.add('is-active');
      q('#wbI2IModeSimple').classList.remove('is-active');
      q('#wbI2IDetailSection').hidden = false;
      q('#wbI2IDetailIntro').hidden = false;
    });

    q('#wbI2IHelpBtn').addEventListener('click', () => {
      toast('① 그림을 고르고 ② 다듬기·분위기 바꾸기·부분 수정·많이 바꾸기 중 하나를 선택한 뒤 [그리기]를 누르세요. [상세]에서 샘플러·스텝·시드까지 제어할 수 있습니다.');
    });

    dlg.querySelectorAll('input[name="wbI2IPurpose"]').forEach(r => r.addEventListener('change', syncPurposeAndSampling));
    dlg.querySelectorAll('input[name="wbI2ISizeChoice"]').forEach(r => r.addEventListener('change', syncSizePlan));
    dlg.querySelectorAll('input[name="wbI2IUpscaleMode"]').forEach(r => r.addEventListener('change', syncSizePlan));
    modelSelect.addEventListener('change', () => {
      userPickedModel = true;
      syncPurposeAndSampling();
    });

    origPromptEl.addEventListener('input', () => syncSendPrompt(false));
    changePromptEl.addEventListener('input', () => {
      if (changePromptEl.value.trim() !== lastTranslatedChange) {
        lastTranslatedChange = '';
        if (!sendPromptDirty) syncSendPrompt(false);
        else if (!Img2Img.hasKorean(changePromptEl.value)) syncSendPrompt(false);
      }
    });
    sendPromptEl.addEventListener('input', () => {
      sendPromptDirty = sendPromptEl.value.trim().length > 0;
    });
    q('#wbI2ITranslateBtn').addEventListener('click', translateAndComposePrompt);

    denoiseRange.addEventListener('input', () => { denoiseNum.value = Number(denoiseRange.value).toFixed(2); });
    denoiseNum.addEventListener('input', () => {
      const v = Math.max(0.05, Math.min(1.0, Number(denoiseNum.value) || 0.4));
      denoiseRange.value = String(v);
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
      ['#wbI2ISamplerSelect', '#wbI2ISchedulerSelect', '#wbI2IStepsInput', '#wbI2ICfgInput'].forEach(sel => {
        q(sel).disabled = true;
      });
      syncPurposeAndSampling();
    });
    q('#wbI2ISampManualBtn').addEventListener('click', () => {
      q('#wbI2ISampManualBtn').classList.add('is-active');
      q('#wbI2ISampAutoBtn').classList.remove('is-active');
      ['#wbI2ISamplerSelect', '#wbI2ISchedulerSelect', '#wbI2IStepsInput', '#wbI2ICfgInput'].forEach(sel => {
        q(sel).disabled = false;
      });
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
      const chgTrim = changePromptEl.value.trim();
      const needAutoTranslate =
        (Img2Img.hasKorean(chgTrim) && chgTrim !== lastTranslatedChange) ||
        Img2Img.hasKorean(sendPromptEl.value) ||
        (Img2Img.hasKorean(origPromptEl.value) && !sendPromptDirty) ||
        (chgTrim && !sendPromptDirty);
      if (needAutoTranslate) {
        const translatedOk = await translateAndComposePrompt();
        if (!translatedOk) return;
      }

      const purpose = getPurpose();
      const mInfo = selectedModelInfo();
      const prompt = (sendPromptEl.value || origPromptEl.value || '').trim();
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
        maskDataUrl = exportMaskDataUrl();
        if (!maskDataUrl) {
          toast('부분 수정을 위해 오른쪽 위 그림에 수정할 영역을 칠해 주세요.');
          return;
        }
      }
      if (overrideDenoise !== null) {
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
          prompt,
          negative: negativeEl.value.trim(),
          denoise: Number(denoiseNum.value) || 0.4,
          maskBlur: Number(q('#wbI2IMaskBlur').value) || 8,
          resizeMode: isResizeAuto() ? 'preserve' : q('#wbI2IResizeModeSelect').value,
          samplingAuto: isSamplingAuto(),
          sampler: q('#wbI2ISamplerSelect').value,
          scheduler: q('#wbI2ISchedulerSelect').value,
          steps: Number(q('#wbI2IStepsInput').value) || 30,
          cfg: Number(q('#wbI2ICfgInput').value) || 3.5,
          seed: seedVal,
          randomSeed: seedVal === null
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
        statusText.textContent = `완료: ${res.name} · ${res.width}×${res.height} · seed ${res.seed} · denoise ${res.denoise.toFixed(2)} (${(res.durationMs / 1000).toFixed(1)}s)`;
        await hooks().loadGallery?.();
      } catch (err) {
        progressEl.hidden = true;
        statusText.textContent = /aborted|중단|취소/i.test(String(err.message || err))
          ? 'img2img 작업이 취소되었습니다.'
          : `실패: ${err.message || err}`;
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
          toast(`저장되었습니다: ${saved.name}`);
          await hooks().loadGallery?.();
        }
      } catch (err) {
        toast(`저장 실패: ${err.message || err}`);
      }
    });
    q('#wbI2IReuseBtn').addEventListener('click', async () => {
      if (!resultItem) return;
      await loadSource({ ...resultItem, embeddedPrompt: sendPromptEl.value || origPromptEl.value });
      toast('생성된 결과를 새 원본으로 불러왔습니다.');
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
      modelSelect.textContent = '';
      for (const [val, lbl, fam] of [
        ['moss_image_sft_int8_convrot.safetensors', 'moss_image_sft_int8_convrot.safetensors (MOSS 기본)', 'moss'],
        ['anima-base-v1.0.safetensors', 'anima-base-v1.0.safetensors (Anima)', 'anima']
      ]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = lbl;
        opt.dataset.family = fam;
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
      modelSelect.textContent = '';
      for (const m of (catalog.models || [])) {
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
