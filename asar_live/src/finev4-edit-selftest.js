const fs=require('fs'),path=require('path'),assert=require('assert/strict');
module.exports=async(win,outputDir,api)=>{
  const source=path.resolve(outputDir,'../../GemmaStudio_FineV4/Verification/R2I-Source.png');
  const options=await win.webContents.executeJavaScript(`(()=>{
    elements.creatorRealMode.value='edit'; state.creatorRealSourceImage=${JSON.stringify(source)};
    document.getElementById('fineEditFidelity').value='1';document.getElementById('fineEditGrounding').value='1024';
    syncCreatorImageModeFields('real');saveCreatorForm();restoreCreatorForm();
    if(elements.creatorRealMode.value!=='edit'||document.getElementById('fineEditPanel').hidden||!document.getElementById('fineInpaintPanel').hidden||!document.getElementById('fineAppearancePanel').hidden)throw Error('Edit mode visibility/persistence');
    return {...creatorGenerationOptions(),steps:8,seed:42,randomSeed:false,prompt:'Create a realistic full body photograph of this same adult woman sitting sideways on a wooden park bench with her legs crossed, holding a closed book in both hands. Preserve her facial features, short auburn bob hairstyle, round black glasses, mustard yellow jacket, navy trousers and white sneakers. She is fully clothed. Leafy green park in daylight.'};
  })()`);
  assert.equal(options.editFidelity,1);assert.equal(options.editGrounding,1024);
  await win.webContents.executeJavaScript(`(()=>{const input=document.createElement('input');input.type='file';input.id='editDropFixture';input.hidden=true;document.body.appendChild(input);})()`);
  win.webContents.debugger.attach('1.3');
  try {
    const {root}=await win.webContents.debugger.sendCommand('DOM.getDocument');
    const {nodeId}=await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'#editDropFixture'});
    await win.webContents.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files:[source]});
  }finally{win.webContents.debugger.detach();}
  assert.ok(await win.webContents.executeJavaScript(`(()=>{
    const before=state.attachments.length,t=new DataTransfer();t.items.add(document.getElementById('editDropFixture').files[0]);
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:t,bubbles:true}));document.getElementById('editDropFixture').remove();
    document.getElementById('fineEditFidelity').value='4';document.getElementById('fineEditGrounding').value='512';saveCreatorForm();restoreCreatorForm();
    const o=creatorGenerationOptions(),ok=o.mode==='edit'&&o.editFidelity===4&&o.editGrounding===512&&state.attachments.length===before;
    document.getElementById('fineEditFidelity').value='1';document.getElementById('fineEditGrounding').value='1024';saveCreatorForm();return ok;
  })()`),'Edit file drop isolation and settings persistence');
  await win.webContents.executeJavaScript(`document.getElementById('fineEditPanel').scrollIntoView({block:'center'})`);
  await new Promise(r=>setTimeout(r,500));
  fs.writeFileSync(path.join(outputDir,'finev4-edit-ui.png'),(await win.webContents.capturePage()).toPNG());
  try{
    const status=await api.start();if(status.error)throw Error(status.error);
    const start=Date.now();const result=await api.generate({...options,outputDir:path.join(outputDir,'edit-result')});assert.ok(result.ok);
    const report={elapsedMs:Date.now()-start,source,options:{...options,sourceImage:source},...result};
    fs.writeFileSync(path.join(outputDir,'edit-result.json'),JSON.stringify(report,null,2));console.log('FINEV4_EDIT_RENDER='+JSON.stringify(report));
  }finally{await api.stop();}
};
