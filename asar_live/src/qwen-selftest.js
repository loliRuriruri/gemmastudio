const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
module.exports = async (win, outputDir) => {
  win.showInactive();
  const fixture = path.join(outputDir, 'qwen-source-preview.png');
  fs.writeFileSync(fixture, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL+WQAAAABJRU5ErkJggg==','base64'));
  fs.copyFileSync(fixture, fixture + '.second.png');
  const result = await win.webContents.executeJavaScript(`(async () => {
    state.creatorOpen = true;
    elements.creatorPage.hidden = false;
    elements.mainPanel.classList.add('creator-open');
    state.models.features = ['qwen'].map(id=>({id,ready:true}));
    applyCreatorStatus({...state.creator, state:'running', ready:true, qwenSupported:true, capabilities:{...state.creator.capabilities,qwen:true}});
    setCreatorTab('qwen');
    const canGenerate = !elements.creatorGenerateButton.disabled;
    $('#creatorQwenMode').value = 'image'; syncQwenFields();
    state.creatorQwenSourceImage = ${JSON.stringify(fixture)};
    syncQwenFields();
    const preview = $('#creatorQwenSourcePreview img');
    await new Promise((resolve,reject) => {
      if (preview.complete && preview.naturalWidth) return resolve();
      const timer=setTimeout(()=>reject(new Error('Preview failed to load')),5000);
      preview.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});
    });
    $('#creatorQwenPrompt').value = '배경을 눈 덮인 산으로 변경';
    const options = creatorGenerationOptions();
    saveCreatorForm();
    const checks = {
      tab:state.creatorTab === 'qwen',
      canGenerate,
      panel:document.querySelector('[data-creator-panel="qwen"]').getBoundingClientRect().height > 0,
      editor:document.querySelector('[data-creator-panel="qwen"]').parentElement.classList.contains('creator-editor'),
      edit:options.kind === 'qwen' && options.mode === 'image' && options.sourceImage === ${JSON.stringify(fixture)},
      preview:!$('#creatorQwenSourcePreview').hidden && preview.naturalWidth > 0,
      source:!$('#creatorQwenSourceRow').hidden,
      chat:chatCreatorOptions('qwen',{prompt:'edit'},'', 'test.png').mode === 'image',
      editRoute:detectCreatorEditCommand('배경을 바꿔줘', [{path:'source.png',name:'source.png',type:'image'}], 'qwen')?.kind === 'qwen',
      noEditWithoutSource:detectCreatorEditCommand('배경을 바꿔줘', [], 'qwen') === null,
      gallery:creatorPreviewItem([{kind:'qwen',name:'q.png'}], 'qwen')?.name === 'q.png'
    };
    $('#creatorQwenMode').value = 'text'; syncQwenFields();
    checks.text = $('#creatorQwenSourceRow').hidden && !$('#creatorQwenSize').disabled;
    preview.click();
    checks.zoom = !elements.creatorLightbox.hidden;
    closeCreatorLightbox();
    $('#creatorClearQwenImageButton').click();
    checks.clear = !state.creatorQwenSourceImage && $('#creatorQwenSourcePreview').hidden && !preview.hasAttribute('src');
    state.models.features = ['qwen'].map(id=>({id,label:id,ready:false}));
    state.creator.capabilities.qwen=false;
    syncQwenReadiness();
    if (deploymentUi) {
    checks.setupButton = !elements.creatorGenerateButton.disabled && elements.creatorGenerateButton.textContent.includes('모델 준비하기');
    await startCreatorGeneration();
    checks.setupClick = elements.settingsDialog.open && $('#modelDownloadSection').getBoundingClientRect().height > 0;
    checks.setupSelection = $$('#modelFeatureList input:checked:not(:disabled)').map(input=>input.value).sort().join(',') === 'qwen';
    elements.settingsDialog.close();
    } else {
      checks.downloadHidden = ['modelDownloadHeaderButton','creatorQwenSetup','modelDownloadSection'].every(id => getComputedStyle(document.getElementById(id)).display === 'none');
      checks.noDownloadAction = elements.creatorGenerateButton.disabled && !elements.creatorGenerateButton.textContent.includes('모델 준비하기');
      await openQwenModelSetup();
      checks.noDownloadDialog = !elements.settingsDialog.open;
    }
    state.models.features = ['qwen'].map(id=>({id,ready:true}));
    state.creator.capabilities.qwen=true; state.creator.state='running'; state.creator.qwenSupported=true;
    $('#creatorQwenMode').value='image'; state.creatorQwenSourceImage=${JSON.stringify(fixture)}; syncQwenFields();
    checks.generateReady = !elements.creatorGenerateButton.disabled && elements.creatorGenerateButton.textContent.includes('생성하기');
    $('#creatorQwenMode').value='composite';
    state.creatorQwenCompositeImages=[];
    addQwenCompositeImages([${JSON.stringify(fixture)}, ${JSON.stringify(fixture)} + '.second.png']);
    checks.compositePanel = !$('#creatorQwenComposite').hidden && $('#creatorQwenSize').disabled;
    checks.compositeOptions = creatorGenerationOptions().sourceImages.length === 2 && creatorGenerationOptions().mode === 'composite';
    checks.compositeCards = $('#creatorQwenCompositeList').children.length === 2;
    $('#creatorQwenClothingScope').value='upper';
    $('#creatorQwenClothingPrompt').click();
    checks.clothingOptionsVisible = !$('#creatorQwenClothingOptions').hidden;
    checks.clothingSelected = $('#creatorQwenClothingPrompt').getAttribute('aria-pressed') === 'true';
    const presetCards = [...$('.qwen-preset-grid').children].map(el => el.getBoundingClientRect());
    checks.uniformPresetCards = presetCards.length === 9 && presetCards.every(rect => Math.abs(rect.width-presetCards[0].width)<1 && Math.abs(rect.height-presetCards[0].height)<1);
    checks.clothingPrompt = creatorGenerationOptions().prompt.includes('<image1>') && creatorGenerationOptions().prompt.includes('<image2>') && creatorGenerationOptions().prompt.includes('Keep the lower-body clothing unchanged');
    checks.clothingScope = qwenClothingPrompt('lower').includes('Keep the upper-body clothing unchanged') && qwenClothingPrompt('outfit').includes('outfit shown');
    saveCreatorForm(); $('#creatorQwenPrompt').value=''; restoreCreatorForm();
    checks.clothingPersisted = $('#creatorQwenPrompt').value.includes('<image2>');
    checks.presetButtons = $$('[data-qwen-preset]').length === 8;
    for (const button of $$('[data-qwen-preset]')) {
      button.click();
      checks['preset_' + button.dataset.qwenPreset] = $('#creatorQwenPrompt').value === qwenCompositePresetPrompt(button.dataset.qwenPreset) && $('#creatorQwenPrompt').value.includes('Use <image1> as the base image');
    }
    checks.clothingOptionsHidden = $('#creatorQwenClothingOptions').hidden;
    checks.allPresetsVisible = !$('.qwen-preset-more') && $$('.qwen-preset-grid button').every(button => button.getBoundingClientRect().height > 0);
    checks.noCheckerboard = getComputedStyle($('#creatorQwenCompositeList img')).backgroundImage === 'none';
    checks.baseRole = $('#creatorQwenCompositeList .qwen-image-role').textContent === '1번 · 기준';
    const originalFirst = state.creatorQwenCompositeImages[0];
    const transfer = new DataTransfer();
    $('#creatorQwenCompositeList').children[1].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));
    $('#creatorQwenCompositeList').children[0].dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer}));
    checks.reorderHighlight = $('#creatorQwenCompositeList').children[0].classList.contains('qwen-insert-target');
    $('#creatorQwenCompositeList').children[0].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
    checks.compositeReorder = state.creatorQwenCompositeImages[1] === originalFirst;
    $('#creatorQwenCompositeList img').click();
    checks.compositeZoom = !elements.creatorLightbox.hidden; closeCreatorLightbox();
    $('#creatorQwenCompositeList').children[0].querySelector('button').click();
    checks.compositeRemove = state.creatorQwenCompositeImages.length === 1;
    $('#creatorQwenPrompt').value='keep my instruction'; $('#creatorQwenClothingPrompt').click();
    checks.clothingNeedsTwo = $('#creatorQwenPrompt').value === 'keep my instruction';
    $$('[data-qwen-preset]').forEach(button => button.click());
    checks.presetsNeedTwo = $('#creatorQwenPrompt').value === 'keep my instruction';
    const files = new DataTransfer(); files.items.add(new File(['test'],'test.png',{type:'image/png'}));
    $('#creatorQwenComposite').dispatchEvent(new DragEvent('dragenter',{bubbles:true,dataTransfer:files}));
    checks.fileDropHighlight = $('#creatorQwenComposite').classList.contains('creator-drop-active');
    $('#creatorQwenComposite').dispatchEvent(new DragEvent('dragleave',{bubbles:true,dataTransfer:files}));
    checks.fileDropClear = !$('#creatorQwenComposite').classList.contains('creator-drop-active');
    checks.compactPreview = parseFloat(getComputedStyle($('#creatorQwenCompositeList img')).height) <= 80;
    checks.noFirstButton = !$('#creatorQwenCompositeList').textContent.includes('1번 기준으로');
    $('#creatorQwenMode').value='image'; syncQwenFields();
    checks.editPreserved = !$('#creatorQwenSourceRow').hidden && $('#creatorQwenComposite').hidden;
    $('#creatorQwenMode').value='composite'; syncQwenFields();
    const actualStart = startCreatorGeneration;
    let shortcutStarts = 0;
    try {
      startCreatorGeneration = () => { shortcutStarts++; };
      state.creatorGenerating = false;
      for (const mode of ['text','image','composite']) {
        $('#creatorQwenMode').value = mode; syncQwenFields();
        $('#creatorQwenPrompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
      }
      checks.qwenCtrlEnter = shortcutStarts === 3;
      $('#creatorQwenPrompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      state.creatorGenerating = true;
      $('#creatorQwenPrompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
      checks.qwenShortcutGuard = shortcutStarts === 3;
    } finally { startCreatorGeneration = actualStart; state.creatorGenerating = false; syncQwenFields(); }
    checks.noInlineModelSelect = !document.getElementById('chatImageModel');
    for (const kind of ['real','anima','qwen']) {
      const choice = chooseChatImageModel({kind,edit:true});
      $('#imageModelDialog button[value="' + kind + '"]').click();
      checks['modelChoice_' + kind] = await choice === kind;
    }
    const draft = elements.prompt.value;
    const attachmentsBefore = JSON.stringify(state.attachments);
    const canceled = executeCreatorCommand('이미지를 만들어줘',{kind:'qwen',prompt:'test'});
    $('#imageModelDialog').close(''); await canceled;
    checks.modelCancel = elements.prompt.value === draft && JSON.stringify(state.attachments) === attachmentsBefore && !state.creatorCommandRunning;
    const escapeChoice = chooseChatImageModel({kind:'qwen'});
    $('#imageModelDialog').close(''); checks.noStaleChoice = await escapeChoice === null;
    $('#creatorQwenMode').value='composite'; syncQwenFields();
    state.creatorQwenCompositeImages=[]; renderQwenComposite();
    $('#creatorQwenComposite').scrollIntoView({block:'center'});
    return checks;
  })()`);
  assert.ok(Object.values(result).every(Boolean),JSON.stringify(result));
  await win.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await new Promise(resolve => setTimeout(resolve, 350));
  fs.writeFileSync(path.join(outputDir,'qwen-ui.png'),(await win.webContents.capturePage()).toPNG());
  fs.writeFileSync(path.join(outputDir,'qwen-test.json'),JSON.stringify(result,null,2));
  await win.webContents.executeJavaScript("void chooseChatImageModel({kind:'qwen'})");
  await new Promise(resolve => setTimeout(resolve,200));
  fs.writeFileSync(path.join(outputDir,'model-picker.png'),(await win.webContents.capturePage()).toPNG());
  await win.webContents.executeJavaScript("document.getElementById('imageModelDialog').close('')");

};
