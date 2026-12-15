'use strict';

// MOSS-Image arrange editor (TagCanvas Studio "자리 정하기" / "템플릿·파일로 시작" / "MOSS 사용 방법").
// The editor keeps a draft on the generation canvas (top-left origin, xyxy) and writes it into the
// MOSS prompt box as layout JSON:
//   {"width":W,"height":H,"bbox_coord_space":"abs","bbox_format":"xyxy",
//    "summary":{"caption":...,"meta":[...],"canvas":"single","palette":[...]},
//    "items":[{"label":"character|object|text","caption":...,"text"?:...,"bbox":[x1,y1,x2,y2]}]}
// (the Forge JSON Builder draft form). moss-layout.js compiles it to MOSS's centred yxyx space at
// build time, and main.js passes a pure layout JSON through the AI conversion unchanged.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GemmaMossLayoutEditor = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const MAX_REGIONS = 32;
  const KINDS = { character: '인물·캐릭터', object: '물건', text: '글자' };
  const CANVAS_KINDS = { single: '한 장면', multi_panel: '만화 칸', collage: '콜라주' };
  const SINGLE_SCENE = 'One continuous scene with a shared background. All regions belong to this same scene; bounding boxes are placement guides only. No panel borders, frames, dividers or gutters.';
  // Slot geometry of TagCanvas resources/layout_templates.json (1024×1024 canvas, xyxy).
  const TEMPLATES = [
    { id: 'poster', canvas: 'single', name: '포스터', hint: '위 제목 · 가운데 그림 · 아래 문구. 제목과 문구를 글자 영역에 적어 주세요.', slots: [['text', [64, 48, 960, 208]], ['object', [64, 240, 960, 784]], ['text', [64, 816, 960, 976]]] },
    { id: 'comic_vertical', canvas: 'multi_panel', name: '만화 2칸 · 위아래', hint: '위에서 아래로 이어지는 두 장면', slots: [['object', [32, 32, 992, 496]], ['object', [32, 528, 992, 992]]] },
    { id: 'comic_horizontal', canvas: 'multi_panel', name: '만화 2칸 · 좌우', hint: '왼쪽에서 오른쪽으로 이어지는 두 장면', slots: [['object', [32, 32, 496, 992]], ['object', [528, 32, 992, 992]]] },
    { id: 'comic_four', canvas: 'multi_panel', name: '만화 4칸', hint: '왼쪽 위부터 읽는 2×2 네 장면', slots: [['object', [32, 32, 496, 496]], ['object', [528, 32, 992, 496]], ['object', [32, 528, 496, 992]], ['object', [528, 528, 992, 992]]] },
    { id: 'three', canvas: 'single', name: '캐릭터 3명 나란히', hint: '왼쪽·가운데·오른쪽에 한 명씩 배치한 한 장면입니다. 칸을 나누지 않습니다.', slots: [['character', [32, 128, 320, 960]], ['character', [368, 128, 656, 960]], ['character', [704, 128, 992, 960]]] },
    { id: 'two', canvas: 'single', name: '2명 마주 보기', hint: '칸 나눔 없이 왼쪽과 오른쪽 인물이 서로 마주 보는 한 장면입니다.', slots: [['character', [64, 128, 464, 960]], ['character', [560, 128, 960, 960]]] },
    { id: 'solo', canvas: 'single', name: '가운데 주인공', hint: '칸 나눔 없이 가운데 인물 하나와 전체 장면 설명으로 시작합니다.', slots: [['character', [240, 96, 784, 960]]] },
    { id: 'collage', canvas: 'collage', name: '사진 콜라주 3장', hint: '왼쪽 큰 그림 하나 · 오른쪽 작은 그림 둘', slots: [['object', [32, 32, 624, 992]], ['object', [656, 32, 992, 496]], ['object', [656, 528, 992, 992]]] }
  ];
  const HELP = [
    ['MOSS-Image란?', [
      'MOSS-Image는 문장으로 설명하면 그림을 그리는 모델입니다. 한국어·일본어·중국어 글자도 그림 안에 쓸 수 있습니다.',
      '처음에는 ① 장면 설명으로 한 장 만들어 보세요. 사람·물건·글자의 위치까지 정하고 싶으면 ② [자리 정하기]를 쓰세요.',
      '순서: 프롬프트 칸에 한국어로 원하는 그림 적기 → [이미지 생성]. 생성할 때 AI가 MOSS용 영어 프롬프트로 바꿉니다. 위치와 글자가 항상 정확하지는 않으니 완성된 그림을 확인하세요.'
    ]],
    ['이미지 화풍', [
      '오른쪽 [이미지 화풍]에서 끄기·실사·반실사·2D를 고르면 정해진 영어 화풍 문장을 변환된 프롬프트 맨 앞에 붙입니다. 입력 칸 위의 색 띠가 붙을 문장입니다.',
      'AI를 다시 부르지 않고 붙이며, AI 변환에는 보내지 않습니다. MOSS 실사는 DSLR·50mm 사진 문장을 씁니다. 배치 JSON이면 화풍 태그(meta) 맨 앞에 넣습니다.',
      'Krea 2·Qwen·Ming의 텍스트 생성에도 같은 토글이 있습니다. Anima는 태그 모델이라 화풍 문장을 붙이지 않습니다. 편집·i2i 작업에는 적용하지 않습니다.'
    ]],
    ['자리 정하기', [
      '[자리 정하기]를 누르면 배치 창이 열립니다. 파랑: 인물·캐릭터 · 초록: 물건 · 주황: 글자 영역입니다.',
      '영역을 끌어 옮기고 오른쪽 아래 모서리를 끌어 크기를 바꿉니다. 영역을 고른 뒤 화살표 키로 옮길 수 있습니다(Shift: 10px). 겹친 영역은 오른쪽 목록에서 고르세요.',
      '각 영역의 설명은 영어로 적는 것이 좋습니다. 한국어로 적었다면 [영어로 바꾸기](AI 1회)를 누르세요. 글자 영역에는 그림에 넣을 글자를 따옴표 없이 그대로 적습니다.',
      '[AI로 배치 만들기]는 프롬프트 칸의 장면 설명으로 배치 초안을 만듭니다. [배치 적용]을 누르면 MOSS 레이아웃 JSON이 프롬프트 칸에 들어가고, 생성할 때 AI가 다시 바꾸지 않습니다.'
    ]],
    ['템플릿·파일로 시작', [
      '포스터, 만화 2칸(위아래·좌우), 만화 4칸, 캐릭터 3명, 2명 마주 보기, 가운데 주인공, 사진 콜라주 템플릿으로 AI 없이 시작합니다. 템플릿은 지금 그림 크기에 맞춰집니다.',
      '[저장]은 배치를 JSON 파일로 저장하고 [불러오기]는 저장한 파일을 다시 엽니다. Forge JSON Builder에서 만든 배치 문자열이나 TagCanvas 배치 파일도 붙여 넣거나 불러올 수 있습니다.',
      '레이아웃 JSON은 다인 샘플러·카메라 테스트와 함께 쓸 수 없습니다.'
    ]]
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v) { return Math.round(Number(v) || 0); }

  function parseSize(text) {
    const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(text || '').trim());
    const w = m ? Number(m[1]) : 1024;
    const h = m ? Number(m[2]) : 1024;
    return { width: w >= 64 && w <= 4096 ? w : 1024, height: h >= 64 && h <= 4096 ? h : 1024 };
  }

  function emptyDoc(width = 1024, height = 1024) {
    width = Number(width) > 0 ? Number(width) : 1024;
    height = Number(height) > 0 ? Number(height) : 1024;
    return { width, height, canvas: 'single', caption: '', meta: [], palette: [], regions: [] };
  }

  function newRegion(doc, kind, bbox) {
    const used = new Set(doc.regions.map(r => r.id));
    let n = doc.regions.length + 1;
    while (used.has(`r${n}`)) n += 1;
    const w = doc.width;
    const h = doc.height;
    const box = bbox || [round(w * 0.3), round(h * 0.2), round(w * 0.7), round(h * 0.85)];
    return { id: `r${n}`, kind: KINDS[kind] ? kind : 'object', caption: '', text: '', bbox: box.map(round) };
  }

  function templateDoc(templateId, width, height) {
    const t = TEMPLATES.find(x => x.id === templateId);
    if (!t) throw new Error('알 수 없는 템플릿입니다.');
    const doc = emptyDoc(width, height);
    width = doc.width;
    height = doc.height;
    doc.canvas = t.canvas;
    doc.caption = t.canvas === 'single' ? SINGLE_SCENE : '';
    for (const [kind, box] of t.slots) {
      const scaled = [box[0] * width / 1024, box[1] * height / 1024, box[2] * width / 1024, box[3] * height / 1024].map(round);
      doc.regions.push(newRegion(doc, kind, scaled));
    }
    return doc;
  }

  function splitList(value) {
    if (Array.isArray(value)) return value.map(v => String(v).trim()).filter(Boolean).slice(0, 32);
    return String(value || '').split(',').map(v => v.trim()).filter(Boolean).slice(0, 32);
  }

  // Read a layout JSON (Forge/Gemma draft, MOSS model format, TagCanvas document, saved file)
  // and fit it to width×height. Returns { doc, lead } or null.
  function parseLayout(input, width, height) {
    let obj = input;
    let lead = '';
    if (typeof input === 'string') {
      const raw = input.replace(/```(?:json)?\s*([\s\S]*?)```/i, '$1').trim();
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      if (start < 0 || end <= start) return null;
      lead = raw.slice(0, start).trim();
      const body = raw.slice(start, end + 1).replace(/\\\\([()])/g, '$1').replace(/\\([()])/g, '$1');
      try { obj = JSON.parse(body); } catch { return null; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.format === 'gemma-moss-layout' && obj.doc) obj = obj.doc;
    const doc = emptyDoc(width, height);
    width = doc.width;
    height = doc.height;
    // Gemma editor doc
    if (Array.isArray(obj.regions) && obj.regions.every(r => r && Array.isArray(r.bbox)) && obj.canvas && typeof obj.canvas === 'object') {
      // TagCanvas document: {format_version, canvas:{width,height,kind}, summary:{description_en,...}, regions:[...]}
      const cw = Number(obj.canvas.width) || 1024;
      const ch = Number(obj.canvas.height) || 1024;
      doc.canvas = CANVAS_KINDS[obj.canvas.kind] ? obj.canvas.kind : 'single';
      const summary = obj.summary || {};
      doc.caption = String(summary.description_en || summary.caption || '').trim();
      doc.meta = splitList(summary.meta);
      doc.palette = splitList(summary.palette);
      const regions = [...obj.regions].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      for (const r of regions) {
        const box = r.bbox.map(Number);
        doc.regions.push({ ...newRegion(doc, r.kind), caption: String(r.description_en || r.caption || '').trim(), text: String(r.text || ''), bbox: [box[0] * width / cw, box[1] * height / ch, box[2] * width / cw, box[3] * height / ch].map(round) });
      }
      return { doc, lead };
    }
    if (Array.isArray(obj.regions) && typeof obj.width === 'number') {
      const cw = Number(obj.width) || width;
      const ch = Number(obj.height) || height;
      doc.canvas = CANVAS_KINDS[obj.canvas] ? obj.canvas : 'single';
      doc.caption = String(obj.caption || '');
      doc.meta = splitList(obj.meta);
      doc.palette = splitList(obj.palette);
      for (const r of obj.regions) {
        if (!r || !Array.isArray(r.bbox)) continue;
        const b = r.bbox.map(Number);
        doc.regions.push({ ...newRegion(doc, r.kind), caption: String(r.caption || ''), text: String(r.text || ''), bbox: [b[0] * width / cw, b[1] * height / ch, b[2] * width / cw, b[3] * height / ch].map(round) });
      }
      return { doc, lead };
    }
    const items = Array.isArray(obj.items) ? obj.items : Array.isArray(obj.layout) ? obj.layout : Array.isArray(obj.regions) ? obj.regions : Array.isArray(obj.objects) ? obj.objects : Array.isArray(obj.elements) ? obj.elements : null;
    if (!items) return null;
    const modelFormat = obj.bbox_coord_space === 'abs_centralized' && String(obj.bbox_format || '').toLowerCase() === 'yxyx';
    const dw = Number(obj.width || obj.canvas_width) || (modelFormat ? width : 1024);
    const dh = Number(obj.height || obj.canvas_height) || (modelFormat ? height : 1024);
    const coords = items.flatMap(it => (Array.isArray(it && it.bbox) ? it.bbox : [])).map(Number).filter(Number.isFinite);
    const normalized = !modelFormat && coords.length > 0 && coords.every(v => v >= 0 && v <= 1);
    const summary = obj.summary;
    if (summary && typeof summary === 'object' && !Array.isArray(summary)) {
      doc.caption = String(summary.caption || summary.description || '').trim();
      doc.meta = splitList(summary.meta);
      doc.palette = splitList(summary.palette);
      doc.canvas = CANVAS_KINDS[summary.canvas] ? summary.canvas : 'single';
    } else if (typeof summary === 'string') {
      doc.caption = summary.trim();
    }
    for (const item of items) {
      if (!item || !Array.isArray(item.bbox) || item.bbox.length !== 4) continue;
      let [a, b, c, d] = item.bbox.map(Number);
      let x1, y1, x2, y2;
      if (modelFormat) { y1 = a + dh / 2; x1 = b + dw / 2; y2 = c + dh / 2; x2 = d + dw / 2; }
      else if (normalized) { x1 = a * dw; y1 = b * dh; x2 = c * dw; y2 = d * dh; }
      else { x1 = a; y1 = b; x2 = c; y2 = d; }
      const sx = width / dw;
      const sy = height / dh;
      const label = String(item.label || item.type || '').toLowerCase();
      const text = typeof item.text === 'string' ? item.text : '';
      const kind = KINDS[label] ? label : (text ? 'text' : 'object');
      doc.regions.push({ ...newRegion(doc, kind), caption: String(item.caption || item.description || '').trim(), text, bbox: [Math.min(x1, x2) * sx, Math.min(y1, y2) * sy, Math.max(x1, x2) * sx, Math.max(y1, y2) * sy].map(round) });
    }
    if (!doc.regions.length) return null;
    return { doc, lead };
  }

  function validate(doc) {
    const issues = [];
    if (!doc.regions.length) issues.push('배치할 인물·캐릭터, 물건 또는 글자가 하나 이상 있어야 합니다.');
    if (doc.regions.length > MAX_REGIONS) issues.push(`한 그림에는 배치 영역을 ${MAX_REGIONS}개까지 넣을 수 있습니다.`);
    doc.regions.forEach((r, i) => {
      const [x1, y1, x2, y2] = r.bbox;
      if (!(x2 - x1 >= 1 && y2 - y1 >= 1) || x1 < 0 || y1 < 0 || x2 > doc.width || y2 > doc.height) issues.push(`${i + 1}번 영역이 그림 밖으로 나가거나 크기가 없습니다.`);
      if (r.kind === 'text' && !String(r.text || '').trim()) issues.push(`${i + 1}번 글자 영역에 그림에 넣을 글자가 없습니다.`);
      if (r.kind !== 'text' && !String(r.caption || '').trim()) issues.push(`${i + 1}번 영역의 설명이 비어 있습니다.`);
    });
    return issues;
  }

  function toDraft(doc) {
    const summary = { caption: String(doc.caption || '').trim(), meta: splitList(doc.meta), canvas: doc.canvas || 'single' };
    const palette = splitList(doc.palette);
    if (palette.length) summary.palette = palette;
    const items = doc.regions.map(r => {
      const item = { label: r.kind, caption: String(r.caption || '').trim() || (r.kind === 'text' ? `Text reading "${r.text}".` : '') };
      if (r.kind === 'text') item.text = String(r.text || '');
      item.bbox = r.bbox.map(round);
      return item;
    });
    // summary first: moss-layout.js detects a layout by its first key (summary/items/...).
    return JSON.stringify({ summary, items, width: doc.width, height: doc.height, bbox_coord_space: 'abs', bbox_format: 'xyxy' });
  }

  // ---------------- UI ----------------

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  function openHelp(options = {}) {
    if (typeof document === 'undefined') return null;
    let modal = document.getElementById('gsMossHelpModal');
    if (!modal) {
      modal = el('div', { id: 'gsMossHelpModal', class: 'gs-wc-modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'MOSS 사용 방법' });
      const box = el('div', { class: 'gs-mle-help' });
      const close = () => { modal.hidden = true; };
      const chapterSel = el('select', { 'aria-label': '읽을 장 고르기' });
      const body = el('div', { class: 'gs-mle-help-body' });
      HELP.forEach(([title], i) => chapterSel.append(el('option', { value: String(i), text: `${i + 1}. ${title}` })));
      const show = i => {
        const [title, paras] = HELP[i];
        body.replaceChildren(el('h4', { text: title }), ...paras.map(p => el('p', { text: p })));
        chapterSel.value = String(i);
      };
      chapterSel.addEventListener('change', () => show(Number(chapterSel.value)));
      const prev = el('button', { type: 'button', text: '이전', onclick: () => show(Math.max(0, Number(chapterSel.value) - 1)) });
      const next = el('button', { type: 'button', text: '다음', onclick: () => show(Math.min(HELP.length - 1, Number(chapterSel.value) + 1)) });
      const openArrange = el('button', { type: 'button', text: '자리 정하기 열기', onclick: () => { close(); openEditor({ ...modal._opts, start: 'arrange' }); } });
      const openTemplates = el('button', { type: 'button', text: '템플릿·파일로 시작 열기', onclick: () => { close(); openEditor({ ...modal._opts, start: 'templates' }); } });
      box.append(
        el('div', { class: 'gs-wc-head' }, [el('strong', { text: 'MOSS 사용 방법' }), el('button', { type: 'button', class: 'gs-wc-close', 'aria-label': '닫기', text: '×', onclick: close })]),
        el('div', { class: 'gs-mle-help-nav' }, [chapterSel, prev, next]),
        body,
        el('div', { class: 'gs-mle-foot' }, [openArrange, openTemplates, el('span', { class: 'gs-pose-spacer' }), el('small', { text: '인터넷 없이 읽는 도움말 · Esc로 닫기' }), el('button', { type: 'button', text: '닫기', onclick: close })])
      );
      modal.append(box);
      modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
      document.body.append(modal);
      show(0);
    }
    modal._opts = options;
    modal.hidden = false;
    return modal;
  }

  function openEditor(options = {}) {
    if (typeof document === 'undefined') return null;
    const field = options.field || document.getElementById('creatorMossPrompt');
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};
    const api = options.api || (typeof window !== 'undefined' ? window.gemma : null);
    const sizeEl = document.getElementById(options.sizeId || 'creatorMossSize');
    const { width, height } = parseSize(sizeEl ? sizeEl.value : options.size);
    const existing = field ? parseLayout(field.value, width, height) : null;
    const concept = existing ? existing.lead : String(field?.value || '').trim();

    const st = {
      doc: existing ? existing.doc : null,
      selected: '',
      history: [],
      future: [],
      snap: false,
      grid: 16,
      busy: false
    };
    if (!st.doc) {
      st.doc = templateDoc('solo', width, height);
      st.doc.caption = '';
    }
    st.selected = st.doc.regions[0]?.id || '';

    document.getElementById('gsMossLayoutModal')?.remove();
    const modal = el('div', { id: 'gsMossLayoutModal', class: 'gs-wc-modal-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': '자리 정하기' });
    const box = el('div', { class: 'gs-mle-modal' });
    modal.append(box);
    const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };

    const snapshot = () => JSON.stringify(st.doc);
    const commit = () => { st.history.push(snapshot()); if (st.history.length > 100) st.history.shift(); st.future = []; };
    const selectedRegion = () => st.doc.regions.find(r => r.id === st.selected) || null;

    // --- layout of the dialog ---
    const stage = el('div', { class: 'gs-mle-stage', tabindex: '0', 'aria-label': '그림 배치 (영역을 고른 뒤 화살표 키로 옮길 수 있습니다)' });
    const stageWrap = el('div', { class: 'gs-mle-stage-wrap' }, [stage]);
    const list = el('ol', { class: 'gs-mle-list' });
    const scenePanel = el('div', { class: 'gs-mle-panel' });
    const regionPanel = el('div', { class: 'gs-mle-panel' });
    const issuesEl = el('div', { class: 'gs-mle-issues', role: 'alert' });
    const templatesPanel = el('div', { class: 'gs-mle-templates', hidden: '' });
    const snapCheck = el('input', { type: 'checkbox' });

    const scale = () => Math.min(520 / st.doc.width, 520 / st.doc.height);

    function renderStage() {
      const s = scale();
      stage.style.width = `${Math.round(st.doc.width * s)}px`;
      stage.style.height = `${Math.round(st.doc.height * s)}px`;
      stage.replaceChildren(...st.doc.regions.map((r, i) => {
        const [x1, y1, x2, y2] = r.bbox;
        const node = el('div', { class: `gs-mle-region is-${r.kind}${r.id === st.selected ? ' is-selected' : ''}`, 'data-id': r.id });
        node.style.left = `${x1 * s}px`;
        node.style.top = `${y1 * s}px`;
        node.style.width = `${(x2 - x1) * s}px`;
        node.style.height = `${(y2 - y1) * s}px`;
        node.style.zIndex = String(i + 1);
        const label = r.kind === 'text' ? (r.text ? `“${r.text}”` : '글자') : (r.caption || KINDS[r.kind]);
        node.append(el('span', { class: 'gs-mle-region-label', text: `${i + 1}. ${label}` }), el('span', { class: 'gs-mle-handle', 'data-handle': 'se' }));
        return node;
      }));
    }

    function renderList() {
      list.replaceChildren(...st.doc.regions.map((r, i) => el('li', {
        class: `is-${r.kind}${r.id === st.selected ? ' is-selected' : ''}`,
        onclick: () => { st.selected = r.id; renderAll(); }
      }, [el('span', { text: `${i + 1}. ${KINDS[r.kind]}` }), el('small', { text: r.kind === 'text' ? r.text : r.caption })])));
    }

    function input(labelText, value, onChange, { multiline = false, placeholder = '', type = 'text' } = {}) {
      const ctrl = multiline ? el('textarea', { rows: '3', placeholder }) : el('input', { type, placeholder });
      ctrl.value = value == null ? '' : String(value);
      ctrl.addEventListener('focus', () => commit());
      ctrl.addEventListener('input', () => { onChange(ctrl.value); renderStage(); renderList(); });
      return el('label', { class: 'gs-mle-field' }, [el('span', { text: labelText }), ctrl]);
    }

    async function translate(text, apply) {
      if (!String(text || '').trim()) return showToast('영어로 바꿀 한국어 설명을 먼저 적어 주세요.');
      if (!api?.expandCreatorPrompt) return showToast('AI 변환을 쓸 수 없습니다. 영어 설명을 직접 적어 주세요.');
      if (st.busy) return;
      st.busy = true;
      try {
        const res = await api.expandCreatorPrompt({ kind: 'moss', mode: 'text', request: `${text}\n\n(이 설명 하나만 짧은 영어 묘사 한 문장으로 바꿔 주세요. 레이아웃 JSON은 만들지 마세요.)`, fallback: text });
        const out = String(res?.prompt || '').trim();
        if (!out || out.startsWith('{')) throw new Error('empty');
        commit();
        apply(out);
        renderAll();
        showToast('영어 전달문을 입력했습니다. 내용을 확인해 주세요.');
      } catch {
        showToast('영어로 바꾸지 못했습니다. AI 연결과 한국어 설명을 확인하거나, 영어 전달문을 직접 적어 주세요.');
      } finally {
        st.busy = false;
      }
    }

    function renderPanels() {
      const canvasSel = el('select');
      for (const [k, v] of Object.entries(CANVAS_KINDS)) canvasSel.append(el('option', { value: k, text: v }));
      canvasSel.value = st.doc.canvas;
      canvasSel.addEventListener('change', () => { commit(); st.doc.canvas = canvasSel.value; });
      scenePanel.replaceChildren(
        el('h5', { text: `전체 장면 · ${st.doc.width}×${st.doc.height}` }),
        el('label', { class: 'gs-mle-field' }, [el('span', { text: '그림 형식' }), canvasSel]),
        input('장면 설명 (영어 권장)', st.doc.caption, v => { st.doc.caption = v; }, { multiline: true, placeholder: '여기에 전체 장면을 설명하세요.' }),
        el('button', { type: 'button', class: 'gs-mle-mini', text: '영어로 바꾸기', onclick: () => translate(st.doc.caption, out => { st.doc.caption = out; }) }),
        input('화풍 태그 (영어, 쉼표)', st.doc.meta.join(', '), v => { st.doc.meta = splitList(v); }, { placeholder: '예: watercolor, soft light' }),
        input('색 (이름 또는 #코드, 쉼표)', st.doc.palette.join(', '), v => { st.doc.palette = splitList(v); }, { placeholder: '예: ivory, #E7B56B' })
      );
      const r = selectedRegion();
      if (!r) {
        regionPanel.replaceChildren(el('h5', { text: '선택한 영역' }), el('p', { class: 'gs-mle-empty', text: '영역이 없습니다. 위에서 [인물]·[물건]·[글자]로 추가해 주세요.' }));
        return;
      }
      const kindSel = el('select');
      for (const [k, v] of Object.entries(KINDS)) kindSel.append(el('option', { value: k, text: v }));
      kindSel.value = r.kind;
      kindSel.addEventListener('change', () => { commit(); r.kind = kindSel.value; renderAll(); });
      const num = (label, idx) => {
        const ctrl = el('input', { type: 'number', step: '1' });
        const [x1, y1, x2, y2] = r.bbox;
        ctrl.value = String([x1, y1, x2 - x1, y2 - y1][idx]);
        ctrl.addEventListener('focus', () => commit());
        ctrl.addEventListener('change', () => {
          const v = round(ctrl.value);
          const [a, b, c, d] = r.bbox;
          let w = c - a;
          let h = d - b;
          let x = a;
          let y = b;
          if (idx === 0) x = v; else if (idx === 1) y = v; else if (idx === 2) w = v; else h = v;
          w = clamp(w, 8, st.doc.width);
          h = clamp(h, 8, st.doc.height);
          x = clamp(x, 0, st.doc.width - w);
          y = clamp(y, 0, st.doc.height - h);
          r.bbox = [x, y, x + w, y + h].map(round);
          renderAll();
        });
        return el('label', { class: 'gs-mle-num' }, [el('span', { text: label }), ctrl]);
      };
      regionPanel.replaceChildren(
        el('h5', { text: '선택한 영역' }),
        el('label', { class: 'gs-mle-field' }, [el('span', { text: '종류' }), kindSel]),
        input('영어 설명', r.caption, v => { r.caption = v; }, { multiline: true, placeholder: r.kind === 'character' ? '여기에 사람을 설명하세요.' : r.kind === 'text' ? '여기에 글자의 모양을 설명하세요.' : '여기에 그림이나 장면을 설명하세요.' }),
        el('button', { type: 'button', class: 'gs-mle-mini', text: '영어로 바꾸기', onclick: () => translate(r.caption, out => { r.caption = out; }) }),
        r.kind === 'text' ? input('그림에 넣을 글자', r.text, v => { r.text = v; }, { placeholder: '그림에 넣을 글자를 적으세요.' }) : null,
        el('div', { class: 'gs-mle-nums' }, [num('가로 위치 x', 0), num('세로 위치 y', 1), num('너비', 2), num('높이', 3)])
      );
    }

    function renderIssues() {
      issuesEl.textContent = '';
    }

    function renderAll() {
      renderStage();
      renderList();
      renderPanels();
      renderIssues();
    }

    function mutate(fn) {
      commit();
      fn();
      renderAll();
    }

    // --- toolbar ---
    const addBtn = kind => el('button', { type: 'button', class: `gs-mle-add is-${kind}`, text: `+ ${KINDS[kind]}`, onclick: () => {
      if (st.doc.regions.length >= MAX_REGIONS) return showToast(`한 그림에는 배치 영역을 ${MAX_REGIONS}개까지 넣을 수 있습니다.`);
      mutate(() => {
        const w = st.doc.width;
        const h = st.doc.height;
        const size = kind === 'text' ? [w * 0.6, h * 0.14] : kind === 'character' ? [w * 0.35, h * 0.7] : [w * 0.35, h * 0.35];
        const x = (w - size[0]) / 2;
        const y = (h - size[1]) / 2;
        const r = newRegion(st.doc, kind, [x, y, x + size[0], y + size[1]].map(round));
        st.doc.regions.push(r);
        st.selected = r.id;
      });
    } });
    const order = how => mutate(() => {
      const i = st.doc.regions.findIndex(r => r.id === st.selected);
      if (i < 0) return;
      const [r] = st.doc.regions.splice(i, 1);
      const to = how === 'front' ? st.doc.regions.length : how === 'back' ? 0 : how === 'forward' ? Math.min(st.doc.regions.length, i + 1) : Math.max(0, i - 1);
      st.doc.regions.splice(to, 0, r);
    });
    const toolbar = el('div', { class: 'gs-mle-toolbar' }, [
      addBtn('character'), addBtn('object'), addBtn('text'),
      el('button', { type: 'button', text: '복제', onclick: () => {
        const r = selectedRegion();
        if (!r || st.doc.regions.length >= MAX_REGIONS) return;
        mutate(() => {
          const copy = { ...newRegion(st.doc, r.kind), caption: r.caption, text: r.text };
          const dx = Math.min(32, st.doc.width - r.bbox[2]);
          const dy = Math.min(32, st.doc.height - r.bbox[3]);
          copy.bbox = [r.bbox[0] + dx, r.bbox[1] + dy, r.bbox[2] + dx, r.bbox[3] + dy];
          st.doc.regions.push(copy);
          st.selected = copy.id;
        });
      } }),
      el('button', { type: 'button', class: 'danger', text: '삭제', onclick: () => {
        if (!selectedRegion()) return;
        mutate(() => {
          st.doc.regions = st.doc.regions.filter(r => r.id !== st.selected);
          st.selected = st.doc.regions[st.doc.regions.length - 1]?.id || '';
        });
      } }),
      el('span', { class: 'gs-mle-sep' }),
      el('button', { type: 'button', text: '맨 앞으로', onclick: () => order('front') }),
      el('button', { type: 'button', text: '한 칸 앞', onclick: () => order('forward') }),
      el('button', { type: 'button', text: '한 칸 뒤', onclick: () => order('backward') }),
      el('button', { type: 'button', text: '맨 뒤', onclick: () => order('back') }),
      el('span', { class: 'gs-mle-sep' }),
      el('button', { type: 'button', text: '되돌리기', onclick: () => { if (!st.history.length) return; st.future.push(snapshot()); st.doc = JSON.parse(st.history.pop()); renderAll(); } }),
      el('button', { type: 'button', text: '다시 하기', onclick: () => { if (!st.future.length) return; st.history.push(snapshot()); st.doc = JSON.parse(st.future.pop()); renderAll(); } }),
      el('label', { class: 'creator-inline-check' }, [snapCheck, el('span', { text: '격자 맞춤 (16px)' })])
    ]);
    snapCheck.addEventListener('change', () => { st.snap = snapCheck.checked; });

    // --- drag / resize ---
    stage.addEventListener('pointerdown', event => {
      const node = event.target.closest('.gs-mle-region');
      if (!node) return;
      const r = st.doc.regions.find(x => x.id === node.dataset.id);
      if (!r) return;
      event.preventDefault();
      st.selected = r.id;
      commit();
      const resizing = Boolean(event.target.dataset.handle);
      const s = scale();
      const start = { x: event.clientX, y: event.clientY, bbox: r.bbox.slice() };
      const snapV = v => (st.snap ? Math.round(v / st.grid) * st.grid : v);
      const move = ev => {
        const dx = (ev.clientX - start.x) / s;
        const dy = (ev.clientY - start.y) / s;
        const [x1, y1, x2, y2] = start.bbox;
        if (resizing) {
          r.bbox = [x1, y1, clamp(snapV(x2 + dx), x1 + 8, st.doc.width), clamp(snapV(y2 + dy), y1 + 8, st.doc.height)].map(round);
        } else {
          const w = x2 - x1;
          const h = y2 - y1;
          const nx = clamp(snapV(x1 + dx), 0, st.doc.width - w);
          const ny = clamp(snapV(y1 + dy), 0, st.doc.height - h);
          r.bbox = [nx, ny, nx + w, ny + h].map(round);
        }
        renderStage();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        renderAll();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      renderAll();
      stage.focus();
    });
    function onKey(event) {
      if (!document.body.contains(modal)) return;
      if (event.key === 'Escape') { close(); return; }
      if (document.activeElement !== stage) return;
      const r = selectedRegion();
      const step = event.shiftKey ? 10 : 1;
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (!r || !delta) return;
      event.preventDefault();
      commit();
      const [x1, y1, x2, y2] = r.bbox;
      const nx = clamp(x1 + delta[0], 0, st.doc.width - (x2 - x1));
      const ny = clamp(y1 + delta[1], 0, st.doc.height - (y2 - y1));
      r.bbox = [nx, ny, nx + (x2 - x1), ny + (y2 - y1)];
      renderAll();
      stage.focus();
    }
    document.addEventListener('keydown', onKey);

    // --- templates & files ---
    function replaceDoc(doc, note) {
      if (st.doc.regions.length && typeof window.confirm === 'function' && !window.confirm('지금 배치를 변경하시겠습니까? 바꾼 뒤 [되돌리기] 한 번으로 돌아갈 수 있습니다.')) return;
      commit();
      st.doc = doc;
      st.selected = doc.regions[0]?.id || '';
      templatesPanel.hidden = true;
      renderAll();
      if (note) showToast(note);
    }
    const fileInput = el('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: '' });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      if (file.size > 1024 * 1024) return showToast('파일은 1 MiB 이하만 불러올 수 있습니다. 이전 배치는 그대로입니다.');
      const parsed = parseLayout(await file.text(), width, height);
      if (!parsed) return showToast('배치 파일을 읽지 못했습니다. 파일 내용·영역 수·글자 길이를 확인해 주세요. 이전 배치는 그대로입니다.');
      replaceDoc(parsed.doc, `불러온 영역을 현재 그림 크기 ${width}×${height}에 맞췄습니다. 원본 파일은 그대로입니다.`);
    });
    const forgeArea = el('textarea', { rows: '3', placeholder: '여기에 Forge 배치 문자열(또는 MOSS 레이아웃 JSON)을 붙여 넣으세요.' });
    templatesPanel.append(
      el('h5', { text: '템플릿 고르기' }),
      el('div', { class: 'gs-mle-template-grid' }, TEMPLATES.map(t => {
        const preview = el('div', { class: 'gs-mle-template-preview' }, t.slots.map(([kind, b]) => {
          const n = el('i', { class: `is-${kind}` });
          n.style.left = `${b[0] / 10.24}%`;
          n.style.top = `${b[1] / 10.24}%`;
          n.style.width = `${(b[2] - b[0]) / 10.24}%`;
          n.style.height = `${(b[3] - b[1]) / 10.24}%`;
          return n;
        }));
        return el('button', { type: 'button', class: 'gs-mle-template', title: t.hint, onclick: () => replaceDoc(templateDoc(t.id, width, height), `'${t.name}' 템플릿을 열었습니다. 각 영역의 설명과 글자를 채워 주세요.`) }, [preview, el('strong', { text: t.name }), el('small', { text: t.hint })]);
      })),
      el('div', { class: 'gs-mle-file-row' }, [
        el('button', { type: 'button', text: '빈 템플릿 열기', onclick: () => replaceDoc(emptyDoc(width, height), '빈 배치를 열었습니다. [인물]·[물건]·[글자]로 영역을 추가하세요.') }),
        el('button', { type: 'button', text: '불러오기', onclick: () => fileInput.click() }),
        el('button', { type: 'button', text: '저장', onclick: () => {
          const blob = new Blob([JSON.stringify({ format: 'gemma-moss-layout', version: 1, doc: st.doc }, null, 2)], { type: 'application/json' });
          const a = el('a', { href: URL.createObjectURL(blob), download: 'moss-layout.json' });
          document.body.append(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
          showToast('배치를 저장했습니다. 미완성 설명도 함께 보관했습니다.');
        } }),
        fileInput
      ]),
      el('h5', { text: 'Forge 가져오기' }),
      forgeArea,
      el('button', { type: 'button', text: 'Forge 가져오기', onclick: () => {
        const parsed = parseLayout(forgeArea.value, width, height);
        if (!parsed) return showToast('배치 문자열을 읽지 못했습니다. Forge JSON Builder에서 만든 문자열인지 확인해 주세요.');
        replaceDoc(parsed.doc, '영어 설명을 그대로 가져왔습니다. 바로 [배치 적용]을 누를 수 있습니다.');
      } })
    );

    async function aiLayout() {
      const text = String(concept || st.doc.caption || '').trim();
      if (!text) return showToast('원하는 그림을 프롬프트 칸에 적은 뒤 [자리 정하기]를 눌러 주세요.');
      if (!api?.expandCreatorPrompt) return showToast('AI 변환을 쓸 수 없습니다. 템플릿이나 [+ 인물]로 직접 배치해 주세요.');
      if (st.busy) return;
      st.busy = true;
      aiBtn.disabled = true;
      aiBtn.textContent = 'AI가 영역의 자리를 정하고 있습니다…';
      try {
        const res = await api.expandCreatorPrompt({
          kind: 'moss', mode: 'text', mossSize: `${width}x${height}`, fallback: text,
          request: `${text}\n\n(자리 정하기: 인물·물건·글자의 위치를 정한 MOSS 레이아웃 JSON으로 답해 주세요. 그림 크기 ${width}x${height}, bbox는 왼쪽 위 기준 [x1,y1,x2,y2] 픽셀.)`
        });
        const parsed = parseLayout(String(res?.prompt || ''), width, height);
        if (!parsed) throw new Error('no-layout');
        if (!parsed.doc.caption && parsed.lead) parsed.doc.caption = parsed.lead;
        replaceDoc(parsed.doc, '배치를 만들었습니다. 영역을 끌어 고친 뒤 [배치 적용]을 누르세요.');
      } catch {
        showToast('배치를 만들지 못했습니다. 입력과 이전 배치는 그대로 있습니다. 다시 시도하거나 템플릿으로 시작해 주세요.');
      } finally {
        st.busy = false;
        aiBtn.disabled = false;
        aiBtn.textContent = 'AI로 배치 만들기';
      }
    }
    const aiBtn = el('button', { type: 'button', text: 'AI로 배치 만들기', onclick: aiLayout, title: '프롬프트 칸의 장면 설명으로 배치 초안을 만듭니다 (AI 1회).' });

    const applyBtn = el('button', { type: 'button', class: 'is-primary', text: '배치 적용', onclick: () => {
      const issues = validate(st.doc);
      if (issues.length) {
        issuesEl.replaceChildren(...issues.slice(0, 6).map(t => el('div', { text: t })));
        return;
      }
      if (!field) return showToast('MOSS 프롬프트 칸을 찾지 못했습니다.');
      if (field.disabled || field.readOnly) return showToast('작업 중에는 프롬프트를 바꿀 수 없습니다. 현재 작업이 끝난 뒤 다시 하세요.');
      field.value = toDraft(st.doc);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      close();
      showToast(`배치를 준비했습니다 · 영역 ${st.doc.regions.length}개 · 글자 ${st.doc.regions.filter(r => r.kind === 'text').length}개. [이미지 생성]을 누르면 이 배치로 그림을 만듭니다.`);
    } });

    box.append(
      el('div', { class: 'gs-wc-head' }, [
        el('div', {}, [el('strong', { text: '자리 정하기' }), el('small', { text: '사각형 영역을 끌어 이동하고, 오른쪽 아래 모서리를 끌어 크기를 조절하세요. 파랑: 인물·캐릭터 · 초록: 물건 · 주황: 글자' })]),
        el('button', { type: 'button', class: 'gs-wc-close', 'aria-label': '닫기', text: '×', onclick: close })
      ]),
      toolbar,
      templatesPanel,
      el('div', { class: 'gs-mle-body' }, [
        stageWrap,
        el('div', { class: 'gs-mle-side' }, [scenePanel, regionPanel, el('h5', { text: '영역 목록 (뒤 → 앞)' }), list])
      ]),
      issuesEl,
      el('div', { class: 'gs-mle-foot' }, [
        el('button', { type: 'button', text: '템플릿·파일로 시작', onclick: () => { templatesPanel.hidden = !templatesPanel.hidden; } }),
        aiBtn,
        el('span', { class: 'gs-pose-spacer' }),
        el('small', { text: '배치를 정한 뒤 [배치 적용]을 누르세요. 그림은 원래 화면의 [이미지 생성]으로 만듭니다.' }),
        el('button', { type: 'button', text: '취소', onclick: close }),
        applyBtn
      ])
    );
    modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
    document.body.append(modal);
    if (options.start === 'templates') templatesPanel.hidden = false;
    renderAll();
    return modal;
  }

  return { TEMPLATES, KINDS, CANVAS_KINDS, SINGLE_SCENE, HELP, parseSize, emptyDoc, templateDoc, parseLayout, validate, toDraft, openHelp, openEditor };
});
