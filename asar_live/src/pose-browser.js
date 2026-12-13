'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaPoseBrowser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  function detectCardApplied(promptText, card, catalog) {
    if (!card || !catalog) return false;
    const promptTokens = new Set(catalog.splitPromptTokens(promptText).map(t => t.toLowerCase()));
    const cardTags = catalog.parseTagList(card.tags);
    if (!cardTags.length) return false;
    return cardTags.every(t => promptTokens.has(t.toLowerCase()));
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
        <div class="gs-pose-modal">
          <div class="gs-wc-head">
            <div>
              <strong>자세 · 구도 · 시선 · 표정</strong>
              <small>카드를 클릭해 세부 태그를 보고 더블클릭 또는 [프롬프트에 넣기]로 바로 적용하세요. 같은 분류 카드는 기존 태그를 교체합니다.</small>
            </div>
            <button type="button" class="gs-wc-close" aria-label="닫기">×</button>
          </div>
          <div class="gs-pose-topbar">
            <input type="search" id="gsPoseSearch" placeholder="한글 이름, 설명 또는 영문 태그 검색..." aria-label="카드 검색">
            <label class="creator-inline-check gs-pose-nsfw-check" data-hover-help-title="NSFW 포즈 포함" data-hover-help="체크하면 성인용 포즈 카드 묶음을 추가로 표시합니다. 일반 작업에서는 꺼 두어도 됩니다.">
              <input type="checkbox" id="gsPoseNsfwToggle">
              <span>NSFW 포즈</span>
            </label>
          </div>
          <div class="gs-pose-tabs" id="gsPoseTabs" role="tablist"></div>
          <div class="gs-pose-subbar">
            <select id="gsPoseGroupSelect" aria-label="묶음 필터"><option value="">전체 묶음</option></select>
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
              <input type="text" id="gsPoseNewDesc" placeholder="카드 설명 (선택)" maxlength="200">
              <label class="creator-inline-check"><input type="checkbox" id="gsPoseNewNsfw"><span>NSFW</span></label>
              <button type="button" id="gsPoseNewSaveBtn" class="is-primary">저장</button>
              <button type="button" id="gsPoseNewCancelBtn">취소</button>
            </div>
          </div>
          <div class="gs-pose-main">
            <div class="gs-pose-grid" id="gsPoseGrid" role="listbox" aria-label="자세 구도 카드 목록"></div>
            <aside class="gs-pose-detail" id="gsPoseDetail">
              <div class="gs-pose-detail-preview" id="gsPoseDetailPreview"></div>
              <h4 id="gsPoseDetailTitle">카드를 선택하세요</h4>
              <div class="gs-pose-detail-meta" id="gsPoseDetailMeta"></div>
              <p class="gs-pose-detail-desc" id="gsPoseDetailDesc"></p>
              <div class="gs-pose-detail-tags-wrap">
                <span>적용 태그</span>
                <code id="gsPoseDetailTags"></code>
              </div>
              <div class="gs-pose-detail-actions">
                <button type="button" id="gsPoseAttachImgBtn" disabled data-hover-help-title="카드 미리보기 이미지 지정" data-hover-help="직접 생성한 PNG/JPG 이미지를 이 카드의 썸네일로 연결합니다.">이미지 지정</button>
                <button type="button" id="gsPoseDelCustomBtn" class="danger" hidden>커스텀 삭제</button>
              </div>
            </aside>
          </div>
          <div class="gs-pose-foot">
            <button type="button" id="gsPoseToggleAddBtn" data-hover-help-title="커스텀 카드 추가" data-hover-help="자주 쓰는 나만의 자세·구도·표정 태그 조합을 카드로 만들어 저장합니다.">+ 카드 추가</button>
            <button type="button" id="gsPoseImportBtn" data-hover-help-title="카드 묶음 가져오기" data-hover-help="JSON 파일로 내보낸 카드 묶음을 불러와 내 카드 목록에 추가합니다.">묶음 가져오기</button>
            <button type="button" id="gsPoseExportBtn" data-hover-help-title="카드 묶음 내보내기" data-hover-help="내가 추가한 커스텀 카드(없으면 현재 카테고리 카드)를 JSON 파일로 저장합니다.">묶음 내보내기</button>
            <button type="button" id="gsPoseClearSelBtn" data-hover-help-title="적용된 카드 태그 제거" data-hover-help="선택한 카드의 태그를 현재 프롬프트에서 깔끔히 제거합니다.">선택 해제</button>
            <span class="gs-pose-spacer"></span>
            <button type="button" id="gsPoseApplyBtn" class="is-primary" disabled>프롬프트에 넣기</button>
            <button type="button" id="gsPoseCloseBtn">닫기</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    modal._targetField = field;
    modal._showToast = showToast;
    modal._api = api;

    if (modal.dataset.bound !== '1') {
      modal.dataset.bound = '1';
      const st = {
        category: 'pose',
        group: '',
        query: '',
        includeNsfw: false,
        selectedId: '',
        customCards: [],
        overrides: {},
        lastAppliedByCat: {}
      };

      const searchEl = modal.querySelector('#gsPoseSearch');
      const nsfwEl = modal.querySelector('#gsPoseNsfwToggle');
      const tabsEl = modal.querySelector('#gsPoseTabs');
      const groupEl = modal.querySelector('#gsPoseGroupSelect');
      const countEl = modal.querySelector('#gsPoseCountBadge');
      const gridEl = modal.querySelector('#gsPoseGrid');
      const addFormEl = modal.querySelector('#gsPoseAddForm');
      const applyBtn = modal.querySelector('#gsPoseApplyBtn');
      const attachImgBtn = modal.querySelector('#gsPoseAttachImgBtn');
      const delCustomBtn = modal.querySelector('#gsPoseDelCustomBtn');

      function allCards() {
        return [...catalog.BUILTIN_CARDS, ...st.customCards];
      }

      function cardImageUrl(card) {
        return st.overrides[card.id] || card.imageUrl || '';
      }

      function syncGroupOptions() {
        const prev = st.group;
        const groups = [...new Set(
          allCards()
            .filter(c => c.category === st.category && (st.includeNsfw || !c.nsfw))
            .map(c => c.group)
            .filter(Boolean)
        )];
        groupEl.textContent = '';
        const allOpt = document.createElement('option');
        allOpt.value = '';
        allOpt.textContent = '전체 묶음';
        groupEl.appendChild(allOpt);
        for (const g of groups) {
          const opt = document.createElement('option');
          opt.value = g;
          opt.textContent = g;
          groupEl.appendChild(opt);
        }
        st.group = groups.includes(prev) ? prev : '';
        groupEl.value = st.group;
      }

      function renderDetail(card) {
        const previewEl = modal.querySelector('#gsPoseDetailPreview');
        const titleEl = modal.querySelector('#gsPoseDetailTitle');
        const metaEl = modal.querySelector('#gsPoseDetailMeta');
        const descEl = modal.querySelector('#gsPoseDetailDesc');
        const tagsEl = modal.querySelector('#gsPoseDetailTags');
        if (!card) {
          previewEl.textContent = '';
          titleEl.textContent = '선택된 카드 없음';
          metaEl.textContent = '';
          descEl.textContent = '목록에서 카드를 선택해 주세요.';
          tagsEl.textContent = '';
          applyBtn.disabled = true;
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
        metaEl.textContent = `${catLabel} · ${card.group || '기본'}${card.nsfw ? ' · NSFW' : ''}${card.custom ? ' · 사용자 카드' : ''}`;
        descEl.textContent = card.description || '설명이 없습니다.';
        tagsEl.textContent = card.tags;

        const applied = modal._targetField ? detectCardApplied(modal._targetField.value, card, catalog) : false;
        applyBtn.disabled = false;
        applyBtn.textContent = applied ? '프롬프트에서 빼기' : '프롬프트에 넣기';
        attachImgBtn.disabled = !modal._api?.poseCards?.setImage;
        delCustomBtn.hidden = !card.custom;
      }

      function toggleApplyCard(card) {
        const f = modal._targetField;
        if (!card || !f) return;
        const already = detectCardApplied(f.value, card, catalog);
        if (already) {
          const removed = catalog.removeCardTagsFromPrompt(f.value, card);
          f.value = removed.text;
          if (st.lastAppliedByCat[card.category]?.id === card.id) {
            delete st.lastAppliedByCat[card.category];
          }
          modal._showToast(`'${card.title}' 태그를 프롬프트에서 뺐습니다.`);
        } else {
          const prevCard = st.lastAppliedByCat[card.category] || null;
          const applied = catalog.applyCardTagsToPrompt(f.value, card, prevCard);
          f.value = applied.text;
          st.lastAppliedByCat[card.category] = card;
          modal._showToast(`'${card.title}' 적용: ${card.tags}`);
        }
        f.dispatchEvent(new Event('input', { bubbles: true }));
        f.dispatchEvent(new Event('change', { bubbles: true }));
        renderAll();
      }

      function renderTabs() {
        tabsEl.textContent = '';
        for (const cat of catalog.CATEGORIES) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'gs-pose-tab' + (cat.id === st.category ? ' is-active' : '');
          btn.setAttribute('role', 'tab');
          btn.setAttribute('aria-selected', cat.id === st.category ? 'true' : 'false');
          btn.textContent = cat.label;
          btn.title = cat.hint;
          btn.addEventListener('click', () => {
            st.category = cat.id;
            st.group = '';
            syncGroupOptions();
            renderAll();
          });
          tabsEl.appendChild(btn);
        }
      }

      function renderAll() {
        renderTabs();
        const filtered = catalog.filterCards(allCards(), {
          category: st.category,
          group: st.group,
          query: st.query,
          includeNsfw: st.includeNsfw
        });
        countEl.textContent = `${filtered.length}개 카드`;
        gridEl.textContent = '';

        if (!filtered.length) {
          const empty = document.createElement('div');
          empty.className = 'gs-wc-empty';
          empty.textContent = '조건에 맞는 카드가 없습니다.';
          gridEl.appendChild(empty);
          renderDetail(null);
          return;
        }

        if (!filtered.some(c => c.id === st.selectedId)) {
          st.selectedId = filtered[0].id;
        }
        const promptVal = modal._targetField ? String(modal._targetField.value || '') : '';
        let selectedCard = null;

        for (const card of filtered) {
          const isSel = card.id === st.selectedId;
          const isApplied = detectCardApplied(promptVal, card, catalog);
          if (isSel) selectedCard = card;

          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'gs-pose-card' + (isSel ? ' is-selected' : '') + (isApplied ? ' is-applied' : '');
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', isSel ? 'true' : 'false');

          const thumb = document.createElement('div');
          thumb.className = 'gs-pose-card-thumb';
          const imgUrl = cardImageUrl(card);
          if (imgUrl) {
            const img = document.createElement('img');
            img.src = imgUrl;
            img.alt = card.title;
            thumb.appendChild(img);
          } else {
            thumb.innerHTML = catalog.renderCardSvg(card);
          }

          const title = document.createElement('span');
          title.className = 'gs-pose-card-title';
          title.textContent = card.title;

          item.append(thumb, title);
          if (isApplied) {
            const badge = document.createElement('span');
            badge.className = 'gs-pose-card-badge';
            badge.textContent = '적용됨';
            item.appendChild(badge);
          }

          item.addEventListener('click', () => {
            st.selectedId = card.id;
            renderAll();
          });
          item.addEventListener('dblclick', () => {
            st.selectedId = card.id;
            toggleApplyCard(card);
          });
          gridEl.appendChild(item);
        }

        renderDetail(selectedCard);
      }

      searchEl.addEventListener('input', () => {
        st.query = String(searchEl.value || '');
        renderAll();
      });
      nsfwEl.addEventListener('change', () => {
        st.includeNsfw = nsfwEl.checked;
        syncGroupOptions();
        renderAll();
      });
      groupEl.addEventListener('change', () => {
        st.group = String(groupEl.value || '');
        renderAll();
      });

      const close = () => { modal.hidden = true; };
      modal.querySelector('.gs-wc-close').addEventListener('click', close);
      modal.querySelector('#gsPoseCloseBtn').addEventListener('click', close);
      modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });

      applyBtn.addEventListener('click', () => {
        const card = allCards().find(c => c.id === st.selectedId);
        if (card) toggleApplyCard(card);
      });

      modal.querySelector('#gsPoseClearSelBtn').addEventListener('click', () => {
        const card = allCards().find(c => c.id === st.selectedId);
        const f = modal._targetField;
        if (!card || !f) return;
        const removed = catalog.removeCardTagsFromPrompt(f.value, card);
        if (removed.removedCount > 0) {
          f.value = removed.text;
          f.dispatchEvent(new Event('input', { bubbles: true }));
          f.dispatchEvent(new Event('change', { bubbles: true }));
          modal._showToast(`'${card.title}' 태그를 프롬프트에서 제거했습니다.`);
          renderAll();
        } else {
          modal._showToast('현재 프롬프트에 선택한 카드 태그가 없습니다.');
        }
      });

      modal.querySelector('#gsPoseToggleAddBtn').addEventListener('click', () => {
        addFormEl.hidden = !addFormEl.hidden;
        if (!addFormEl.hidden) {
          modal.querySelector('#gsPoseNewCat').value = st.category;
          modal.querySelector('#gsPoseNewTitle').focus();
        }
      });
      modal.querySelector('#gsPoseNewCancelBtn').addEventListener('click', () => {
        addFormEl.hidden = true;
      });
      modal.querySelector('#gsPoseNewSaveBtn').addEventListener('click', async () => {
        const title = String(modal.querySelector('#gsPoseNewTitle').value || '').trim();
        const tags = String(modal.querySelector('#gsPoseNewTags').value || '').trim();
        const category = String(modal.querySelector('#gsPoseNewCat').value || 'pose').trim();
        const group = String(modal.querySelector('#gsPoseNewGroup').value || '사용자 카드').trim();
        const description = String(modal.querySelector('#gsPoseNewDesc').value || '').trim();
        const nsfw = modal.querySelector('#gsPoseNewNsfw').checked;
        if (!title || !tags) return modal._showToast('카드 이름과 영문 태그를 입력해 주세요.');
        if (!modal._api?.poseCards?.saveCustom) return modal._showToast('저장 IPC가 연결되지 않았습니다.');
        try {
          const card = {
            id: `custom_${Date.now()}`,
            category,
            group: group || '사용자 카드',
            title,
            description,
            tags,
            nsfw,
            diagram: 'stand',
            custom: true
          };
          const res = await modal._api.poseCards.saveCustom({ card });
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : st.customCards;
          st.category = category;
          st.group = '';
          st.selectedId = res?.card?.id || card.id;
          modal.querySelector('#gsPoseNewTitle').value = '';
          modal.querySelector('#gsPoseNewTags').value = '';
          modal.querySelector('#gsPoseNewDesc').value = '';
          addFormEl.hidden = true;
          syncGroupOptions();
          renderAll();
          modal._showToast(`'${title}' 카드를 추가했습니다.`);
        } catch (err) {
          modal._showToast(err?.message || '카드 추가 실패');
        }
      });

      attachImgBtn.addEventListener('click', async () => {
        if (!st.selectedId || !modal._api?.poseCards?.setImage) return;
        try {
          const res = await modal._api.poseCards.setImage({ cardId: st.selectedId });
          if (res?.canceled) return;
          st.overrides = res?.overrides || st.overrides;
          renderAll();
          modal._showToast('카드 미리보기 이미지를 지정했습니다.');
        } catch (err) {
          modal._showToast(err?.message || '이미지 지정 실패');
        }
      });

      delCustomBtn.addEventListener('click', async () => {
        if (!st.selectedId || !modal._api?.poseCards?.deleteCustom) return;
        try {
          const res = await modal._api.poseCards.deleteCustom({ id: st.selectedId });
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : [];
          syncGroupOptions();
          renderAll();
          modal._showToast('커스텀 카드를 삭제했습니다.');
        } catch (err) {
          modal._showToast(err?.message || '삭제 실패');
        }
      });

      modal.querySelector('#gsPoseExportBtn').addEventListener('click', async () => {
        if (!modal._api?.poseCards?.exportPack) return;
        const cardsToExport = st.customCards.length
          ? st.customCards
          : catalog.BUILTIN_CARDS.filter(c => c.category === st.category);
        try {
          const res = await modal._api.poseCards.exportPack({ cards: cardsToExport });
          if (!res?.canceled) modal._showToast(`${cardsToExport.length}개 카드를 묶음 파일로 내보냈습니다.`);
        } catch (err) {
          modal._showToast(err?.message || '묶음 내보내기 실패');
        }
      });

      modal.querySelector('#gsPoseImportBtn').addEventListener('click', async () => {
        if (!modal._api?.poseCards?.importPack) return;
        try {
          const res = await modal._api.poseCards.importPack();
          if (res?.canceled) return;
          st.customCards = Array.isArray(res?.customCards) ? res.customCards : st.customCards;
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
        if (modal._api?.poseCards?.list) {
          try {
            const res = await modal._api.poseCards.list();
            st.customCards = Array.isArray(res?.customCards) ? res.customCards : [];
            st.overrides = res?.overrides && typeof res.overrides === 'object' ? res.overrides : {};
          } catch {}
        }
        syncGroupOptions();
        renderAll();
      };
    }

    modal.hidden = false;
    modal._loadAndRender();
    return modal;
  }

  return {
    detectCardApplied,
    openModal
  };
});
