const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
module.exports = async (win, outputDir) => {
  win.showInactive();
  const checks = await win.webContents.executeJavaScript(`(async () => {
    const saved = localStorage.getItem('gemma-studio-creator-form');
    try {
      state.creatorOpen = true; elements.creatorPage.hidden = false;
      elements.mainPanel.classList.add('creator-open');
      applyCreatorStatus({...state.creator, state:'running', ready:true, mossSupported:true, capabilities:{...state.creator.capabilities,moss:true}});
      setCreatorTab('moss');
      $('#creatorMossPrompt').value = 'A quiet forest, soft morning light';
      $('#creatorMossMemo').value = 'MOSS test memo';
      $('#creatorMossRandomSeed').checked = false;
      $('#creatorMossSeed').value = '42';
      const options = creatorGenerationOptions();
      saveCreatorForm(); $('#creatorMossPrompt').value = ''; restoreCreatorForm();
      const checks = {
        tab: state.creatorTab === 'moss',
        visible: !document.querySelector('[data-creator-panel="moss"]').hidden,
        ready: !elements.creatorGenerateButton.disabled,
        options: options.kind === 'moss' && options.seed === 42 && options.steps === 50 && options.cfg === 3 && options.shift === 5 && options.slg,
        persisted: $('#creatorMossPrompt').value === options.prompt && $('#creatorMossMemo').value === 'MOSS test memo',
        gallery: creatorPreviewItem([{kind:'qwen',name:'q.png'},{kind:'moss',name:'m.png'}], 'moss')?.name === 'm.png',
        chat: chatCreatorOptions('moss',{prompt:'forest'},'').kind === 'moss'
      };
      updateCreatorUsedSeed({kind:'moss',state:'complete',seed:42});
      checks.usedSeed = $('#creatorMossUsedSeed').textContent.includes('42');
      applyCreatorStatus({...state.creator,mossSupported:false});
      checks.unsupportedBlocked = elements.creatorGenerateButton.disabled;
      applyCreatorStatus({...state.creator,mossSupported:true,capabilities:{...state.creator.capabilities,moss:false}});
      checks.missingBlocked = elements.creatorGenerateButton.disabled;
      applyCreatorStatus({...state.creator,mossSupported:true,capabilities:{...state.creator.capabilities,moss:true}});
      setCreatorTab('qwen'); setCreatorTab('moss');
      checks.switchBack = !elements.creatorGenerateButton.disabled;
      $('#creatorMossMode').value='image';syncMossFields();
      state.creatorMossSourceImage=${JSON.stringify(path.join(outputDir,'../GemmaStudio_Data/Creator/ComfyUI/output/CreatorHub/MOSS_00002_.png'))};
      syncMossFields();
      $('#creatorMossSteps').value='23';$('#creatorMossCfg').value='4.5';$('#creatorMossSampler').value='heun';$('#creatorMossDenoise').value='.35';
      const i2i=creatorGenerationOptions();
      checks.imageSettings=i2i.mode==='image'&&i2i.steps===23&&i2i.cfg===4.5&&i2i.sampler==='heun'&&i2i.denoise===.35&&Boolean(i2i.sourceImage);
      $('#creatorMossMode').value='inpaint';syncMossFields();
      for(let n=0;n<50&&$('#mossInpaintCanvas').hidden;n++)await new Promise(r=>setTimeout(r,100));
      const c=$('#mossInpaintCanvas'),r=c.getBoundingClientRect();
      checks.maskCanvas=!c.hidden&&c.width>0;
      checks.emptyMaskRejected=false;
      try {window.MossInpaint.options();}catch{checks.emptyMaskRejected=true;}
      $('#creatorMossResetSettings').click();
      checks.reset=$('#creatorMossSteps').value==='50'&&$('#creatorMossCfg').value==='3';
      $('#creatorMossMode').value='image';syncMossFields();
      return checks;
    } finally {
      if (saved === null) localStorage.removeItem('gemma-studio-creator-form');
      else localStorage.setItem('gemma-studio-creator-form', saved);
    }
  })()`);
  await win.webContents.executeJavaScript("$('#creatorMossMode').value='inpaint';syncMossFields();$('#mossInpaintCanvas').scrollIntoView({block:'center'});void 0;");
  const point=await win.webContents.executeJavaScript("(()=>{const r=$('#mossInpaintCanvas').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()");
  win.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1});
  win.webContents.sendInputEvent({type:'mouseMove',x:point.x+30,y:point.y+20});
  win.webContents.sendInputEvent({type:'mouseUp',x:point.x+30,y:point.y+20,button:'left',clickCount:1});
  checks.paint=await win.webContents.executeJavaScript("Boolean(window.MossInpaint.options().maskDataUrl?.startsWith('data:image/png;base64,'))");
  checks.undo=await win.webContents.executeJavaScript("(()=>{$('#mossInpaintUndo').click();try{window.MossInpaint.options();return false}catch{return true}})()");
  await win.webContents.executeJavaScript("$('#creatorMossMode').value='image';syncMossFields();document.querySelector('[data-creator-panel=moss]').scrollIntoView();void 0;");
  await new Promise(resolve => setTimeout(resolve, 700));
  fs.writeFileSync(path.join(outputDir, 'moss-ui.png'), (await win.webContents.capturePage()).toPNG());
  fs.writeFileSync(path.join(outputDir, 'moss-ui.json'), JSON.stringify(checks,null,2));
  assert.ok(Object.values(checks).every(Boolean), JSON.stringify(checks));
  process.stdout.write('MOSS_UI_TEST='+JSON.stringify(checks)+'\n');
};
