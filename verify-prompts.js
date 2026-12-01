const P = require('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/prompt-extractor.js');

console.log('profiles:', Object.keys(P.profiles).join(','));

for (const kind of ['real', 'anima', 'qwen', 'moss', 'video']) {
  const m = P.messages(kind, '비 오는 도쿄 거리에서 파란 머리 소녀', []);
  const sys = m[0].content;
  console.log(`\n[${kind}] sys=${sys.length}자`);
  const checks = {
    'JSON 출력 요구': sys.includes('Return ONLY valid JSON'),
    '영문 요구': sys.includes('must be in English'),
  };
  console.log('  기본:', Object.entries(checks).map(([k, v]) => `${v ? 'OK' : 'FAIL'} ${k}`).join(' | '));
}

// 모델별 고유 규칙 확인
const spec = {
  real: ['FAITHFULNESS FIRST', 'Do not invent specific clothing', 'No bullets'],
  anima: ['score tags are the ONLY tags that keep underscores', 'prefix an artist tag with @', 'Gelbooru'],
  qwen: ['observer reporting what is in the frame', 'Banned: quality boosters', 'Give lighting its own explicit sentence', 'Close with exactly one sentence'],
  moss: ['Default to a CAPTION', 'Layout JSON'],
  video: ['A still image does not establish actual motion']
};
for (const [kind, keys] of Object.entries(spec)) {
  const sys = P.messages(kind, 'test', [])[0].content;
  console.log(`\n[${kind}] 공식 지침 반영:`);
  for (const k of keys) console.log(`  ${sys.includes(k) ? 'OK  ' : 'MISS'} ${k}`);
}

// 편집 분기
const qwenEdit = P.messages('qwen', '배경을 바꿔줘', [])[0].content;
const qwenGen = P.messages('qwen', '새 이미지 생성', [])[0].content;
console.log('\n[qwen] Edit 분기:', qwenEdit.includes('image-EDITING') ? 'OK' : 'MISS');
console.log('[qwen] 생성 분기(편집 지침 없음):', qwenGen.includes('image-EDITING') ? 'FAIL' : 'OK');
console.log('[qwen] <image1> 규칙(편집시):', qwenEdit.includes('<image1>') ? 'OK' : 'MISS');

// 기본 네거티브
console.log('\n기본 네거티브:');
for (const k of ['real', 'anima', 'qwen', 'moss']) {
  const n = P.defaultNegative(k);
  console.log(`  ${k}: ${n ? n.slice(0, 50) : '(없음)'}`);
}

// parse 견고성
console.log('\nparse 테스트:');
const cases = [
  ['{"prompt":"a cat","negativePrompt":""}', true],
  ['```json\n{"prompt":"a dog"}\n```', true],
  ['잡설 {"prompt":"a bird"} 뒷말', true],
  ['{"negativePrompt":"x"}', false]
];
for (const [input, shouldPass] of cases) {
  let ok = false;
  try { const r = P.parse(input); ok = !!r.prompt; } catch { ok = false; }
  console.log(`  ${ok === shouldPass ? 'OK  ' : 'FAIL'} ${JSON.stringify(input).slice(0, 45)} -> ${ok}`);
}
