// Functional checks for the prompt inspector: collapse, tab switching, copy, clear.
// Usage: node probe-inspector-actions.js [inspectorPort]
const port = Number(process.argv[2] || 9229);

const RENDERER_EXPR = `
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s);
  const click = s => { const el = q(s); if (el) el.click(); return Boolean(el); };
  const out = { steps: [] };
  const snap = label => out.steps.push({
    label,
    collapsed: q('#creatorPromptInspector')?.classList.contains('collapsed'),
    gridHidden: q('#cpiGrid')?.hidden,
    emptyHidden: q('#cpiEmpty')?.hidden,
    activeTab: q('#cpiTabs button.active')?.dataset.cpiKind,
    promptChars: (q('#cpiPromptText')?.textContent || '').length,
    metaCount: document.querySelectorAll('#cpiMeta > div').length
  });

  snap('initial');

  // collapse / expand
  click('#cpiToggle'); await sleep(150); snap('after-collapse');
  click('#cpiToggle'); await sleep(150); snap('after-expand');

  // switch to a tab with no data -> empty state
  click('#cpiTabs [data-cpi-kind="moss"]'); await sleep(150); snap('moss-tab-empty');

  // switch to anima -> data present, check comma cleanup
  click('#cpiTabs [data-cpi-kind="anima"]'); await sleep(150); snap('anima-tab');
  out.animaPromptHead = (q('#cpiPromptText')?.textContent || '').slice(0, 110);
  out.animaHasEmptyComma = /,\\s*,/.test(q('#cpiPromptText')?.textContent || '');

  // copy
  click('#cpiTabs [data-cpi-kind="real"]'); await sleep(120);
  click('#cpiCopyButton'); await sleep(350);
  try { out.clipboardHead = (await navigator.clipboard.readText()).slice(0, 80); }
  catch (e) { out.clipboardHead = 'unreadable: ' + e.message; }
  out.toast = q('#toast')?.textContent || q('.toast')?.textContent || '';

  // clear
  click('#cpiClearButton'); await sleep(200); snap('after-clear');
  out.storedAfterClear = (() => {
    try { return Object.keys(JSON.parse(localStorage.getItem('gemma-studio-prompt-conversions') || '{}')).length; }
    catch { return -1; }
  })();
  return JSON.stringify(out, null, 2);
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
