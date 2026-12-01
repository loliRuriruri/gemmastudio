const fs = require('fs');
const code = fs.readFileSync('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/main.js', 'utf8');

const i = code.indexOf('async function tavilySearch');
const j = code.indexOf('async function fetchReadablePage');
if (i < 0 || j < 0) { console.log('EXTRACT_FAIL'); process.exit(1); }
const fn = code.slice(i, j);
console.log('tavilySearch 길이:', fn.length, 'bytes');
for (const k of ['api.tavily.com', 'Bearer', 'include_raw_content', 'max_results', 'normalizeResultUrl', 'AbortSignal.timeout(15000)']) {
  console.log('  ' + (fn.includes(k) ? 'OK  ' : 'MISS') + ' ' + k);
}

const w = code.indexOf('async function webSearch');
const we = code.indexOf('async function runSearchSelfTest');
const ws = code.slice(w, we);
console.log('--- webSearch 분기 ---');
console.log('  tavily 분기:', ws.includes("provider === 'tavily'") ? 'OK' : 'MISS');
console.log('  키 검증:', ws.includes('Tavily API 키를 설정에 입력해 주세요') ? 'OK' : 'MISS');
console.log('  페이지수집 생략(slice 4):', ws.includes('slice(0, 4)') ? 'OK' : 'MISS');

const d = code.indexOf('const defaults');
const de = code.indexOf('};', d);
const ds = code.slice(d, de);
console.log('--- defaults ---');
console.log('  tavilyApiKey:', ds.includes('tavilyApiKey') ? 'OK' : 'MISS');
