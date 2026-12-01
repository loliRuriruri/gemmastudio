const list = await (await fetch('http://127.0.0.1:9229/json/list')).json();
const target = list.find(t => t.webSocketDebuggerUrl);
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 1; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
await new Promise(r => ws.addEventListener('open', r, { once: true }));
const send = (method, params) => new Promise(res => { const i = id++; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const out = await send('Runtime.evaluate', { expression: `(async () => {
  const { BrowserWindow } = process.mainModule.constructor._load('electron');
  const win = BrowserWindow.getAllWindows()[0];
  return await win.webContents.executeJavaScript(`(() => { localStorage.removeItem('gemma-studio-prompt-conversions'); return 'cleared:' + Object.keys(JSON.parse(localStorage.getItem('gemma-studio-prompt-conversions')||'{}')).length; })()`, true);
})()`, awaitPromise: true, returnByValue: true });
console.log(JSON.stringify(out.result?.value ?? out, null, 2));
ws.close();
