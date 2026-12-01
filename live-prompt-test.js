// Verify that each model profile actually produces a compliant English prompt
// through the live DGX Qwen endpoint (via the local shim on 46454).
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function call(kind, koreanRequest) {
  const messages = P.messages(kind, koreanRequest, []);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x',
      messages,
      stream: false,
      temperature: 0.55,
      top_p: 0.9,
      max_tokens: 900,
      repeat_penalty: 1.04,
      response_format: { type: 'json_schema', json_schema: { name: 'result', schema: P.schema } }
    }),
    signal: AbortSignal.timeout(120000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const raw = String(body.choices?.[0]?.message?.content || '');
  return { raw, parsed: P.parse(raw) };
}

const cases = [
  ['real', '비 오는 도쿄 밤거리, 파란 긴 머리 여성이 네온 불빛 아래 서 있는 사진'],
  ['anima', '은발 소녀가 교복 입고 벚꽃 아래에서 웃고 있는 애니 일러스트'],
  ['qwen', '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 라고 크게 써줘'],
  ['moss', '여름 바다를 배경으로 서핑보드를 든 남자 사진']
];

(async () => {
  let pass = 0, total = 0;
  for (const [kind, req] of cases) {
    total++;
    console.log(`\n${'='.repeat(70)}\n[${kind}] 요청: ${req}`);
    try {
      const { parsed } = await call(kind, req);
      const p = parsed.prompt;
      const isEnglish = !/[\uAC00-\uD7A3]/.test(p);          // 한글 미포함
      const hasPrompt = p.length > 40;
      console.log(`  프롬프트(${p.length}자): ${p.slice(0, 260)}${p.length > 260 ? '...' : ''}`);
      if (parsed.negativePrompt) console.log(`  네거티브: ${parsed.negativePrompt.slice(0, 120)}`);
      console.log(`  영문 여부: ${isEnglish ? 'OK' : 'FAIL(한글 포함)'} | 길이 적절: ${hasPrompt ? 'OK' : 'FAIL'}`);

      // 모델별 고유 규칙 점검
      if (kind === 'anima') {
        const lower = /^[a-z0-9@ ,_()\-:.]/.test(p);
        console.log(`  소문자 태그 시작: ${lower ? 'OK' : 'WARN'}`);
        console.log(`  score 태그 밑줄 유지: ${/score_\d/.test(p) || !/score/.test(p) ? 'OK' : 'FAIL'}`);
      }
      if (kind === 'qwen') {
        console.log(`  품질 보일러플레이트 없음: ${!/masterpiece|8K|highly detailed/i.test(p) ? 'OK' : 'FAIL'}`);
        console.log(`  따옴표 텍스트 유지: ${p.includes('"') ? 'OK' : 'WARN(요청에 텍스트 있음)'}`);
      }
      if (kind === 'real') {
        console.log(`  불릿/JSON 없음: ${!/^[-*]\s|^\{/m.test(p) ? 'OK' : 'FAIL'}`);
      }
      if (isEnglish && hasPrompt) pass++;
    } catch (e) {
      console.log(`  ERROR: ${e.message}`);
    }
  }
  console.log(`\n${'='.repeat(70)}\n결과: ${pass}/${total} 통과`);
})();
