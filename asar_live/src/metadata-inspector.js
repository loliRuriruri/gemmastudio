(function (root) {
  'use strict';

  const IMAGE_CAP = 64 * 1024 * 1024;
  const VIDEO_CAP = 2 * 1024 * 1024 * 1024;
  const HEAD = 8 * 1024 * 1024;
  const TAIL = 4 * 1024 * 1024;
  const TABS = ['요약', '프롬프트', '모델·LoRA', '생성 설정', '워크플로우', 'EXIF', 'Raw'];
  const FIELDS = {
    real: { prompt: 'creatorRealPrompt', negative: 'fineNegativePrompt', sampler: 'creatorRealSampler', scheduler: 'creatorRealScheduler', steps: 'creatorRealSteps', seed: 'creatorRealSeed', random: 'creatorRealRandomSeed', width: 'creatorRealWidth', height: 'creatorRealHeight' },
    anima: { prompt: 'creatorAnimaPrompt', negative: 'creatorAnimaNegative', sampler: 'creatorAnimaSampler', scheduler: 'creatorAnimaScheduler', steps: 'creatorAnimaSteps', cfg: 'creatorAnimaCfg', seed: 'creatorAnimaSeed', random: 'creatorAnimaRandomSeed', width: 'creatorAnimaWidth', height: 'creatorAnimaHeight' },
    qwen: { prompt: 'creatorQwenPrompt', scheduler: 'creatorQwenScheduler', steps: 'creatorQwenSteps', seed: 'creatorQwenSeed', random: 'creatorQwenRandomSeed' },
    moss: { prompt: 'creatorMossPrompt', negative: 'creatorMossNegative', sampler: 'creatorMossSampler', scheduler: 'creatorMossScheduler', steps: 'creatorMossSteps', cfg: 'creatorMossCfg', seed: 'creatorMossSeed', random: 'creatorMossRandomSeed' },
    ming: { prompt: 'creatorMingPrompt', negative: 'creatorMingNegative', sampler: 'creatorMingSampler', scheduler: 'creatorMingScheduler', steps: 'creatorMingSteps', cfg: 'creatorMingCfg', seed: 'creatorMingSeed', random: 'creatorMingRandomSeed' }
  };

  const files = [];
  let current = -1;
  let tab = '요약';
  let resources = null;
  let previewUrl = '';
  let seq = 0;

  function $(id) { return document.getElementById(id); }
  function toast(message) { if (typeof root.showToast === 'function') root.showToast(message); }
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function row(label, value) {
    const line = el('div', 'meta-row');
    line.append(el('b', '', label), el('span', '', value == null || value === '' ? '—' : String(value)));
    return line;
  }
  function videoName(name) { return /\.(mp4|webm|mov|mkv)$/i.test(name || ''); }
  function bytesOf(value) {
    if (!value) return new Uint8Array();
    if (value instanceof Uint8Array) return value;
    if (Array.isArray(value)) return Uint8Array.from(value);
    if (value.type === 'Buffer' && Array.isArray(value.data)) return Uint8Array.from(value.data);
    return new Uint8Array(value.buffer || value);
  }
  function baseName(name) { return String(name || '').split(/[\\/]/).pop().toLowerCase(); }
  function safeSeed(value) {
    const text = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(text)) return '';
    if (text.length >= 16) return '';
    const number = Number(text);
    return Number.isSafeInteger(number) ? text : '';
  }

  async function parseReport(input, fileName, byteLength) {
    const options = { fileName, byteLength, deadline: Date.now() + 8000 };
    if (root.GemmaMetadata && typeof Worker === 'function') {
      try {
        const worker = new Worker('metadata-worker.js');
        const report = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { worker.terminate(); reject(new Error('분석 시간이 제한을 넘었습니다.')); }, 10000);
          worker.onmessage = (event) => {
            clearTimeout(timer);
            worker.terminate();
            if (event.data && event.data.ok) resolve(event.data.report);
            else reject(new Error(event.data && event.data.error || '분석을 마치지 못했습니다.'));
          };
          worker.onerror = () => { clearTimeout(timer); worker.terminate(); reject(new Error('worker')); };
          worker.postMessage({ input, options });
        });
        return report;
      } catch (error) {
        if (String(error && error.message) !== 'worker' && root.GemmaMetadata) {
          if (String(error && error.message).includes('시간')) throw error;
        }
      }
    }
    if (!root.GemmaMetadata) throw new Error('분석 모듈을 찾지 못했습니다.');
    return root.GemmaMetadata.parse(input, options);
  }

  async function reportFromFile(file) {
    const name = file.name || 'clipboard';
    const video = videoName(name) || /^video\//.test(file.type || '');
    if (video) {
      if (file.size > VIDEO_CAP) throw new Error('2GB를 넘는 영상은 분석하지 않습니다.');
      const head = new Uint8Array(await file.slice(0, Math.min(HEAD, file.size)).arrayBuffer());
      const tailStart = Math.max(0, file.size - TAIL);
      const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
      return parseReport({ head, tail, size: file.size, name }, name, file.size);
    }
    if (file.size > IMAGE_CAP) throw new Error('64MB를 넘는 이미지는 분석하지 않습니다.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    return parseReport(bytes, name, file.size);
  }

  function localPath(file) {
    try {
      if (root.gemma && typeof root.gemma.getDroppedFilePath === 'function') return root.gemma.getDroppedFilePath(file) || '';
    } catch { return ''; }
    return '';
  }

  async function addFiles(list) {
    const incoming = Array.from(list || []).filter(Boolean);
    if (!incoming.length) return;
    for (const file of incoming) {
      const item = { id: ++seq, name: file.name || '클립보드 이미지', file, path: localPath(file), report: null, error: '' };
      files.push(item);
      current = files.length - 1;
      renderList();
      try { item.report = await reportFromFile(file); }
      catch (error) { item.error = String(error && error.message || error); }
      if (files[current] === item) renderCurrent();
      renderList();
    }
  }

  async function loadCreatorImageReport(item) {
    if (!root.gemma || typeof root.gemma.readCreatorImageMetadata !== 'function') throw new Error('이미지 정보 읽기 기능이 없습니다.');
    const result = await root.gemma.readCreatorImageMetadata(item && item.path);
    if (!result || !result.ok) throw new Error(result && result.error || '이미지 파일을 읽지 못했습니다.');
    const report = await parseReport(bytesOf(result.bytes), result.name, result.size || 0);
    if (!report || !report.ok || report.video) throw new Error(report && report.error || '이미지 정보를 읽지 못했습니다.');
    return report;
  }

  function creatorSummary(report) {
    const lines = [];
    const clean = (value, max = 256) => {
      if (typeof value !== 'string' && typeof value !== 'number') return '';
      const str = String(value).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
      if (/[/\\]|(?:file|https?|data):/i.test(str)) return '';
      return str.slice(0, max);
    };
    const leaf = value => clean(String(value || '').split(/[/\\]/).pop());
    const row = (label, value) => {
      const text = clean(value);
      if (text) lines.push(label + ': ' + text);
    };
    row('파일', leaf(report.fileName));
    row('형식', report.format);
    if (report.width > 0 && report.height > 0) row('해상도', report.width + ' × ' + report.height);
    if (report.byteLength > 0) row('파일 크기', report.byteLength + ' B');
    const gen = report.generation || {};
    row('생성 정보', gen.kind && gen.kind !== 'none' && !gen.missing ? gen.kind : '없음');
    row('시드', gen.seed);
    row('스텝', gen.steps);
    row('CFG', gen.cfg);
    row('샘플러', gen.sampler);
    row('스케줄러', gen.scheduler);
    if (gen.snapRefMeta) {
      const sr = gen.snapRefMeta;
      row('SnapRef 버전', sr.modelVersion);
      row('SnapRef 가중치', sr.adapterName);
      row('SnapRef 노드 리비전', sr.officialNodeRevision);
      row('SnapRef 통합 리비전', sr.gemmaIntegrationRevision);
      row('SnapRef 모드', sr.twoCharacters ? `${sr.mode} · 두 캐릭터` : sr.mode);
      if (sr.fidelity != null) row('SnapRef 유지도', sr.fidelity);
      row('SnapRef 공식 프리셋', sr.officialPresetUsed ? '예' : '아니오');
      row('SnapRef 워크플로우', sr.workflowId);
    }
    for (const resource of (gen.resources || []).slice(0, 12)) {
      const name = leaf(resource.name);
      if (name && resource.used !== false) row('모델·LoRA', name);
    }
    const exifAllow = new Set(['Make', 'Model', 'Orientation', 'ExposureTime', 'FNumber', 'ISOSpeedRatings', 'PhotographicSensitivity', 'FocalLength', 'ColorSpace']);
    const rationalExif = new Set(['ExposureTime', 'FNumber', 'FocalLength']);
    let safeExif = 0;
    for (const tag of (report.exif?.tags || []).slice(0, 100)) {
      if (!exifAllow.has(tag.name) || safeExif >= 12) continue;
      const val = String(tag.value ?? '');
      const safeValue = rationalExif.has(tag.name) && /^\d{1,10}\/[1-9]\d{0,9}$/.test(val) ? val : clean(tag.value);
      if (safeValue) {
        lines.push(tag.name + ': ' + safeValue);
        safeExif += 1;
      }
    }
    if (!safeExif) row('복사 가능한 EXIF', '없음');
    return lines.join('\n');
  }

  async function copyCreatorImage(item) {
    try {
      const report = await loadCreatorImageReport(item);
      await copyText(creatorSummary(report), '이미지 정보를 복사했습니다.');
    } catch (error) {
      toast(String(error && error.message || error));
    }
  }

  async function openItem(item, { creatorOnly = false } = {}) {
    if (creatorOnly) tab = '요약';
    if (typeof root.setCreatorTab === 'function') root.setCreatorTab('meta');
    const path = item && (item.path || item.url) || '';
    const name = item && (item.name || path.split(/[\\/]/).pop()) || '갤러리 파일';
    const entry = { id: ++seq, name, file: null, path, report: null, error: '', remotePreview: item && item.url || '' };
    files.push(entry);
    current = files.length - 1;
    renderList();
    renderCurrent();
    try {
      if (creatorOnly) {
        entry.report = await loadCreatorImageReport(item);
      } else {
        if (!root.gemma || typeof root.gemma.readMetaBytes !== 'function') throw new Error('파일 읽기 기능이 없습니다.');
        const result = await root.gemma.readMetaBytes({ path });
        if (!result || !result.ok) throw new Error(result && result.error || '파일을 읽지 못했습니다.');
        entry.path = result.path || path;
        entry.name = result.name || name;
        const input = result.kind === 'video'
          ? { head: bytesOf(result.head), tail: bytesOf(result.tail), size: result.size, name: entry.name }
          : bytesOf(result.bytes);
        entry.report = await parseReport(input, entry.name, result.size || 0);
      }
    } catch (error) {
      entry.error = String(error && error.message || error);
    }
    renderList();
    renderCurrent();
  }

  function renderList() {
    const list = $('metaFileList');
    if (!list) return;
    list.textContent = '';
    files.forEach((item, index) => {
      const button = el('button', index === current ? 'active' : '', item.name);
      button.type = 'button';
      button.addEventListener('click', () => { current = index; renderList(); renderCurrent(); });
      const holder = document.createElement('li');
      holder.append(button);
      list.append(holder);
    });
  }

  function renderPreview(item) {
    const box = $('metaPreview');
    if (!box) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    box.textContent = '';
    if (!item) { box.append(el('p', '', '아직 파일이 없습니다.')); return; }
    let url = item.remotePreview || '';
    if (item.file) {
      previewUrl = URL.createObjectURL(item.file);
      url = previewUrl;
    }
    if (!url) { box.append(el('p', '', item.name)); return; }
    const video = videoName(item.name) || (item.file && /^video\//.test(item.file.type || ''));
    const media = document.createElement(video ? 'video' : 'img');
    media.className = 'meta-preview-media';
    media.alt = item.name;
    if (video) media.controls = true;
    media.src = url;
    box.append(media);
  }

  function installedSet() {
    const names = new Set();
    if (!resources) return names;
    for (const key of ['loras', 'models', 'vaes', 'clips', 'controlnets']) {
      for (const name of resources[key] || []) names.add(baseName(name));
    }
    return names;
  }

  function renderSummary(report, body) {
    body.append(row('형식', report.format), row('크기', (report.width || '—') + ' × ' + (report.height || '—')));
    body.append(row('생성 정보', report.generation && report.generation.kind !== 'none' ? report.generation.kind : '없음'));
    body.append(row('시드', report.generation && report.generation.seed !== '' ? report.generation.seed : '없음'));
    const sr = report.generation && report.generation.snapRefMeta;
    if (sr) {
      body.append(
        row('SnapRef 버전', sr.modelVersion || '—'),
        row('SnapRef 어댑터', sr.adapterName ? `${sr.adapterName}${sr.adapterSha256 ? ` (${sr.adapterSha256.slice(0, 12)})` : ''}` : '—'),
        row('SnapRef 노드 리비전', sr.officialNodeRevision || '—'),
        row('SnapRef 통합 리비전', sr.gemmaIntegrationRevision || '—'),
        row('SnapRef 모드/워크플로우', [sr.mode, sr.twoCharacters ? 'two_characters' : '', sr.workflowId].filter(Boolean).join(' · ') || '—')
      );
    }
    if (report.video) body.append(row('영상', [report.video.codec, report.video.fps ? report.video.fps + ' fps' : '', report.video.frames ? report.video.frames + '프레임' : '', report.video.duration ? report.video.duration.toFixed(2) + '초' : ''].filter(Boolean).join(' · ') || '컨테이너 정보 없음'));
    if (report.generation && report.generation.missing) body.append(el('p', 'meta-missing', '메타데이터가 없습니다. 아래 추정은 파일에 들어 있던 값이 아닙니다.'));
    for (const warning of report.warnings || []) body.append(el('p', 'meta-missing', warning));
    for (const note of report.unsupported || []) body.append(el('p', '', note));
  }

  function renderPrompt(report, body) {
    const generation = report.generation || {};
    body.append(el('p', '', '파일에서 읽은 값'));
    body.append(row('프롬프트', generation.positive || '없음'));
    body.append(row('네거티브', generation.negative || '없음'));
    if (generation.memo) body.append(row('메모', generation.memo));
    if (report.estimate) {
      const box = el('div', 'meta-estimate');
      box.append(el('p', '', '추정 · 메타데이터가 아님'));
      box.append(el('p', '', report.estimate));
      body.append(box);
    }
  }

  function renderResources(report, body) {
    const list = report.generation && report.generation.resources || [];
    const have = installedSet();
    if (!list.length) body.append(el('p', '', '추출된 모델·LoRA가 없습니다.'));
    for (const item of list) {
      const present = have.has(baseName(item.name));
      body.append(row(item.kind + (item.used ? '' : ' · 연결 안 됨'), item.name + (item.strength ? ' · ' + item.strength : '') + (resources ? (present ? ' · 설치됨' : ' · 이 PC에서 찾지 못함') : '')));
    }
    const nodes = report.generation && report.generation.nodeTypes || [];
    const folders = ((resources && resources.nodes) || []).concat((resources && resources.extensions) || []).map(name => name.toLowerCase());
    const extra = nodes.filter(node => !node.core);
    if (extra.length) {
      body.append(el('p', '', '코어 목록에 없는 노드'));
      const seen = new Set();
      for (const node of extra) {
        if (seen.has(node.classType)) continue;
        seen.add(node.classType);
        const folded = node.classType.toLowerCase();
        const near = folders.some(folder => folder && (folded.includes(folder) || folder.includes(folded)));
        body.append(row(node.classType, near ? '설치된 폴더 이름과 비슷함' : '설치된 커스텀 노드 폴더에서 이름을 찾지 못함'));
      }
    }
  }

  function renderSettings(report, body) {
    const generation = report.generation || {};
    body.append(row('샘플러', generation.sampler), row('스케줄러', generation.scheduler), row('스텝', generation.steps), row('CFG', generation.cfg), row('시드', generation.seed), row('해상도', (generation.width || report.width || '') + ' × ' + (generation.height || report.height || '')));
    for (const sampler of generation.samplers || []) {
      body.append(el('p', '', sampler.classType + ' #' + sampler.id));
      body.append(row('시드', sampler.seed), row('스텝', sampler.steps), row('CFG', sampler.cfg), row('샘플러', sampler.sampler), row('스케줄러', sampler.scheduler));
    }
    if (generation.seed && !safeSeed(generation.seed)) body.append(el('p', 'meta-missing', '이 시드는 입력칸에 넣으면 값이 바뀝니다. 화면의 문자열만 그대로 유지합니다.'));
  }

  function renderWorkflow(report, body) {
    body.append(el('p', '', report.workflowJson ? 'UI 워크플로 JSON이 있습니다.' : 'UI 워크플로 JSON이 없습니다.'));
    body.append(el('p', '', report.promptJson ? 'API prompt JSON이 있습니다.' : 'API prompt JSON이 없습니다.'));
    body.append(el('p', '', '저장은 파일을 만들 뿐이고 ComfyUI를 실행하거나 노드를 설치하지 않습니다.'));
  }

  function renderExif(report, body) {
    const exif = report.exif || {};
    if (exif.gps) body.append(row('GPS', exif.gps.latitude + ', ' + exif.gps.longitude));
    for (const tag of exif.tags || []) body.append(row(tag.name, tag.value));
    for (const tag of exif.iptc || []) body.append(row(tag.name, tag.value));
    if (exif.xmp) body.append(row('XMP', exif.xmp));
    if (exif.iccBytes) body.append(row('ICC', exif.iccBytes + '바이트 · 색변환 안 함'));
    if (!(exif.tags || []).length && !(exif.iptc || []).length && !exif.xmp && !exif.iccBytes) body.append(el('p', '', 'EXIF, IPTC, XMP, ICC 블록이 없습니다.'));
  }

  function renderRaw(report, body) {
    const texts = report.texts || [];
    if (!texts.length) body.append(el('p', '', '텍스트 메타데이터가 없습니다.'));
    for (const entry of texts) {
      body.append(el('p', '', entry.key + (entry.clipped ? ' · 앞부분만 표시 · ' + entry.length + '자' : '')));
      body.append(el('pre', '', entry.text || ''));
    }
  }

  function renderCurrent() {
    const item = files[current];
    renderPreview(item);
    const bar = $('metaTabbar');
    const body = $('metaPane');
    const actions = $('metaActions');
    if (!bar || !body || !actions) return;
    bar.textContent = '';
    body.textContent = '';
    actions.textContent = '';
    for (const name of TABS) {
      const button = el('button', '', name);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', name === tab ? 'true' : 'false');
      button.addEventListener('click', () => { tab = name; renderCurrent(); });
      bar.append(button);
    }
    if (!item) { body.append(el('p', '', '이미지 또는 영상을 놓아 주세요.')); return; }
    if (item.error) body.append(el('p', 'meta-missing', item.error));
    if (!item.report && !item.error) { body.append(el('p', '', '읽는 중…')); return; }
    if (!item.report) return;
    const report = item.report;
    if (!report.ok) body.append(el('p', 'meta-missing', report.error || '읽지 못했습니다.'));
    else if (tab === '요약') renderSummary(report, body);
    else if (tab === '프롬프트') renderPrompt(report, body);
    else if (tab === '모델·LoRA') renderResources(report, body);
    else if (tab === '생성 설정') renderSettings(report, body);
    else if (tab === '워크플로우') renderWorkflow(report, body);
    else if (tab === 'EXIF') renderExif(report, body);
    else renderRaw(report, body);
    addActions(item, actions);
  }

  function addActions(item, actions) {
    const report = item.report;
    const generation = report && report.generation || {};
    function button(label, fn) {
      const node = el('button', '', label);
      node.type = 'button';
      node.addEventListener('click', fn);
      actions.append(node);
      return node;
    }
    if (report?.ok && !report.video) button('이미지 정보 복사', () => copyText(creatorSummary(report), '이미지 정보를 복사했습니다.'));
    button('프롬프트 복사', () => copyText(generation.positive || ''));
    if (generation.memo) button('메모 복사', () => copyText(generation.memo, '메모를 복사했습니다.'));
    for (const kind of ['real', 'anima', 'qwen', 'moss', 'ming']) button(kind + '에 적용', () => applySettings(kind, generation, report));
    button('Real 레퍼런스', () => useReference('reference', item));
    button('Real 편집', () => useReference('edit', item));
    button('Qwen 편집', () => useReference('qwen', item));
    if (report && report.workflowJson) button('워크플로 저장', () => saveJson(report.workflowJson));
    if (report && report.promptJson) button('API JSON 저장', () => saveJson(report.promptJson));
    const caption = button('로컬 태그로 추정', () => captionItem(item));
    if (!item.path) caption.disabled = true;
    if (item.estimate) button('추정 태그를 프롬프트로', () => sendPrompt('anima', item.estimate, ''));
  }

  async function copyText(text, success) {
    const value = String(text || '');
    if (!value) { toast('복사할 프롬프트가 없습니다.'); return; }
    try {
      if (value.length <= 20000 && root.gemma && root.gemma.copyPromptText) await root.gemma.copyPromptText(value);
      else if (navigator.clipboard) await navigator.clipboard.writeText(value);
      else throw new Error('복사 기능을 사용할 수 없습니다.');
      toast(success || '프롬프트를 복사했습니다.');
    } catch (error) { toast('복사 실패: ' + (error && error.message || error)); }
  }

  function setIfOption(id, value) {
    const select = $(id);
    if (!select || value == null || value === '') return false;
    const wanted = String(value);
    const option = Array.from(select.options || []).find(item => item.value === wanted);
    if (!option) return false;
    select.value = wanted;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function setNumber(id, value) {
    const input = $(id);
    if (!input || value == null || value === '' || !Number.isFinite(Number(value))) return false;
    const number = Number(value);
    if (input.min && number < Number(input.min)) return false;
    if (input.max && number > Number(input.max)) return false;
    input.value = String(number);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function applySettings(kind, generation, report) {
    const fields = FIELDS[kind];
    if (!fields) return;
    const skipped = [];
    if (generation.positive) {
      if ($(fields.prompt)) {
        $(fields.prompt).value = generation.positive;
        $(fields.prompt).dispatchEvent(new Event('input', { bubbles: true }));
      } else skipped.push('프롬프트');
    }
    if (fields.negative && generation.negative && $(fields.negative)) $(fields.negative).value = generation.negative;
    if (fields.sampler && generation.sampler && !setIfOption(fields.sampler, generation.sampler)) skipped.push('샘플러');
    if (fields.scheduler && generation.scheduler && !setIfOption(fields.scheduler, generation.scheduler)) skipped.push('스케줄러');
    if (fields.steps && generation.steps && !setNumber(fields.steps, generation.steps)) skipped.push('스텝');
    if (fields.cfg && generation.cfg && !setNumber(fields.cfg, generation.cfg)) skipped.push('CFG');
    const seed = safeSeed(generation.seed);
    if (fields.seed && seed && $(fields.seed)) {
      $(fields.seed).value = seed;
      if (fields.random && $(fields.random)) $(fields.random).checked = false;
    } else if (generation.seed) skipped.push('시드');
    const width = generation.width || report.width;
    const height = generation.height || report.height;
    if (fields.width && width && !setNumber(fields.width, width)) skipped.push('너비');
    if (fields.height && height && !setNumber(fields.height, height)) skipped.push('높이');
    if (typeof root.saveCreatorForm === 'function') root.saveCreatorForm();
    if (typeof root.setCreatorTab === 'function') root.setCreatorTab(kind);
    toast(skipped.length ? '호환되는 설정만 넣었습니다. 건너뜀: ' + skipped.join(', ') : '호환되는 설정을 넣었습니다.');
  }

  function useReference(kind, item) {
    if (!item.path) { toast('경로가 있는 파일만 레퍼런스로 쓸 수 있습니다. 클립보드 이미지는 먼저 저장해 주세요.'); return; }
    if (typeof root.applyCreatorReferenceImage !== 'function') { toast('레퍼런스 연결을 찾지 못했습니다.'); return; }
    root.applyCreatorReferenceImage(kind, item.path);
    toast(kind === 'qwen' ? 'Qwen 편집 원본으로 넣었습니다.' : kind === 'edit' ? 'Real 편집 원본으로 넣었습니다.' : 'Real 레퍼런스로 넣었습니다.');
  }

  async function saveJson(value) {
    if (typeof root.showConfirmDialog !== 'function') { toast('확인 창을 찾지 못했습니다.'); return; }
    const agreed = await root.showConfirmDialog('JSON 파일로 저장합니다. ComfyUI가 이 워크플로를 실행하거나 빠진 노드를 설치하지는 않습니다.', { title: '워크플로 저장', confirmLabel: '저장' });
    if (!agreed) return;
    const result = await root.gemma.saveMetaWorkflow({ text: JSON.stringify(value) });
    if (result && result.ok) toast('저장했습니다.');
    else if (result && result.canceled) toast('저장을 취소했습니다.');
    else toast(result && result.error || '저장하지 못했습니다.');
  }

  async function captionItem(item) {
    if (!item.path) return;
    toast('로컬 태거로 추정하는 중입니다.');
    const result = await root.gemma.captionMetaImage({ path: item.path });
    if (!result || !result.ok) { toast(result && result.error || '추정하지 못했습니다.'); return; }
    item.estimate = (result.tags || []).map(tag => tag.name).filter(Boolean).join(', ');
    item.report.estimate = item.estimate || '확신할 수 있는 태그가 없습니다.';
    tab = '프롬프트';
    renderCurrent();
    toast('추정 태그입니다. 파일의 메타데이터가 아닙니다.');
  }

  function sendPrompt(kind, text) {
    const id = FIELDS[kind] && FIELDS[kind].prompt;
    if (!id || !$(id) || !text) return;
    $(id).value = text;
    $(id).dispatchEvent(new Event('input', { bubbles: true }));
    if (typeof root.saveCreatorForm === 'function') root.saveCreatorForm();
    if (typeof root.setCreatorTab === 'function') root.setCreatorTab(kind);
    toast('추정 태그를 프롬프트에 넣었습니다. 번역이 켜져 있으면 생성 때 기존 변환이 적용됩니다.');
  }

  async function loadResources() {
    if (resources || !root.gemma || !root.gemma.metaResources) return;
    try { resources = await root.gemma.metaResources(); } catch { resources = null; }
  }

  function bind() {
    const panel = $('creatorMetaPanel');
    const drop = $('metaDrop');
    const input = $('metaFile');
    const pick = $('metaPick');
    if (!panel || !drop || !input || !pick) return;
    pick.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { addFiles(input.files); input.value = ''; });
    drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', (event) => {
      event.preventDefault();
      drop.classList.remove('drag');
      addFiles(event.dataTransfer && event.dataTransfer.files);
    });
    root.addEventListener('paste', (event) => {
      if (panel.hidden) return;
      const found = [];
      for (const item of (event.clipboardData && event.clipboardData.items) || []) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) found.push(file);
        }
      }
      if (found.length) { event.preventDefault(); addFiles(found); }
    });
    document.addEventListener('click', (event) => {
      const button = event.target.closest && event.target.closest('[data-creator-tab="meta"]');
      if (button) loadResources();
    }, true);
    loadResources();
  }

  root.GemmaMetaInspector = { openItem, addFiles, openCreatorImage: item => openItem(item, { creatorOnly: true }), copyCreatorImage, creatorSummary };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
})(typeof window !== 'undefined' ? window : globalThis);
