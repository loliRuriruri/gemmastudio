'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GemmaCameraStageUI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const DEFAULT_POSE = Object.freeze({
    azimuth: 0,
    elevation: 0,
    distance: 0.5,
    roll: 0
  });

  const DEFAULT_VIEWER = Object.freeze({
    yaw: -36,
    pitch: 24
  });

  const PRESETS = Object.freeze([
    { id: 'face-closeup', label: '얼굴 클로즈업', azimuth: 0, elevation: 0, distance: 0.15, roll: 0, extra: 'face focus' },
    { id: 'upper-body', label: '상반신 정면', azimuth: 0, elevation: 0, distance: 0.35, roll: 0, extra: 'upper body' },
    { id: 'full-front', label: '전신 정면', azimuth: 0, elevation: 0, distance: 0.72, roll: 0, extra: '' },
    { id: 'full-high', label: '전신 하이앵글', azimuth: 0, elevation: 38, distance: 0.72, roll: 0, extra: '' },
    { id: 'full-low', label: '전신 로우앵글', azimuth: 0, elevation: -32, distance: 0.72, roll: 0, extra: '' },
    { id: 'wide-bg', label: '와이드 배경', azimuth: 0, elevation: 0, distance: 0.95, roll: 0, extra: 'environment focus' }
  ]);

  const MOSS_DISTANCE_TAGS = ['extreme close-up', 'close-up', 'medium shot', 'full body', 'wide shot'];

  function clamp(value, min, max, fallback) {
    const num = Number(value);
    const used = Number.isFinite(num) ? num : fallback;
    return Math.max(min, Math.min(max, used));
  }

  function wrapDegrees(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    const wrapped = ((num + 180) % 360 + 360) % 360 - 180;
    return wrapped === -180 ? 180 : wrapped;
  }

  function roundTo(value, decimals) {
    const scale = 10 ** decimals;
    const rounded = Math.round(value * scale) / scale;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vNorm(a) {
    const len = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  }

  function makeBasis(pos, target, rollRad) {
    const fwd = vNorm(vSub(target, pos));
    let right = vCross(fwd, [0, 1, 0]);
    if (Math.hypot(right[0], right[1], right[2]) < 1e-4) {
      right = [1, 0, 0];
    } else {
      right = vNorm(right);
    }
    const baseUp = vCross(right, fwd);
    const cosR = Math.cos(rollRad || 0);
    const sinR = Math.sin(rollRad || 0);
    return {
      pos,
      target,
      fwd,
      right: vAdd(vScale(right, cosR), vScale(baseUp, sinR)),
      up: vSub(vScale(baseUp, cosR), vScale(right, sinR))
    };
  }

  const FOV_HALF_RAD = (24 * Math.PI) / 180;
  const FRAME_ASPECT = 0.75;

  function poseToWorldFrame(pose) {
    const azRad = (wrapDegrees(pose.azimuth) * Math.PI) / 180;
    const elRad = (clamp(pose.elevation, -88, 88, 0) * Math.PI) / 180;
    const dist = clamp(pose.distance, 0, 1, 0.5);
    const rollRad = (clamp(pose.roll, -45, 45, 0) * Math.PI) / 180;

    // Distance 0 -> tight face close-up, 0.5 -> medium body, 1 -> wide full shot.
    const orbitR = 0.92 + (4.4 - 0.92) * Math.pow(dist, 1.32);
    const targetY = 0.84 + 0.66 * Math.pow(1 - dist, 1.55);
    const target = [0, targetY, 0];
    const h = Math.cos(elRad);
    const pos = [
      target[0] + orbitR * Math.sin(azRad) * h,
      target[1] + orbitR * Math.sin(elRad),
      target[2] + orbitR * Math.cos(azRad) * h
    ];

    const basis = makeBasis(pos, target, rollRad);
    const halfH = orbitR * Math.tan(FOV_HALF_RAD);
    const halfW = halfH * FRAME_ASPECT;
    return {
      ...basis,
      orbitR,
      halfH,
      halfW,
      rollRad
    };
  }

  function viewerToBasis(viewer) {
    const yawRad = (viewer.yaw * Math.PI) / 180;
    const pitchRad = (clamp(viewer.pitch, 6, 84, 24) * Math.PI) / 180;
    const center = [0, 0.82, 0];
    const radius = 4.65;
    const h = Math.cos(pitchRad);
    const pos = [
      center[0] + radius * Math.sin(yawRad) * h,
      center[1] + radius * Math.sin(pitchRad),
      center[2] + radius * Math.cos(yawRad) * h
    ];
    return makeBasis(pos, center, 0);
  }

  function projectPoint(basis, worldPt, width, height) {
    const rel = vSub(worldPt, basis.pos);
    const depth = vDot(rel, basis.fwd);
    if (depth < 0.08) return null;
    const scale = (height * 0.5) / Math.tan(FOV_HALF_RAD) / depth;
    const sx = width * 0.5 + vDot(rel, basis.right) * scale;
    const sy = height * 0.5 - vDot(rel, basis.up) * scale;
    return { x: sx, y: sy, z: depth, scale };
  }

  function raycastFloorAzimuth(basis, mx, my, width, height) {
    const px = ((mx - width * 0.5) / (height * 0.5)) * Math.tan(FOV_HALF_RAD);
    const py = -((my - height * 0.5) / (height * 0.5)) * Math.tan(FOV_HALF_RAD);
    const ray = vAdd(vAdd(basis.fwd, vScale(basis.right, px)), vScale(basis.up, py));
    if (ray[1] >= -1e-4) return null;
    const t = -basis.pos[1] / ray[1];
    if (t <= 0) return null;
    const hitX = basis.pos[0] + t * ray[0];
    const hitZ = basis.pos[2] + t * ray[2];
    const r = Math.hypot(hitX, hitZ);
    if (r < 0.14 || r > 2.75) return null;
    return roundTo((Math.atan2(hitX, hitZ) * 180) / Math.PI, 0);
  }

  function computeHorizontalDragSign(pose, viewer) {
    const vBasis = viewerToBasis(viewer);
    const pLeft = poseToWorldFrame({ ...pose, azimuth: pose.azimuth - 2 }).pos;
    const pRight = poseToWorldFrame({ ...pose, azimuth: pose.azimuth + 2 }).pos;
    const sLeft = projectPoint(vBasis, pLeft, 200, 160);
    const sRight = projectPoint(vBasis, pRight, 200, 160);
    if (!sLeft || !sRight) return 1;
    return sRight.x >= sLeft.x ? 1 : -1;
  }

  // Articulated 3D mannequin parts (feet at y=0, facing +Z front).
  function seg(a, b, r, role) {
    return { a, b, r, role: role || 'body' };
  }

  const FIGURE_PARTS = [
    seg([0, 1.62, 0], [0, 1.62, 0], 0.115, 'head'),
    seg([0, 1.63, 0.088], [0, 1.63, 0.092], 0.036, 'face'),
    seg([0, 1.44, 0], [0, 1.52, 0], 0.044, 'body'),
    seg([0, 1.35, 0], [0, 0.99, 0], 0.118, 'torso'),
    seg([-0.18, 1.38, 0], [0.18, 1.38, 0], 0.058, 'body'),
    seg([-0.095, 0.93, 0], [0.095, 0.93, 0], 0.078, 'body'),
    ...[-1, 1].flatMap((side) => [
      seg([0.2 * side, 1.37, 0], [0.24 * side, 1.09, 0.015], 0.042, 'limb'),
      seg([0.24 * side, 1.09, 0.015], [0.26 * side, 0.84, 0.06], 0.036, 'limb'),
      seg([0.1 * side, 0.92, 0], [0.105 * side, 0.5, 0.025], 0.056, 'limb'),
      seg([0.105 * side, 0.5, 0.025], [0.105 * side, 0.08, 0], 0.046, 'limb'),
      seg([0.105 * side, 0.05, 0], [0.105 * side, 0.04, 0.135], 0.038, 'foot')
    ])
  ];

  function readThemePalette(canvas) {
    const cs = getComputedStyle(canvas);
    const val = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    const isLight = document.documentElement.dataset.theme === 'light'
      || document.body.classList.contains('theme-light')
      || cs.colorScheme === 'light';
    return {
      isLight,
      bg: val('--surface-2', isLight ? '#f4f6fa' : '#181c24'),
      panel: val('--surface', isLight ? '#ffffff' : '#1e2430'),
      border: val('--border', isLight ? 'rgba(18, 28, 45, 0.16)' : 'rgba(255, 255, 255, 0.14)'),
      text: val('--text', isLight ? '#182030' : '#eef2f8'),
      textSoft: val('--text-soft', isLight ? '#4e5b70' : '#aeb9ca'),
      textDim: val('--text-dim', isLight ? '#758299' : '#7b879b'),
      accent: val('--focus', val('--accent', '#5ea1ff')),
      inputBg: val('--input-bg', isLight ? '#ffffff' : '#131720')
    };
  }

  function strokePolyline(ctx, projFn, pts) {
    const projected = pts.map(projFn);
    if (projected.some((p) => !p)) return false;
    ctx.beginPath();
    projected.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    return true;
  }

  function drawFloor(ctx, projFn, palette, showFrontMarker) {
    const ringPts = [];
    for (let i = 0; i < 64; i += 1) {
      const a = (i / 64) * Math.PI * 2;
      ringPts.push([1.6 * Math.sin(a), 0, 1.6 * Math.cos(a)]);
    }
    ctx.save();
    ctx.globalAlpha = palette.isLight ? 0.55 : 0.38;
    if (strokePolyline(ctx, projFn, ringPts)) {
      ctx.closePath();
      ctx.fillStyle = palette.panel;
      ctx.fill();
    }
    ctx.globalAlpha = palette.isLight ? 0.55 : 0.42;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    for (let g = -1.2; g <= 1.21; g += 0.4) {
      const span = Math.sqrt(Math.max(0, 1.6 * 1.6 - g * g));
      if (strokePolyline(ctx, projFn, [[g, 0, -span], [g, 0, span]])) ctx.stroke();
      if (strokePolyline(ctx, projFn, [[-span, 0, g], [span, 0, g]])) ctx.stroke();
    }
    ctx.globalAlpha = 0.85;
    if (strokePolyline(ctx, projFn, ringPts)) {
      ctx.closePath();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    if (showFrontMarker) {
      // Front pointer triangle (+Z)
      const tri = [[0, 0, 2.02], [-0.15, 0, 1.72], [0.15, 0, 1.72]];
      ctx.globalAlpha = 0.8;
      if (strokePolyline(ctx, projFn, tri)) {
        ctx.closePath();
        ctx.fillStyle = palette.accent;
        ctx.fill();
      }
      ctx.font = '600 10.5px "Pretendard Variable","Pretendard","Malgun Gothic",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const pFront = projFn([0, 0, 2.22]);
      if (pFront) {
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = palette.textSoft;
        ctx.fillText('정면', pFront.x, pFront.y);
      }
      const pBack = projFn([0, 0, -1.88]);
      if (pBack) {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = palette.textDim;
        ctx.fillText('뒤', pBack.x, pBack.y);
      }
    }
    ctx.restore();
  }

  function buildMannequinDrawables(projFn, palette) {
    const items = [];
    for (const part of FIGURE_PARTS) {
      const pA = projFn(part.a);
      const pB = projFn(part.b);
      if (!pA || !pB) continue;
      const depth = (pA.z + pB.z) * 0.5;
      const radiusPx = Math.max(1.6, part.r * ((pA.scale + pB.scale) * 0.5));
      items.push({
        depth,
        draw(ctx) {
          ctx.save();
          ctx.lineCap = 'round';
          if (part.role === 'face') {
            ctx.fillStyle = palette.accent;
            ctx.beginPath();
            ctx.arc(pA.x, pA.y, radiusPx, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const fillColor = palette.isLight ? '#d8e0ec' : '#535e72';
            const edgeColor = palette.isLight ? '#5c6a82' : '#9aa6ba';
            ctx.strokeStyle = edgeColor;
            ctx.lineWidth = radiusPx * 2 + 1.5;
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();

            ctx.strokeStyle = fillColor;
            ctx.lineWidth = Math.max(1, radiusPx * 2 - 0.6);
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      });
    }
    return items;
  }

  function buildCameraGlyphDrawable(projFn, camFrame, palette) {
    const cProj = projFn(camFrame.pos);
    if (!cProj) return [];
    const lensTip = vAdd(camFrame.pos, vScale(camFrame.fwd, 0.2));
    const lProj = projFn(lensTip);
    const bodySize = Math.max(7, Math.min(18, 0.14 * cProj.scale));
    return [{
      depth: cProj.z - 0.05,
      draw(ctx) {
        ctx.save();
        // Lens barrel direction line
        if (lProj) {
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = Math.max(3, bodySize * 0.52);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cProj.x, cProj.y);
          ctx.lineTo(lProj.x, lProj.y);
          ctx.stroke();
        }
        // Camera body
        const angle = lProj ? Math.atan2(lProj.y - cProj.y, lProj.x - cProj.x) : 0;
        ctx.translate(cProj.x, cProj.y);
        ctx.rotate(angle);
        const w = bodySize * 1.25;
        const h = bodySize * 0.85;
        ctx.fillStyle = palette.accent;
        ctx.strokeStyle = palette.panel;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-w * 0.55, -h * 0.5, w, h, 3);
        ctx.fill();
        ctx.stroke();
        // Lens circle
        ctx.fillStyle = palette.panel;
        ctx.beginPath();
        ctx.arc(w * 0.2, 0, Math.max(2, h * 0.24), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }];
  }

  function renderStageCanvas(canvas, pose, viewer) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.round(rect.width || canvas.clientWidth || 420));
    const cssH = Math.max(190, Math.round(rect.height || canvas.clientHeight || 240));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const palette = readThemePalette(canvas);
    const vBasis = viewerToBasis(viewer);
    const vProj = (pt) => projectPoint(vBasis, pt, cssW, cssH);
    const camFrame = poseToWorldFrame(pose);

    // 1. Floor
    drawFloor(ctx, vProj, palette, true);

    // 2. Ground projection stem from center -> floor point -> camera pos
    const floorPt = [camFrame.pos[0], 0, camFrame.pos[2]];
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.55;
    if (strokePolyline(ctx, vProj, [[0, 0, 0], floorPt])) ctx.stroke();
    ctx.setLineDash([3, 3]);
    if (strokePolyline(ctx, vProj, [floorPt, camFrame.pos])) ctx.stroke();
    ctx.setLineDash([]);
    const pFloorPt = vProj(floorPt);
    if (pFloorPt) {
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(pFloorPt.x, pFloorPt.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Camera frustum pyramid + target frame rectangle
    const corners3D = [
      [1, 1], [1, -1], [-1, -1], [-1, 1]
    ].map(([sx, sy]) => vAdd(
      vAdd(camFrame.target, vScale(camFrame.right, sx * camFrame.halfW)),
      vScale(camFrame.up, sy * camFrame.halfH)
    ));
    const camScreen = vProj(camFrame.pos);
    const cornerScreens = corners3D.map(vProj);
    if (camScreen && cornerScreens.every(Boolean)) {
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.42;
      for (const c of cornerScreens) {
        ctx.beginPath();
        ctx.moveTo(camScreen.x, camScreen.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
      ctx.beginPath();
      cornerScreens.forEach((c, idx) => (idx === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
      ctx.closePath();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = palette.accent;
      ctx.fill();
      ctx.globalAlpha = 0.72;
      ctx.stroke();
    }
    ctx.restore();

    // 4. Depth-sorted mannequin + camera glyph
    const drawables = [
      ...buildMannequinDrawables(vProj, palette),
      ...buildCameraGlyphDrawable(vProj, camFrame, palette)
    ].sort((a, b) => b.depth - a.depth);
    for (const item of drawables) item.draw(ctx);

    // 5. Bottom-right PIP mini viewport ("카메라 화면")
    const pipW = Math.round(Math.min(82, Math.max(64, cssW * 0.175)));
    const pipH = Math.round(pipW / FRAME_ASPECT);
    const pipX = cssW - pipW - 8;
    const pipY = cssH - pipH - 8;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pipX, pipY, pipW, pipH, 7);
    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.clip();
    ctx.translate(pipX, pipY);

    const pipProj = (pt) => projectPoint(camFrame, pt, pipW, pipH);
    drawFloor(ctx, pipProj, palette, false);
    const pipDrawables = buildMannequinDrawables(pipProj, palette).sort((a, b) => b.depth - a.depth);
    for (const item of pipDrawables) item.draw(ctx);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pipX, pipY, pipW, pipH, 7);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = '600 9.5px "Pretendard Variable","Pretendard","Malgun Gothic",sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.textSoft;
    ctx.fillText('카메라 화면', pipX + 6, pipY + 4);
    ctx.restore();
  }

  // Live preview of MOSS camera tags (matches camera_control.py camera_weights / camera_caption).
  function blendStops(value, positions, labels) {
    for (let i = 0; i < positions.length - 1; i += 1) {
      const left = positions[i];
      const right = positions[i + 1];
      if (value <= right) {
        const t = Math.max(0, (value - left) / (right - left));
        const mix = (1 - Math.cos(Math.PI * t)) / 2;
        return [[labels[i], 1 - mix], [labels[i + 1], mix]];
      }
    }
    return [[labels[labels.length - 1], 1]];
  }

  function buildMossCameraPreviewTags(pose, strength, extra) {
    const s = clamp(strength, 0, 5, 1.2);
    const cleanExtra = String(extra || '').trim();
    if (s <= 0) return cleanExtra;

    const az = clamp(pose.azimuth, -180, 180, 0);
    const el = clamp(pose.elevation, -90, 90, 0);
    const dist = clamp(pose.distance, 0, 1, 0.5);
    const roll = clamp(pose.roll, -45, 45, 0);

    const weights = new Map();
    const add = (tag, w) => {
      if (!tag) return;
      weights.set(tag, (weights.get(tag) || 0) + w * s);
    };

    const yawScale = Math.cos((el * Math.PI) / 180) ** 2;
    const sideTag = az < 0 ? 'viewed from the left side' : 'viewed from the right side';
    for (const [tag, val] of blendStops(Math.abs(az), [0, 90, 180], ['from front', sideTag, 'from behind'])) {
      add(tag, val * 0.85 * yawScale);
    }
    if (el !== 0) {
      for (const [tag, val] of blendStops(
        Math.abs(el),
        [0, 60, 90],
        ['eye level', el > 0 ? 'from above' : 'from below', el > 0 ? 'overhead view' : "worm's-eye view"]
      )) {
        if (tag !== 'eye level') add(tag, val * 0.8);
      }
    }
    for (const [tag, val] of blendStops(dist, [0, 0.25, 0.5, 0.75, 1], MOSS_DISTANCE_TAGS)) {
      add(tag, val);
    }
    if (roll !== 0) {
      add('dutch angle', (0.6 * Math.abs(roll)) / 45);
    }

    const parts = [];
    for (const [tag, val] of weights.entries()) {
      if (val < 0.005) continue;
      const num = Number(val.toFixed(2)).toString();
      parts.push(`(${tag}:${num})`);
    }
    if (cleanExtra) parts.push(cleanExtra);
    return parts.join(', ');
  }

  function findMatchingPresetId(pose, extra) {
    const cleanExtra = String(extra || '').trim().toLowerCase();
    for (const preset of PRESETS) {
      const samePose = Math.abs(pose.azimuth - preset.azimuth) < 1
        && Math.abs(pose.elevation - preset.elevation) < 1
        && Math.abs(pose.distance - preset.distance) < 0.02
        && Math.abs(pose.roll - preset.roll) < 1;
      const sameExtra = !preset.extra || cleanExtra === preset.extra.toLowerCase();
      if (samePose && sameExtra) return preset.id;
    }
    return '';
  }

  function createStageController(config) {
    const stageEl = document.getElementById(config.orbitId);
    const canvasEl = document.getElementById(config.canvasId);
    const presetsEl = document.getElementById(config.presetsId);
    const chipsEl = document.getElementById(config.chipsId);
    const resetBtn = document.getElementById(config.resetBtnId);
    const azInput = document.getElementById(`${config.prefix}Azimuth`);
    const elInput = document.getElementById(`${config.prefix}Elevation`);
    const distInput = document.getElementById(`${config.prefix}Distance`);
    const rollInput = document.getElementById(`${config.prefix}Roll`);
    const elevSlider = document.getElementById(`${config.prefix}ElevationSlider`);
    const distSlider = document.getElementById(`${config.prefix}DistanceSlider`);
    const rollSlider = document.getElementById(`${config.prefix}RollSlider`);
    const elevSliderVal = document.getElementById(`${config.prefix}ElevationSliderVal`);
    const distSliderVal = document.getElementById(`${config.prefix}DistanceSliderVal`);
    const rollSliderVal = document.getElementById(`${config.prefix}RollSliderVal`);
    const extraInput = document.getElementById(`${config.prefix}Extra`);

    if (!stageEl || !canvasEl || !azInput || !elInput || !distInput || !rollInput) {
      return null;
    }

    let viewer = { ...DEFAULT_VIEWER };
    let rafId = 0;

    function readPose() {
      return {
        azimuth: clamp(azInput.value, -180, 180, DEFAULT_POSE.azimuth),
        elevation: clamp(elInput.value, -90, 90, DEFAULT_POSE.elevation),
        distance: clamp(distInput.value, 0, 1, DEFAULT_POSE.distance),
        roll: clamp(rollInput.value, -45, 45, DEFAULT_POSE.roll)
      };
    }

    function writePose(nextPose, options = {}) {
      const az = Math.round(wrapDegrees(nextPose.azimuth));
      const el = Math.round(clamp(nextPose.elevation, -90, 90, 0));
      const dist = roundTo(clamp(nextPose.distance, 0, 1, 0.5), 2);
      const roll = Math.round(clamp(nextPose.roll, -45, 45, 0));

      azInput.value = String(az);
      elInput.value = String(el);
      distInput.value = dist.toFixed(2);
      rollInput.value = String(roll);

      if (extraInput && options.extra !== undefined) {
        extraInput.value = String(options.extra);
      }
      if (options.autoEnable && typeof config.onAutoEnable === 'function') {
        config.onAutoEnable();
      }
      sync();
      if (typeof config.onChange === 'function') {
        config.onChange({ commit: Boolean(options.commit) });
      }
    }

    function updateChipsAndSliders(pose) {
      if (elevSlider) elevSlider.value = String(Math.round(pose.elevation));
      if (distSlider) distSlider.value = pose.distance.toFixed(2);
      if (rollSlider) rollSlider.value = String(Math.round(pose.roll));
      if (elevSliderVal) elevSliderVal.textContent = `${Math.round(pose.elevation)}°`;
      if (distSliderVal) distSliderVal.textContent = pose.distance.toFixed(2);
      if (rollSliderVal) rollSliderVal.textContent = `${Math.round(pose.roll)}°`;

      if (chipsEl) {
        const azEl = chipsEl.querySelector('[data-chip="az"]');
        const elEl = chipsEl.querySelector('[data-chip="el"]');
        const distEl = chipsEl.querySelector('[data-chip="dist"]');
        const rollEl = chipsEl.querySelector('[data-chip="roll"]');
        if (azEl) azEl.textContent = `${Math.round(pose.azimuth)}°`;
        if (elEl) elEl.textContent = `${Math.round(pose.elevation)}°`;
        if (distEl) distEl.textContent = pose.distance.toFixed(2);
        if (rollEl) rollEl.textContent = `${Math.round(pose.roll)}°`;
      }

      if (presetsEl) {
        const activeId = findMatchingPresetId(pose, extraInput?.value || '');
        for (const btn of presetsEl.querySelectorAll('button[data-preset-id]')) {
          btn.classList.toggle('is-active', btn.dataset.presetId === activeId);
        }
      }
    }

    function scheduleRender() {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        renderStageCanvas(canvasEl, readPose(), viewer);
      });
    }

    function sync() {
      const pose = readPose();
      updateChipsAndSliders(pose);
      scheduleRender();
    }

    // Build preset buttons inside presetsEl if present
    if (presetsEl) {
      presetsEl.innerHTML = '';
      for (const preset of PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.presetId = preset.id;
        btn.dataset.cameraAzimuth = String(preset.azimuth);
        btn.dataset.cameraElevation = String(preset.elevation);
        btn.textContent = preset.label;
        btn.addEventListener('click', () => {
          writePose(preset, { extra: preset.extra, autoEnable: true, commit: true });
        });
        presetsEl.appendChild(btn);
      }
    }

    // Sliders -> numeric inputs
    if (elevSlider) {
      elevSlider.addEventListener('input', () => {
        writePose({ ...readPose(), elevation: Number(elevSlider.value) }, { autoEnable: true });
      });
      elevSlider.addEventListener('change', () => {
        if (typeof config.onChange === 'function') config.onChange({ commit: true });
      });
    }
    if (distSlider) {
      distSlider.addEventListener('input', () => {
        writePose({ ...readPose(), distance: Number(distSlider.value) }, { autoEnable: true });
      });
      distSlider.addEventListener('change', () => {
        if (typeof config.onChange === 'function') config.onChange({ commit: true });
      });
    }
    if (rollSlider) {
      rollSlider.addEventListener('input', () => {
        writePose({ ...readPose(), roll: Number(rollSlider.value) }, { autoEnable: true });
      });
      rollSlider.addEventListener('change', () => {
        if (typeof config.onChange === 'function') config.onChange({ commit: true });
      });
    }

    // Extra tag input
    if (extraInput) {
      extraInput.addEventListener('input', () => {
        sync();
        if (typeof config.onChange === 'function') config.onChange({ commit: false });
      });
      extraInput.addEventListener('change', () => {
        if (typeof config.onChange === 'function') config.onChange({ commit: true });
      });
    }

    // Reset button
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        viewer = { ...DEFAULT_VIEWER };
        writePose(DEFAULT_POSE, { extra: '', commit: true });
      });
    }

    // Pointer drag / click / wheel / double-click on stage
    let dragMode = null; // 'camera' | 'viewer'
    let dragStart = null;
    let movedDistance = 0;

    stageEl.addEventListener('contextmenu', (event) => {
      event.preventDefault();
    });

    stageEl.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.button !== 2) return;
      event.preventDefault();
      try { stageEl.setPointerCapture(event.pointerId); } catch {}
      stageEl.focus();
      const pose = readPose();
      dragMode = event.button === 2 ? 'viewer' : 'camera';
      movedDistance = 0;
      dragStart = {
        x: event.clientX,
        y: event.clientY,
        pose,
        viewer: { ...viewer },
        hSign: dragMode === 'camera' ? computeHorizontalDragSign(pose, viewer) : 1
      };
      stageEl.classList.add('is-dragging');
    });

    stageEl.addEventListener('pointermove', (event) => {
      if (!dragStart) return;
      const dx = event.clientX - dragStart.x;
      const dy = event.clientY - dragStart.y;
      movedDistance = Math.max(movedDistance, Math.hypot(dx, dy));

      if (dragMode === 'viewer') {
        viewer = {
          yaw: wrapDegrees(dragStart.viewer.yaw - dx * 0.55),
          pitch: clamp(dragStart.viewer.pitch + dy * 0.42, 6, 84, 24)
        };
        scheduleRender();
        return;
      }

      const rect = canvasEl.getBoundingClientRect();
      const scaleX = rect.width > 0 ? 220 / rect.width : 0.6;
      const scaleY = rect.height > 0 ? 150 / rect.height : 0.55;
      const nextAz = wrapDegrees(dragStart.pose.azimuth + dx * scaleX * dragStart.hSign);
      const nextEl = clamp(dragStart.pose.elevation + dy * scaleY, -90, 90, 0);
      writePose({ ...readPose(), azimuth: nextAz, elevation: nextEl }, { autoEnable: true });
    });

    const endDrag = (event) => {
      if (!dragStart) return;
      stageEl.classList.remove('is-dragging');
      const wasCameraClick = dragMode === 'camera' && movedDistance < 4;
      const clientX = event.clientX;
      const clientY = event.clientY;
      dragStart = null;
      dragMode = null;

      if (wasCameraClick) {
        const rect = canvasEl.getBoundingClientRect();
        const mx = clientX - rect.left;
        const my = clientY - rect.top;
        const hitAz = raycastFloorAzimuth(viewerToBasis(viewer), mx, my, rect.width, rect.height);
        if (hitAz !== null) {
          writePose({ ...readPose(), azimuth: hitAz }, { autoEnable: true, commit: true });
          return;
        }
      }
      if (typeof config.onChange === 'function') {
        config.onChange({ commit: true });
      }
    };

    stageEl.addEventListener('pointerup', endDrag);
    stageEl.addEventListener('pointercancel', endDrag);

    stageEl.addEventListener('wheel', (event) => {
      event.preventDefault();
      const delta = Math.sign(event.deltaY) * (event.shiftKey ? 0.08 : 0.04);
      if (!delta) return;
      const cur = readPose();
      writePose({ ...cur, distance: clamp(cur.distance + delta, 0, 1, 0.5) }, { autoEnable: true, commit: true });
    }, { passive: false });

    stageEl.addEventListener('dblclick', (event) => {
      const rect = canvasEl.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const vBasis = viewerToBasis(viewer);
      const camPt = projectPoint(vBasis, poseToWorldFrame(readPose()).pos, rect.width, rect.height);
      const nearCamera = camPt && Math.hypot(camPt.x - mx, camPt.y - my) < 22;
      if (nearCamera) {
        writePose(DEFAULT_POSE, { commit: true });
      } else {
        viewer = { ...DEFAULT_VIEWER };
        scheduleRender();
      }
    });

    stageEl.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 15 : 5;
      const cur = readPose();
      if (event.key === 'ArrowLeft') writePose({ ...cur, azimuth: wrapDegrees(cur.azimuth - step) }, { autoEnable: true, commit: true });
      else if (event.key === 'ArrowRight') writePose({ ...cur, azimuth: wrapDegrees(cur.azimuth + step) }, { autoEnable: true, commit: true });
      else if (event.key === 'ArrowUp') writePose({ ...cur, elevation: clamp(cur.elevation + step, -90, 90, 0) }, { autoEnable: true, commit: true });
      else if (event.key === 'ArrowDown') writePose({ ...cur, elevation: clamp(cur.elevation - step, -90, 90, 0) }, { autoEnable: true, commit: true });
      else return;
      event.preventDefault();
    });

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => scheduleRender());
      ro.observe(stageEl);
    }

    if (typeof MutationObserver === 'function') {
      const mo = new MutationObserver(() => scheduleRender());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    }

    sync();

    return {
      sync,
      readPose,
      reset: () => {
        viewer = { ...DEFAULT_VIEWER };
        writePose(DEFAULT_POSE, { extra: '', commit: true });
      }
    };
  }

  return {
    PRESETS,
    DEFAULT_POSE,
    createStageController,
    buildMossCameraPreviewTags
  };
});
