// Reads the live renderer DOM through the Electron main-process inspector.
// Usage: node probe-ui.js [port]
const port = Number(process.argv[2] || 9229);

const RENDERER_EXPR = `
(async () => {
  const doc = document;
  const q = s => doc.querySelector(s);
  const click = s => { const el = q(s); if (el) el.click(); return Boolean(el); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const opened = click('#settingsButton');
  await sleep(900);
  const help = [...doc.querySelectorAll('.setting-help')].map(e => e.textContent.replace(/\\s+/g, ' ').trim());
  return JSON.stringify({
    rendererOpenSettingsClicked: opened,
    dialogOpen: Boolean(q('#settingsDialog')?.open),
    settingsTitle: q('#settingsDialog h3')?.textContent,
    statusLabel: q('#settingsStatusLabel')?.textContent,
    statusText: q('#settingsStatusText')?.textContent,
    statusDotClass: q('#settingsStatusDot')?.className,
    modelPathValue: q('#modelPathInput')?.value,
    modelPathReadonly: q('#modelPathInput')?.readOnly,
    modelPathTitle: q('#modelPathInput')?.title,
    selectButton: q('#selectModelButton')?.textContent,
    restartButton: q('#restartBackendButton')?.textContent,
    gpuLayersDisabled: q('#gpuLayersInput')?.disabled,
    gpuLayersHint: q('#gpuLayersHint')?.textContent,
    contextDisabled: q('#contextSizeInput')?.disabled,
    threadsDisabled: q('#threadsInput')?.disabled,
    maxTokensDisabled: q('#maxTokensInput')?.disabled,
    perfHelp: help.find(t => t.includes('DGX')),
    bannerHidden: q('#backendBanner')?.hidden,
    sendDisabled: q('#sendButton')?.disabled,
    headerStatusText: q('#statusText')?.textContent,
    features: [...doc.querySelectorAll('#modelFeatureList .model-feature-item')]
      .map(li => li.textContent.replace(/\\s+/g, ' ').trim()),
    downloadHeader: q('#modelDownloadHeaderButton span')?.textContent,
    downloadSummary: q('#modelDownloadSummary')?.textContent,
    backend: window.state ? { state: window.state.backend?.state, detail: window.state.backend?.detail, remoteModel: window.state.backend?.remoteModel } : null
  }, null, 2);
})()
`;

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.webSocketDebuggerUrl);
  if (!target) throw new Error('no inspector target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', event => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const wrapped = `
    (async () => {
      const { BrowserWindow } = process.mainModule.constructor._load('electron');
      const win = BrowserWindow.getAllWindows().find(w => w.getTitle().includes('Gemma')) || BrowserWindow.getAllWindows()[0];
      if (!win) return JSON.stringify({ error: 'no window' });
      const result = await win.webContents.executeJavaScript(${JSON.stringify(RENDERER_EXPR)}, true);
      return typeof result === 'string' ? result : JSON.stringify(result);
    })()
  `;
  const res = await send('Runtime.evaluate', {
    expression: wrapped,
    awaitPromise: true,
    returnByValue: true,
    allowUnsafeEvalBlockedByCSP: true
  });
  if (res.exceptionDetails) {
    console.error('EVAL ERROR:', JSON.stringify(res.exceptionDetails, null, 2));
    process.exitCode = 1;
  } else {
    const value = res.result?.value;
    try { console.log(JSON.stringify(JSON.parse(value), null, 2)); }
    catch { console.log(value); }
  }
  ws.close();
}

main().catch(error => { console.error('FAILED:', error.message); process.exit(1); });


