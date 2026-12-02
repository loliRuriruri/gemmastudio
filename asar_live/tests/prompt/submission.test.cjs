'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const trace = require('../../src/prompt-trace');
const contract = require('../../src/prompt-contract');

function animaGraph(seed) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'anima-base-v1.0.safetensors', weight_dtype: 'default' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
    4: { class_type: 'CLIPTextEncode', inputs: { text: 'masterpiece, ganyu', clip: ['2', 0] } },
    5: { class_type: 'CLIPTextEncode', inputs: { text: 'worst quality, score_1', clip: ['2', 0] } },
    6: { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
    8: { class_type: 'KSampler', inputs: { seed, steps: 40, cfg: 4.5, sampler_name: 'er_sde', scheduler: 'simple', denoise: 1, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] } },
    20: { class_type: 'LoraLoader', inputs: { lora_name: 'example.safetensors', strength_model: 0.8, strength_clip: 0.8, model: ['1', 0], clip: ['2', 0] } }
  };
}

test('GS-09 reads the transmitted seed, including 0, and does not mint another one', () => {
  const calls = [];
  const graph = animaGraph(0);
  calls.push({ prompt_id: 'local-1' });
  const snap = trace.captureSubmission(graph, {
    requestId: 'req-seed',
    via: 'llm',
    contractValidated: true,
    seedMode: 'fixed',
    negativeSource: 'user',
    userNegative: 'worst quality, score_1',
    queueId: calls[0].prompt_id
  });
  assert.equal(calls.length, 1);
  assert.equal(snap.submittedSeed, 0);
  assert.equal(snap.seedField, 'seed');
  assert.equal(snap.runtimeSeed, null);
  assert.equal(snap.runtimeSeedStatus, 'unconfirmed');
  assert.equal(snap.unet, 'anima-base-v1.0.safetensors');
  assert.equal(snap.clip.type, 'stable_diffusion');
  assert.equal(snap.vae, 'qwen_image_vae.safetensors');
  assert.equal(snap.positive, 'masterpiece, ganyu');
  assert.equal(snap.negative, 'worst quality, score_1');
  assert.equal(snap.width, 832);
  assert.equal(snap.height, 1216);
  assert.equal(snap.loras[0].name, 'example.safetensors');
  assert.equal(snap.queueId, 'local-1');
});

test('CFG 1 on a normal KSampler is recorded separately from an RS sampler', () => {
  const turbo = animaGraph(99);
  turbo['8'].inputs.cfg = 1;
  turbo['8'].inputs.steps = 10;
  turbo['8'].inputs.sampler_name = 'euler';
  const normal = trace.captureSubmission(turbo, { requestId: 'turbo', seedMode: 'fixed' });
  assert.equal(normal.negativeGuidance, 'cfg1-comfy-ignores-negative');
  assert.equal(normal.submittedSeed, 99);
  const rsGraph = {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'anima-turbo-v1.2.safetensors' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'qwen_image_vae.safetensors' } },
    40: { class_type: 'PrimitiveStringMultiline', inputs: { value: 'miku' } },
    41: { class_type: 'PrimitiveStringMultiline', inputs: { value: 'ganyu' } },
    8: { class_type: 'RSMultiCharacterSampler', inputs: { prompt: 'one scene', negative_prompt: 'blurry', width: 832, height: 1216, seed: 0, steps: 10, cfg: 1, sampler_name: 'euler', scheduler: 'simple' } }
  };
  const rs = trace.captureSubmission(rsGraph, { requestId: 'rs', seedMode: 'fixed', subjectIds: ['s1', 's2'] });
  assert.equal(rs.negativeGuidance, 'rs-unconfirmed');
  assert.equal(rs.submittedSeed, 0);
  assert.equal(rs.runtimeSeedStatus, 'unconfirmed');
  assert.equal(rs.rsSlots.length, 2);
  assert.deepEqual(rs.subjectIds, ['s1', 's2']);
  const qwen = trace.captureSubmission({
    4: { class_type: 'TextEncodeQwenImage21', inputs: { prompt: 'qwen scene', negative_prompt: 'blurry' } },
    8: { class_type: 'KSampler', inputs: { seed: 0, steps: 8, cfg: 1, sampler_name: 'euler', scheduler: 'simple' } }
  }, { requestId: 'qwen', seedMode: 'fixed' });
  assert.equal(qwen.positive, 'qwen scene');
  assert.equal(qwen.negative, 'blurry');
  assert.equal(qwen.submittedSeed, 0);
  const video = trace.captureSubmission({
    7: { class_type: 'RandomNoise', inputs: { noise_seed: 0 } }
  }, { requestId: 'video', seedMode: 'fixed' });
  assert.equal(video.submittedSeed, 0);
  assert.equal(video.seedField, 'noise_seed');
  assert.equal(video.positive, '');
});

test('an invalid conversion records zero queue calls', () => {
  const recorder = [];
  function maybeQueue(decision, graph) {
    if (!decision.submit) return null;
    recorder.push(graph);
    return { prompt_id: 'should-not-happen' };
  }
  const interpreted = contract.interpretWriterContent('{}', { route: 'anima', finishReason: 'stop' });
  const decision = contract.queueDecision({
    requiresConversion: true,
    via: interpreted.via,
    contractValidated: interpreted.contractValidated
  });
  assert.equal(maybeQueue(decision, animaGraph(1)), null);
  assert.equal(recorder.length, 0);
  const ok = contract.interpretWriterContent('{"prompt":"ganyu"}', { route: 'anima' });
  const go = contract.queueDecision({ requiresConversion: true, via: ok.via, contractValidated: ok.contractValidated });
  const queued = maybeQueue(go, animaGraph(7));
  assert.equal(queued.prompt_id, 'should-not-happen');
  assert.equal(recorder.length, 1);
  assert.equal(trace.captureSubmission(recorder[0], { requestId: 'once', seedMode: 'fixed', via: 'llm', contractValidated: true }).submittedSeed, 7);
});
