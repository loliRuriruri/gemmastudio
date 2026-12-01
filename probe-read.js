// Read-only probe of the live settings DOM (does not click anything).
// Usage: node probe-read.js [inspectorPort]
const port = Number(process.argv[2] || 9229);

const RENDERER_EXPR = `
(() => {
  const q = s => document.querySelector(s);
  return JSON.stringify({
    dialogOpen: Boolean(q('#settingsDialog')?.open),
    statusLabel: q('#settingsStatusLabel')?.textContent,
    statusText: q('#settingsStatusText')?.textContent,
    statusDotClass: q('#settingsStatusDot')?.className,
    modelPathValue: q('#modelPathInput')?.value,
    bannerHidden: q('#backendBanner')?.hidden,
    bannerTitle: q('#bannerTitle')?.textContent,
    bannerText: q('#bannerText')?.textContent,
    bannerAction: q('#bannerAction')?.textContent,
    chatFeature: [...document.querySelectorAll('#modelFeatureList .model-feature-item')]
      .map(li => li.textContent.replace(/\\s+/g, ' ').trim())
      .find(t => t.includes('LLM 채팅'))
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
      const win = BrowserWindow.getAllWindows()[0];
      if (!win) return JSON.stringify({ error: 'no window' });
      const result = await win.webContents.executeJavaScript(${JSON.stringify(RENDERER_EXPR)}, false);
      return typeof result === 'string' ? result : JSON.stringify(result);
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: wrapped, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) { console.error('EVAL ERROR:', JSON.stringify(res.exceptionDetails, null, 2)); process.exitCode = 1; }
  else {
    try { console.log(JSON.stringify(JSON.parse(res.result?.value), null, 2)); } catch { console.log(res.result?.value); }
  }
  ws.close();
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
