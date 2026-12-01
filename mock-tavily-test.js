// Verify tavilySearch() request/response handling against a local mock server.
const http = require('http');
const fs = require('fs');

const src = fs.readFileSync('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/main.js', 'utf8');
const i = src.indexOf('async function tavilySearch');
const j = src.indexOf('async function fetchReadablePage');
let fn = src.slice(i, j);

// Stubs for the helpers the function relies on.
const stripHtml = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normalizeResultUrl = (u) => {
  try { const x = new URL(u); return x.protocol.startsWith('http') ? x.toString() : ''; } catch { return ''; }
};

let captured = null;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    captured = { method: req.method, auth: req.headers.authorization, body: JSON.parse(body) };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      results: [
        { title: '테스트 문서', url: 'https://example.com/a', content: '요약 내용 <b>강조</b>', raw_content: '<p>본문 전체 내용입니다.</p>'.repeat(3) },
        { title: '두번째', url: 'https://example.com/b', content: '짧은 스니펫', raw_content: '' },
        { title: '무효 URL', url: 'notaurl', content: 'x', raw_content: 'y' }
      ]
    }));
  });
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  // Point the extracted function at the mock server.
  fn = fn.replace("'https://api.tavily.com/search'", `'http://127.0.0.1:${port}/search'`);
  const factory = new Function('stripHtml', 'normalizeResultUrl', 'fetch', 'AbortSignal',
    `${fn}; return tavilySearch;`);
  const tavilySearch = factory(stripHtml, normalizeResultUrl, fetch, AbortSignal);

  try {
    const out = await tavilySearch('테스트 질의', 'tvly-test-key');
    console.log('--- 요청 검증 ---');
    console.log('  method:', captured.method === 'POST' ? 'OK' : 'FAIL', captured.method);
    console.log('  authorization:', captured.auth === 'Bearer tvly-test-key' ? 'OK' : 'FAIL', captured.auth);
    console.log('  query:', captured.body.query === '테스트 질의' ? 'OK' : 'FAIL');
    console.log('  include_raw_content:', captured.body.include_raw_content === true ? 'OK' : 'FAIL');
    console.log('  max_results:', captured.body.max_results === 5 ? 'OK' : 'FAIL');
    console.log('--- 응답 처리 ---');
    console.log('  결과 개수(무효 URL 제외):', out.length === 2 ? 'OK' : 'FAIL', out.length);
    console.log('  snippet HTML 제거:', out[0].snippet.includes('<b>') ? 'FAIL' : 'OK', JSON.stringify(out[0].snippet.slice(0, 40)));
    console.log('  raw_content 사용:', out[0].content.includes('본문 전체') ? 'OK' : 'FAIL');
    console.log('  raw_content 없을 때 content 대체:', out[1].content.includes('짧은 스니펫') ? 'OK' : 'FAIL');
  } catch (e) {
    console.log('ERROR:', e.message);
  } finally {
    server.close();
  }
});
