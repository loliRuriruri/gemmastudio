const assert = require('assert/strict');
exports.graphs = build => {
  const base = {kind:'real', prompt:'a red mug', seed:42, steps:10, cfg:1, size:'832x1216'};
  const text = build(base, 'Test').graph;
  assert.equal(text['7'].inputs.scheduler, 'beta');
  assert.equal(text['7'].inputs.steps, 10);
  const reference = build({...base,mode:'reference'}, 'Test', 'source.png').graph;
  assert.equal(reference['4'].class_type, 'KGTextEncodeKreaImageReferencesV10');
  assert.equal(reference['6'].class_type, 'EmptyLatentImage');
  const edit = build({...base,mode:'edit'}, 'Test', 'source.png').graph;
  assert.equal(edit['13'].class_type, 'Krea2EditModelPatch');
  const inpaint = build({...base,mode:'inpaint'}, 'Test', 'source.png', 'mask.png').graph;
  assert.equal(inpaint['7'].class_type, 'LanPaint_KSampler');
  const anima = build({...base,kind:'anima',mode:'image',steps:30,cfg:5,denoise:0.55}, 'Test', 'source.png').graph;
  assert.equal(anima['12'].class_type, 'VAEEncode');
  assert.equal(anima['8'].inputs.denoise, 0.55);
  const lora = build({...base,kind:'anima',steps:30,cfg:5,useLoras:true,loras:[{name:'a',strength:0.7},{name:'b',strength:1.15}]}, 'Test').graph;
  assert.equal(lora['20'].inputs.strength_model, 0.7);
  assert.deepEqual(lora['21'].inputs.model, ['20',0]);
  assert.deepEqual(lora['4'].inputs.clip, ['21',1]);
  return {finev4Text:true,reference:true,edit:true,inpaint:true,animaI2I:true,animaLoras:true};
};
exports.ui = async win => {
  const result = await win.webContents.executeJavaScript(`(() => {
    const visible = id => !!document.getElementById(id)?.getBoundingClientRect().height;
    setCreatorTab('real');
    const checks = {};
    for (const mode of ['text','reference','inpaint','edit']) {
      elements.creatorRealMode.value = mode;
      syncCreatorImageModeFields('real');
      checks[mode] = visible('creatorRealTextPromptField') &&
        visible('creatorRealSourceRow') === (mode !== 'text') &&
        !document.getElementById('fineEditPanel').hidden === (mode === 'edit') &&
        !document.getElementById('fineInpaintPanel').hidden === (mode === 'inpaint') &&
        !document.getElementById('fineAppearancePanel').hidden === (mode === 'reference');
    }
    elements.creatorRealMode.value = 'text'; syncCreatorImageModeFields('real');
    setCreatorTab('anima');
    for (const mode of ['text','image']) {
      elements.creatorAnimaMode.value = mode; syncCreatorImageModeFields('anima');
      checks['anima-' + mode] = visible('creatorAnimaTextPromptField') === (mode === 'text') && visible('creatorAnimaImagePromptField') === (mode === 'image') && visible('creatorAnimaSourceRow') === (mode === 'image');
    }
    elements.creatorAnimaMode.value = 'text'; syncCreatorImageModeFields('anima');
    setCreatorTab('real');
    checks.chatReference = chatCreatorOptions('real', {prompt:'new scene'}, '', 'source.png').mode === 'reference';
    return checks;
  })()`);
  assert.ok(Object.values(result).every(Boolean), JSON.stringify(result));
  return result;
};
