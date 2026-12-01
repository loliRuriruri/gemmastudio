module.exports = async function (window, outputDir) {
  const fs = require('fs');
  const path = require('path');
  window.showInactive();
  window.webContents.setBackgroundThrottling(false);
  const result = await window.webContents.executeJavaScript(`(() => {
    const check = (value, label) => { if (!value) throw new Error(label); };
    setCreatorTab('video');
    elements.creatorPage.hidden = false;
    state.creatorOpen = true;
    elements.mainPanel.classList.add('creator-open');
    applyCreatorStatus({ state: 'running', ready: true, installed: true, capabilities: { video: true }, progress: 100 });
    const select = elements.creatorVideoMode;
    const enabled = document.getElementById('creatorVideoUseMotionBooster');
    const strength = document.getElementById('creatorVideoMotionBoosterStrength');
    const steps = document.getElementById('creatorVideoMotionBoosterSteps');
    check(enabled.checked && strength.value === '0.7', 'fresh defaults');
    elements.creatorVideoQuality.value = 'quality';
    select.value = 'v2v_booster';
    syncVideoModeFields();
    let options = creatorGenerationOptions();
    check(options.identityPriority, 'identity priority default');
    check(!document.getElementById('creatorReferenceVideoNote'), 'verbose reference notice removed');
    check(!document.querySelector('#creatorReferencePriorityField small'), 'verbose priority description removed');
    const priority = document.getElementById('creatorReferencePriority');
    priority.value = 'source'; saveCreatorForm(); priority.value = 'identity'; restoreCreatorForm();
    check(!creatorGenerationOptions().identityPriority, 'source priority persistence');
    priority.value = 'identity';
    check(options.mode === 'v2v' && options.motionBoosterMode && options.quality === 'quality' && options.steps === 20, 'dedicated standard options');
    check(!elements.creatorVideoSourceRow.hidden && !elements.creatorReferenceVideoRow.hidden && !elements.creatorVideoQualityField.hidden, 'source/quality visibility');
    check(elements.creatorTextVideoPromptField.hidden && elements.creatorImageVideoPromptField.hidden && !document.getElementById('creatorMotionBoosterPanel').hidden, 'dedicated panel');
    check(!document.getElementById('creatorReferenceDirection'), 'no reference prompt input');
    enabled.checked = false; strength.value = '1.15'; steps.value = '12';
    saveCreatorForm();
    enabled.checked = true; strength.value = '0.7'; steps.value = '20';
    restoreCreatorForm();
    options = creatorGenerationOptions();
    check(!('referenceDirection' in options) && options.identityCrop, 'reference settings restored');
    check(!options.useMotionBooster && options.motionBoosterStrength === 1.15 && options.steps === 12, 'settings restored');
    strength.value = '0';
    check(creatorGenerationOptions().motionBoosterStrength === 0, 'zero preserved');
    for (const mode of ['text', 'image', 'v2v', 'controlnet']) {
      for (const quality of ['quality', 'turbo']) {
        select.value = mode + '_booster'; elements.creatorVideoQuality.value = quality; syncVideoModeFields();
        const o = creatorGenerationOptions();
        const expected = quality === 'quality' ? (mode === 'v2v' ? 12 : 20) : (['text', 'image'].includes(mode) ? 8 : 4);
        check(document.getElementById('creatorReferenceIdentityFields').hidden === !['v2v', 'controlnet'].includes(mode), 'reference fields');
        check(o.identityCrop === ['v2v', 'controlnet'].includes(mode), 'identity crop options');
        check(o.identityPriority === (mode === 'v2v'), 'identity priority routing');
        check(document.getElementById('creatorReferencePriorityField').hidden === (mode !== 'v2v'), 'identity priority visibility');
        check(o.motionBoosterMode && o.mode === mode && o.quality === quality && o.steps === expected, 'booster routing ' + mode + quality);
        check(!elements.creatorVideoQualityField.hidden && !elements.creatorVideoQuality.disabled, 'quality selector available');
        check(elements.creatorVideoSourceRow.hidden === (mode === 'text'), 'image input ' + mode);
        check(elements.creatorReferenceVideoRow.hidden === !['v2v', 'controlnet'].includes(mode), 'video input ' + mode);
        check(document.getElementById('creatorControlStrengthField').hidden === (mode !== 'controlnet'), 'control strength');
        check(elements.creatorTextVideoPromptField.hidden === (mode !== 'text'), 'text prompt');
        check(elements.creatorImageVideoPromptField.hidden === (mode !== 'image'), 'image prompt');
      }
    }
    for (const mode of ['text', 'image', 'v2v', 'controlnet']) {
      select.value = mode; syncVideoModeFields();
      check(!creatorGenerationOptions().motionBoosterMode && document.getElementById('creatorMotionBoosterPanel').hidden, 'base mode isolation: ' + mode);
    }
    check(elements.creatorVideoQuality.value === 'turbo', 'base quality preserved');
    select.value = 'controlnet_booster'; enabled.checked = true; strength.value = '0.7'; steps.value = '20'; syncVideoModeFields();
    check(getComputedStyle(elements.creatorPage).display !== 'none', 'page visible');
    return { defaults: true, persistence: true, isolatedModes: 4, boosterModeQualityCases: 8, zeroStrength: true, qualityPreserved: true };
  })()`);
  await new Promise(resolve => setTimeout(resolve, 250));
  fs.writeFileSync(path.join(outputDir, 'motion-booster-ui.png'), (await window.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })).toPNG());
  fs.writeFileSync(path.join(outputDir, 'motion-booster-ui.json'), JSON.stringify(result, null, 2));
};
