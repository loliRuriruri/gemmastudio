// Replicate main.js expandCreatorPrompt() exactly, including anima tag enforcement,
// to confirm the safety level really applies on the production path.
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');
const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function expandCreatorPrompt({ kind, request, safety = 'sfw', fidelity = 'balanced' }) {
  const fallback = kind === 'anima'
    ? { prompt: request, negativePrompt: P.defaultNegative('anima') }
    : { prompt: request };
  const schemas = null; // not needed; profile instructions drive it
  const messages = P.messages(kind, request, [], { safety, fidelity });
  const maxTokens = kind === 'qwen' ? 1600 : kind === 'moss' ? 1200 : 700;
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages, stream: false, reasoning_effort: 'none', temperature: 0.55, top_p: 0.9, max_tokens: maxTokens, repeat_penalty: 1.04 }),
    signal: AbortSignal.timeout(180000)
  });
  if (!res.ok) return { ...fallback, negativePrompt: P.safetyNegative(safety, fallback.negativePrompt) };
  const j = await res.json();
  let content = String(j.choices?.[0]?.message?.content || '').replace(/<think[\s\S]*?<\/think>/gi, '').replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) return { ...fallback, prompt: content || fallback.prompt, negativePrompt: P.safetyNegative(safety, fallback.negativePrompt) };
  const parsed = JSON.parse(match[0]);
  let prompt = String(parsed.prompt || fallback.prompt).trim();
  if (kind === 'anima') {
    const tag = P.safetyLevels[safety].animaTag;
    prompt = prompt.replace(/\b(safe|sensitive|nsfw|explicit)\b/gi, ' ').replace(/\s{2,}/g, ' ').replace(/^\s*,|,\s*$/g, '').trim();
    prompt = prompt ? tag + ', ' + prompt : tag;
  }
  const negativeBase = kind === 'anima' ? String(parsed.negativePrompt || fallback.negativePrompt).trim() : fallback.negativePrompt;
  return { ...fallback, prompt, negativePrompt: P.safetyNegative(safety, negativeBase) };
}

(async () => {
  console.log('=== 실제 앱 경로: 수위 → Anima 안전 태그 ===');
  let ok = 0;
  for (const level of ['sfw', 'mild', 'nsfw', 'explicit']) {
    const r = await expandCreatorPrompt({ kind: 'anima', request: '은발 소녀가 수영복 입고 해변에 서 있다', safety: level });
    const tag = P.safetyLevels[level].animaTag;
    const first = r.prompt.split(',')[0].trim();
    const pass = first === tag;
    if (pass) ok++;
    console.log(`  ${pass ? 'OK  ' : 'FAIL'} ${level.padEnd(9)} 첫 태그="${first}" (기대 ${tag})`);
    console.log(`       neg: ${r.negativePrompt.slice(0, 70)}`);
  }
  console.log(`  → ${ok}/4`);

  console.log('\n=== 한국어 요청이 영문 프롬프트로 나오는지 ===');
  for (const kind of ['real', 'qwen', 'moss']) {
    const r = await expandCreatorPrompt({ kind, request: '비 오는 서울 골목, 파란 우산을 든 여성' });
    const noHangul = !/[\uAC00-\uD7A3]/.test(r.prompt.replace(/"[^"]*"/g, ''));
    console.log(`  ${noHangul ? 'OK  ' : 'FAIL'} ${kind.padEnd(6)} ${r.prompt.length}자: ${r.prompt.slice(0, 110)}`);
  }
})();
