const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { workload } = require('./creator-estimates');

function createEstimateStore(file, statsUrl, model) {
  let hardware = { id: 'unknown', name: 'GPU 확인 전', vramGB: 0 };
  let checked = 0;
  let pending;
  let samples = [];
  try { const saved = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(saved)) samples = saved.slice(-150); } catch {}
  async function detect() {
    if (pending) return pending;
    if (Date.now() - checked < 30000) return;
    pending = (async () => {
      try {
        const resolvedUrl = typeof statsUrl === 'function' ? statsUrl() : statsUrl;
        const response = await fetch(resolvedUrl, { signal: AbortSignal.timeout(1200) });
        const stats = await response.json();
        const device = stats.devices?.[0];
        if (!device?.name) throw new Error('No active device');
        hardware = { name: device.name, vramGB: Number(device.vram_total || 0) / 1024 ** 3, active: true };
      } catch {
        if (hardware.active) return;
        try {
          const output = await new Promise((resolve, reject) => execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 2500 }, (error, stdout) => error ? reject(error) : resolve(stdout)));
          const lines = output.trim().split(/\r?\n/);
          // Do not guess which adapter a multi-GPU engine will select.
          if (lines.length !== 1) throw new Error('Await active engine device');
          const [name, memory] = lines[0].split(',');
          hardware = { name: name.trim(), vramGB: Number(memory) / 1024, active: false };
        } catch { hardware = { name: 'GPU 미확인', vramGB: 0, active: false }; }
      } finally {
        hardware.ramGB = Math.round(os.totalmem() / 1024 ** 3);
        hardware.id = `${hardware.name.replace(/cuda:\d+\s*/i, '').replace(/\s*:\s*cudaMallocAsync.*/i, '').trim()}:${Math.round(hardware.vramGB)}:${hardware.ramGB}`;
        checked = Date.now();
      }
    })();
    try { await pending; } finally { pending = null; }
  }
  return {
    async context() { await detect(); return { hardware, samples, model }; },
    async begin(options) {
      await detect();
      return { ...workload({ model, ...options }), version: 1, hardware: hardware.id, startedAt: Date.now() };
    },
    record(run) {
      if (!run) return;
      const ms = Date.now() - run.startedAt;
      if (!Number.isFinite(ms) || ms < 1000) return;
      samples.push({ key: run.key, units: run.units, version: 1, hardware: run.hardware, ms, at: Date.now() });
      samples = samples.slice(-150);
      // Timing persistence must never turn a successful generation into a failure.
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(samples)); } catch {}
    }
  };
}
module.exports = { createEstimateStore };
