'use strict';

// Pose / composition / gaze / expression card browser (TagCanvas Studio pose picker port).
// - 4 tabs, group dropdown, Korean-name/tag search, NSFW toggle, thumbnail grid.
// - Hovering a card shows it large on the right.
// - One card per selection slot (body pose + hand/holding card, 4 composition slots, gaze,
//   expression). Clicking a selected card clears it; double-click puts the selection in now.
// - The block goes after the leading quality tags, near the subject; the block inserted
//   earlier for the same field is replaced. Anima fields get tags, other models get the
//   card's natural English phrase.
// - Selected cards are also put back into the AI-converted prompt at generation time
//   (selectionForField + PoseCatalog.ensureFragmentsInPrompt in renderer.js).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaPoseBrowser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const STORE_PREFIX = 'gs.poseCards.sel.';
  const NSFW_KEY = 'gs.poseCards.nsfw';
  const LAST_TAB_KEY = 'gs.poseCards.lastTab';
  const SELECTION_EVENT = 'gs-pose-selection-changed';

  const TEXT = {
    reference: '자세/구도/시선/표정 카드는 이미지 모델에 따라 정확하게 생성되지 않을 수 있습니다. 참고용으로만 사용해 주세요.',
    choose: '자세·구도·시선·표정을 선택하세요. 카드를 두 번 누르면 바로 프롬프트에 들어가고, 고른 카드는 [생성]으로 만든 프롬프트에도 들어갑니다. 선택한 카드를 다시 누르면 해제되고, 넣은 문구도 프롬프트에서 빠집니다.',
    destinationTag: '품질 태그 다음, 인물 설명 근처에 태그로 추가합니다. 같은 자리의 이전 카드 문구는 교체합니다.',
    destinationNatural: '품질 문구 다음(없으면 첫 문장 뒤)에 영어 자연어 문구로 추가합니다. 같은 자리의 이전 카드 문구는 교체합니다.',
    hoverHint: '카드에 마우스를 올리면 여기에 크게 보입니다.',
    combination: '고른 자세와 맞지 않는 구도는 흐리게 보입니다.',
    help: [
      ['고르기', '위쪽 탭에서 자세·구도·시선·표정을 고르고 카드를 누릅니다. 자세 탭에서는 서기·앉기 같은 몸 자세 한 장과 손·팔·들기·동작 카드 한 장을 함께 고를 수 있습니다(예: 서기 + 우산 들기). 구도 탭에서는 구도·시점, 구도·화면, 구도·연출 묶음에서 한 장씩 고를 수 있고 NSFW 구도는 한 장만 고릅니다. 같은 자리의 다른 카드를 누르면 그 카드로 바뀝니다. 시선과 표정은 한 장씩 고릅니다.'],
      ['프롬프트에 넣기', 'Anima 칸에는 Danbooru 태그(공백 형식)로, Krea 2·MOSS·Qwen·Ming 칸에는 카드의 영어 자연어 문구로 넣습니다. 품질 태그 다음, 인물 설명 근처에 들어가며, 다시 넣으면 앞서 넣은 카드 문구만 바꾸고 직접 적은 문구는 지우지 않습니다. 넣은 문구를 직접 고치면 그 문구는 일반 글로 남습니다.'],
      ['생성할 때', '고른 카드는 AI 변환 뒤 프롬프트에서 빠졌으면 다시 넣습니다. MOSS 배치 JSON, Ming JSON, 다인(;) 프롬프트에는 다시 넣지 않습니다.'],
      ['선택 해제', '넣은 카드 문구를 모두 빼고 선택을 비웁니다.'],
      ['NSFW 포즈', '켜면 성인용 자세·체위·BDSM·행위·구도·시선·표정 카드(108장)도 목록에 나옵니다. 모든 인물은 성인을 전제로 합니다.'],
      ['그림 만들기', '그림이 없는 카드를 고르고 누르면 Creator 엔진(Anima)으로 흑백 예시 그림을 만들어 그 카드에 저장합니다. 엔진이 켜져 있어야 합니다. [이미지 지정]으로 직접 고른 그림을 붙일 수도 있습니다.'],
      ['카드 추가 · 묶음', '[카드 추가]로 내 카드를 만듭니다. [묶음 내보내기]는 내 카드를 TagCanvas 호환 JSON으로 저장하고, [묶음 가져오기]는 Gemma/TagCanvas JSON 또는 TagCanvas 묶음 ZIP을 읽습니다.']
    ]
  };

  function detectCardApplied(promptText, card, catalog) {
    if (!card || !catalog) return false;
    const promptTokens = new Set(catalog.splitPromptTokens(promptText).map(t => t.toLowerCase()));
    const cardTags = catalog.parseTagList(card.tags);
    if (!cardTags.length) return false;
    return cardTags.every(t => promptTokens.has(t.toLowerCase()));
  }

  function storage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
  }

  function kindForField(field, explicitKind) {
    if (explicitKind) return explicitKind;
    const id = String(field && field.id || '');
    if (/anima/i.test(id)) return 'anima';
    if (/moss/i.test(id)) return 'moss';
    if (/qwen/i.test(id)) return 'qwen';
    if (/ming/i.test(id)) return 'ming';
    if (/real/i.test(id)) return 'real';
    return 'anima';
  }

  function loadFieldState(fieldId) {
    const s = storage();
    if (!s || !fieldId) return { slots: {}, inserted: '' };
    try {
      const parsed = JSON.parse(s.getItem(STORE_PREFIX + fieldId) || 'null');
      if (parsed && typeof parsed === 'object') {
        return {
          slots: parsed.slots && typeof parsed.slots === 'object' ? parsed.slots : {},
          titles: parsed.titles && typeof parsed.titles === 'object' ? parsed.titles : {},
          custom: parsed.custom && typeof parsed.custom === 'object' ? parsed.custom : {},
          inserted: String(parsed.inserted || ''),
          dialect: parsed.dialect || ''
        };
      }
    } catch {}
    return { slots: {}, inserted: '' };
  }

  function saveFieldState(fieldId, value) {
    const s = storage();
    if (!s || !fieldId) return;
    try { s.setItem(STORE_PREFIX + fieldId, JSON.stringify(value)); } catch {}
    // The prompt toolbar button shows the selection; tell it when it changes.
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(SELECTION_EVENT, { detail: { fieldId } }));
      }
    } catch {}
  }

  // A custom card lives in the main process (poseCards.list), not in BUILTIN_CARDS, so the browser
  // saves a copy of each chosen custom card with the selection; generation and the toolbar use it.
  const CUSTOM_COPY_KEYS = ['id', 'title', 'category', 'group', 'slot', 'tags', 'natural', 'hybrid', 'description', 'nsfw'];
  function customCopy(card) {
    const out = { custom: true };
    for (const key of CUSTOM_COPY_KEYS) if (card[key] !== undefined && card[key] !== null && card[key] !== '') out[key] = card[key];
    return out;
  }
  function savedCardsBySlot(st, cards) {
    const byId = new Map(cards.map(c => [c.id, c]));
    const out = {};
    for (const [slot, id] of Object.entries(st.slots || {})) {
      const copy = st.custom && st.custom[slot];
      const card = byId.get(id) || (copy && copy.id === id ? copy : null);
      if (card) out[slot] = card;
    }
    return out;
  }

  // For the prompt toolbar: which cards are chosen for this field, in slot order, with their tab label.
  // Custom cards are not in BUILTIN_CARDS, so their titles are saved with the selection.
  function summaryForField(fieldId, options = {}) {
    const catalog = options.catalog || (typeof window !== 'undefined' ? window.GemmaPoseCatalog : null);
    if (!catalog || !fieldId) return { count: 0, items: [] };
    const st = loadFieldState(fieldId);
    const cards = Array.isArray(options.cards) ? options.cards : catalog.BUILTIN_CARDS;
    const bySlot = savedCardsBySlot(st, cards);
    const labels = new Map(catalog.CATEGORIES.map(c => [c.id, c.label]));
    const items = [];
    for (const slot of catalog.SLOTS) {
      const id = st.slots[slot];
      if (!id) continue;
      const card = bySlot[slot];
      const title = (card && card.title) || (st.titles && st.titles[slot]) || '';
      if (!title) continue;
      const category = (card && card.category) || catalog.SLOT_KIND?.[slot] || slot;
      items.push({ slot, id, title, category, categoryLabel: labels.get(category) || category });
    }
    return { count: items.length, items };
  }

  // For renderer.js at generation time: the card fragments chosen for this field.
  function selectionForField(fieldId, options = {}) {
    const catalog = options.catalog || (typeof window !== 'undefined' ? window.GemmaPoseCatalog : null);
    if (!catalog || !fieldId) return { dialect: '', fragments: [] };
    const st = loadFieldState(fieldId);
    const cards = Array.isArray(options.cards) ? options.cards : catalog.BUILTIN_CARDS;
    const selection = savedCardsBySlot(st, cards);
    const dialect = catalog.dialectForKind(kindForField({ id: fieldId }, options.kind));
    return { dialect, fragments: catalog.selectionFragments(selection, dialect) };
  }

  function openModal(options = {}) {
    if (typeof document === 'undefined') return null;
    const catalog = options.catalog || (typeof window !== 'undefined' ? window.GemmaPoseCatalog : null);
    if (!catalog) return null;
    const api = options.api || (typeof window !== 'undefined' ? window.gemma : null);
    const field = options.field || null;
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};

    let modal = document.getElementById('gsPoseBrowserModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'gsPoseBrowserModal';
      modal.className = 'gs-wc-modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '자세 · 구도 · 시선 · 표정 카드 브라우저');
      modal.hidden = true;
      modal.innerHTML = `
        <div class="gs-pose-modal gs-pose-modal-v2">
          <div class="gs-wc-head">
            <div>
              <strong>자세 · 구도 · 시선 · 표정</strong>
              <small id="gsPoseTargetLabel"></small>
            </div>
            <button type="button" class="gs-wc-close" aria-label="닫기">×</button>
          </div>
          <div class="gs-pose-topbar">
            <input type="search" id="gsPoseSearch" placeholder="한글 이름 또는 태그 검색" aria-label="카드 검색">
            <label class="creator-inline-check gs-pose-nsfw-check" data-hover-help-title="NSFW 포즈" data-hover-help="켜면 성인용 자세·구도·시선·표정 카드(108장)도 목록에 나옵니다.">
              <input type="checkbox" id="gsPoseNsfwToggle">
              <span>NSFW 포즈</span>
            </label>
            <button type="button" id="gsPoseHelpBtn" class="gs-pose-help-btn" aria-label="자세·구도 사용법" aria-expanded="false">?</button>
          </div>
          <div class="gs-pose-help" id="gsPoseHelp" hidden></div>
          <div class="gs-pose-tabs" id="gsPoseTabs" role="tablist"></div>
          <div class="gs-pose-subbar">
            <select id="gsPoseGroupSelect" aria-label="카드 묶음"><option value="">전체 묶음</option></select>
            <span id="gsPoseCountBadge" class="gs-pose-count"></span>
          </div>
          <div id="gsPoseAddForm" class="gs-pose-add-form" hidden>
            <div class="gs-pose-add-grid">
              <input type="text" id="gsPoseNewTitle" placeholder="카드 이름 (예: 한 손 턱 괴기)" maxlength="60">
              <select id="gsPoseNewCat">
                <option value="pose">자세</option>
                <option value="composition">구도</option>
                <option value="gaze">시선</option>
                <option value="expression">표정</option>
              </select>
              <input type="text" id="gsPoseNewGroup" placeholder="묶음 (예: 앉기)" maxlength="32">
              <input type="text" id="gsPoseNewTags" placeholder="영문 태그 (예: chin rest, sitting)" maxlength="300">
            </div>
            <div class="gs-pose-add-row2">
              <input type="text" id="gsPoseNewDesc" placeholder="영어 자연어 문구 (선택, 예: resting the chin on one hand)" maxlength="200">
              <label class="creator-inline-check"><input type="checkbox" id="gsPoseNewNsfw"><span>NSFW</span></label>
              <button type="button" id="gsPoseNewSaveBtn" class="is-primary">저장</button>
              <button type="button" id="gsPoseNewCancelBtn">취소</button>
            </div>
          </div>
          <div class="gs-pose-main">
            <div class="gs-pose-grid" id="gsPoseGrid" role="listbox" aria-multiselectable="true" aria-label="자세 구도 카드 목록"></div>
            <aside class="gs-pose-detail" id="gsPoseDetail">
              <div class="gs-pose-detail-preview" id="gsPoseDetailPreview"></div>
              <h4 id="gsPoseDetailTitle"></h4>
              <div class="gs-pose-detail-meta" id="gsPoseDetailMeta"></div>
              <dl class="gs-pose-detail-fields" id="gsPoseDetailFields"></dl>
              <div class="gs-pose-detail-actions">
                <button type="button" id="gsPoseAttachImgBtn" disabled data-hover-help-title="카드 미리보기 이미지 지정" data-hover-help="직접 생성한 PNG/JPG/WebP 이미지를 이 카드의 썸네일로 연결합니다.">이미지 지정</button>
                <button type="button" id="gsPoseDelCustomBtn" class="danger" hidden>내 카드 삭제</button>
              </div>
            </aside>
          </div>
          <div class="gs-pose-selected" id="gsPoseSelected" aria-live="polite"></div>
          <div class="gs-pose-notes">
            <p class="gs-pose-note-ref">${TEXT.reference}</p>
            <p>${TEXT.choose}</p>
            <p id="gsPoseDestination"></p>
          </div>
          <div class="gs-pose-foot gs-pose-foot-v2">
            <button type="button" id="gsPoseToggleAddBtn" class="is-primary" data-hover-help-title="카드 추가" data-hover-help="한글 이름·묶음·태그·문구를 넣어 내 카드를 만듭니다.">카드 추가</button>
            <button type="button" id="gsPoseImportBtn" data-hover-help-title="묶음 가져오기" data-hover-help="Gemma/TagCanvas 카드 묶음(JSON 또는 TagCanvas ZIP)을 내 카드에 추가합니다.">묶음 가져오기</button>
            <button type="button" id="gsPoseExportBtn" data-hover-help-title="묶음 내보내기" data-hover-help="[카드 추가]로 만든 내 카드를 TagCanvas 호환 JSON 묶음으로 저장합니다. 기본 카드는 내보내지 않습니다.">묶음 내보내기</button>
            <button type="button" id="gsPoseMakeImageBtn" disabled data-hover-help-title="그림 만들기" data-hover-help="그림이 없는 카드를 고른 뒤 누르면 Creator 엔진(Anima)으로 흑백 예시 그림을 만들어 카드에 저장합니다.">그림 만들기</button>
          </div>
          <div class="gs-pose-foot gs-pose-foot-v2">
            <button type="button" id="gsPoseClearSelBtn" data-hover-help-title="선택 해제" data-hover-help="넣은 카드 문구를 프롬프트에서 모두 빼고 선택을 비웁니다.">선택 해제</button>
            <span class="gs-pose-spacer"></span>
            <button type="button" id="gsPoseApplyBtn" class="is-primary" disabled>프롬프트에 넣기</button>
            <button type="button" id="gsPoseCloseBtn">닫기</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    modal._targetField = field;
    modal._targetKind = kindForField(field, options.kind);
    modal._showToast = showToast;
    modal._api = api;

    if (modal.dataset.bound !== '1') {
      modal.dataset.bound = '1';
      const st = {
        category: 'pose',
        group: '',
        query: '',
        includeNsfw: false,
        focusedId: '',
        hoverId: '',
        customCards: [],
        overrides: {},
        field: { slots: {}, inserted: '' },
        busy: false
      };
      try { st.includeNsfw = storage()?.getItem(NSFW_KEY) === '1'; } catch {}
      try {
        const lastTab = storage()?.getItem(LAST_TAB_KEY);
        if (catalog.CATEGORIES.some(c => c.id === lastTab)) st.category = lastTab;
      } catch {}

      const $ = sel => modal.querySelector(sel);
      const searchEl = $('#gsPoseSearch');
      const nsfwEl = $('#gsPoseNsfwToggle');
      const tabsEl = $('#gsPoseTabs');
      const groupEl = $('#gsPoseGroupSelect');
      const countEl = $('#gsPoseCountBadge');
      const gridEl = $('#gsPoseGrid');
      const addFormEl = $('#gsPoseAddForm');
      const applyBtn = $('#gsPoseApplyBtn');
      const attachImgBtn = $('#gsPoseAttachImgBtn');
      const delCustomBtn = $('#gsPoseDelCustomBtn');
      const makeImageBtn = $('#gsPoseMakeImageBtn');
      const helpEl = $('#gsPoseHelp');
      const helpBtn = $('#gsPoseHelpBtn');
      nsfwEl.checked = st.includeNsfw;

      helpEl.replaceChildren(...TEXT.help.map(([title, body]) => {
        const wrap = document.createElement('section');
        const h = document.createElement('h5');
        h.textContent = title;
        const p = document.createElement('p');
        p.textContent = body;
        wrap.append(h, p);
        return wrap;
      }));
      helpBtn.addEventListener('click', () => {
        helpEl.hidden = !helpEl.hidden;
        helpBtn.setAttribute('aria-expanded', helpEl.hidden ? 'false' : 'true');
      });

      const allCards = () => [...catalog.BUILTIN_CARDS, ...st.customCards];
      const cardById = id => allCards().find(c => c.id === id) || null;
      const cardImageUrl = card => (card && (st.overrides[card.id] || card.imageUrl)) || '';
      const dialect = () => catalog.dialectForKind(modal._targetKind);

      function selectionCards() {
        const out = {};
        for (const [slot, id] of Object.entries(st.field.slots || {})) {
          const card = cardById(id);
          if (card) out[slot] = card;
        }
        return out;
      }
      function isSelected(card) {
        return st.field.slots[catalog.slotOfCard(card)] === card.id;
      }
      function persistField() {
        if (!modal._targetField?.id) return;
        const titles = {};
        const custom = {};
        for (const [slot, card] of Object.entries(selectionCards())) {
          titles[slot] = card.title;
          if (card.custom) custom[slot] = customCopy(card);
        }
        saveFieldState(modal._targetField.id, { ...st.field, titles, custom, dialect: dialect() });
      }
      function insertedIsLive() {
        const f = modal._targetField;
        if (!f || !st.field.inserted) return false;
        const text = String(f.value || '');
        const at = text.indexOf(st.field.inserted);
        return at >= 0 && text.indexOf(st.field.inserted, at + 1) < 0;
      }
      function fieldLocked() {
        const f = modal._targetField;
        return Boolean(f && (f.disabled || f.readOnly));
      }
      function writeField(text) {
        const f = modal._targetField;
        if (!f) return;
        f.value = text;
        f.dispatchEvent(new Event('input', { bubbles: true }));
        f.dispatchEvent(new Event('change', { bubbles: true }));
      }

      // Put the current selection in (replacing what this browser put in before).
      function applySelection({ quiet = false } = {}) {
        const f = modal._targetField;
        if (!f) return false;
        if (fieldLocked()) { modal._showToast('작업 중에는 프롬프트를 바꿀 수 없습니다. 현재 작업이 끝난 뒤 다시 하세요.'); return false; }
        const out = catalog.applySelectionToPrompt(f.value, selectionCards(), { dialect: dialect(), previousInserted: st.field.inserted });
        st.field.inserted = out.inserted;
        persistField();
        writeField(out.text);
        if (!quiet) {
          modal._showToast(out.inserted
            ? '프롬프트에 넣었습니다. 다른 카드를 골라 이어서 넣거나 [닫기]로 창을 닫으세요.'
            : (out.removedPrevious ? '프롬프트에서 뺐습니다.' : '넣을 카드를 먼저 고르세요.'));
        }
        return true;
      }

      function toggleCard(card, { forceSelect = false } = {}) {
        const slot = catalog.slotOfCard(card);
        if (st.field.slots[slot] === card.id && !forceSelect) {
          delete st.field.slots[slot];
        } else {
          st.field.slots[slot] = card.id;
          if (card.category === 'pose' && slot === 'pose') {
            const cleared = [];
            for (const [s, id] of Object.entries(st.field.slots)) {
              const other = cardById(id);
              if (other && other.category === 'composition' && !catalog.compatible(card, other)) {
                delete st.field.slots[s];
                cleared.push(other.title);
              }
            }
            if (cleared.length) modal._showToast(`고른 자세에 맞지 않는 구도(${cleared.join(', ')})는 선택을 해제했습니다.`);
          }
        }
        st.focusedId = card.id;
        persistField();
      }

      function syncGroupOptions() {
        const prev = st.group;
        const groups = [...new Set(
          allCards()
            .filter(c => c.category === st.category && (st.includeNsfw || !c.nsfw))
            .map(c => c.group)
            .filter(Boolean)
        )];
        const allOpt = document.createElement('option');
        allOpt.value = '';
        allOpt.textContent = '전체 묶음';
        groupEl.replaceChildren(allOpt, ...groups.map(g => {
          const opt = document.createElement('option');
          opt.value = g;
          opt.textContent = g;
          return opt;
        }));
        st.group = groups.includes(prev) ? prev : '';
        groupEl.value = st.group;
      }

      function renderPreview(card) {
        const previewEl = $('#gsPoseDetailPreview');
        const titleEl = $('#gsPoseDetailTitle');
        const metaEl = $('#gsPoseDetailMeta');
        const fieldsEl = $('#gsPoseDetailFields');
        if (!card) {
          previewEl.replaceChildren();
          titleEl.textContent = '';
          metaEl.textContent = TEXT.hoverHint;
          fieldsEl.replaceChildren();
          attachImgBtn.disabled = true;
          delCustomBtn.hidden = true;
          return;
        }
        const imgUrl = cardImageUrl(card);
        if (imgUrl) {
          const img = document.createElement('img');
          img.src = imgUrl;
          img.alt = card.title;
          previewEl.replaceChildren(img);
        } else {
          previewEl.innerHTML = catalog.renderCardSvg(card);
        }
        const catLabel = catalog.CATEGORIES.find(c => c.id === card.category)?.label || card.category;
        titleEl.textContent = card.title;
        metaEl.textContent = `${catLabel} · ${card.group || '기본'}${card.nsfw ? ' · NSFW' : ''}${card.people === 2 ? ' · 2인' : ''}${card.custom ? ' · 내 카드' : ''}${isSelected(card) ? ' · 선택됨' : ''}`;
        const rows = [['태그', card.tags], ['자연어 문구', card.natural || ''], ['혼합형 문구', card.hybrid || '']]
          .filter(([, v]) => String(v || '').trim());
        if (!card.natural && card.description) rows.push(['설명', card.description]);
        fieldsEl.replaceChildren(...rows.flatMap(([k, v]) => {
          const dt = document.createElement('dt');
          dt.textContent = k;
          const dd = document.createElement('dd');
          dd.textContent = v;
          return [dt, dd];
        }));
        attachImgBtn.disabled = !modal._api?.poseCards?.setImage;
        delCustomBtn.hidden = !card.custom;
      }

      // Show a chosen card: its tab, no search or group filter hiding it, scrolled into view.
      function revealCard(card) {
        if (!card) return;
        st.category = card.category;
        st.group = '';
        st.query = '';
        searchEl.value = '';
        if (card.nsfw && !st.includeNsfw) {
          st.includeNsfw = true;
          nsfwEl.checked = true;
          try { storage()?.setItem(NSFW_KEY, '1'); } catch {}
        }
        st.focusedId = card.id;
        st.hoverId = '';
        try { storage()?.setItem(LAST_TAB_KEY, card.category); } catch {}
        syncGroupOptions();
        renderAll();
        renderPreview(card);
        const el = Array.from(gridEl.querySelectorAll('[data-card-id]')).find(node => node.dataset.cardId === card.id);
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
      }

      function renderSelectedSummary() {
        const el = $('#gsPoseSelected');
        const sel = selectionCards();
        const slots = catalog.SLOTS.filter(s => sel[s]);
        const live = insertedIsLive();
        const names = slots.map(s => sel[s].title);
        const label = document.createElement('span');
        label.className = 'gs-pose-selected-label';
        label.textContent = slots.length ? '고른 카드' : '고른 카드가 없습니다.';
        const chips = slots.map(slot => {
          const card = sel[slot];
          const cat = catalog.CATEGORIES.find(c => c.id === card.category);
          const chip = document.createElement('span');
          chip.className = 'gs-pose-chip' + (live ? ' is-applied' : '');
          const open = document.createElement('button');
          open.type = 'button';
          open.className = 'gs-pose-chip-open';
          open.dataset.cardId = card.id;
          open.title = '이 카드로 이동';
          const kind = document.createElement('small');
          kind.textContent = cat ? cat.label : '';
          open.append(kind, document.createTextNode(card.title));
          open.addEventListener('click', () => revealCard(card));
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'gs-pose-chip-remove';
          remove.setAttribute('aria-label', `${card.title} 선택 해제`);
          remove.textContent = '×';
          remove.addEventListener('click', () => {
            const wasLive = insertedIsLive();
            toggleCard(card);
            if (wasLive) applySelection({ quiet: true });
            renderAll();
          });
          chip.append(open, remove);
          return chip;
        });
        const status = document.createElement('span');
        status.className = 'gs-pose-selected-status';
        status.textContent = slots.length ? (live ? '프롬프트에 넣음' : '[생성] 때 들어감') : '';
        el.replaceChildren(label, ...chips, ...(slots.length ? [status] : []));
        el.title = names.join(' · ');
        applyBtn.disabled = !modal._targetField || (!names.length && !insertedIsLive());
        const focused = cardById(st.focusedId);
        makeImageBtn.disabled = !(focused && !cardImageUrl(focused) && modal._api?.generateCreator && modal._api?.poseCards?.setImageFromFile);
      }

      function renderTabs() {
        const sel = selectionCards();
        tabsEl.replaceChildren(...catalog.CATEGORIES.map(cat => {
          const chosen = catalog.SLOTS.filter(s => sel[s] && sel[s].category === cat.id).map(s => sel[s].title);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'gs-pose-tab' + (cat.id === st.category ? ' is-active' : '') + (chosen.length ? ' has-selection' : '');
          btn.setAttribute('role', 'tab');
          btn.setAttribute('aria-selected', cat.id === st.category ? 'true' : 'false');
          const name = document.createElement('span');
          name.className = 'gs-pose-tab-name';
          name.textContent = cat.label;
          btn.appendChild(name);
          if (chosen.length) {
            const pick = document.createElement('span');
            pick.className = 'gs-pose-tab-pick';
            pick.textContent = chosen.length > 1 ? `${chosen[0]} 외 ${chosen.length - 1}` : chosen[0];
            btn.appendChild(pick);
          }
          btn.title = chosen.length ? `${cat.hint}\n고른 카드: ${chosen.join(', ')}` : cat.hint;
          btn.addEventListener('click', () => {
            st.category = cat.id;
            st.group = '';
            try { storage()?.setItem(LAST_TAB_KEY, cat.id); } catch {}
            syncGroupOptions();
            renderAll();
          });
          return btn;
        }));
      }

      function renderAll() {
        renderTabs();
        const targetLabel = $('#gsPoseTargetLabel');
        const kindLabel = { anima: 'Anima (태그)', moss: 'MOSS (자연어)', real: 'Krea 2 (자연어)', qwen: 'Qwen (자연어)', ming: 'Ming (자연어)' }[modal._targetKind] || modal._targetKind;
        targetLabel.textContent = modal._targetField ? `넣을 칸: ${kindLabel}` : '프롬프트 칸이 연결되지 않았습니다.';
        $('#gsPoseDestination').textContent = dialect() === 'tag' ? TEXT.destinationTag : TEXT.destinationNatural;
        const filtered = catalog.filterCards(allCards(), {
          category: st.category,
          group: st.group,
          query: st.query,
          includeNsfw: st.includeNsfw
        });
        countEl.textContent = `${filtered.length}개 카드${st.category === 'composition' ? ` · ${TEXT.combination}` : ''}`;
        const sel = selectionCards();
        const chosenPose = sel.pose || null;

        if (!filtered.length) {
          const empty = document.createElement('div');
          empty.className = 'gs-wc-empty';
          empty.textContent = '표시할 카드가 없습니다.';
          gridEl.replaceChildren(empty);
        } else {
          gridEl.replaceChildren(...filtered.map(card => {
            const selected = isSelected(card);
            const incompatible = card.category === 'composition' && chosenPose && !catalog.compatible(chosenPose, card);
            const item = document.createElement('button');
            item.type = 'button';
            item.dataset.cardId = card.id;
            item.className = 'gs-pose-card'
              + (selected ? ' is-selected' : '')
              + (selected && insertedIsLive() ? ' is-applied' : '')
              + (incompatible ? ' is-incompatible' : '')
              + (card.nsfw ? ' is-nsfw' : '');
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', selected ? 'true' : 'false');
            const thumb = document.createElement('div');
            thumb.className = 'gs-pose-card-thumb';
            const imgUrl = cardImageUrl(card);
            if (imgUrl) {
              const img = document.createElement('img');
              img.src = imgUrl;
              img.alt = '';
              img.loading = 'lazy';
              img.decoding = 'async';
              img.addEventListener('error', () => {
                thumb.innerHTML = catalog.renderCardSvg(card);
                thumb.classList.add('is-text-card');
              }, { once: true });
              thumb.appendChild(img);
            } else {
              thumb.innerHTML = catalog.renderCardSvg(card);
              thumb.classList.add('is-text-card');
            }
            const title = document.createElement('span');
            title.className = 'gs-pose-card-title';
            title.textContent = card.title;
            item.append(thumb, title);
            if (selected) {
              const badge = document.createElement('span');
              badge.className = 'gs-pose-card-badge';
              badge.textContent = insertedIsLive() ? '넣음' : '선택';
              item.appendChild(badge);
            }
            item.addEventListener('mouseenter', () => { st.hoverId = card.id; renderPreview(card); });
            item.addEventListener('focus', () => { st.hoverId = card.id; renderPreview(card); });
            return item;
          }));
        }
        if (!st.hoverId) renderPreview(cardById(st.focusedId));
        renderSelectedSummary();
      }

      // Delegated, so a click that re-renders the grid does not lose the following dblclick.
      const cardFromEvent = event => cardById(event.target?.closest?.('[data-card-id]')?.dataset.cardId || '');
      gridEl.addEventListener('click', event => {
        const card = cardFromEvent(event);
        if (!card || event.detail > 1) return; // the dblclick handler takes the second click
        const live = insertedIsLive();
        toggleCard(card);
        if (live) applySelection({ quiet: true });
        renderAll();
        renderPreview(card);
      });
      gridEl.addEventListener('dblclick', event => {
        const card = cardFromEvent(event);
        if (!card) return;
        toggleCard(card, { forceSelect: true });
        applySelection();
        renderAll();
        renderPreview(card);
      });

      gridEl.addEventListener('mouseleave', () => {
        st.hoverId = '';
        renderPreview(cardById(st.focusedId));
      });

      searchEl.addEventListener('input', () => {
        st.query = String(searchEl.value || '');
        renderAll();
      });
      nsfwEl.addEventListener('change', () => {
        st.includeNsfw = nsfwEl.checked;
        try { storage()?.setItem(NSFW_KEY, st.includeNsfw ? '1' : '0'); } catch {}
        syncGroupOptions();
        renderAll();
      });
      groupEl.addEventListener('change', () => {
        st.group = String(groupEl.value || '');
        renderAll();
      });

      const close = () => { modal.hidden = true; };
      $('.gs-wc-close').addEventListener('click', close);
      $('#gsPoseCloseBtn').addEventListener('click', close);
      modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });

      applyBtn.addEventListener('click', () => {
        applySelection();
        renderAll();
      });

      $('#gsPoseClearSelBtn').addEventListener('click', () => {
        const f = modal._targetField;
        let removed = false;
        if (f && st.field.inserted) {
          if (fieldLocked()) return modal._showToast('작업 중에는 프롬프트를 바꿀 수 없습니다. 현재 작업이 끝난 뒤 다시 하세요.');
          const out = catalog.removeInserted(f.value, st.field.inserted);
          if (out.removed) { writeField(out.text); removed = true; }
        }
        st.field = { slots: {}, inserted: '' };
        persistField();
        renderAll();
        modal._showToast(removed ? '넣은 카드 문구를 프롬프트에서 뺐고 선택을 비웠습니다.' : '카드 선택을 비웠습니다.');
      });

      $('#gsPoseToggleAddBtn').addEventListener('click', () => {
        addFormEl.hidden = !addFormEl.hidden;
        if (!addFormEl.hidden) {
          $('#gsPoseNewCat').value = st.category;
          $('#gsPoseNewTitle').focus();
        }
      });
      $('#gsPoseNewCancelBtn').addEventListener('click', () => { addFormEl.hidden = true; });
      $('#gsPoseNewSaveBtn').addEventListener('click', async () => {
        const title = String($('#gsPoseNewTitle').value || '').trim();
        const tags = String($('#gsPoseNewTags').value || '').trim();
        const category = String($('#gsPoseNewCat').value || 'pose').trim();
        const group = String($('#gsPoseNewGroup').value || '사용자 카드').trim();
        const natural = String($('#gsPoseNewDesc').value || '').trim();
        const nsfw = $('#gsPoseNewNsfw').checked;
        if (!title || !tags) return modal._showToast('카드 이름과 영문 태그를 입력해 주세요.');
        if (!modal._api?.poseCards?.saveCustom) return modal._showToast('저장 IPC가 연결되지 않았습니다.');
        try {
          const card = {
            id: `custom_${Date.now()}`,
            category,
            group: group || '사용자 카드',
            title,
            description: natural,
            natural,
            tags,
            nsfw,
            diagram: 'stand',
            custom: true
          };
          const res = await modal._api.poseCards.saveCustom({ card });
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : st.customCards;
          st.category = category;
          st.group = '';
          st.focusedId = res?.card?.id || card.id;
          for (const id of ['#gsPoseNewTitle', '#gsPoseNewTags', '#gsPoseNewDesc']) $(id).value = '';
          addFormEl.hidden = true;
          syncGroupOptions();
          renderAll();
          modal._showToast(`'${title}' 카드를 추가했습니다.`);
        } catch (err) {
          modal._showToast(err?.message || '카드 추가 실패');
        }
      });

      attachImgBtn.addEventListener('click', async () => {
        const cardId = st.hoverId || st.focusedId;
        if (!cardId || !modal._api?.poseCards?.setImage) return;
        try {
          const res = await modal._api.poseCards.setImage({ cardId });
          if (res?.canceled) return;
          st.overrides = res?.overrides || st.overrides;
          renderAll();
          modal._showToast('카드 미리보기 이미지를 지정했습니다.');
        } catch (err) {
          modal._showToast(err?.message || '이미지 지정 실패');
        }
      });

      delCustomBtn.addEventListener('click', async () => {
        const cardId = st.hoverId || st.focusedId;
        if (!cardId || !modal._api?.poseCards?.deleteCustom) return;
        try {
          const res = await modal._api.poseCards.deleteCustom({ id: cardId });
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : [];
          for (const [slot, id] of Object.entries(st.field.slots)) if (id === cardId) delete st.field.slots[slot];
          persistField();
          syncGroupOptions();
          renderAll();
          modal._showToast('내 카드를 삭제했습니다.');
        } catch (err) {
          modal._showToast(err?.message || '삭제 실패');
        }
      });

      makeImageBtn.addEventListener('click', async () => {
        const card = cardById(st.focusedId);
        if (!card || st.busy) return;
        if (!modal._api?.generateCreator || !modal._api?.poseCards?.setImageFromFile) return;
        st.busy = true;
        makeImageBtn.disabled = true;
        makeImageBtn.textContent = '그림 만드는 중…';
        try {
          const face = card.category === 'expression' || card.category === 'gaze';
          const people = card.people === 2 ? '2girls' : '1girl, solo';
          const prompt = [
            'masterpiece, best quality, monochrome, greyscale, sketch, lineart, simple background, white background',
            people,
            card.tags,
            face ? 'portrait, face focus, looking at viewer' : 'full body'
          ].filter(Boolean).join(', ');
          const result = await modal._api.generateCreator({
            kind: 'anima', mode: 'text', size: '832x1216', steps: 24, cfg: 4.5, sampler: 'er_sde', randomSeed: true,
            prompt,
            negativePrompt: 'color, colorful, text, watermark, signature, lowres, bad anatomy, extra limbs, background scenery',
            outputDir: ''
          });
          if (!result?.ok || !result.item?.path) throw new Error(result?.canceled ? '그림 만들기를 취소했습니다.' : '예시 그림 결과를 받지 못했습니다.');
          const res = await modal._api.poseCards.setImageFromFile({ cardId: card.id, path: result.item.path });
          st.overrides = res?.overrides || st.overrides;
          modal._showToast(`'${card.title}' 카드에 예시 그림을 저장했습니다.`);
        } catch (err) {
          modal._showToast(`그림을 만들지 못했습니다: ${err?.message || err}. Creator 엔진이 켜져 있는지 확인해 주세요.`);
        } finally {
          st.busy = false;
          makeImageBtn.textContent = '그림 만들기';
          renderAll();
        }
      });

      $('#gsPoseExportBtn').addEventListener('click', async () => {
        if (!modal._api?.poseCards?.exportPack) return;
        if (!st.customCards.length) return modal._showToast('[카드 추가]로 만든 내 카드가 없습니다. 기본 카드는 내보낼 수 없습니다.');
        try {
          const cards = st.customCards.map(c => catalog.toTagCanvasCard(c)).filter(Boolean);
          const res = await modal._api.poseCards.exportPack({ cards, format: 'tagcanvas' });
          if (!res?.canceled) modal._showToast(`${cards.length}개 카드를 묶음 파일로 내보냈습니다.`);
        } catch (err) {
          modal._showToast(err?.message || '묶음 내보내기 실패');
        }
      });

      $('#gsPoseImportBtn').addEventListener('click', async () => {
        if (!modal._api?.poseCards?.importPack) return;
        try {
          const res = await modal._api.poseCards.importPack();
          if (res?.canceled) return;
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : st.customCards;
          st.overrides = res?.overrides && typeof res.overrides === 'object' ? res.overrides : st.overrides;
          syncGroupOptions();
          renderAll();
          modal._showToast(`${Number(res?.importedCount) || 0}개 카드를 가져왔습니다.`);
        } catch (err) {
          modal._showToast(err?.message || '묶음 가져오기 실패');
        }
      });

      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !modal.hidden) close();
      });

      modal._loadAndRender = async () => {
        st.field = loadFieldState(modal._targetField?.id || '');
        if (st.field.dialect && st.field.dialect !== dialect()) st.field.inserted = '';
        st.hoverId = '';
        if (modal._api?.poseCards?.list) {
          try {
            const res = await modal._api.poseCards.list();
            st.customCards = Array.isArray(res?.customCards) ? res.customCards : [];
            st.overrides = res?.overrides && typeof res.overrides === 'object' ? res.overrides : {};
          } catch {}
        }
        // A selection saved before custom card copies existed gets them now.
        const missingCopy = Object.entries(selectionCards()).some(([slot, card]) => card.custom && !(st.field.custom && st.field.custom[slot]));
        if (missingCopy) persistField();
        syncGroupOptions();
        renderAll();
      };
    }

    modal.hidden = false;
    modal._loadAndRender();
    return modal;
  }

  return {
    TEXT,
    detectCardApplied,
    kindForField,
    loadFieldState,
    saveFieldState,
    selectionForField,
    summaryForField,
    SELECTION_EVENT,
    openModal
  };
});
