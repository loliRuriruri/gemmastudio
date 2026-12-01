const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

// 비교: response_format(문법 강제) 유무
async function run(label, useSchema) {
  const req = '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 라고 크게 써줘';
  const m = P.messages('qwen', req, []);
  const payload = {
    model: 'x', messages: m, stream: false, temperature: 0.55, max_tokens: 1800
  };
  if (useSchema) {
    payload.response_format = { type: 'json_schema', json_schema: { name: 'r', schema: P.schema } };
  }
  const r = await fetch('http://127.0.0.1:46454/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(240000)
  });
  const j = await r.json();
  const raw = String(j.choices?.[0]?.message?.content || '');
  const fin = j.choices?.[0]?.finish_reason;
  const hasCoffee = raw.includes('COFFEE');
  const closed = raw.trim().endsWith('}');
  console.log(`\n[${label}] len=${raw.length} finish=${fin} COFFEE=${hasCoffee} JSON닫힘=${closed}`);
  console.log('  끝부분:', JSON.stringify(raw.slice(-140)));
  return { raw, hasCoffee, closed };
}

(async () => {
  const a = await run('schema 사용', true);
  const b = await run('schema 없음', false);
  console.log('\n=== 판정 ===');
  console.log('  schema 사용 시 텍스트 보존:', a.hasCoffee ? 'OK' : 'FAIL');
  console.log('  schema 없음 시 텍스트 보존:', b.hasCoffee ? 'OK' : 'FAIL');
})();
