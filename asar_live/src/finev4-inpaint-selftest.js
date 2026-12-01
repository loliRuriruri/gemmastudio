const fs=require('fs'),path=require('path'),assert=require('assert/strict');
module.exports=async(win,outputDir,api,fixture)=>{
  await win.webContents.executeJavaScript(`elements.creatorRealMode.value='inpaint'; syncCreatorImageModeFields('real'); document.getElementById('fineInpaintCanvas').scrollIntoView({block:'center'});`);
  await new Promise(r=>setTimeout(r,500));
  const empty=await win.webContents.executeJavaScript(`(()=>{try{FineV4Inpaint.options();return false;}catch(e){return e.message.includes('칠해');}})()`);
  assert.ok(empty,'Empty masks must be rejected');
  // Exercise real pointer handlers, including undo and erase, without a test-only mask API.
  win.webContents.debugger.attach('1.3');
  try {
    await win.webContents.executeJavaScript(`document.getElementById('fineInpaintBrush').value=300`);
    const rect=await win.webContents.executeJavaScript(`(()=>{const r=document.getElementById('fineInpaintCanvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()`);
    const point={x:rect.x+rect.w*.46,y:rect.y+rect.h*.66};
    for(const type of ['mousePressed','mouseReleased']) await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    await win.webContents.executeJavaScript(`document.getElementById('fineInpaintUndo').click()`);
    assert.ok(await win.webContents.executeJavaScript(`(()=>{try{FineV4Inpaint.options();return false;}catch{return true;}})()`));
    for(const type of ['mousePressed','mouseReleased']) await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    await win.webContents.executeJavaScript(`document.getElementById('fineInpaintTool').value='erase'`);
    for(const type of ['mousePressed','mouseReleased']) await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    assert.ok(await win.webContents.executeJavaScript(`(()=>{try{FineV4Inpaint.options();return false;}catch{return true;}})()`),'Erase clears painted area');
    await win.webContents.executeJavaScript(`document.getElementById('fineInpaintUndo').click();document.getElementById('fineInpaintTool').value='paint'`);
  } finally {win.webContents.debugger.detach();}
  const options=await win.webContents.executeJavaScript(`({...creatorGenerationOptions(),prompt:'A red ceramic mug with a large white five-pointed star painted on its front, on a wooden table in natural window light. Photorealistic.',steps:8,seed:42,randomSeed:false})`);
  assert.equal(options.mode,'inpaint');assert.ok(options.maskDataUrl);
  fs.writeFileSync(path.join(outputDir,'inpaint-mask.png'),Buffer.from(options.maskDataUrl.split(',')[1],'base64'));
  fs.writeFileSync(path.join(outputDir,'finev4-inpaint-ui.png'),(await win.webContents.capturePage()).toPNG());
  await win.webContents.executeJavaScript(`document.getElementById('creatorRealMode').scrollIntoView({block:'start'})`);
  await new Promise(r=>setTimeout(r,400));
  fs.writeFileSync(path.join(outputDir,'finev4-inpaint-controls.png'),(await win.webContents.capturePage()).toPNG());
  assert.ok(await win.webContents.executeJavaScript(`(()=>{document.getElementById('fineClearReference').click();try{FineV4Inpaint.options();return false;}catch{return document.getElementById('fineInpaintCanvas').hidden;}})()`),'Removing source invalidates mask');
  try {
    const status=await api.start();if(status.error)throw Error(status.error);
    for(const type of ['LanPaint_KSampler','FineV4InpaintPrepare','FineV4InpaintComposite']) {
      const info=await(await fetch(api.url + '/object_info/'+type)).json();assert.ok(info[type],type);
    }
    const started=Date.now();
    const result=await api.generate({...options,sourceImage:fixture,outputDir:path.join(outputDir,'inpaint-result')});
    assert.ok(result.ok);fs.writeFileSync(path.join(outputDir,'inpaint-result.json'),JSON.stringify({source:fixture,elapsedMs:Date.now()-started,...result},null,2));
    console.log('FINEV4_INPAINT_RENDER='+JSON.stringify(result));
  }finally{await api.stop();}
};
