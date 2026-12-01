// Same request at each fidelity level; measure length and how much detail is invented.
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');
const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function expand(kind, request, fidelity, safety = 'sfw') {
  const messages = P.messages(kind, request, [], { safety, fidelity });
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x', messages, stream: false, reasoning_effort: 'none',
      temperature: 0.6, max_tokens: 1200
    }),
    signal: AbortSignal.timeout(180000)
  });
  const j = await res.json();
  return P.parse(String(j.choices?.[0]?.message?.content || '')).prompt;
}

// Words that indicate invented atmosphere/scenery rather than the asked-for subject.
const inventWords = ['haze','mist','fog','bokeh','neon','glow','shadow','reflection','texture','cinematic','gradient','dust','flare','atmospheric','ornate','intricate','dramatic','rim light','film grain','vignette','cobblestone','lantern','foliage','petal','sparkle','steam'];
function inventions(text) {
  const low = text.toLowerCase();
  return inventWords.filter(w => low.includes(w));
}

(async () => {
  const request = '빨간 우산을 든 여성이 골목에 서 있다';
  console.log(`요청: "${request}"\n(요청에 없는 요소: 날씨·시간·조명·배경 디테일)`);

  const results = {};
  for (const level of ['strict', 'balanced', 'creative']) {
    const p = await expand('real', request, level);
    results[level] = p;
    const inv = inventions(p);
    console.log(`\n[${level}] ${p.length}자 | 창작어 ${inv.length}개: ${inv.join(', ') || '(없음)'}`);
    console.log(`  ${p.slice(0, 260)}${p.length > 260 ? '…' : ''}`);
  }

  console.log('\n=== 판정 ===');
  const lenS = results.strict.length, lenB = results.balanced.length, lenC = results.creative.length;
  const invS = inventions(results.strict).length, invC = inventions(results.creative).length;
  console.log(`  길이: strict ${lenS} < balanced ${lenB} < creative ${lenC} → ${lenS < lenC ? 'OK (증가)' : 'FAIL'}`);
  console.log(`  창작어: strict ${invS} vs creative ${invC} → ${invC >= invS ? 'OK (창작 확장이 더 많음/동일)' : 'FAIL'}`);
  console.log(`  strict가 creative보다 짧음: ${lenS < lenC ? 'OK' : 'FAIL'}`);
  console.log(`  세 결과 모두 상이: ${new Set(Object.values(results)).size === 3 ? 'OK' : 'FAIL(중복 있음)'}`);
})();
