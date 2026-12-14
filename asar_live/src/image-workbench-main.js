'use strict';

const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');
const AnalysisCore = require('./image-analysis-core');
const Img2ImgWorkflow = require('./img2img-workflow');
const DynamicPrompts = require('./dynamic-prompts');

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXT_CHUNK_TYPES = new Set(['tEXt', 'iTXt', 'zTXt']);
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp|gif)$/i;

const NON_IMG2IMG_MODEL_RE = /(minimax|10eros|sulphur|rt_detr|ming_image|anima-aesthetic)/i;

function classifyImg2ImgModelFamily(name = '') {
  const low = String(name || '').trim().toLowerCase();
  if (!low || NON_IMG2IMG_MODEL_RE.test(low)) return '';
  if (low.includes('moss')) return 'moss';
  if (low.includes('anima')) return 'anima';
  if (low.includes('krea') || low.includes('finev4')) return 'real';
  if (low.includes('qwen') || low.includes('noctq')) return 'qwen';
  return '';
}

function filterImg2ImgCatalogEntries(rawModelsByFamily = {}) {
  const order = [
    ['moss', 'MOSS'],
    ['anima', 'Anima'],
    ['real', 'Real'],
    ['qwen', 'Qwen']
  ];
  const buckets = { moss: [], anima: [], real: [], qwen: [] };
  const seen = new Set();

  for (const [sourceFamily] of order) {
    const list = Array.isArray(rawModelsByFamily[sourceFamily]) ? rawModelsByFamily[sourceFamily] : [];
    for (const m of list) {
      const name = String(m?.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      const actualFamily = classifyImg2ImgModelFamily(name);
      if (!actualFamily) continue;
      seen.add(key);
      const info = Img2ImgWorkflow.describeModel(name, actualFamily);
      buckets[actualFamily].push({
        name,
        family: actualFamily,
        shortTag: info.shortTag,
        summary: info.summary,
        bestFor: info.bestFor,
        speedLabel: info.speedLabel,
        label: `${name} · ${info.shortTag}`,
        isDefault: Boolean(m?.isDefault)
      });
    }
  }

  const out = [];
  for (const [family] of order) {
    buckets[family].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
    for (const entry of buckets[family]) {
      out.push({
        name: entry.name,
        family: entry.family,
        label: entry.label,
        shortTag: entry.shortTag,
        summary: entry.summary,
        bestFor: entry.bestFor,
        speedLabel: entry.speedLabel
      });
    }
  }
  return out;
}

function normalizeLocalPath(input) {
  let value = String(input || '').trim();
  if (!value || /^https?:/i.test(value) || /^data:/i.test(value)) return '';
  value = value.split('?')[0].split('#')[0];
  if (value.startsWith('file://')) {
    try { value = fileURLToPath(value); } catch { value = decodeURIComponent(value.replace(/^file:\/\//, '')); }
  }
  value = value.replace(/^\/([A-Za-z]:)/, '$1');
  if (process.platform === 'win32') value = value.replace(/\//g, '\\');
  return value;
}

function parseDataUrlBuffer(dataUrl) {
  const match = /^data:image\/([a-z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
  if (!match) throw new Error('올바른 이미지 데이터가 아닙니다.');
  return Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
}

function splitPngChunks(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('올바른 PNG 데이터가 아닙니다.');
  }
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > buf.length) break;
    chunks.push({
      type,
      raw: buf.subarray(offset, end)
    });
    offset = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

function stripOrKeepPngMetadata(pngBuffer, sourcePath, keepMetadata) {
  const chunks = splitPngChunks(pngBuffer);
  const keptBase = chunks.filter(c => c.type !== 'IEND' && !TEXT_CHUNK_TYPES.has(c.type));
  const iend = chunks.find(c => c.type === 'IEND')?.raw;
  if (!iend) throw new Error('PNG 끝(IEND) 청크가 없습니다.');

  let textChunks = [];
  if (keepMetadata && sourcePath && require('fs').existsSync(sourcePath)) {
    try {
      const srcBuf = require('fs').readFileSync(sourcePath);
      if (srcBuf.subarray(0, 8).equals(PNG_SIG)) {
        textChunks = splitPngChunks(srcBuf).filter(c => TEXT_CHUNK_TYPES.has(c.type)).map(c => c.raw);
      }
    } catch {
      textChunks = [];
    }
  }
  return Buffer.concat([PNG_SIG, ...keptBase.map(c => c.raw), ...textChunks, iend]);
}

function resolveDerivedSavePath(fs, path, sourcePath, suffix = 'edited', fallbackDir = '') {
  const cleanSource = normalizeLocalPath(sourcePath);
  const parsed = cleanSource ? path.parse(cleanSource) : { dir: fallbackDir, name: 'image' };
  const dir = parsed.dir && fs.existsSync(parsed.dir) ? parsed.dir : fallbackDir;
  if (!dir) throw new Error('저장할 폴더를 찾지 못했습니다.');
  fs.mkdirSync(dir, { recursive: true });

  const safeSuffix = String(suffix || 'edited').replace(/[^a-zA-Z0-9_-]/g, '') || 'edited';
  const baseStem = `${parsed.name || 'image'}_${safeSuffix}`;
  for (let i = 0; i < 1000; i += 1) {
    const name = i === 0 ? `${baseStem}.png` : `${baseStem}_${i + 1}.png`;
    const candidate = path.join(dir, name);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${baseStem}_${Date.now()}.png`);
}

function atomicWriteJson(fs, path, filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function createAnalysisRecordsStore({ fs, path, baseDir }) {
  const rootDir = path.join(baseDir, 'image_analysis_records');
  const thumbsDir = path.join(rootDir, 'thumbs');
  const indexFile = path.join(rootDir, 'index.json');

  function loadIndex() {
    try {
      if (!fs.existsSync(indexFile)) return { keepLimit: 50, entries: [] };
      const parsed = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      const entries = Array.isArray(parsed && parsed.entries) ? parsed.entries : [];
      const keepLimit = parsed && (parsed.keepLimit === 'unlimited' || Number.isFinite(Number(parsed.keepLimit)))
        ? parsed.keepLimit
        : 50;
      return { keepLimit, entries };
    } catch {
      return { keepLimit: 50, entries: [] };
    }
  }

  function removeThumb(thumbPath) {
    if (!thumbPath) return;
    try {
      if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
    } catch {}
  }

  function trimEntries(store) {
    const limit = store.keepLimit;
    if (limit === 'unlimited' || !Number.isFinite(Number(limit)) || Number(limit) <= 0) return store;
    const cap = Math.max(1, Math.floor(Number(limit)));
    let nonStarredCount = 0;
    const kept = [];
    for (const entry of store.entries) {
      if (entry.starred) {
        kept.push(entry);
        continue;
      }
      nonStarredCount += 1;
      if (nonStarredCount <= cap) {
        kept.push(entry);
      } else {
        removeThumb(entry.thumbPath);
      }
    }
    store.entries = kept;
    return store;
  }

  function saveIndex(store) {
    trimEntries(store);
    atomicWriteJson(fs, path, indexFile, store);
  }

  function addOrUpdateRecord(entry, thumbBuffer = null) {
    const store = loadIndex();
    const id = entry.id || `rec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let thumbPath = entry.thumbPath || '';
    if (thumbBuffer && Buffer.isBuffer(thumbBuffer) && thumbBuffer.length) {
      fs.mkdirSync(thumbsDir, { recursive: true });
      thumbPath = path.join(thumbsDir, `${id}.png`);
      fs.writeFileSync(thumbPath, thumbBuffer);
    }
    const existingIdx = store.entries.findIndex(item => item.id === id || (entry.digest && item.digest === entry.digest));
    const prev = existingIdx >= 0 ? store.entries[existingIdx] : null;
    const nextEntry = {
      ...(prev || {}),
      ...entry,
      id: prev ? prev.id : id,
      starred: prev ? Boolean(prev.starred) : Boolean(entry.starred),
      thumbPath: thumbPath || (prev && prev.thumbPath) || '',
      createdAt: (prev && prev.createdAt) || entry.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (existingIdx >= 0) store.entries.splice(existingIdx, 1);
    store.entries.unshift(nextEntry);
    saveIndex(store);
    return toPublicEntry(nextEntry);
  }

  function toPublicEntry(entry) {
    const thumbUrl = entry.thumbPath && fs.existsSync(entry.thumbPath)
      ? `${pathToFileURL(entry.thumbPath).href}?t=${entry.updatedAt || Date.now()}`
      : '';
    return { ...entry, thumbUrl };
  }

  function list() {
    const store = loadIndex();
    return {
      keepLimit: store.keepLimit,
      entries: store.entries.map(toPublicEntry)
    };
  }

  function get(id) {
    const store = loadIndex();
    const found = store.entries.find(item => item.id === id);
    return found ? toPublicEntry(found) : null;
  }

  function setStar(id, starred) {
    const store = loadIndex();
    const found = store.entries.find(item => item.id === id);
    if (!found) throw new Error('분석 기록을 찾지 못했습니다.');
    found.starred = Boolean(starred);
    found.updatedAt = Date.now();
    saveIndex(store);
    return toPublicEntry(found);
  }

  function remove(id) {
    const store = loadIndex();
    const found = store.entries.find(item => item.id === id);
    if (!found) return list();
    if (found.starred) throw new Error('즐겨찾기에서 뺀 뒤 삭제할 수 있습니다.');
    removeThumb(found.thumbPath);
    store.entries = store.entries.filter(item => item.id !== id);
    saveIndex(store);
    return list();
  }

  function clearNonStarred() {
    const store = loadIndex();
    const kept = [];
    for (const entry of store.entries) {
      if (entry.starred) kept.push(entry);
      else removeThumb(entry.thumbPath);
    }
    store.entries = kept;
    saveIndex(store);
    return list();
  }

  function setKeepLimit(keepLimit) {
    const store = loadIndex();
    store.keepLimit = keepLimit === 'unlimited' ? 'unlimited' : Math.max(1, Math.min(500, Math.floor(Number(keepLimit) || 50)));
    saveIndex(store);
    return list();
  }

  return {
    list,
    get,
    addOrUpdateRecord,
    setStar,
    remove,
    clearNonStarred,
    setKeepLimit
  };
}

function spawnPythonWorker(pythonExe, scriptPath, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonExe, [scriptPath, ...args], {
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    });
    let stdout = '';
    let stderr = '';
    let aborted = false;

    const onAbort = () => {
      aborted = true;
      try { child.kill(); } catch {}
      reject(new Error('작업이 취소되었습니다.'));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
    child.on('error', err => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', code => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (aborted) return;
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
      const lastLine = lines[lines.length - 1] || '';
      let parsed = null;
      try { parsed = lastLine ? JSON.parse(lastLine) : null; } catch {}
      if (code === 0 && parsed && parsed.ok) {
        resolve(parsed);
      } else {
        const errMsg = (parsed && parsed.error) || stderr.trim() || stdout.trim() || `Python worker exited (${code})`;
        reject(new Error(errMsg));
      }
    });
  });
}

function registerImageWorkbenchIpc(deps) {
  const {
    ipcMain,
    dialog,
    shell,
    app,
    fs,
    path,
    getMainWindow,
    getSettings,
    saveSettings,
    creatorComfyRoot,
    creatorSettingsDir,
    creatorOutputDir,
    creatorPython,
    dataDir,
    loadImageFile,
    modelCompletion,
    analyzeWdImage,
    ensureVisionReady,
    checkCreatorVenv,
    checkCreatorServer,
    startCreatorHub,
    uploadCreatorFile,
    queueCreatorGraph,
    openCreatorProgress,
    creatorHistoryResult,
    copyCreatorResult,
    creatorFetch,
    creatorInputRoot,
    creatorModelChoices,
    FineV4,
    QwenWorkflow,
    booruTagDb,
    resolveCharacterAppearance
  } = deps;

  const recordsStore = createAnalysisRecordsStore({ fs, path, baseDir: dataDir });
  const tempWorkDir = path.join(dataDir, 'workbench_temp');
  let activeJobController = null;
  let activeImg2ImgController = null;

  function ensureWorkerScript() {
    const target = path.join(creatorSettingsDir, 'image_tools_worker.py');
    const source = path.join(__dirname, 'image_tools_worker.py');
    const content = fs.readFileSync(source);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    let same = false;
    try {
      same = fs.existsSync(target) && fs.readFileSync(target).equals(content);
    } catch {}
    if (!same) fs.writeFileSync(target, content);
    return target;
  }

  function resolveBgModels() {
    const models = [];
    const rootData = path.resolve(creatorComfyRoot, '..', '..');
    const isnetCandidates = [
      path.join(creatorComfyRoot, 'models', 'snapref_moss', 'isnetis.onnx'),
      path.join(dataDir, 'models', 'background_removal', 'isnetis.onnx'),
      path.join(rootData, 'models', 'background_removal', 'isnetis.onnx'),
      'I:\\TagCanvas Studio\\TagCanvasStudio_data\\models\\background_removal\\isnetis.onnx'
    ];
    const isnetPath = isnetCandidates.find(p => p && fs.existsSync(p)) || '';
    if (isnetPath) {
      models.push({ id: 'isnet-anime', label: '애니·일러스트', path: isnetPath });
    }
    const birefCandidates = [
      path.join(dataDir, 'models', 'background_removal', 'birefnet_lite.onnx'),
      path.join(rootData, 'models', 'background_removal', 'birefnet_lite.onnx'),
      path.join(creatorComfyRoot, 'models', 'snapref_moss', 'birefnet_lite.onnx'),
      'I:\\GemmaStudio_Deployment\\GemmaStudio_Data\\models\\background_removal\\birefnet_lite.onnx',
      'I:\\TagCanvas Studio\\TagCanvasStudio_data\\models\\background_removal\\birefnet_lite.onnx'
    ];
    const birefPath = birefCandidates.find(p => p && fs.existsSync(p)) || '';
    if (birefPath) {
      models.push({ id: 'birefnet-lite', label: '사진·일반', path: birefPath });
    }
    return models;
  }

  function resolveBgModelPath(kind = '') {
    const models = resolveBgModels();
    if (!models.length) return { id: '', path: '' };
    const matched = kind ? models.find(m => m.id === kind) : null;
    return matched || models[0];
  }

  function listUpscaleModels() {
    const dir = path.join(creatorComfyRoot, 'models', 'upscale_models');
    const models = [];
    try {
      if (fs.existsSync(dir)) {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (!ent.isFile()) continue;
          if (!/\.(pth|pt|safetensors|onnx)$/i.test(ent.name)) continue;
          const full = path.join(dir, ent.name);
          const stat = fs.statSync(full);
          models.push({
            id: full,
            name: ent.name,
            sizeBytes: stat.size
          });
        }
      }
    } catch {}
    models.push({ id: '', name: 'Lanczos (CPU 고속 리사이즈)', sizeBytes: 0 });
    return models;
  }

  function ensurePythonReady() {
    if (typeof checkCreatorVenv === 'function') {
      try { checkCreatorVenv(); } catch {}
    }
    if (!fs.existsSync(creatorPython)) {
      throw new Error('Creator Python 런타임을 찾지 못했습니다.');
    }
  }

  function materializeInputFile(payload = {}) {
    const rawPath = normalizeLocalPath(payload.imagePath || payload.path || '');
    if (rawPath && fs.existsSync(rawPath)) {
      return { inputPath: rawPath, isTemp: false };
    }
    if (payload.dataUrl) {
      fs.mkdirSync(tempWorkDir, { recursive: true });
      const buf = parseDataUrlBuffer(payload.dataUrl);
      const tmp = path.join(tempWorkDir, `wb_in_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.png`);
      fs.writeFileSync(tmp, buf);
      return { inputPath: tmp, isTemp: true };
    }
    throw new Error('대상 이미지 파일 또는 데이터를 찾지 못했습니다.');
  }

  ipcMain.handle('workbench:get-viewer-prefs', () => {
    const s = getSettings() || {};
    return {
      clickAction: ['internal', 'system', 'external'].includes(s.viewerClickAction) ? s.viewerClickAction : 'internal',
      externalEditorPath: String(s.viewerExternalApp || '')
    };
  });

  ipcMain.handle('workbench:save-viewer-prefs', (_, payload = {}) => {
    const clickAction = ['internal', 'system', 'external'].includes(payload.clickAction) ? payload.clickAction : 'internal';
    const externalEditorPath = String(payload.externalEditorPath || '').trim();
    const saved = saveSettings({
      viewerClickAction: clickAction,
      viewerExternalApp: externalEditorPath
    });
    return {
      ok: true,
      clickAction: saved.viewerClickAction || clickAction,
      externalEditorPath: saved.viewerExternalApp || externalEditorPath
    };
  });

  ipcMain.handle('workbench:pick-external-app', async () => {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const filters = process.platform === 'win32'
      ? [{ name: '실행 파일', extensions: ['exe', 'bat', 'cmd'] }, { name: '모든 파일', extensions: ['*'] }]
      : [{ name: '모든 파일', extensions: ['*'] }];
    const result = await dialog.showOpenDialog(win, {
      title: '외부 이미지 편집기 선택',
      properties: ['openFile'],
      filters
    });
    if (result.canceled || !result.filePaths?.length) return { ok: false, canceled: true };
    return { ok: true, path: result.filePaths[0] };
  });

  ipcMain.handle('workbench:open-system', async (_, payload = {}) => {
    const file = normalizeLocalPath(payload.path || payload.url || '');
    if (!file || !fs.existsSync(file)) throw new Error('이미지 파일을 찾지 못했습니다.');
    const err = await shell.openPath(file);
    if (err) throw new Error(`Windows 기본 뷰어 실행 실패: ${err}`);
    return { ok: true };
  });

  ipcMain.handle('workbench:open-external', async (_, payload = {}) => {
    const file = normalizeLocalPath(payload.path || payload.url || '');
    if (!file || !fs.existsSync(file)) throw new Error('이미지 파일을 찾지 못했습니다.');
    const s = getSettings() || {};
    const editor = normalizeLocalPath(payload.editorPath || s.viewerExternalApp || '');
    if (!editor || !fs.existsSync(editor)) {
      return { ok: false, needsConfig: true, error: '지정된 외부 편집기가 설정되지 않았거나 파일을 찾을 수 없습니다.' };
    }
    const child = spawn(editor, [file], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true };
  });

  ipcMain.handle('workbench:save-derived', async (_, payload = {}) => {
    const buf = parseDataUrlBuffer(payload.dataUrl);
    const sourcePath = normalizeLocalPath(payload.sourcePath || '');
    const keepMetadata = Boolean(payload.keepMetadata);
    const finalBuf = stripOrKeepPngMetadata(buf, sourcePath, keepMetadata);

    let destPath = '';
    if (payload.saveAs) {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      const defaultPath = resolveDerivedSavePath(fs, path, sourcePath, payload.suffix || 'edited', creatorOutputDir);
      const dlg = await dialog.showSaveDialog(win, {
        title: '새 PNG로 저장',
        defaultPath,
        filters: [{ name: 'PNG 이미지', extensions: ['png'] }]
      });
      if (dlg.canceled || !dlg.filePath) return { ok: false, canceled: true };
      destPath = dlg.filePath;
    } else {
      destPath = resolveDerivedSavePath(fs, path, sourcePath, payload.suffix || 'edited', creatorOutputDir);
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, finalBuf);
    return {
      ok: true,
      path: destPath,
      name: path.basename(destPath),
      url: `${pathToFileURL(destPath).href}?t=${Date.now()}`,
      byteLength: finalBuf.length
    };
  });

  ipcMain.handle('workbench:pick-image-file', async () => {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const dlg = await dialog.showOpenDialog(win, {
      title: '이미지 파일 선택',
      properties: ['openFile'],
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }]
    });
    if (dlg.canceled || !dlg.filePaths?.length) return { ok: false, canceled: true };
    const p = dlg.filePaths[0];
    return {
      ok: true,
      path: p,
      name: path.basename(p),
      url: `${pathToFileURL(p).href}?t=${Date.now()}`
    };
  });

  ipcMain.handle('workbench:bg-status', () => {
    const models = resolveBgModels();
    return {
      ok: true,
      available: models.length > 0 && fs.existsSync(creatorPython),
      modelPath: models[0]?.path || '',
      models: models.map(m => ({ id: m.id, label: m.label })),
      pythonReady: fs.existsSync(creatorPython)
    };
  });

  ipcMain.handle('workbench:cancel-job', () => {
    if (activeJobController) {
      activeJobController.abort();
      activeJobController = null;
    }
    return { ok: true };
  });

  ipcMain.handle('workbench:bg-remove', async (_, payload = {}) => {
    ensurePythonReady();
    const chosen = resolveBgModelPath(payload.modelKind || '');
    if (!chosen.path) throw new Error('배경 지우기 모델(isnetis.onnx)을 찾지 못했습니다.');
    const worker = ensureWorkerScript();
    const { inputPath, isTemp } = materializeInputFile(payload);
    fs.mkdirSync(tempWorkDir, { recursive: true });
    const stamp = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const outPath = path.join(tempWorkDir, `nobg_${stamp}.png`);
    const alphaPath = path.join(tempWorkDir, `alpha_${stamp}.png`);
    const rawAlphaPath = path.join(tempWorkDir, `raw_alpha_${stamp}.png`);

    const controller = new AbortController();
    activeJobController = controller;
    try {
      const res = await spawnPythonWorker(
        creatorPython,
        worker,
        [
          'bg-remove',
          '--input', inputPath,
          '--output', outPath,
          '--alpha-out', alphaPath,
          '--raw-alpha-out', rawAlphaPath,
          '--model', chosen.path,
          '--model-kind', chosen.id,
          '--tidy', payload.tidy === false ? '0' : '1'
        ],
        controller.signal
      );
      const outB64 = fs.readFileSync(outPath).toString('base64');
      const alphaB64 = fs.readFileSync(alphaPath).toString('base64');
      const rawAlphaB64 = fs.readFileSync(rawAlphaPath).toString('base64');
      return {
        ok: true,
        width: res.width,
        height: res.height,
        provider: res.provider,
        model: res.model,
        modelKind: res.modelKind,
        resultDataUrl: `data:image/png;base64,${outB64}`,
        alphaDataUrl: `data:image/png;base64,${alphaB64}`,
        rawAlphaDataUrl: `data:image/png;base64,${rawAlphaB64}`
      };
    } finally {
      if (activeJobController === controller) activeJobController = null;
      if (isTemp) try { fs.unlinkSync(inputPath); } catch {}
      try { fs.unlinkSync(outPath); } catch {}
      try { fs.unlinkSync(alphaPath); } catch {}
      try { fs.unlinkSync(rawAlphaPath); } catch {}
    }
  });

  ipcMain.handle('workbench:list-upscalers', () => {
    return {
      ok: true,
      pythonReady: fs.existsSync(creatorPython),
      models: listUpscaleModels()
    };
  });

  ipcMain.handle('workbench:upscale', async (_, payload = {}) => {
    ensurePythonReady();
    const worker = ensureWorkerScript();
    const { inputPath, isTemp } = materializeInputFile(payload);
    const sourcePath = normalizeLocalPath(payload.sourcePath || payload.imagePath || '');
    const previewOnly = Boolean(payload.previewOnly);
    fs.mkdirSync(tempWorkDir, { recursive: true });

    const outPath = previewOnly
      ? path.join(tempWorkDir, `upscale_prev_${Date.now()}.png`)
      : resolveDerivedSavePath(fs, path, sourcePath || inputPath, 'upscaled', creatorOutputDir);

    const args = [
      'upscale',
      '--input', inputPath,
      '--output', outPath,
      '--fit', payload.fit === 'crop' ? 'crop' : 'preserve',
      '--tile', String(Number(payload.tile) || 512)
    ];
    if (payload.modelPath) args.push('--model', String(payload.modelPath));
    if (Number(payload.width) > 0 && Number(payload.height) > 0) {
      args.push('--width', String(Math.round(Number(payload.width))), '--height', String(Math.round(Number(payload.height))));
    } else {
      args.push('--scale', String(Number(payload.scale) || 2));
    }

    const controller = new AbortController();
    activeJobController = controller;
    try {
      const res = await spawnPythonWorker(creatorPython, worker, args, controller.signal);
      if (previewOnly) {
        const b64 = fs.readFileSync(outPath).toString('base64');
        try { fs.unlinkSync(outPath); } catch {}
        return {
          ok: true,
          previewOnly: true,
          width: res.width,
          height: res.height,
          origWidth: res.origWidth,
          origHeight: res.origHeight,
          device: res.device,
          model: res.model,
          dataUrl: `data:image/png;base64,${b64}`
        };
      }
      return {
        ok: true,
        path: outPath,
        name: path.basename(outPath),
        url: `${pathToFileURL(outPath).href}?t=${Date.now()}`,
        width: res.width,
        height: res.height,
        origWidth: res.origWidth,
        origHeight: res.origHeight,
        device: res.device,
        model: res.model
      };
    } finally {
      if (activeJobController === controller) activeJobController = null;
      if (isTemp) try { fs.unlinkSync(inputPath); } catch {}
    }
  });

  ipcMain.handle('workbench:analyze-image', async (event, payload = {}) => {
    const startedAt = Date.now();
    const mode = ['vision', 'hybrid', 'tagger'].includes(payload.mode) ? payload.mode : 'hybrid';
    const adult = Boolean(payload.adult);
    const { inputPath, isTemp } = materializeInputFile(payload);

    const controller = new AbortController();
    activeJobController = controller;
    const sendStage = (stage, detail = '') => {
      try {
        if (!event.sender?.isDestroyed()) {
          event.sender.send('workbench:analysis-progress', { stage, detail });
        }
      } catch {}
    };

    try {
      sendStage('preparing', '이미지를 확인하고 메타데이터를 분리하는 중');
      const rawBytes = fs.readFileSync(inputPath);
      const digest = crypto.createHash('sha256').update(rawBytes).digest('hex');

      const img = await loadImageFile(inputPath, { maxSide: 1024 });
      if (!img || img.isEmpty()) throw new Error('이미지를 읽을 수 없습니다.');
      const sz = img.getSize();
      const origImg = await loadImageFile(inputPath, { maxSide: 0 });
      const origSize = origImg && !origImg.isEmpty() ? origImg.getSize() : sz;

      // Build clean thumbnail PNG (pixels only) for persistent history
      const thumbImg = img.resize(sz.width >= sz.height ? { width: 220 } : { height: 220 });
      const thumbBuffer = thumbImg.toPNG();

      let wdTags = [];
      let fallbackNote = '';
      if (mode === 'tagger' || mode === 'hybrid') {
        sendStage('tagger', 'WD SwinV2 태거로 시각 태그를 추출하는 중');
        try {
          const wdRes = await analyzeWdImage(inputPath, controller.signal, () => {});
          wdTags = Array.isArray(wdRes && wdRes.tags) ? wdRes.tags : [];
        } catch (err) {
          if (mode === 'tagger') throw err;
          fallbackNote = `WD 태거 생략: ${err.message}`;
        }
      }

      let fields = null;
      let engineUsed = 'WD SwinV2';

      if (mode === 'tagger') {
        fields = AnalysisCore.buildFallbackFieldsFromTags(wdTags);
      } else {
        sendStage('vision', '비전 LLM으로 6개 영역을 정밀 분석하는 중');
        const jpegDataUrl = `data:image/jpeg;base64,${img.toJPEG(90).toString('base64')}`;
        const instruction = AnalysisCore.buildAnalysisInstruction({ adult, existingTags: wdTags });
        try {
          if (typeof ensureVisionReady === 'function') {
            await ensureVisionReady((stage, detail) => sendStage(stage, detail));
          }
          const rawReply = await modelCompletion([
            {
              role: 'user',
              content: [
                { type: 'text', text: instruction },
                { type: 'image_url', image_url: { url: jpegDataUrl } }
              ]
            }
          ], controller.signal, { maxTokens: 2200, temperature: 0.2 });
          fields = AnalysisCore.parseStructuredAnalysis(rawReply);
          engineUsed = mode === 'hybrid' ? '하이브리드 (WD + 비전 LLM)' : '정밀 비전 LLM';
        } catch (visionErr) {
          if (controller.signal.aborted) throw visionErr;
          if (!wdTags.length) {
            try {
              const wdRes = await analyzeWdImage(inputPath, controller.signal, () => {});
              wdTags = Array.isArray(wdRes && wdRes.tags) ? wdRes.tags : [];
            } catch {}
          }
          if (!wdTags.length) throw visionErr;
          fields = AnalysisCore.buildFallbackFieldsFromTags(wdTags);
          engineUsed = 'WD SwinV2 (폴백)';
          fallbackNote = `비전 모델 대신 WD 태그 분석으로 전환됨: ${visionErr.message}`;
        }
      }

      if (payload.character && (payload.character.name || payload.character.tag)) {
        sendStage('character', '선택한 캐릭터로 분석 결과를 치환하는 중 (이미지 재전송 없음)');
        try {
          const rewriteReply = await modelCompletion(
            AnalysisCore.buildCharacterRewriteMessages(fields, payload.character),
            controller.signal,
            { maxTokens: 1800, temperature: 0.2 }
          );
          fields = AnalysisCore.parseStructuredAnalysis(rewriteReply);
        } catch (charErr) {
          fallbackNote = [fallbackNote, `캐릭터 치환 실패: ${charErr.message}`].filter(Boolean).join(' · ');
        }
      }

      const durationMs = Date.now() - startedAt;
      const selectedParts = Array.isArray(payload.selectedParts) && payload.selectedParts.length
        ? payload.selectedParts
        : AnalysisCore.PARTS;
      const formats = AnalysisCore.composeFormats(fields, selectedParts, {
        excludeStyle: Boolean(payload.excludeStyle),
        characterTag: payload.character && payload.character.tag ? payload.character.tag : ''
      });
      const aspectSizes = AnalysisCore.computeAspectSizes(origSize.width, origSize.height);

      const savedRecord = recordsStore.addOrUpdateRecord({
        digest,
        name: payload.name || (isTemp ? '잘라낸/붙여넣은 이미지' : path.basename(inputPath)),
        sourcePath: isTemp ? '' : inputPath,
        width: origSize.width,
        height: origSize.height,
        mode,
        adult,
        engineUsed,
        durationMs,
        character: payload.character || null,
        wdTags: wdTags.slice(0, 45),
        fields
      }, thumbBuffer);

      sendStage('done', '이미지 분석 완료');
      return {
        ok: true,
        record: savedRecord,
        formats,
        aspectSizes,
        wdTags: wdTags.slice(0, 45),
        engineUsed,
        durationMs,
        fallbackNote
      };
    } finally {
      if (activeJobController === controller) activeJobController = null;
      if (isTemp) try { fs.unlinkSync(inputPath); } catch {}
    }
  });

  ipcMain.handle('workbench:rewrite-character', async (event, payload = {}) => {
    const fields = AnalysisCore.normalizeFields(payload.fields);
    const choice = { ...(payload.character || {}) };
    if (!choice.name && !choice.tag) {
      throw new Error('바꿀 캐릭터를 선택하거나 이름을 입력해 주세요.');
    }

    const sendStage = (stage, detail = '') => {
      try {
        if (!event.sender?.isDestroyed()) {
          event.sender.send('workbench:analysis-progress', { stage, detail });
        }
      } catch {}
    };

    // 1. Auto-resolve unpicked typed query (e.g. "gentil" / "젠틸돈나") against local Booru DB
    if (!choice.tag && choice.name && booruTagDb && typeof booruTagDb.search === 'function') {
      try {
        const cleanQuery = String(choice.name).replace(/\s*\([^)]+\)\s*$/, '').trim();
        const hit = booruTagDb.search(cleanQuery, { category: 4, limit: 3 });
        const top = Array.isArray(hit?.items) ? hit.items[0] : null;
        const strongMatch = top && (
          ['exact', 'prefix', 'ko-exact', 'ko-prefix'].includes(top.matchedVia) ||
          hit.items.length === 1
        );
        if (strongMatch && top.tag) {
          choice.tag = top.tag;
          choice.ko = top.ko || choice.ko || '';
          const workMatch = String(top.tag).match(/\(([^)]+)\)$/);
          if (!choice.work && workMatch) choice.work = workMatch[1].replace(/_/g, ' ');
        }
      } catch {}
    }

    // 2. Attach offline Danbooru appearance traits when a character tag is resolved
    if (choice.tag && !Array.isArray(choice.appearanceTraits) && typeof resolveCharacterAppearance === 'function') {
      try {
        const traits = resolveCharacterAppearance(choice.tag, choice.name);
        if (Array.isArray(traits) && traits.length) {
          choice.appearanceTraits = traits;
        }
      } catch {}
    }

    const controller = new AbortController();
    activeJobController = controller;
    let nextFields = null;
    let fallbackNote = '';
    try {
      sendStage('connecting', '캐릭터 치환 · 자연어 태깅 준비 중');
      if (typeof ensureVisionReady === 'function') {
        await ensureVisionReady((stage, detail) => sendStage(stage, detail));
      }
      sendStage('rewriting', `'${choice.name || choice.tag}' 태그·문장 변환 중`);
      const reply = await modelCompletion(
        AnalysisCore.buildCharacterRewriteMessages(fields, choice),
        controller.signal,
        { maxTokens: 1800, temperature: 0.2 }
      );
      nextFields = AnalysisCore.parseStructuredAnalysis(reply);
    } catch (err) {
      if (controller.signal.aborted) throw err;
      if (choice.tag || (Array.isArray(choice.appearanceTraits) && choice.appearanceTraits.length)) {
        const traitTags = Array.isArray(choice.appearanceTraits) ? choice.appearanceTraits : [];
        const baseKeep = String(fields.parts?.character?.tags || '')
          .split(',')
          .map(s => s.trim())
          .filter(t => /^(?:1girl|1boy|2girls|2boys|solo|multiple)/i.test(t));
        const mergedTags = [...new Set([
          choice.tag ? choice.tag.replace(/_/g, ' ') : '',
          ...baseKeep,
          ...traitTags
        ].filter(Boolean))];
        nextFields = {
          korean_concept: choice.ko ? `${choice.ko} 캐릭터로 치환: ${fields.korean_concept || ''}`.trim() : (fields.korean_concept || ''),
          parts: {
            ...fields.parts,
            character: {
              tags: mergedTags.join(', '),
              sentence: `${choice.name || choice.tag}${traitTags.length ? ` with ${traitTags.slice(0, 6).join(', ')}` : ''}.`,
              extra: ''
            }
          }
        };
        fallbackNote = `LLM 생략(로컬 DB 치환): ${err.message || err}`;
      } else {
        throw err;
      }
    } finally {
      if (activeJobController === controller) activeJobController = null;
    }

    const formats = AnalysisCore.composeFormats(
      nextFields,
      payload.selectedParts || AnalysisCore.PARTS,
      { excludeStyle: Boolean(payload.excludeStyle), characterTag: choice.tag || '' }
    );
    let updatedRecord = null;
    if (payload.recordId) {
      const existing = recordsStore.get(payload.recordId);
      if (existing) {
        updatedRecord = recordsStore.addOrUpdateRecord({
          ...existing,
          character: choice,
          fields: nextFields
        });
      }
    }
    return { ok: true, fields: nextFields, formats, record: updatedRecord, character: choice, fallbackNote };
  });

  ipcMain.handle('workbench:records-list', () => ({ ok: true, ...recordsStore.list() }));
  ipcMain.handle('workbench:records-get', (_, id) => {
    const record = recordsStore.get(id);
    if (!record) return { ok: false, error: '기록을 찾지 못했습니다.' };
    return { ok: true, record };
  });
  ipcMain.handle('workbench:records-star', (_, payload = {}) => ({
    ok: true,
    record: recordsStore.setStar(payload.id, payload.starred)
  }));
  ipcMain.handle('workbench:records-delete', (_, id) => ({
    ok: true,
    ...recordsStore.remove(id)
  }));
  ipcMain.handle('workbench:records-clear', () => ({
    ok: true,
    ...recordsStore.clearNonStarred()
  }));
  ipcMain.handle('workbench:records-set-limit', (_, keepLimit) => ({
    ok: true,
    ...recordsStore.setKeepLimit(keepLimit)
  }));

  ipcMain.handle('workbench:img2img-catalog', async () => {
    const rawModelsByFamily = {};
    for (const family of ['moss', 'anima', 'real', 'qwen']) {
      try {
        const res = typeof creatorModelChoices === 'function' ? creatorModelChoices(family) : { models: [] };
        rawModelsByFamily[family] = Array.isArray(res?.models) ? res.models : [];
      } catch {
        rawModelsByFamily[family] = [];
      }
    }
    const models = filterImg2ImgCatalogEntries(rawModelsByFamily);
    const upscalers = listUpscaleModels().filter(u => u.id).map(u => ({ name: u.name }));
    const serverReady = typeof checkCreatorServer === 'function' ? await checkCreatorServer().catch(() => false) : false;
    return { ok: true, models, upscalers, serverReady };
  });

  ipcMain.handle('workbench:img2img-compose-prompt', async (_, payload = {}) => {
    if (typeof modelCompletion !== 'function') {
      throw new Error('로컬 LLM 프롬프트 변환 인터페이스를 찾지 못했습니다.');
    }
    const controller = new AbortController();
    activeJobController = controller;
    try {
      const modelMeta = Img2ImgWorkflow.detectModelFamily(payload.modelName, payload.family);
      const dialect = payload.dialect === 'tag' || payload.dialect === 'natural' ? payload.dialect : modelMeta.dialect;
      const purpose = payload.purpose || 'refine';
      const originalPrompt = String(payload.originalPrompt || '');
      const changeRequest = String(payload.changeRequest || '');
      const messages = Img2ImgWorkflow.buildPromptComposeMessages({
        originalPrompt,
        changeRequest,
        purpose,
        dialect,
        modelName: modelMeta.modelName
      });
      const reply = await modelCompletion(messages, controller.signal, { maxTokens: 900, temperature: 0.2 });
      const parsed = Img2ImgWorkflow.parsePromptComposeAnswer(reply, {
        originalPrompt,
        changeRequest,
        dialect,
        purpose
      });
      return {
        ok: true,
        prompt: parsed.prompt,
        add: parsed.add,
        removed: parsed.remove,
        repaint: Boolean(parsed.repaint),
        dialect
      };
    } finally {
      if (activeJobController === controller) activeJobController = null;
    }
  });

  ipcMain.handle('workbench:img2img-cancel', async () => {
    if (activeImg2ImgController) {
      activeImg2ImgController.abort();
      activeImg2ImgController = null;
    }
    try {
      if (typeof creatorFetch === 'function') {
        await creatorFetch('interrupt', { method: 'POST' });
      }
    } catch {}
    return { ok: true };
  });

  ipcMain.handle('workbench:img2img-run', async (event, payload = {}) => {
    if (activeImg2ImgController) throw new Error('이미 img2img 작업이 실행 중입니다.');
    if (typeof checkCreatorServer !== 'function' || typeof queueCreatorGraph !== 'function') {
      throw new Error('Creator ComfyUI 실행 인터페이스를 찾지 못했습니다.');
    }

    const controller = new AbortController();
    activeImg2ImgController = controller;
    const startedAt = Date.now();
    const sendProgress = (data = {}) => {
      try {
        if (!event.sender?.isDestroyed()) {
          event.sender.send('workbench:img2img-progress', { ...data, startedAt });
        }
      } catch {}
    };

    const { inputPath, isTemp } = materializeInputFile(payload);
    let tempMaskPath = '';
    const tempFilesToClean = [];
    try {
      let effectiveInputPath = inputPath;
      let uploadedMask = '';
      let inpaintMeta = null;
      let prepMaskPath = '';

      if (payload.purpose === 'inpaint') {
        ensurePythonReady();
        const worker = ensureWorkerScript();
        const maskUrl = String(payload.maskDataUrl || '');
        const maskBuf = parseDataUrlBuffer(maskUrl);
        fs.mkdirSync(tempWorkDir, { recursive: true });
        const stamp = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const rawMaskPath = path.join(tempWorkDir, `wb-rawmask-${stamp}.png`);
        const prepImagePath = path.join(tempWorkDir, `wb-prepimg-${stamp}.png`);
        prepMaskPath = path.join(tempWorkDir, `wb-prepmask-${stamp}.png`);
        const prepMetaPath = path.join(tempWorkDir, `wb-prepmeta-${stamp}.json`);
        fs.writeFileSync(rawMaskPath, maskBuf);
        tempFilesToClean.push(rawMaskPath, prepImagePath, prepMaskPath, prepMetaPath);

        if (payload.eraseMode) {
          sendProgress({ state: 'preparing', percent: 3, message: '칠한 곳을 주변처럼 지우고 정리하는 중… (이 PC에서 처리)' });
        } else {
          sendProgress({ state: 'preparing', percent: 3, message: '부분 수정 마스크와 영역을 준비하는 중…' });
        }

        const prepMode = payload.eraseMode
          ? 'erase'
          : (['original', 'fill', 'latent_nothing'].includes(payload.maskedContent) ? payload.maskedContent : 'original');
        inpaintMeta = await spawnPythonWorker(creatorPython, worker, [
          'inpaint-prepare',
          '--input', inputPath,
          '--mask', rawMaskPath,
          '--out-image', prepImagePath,
          '--out-mask', prepMaskPath,
          '--out-meta', prepMetaPath,
          '--mode', prepMode,
          '--invert', payload.inpaintInvert ? '1' : '0',
          '--blur', String(Math.max(0, Math.round(Number(payload.maskBlur ?? 8)))),
          '--only-masked', payload.inpaintArea === 'only_masked' ? '1' : '0',
          '--padding', String(Math.max(0, Math.round(Number(payload.inpaintPadding || 0))))
        ], controller.signal);
        inpaintMeta.metaPath = prepMetaPath;
        effectiveInputPath = prepImagePath;

        fs.mkdirSync(creatorInputRoot, { recursive: true });
        const maskFileName = `wb-i2i-mask-${crypto.randomUUID()}.png`;
        tempMaskPath = path.join(creatorInputRoot, maskFileName);
        fs.copyFileSync(prepMaskPath, tempMaskPath);
        uploadedMask = maskFileName;
      }

      sendProgress({ state: 'preparing', percent: 5, message: 'Creator ComfyUI 엔진 상태를 확인하는 중…' });
      let ready = await checkCreatorServer();
      if (!ready && typeof startCreatorHub === 'function') {
        sendProgress({ state: 'preparing', percent: 6, message: 'Creator 엔진을 시작하는 중…' });
        const hub = await startCreatorHub();
        if (hub && hub.error) throw new Error(hub.error);
        ready = await checkCreatorServer();
      }
      if (!ready) throw new Error('Creator ComfyUI 엔진이 실행되지 않았습니다.');

      controller.signal.throwIfAborted();
      sendProgress({ state: 'preparing', percent: 7, message: '원본 이미지를 업로드하는 중…' });
      const uploadedImage = await uploadCreatorFile(effectiveInputPath, controller.signal, 'image');

      const imgMeta = await loadImageFile(effectiveInputPath, { maxSide: 0 });
      const origSize = imgMeta && !imgMeta.isEmpty() ? imgMeta.getSize() : { width: 1024, height: 1024 };

      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const familyHint = Img2ImgWorkflow.detectModelFamily(payload.modelName, payload.family).family;
      const prefix = `CreatorHub/Img2Img_${familyHint}_${stamp}`;

      let effectivePrompt = String(payload.prompt || '').trim();
      if (payload.purpose === 'inpaint' && payload.eraseMode && !effectivePrompt) {
        effectivePrompt = Img2ImgWorkflow.styleOf(payload.originalPrompt || '') || 'high quality, seamless natural texture';
      }

      const built = Img2ImgWorkflow.buildImg2ImgGraph(
        {
          ...payload,
          prompt: effectivePrompt,
          origWidth: inpaintMeta?.w || Number(payload.origWidth) || origSize.width,
          origHeight: inpaintMeta?.h || Number(payload.origHeight) || origSize.height
        },
        {
          uploadedImage,
          uploadedMask,
          prefix,
          fineV4: FineV4,
          qwenWorkflow: QwenWorkflow,
          dynamicPrompts: DynamicPrompts
        }
      );

      const tracker = typeof openCreatorProgress === 'function'
        ? await openCreatorProgress(built.graph, familyHint, controller.signal, progress => {
            sendProgress({ state: 'running', ...progress, seed: built.seed });
          }, [8, 96])
        : { clientId: '', close: () => {} };

      let resultFile = null;
      try {
        const promptId = await queueCreatorGraph(built.graph, controller.signal, tracker.clientId);
        sendProgress({ state: 'running', percent: 10, message: '모델을 불러와 다시 그리는 중…', seed: built.seed });
        while (!resultFile) {
          controller.signal.throwIfAborted();
          const histRes = await creatorFetch(`history/${promptId}`, { signal: controller.signal });
          const histJson = await histRes.json();
          resultFile = creatorHistoryResult(histJson, promptId);
          if (!resultFile) {
            await new Promise(resolve => setTimeout(resolve, 700));
          }
        }
      } finally {
        tracker.close();
      }

      sendProgress({ state: 'finishing', percent: 97, message: '결과 이미지를 저장하는 중…' });
      const saved = await copyCreatorResult(resultFile, familyHint, payload.outputDir || '');

      let finalWidth = built.width;
      let finalHeight = built.height;
      if (inpaintMeta && inpaintMeta.cropped && saved?.path && fs.existsSync(saved.path)) {
        sendProgress({ state: 'finishing', percent: 99, message: '칠한 부분을 원래 그림에 자연스럽게 합치는 중…' });
        const worker = ensureWorkerScript();
        const compRes = await spawnPythonWorker(creatorPython, worker, [
          'inpaint-composite',
          '--base', inputPath,
          '--patch', saved.path,
          '--mask', prepMaskPath,
          '--meta', inpaintMeta.metaPath,
          '--output', saved.path,
          '--blur', String(Math.max(0, Math.round(Number(payload.maskBlur ?? 8)))),
          '--soft', payload.softInpainting ? '1' : '0'
        ], controller.signal);
        finalWidth = compRes.width || inpaintMeta.origW || finalWidth;
        finalHeight = compRes.height || inpaintMeta.origH || finalHeight;
      }

      let dataUrl = '';
      try {
        if (saved?.path && fs.existsSync(saved.path)) {
          dataUrl = `data:image/png;base64,${fs.readFileSync(saved.path).toString('base64')}`;
        }
      } catch {}

      sendProgress({ state: 'done', percent: 100, message: '완료' });
      return {
        ok: true,
        path: saved.path,
        name: saved.name,
        url: `${saved.url}?t=${Date.now()}`,
        dataUrl,
        width: finalWidth,
        height: finalHeight,
        seed: built.seed,
        denoise: built.denoise,
        modelName: payload.modelName || '',
        family: built.family,
        usedPrompt: built.usedPrompt || effectivePrompt,
        durationMs: Date.now() - startedAt
      };
    } finally {
      if (activeImg2ImgController === controller) activeImg2ImgController = null;
      if (isTemp) try { fs.unlinkSync(inputPath); } catch {}
      if (tempMaskPath) try { fs.unlinkSync(tempMaskPath); } catch {}
      for (const fp of tempFilesToClean) {
        try { fs.unlinkSync(fp); } catch {}
      }
    }
  });
}

module.exports = {
  normalizeLocalPath,
  stripOrKeepPngMetadata,
  resolveDerivedSavePath,
  createAnalysisRecordsStore,
  filterImg2ImgCatalogEntries,
  registerImageWorkbenchIpc
};
