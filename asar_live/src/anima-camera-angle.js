'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AnimaCameraAngle = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  const DISTANCE_TAGS = ['extreme close-up', 'close-up', 'medium shot', 'full body', 'wide shot'];
  const FORBIDDEN_CAMERA_OBJECT_RE = /\b(cameras?|dslrs?|slrs?|camcorders?|polaroids?|tripods?|camera\s+lens(?:es)?|lens(?:es)?|photographer)\b/i;
  const USER_CAMERA_PROP_RE = /\b(cameras?|dslrs?|slrs?|camcorders?|polaroids?|tripods?|camera\s+lens(?:es)?|holding\s+(?:a\s+)?camera|taking\s+(?:a\s+)?(?:photo|picture)|photographer)\b/i;
  const NEGATIVE_GUARD_TAGS = ['camera', 'dslr', 'camera lens', 'tripod'];

  // 42 spherical viewpoint stops (derived from atelier_camera_views.json, stripped of literal "camera ..." object phrases).
  const RAW_SPHERE_VIEWS = [
    [null, 90.0, "(directly overhead:1.5), (bird's eye view:1.5), (from above:1.5)"],
    [90.0, 58.282523, "(from side:1.5), (profile:1.4), facing right, (from above:1.5), (high angle:1.4)"],
    [270.0, 58.282523, "(from side:1.5), (profile:1.4), facing left, (from above:1.5), (high angle:1.4)"],
    [31.717474, 53.999995, "(three-quarter view:1.4), (from front:1.2), facing right, (from above:1.5), (high angle:1.4)"],
    [148.282526, 53.999995, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from above:1.5), (high angle:1.4)"],
    [211.717474, 53.999995, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from above:1.5), (high angle:1.4)"],
    [328.282526, 53.999995, "(three-quarter view:1.4), (from front:1.2), facing left, (from above:1.5), (high angle:1.4)"],
    [0.0, 31.717473, "(from front:1.5), (front view:1.4), (from above:1.3)"],
    [180.0, 31.717473, "(from behind:1.5), (back view:1.4), facing away, (from above:1.3)"],
    [69.094843, 29.999998, "(three-quarter view:1.4), (from front:1.2), facing right, (from above:1.3)"],
    [110.905157, 29.999998, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from above:1.3)"],
    [249.094843, 29.999998, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from above:1.3)"],
    [290.905157, 29.999998, "(three-quarter view:1.4), (from front:1.2), facing left, (from above:1.3)"],
    [31.717475, 17.999999, "(three-quarter view:1.4), (from front:1.2), facing right, (from above:1.3)"],
    [148.282525, 17.999999, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from above:1.3)"],
    [211.717475, 17.999999, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from above:1.3)"],
    [328.282525, 17.999999, "(three-quarter view:1.4), (from front:1.2), facing left, (from above:1.3)"],
    [0.0, 0.0, "(from front:1.5), (front view:1.4)"],
    [58.282526, 0.0, "(three-quarter view:1.4), (from front:1.2), facing right"],
    [90.0, 0.0, "(from side:1.5), (profile:1.4), facing right"],
    [121.717474, 0.0, "(from behind:1.5), (three-quarter rear view:1.4), facing right"],
    [180.0, 0.0, "(from behind:1.5), (back view:1.4), facing away"],
    [238.282526, 0.0, "(from behind:1.5), (three-quarter rear view:1.4), facing left"],
    [270.0, 0.0, "(from side:1.5), (profile:1.4), facing left"],
    [301.717474, 0.0, "(three-quarter view:1.4), (from front:1.2), facing left"],
    [31.717475, -17.999999, "(three-quarter view:1.4), (from front:1.2), facing right, (from below:1.3)"],
    [148.282525, -17.999999, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from below:1.3)"],
    [211.717475, -17.999999, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from below:1.3)"],
    [328.282525, -17.999999, "(three-quarter view:1.4), (from front:1.2), facing left, (from below:1.3)"],
    [69.094843, -29.999998, "(three-quarter view:1.4), (from front:1.2), facing right, (from below:1.3)"],
    [110.905157, -29.999998, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from below:1.3)"],
    [249.094843, -29.999998, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from below:1.3)"],
    [290.905157, -29.999998, "(three-quarter view:1.4), (from front:1.2), facing left, (from below:1.3)"],
    [0.0, -31.717473, "(from front:1.5), (front view:1.4), (from below:1.3)"],
    [180.0, -31.717473, "(from behind:1.5), (back view:1.4), facing away, (from below:1.3)"],
    [31.717474, -53.999995, "(three-quarter view:1.4), (from front:1.2), facing right, (from below:1.5), (low angle:1.4)"],
    [148.282526, -53.999995, "(from behind:1.5), (three-quarter rear view:1.4), facing right, (from below:1.5), (low angle:1.4)"],
    [211.717474, -53.999995, "(from behind:1.5), (three-quarter rear view:1.4), facing left, (from below:1.5), (low angle:1.4)"],
    [328.282526, -53.999995, "(three-quarter view:1.4), (from front:1.2), facing left, (from below:1.5), (low angle:1.4)"],
    [90.0, -58.282523, "(from side:1.5), (profile:1.4), facing right, (from below:1.5), (low angle:1.4)"],
    [270.0, -58.282523, "(from side:1.5), (profile:1.4), facing left, (from below:1.5), (low angle:1.4)"],
    [null, -90.0, "(directly underneath:1.5), (worm's eye view:1.5), (from below:1.5)"]
  ];

  const FACE_TAGS = new Set([
    'blush', 'closed eyes', 'closed mouth', 'expressionless', 'fang', 'fangs',
    'frown', 'grin', 'hair between eyes', 'looking at viewer', 'one eye closed',
    'open mouth', 'parted lips', 'pout', 'smile', 'smirk', 'tongue out', 'wink'
  ]);
  const REAR_GLANCE_RE = /\b(looking[\s_]+back|looking[\s_]+over[\s_]+(?:the[\s_]+)?shoulder|head[\s_]+turn)\b/i;
  const EYE_COLOR_RE = /^(?:(?:light|dark) )?(?:amber|aqua|black|blue|brown|cyan|gold|golden|gray|grey|green|hazel|orange|pink|purple|red|silver|teal|violet|white|yellow|heterochromatic) eyes$/;
  const EYE_DETAIL_RE = /^(?:[a-z]+(?:[ -][a-z]+)* )?(?:pupils?|eyebrows?)$/;

  function finiteClamp(value, min, max, fallback) {
    const n = Number(value);
    const used = Number.isFinite(n) ? n : fallback;
    return Math.max(min, Math.min(max, used));
  }

  function directionVector(azimuth, elevation) {
    const azRad = ((azimuth == null ? 0 : Number(azimuth)) * Math.PI) / 180;
    const elRad = (Number(elevation) * Math.PI) / 180;
    const h = Math.cos(elRad);
    return [h * Math.sin(azRad), Math.sin(elRad), h * Math.cos(azRad)];
  }

  const SPHERE_VIEWS = RAW_SPHERE_VIEWS.map(([azimuth, elevation, support]) => ({
    azimuth,
    elevation,
    dir: directionVector(azimuth, elevation),
    support
  }));

  function nearestSphereView(azimuth, elevation) {
    const req = directionVector(azimuth, elevation);
    let best = SPHERE_VIEWS[0];
    let bestDot = -Infinity;
    for (const view of SPHERE_VIEWS) {
      const dot = req[0] * view.dir[0] + req[1] * view.dir[1] + req[2] * view.dir[2];
      if (dot > bestDot) {
        bestDot = dot;
        best = view;
      }
    }
    return best;
  }

  function formatWeightNumber(value) {
    return Number(value).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  function formatTagToken(tag, weight, syntax, weighting) {
    if (weighting === 'plain') return tag;
    const amount = formatWeightNumber(weight);
    return syntax === 'NovelAI' ? `${amount}::${tag}::` : `(${tag}:${amount})`;
  }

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

  function normalizeTagText(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    // Strip outer weighting syntax (tag:1.2) or 1.2::tag::
    if (s.startsWith('(') && s.endsWith(')') && s.includes(':')) {
      const inner = s.slice(1, -1);
      const colonIdx = inner.lastIndexOf(':');
      if (colonIdx > 0 && /^-?\d+(?:\.\d+)?$/.test(inner.slice(colonIdx + 1).trim())) {
        s = inner.slice(0, colonIdx).trim();
      }
    } else if (/^-?\d+(?:\.\d+)?::.*::$/.test(s)) {
      s = s.replace(/^-?\d+(?:\.\d+)?::/, '').replace(/::$/, '').trim();
    }
    return s.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function splitComfyTags(prompt) {
    return String(prompt || '')
      .split(',')
      .map(part => part.trim())
      .filter(Boolean);
  }

  function filterPromptByPredicate(prompt, predicate) {
    const tokens = splitComfyTags(prompt);
    const kept = [];
    const removed = [];
    for (const token of tokens) {
      const norm = normalizeTagText(token);
      if (norm && predicate(norm, token)) removed.push(token);
      else kept.push(token);
    }
    return { prompt: kept.join(', '), removed };
  }

  function isRearFaceTag(norm) {
    return FACE_TAGS.has(norm) || EYE_COLOR_RE.test(norm) || EYE_DETAIL_RE.test(norm);
  }

  function filterRearFaceTags(prompt) {
    // Keep rear-view glance poses and their expressions intact; only remove conflicting
    // front-facing tags when the user did not ask for a looking-back / over-shoulder pose.
    if (REAR_GLANCE_RE.test(String(prompt || ''))) {
      return { prompt: String(prompt || '').trim(), removed: [] };
    }
    return filterPromptByPredicate(prompt, isRearFaceTag);
  }

  function sanitizeViewpointCaption(caption) {
    const kept = splitComfyTags(caption).filter(token => !FORBIDDEN_CAMERA_OBJECT_RE.test(token));
    return kept.join(', ');
  }

  function buildViewpointCaption(view, options = {}) {
    const strength = finiteClamp(options.strength, 0, 5, 1.2);
    if (strength <= 0) return '';
    const distance = finiteClamp(options.distance, 0, 1, 0.5);
    const roll = finiteClamp(options.roll, -45, 45, 0);
    const syntax = options.syntax === 'NovelAI' ? 'NovelAI' : 'ComfyUI';
    const weighting = options.weighting === 'plain' ? 'plain' : 'weighted';

    const parts = [];
    for (const part of view.support.split(', ')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (!trimmed.startsWith('(') || !trimmed.endsWith(')') || !trimmed.includes(':')) {
        parts.push(trimmed);
        continue;
      }
      const colonIdx = trimmed.lastIndexOf(':');
      const tag = trimmed.slice(1, colonIdx).trim();
      const baseWeight = Number(trimmed.slice(colonIdx + 1, -1));
      if (!Number.isFinite(baseWeight)) {
        parts.push(trimmed);
        continue;
      }
      const scaled = (baseWeight * strength) / 1.2;
      if (scaled < 0.005) continue;
      parts.push(formatTagToken(tag, scaled, syntax, weighting));
    }

    if (Math.abs(distance - 0.5) > 1e-6) {
      const distStops = blendStops(distance, [0, 0.25, 0.5, 0.75, 1], DISTANCE_TAGS);
      const peak = Math.max(...distStops.map(([, w]) => w * strength), 0);
      for (const [tag, weight] of distStops) {
        const val = weight * strength;
        if (val < 0.005) continue;
        if (weighting === 'plain' && val < peak * 0.5) continue;
        parts.push(formatTagToken(tag, val, syntax, weighting));
      }
    }

    if (Math.abs(roll) > 1e-6) {
      const val = (0.6 * Math.abs(roll) / 45) * strength;
      if (val >= 0.005) {
        parts.push(formatTagToken('dutch angle', val, syntax, weighting));
      }
    }

    const lateral = view.dir[0];
    if (Math.abs(lateral) > 1e-8) {
      parts.push(lateral < 0 ? 'from left' : 'from right');
    }

    return sanitizeViewpointCaption(parts.join(', '));
  }

  function userRequestedCameraProp(prompt) {
    return USER_CAMERA_PROP_RE.test(String(prompt || ''));
  }

  function applyCameraNegativeGuard(negativePrompt, originalPositivePrompt) {
    const baseNeg = String(negativePrompt || '').trim();
    if (userRequestedCameraProp(originalPositivePrompt)) {
      return { negativePrompt: baseNeg, applied: false, addedTags: [] };
    }
    const existing = new Set(splitComfyTags(baseNeg).map(normalizeTagText));
    const addedTags = [];
    for (const guardTag of NEGATIVE_GUARD_TAGS) {
      if (!existing.has(guardTag)) {
        addedTags.push(guardTag);
        existing.add(guardTag);
      }
    }
    const combined = [baseNeg, ...addedTags].filter(Boolean).join(', ');
    return {
      negativePrompt: combined,
      applied: addedTags.length > 0,
      addedTags
    };
  }

  function buildAnimaCameraPlan(options = {}) {
    const azimuth = finiteClamp(options.cameraAzimuth, -180, 180, 0);
    const elevation = finiteClamp(options.cameraElevation, -90, 90, 0);
    const distance = finiteClamp(options.cameraDistance, 0, 1, 0.5);
    const roll = finiteClamp(options.cameraRoll, -45, 45, 0);
    const strength = finiteClamp(options.cameraStrength, 0, 5, 1.2);
    const loraStrength = finiteClamp(options.cameraLoraStrength, 0, 2, 0);
    const originalPositive = String(options.prompt || '').trim();
    const originalNegative = String(options.negativePrompt || '').trim();
    const extraPrompt = sanitizeViewpointCaption(String(options.cameraExtra || '').trim());

    if (strength <= 0) {
      const finalPositive = [extraPrompt, originalPositive].filter(Boolean).join(', ');
      return {
        enabled: false,
        viewpointPrompt: extraPrompt,
        extraPrompt,
        originalPositive,
        finalPositive,
        originalNegative,
        finalNegative: originalNegative,
        negativeGuardApplied: false,
        negativeGuardTags: [],
        rearFaceFiltered: false,
        removedFaceTags: [],
        conditioningSource: loraStrength > 0 ? 'lora-only' : 'none',
        controlImage: null,
        angles: { azimuth, elevation, distance, roll, strength, loraStrength }
      };
    }

    const view = nearestSphereView(azimuth, elevation);
    const baseViewpoint = buildViewpointCaption(view, {
      strength,
      distance,
      roll,
      syntax: options.syntax || 'ComfyUI',
      weighting: options.weighting || 'weighted'
    });
    const viewpointPrompt = [baseViewpoint, extraPrompt].filter(Boolean).join(', ');

    let scene = originalPositive;
    let rearFaceFiltered = false;
    let removedFaceTags = [];
    if (view.dir[2] < -1e-8 && scene) {
      const res = filterRearFaceTags(scene);
      scene = res.prompt;
      removedFaceTags = res.removed;
      rearFaceFiltered = removedFaceTags.length > 0;
    }

    if (Math.abs(view.dir[0]) > 1e-8 && scene) {
      scene = filterPromptByPredicate(scene, norm => norm === 'from left' || norm === 'from right').prompt;
    }

    const finalPositive = [viewpointPrompt, scene].filter(Boolean).join(', ');
    const negGuard = applyCameraNegativeGuard(originalNegative, originalPositive);

    return {
      enabled: true,
      viewpointPrompt,
      extraPrompt,
      originalPositive,
      finalPositive,
      originalNegative,
      finalNegative: negGuard.negativePrompt,
      negativeGuardApplied: negGuard.applied,
      negativeGuardTags: negGuard.addedTags,
      rearFaceFiltered,
      removedFaceTags,
      conditioningSource: loraStrength > 0 ? 'prompt+lora' : 'prompt-only',
      controlImage: null,
      angles: { azimuth, elevation, distance, roll, strength, loraStrength }
    };
  }

  const api = {
    SPHERE_VIEWS,
    NEGATIVE_GUARD_TAGS,
    nearestSphereView,
    buildViewpointCaption,
    sanitizeViewpointCaption,
    filterRearFaceTags,
    userRequestedCameraProp,
    applyCameraNegativeGuard,
    buildAnimaCameraPlan
  };
  return api;
});
