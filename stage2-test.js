// Simulate the renderer's creator-prompt translation path for each model,
// exactly as expandCreatorPrompt() in main.js does it.
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');
const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

// Mirrors the schemas block in main.js expandCreatorPrompt().
const schemas = {
  real: 'Krea 2 규칙(충실성, 자연어 단락, 불릿/JSON 금지)',
  anima: 'Anima 규칙(소문자 태그, @아티스트, 태그 순서)',
  qwen: 'Qwen 규칙(관찰자 묘사, 조명 별도 문장)',
  moss: 'MOSS 규칙(캡션 기본, 필요시 Layout JSON)',
  video: 'MiniMax H3 규칙(시간 흐름, 카메라)'
};

async function expand(kind, koreanRequest) {
  // Prefer the shared profile instructions (what prompt-extractor supplies),
  // which is what the fixed code now uses end-to-end.
  const sys = P.messages(kind, koreanRequest, [])[0].content;
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x',
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: `현재 생성 요청:\n${koreanRequest}` }
      ],
      stream: false,
      reasoning_effort: 'none',
      temperature: 0.55,
      top_p: 0.9,
      max_tokens: kind === 'qwen' ? 1800 : kind === 'moss' ? 1200 : 900,
      repeat_penalty: 1.04
    }),
    signal: AbortSignal.timeout(180000)
  });
  const j = await res.json();
  const raw = String(j.choices?.[0]?.message?.content || '');
  return { raw, parsed: P.parse(raw), finish: j.choices?.[0]?.finish_reason };
}

const cases = [
  ['real', '노을 지는 해변에서 산책하는 커플, 따뜻한 역광, 얕은 심도'],
  ['anima', '파란 트윈테일 소녀가 학교 옥상에서 바람을 맞고 있는 애니 일러스트'],
  ['qwen', '미니멀한 카페 메뉴판 포스터, 상단에 "COFFEE" 크게'],
  ['moss', '겨울 산장 앞에서 눈사람을 만드는 아이들 사진']
];

(async () => {
  let ok = 0;
  for (const [kind, req] of cases) {
    console.log(`\n${'='.repeat(74)}\n[${kind}] 한글 요청: ${req}`);
    try {
      const { parsed, finish } = await expand(kind, req);
      const p = parsed.prompt;
      const noKorean = !/[\uAC00-\uD7A3]/.test(p);
      const longEnough = p.length > 60;
      console.log(`  finish=${finish} 잘림=${parsed.truncated ? 'YES' : 'no'} ${p.length}자`);
      console.log(`  → ${p.slice(0, 320)}${p.length > 320 ? '…' : ''}`);
      if (parsed.negativePrompt) console.log(`  neg: ${parsed.negativePrompt.slice(0, 90)}`);
      let extra = true;
      if (kind === 'qwen') {
        const coffee = /"COFFEE"/.test(p);
        extra = coffee;
        console.log(`  따옴표 텍스트 보존: ${coffee ? 'OK' : 'FAIL'}`);
      }
      console.log(`  한글 제거(영문화): ${noKorean ? 'OK' : 'FAIL'} | 길이: ${longEnough ? 'OK' : 'FAIL'}`);
      if (noKorean && longEnough && !parsed.truncated && extra) ok++;
    } catch (e) {
      console.log('  ERROR:', e.message);
    }
  }
  console.log(`\n${'='.repeat(74)}\n한글→영문 변환: ${ok}/4 통과`);
})();
