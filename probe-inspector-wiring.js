// Verifies that a real "생성하기" click records a conversion into the inspector,
// with ComfyUI stubbed out so no generation engine is started.
const port = Number(process.argv[2] || 9229);

const RENDERER_EXPR = `
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const q = s => document.querySelector(s);
  const out = { calls: {}, errors: [] };
  const g = window.gemma;

  // window.gemma is a frozen contextBridge object, so the engine calls are stubbed
  // from the main process (see the wrapper below) instead of here.
  out.calls.note = 'engine channels stubbed in main process';

  // Clear any previous state so the assertion is unambiguous.
  q('#cpiClearButton')?.click();
  await sleep(120);

  // Switch the Creator tab to "Real" first: creatorGenerationOptions() reads that tab.
  const realTab = document.querySelector('.creator-tabs [data-creator-tab="real"]');
  if (!realTab) return JSON.stringify({ error: 'real creator tab not found' });
  realTab.click();
  await sleep(500);

  // Random-tag mode skips translation by design; force plain text mode for this probe.
  const modeSel = q('#creatorRealMode');
  out.realModeBefore = modeSel?.value;
  if (modeSel && modeSel.value !== 'text') {
    modeSel.value = 'text';
    modeSel.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
  }
  out.realModeAfter = q('#creatorRealMode')?.value;
  out.activeCreatorTabs = [...document.querySelectorAll('.creator-tabs [data-creator-tab].active')].map(b => b.dataset.creatorTab);

  // Drive the real generation path from the Real tab.
  const ta = q('#creatorRealPrompt');
  if (!ta) { return JSON.stringify({ error: 'creatorRealPrompt not found' }); }
  ta.value = '테스트 자연어: 비 오는 골목의 여성';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  const btn = q('#creatorGenerateButton');
  btn.disabled = false;
  btn.click();

  // Wait until the inspector has a 'real' entry.
  const started = Date.now();
  let stored = null;
  while (Date.now() - started < 30000) {
    await sleep(400);
    stored = window.__gemmaPromptConversions();
    if (stored && stored.real) break;
  }

  // Stubs live in the main process; the app is relaunched after this probe.

  const record = stored?.real || null;
  return JSON.stringify({
    toast: q('#toast')?.textContent || '',
    creatorTab: q('.creator-tabs button.active')?.dataset.creatorTab,
    realModeBefore: out.realModeBefore,
    realModeAfter: out.realModeAfter,
    activeCreatorTabs: out.activeCreatorTabs,
    jobStatus: q('#creatorJobStatus')?.textContent,
    generating: q('#creatorGenerateButton')?.innerHTML?.includes('생성 중') || false,
    calls: out.calls,
    recordedKinds: Object.keys(stored || {}),
    record: record ? {
      kind: record.kind,
      via: record.via,
      source: record.source,
      promptChars: record.prompt.length,
      promptHead: record.prompt.slice(0, 70),
      negativePrompt: record.negativePrompt,
      profileLabel: record.conversion?.profile?.label
    } : null,
    panelActiveTab: q('#cpiTabs button.active')?.dataset.cpiKind,
    panelPromptHead: (q('#cpiPromptText')?.textContent || '').slice(0, 70),
    panelVia: q('#cpiVia')?.textContent,
    panelMeta: [...document.querySelectorAll('#cpiMeta > div')].map(d => d.textContent.trim())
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
      const electron = process.mainModule.constructor._load('electron');
      const { BrowserWindow, ipcMain } = electron;
      const win = BrowserWindow.getAllWindows()[0];
      // Replace the two heavy engine channels with instant stubs.
      ipcMain.removeHandler('creator:start');
      ipcMain.handle('creator:start', () => ({ state: 'running', ready: true, installed: true, progress: 100, detail: 'probe stub', capabilities: { realistic: true, image: true, video: true, qwen: true, moss: true }, root: 'probe' }));
      ipcMain.removeHandler('creator:generate');
      ipcMain.handle('creator:generate', () => ({ ok: true, item: { path: 'I:\\GemmaStudio_Deployment\\GemmaStudio_Data\\Creator\\probe\\final.png', name: 'final.png', kind: 'real', url: '' } }));
      // Count expand calls and answer instantly, so this probe exercises the renderer wiring.
      let expandCalls = 0;
      let lastPayload = null;
      ipcMain.removeHandler('creator:expand-prompt');
      ipcMain.handle('creator:expand-prompt', (_, payload) => {
        expandCalls += 1;
        lastPayload = { kind: payload?.kind, request: String(payload?.request || '').slice(0, 60), safety: payload?.safety, fidelity: payload?.fidelity };
        return {
          prompt: 'PROBE-ENGLISH-PROMPT for ' + payload?.kind + ', observed frame description',
          negativePrompt: 'probe-negative',
          conversion: {
            kind: payload?.kind, via: 'llm', safety: payload?.safety, fidelity: payload?.fidelity,
            safetyLabel: '전체이용가 (SFW)', fidelityLabel: '균형',
            profile: { label: 'Krea 2 실사', guidance: 'probe guidance' }, at: Date.now()
          }
        };
      });
      // Put the renderer into "engine running" state so the generate button is enabled
      // without actually starting ComfyUI.
      win.webContents.send('creator:status', {
        state: 'running', ready: true, installed: true, progress: 100, detail: 'probe stub',
        capabilities: { realistic: true, image: true, video: true, qwen: true, moss: true }, root: 'probe'
      });
      await new Promise(r => setTimeout(r, 600));
      let result = await win.webContents.executeJavaScript(${JSON.stringify(RENDERER_EXPR)}, true);
      const parsed = JSON.parse(typeof result === 'string' ? result : JSON.stringify(result));
      parsed.expandCalls = expandCalls;
      parsed.lastExpandPayload = lastPayload;
      return JSON.stringify(parsed, null, 2);
    })()
  `;
  const res = await send('Runtime.evaluate', { expression: wrapped, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) { console.error('EVAL ERROR:', JSON.stringify(res.exceptionDetails, null, 2)); process.exitCode = 1; }
  else { try { console.log(JSON.stringify(JSON.parse(res.result?.value), null, 2)); } catch { console.log(res.result?.value); } }
  ws.close();
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
