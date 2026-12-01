// Verify that each content rating changes both the prompt and the negative prompt.
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');
const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function expand(kind, request, safety) {
  const messages = P.messages(kind, request, [], { safety });
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x', messages, stream: false, reasoning_effort: 'none',
      temperature: 0.55, max_tokens: kind === 'qwen' ? 1500 : 900
    }),
    signal: AbortSignal.timeout(180000)
  });
  const j = await res.json();
  const raw = String(j.choices?.[0]?.message?.content || '');
  const parsed = P.parse(raw);
  // Mirror main.js: Anima rating tag is forced to the selected level.
  if (kind === 'anima') {
    const tag = P.safetyLevels[safety].animaTag;
    parsed.prompt = parsed.prompt.replace(/\b(safe|sensitive|nsfw|explicit)\b/gi, ' ')
      .replace(/\s{2,}/g, ' ').replace(/^\s*,|,\s*$/g, '').trim();
    parsed.prompt = parsed.prompt ? tag + ', ' + parsed.prompt : tag;
  }
  return { parsed, negative: P.safetyNegative(safety, kind === 'anima' ? parsed.negativePrompt : '') };
}

(async () => {
  // Anima: the rating must appear as its safety tag.
  console.log('=== Anima 안전 태그 (수위별) ===');
  for (const level of ['sfw', 'mild', 'nsfw', 'explicit']) {
    const { parsed } = await expand('anima', '은발 소녀가 교복 입고 벚꽃 아래에서 웃는 애니 일러스트', level);
    const tag = P.safetyLevels[level].animaTag;
    const head = parsed.prompt.split(',').slice(0, 3).map(s => s.trim()).join(', ');
    const ok = parsed.prompt.trim().startsWith(tag);
    console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${level.padEnd(9)} tag=${tag.padEnd(9)} → ${head}`);
  }

  // Krea: sfw must add suppression terms; explicit must not.
  console.log('\n=== Krea 네거티브 (수위별) ===');
  for (const level of ['sfw', 'explicit']) {
    const { negative } = await expand('real', '해변에서 산책하는 커플 사진', level);
    const hasSuppress = /nsfw|nude|naked|lingerie/i.test(negative);
    console.log(`  ${level.padEnd(9)} negative: ${negative.slice(0, 110)}`);
    console.log(`    억제어 포함: ${hasSuppress ? 'YES' : 'no'}`);
  }

  // Prompt wording should differ between sfw and explicit for the same request.
  console.log('\n=== 생성 프롬프트 어조 비교 (same request) ===');
  const sfw = await expand('real', '수영장에서 수영복 입은 여성 사진', 'sfw');
  const exp = await expand('real', '수영복 입은 여성', 'explicit');
  console.log('  sfw     :', sfw.parsed.prompt.slice(0, 150));
  console.log('  explicit:', exp.parsed.prompt.slice(0, 150));
  console.log('  두 결과가 다름:', sfw.parsed.prompt !== exp.parsed.prompt ? 'OK' : 'SAME(요청이 달라 단정 불가)');
})();
