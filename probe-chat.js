// End-to-end chat probe through the app's real production path.
// Usage: node probe-chat.js [inspectorPort] [prompt]
const port = Number(process.argv[2] || 9229);
const prompt = process.argv[3] || 'DGX 연결 테스트입니다. "연결 정상" 이라고만 한 문장으로 답하세요.';

const RENDERER_EXPR = `
(async () => {
  const q = s => document.querySelector(s);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dialog = q('#settingsDialog');
  if (dialog && dialog.open) dialog.close();
  await sleep(200);

  const input = q('#promptInput');
  const send = q('#sendButton');
  if (!input || !send) return JSON.stringify({ error: 'composer not found' });

  input.focus();
  input.value = ${JSON.stringify(prompt)};
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(300);
  const before = q('#messageList')?.children.length || 0;
  const sendEnabled = !send.disabled;
  send.click();

  const started = Date.now();
  let text = '';
  let lastCount = before;
  while (Date.now() - started < 90000) {
    await sleep(1200);
    const articles = [...(q('#messageList')?.children || [])];
    lastCount = articles.length;
    const assistant = articles.filter(a => a.querySelector('.assistant, [data-role="assistant"]') || a.className.includes('assistant'));
    const pick = assistant.length ? assistant[assistant.length - 1] : articles[articles.length - 1];
    text = pick ? pick.innerText.replace(/\\s+/g, ' ').trim() : '';
    const busy = Boolean(q('#stopButton') && !q('#stopButton').hidden);
    if (text && !busy && Date.now() - started > 4000) break;
  }
  return JSON.stringify({
    sendEnabledAtClick: sendEnabled,
    messageCountBefore: before,
    messageCountAfter: lastCount,
    elapsedMs: Date.now() - started,
    lastMessage: text.slice(0, 600)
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
      const result = await win.webContents.executeJavaScript(${JSON.stringify(RENDERER_EXPR)}, true);
      return typeof result === 'string' ? result : JSON.stringify(result);
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: wrapped, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) { console.error('EVAL ERROR:', JSON.stringify(res.exceptionDetails, null, 2)); process.exitCode = 1; }
  else { try { console.log(JSON.stringify(JSON.parse(res.result?.value), null, 2)); } catch { console.log(res.result?.value); } }
  ws.close();
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
