const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

console.log('=== 잘림 복구 (충분한 길이) ===');
const truncated = '{"negativePrompt":"cluttered","prompt":"A minimalist poster design featuring a clean cafe menu board with a solid off-white background and the word ';
const rec = P.parse(truncated);
console.log('  복구:', rec.truncated ? 'OK (truncated 표시)' : 'FAIL');
console.log('  길이:', rec.prompt.length);
console.log('  내용 끝:', JSON.stringify(rec.prompt.slice(-60)));

console.log('\n=== 정상 응답 ===');
const okRec = P.parse('{"prompt":"A clean poster with a coffee menu and warm beige background","negativePrompt":"blurry"}');
console.log('  truncated 없음:', okRec.truncated ? 'FAIL' : 'OK');
console.log('  negativePrompt:', okRec.negativePrompt);

console.log('\n=== 짧은 조각은 거부 ===');
try { P.parse('{"prompt":"short'); console.log('  FAIL: 통과됨'); }
catch { console.log('  OK: 거부됨'); }

(async () => {
  const req = '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 라고 크게 써줘';
  const m = P.messages('qwen', req, []);
  const r = await fetch('http://127.0.0.1:46454/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x', messages: m, stream: false, temperature: 0.55, max_tokens: 1600,
      response_format: { type: 'json_schema', json_schema: { name: 'r', schema: P.schema } }
    }),
    signal: AbortSignal.timeout(180000)
  });
  const j = await r.json();
  const raw = String(j.choices?.[0]?.message?.content || '');
  console.log('\n=== Qwen 장문 (max_tokens 1600) ===');
  console.log('  원문:', raw.length, '자 | finish:', j.choices?.[0]?.finish_reason);
  const p = P.parse(raw);
  console.log('  잘림:', p.truncated ? 'TRUNCATED' : '완전함', '| 길이:', p.prompt.length);
  console.log('  COFFEE:', p.prompt.includes('COFFEE') ? 'OK' : 'MISSING',
    '| 따옴표:', /"COFFEE"/.test(p.prompt) ? 'OK' : 'MISSING');
  console.log('\n--- 앞 480자 ---\n' + p.prompt.slice(0, 480));
  console.log('\n--- 끝 180자 ---\n' + p.prompt.slice(-180));
})();
