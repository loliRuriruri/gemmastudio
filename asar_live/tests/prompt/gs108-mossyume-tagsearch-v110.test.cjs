'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const modelPresets = require(path.join(srcDir, 'model-presets.js'));
const mossWorkflow = require(path.join(srcDir, 'moss-workflow.js'));
const promptExtractor = require(path.join(srcDir, 'prompt-extractor.js'));
const promptContract = require(path.join(srcDir, 'prompt-contract.js'));
const creatorEstimates = require(path.join(srcDir, 'creator-estimates.js'));
const promptSearch = require(path.join(srcDir, 'prompt-search.js'));

function readSrc(name) {
  return fs.readFileSync(path.join(srcDir, name), 'utf8');
}

function sliceFunction(source, name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const rest = source.slice(match.index);
  const end = /^\}/m.exec(rest);
  assert.ok(end, `Unclosed function ${name}`);
  return rest.slice(0, end.index + 1);
}

function createFakeDom() {
  class FakeClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    add(...names) { names.forEach(n => this.set.add(n)); }
    remove(...names) { names.forEach(n => this.set.delete(n)); }
    contains(n) { return this.set.has(n); }
    toggle(n, force) {
      if (force === true) { this.set.add(n); return true; }
      if (force === false) { this.set.delete(n); return false; }
      if (this.set.has(n)) { this.set.delete(n); return false; }
      this.set.add(n);
      return true;
    }
  }

  class FakeElement {
    constructor(tagName = 'div', id = '') {
      this.tagName = String(tagName || 'div').toUpperCase();
      this.id = id;
      this.className = '';
      this.classList = new FakeClassList(this);
      this.dataset = {};
      this.attributes = {};
      this.style = {};
      this.children = [];
      this.parentNode = null;
      this.listeners = new Map();
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.hidden = false;
      this.open = false;
      this.tabIndex = 0;
      this.selectionStart = 0;
      this.selectionEnd = 0;
      this.isConnected = true;
      this.offsetParent = {};
      this.offsetWidth = 100;
      this._textContent = '';
    }
    get options() { return this.children; }
    get parentElement() { return this.parentNode; }
    get textContent() {
      if (this.children.length) return this.children.map(c => c.textContent || '').join('');
      return this._textContent;
    }
    set textContent(v) {
      this._textContent = String(v == null ? '' : v);
      this.children = [];
    }
    set innerHTML(html) {
      this._innerHTML = String(html || '');
      if (this._innerHTML.includes('data-weight-search')) {
        const dec = new FakeElement('button'); dec.dataset.weightDelta = '-0.1'; dec.textContent = '−';
        const inc = new FakeElement('button'); inc.dataset.weightDelta = '0.1'; inc.textContent = '+';
        const label = new FakeElement('span'); label.dataset.weightValue = '1'; label.textContent = '1.00';
        const searchBtn = new FakeElement('button'); searchBtn.dataset.weightSearch = '1'; searchBtn.textContent = '태그 검색';
        this.replaceChildren(dec, label, inc, searchBtn);
      }
    }
    get innerHTML() { return this._innerHTML || ''; }
    append(...nodes) {
      for (const node of nodes) {
        if (node && typeof node === 'object') {
          node.parentNode = this;
          this.children.push(node);
        }
      }
    }
    appendChild(node) { this.append(node); return node; }
    replaceChildren(...nodes) {
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (!this.parentNode) return;
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
      this.isConnected = false;
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = String(v);
      }
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatchEvent(event) {
      const ev = event || {};
      ev.target = ev.target || this;
      ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
      ev.stopPropagation = ev.stopPropagation || (() => { ev.propagationStopped = true; });
      let cur = this;
      while (cur && !ev.propagationStopped) {
        ev.currentTarget = cur;
        const list = cur.listeners.get(ev.type) || [];
        for (const fn of list) {
          const ret = fn.call(cur, ev);
          if (ret && typeof ret.catch === 'function') ret.catch(err => { throw err; });
        }
        cur = ev.bubbles === false ? null : cur.parentNode;
      }
      return !ev.defaultPrevented;
    }
    click(extra = {}) {
      this.dispatchEvent({ type: 'click', detail: 1, shiftKey: false, ...extra });
    }
    focus() { documentMock.activeElement = this; }
    select() {
      this.selectionStart = 0;
      this.selectionEnd = String(this.value || '').length;
    }
    setSelectionRange(s, e) {
      this.selectionStart = s;
      this.selectionEnd = e;
    }
    setRangeText(rep, start, end) {
      const val = String(this.value || '');
      this.value = val.slice(0, start) + rep + val.slice(end);
      this.selectionStart = this.selectionEnd = start + rep.length;
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    contains(other) {
      if (other === this) return true;
      return this.children.some(c => c.contains && c.contains(other));
    }
    closest(selector) {
      if (selector.startsWith('[') && selector.endsWith(']')) {
        const inner = selector.slice(1, -1).split('=')[0].trim();
        if (inner === 'hidden') return this.hidden ? this : (this.parentNode?.closest?.(selector) || null);
        if (inner.startsWith('data-')) {
          const camel = inner.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          if (camel in this.dataset) return this;
          return this.parentNode?.closest?.(selector) || null;
        }
      }
      if (selector.startsWith('.')) {
        const cls = selector.slice(1);
        if (this.classList.contains(cls)) return this;
        return this.parentNode?.closest?.(selector) || null;
      }
      return null;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const parts = String(selector || '').trim().split(/\s+/);
      if (parts.length > 1) {
        let roots = this.querySelectorAll(parts[0]);
        for (let i = 1; i < parts.length; i += 1) {
          const next = [];
          for (const r of roots) next.push(...r.querySelectorAll(parts[i]));
          roots = next;
        }
        return roots;
      }
      const out = [];
      const walk = node => {
        for (const child of node.children || []) {
          if (matchesSelector(child, selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    getBoundingClientRect() { return { left: 10, top: 10, width: 100, height: 24, right: 110, bottom: 34 }; }
    scrollIntoView() {}
  }

  function matchesSelector(el, selector) {
    if (!el) return false;
    const eqMatch = selector.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (eqMatch) {
      const [, attr, expected] = eqMatch;
      if (attr.startsWith('data-')) {
        const camel = attr.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        return String(el.dataset[camel] ?? '') === expected;
      }
      return el.getAttribute(attr) === expected;
    }
    if (selector.startsWith('[') && selector.endsWith(']')) {
      const attr = selector.slice(1, -1);
      if (attr.startsWith('data-')) {
        const camel = attr.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        return camel in el.dataset;
      }
      return attr in el.attributes;
    }
    if (selector.startsWith('.')) {
      const cls = selector.slice(1);
      return el.classList.contains(cls) || String(el.className || '').split(/\s+/).includes(cls);
    }
    if (selector.startsWith('#')) return el.id === selector.slice(1);
    return el.tagName.toLowerCase() === selector.toLowerCase();
  }

  const byId = new Map();
  const docListeners = new Map();
  const winListeners = new Map();
  const register = el => { if (el.id) byId.set(el.id, el); body.appendChild(el); return el; };

  const body = new FakeElement('body');
  const documentMock = {
    body,
    activeElement: null,
    getElementById(id) { return byId.get(id) || body.querySelector(`#${id}`) || null; },
    createElement(tag) { return new FakeElement(tag); },
    createElementNS(_ns, tag) { return new FakeElement(tag); },
    querySelectorAll(sel) { return body.querySelectorAll(sel); },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of docListeners.get(ev.type) || []) fn(ev);
    },
    register
  };

  const windowMock = {
    location: { protocol: 'file:' },
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      for (const fn of winListeners.get(ev.type) || []) fn(ev);
    }
  };

  return { FakeElement, documentMock, windowMock, register };
}

test('1. MossYume catalog registration, ER-SDE allowlist, independent mode presets, and cross-tab non-leakage', () => {
  assert.equal(modelPresets.MOSS_SAMPLER_OPTIONS.some(o => o.value === 'er_sde'), true);

  const yumeKey = modelPresets.resolveModelKey('moss', 'MossYume_v02_int8_convrot.safetensors');
  const yumeV1Key = modelPresets.resolveModelKey('moss', 'MossYume_v01_int8_convrot.safetensors');
  const baseKey = modelPresets.resolveModelKey('moss', 'moss_image_base_int8_convrot.safetensors');
  const sftKey = modelPresets.resolveModelKey('moss', '');
  assert.equal(yumeKey.modelKey, 'moss:yume_int8');
  assert.equal(yumeV1Key.modelKey, 'moss:yume_int8');
  assert.equal(baseKey.modelKey, 'moss:base_int8');
  assert.equal(sftKey.modelKey, 'moss:sft_int8');

  const yumeText = modelPresets.resolveTarget({ kind: 'moss', mode: 'text', modelName: 'MossYume_v02_int8_convrot.safetensors' });
  assert.equal(yumeText.defaults.steps, 30);
  assert.equal(yumeText.defaults.cfg, 4);
  assert.equal(yumeText.defaults.sampler, 'er_sde');
  assert.equal(yumeText.defaults.scheduler, 'simple');
  assert.equal(yumeText.defaults.shift, 5);
  assert.equal(yumeText.defaults.slg, true);
  assert.equal(yumeText.provenance, 'official');
  assert.match(yumeText.basis, /CFG 3~5|3~5/);
  assert.match(yumeText.basis, /MOSS 아키텍처 기반 비교 후보/);

  const yumeImg = modelPresets.resolveTarget({ kind: 'moss', mode: 'image', modelName: 'MossYume_v02_int8_convrot.safetensors' });
  const yumeInpaint = modelPresets.resolveTarget({ kind: 'moss', mode: 'inpaint', modelName: 'MossYume_v02_int8_convrot.safetensors' });
  const yumeSnap = modelPresets.resolveTarget({ kind: 'moss', mode: 'text', useSnapRef: true, modelName: 'MossYume_v02_int8_convrot.safetensors' });
  assert.notEqual(yumeImg.modeKey, yumeText.modeKey);
  assert.notEqual(yumeInpaint.modeKey, yumeText.modeKey);
  assert.notEqual(yumeSnap.modeKey, yumeText.modeKey);
  assert.equal(yumeImg.provenance, 'experimental');
  assert.equal(yumeSnap.provenance, 'experimental');

  const sftText = modelPresets.resolveTarget({ kind: 'moss', mode: 'text', modelName: '' });
  assert.equal(sftText.defaults.steps, 50);
  assert.equal(sftText.defaults.cfg, 3);
  assert.equal(sftText.defaults.sampler, 'euler');

  assert.equal(creatorEstimates.workload({ kind: 'moss', mode: 'text', modelName: 'MossYume_v02_int8_convrot.safetensors' }).key, 'moss:text:generate:default:mossyume');
  assert.equal(creatorEstimates.workload({ kind: 'moss', mode: 'text', modelName: '' }).key, 'moss:text:generate:default:sft');

  const mainSrc = readSrc('main.js');
  const htmlSrc = readSrc('index.html');
  assert.match(htmlSrc, /<select id="creatorMossSampler">[\s\S]*?<option value="er_sde">ER-SDE<\/option>/);
  assert.match(htmlSrc, /<select id="creatorMossSize">[\s\S]*?<option value="2048x2048">2048×2048/);
  assert.match(htmlSrc, /id="creatorMossPresetSft"[\s\S]*id="creatorMossPresetBase"[\s\S]*id="creatorMossPresetYume"/);

  // Required 'moss' download entry must NOT depend on 'moss-yume'; moss-yume is optional.
  assert.match(mainSrc, /"features":\s*\[\s*"moss-yume"\s*\]/);
  assert.match(mainSrc, /"relativePath":\s*"Creator\/ComfyUI\/models\/diffusion_models\/MossYume_v02_int8_convrot\.safetensors"[\s\S]*?"sha256":\s*"bbf7803190057c7720d5b87b53f8acb57f978094ff69177e9914f56cf44d892a"/i);

  // Verify CREATOR_TAB_DEFAULT_MODELS classifies MossYume exclusively under moss and excludes it from qwen/real/ming/anima.
  const tabMatch = mainSrc.match(/const CREATOR_TAB_DEFAULT_MODELS = \{[\s\S]*?\};/);
  assert.ok(tabMatch);
  assert.match(tabMatch[0], /moss:\s*\[[\s\S]*MossYume_v02_int8_convrot\.safetensors[\s\S]*\],\s*qwen:/);
  assert.doesNotMatch(tabMatch[0].split('moss:')[0], /MossYume/);
  assert.match(mainSrc, /'mossyume_v02_int8_convrot\.safetensors':\s*\{[\s\S]*?verifiedOfficial:\s*false[\s\S]*?snapRefVerified:\s*false/);
});

test('2. Moss.build UNETLoader, ER-SDE graph compilation, and prompt policy/cache key isolation', () => {
  const compiled = mossWorkflow.build({
    mode: 'text',
    modelName: 'MossYume_v02_int8_convrot.safetensors',
    prompt: '1girl, solo, silver hair, cathedral sunlight',
    steps: 30,
    cfg: 4,
    sampler: 'er_sde',
    scheduler: 'simple',
    shift: 5,
    slg: true,
    size: '2048x2048',
    seed: 123456
  });
  const nodes = Object.values(compiled.graph);
  const unet = nodes.find(n => n.class_type === 'UNETLoader');
  const ksampler = nodes.find(n => n.class_type === 'KSampler');
  const latent = nodes.find(n => n.class_type === 'EmptyFlux2LatentImage');
  assert.equal(unet.inputs.unet_name, 'MossYume_v02_int8_convrot.safetensors');
  assert.equal(ksampler.inputs.sampler_name, 'er_sde');
  assert.equal(ksampler.inputs.scheduler, 'simple');
  assert.equal(ksampler.inputs.steps, 30);
  assert.equal(ksampler.inputs.cfg, 4);
  assert.equal(latent.inputs.width, 2048);
  assert.equal(latent.inputs.height, 2048);

  // Prompt policy preservation & MossYume branch isolation
  assert.equal(promptExtractor.PROMPT_POLICY_REVISION, 'gs108-official-presets-v3.3-20261214');
  assert.equal(promptExtractor.mossProfile('MossYume_v02_int8_convrot.safetensors'), 'yume');
  assert.equal(promptExtractor.mossProfile('moss_image_base_int8_convrot.safetensors'), 'base');
  assert.equal(promptExtractor.mossProfile('moss_image_sft_int8_convrot.safetensors'), 'sft');

  const yumeInstr = promptExtractor.mossInstruction('yume', 'text');
  const sftInstr = promptExtractor.mossInstruction('sft', 'text');
  assert.match(yumeInstr, /MossYume/);
  assert.match(yumeInstr, /Danbooru tags \+ detailed natural language/);
  assert.match(yumeInstr, /Do NOT invent.*masterpiece/i);
  assert.notEqual(yumeInstr, sftInstr);

  const keyYume = promptContract.makeConversionKey({ kind: 'moss', mode: 'text', modelName: 'MossYume_v02_int8_convrot.safetensors', modelProfile: 'yume', policyRevision: promptExtractor.MOSS_YUME_POLICY_REVISION });
  const keySft = promptContract.makeConversionKey({ kind: 'moss', mode: 'text', modelName: 'moss_image_sft_int8_convrot.safetensors', modelProfile: 'sft', policyRevision: promptExtractor.PROMPT_POLICY_REVISION });
  const keyBase = promptContract.makeConversionKey({ kind: 'moss', mode: 'text', modelName: 'moss_image_base_int8_convrot.safetensors', modelProfile: 'base', policyRevision: promptExtractor.PROMPT_POLICY_REVISION });
  assert.notEqual(keyYume, keySft);
  assert.notEqual(keyYume, keyBase);
});

test('3. PromptContract search extraction, weight preservation, duplicate prevention, and Ming/MOSS JSON syntax guard', () => {
  // Selection + weight stripping must not alter original text
  const weighted = '1girl, (gentildonna_(umamusume):1.25), long_hair';
  const selExtract = promptContract.extractSearchQuery(weighted, 7, 37, { preferCaretToken: false });
  assert.equal(selExtract.query, 'gentildonna_(umamusume)');
  assert.equal(weighted, '1girl, (gentildonna_(umamusume):1.25), long_hair');

  // Caret extraction inside weighted token
  const caretExtract = promptContract.extractSearchQuery(weighted, 16, 16, { preferCaretToken: true });
  assert.equal(caretExtract.query, 'gentildonna_(umamusume)');
  assert.equal(caretExtract.start, 7);
  assert.equal(caretExtract.end, 37);

  // Korean + Japanese extraction across spaces/commas
  const koPrompt = '젠틸돈나, 검은 긴머리, 붉은 드레스';
  const koCaret = promptContract.extractSearchQuery(koPrompt, 2, 2, { preferCaretToken: true });
  assert.equal(koCaret.query, '젠틸돈나');
  const jaPrompt = 'ジェンティルドンナ, 赤いドレス';
  const jaCaret = promptContract.extractSearchQuery(jaPrompt, 3, 3, { preferCaretToken: true });
  assert.equal(jaCaret.query, 'ジェンティルドンナ');

  // Replace with preserveWeight
  const replaced = promptContract.applySearchInsertion(weighted, selExtract.start, selExtract.end, 'gold_ship_(umamusume)', {
    mode: 'replace',
    preserveWeight: true,
    dedupe: true
  });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.text, '1girl, (gold_ship_(umamusume):1.25), long_hair');

  // Duplicate normalization (_ vs space) skips redundant insertion
  const dup = promptContract.applySearchInsertion('1girl, long hair, smile', 22, 22, 'long_hair', {
    mode: 'insert',
    dedupe: true
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate');
  assert.equal(dup.text, '1girl, long hair, smile');

  // Ming/MOSS JSON syntax guard blocks mid-JSON insertion while allowing prose prefix before JSON
  const layoutText = '1girl, red dress in ballroom\n\n{\n  "layout": [{"label": "girl", "bbox": [100, 100, 600, 900]}]\n}';
  const jsonInsidePos = layoutText.indexOf('"girl"') + 2;
  const blocked = promptContract.applySearchInsertion(layoutText, jsonInsidePos, jsonInsidePos, 'solo', {
    mode: 'insert',
    isMingOrMoss: true
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'json-guard');

  const safeInsert = promptContract.applySearchInsertion(layoutText, 16, 16, 'silver_jewelry', {
    mode: 'insert',
    isMingOrMoss: true
  });
  assert.equal(safeInsert.ok, true);
  assert.match(safeInsert.text, /silver_jewelry/);
  assert.match(safeInsert.text, /"layout": \[\{"label": "girl"/);
});

test('4. Reconversion retains manual search-inserted tags and MOSS Layout JSON suffix', () => {
  const prevAuto = '1girl, red_dress, sunset\n\n{"layout":[{"label":"girl","bbox":[100,100,600,900]}]}';
  const afterInsert = promptContract.applySearchInsertion(prevAuto, 16, 16, 'gentildonna_(umamusume)', {
    mode: 'insert',
    isMingOrMoss: true
  });
  assert.equal(afterInsert.ok, true);

  const editsOrdered = promptContract.analyzeManualEdits(prevAuto, afterInsert.text);
  assert.equal(editsOrdered.replacedAll, false);
  assert.equal(editsOrdered.addedTags.includes('gentildonna_(umamusume)'), true);

  const newAuto = '1girl, crimson_gown, twilight\n\n{"layout":[{"label":"girl","bbox":[100,100,600,900]}]}';
  const merged = promptContract.mergeConvertedEdits(newAuto, editsOrdered, { preserveManualEdits: true });
  assert.match(merged.text, /crimson_gown/);
  assert.match(merged.text, /gentildonna_\(umamusume\)/);
  assert.match(merged.text, /"layout":\[\{"label":"girl"/);
});

test('5. Renderer MOSS preset bar, SnapRef normal/snapRef restoration, and integrated search UI interactions', async () => {
  const rendererSrc = readSrc('renderer.js');
  const { FakeElement, documentMock, windowMock, register } = createFakeDom();

  const ids = [
    'creatorMossPresetRow', 'creatorMossPresetSft', 'creatorMossPresetBase', 'creatorMossPresetYume',
    'creatorMossModel', 'creatorMossSnapRefModelSelect', 'creatorMossSteps', 'creatorMossCfg',
    'creatorMossSampler', 'creatorMossScheduler', 'creatorMossShift', 'creatorMossDenoise',
    'creatorMossSlg', 'creatorMossUseSnapRef', 'creatorMossMode', 'creatorMossPrompt', 'creatorMossRsCommon',
    'creatorMossReadiness', 'creatorAnimaPrompt', 'creatorUseSamplerRecommend', 'creatorSamplerApplyScope',
    'u471SearchDialog', 'u471SearchInput', 'u471Results', 'u471Status', 'u471TargetLabel', 'u471CloseBtn',
    'u471FilterTabs', 'u471ReplaceMode', 'u471PreserveWeight', 'u471InsertMultiBtn', 'u471UndoBtn',
    'u471FeedbackBanner', 'u471FeedbackText', 'u471FeedbackCloseBtn',
    'u471CharDetail', 'u471CharDetailName', 'u471CharDetailMeta', 'u471CharDetailSource', 'u471CharTraitList',
    'u471InsertCharOnlyBtn', 'u471InsertCharAppearBtn', 'u471LookupAppearBtn',
    'creatorQuickSearchBtn', 'chatQuickSearchBtn', 'promptInput',
    'creatorPromptContextMenu', 'creatorPromptCtxSearch', 'creatorPromptCtxCopy', 'creatorPromptCtxCut', 'creatorPromptCtxPaste'
  ];
  for (const id of ids) {
    const tag = id.includes('Prompt') && !id.includes('ContextMenu') && !id.includes('Ctx') || id === 'promptInput' || id === 'creatorMossRsCommon' ? 'textarea' : 'div';
    register(new FakeElement(tag, id));
  }
  const assistWrap = new FakeElement('div');
  const assistEl = new FakeElement('div');
  assistEl.classList.add('creator-prompt-assist');
  assistWrap.append(documentMock.getElementById('creatorMossPrompt'), assistEl);
  documentMock.body.append(assistWrap);
  const ctxMenuEl = documentMock.getElementById('creatorPromptContextMenu');
  ['creatorPromptCtxSearch', 'creatorPromptCtxCopy', 'creatorPromptCtxCut', 'creatorPromptCtxPaste'].forEach((cid, i) => {
    const b = documentMock.getElementById(cid);
    b.dataset.promptCtx = ['search', 'copy', 'cut', 'paste'][i];
    ctxMenuEl.append(b);
  });
  const sftBtn = documentMock.getElementById('creatorMossPresetSft'); sftBtn.dataset.mossPreset = 'sft_int8';
  const baseBtn = documentMock.getElementById('creatorMossPresetBase'); baseBtn.dataset.mossPreset = 'base_int8';
  const yumeBtn = documentMock.getElementById('creatorMossPresetYume'); yumeBtn.dataset.mossPreset = 'yume_int8';
  documentMock.getElementById('creatorMossPresetRow').append(sftBtn, baseBtn, yumeBtn);

  const scopes = ['all', 'character', 'artist', 'work', 'tag'];
  for (const s of scopes) {
    const b = new FakeElement('button');
    b.dataset.u471Scope = s;
    if (s === 'all') b.classList.add('is-active');
    documentMock.getElementById('u471FilterTabs').append(b);
  }
  documentMock.getElementById('creatorMossMode').value = 'text';
  documentMock.getElementById('creatorMossSampler').value = 'euler';
  documentMock.getElementById('creatorMossScheduler').value = 'sgm_uniform';
  documentMock.getElementById('creatorMossSteps').value = '50';
  documentMock.getElementById('creatorMossCfg').value = '3';
  documentMock.getElementById('creatorMossShift').value = '5';
  documentMock.getElementById('creatorMossSlg').checked = true;
  documentMock.getElementById('creatorUseSamplerRecommend').checked = true;
  documentMock.getElementById('creatorSamplerApplyScope').value = 'all';

  let toastMessages = [];
  const sampleCsv = 'gentildonna (umamusume),4,4227,"[ 캐릭터 > 젠틸돈나 ] 우마무스메 프리티 더비 · 붉은 리본 · 갈색 긴머리, 키워드: <젠틸돈나>, 우마무스메, 젠틸돈나, Gentildonna, ジェンティルドンナ"\n'
    + 'gentildonna_other,4,99999,"[ 기타 ] 키워드: 젠틸돈나 변형"\n';

  let pendingSearchResolver = null;
  let searchCallCount = 0;

  const ctx = {
    window: windowMock,
    document: documentMock,
    navigator: { platform: 'Win32', clipboard: { writeText: async () => {} } },
    performance: { now: () => 0 },
    Event: class Event { constructor(type, opts = {}) { this.type = type; this.bubbles = !!opts.bubbles; } },
    setTimeout,
    clearTimeout,
    Promise,
    Set,
    Map,
    Array,
    Number,
    String,
    Boolean,
    Object,
    Math,
    JSON,
    CREATOR_ARTIST_KINDS: ['real', 'anima', 'qwen', 'moss', 'ming'],
    state: {
      creatorOpen: true,
      creatorTab: 'moss',
      creator: { mossSupported: true, capabilities: { moss: true } },
      settings: { creatorUseSamplerRecommend: true, creatorSamplerApplyScope: 'all' }
    },
    creatorFormRevision: 1,
    creatorConversionEpoch: 0,
    creatorModelSelection: { moss: '', real: '', anima: '', qwen: '', ming: '' },
    creatorMossModeModels: { normal: '', snapRef: 'moss_image_base_int8_convrot.safetensors' },
    creatorMossAppliedMode: false,
    creatorMossAutoSwitchNotice: '',
    creatorModelChoicesCache: {
      moss: {
        defaultModel: 'moss_image_sft_int8_convrot.safetensors',
        defaultLabel: 'MOSS-Image SFT INT8',
        models: [
          { name: 'moss_image_sft_int8_convrot.safetensors', label: 'MOSS-Image SFT INT8', isDefault: true, compat: { id: 'sft_int8', name: 'MOSS-Image SFT INT8', badge: '공식 기본 + SnapRef 호환', verifiedOfficial: true, snapRefCompatible: true } },
          { name: 'moss_image_base_int8_convrot.safetensors', label: 'MOSS-Image Base INT8', compat: { id: 'base_int8', name: 'MOSS-Image Base INT8', badge: 'SnapRef 1순위 공식 호환', verifiedOfficial: true, snapRefCompatible: true } },
          { name: 'MossYume_v02_int8_convrot.safetensors', label: 'MossYume v0.2 INT8 (실험 · 호환성 미검증)', compat: { id: 'yume_int8', name: 'MossYume v0.2 INT8', badge: 'SnapRef 호환성 미검증 (실험)', verifiedOfficial: false, snapRefCompatible: false } }
        ]
      }
    },
    elements: { creatorGenerateButton: new FakeElement('button') },
    saveCreatorForm() { ctx.creatorFormRevision += 1; },
    PromptExtractor: promptExtractor,
    PromptContract: promptContract,
    ModelPresets: modelPresets,
    creatorPromptFieldState: new WeakMap(),
    creatorWeightField: null,
    creatorBooruAcCtrl: { close() {} },
    closeCreatorWeightPopover() { const p = documentMock.getElementById('creatorWeightPopover'); if (p) p.hidden = true; },
    creatorPromptTextarea(container) { return container?.querySelector?.('textarea') || null; },
    creatorChecked(id) { return Boolean(documentMock.getElementById(id)?.checked); },
    creatorInputValue(id) { return String(documentMock.getElementById(id)?.value ?? ''); },
    creatorModelSelect(tab) { return tab === 'moss' ? documentMock.getElementById('creatorMossModel') : null; },
    creatorUsesRecommendedSampler() { return Boolean(documentMock.getElementById('creatorUseSamplerRecommend')?.checked); },
    creatorRecommendationScope() { return documentMock.getElementById('creatorSamplerApplyScope')?.value || 'all'; },
    creatorRecommendationApplyMode() { return documentMock.getElementById('creatorSamplerApplyScope')?.value || 'all'; },
    creatorPresetContext(kind) {
      return {
        kind,
        mode: documentMock.getElementById('creatorMossMode').value || 'text',
        useSnapRef: creatorCheckedMock('creatorMossUseSnapRef'),
        modelName: ctx.creatorModelSelection.moss
      };
    },
    resolveCreatorRecommendation(c) { return modelPresets.resolveTarget(c); },
    renderCreatorModelPicker() {},
    renderCreatorTabLoras() {},
    syncCreatorModelNote() { ctx.syncMossPresetButtons(); },
    renderCreatorMossFeatureTests() {},
    syncCreatorSamplerRecommend() {},
    syncPromptConversionStatus() {},
    addCreatorArtist(r) { ctx._slotAdded = { type: 'artist', r }; },
    addCreatorStyle(r) { ctx._slotAdded = { type: 'work', r }; },
    addCreatorTag(r) { ctx._slotAdded = { type: 'tag', r }; },
    showToast(msg) { toastMessages.push(msg); },
    creatorSearchV2: async (kind, raw) => {
      searchCallCount += 1;
      if (raw === 'rate429') return { status: 'unavailable', rows: [], providers: [{ source: 'autocomplete', errorCode: 429 }] };
      if (raw === 'stale_old') {
        return await new Promise(resolve => {
          pendingSearchResolver = () => resolve({
            status: 'ok',
            rows: [{ tag: 'old_stale_tag', name: 'stale', category: 0, count: 10 }]
          });
        });
      }
      return { status: 'empty', rows: [], providers: [] };
    }
  };
  function creatorCheckedMock(id) { return Boolean(documentMock.getElementById(id)?.checked); }
  windowMock.ModelPresets = modelPresets;
  windowMock.PromptContract = promptContract;
  windowMock.PromptExtractor = promptExtractor;
  windowMock.gemma = {
    loadCharacterData: async () => ({ ok: true, text: sampleCsv }),
    searchDanbooruArtists: async () => [],
    searchDanbooruStyles: async () => [],
    searchDanbooruTags: async q => (String(q || '').includes('new') ? [{ tag: 'new_fast_tag', name: 'new_fast', category: 0, count: 500 }] : [])
  };

  vm.createContext(ctx);

  // Run GemmaCharSearch + MOSS helpers + weight popover + context menu + initU471PromptSearch from actual renderer.js
  const funcs = [
    'isMossSnapRefActive', 'mossCheckpointCompatInfo', 'defaultMossSnapRefModel',
    'resolveMossModeModelSelection', 'mossActiveModelKey', 'syncMossPresetButtons',
    'applyMossRecommendationToForm', 'applyMossPreset', 'syncMossModeCheckpoint',
    'syncMossReadiness', 'ensureCreatorWeightPopover', 'refreshCreatorWeightPopover', 'ensureCreatorPromptContextMenu',
    'bindCreatorPromptWeight', 'openCreatorPromptWeight'
  ];
  vm.runInContext(funcs.map(fn => sliceFunction(rendererSrc, fn)).join('\n\n'), ctx);
  const charStart = rendererSrc.indexOf(' * GS-3: 캐릭터 검색');
  const charEndMarker = '}(typeof window !== \'undefined\' ? window : globalThis));';
  const charEnd = rendererSrc.indexOf(charEndMarker, charStart) + charEndMarker.length;
  const charBlock = rendererSrc.slice(rendererSrc.indexOf('(function (root)', charStart), charEnd);
  assert.ok(charBlock.includes('root.GemmaCharSearch'), 'Expected non-empty GemmaCharSearch block');
  vm.runInContext(charBlock, ctx);
  const u471Block = rendererSrc.slice(rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471'), rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471 끝 ===== */') + 44);
  vm.runInContext(u471Block, ctx);

  // Test MOSS 3-model preset button + SnapRef mode switch + restore
  ctx.applyMossPreset('moss:yume_int8');
  assert.equal(ctx.creatorModelSelection.moss, 'MossYume_v02_int8_convrot.safetensors');
  assert.equal(ctx.creatorMossModeModels.normal, 'MossYume_v02_int8_convrot.safetensors');
  assert.equal(documentMock.getElementById('creatorMossSteps').value, '30');
  assert.equal(documentMock.getElementById('creatorMossCfg').value, '4');
  assert.equal(documentMock.getElementById('creatorMossSampler').value, 'er_sde');
  assert.equal(documentMock.getElementById('creatorMossScheduler').value, 'simple');
  assert.equal(yumeBtn.classList.contains('is-active'), true);

  // Enable SnapRef -> switches to Base (snapRef model), disabling restores MossYume
  documentMock.getElementById('creatorMossUseSnapRef').checked = true;
  ctx.syncMossModeCheckpoint({ notify: false });
  assert.equal(ctx.creatorModelSelection.moss, 'moss_image_base_int8_convrot.safetensors');

  documentMock.getElementById('creatorMossUseSnapRef').checked = false;
  ctx.syncMossModeCheckpoint({ notify: false });
  assert.equal(ctx.creatorModelSelection.moss, 'MossYume_v02_int8_convrot.safetensors');

  // Auto-recommend OFF preserves manual values when switching models
  documentMock.getElementById('creatorUseSamplerRecommend').checked = false;
  documentMock.getElementById('creatorMossSteps').value = '42';
  ctx.applyMossPreset('moss:base_int8'); // explicit button click applies recommendation
  assert.equal(documentMock.getElementById('creatorMossSteps').value, '50');

  // Test double-click weight popover preserves - / + AND includes tag search button
  const mossPrompt = documentMock.getElementById('creatorMossPrompt');
  mossPrompt.value = '1girl, (gentildonna_(umamusume):1.2), long_hair';
  ctx.bindCreatorPromptWeight();
  mossPrompt.setSelectionRange(7, 35);
  mossPrompt.dispatchEvent({ type: 'dblclick', clientX: 20, clientY: 20 });
  await new Promise(r => setTimeout(r, 20));
  const pop = documentMock.getElementById('creatorWeightPopover');
  assert.ok(pop, 'Weight popover should exist after dblclick');
  assert.equal(pop.hidden, false, 'Weight popover should be visible after dblclick');
  assert.ok(pop.querySelector('[data-emphasis="-0.1"]'), 'Minus button preserved');
  assert.ok(pop.querySelector('[data-emphasis="0.1"]'), 'Plus button preserved');
  assert.ok(pop.querySelector('[data-weight-search="1"]'), 'Search button added');

  // Right-click context menu opens & includes search/copy/cut/paste
  mossPrompt.dispatchEvent({ type: 'contextmenu', clientX: 40, clientY: 50 });
  const ctxMenu = ctx.ensureCreatorPromptContextMenu();
  assert.ok(ctxMenu.querySelector('[data-prompt-ctx="search"]'));
  assert.ok(ctxMenu.querySelector('[data-prompt-ctx="copy"]'));
  assert.ok(ctxMenu.querySelector('[data-prompt-ctx="cut"]'));
  assert.ok(ctxMenu.querySelector('[data-prompt-ctx="paste"]'));
  assert.equal(ctxMenu.hidden, false);

  // Clicking "태그 검색" from context menu opens GemmaPromptSearch via (target, opts) positional signature!
  documentMock.getElementById('creatorPromptCtxSearch').click();
  let sState = windowMock.GemmaPromptSearch.getSessionState();
  assert.equal(sState.open, true);
  assert.equal(sState.sourceType, 'context-menu');
  assert.equal(sState.query, 'gentildonna_(umamusume)');

  // Verify Korean search prioritizes exact alias (젠틸돈나 -> gentildonna (umamusume), not gentildonna_other with 99999)
  const searchInput = documentMock.getElementById('u471SearchInput');
  searchInput.value = '젠틸돈나';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 220));
  const firstRow = documentMock.getElementById('u471Results').children[0];
  assert.ok(firstRow, 'Should render character search result row');
  assert.match(firstRow.textContent, /gentildonna \(umamusume\)/);
  assert.equal(documentMock.getElementById('u471CharDetail').hidden, false);

  // Click "외형 태그 함께 삽입" -> skips duplicate character tag cleanly & appends hair traits after it without overwriting weighted char
  documentMock.getElementById('u471InsertCharAppearBtn').click();
  assert.match(mossPrompt.value, /\(gentildonna_\(umamusume\):1\.2\)/);
  assert.match(mossPrompt.value, /brown hair|long hair/);

  // Undo restores exact prior prompt
  assert.equal(windowMock.GemmaPromptSearch.undoLastInsert(), true);
  assert.equal(mossPrompt.value, '1girl, (gentildonna_(umamusume):1.2), long_hair');

  // External 429 failure shows degraded notice instead of crashing
  windowMock.GemmaPromptSearch.openForField({ field: mossPrompt, trigger: 'context-menu', selStart: 0, selEnd: 0 });
  searchInput.value = 'rate429';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 220));
  assert.match(documentMock.getElementById('u471Status').textContent, /속도 제한/);

  // Stale async guard: resolve slow search after newer query finished -> must not overwrite new results
  searchInput.value = 'stale_old';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 180));
  searchInput.value = 'new_fast';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 220));
  if (pendingSearchResolver) pendingSearchResolver();
  await new Promise(r => setTimeout(r, 40));
  assert.doesNotMatch(documentMock.getElementById('u471Results').textContent, /old_stale_tag/);
  assert.match(documentMock.getElementById('u471Results').textContent, /new_fast_tag/);

  // Tab switch while open blocks prompt mutation and shows message inside modal feedback banner
  ctx.state.creatorTab = 'anima';
  const beforeTabSwitch = mossPrompt.value;
  documentMock.getElementById('u471Results').children[0].click();
  assert.equal(mossPrompt.value, beforeTabSwitch);
  assert.match(documentMock.getElementById('u471FeedbackText').textContent, /탭이 전환/);
  assert.match(windowMock.GemmaPromptSearch.getSessionState().feedbackMessage, /탭이 전환/);

  // Prose conjunction + period word extraction guard
  assert.equal(promptExtractor.emphasisBounds('A girl holding a katana and narmaya.', 32).text, 'narmaya');
  const firstProse = promptContract.applySearchInsertion('A girl holding a katana and narmaya.', 28, 35, 'narmaya (granblue fantasy)', {
    mode: 'replace', prose: true, isMingOrMoss: true
  });
  const secondTrait = promptContract.applySearchInsertion(firstProse.text, firstProse.caret, firstProse.caret, 'pink_hair', {
    mode: 'insert', prose: false, isMingOrMoss: true
  });
  assert.equal(secondTrait.text, 'A girl holding a katana and narmaya (granblue fantasy), pink_hair.');
});

test('6. JEV review regression guards: CSS hidden, multi/undo visibility, negative target isolation, readiness, and JSON boundary', async () => {
  const cssSrc = readSrc('studio.css');
  assert.match(cssSrc, /\.creator-prompt-context-menu\[hidden\]\s*\{[^}]*display:\s*none/i);

  // parseSegmentToken & weightNormalize must NOT merge across two weighted tokens
  const twoTokens = '(tagA:1.2), (tagB:1.1)';
  assert.equal(promptContract.weightNormalize(twoTokens), '(tagA:W), (tagB:W)');
  assert.equal(promptContract.weightNormalize('(gentildonna_(umamusume):1.25)'), '(gentildonna_(umamusume):W)');

  // Cross-boundary replace into MOSS Layout JSON must be blocked
  const layoutText = '1girl, ballroom\n\n{"layout":[{"label":"girl","bbox":[0,0,500,500]}]}';
  const crossStart = 7;
  const crossEnd = layoutText.indexOf('"girl"');
  const blockedCross = promptContract.applySearchInsertion(layoutText, crossStart, crossEnd, 'solo', {
    mode: 'replace',
    isMingOrMoss: true
  });
  assert.equal(blockedCross.ok, false);
  assert.equal(blockedCross.reason, 'json-guard');

  // Prose insertion before MOSS Layout JSON does not force comma separator when body has no comma
  const proseLayout = 'A girl standing in ballroom\n\n{"summary":"scene"}';
  const proseIns = promptContract.applySearchInsertion(proseLayout, 27, 27, 'silver_hair', {
    mode: 'insert',
    prose: true,
    isMingOrMoss: true
  });
  assert.equal(proseIns.ok, true);
  assert.match(proseIns.text, /^A girl standing in ballroom silver_hair\n\n\{"summary":"scene"\}/);

  // main.js MOSS conversion modelProfile matches buildCreatorConversionConfig cleanly (diffConversionConfigs.stale === false)
  const mainSrc = readSrc('main.js');
  assert.match(mainSrc, /modelProfile:\s*kind === 'anima' \? animaProfile\.id : \(kind === 'moss' \? resolvedMossProfile : ''\)/);
  const diffSame = promptContract.diffConversionConfigs(
    { kind: 'moss', mode: 'text', modelName: 'MossYume_v02_int8_convrot.safetensors', modelProfile: 'yume' },
    { kind: 'moss', mode: 'text', modelName: 'MossYume_v02_int8_convrot.safetensors', animaProfile: 'yume' }
  );
  assert.equal(diffSame.stale, false);

  // Negative prompt target isolation + syncMossReadiness in renderer DOM harness
  const rendererSrc = readSrc('renderer.js');
  const { FakeElement, documentMock, windowMock, register } = createFakeDom();
  const ids = [
    'creatorMossPresetRow', 'creatorMossPresetSft', 'creatorMossPresetBase', 'creatorMossPresetYume',
    'creatorMossModel', 'creatorMossSnapRefModelSelect', 'creatorMossSteps', 'creatorMossCfg',
    'creatorMossSampler', 'creatorMossScheduler', 'creatorMossShift', 'creatorMossDenoise',
    'creatorMossSlg', 'creatorMossUseSnapRef', 'creatorMossMode', 'creatorMossPrompt', 'creatorMossNegative',
    'creatorMossReadiness', 'u471SearchDialog', 'u471SearchInput', 'u471Results', 'u471Status',
    'u471TargetLabel', 'u471CloseBtn', 'u471FilterTabs', 'u471ReplaceMode', 'u471PreserveWeight',
    'u471InsertMultiBtn', 'u471UndoBtn', 'u471CharDetail', 'u471CharDetailName', 'u471CharDetailMeta',
    'u471InsertCharOnlyBtn', 'u471InsertCharAppearBtn', 'creatorQuickSearchBtn', 'chatQuickSearchBtn', 'promptInput'
  ];
  for (const id of ids) {
    const tag = id.includes('Prompt') || id.includes('Negative') || id === 'promptInput' ? 'textarea' : 'div';
    register(new FakeElement(tag, id));
  }
  const sftBtn = documentMock.getElementById('creatorMossPresetSft'); sftBtn.dataset.mossPreset = 'sft_int8';
  const baseBtn = documentMock.getElementById('creatorMossPresetBase'); baseBtn.dataset.mossPreset = 'base_int8';
  const yumeBtn = documentMock.getElementById('creatorMossPresetYume'); yumeBtn.dataset.mossPreset = 'yume_int8';
  documentMock.getElementById('creatorMossPresetRow').append(sftBtn, baseBtn, yumeBtn);

  const ctx = {
    window: windowMock,
    document: documentMock,
    navigator: { platform: 'Win32', clipboard: { writeText: async () => {} } },
    performance: { now: () => 0 },
    Event: class Event { constructor(t, o = {}) { this.type = t; this.bubbles = !!o.bubbles; } },
    setTimeout, clearTimeout, Promise, Set, Map, Array, Number, String, Boolean, Object, Math, JSON,
    CREATOR_ARTIST_KINDS: ['real', 'anima', 'qwen', 'moss', 'ming'],
    state: { creatorOpen: true, creatorTab: 'moss', creator: { mossSupported: true, capabilities: { moss: true } } },
    creatorFormRevision: 1,
    creatorConversionEpoch: 0,
    creatorModelSelection: { moss: 'MossYume_v02_int8_convrot.safetensors' },
    creatorModelChoicesCache: {
      moss: {
        models: [
          { name: 'moss_image_sft_int8_convrot.safetensors' },
          { name: 'moss_image_base_int8_convrot.safetensors' },
          { name: 'MossYume_v02_int8_convrot.safetensors' }
        ]
      }
    },
    elements: { creatorGenerateButton: new FakeElement('button') },
    saveCreatorForm() { ctx.creatorFormRevision += 1; },
    creatorInputValue(id) { return String(documentMock.getElementById(id)?.value ?? ''); },
    showToast() {},
    PromptContract: promptContract,
    PromptExtractor: promptExtractor,
    ModelPresets: modelPresets
  };
  windowMock.PromptContract = promptContract;
  windowMock.PromptExtractor = promptExtractor;
  windowMock.ModelPresets = modelPresets;
  vm.createContext(ctx);
  vm.runInContext(['mossActiveModelKey', 'syncMossReadiness'].map(fn => sliceFunction(rendererSrc, fn)).join('\n\n'), ctx);
  const u471Block = rendererSrc.slice(rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471'), rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471 끝 ===== */') + 44);
  vm.runInContext(u471Block, ctx);

  // Verify syncMossReadiness updates label for MossYume (installed / missing) and Base
  ctx.syncMossReadiness();
  assert.equal(documentMock.getElementById('creatorMossReadiness').textContent, 'MossYume v0.2 INT8 · 준비됨');
  ctx.creatorModelSelection.moss = 'moss_image_base_int8_convrot.safetensors';
  ctx.syncMossReadiness();
  assert.equal(documentMock.getElementById('creatorMossReadiness').textContent, 'MOSS-Image Base INT8 · 준비됨');
  ctx.creatorModelSelection.moss = 'MossYume_v02_int8_convrot.safetensors';
  ctx.creatorModelChoicesCache.moss.models = [{ name: 'moss_image_sft_int8_convrot.safetensors' }];
  ctx.syncMossReadiness();
  assert.equal(documentMock.getElementById('creatorMossReadiness').textContent, 'MossYume 모델 미설치 (SFT/Base 사용 가능)');

  // Negative prompt search mutates ONLY creatorMossNegative, never creatorMossPrompt
  const mossPos = documentMock.getElementById('creatorMossPrompt');
  const mossNeg = documentMock.getElementById('creatorMossNegative');
  mossPos.value = '1girl, sunny garden';
  mossNeg.value = 'blurry, extra_fingers';
  windowMock.GemmaPromptSearch.openForField(mossNeg, { trigger: 'context-menu', selStart: 8, selEnd: 21 });
  assert.equal(windowMock.GemmaPromptSearch.getSessionState().targetFieldId, 'creatorMossNegative');
  assert.equal(documentMock.getElementById('u471InsertMultiBtn').hidden, true);
  assert.equal(documentMock.getElementById('u471UndoBtn').hidden, true);

  // Trigger tag list and pick first item for multi-insert -> u471InsertMultiBtn must un-hide
  documentMock.getElementById('u471SearchInput').value = '';
  documentMock.getElementById('u471SearchInput').dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 200));
  const pickBtn = documentMock.getElementById('u471Results').children[0]?.querySelector('.u471-row-pick');
  assert.ok(pickBtn);
  pickBtn.click();
  assert.equal(documentMock.getElementById('u471InsertMultiBtn').hidden, false);
  documentMock.getElementById('u471InsertMultiBtn').click();
  assert.equal(mossPos.value, '1girl, sunny garden');
  assert.notEqual(mossNeg.value, 'blurry, extra_fingers');

  // Re-opening search with Undo available must un-hide Undo button, and empty query clears input
  mossPos.setSelectionRange(0, 0);
  windowMock.GemmaPromptSearch.openForField(mossPos, { trigger: 'context-menu', selStart: 0, selEnd: 0 });
  assert.equal(documentMock.getElementById('u471UndoBtn').hidden, false);
  assert.equal(documentMock.getElementById('u471SearchInput').value, '1girl');
});

test('7. v1.10.1 fixes: weight search button horizontal CSS, "and narmaya." extraction, duplicate char+traits append, IPC lookup & smart Undo', async () => {
  const stylesSrc = readSrc('styles.css');
  const studioSrc = readSrc('studio.css');
  const mainSrc = readSrc('main.js');
  const rendererSrc = readSrc('renderer.js');

  // 1. Fixed 28px width is scoped strictly to button[data-emphasis], NOT .creator-weight-search-btn
  assert.doesNotMatch(stylesSrc, /\.creator-weight-row button\s*\{/);
  assert.match(stylesSrc, /\.creator-weight-row button\[data-emphasis\]\s*\{[^}]*width:\s*28px/);
  assert.match(studioSrc, /\.creator-weight-search-btn\s*\{[\s\S]*?width:\s*auto[\s\S]*?white-space:\s*nowrap/);
  assert.match(studioSrc, /\.u471-mini-btn:disabled\s*\{[^}]*opacity:\s*0\.42/);
  assert.match(studioSrc, /\.u471-feedback\[hidden\]\s*\{[^}]*display:\s*none/i);

  // 2. "and narmaya." conjunction & punctuation trimming separates query vs replace span cleanly
  const prose = 'A girl holding a katana and narmaya. Smiling gently';
  const caretInside = prose.indexOf('narmaya') + 3;
  const exCaret = promptContract.extractSearchQuery(prose, caretInside, caretInside, { preferCaretToken: true });
  assert.equal(exCaret.query, 'narmaya');
  assert.equal(prose.slice(exCaret.replaceStart, exCaret.replaceEnd), 'narmaya');

  const insPreserved = promptContract.applySearchInsertion(prose, exCaret.replaceStart, exCaret.replaceEnd, 'narmaya_(granblue_fantasy)', {
    mode: 'replace',
    prose: true,
    dedupe: true
  });
  assert.equal(insPreserved.ok, true);
  assert.equal(insPreserved.text, 'A girl holding a katana and narmaya_(granblue_fantasy). Smiling gently');

  // Dragged "and narmaya." strips connector/period cleanly too
  const selStart = prose.indexOf('and narmaya.');
  const selEnd = selStart + 'and narmaya.'.length;
  const exSel = promptContract.extractSearchQuery(prose, selStart, selEnd, { preferCaretToken: false });
  assert.equal(exSel.query, 'narmaya');
  assert.equal(prose.slice(exSel.replaceStart, exSel.replaceEnd), 'narmaya');

  // 3. Backend FCDB alias + metadata lookup resolves name_(series) tags (no trailing underscore bug) and blocks series conflict
  const ctxMain = { String, Map, Set, CharacterAppearanceCore: require(path.join(srcDir, 'character-appearance-core.js')) };
  vm.createContext(ctxMain);
  vm.runInContext(
    ['fcdbKeyAliases', 'fcdbLookupWithMeta', 'fcdbMetaCompatible'].map(fn => sliceFunction(mainSrc, fn)).join('\n\n'),
    ctxMain
  );
  const fcdbMap = new ctxMain.Map();
  fcdbMap._meta = new ctxMain.Map();
  for (const alias of ctxMain.fcdbKeyAliases('narmaya')) {
    fcdbMap.set(alias, ['purple_hair', 'huge_breasts']);
    fcdbMap._meta.set(alias, { workRaw: 'Granblue Fantasy', workLower: 'granblue fantasy' });
  }
  for (const alias of ctxMain.fcdbKeyAliases('sakura')) {
    fcdbMap.set(alias, ['brown_hair']);
    fcdbMap._meta.set(alias, { workRaw: 'Street Fighter', workLower: 'street fighter' });
  }
  const narmayaHit = ctxMain.fcdbLookupWithMeta(fcdbMap, 'narmaya_(granblue_fantasy)');
  assert.ok(narmayaHit && narmayaHit.meta);
  assert.equal(ctxMain.fcdbMetaCompatible(narmayaHit.meta, 'narmaya_(granblue_fantasy)'), true);
  const sakuraHit = ctxMain.fcdbLookupWithMeta(fcdbMap, 'sakura_(naruto)');
  assert.ok(sakuraHit && sakuraHit.meta);
  assert.equal(ctxMain.fcdbMetaCompatible(sakuraHit.meta, 'sakura_(naruto)'), false);

  // 4. Duplicate character + traits insertion switches to append mode & never overwrites existing character phrase;
  //    background saveCreatorForm revision increment never falsely blocks insertion;
  //    post-close manual edit blocks stale Undo!
  const { FakeElement, documentMock, windowMock, register } = createFakeDom();
  const ids = [
    'creatorMossPrompt', 'creatorQuickSearchBtn', 'chatQuickSearchBtn', 'promptInput',
    'u471SearchDialog', 'u471SearchInput', 'u471Results', 'u471Status', 'u471TargetLabel',
    'u471CloseBtn', 'u471FilterTabs', 'u471ReplaceMode', 'u471PreserveWeight',
    'u471InsertMultiBtn', 'u471UndoBtn', 'u471FeedbackBanner', 'u471FeedbackText', 'u471FeedbackCloseBtn',
    'u471CharDetail', 'u471CharDetailName', 'u471CharDetailSource', 'u471CharDetailMeta',
    'u471CharTraitList', 'u471LookupAppearBtn', 'u471InsertCharOnlyBtn', 'u471InsertCharAppearBtn'
  ];
  for (const id of ids) {
    const tag = id.includes('Prompt') || id === 'promptInput' ? 'textarea' : 'div';
    register(new FakeElement(tag, id));
  }
  const scopes = ['all', 'character', 'artist', 'work', 'tag'];
  for (const s of scopes) {
    const b = new FakeElement('button');
    b.dataset.u471Scope = s;
    documentMock.getElementById('u471FilterTabs').append(b);
  }
  const sampleCsv = 'narmaya (granblue fantasy),4,3857,"[ 캐릭터 > 나루메아 ] 그랑블루 판타지의 플레이 가능한 캐릭터. 도검을 사용하는 검사. 키워드: <나루메아>, 그랑블루 판타지, Narmaya, ナルメア"\n'
    + 'unknown_npc,4,1,"[ 기타 ] 설명 없는 캐릭터, 키워드: 미상npc"\n';

  let toastMessages = [];
  const ctx = {
    window: windowMock,
    document: documentMock,
    navigator: { platform: 'Win32', clipboard: { writeText: async () => {} } },
    performance: { now: () => 0 },
    Event: class Event { constructor(t, o = {}) { this.type = t; this.bubbles = !!o.bubbles; } },
    setTimeout, clearTimeout, Promise, Set, Map, Array, Number, String, Boolean, Object, Math, JSON,
    CREATOR_ARTIST_KINDS: ['real', 'anima', 'qwen', 'moss', 'ming'],
    state: { creatorOpen: true, creatorTab: 'moss' },
    creatorFormRevision: 1,
    showToast(m) { toastMessages.push(m); },
    PromptContract: promptContract,
    PromptExtractor: promptExtractor
  };
  windowMock.PromptContract = promptContract;
  windowMock.PromptExtractor = promptExtractor;
  windowMock.gemma = {
    loadCharacterData: async () => ({ ok: true, text: sampleCsv }),
    lookupCharacterAppearance: async ({ tag }) => {
      if (/narmaya/i.test(tag)) {
        return {
          ok: true,
          canonicalTag: 'narmaya_(granblue_fantasy)',
          name: 'Narmaya',
          work: 'Granblue Fantasy',
          allTraits: ['purple_hair', 'huge_breasts', 'wide_hips', 'horns'],
          hair: ['purple_hair'],
          eyes: [],
          features: ['huge_breasts', 'wide_hips', 'horns'],
          attire: [],
          sources: ['FCDB'],
          traitDetails: [
            { tag: 'purple_hair', group: 'hair', source: 'fcdb', sourceLabel: 'FCDB' },
            { tag: 'huge_breasts', group: 'features', source: 'fcdb', sourceLabel: 'FCDB' },
            { tag: 'wide_hips', group: 'features', source: 'fcdb', sourceLabel: 'FCDB' },
            { tag: 'horns', group: 'features', source: 'fcdb', sourceLabel: 'FCDB' }
          ],
          needsOnline: true,
          status: 'ok'
        };
      }
      return { ok: true, canonicalTag: tag, allTraits: [], hair: [], eyes: [], features: [], attire: [], sources: [], traitDetails: [], needsOnline: true, status: 'local-empty' };
    },
    searchDanbooruArtists: async () => [],
    searchDanbooruStyles: async () => [],
    searchDanbooruTags: async () => []
  };
  vm.createContext(ctx);
  const charStart = rendererSrc.indexOf(' * GS-3: 캐릭터 검색');
  const charEndMarker = '}(typeof window !== \'undefined\' ? window : globalThis));';
  const charBlock = rendererSrc.slice(rendererSrc.indexOf('(function (root)', charStart), rendererSrc.indexOf(charEndMarker, charStart) + charEndMarker.length);
  vm.runInContext(charBlock, ctx);
  const u471Block = rendererSrc.slice(rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471'), rendererSrc.indexOf('/* ===== Lucian UX/UI Prompt #471 끝 ===== */') + 44);
  vm.runInContext(u471Block, ctx);

  // Test A: Unknown NPC with 0 traits keeps 외형 태그 함께 삽입 disabled & warns without changing prompt
  const mossPrompt = documentMock.getElementById('creatorMossPrompt');
  mossPrompt.value = '1girl, narmaya (granblue fantasy), smile';
  windowMock.GemmaPromptSearch.openForField(mossPrompt, { trigger: 'context-menu', selStart: 7, selEnd: 33 });
  const searchInput = documentMock.getElementById('u471SearchInput');
  searchInput.value = '미상npc';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 220));
  assert.equal(documentMock.getElementById('u471InsertCharAppearBtn').disabled, true);
  assert.equal(documentMock.getElementById('u471CharDetailSource').textContent, '확인된 외형 정보 없음');

  // Test B: Search '나루메아' -> FCDB traits loaded cleanly; uncheck one trait; background saveCreatorForm increments creatorFormRevision -> MUST still insert!
  searchInput.value = '나루메아';
  searchInput.dispatchEvent({ type: 'input' });
  await new Promise(r => setTimeout(r, 240));
  ctx.creatorFormRevision += 5; // unrelated form save while modal is open
  assert.equal(documentMock.getElementById('u471CharDetailSource').textContent, '출처: FCDB');
  assert.equal(documentMock.getElementById('u471InsertCharAppearBtn').disabled, false);

  // Uncheck 'wide_hips' before inserting
  const chips = documentMock.getElementById('u471CharTraitList').children;
  assert.equal(chips.length, 4);
  const wideChipCb = chips[2].children[0];
  wideChipCb.checked = false;
  wideChipCb.dispatchEvent({ type: 'change' });
  assert.equal(windowMock.GemmaPromptSearch.getSessionState().selectedTraits.includes('wide_hips'), false);

  // Because 'narmaya (granblue fantasy)' ALREADY exists in mossPrompt at selStart..selEnd,
  // clicking "외형 태그 함께 삽입" skips duplicate character tag AND appends selected traits without overwriting narmaya!
  documentMock.getElementById('u471InsertCharAppearBtn').click();
  assert.equal(mossPrompt.value.includes('narmaya (granblue fantasy)'), true);
  assert.equal(mossPrompt.value.includes('purple_hair'), true);
  assert.equal(mossPrompt.value.includes('wide_hips'), false);

  // Test C: If user manually modifies prompt AFTER closing, undoLastInsert must NOT overwrite their manual edit!
  mossPrompt.value = mossPrompt.value + ', sunset';
  assert.equal(windowMock.GemmaPromptSearch.undoLastInsert(), false);
  assert.equal(mossPrompt.value.endsWith(', sunset'), true);
});
