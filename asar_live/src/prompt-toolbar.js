'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaPromptToolbar = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const TARGET_FIELDS = [
    { id: 'creatorAnimaPrompt', kind: 'anima', label: 'Anima', negativeId: 'creatorAnimaNegative' },
    { id: 'creatorAnimaImagePrompt', kind: 'anima', label: 'Anima I2I', negativeId: 'creatorAnimaNegative' },
    { id: 'creatorMossPrompt', kind: 'moss', label: 'MOSS', negativeId: 'creatorMossNegative' },
    { id: 'creatorRealPrompt', kind: 'real', label: 'Real', negativeId: 'fineNegativePrompt' },
    { id: 'creatorQwenPrompt', kind: 'qwen', label: 'Qwen', negativeId: 'creatorQwenNegative' },
    { id: 'creatorMingPrompt', kind: 'ming', label: 'Ming', negativeId: 'creatorMingNegative' }
  ];

  const KIND_LABELS = {
    anima: 'Anima',
    moss: 'MOSS',
    real: 'Real',
    qwen: 'Qwen',
    ming: 'Ming'
  };

  function suggestFavoriteName(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '새 프롬프트';
    const first = clean.split(/[,;\n]/)[0].trim();
    return (first || clean).slice(0, 32);
  }

  function insertTextAtCaret(field, snippet) {
    if (!field) return;
    const val = String(field.value || '');
    const start = typeof field.selectionStart === 'number' ? field.selectionStart : val.length;
    const end = typeof field.selectionEnd === 'number' ? field.selectionEnd : val.length;
    const before = val.slice(0, start);
    const after = val.slice(end);
    const needsLeadSpace = before && !/[\s,(]$/.test(before) ? ', ' : '';
    const needsTrail = after && !/^[\s,)]/.test(after) ? ', ' : '';
    const insert = `${needsLeadSpace}${snippet}${needsTrail}`;
    if (typeof field.setRangeText === 'function') {
      field.setRangeText(insert, start, end, 'end');
    } else {
      field.value = before + insert + after;
    }
    const nextPos = start + insert.length;
    try {
      field.focus({ preventScroll: true });
      field.setSelectionRange(nextPos, nextPos);
    } catch {}
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function init(options = {}) {
    if (typeof document === 'undefined') return null;
    const api = options.api || (typeof window !== 'undefined' ? window.gemma : null);
    if (!api) return null;
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};
    const onWildcardsChanged = typeof options.onWildcardsChanged === 'function' ? options.onWildcardsChanged : () => {};
    const getSourceForField = typeof options.getSourceForField === 'function' ? options.getSourceForField : null;
    const applyLoadedFavorite = typeof options.applyLoadedFavorite === 'function' ? options.applyLoadedFavorite : null;

    let activePopover = null;
    let currentModalField = null;
    let wcItems = [];
    let selectedWcName = '';

    // 1. Shared Popover Host (for ★ 저장 & ★ 불러오기)
    let popover = document.getElementById('gsPromptToolbarPopover');
    if (!popover) {
      popover = document.createElement('div');
      popover.id = 'gsPromptToolbarPopover';
      popover.className = 'gs-fav-popover';
      popover.hidden = true;
      document.body.appendChild(popover);
    }

    function closePopover() {
      popover.hidden = true;
      popover.textContent = '';
      activePopover = null;
    }

    function positionPopover(anchorBtn) {
      const rect = anchorBtn.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 16);
      popover.style.width = `${width}px`;
      const popH = Math.min(380, popover.offsetHeight || 260);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      let top = rect.bottom + 6;
      if (top + popH > window.innerHeight - 10 && rect.top - popH - 6 >= 8) {
        top = rect.top - popH - 6;
      }
      popover.style.left = `${Math.round(left)}px`;
      popover.style.top = `${Math.round(Math.max(8, top))}px`;
    }

    // 2. Wildcard Manager Modal
    let modal = document.getElementById('gsWildcardModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'gsWildcardModal';
      modal.className = 'gs-wc-modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '와일드카드 & Dynamic Prompts 관리');
      modal.hidden = true;
      modal.innerHTML = `
        <div class="gs-wc-modal">
          <div class="gs-wc-head">
            <div>
              <strong>와일드카드 · Dynamic Prompts</strong>
              <small><code>{A|B|C}</code> · <code>{2$$A|B|C}</code> · <code>{3::A|1::B}</code> · <code>__파일명__</code> 치환을 지원합니다.</small>
            </div>
            <button type="button" class="gs-wc-close" aria-label="닫기">×</button>
          </div>
          <div class="gs-wc-body">
            <aside class="gs-wc-sidebar">
              <div class="gs-wc-new-row">
                <input type="text" id="gsWcNewName" placeholder="새 파일 (예: hair_color)" aria-label="새 와일드카드 이름">
                <button type="button" id="gsWcNewBtn">추가</button>
              </div>
              <div id="gsWcList" class="gs-wc-list" role="listbox" aria-label="와일드카드 목록"></div>
              <button type="button" id="gsWcOpenFolderBtn" class="gs-wc-folder-btn">📂 와일드카드 폴더 열기</button>
            </aside>
            <div class="gs-wc-editor-pane">
              <div class="gs-wc-editor-bar">
                <strong id="gsWcSelectedTitle">선택된 파일 없음</strong>
                <div class="gs-wc-editor-actions">
                  <button type="button" id="gsWcInsertBtn" disabled>프롬프트에 __이름__ 삽입</button>
                  <button type="button" id="gsWcSaveBtn" disabled>저장</button>
                  <button type="button" id="gsWcDeleteBtn" class="danger" disabled>삭제</button>
                </div>
              </div>
              <textarea id="gsWcContent" rows="11" placeholder="한 줄에 하나씩 후보 태그를 입력하세요. #으로 시작하는 줄은 주석으로 무시됩니다." spellcheck="false"></textarea>
              <div class="gs-wc-preview-box">
                <div class="gs-wc-preview-head">
                  <span>실시간 치환 미리보기</span>
                  <button type="button" id="gsWcPreviewBtn">🎲 현재 프롬프트 미리보기 뽑기</button>
                </div>
                <pre id="gsWcPreviewOutput">미리보기 버튼을 누르면 현재 프롬프트의 {선택}과 __와일드카드__ 치환 결과를 확인할 수 있습니다.</pre>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    const wcListEl = modal.querySelector('#gsWcList');
    const wcNewNameEl = modal.querySelector('#gsWcNewName');
    const wcSelectedTitleEl = modal.querySelector('#gsWcSelectedTitle');
    const wcContentEl = modal.querySelector('#gsWcContent');
    const wcInsertBtn = modal.querySelector('#gsWcInsertBtn');
    const wcSaveBtn = modal.querySelector('#gsWcSaveBtn');
    const wcDeleteBtn = modal.querySelector('#gsWcDeleteBtn');
    const wcPreviewOutputEl = modal.querySelector('#gsWcPreviewOutput');

    function closeWildcardModal() {
      modal.hidden = true;
    }

    async function selectWildcard(name) {
      selectedWcName = String(name || '');
      wcSelectedTitleEl.textContent = selectedWcName ? `__${selectedWcName}__ (${selectedWcName}.txt)` : '선택된 파일 없음';
      wcInsertBtn.disabled = !selectedWcName;
      wcSaveBtn.disabled = !selectedWcName;
      wcDeleteBtn.disabled = !selectedWcName;
      renderWildcardList();
      if (!selectedWcName) {
        wcContentEl.value = '';
        return;
      }
      try {
        const res = await api.wildcards.read(selectedWcName);
        wcContentEl.value = String(res?.content || '');
      } catch (err) {
        wcContentEl.value = '';
        showToast(err?.message || '와일드카드 파일을 읽지 못했습니다.');
      }
    }

    function renderWildcardList() {
      wcListEl.textContent = '';
      if (!wcItems.length) {
        const empty = document.createElement('div');
        empty.className = 'gs-wc-empty';
        empty.textContent = '등록된 와일드카드가 없습니다.';
        wcListEl.appendChild(empty);
        return;
      }
      for (const item of wcItems) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gs-wc-list-item' + (item.name === selectedWcName ? ' is-active' : '');
        const label = document.createElement('strong');
        label.textContent = `__${item.name}__`;
        const meta = document.createElement('span');
        meta.textContent = `${Number(item.lines) || 0}줄`;
        btn.append(label, meta);
        btn.addEventListener('click', () => selectWildcard(item.name));
        wcListEl.appendChild(btn);
      }
    }

    async function refreshWildcardsList(preferName = '') {
      if (!api.wildcards?.list) return;
      const res = await api.wildcards.list();
      wcItems = Array.isArray(res?.items) ? res.items : [];
      const next = preferName && wcItems.some(i => i.name === preferName)
        ? preferName
        : (wcItems.some(i => i.name === selectedWcName) ? selectedWcName : (wcItems[0]?.name || ''));
      await selectWildcard(next);
    }

    async function openWildcardModal(field) {
      closePopover();
      currentModalField = field;
      modal.hidden = false;
      await refreshWildcardsList();
    }

    modal.querySelector('.gs-wc-close')?.addEventListener('click', closeWildcardModal);
    modal.addEventListener('mousedown', event => {
      if (event.target === modal) closeWildcardModal();
    });
    modal.querySelector('#gsWcNewBtn')?.addEventListener('click', async () => {
      const raw = String(wcNewNameEl.value || '').trim().replace(/^__+|__+$/g, '');
      if (!raw) return showToast('새 와일드카드 파일 이름을 입력해 주세요.');
      try {
        await api.wildcards.save({ name: raw, content: `# ${raw}\n` });
        wcNewNameEl.value = '';
        onWildcardsChanged();
        await refreshWildcardsList(raw);
        wcContentEl.focus();
        showToast(`__${raw}__ 파일을 만들었습니다.`);
      } catch (err) {
        showToast(err?.message || '와일드카드 파일 생성 실패');
      }
    });
    wcSaveBtn?.addEventListener('click', async () => {
      if (!selectedWcName) return;
      try {
        await api.wildcards.save({ name: selectedWcName, content: wcContentEl.value });
        onWildcardsChanged();
        await refreshWildcardsList(selectedWcName);
        showToast(`__${selectedWcName}__ 저장 완료`);
      } catch (err) {
        showToast(err?.message || '와일드카드 저장 실패');
      }
    });
    wcDeleteBtn?.addEventListener('click', async () => {
      if (!selectedWcName) return;
      const target = selectedWcName;
      try {
        await api.wildcards.remove(target);
        onWildcardsChanged();
        selectedWcName = '';
        await refreshWildcardsList();
        showToast(`__${target}__ 삭제 완료`);
      } catch (err) {
        showToast(err?.message || '와일드카드 삭제 실패');
      }
    });
    wcInsertBtn?.addEventListener('click', () => {
      if (!selectedWcName || !currentModalField) return;
      insertTextAtCaret(currentModalField, `__${selectedWcName}__`);
      closeWildcardModal();
      showToast(`__${selectedWcName}__ 삽입됨`);
    });
    modal.querySelector('#gsWcOpenFolderBtn')?.addEventListener('click', async () => {
      try {
        await api.wildcards.openFolder();
      } catch (err) {
        showToast(err?.message || '폴더 열기 실패');
      }
    });
    modal.querySelector('#gsWcPreviewBtn')?.addEventListener('click', async () => {
      const sample = String(currentModalField?.value || '').trim() || (selectedWcName ? `__${selectedWcName}__` : '{standing|sitting}, __expression__, __lighting__');
      try {
        const res = await api.wildcards.expand({ text: sample });
        const picksText = Array.isArray(res?.picks) && res.picks.length
          ? `\n\n[선택 내역]\n${res.picks.map(p => `• ${p.source} → ${p.chosen}`).join('\n')}`
          : '';
        const warnText = Array.isArray(res?.warnings) && res.warnings.length
          ? `\n\n[경고]\n${res.warnings.join('\n')}`
          : '';
        wcPreviewOutputEl.textContent = `${res?.text || sample}${picksText}${warnText}`;
      } catch (err) {
        wcPreviewOutputEl.textContent = `미리보기 실패: ${err?.message || err}`;
      }
    });

    // 3. Favorite Popovers
    async function openSavePopover(btn, cfg, textarea) {
      if (activePopover?.type === 'save' && activePopover.btn === btn) {
        closePopover();
        return;
      }
      const promptText = String(textarea.value || '').trim();
      const sourceText = getSourceForField ? String(getSourceForField(cfg.id, textarea) || '').trim() : '';
      const negativeEl = cfg.negativeId ? document.getElementById(cfg.negativeId) : null;
      const negativeText = negativeEl ? String(negativeEl.value || '').trim() : '';
      if (!promptText && !sourceText) {
        return showToast('저장할 프롬프트가 비어 있습니다.');
      }

      popover.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'gs-fav-save-form';

      const title = document.createElement('strong');
      title.textContent = `${cfg.label} 프롬프트 즐겨찾기 저장`;

      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 80;
      input.placeholder = '저장 이름 입력...';
      input.value = suggestFavoriteName(sourceText || promptText);

      const actions = document.createElement('div');
      actions.className = 'gs-fav-save-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.textContent = '취소';
      cancelBtn.addEventListener('click', closePopover);

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'is-primary';
      saveBtn.textContent = '저장';

      async function doSave() {
        const name = String(input.value || '').trim();
        if (!name) return showToast('이름을 입력해 주세요.');
        try {
          await api.promptFavorites.save({
            name,
            kind: cfg.kind,
            prompt: promptText || sourceText,
            source: sourceText,
            negative: negativeText
          });
          closePopover();
          showToast(`'${name}' 프롬프트를 저장했습니다.`);
        } catch (err) {
          showToast(err?.message || '즐겨찾기 저장 실패');
        }
      }

      saveBtn.addEventListener('click', doSave);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); doSave(); }
        if (e.key === 'Escape') { e.preventDefault(); closePopover(); }
      });

      actions.append(cancelBtn, saveBtn);
      wrap.append(title, input, actions);
      popover.appendChild(wrap);
      popover.hidden = false;
      activePopover = { type: 'save', btn };
      positionPopover(btn);
      input.focus();
      input.select();
    }

    async function openLoadPopover(btn, cfg, textarea) {
      if (activePopover?.type === 'load' && activePopover.btn === btn) {
        closePopover();
        return;
      }
      let items = [];
      try {
        const res = await api.promptFavorites.list();
        items = Array.isArray(res?.items) ? res.items : [];
      } catch (err) {
        return showToast(err?.message || '즐겨찾기 목록을 불러오지 못했습니다.');
      }

      popover.textContent = '';
      const head = document.createElement('div');
      head.className = 'gs-fav-list-head';
      const title = document.createElement('strong');
      title.textContent = `저장된 프롬프트 (${items.length})`;
      head.appendChild(title);

      let filterQuery = '';
      let showAllKinds = false;
      const filterInput = document.createElement('input');
      filterInput.type = 'search';
      filterInput.placeholder = '검색...';
      filterInput.className = 'gs-fav-search';

      const scopeToggle = document.createElement('button');
      scopeToggle.type = 'button';
      scopeToggle.className = 'gs-fav-scope-btn';
      scopeToggle.textContent = `${cfg.label}만`;

      const controls = document.createElement('div');
      controls.className = 'gs-fav-controls';
      controls.append(filterInput, scopeToggle);

      const listEl = document.createElement('div');
      listEl.className = 'gs-fav-items';

      function renderRows() {
        listEl.textContent = '';
        const filtered = items.filter(item => {
          if (!showAllKinds && String(item.kind || '').toLowerCase() !== cfg.kind) return false;
          if (!filterQuery) return true;
          const hay = `${item.name || ''} ${item.prompt || ''} ${item.source || ''}`.toLowerCase();
          return hay.includes(filterQuery);
        });
        if (!filtered.length) {
          const empty = document.createElement('div');
          empty.className = 'gs-fav-empty';
          empty.textContent = items.length ? '조건에 맞는 저장 프롬프트가 없습니다.' : '저장된 프롬프트가 없습니다. ★ 저장을 눌러 추가해 보세요.';
          listEl.appendChild(empty);
          return;
        }
        for (const item of filtered) {
          const row = document.createElement('div');
          row.className = 'gs-fav-item';

          const pickBtn = document.createElement('button');
          pickBtn.type = 'button';
          pickBtn.className = 'gs-fav-pick';
          const badge = document.createElement('span');
          badge.className = 'gs-fav-kind';
          badge.textContent = KIND_LABELS[item.kind] || item.kind || 'etc';
          const main = document.createElement('span');
          main.className = 'gs-fav-main';
          const nameEl = document.createElement('strong');
          nameEl.textContent = item.name;
          const subEl = document.createElement('small');
          subEl.textContent = String(item.source || item.prompt || '').slice(0, 80);
          main.append(nameEl, subEl);
          pickBtn.append(badge, main);

          pickBtn.addEventListener('click', () => {
            const textToApply = String(item.prompt || item.source || '');
            textarea.value = textToApply;
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
            textarea.dispatchEvent(new Event('change', { bubbles: true }));
            if (item.negative && cfg.negativeId) {
              const negEl = document.getElementById(cfg.negativeId);
              if (negEl) {
                negEl.value = item.negative;
                negEl.dispatchEvent(new Event('input', { bubbles: true }));
                negEl.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }
            if (applyLoadedFavorite) {
              applyLoadedFavorite(cfg, textarea, item);
            }
            closePopover();
            textarea.focus();
            showToast(`'${item.name}' 프롬프트를 불러왔습니다.`);
          });

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'gs-fav-del';
          delBtn.title = '즐겨찾기 삭제';
          delBtn.textContent = '×';
          delBtn.addEventListener('click', async e => {
            e.stopPropagation();
            try {
              const res = await api.promptFavorites.remove(item.id);
              items = Array.isArray(res?.items) ? res.items : items.filter(x => x.id !== item.id);
              title.textContent = `저장된 프롬프트 (${items.length})`;
              renderRows();
            } catch (err) {
              showToast(err?.message || '삭제 실패');
            }
          });

          row.append(pickBtn, delBtn);
          listEl.appendChild(row);
        }
      }

      filterInput.addEventListener('input', () => {
        filterQuery = String(filterInput.value || '').trim().toLowerCase();
        renderRows();
      });
      scopeToggle.addEventListener('click', () => {
        showAllKinds = !showAllKinds;
        scopeToggle.textContent = showAllKinds ? '전체 탭' : `${cfg.label}만`;
        renderRows();
      });

      const hasCurrentKind = items.some(i => String(i.kind || '').toLowerCase() === cfg.kind);
      if (!hasCurrentKind && items.length) {
        showAllKinds = true;
        scopeToggle.textContent = '전체 탭';
      }

      renderRows();
      popover.append(head, controls, listEl);
      popover.hidden = false;
      activePopover = { type: 'load', btn };
      positionPopover(btn);
    }

    // 4. Mount Toolbars on Target Prompt Textareas
    for (const cfg of TARGET_FIELDS) {
      const textarea = document.getElementById(cfg.id);
      if (!textarea) continue;
      const fieldLabel = textarea.closest('label.creator-field') || textarea.parentElement;
      if (!fieldLabel || fieldLabel.dataset.gsToolbarBound === '1') continue;
      fieldLabel.dataset.gsToolbarBound = '1';

      const bar = document.createElement('div');
      bar.className = 'gs-prompt-toolbar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', `${cfg.label} 프롬프트 도구`);
      bar.addEventListener('mousedown', e => e.stopPropagation());

      const setHoverHelp = (el, titleText, helpText) => {
        el.setAttribute('data-hover-help-title', titleText);
        el.setAttribute('data-hover-help', helpText);
      };

      const camBtn = document.createElement('button');
      camBtn.type = 'button';
      camBtn.className = 'gs-tb-btn';
      camBtn.textContent = '카메라 시점';
      setHoverHelp(
        camBtn,
        '카메라 시점 (SnapRef v3 호환)',
        '• 3D 구도를 드래그해 좌우 각도·상하 고도·거리·더치 앵글 태그를 자동 생성합니다.\n• 카메라 LoRA 없이 프롬프트 태그만 넣으므로 SnapRef v3와 충돌 없이 함께 사용할 수 있습니다.'
      );
      camBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
        if (typeof window !== 'undefined' && window.GemmaCameraViewpoint?.openModal) {
          window.GemmaCameraViewpoint.openModal({ field: textarea, showToast });
        } else {
          showToast('카메라 시점 모듈이 로드되지 않았습니다.');
        }
      });

      const poseBtn = document.createElement('button');
      poseBtn.type = 'button';
      poseBtn.className = 'gs-tb-btn gs-tb-pose-btn';
      const POSE_HELP = '• 서기·앉기·눕기·프레임 구도·시선·표정 카드를 보면서 클릭 한 번으로 프롬프트에 넣습니다.\n• 같은 분류 카드를 고르면 기존 태그를 자동으로 교체하며 커스텀 카드와 JSON 묶음도 지원합니다.';
      // Chosen cards go into the prompt at [생성] even when they are not in the box, so the
      // button always says how many are chosen and which.
      const refreshPoseBtn = () => {
        const browser = typeof window !== 'undefined' ? window.GemmaPoseBrowser : null;
        const summary = browser?.summaryForField && textarea.id ? browser.summaryForField(textarea.id) : { count: 0, items: [] };
        const label = document.createElement('span');
        label.textContent = '자세·구도';
        const nodes = [label];
        if (summary.count) {
          const count = document.createElement('span');
          count.className = 'gs-tb-count';
          count.textContent = String(summary.count);
          nodes.push(count);
        }
        poseBtn.replaceChildren(...nodes);
        poseBtn.classList.toggle('is-on', summary.count > 0);
        const lines = summary.items.map(item => `• ${item.categoryLabel}: ${item.title}`);
        setHoverHelp(
          poseBtn,
          summary.count ? `자세 · 구도 · 시선 · 표정 카드 (${summary.count}장 선택)` : '자세 · 구도 · 시선 · 표정 카드',
          summary.count
            ? `고른 카드\n${lines.join('\n')}\n프롬프트에 없으면 [생성] 때 다시 넣습니다. 빼려면 창에서 카드의 ×나 [선택 해제]를 누르세요.\n\n${POSE_HELP}`
            : POSE_HELP
        );
      };
      refreshPoseBtn();
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener(window.GemmaPoseBrowser?.SELECTION_EVENT || 'gs-pose-selection-changed', event => {
          if (!event?.detail?.fieldId || event.detail.fieldId === textarea.id) refreshPoseBtn();
        });
        // pose-browser.js may load after this file.
        if (!window.GemmaPoseBrowser && typeof setTimeout === 'function') setTimeout(refreshPoseBtn, 0);
      }
      poseBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
        if (typeof window !== 'undefined' && window.GemmaPoseBrowser?.openModal) {
          window.GemmaPoseBrowser.openModal({ field: textarea, showToast, api });
        } else {
          showToast('자세·구도 브라우저가 로드되지 않았습니다.');
        }
      });

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'gs-tb-btn';
      saveBtn.textContent = '★ 저장';
      setHoverHelp(
        saveBtn,
        '프롬프트 즐겨찾기 저장',
        '현재 프롬프트, 변환 전 원문, 네거티브 프롬프트를 이름을 붙여 저장해 두고 언제든 다시 불러옵니다.'
      );
      saveBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openSavePopover(saveBtn, cfg, textarea);
      });

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'gs-tb-btn';
      loadBtn.textContent = '★ 불러오기 ▾';
      setHoverHelp(
        loadBtn,
        '저장된 프롬프트 불러오기',
        '저장한 프롬프트 즐겨찾기를 탭별 또는 전체로 검색·선택해 입력창에 즉시 복원합니다.'
      );
      loadBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openLoadPopover(loadBtn, cfg, textarea);
      });

      const wcBtn = document.createElement('button');
      wcBtn.type = 'button';
      wcBtn.className = 'gs-tb-btn';
      wcBtn.textContent = '와일드카드';
      setHoverHelp(
        wcBtn,
        '와일드카드 & Dynamic Prompts',
        '• {A|B|C}, {2$$A|B|C}(중복 없이 N개), {3::A|1::B}(가중치), __파일명__ 치환을 지원합니다.\n• 입력창에 __ 를 입력하면 로컬 와일드카드 파일 목록이 자동완성됩니다.'
      );
      wcBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openWildcardModal(textarea);
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'gs-tb-btn';
      copyBtn.textContent = '📋 복사';
      setHoverHelp(
        copyBtn,
        '프롬프트 복사',
        '현재 입력된 프롬프트 전체를 클립보드로 즉시 복사합니다.'
      );
      copyBtn.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation();
        const text = String(textarea.value || '');
        if (!text.trim()) return showToast('복사할 프롬프트가 비어 있습니다.');
        try {
          if (api.copyPrompt) await api.copyPrompt(text);
          else if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
          showToast('프롬프트를 복사했습니다.');
        } catch (err) {
          showToast(err?.message || '복사에 실패했습니다.');
        }
      });

      bar.append(camBtn, poseBtn, saveBtn, loadBtn, wcBtn, copyBtn);

      const titleSpan = fieldLabel.querySelector(':scope > span:first-child');
      if (titleSpan && titleSpan.parentElement === fieldLabel) {
        fieldLabel.insertBefore(bar, titleSpan.nextSibling);
      } else {
        fieldLabel.insertBefore(bar, textarea);
      }
    }

    document.addEventListener('mousedown', event => {
      if (!popover.hidden && !popover.contains(event.target) && !event.target.closest('.gs-prompt-toolbar')) {
        closePopover();
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (!popover.hidden) closePopover();
        else if (!modal.hidden) closeWildcardModal();
      }
    });

    return {
      closePopover,
      openWildcardModal,
      closeWildcardModal
    };
  }

  return {
    TARGET_FIELDS,
    suggestFavoriteName,
    insertTextAtCaret,
    init
  };
});
