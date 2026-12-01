const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

(async () => {
  const req = '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 라고 크게 써줘';
  const m = P.messages('qwen', req, []);
  const r = await fetch('http://127.0.0.1:46454/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x', messages: m, stream: false, temperature: 0.55, max_tokens: 3000,
      response_format: { type: 'json_schema', json_schema: { name: 'r', schema: P.schema } }
    }),
    signal: AbortSignal.timeout(240000)
  });
  const j = await r.json();
  const raw = String(j.choices?.[0]?.message?.content || '');
  console.log('원문 길이:', raw.length, '| finish:', j.choices?.[0]?.finish_reason);
  console.log('\n--- 앞 300자 (raw) ---');
  console.log(JSON.stringify(raw.slice(0, 300)));
  console.log('\n--- 끝 300자 (raw) ---');
  console.log(JSON.stringify(raw.slice(-300)));
  console.log('\n--- { 위치들 ---');
  const braces = [...raw].map((c, i) => c === '{' ? i : -1).filter(i => i >= 0);
  console.log('중괄호 { 개수:', braces.length, '| 마지막 } 위치:', raw.lastIndexOf('}'));
})();
