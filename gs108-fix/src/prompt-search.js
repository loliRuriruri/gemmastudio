'use strict';

// Search v2 returns one object. It does not attach status fields to an array.
(function (root) {
  const ALIASES = [
    { alias: '감우', canonicalTag: 'ganyu_(genshin_impact)', category: 4, label: 'Ganyu', kind: 'character' },
    { alias: '하츠네 미쿠', canonicalTag: 'hatsune_miku', category: 4, label: 'Hatsune Miku', kind: 'character' },
    { alias: '미쿠', canonicalTag: 'hatsune_miku', category: 4, label: 'Hatsune Miku', kind: 'character', ambiguousWith: ['yuki_miku'] },
    { alias: '유키 미쿠', canonicalTag: 'yuki_miku', category: 4, label: 'Yuki Miku', kind: 'character' },
    { alias: '원신', canonicalTag: 'genshin_impact', category: 3, label: 'Genshin Impact', kind: 'work' },
    { alias: '긴 머리', canonicalTag: 'long_hair', category: 0, label: 'long hair', kind: 'general' }
  ];

  const KIND_CATEGORIES = {
    general: new Set([0, 3, 5]),
    artist: new Set([1]),
    work: new Set([3]),
    character: new Set([4])
  };

  function normalizeAlias(value) {
    return String(value || '').normalize('NFKC').replace(/^@+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function localAliasHits(query, kind) {
    const needle = normalizeAlias(query);
    if (!needle) return [];
    const allowed = KIND_CATEGORIES[kind] || KIND_CATEGORIES.general;
    return ALIASES.filter(item => item.kind === kind || allowed.has(item.category))
      .filter(item => allowed.has(item.category))
      .filter(item => normalizeAlias(item.alias) === needle || normalizeAlias(item.label) === needle);
  }

  class HostCooldown {
    constructor() {
      this.until = new Map();
    }

    blocked(host, now) {
      const at = this.until.get(host) || 0;
      return (now == null ? Date.now() : now) < at;
    }

    retryAt(host) {
      const at = this.until.get(host);
      return at ? new Date(at).toISOString() : undefined;
    }

    note(host, response, now) {
      const base = now == null ? Date.now() : now;
      if (!response || response.status !== 429) return;
      const header = response.retryAfter;
      let delay = 60 * 1000;
      if (typeof header === 'number' && header >= 0) delay = header * 1000;
      else if (typeof header === 'string' && /^\d+$/.test(header.trim())) delay = Number(header.trim()) * 1000;
      else if (typeof header === 'string' && header.trim()) {
        const parsed = Date.parse(header);
        if (!Number.isNaN(parsed)) delay = Math.max(0, parsed - base);
      }
      this.until.set(host, base + delay);
    }
  }

  const sharedCooldown = new HostCooldown();

  function itemFromAlias(alias) {
    return {
      canonicalTag: alias.canonicalTag,
      category: alias.category,
      label: alias.label,
      matchedAlias: alias.alias,
      sourceRef: 'local-alias',
      ambiguousWith: alias.ambiguousWith || []
    };
  }

  function response(request, status, items, providers) {
    return {
      version: 2,
      requestId: request.requestId,
      kind: request.kind,
      query: request.query,
      status,
      items,
      providers
    };
  }

  function localPilotArtists(rows, query) {
    const needle = normalizeAlias(query);
    if (!needle) return [];
    return (Array.isArray(rows) ? rows : []).filter(row => {
      return normalizeAlias(row && row.artist) === needle || normalizeAlias(row && row.trigger) === needle;
    }).map(row => ({
      canonicalTag: row.artist,
      category: 1,
      label: String(row.artist || '').replace(/_/g, ' '),
      sourceRef: 'noob-wiki-pilot',
      postCount: Number(row.count) || 0
    }));
  }

  async function searchTagsV2(request, providers) {
    const query = request || {};
    if (query.version !== 2 || !query.requestId || !KIND_CATEGORIES[query.kind]) {
      return response(query, 'invalid', [], [{ source: 'local', state: 'not-used' }]);
    }
    if (query.cancelled === true) {
      return response(query, 'cancelled', [], [{ source: 'local', state: 'cancelled' }]);
    }
    const mode = query.mode === 'refresh' ? 'refresh' : 'on-miss';
    const allowed = KIND_CATEGORIES[query.kind];
    const canonical = ALIASES.find(item => item.canonicalTag === String(query.query || '').trim() && allowed.has(item.category));
    if (mode === 'on-miss' && canonical) {
      return response(query, 'ok', [itemFromAlias(canonical)], [
        { source: 'local', state: 'ok' },
        { source: 'autocomplete', state: 'not-used' },
        { source: 'tag-index', state: 'not-used' }
      ]);
    }
    const local = localAliasHits(query.query, query.kind);
    const ambiguous = local.some(item => item.ambiguousWith && item.ambiguousWith.length);
    const localItems = local.map(itemFromAlias);
    if (mode === 'on-miss' && localItems.length) {
      return response(query, ambiguous ? 'ok' : 'ok', localItems, [
        { source: 'local', state: 'ok' },
        { source: 'autocomplete', state: 'not-used' },
        { source: 'tag-index', state: 'not-used' }
      ]);
    }
    if (mode === 'on-miss' && !localItems.length && !providers) {
      return response(query, 'unmapped', [], [{ source: 'local', state: 'empty' }, { source: 'autocomplete', state: 'not-used' }]);
    }
    const online = providers && providers.online ? await providers.online(query) : null;
    const onlineItems = online && Array.isArray(online.items) ? online.items : [];
    const onlineState = online && online.state ? online.state : 'not-used';
    const items = localItems.concat(onlineItems.filter(item => {
      const allowed = KIND_CATEGORIES[query.kind];
      return item && allowed.has(item.category) && item.canonicalTag;
    }));
    let status = 'ok';
    if (!items.length && online && online.errorCode === 'structure') status = 'structure';
    else if (!items.length && onlineState === 'ok') status = 'empty';
    else if (!items.length && onlineState !== 'ok' && onlineState !== 'not-used') status = 'unavailable';
    else if (!items.length) status = 'unmapped';
    return response(query, status, items, [
      { source: 'local', state: localItems.length ? 'ok' : 'empty' },
      online ? { source: online.source || 'autocomplete', state: onlineState, errorCode: online.errorCode, retryAt: online.retryAt } : { source: 'autocomplete', state: 'not-used' }
    ]);
  }

  function asciiTagQueryWouldDrop(value) {
    return !/^[a-z0-9 ]+$/i.test(String(value || '').trim());
  }

  const api = {
    ALIASES,
    KIND_CATEGORIES,
    HostCooldown,
    sharedCooldown,
    normalizeAlias,
    localAliasHits,
    searchTagsV2,
    localPilotArtists,
    asciiTagQueryWouldDrop
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PromptSearch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
