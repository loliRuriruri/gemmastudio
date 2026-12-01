importScripts('metadata-parse.js');

self.onmessage = async (event) => {
  try {
    const report = await self.GemmaMetadata.parse(event.data.input, event.data.options || {});
    self.postMessage({ ok: true, report });
  } catch (error) {
    self.postMessage({ ok: false, error: String(error && error.message || error) });
  }
};
