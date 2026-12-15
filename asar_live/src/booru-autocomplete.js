'use strict';

(function (root) {
  function extractActiveToken(value, caret) {
    const text = String(value == null ? '' : value);
    if (/^\s*\{[\s\n]*"/.test(text)) return null;
    const at = Math.max(0, Math.min(Number(caret) || 0, text.length));

    let inQuotes = false;
    let escape = false;
    for (let i = 0; i < at; i += 1) {
      const ch = text[i];
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') inQuotes = !inQuotes;
    }
    if (inQuotes) return null;

    let start = at;
    while (start > 0 && text[start - 1] !== ',' && text[start - 1] !== ';' && text[start - 1] !== '\n' && text[start - 1] !== '\r') {
      start -= 1;
    }
    let end = at;
    while (end < text.length && text[end] !== ',' && text[end] !== ';' && text[end] !== '\n' && text[end] !== '\r') {
      end += 1;
    }

    const beforeCaret = text.slice(start, at);
    if (/^\([^()]*:\s*-?\d*(?:\.\d*)?$/.test(beforeCaret.trim())) {
      return null;
    }

    let leadingSpaces = 0;
    while (start + leadingSpaces < at && /\s/.test(text[start + leadingSpaces])) {
      leadingSpaces += 1;
    }
    let tokenStart = start + leadingSpaces;
    if (text[tokenStart] === '(' && tokenStart < at) {
      tokenStart += 1;
      while (tokenStart < at && /\s/.test(text[tokenStart])) tokenStart += 1;
    }
    let tokenEnd = end;
    while (tokenEnd > tokenStart && /\s/.test(text[tokenEnd - 1])) {
      tokenEnd -= 1;
    }
    if (tokenEnd > at && text[tokenEnd - 1] === ')') {
      const colonIdx = text.slice(tokenStart, tokenEnd).lastIndexOf(':');
      if (colonIdx > 0) tokenEnd = tokenStart + colonIdx;
    }

    const raw = text.slice(tokenStart, tokenEnd);
    const typedToCaret = text.slice(tokenStart, at).trim();
    if (!typedToCaret) return null;
    const wildcardMode = typedToCaret.startsWith('__') && !/^__[^_]+__$/.test(typedToCaret);
    const artistMode = !wildcardMode && typedToCaret.startsWith('@');
    const cleanQuery = (wildcardMode ? typedToCaret.slice(2) : (artistMode ? typedToCaret.slice(1) : typedToCaret)).trim();
    if (!wildcardMode && (artistMode ? cleanQuery.length < 1 : cleanQuery.length < 2)) return null;

    return {
      start: tokenStart,
      end: tokenEnd,
      raw,
      query: typedToCaret,
      artistMode,
      wildcardMode
    };
  }

  function escapeAnimaParens(text) {
    const plain = String(text || '').replace(/\\([()])/g, '$1');
    return plain.replace(/[()]/g, m => `\\${m}`);
  }

  function formatInsertion(item, options = {}) {
    if (!item) return '';
    const kind = String(options.kind || 'anima');
    const rawTag = String(item.tag || item.display || '').trim();
    if (item.isWildcard || options.wildcardMode) {
      const cleanName = rawTag.replace(/^__+|__+$/g, '');
      const body = `__${cleanName}__`;
      const afterText = String(options.afterText || '');
      const needsComma = !afterText.trim() || !/^\s*[,;)]/.test(afterText);
      return needsComma ? `${body}, ` : body;
    }
    const isScore = /^score_\d+/i.test(rawTag);
    let body = isScore
      ? rawTag.toLowerCase()
      : String(item.display || rawTag.replace(/_/g, ' ')).replace(/\s+/g, ' ').trim();

    const category = Number(item.category);
    if (kind === 'anima') {
      // Every category can carry literal parentheses (e.g. "fate (series)"); unescaped
      // they become ComfyUI emphasis groups, so escape all of them except score tags.
      if (category === 1) {
        body = `@${escapeAnimaParens(body)}`;
      } else if (!isScore) {
        body = escapeAnimaParens(body);
      }
    } else if (options.artistMode || item.insertPrefix === '@') {
      body = `@${body}`;
    }

    const afterText = String(options.afterText || '');
    const needsComma = !afterText.trim() || !/^\s*[,;)]/.test(afterText);
    return needsComma ? `${body}, ` : body;
  }

  function formatPostCount(count) {
    const n = Number(count) || 0;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  }

  const FIELD_MIRROR_STYLE_PROPS = [
    'direction', 'boxSizing', 'width', 'height', 'overflowX', 'overflowY',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize',
    'fontSizeAdjust', 'lineHeight', 'fontFamily', 'textAlign', 'textTransform',
    'textIndent', 'textDecoration', 'letterSpacing', 'wordSpacing', 'tabSize', 'MozTabSize'
  ];

  function measureCaretViewportCoords(textarea, position) {
    if (typeof document === 'undefined' || !textarea) return { left: 16, top: 16, lineHeight: 20 };
    const div = document.createElement('div');
    const style = window.getComputedStyle(textarea);
    div.style.position = 'absolute';
    div.style.visibility = 'hidden';
    div.style.whiteSpace = textarea.tagName === 'INPUT' ? 'pre' : 'pre-wrap';
    div.style.wordWrap = textarea.tagName === 'INPUT' ? 'normal' : 'break-word';
    for (const prop of FIELD_MIRROR_STYLE_PROPS) {
      div.style[prop] = style[prop];
    }
    div.textContent = textarea.value.slice(0, position);
    const span = document.createElement('span');
    span.textContent = textarea.value.slice(position) || '.';
    div.appendChild(span);
    document.body.appendChild(div);
    const taRect = textarea.getBoundingClientRect();
    const lineH = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 14) * 1.4;
    const left = taRect.left + span.offsetLeft - textarea.scrollLeft;
    const top = taRect.top + span.offsetTop - textarea.scrollTop;
    div.remove();
    return { left, top, lineHeight: lineH };
  }

  function init(options = {}) {
    if (typeof document === 'undefined') return null;
    const searchFn = options.search;
    if (typeof searchFn !== 'function') return null;
    const listWildcardsFn = typeof options.listWildcards === 'function' ? options.listWildcards : null;
    const isEnabled = typeof options.isEnabled === 'function' ? options.isEnabled : () => true;
    const getKind = typeof options.getKind === 'function' ? options.getKind : () => 'anima';
    const fieldIds = Array.isArray(options.fieldIds) ? options.fieldIds : [];
    const popupId = String(options.popupId || 'gsBooruAutocomplete');
    const mountEl = options.mountEl || document.body;

    let wildcardCache = null;
    let wildcardCacheAt = 0;

    async function getWildcardItems(query) {
      if (!listWildcardsFn) return [];
      const now = Date.now();
      if (!wildcardCache || (now - wildcardCacheAt) > 10000) {
        try {
          const res = await listWildcardsFn();
          wildcardCache = Array.isArray(res?.items) ? res.items : [];
          wildcardCacheAt = now;
        } catch {
          return [];
        }
      }
      const q = String(query || '').replace(/^__/, '').trim().toLowerCase();
      return wildcardCache
        .filter(item => !q || String(item.name || '').toLowerCase().includes(q))
        .slice(0, 12)
        .map(item => ({
          isWildcard: true,
          tag: item.name,
          display: `__${item.name}__`,
          category: 'wildcard',
          categoryLabel: '와일드',
          ko: Array.isArray(item.preview) && item.preview.length ? item.preview.slice(0, 3).join(', ') : '',
          countText: `${Number(item.lines) || 0}줄`,
          count: Number(item.lines) || 0
        }));
    }

    let pop = document.getElementById(popupId);
    if (!pop) {
      pop = document.createElement('div');
      pop.id = popupId;
      pop.className = 'gs-booru-ac';
      pop.hidden = true;
      pop.setAttribute('role', 'listbox');
      pop.setAttribute('aria-label', 'Danbooru 태그 자동완성');
      mountEl.appendChild(pop);
    } else if (pop.parentElement !== mountEl) {
      mountEl.appendChild(pop);
    }

    let activeField = null;
    let activeToken = null;
    let activeItems = [];
    let activeIndex = 0;
    let debounceTimer = null;
    let querySeq = 0;
    let activeListEl = null;
    let activePillEl = null;

    function appendHighlightedText(parent, text, query) {
      const str = String(text || '');
      const cleanQ = String(query || '').replace(/^(@|__)+/, '').trim().replace(/_/g, ' ');
      if (!cleanQ) {
        parent.appendChild(document.createTextNode(str));
        return;
      }
      const lowerStr = str.toLowerCase();
      const lowerQ = cleanQ.toLowerCase();
      let idx = lowerStr.indexOf(lowerQ);
      if (idx < 0 && cleanQ.includes(' ')) {
        idx = lowerStr.indexOf(cleanQ.replace(/ /g, '_').toLowerCase());
      }
      if (idx < 0) {
        parent.appendChild(document.createTextNode(str));
        return;
      }
      if (idx > 0) parent.appendChild(document.createTextNode(str.slice(0, idx)));
      const mark = document.createElement('mark');
      mark.textContent = str.slice(idx, idx + lowerQ.length);
      parent.appendChild(mark);
      if (idx + lowerQ.length < str.length) {
        parent.appendChild(document.createTextNode(str.slice(idx + lowerQ.length)));
      }
    }

    function paintActive(jump = false) {
      if (!activeListEl) return;
      const rows = activeListEl.querySelectorAll('.gs-booru-ac-item');
      let targetRow = null;
      rows.forEach((r, i) => {
        const on = i === activeIndex;
        r.classList.toggle('is-active', on);
        r.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) targetRow = r;
      });
      if (!activePillEl) return;
      if (jump) {
        activePillEl.style.transition = 'none';
        void activePillEl.offsetWidth;
      }
      if (targetRow) {
        activePillEl.style.setProperty('--py', `${targetRow.offsetTop}px`);
        activePillEl.style.setProperty('--ph', `${Math.max(26, targetRow.offsetHeight)}px`);
        activePillEl.style.setProperty('--po', '1');
        if (targetRow.scrollIntoView && !jump) targetRow.scrollIntoView({ block: 'nearest' });
      } else {
        activePillEl.style.setProperty('--po', '0');
      }
      if (jump) {
        void activePillEl.offsetWidth;
        activePillEl.style.transition = '';
      }
    }

    function close() {
      clearTimeout(debounceTimer);
      activeItems = [];
      activeIndex = 0;
      activeToken = null;
      activeListEl = null;
      activePillEl = null;
      pop.hidden = true;
      pop.classList.remove('is-opening');
      pop.textContent = '';
    }

    function positionPopup(field, caretPos) {
      const coords = measureCaretViewportCoords(field, caretPos);
      const maxW = Math.min(390, window.innerWidth - 16);
      const popH = Math.min(300, pop.offsetHeight || 240);
      const left = Math.max(8, Math.min(coords.left, window.innerWidth - maxW - 8));
      let top = coords.top + coords.lineHeight + 4;
      if (top + popH > window.innerHeight - 10 && coords.top - popH - 6 >= 8) {
        top = coords.top - popH - 6;
      }
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(Math.max(8, top))}px`;
    }

    function renderList() {
      const wasHidden = pop.hidden;
      pop.textContent = '';
      if (!activeItems.length) {
        pop.hidden = true;
        return;
      }
      const listEl = document.createElement('div');
      listEl.className = 'gs-booru-ac-list';
      const pill = document.createElement('i');
      pill.className = 'gs-booru-ac-pill';
      pill.setAttribute('aria-hidden', 'true');
      listEl.appendChild(pill);

      const qText = activeToken?.query || '';
      activeItems.forEach((item, idx) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'gs-booru-ac-item' + (idx === activeIndex ? ' is-active' : '');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', idx === activeIndex ? 'true' : 'false');
        row.dataset.index = String(idx);
        row.style.setProperty('--i', String(idx));

        const badge = document.createElement('span');
        badge.className = `gs-booru-ac-cat cat-${item.category}`;
        badge.textContent = item.categoryLabel || '일반';

        const mainCol = document.createElement('span');
        mainCol.className = 'gs-booru-ac-main';
        const title = document.createElement('strong');
        const labelText = (activeToken?.artistMode || item.insertPrefix === '@') ? `@${item.display}` : item.display;
        appendHighlightedText(title, labelText, qText);
        mainCol.appendChild(title);

        if (item.ko) {
          const ko = document.createElement('small');
          appendHighlightedText(ko, item.koGroup ? `${item.ko} · ${item.koGroup}` : item.ko, qText);
          mainCol.appendChild(ko);
        }
        // Korean description from the local Korean tag pack (danbooru-tag.mephistopheles.moe).
        if (item.koDesc) row.title = item.koDesc;

        const count = document.createElement('span');
        count.className = 'gs-booru-ac-count';
        count.textContent = item.countText || formatPostCount(item.count);

        const enter = document.createElement('span');
        enter.className = 'gs-booru-ac-enter';
        enter.setAttribute('aria-hidden', 'true');
        enter.textContent = '↵';

        row.append(badge, mainCol, count, enter);
        listEl.appendChild(row);
      });

      const foot = document.createElement('div');
      foot.className = 'gs-booru-ac-foot';
      foot.textContent = '↑↓ 이동 · Tab/Enter 삽입 · Esc 닫기 · @작가 · __와일드카드__';

      activeListEl = listEl;
      activePillEl = pill;
      pop.append(listEl, foot);
      pop.classList.toggle('is-opening', wasHidden);
      pop.hidden = false;
      if (activeField && activeToken) {
        positionPopup(activeField, activeToken.start);
      }
      paintActive(true);
    }

    function acceptIndex(index) {
      const item = activeItems[index];
      const field = activeField;
      const token = activeToken;
      if (!item || !field || !token) return false;
      const value = String(field.value || '');
      const afterText = value.slice(token.end);
      const inserted = formatInsertion(item, {
        kind: getKind(field),
        artistMode: token.artistMode,
        wildcardMode: token.wildcardMode || item.isWildcard === true,
        afterText
      });
      const nextValue = value.slice(0, token.start) + inserted + afterText;
      const nextCaret = token.start + inserted.length;
      field.value = nextValue;
      try {
        field.focus({ preventScroll: true });
        field.setSelectionRange(nextCaret, nextCaret);
      } catch {}
      close();
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }

    async function runQuery(field) {
      if (!isEnabled()) {
        close();
        return;
      }
      const caret = field.selectionStart ?? 0;
      const token = extractActiveToken(field.value, caret);
      if (!token) {
        close();
        return;
      }
      const seq = ++querySeq;
      activeField = field;
      activeToken = token;
      try {
        let items = [];
        if (token.wildcardMode && listWildcardsFn) {
          items = await getWildcardItems(token.query);
        } else if (!token.wildcardMode) {
          const res = await searchFn(token.query, { limit: 12 });
          items = Array.isArray(res?.items) ? res.items : [];
        }
        if (seq !== querySeq || document.activeElement !== field) return;
        if (!items.length) {
          close();
          return;
        }
        activeItems = items;
        activeIndex = 0;
        renderList();
      } catch {
        if (seq === querySeq) close();
      }
    }

    pop.addEventListener('mousedown', event => event.preventDefault());
    pop.addEventListener('pointermove', event => {
      const row = event.target.closest('.gs-booru-ac-item');
      if (!row) return;
      const idx = Number(row.dataset.index);
      if (Number.isInteger(idx) && idx !== activeIndex) {
        activeIndex = idx;
        paintActive(false);
      }
    });
    pop.addEventListener('click', event => {
      const row = event.target.closest('.gs-booru-ac-item');
      if (!row) return;
      acceptIndex(Number(row.dataset.index));
    });

    for (const id of fieldIds) {
      const field = document.getElementById(id);
      if (!field || field.dataset.booruAcBound === '1') continue;
      field.dataset.booruAcBound = '1';
      field.addEventListener('input', () => {
        if (!isEnabled()) { close(); return; }
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => runQuery(field), 55);
      });
      field.addEventListener('keydown', event => {
        if (pop.hidden || !activeItems.length || activeField !== field) return;
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          activeIndex = (activeIndex + 1) % activeItems.length;
          paintActive(false);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          activeIndex = (activeIndex - 1 + activeItems.length) % activeItems.length;
          paintActive(false);
        } else if (event.key === 'Tab' || (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey)) {
          event.preventDefault();
          event.stopPropagation();
          acceptIndex(activeIndex);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      });
      field.addEventListener('blur', () => {
        setTimeout(() => {
          if (document.activeElement !== field) close();
        }, 120);
      });
      field.addEventListener('scroll', () => {
        if (!pop.hidden && activeField === field && activeToken) {
          positionPopup(field, activeToken.start);
        }
      });
    }

    const onDocMouseDown = event => {
      if (pop.hidden) return;
      if (pop.contains(event.target) || (activeField && event.target === activeField)) return;
      close();
    };
    document.addEventListener('mousedown', onDocMouseDown);

    return {
      close,
      refreshWildcards: () => {
        wildcardCache = null;
        wildcardCacheAt = 0;
      },
      destroy: () => {
        close();
        document.removeEventListener('mousedown', onDocMouseDown);
        if (options.popupId || options.mountEl) pop.remove();
      }
    };
  }

  const api = {
    extractActiveToken,
    formatInsertion,
    formatPostCount,
    init
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BooruAutoComplete = api;
})(typeof window !== 'undefined' ? window : globalThis);
