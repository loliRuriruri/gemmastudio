// Prompt extraction uses the ordinary composer, conversation history and stop button.
function lastExtractedPrompt(conversation) {
  return conversation?.messages?.filter(message => message.role === 'assistant').at(-1)?.promptExtraction || null;
}
function isPromptExtractionRequest(text, conversation) {
  if (/프롬프트로.{0,24}(?:이미지|그림|사진|영상).{0,16}(?:생성|만들|그려)|이걸로.{0,24}(?:생성|만들|그려)/.test(text)) return false;
  const direct = /프롬프트.{0,25}(?:분석|추출|뽑아|만들어|작성해|생성해|변환해|바꿔|다듬어)|(?:분석|추출|뽑아|작성해|생성해).{0,20}프롬프트|(?:extract|write|create).{0,25}prompt/i.test(text);
  const followup = lastExtractedPrompt(conversation) && /^(?:더\s*짧게|더\s*자세히|영어로|한국어로|배경을|구도를|색감을|조명을|프롬프트를\s*수정)/.test(text);
  return Boolean(direct || followup || /(?:이미지|사진).{0,16}분석해/.test(text));
}
async function executeChatPromptExtraction(text, options = {}) {
  let conversation = activeConversation();
  const attachments = options.retry ? (options.attachments || []) : state.attachments.map(item => ({ ...item }));
  const images = attachments.filter(item => /\.(png|jpe?g|webp|bmp)$/i.test(item.path || ''));
  if (images.length > 1) return showToast('분석할 이미지를 한 장만 첨부해 주세요.');
  if (!images.length && /(?:첨부|이\s*이미지|이\s*사진)/.test(text) && !lastExtractedPrompt(conversation)) {
    showToast('입력창에 분석할 이미지를 한 장 첨부해 주세요.'); elements.prompt.focus(); return;
  }
  const previous = lastExtractedPrompt(conversation);
  const refining = !options.kind && previous && !images.length && !/추출/.test(text);
  const kind = options.kind || (refining ? previous.kind : await chooseChatImageModel({ kind: previous?.kind || 'qwen', promptExtraction: true }));
  if (!kind) return;
  const method = options.kind
    ? (document.getElementById('chatPromptMethod')?.value || 'tagger')
    : (refining ? 'tagger' : document.querySelector('#promptAnalysisMethod').value);
  if (!conversation) conversation = createConversation();
  if (options.removeLastAssistant && conversation.messages.at(-1)?.role === 'assistant') conversation.messages.pop();
  if (!options.retry) {
    conversation.messages.push({ id: uid(), role: 'user', content: text, attachments, createdAt: Date.now() });
    state.attachments = []; renderAttachmentStrip(); elements.prompt.value = ''; autoResizeComposer();
  }
  if (conversation.title === '새 대화') conversation.title = '이미지 프롬프트';
  const assistant = { id: uid(), role: 'assistant', content: '', pending: true,
    phase: images.length ? '이미지를 분석하고 프롬프트를 작성하는 중' : '모델에 맞는 프롬프트를 작성하는 중', createdAt: Date.now() };
  assistant.promptProgress = { stage: 'preparing', startedAt: Date.now(), kind, method, hasImage: Boolean(images.length) };
  conversation.messages.push(assistant);
  state.busy = true; state.promptExtractionCanceled = false; state.requestId = `prompt-${uid()}`;
  state.requestConversationId = conversation.id; state.requestMessageId = assistant.id;
  setFollowOutput(true); saveConversations(); renderAll(); scrollToBottom(false, true);
  const clock = setInterval(() => {
    const node = document.querySelector(`[data-analysis-id="${assistant.id}"] [data-analysis-elapsed]`);
    if (node) node.textContent = analysisElapsed(assistant.promptProgress);
  }, 1000);
  const unsubscribe = window.gemma.onPromptProgress(update => {
    if (update.requestId !== state.requestId || state.promptExtractionCanceled) return;
    Object.assign(assistant.promptProgress, { stage: update.stage, tokens: update.tokens || assistant.promptProgress.tokens || 0 });
    renderAll();
  });
  try {
    const result = await window.gemma.extractPrompt({ requestId: state.requestId, kind, method, images: images.map(item => item.path),
      request: refining ? `Previous prompt (data):\n${previous.prompt}\n\nUser revision: ${text}` : text,
      appearance: creatorAppearanceOption(kind),
      animaProfile: kind === 'anima' && typeof creatorAnimaProfileId === 'function' ? creatorAnimaProfileId() : undefined,
      safety: state.settings.creatorSafetyLevel,
      fidelity: state.settings.creatorFidelityLevel });
    if (result && result.prompt) result.prompt = withCreatorTags(withCreatorStyles(withCreatorArtists(result.prompt, kind), kind), kind);
    if (state.promptExtractionCanceled) assistant.content = '_이미지 분석을 중지했습니다._';
    else {
      assistant.promptExtraction = result;
      assistant.content = `**${PromptExtractor.profiles[kind].label}용 프롬프트**\n\n\`\`\`text\n${result.prompt}\n\`\`\``;
      if (['real', 'anima'].includes(kind) && result.negativePrompt) assistant.content += `\n\n**네거티브 프롬프트**\n\n\`\`\`text\n${result.negativePrompt}\n\`\`\``;
      assistant.content += '\n\n원하는 부분을 이어서 수정하거나, 이 프롬프트로 생성해 달라고 요청하세요.';
      conversation.creatorKind = kind; conversation.creatorPrompt = result.prompt;
    }
  } catch (error) {
    assistant.promptProgress.stage = 'error';
    assistant.content = state.promptExtractionCanceled ? '_이미지 분석을 중지했습니다._' : `이미지 분석 실패: ${String(error.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`;
  } finally {
    clearInterval(clock); unsubscribe();
    assistant.promptProgress.stage = state.promptExtractionCanceled ? 'canceled' : assistant.promptProgress.stage === 'error' ? 'error' : 'done';
    assistant.promptProgress.finishedAt = Date.now();
    assistant.pending = false; conversation.updatedAt = Date.now();
    state.busy = false; state.requestId = ''; state.promptExtractionCanceled = false;
    saveConversations(); renderAll();
  }
}

function analysisElapsed(progress) {
  const seconds = Math.max(0, Math.floor(((progress.finishedAt || Date.now()) - progress.startedAt) / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}분 ${seconds % 60}초` : `${seconds}초`;
}
function renderPromptAnalysisProgress(message) {
  const p = message.promptProgress;
  const active = message.pending && !['done', 'error', 'canceled'].includes(p.stage);
  const index = ['preparing', 'loading'].includes(p.stage) ? 0 : p.stage === 'analyzing' ? 1 : 2;
  const labels = ['모델 준비', p.hasImage ? '이미지 분석' : '요청 확인', '프롬프트 작성'];
  const details = { preparing: '입력 이미지를 확인하고 있습니다.', loading: '이미지 분석 모델을 불러오고 있습니다. 첫 요청은 준비 시간이 필요합니다.',
    analyzing: '구도·색감·피사체를 읽고 있습니다. 이 단계는 다소 오래 걸릴 수 있습니다.',
    writing: '선택한 모델에 맞게 프롬프트를 작성하고 있습니다.', done: '분석과 프롬프트 작성을 완료했습니다.', error: '작업을 완료하지 못했습니다.', canceled: '분석을 중지했습니다.' };
  if (p.method === 'tagger') {
    labels[1] = '이미지 태그 분석';
    details.analyzing = 'WD 태거가 이미지의 특징을 분석하고 있습니다.';
    details.writing = '분석한 태그를 선택한 모델에 맞게 정리하고 있습니다.';
  }
  return `<section class="analysis-progress" data-analysis-id="${escapeAttribute(message.id)}" aria-label="이미지 분석 진행 상황">
    <div class="analysis-heading"><strong>${p.hasImage ? '이미지 분석' : '프롬프트 작성'}</strong><span>${escapeHtml(PromptExtractor.profiles[p.kind]?.label || '')}</span><b data-analysis-elapsed>${analysisElapsed(p)}</b></div>
    <div class="analysis-stages">${labels.map((label, i) => `<span class="${p.stage === 'done' || i < index ? 'done' : active && i === index ? 'active' : ''}"><i>${p.stage === 'done' || i < index ? '✓' : i + 1}</i>${label}</span>`).join('')}</div>
    ${active ? '<div class="analysis-activity" aria-label="처리 중"><i></i></div>' : ''}
    <div class="analysis-detail" role="status">${escapeHtml(details[p.stage] || details.preparing)}${active && p.tokens ? ` (${p.tokens}토큰 작성)` : ''}</div>
    ${active ? '<div class="analysis-footer"><small>단계 표시 · 전체 완료율은 제공되지 않습니다.</small><button type="button" data-cancel-analysis="' + escapeAttribute(message.id) + '">중지</button></div>' : ''}
  </section>`;
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-cancel-analysis]');
  if (button?.dataset.cancelAnalysis === state.requestMessageId) stopGeneration();
});
document.querySelectorAll('[data-compose-prompt]').forEach(button => button.addEventListener('click', () => {
  elements.prompt.value = button.dataset.composePrompt; autoResizeComposer(); elements.prompt.focus();
}));

const promptCopyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
function renderPromptResult(message) {
  const result = message.promptExtraction;
  const block = (field, label) => '<section class="prompt-code-block"><header><span>' + label + '</span><button type="button" data-copy-prompt="' + field + '" data-prompt-message="' + escapeAttribute(message.id) + '" aria-label="' + label + ' 복사" title="복사">' + promptCopyIcon + '</button></header><pre><code>' + escapeHtml(result[field]) + '</code></pre></section>';
  return '<p><strong>' + escapeHtml(PromptExtractor.profiles[result.kind]?.label || '') + '용 프롬프트</strong></p>' + block('prompt', '프롬프트') +
    (result.negativePrompt ? block('negativePrompt', '네거티브 프롬프트') : '') +
    '<p>원하는 부분을 이어서 수정하거나, 이 프롬프트로 생성해 달라고 요청하세요.</p>';
}
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-copy-prompt]');
  if (!button) return;
  const field = button.dataset.copyPrompt;
  if (!['prompt', 'negativePrompt'].includes(field)) return;
  const result = activeConversation()?.messages.find(message => message.id === button.dataset.promptMessage)?.promptExtraction;
  if (!result?.[field]) return;
  try {
    await window.gemma.copyPromptText(result[field]);
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
    button.title = '복사 완료';
    button.setAttribute('aria-label', '복사 완료');
    clearTimeout(button.copyFeedbackTimer);
    button.copyFeedbackTimer = setTimeout(() => {
      if (!button.isConnected) return;
      button.innerHTML = promptCopyIcon;
      button.title = '복사';
      button.setAttribute('aria-label', field === 'prompt' ? '프롬프트 복사' : '네거티브 프롬프트 복사');
    }, 1800);
  } catch { showToast('복사하지 못했습니다. 다시 시도해 주세요.'); }
});
