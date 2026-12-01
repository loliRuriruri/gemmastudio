const fs = require('fs'), path = require('path'), assert = require('assert/strict');
module.exports = async (win, outputDir, api) => {
  const startup = await win.webContents.executeJavaScript(`({
    ready: window.__gemmaUiReady === true,
    estimates: ['creatorVideoEstimate', 'creatorRealEstimate', 'creatorAnimaEstimate', 'creatorComicEstimate'].every(id => document.getElementById(id)?.querySelector('strong')?.textContent),
    realAnchor: document.getElementById('creatorRealModeBar').nextElementSibling?.id
  })`);
  assert.ok(startup.ready && startup.estimates && startup.realAnchor === 'creatorRealEstimate', 'Startup estimates failed: ' + JSON.stringify(startup));
  win.webContents.setBackgroundThrottling(false);
  win.showInactive();
  const fixture = path.resolve(outputDir, '../../GemmaStudio_FineV4/Verification/Euler-Beta.png');
  const ui = await win.webContents.executeJavaScript(`(() => {
    state.creatorOpen = true;
    document.getElementById('creatorPage').hidden = false;
    document.getElementById('mainPanel').classList.add('creator-open');
    applyCreatorStatus({...state.creator, state:'running', ready:true, installed:true, capabilities:{realistic:true}, progress:100});
    setCreatorTab('real');
    const visible = id => Boolean(document.getElementById(id)?.getBoundingClientRect().height > 0);
    const defaults = creatorGenerationOptions();
    const clean = defaults.mode === 'text' && defaults.steps === 10 && defaults.cfg === 1 && defaults.size === '832x1216' && !defaults.useTextFusionLora;
    const legacyHidden = visible('creatorRealModeBar') && !visible('creatorRealSourceRow') && !visible('creatorHiresFixButton');
    document.getElementById('creatorRealSampler').value = 'er_sde';
    const combined = 'A studio photograph. a red ceramic mug on a wooden table. soft natural window light';
    const legacy = JSON.parse(localStorage.getItem('gemma-studio-creator-form') || '{}');
    Object.assign(legacy, {creatorRealSampler:'er_sde', finePrePrompt:'A studio photograph', creatorRealPrompt:'a red ceramic mug on a wooden table', finePostPrompt:'soft natural window light'});
    localStorage.setItem('gemma-studio-creator-form', JSON.stringify(legacy));
    restoreCreatorForm();
    restoreCreatorForm();
    const saved = creatorGenerationOptions();
    const persisted = JSON.parse(localStorage.getItem('gemma-studio-creator-form'));
    const restored = saved.sampler === 'er_sde' && saved.prompt === combined && !('finePrePrompt' in persisted) && !('finePostPrompt' in persisted) && !document.getElementById('finePrePrompt') && !document.getElementById('finePostPrompt');
    elements.creatorRealMode.value = 'reference';
    state.creatorRealSourceImage = ${JSON.stringify(fixture)};
    syncCreatorImageModeFields('real');
    saveCreatorForm();
    restoreCreatorForm();
    const imageOptions = creatorGenerationOptions();
    const noI2I = !document.getElementById('creatorRealDenoise') && !Array.from(elements.creatorRealMode.options).some(o=>o.value==='image');
    const imageModeReady = noI2I && visible('creatorRealSourceRow') && visible('fineReferenceStrengthField') && visible('creatorRealPrompt') && imageOptions.mode === 'reference' && imageOptions.sourceImage === ${JSON.stringify(fixture)} && !visible('creatorRealEditMethodField');
    document.getElementById('fineUseReference').checked = false;
    document.getElementById('fineUseReference').dispatchEvent(new Event('change'));
    const offReady = creatorGenerationOptions().mode === 'text' && elements.creatorRealSourceRow.hidden;
    document.getElementById('fineUseReference').checked = true;
    document.getElementById('fineUseReference').dispatchEvent(new Event('change'));
    return {offReady,clean, legacyHidden, restored, imageModeReady, saved, formVisible: visible('creatorRealSampler') && visible('creatorRealPrompt')};
  })()`);
  assert.ok(ui.offReady && ui.imageModeReady && ui.clean && ui.legacyHidden && ui.restored && ui.formVisible, JSON.stringify(ui));
  for (const sampler of ['euler','er_sde']) {
    const built = api.build({...ui.saved,sampler,seed:42,randomSeed:false},'FineV4Test');
    assert.equal(built.graph['7'].inputs.scheduler,sampler==='euler'?'beta':'simple');
    assert.equal(built.graph['7'].inputs.denoise,1);
    assert.equal(built.graph['1'].inputs.unet_name,'fineV4INT8NVFP4BF16_v4_fp8.safetensors');
    assert.ok(!Object.values(built.graph).some(n=>/Lora|Edit|VAEEncode/.test(n.class_type)));
  }
  await win.webContents.executeJavaScript(`(() => {
    const input=document.createElement('input'); input.type='file'; input.id='r2iDropFixture'; input.hidden=true; document.body.appendChild(input);
  })()`);
  win.webContents.debugger.attach('1.3');
  try {
    const {root}=await win.webContents.debugger.sendCommand('DOM.getDocument');
    const {nodeId}=await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'#r2iDropFixture'});
    await win.webContents.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files:[fixture]});
  } finally {win.webContents.debugger.detach();}
  const drop=await win.webContents.executeJavaScript(`(() => {
    const before=state.attachments.length;
    elements.creatorRealMode.value='text'; state.creatorRealSourceImage=''; syncCreatorImageModeFields('real');
    const transfer=new DataTransfer(); transfer.items.add(document.getElementById('r2iDropFixture').files[0]);
    document.dispatchEvent(new DragEvent('dragenter',{dataTransfer:transfer,bubbles:true}));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true}));
    document.getElementById('r2iDropFixture').remove();
    const saved=JSON.parse(localStorage.getItem('gemma-studio-creator-form'));
    delete saved.fineV4R2IVersion; delete saved.fineV4IntegrationVersion; delete saved.fineReferenceStrength; saved.creatorRealMode='image'; saved.creatorRealDenoise='0.1';
    localStorage.setItem('gemma-studio-creator-form',JSON.stringify(saved));
    restoreCreatorForm(); restoreCreatorForm();
    return {mode:creatorGenerationOptions().mode,source:state.creatorRealSourceImage,checked:document.getElementById('fineUseReference').checked,noLlm:state.attachments.length===before && elements.fileDropOverlay.hidden,strength:creatorGenerationOptions().referenceStrength};
  })()`);
  assert.equal(drop.mode,'reference'); assert.equal(drop.source,fixture); assert.ok(drop.checked && drop.noLlm); assert.equal(drop.strength,0.85);
  console.log('FINEV4_R2I_DROP_MIGRATION='+JSON.stringify(drop));
  await new Promise(resolve=>setTimeout(resolve,400));
  const previewLoaded = await win.webContents.executeJavaScript("document.querySelector('#creatorRealSourcePreview img').naturalWidth > 0");
  assert.ok(previewLoaded, 'Source image preview must load');
  const appearancePreview = await win.webContents.executeJavaScript(`(() => {
    const preview=document.getElementById('fineCropPreview');
    document.getElementById('fineCropX').value='20'; document.getElementById('fineCropW').value='60'; saveCreatorForm(); restoreCreatorForm();
    const restored=creatorGenerationOptions().referenceCrop.x===20 && creatorGenerationOptions().referenceCrop.width===60;
    document.getElementById('fineCropUpper').click();
    return !preview.hidden && preview.width>0 && restored && creatorGenerationOptions().referenceMethod==='appearance';
  })()`);
  assert.ok(appearancePreview, 'Appearance preview and crop persistence');
  fs.writeFileSync(path.join(outputDir,'finev4-ui.png'),(await win.webContents.capturePage()).toPNG());
  await win.webContents.executeJavaScript("document.getElementById('fineAppearancePanel').scrollIntoView({block:'start'})");
  await new Promise(resolve=>setTimeout(resolve,500));
  fs.writeFileSync(path.join(outputDir,'finev4-appearance-ui.png'),(await win.webContents.capturePage()).toPNG());
  console.log('FINEV4_UI_TEST='+JSON.stringify(ui));
  if (process.argv.includes('--finev4-edit-render')) await require('./finev4-edit-selftest')(win, outputDir, api);
  if (process.argv.includes('--finev4-inpaint-render')) await require('./finev4-inpaint-selftest')(win, outputDir, api, fixture);
  if (process.argv.includes('--finev4-engine-check') || process.argv.includes('--finev4-render') || process.argv.includes('--finev4-r2i-render')) {
    try {
      const status=await api.start();
      if(status.error) throw Error(status.error);
      if (process.argv.includes('--finev4-engine-check')) {
        const info=await (await fetch(api.url + '/object_info/KGTextEncodeKreaImageReferencesV10')).json();
        assert.ok(info.KGTextEncodeKreaImageReferencesV10);
        const cropInfo=await (await fetch(api.url + '/object_info/FineV4ReferenceCrop')).json(); assert.ok(cropInfo.FineV4ReferenceCrop);
        for (const type of ['LanPaint_KSampler','FineV4InpaintPrepare','FineV4InpaintComposite','Krea2EditModelPatch','GemmaAnimaIPAdapterApply','GemmaH3SaveConditioning']) { const nodes = await (await fetch(api.url + '/object_info/' + type)).json(); assert.ok(nodes[type], type); }
        fs.writeFileSync(path.join(outputDir,'engine-check-passed.json'), JSON.stringify({url:api.url, reference:true,inpaint:true,edit:true,anima:true,video:true}));
        console.log('FINEV4_PACKAGED_REFERENCE_ENGINE=passed');
      } else if (process.argv.includes('--finev4-r2i-render')) {
        const common = {...ui.saved, sampler:'euler',seed:42,randomSeed:false};
        const source = process.env.FINEV4_REFERENCE_TEST_SOURCE ? {ok:true,item:{path:process.env.FINEV4_REFERENCE_TEST_SOURCE}} : await api.generate({...common, mode:'text', prompt:'A realistic full body photograph of an adult woman with short auburn bob hair, round black eyeglasses, a mustard yellow jacket, navy blue trousers and white sneakers. Standing upright with both arms down, facing the camera in a plain gray studio. Natural skin texture, soft light.',outputDir:path.join(outputDir,'r2i-source')});
        assert.ok(source.ok);
        console.log('FINEV4_R2I_SOURCE='+JSON.stringify(source));
        const prompt = 'A realistic full body photograph of the same adult woman, fully clothed in a jacket, long trousers and sneakers, sitting sideways on a wooden park bench, legs crossed, holding a closed book in both hands, leafy green park in daylight. Keep her facial features, hairstyle, glasses and clothing. Natural skin texture, sharp focus.';
        for (const [referenceStrength, sampler, referenceMethod, referenceCrop, label] of (process.argv.includes('--appearance-compare') ? [[0.85,'euler','whole',undefined,'whole'],[0.85,'euler','appearance',{x:15,y:0,width:70,height:65},'upper'],[0.85,'euler','appearance',{x:25,y:0,width:50,height:35},'face']] : [[0,'euler','whole'], [0.6,'euler','whole'], [0.85,'euler','whole'], [0.85,'er_sde','whole']])) {
          const started=Date.now();
          const result=await api.generate({...common,sampler,referenceMethod,referenceCrop,mode:'reference',sourceImage:source.item.path,prompt,referenceStrength,outputDir:path.join(outputDir,label || 'r2i-'+sampler+'-'+referenceStrength)});
          assert.ok(result.ok);
          console.log('FINEV4_R2I_RENDER='+JSON.stringify({referenceStrength,sampler,referenceMethod,referenceCrop,label,elapsedMs:Date.now()-started,...result}));
        }
      } else for (const sampler of ['euler','er_sde']) {
        console.log('FINEV4_RENDER_START='+sampler);
        const result=await api.generate({...ui.saved,sampler,seed:42,randomSeed:false,outputDir:path.join(outputDir,'render')});
        if (!result.ok) throw Error('Render did not complete');
        console.log('FINEV4_RENDER='+JSON.stringify({sampler,...result}));
      }
    } finally {await api.stop();}
  }
};
