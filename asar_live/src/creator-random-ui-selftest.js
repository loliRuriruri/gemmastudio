const fs = require('node:fs');
const path = require('node:path');
module.exports = async function(win, outputDir) {
  win.webContents.setBackgroundThrottling(false);
  win.showInactive();
  for (const kind of ['real', 'video']) {
    const result = await win.webContents.executeJavaScript(`(() => {
      const kind = ${JSON.stringify(kind)};
      const prefix = creatorRandomPrefix(kind);
      const get = id => document.getElementById(id);
      const visible = id => getComputedStyle(get(id)).display !== 'none';
      state.creatorOpen = true;
      get('creatorPage').hidden = false;
      get('mainPanel').classList.add('creator-open');
      applyCreatorStatus({state:'running', capabilities:{video:true,realistic:true,image:true}, progress:100, ready:true});
      setCreatorTab(kind);
      const manual = kind === 'real' ? 'creatorRealPrompt' : 'creatorTextVideoPrompt';
      get(manual).value = 'manual prompt preserved';
      get('creatorAudioPrompt').value = 'manual sound preserved';
      get('creatorUseSpeech').checked = true;
      get('creatorVideoUseReference').checked = true;
      get(prefix+'Mode').value = 'random';
      get(prefix+'Mode').dispatchEvent(new Event('change'));
      get(prefix+'FixedTags').value = 'adult woman, short black hair, custom_fixed';
      get(prefix+'RollTags').click();
      const rolled = get(prefix+'RolledTags').value;
      get(prefix+'FixedTags').value = 'adult man, green_eyes, custom_fixed';
      get(prefix+'FixedTags').dispatchEvent(new Event('input'));
      if (kind === 'real') get('creatorRealRandomNegative').value = 'random negative';
      else {
        get('creatorVideoRandomAudioEnabled').checked = true;
        get('creatorVideoRandomAudio').value = 'gentle wind, no speech';
      }
      const options = creatorGenerationOptions();
      const request = options.kind === kind && options.mode === 'text' && options.prompt.startsWith('adult man, green_eyes, custom_fixed') && !options.prompt.includes('adult woman');
      const specific = kind === 'real' ? options.negativePrompt === 'random negative' : options.enableAudio && options.audioPrompt === 'gentle wind, no speech' && !options.useSpeech && !options.useReference && !options.motionBoosterMode && !options.dialogue;
      const stable = options.prompt === creatorGenerationOptions().prompt && options.prompt === get(prefix+'RandomPreview').textContent && rolled === get(prefix+'RolledTags').value;
      const hiddenManual = !visible(kind === 'real' ? 'creatorRealTextPromptField' : 'creatorTextVideoPromptField');
      const separate = visible(prefix+'RandomPanel') && hiddenManual && (kind === 'real' || (!visible('creatorVideoPromptHeading') && !visible('creatorAudioPromptField') && !visible('creatorSpeechRow') && !visible('creatorVideoReferencePanel')));
      saveCreatorForm();
      get(prefix+'Mode').value = 'text'; get(prefix+'RolledTags').value = ''; get(prefix+'FixedTags').value = '';
      restoreCreatorForm();
      const restored = get(prefix+'Mode').value === 'random' && creatorGenerationOptions().prompt === options.prompt;
      get(prefix+'Mode').value = 'text'; get(prefix+'Mode').dispatchEvent(new Event('change'));
      const manualPreserved = get(manual).value === 'manual prompt preserved' && get('creatorAudioPrompt').value === 'manual sound preserved' && !visible(prefix+'RandomPanel');
      get(prefix+'Mode').value = 'random'; get(prefix+'Mode').dispatchEvent(new Event('change'));
      get(prefix+'Mode').scrollIntoView({block:'start'});
      return {request,specific,stable,separate,restored,manualPreserved};
    })()`);
    if (!Object.values(result).every(Boolean)) throw new Error(kind+' random UI: '+JSON.stringify(result));
    await new Promise(resolve => setTimeout(resolve, 250));
    fs.writeFileSync(path.join(outputDir, 'ui-'+kind+'-random-mode.png'), (await win.webContents.capturePage()).toPNG());
    process.stdout.write(kind.toUpperCase()+'_RANDOM_UI='+JSON.stringify(result)+'\n');
  }
};
