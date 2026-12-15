'use strict';
// MOSS-Image layout prompts (USERGUIDE "Layout Prompts"): the model reads a JSON string
//   {"summary":{"meta":[...],"canvas":"single","caption":"..."},
//    "items":[{"label":"text"|"object","caption":"...","text":"...","bbox":[y_min,x_min,y_max,x_max]}],
//    "bbox_coord_space":"abs_centralized","bbox_format":"yxyx"}
// with pixel coordinates whose origin is the canvas centre (x right, y down), so a W×H
// canvas spans -W/2..+W/2 and -H/2..+H/2. Writers (LLM or user) produce the editable
// draft instead — top-left origin, xyxy, with the draft canvas width/height — and this
// module compiles it, scaling to the generation size, the way the official compiler does.

const MODEL_SPACE = 'abs_centralized';
const MODEL_FORMAT = 'yxyx';
const LAYOUT_KEY = /\{\s*"(?:summary|items|layout|regions|objects|elements)"\s*:/;

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Split "caption prose {layout json}" into its parts. Returns null when there is no
// parseable layout object, so ordinary captions pass through untouched.
function detectLayout(text) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw) return null;
  const unfenced = raw.replace(/```(?:json)?\s*([\s\S]*?)```/i, '$1').trim();
  const match = LAYOUT_KEY.exec(unfenced);
  if (!match) return null;
  const start = match.index;
  const end = unfenced.lastIndexOf('}');
  if (end <= start) return null;
  let obj;
  try { obj = JSON.parse(unfenced.slice(start, end + 1)); } catch { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const items = Array.isArray(obj.items) ? obj.items
    : Array.isArray(obj.layout) ? obj.layout
    : Array.isArray(obj.regions) ? obj.regions
    : Array.isArray(obj.objects) ? obj.objects
    : Array.isArray(obj.elements) ? obj.elements
    : null;
  if (!items) return null;
  const lead = unfenced.slice(0, start).trim();
  const tail = unfenced.slice(end + 1).trim();
  return { obj, items, lead: [lead, tail].filter(Boolean).join(' ') };
}

function isModelFormat(obj) {
  return obj && obj.bbox_coord_space === MODEL_SPACE && String(obj.bbox_format || '').toLowerCase() === MODEL_FORMAT;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function compileItem(item, ctx) {
  if (!item || typeof item !== 'object') return null;
  const box = Array.isArray(item.bbox) ? item.bbox.map(finite) : null;
  if (!box || box.length !== 4 || box.some(v => v == null)) return null;
  const { width: W, height: H } = ctx;
  let yMin, xMin, yMax, xMax;
  if (ctx.modelFormat) {
    // Already centred yxyx at the draft size; rescale only.
    [yMin, xMin, yMax, xMax] = box;
    yMin = yMin * ctx.sy; yMax = yMax * ctx.sy; xMin = xMin * ctx.sx; xMax = xMax * ctx.sx;
  } else {
    let [x1, y1, x2, y2] = box;
    if (ctx.normalized) { x1 *= ctx.draftW; x2 *= ctx.draftW; y1 *= ctx.draftH; y2 *= ctx.draftH; }
    // top-left xyxy at draft size -> generation size -> centre origin
    xMin = x1 * ctx.sx - W / 2; xMax = x2 * ctx.sx - W / 2;
    yMin = y1 * ctx.sy - H / 2; yMax = y2 * ctx.sy - H / 2;
  }
  if (xMin > xMax) [xMin, xMax] = [xMax, xMin];
  if (yMin > yMax) [yMin, yMax] = [yMax, yMin];
  xMin = Math.round(clamp(xMin, -W / 2, W / 2)); xMax = Math.round(clamp(xMax, -W / 2, W / 2));
  yMin = Math.round(clamp(yMin, -H / 2, H / 2)); yMax = Math.round(clamp(yMax, -H / 2, H / 2));
  if (xMax - xMin < 1 || yMax - yMin < 1) return null;
  const rawLabel = String(item.label || item.type || '').trim().toLowerCase();
  const text = typeof item.text === 'string' && item.text.trim() ? item.text : '';
  const label = rawLabel === 'image' || !rawLabel ? (text ? 'text' : 'object') : rawLabel;
  const caption = String(item.caption || item.description || '').trim()
    || (label === 'text' && text ? `Text reading "${text}".` : String(item.name || '').trim());
  const out = { label, caption };
  if (text) out.text = text;
  out.bbox = [yMin, xMin, yMax, xMax];
  return out;
}

// Compile any accepted layout to the model format at the generation size.
// Returns { ok, prompt, layout, notes } — prompt is the JSON string for the encoder.
function compileMossLayout(input, width, height, options = {}) {
  const detected = typeof input === 'string' ? detectLayout(input) : (input && typeof input === 'object' ? { obj: input, items: input.items || [], lead: '' } : null);
  if (!detected) return { ok: false, reason: 'not-layout' };
  const W = Number(width), H = Number(height);
  if (!(W > 0 && H > 0)) throw new Error('MOSS 레이아웃 변환에 생성 해상도가 필요합니다.');
  const { obj, items, lead } = detected;
  const modelFormat = isModelFormat(obj);
  const draftW = finite(obj.width) || finite(obj.canvas_width) || (modelFormat ? W : 1024);
  const draftH = finite(obj.height) || finite(obj.canvas_height) || (modelFormat ? H : 1024);
  const coords = items.flatMap(item => (Array.isArray(item && item.bbox) ? item.bbox : [])).map(finite).filter(v => v != null);
  const normalized = !modelFormat && coords.length > 0 && coords.every(v => v >= 0 && v <= 1);
  const ctx = {
    width: W, height: H, modelFormat, normalized, draftW, draftH,
    sx: normalized ? W / draftW : W / draftW,
    sy: normalized ? H / draftH : H / draftH
  };
  const compiled = items.map(item => compileItem(item, ctx)).filter(Boolean);
  if (!compiled.length) return { ok: false, reason: 'no-valid-items' };
  const summaryIn = obj.summary;
  const summary = {};
  if (summaryIn && typeof summaryIn === 'object' && !Array.isArray(summaryIn)) {
    if (Array.isArray(summaryIn.meta)) summary.meta = summaryIn.meta.map(String);
    else if (typeof summaryIn.meta === 'string' && summaryIn.meta.trim()) summary.meta = [summaryIn.meta.trim()];
    summary.canvas = typeof summaryIn.canvas === 'string' && summaryIn.canvas.trim() ? summaryIn.canvas.trim() : 'single';
    summary.caption = String(summaryIn.caption || summaryIn.description || '').trim();
    // Colour palette from the arrange editor (TagCanvas/Forge summary.palette); kept only when given.
    const palette = Array.isArray(summaryIn.palette) ? summaryIn.palette.map(v => String(v).trim()).filter(Boolean).slice(0, 32) : [];
    if (palette.length) summary.palette = palette;
  } else {
    summary.canvas = 'single';
    summary.caption = typeof summaryIn === 'string' ? summaryIn.trim() : '';
  }
  const extra = [lead, String(options.captionExtra || '').trim()].filter(Boolean);
  for (const piece of extra) {
    if (!summary.caption.includes(piece)) summary.caption = summary.caption ? `${summary.caption} ${piece}` : piece;
  }
  const layout = { summary, items: compiled, bbox_coord_space: MODEL_SPACE, bbox_format: MODEL_FORMAT };
  const notes = [];
  if (!modelFormat) notes.push(normalized ? 'normalized-xyxy' : 'topleft-xyxy');
  if (draftW !== W || draftH !== H) notes.push(`scaled ${draftW}x${draftH}->${W}x${H}`);
  if (compiled.length !== items.length) notes.push(`dropped ${items.length - compiled.length}`);
  return { ok: true, prompt: JSON.stringify(layout), layout, notes };
}

module.exports = { detectLayout, compileMossLayout, isModelFormat, MODEL_SPACE, MODEL_FORMAT };
