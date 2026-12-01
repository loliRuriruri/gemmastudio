// Diagnostic: find a way to reach the electron module from the inspector console.
const port = Number(process.argv[2] || 9229);

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = list.find(t => t.webSocketDebuggerUrl);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', event => {
    let msg; try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
  });
  const send = (method, params) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });

  const probe = `
    (() => {
      const out = {};
      out.processType = typeof process !== 'undefined' ? process.type : 'none';
      out.hasMainModule = Boolean(process.mainModule);
      out.hasGlobalRequire = typeof globalThis.require;
      out.hasModule = typeof module;
      out.hasModuleLoad = typeof module !== 'undefined' && module.constructor ? typeof module.constructor._load : 'no-module';
      try {
        const M = process.mainModule ? process.mainModule.constructor : (typeof module !== 'undefined' ? module.constructor : null);
        if (M && M._load) { const e = M._load('electron'); out.electronViaLoad = typeof e; out.hasBW = Boolean(e && e.BrowserWindow); }
        else out.electronViaLoad = 'no-loader';
      } catch (err) { out.electronViaLoad = 'ERR ' + err.message; }
      try { out.windowCount = process.mainModule ? 'n/a' : 'n/a'; } catch {}
      return JSON.stringify(out);
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: probe, returnByValue: true });
  console.log(res.exceptionDetails ? JSON.stringify(res.exceptionDetails, null, 2) : res.result?.value);
  ws.close();
}
main().catch(e => { console.error('FAILED', e.message); process.exit(1); });
