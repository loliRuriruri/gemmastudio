const { spawn } = require('child_process');

function runWdTagger({ python, script, deps, modelDir, image, signal, onProgress = () => {} }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('이미지 분석을 중지했습니다.'));
    let result, failure = '', buffer = '', stderr = '';
    const child = spawn(python, [script, '--deps', deps, '--model-dir', modelDir, '--image', image], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONNOUSERSITE: '1' }
    });
    const abort = () => child.kill();
    signal?.addEventListener('abort', abort, { once: true });
    const line = text => {
      if (!text.trim()) return;
      try {
        const value = JSON.parse(text);
        if (value.type === 'progress') onProgress(value.stage);
        if (value.type === 'result') result = value;
        if (value.type === 'error') failure = value.message;
      } catch { failure = '태거 응답 형식을 읽지 못했습니다.'; }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) { line(buffer.slice(0, index)); buffer = buffer.slice(index + 1); }
    });
    child.stderr.on('data', chunk => { stderr = (stderr + String(chunk)).slice(-4000); });
    child.once('error', error => { signal?.removeEventListener('abort', abort); reject(error); });
    child.once('close', code => {
      signal?.removeEventListener('abort', abort);
      if (buffer.trim()) line(buffer);
      if (signal?.aborted) return reject(new Error('이미지 분석을 중지했습니다.'));
      if (code !== 0 || !result || !Array.isArray(result.tags)) return reject(new Error(failure || stderr || 'WD 태거 실행에 실패했습니다.'));
      resolve(result);
    });
    if (signal?.aborted) abort();
  });
}
module.exports = { runWdTagger };
