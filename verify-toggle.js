// Verify the toggle gates translation in both Creator Hub and chat-command paths.
const fs = require('fs');
const code = fs.readFileSync('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/renderer.js', 'utf8');

function check(label, ok) { console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}`); }

console.log('=== 1) Creator Hub 생성 경로 (startCreatorGeneration) ===');
const gen = code.slice(code.indexOf('async function startCreatorGeneration'));
const genBody = gen.slice(0, gen.indexOf('const randomMode'));
check('translateEnabled 변수 존재', genBody.includes('const translateEnabled = state.settings.creatorPromptTranslate !== false'));
check('변환이 translateEnabled 로 게이트됨', genBody.includes('if (translateEnabled && !creatorRandomMode'));
check('꺼짐 상태 메시지 분기', genBody.includes("'생성 요청을 준비하는 중'"));

console.log('\n=== 2) 채팅 명령 경로 (executeCreatorCommand) ===');
const exec = code.slice(code.indexOf('async function executeCreatorCommand'));
const execBody = exec.slice(0, exec.indexOf('updateCreatorCommandMessage'));
check('꺼짐 시 원문 사용 분기', execBody.includes('state.settings.creatorPromptTranslate === false'));
check('꺼짐 시 원문 그대로 prompt 설정', execBody.includes('prompt: command.prompt || text'));
check('그 외에는 expandCreatorPrompt 호출', execBody.includes('await window.gemma.expandCreatorPrompt'));

console.log('\n=== 3) 토글 즉시 저장 ===');
const toggle = code.slice(code.indexOf("$('#creatorPromptTranslateToggle').addEventListener"));
check('change 리스너 등록', toggle.length > 0);
check('settings 저장 호출', toggle.includes('saveSettings({ ...state.settings, creatorPromptTranslate: enabled })'));
check('다이얼로그 체크박스 동기화', toggle.includes("$('#creatorPromptTranslateInput').checked = enabled"));
check('사용자 피드백 토스트', toggle.includes('프롬프트 자동 변환을'));

console.log('\n=== 4) 설정 다이얼로그 로드/저장 ===');
check('로드 시 체크 상태 반영', code.includes("$('#creatorPromptTranslateInput').checked = state.settings.creatorPromptTranslate !== false"));
check('저장 시 값 포함', code.includes('creatorPromptTranslate: $(\'#creatorPromptTranslateInput\').checked'));

console.log('\n=== 5) main.js 기본값 ===');
const main = fs.readFileSync('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/main.js', 'utf8');
check('defaults 에 true 로 추가', main.includes('creatorPromptTranslate: true'));
check('readSettings 가 defaults 병합', main.includes('{ ...defaults, ...saved }'));

console.log('\n=== 6) HTML 마크업 ===');
const html = fs.readFileSync('I:/GemmaStudio_Deployment/_dgx_work/asar2/src/index.html', 'utf8');
check('액션바 토글', html.includes('id="creatorPromptTranslateToggle"'));
check('설정 체크박스', html.includes('id="creatorPromptTranslateInput"'));
check('기본 checked', (html.match(/creatorPromptTranslate\w*"[^>]*checked/g) || []).length >= 2);
