// Clears the probe/test prompt-conversion history from the app's localStorage.
// Usage: node clear-prompt-conversions.js [inspectorPort]
const port = Number(process.argv[2] || 9229);
const KEY = 'gemma-studio-prompt-conversions';

const CLEAR_EXPR = "localStorage.removeItem('" + KEY + "'); Object.keys(JSON.parse(localStorage.getItem('" + KEY + "') || '{}')).length";

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.webSocketDebuggerUrl);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 1;
  const pending = new Map();
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  });
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  const send = (method, params) => new Promise(res => { const i = id++; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const wrapper = [
    '(async () => {',
    "  const { BrowserWindow } = process.mainModule.constructor._load('electron');",
    '  const win = BrowserWindow.getAllWindows()[0];',
    '  return await win.webContents.executeJavaScript(' + JSON.stringify(CLEAR_EXPR) + ', true);',
    '})()'
  ].join('\n');
  const out = await send('Runtime.evaluate', { expression: wrapper, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify({ remainingKeys: out.result?.value, exception: out.exceptionDetails?.text || null }, null, 2));
  ws.close();
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
