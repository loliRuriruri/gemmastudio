const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function call(kind, koreanRequest) {
  const messages = P.messages(kind, koreanRequest, []);
  const maxTokens = kind === 'qwen' ? 1800 : kind === 'moss' ? 1200 : 900;
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages, stream: false, temperature: 0.55, top_p: 0.9, max_tokens: maxTokens, repeat_penalty: 1.04 }),
    signal: AbortSignal.timeout(180000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  const raw = String(body.choices?.[0]?.message?.content || '');
  return { raw, parsed: P.parse(raw), finish: body.choices?.[0]?.finish_reason };
}

const cases = [
  ['real', '비 오는 도쿄 밤거리, 파란 긴 머리 여성이 네온 불빛 아래 서 있는 사진'],
  ['anima', '은발 소녀가 교복 입고 벚꽃 아래에서 웃고 있는 애니 일러스트'],
  ['qwen', '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 라고 크게 써줘'],
  ['moss', '여름 바다를 배경으로 서핑보드를 든 남자 사진']
];

(async () => {
  let pass = 0;
  for (const [kind, req] of cases) {
    console.log(`\n${'='.repeat(72)}\n[${kind}] ${req}`);
    try {
      const { parsed, finish } = await call(kind, req);
      const p = parsed.prompt;
      const english = !/[\uAC00-\uD7A3]/.test(p);
      const longEnough = p.length > 60;
      console.log(`  finish=${finish} | 잘림=${parsed.truncated ? 'YES' : 'no'} | ${p.length}자`);
      console.log(`  ${p.slice(0, 300)}${p.length > 300 ? '…' : ''}`);
      if (parsed.negativePrompt) console.log(`  neg: ${parsed.negativePrompt.slice(0, 100)}`);
      let extra = true;
      if (kind === 'qwen') {
        const hasCoffee = /"COFFEE"/.test(p);
        const noBoiler = !/masterpiece|8K|highly detailed/i.test(p);
        console.log(`  따옴표 텍스트: ${hasCoffee ? 'OK' : 'FAIL'} | 보일러플레이트 없음: ${noBoiler ? 'OK' : 'FAIL'}`);
        extra = hasCoffee && noBoiler;
      }
      if (kind === 'anima') {
        const ordered = /masterpiece|best quality|score_|highres|safe/i.test(p.slice(0, 120));
        console.log(`  품질/안전 태그 선두: ${ordered ? 'OK' : 'WARN'}`);
      }
      if (english && longEnough && !parsed.truncated && extra) pass++;
    } catch (e) {
      console.log('  ERROR:', e.message);
    }
  }
  console.log(`\n${'='.repeat(72)}\n결과: ${pass}/4 통과`);
})();
