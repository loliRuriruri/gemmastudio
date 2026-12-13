'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaCameraViewpoint = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const ALL_CAMERA_TAGS = new Set([
    'straight-on', 'from front', 'three-quarter view', 'from side', 'profile', 'from behind',
    'from above', 'high angle', "bird's-eye view", 'from below', 'low angle', "worm's-eye view",
    'eye-level', 'close-up', 'face focus', 'upper body', 'portrait', 'cowboy shot',
    'full body', 'wide shot', 'dutch angle', 'dutch tilt'
  ]);

  const PRESETS = [
    { label: '정면 눈높이', azimuth: 0, elevation: 0, distance: 0.35, roll: 0 },
    { label: '하이 앵글', azimuth: 20, elevation: 32, distance: 0.45, roll: 0 },
    { label: '로우 앵글', azimuth: -15, elevation: -28, distance: 0.55, roll: 0 },
    { label: '측면 프로필', azimuth: 90, elevation: 0, distance: 0.35, roll: 0 },
    { label: '뒷모습', azimuth: 180, elevation: 8, distance: 0.68, roll: 0 },
    { label: '더치 앵글', azimuth: 28, elevation: 10, distance: 0.48, roll: -18 },
    { label: '전신 와이드', azimuth: 0, elevation: 0, distance: 0.9, roll: 0 },
    { label: '얼굴 클로즈업', azimuth: 0, elevation: 0, distance: 0.1, roll: 0 }
  ];

  function clamp(num, min, max, fallback) {
    const n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function angleToTags(input = {}) {
    const azimuth = clamp(input.azimuth, -180, 180, 0);
    const elevation = clamp(input.elevation, -60, 60, 0);
    const distance = clamp(input.distance, 0, 1, 0.35);
    const roll = clamp(input.roll, -35, 35, 0);
    const absAz = Math.abs(azimuth);

    const tags = [];
    let azKo = '정면';
    if (absAz <= 22) {
      tags.push('straight-on');
      azKo = '정면';
    } else if (absAz <= 68) {
      tags.push('three-quarter view');
      azKo = azimuth > 0 ? '오른쪽 3/4 측면' : '왼쪽 3/4 측면';
    } else if (absAz <= 125) {
      tags.push('from side', 'profile');
      azKo = azimuth > 0 ? '오른쪽 측면' : '왼쪽 측면';
    } else {
      tags.push('from behind');
      azKo = '뒷모습';
    }

    let elKo = '눈높이';
    if (elevation >= 40) {
      tags.push('from above', 'high angle', "bird's-eye view");
      elKo = '부감 (높은 위)';
    } else if (elevation >= 18) {
      tags.push('from above', 'high angle');
      elKo = '하이 앵글';
    } else if (elevation <= -38) {
      tags.push('from below', 'low angle', "worm's-eye view");
      elKo = '극단적 로우 앵글';
    } else if (elevation <= -16) {
      tags.push('from below', 'low angle');
      elKo = '로우 앵글';
    } else {
      tags.push('eye-level');
      elKo = '눈높이';
    }

    let distKo = '상반신';
    if (distance < 0.2) {
      tags.push('close-up', 'face focus');
      distKo = '얼굴 클로즈업';
    } else if (distance < 0.4) {
      tags.push('upper body', 'portrait');
      distKo = '상반신 · 초상';
    } else if (distance < 0.62) {
      tags.push('cowboy shot');
      distKo = '무릎 위';
    } else if (distance < 0.84) {
      tags.push('full body');
      distKo = '전신';
    } else {
      tags.push('wide shot', 'full body');
      distKo = '와이드 원경';
    }

    let rollKo = '';
    if (Math.abs(roll) >= 10) {
      tags.push('dutch angle');
      rollKo = ` · 기울기 ${Math.round(roll)}°`;
    }

    const deduped = [];
    const seen = new Set();
    for (const t of tags) {
      const low = t.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        deduped.push(t);
      }
    }

    return {
      tags: deduped,
      tagString: deduped.join(', '),
      summaryKo: `${azKo} · ${elKo} · ${distKo}${rollKo}`
    };
  }

  function splitTokens(text) {
    const out = [];
    let buf = '';
    let brace = 0;
    let quote = false;
    let esc = false;
    for (const ch of String(text || '')) {
      if (esc) { buf += ch; esc = false; continue; }
      if (ch === '\\') { buf += ch; esc = true; continue; }
      if (ch === '"') { quote = !quote; buf += ch; continue; }
      if (!quote) {
        if (ch === '{') brace += 1;
        else if (ch === '}' && brace > 0) brace -= 1;
        else if (ch === ',' && brace === 0) {
          if (buf.trim()) out.push(buf.trim());
          buf = '';
          continue;
        }
      }
      buf += ch;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function stripCameraTagsFromPrompt(promptText) {
    const tokens = splitTokens(promptText);
    const kept = [];
    let removedCount = 0;
    for (const tok of tokens) {
      if (ALL_CAMERA_TAGS.has(tok.trim().toLowerCase())) {
        removedCount += 1;
        continue;
      }
      kept.push(tok);
    }
    return { text: kept.join(', '), removedCount };
  }

  function applyCameraTagsToPrompt(promptText, tagString) {
    const stripped = stripCameraTagsFromPrompt(promptText).text;
    const baseTokens = splitTokens(stripped);
    const camTags = splitTokens(tagString);
    if (!camTags.length) return { text: baseTokens.join(', '), tagsAdded: [] };

    let insertAt = 0;
    while (insertAt < baseTokens.length) {
      const low = baseTokens[insertAt].toLowerCase().replace(/^\\+/, '');
      if (/^(masterpiece|best quality|good quality|high quality|absurdres|highres|newest|recent|safe|sensitive|nsfw|questionable|explicit|solo|\d+(?:girl|boy|other)s?|score_\d+)$/.test(low) || low.includes('\\(')) {
        insertAt += 1;
      } else {
        break;
      }
    }
    baseTokens.splice(insertAt, 0, ...camTags);
    return { text: baseTokens.join(', '), tagsAdded: camTags };
  }

  function projectPoint(azimuthDeg, elevationDeg, distance) {
    const az = (azimuthDeg * Math.PI) / 180;
    const el = (elevationDeg * Math.PI) / 180;
    const r = 18 + distance * 22;
    const cosEl = Math.cos(el);
    const x3 = Math.sin(az) * cosEl;
    const y3 = Math.sin(el);
    const z3 = Math.cos(az) * cosEl;
    const cx = 60 + x3 * r;
    const cy = 52 - y3 * r * 0.72 + z3 * r * 0.28;
    const depth = 0.8 + z3 * 0.3;
    return { x: cx, y: cy, z: z3, depth };
  }

  function buildOrbitSvg(state) {
    const cam = projectPoint(state.azimuth, state.elevation, state.distance);
    const shadow = projectPoint(state.azimuth, 0, state.distance);
    const ringPts = [];
    for (let deg = -180; deg <= 180; deg += 12) {
      const pt = projectPoint(deg, 0, state.distance);
      ringPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    const arcPts = [];
    for (let el = -60; el <= 60; el += 10) {
      const pt = projectPoint(state.azimuth, el, state.distance);
      arcPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    const headX = 60;
    const headY = 44;
    const camGroup = `<g transform="translate(${cam.x.toFixed(1)} ${cam.y.toFixed(1)}) rotate(${state.roll.toFixed(1)}) scale(${Math.max(0.75, cam.depth).toFixed(2)})">
      <rect x="-7" y="-5" width="14" height="10" rx="2.5" fill="var(--accent, #5ea1ff)" stroke="var(--bg, #151820)" stroke-width="1.5"/>
      <circle cx="0" cy="0" r="2.6" fill="var(--bg, #151820)"/>
    </g>`;
    const subject = `<g>
      <ellipse cx="60" cy="60" rx="9" ry="3" fill="currentColor" fill-opacity="0.22"/>
      <rect x="54.5" y="47" width="11" height="13" rx="3.5" fill="currentColor" fill-opacity="0.82"/>
      <circle cx="60" cy="41.5" r="5.2" fill="currentColor" fill-opacity="0.92"/>
      <circle cx="60" cy="43.5" r="1.3" fill="var(--accent, #5ea1ff)"/>
    </g>`;
    const floor = `<ellipse cx="60" cy="54" rx="42" ry="13" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.14"/>`;
    const ring = `<polyline points="${ringPts.join(' ')}" fill="none" stroke="currentColor" stroke-opacity="0.24" stroke-dasharray="3 3"/>`;
    const arc = `<polyline points="${arcPts.join(' ')}" fill="none" stroke="var(--accent, #5ea1ff)" stroke-opacity="0.45" stroke-width="1.3"/>`;
    const stem = `<line x1="${shadow.x.toFixed(1)}" y1="${shadow.y.toFixed(1)}" x2="${cam.x.toFixed(1)}" y2="${cam.y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.28" stroke-dasharray="2 2"/>`;
    const sight = `<line x1="${headX}" y1="${headY}" x2="${cam.x.toFixed(1)}" y2="${cam.y.toFixed(1)}" stroke="var(--accent, #5ea1ff)" stroke-opacity="0.65" stroke-width="1.4"/>`;
    const shadowDot = `<ellipse cx="${shadow.x.toFixed(1)}" cy="${shadow.y.toFixed(1)}" rx="3.4" ry="1.4" fill="currentColor" fill-opacity="0.3"/>`;
    const ordered = cam.z < 0 ? `${camGroup}${subject}` : `${subject}${camGroup}`;
    return `${floor}${ring}${arc}${shadowDot}${stem}${sight}${ordered}`;
  }

  function openModal(options = {}) {
    if (typeof document === 'undefined') return null;
    const field = options.field || null;
    const showToast = typeof options.showToast === 'function' ? options.showToast : () => {};

    let modal = document.getElementById('gsCameraViewModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'gsCameraViewModal';
      modal.className = 'gs-wc-modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '카메라 시점 태그 삽입');
      modal.hidden = true;
      modal.innerHTML = `
        <div class="gs-cam-modal">
          <div class="gs-wc-head">
            <div>
              <div class="gs-cam-title-row">
                <strong>카메라 시점 (Tag 기반 구도 지정)</strong>
                <span class="gs-cam-compat-badge">SnapRef v3 호환 · 프롬프트 태그 방식</span>
              </div>
              <small>Anima·Real·MOSS·Qwen·Ming 전 모델에서 카메라 LoRA 없이 Danbooru 시점 태그를 생성해 SnapRef 참조 기능과 충돌 없이 함께 사용할 수 있습니다.</small>
            </div>
            <button type="button" class="gs-wc-close" aria-label="닫기">×</button>
          </div>
          <div class="gs-cam-body">
            <div class="gs-cam-left">
              <div class="gs-cam-presets" id="gsCamPresets"></div>
              <div class="gs-cam-stage" id="gsCamStage" title="드래그하여 좌우 각도와 높낮이를 조절하세요.">
                <svg viewBox="0 0 120 96" id="gsCamSvg" aria-hidden="true"></svg>
                <span class="gs-cam-tick top">뒤</span>
                <span class="gs-cam-tick bottom">정면</span>
                <span class="gs-cam-tick left">좌</span>
                <span class="gs-cam-tick right">우</span>
              </div>
              <div class="gs-cam-readout" id="gsCamSummary">정면 · 눈높이 · 상반신</div>
            </div>
            <div class="gs-cam-right">
              <label class="gs-cam-slider">
                <span>좌우 각도 <strong id="gsCamAzVal">0°</strong></span>
                <input type="range" id="gsCamAzimuth" min="-180" max="180" step="5" value="0">
              </label>
              <label class="gs-cam-slider">
                <span>상하 고도 <strong id="gsCamElVal">0°</strong></span>
                <input type="range" id="gsCamElevation" min="-60" max="60" step="2" value="0">
              </label>
              <label class="gs-cam-slider">
                <span>카메라 거리 <strong id="gsCamDistVal">0.35</strong></span>
                <input type="range" id="gsCamDistance" min="0" max="1" step="0.05" value="0.35">
              </label>
              <label class="gs-cam-slider">
                <span>화면 기울기 (더치 앵글) <strong id="gsCamRollVal">0°</strong></span>
                <input type="range" id="gsCamRoll" min="-35" max="35" step="1" value="0">
              </label>
              <div class="gs-cam-tags-box">
                <span>생성될 프롬프트 태그</span>
                <code id="gsCamTagsPreview">straight-on, eye-level, upper body, portrait</code>
              </div>
            </div>
          </div>
          <div class="gs-cam-foot">
            <button type="button" id="gsCamResetBtn">초기화</button>
            <button type="button" id="gsCamStripBtn">카메라 태그 제거</button>
            <span class="gs-cam-spacer"></span>
            <button type="button" id="gsCamCancelBtn">닫기</button>
            <button type="button" id="gsCamApplyBtn" class="is-primary">프롬프트에 적용</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    modal._targetField = field;
    modal._showToast = showToast;

    if (modal.dataset.bound !== '1') {
      modal.dataset.bound = '1';
      const state = { azimuth: 0, elevation: 0, distance: 0.35, roll: 0 };
      const azEl = modal.querySelector('#gsCamAzimuth');
      const elEl = modal.querySelector('#gsCamElevation');
      const distEl = modal.querySelector('#gsCamDistance');
      const rollEl = modal.querySelector('#gsCamRoll');
      const svgEl = modal.querySelector('#gsCamSvg');
      const summaryEl = modal.querySelector('#gsCamSummary');
      const tagsEl = modal.querySelector('#gsCamTagsPreview');
      const presetsWrap = modal.querySelector('#gsCamPresets');
      const stageEl = modal.querySelector('#gsCamStage');

      function syncUi() {
        azEl.value = String(state.azimuth);
        elEl.value = String(state.elevation);
        distEl.value = String(state.distance);
        rollEl.value = String(state.roll);
        modal.querySelector('#gsCamAzVal').textContent = `${Math.round(state.azimuth)}°`;
        modal.querySelector('#gsCamElVal').textContent = `${Math.round(state.elevation)}°`;
        modal.querySelector('#gsCamDistVal').textContent = state.distance.toFixed(2);
        modal.querySelector('#gsCamRollVal').textContent = `${Math.round(state.roll)}°`;
        const mapped = angleToTags(state);
        summaryEl.textContent = mapped.summaryKo;
        tagsEl.textContent = mapped.tagString;
        svgEl.innerHTML = buildOrbitSvg(state);
      }

      PRESETS.forEach(p => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gs-cam-preset-btn';
        b.textContent = p.label;
        b.addEventListener('click', () => {
          state.azimuth = p.azimuth;
          state.elevation = p.elevation;
          state.distance = p.distance;
          state.roll = p.roll;
          syncUi();
        });
        presetsWrap.appendChild(b);
      });

      for (const [el, key] of [[azEl, 'azimuth'], [elEl, 'elevation'], [distEl, 'distance'], [rollEl, 'roll']]) {
        el.addEventListener('input', () => {
          state[key] = Number(el.value);
          syncUi();
        });
      }

      let dragStart = null;
      stageEl.addEventListener('pointerdown', e => {
        dragStart = { x: e.clientX, y: e.clientY, az: state.azimuth, el: state.elevation };
        try { stageEl.setPointerCapture(e.pointerId); } catch {}
      });
      stageEl.addEventListener('pointermove', e => {
        if (!dragStart) return;
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        state.azimuth = clamp(dragStart.az + dx * 1.1, -180, 180, 0);
        state.elevation = clamp(dragStart.el - dy * 0.7, -60, 60, 0);
        syncUi();
      });
      const stopDrag = () => { dragStart = null; };
      stageEl.addEventListener('pointerup', stopDrag);
      stageEl.addEventListener('pointercancel', stopDrag);

      const close = () => { modal.hidden = true; };
      modal.querySelector('.gs-wc-close').addEventListener('click', close);
      modal.querySelector('#gsCamCancelBtn').addEventListener('click', close);
      modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });

      modal.querySelector('#gsCamResetBtn').addEventListener('click', () => {
        Object.assign(state, { azimuth: 0, elevation: 0, distance: 0.35, roll: 0 });
        syncUi();
      });

      modal.querySelector('#gsCamStripBtn').addEventListener('click', () => {
        const f = modal._targetField;
        if (!f) return close();
        const res = stripCameraTagsFromPrompt(f.value);
        f.value = res.text;
        f.dispatchEvent(new Event('input', { bubbles: true }));
        f.dispatchEvent(new Event('change', { bubbles: true }));
        modal._showToast(res.removedCount ? `카메라 시점 태그 ${res.removedCount}개를 제거했습니다.` : '제거할 카메라 시점 태그가 없습니다.');
        close();
      });

      modal.querySelector('#gsCamApplyBtn').addEventListener('click', () => {
        const f = modal._targetField;
        const mapped = angleToTags(state);
        if (f) {
          const applied = applyCameraTagsToPrompt(f.value, mapped.tagString);
          f.value = applied.text;
          f.dispatchEvent(new Event('input', { bubbles: true }));
          f.dispatchEvent(new Event('change', { bubbles: true }));
          f.focus();
          modal._showToast(`카메라 시점 적용: ${mapped.summaryKo}`);
        }
        close();
      });

      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !modal.hidden) close();
      });

      modal._syncUi = syncUi;
    }

    modal._syncUi();
    modal.hidden = false;
    return modal;
  }

  return {
    ALL_CAMERA_TAGS,
    PRESETS,
    angleToTags,
    stripCameraTagsFromPrompt,
    applyCameraTagsToPrompt,
    openModal
  };
});
