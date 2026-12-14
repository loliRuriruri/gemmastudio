// Motion Prompt #067 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#067
// Motion Prompt #061 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#061
// Motion Prompt #057 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#057
'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HeaderReleaseHub = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_DATA = {
    appVersion: '0.2.0',
    latestRelease: 'v0.2.0 · 2026-12-14',
    commitHash: '079af87',
    channel: 'stable',
    channelLabel: 'Stable',
    repoUrl: 'https://github.com/loliRuriruri/gemmastudio',
    links: {
      repo: 'https://github.com/loliRuriruri/gemmastudio',
      releases: 'https://github.com/loliRuriruri/gemmastudio/releases',
      changelog: 'https://github.com/loliRuriruri/gemmastudio/commits/fix/active-llm-autoconnect-20261214',
      commit: 'https://github.com/loliRuriruri/gemmastudio/commit/079af87',
      docs: 'https://github.com/loliRuriruri/gemmastudio#readme'
    },
    notices: [],
    changes: []
  };

  const TABS = [
    { id: 'overview', label: '개요' },
    { id: 'updates', label: '업데이트' },
    { id: 'notices', label: '공지' },
    { id: 'links', label: '링크' }
  ];

  const FILTER_CATS = [
    { id: 'all', label: '전체' },
    { id: 'camera', label: '카메라' },
    { id: 'llm', label: 'LLM' },
    { id: 'stability', label: '안정화' },
    { id: 'ui', label: 'UI' }
  ];

  function normalizeModel(appInfo) {
    const src = (appInfo && appInfo.releaseInfo) || appInfo || {};
    const version = String(appInfo?.version || src.appVersion || DEFAULT_DATA.appVersion).trim();
    const commitHash = String(src.commitHash || DEFAULT_DATA.commitHash).trim();
    const latestRelease = String(src.latestRelease || `v${version}`).trim();
    const channel = String(src.channel || DEFAULT_DATA.channel).trim();
    const channelLabel = String(src.channelLabel || channel).trim();
    const links = {
      ...DEFAULT_DATA.links,
      ...(src.links && typeof src.links === 'object' ? src.links : {})
    };
    if (commitHash && !links.commit.endsWith(commitHash)) {
      links.commit = `${links.repo.replace(/\/+$/, '')}/commit/${commitHash}`;
    }
    const changes = Array.isArray(src.changes) ? src.changes.slice(0, 5) : [];
    const notices = Array.isArray(src.notices) ? src.notices.slice(0, 4) : [];
    const isUpToDate = latestRelease.includes(version);
    return {
      version,
      latestRelease,
      commitHash,
      channel,
      channelLabel,
      isUpToDate,
      links,
      changes,
      notices
    };
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function init(options = {}) {
    if (typeof document === 'undefined') return null;
    const host = document.getElementById('headerReleaseHub');
    const mega = document.getElementById('headerReleaseMega');
    if (!host || !mega) return null;

    const model = normalizeModel(options.appInfo);
    const openExternal = typeof options.openExternal === 'function' ? options.openExternal : null;
    const copyText = typeof options.copyText === 'function' ? options.copyText : null;
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};

    let isOpen = false;
    let activeTab = 'overview';
    const selectedCats = new Set();
    let openTimer = null;
    let closeTimer = null;

    const headerChipsHtml = [
      `<button type="button" class="hdr-chip hdr-chip-build" data-hdr-open-tab="overview" data-chip-kind="build" title="현재 빌드 버전 · ${escapeHtml(model.version)}">`,
      `<span class="hdr-chip-dot"></span><span>v${escapeHtml(model.version)}</span></button>`,
      `<button type="button" class="hdr-chip hdr-chip-latest" data-hdr-open-tab="updates" data-chip-kind="latest" title="최신 릴리즈 · ${escapeHtml(model.latestRelease)}">`,
      `<span>${escapeHtml(model.latestRelease)}</span></button>`,
      `<button type="button" class="hdr-chip hdr-chip-commit" data-hdr-copy-commit="1" title="커밋 ${escapeHtml(model.commitHash)} (클릭하여 복사)">`,
      `<code>${escapeHtml(model.commitHash)}</code></button>`,
      `<button type="button" class="hdr-chip hdr-chip-state" data-hdr-open-tab="notices" data-chip-kind="state" title="배포 채널 상태 · ${escapeHtml(model.channelLabel)}">`,
      `<span>${escapeHtml(model.channelLabel)}</span></button>`,
      `<button type="button" class="hdr-chip hdr-chip-changes" data-hdr-open-tab="updates" data-chip-kind="changes" title="최근 변경점 ${model.changes.length}건 보기">`,
      `<span>변경 ${model.changes.length}건</span></button>`,
      `<button type="button" class="hdr-mega-trigger" id="headerReleaseTrigger" aria-expanded="false" aria-controls="headerReleaseMega" title="버전·변경점·공지·GitHub 열기">`,
      `<span>업데이트</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>`
    ].join('');

    host.innerHTML = `<div class="hdr-strip" role="group" aria-label="빌드 상태 요약">${headerChipsHtml}</div>`;

    const checkSvg = '<svg class="hdr-filter-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
    const tabsHtml = TABS.map(t => `<button type="button" class="hdr-tab" role="tab" data-hdr-tab="${t.id}" aria-selected="${t.id === activeTab ? 'true' : 'false'}">${escapeHtml(t.label)}</button>`).join('');

    const filterChipsHtml = FILTER_CATS.map(c => {
      const isAll = c.id === 'all';
      return `<button type="button" class="hdr-filter-chip${isAll ? ' active' : ''}" data-hdr-filter="${c.id}" aria-pressed="${isAll ? 'true' : 'false'}">${checkSvg}<span>${escapeHtml(c.label)}</span></button>`;
    }).join('');

    const changeCardsHtml = model.changes.map(item => [
      `<article class="hdr-change-card" data-change-cat="${escapeHtml(item.category)}">`,
      `<div class="hdr-change-top"><span class="hdr-badge">${escapeHtml(item.categoryLabel)}</span>`,
      `<span class="hdr-change-meta">${escapeHtml(item.date)} · <code>${escapeHtml(item.commit)}</code></span></div>`,
      `<strong>${escapeHtml(item.title)}</strong>`,
      `<p>${escapeHtml(item.summary)}</p>`,
      `</article>`
    ].join('')).join('');

    const noticesHtml = model.notices.map(n => [
      `<article class="hdr-notice-card level-${escapeHtml(n.level || 'info')}">`,
      `<strong>${escapeHtml(n.title)}</strong>`,
      `<p>${escapeHtml(n.body)}</p>`,
      `</article>`
    ].join('')).join('');

    const linksHtml = [
      { key: 'repo', title: 'GitHub 저장소', desc: 'loliRuriruri/gemmastudio 소스 코드', url: model.links.repo },
      { key: 'releases', title: 'Releases', desc: '버전별 배포 이력 및 안정 태그', url: model.links.releases },
      { key: 'changelog', title: 'Changelog', desc: '최근 브랜치 커밋 및 변경 로그', url: model.links.changelog },
      { key: 'commit', title: `커밋 ${model.commitHash}`, desc: '현재 빌드 기준 커밋 상세 보기', url: model.links.commit },
      { key: 'docs', title: 'Docs / README', desc: '설치·운영·기능 안내 문서', url: model.links.docs }
    ].map(l => `<button type="button" class="hdr-link-card" data-hdr-url="${escapeHtml(l.url)}"><strong>${escapeHtml(l.title)}</strong><span>${escapeHtml(l.desc)}</span></button>`).join('');

    mega.innerHTML = [
      `<div class="hdr-mega-head">`,
      `  <div class="hdr-tabs" role="tablist" aria-label="릴리즈 상세 탭">${tabsHtml}<span class="hdr-tab-indicator" aria-hidden="true"></span></div>`,
      `  <div class="hdr-mega-meta">`,
      `    <span>빌드 v${escapeHtml(model.version)} (${escapeHtml(model.commitHash)})</span>`,
      `    <button type="button" class="hdr-mega-close" aria-label="닫기" title="닫기 (Esc)">✕</button>`,
      `  </div>`,
      `</div>`,
      `<div class="hdr-mega-body">`,
      `  <section class="hdr-tab-panel is-active" role="tabpanel" data-hdr-panel="overview">`,
      `    <div class="hdr-mega-cols">`,
      `      <div class="hdr-col"><h4>빌드 & 릴리즈</h4><dl class="hdr-kv">`,
      `        <div><dt>현재 앱 버전</dt><dd>v${escapeHtml(model.version)}</dd></div>`,
      `        <div><dt>최신 릴리즈</dt><dd>${escapeHtml(model.latestRelease)}</dd></div>`,
      `        <div><dt>커밋 해시</dt><dd><code>${escapeHtml(model.commitHash)}</code></dd></div>`,
      `        <div><dt>채널 상태</dt><dd>${escapeHtml(model.channelLabel)} · ${model.isUpToDate ? '최신 유지' : '업데이트 있음'}</dd></div>`,
      `      </dl></div>`,
      `      <div class="hdr-col"><h4>최근 변경점 (${model.changes.length}건)</h4><ul class="hdr-mini-list">`,
      model.changes.slice(0, 3).map(c => `<li><span class="hdr-badge">${escapeHtml(c.categoryLabel)}</span><span>${escapeHtml(c.title)}</span></li>`).join(''),
      `      </ul><button type="button" class="hdr-inline-more" data-hdr-switch-tab="updates">전체 변경점 ${model.changes.length}건 필터링 →</button></div>`,
      `      <div class="hdr-col"><h4>공지 · 바로가기</h4>`,
      model.notices[0] ? `<p class="hdr-col-notice"><strong>${escapeHtml(model.notices[0].title)}</strong><br>${escapeHtml(model.notices[0].body)}</p>` : '',
      `      <div class="hdr-quick-links">`,
      `        <button type="button" data-hdr-url="${escapeHtml(model.links.repo)}">GitHub</button>`,
      `        <button type="button" data-hdr-url="${escapeHtml(model.links.releases)}">Releases</button>`,
      `        <button type="button" data-hdr-url="${escapeHtml(model.links.changelog)}">Changelog</button>`,
      `        <button type="button" data-hdr-url="${escapeHtml(model.links.commit)}">Commit</button>`,
      `      </div></div>`,
      `    </div>`,
      `  </section>`,
      `  <section class="hdr-tab-panel" role="tabpanel" data-hdr-panel="updates" hidden>`,
      `    <div class="hdr-filter-bar" role="group" aria-label="변경점 분류 필터">${filterChipsHtml}</div>`,
      `    <div class="hdr-change-grid">${changeCardsHtml}</div>`,
      `  </section>`,
      `  <section class="hdr-tab-panel" role="tabpanel" data-hdr-panel="notices" hidden>`,
      `    <div class="hdr-notice-grid">${noticesHtml}</div>`,
      `  </section>`,
      `  <section class="hdr-tab-panel" role="tabpanel" data-hdr-panel="links" hidden>`,
      `    <div class="hdr-link-grid">${linksHtml}</div>`,
      `  </section>`,
      `</div>`
    ].join('');

    const trigger = host.querySelector('#headerReleaseTrigger');
    const indicator = mega.querySelector('.hdr-tab-indicator');

    function positionUnderline() {
      const btn = mega.querySelector(`.hdr-tab[data-hdr-tab="${activeTab}"]`);
      if (!btn || !indicator) return;
      indicator.style.width = `${btn.offsetWidth}px`;
      indicator.style.transform = `translateX(${btn.offsetLeft}px)`;
    }

    function setActiveTab(tabId) {
      if (!TABS.some(t => t.id === tabId)) return;
      activeTab = tabId;
      mega.querySelectorAll('.hdr-tab').forEach(btn => {
        const on = btn.dataset.hdrTab === tabId;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
      });
      mega.querySelectorAll('.hdr-tab-panel').forEach(panel => {
        const on = panel.dataset.hdrPanel === tabId;
        panel.hidden = !on;
        panel.classList.toggle('is-active', on);
      });
      requestAnimationFrame(positionUnderline);
    }

    function applyFilterChips() {
      const hasCustom = selectedCats.size > 0;
      mega.querySelectorAll('.hdr-filter-chip').forEach(chip => {
        const id = chip.dataset.hdrFilter;
        const on = id === 'all' ? !hasCustom : selectedCats.has(id);
        chip.classList.toggle('active', on);
        chip.setAttribute('aria-pressed', String(on));
      });
      mega.querySelectorAll('.hdr-change-card').forEach(card => {
        const matches = !hasCustom || selectedCats.has(card.dataset.changeCat);
        card.classList.toggle('is-dimmed', !matches);
        card.setAttribute('aria-hidden', String(!matches));
      });
    }

    function openMega(tabId) {
      clearTimeout(closeTimer);
      if (tabId) setActiveTab(tabId);
      if (!isOpen) {
        isOpen = true;
        mega.hidden = false;
        mega.classList.remove('is-closing');
        void mega.offsetWidth;
        mega.classList.add('is-open');
        host.classList.add('is-menu-open');
        if (trigger) trigger.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(positionUnderline);
      } else {
        requestAnimationFrame(positionUnderline);
      }
    }

    function closeMega() {
      clearTimeout(openTimer);
      if (!isOpen) return;
      isOpen = false;
      mega.classList.remove('is-open');
      mega.classList.add('is-closing');
      host.classList.remove('is-menu-open');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      setTimeout(() => {
        if (!isOpen) mega.hidden = true;
      }, 240);
    }

    function scheduleHoverClose() {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      closeTimer = setTimeout(closeMega, 180);
    }

    host.addEventListener('click', async event => {
      const commitBtn = event.target.closest('[data-hdr-copy-commit]');
      if (commitBtn) {
        if (copyText) {
          try { await copyText(model.commitHash); } catch {}
        } else if (navigator.clipboard?.writeText) {
          try { await navigator.clipboard.writeText(model.commitHash); } catch {}
        }
        showToast(`커밋 해시 ${model.commitHash} 복사됨`);
        openMega('links');
        return;
      }
      const chipTabBtn = event.target.closest('[data-hdr-open-tab]');
      if (chipTabBtn) {
        const targetTab = chipTabBtn.dataset.hdrOpenTab;
        if (isOpen && activeTab === targetTab) closeMega();
        else openMega(targetTab);
        return;
      }
      if (event.target.closest('#headerReleaseTrigger')) {
        if (isOpen) closeMega();
        else openMega(activeTab);
      }
    });

    if (trigger) {
      trigger.addEventListener('mouseenter', () => {
        clearTimeout(closeTimer);
        openTimer = setTimeout(() => openMega(activeTab), 90);
      });
    }
    host.addEventListener('mouseleave', scheduleHoverClose);
    mega.addEventListener('mouseenter', () => {
      clearTimeout(closeTimer);
      clearTimeout(openTimer);
    });
    mega.addEventListener('mouseleave', scheduleHoverClose);

    mega.addEventListener('click', event => {
      if (event.target.closest('.hdr-mega-close')) {
        closeMega();
        return;
      }
      const tabBtn = event.target.closest('[data-hdr-tab], [data-hdr-switch-tab]');
      if (tabBtn) {
        setActiveTab(tabBtn.dataset.hdrTab || tabBtn.dataset.hdrSwitchTab);
        return;
      }
      const filterBtn = event.target.closest('[data-hdr-filter]');
      if (filterBtn) {
        const cat = filterBtn.dataset.hdrFilter;
        if (cat === 'all') selectedCats.clear();
        else if (selectedCats.has(cat)) selectedCats.delete(cat);
        else selectedCats.add(cat);
        applyFilterChips();
        return;
      }
      const linkBtn = event.target.closest('[data-hdr-url]');
      if (linkBtn) {
        const url = linkBtn.dataset.hdrUrl;
        if (url && openExternal) openExternal(url);
        closeMega();
      }
    });

    document.addEventListener('pointerdown', event => {
      if (isOpen && !host.contains(event.target) && !mega.contains(event.target)) {
        closeMega();
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && isOpen) closeMega();
    });

    setActiveTab('overview');
    applyFilterChips();

    return {
      model,
      openMega,
      closeMega,
      setActiveTab,
      getState: () => ({
        isOpen,
        activeTab,
        selectedCategories: Array.from(selectedCats),
        headerHeight: host.closest('.chat-header')?.getBoundingClientRect().height || null
      })
    };
  }

  return { normalizeModel, init, TABS, FILTER_CATS };
});
