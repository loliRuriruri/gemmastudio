// Korean handling verification for all 4 prompt profiles.
const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');
const ENDPOINT = 'http://127.0.0.1:46454/v1/chat/completions';

async function expand(kind, korean, opts = {}) {
  const messages = P.messages(kind, korean, [], opts);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x', messages, stream: false, reasoning_effort: 'none',
      temperature: 0.55, max_tokens: kind === 'qwen' ? 1600 : 1000
    }),
    signal: AbortSignal.timeout(240000)
  });
  const j = await res.json();
  return P.parse(String(j.choices?.[0]?.message?.content || ''));
}

const hasHangul = s => /[\uAC00-\uD7A3]/.test(s);

(async () => {
  console.log('한국어 입력이 각 모델에서 어떻게 처리되는지 확인\n');

  // 1) 순수 한국어 장면 설명 → 영문 변환
  const cases = [
    ['real', '비 오는 밤, 네온이 번지는 서울 골목에 서 있는 긴 파란 머리 여성'],
    ['anima', '은발 트윈테일 소녀가 벚꽃 아래에서 미소 짓는 애니 일러스트'],
    ['qwen', '미니멀한 카페 포스터, 상단에 "커피" 라고 크게'],
    ['moss', '겨울 산장 앞에서 눈사람을 만드는 아이들']
  ];

  let pass = 0;
  for (const [kind, req] of cases) {
    const r = await expand(kind, req);
    const bodyOk = !hasHangul(r.prompt.replace(/"[^"]*"/g, '')); // 인용부호 안은 제외
    const quoted = (r.prompt.match(/"[^"]*"/g) || []);
    console.log(`[${kind}] ${r.prompt.length}자 | 본문 한글없음=${bodyOk ? 'OK' : 'FAIL'}`);
    console.log(`  ${r.prompt.slice(0, 200)}`);
    if (quoted.length) console.log(`  인용된 화면 텍스트: ${quoted.join(' / ')}`);
    if (bodyOk) pass++;
  }
  console.log(`\n장면→영문 변환: ${pass}/4`);

  // 2) 화면에 한국어 텍스트를 넣어야 하는 경우
  console.log('\n=== 화면 텍스트가 한국어여야 하는 경우 ===');
  const kr = await expand('qwen', '포스터 하단에 "안녕하세요" 라고 정확히 써줘. 미니멀한 디자인.');
  const krQuoted = (kr.prompt.match(/"[^"]*"/g) || []);
  const koreanKept = krQuoted.some(q => hasHangul(q));
  console.log(`  인용 텍스트: ${krQuoted.join(' / ') || '(없음)'}`);
  console.log(`  한국어 원문 유지: ${koreanKept ? 'OK' : 'FAIL'}`);
  console.log(`  본문(설명)은 영문: ${!hasHangul(kr.prompt.replace(/"[^"]*"/g, '')) ? 'OK' : 'FAIL'}`);

  // 3) 수위 + 한국어 조합
  console.log('\n=== 수위 + 한국어 조합 ===');
  for (const level of ['sfw', 'explicit']) {
    const r = await expand('anima', '은발 소녀가 수영복 입고 해변에 서 있다', { safety: level });
    const tag = P.safetyLevels[level].animaTag;
    console.log(`  ${level.padEnd(9)} → ${r.prompt.split(',').slice(0, 3).map(s => s.trim()).join(', ')} (기대 태그: ${tag})`);
  }

  // 4) 충실도 + 한국어 조합
  console.log('\n=== 충실도 + 한국어 조합 ===');
  const req4 = '빨간 우산을 든 여성이 골목에 서 있다';
  for (const f of ['strict', 'creative']) {
    const r = await expand('real', req4, { fidelity: f });
    console.log(`  ${f.padEnd(9)} ${r.prompt.length}자: ${r.prompt.slice(0, 130)}`);
  }
})();
