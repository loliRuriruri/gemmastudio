'use strict';

// TagCanvas Studio ports: image style toggle (krea_image_style), MOSS 자리 정하기 / 템플릿·파일로 시작,
// and the 자세·구도 card browser with TagCanvas's card data.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

const ImageStyle = require(path.join(SRC, 'image-style.js'));
const PoseCatalog = require(path.join(SRC, 'pose-catalog.js'));
const PoseBrowser = require(path.join(SRC, 'pose-browser.js'));
const MossEditor = require(path.join(SRC, 'moss-layout-editor.js'));
const MossLayout = require(path.join(SRC, 'moss-layout.js'));

const card = id => {
  const found = PoseCatalog.BUILTIN_CARDS.find(c => c.id === id);
  assert.ok(found, `card ${id} missing`);
  return found;
};

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  // skip the parameter list (it may hold `{ a = 1 } = {}` defaults)
  let paren = 0;
  let bodyStart = -1;
  for (let i = source.indexOf('(', start); i < source.length; i += 1) {
    if (source[i] === '(') paren += 1;
    else if (source[i] === ')') {
      paren -= 1;
      if (paren === 0) { bodyStart = source.indexOf('{', i); break; }
    }
  }
  let depth = 0;
  for (let i = bodyStart; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`${name} not closed`);
}

// ---------------- image style ----------------

test('image style phrases, labels and the MOSS photo prefix match TagCanvas', () => {
  assert.deepEqual(ImageStyle.MODES, ['off', 'photo', 'cg', 'anime']);
  assert.deepEqual(ImageStyle.MODES.map(m => ImageStyle.LABELS[m]), ['끄기', '실사', '반실사', '2D']);
  assert.equal(ImageStyle.stylePrefix('photo', 'real'), 'Photorealistic photography with natural textures and realistic materials, ');
  assert.equal(ImageStyle.stylePrefix('anime', 'qwen'), '2D anime-style illustration with clean linework and cel shading, ');
  assert.ok(ImageStyle.stylePrefix('cg', 'ming').startsWith('High-end 3D game cinematic render'));
  assert.ok(ImageStyle.stylePrefix('photo', 'moss').startsWith('A real-life photograph taken with a DSLR camera and a 50mm lens'));
  assert.equal(ImageStyle.stylePrefix('photo', 'moss'), ImageStyle.MOSS_PHOTO_PREFIX);
  assert.equal(ImageStyle.stylePrefix('off', 'real'), '');
  assert.equal(ImageStyle.normalizeMode('bogus'), 'off');
});

test('applyToPrompt is idempotent and switching style replaces the old phrase', () => {
  const body = 'A woman stands by a waterfall.';
  const once = ImageStyle.applyToPrompt(body, 'photo', 'real');
  assert.equal(ImageStyle.applyToPrompt(once, 'photo', 'real'), once);
  const switched = ImageStyle.applyToPrompt(once, 'anime', 'real');
  assert.equal(switched, `2D anime-style illustration with clean linework and cel shading, ${body}`);
  assert.equal(ImageStyle.applyToPrompt(switched, 'off', 'real'), body);
  const moss = ImageStyle.applyToPrompt(ImageStyle.applyToPrompt(body, 'photo', 'moss'), 'photo', 'moss');
  assert.equal(moss, ImageStyle.MOSS_PHOTO_PREFIX + body);
});

test('applyToOptions: prefix for text prompts, untouched for Anima, video and edit modes', () => {
  const real = ImageStyle.applyToOptions({ kind: 'real', mode: 'text', prompt: 'A cat on a sofa.', imageStyle: 'cg' });
  assert.equal(real.applied.target, 'prefix');
  assert.ok(real.options.prompt.startsWith('High-end 3D game cinematic render'));
  assert.ok(real.options.prompt.endsWith('A cat on a sofa.'));
  assert.equal(real.options.imageStyleApplied.label, '반실사');

  for (const opts of [
    { kind: 'anima', mode: 'text', prompt: 'masterpiece, 1girl', imageStyle: 'photo' },
    { kind: 'video', mode: 'text', prompt: 'a cat walks', imageStyle: 'photo' },
    { kind: 'qwen', mode: 'edit', prompt: 'make it night', imageStyle: 'photo' },
    { kind: 'moss', mode: 'edit', prompt: 'make it night', imageStyle: 'photo' },
    { kind: 'real', mode: 'text', prompt: 'x', imageStyle: 'off' }
  ]) {
    const out = ImageStyle.applyToOptions(opts);
    assert.equal(out.applied, null, JSON.stringify(opts));
    assert.equal(out.options, opts);
  }
  assert.equal(ImageStyle.support('anima', 'photo').ok, false);
  assert.match(ImageStyle.support('anima', 'photo').reason, /태그/);
});

test('applyToOptions: MOSS layout JSON gets the phrase in summary.meta, Ming JSON in image_style, RS in the common prompt', () => {
  const layout = JSON.stringify({ summary: { caption: 'two girls', meta: ['soft light'] }, items: [{ label: 'character', caption: 'a girl', bbox: [0, 0, 512, 1024] }] });
  const moss = ImageStyle.applyToOptions({ kind: 'moss', mode: 'text', prompt: layout, imageStyle: 'anime' });
  assert.equal(moss.applied.target, 'moss-layout-meta');
  const obj = JSON.parse(moss.options.prompt);
  assert.deepEqual(obj.summary.meta, [ImageStyle.PHRASES.anime, 'soft light']);
  // switching replaces, never stacks
  const again = JSON.parse(ImageStyle.applyToOptions({ kind: 'moss', mode: 'text', prompt: moss.options.prompt, imageStyle: 'photo' }).options.prompt);
  assert.deepEqual(again.summary.meta, [ImageStyle.PHRASES.photo, 'soft light']);
  assert.ok(MossLayout.detectLayout(moss.options.prompt), 'still a layout after styling');

  const ming = ImageStyle.applyToOptions({ kind: 'ming', mode: 'text', prompt: '{"canvas_settings":{"image_style":"watercolor"},"subjects":[]}', imageStyle: 'photo' });
  assert.equal(ming.applied.target, 'ming-json-style');
  assert.equal(JSON.parse(ming.options.prompt).canvas_settings.image_style, `${ImageStyle.PHRASES.photo}, watercolor`);

  const rs = ImageStyle.applyToOptions({ kind: 'moss', mode: 'text', prompt: 'girl A; girl B', useRsSampler: true, rsCommonPrompt: 'a park', imageStyle: 'photo' });
  assert.equal(rs.applied.target, 'rs-common');
  assert.equal(rs.options.prompt, 'girl A; girl B');
  assert.equal(rs.options.rsCommonPrompt, ImageStyle.MOSS_PHOTO_PREFIX + 'a park');

  const broken = ImageStyle.applyToOptions({ kind: 'ming', mode: 'text', prompt: '{not json', imageStyle: 'photo' });
  assert.equal(broken.applied, null);
});

test('main.js applies the style after conversion in generateCreator; MOSS layout JSON skips AI conversion', () => {
  const main = read('main.js');
  assert.match(main, /const ImageStyle = require\('\.\/image-style'\);/);
  assert.match(main, /const MossLayoutDraft = require\('\.\/moss-layout'\);/);
  const gen = extractFunction(main, 'generateCreator');
  const emptyCheck = gen.indexOf("throw new Error('프롬프트를 입력해 주세요.')");
  const styleAt = gen.indexOf('ImageStyle.applyToOptions(options)');
  assert.ok(emptyCheck > 0 && styleAt > emptyCheck, 'style is applied after the empty-prompt check');
  const expand = extractFunction(main, 'expandCreatorPrompt');
  const layoutAt = expand.indexOf("'layout')");
  assert.ok(layoutAt > 0 && layoutAt < expand.indexOf('checkServer('), 'layout passthrough runs before the LLM call');
  assert.ok(expand.indexOf('containsSexualMinorRequest(request)') < layoutAt, 'safety check still runs first');
  // the renderer must not block the 'layout' conversion result
  const blocked = extractFunction(read('renderer.js'), 'creatorExpandBlocked');
  const fn = vm.runInNewContext(`(${blocked})`);
  assert.equal(fn({ conversion: { via: 'layout' } }), '');
});

// ---------------- MOSS 자리 정하기 / 템플릿 ----------------

test('MOSS templates: the 8 TagCanvas templates scale to the canvas and round-trip through the draft JSON', () => {
  assert.deepEqual(MossEditor.TEMPLATES.map(t => t.id), ['poster', 'comic_vertical', 'comic_horizontal', 'comic_four', 'three', 'two', 'solo', 'collage']);
  const doc = MossEditor.templateDoc('two', 1344, 768);
  assert.deepEqual(doc.regions.map(r => r.bbox), [[84, 96, 609, 720], [735, 96, 1260, 720]]);
  assert.equal(doc.caption, MossEditor.SINGLE_SCENE);
  const solo = MossEditor.templateDoc('solo');
  assert.deepEqual(solo.regions[0].bbox, [240, 96, 784, 960], 'defaults to a 1024 canvas');

  doc.regions[0].caption = 'a girl in a red dress';
  doc.regions[1].caption = 'a boy in a blue coat';
  doc.palette = ['crimson', '#1e3a8a'];
  doc.meta = ['soft light'];
  const draft = MossEditor.toDraft(doc);
  assert.ok(MossLayout.detectLayout(draft), 'the editor output is detected as a MOSS layout');
  const back = MossEditor.parseLayout(draft, 1344, 768);
  assert.deepEqual(back.doc.regions.map(r => r.bbox), doc.regions.map(r => r.bbox));
  assert.deepEqual(back.doc.palette, ['crimson', '#1e3a8a']);

  const compiled = MossLayout.compileMossLayout(draft, 1344, 768);
  assert.equal(compiled.ok, true);
  assert.deepEqual(compiled.layout.summary.palette, ['crimson', '#1e3a8a']);
  assert.deepEqual(compiled.layout.summary.meta, ['soft light']);
  assert.equal(compiled.layout.items.length, 2);
  assert.equal(compiled.layout.bbox_coord_space, 'abs_centralized');
});

test('MOSS editor reads Forge drafts and the model format, and validate() reports empty regions', () => {
  const forge = { width: 1024, height: 1024, bbox_coord_space: 'abs', bbox_format: 'xyxy', summary: { caption: 'poster', meta: [], canvas: 'single' }, items: [{ label: 'text', caption: 'Title', text: 'HELLO', bbox: [64, 48, 960, 208] }] };
  const parsed = MossEditor.parseLayout(`Here you go:\n\`\`\`json\n${JSON.stringify(forge)}\n\`\`\``, 1024, 1024);
  assert.equal(parsed.doc.regions[0].kind, 'text');
  assert.equal(parsed.doc.regions[0].text, 'HELLO');
  assert.deepEqual(parsed.doc.regions[0].bbox, [64, 48, 960, 208]);

  const model = MossLayout.compileMossLayout(forge, 1024, 1024).prompt;
  const fromModel = MossEditor.parseLayout(model, 1024, 1024);
  assert.deepEqual(fromModel.doc.regions[0].bbox, [64, 48, 960, 208]);

  const empty = MossEditor.templateDoc('poster');
  assert.ok(MossEditor.validate(empty).length > 0);
  assert.equal(MossEditor.HELP.length >= 4, true);
});

// ---------------- pose card data ----------------

test('pose cards: TagCanvas cards.json ships byte-exact with every thumbnail', () => {
  const bytes = fs.readFileSync(path.join(SRC, 'pose-cards', 'cards.json'));
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha, PoseCatalog.DATA_SHA256);
  const doc = JSON.parse(bytes.toString('utf8'));
  assert.equal(doc.cards.length, 638);
  assert.equal(PoseCatalog.TAGCANVAS_CARD_COUNT, 638);
  const byKind = {};
  for (const c of doc.cards) byKind[c.kind] = (byKind[c.kind] || 0) + 1;
  assert.deepEqual(byKind, { pose: 315, composition: 82, gaze: 23, expression: 218 });
  assert.equal(doc.cards.filter(c => c.nsfw).length, 108);

  const tc = PoseCatalog.BUILTIN_CARDS.filter(c => c.source === 'tagcanvas');
  assert.equal(tc.length, 638);
  for (const c of tc.filter(x => x.imageUrl)) {
    assert.ok(fs.existsSync(path.join(SRC, c.imageUrl)), `${c.imageUrl} missing`);
  }
  assert.equal(tc.filter(c => c.imageUrl).length, 605);
  assert.equal(PoseCatalog.BUILTIN_CARDS.filter(c => c.nsfw).length >= 108, true);
  assert.ok(fs.existsSync(path.join(SRC, 'pose-cards', 'PROVENANCE.md')));
});

test('pose cards: tags use the Anima space form with escaped parentheses; NSFW hidden unless asked', () => {
  assert.equal(PoseCatalog.toPromptTag('arms_up'), 'arms up');
  assert.equal(PoseCatalog.toPromptTag('o_o'), 'o_o');
  assert.equal(PoseCatalog.toPromptTag('gentildonna_(umamusume)'), 'gentildonna \\(umamusume\\)');
  for (const c of PoseCatalog.BUILTIN_CARDS) {
    assert.ok(!/(?<!\\)[()]/.test(c.tags), `${c.id} has unescaped parentheses: ${c.tags}`);
  }
  for (const kind of ['pose', 'composition', 'gaze', 'expression']) {
    const sfw = PoseCatalog.filterCards(PoseCatalog.BUILTIN_CARDS, { category: kind, includeNsfw: false });
    const all = PoseCatalog.filterCards(PoseCatalog.BUILTIN_CARDS, { category: kind, includeNsfw: true });
    assert.ok(sfw.every(c => !c.nsfw), `${kind}: NSFW card leaked`);
    assert.ok(all.length > sfw.length, `${kind}: NSFW checkbox exposes more cards`);
  }
  assert.equal(PoseCatalog.slotOfCard(card('pose_arms_up')), 'pose_hand');
  assert.equal(PoseCatalog.slotOfCard(card('comp_cowboy_shot')), 'composition_frame');
});

// ---------------- insertion ----------------

test('cards go in after the quality tags, near the subject, and replace the previous card of the slot', () => {
  const base = 'masterpiece, best quality, 1girl, gentildonna \\(umamusume\\), beach';
  const first = PoseCatalog.applySelectionToPrompt(base, { pose: card('pose_standing'), expression: card('expr_smile') }, { dialect: 'tag' });
  // quality tags and the subject (1girl, character) stay in front; the card goes right after them
  assert.equal(first.text, 'masterpiece, best quality, 1girl, gentildonna \\(umamusume\\), standing, smile, beach');
  // same slot, another card: the previous block goes, the new one comes in
  const second = PoseCatalog.applySelectionToPrompt(first.text, { pose: card('pose_lying'), expression: card('expr_smile') }, { dialect: 'tag', previousInserted: first.inserted });
  assert.equal(second.removedPrevious, true);
  assert.equal(second.text, 'masterpiece, best quality, 1girl, gentildonna \\(umamusume\\), lying, on back, smile, beach');
  // 선택 해제
  const cleared = PoseCatalog.applySelectionToPrompt(second.text, {}, { dialect: 'tag', previousInserted: second.inserted });
  assert.equal(cleared.text, base);
  // a block the user edited by hand is left alone
  const edited = second.text.replace('lying, on back', 'lying, on side');
  assert.equal(PoseCatalog.removeInserted(edited, second.inserted).removed, false);
});

test('natural-language prompts get the English phrase after the first sentence', () => {
  const sel = { pose: card('pose_standing'), expression: card('expr_smile') };
  const prose = PoseCatalog.applySelectionToPrompt('A woman stands by a waterfall. Mist fills the air.', sel, { dialect: 'natural' });
  assert.equal(prose.text, 'A woman stands by a waterfall. Standing upright, smiling warmly. Mist fills the air.');
  const korean = PoseCatalog.applySelectionToPrompt('우마무스메 젠틸돈나가 폭포에서 샤워중', sel, { dialect: 'natural' });
  assert.equal(korean.text, '우마무스메 젠틸돈나가 폭포에서 샤워중, standing upright, smiling warmly');
  assert.equal(PoseCatalog.dialectForKind('anima'), 'tag');
  assert.equal(PoseCatalog.dialectForKind('moss'), 'natural');
});

test('after conversion, lost card fragments are put back once; JSON and multi-person prompts are left alone', () => {
  const frags = PoseCatalog.selectionFragments({ pose: card('pose_standing') }, 'natural');
  const lost = PoseCatalog.ensureFragmentsInPrompt('A woman by a waterfall. Mist.', frags, 'natural');
  assert.deepEqual(lost.added, ['standing upright']);
  assert.equal(PoseCatalog.ensureFragmentsInPrompt(lost.text, frags, 'natural').added.length, 0);
  assert.equal(PoseCatalog.ensureFragmentsInPrompt('{"summary":{}}', frags, 'natural').added.length, 0);
  assert.equal(PoseCatalog.ensureFragmentsInPrompt('girl A; girl B', frags, 'natural').added.length, 0);
  const tagFrags = PoseCatalog.selectionFragments({ pose: card('pose_standing') }, 'tag');
  assert.equal(PoseCatalog.ensureFragmentsInPrompt('masterpiece, 1girl, standing, beach', tagFrags, 'tag').added.length, 0);
});

test('a lying pose cannot be combined with a knees-up composition (TagCanvas incompatibility)', () => {
  assert.equal(PoseCatalog.compatible(card('pose_lying'), card('comp_cowboy_shot')), false);
  assert.equal(PoseCatalog.compatible(card('pose_standing'), card('comp_cowboy_shot')), true);
});

test('pack import/export: TagCanvas packs load as custom cards and export back to the TagCanvas schema', () => {
  const pack = { schema: 1, name: '내 묶음', cards: [{ id: 'my_pose', kind: 'pose', group: '서기', name_ko: '내 자세', nsfw: false, people: 1, tags: ['standing', 'hand_on_own_hip'], phrase_natural: 'standing with a hand on the hip', phrase_hybrid: 'standing, hand on hip', image: 'images/my_pose.webp' }] };
  const out = PoseCatalog.normalizeCustomPack(pack);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'user_my_pose');
  assert.equal(out[0].tags, 'standing, hand on own hip');
  assert.equal(out[0].group, '내 묶음');
  assert.equal(out[0].custom, true);
  const back = PoseCatalog.toTagCanvasCard(out[0]);
  assert.equal(back.kind, 'pose');
  assert.deepEqual(back.tags, ['standing', 'hand_on_own_hip']);
  assert.equal(back.phrase_natural, 'standing with a hand on the hip');
  // Gemma's own pack format still works
  assert.equal(PoseCatalog.normalizeCustomPack({ cards: [{ title: 't', tags: 'a, b', category: 'gaze' }] })[0].category, 'gaze');
});

test('selectionForField reads the saved slots and picks the dialect from the prompt box', () => {
  const store = new Map();
  global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try {
    PoseBrowser.saveFieldState('creatorMossPrompt', { slots: { pose: 'pose_standing', expression: 'expr_smile' }, inserted: '' });
    const moss = PoseBrowser.selectionForField('creatorMossPrompt', { catalog: PoseCatalog });
    assert.equal(moss.dialect, 'natural');
    assert.deepEqual(moss.fragments, ['standing upright', 'smiling warmly']);
    PoseBrowser.saveFieldState('creatorAnimaPrompt', { slots: { pose: 'pose_standing' }, inserted: '' });
    assert.deepEqual(PoseBrowser.selectionForField('creatorAnimaPrompt', { catalog: PoseCatalog }), { dialect: 'tag', fragments: ['standing'] });
  } finally {
    delete global.localStorage;
  }
});

test('renderer: creatorApplyStyleAndCards sets imageStyle and puts back lost card fragments', () => {
  const src = extractFunction(read('renderer.js'), 'creatorApplyStyleAndCards');
  const ctx = {
    window: {
      GemmaImageStyleUI: { modeFor: kind => (kind === 'moss' ? 'photo' : 'off') },
      GemmaPoseBrowser: { selectionForField: (id, opt) => ({ dialect: 'natural', fragments: id === 'creatorMossPrompt' && opt.kind === 'moss' ? ['standing upright'] : [] }) },
      GemmaPoseCatalog: PoseCatalog
    },
    creatorConversionSlotId: (kind, mode) => `creatorMossPrompt:${mode}`
  };
  vm.createContext(ctx);
  vm.runInContext(`${src}; this.fn = creatorApplyStyleAndCards;`, ctx);
  const call = ctx.fn({ kind: 'moss', mode: 'text', prompt: 'A woman by a waterfall. Mist.' });
  assert.equal(call.imageStyle, 'photo');
  assert.equal(call.prompt, 'A woman by a waterfall. Standing upright. Mist.');
  assert.deepEqual([...call.poseCardsAdded], ['standing upright']);
  const chat = ctx.fn({ kind: 'moss', mode: 'text', prompt: 'A woman.' }, { cards: false });
  assert.equal(chat.prompt, 'A woman.');
  const renderer = read('renderer.js');
  assert.match(renderer, /if \(typeof creatorApplyStyleAndCards === 'function'\) creatorApplyStyleAndCards\(call\);/);
});

test('wiring: script order, preload IPC, main IPC handlers and CSS', () => {
  const html = read('index.html');
  const pos = name => {
    const i = html.indexOf(`<script src="${name}"></script>`);
    assert.ok(i >= 0, `${name} script tag missing`);
    return i;
  };
  assert.ok(pos('pose-cards-data.js') < pos('pose-catalog.js'));
  assert.ok(pos('image-style.js') < pos('renderer.js'));
  assert.ok(pos('renderer.js') < pos('moss-layout-editor.js'));
  assert.ok(pos('moss-layout-editor.js') < pos('image-style-ui.js'));

  assert.match(read('preload.js'), /setImageFromFile: payload => ipcRenderer\.invoke\('pose-cards:set-image-from-file'/);
  const main = read('main.js');
  for (const ch of ['pose-cards:set-image-from-file', 'pose-cards:export-pack', 'pose-cards:import-pack']) {
    assert.ok(main.includes(`ipcMain.handle('${ch}'`), ch);
  }
  assert.match(main, /format === 'tagcanvas'/);
  assert.match(main, /function readPoseCardZip\(/);

  const css = read('styles.css');
  for (const cls of ['.gs-style-header', '.gs-style-seg.is-active', '.gs-style-prefix', 'textarea.gs-has-style-prefix', '.gs-pose-modal-v2', '.gs-pose-card.is-incompatible', '.gs-mle-stage', '.gs-mle-region.is-character', '.gs-mle-region.is-object', '.gs-mle-region.is-text', '.gs-mle-template-preview']) {
    assert.ok(css.includes(cls), `${cls} missing in styles.css`);
  }
  assert.equal(PoseBrowser.TEXT !== undefined, true);
});
