'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const srcDir = path.join(__dirname, '..', '..', 'src');
const AnimaCameraAngle = require(path.join(srcDir, 'anima-camera-angle.js'));
const PromptTrace = require(path.join(srcDir, 'prompt-trace.js'));

function readSrc(name) {
  return fs.readFileSync(path.join(srcDir, name), 'utf8');
}

function sliceFunction(source, name) {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(match, `Missing function ${name}`);
  const code = source.slice(match.index);
  const end = /^\}/m.exec(code);
  assert.ok(end, `Unclosed function ${name}`);
  return code.slice(0, end.index + 1);
}

function loadAnimaGraphHarness() {
  const mainSrc = readSrc('main.js');
  const fns = [
    sliceFunction(mainSrc, 'clampNumber'),
    sliceFunction(mainSrc, 'clampInt'),
    sliceFunction(mainSrc, 'normalizeAnimaSnapRefMixSlots'),
    sliceFunction(mainSrc, 'creatorSnapRefMode'),
    sliceFunction(mainSrc, 'creatorFiniteClamp'),
    sliceFunction(mainSrc, 'creatorCameraInputs'),
    sliceFunction(mainSrc, 'buildCreatorImageGraph')
  ].join('\n\n');
  const revConst = mainSrc.match(/const SNAPREF_UPSTREAM_REVISION = '[^']+';/)?.[0]
    || "const SNAPREF_UPSTREAM_REVISION = '50403066f6f157a65457a4a9d872d6491cc3d276';";
  const ctx = vm.createContext({
    Math, Number, String, Array, Boolean, Object, Error,
    AnimaCameraAngle,
    CREATOR_ANIMA_NEGATIVE: 'worst quality',
    resolveCreatorModel: (_k, m) => m || 'anima-turbo-v1.2b.safetensors',
    creatorSnapRefCountTag: () => '',
    creatorAppendSnapRefCount: p => p,
    creatorAppendCameraText: p => p,
    creatorNode: (class_type, inputs) => ({ class_type, inputs }),
    creatorRef: (id, idx = 0) => [String(id), idx],
    creatorSnapWeight: v => Math.max(0, Math.min(2, Number.isFinite(Number(v)) ? Number(v) : 1)),
    creatorSeed: s => (s != null ? Number(s) : 42),
    parseCreatorSize: () => [768, 768],
    alignCreatorSize: w => w || 768,
    creatorAnimaSize: () => [768, 768],
    creatorFlowScheduler: (s, f) => s || f || 'simple',
    creatorRsScheduler: () => 'simple',
    creatorRsParts: prompt => String(prompt || '').split(';').map(s => s.trim()).filter(Boolean),
    findCreatorCameraLora: forComfy => (forComfy ? 'anima\\RS-CAMERA-CONTROL-v2.safetensors' : 'anima/RS-CAMERA-CONTROL-v2.safetensors'),
    findCreatorSnapRefAdapterSha256: () => '55a429f078d74f3e'
  });
  vm.runInContext(`${revConst}\n\n${fns}`, ctx, { filename: 'main.js' });
  return ctx;
}

test('AnimaCameraAngle never emits literal camera-object nouns across all 42 views or continuous angles', () => {
  const forbidden = /\b(cameras?|dslrs?|slrs?|camcorders?|polaroids?|tripods?|lens(?:es)?|photographer)\b/i;
  for (const view of AnimaCameraAngle.SPHERE_VIEWS) {
    const caption = AnimaCameraAngle.buildViewpointCaption(view, {
      strength: 1.2,
      distance: 0.2,
      roll: 18
    });
    assert.equal(forbidden.test(caption), false, `Forbidden camera noun in view caption: ${caption}`);
  }
  for (const az of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) {
    for (const el of [-90, -45, 0, 45, 90]) {
      const plan = AnimaCameraAngle.buildAnimaCameraPlan({
        cameraAzimuth: az,
        cameraElevation: el,
        cameraDistance: 0.85,
        cameraRoll: -15,
        cameraStrength: 1.2,
        cameraLoraStrength: 0,
        prompt: '1girl, solo, smile, blue eyes, sunlight',
        negativePrompt: 'worst quality'
      });
      assert.equal(plan.enabled, true);
      assert.equal(plan.controlImage, null);
      assert.equal(forbidden.test(plan.viewpointPrompt), false, `Forbidden token at az=${az}, el=${el}: ${plan.viewpointPrompt}`);
      assert.equal(plan.negativeGuardApplied, true);
      assert.ok(plan.finalNegative.includes('camera'));
      assert.ok(plan.finalNegative.includes('dslr'));
    }
  }
});

test('AnimaCameraAngle rear view filters conflicting front tags, preserves looking back/over-shoulder expressions, and preserves camera props when explicitly requested', () => {
  const rearPlan = AnimaCameraAngle.buildAnimaCameraPlan({
    cameraAzimuth: 180,
    cameraElevation: 45,
    cameraDistance: 0.5,
    cameraRoll: 0,
    cameraStrength: 1.2,
    cameraLoraStrength: 0,
    prompt: '1girl, solo, blue hair, smile, looking at viewer, blue eyes, white dress',
    negativePrompt: 'worst quality'
  });
  assert.equal(rearPlan.rearFaceFiltered, true);
  assert.deepEqual(rearPlan.removedFaceTags, ['smile', 'looking at viewer', 'blue eyes']);
  assert.ok(rearPlan.finalPositive.includes('(from behind:1.5)'));
  assert.ok(rearPlan.finalPositive.includes('(from above:1.3)'));
  assert.equal(/\blooking at viewer\b|\bsmile\b|\bblue eyes\b/i.test(rearPlan.finalPositive), false);
  assert.equal(/\bcamera\b/i.test(rearPlan.finalPositive), false);
  assert.equal(rearPlan.negativeGuardApplied, true);

  const rearGlancePlan = AnimaCameraAngle.buildAnimaCameraPlan({
    cameraAzimuth: 180,
    cameraElevation: 20,
    cameraDistance: 0.5,
    cameraRoll: 0,
    cameraStrength: 1.2,
    cameraLoraStrength: 0,
    prompt: '1girl, solo, blue hair, looking back, looking over shoulder, smile, blush, blue eyes, white dress',
    negativePrompt: 'worst quality'
  });
  assert.equal(rearGlancePlan.rearFaceFiltered, false);
  assert.deepEqual(rearGlancePlan.removedFaceTags, []);
  assert.ok(rearGlancePlan.finalPositive.includes('looking back'));
  assert.ok(rearGlancePlan.finalPositive.includes('looking over shoulder'));
  assert.ok(rearGlancePlan.finalPositive.includes('smile'));
  assert.ok(rearGlancePlan.finalPositive.includes('blush'));
  assert.ok(rearGlancePlan.finalPositive.includes('blue eyes'));

  const explicitCameraPlan = AnimaCameraAngle.buildAnimaCameraPlan({
    cameraAzimuth: 20,
    cameraElevation: 10,
    cameraDistance: 0.4,
    cameraRoll: 0,
    cameraStrength: 1.2,
    cameraLoraStrength: 0,
    prompt: '1girl, holding a vintage camera, taking a photo',
    negativePrompt: 'worst quality'
  });
  assert.equal(explicitCameraPlan.negativeGuardApplied, false);
  assert.equal(explicitCameraPlan.finalNegative, 'worst quality');
});

test('buildCreatorImageGraph for Anima useCamera omits RSAtelierSphereCameraControl, injects pure viewpoint + negative guard, and populates PromptTrace', () => {
  const ctx = loadAnimaGraphHarness();

  const offBuilt = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-turbo-v1.2b.safetensors',
    prompt: '1girl, solo, blue hair, smile',
    negativePrompt: 'worst quality',
    useCamera: false
  }, 'cam-off');

  const onNoLora = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-turbo-v1.2b.safetensors',
    prompt: '1girl, solo, blue hair, smile',
    negativePrompt: 'worst quality',
    useCamera: true,
    cameraAzimuth: 180,
    cameraElevation: 45,
    cameraDistance: 0.5,
    cameraRoll: 0,
    cameraStrength: 1.2,
    cameraLoraStrength: 0
  }, 'cam-on-0');

  assert.equal(onNoLora.graph['60'], undefined);
  assert.equal(onNoLora.graph['61'], undefined);
  assert.equal(Object.values(onNoLora.graph).some(n => n.class_type === 'RSAtelierSphereCameraControl'), false);
  assert.equal(Object.values(onNoLora.graph).some(n => n.class_type === 'LoadImage'), false);
  assert.equal(typeof onNoLora.graph['4'].inputs.text, 'string');
  assert.notEqual(onNoLora.graph['4'].inputs.text, offBuilt.graph['4'].inputs.text);
  assert.ok(onNoLora.graph['4'].inputs.text.includes('(from behind:1.5)'));
  assert.equal(/\bcamera\b/i.test(onNoLora.graph['4'].inputs.text), false);
  assert.ok(onNoLora.graph['5'].inputs.text.includes('camera, dslr, camera lens, tripod'));

  const subNoLora = PromptTrace.captureSubmission(onNoLora.graph, {
    requestId: 'req-cam-0',
    cameraDebug: onNoLora.cameraDebug
  });
  assert.equal(subNoLora.positive, onNoLora.graph['4'].inputs.text);
  assert.equal(subNoLora.negative, onNoLora.graph['5'].inputs.text);
  assert.equal(subNoLora.loras.length, 0);
  assert.equal(subNoLora.camera.enabled, true);
  assert.equal(subNoLora.camera.conditioningSource, 'prompt-only');
  assert.equal(subNoLora.camera.controlImage, null);
  assert.equal(subNoLora.camera.negativeGuardApplied, true);

  const onWithLora = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-turbo-v1.2b.safetensors',
    prompt: '1girl, solo, blue hair',
    negativePrompt: 'worst quality',
    useCamera: true,
    cameraAzimuth: 90,
    cameraElevation: -35,
    cameraDistance: 0.5,
    cameraRoll: 0,
    cameraStrength: 1.2,
    cameraLoraStrength: 0.8
  }, 'cam-on-lora');

  assert.equal(onWithLora.graph['61'].class_type, 'LoraLoaderModelOnly');
  assert.equal(onWithLora.graph['61'].inputs.lora_name, 'anima\\RS-CAMERA-CONTROL-v2.safetensors');
  assert.equal(onWithLora.graph['61'].inputs.strength_model, 0.8);
  assert.deepEqual(onWithLora.graph['8'].inputs.model, ['61', 0]);

  const rsWithCamera = ctx.buildCreatorImageGraph({
    kind: 'anima',
    mode: 'text',
    modelName: 'anima-turbo-v1.2b.safetensors',
    prompt: '1girl, red hair; 1girl, blue hair',
    rsCommonPrompt: 'outdoors, park',
    negativePrompt: 'worst quality',
    useRsSampler: true,
    useCamera: true,
    cameraAzimuth: 180,
    cameraElevation: 30,
    cameraStrength: 1.2,
    cameraLoraStrength: 0
  }, 'cam-rs');
  assert.equal(rsWithCamera.graph['61'].class_type, 'RSCameraControl');
  assert.equal(Object.hasOwn(rsWithCamera.graph['61'].inputs, 'model'), false);
  assert.equal(Object.hasOwn(rsWithCamera.graph['61'].inputs, 'lora_strength'), false);
  assert.ok(rsWithCamera.graph['8'].inputs.negative_prompt.includes('dslr'));
});

test('HTML and renderer defaults keep Anima camera LoRA at 0 and expose token preview + inspector row', () => {
  const html = readSrc('index.html');
  const renderer = readSrc('renderer.js');
  assert.match(html, /id="creatorAnimaCameraLora"[^>]*value="0"/);
  assert.ok(html.includes('id="creatorAnimaCameraTokenPreview"'));
  assert.ok(html.includes('<script src="anima-camera-angle.js"></script>'));
  assert.ok(renderer.includes("['카메라 각도', record.submission?.camera?.enabled"));
});
