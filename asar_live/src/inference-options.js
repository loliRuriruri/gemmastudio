// Keep the application and live regression test on the same engine configuration.
function inferenceArgs({ model, host, port, contextSize, gpuLayers, threads, recoveryLevel = 0, visionProjector = '' }) {
  // Gemma's non-causal image attention must fit a whole image in one microbatch.
  // Never shrink the vision microbatch during crash recovery.
  const args = [
    '--model', model, '--host', host, '--port', String(port),
    '--ctx-size', String(contextSize), '--n-gpu-layers', String(gpuLayers),
    '--threads', String(threads), '--parallel', '1',
    '--batch-size', visionProjector ? '1024' : recoveryLevel ? '256' : '512',
    '--ubatch-size', visionProjector ? '1024' : recoveryLevel ? '64' : '128',
    '--cache-type-k', 'q8_0', '--cache-type-v', 'q8_0',
    '--flash-attn', 'on', '--cont-batching', '--no-webui'
  ];
  if (visionProjector) args.push('--mmproj', visionProjector, '--no-mmproj-offload', '--image-max-tokens', '560');
  return args;
}
module.exports = { inferenceArgs };
