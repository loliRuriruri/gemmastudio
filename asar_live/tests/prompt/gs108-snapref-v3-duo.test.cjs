'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const main = fs.readFileSync(path.join(__dirname, '../../src/main.js'), 'utf8');
const renderer = fs.readFileSync(path.join(__dirname, '../../src/renderer.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../../src/index.html'), 'utf8');
function fn(src, name) {
  const match = src.match(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(match, 'Missing ' + name);
  const rest = src.slice(match.index);
  const end = /^\}/m.exec(rest);
  return rest.slice(0, end.index + 1);
}
const adapter = 'snapref_v3.safetensors';
const legacy = 'snapref_v2s_pre1_fp8.safetensors';
const shots = { kind:'anima', useSnapRef:true, mode:'text', modelName:'anima-base-v1.0.safetensors', prompt:'Two characters at a table', seed:27, uploadedSnapImage:'first.png', uploadedSnapImage2:'second.png', snapRefWeight1:1, snapRefWeight2:1 };
function context() {
  const ctx = {
    CREATOR_ANIMA_NEGATIVE:'',
    resolveCreatorModel: (_,m)=>m,
    creatorSnapRefCountTag: ()=>'',
    creatorAppendSnapRefCount: p=>p,
    creatorAppendCameraText: p=>p,
    creatorNode: (class_type,inputs)=>({class_type,inputs}),
    creatorRef: (id,index=0)=>[String(id),index],
    creatorSeed: s=>s,
    parseCreatorSize: ()=>[1024,1024],
    alignCreatorSize: ()=>[1024,1024],
    creatorAnimaSize: ()=>[1024,1024],
    creatorAuraFlowShift: (model,clip,steps,cfg)=>({steps,cfg,sampler:'euler',scheduler:'simple',shift:3}),
    creatorFlowScheduler: (s,f)=>s||f||'simple',
    creatorSnapWeight: v=>v,
    findCreatorSnapRefAdapterSha256: ()=>'',
    creatorSnapRefAdapter: legacy
  };
  vm.createContext(ctx);
  vm.runInContext(['clampNumber','clampInt','creatorSnapRefMode','isCreatorSnapRefV3Adapter','assertCreatorSnapRefV3Duo','buildCreatorImageGraph'].map(n=>fn(main,n)).join('\n'),ctx);
  return ctx;
}
test('Anima v3 uses distinct dedicated refs in official Advanced node order, no third source', () => {
  const ctx = context();
  for (const mode of ['cs','char']) {
    const run = ctx.buildCreatorImageGraph({...shots,snapRefMode:mode,snapRefVersion:'v3',snapRefTwoCharacters:true,snapRefAdapter:adapter,uploadedSnapImage3:'legacy-do-not-use.png'}, 'CreatorHub/x');
    const graph = run.graph;
    const snap = graph['33'];
    assert.equal(snap.class_type, 'SnapRef');
    assert.equal(snap.inputs.adapter, adapter);
    assert.equal(snap.inputs.mode, mode);
    assert.equal(snap.inputs.two_characters, true);
    assert.equal(snap.inputs.multi_layout, 'separate');
    assert.equal(snap.inputs.use_batch, false);
    assert.equal(graph[snap.inputs.image[0]].inputs.image, 'first.png');
    assert.equal(graph[snap.inputs.image_2[0]].inputs.image, 'second.png');
    assert.equal(snap.inputs.image_3, undefined);
    assert.equal(graph['35'], undefined);
  }
});
test('Anima v3 duo fails closed on unavailable adapter, invalid mode, missing or duplicate references', () => {
  const ctx = context();
  for (const variation of [
    {snapRefAdapter:legacy}, {snapRefMode:'style'}, {snapRefMode:'mix'},
    {uploadedSnapImage2:''}, {uploadedSnapImage2:'first.png'}, {snapRefVersion:'legacy'},
    {modelName:'anima-turbo-v1.2.safetensors'}, {modelName:'anima-aesthetic-v1.1.safetensors'}
  ]) assert.throws(() => ctx.buildCreatorImageGraph({...shots,snapRefMode:'cs',snapRefVersion:'v3',snapRefTwoCharacters:true,snapRefAdapter:adapter,...variation}, 'CreatorHub/x'));
});
test('legacy and v3 single mode leave the optional duo field out without changing their graph route', () => {
  const ctx = context();
  const old = ctx.buildCreatorImageGraph({...shots,snapRefMode:'char',snapRefAdapter:legacy,uploadedSnapImage3:'third.png'}, 'CreatorHub/x');
  assert.equal(old.graph['33'].inputs.adapter, legacy);
  assert.equal(old.graph['33'].inputs.two_characters, undefined);
  assert.equal(old.graph['35'].inputs.image, 'third.png');
  const one = ctx.buildCreatorImageGraph({...shots,snapRefMode:'style',snapRefVersion:'v3',snapRefAdapter:adapter,uploadedSnapImage2:''}, 'CreatorHub/x');
  assert.equal(one.graph['33'].inputs.adapter, adapter);
  assert.equal(one.graph['33'].inputs.mode, 'style');
  assert.equal(one.graph['33'].inputs.two_characters, undefined);
});
test('renderer dual reference options never read old image slot 2 or 3 and do not become active in Style or Mix', () => {
  const inputs = { creatorAnimaSnapRefVersion:'v3', creatorAnimaSnapRefMode:'cs' };
  const ctx = vm.createContext({creatorInputValue:id=>inputs[id],creatorChecked:()=>true,state:{
    creatorAnimaSnapRefDuoImage1:'A.png',creatorAnimaSnapRefDuoImage2:'B.png',
    creatorAnimaSnapRefImage:'old1.png',creatorAnimaSnapRefImage2:'old2.png',creatorAnimaSnapRefImage3:'old3.png'
  }});
  vm.runInContext(fn(renderer,'creatorAnimaSnapRefV3Form'),ctx);
  const on = ctx.creatorAnimaSnapRefV3Form();
  assert.equal(on.twoCharacters,true);
  assert.equal(on.image1,'A.png');
  assert.equal(on.image2,'B.png');
  for (const mode of ['style','mix']) {
    inputs.creatorAnimaSnapRefMode = mode;
    assert.equal(ctx.creatorAnimaSnapRefV3Form().twoCharacters,false);
  }
  inputs.creatorAnimaSnapRefMode = 'cs';
  inputs.creatorAnimaSnapRefVersion = 'legacy';
  assert.equal(ctx.creatorAnimaSnapRefV3Form().twoCharacters,false);
  assert.match(html,/id="creatorAnimaSnapRefVersion"[\s\S]{0,220}<option value="legacy" selected/);
  assert.match(html,/id="creatorAnimaSnapRefTwoCharacters" type="checkbox"/);
});


test('SnapRef v3 accepts blank built-in model only when catalog default is present Base v1.0', () => {
  const file = 'anima-base-v1.0.safetensors';
  const turbo = 'anima-turbo-v1.2.safetensors';
  const catalog = {defaultModel:file, models:[{name:file,isDefault:true},{name:turbo}]};
  const ctx = vm.createContext({});
  vm.runInContext(fn(renderer, 'creatorSnapRefV3BaseChoice'), ctx);
  assert.equal(ctx.creatorSnapRefV3BaseChoice('',catalog),true);
  assert.equal(ctx.creatorSnapRefV3BaseChoice(file,catalog),true);
  assert.equal(ctx.creatorSnapRefV3BaseChoice(turbo,catalog),false);
  assert.equal(ctx.creatorSnapRefV3BaseChoice('',{...catalog,defaultModel:turbo}),false);
  assert.equal(ctx.creatorSnapRefV3BaseChoice('',{...catalog,models:[{name:turbo}]}),false);
  assert.equal(ctx.creatorSnapRefV3BaseChoice('',null),false);
  assert.match(main, /options\.modelName = resolveCreatorModel\(kind, options\.modelName, options\.mode\)/);
});
