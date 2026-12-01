// Interaction motion that CSS alone cannot express: a click ripple from the pointer
// position, and the persisted on/off switch for the animated background.
(() => {
  const RIPPLE_HOSTS = [
    '.new-chat-button', '.thread-item', '.account-row', '.send-button', '.tool-button',
    '.mode-button', '.creation-card', '.suggestion-grid button', '.creator-tabs button',
    '.creator-generate', '.creator-cancel', '.creator-hub-button', '.status-pill',
    '.settings-dialog footer button', '.confirm-dialog footer button', '.image-model-choices button',
    '.message-actions button', '.code-block-head button', '.source-card', '.popover-menu button',
    '.theme-options span', '.runtime-actions button', '.path-row button', '.creator-source-row button',
    '.creator-output-row button', '.creator-section-heading > button', '.creator-preview-heading button',
    '.comic-toolbar button', '.comic-workflow-actions button', '.qwen-preset-grid button',
    '.model-download-button', '.jump-to-bottom', '.image-search-more', '.creator-gallery-item'
  ].join(',');

  document.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const host = event.target.closest(RIPPLE_HOSTS);
    if (!host || host.disabled || host.getAttribute('aria-disabled') === 'true') return;
    const rect = host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const ripple = document.createElement('ui-ripple');
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
    host.classList.add('ripple-host');
    host.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    setTimeout(() => ripple.remove(), 900);
  }, { passive: true });

  // Idle background: a few clover petals drifting up behind the sidebar.
  // x/size in px, duration/delay in s, r = start rotation, sway = sideways drift in px.
  const LEAVES = [
    { x: 18, size: 64, duration: 46, delay: -4, r: 10, sway: 40, alpha: 1 },
    { x: 150, size: 108, duration: 64, delay: -30, r: -30, sway: -50, alpha: .7 },
    { x: 72, size: 36, duration: 38, delay: -18, r: 60, sway: 30, alpha: 1 },
    { x: 196, size: 52, duration: 54, delay: -44, r: 120, sway: -34, alpha: .85 },
    { x: 104, size: 84, duration: 72, delay: -58, r: 200, sway: 56, alpha: .6 },
    { x: 34, size: 44, duration: 44, delay: -12, r: 300, sway: -40, alpha: .9 }
  ];
  const ambientLayer = document.getElementById('ambientLayer');
  if (ambientLayer) {
    for (const leaf of LEAVES) {
      const node = document.createElement('i');
      node.style.setProperty('--x', `${leaf.x}px`);
      node.style.setProperty('--size', `${leaf.size}px`);
      node.style.setProperty('--duration', `${leaf.duration}s`);
      node.style.setProperty('--delay', `${leaf.delay}s`);
      node.style.setProperty('--r0', `${leaf.r}deg`);
      node.style.setProperty('--sway', `${leaf.sway}px`);
      node.style.setProperty('--alpha', leaf.alpha);
      ambientLayer.appendChild(node);
    }
  }

  // Creator Hub background: the active tab's icon shape drifts up behind the form.
  // x in % of the studio width, size in px, duration/delay in s.
  const TAB_FLOATERS = [
    { x: 4, size: 58, duration: 48, delay: -6, r: 12, sway: 36, alpha: 1 },
    { x: 18, size: 30, duration: 36, delay: -22, r: -20, sway: -28, alpha: .9 },
    { x: 31, size: 86, duration: 66, delay: -40, r: 40, sway: 48, alpha: .6 },
    { x: 46, size: 40, duration: 42, delay: -12, r: 160, sway: -36, alpha: .85 },
    { x: 58, size: 64, duration: 58, delay: -50, r: -60, sway: 40, alpha: .7 },
    { x: 70, size: 34, duration: 38, delay: -30, r: 90, sway: -30, alpha: 1 },
    { x: 82, size: 76, duration: 62, delay: -16, r: 220, sway: 44, alpha: .65 },
    { x: 92, size: 44, duration: 46, delay: -36, r: -120, sway: -40, alpha: .85 },
    { x: 11, size: 48, duration: 52, delay: -44, r: 70, sway: 30, alpha: .8 },
    { x: 38, size: 26, duration: 34, delay: -8, r: -150, sway: -24, alpha: 1 },
    { x: 64, size: 52, duration: 50, delay: -26, r: 130, sway: 34, alpha: .75 },
    { x: 76, size: 30, duration: 40, delay: -4, r: -30, sway: -26, alpha: .95 }
  ];
  const creatorAmbient = document.getElementById('creatorAmbient');
  if (creatorAmbient) {
    for (const item of TAB_FLOATERS) {
      const node = document.createElement('i');
      node.style.setProperty('--x', `${item.x}%`);
      node.style.setProperty('--size', `${item.size}px`);
      node.style.setProperty('--duration', `${item.duration}s`);
      node.style.setProperty('--delay', `${item.delay}s`);
      node.style.setProperty('--r0', `${item.r}deg`);
      node.style.setProperty('--sway', `${item.sway}px`);
      node.style.setProperty('--alpha', item.alpha);
      creatorAmbient.appendChild(node);
    }
    // Cross-fade to the new shape whenever the tab changes.
    new MutationObserver(() => {
      creatorAmbient.classList.remove('swap');
      void creatorAmbient.offsetWidth;
      creatorAmbient.classList.add('swap');
    }).observe(creatorAmbient, { attributes: true, attributeFilter: ['data-tab'] });
  }

  // Creator Hub: readouts flash when their text actually changes, and preview media
  // pops in when its source changes (e.g. a new result replacing the previous one).
  const FLASH_TARGETS = '#creatorVideoCalculated, .creator-time-estimate strong, .creator-used-seed, #creatorVideoQualityNote, #creatorRealWorkflowNote';
  const MEDIA_TARGETS = '.creator-source-preview img, .creator-source-preview video, #creatorPreviewImage, #creatorPreviewVideo, #creatorAnimaReferencePreview';
  const lastText = new WeakMap();
  const replay = (element, className) => {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  };
  document.addEventListener('animationend', event => {
    if (event.animationName === 'value-flash') event.target.classList.remove('value-flash');
    if (event.animationName === 'media-pop') event.target.classList.remove('media-pop');
  });
  const creatorPage = document.getElementById('creatorPage');
  if (creatorPage) {
    new MutationObserver(records => {
      const handled = new Set();
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.target.matches(MEDIA_TARGETS) && record.target.getAttribute('src')) replay(record.target, 'media-pop');
          continue;
        }
        const node = record.target.nodeType === Node.TEXT_NODE ? record.target.parentElement : record.target;
        const element = node?.closest?.(FLASH_TARGETS) || node?.querySelector?.(FLASH_TARGETS);
        if (!element || handled.has(element)) continue;
        handled.add(element);
        const text = element.textContent;
        if (lastText.has(element) && lastText.get(element) !== text) replay(element, 'value-flash');
        lastText.set(element, text);
      }
    }).observe(creatorPage, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src'] });
    creatorPage.querySelectorAll(FLASH_TARGETS).forEach(element => lastText.set(element, element.textContent));
  }

  const AMBIENT_KEY = 'gemma-studio-ambient';
  const readAmbient = () => {
    try { return localStorage.getItem(AMBIENT_KEY) !== 'off'; } catch { return true; }
  };
  const applyAmbient = enabled => document.documentElement.classList.toggle('ambient-off', !enabled);
  applyAmbient(readAmbient());

  const toggle = document.getElementById('ambientMotionToggle');
  if (toggle) {
    toggle.checked = readAmbient();
    toggle.addEventListener('change', () => {
      try { localStorage.setItem(AMBIENT_KEY, toggle.checked ? 'on' : 'off'); } catch {}
      applyAmbient(toggle.checked);
    });
  }
})();
