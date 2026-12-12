const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const parser = require('../../src/metadata-parse');
const source = name => fs.readFileSync(path.join(__dirname, '../../src', name), 'utf8');

function pngChunk(type, bytes) {
  const out = Buffer.alloc(12 + bytes.length);
  out.writeUInt32BE(bytes.length, 0);
  out.write(type, 4);
  bytes.copy(out, 8);
  return out;
}
function png() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(320, 0);
  ihdr.writeUInt32BE(240, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const tiff = Buffer.alloc(26);
  tiff.write('II', 0); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x0112, 10); tiff.writeUInt16LE(3, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt16LE(1, 18);
  const graph = '{"1":{"class_type":"CheckpointLoaderSimple","inputs":{"ckpt_name":"C:\\\\private\\\\model.safetensors"}},"2":{"class_type":"CLIPTextEncode","inputs":{"text":"private prompt"}},"3":{"class_type":"KSampler","inputs":{"model":["1",0],"positive":["2",0],"seed":90071992547409931,"steps":24,"cfg":5,"sampler_name":"euler","scheduler":"normal"}}}';
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), pngChunk('IHDR', ihdr),
    pngChunk('tEXt', Buffer.from('prompt\0' + graph)),
    pngChunk('tEXt', Buffer.from('workflow\0{"nodes":[],"links":[]}')),
    pngChunk('eXIf', tiff), pngChunk('IEND', Buffer.alloc(0))]);
}

test('PNG generated output reads embedded Comfy values and PNG EXIF', async () => {
  const bytes = png();
  const report = await parser.parse(bytes, { fileName: 'fixture.png' });
  assert.equal(report.ok, true);
  assert.equal(report.width, 320);
  assert.equal(report.height, 240);
  assert.equal(report.generation.seed, '90071992547409931');
  assert.ok(report.promptJson);
  assert.ok(report.exif.tags.some(tag => tag.name === 'Orientation'));
});

test('copy summary applies an explicit allowlist and preserves 0 and exact seeds', () => {
  const writes = [];
  const ctx = {
    document: { readyState: 'loading', addEventListener() {} },
    gemma: { copyPromptText: async value => writes.push(value) },
  };
  vm.runInNewContext(source('metadata-inspector.js'), ctx);
  const summary = ctx.GemmaMetaInspector.creatorSummary({
    ok: true, fileName: 'C:\\private\\fixture.png', format: 'png', width: 320, height: 240, byteLength: 601,
    generation: { kind: 'comfyui', seed: '90071992547409931', cfg: 0, steps: 24, sampler: 'euler',
      positive: 'private prompt', resources: [{ kind: 'model', name: 'C:\\private\\model.safetensors', used: true }] },
    exif: { gps: { latitude: '12.345', longitude: '67.890' }, xmp: 'private XMP',
      tags: [{ name: 'Orientation', value: 1 }, { name: 'BodySerialNumber', value: 'private serial' }] },
    workflowJson: { localPath: 'C:/private/workflow.json' }
  });
  assert.match(summary, /fixture\.png/);
  assert.match(summary, /320 × 240/);
  assert.match(summary, /90071992547409931/);
  assert.match(summary, /CFG: 0/);
  assert.match(summary, /model\.safetensors/);
  assert.match(summary, /Orientation: 1/);
  assert.doesNotMatch(summary, /12\.345|67\.890|private|workflow\.json|serial/);
  assert.match(ctx.GemmaMetaInspector.creatorSummary({ ok: true, format: 'jpeg', generation: { missing: true }, exif: {tags: []} }), /없음/);
});

test('metadata read rejects arbitrary/private paths, video, traversal, links, and large images', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gemma-img-meta-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'generated'); const custom = path.join(dir, 'custom');
  fs.mkdirSync(root); fs.mkdirSync(custom);
  const inside = path.join(root, 'ok.png'); const outside = path.join(dir, 'private.png');
  const extra = path.join(custom, 'legitimate.png'); const video = path.join(root, 'result.mp4');
  const large = path.join(root, 'large.png');
  fs.writeFileSync(inside, png()); fs.copyFileSync(inside, outside); fs.copyFileSync(inside, extra);
  fs.writeFileSync(video, 'video'); fs.writeFileSync(large, ''); fs.truncateSync(large, 64 * 1024 * 1024 + 1);
  fs.symlinkSync(dir, path.join(root, 'escape'), 'junction');
  const main = source('main.js');
  const block = main.slice(main.indexOf('const creatorImageMetadataRoots ='), main.indexOf('function moveCreatorFile('));
  const sandbox = { fs, path, Buffer, creatorOutputRoot: root, creatorImageExtensions: new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']) };
  vm.runInNewContext(block, sandbox);
  const before = fs.readFileSync(inside);
  assert.equal((await sandbox.readCreatorImageMetadata(inside)).ok, true);
  assert.deepEqual(fs.readFileSync(inside), before);
  for (const file of [outside, 'relative.png', root + path.sep + '..' + path.sep + 'private.png', path.join(root, 'escape', 'private.png'), video, large, extra]) {
    assert.equal((await sandbox.readCreatorImageMetadata(file)).ok, false, file);
  }
  sandbox.registerCreatorImageMetadataRoot(custom);
  assert.equal((await sandbox.readCreatorImageMetadata(extra)).ok, true);
});



test('shared preview and gallery menu read the clicked still and leave video/actions unchanged', async () => {
  const html = source('index.html');
  const mark = html.slice(html.indexOf('id="creatorResultContextMenu"'), html.indexOf('id="creatorLightbox"'));
  for (const action of ['metadata-view', 'metadata-copy', 'desktop', 'delete']) assert.match(mark, new RegExp('data-creator-result-action="' + action + '"'));
  const renderer = source('renderer.js');
  const start = renderer.indexOf('function canReadCreatorResultMetadata(');
  const stop = renderer.indexOf('async function deleteCreatorGalleryItem(', start);
  const called = [];
  const controls = [{hidden: true}, {hidden: true}];
  function eventTarget() { return { addEventListener(type, handler) { this[type] = handler; } }; }
  const ctx = {
    state: {}, innerWidth: 1200, innerHeight: 700, showToast() {},
    window: {
      gemma: { copyCreatorOutputToDesktop: async () => ({name:'saved'}) },
      GemmaMetaInspector: { openCreatorImage: item => called.push(['view', item.path]), copyCreatorImage: item => called.push(['copy', item.path]) }
    },
    elements: {
      creatorResultContextMenu: Object.assign(eventTarget(), { style: {}, querySelectorAll: () => controls, offsetWidth: 164, offsetHeight: 132 }),
      creatorPreviewStage: eventTarget(), creatorGallery: eventTarget()
    }, creatorConfiguredRoots: () => [], deleteCreatorGalleryItem: item => called.push(['delete', item.path])
  };
  vm.runInNewContext(renderer.slice(start, stop), ctx);
  const {state,elements} = ctx;
  const preview = (kind, item) => {
    state.creatorLatestItem = item;
    elements.creatorPreviewStage.contextmenu({preventDefault(){}, clientX:1199, clientY:699});
  };
  const click = action => elements.creatorResultContextMenu.click({target: {closest: () => ({dataset: {creatorResultAction: action}})}});
  for (const kind of ['real','anima','qwen','moss','ming']) {
    preview(kind, {path: kind + '.png', kind});
    assert.ok(controls.every(x=>!x.hidden), kind);
    await click('metadata-view');
    assert.deepEqual(called.at(-1), ['view', kind + '.png']);
  }
  state.creatorGalleryItems = [{path:'old.png'},{path:'clicked.jpg', kind:'real'}];
  elements.creatorGallery.contextmenu({target:{closest:()=>({dataset:{creatorGalleryIndex:'1'}})}, preventDefault(){}, clientX:2, clientY:2});
  await click('metadata-copy');
  assert.deepEqual(called.at(-1), ['copy','clicked.jpg']);
  preview('video', {path:'movie.mp4', kind:'video',isVideo:true});
  assert.ok(controls.every(x=>x.hidden));
  await click('metadata-copy');
  assert.deepEqual(called.at(-1), ['copy','clicked.jpg']);
  await click('delete');
  assert.deepEqual(called.at(-1), ['delete','movie.mp4']);
});



test('BMP stills report real dimensions and leave missing EXIF and settings empty', async () => {
  const bytes = Buffer.alloc(58);
  bytes.write('BM'); bytes.writeUInt32LE(58, 2); bytes.writeUInt32LE(54, 10);
  bytes.writeUInt32LE(40, 14); bytes.writeInt32LE(1, 18); bytes.writeInt32LE(-1, 22);
  bytes.writeUInt16LE(1, 26); bytes.writeUInt16LE(24, 28);
  const report = await parser.parse(bytes, { fileName: 'sample.bmp' });
  assert.equal(report.ok, true);
  assert.equal(report.format, 'bmp');
  assert.equal(report.width, 1);
  assert.equal(report.height, 1);
  assert.strictEqual(report.generation.missing, true);
  assert.equal(report.exif.tags.length, 0);
});

test('direct copy reads once through scoped IPC, copies only summary, and does not copy a failed request', async () => {
  const calls = [];
  const bytes = png();
  const ctx = {
    Uint8Array,
    document: { readyState: 'loading', addEventListener() {} },
    GemmaMetadata: parser,
    gemma: {
      readCreatorImageMetadata: async value => {
        calls.push(['read', value]);
        return value.endsWith('blocked.png') ? {ok:false,error:'blocked'}
          : {ok:true, bytes, name:'fixture.png', size:bytes.length};
      },
      readMetaBytes: async () => { throw new Error('Unscoped IPC must not be called'); },
      copyPromptText: async value => calls.push(['copy', value]),
    },
  };
  vm.runInNewContext(source('metadata-inspector.js'), ctx);
  await ctx.GemmaMetaInspector.copyCreatorImage({path:'C:/outputs/fixture.png'});
  assert.deepEqual(calls[0], ['read','C:/outputs/fixture.png']);
  assert.equal(calls[1][0], 'copy');
  assert.match(calls[1][1], /90071992547409931/);
  assert.doesNotMatch(calls[1][1], /C:\/outputs|private prompt|C:\\\\private/i);
  await ctx.GemmaMetaInspector.copyCreatorImage({path:'C:/outputs/blocked.png'});
  assert.equal(calls.length, 3);
});
