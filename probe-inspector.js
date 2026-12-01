// Verifies the Creator prompt-conversion inspector panel and captures a screenshot.
// Usage: node probe-inspector.js [inspectorPort] [outPng]
const port = Number(process.argv[2] || 9229);
const outPng = process.argv[3] || 'I:\\GemmaStudio_Deployment\\_dgx_work\\artifacts\\prompt-inspector.png';

const REQUESTS = {
  real: '비 오는 밤 서울 골목, 투명 우산을 든 여성이 네온사인 아래 서 있다',
  anima: '은발 소녀가 벚꽃 아래에서 미소 짓고 있다',
  qwen: '카페 창가 테이블 위의 라떼 한 잔, 김이 모락모락 피어오른다'
};

const RENDERER_EXPR = `
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const requests = ${JSON.stringify(REQUESTS)};
  const results = {};
  for (const [kind, request] of Object.entries(requests)) {
    try {
      const expanded = await window.gemma.expandCreatorPrompt({
        kind, request, safety: 'sfw', fidelity: 'balanced'
      });
      window.__gemmaRecordPromptConversion(kind, {
        source: request,
        prompt: expanded?.prompt,
        negativePrompt: expanded?.negativePrompt,
        audioPrompt: expanded?.audioPrompt,
        conversion: expanded?.conversion || null,
        via: expanded?.conversion?.via || 'fallback'
      });
      results[kind] = {
        via: expanded?.conversion?.via,
        profile: expanded?.conversion?.profile?.label,
        promptChars: String(expanded?.prompt || '').length,
        promptHead: String(expanded?.prompt || '').slice(0, 120)
      };
    } catch (error) {
      results[kind] = { error: error.message };
    }
  }

  // Creator 화면을 시각적으로 열어 패널 레이아웃을 확인합니다(엔진은 시작하지 않음).
  document.getElementById('creatorPage')?.removeAttribute('hidden');
  document.getElementById('creatorLoading')?.setAttribute('hidden', '');
  document.getElementById('creatorStudio')?.removeAttribute('hidden');
  document.getElementById('mainPanel')?.classList.add('creator-open');
  window.__gemmaRenderPromptInspector();
  await sleep(700);

  const q = s => document.querySelector(s);
  const tabs = [...document.querySelectorAll('#cpiTabs [data-cpi-kind]')].map(b => ({
    kind: b.dataset.cpiKind,
    active: b.classList.contains('active'),
    hasResult: b.classList.contains('has-result')
  }));
  const panel = q('#creatorPromptInspector');
  const rect = panel ? panel.getBoundingClientRect() : null;
  return JSON.stringify({
    results,
    panelVisible: Boolean(panel && !panel.hidden && panel.offsetHeight > 0),
    panelHeight: rect ? Math.round(rect.height) : 0,
    panelWidth: rect ? Math.round(rect.width) : 0,
    activeTab: q('#cpiTabs button.active')?.dataset.cpiKind,
    tabs,
    stamp: q('#cpiStamp')?.textContent,
    via: q('#cpiVia')?.textContent,
    viaClass: q('#cpiVia')?.className,
    sourceText: q('#cpiSourceText')?.textContent,
    promptText: q('#cpiPromptText')?.textContent,
    negativeVisible: !q('#cpiNegativeBlock')?.hidden,
    negativeText: q('#cpiNegativeText')?.textContent,
    meta: [...document.querySelectorAll('#cpiMeta > div')].map(d => d.textContent.trim()),
    bodyScrollable: (() => { const b = q('#cpiBody'); return b ? b.scrollHeight > b.clientHeight : null; })()
  }, null, 2);
})()
`;

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.webSocketDebuggerUrl);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', event => {
    let msg; try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++; pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });

  const wrapped = `
    (async () => {
      const { BrowserWindow } = process.mainModule.constructor._load('electron');
      const fs = process.mainModule.constructor._load('fs');
      const win = BrowserWindow.getAllWindows()[0];
      if (!win) return JSON.stringify({ error: 'no window' });
      const text = await win.webContents.executeJavaScript(${JSON.stringify(RENDERER_EXPR)}, true);
      let shot = null;
      try {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(${JSON.stringify(outPng)}, image.toPNG());
        shot = ${JSON.stringify(outPng)};
      } catch (error) { shot = 'capture failed: ' + error.message; }
      const parsed = JSON.parse(text);
      parsed.screenshot = shot;
      return JSON.stringify(parsed, null, 2);
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: wrapped, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) {
    console.error('EVAL ERROR:', JSON.stringify(res.exceptionDetails, null, 2));
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(JSON.parse(res.result?.value), null, 2)); } catch { console.log(res.result?.value); }
  }
  ws.close();
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
