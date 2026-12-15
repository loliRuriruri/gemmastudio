'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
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
    AnimaCameraAngle: require(path.join(__dirname, '../../src/anima-camera-angle.js')),
    CREATOR_ANIMA_NEGATIVE:'',
    resolveCreatorModel: (_,m)=>m === 'anima-turbo-v1.1.safetensors' ? 'anima-turbo-v1.2.safetensors' : m,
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
  vm.runInContext(['clampNumber','clampInt','creatorSnapRefMode','isCreatorSnapRefV3Adapter','isCreatorSnapRefV3Model','assertCreatorSnapRefV3Duo','creatorSnapRefV3MixPlan','buildCreatorSnapRefV3Mix','buildCreatorImageGraph'].map(n=>fn(main,n)).join('\n'),ctx);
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
    {snapRefAdapter:legacy}, {snapRefMode:'style'},
    {uploadedSnapImage2:''}, {uploadedSnapImage2:'first.png'}, {snapRefVersion:'legacy'},
    {modelName:'anima-turbo-v1.1.safetensors'}, {modelName:'anima-turbo-v1.3.safetensors'}, {modelName:'anima-aesthetic-v1.1.safetensors'}
  ]) assert.throws(() => ctx.buildCreatorImageGraph({...shots,snapRefMode:'cs',snapRefVersion:'v3',snapRefTwoCharacters:true,snapRefAdapter:adapter,...variation}, 'CreatorHub/x'));
});
test('v3 Advanced duo explicitly accepts the two verified Anima Turbo checkpoints', () => {
  const ctx = context();
  for (const modelName of ['anima-turbo-v1.2.safetensors','anima-turbo-v1.2b.safetensors']) {
    const {graph} = ctx.buildCreatorImageGraph({...shots,modelName,steps:8,cfg:1,snapRefMode:'cs',snapRefVersion:'v3',snapRefTwoCharacters:true,snapRefAdapter:adapter}, 'CreatorHub/x');
    assert.equal(graph['1'].inputs.unet_name,modelName);
    assert.equal(graph['33'].inputs.two_characters,true);
  }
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
test('renderer dual reference options never read old image slot 2 or 3 and are active in Mix but not Style', () => {
  const inputs = { creatorAnimaSnapRefMode:'cs' };
  const ctx = vm.createContext({creatorInputValue:id=>inputs[id],creatorChecked:()=>true,state:{
    creatorAnimaSnapRefDuoImage1:'A.png',creatorAnimaSnapRefDuoImage2:'B.png',
    creatorAnimaSnapRefImage:'old1.png',creatorAnimaSnapRefImage2:'old2.png',creatorAnimaSnapRefImage3:'old3.png'
  }});
  vm.runInContext(fn(renderer,'creatorAnimaSnapRefV3Form'),ctx);
  const on = ctx.creatorAnimaSnapRefV3Form();
  assert.equal(on.twoCharacters,true);
  assert.equal(on.image1,'A.png');
  assert.equal(on.image2,'B.png');
  inputs.creatorAnimaSnapRefMode = 'style';
  assert.equal(ctx.creatorAnimaSnapRefV3Form().twoCharacters,false);
  inputs.creatorAnimaSnapRefMode = 'mix';
  assert.equal(ctx.creatorAnimaSnapRefV3Form().twoCharacters,true);
  assert.equal(ctx.creatorAnimaSnapRefV3Form().mix,true);
  assert.doesNotMatch(html,/id="creatorAnimaSnapRefVersion"/);
  assert.match(html,/id="creatorPickAnimaSnapRefMixStyle"/);
  assert.match(html,/id="creatorAnimaSnapRefTwoCharacters" type="checkbox"/);
});


test('SnapRef v3 accepts blank built-in model only when catalog default is present Base v1.0', () => {
  const file = 'anima-base-v1.0.safetensors';
  const turbo = 'anima-turbo-v1.2.safetensors';
  const turboB = 'anima-turbo-v1.2b.safetensors';
  const unsupported = ['anima-aesthetic-v1.1.safetensors','anima-turbo-v1.1.safetensors','anima-turbo-v1.3.safetensors'];
  const catalog = {defaultModel:file, models:[{name:file,isDefault:true},...([turbo,turboB,...unsupported].map(name=>({name})))]};
  const ctx = vm.createContext({});
  vm.runInContext(fn(renderer, 'creatorSnapRefV3ModelChoice'), ctx);
  assert.equal(ctx.creatorSnapRefV3ModelChoice('',catalog),true);
  assert.equal(ctx.creatorSnapRefV3ModelChoice(file,catalog),true);
  assert.equal(ctx.creatorSnapRefV3ModelChoice(turbo,catalog),true);
  assert.equal(ctx.creatorSnapRefV3ModelChoice(turboB,catalog),true);
  assert.equal(ctx.creatorSnapRefV3ModelChoice(turboB,{...catalog,models:[{name:file}]}),false);
  for (const name of unsupported) assert.equal(ctx.creatorSnapRefV3ModelChoice(name,catalog),false);
  assert.equal(ctx.creatorSnapRefV3ModelChoice('',{...catalog,defaultModel:turbo}),false);
  assert.equal(ctx.creatorSnapRefV3ModelChoice('',{...catalog,models:[{name:turbo}]}),false);
  assert.equal(ctx.creatorSnapRefV3ModelChoice('',null),false);
  assert.match(main, /options\.modelName = resolveCreatorModel\(kind, options\.modelName, options\.mode\)/);
});


test('v3 Mix wires exact sockets while keeping character and style roles distinct', () => {
  const ctx = context();
  const v3 = { ...shots, snapRefVersion:'v3', snapRefMode:'mix', snapRefAdapter:adapter, uploadedSnapMixStyle:'art.png',
    snapRefMixCharacterMode:'Character & Style', snapRefMixCharacterStrength:.6, snapRefMixStyleStrength:1.4, snapRefFidelity:.8 };
  const single = ctx.buildCreatorImageGraph(v3,'CreatorHub/x').graph;
  assert.equal(single[33].class_type,'SnapRefMixSockets');
  assert.equal(single[33].inputs.adapter,adapter);
  assert.equal(single[single[33].inputs.character[0]].inputs.image,'first.png');
  assert.equal(single[single[33].inputs.style[0]].inputs.image,'art.png');
  assert.equal(single[33].inputs.character_mode,'Character & Style');
  assert.equal(single[33].inputs.character_strength,.6);
  assert.equal(single[33].inputs.style_strength,1.4);
  assert.equal(single[33].inputs.fidelity,.8);
  assert.equal(single[33].inputs.character_2,undefined);
  assert.equal(single[33].inputs.two_characters,undefined);
  const duo = ctx.buildCreatorImageGraph({...v3,snapRefTwoCharacters:true, uploadedSnapImage3:'legacy-third.png'},'CreatorHub/x').graph;
  const n=duo[33].inputs;
  assert.equal(n.two_characters,true);
  assert.equal(duo[n.character_2[0]].inputs.image,'second.png');
  assert.equal(duo[n.style[0]].inputs.image,'art.png');
  assert.equal(n.style_2,undefined);
  assert.equal(n.image_3,undefined);
  assert.equal(n.mix_roles,undefined);
  assert.ok(!JSON.stringify(duo).includes('legacy-third.png'));
  const duoNoStyle = ctx.buildCreatorImageGraph({...v3,snapRefTwoCharacters:true, uploadedSnapMixStyle:''},'CreatorHub/x').graph;
  assert.equal(duoNoStyle[33].inputs.style,undefined);
  assert.throws(()=>ctx.buildCreatorImageGraph({...v3,uploadedSnapMixStyle:''},'CreatorHub/x'));
  assert.throws(()=>ctx.buildCreatorImageGraph({...v3,uploadedSnapMixStyle:'first.png'},'CreatorHub/x'));
  assert.throws(()=>ctx.buildCreatorImageGraph({...v3,snapRefTwoCharacters:true,uploadedSnapImage2:''},'CreatorHub/x'));
  assert.throws(()=>ctx.buildCreatorImageGraph({...v3,snapRefMixCharacterStrength:0},'CreatorHub/x'));
});
test('frozen fixed-seed v2s Advanced and Mix retain baseline graph hashes', () => {
  const ctx = context();
  const expected = {
    char:'61644d4b042e5b9f6b588f96f1181e266ceb282589f7f8db2f6bfa2095c37901',
    mix:'8032d0f1befd4e9a48e30b3f2de5bf6f8db880577e9643285c77397a6ba4ce9d'
  };
  for (const mode of ['char','mix']) {
    const base={...shots,snapRefMode:mode,snapRefAdapter:legacy,uploadedSnapImage3:'third.png',
      uploadedSnapMixSlots:[{uploadedName:'first.png',role:'char',strength:1},{uploadedName:'style.png',role:'style',strength:.75}],snapRefFidelity:.9};
    const output=ctx.buildCreatorImageGraph(base,'CreatorHub/x');
    assert.equal(crypto.createHash('sha256').update(JSON.stringify(output.graph)).digest('hex'),expected[mode]);
  }
});


test('Mix inspector trusts observed node revisions and current preset notice describes v3', () => {
  const inspector = renderer.slice(renderer.indexOf('const snapNodeText ='), renderer.indexOf('const snapMixStyleBlockText ='));
  assert.match(inspector,/snapRuntime\.revision/);
  assert.doesNotMatch(inspector,/SNAPREF_UPSTREAM_NODE_REVISION|v2s 전용/);
  const notice = renderer.match(/notices\.push\('Anima SnapRef Mix[^\r\n]+/u)?.[0] || '';
  assert.match(notice,/SnapRef Mix는 v3/u);
  assert.doesNotMatch(notice,/v2s/u);
});
test('unified v3 Mix digest uses explicit role images, ignores legacy arrays, changes when roles change', () => {
  const ctx = vm.createContext({state:{creatorAnimaSnapRefMixMeta:{}},window:{PromptContract:{browserHash:value=>value}},creatorInputValue:()=>''});
  vm.runInContext(['creatorAnimaSnapRefV3MixSlots','computeAnimaSnapRefDigest'].map(n=>fn(renderer,n)).join('\n'),ctx);
  const options={snapRefVersion:'v3',snapRefTwoCharacters:true,snapRefImage:'A.png',snapRefImage2:'B.png',
    snapRefMixStyleImage:'S.png',snapRefMixCharacterStrength:1,snapRefMixStyleStrength:1};
  const digest=ctx.computeAnimaSnapRefDigest('anima',options,[{path:'HIDDEN-OLD.png',role:'style',strength:1}],'mix');
  assert.doesNotMatch(digest,/HIDDEN-OLD/);
  const parsed=JSON.parse(digest);
  assert.equal(parsed.version,'v3');
  assert.equal(parsed.twoCharacters,true);
  assert.deepEqual(parsed.parts.map(p=>[p.p,p.r]),[['A.png','char'],['B.png','char'],['S.png','style']]);
  assert.equal(ctx.computeAnimaSnapRefDigest('anima',{...options,snapRefMixStyleStrength:.5},[],'mix'),digest);
  assert.notEqual(ctx.computeAnimaSnapRefDigest('anima',{...options,snapRefMixStyleStrength:0},[],'mix'),digest);
  assert.notEqual(ctx.computeAnimaSnapRefDigest('anima',{...options,snapRefMixCharacterMode:'Character & Style'},[],'mix'),digest);
});
