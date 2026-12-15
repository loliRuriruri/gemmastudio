'use strict';

// Prompt header for the Creator prompt boxes (TagCanvas Studio prompt header port):
//   [사용 방법] [자리 정하기] [템플릿·파일로 시작]  (MOSS only)        이미지 화풍 [끄기|실사|반실사|2D]
// and a coloured strip right above the input showing the style sentence that will be put in
// front of the converted prompt. The sentence is not written into the box: the box keeps the
// user's (Korean) request, so the AI conversion and reconversion caches see the same source.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GemmaImageStyleUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const STORE_KEY = 'gs.imageStyle.v1';
  const TARGETS = [
    { id: 'creatorRealPrompt', kind: 'real', modeId: 'creatorRealMode' },
    { id: 'creatorAnimaPrompt', kind: 'anima', modeId: 'creatorAnimaMode' },
    { id: 'creatorMossPrompt', kind: 'moss', modeId: 'creatorMossMode' },
    { id: 'creatorQwenPrompt', kind: 'qwen', modeId: 'creatorQwenMode' },
    { id: 'creatorMingPrompt', kind: 'ming', modeId: 'creatorMingMode', formatId: 'creatorMingFormat' }
  ];
  const listeners = new Set();

  function storage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
  }

  function readModes() {
    try {
      const parsed = JSON.parse(storage()?.getItem(STORE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  }

  function modeFor(kind) {
    const style = typeof window !== 'undefined' ? window.GemmaImageStyle : null;
    const mode = readModes()[String(kind || '')];
    return style ? style.normalizeMode(mode) : (mode || 'off');
  }

  function setMode(kind, mode) {
    const style = typeof window !== 'undefined' ? window.GemmaImageStyle : null;
    const value = style ? style.normalizeMode(mode) : String(mode || 'off');
    const all = readModes();
    all[kind] = value;
    try { storage()?.setItem(STORE_KEY, JSON.stringify(all)); } catch {}
    for (const fn of listeners) { try { fn(kind, value); } catch {} }
    return value;
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function mount(options = {}) {
    if (typeof document === 'undefined') return null;
    const style = window.GemmaImageStyle;
    if (!style) return null;
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};
    const mounted = [];

    for (const cfg of TARGETS) {
      const textarea = document.getElementById(cfg.id);
      if (!textarea || textarea.dataset.gsStyleBound === '1') continue;
      textarea.dataset.gsStyleBound = '1';

      const header = document.createElement('div');
      header.className = 'gs-style-header';
      header.dataset.kind = cfg.kind;
      header.addEventListener('mousedown', e => e.stopPropagation());

      const left = document.createElement('div');
      left.className = 'gs-style-header-left';
      if (cfg.kind === 'moss') {
        const mk = (label, title, help, handler) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'gs-style-tool-btn';
          b.textContent = label;
          b.setAttribute('data-hover-help-title', title);
          b.setAttribute('data-hover-help', help);
          b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); handler(); });
          return b;
        };
        const editor = () => window.GemmaMossLayoutEditor;
        left.append(
          mk('사용 방법', 'MOSS 사용 방법', 'MOSS-Image 장면 설명, 이미지 화풍, 자리 정하기, 템플릿 사용법을 봅니다.', () => {
            if (editor()?.openHelp) editor().openHelp({ field: textarea, showToast });
            else showToast('MOSS 도움말 모듈이 로드되지 않았습니다.');
          }),
          mk('자리 정하기', '자리 정하기', '인물·물건·글자 영역을 끌어 배치하고 [배치 적용]으로 MOSS 레이아웃 JSON을 프롬프트에 넣습니다. 칸에 적은 장면 설명은 전체 장면 설명이 됩니다.', () => {
            if (editor()?.openEditor) editor().openEditor({ field: textarea, showToast, start: 'arrange' });
            else showToast('자리 정하기 모듈이 로드되지 않았습니다.');
          }),
          mk('템플릿·파일로 시작', '템플릿·파일로 시작', '포스터·만화 2칸/4칸·인물 2~3명·콜라주 템플릿, 저장한 배치 파일, Forge JSON Builder 문자열로 배치를 시작합니다(AI 호출 없음).', () => {
            if (editor()?.openEditor) editor().openEditor({ field: textarea, showToast, start: 'templates' });
            else showToast('자리 정하기 모듈이 로드되지 않았습니다.');
          })
        );
      }

      const right = document.createElement('div');
      right.className = 'gs-style-header-right';
      const label = document.createElement('span');
      label.className = 'gs-style-label';
      label.textContent = '이미지 화풍';
      const group = document.createElement('div');
      group.className = 'gs-style-segments';
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', '이미지 화풍');
      const buttons = {};
      for (const mode of style.MODES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gs-style-seg';
        b.dataset.mode = mode;
        b.textContent = style.LABELS[mode];
        b.setAttribute('role', 'radio');
        b.title = `${style.HINTS[mode]} AI 재호출 없이 적용합니다.`;
        b.addEventListener('click', e => {
          e.preventDefault();
          if (b.disabled) return;
          setMode(cfg.kind, mode);
        });
        buttons[mode] = b;
        group.appendChild(b);
      }
      right.append(label, group);
      header.append(left, right);

      const strip = document.createElement('div');
      strip.className = 'gs-style-prefix';
      strip.hidden = true;
      const stripText = document.createElement('span');
      stripText.className = 'gs-style-prefix-text';
      const stripNote = document.createElement('small');
      stripNote.className = 'gs-style-prefix-note';
      const stripClear = document.createElement('button');
      stripClear.type = 'button';
      stripClear.className = 'gs-style-prefix-clear';
      stripClear.setAttribute('aria-label', '이미지 화풍 끄기');
      stripClear.textContent = '×';
      stripClear.addEventListener('click', e => { e.preventDefault(); setMode(cfg.kind, 'off'); });
      strip.append(stripText, stripNote, stripClear);

      textarea.parentElement.insertBefore(header, textarea);
      textarea.parentElement.insertBefore(strip, textarea);

      const currentMode = () => document.getElementById(cfg.modeId)?.value || 'text';
      const extra = () => ({
        mode: currentMode(),
        mingFormat: cfg.formatId ? (document.getElementById(cfg.formatId)?.value || 'natural') : undefined
      });

      function refresh() {
        const mode = modeFor(cfg.kind);
        const ex = extra();
        const info = style.support(cfg.kind, ex.mode, textarea.value, ex);
        for (const [m, b] of Object.entries(buttons)) {
          const active = m === mode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-checked', active ? 'true' : 'false');
          b.disabled = !info.ok && m !== 'off';
        }
        header.classList.toggle('is-unsupported', !info.ok);
        right.title = info.ok ? '선택한 화풍 문장을 변환된 긍정 프롬프트 앞에 붙입니다. 반실사: 게임 시네마틱 CG풍.' : info.reason;
        const preview = style.previewText(cfg.kind, mode, textarea.value, ex);
        const show = mode !== 'off' && (preview.text || preview.note);
        strip.hidden = !show;
        textarea.classList.toggle('gs-has-style-prefix', Boolean(show));
        strip.classList.toggle('is-inactive', Boolean(show && !preview.text));
        stripText.textContent = preview.text;
        stripNote.textContent = preview.note;
      }

      textarea.addEventListener('input', refresh);
      for (const id of [cfg.modeId, cfg.formatId]) {
        if (id) document.getElementById(id)?.addEventListener('change', refresh);
      }
      onChange(kind => { if (kind === cfg.kind) refresh(); });
      refresh();
      mounted.push({ ...cfg, header, strip, refresh });
    }
    return { mounted, refreshAll: () => mounted.forEach(m => m.refresh()) };
  }

  // Self-mount in the app page (scripts load at the end of <body>; inline scripts are blocked by CSP).
  if (typeof window !== 'undefined' && window.document && window.gemma && !window.__gsStyleUiNoAutoMount) {
    const run = () => mount({ showToast: msg => (typeof window.showToast === 'function' ? window.showToast(msg) : undefined) });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else setTimeout(run, 0);
  }

  return { STORE_KEY, TARGETS, modeFor, setMode, onChange, mount };
});
