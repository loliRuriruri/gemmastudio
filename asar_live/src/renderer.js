
const systemThemeQuery = matchMedia('(prefers-color-scheme: light)');
const startupParams = new URLSearchParams(location.search);
const forcedTestTheme = startupParams.get('theme');
const deploymentUi = startupParams.get('deployment') === '1';
const creatorLayoutTest = startupParams.get('layoutTest') === '1';
document.documentElement.dataset.deployment = String(deploymentUi);
let lastCreatorCompletionKey = '';
let creatorCompletionAudioContext = null;
const creatorCompletionChimeNotes = [523.25, 659.25];
const creatorPromptShortcutIds = ['creatorRealFixedTags', 'creatorVideoFixedTags', 'creatorAnimaFixedTags',
  'creatorTextVideoPrompt', 'creatorImageVideoPrompt', 'creatorAudioPrompt',
  'creatorRealPrompt', 'creatorRealImagePrompt', 'creatorQwenPrompt', 'creatorMossPrompt', 'creatorMossNegative', 'creatorMingPrompt', 'creatorMingNegative',
  'creatorAnimaPrompt', 'creatorAnimaImagePrompt', 'creatorAnimaNegative'
];

function isCreatorGenerateShortcut(event) {
  return Boolean(event.ctrlKey && !event.altKey && !event.shiftKey && event.key === 'Enter');
}

function prepareCreatorCompletionChime() {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return null;
  creatorCompletionAudioContext ||= new AudioContextType();
  const context = creatorCompletionAudioContext;
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
}

function playCreatorCompletionChime() {
  const context = prepareCreatorCompletionChime();
  if (!context) return;
  const play = () => {
    const now = context.currentTime + 0.02;
    creatorCompletionChimeNotes.forEach((frequency, index) => {
      const start = now + index * 0.3;
      for (const [multiple, peak] of [[1, 0.16], [2.01, 0.035]]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency * multiple, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.44);
      }
    });
  };
  if (context.state === 'suspended') context.resume().then(play).catch(() => {});
  else play();
}
let themePreference = ['system', 'light', 'dark'].includes(forcedTestTheme)
  ? forcedTestTheme
  : (localStorage.getItem('gemma-studio-theme') || (deploymentUi ? 'light' : 'dark'));
if (!['system', 'light', 'dark'].includes(themePreference)) themePreference = deploymentUi ? 'light' : 'dark';

function resolvedTheme(preference = themePreference) {
  return preference === 'system' ? (systemThemeQuery.matches ? 'light' : 'dark') : preference;
}

// Colors should swap instantly on theme changes instead of animating from the previous theme.
function suppressThemeTransitions() {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
}

document.documentElement.dataset.theme = resolvedTheme();
suppressThemeTransitions();

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const layoutTestMode = startupParams.get('layoutTest') === '1';

const elements = {
  body: document.body,
  sidebar: $('#sidebar'),
  sidebarToggle: $('#sidebarToggle'),
  sidebarCollapseButton: $('#sidebarCollapseButton'),
  newChat: $('#newChatButton'),
  threadSearch: $('#threadSearch'),
  threadList: $('#threadList'),
  chatTitle: $('#chatTitle'),
  headerSubtitle: $('#headerSubtitle'),
  mainPanel: $('#mainPanel'),
  statusButton: $('#statusButton'),
  creatorHubButton: $('#creatorHubButton'),
  creatorHubLabel: $('#creatorHubLabel'),
  creatorHubDot: $('#creatorHubDot'),
  creatorPage: $('#creatorPage'),
  creatorPageDot: $('#creatorPageDot'),
  creatorPageStatus: $('#creatorPageStatus'),
  creatorEngineProgress: $('#creatorEngineProgress'),
  creatorLoading: $('#creatorLoading'),
  creatorLoadingTitle: $('#creatorLoadingTitle'),
  creatorLoadingDetail: $('#creatorLoadingDetail'),
  creatorRetryButton: $('#creatorRetryButton'),
  creatorStudio: $('#creatorStudio'),
  creatorStudioMain: $('.creator-studio-main'),
  comicPageCanvas: $('#comicPageCanvas'),
  comicSelectionKind: $('#comicSelectionKind'),
  comicSelectionName: $('#comicSelectionName'),
  comicSelectionText: $('#comicSelectionText'),
  comicGeometryX: $('#comicGeometryX'),
  comicGeometryY: $('#comicGeometryY'),
  comicGeometryW: $('#comicGeometryW'),
  comicGeometryH: $('#comicGeometryH'),
  comicBubbleStyle: $('#comicBubbleStyle'),
  comicPanelShot: $('#comicPanelShot'),
  comicPanelCharacters: $('#comicPanelCharacters'),
  comicPanelImagePrompt: $('#comicPanelImagePrompt'),
  comicPanelNegativePrompt: $('#comicPanelNegativePrompt'),
  comicPanelMotionPrompt: $('#comicPanelMotionPrompt'),
  comicDirectorProgress: $('#comicDirectorProgress'),
  comicDirectorStatus: $('#comicDirectorStatus'),
  comicDirectorElapsed: $('#comicDirectorElapsed'),
  comicDirectorCancelButton: $('#comicDirectorCancelButton'),
  comicTaskProgress: $('#comicTaskProgress'),
  comicExportButton: $('#comicExportButton'),
  comicExportWebpButton: $('#comicExportWebpButton'),
  comicUndoButton: $('#comicUndoButton'),
  comicRedoButton: $('#comicRedoButton'),
  creatorVideoMode: $('#creatorVideoMode'),
  creatorVideoQuality: $('#creatorVideoQuality'),
  creatorVideoQualityField: $('#creatorVideoQualityField'),
  creatorVideoQualityNote: $('#creatorVideoQualityNote'),
  creatorVideoAspect: $('#creatorVideoAspect'),
  creatorVideoMegapixels: $('#creatorVideoMegapixels'),
  creatorVideoCalculated: $('#creatorVideoCalculated'),
  creatorTextVideoPromptField: $('#creatorTextVideoPromptField'),
  creatorImageVideoPromptField: $('#creatorImageVideoPromptField'),
  creatorVideoPromptHeading: $('#creatorVideoPromptHeading'),
  creatorV2VAudioToggle: $('#creatorV2VAudioToggle'),
  creatorV2VIncludeAudio: $('#creatorV2VIncludeAudio'),
  creatorAudioToggle: $('#creatorAudioToggle'),
  creatorEnableVideoAudio: $('#creatorEnableVideoAudio'),
  creatorAudioPromptField: $('#creatorAudioPromptField'),
  creatorSpeechRow: $('#creatorSpeechRow'),
  creatorVideoSourceRow: $('#creatorVideoSourceRow'),
  creatorVideoSourceName: $('#creatorVideoSourceName'),
  creatorImageSourceLabel: $('#creatorImageSourceLabel'),
  creatorReferenceVideoRow: $('#creatorReferenceVideoRow'),
  creatorReferenceVideoName: $('#creatorReferenceVideoName'),
  creatorPickImageButton: $('#creatorPickImageButton'),
  creatorPickVideoButton: $('#creatorPickVideoButton'),
  creatorRealMode: $('#creatorRealMode'),
  creatorRealModeBar: $('#creatorRealModeBar'),
  creatorRealTextPromptField: $('#creatorRealTextPromptField'),
  creatorRealImagePromptField: $('#creatorRealImagePromptField'),
  creatorRealSourceRow: $('#creatorRealSourceRow'),
  creatorRealSourceName: $('#creatorRealSourceName'),
  creatorRealFidelityField: $('#creatorRealFidelityField'),
  creatorRealUseTextFusionLora: $('#creatorRealUseTextFusionLora'),
  creatorRealTextFusionStrength: $('#creatorRealTextFusionStrength'),
  creatorRealHiresUpscaler: $('#creatorRealHiresUpscaler'),
  creatorRealHiresDenoise: $('#creatorRealHiresDenoise'),
  creatorRealHiresScale: $('#creatorRealHiresScale'),
  creatorPickRealImageButton: $('#creatorPickRealImageButton'),
  creatorAnimaMode: $('#creatorAnimaMode'),
  creatorAnimaModeBar: $('#creatorAnimaModeBar'),
  creatorAnimaTextPromptField: $('#creatorAnimaTextPromptField'),
  creatorAnimaImagePromptField: $('#creatorAnimaImagePromptField'),
  creatorAnimaSourceRow: $('#creatorAnimaSourceRow'),
  creatorAnimaSourceName: $('#creatorAnimaSourceName'),
  creatorAnimaDenoiseField: $('#creatorAnimaDenoiseField'),
  creatorPickAnimaImageButton: $('#creatorPickAnimaImageButton'),
  creatorAnimaUseLoras: $('#creatorAnimaUseLoras'),
  creatorAnimaLoraSettings: $('#creatorAnimaLoraSettings'),
  creatorAnimaLoraStatus: $('#creatorAnimaLoraStatus'),
  creatorAnimaLoraList: $('#creatorAnimaLoraList'),
  creatorRefreshAnimaLoras: $('#creatorRefreshAnimaLoras'),
  creatorAddAnimaLora: $('#creatorAddAnimaLora'),
  creatorUseSpeech: $('#creatorUseSpeech'),
  creatorDialogue: $('#creatorDialogue'),
  creatorGenerateButton: $('#creatorGenerateButton'),
  creatorCancelButton: $('#creatorCancelButton'),
  creatorJobStatus: $('#creatorJobStatus'),
  creatorJobPercent: $('#creatorJobPercent'),
  creatorJobElapsed: $('#creatorJobElapsed'),
  creatorJobProgress: $('#creatorJobProgress'),
  creatorResultPath: $('#creatorResultPath'),
  creatorHiresFixButton: $('#creatorHiresFixButton'),
  creatorPreviewKind: $('#creatorPreviewKind'),
  creatorPreviewStage: $('#creatorPreviewStage'),
  creatorPreviewEmpty: $('#creatorPreviewEmpty'),
  creatorPreviewImage: $('#creatorPreviewImage'),
  creatorPreviewVideo: $('#creatorPreviewVideo'),
  creatorGallery: $('#creatorGallery'),
  creatorRefreshGallery: $('#creatorRefreshGallery'),
  creatorOpenFolder: $('#creatorOpenFolder'),
  themeToggle: $('#themeToggle'),
  statusDot: $('#statusDot'),
  statusText: $('#statusText'),
  backendBanner: $('#backendBanner'),
  bannerTitle: $('#bannerTitle'),
  bannerText: $('#bannerText'),
  bannerAction: $('#bannerAction'),
  scroll: $('#conversationScroll'),
  composerWrap: $('#composerWrap'),
  jumpToBottom: $('#jumpToBottom'),
  emptyState: $('#emptyState'),
  messageList: $('#messageList'),
  checkpoints: $('#conversationCheckpoints'),
  checkpointList: $('#checkpointList'),
  checkpointCount: $('#checkpointCount'),
  prompt: $('#promptInput'),
  send: $('#sendButton'),
  attachmentStrip: $('#attachmentStrip'),
  fileDropOverlay: $('#fileDropOverlay'),
  attachButton: $('#attachButton'),
  workspaceButton: $('#workspaceButton'),
  workspaceLabel: $('#workspaceLabel'),
  modeChip: $('#modeChip'),
  modeMenu: $('#modeMenu'),
  webToggle: $('#webToggle'),
  deepThinkToggle: $('#deepThinkToggle'),
  tokenHint: $('#tokenHint'),
  exportButton: $('#exportButton'),
  moreButton: $('#moreButton'),
  conversationMenu: $('#conversationMenu'),
  threadContextMenu: $('#threadContextMenu'),
  creatorResultContextMenu: $('#creatorResultContextMenu'),
  creatorLightbox: $('#creatorLightbox'),
  creatorLightboxClose: $('#creatorLightboxClose'),
  creatorLightboxMedia: $('#creatorLightboxMedia'),
  creatorLightboxImage: $('#creatorLightboxImage'),
  creatorLightboxVideo: $('#creatorLightboxVideo'),
  creatorLightboxCaption: $('#creatorLightboxCaption'),
  creatorLightboxZoomHint: $('#creatorLightboxZoomHint'),
  creatorLightboxZoom: $('#creatorLightboxZoom'),
  settingsButton: $('#settingsButton'),
  settingsDialog: $('#settingsDialog'),
  settingsForm: $('#settingsForm'),
  logDialog: $('#logDialog'),
  logOutput: $('#logOutput'),
  confirmDialog: $('#confirmDialog'),
  confirmDialogTitle: $('#confirmDialogTitle'),
  confirmDialogMessage: $('#confirmDialogMessage'),
  confirmDialogCancel: $('#confirmDialogCancel'),
  confirmDialogAccept: $('#confirmDialogAccept'),
  toast: $('#toast')
};

if (deploymentUi) {
  $('#creatorRealModelDescription').textContent = 'Krea 2 Turbo INT8 · 텍스트 생성 / R2I / 인페인트 / 이미지 편집';
  $('#creatorRealModelBadge').textContent = 'KREA 2';
  $('#gpuLayersHint').textContent = '원격 추론에서는 미사용';
}

const modeMeta = {
  assistant: { label: '일반 비서', subtitle: '일반 비서' },
  writer: { label: '글쓰기', subtitle: '글쓰기 파트너' },
  search: { label: '웹 리서치', subtitle: '출처 기반 웹 리서치' },
  agent: { label: '컴퓨터 작업', subtitle: '파일 편집 · 명령 실행' }
};

const PROMPT_INSPECTOR_KINDS = ['real', 'anima', 'qwen', 'moss', 'ming', 'video'];
const PROMPT_INSPECTOR_LABELS = {
  real: 'Krea 2 실사', anima: 'Anima 2D', qwen: 'Qwen Image 2.1', moss: 'MOSS-Image', ming: 'Ming 0.2 Design', video: 'MiniMax H3 영상'
};
const PROMPT_CONVERSIONS_KEY = 'gemma-studio-prompt-conversions';
const PROMPT_CONVERSION_SLOTS_KEY = 'gemma-studio-prompt-slots';
const PROMPT_PRESERVE_MANUAL_KEY = 'gemma-studio-preserve-manual-tags';

let state = {
  conversations: [],
  activeId: '',
  mode: 'assistant',
  webSearch: false,
  deepThink: false,
  attachments: [],
  workspacePath: '',
  busy: false,
  requestId: '',
  requestConversationId: '',
  requestMessageId: '',
  backend: { state: 'stopped', logs: [] },
  models: { state: 'idle', allReady: false, missingCount: 0, files: [] },
  creator: { state: 'missing', installed: false, ready: false },
  creatorOpen: false,
  creatorTab: 'video',
  creatorGenerating: false,
  creatorConverting: false,
  creatorGenerationStartedAt: 0,
  creatorGenerationElapsed: 0,
  creatorGenerationTimer: 0,
  creatorSourceImage: '',
  creatorSourceVideo: '',
  creatorRealSourceImage: '',
  creatorAnimaSourceImage: '',
  creatorAnimaSourceMeta: {},
  creatorCompareSourceMode: false,
  creatorAnimaSnapRefImage: '',
  creatorAnimaSnapRefImage2: '',
  creatorAnimaSnapRefImage3: '',
  creatorAnimaSnapRefDuoImage1: '',
  creatorAnimaSnapRefDuoImage2: '',
  creatorAnimaSnapRefMixStyleImage: '',
  creatorAnimaSnapRefMixSlots: [],
  creatorAnimaSnapRefReferences: [],
  creatorAnimaSnapRefMixMeta: {},
  creatorAnimaSnapRefFolded: false,
  creatorAnimaSnapRefExtrasFolded: true,
  creatorMossSnapRefImage: '',
  creatorMossSnapRefImage2: '',
  creatorMossSnapRefImage3: '',
  creatorMossSnapRefImage4: '',
  creatorMossSnapRefFolded: false,
  creatorMossSnapRefExtrasFolded: true,
  creatorMingSourceImage: '',
  creatorMingSourceImages: [],
  creatorMingImageMeta: {},
  creatorMingRegionsList: [],
  creatorMingSelectedRegionId: '',
  creatorMingModePrompts: { text: '', image: '', layer: '' },
  creatorAnimaRsFolded: false,
  creatorLatestItem: null,
  creatorLatestByKind: { video: null, real: null, anima: null, qwen: null, moss: null, ming: null },
  creatorCommandConversationId: '',
  creatorCommandMessageId: '',
  creatorCommandRunning: false,
  contextThreadId: '',
  creatorResultContextItem: null,
  settings: null,
  appInfo: null,
  promptConversions: loadPromptConversions(),
  promptConversionSlots: loadPromptConversionSlots(),
  promptInspectorKind: 'real',
  // C5: the inspector starts folded to its header row; the choice is remembered.
  promptInspectorOpen: (() => { try { return localStorage.getItem('gemma-studio-cpi-open') === '1'; } catch { return false; } })(),
  promptInspectorPinned: false,
  streamFrame: 0,
  followOutput: true,
  lastRenderedConversationId: ''
};

let creatorAnimaLoraCatalog = [];
let creatorAnimaLoraSlots = [];

function uid() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function summarizePromptForTitle(input) {
  let title = String(input || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[.!?~。！？]+$/, '')
    .trim();
  title = title
    .replace(/^(안녕하세요|안녕|저기|질문(?:이|을)?\s*(?:있는데|할게요?)?|부탁(?:이|을)?\s*(?:있는데|할게요?)?)[,.:!?\s]*/i, '')
    .replace(/^이\s+(?=[가-힣A-Za-z0-9])/i, '')
    .replace(/폴더\s*안의\s*/g, '폴더 ')
    .replace(/파일\s*이름/g, '파일명')
    .replace(/모델(?:을|를)?\s*로컬에서\s*(?:돌릴|실행할)\s*때/g, '로컬 구동')
    .replace(/로컬에서\s*(?:돌리는|실행하는)/g, '로컬 구동')
    .replace(/\s*필요한\s*/g, ' ')
    .replace(/양자화별/g, '양자화')
    .replace(/\s*자세히\s*/g, ' ')
    .replace(/더\s*자연스럽고\s*설득력\s*있게/g, '자연스러움·설득력 중심으로')
    .replace(/(코드|글|문서|메일|보고서|문장|계획서|목록)(?:을|를)\s*작성/g, '$1 작성')
    .replace(/(?:비교|분석|요약|정리|번역|추천)(?:해서|해)?\s*(?:알려|정리해)?\s*(?:줘|주세요|줄래요?)$/i, match => {
      const action = match.match(/비교|분석|요약|정리|번역|추천/i)?.[0] || '';
      return ` ${action}`;
    })
    .replace(/(?:설명\s*해\s*줘(?:요)?|설명해\s*줄래(?:요)?|설명\s*부탁(?:해요)?)$/i, ' 설명')
    .replace(/(?:작성\s*해\s*줘(?:요)?|작성해\s*줄래(?:요)?)$/i, ' 작성')
    .replace(/(?:만들어\s*줘(?:요)?|만들어\s*줄래(?:요)?)$/i, ' 만들기')
    .replace(/(?:고쳐\s*(?:줘(?:요)?|주세요)|수정\s*해\s*(?:줘(?:요)?|주세요))$/i, ' 수정')
    .replace(/(?:비교\s*해\s*줘(?:요)?|분석\s*해\s*줘(?:요)?|요약\s*해\s*줘(?:요)?|번역\s*해\s*줘(?:요)?|추천\s*해\s*줘(?:요)?)$/i, match => ` ${match.replace(/\s*해\s*줘(?:요)?$/i, '').trim()}`)
    .replace(/(?:알려\s*줘(?:요)?|찾아\s*줘(?:요)?|해\s*줄래(?:요)?|해\s*주세요|해\s*줘(?:요)?|가능할까(?:요)?)$/i, '')
    .replace(/^["'“”‘’#*\s]+|["'“”‘’#*.,!?~。！？\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) title = '새 대화';
  if (title.length > 32) {
    const action = title.match(/(?:설명|작성|만들기|수정|비교|분석|요약|정리|번역|추천)$/)?.[0] || '';
    const prefixLimit = action ? 31 - action.length : 32;
    const shortened = title.slice(0, prefixLimit).replace(/\s+\S*$/, '').trim();
    const prefix = shortened.length >= 12 ? shortened : title.slice(0, prefixLimit).trim();
    title = action && !prefix.endsWith(action) ? `${prefix} ${action}` : prefix;
  }
  return title;
}

function applyThemePreference(preference, { persist = true } = {}) {
  if (!['system', 'light', 'dark'].includes(preference)) return;
  themePreference = preference;
  if (persist && !forcedTestTheme) localStorage.setItem('gemma-studio-theme', preference);
  const theme = resolvedTheme(preference);
  suppressThemeTransitions();
  document.documentElement.dataset.theme = theme;
  elements.themeToggle.title = theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환';
  elements.themeToggle.setAttribute('aria-label', elements.themeToggle.title);
  const radio = $(`input[name="themePreference"][value="${preference}"]`);
  if (radio) radio.checked = true;
  window.gemma.applyTheme(theme).catch(() => {});
}

async function loadConversations() {
  let legacy = [];
  const legacyRaw = localStorage.getItem('gemma-studio-conversations') || '';
  try {
    const parsed = JSON.parse(legacyRaw || '[]');
    if (Array.isArray(parsed)) legacy = parsed;
  } catch {}
  const stored = await window.gemma.getConversations();
  state.conversations = stored?.exists && Array.isArray(stored.conversations)
    ? stored.conversations
    : legacy;
  state.conversations = state.conversations.filter(item => item?.messages?.length || item?.title !== '새 대화');
  for (const conversation of state.conversations) {
    const firstUserMessage = conversation?.messages?.find(message => message?.role === 'user' && String(message.content || '').trim());
    if (conversation?.title === '새 대화' && firstUserMessage) {
      conversation.title = summarizePromptForTitle(firstUserMessage.content);
      conversation.titleOrigin = 'auto-fallback';
      delete conversation.autoTitlePrompt;
    }
  }
  state.activeId = state.conversations.some(item => item.id === stored?.activeId) ? stored.activeId : (state.conversations[0]?.id || '');
  if (legacyRaw) {
    const preserved = {};
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && !['gemma-studio-conversations', 'gemma-studio-active'].includes(key)) preserved[key] = localStorage.getItem(key);
    }
    await window.gemma.saveConversations({ conversations: state.conversations.slice(0, 100), activeId: state.activeId });
    await window.gemma.purgeLegacyConversationStorage();
    for (const [key, value] of Object.entries(preserved)) if (value !== null) localStorage.setItem(key, value);
  }
  // A launch always gets its own empty draft while completed conversations remain in the history.
  createConversation();
}

let conversationSaveQueue = Promise.resolve();
function saveConversations() {
  const payload = JSON.parse(JSON.stringify({ conversations: state.conversations.slice(0, 100), activeId: state.activeId }));
  conversationSaveQueue = conversationSaveQueue
    .catch(() => {})
    .then(() => window.gemma.saveConversations(payload))
    .catch(error => showToast(`대화 저장 실패: ${error.message}`));
}

function activeConversation() {
  return state.conversations.find(item => item.id === state.activeId);
}

function createConversation() {
  const conversation = {
    id: uid(),
    title: '새 대화',
    mode: state.mode || 'assistant',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: []
  };
  state.conversations.unshift(conversation);
  state.activeId = conversation.id;
  state.mode = conversation.mode;
  state.webSearch = state.mode === 'search';
  saveConversations();
  renderAll();
  elements.prompt.focus();
  return conversation;
}

function startAutomaticTitle(conversation, prompt) {
  const source = String(prompt || '').trim();
  if (!conversation || !source) return null;
  conversation.title = summarizePromptForTitle(source);
  conversation.autoTitlePrompt = source;
  conversation.titleOrigin = 'auto-pending';
  return { conversationId: conversation.id, prompt: source };
}

function pendingTitleRequest(conversation) {
  return conversation?.titleOrigin === 'auto-pending' && conversation.autoTitlePrompt
    ? { conversationId: conversation.id, prompt: conversation.autoTitlePrompt }
    : null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('`', '&#096;');
}

const attachmentImageExtensions = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'svg', 'avif']);
const attachmentCodeExtensions = new Set(['js', 'jsx', 'ts', 'tsx', 'html', 'css', 'py', 'ps1', 'cs', 'java', 'cpp', 'c', 'h', 'go', 'rs', 'sql', 'json', 'xml', 'yaml', 'yml']);

function attachmentExtension(item) {
  const explicit = String(item?.extension || '').replace(/^\./, '').trim().toLowerCase();
  if (explicit) return explicit;
  const name = String(item?.name || item?.path || '');
  const match = name.match(/\.([^.\\/]+)$/);
  return match ? match[1].toLowerCase() : '';
}

function attachmentType(item) {
  const extension = attachmentExtension(item);
  if (attachmentImageExtensions.has(extension)) return 'image';
  if (extension === 'pdf') return 'pdf';
  if (['doc', 'docx', 'odt', 'rtf'].includes(extension)) return 'document';
  if (['xls', 'xlsx', 'ods', 'csv', 'tsv'].includes(extension)) return 'sheet';
  if (['ppt', 'pptx', 'odp'].includes(extension)) return 'slides';
  if (['zip', '7z', 'rar', 'tar', 'gz'].includes(extension)) return 'archive';
  if (['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg'].includes(extension)) return 'audio';
  if (['mp4', 'mov', 'mkv', 'avi', 'webm'].includes(extension)) return 'video';
  if (attachmentCodeExtensions.has(extension)) return 'code';
  if (item?.kind === 'text' || ['txt', 'md', 'log', 'ini', 'toml'].includes(extension)) return 'text';
  return 'file';
}

function attachmentTypeLabel(item) {
  const extension = attachmentExtension(item);
  if (!extension) return 'FILE';
  return (extension === 'jpeg' ? 'JPG' : extension).slice(0, 4).toUpperCase();
}

function formatAttachmentSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size < 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.max(0.1, size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentVisualMarkup(item) {
  const type = attachmentType(item);
  const preview = type === 'image' ? String(item?.previewUrl || '') : '';
  return `<span class="attachment-visual type-${type}" aria-hidden="true"><b>${escapeHtml(attachmentTypeLabel(item))}</b>${preview ? `<img src="${escapeAttribute(preview)}" alt="">` : ''}</span>`;
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function inlineMarkdown(value, useCitations) {
  let text = value;
  const inlineCode = [];
  text = text.replace(/`([^`]+)`/g, (_, code) => {
    const token = `@@INLINECODE${inlineCode.length}@@`;
    inlineCode.push(`<code>${code}</code>`);
    return token;
  });
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, href) => {
    const safe = safeHttpUrl(href);
    return safe ? `<a href="${escapeAttribute(safe)}" data-external="true">${label}</a>` : label;
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  text = text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?])/g, '$1<em>$2</em>');
  if (useCitations) text = text.replace(/\[(\d{1,2})\]/g, '<button class="citation" data-source-index="$1">[$1]</button>');
  text = text.replace(/@@INLINECODE(\d+)@@/g, (_, index) => inlineCode[Number(index)] || '');
  return text;
}

function renderMarkdown(input, useCitations = false) {
  if (!input) return '';
  const codeBlocks = [];
  let source = String(input).replace(/```([\w.+-]*)\s*\n?([\s\S]*?)```/g, (_, language, code) => {
    const token = `@@CODEBLOCK${codeBlocks.length}@@`;
    codeBlocks.push(`<div class="code-block"><div class="code-block-head"><span>${escapeHtml(language || 'text')}</span><button type="button" data-code-copy title="코드 복사">${COPY_ICON}<span>복사</span></button></div><pre data-language="${escapeAttribute(language || 'text')}"><code>${escapeHtml(code.trimEnd())}</code></pre></div>`);
    return `\n${token}\n`;
  });
  source = escapeHtml(source);
  const lines = source.split(/\r?\n/);
  const output = [];
  let paragraph = [];
  let listType = '';

  const flushParagraph = () => {
    if (!paragraph.length) return;
    output.push(`<p>${inlineMarkdown(paragraph.join('<br>'), useCitations)}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (!listType) return;
    output.push(`</${listType}>`);
    listType = '';
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const codeMatch = trimmed.match(/^@@CODEBLOCK(\d+)@@$/);
    if (codeMatch) {
      flushParagraph(); closeList();
      output.push(codeBlocks[Number(codeMatch[1])] || '');
      continue;
    }
    if (!trimmed) { flushParagraph(); closeList(); continue; }
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph(); closeList();
      const level = heading[1].length;
      output.push(`<h${level}>${inlineMarkdown(heading[2], useCitations)}</h${level}>`);
      continue;
    }
    if (/^([-*_])\1\1+$/.test(trimmed)) {
      flushParagraph(); closeList(); output.push('<hr>'); continue;
    }
    const unordered = trimmed.match(/^[-*+]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const wanted = unordered ? 'ul' : 'ol';
      if (listType !== wanted) { closeList(); output.push(`<${wanted}>`); listType = wanted; }
      output.push(`<li>${inlineMarkdown((unordered || ordered)[1], useCitations)}</li>`);
      continue;
    }
    if (trimmed.startsWith('&gt;')) {
      flushParagraph(); closeList();
      output.push(`<blockquote>${inlineMarkdown(trimmed.replace(/^&gt;\s?/, ''), useCitations)}</blockquote>`);
      continue;
    }
    closeList();
    paragraph.push(trimmed);
  }
  flushParagraph(); closeList();
  return output.join('');
}

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
// Message ids already on screen, so only newly added messages play the entrance animation.
const renderedMessageIds = new Set();

function messageTime(message) {
  if (!message.createdAt) return '';
  return new Date(message.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

function flashCopied(button) {
  const label = button.querySelector('span');
  const original = label?.textContent;
  button.classList.add('copied');
  if (label) label.textContent = '복사됨';
  clearTimeout(button.copiedTimer);
  button.copiedTimer = setTimeout(() => {
    button.classList.remove('copied');
    if (label) label.textContent = original;
  }, 1600);
}

function messageMarkup(message, entering = false) {
  const assistant = message.role === 'assistant';
  const sources = Array.isArray(message.sources) ? message.sources : [];
  const content = assistant
    ? (message.promptExtraction && !message.pending ? renderPromptResult(message) : renderMarkdown(message.content, sources.length > 0))
    : escapeHtml(message.content);
  let phase = '';
  if (assistant && !message.content && message.pending) {
    phase = `<div class="message-phase"><span class="thinking-dots"><i></i><i></i><i></i></span><span>${escapeHtml(message.phase || '생각하는 중')}</span></div>`;
  }
  let reasoning = '';
  if (assistant && message.reasoning) {
    reasoning = `<details class="reasoning-details"><summary>생각 과정 보기</summary><pre>${escapeHtml(message.reasoning)}</pre></details>`;
  }
  let sourceCards = '';
  if (assistant && sources.length) {
    sourceCards = `<div class="source-strip">${sources.map((source, index) => {
      let host = '';
      try { host = new URL(source.url).hostname.replace(/^www\./, ''); } catch {}
      return `<button class="source-card" data-source-url="${escapeAttribute(source.url)}" data-source-number="${index + 1}"><small><b>${index + 1}</b>${escapeHtml(host)}</small><strong>${escapeHtml(source.title || source.url)}</strong></button>`;
    }).join('')}</div>`;
  }
  let imageSearch = '';
  const imageSearchResults = Array.isArray(message.imageSearch?.results) ? message.imageSearch.results : [];
  if (assistant && imageSearchResults.length) {
    const query = String(message.imageSearch.query || '이미지');
    imageSearch = `<section class="image-search-results">
      <div class="image-search-heading"><div><strong>${escapeHtml(query)}</strong><small>${escapeHtml(message.imageSearch.provider || '이미지 검색')}${message.imageSearch.safeSearch === 'off' ? ' · SafeSearch 해제' : ''}${Array.isArray(message.imageSearch.skipped) && message.imageSearch.skipped.length ? escapeHtml(` · ${message.imageSearch.skipped.join('·')} 응답 없음`) : ''}</small></div><span>${imageSearchResults.length}개 미리보기</span></div>
      <div class="image-search-grid">${imageSearchResults.map(item => {
        const resolution = item.width && item.height ? `${item.width}×${item.height}` : '';
        return `<button class="image-search-card" data-image-page-url="${escapeAttribute(item.pageUrl)}" title="원본 페이지 열기">
          <img src="${escapeAttribute(item.thumbnailUrl)}" alt="${escapeAttribute(item.title || query)}" loading="lazy">
          <span><strong>${escapeHtml(item.title || query)}</strong><small>${escapeHtml([item.source || item.provider, resolution].filter(Boolean).join(' · '))}</small></span>
        </button>`;
      }).join('')}</div>
      <button class="image-search-more" data-image-search-more="${escapeAttribute(query)}" data-image-search-provider="${escapeAttribute(message.imageSearch.provider || '')}"><span>브라우저에서 더 많은 이미지 보기</span><b>↗</b></button>
      <p>검색엔진이 제공한 원본 결과입니다. 사용 전 권리 관계를 확인하세요.</p>
    </section>`;
  }
  let media = '';
  if (assistant && message.media?.url) {
    const url = escapeAttribute(message.media.url);
    const name = escapeHtml(message.media.name || (message.media.isVideo ? '생성 영상' : '생성 이미지'));
    media = `<figure class="message-media">${message.media.isVideo
      ? `<video src="${url}" controls loop preload="metadata"></video>`
      : `<img src="${url}" alt="${name}">`}<figcaption>${name}</figcaption></figure>`;
  }
  let generation = '';
  if (assistant && message.pending && message.generation) {
    const percent = Math.max(0, Math.min(100, Number(message.generation.percent) || 0));
    const isVideo = message.generation.kind === 'video';
    const title = isVideo ? 'Creator에서 영상을 생성 중입니다' : 'Creator에서 이미지를 생성 중입니다';
    const generationState = String(message.generation.state || 'prompting');
    const stageIndex = ({ prompting: 0, starting: 1, preparing: 2, running: 2, finishing: 3 })[generationState] ?? 0;
    const elapsed = message.generation.startedAt ? formatCreatorElapsed(Date.now() - message.generation.startedAt) : '00:00';
    const stages = ['프롬프트', '엔진 준비', isVideo ? '영상 생성' : '이미지 생성', '결과 정리'];
    generation = `<div class="chat-generation-card ${isVideo ? 'video' : 'image'}" data-generation-state="${escapeAttribute(generationState)}">
      <div class="chat-generation-canvas" aria-hidden="true">
        <i></i><i></i><i></i>
        <span>${isVideo ? '▶' : '✦'}</span>
        <em>${isVideo ? 'VIDEO JOB' : 'IMAGE JOB'}</em>
        <div class="chat-generation-live"><i></i><b>CREATOR 실행 중</b></div>
      </div>
      <div class="chat-generation-info">
        <div><strong>${title}</strong><small>${escapeHtml(message.generation.phase || message.phase || '생성 준비 중')}</small></div>
        <b>${escapeHtml(elapsed)}</b>
      </div>
      <div class="chat-generation-stages">${stages.map((stage, index) => `<span class="${index < stageIndex ? 'done' : index === stageIndex ? 'active' : ''}"><i></i>${stage}</span>`).join('')}</div>
      <div class="chat-generation-progress"><i style="width:${Math.max(4, percent)}%"></i></div>
      <div class="chat-generation-foot"><span><i></i>실제 로컬 작업</span><b>${percent ? `${percent}%` : '준비 중'}</b><small>이 카드가 표시되는 동안에만 생성 작업이 진행됩니다.</small></div>
    </div>`;
  }
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  const attachmentCards = attachments.length
    ? `<div class="message-attachments">${attachments.map(item => {
      const meta = [attachmentTypeLabel(item), formatAttachmentSize(item.size)].filter(Boolean).join(' · ');
      return `<span class="message-attachment" title="${escapeAttribute(item.path || item.name)}">${attachmentVisualMarkup(item)}<span class="message-attachment-copy"><strong>${escapeHtml(item.name || '첨부파일')}</strong><small>${escapeHtml(meta)}</small></span></span>`;
    }).join('')}</div>`
    : '';
  const toolSteps = Array.isArray(message.toolSteps) ? message.toolSteps : [];
  const toolCards = assistant && toolSteps.length
    ? `<div class="agent-tools">${toolSteps.map(item => `<div class="agent-tool ${escapeAttribute(item.status || 'running')}"><div><i></i><strong>${escapeHtml(item.summary || item.tool)}</strong></div>${item.result ? `<small>${escapeHtml(item.result)}</small>` : ''}</div>`).join('')}</div>`
    : '';
  const retryIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 5.5"/><path d="M20 5v6h-6"/></svg>';
  const time = messageTime(message);
  const classes = ['message', message.role, message.pending ? 'pending' : '', entering ? 'entering' : ''].filter(Boolean).join(' ');
  const assistantLabel = state.backend?.remoteModel || state.backend?.modelName || 'AI';
  const avatarLetter = (assistantLabel.split(/[-_\s/]/)[0] || 'AI').slice(0, 1).toUpperCase();
  return `<article class="${classes}" data-message-id="${escapeAttribute(message.id)}">
    <div class="message-avatar">${assistant ? avatarLetter : '나'}</div>
    <div class="message-body">
      <div class="message-role"><span>${assistant ? escapeHtml(assistantLabel) : '나'}</span>${time ? `<time>${time}</time>` : ''}</div>
      ${attachmentCards}${reasoning}${toolCards}${message.promptProgress ? renderPromptAnalysisProgress(message) : ''}<div class="message-content">${content || (!generation && !message.promptProgress ? phase : '')}</div>${generation}${media}${imageSearch}${sourceCards}
      <div class="message-actions">
        ${!assistant && time ? `<time>${time}</time>` : ''}
        <button data-message-action="copy" title="복사">${COPY_ICON}<span>복사</span></button>
        ${assistant && !message.pending ? `<button data-message-action="retry" title="다시 생성">${retryIcon}<span>다시 생성</span></button>` : ''}
      </div>
    </div>
  </article>`;
}

function renderThreads() {
  const query = elements.threadSearch.value.trim().toLocaleLowerCase();
  const conversations = [...state.conversations].sort((a, b) => b.updatedAt - a.updatedAt)
    .filter(item => !query || item.title.toLocaleLowerCase().includes(query));
  if (!conversations.length) {
    // Motion Prompt #072 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#072
    const label = query ? `'${query}'에 맞는 대화가 없습니다` : '아직 대화가 없습니다';
    elements.threadList.innerHTML = `<div class="gs72-empty is-compact"><svg class="gs72-tray" viewBox="0 0 56 44" aria-hidden="true"><path d="M5 24l8-16h30l8 16v14H5z"/><path d="M5 24h14l3.5 6h11L37 24h14"/></svg><strong class="gs72-title">${escapeHtml(label)}</strong><button type="button" class="gs72-cta" data-gs72-thread-action="${query ? 'clear-search' : 'new-chat'}">${query ? '검색 지우기' : '새 대화 시작'}</button></div>`;
    return;
  }
  const icon = '<svg viewBox="0 0 24 24"><path d="M6 18.5 3.5 21v-5A8.5 8.5 0 1 1 7 19"/></svg>';
  const initial = title => Array.from(String(title || '').trim())[0] || '·';
  elements.threadList.innerHTML = conversations.map(item => `<button class="thread-item ${item.id === state.activeId ? 'active' : ''}" data-thread-id="${escapeAttribute(item.id)}" data-initial="${escapeAttribute(initial(item.title))}" title="${escapeAttribute(item.title)}">${icon}<span>${escapeHtml(item.title)}</span></button>`).join('');
}

function renderConversation() {
  const conversation = activeConversation();
  if (!conversation) return;
  const conversationChanged = state.lastRenderedConversationId !== conversation.id;
  const previousScrollTop = elements.scroll.scrollTop;
  elements.chatTitle.textContent = conversation.title || '새 대화';
  state.mode = conversation.mode || 'assistant';
  updateModeUi();
  const hasMessages = conversation.messages.length > 0;
  elements.emptyState.hidden = hasMessages;
  const enteringIds = new Set(conversationChanged ? [] : conversation.messages.filter(item => !renderedMessageIds.has(item.id)).map(item => item.id));
  renderedMessageIds.clear();
  conversation.messages.forEach(item => renderedMessageIds.add(item.id));
  elements.messageList.innerHTML = hasMessages ? conversation.messages.map(item => messageMarkup(item, enteringIds.has(item.id))).join('') : '';
  if (conversationChanged && hasMessages) {
    elements.messageList.classList.remove('list-enter');
    void elements.messageList.offsetWidth;
    elements.messageList.classList.add('list-enter');
  }
  renderConversationCheckpoints(conversation);
  state.lastRenderedConversationId = conversation.id;
  requestAnimationFrame(() => {
    if (hasMessages && (conversationChanged || state.followOutput)) {
      setFollowOutput(true);
      scrollToBottom(false, true);
    } else if (hasMessages) {
      elements.scroll.scrollTop = previousScrollTop;
    }
    updateScrollFollowUi();
  });
}

function checkpointLabel(content) {
  const value = String(content || '')
    .replace(/```[\s\S]*?```/g, ' 코드 ')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#>`~\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return value ? (value.length > 30 ? `${value.slice(0, 29)}…` : value) : '첨부파일 요청';
}

function renderConversationCheckpoints(conversation) {
  const checkpoints = (conversation?.messages || []).filter(message => message.role === 'user');
  elements.checkpoints.hidden = checkpoints.length < 3;
  elements.checkpointCount.textContent = checkpoints.length ? `${checkpoints.length}` : '';
  elements.checkpointList.innerHTML = checkpoints.map((message, index) =>
    `<button data-checkpoint-message="${escapeAttribute(message.id)}" title="${escapeAttribute(String(message.content || '첨부파일 요청'))}"><i></i><span>${escapeHtml(checkpointLabel(message.content))}</span><small>${String(index + 1).padStart(2, '0')}</small></button>`
  ).join('');
  updateActiveCheckpoint();
}

function updateActiveCheckpoint() {
  if (elements.checkpoints.hidden) return;
  const threshold = elements.scroll.scrollTop + 130;
  let activeId = '';
  for (const button of elements.checkpointList.querySelectorAll('[data-checkpoint-message]')) {
    const article = elements.messageList.querySelector(`[data-message-id="${CSS.escape(button.dataset.checkpointMessage)}"]`);
    if (article && article.offsetTop <= threshold) activeId = button.dataset.checkpointMessage;
  }
  if (!activeId) activeId = elements.checkpointList.querySelector('[data-checkpoint-message]')?.dataset.checkpointMessage || '';
  for (const button of elements.checkpointList.querySelectorAll('[data-checkpoint-message]')) button.classList.toggle('active', button.dataset.checkpointMessage === activeId);
}

function renderAll() {
  renderThreads();
  renderConversation();
  updateComposer();
}

function updateModeUi() {
  const meta = modeMeta[state.mode] || modeMeta.assistant;
  elements.headerSubtitle.textContent = meta.subtitle;
  elements.modeChip.querySelector('span').textContent = meta.label;
  $$('.mode-button').forEach(button => button.classList.toggle('active', button.dataset.mode === state.mode));
  elements.webToggle.classList.toggle('active', state.webSearch);
  elements.webToggle.setAttribute('aria-pressed', String(state.webSearch));
  elements.deepThinkToggle.classList.toggle('active', state.deepThink);
  elements.deepThinkToggle.setAttribute('aria-pressed', String(state.deepThink));
  elements.workspaceButton.hidden = state.mode !== 'agent';
  elements.webToggle.hidden = state.mode === 'agent';
  elements.deepThinkToggle.hidden = state.mode === 'agent';
  const activeModelName = state.backend?.remoteModel || state.backend?.modelName || 'DGX 모델';
  elements.prompt.placeholder = state.mode === 'agent' ? '선택한 폴더에서 수행할 작업을 설명하세요' : `${activeModelName}에게 메시지 보내기`;
  elements.workspaceLabel.textContent = state.workspacePath ? state.workspacePath.split(/[\\/]/).filter(Boolean).at(-1) : '작업 폴더';
  elements.workspaceButton.title = state.workspacePath || '작업 폴더 선택';
}

function renderAttachmentStrip() {
  elements.attachmentStrip.hidden = state.attachments.length === 0;
  elements.attachmentStrip.innerHTML = state.attachments.map((item, index) =>
    `<span class="attachment-chip" title="${escapeAttribute(item.path || item.name)}">${attachmentVisualMarkup(item)}<span class="attachment-chip-label">${escapeHtml(item.name)}</span><button data-remove-attachment="${index}" title="첨부 제거">×</button></span>`
  ).join('');
  syncComposerOffset();
}

async function pickWorkspace() {
  const result = await window.gemma.pickWorkspace();
  if (result?.path) {
    state.workspacePath = result.path;
    updateModeUi();
    if (!result.canceled) showToast(`작업 폴더: ${result.path}`);
  }
}

async function pickAttachments() {
  try {
    const picked = await window.gemma.pickAttachments();
    addAttachments(picked || []);
  } catch (error) {
    showToast(`첨부 실패: ${error.message}`);
  }
}

function addAttachments(items) {
  const known = new Set(state.attachments.map(item => item.path));
  let added = 0;
  for (const item of items || []) {
    if (!item?.path || known.has(item.path) || state.attachments.length >= 8) continue;
    state.attachments.push(item);
    known.add(item.path);
    added += 1;
  }
  renderAttachmentStrip();
  if (added) showToast(`${added}개 파일을 첨부했습니다.`);
  else if (items?.length && state.attachments.length >= 8) showToast('첨부파일은 최대 8개까지 추가할 수 있습니다.');
}

async function inspectDroppedFiles(fileList) {
  try {
    const paths = Array.from(fileList || [], file => window.gemma.getDroppedFilePath(file)).filter(Boolean);
    if (!paths.length) throw new Error('드롭한 파일의 로컬 경로를 확인할 수 없습니다.');
    showToast('드롭한 파일을 분석하는 중입니다.');
    addAttachments(await window.gemma.inspectAttachments(paths));
  } catch (error) {
    showToast(`드래그 첨부 실패: ${error.message}`);
  }
}

function setMode(mode) {
  if (!modeMeta[mode]) return;
  state.mode = mode;
  if (mode === 'search') state.webSearch = true;
  const conversation = activeConversation();
  if (conversation) conversation.mode = mode;
  saveConversations();
  updateModeUi();
  if (mode === 'agent' && !state.workspacePath) pickWorkspace();
  elements.modeMenu.hidden = true;
}

function isCreatorMetaRequest(input) {
  const text = String(input || '').trim();
  if (!text) return false;
  const asksAboutCapability = /(할\s*수\s*있|가능(?:해|한|한가|하니|합니까)?|지원(?:해|하니|합니까)?|되니|돼\??|사용법|명령어|명령을?\s*(?:설명|알려)|인식(?:해|하니|못))/i.test(text)
    || /(?:이미지|그림|사진|영상|비디오).{0,12}(?:만드는|생성하는)\s*방법.{0,10}(?:알려|설명)/i.test(text);
  const asksForPromptOnly = /(?:이미지|그림|사진|영상|비디오).{0,12}프롬프트.{0,12}(?:작성|써|만들)/i.test(text)
    || /프롬프트.{0,12}(?:작성|써|다듬|번역|생성)/i.test(text);
  const discussesTriggerWords = /(?:생성|만들기|제작|렌더(?:링)?)(?:["'”’]\s*)?(?:이라는|이란|이\s*라는|이라고|이냐는|여부|단어|표현|문구|키워드)/i.test(text)
    || /(?:단어|표현|문구|키워드).{0,20}(?:생성|만들기|제작|렌더(?:링)?)/i.test(text);
  const nonMediaArtifact = /(?:코드|함수|클래스|문서|글|답변|목록|계획|프롬프트|워크플로|앱|프로그램|웹사이트|사이트|기능|버튼|탭|설정|ui|로직|라우터|정규식|판정)(?:을|를|이|가|에서|에)?.{0,24}(?:만들|생성|작성|구현|수정|고치|조정)/i.test(text)
    || /(?:만들|생성|작성|구현|수정|고치|조정).{0,24}(?:코드|함수|클래스|문서|프롬프트|워크플로|앱|프로그램|기능|버튼|탭|설정|ui|로직|라우터|정규식|판정)/i.test(text);
  const mediaGenerationTopic = /(?:이미지|그림|사진|일러스트|영상|비디오|동영상).{0,12}(?:생성|제작|렌더(?:링)?)/i.test(text)
    || /(?:생성|제작|렌더(?:링)?).{0,12}(?:이미지|그림|사진|일러스트|영상|비디오|동영상)/i.test(text);
  const discussesBehavior = mediaGenerationTopic && /(?:기능|방법|사용법|원리|작동|동작|처리|인식|감지|판정|라우팅|라우터|트리거|조건|설정|옵션|버튼|탭|ui|코드|로직|문제|오류|버그|고장|품질|개선|수정|조정|분석|설명|질문|요청)/i.test(text);
  return asksAboutCapability || asksForPromptOnly || discussesTriggerWords || nonMediaArtifact || discussesBehavior;
}

function detectCreatorCommand(input, contextKind = '') {
  const text = String(input || '').trim();
  if (!text || isCreatorMetaRequest(text)) return null;
  const lower = text.toLowerCase();
  const videoNoun = /(영상|비디오|동영상|무비|클립|움직이는\s*(?:그림|이미지)|video|movie\s*clip)/i.test(lower);
  const imageNoun = /(이미지|그림|사진|일러스트|포스터|배경화면|화보|image|picture|photo|illustration)/i.test(lower);
  const drawVerb = /(그려\s*(?:줘|주세요|주라|봐)?|그림으로\s*(?:만들|생성))/i.test(text);
  const generationVerb = /(만들(?:어\s*(?:줘|주세요|주라|봐)?|어라|라고|라)|생성(?:해\s*(?:줘|주세요)?|해라|하라|시켜\s*(?:줘|주세요)?)|제작(?:해\s*(?:줘|주세요)?|해라)|뽑아\s*(?:줘|주세요)?|렌더(?:해\s*(?:줘|주세요)?)|generate|create|render)/i.test(lower);
  if (!generationVerb && !drawVerb) return null;

  let kind = '';
  if (videoNoun) kind = 'video';
  else if (/moss|모스/i.test(lower)) kind = 'moss';
  else if (/qwen|큐웬|쾐/i.test(lower)) kind = 'qwen';
  else if (/\bming\b|밍(?:\s*디자인)?/i.test(lower)) kind = 'ming';
  else if (/(2d|애니|애니메이션풍|일러스트|만화|카툰|캐릭터|anime|cartoon)/i.test(lower)) kind = 'anima';
  else if (/(포스터|인포그래픽|UI\s*디자인)/i.test(lower)) kind = 'ming';
  else if (imageNoun || drawVerb) {
    kind = /(그림|illustration)/i.test(lower) ? 'anima' : 'real';
  }
  else if (['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(contextKind)) kind = contextKind;
  if (!kind) return null;

  let prompt = text
    .replace(/(?:이\s*프로그램(?:에|의)?\s*(?:내장된|들어있는)?\s*)?creator\s*hub(?:에서|로|를|의)?/gi, ' ')
    .replace(/(?:크리에이터\s*허브)(?:에서|로|를|의)?/gi, ' ')
    .replace(/(?:을|를)?\s*(?:만들어\s*(?:줘|주세요|주라|봐)?|만들어라|생성(?:해\s*(?:줘|주세요)?|해라|하라|시켜\s*(?:줘|주세요)?)|제작(?:해\s*(?:줘|주세요)?|해라)|그려\s*(?:줘|주세요|주라|봐)?|뽑아\s*(?:줘|주세요)?|렌더(?:해\s*(?:줘|주세요)?)|generate|create|render)[.!?~\s]*$/i, '')
    .replace(/(?:실사\s*)?(?:이미지|사진|그림|일러스트|영상|비디오|동영상)(?:으로|로)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!prompt || prompt.length < 2) prompt = text;
  return { kind, prompt, original: text };
}

function detectImageSearchCommand(input) {
  const text = String(input || '').trim();
  if (!text || /(?:이미지|사진|그림).{0,8}(?:생성|만들|그려)/i.test(text)) return null;
  const direct = /(?:이미지|사진|그림|짤|레퍼런스)(?:들)?(?:을|를)?\s*(?:웹에서\s*)?(?:좀\s*)?(?:검색(?:해|하|할|하기)?|찾아|찾기|보여)/i;
  const reverse = /(?:검색(?:해|하|할|하기)?|찾아|찾기|보여)(?:줘|주세요|줄래요?)?\s*(?:볼|만한)?\s*(?:이미지|사진|그림|짤|레퍼런스)/i;
  const slash = /^\s*\/(?:image|img|이미지)\b/i;
  if (!direct.test(text) && !reverse.test(text) && !slash.test(text)) return null;
  let query = text
    .replace(slash, ' ')
    .replace(direct, ' ')
    .replace(reverse, ' ')
    .replace(/^(?:해\s*)?(?:줘(?:요)?|주세요|줄래(?:요)?)\s*[:：,]?\s*/i, ' ')
    .replace(/(?:해\s*)?(?:줘(?:요)?|주세요|줄래(?:요)?|부탁해(?:요)?)\s*$/i, ' ')
    .replace(/^(?:이|그|첨부한|첨부된)\s*(?:파일|이미지|사진)(?:과|와|처럼|같은|비슷한)?\s*/i, ' ')
    .replace(/^[:：,\s]+|[:：,\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(?:이것|이거|이|그|첨부한|첨부된|비슷한|관련된|관련|검색)$/i.test(query)) query = '';
  return { query };
}

async function executeImageSearch(text, command, options = {}) {
  let conversation = activeConversation();
  if (!conversation) conversation = createConversation();
  const outgoingAttachments = options.retry
    ? (Array.isArray(options.attachments) ? options.attachments : [])
    : state.attachments.map(item => ({ ...item }));
  if (options.removeLastAssistant && conversation.messages.at(-1)?.role === 'assistant') conversation.messages.pop();
  const shouldGenerateTitle = !options.retry
    && conversation.title === '새 대화'
    && !conversation.messages.some(message => message.role === 'user');
  if (!options.retry) {
    conversation.messages.push({ id: uid(), role: 'user', content: text, attachments: outgoingAttachments, createdAt: Date.now() });
    state.attachments = [];
    renderAttachmentStrip();
    elements.prompt.value = '';
    autoResizeComposer();
  }
  if (shouldGenerateTitle) {
    startAutomaticTitle(conversation, text);
  }
  const assistant = {
    id: uid(), role: 'assistant', content: '', reasoning: '', sources: [], toolSteps: [],
    pending: true, phase: '필터 없이 이미지를 검색하는 중', createdAt: Date.now()
  };
  conversation.messages.push(assistant);
  conversation.updatedAt = Date.now();
  state.busy = true;
  state.requestId = `image-${uid()}`;
  state.requestConversationId = conversation.id;
  state.requestMessageId = assistant.id;
  setFollowOutput(true);
  saveConversations();
  renderAll();
  scrollToBottom(false, true);
  try {
    const result = await window.gemma.searchImages({
      requestId: state.requestId,
      query: command.query,
      attachments: outgoingAttachments.map(item => ({ path: item.path, name: item.name }))
    });
    if (result?.canceled) assistant.content = '_이미지 검색을 중지했습니다._';
    else {
      assistant.imageSearch = result;
      assistant.content = `**${result.query}** 이미지 검색 결과입니다.`;
    }
  } catch (error) {
    assistant.content = `이미지 검색에 실패했습니다: ${error.message}`;
  } finally {
    assistant.pending = false;
    conversation.updatedAt = Date.now();
    state.busy = false;
    state.requestId = '';
    state.requestConversationId = '';
    state.requestMessageId = '';
    saveConversations();
    renderAll();
    if (!result?.canceled && assistant.imageSearch) {
      window.GemmaU001?.chatSend?.setState('ok', '이미지 검색 완료', { autoResetMs: 1300 });
    }
    scrollToBottom(false, true);
    const titleRequest = pendingTitleRequest(conversation);
    if (titleRequest) refineConversationTitle(titleRequest.conversationId, titleRequest.prompt);
  }
}

function recentCreatorKind(conversation) {
  if (['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(conversation?.creatorKind)) return conversation.creatorKind;
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  for (const message of [...messages].reverse()) {
    const kind = message?.media?.kind || message?.generation?.kind;
    if (['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(kind)) return kind;
    const content = String(message?.content || '');
    if (/(MiniMax\s*H3|영상\s*생성|비디오\s*생성)/i.test(content)) return 'video';
    if (/(Ming-Image|Ming\s*0\.2|디자인\s*생성)/i.test(content)) return 'ming';
    if (/(Anima|2D\s*이미지|애니\s*이미지)/i.test(content)) return 'anima';
    if (/(Real\s*실사|실사\s*이미지|Krea|이미지\s*생성)/i.test(content)) return 'real';
  }
  return '';
}

function recentCreatorContext(conversation) {
  const recent = (conversation?.messages || []).slice(-10).map(message => {
    const role = message.role === 'assistant' ? (state.backend?.remoteModel || 'AI') : '사용자';
    return `${role}: ${String(message.content || '').slice(0, 5000)}`;
  }).join('\n\n').slice(-14000);
  return [conversation?.creatorPrompt ? `마지막 생성용 프롬프트: ${conversation.creatorPrompt}` : '', recent].filter(Boolean).join('\n\n').slice(-16000);
}

function creatorRoutingCandidate(text, conversation) {
  const value = String(text || '').trim();
  if (!value || isCreatorMetaRequest(value)) return false;
  const media = /(이미지|그림|사진|일러스트|영상|비디오|동영상|렌더|image|picture|photo|video)/i.test(value);
  const action = /(?:만들어\s*(?:줘|주세요|주라|봐)?|만들어라|생성(?:해\s*(?:줘|주세요|봐)?|해라|하라|시켜\s*(?:줘|주세요)?|\s*부탁)|그려\s*(?:줘|주세요|봐)?|제작(?:해\s*(?:줘|주세요)?|해라|\s*부탁)|뽑아\s*(?:줘|주세요)?|렌더(?:해\s*(?:줘|주세요|봐)?|링\s*부탁)|실행(?:해\s*(?:줘|주세요)?)?|시작(?:해\s*(?:줘|주세요)?)?|진행(?:해\s*(?:줘|주세요)?)?|돌려\s*(?:줘|주세요)?|보여\s*(?:줘|주세요)?|해\s*줘|해주세요|해봐|해라|하라고|다시|바로|계속)/i.test(value);
  if (media && action) return true;
  return Boolean(recentCreatorKind(conversation) && action && value.length <= 240);
}

function fakeCreatorClaim(content) {
  const value = String(content || '');
  return /(?:백그라운드|Creator\s*엔진|생성\s*프로세스|이미지\s*생성|영상\s*생성).{0,70}(?:시작|실행|진행|전달|작동|생성\s*중)|(?:시작|실행|진행|전달).{0,70}(?:Creator\s*엔진|생성\s*프로세스)|완료되는\s*대로.{0,50}(?:표시|보여|결과)/is.test(value);
}

function creatorReferenceImage(attachments) {
  return (attachments || []).find(item => item?.path && attachmentType(item) === 'image')?.path || '';
}

function detectCreatorEditCommand(text, attachments, selectedModel = 'auto', contextKind = '') {
  if (!creatorReferenceImage(attachments) || isCreatorMetaRequest(text)) return null;
  const edit = /(?:바꿔|변경해|수정해|편집해|지워|삭제해|추가해|교체해|합성해)\s*(?:줘|주세요|주라|봐|라)|^(?:please\s+)?(?:edit|replace|remove|change|add)\b/i.test(text);
  if (!edit) return null;
  const kind = ['real','anima','qwen','moss','ming'].includes(selectedModel) ? selectedModel : ['real','anima','qwen','moss','ming'].includes(contextKind) ? contextKind : 'real';
  if (kind === 'moss') return null;
  return {kind, prompt:text, original:text, edit:true};
}

function updateComposer() {
  const hasText = elements.prompt.value.trim().length > 0;
  const canSearchImages = hasText && Boolean(detectImageSearchCommand(elements.prompt.value));
  elements.send.classList.toggle('busy', state.busy);
  document.documentElement.classList.toggle('is-llm-busy', state.busy);
  elements.send.disabled = !state.busy && (!hasText || (state.backend.state !== 'ready' && !canSearchImages));
  const chatSendCtrl = window.GemmaU001?.chatSend;
  if (chatSendCtrl) {
    if (state.busy) chatSendCtrl.setState('load', '응답 생성 중');
    else if (chatSendCtrl.getState() === 'load' || (hasText && chatSendCtrl.getState() === 'ok')) chatSendCtrl.setState('idle', '');
    if (elements.send.disabled) chatSendCtrl.resetPull();
  }
  elements.creatorHubButton.disabled = state.busy || state.creator.state === 'stopping' || (!state.creatorOpen && !state.creator.ready);
  const count = elements.prompt.value.length;
  elements.tokenHint.textContent = count > 400 ? `약 ${Math.ceil(count / 2.5).toLocaleString()} 토큰` : '';
}

function autoResizeComposer() {
  elements.prompt.style.height = 'auto';
  elements.prompt.style.height = `${Math.min(elements.prompt.scrollHeight, 180)}px`;
  updateComposer();
}

function isNearBottom(threshold = 96) {
  return elements.scroll.scrollHeight - elements.scroll.scrollTop - elements.scroll.clientHeight <= threshold;
}

function updateScrollFollowUi() {
  const scrollable = elements.scroll.scrollHeight > elements.scroll.clientHeight + 8;
  elements.jumpToBottom.hidden = state.followOutput || !scrollable;
  elements.jumpToBottom.querySelector('span').textContent = state.busy ? '자동 스크롤 계속' : '맨 아래로';
}

function setFollowOutput(enabled) {
  state.followOutput = Boolean(enabled);
  updateScrollFollowUi();
}

function scrollToBottom(smooth = true, force = false) {
  if (!force && !state.followOutput) return;
  elements.scroll.scrollTo({ top: elements.scroll.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

function syncComposerOffset() {
  const height = Math.ceil(elements.composerWrap.getBoundingClientRect().height);
  document.documentElement.style.setProperty('--composer-offset', `${height + 6}px`);
  requestAnimationFrame(() => {
    if (state.followOutput) scrollToBottom(false, true);
    updateScrollFollowUi();
  });
}

function updateStreamingMessage() {
  state.streamFrame = 0;
  if (state.activeId !== state.requestConversationId) return;
  const conversation = activeConversation();
  const message = conversation?.messages.find(item => item.id === state.requestMessageId);
  const article = elements.messageList.querySelector(`[data-message-id="${CSS.escape(state.requestMessageId)}"]`);
  if (!message || !article) return;
  const content = article.querySelector('.message-content');
  content.innerHTML = message.content
    ? renderMarkdown(message.content, (message.sources || []).length > 0)
    : `<div class="message-phase"><span class="thinking-dots"><i></i><i></i><i></i></span><span>${escapeHtml(message.phase || '생각하는 중')}</span></div>`;
  if (state.followOutput) scrollToBottom(false, true);
  updateScrollFollowUi();
}

function scheduleStreamRender() {
  if (!state.streamFrame) state.streamFrame = requestAnimationFrame(updateStreamingMessage);
}

function updateCreatorCommandMessage(content, { pending = false, phase = '', media = null, generation } = {}) {
  if (!state.creatorCommandConversationId || !state.creatorCommandMessageId) return;
  const conversation = state.conversations.find(item => item.id === state.creatorCommandConversationId);
  const message = conversation?.messages.find(item => item.id === state.creatorCommandMessageId);
  if (!message) return;
  message.content = content;
  message.pending = pending;
  if (phase) message.phase = phase;
  if (media) message.media = media;
  if (generation !== undefined) message.generation = generation
    ? { ...(message.generation || {}), ...generation }
    : generation;
  conversation.updatedAt = Date.now();
  saveConversations();
  if (state.activeId === conversation.id) renderAll();
}

// The tab's own negative stays first; terms the conversion adds (content-rating words, model defaults)
// follow, skipping ones already there. Same term in another spelling or weight counts as present.
function mergeCreatorNegatives(userText, convertedText) {
  const split = value => String(value || '').split(',').map(item => item.trim()).filter(Boolean);
  const key = term => term.toLowerCase().replace(/\\([()])/g, '$1').replace(/^\((.+):-?\d+(?:\.\d+)?\)$/, '$1').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const user = split(userText);
  const seen = new Set(user.map(key));
  const added = [];
  for (const term of split(convertedText)) {
    const k = key(term);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    added.push(term);
  }
  const text = user.concat(added).join(', ').slice(0, 4000);
  const source = !added.length ? 'user' : (user.length ? 'merged' : 'converted');
  return { text, source };
}

function creatorUsesConvertedNegative() {
  return state.settings.creatorUseConvertedNegative === true;
}

function creatorUsesCharacterAppearance() {
  return state.settings?.creatorUseCharacterAppearance === true;
}

function creatorAppearanceOption(kind) {
  return creatorUsesCharacterAppearance();
}

function syncCreatorCharacterAppearance() {
  const enabled = creatorUsesCharacterAppearance();
  const toggle = document.getElementById('creatorCharacterAppearanceToggle');
  const settingsBox = document.getElementById('creatorCharacterAppearanceInput');
  if (toggle) toggle.checked = enabled;
  if (settingsBox) settingsBox.checked = enabled;
}

function syncCreatorFcdbAppearance() {
  const toggle = document.getElementById('creatorFcdbAppearanceToggle');
  if (toggle) toggle.checked = state.settings?.creatorFcdbAppearance === true;
}

// B3: how the chosen content rating actually reaches the sampler for the current tab. The safety negative
// is only sent when auto-convert and "변환 네거티브 자동 적용" are both on, the model has a negative branch
// and the effective CFG is above 1. Pure, so it can be tested without the DOM.
function creatorSafetyScopeDecision(input) {
  const source = input || {};
  const kind = String(source.kind || '');
  const safety = String(source.safety || 'sfw');
  if (!['real', 'anima', 'qwen', 'moss', 'ming'].includes(kind) || !['sfw', 'mild'].includes(safety)) return { state: 'hidden' };
  if (source.translate !== true) {
    return {
      state: 'none',
      label: '⚠ 수위 미적용',
      title: '자동 변환이 꺼져 있어 수위 설정이 프롬프트와 네거티브 어디에도 반영되지 않습니다. 입력한 프롬프트 그대로 생성됩니다.'
    };
  }
  const positive = kind === 'anima' ? '변환 문장과 safe 계열 등급 태그' : '변환 문장(LLM 지시)';
  const negativeKinds = ['real', 'anima', 'qwen', 'moss'];
  const guiderless = ['basic_guider', 'unused_guider'].includes(String(source.negativeMode || ''));
  const cfg = Number(source.cfg);
  let reason = '';
  if (!negativeKinds.includes(kind) || guiderless) reason = '이 모델 구성은 네거티브 프롬프트를 쓰지 않습니다';
  else if (!(cfg > 1)) reason = `CFG ${Number.isFinite(cfg) ? cfg : 1}에서는 샘플러가 네거티브를 건너뜁니다`;
  else if (source.convertedNegative !== true) reason = '"변환 네거티브 자동 적용"이 꺼져 있어 수위 네거티브가 전송되지 않습니다';
  if (reason) {
    return { state: 'positive', label: '긍정 표현만', title: `수위는 ${positive}로만 제어됩니다. ${reason}.` };
  }
  return { state: 'full', label: '네거티브 포함', title: `수위는 ${positive}와 수위 네거티브(CFG ${cfg})로 제어됩니다.` };
}

function creatorEffectiveCfg(kind, rec) {
  if (kind === 'real') {
    const resolved = window.ModelPresets?.resolveModelKey?.('real', creatorModelSelection.real);
    if (resolved?.baseModelKey !== 'real:raw') return 1;
  }
  if (creatorUsesRecommendedSampler() && rec && rec.cfg != null) return Number(rec.cfg);
  const field = { real: 'creatorRealCfg', anima: 'creatorAnimaCfg', qwen: 'creatorQwenCfg', moss: 'creatorMossCfg', ming: 'creatorMingCfg' }[kind];
  const value = field ? Number(creatorInputValue(field)) : NaN;
  return Number.isFinite(value) ? value : (rec && rec.cfg != null ? Number(rec.cfg) : 1);
}

// B9: whether the converted negative can reach the sampler on this tab at all, whatever the toggle says.
function creatorConvertedNegativeEffect(input) {
  const source = input || {};
  const kind = String(source.kind || '');
  if (!['real', 'anima', 'qwen', 'moss', 'ming'].includes(kind)) return { applies: true, reason: '' };
  if (source.translate !== true) return { applies: false, reason: '자동 변환이 꺼져 있어 변환 네거티브가 만들어지지 않습니다' };
  if (kind === 'ming' || ['basic_guider', 'unused_guider'].includes(String(source.negativeMode || ''))) {
    return { applies: false, reason: '이 모델 구성은 네거티브 프롬프트를 쓰지 않습니다' };
  }
  const cfg = Number(source.cfg);
  if (!(cfg > 1)) return { applies: false, reason: `CFG ${Number.isFinite(cfg) ? cfg : 1}에서는 샘플러가 네거티브를 건너뜁니다` };
  return { applies: true, reason: '' };
}

function syncCreatorConvertedNegativeField(effect) {
  const field = document.getElementById('creatorConvertedNegativeField');
  const toggle = document.getElementById('creatorConvertedNegativeToggle');
  if (!field || !toggle) return;
  const inert = Boolean(effect && effect.applies === false);
  field.classList.toggle('is-inert', inert);
  toggle.disabled = inert;
  field.title = inert ? `현재 탭에서는 효과 없음: ${effect.reason}. 설정 값은 그대로 유지되며 다른 탭에 적용됩니다.` : '';
}

let creatorSafetyScopeWarned = false;
function syncCreatorSafetyScope() {
  const badge = document.getElementById('creatorSafetyScope');
  if (!badge) return;
  const kind = state.creatorTab;
  let decision = { state: 'hidden' };
  let negativeEffect = { applies: true, reason: '' };
  try {
    const rec = ['real', 'anima', 'qwen', 'moss', 'ming'].includes(kind) ? creatorSamplerRecommendation(kind) : null;
    negativeEffect = creatorConvertedNegativeEffect({
      kind,
      translate: document.getElementById('creatorPromptTranslateToggle')?.checked !== false,
      negativeMode: rec?.negativeSupport?.mode || '',
      cfg: rec ? creatorEffectiveCfg(kind, rec) : 1
    });
    decision = creatorSafetyScopeDecision({
      kind,
      safety: state.settings?.creatorSafetyLevel || 'sfw',
      translate: document.getElementById('creatorPromptTranslateToggle')?.checked !== false,
      convertedNegative: creatorUsesConvertedNegative(),
      negativeMode: rec?.negativeSupport?.mode || '',
      cfg: rec ? creatorEffectiveCfg(kind, rec) : 1
    });
  } catch {
    decision = { state: 'hidden' };
    negativeEffect = { applies: true, reason: '' };
  }
  syncCreatorConvertedNegativeField(negativeEffect);
  badge.hidden = decision.state === 'hidden';
  badge.dataset.scope = decision.state;
  badge.textContent = decision.label || '';
  badge.title = decision.title || '';
  if (decision.state === 'none' && !creatorSafetyScopeWarned && typeof showToast === 'function') {
    creatorSafetyScopeWarned = true;
    showToast('자동 변환이 꺼져 있어 수위 설정이 생성에 반영되지 않습니다.');
  }
}
let creatorSafetyScopeFrame = 0;
function scheduleCreatorSafetyScope() {
  if (creatorSafetyScopeFrame) return;
  creatorSafetyScopeFrame = requestAnimationFrame(() => {
    creatorSafetyScopeFrame = 0;
    syncCreatorSafetyScope();
  });
}
// Tab, model, mode, CFG and toggle changes all arrive as change/input events; settings saves update state first.
document.addEventListener('change', scheduleCreatorSafetyScope, true);
document.addEventListener('input', event => { if (/Cfg$/.test(String(event.target?.id || ''))) scheduleCreatorSafetyScope(); }, true);

function creatorUsesRecommendedSampler() {
  return state.settings?.creatorUseRecommendedSampler === true;
}

// Numbers come from this ComfyUI tree, not from a guessed default.
// Krea 2 Turbo blueprint KSampler: 8 steps, CFG 1.
// Anima follows the selected checkpoint: Base 40/4.5, Aesthetic 30/4, Turbo 10/1.
// Qwen Image 2.1 workflow in this app: 40 steps, CFG fixed at 1.
// MOSS SFT published default: 50 steps, CFG 3.
// Video uses the same per-mode step recommendation already shown on the step label.
function creatorAnimaProfileId() {
  return (window.PromptExtractor?.animaProfile?.(creatorModelSelection.anima)?.id) || 'base';
}

function creatorAnimaProfile() {
  return window.PromptExtractor?.animaProfile?.(creatorAnimaProfileId()) || {
    id: 'base', label: 'Base v1.0', file: 'anima-base-v1.0.safetensors',
    steps: 40, cfg: 4.5, sampler: 'er_sde', scheduler: 'simple',
    samplerLabel: 'ER-SDE', schedulerLabel: 'Simple',
    positive: 'masterpiece, best quality, score_7',
    negative: 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts',
    dropScore: false, emptyNegative: false
  };
}

function creatorPresetContext(kind = state.creatorTab, overrides = {}) {
  const cleanKind = String(kind || state.creatorTab || 'anima').toLowerCase();
  if (cleanKind === 'real') {
    const mode = overrides.mode ?? (elements.creatorRealMode?.value === 'random' ? 'text' : creatorInputValue('creatorRealMode'));
    return { kind: 'real', modelName: overrides.modelName ?? creatorModelSelection.real, mode };
  }
  if (cleanKind === 'anima') {
    const mode = overrides.presetMode ?? overrides.mode ?? creatorInputValue('creatorAnimaMode');
    const useSnapRef = overrides.useSnapRef ?? (mode === 'text' && creatorChecked('creatorAnimaUseSnapRef'));
    const snapRefMode = overrides.snapRefMode ?? creatorInputValue('creatorAnimaSnapRefMode');
    return { kind: 'anima', modelName: overrides.modelName ?? creatorModelSelection.anima, mode, useSnapRef, snapRefMode };
  }
  if (cleanKind === 'qwen') {
    return {
      kind: 'qwen',
      modelName: overrides.modelName ?? creatorModelSelection.qwen,
      mode: overrides.mode ?? creatorInputValue('creatorQwenMode')
    };
  }
  if (cleanKind === 'moss') {
    const mode = overrides.mode ?? creatorInputValue('creatorMossMode');
    const useSnapRef = overrides.useSnapRef ?? (mode === 'text' && creatorChecked('creatorMossUseSnapRef'));
    return { kind: 'moss', modelName: overrides.modelName !== undefined ? overrides.modelName : creatorModelSelection.moss, mode, useSnapRef };
  }
  if (cleanKind === 'ming') {
    return {
      kind: 'ming',
      modelName: overrides.modelName ?? creatorModelSelection.ming,
      mode: overrides.mode ?? creatorInputValue('creatorMingMode')
    };
  }
  if (cleanKind === 'video') {
    return {
      kind: 'video',
      videoModel: overrides.videoModel ?? creatorVideoModel(),
      mode: overrides.mode ?? creatorVideoBaseMode(),
      motionBoosterMode: overrides.motionBoosterMode ?? Boolean(elements.creatorVideoMode?.value?.endsWith('_booster')),
      useReference: overrides.useReference ?? creatorVideoReferenceEnabled(),
      quality: overrides.quality ?? creatorVideoQuality()
    };
  }
  return { kind: cleanKind };
}

function creatorRecommendationApplyMode() {
  return state.settings?.creatorRecommendationApplyMode === 'full' ? 'full' : 'steps_cfg';
}

function syncRealRawConstraintUi() {
  const stepsEl = document.getElementById('creatorRealSteps');
  const cfgEl = document.getElementById('creatorRealCfg');
  if (!stepsEl || !cfgEl || !window.ModelPresets) return;
  const resolved = window.ModelPresets.resolveModelKey('real', creatorModelSelection.real);
  const isRaw = resolved?.baseModelKey === 'real:raw';
  if (isRaw) {
    stepsEl.min = '20';
    stepsEl.max = '80';
    cfgEl.readOnly = false;
    cfgEl.min = '2';
    cfgEl.max = '8';
    cfgEl.step = '0.1';
  } else {
    stepsEl.min = '8';
    stepsEl.max = '12';
    cfgEl.readOnly = true;
    cfgEl.min = '0';
    cfgEl.max = '1';
    cfgEl.step = '1';
    if (Number(cfgEl.value) > 1) cfgEl.value = '1';
  }
}

function creatorSamplerRecommendation(kind = state.creatorTab, overrides = {}) {
  const ctx = creatorPresetContext(kind, overrides);
  if (window.ModelPresets && typeof window.ModelPresets.getEffectiveRecommendation === 'function') {
    const rec = window.ModelPresets.getEffectiveRecommendation(
      ctx,
      state.settings?.creatorModelRecommendations || {},
      creatorRecommendationApplyMode()
    );
    if (rec) return rec;
  }
  if (kind === 'real') return { steps: 8, cfg: 1, text: '8스텝 · CFG 1', detail: 'Krea 2 Turbo 공식 템플릿 추천 (Euler · Simple · mu 1.15)' };
  if (kind === 'anima') {
    const profile = creatorAnimaProfile();
    const cfgText = Number.isInteger(profile.cfg) ? String(profile.cfg) : String(profile.cfg);
    return { steps: profile.steps, cfg: profile.cfg, text: `${profile.steps}스텝 · CFG ${cfgText}`, detail: `${profile.label} 기본값 (Shift ${profile.shift || 3})` };
  }
  if (kind === 'qwen') return { steps: 25, cfg: 1, text: '25스텝 · CFG 1', detail: 'Comfy-Org Qwen Image 2.1 공식 템플릿 추천 (정밀 40스텝 가능). CFG는 1로 고정됩니다' };
  if (kind === 'moss') {
    if (creatorInputValue('creatorMossMode') === 'text' && creatorChecked('creatorMossUseSnapRef')) {
      return { steps: 28, cfg: 4, text: '28스텝 · CFG 4', detail: 'MOSS SnapRef 권장' };
    }
    return { steps: 50, cfg: 3, text: '50스텝 · CFG 3', detail: 'MOSS 권장' };
  }
  if (kind === 'ming') {
    const mode = creatorInputValue('creatorMingMode') || 'text';
    if (mode === 'layer') return { steps: 12, cfg: 2, text: '12스텝 · CFG 2 · Euler', detail: 'Ming Design Layer INT8 실험 권장 (CFGGuider · LatentCutToBatch)' };
    if (mode === 'image') return { steps: 12, cfg: 1, text: '12스텝 · SamplerLCM · BasicGuider', detail: 'Ming-Image 0.2 Design Edit 공식 기준 (Negative Prompt 미적용)' };
    return { steps: 12, cfg: 1, text: '12스텝 · Euler · BasicGuider', detail: 'Ming-Image 0.2 Design T2I 공식 기준 (Base 0.5 / Max 1.15 · CFG=1)' };
  }
  if (kind === 'video') {
    const steps = CreatorEstimates.videoSteps({ videoModel: creatorVideoModel(), mode: creatorVideoBaseMode(), useReference: creatorVideoReferenceEnabled(), quality: creatorVideoQuality() });
    return { steps, cfg: null, text: `${steps}스텝`, detail: '영상 권장 스텝. CFG 칸은 없습니다' };
  }
  return null;
}

function applyCreatorSamplerRecommendation(options) {
  const recommended = options ? creatorSamplerRecommendation(options.kind, options) : null;
  if (window.PromptContract && typeof window.PromptContract.applySamplerRecommendation === 'function') {
    return window.PromptContract.applySamplerRecommendation(options, creatorUsesRecommendedSampler(), recommended);
  }
  if (!creatorUsesRecommendedSampler() || !options) return options;
  if (options.kind === 'anima' && options.mode === 'nude') return options;
  if (!recommended) return options;
  const next = { ...options, steps: recommended.steps };
  if (recommended.cfg != null) next.cfg = recommended.cfg;
  return next;
}

function buildCreatorRecommendationMeta(appliedOptions) {
  const enabled = creatorUsesRecommendedSampler();
  const rec = creatorSamplerRecommendation(appliedOptions?.kind, appliedOptions || {});
  const appliedFields = window.ModelPresets && typeof window.ModelPresets.appliedFieldNames === 'function'
    ? window.ModelPresets.appliedFieldNames(rec, enabled)
    : (enabled && rec ? ['steps', ...(rec.cfg != null ? ['cfg'] : [])] : []);
  return {
    enabled,
    applyMode: rec?.applyMode || creatorRecommendationApplyMode(),
    source: enabled ? (rec?.source || 'default') : 'manual',
    modelKey: rec?.modelKey || '',
    modelLabel: rec?.modelLabel || '',
    modeKey: rec?.modeKey || '',
    modeLabel: rec?.modeLabel || '',
    provenance: rec?.provenance || '',
    provenanceTier: rec?.provenanceTier || '',
    provenanceTierLabel: rec?.provenanceTierLabel || '',
    provenanceLabel: rec?.provenanceLabel || '',
    checkedDate: rec?.checkedDate || '',
    sourceUrl: rec?.sourceUrl || '',
    negativeSupport: rec?.negativeSupport || null,
    promptPolicySummary: rec?.promptPolicySummary || '',
    isUnknownCustom: rec?.isUnknownCustom === true,
    appliedFields,
    appliedValues: {
      steps: appliedOptions?.steps,
      cfg: appliedOptions?.cfg,
      sampler: appliedOptions?.sampler,
      scheduler: appliedOptions?.scheduler,
      shift: appliedOptions?.shift,
      snapRefStrength: appliedOptions?.snapRefStrength
    }
  };
}

function syncCreatorSamplerRecommend() {
  syncRealRawConstraintUi();
  const recommended = creatorSamplerRecommendation();
  const field = document.getElementById('creatorSamplerRecommendField');
  const text = document.getElementById('creatorSamplerRecommendText');
  const toggle = document.getElementById('creatorSamplerRecommendToggle');
  const settingsBox = document.getElementById('creatorSamplerRecommendInput');
  const enabled = creatorUsesRecommendedSampler();
  const fullMode = creatorRecommendationApplyMode() === 'full';
  if (toggle) toggle.checked = enabled;
  if (settingsBox) settingsBox.checked = enabled;
  if (field) {
    field.hidden = !recommended;
    if (recommended) {
      const fullTip = `${recommended.detail || ''}${recommended.basis ? ` — ${recommended.basis}` : ''}`;
      field.setAttribute('data-hover-help-title', '모델별 권장 수치');
      field.setAttribute('data-hover-help', `${recommended.text || ''}${fullMode ? ' · 전체' : ''} (${enabled ? '적용 중' : '꺼짐'})\n${fullTip}`);
      field.removeAttribute('title');
    }
  }
  if (text && recommended) {
    text.textContent = enabled ? '추천 적용' : '추천 수치';
  }
  const notes = { real: 'creatorRealSamplerNote', anima: 'creatorAnimaSamplerNote', qwen: 'creatorQwenSamplerNote', moss: 'creatorMossSamplerNote', ming: 'creatorMingSamplerNote' };
  for (const [tab, id] of Object.entries(notes)) {
    const note = document.getElementById(id);
    const item = creatorSamplerRecommendation(tab);
    if (!note || !item) continue;
    const tag = item.source === 'user' ? ' · 사용자 수정' : '';
    note.textContent = enabled
      ? `${fullMode ? item.fullSummary : item.text} 적용 중${tag}`
      : `추천 ${item.text}${tag}`;
    note.title = enabled
      ? `${item.detail}. 생성에는 이 값을 쓰고 입력칸은 그대로입니다.`
      : `${item.detail}. 하단 추천을 켜면 입력칸 대신 이 값으로 생성합니다.`;
  }
  if (typeof renderCreatorMossFeatureTests === 'function') renderCreatorMossFeatureTests();
  if (document.getElementById('creatorVideoEstimate')) renderCreatorEstimates();
}

function chatCreatorOptions(kind, expanded, fallback, sourceImage = '') {
  const prompt = String(expanded?.prompt || fallback || '').trim();
  const recommended = creatorUsesConvertedNegative() ? String(expanded?.negativePrompt || '').trim() : '';
  if (kind === 'moss') {
    const mossTarget = window.ModelPresets?.resolveTarget?.({ kind: 'moss', mode: 'text', modelName: creatorModelSelection.moss });
    const defs = mossTarget?.defaults || { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'sgm_uniform', shift: 5, slg: true };
    return {
      kind, mode: 'text', prompt, negative: recommended, size: '1024x1024',
      steps: defs.steps ?? 50, cfg: defs.cfg ?? 3, sampler: defs.sampler || 'euler', scheduler: defs.scheduler || 'sgm_uniform',
      shift: defs.shift ?? 5, slg: defs.slg !== false, modelName: creatorModelSelection.moss, randomSeed: true
    };
  }
  if (kind === 'qwen') return {kind, mode: sourceImage ? 'image' : 'text', sourceImage, prompt, negativePrompt: recommended, size:'1024x1024', steps:25, cfg:1, modelName: creatorModelSelection.qwen, randomSeed:true};
  if (kind === 'ming') {
    const selectedMing = String(creatorModelSelection.ming || '');
    return {kind, mode: sourceImage ? 'image' : 'text', sourceImage, prompt, mingFormat: 'natural', transparentBg: false, size:'1024x1024', steps:12, sampler: sourceImage ? 'lcm' : 'euler', scheduler:'simple', baseShift:0.5, maxShift:1.15, attentionBackend:'comfy kitchen attention', cfg:1, modelName: /_layer|design_layer/i.test(selectedMing) ? '' : selectedMing, randomSeed:true};
  }
  if (kind === 'video') return {
    kind, mode: sourceImage ? 'image' : 'text', sourceImage, quality: 'quality', size: '736x416', duration: 5, seed: 1, randomSeed: true,
    prompt, audioPrompt: String(expanded?.audioPrompt || '장면에 어울리는 자연스러운 환경음. 음악과 내레이션 없음.'),
    enableAudio: false, useSpeech: false, dialogue: '', saveAnimatedWebp: false
  };
  if (kind === 'anima') {
    const profile = creatorAnimaProfile();
    return {
      kind, mode: sourceImage ? 'image' : 'text', sourceImage, denoise: 0.55, size: '1024x1024', steps: profile.steps, cfg: profile.cfg, seed: 1, randomSeed: true, sampler: profile.sampler, scheduler: profile.scheduler, modelName: creatorModelSelection.anima, prompt,
      negativePrompt: recommended || profile.negative
    };
  }
  return { kind: 'real', mode: sourceImage ? 'reference' : 'text', sourceImage, referenceStrength: 0.85, size: '832x1216', steps: 10, cfg: 1, seed: 1, randomSeed: true, sampler: 'euler', useTextFusionLora: false, prompt, negativePrompt: recommended };
}

async function executeCreatorCommand(text, command, options = {}) {
  if (!options.retry && command.kind !== 'video') {
    const selectedImageModel = await chooseChatImageModel(command);
    if (!selectedImageModel) return;
    command = {...command, kind:selectedImageModel};
  }
  prepareCreatorCompletionChime();
  let conversation = activeConversation();
  if (!conversation) conversation = createConversation();
  const outgoingAttachments = options.retry
    ? (Array.isArray(options.attachments) ? options.attachments : [])
    : state.attachments.map(item => ({ ...item }));
  const context = recentCreatorContext(conversation);
  const sourceImage = creatorReferenceImage(outgoingAttachments);
  if (options.removeLastAssistant && conversation.messages.at(-1)?.role === 'assistant') conversation.messages.pop();
  const shouldGenerateTitle = !options.retry
    && conversation.title === '새 대화'
    && !conversation.messages.some(message => message.role === 'user');
  if (!options.retry) {
    conversation.messages.push({ id: uid(), role: 'user', content: text, attachments: outgoingAttachments, createdAt: Date.now() });
    state.attachments = [];
    renderAttachmentStrip();
  }
  if (shouldGenerateTitle) {
    startAutomaticTitle(conversation, text);
  }
  const labels = { video: 'MiniMax H3 영상', real: 'Real 실사 이미지', anima: 'Anima 2D 이미지', qwen: 'Qwen Image 2.1', moss: 'MOSS-Image SFT', ming: 'Ming-Image 0.2 Design' };
  const assistant = {
    id: uid(), role: 'assistant', reasoning: '', sources: [], pending: true, createdAt: Date.now(),
    phase: '생성용 프롬프트를 작성하는 중', content: '',
    generation: { kind: command.kind, state: 'prompting', phase: '생성용 프롬프트를 작성하는 중', percent: 2, startedAt: Date.now() }
  };
  conversation.messages.push(assistant);
  conversation.creatorKind = command.kind;
  conversation.updatedAt = Date.now();
  state.creatorCommandConversationId = conversation.id;
  state.creatorCommandMessageId = assistant.id;
  state.creatorCommandRunning = true;
  state.busy = true;
  state.requestId = `creator-${uid()}`;
  updateAppModeStatus();
  updateModeUi();
  elements.prompt.value = '';
  autoResizeComposer();
  saveConversations();
  renderAll();

  try {
    if (state.backend.state !== 'ready') throw new Error('DGX 모델이 준비된 뒤 다시 요청해 주세요.');
    // Every model routes through its own prompt profile so a Korean request becomes a
    // model-compliant English prompt. Previously qwen/moss passed the raw text straight
    // to the generator, which sent Korean into an English-only model.
    let expanded = command.preparedPrompt?.kind === command.kind ? command.preparedPrompt : null;
    if (!expanded && state.settings.creatorPromptTranslate === false) {
      // Translation disabled: send the prompt exactly as written (tag prompts).
      expanded = { prompt: command.prompt || text, ...(command.kind === 'anima' ? { negativePrompt: '' } : {}) };
    }
    if (!expanded) {
      try {
        expanded = await window.gemma.expandCreatorPrompt({ kind: command.kind, request: text, fallback: command.prompt, context, safety: state.settings.creatorSafetyLevel, fidelity: state.settings.creatorFidelityLevel, appearance: creatorAppearanceOption(command.kind), animaProfile: command.kind === 'anima' ? creatorAnimaProfileId() : undefined, pinPolicyVersion: creatorPinPolicyVersion() });
      } catch (error) {
        throw new Error(`${creatorConversionBlockMessage('error')} ${error.message || ''}`.trim());
      }
    }
    const chatBlocked = creatorExpandBlocked(expanded);
    if (chatBlocked) {
      recordPromptConversion(command.kind, {
        source: text,
        prompt: '',
        negativePrompt: expanded?.negativePrompt,
        audioPrompt: expanded?.audioPrompt,
        conversion: expanded?.conversion || null,
        via: chatBlocked
      });
      throw new Error(creatorConversionBlockMessage(chatBlocked));
    }
    if (expanded) expanded.prompt = withCreatorTags(withCreatorStyles(withCreatorArtists(expanded.prompt, command.kind), command.kind), command.kind);
    // 채팅 경로로 만든 변환 결과도 하단 인스펙터에 그대로 남깁니다.
    const conversionVia = expanded?.conversion?.via || (state.settings.creatorPromptTranslate === false ? 'manual' : 'fallback');
    recordPromptConversion(command.kind, {
      source: text,
      prompt: expanded?.prompt,
      negativePrompt: expanded?.negativePrompt,
      audioPrompt: expanded?.audioPrompt,
      conversion: expanded?.conversion || null,
      via: conversionVia
    });
    mirrorConvertedPrompt(command.kind, expanded?.prompt, { via: conversionVia, source: text });
    updateCreatorCommandMessage('', { pending: true, phase: '생성 엔진을 준비하는 중', generation: { kind: command.kind, state: 'starting', phase: '생성 엔진을 준비하는 중', percent: 4 } });
    const creatorStatus = await window.gemma.startCreatorHub();
    applyCreatorStatus(creatorStatus);
    if (creatorStatus.error || creatorStatus.state !== 'running') throw new Error(creatorStatus.error || creatorStatus.detail || 'Creator 엔진을 시작하지 못했습니다.');
    updateCreatorCommandMessage('', { pending: true, phase: `${labels[command.kind]} 생성 중`, generation: { kind: command.kind, state: 'running', phase: `${labels[command.kind]} 생성 중`, percent: 6 } });
    const generationOptions = applyCreatorSamplerRecommendation(chatCreatorOptions(command.kind, expanded, command.prompt, sourceImage));
    if (command.edit && command.kind === 'real' && sourceImage) generationOptions.mode = 'edit';
    const chatSource = String(text || '').trim();
    if (chatSource && chatSource !== String(generationOptions.prompt || '').trim()) generationOptions.memo = chatSource;
    if (typeof creatorApplyStyleAndCards === 'function') creatorApplyStyleAndCards(generationOptions, { cards: false });
    const result = await window.gemma.generateCreator(generationOptions);
    if (!result?.ok || !result.item) throw new Error(result?.canceled ? '생성을 취소했습니다.' : '완성 결과를 받지 못했습니다.');
    const optimized = String(expanded?.prompt || command.prompt).trim();
    conversation.creatorKind = command.kind;
    conversation.creatorPrompt = optimized;
    updateCreatorCommandMessage(`**${labels[command.kind]} 생성 완료**\n\n${state.backend?.remoteModel || 'DGX 모델'}이 요청을 생성용 프롬프트로 다듬어 완성했습니다.\n\n> ${optimized}`, { media: result.item, generation: null });
  } catch (error) {
    updateCreatorCommandMessage(`생성에 실패했습니다: ${error.message}`, { generation: null });
    showToast(error.message);
  } finally {
    if (['ready', 'running', 'starting'].includes(state.creator.state)) {
      applyCreatorStatus({ ...state.creator, state: 'stopping', detail: `생성 엔진을 종료하고 ${state.backend?.remoteModel || 'DGX'} 연결을 다시 확인하는 중` });
      try { applyCreatorStatus(await window.gemma.stopCreatorHub()); } catch {}
    }
    state.creatorCommandRunning = false;
    state.creatorCommandConversationId = '';
    state.creatorCommandMessageId = '';
    state.busy = false;
    state.requestId = '';
    updateAppModeStatus();
  updateModeUi();
    saveConversations();
    renderAll();
    const titleRequest = pendingTitleRequest(conversation);
    if (titleRequest) refineConversationTitle(titleRequest.conversationId, titleRequest.prompt);
  }
}

async function sendMessage(overrideText = '', options = {}) {
  if (state.busy || $('#imageModelDialog').open) return;
  const text = String(overrideText || elements.prompt.value).trim();
  if (!text) return;
  const generateFromPrompt = lastExtractedPrompt(activeConversation()) && /(?:이\s*프롬프트로|그\s*프롬프트로|이걸로|그걸로).{0,30}(?:생성|만들|그려)/.test(text);
  if (document.getElementById('chatPromptMode')?.checked && !generateFromPrompt) {
    const kind = document.getElementById('chatPromptKind')?.value || 'anima';
    return executeChatPromptExtraction(text, { ...options, kind });
  }
  if (isPromptExtractionRequest(text, activeConversation())) return executeChatPromptExtraction(text, options);
  const extracted = lastExtractedPrompt(activeConversation());
  if (extracted && /(?:이\s*프롬프트로|그\s*프롬프트로|이걸로|그걸로).{0,30}(?:생성|만들|그려)/.test(text)) {
    return executeCreatorCommand(text, { kind: extracted.kind, prompt: extracted.prompt, original: text, preparedPrompt: extracted }, options);
  }
  const imageSearchCommand = detectImageSearchCommand(text);
  if (imageSearchCommand) return executeImageSearch(text, imageSearchCommand, options);
  let conversation = activeConversation();
  const contextKind = recentCreatorKind(conversation);
  let creatorCommand = detectCreatorEditCommand(text, options.retry ? options.attachments : state.attachments, 'auto', contextKind) || detectCreatorCommand(text, contextKind);
  if (!creatorCommand && creatorRoutingCandidate(text, conversation)) {
    const routed = await window.gemma.routeCreatorRequest({
      request: text,
      contextKind,
      savedPrompt: conversation?.creatorPrompt || '',
      context: recentCreatorContext(conversation)
    });
    if (routed?.route) creatorCommand = { kind: routed.kind, prompt: routed.prompt || text, original: text };
  }
  if (creatorCommand) return executeCreatorCommand(text, creatorCommand, options);
  if (state.backend.state !== 'ready') {
    showToast(state.backend.state === 'loading'
      ? 'DGX Spark 연결을 확인하는 중입니다. 잠시만 기다려 주세요.'
      : 'DGX Spark에 연결되어 있지 않습니다. 터널과 vLLM 상태를 확인하세요.');
    if (['missing', 'error', 'offline'].includes(state.backend.state)) void openSettings();
    return;
  }

  if (!conversation) conversation = createConversation();
  const outgoingAttachments = options.retry
    ? (Array.isArray(options.attachments) ? options.attachments : [])
    : state.attachments.map(item => ({ ...item }));
  if (options.removeLastAssistant && conversation.messages.at(-1)?.role === 'assistant') conversation.messages.pop();
  const shouldGenerateTitle = !options.retry
    && conversation.title === '새 대화'
    && !conversation.messages.some(message => message.role === 'user');
  if (!options.retry) {
    conversation.messages.push({ id: uid(), role: 'user', content: text, attachments: outgoingAttachments, createdAt: Date.now() });
    state.attachments = [];
    renderAttachmentStrip();
    elements.prompt.value = '';
    autoResizeComposer();
  }
  if (shouldGenerateTitle) {
    startAutomaticTitle(conversation, text);
  }

  const assistant = { id: uid(), role: 'assistant', content: '', reasoning: '', sources: [], toolSteps: [], pending: true, phase: state.mode === 'agent' ? '작업 폴더를 살펴보는 중' : (state.webSearch ? '웹에서 근거를 찾는 중' : '생각하는 중'), createdAt: Date.now() };
  conversation.messages.push(assistant);
  conversation.mode = state.mode;
  conversation.updatedAt = Date.now();
  state.busy = true;
  state.requestId = uid();
  state.requestConversationId = conversation.id;
  state.requestMessageId = assistant.id;
  setFollowOutput(true);
  saveConversations();
  renderAll();
  scrollToBottom(false, true);

  const history = conversation.messages
    .filter(message => message.id !== assistant.id)
    .slice(-24)
    .map(({ role, content }) => ({ role, content }));
  try {
    if (state.mode === 'agent') {
      await window.gemma.startAgent({
        requestId: state.requestId,
        messages: history,
        query: text,
        workspace: state.workspacePath,
        attachments: outgoingAttachments
      });
    } else {
      await window.gemma.startAssistant({
        requestId: state.requestId,
        messages: history,
        query: text,
        mode: state.mode,
        webSearch: state.webSearch,
        deepThink: state.deepThink,
        attachments: outgoingAttachments
      });
    }
  } catch (error) {
    finishWithError(error.message);
  }
}

async function stopGeneration() {
  if (String(state.requestId).startsWith('prompt-')) { state.promptExtractionCanceled = true; await window.gemma.cancelPromptExtraction(); return; }
  if (state.creatorCommandRunning) {
    await window.gemma.cancelCreator();
    return;
  }
  if (!state.busy || !state.requestId) return;
  await window.gemma.stopAssistant(state.requestId);
}

function requestedMessage(requestId) {
  if (String(requestId) !== state.requestId) return null;
  const conversation = state.conversations.find(item => item.id === state.requestConversationId);
  return conversation?.messages.find(item => item.id === state.requestMessageId) || null;
}

async function refineConversationTitle(conversationId, prompt) {
  const pendingConversation = state.conversations.find(item => item.id === conversationId);
  if (!pendingConversation || pendingConversation.titleOrigin !== 'auto-pending' || pendingConversation.autoTitlePrompt !== prompt) return;
  try {
    const generated = String(await window.gemma.generateTitle(prompt) || '').trim();
    const conversation = state.conversations.find(item => item.id === conversationId);
    if (!conversation || conversation.titleOrigin !== 'auto-pending' || conversation.autoTitlePrompt !== prompt) return;
    if (generated) conversation.title = generated.slice(0, 36);
    conversation.titleOrigin = 'auto';
    delete conversation.autoTitlePrompt;
    conversation.updatedAt = Date.now();
    saveConversations();
    renderAll();
  } catch {
    const conversation = state.conversations.find(item => item.id === conversationId);
    if (!conversation || conversation.titleOrigin !== 'auto-pending' || conversation.autoTitlePrompt !== prompt) return;
    conversation.titleOrigin = 'auto-fallback';
    delete conversation.autoTitlePrompt;
    saveConversations();
  }
}

function finishRequest() {
  const message = requestedMessage(state.requestId);
  if (message) {
    message.pending = false;
    if (!message.media && !message.generation && (message.creatorClaimBlocked || fakeCreatorClaim(message.content))) {
      message.content = '실제 Creator 생성 작업이 시작되지 않았습니다. 생성 실행 카드가 없는 답변은 작업 상태가 아닙니다.';
      message.creatorClaimBlocked = true;
    }
    if (!message.content.trim()) message.content = '_응답이 중지되었습니다._';
  }
  const conversation = state.conversations.find(item => item.id === state.requestConversationId);
  if (conversation) conversation.updatedAt = Date.now();
  const titleRequest = pendingTitleRequest(conversation);
  state.busy = false;
  state.requestId = '';
  saveConversations();
  renderAll();
  if (message && !message.creatorClaimBlocked && message.content !== '_응답이 중지되었습니다._') {
    window.GemmaU001?.chatSend?.setState('ok', '응답 완료', { autoResetMs: 1300 });
  }
  if (titleRequest) refineConversationTitle(titleRequest.conversationId, titleRequest.prompt);
}

function finishWithError(error) {
  const message = requestedMessage(state.requestId);
  if (message) {
    message.pending = false;
    message.content = `오류가 발생했습니다: ${error}`;
  }
  const conversation = state.conversations.find(item => item.id === state.requestConversationId);
  const titleRequest = pendingTitleRequest(conversation);
  state.busy = false;
  state.requestId = '';
  saveConversations();
  renderAll();
  if (titleRequest) refineConversationTitle(titleRequest.conversationId, titleRequest.prompt);
  showToast(error);
}

function backendStateText(status) {
  const map = {
    ready: '연결됨', loading: '연결 중', offline: 'DGX 오프라인',
    stopped: '중지됨', stopping: '종료 중', missing: '파일 없음', error: '시작 오류'
  };
  return map[status.state] || '확인 중';
}

function updateAppModeStatus() {
  const generationMode = state.creatorOpen || state.creatorCommandRunning || ['starting', 'running', 'stopping'].includes(state.creator.state);
  elements.statusText.textContent = generationMode ? '생성 모드' : '대화 모드';
  const dotState = generationMode ? state.creator.state : state.backend.state;
  elements.statusDot.className = generationMode ? `status-dot generation ${dotState || ''}` : `status-dot ${dotState || ''}`;
  elements.statusButton.title = generationMode
    ? `생성 모드 · ${state.creator.detail || 'Creator 엔진 사용 중'}`
    : `대화 모드 · ${state.backend.detail || backendStateText(state.backend)}`;
}

function applyModelsStatus(status) {
  state.models = { ...state.models, ...(status || {}) };
  renderCreatorFeatureTests();
  const features = Array.isArray(state.models.features) ? state.models.features : [];
  const active = ['downloading', 'verifying'].includes(state.models.state);
  const header = $('#modelDownloadHeaderButton');
  const missingFeatures = features.filter(feature => !feature.ready).length;
  if (header) {
    header.classList.toggle('attention', missingFeatures > 0 && !active);
    header.classList.toggle('downloading', active);
    header.querySelector('span').textContent = active ? `${Math.round(Number(state.models.percent) || 0)}% 다운로드` : missingFeatures ? `모델 다운로드 · ${missingFeatures}` : '모델 준비됨';
  }
  const list = $('#modelFeatureList');
  if (list) {
    const previous = new Map($$('#modelFeatureList input').map(input => [input.value, input.checked]));
    list.replaceChildren();
    features.forEach((feature, index) => {
      const label = document.createElement('label');
      label.className = `model-feature-item${feature.ready ? ' ready' : ''}`;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = feature.id;
      input.disabled = active || feature.ready || Boolean(feature.remote);
      input.checked = feature.remote ? false : (feature.ready || previous.get(feature.id) === true || (!previous.size && feature.id === 'chat' && !feature.ready));
      const copy = document.createElement('span');
      const size = Number(feature.totalBytes) || 0;
      // 원격 기능은 내려받는 파일이 없으므로 GB 대신 연결 상태를 표기합니다.
      const sizeLabel = feature.remote ? 'DGX 원격 · 다운로드 없음' : `${(size / 1024 ** 3).toFixed(1)}GB`;
      copy.innerHTML = `<strong>${escapeHtml(feature.label)}</strong><small>${escapeHtml(feature.description)} · ${sizeLabel}</small>`;
      const badge = document.createElement('em');
      badge.textContent = feature.remote
        ? (feature.ready ? '연결됨' : '연결 안 됨')
        : (feature.ready ? '사용 가능' : '기본 모델');
      label.append(input, copy, badge);
      list.append(label);
    });
  }
  if ($('#modelDownloadSummary')) $('#modelDownloadSummary').textContent = `${features.filter(feature => feature.ready).length}/${features.length} 기능 준비`;
  if ($('#modelDownloadDetail')) $('#modelDownloadDetail').textContent = state.models.detail || '사용할 기능만 선택하면 필요한 공용 모델도 함께 받습니다.';
  const progress = $('#modelDownloadProgress');
  if (progress) progress.hidden = !active && !['complete', 'error', 'canceled'].includes(state.models.state);
  if ($('#modelDownloadProgressBar')) $('#modelDownloadProgressBar').style.width = `${Math.max(0, Math.min(100, Number(state.models.percent) || 0))}%`;
  if ($('#modelDownloadPercent')) $('#modelDownloadPercent').textContent = `${Math.round(Number(state.models.percent) || 0)}%`;
  if ($('#downloadSelectedModelsButton')) $('#downloadSelectedModelsButton').disabled = active;
  if ($('#cancelModelDownloadButton')) $('#cancelModelDownloadButton').hidden = !active;

  const readiness = Object.fromEntries(features.map(feature => [feature.id, feature.ready]));
  $$('.creator-tabs [data-model-feature]').forEach(button => {
    const ready = Boolean(readiness[button.dataset.modelFeature]);
    button.disabled = false;
    button.classList.toggle('model-missing', !ready && !layoutTestMode);
    button.title = ready ? '' : '둘러보기는 가능하며, 생성하려면 이 기능의 기본 모델을 다운로드해야 합니다.';
  });
  const imageReady = Boolean(readiness.image);
  const videoReady = Boolean(readiness.video);
  const chatReady = Boolean(readiness.chat);
  if ($('#comicGenerateButton')) $('#comicGenerateButton').disabled = !imageReady;
  if ($('#comicAutoCreateButton')) $('#comicAutoCreateButton').disabled = !imageReady || !chatReady;
  if ($('#comicAnimateButton')) $('#comicAnimateButton').disabled = !videoReady;
  if (state.creatorOpen) applyCreatorStatus(state.creator);
  syncQwenReadiness();
  syncMossReadiness();
  if (typeof syncMingReadiness === 'function') syncMingReadiness();
}

function applyBackendStatus(status) {
  state.backend = { ...state.backend, ...status };
  const label = backendStateText(status);
  const settingsDot = $('#settingsStatusDot');
  if (settingsDot) settingsDot.className = `status-dot ${status.state || ''}`;
  if ($('#settingsStatusLabel')) $('#settingsStatusLabel').textContent = label;
  if ($('#settingsStatusText')) {
    // 삭제된 로컬 GGUF 대신 실제로 추론 중인 DGX 원격 모델과 연결 주소를 보여줍니다.
    const parts = [];
    if (status.detail) parts.push(status.detail);
    if (status.endpoint && !String(status.detail || '').includes(status.endpoint)) parts.push(status.endpoint);
    $('#settingsStatusText').textContent = parts.join(' · ') || status.modelName || '';
  }
  const activeModel = status.remoteModel || status.modelName || '';
  if (activeModel) {
    if ($('#sidebarModelName')) {
      $('#sidebarModelName').textContent = activeModel;
      $('#sidebarModelName').title = activeModel;
    }
    if ($('#sidebarModelAvatar')) {
      const shortAvatar = activeModel.split(/[-_\s/]/)[0].slice(0, 3).toUpperCase() || 'DGX';
      $('#sidebarModelAvatar').textContent = shortAvatar;
    }
    if ($('#settingsRuntimeTitle')) {
      $('#settingsRuntimeTitle').textContent = `${activeModel} 런타임`;
    }
  }
  if ($('#sidebarModelStatus')) {
    $('#sidebarModelStatus').textContent = status.state === 'ready'
      ? 'DGX Spark 원격 연결됨'
      : (status.state === 'offline' ? 'DGX Spark 오프라인' : 'DGX Spark 연결 중');
  }
  const pathInput = $('#modelPathInput');
  if (pathInput) {
    if (status.remoteModel) {
      pathInput.value = status.remoteModel;
      pathInput.title = `${status.endpoint || ''} · DGX Spark vLLM`;
      pathInput.placeholder = '';
    } else {
      // 오프라인이고 마지막 모델 ID도 없을 때 빈 칸 대신 안내를 보여 줍니다.
      pathInput.placeholder = 'DGX Spark에 연결되면 모델 ID가 표시됩니다';
      pathInput.title = '';
    }
  }
  if (status.logs) elements.logOutput.textContent = status.logs.join('\n') || '로그가 없습니다.';

  const showBanner = ['missing', 'error', 'offline'].includes(status.state);
  elements.backendBanner.hidden = !showBanner;
  if (showBanner) {
    elements.bannerTitle.textContent = status.state === 'offline'
      ? 'DGX Spark에 연결할 수 없습니다'
      : status.state === 'missing' ? '포터블 모델 구성요소가 없습니다' : '로컬 모델을 시작하지 못했습니다';
    elements.bannerText.textContent = status.detail || (status.modelReady ? '추론 엔진을 확인하세요.' : '모델 파일 경로를 확인하세요.');
    elements.bannerAction.textContent = status.state === 'offline' ? '연결 다시 확인' : '설정 열기';
  }
  updateAppModeStatus();
  updateModeUi();
  updateComposer();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function applyCreatorStatus(status) {
  const becameRunning = status?.state === 'running' && state.creator?.state !== 'running';
  if (status?.state === 'running') refreshCreatorEstimates();
  state.creator = { ...state.creator, ...(status || {}) };
  if (becameRunning && typeof renderCreatorFeatureTests === 'function') renderCreatorFeatureTests(true);
  if (status?.root) {
    const defaults = {
      creatorVideoOutput: `${status.root}\\ComfyUI\\output`,
      creatorRealOutput: `${status.root}\\ComfyUI\\output`,
      creatorAnimaOutput: `${status.root}\\ComfyUI\\output`
    };
    let changed = false;
    for (const [id, value] of Object.entries(defaults)) {
      const input = document.getElementById(id);
      if (input && !String(input.value || '').trim()) { input.value = value; changed = true; }
    }
    if (changed) saveCreatorForm();
  }
  const button = elements.creatorHubButton;
  button.classList.remove('ready', 'starting', 'running', 'stopping', 'missing', 'error');
  button.classList.add(state.creator.state || (state.creator.ready ? 'ready' : 'missing'));
  button.classList.toggle('active', state.creatorOpen);
  elements.creatorHubLabel.textContent = state.creatorOpen ? '채팅으로' : 'Creator Hub';
  button.disabled = state.busy || state.creator.state === 'stopping' || (!state.creatorOpen && !state.creator.ready);
  button.title = state.creator.detail || (state.creator.ready
    ? state.creatorOpen ? '채팅 화면으로 돌아가기' : '메인 화면에서 Creator Hub 열기'
    : 'Creator Hub 구성요소가 설치되지 않았습니다.');

  const statusLabels = {
    ready: '엔진 대기 중', starting: 'Creator 엔진 시작 중', running: 'Creator 엔진 준비됨',
    stopping: 'Creator 엔진 종료 중', missing: '구성요소 없음', error: '엔진 시작 오류'
  };
  elements.creatorPageDot.className = state.creator.state || '';
  elements.creatorPageStatus.textContent = statusLabels[state.creator.state] || '상태 확인 중';
  const engineProgress = Math.max(0, Math.min(100, Math.round(Number(state.creator.progress) || 0)));
  const showEngineProgress = state.creator.state === 'starting' || state.creator.state === 'running';
  elements.creatorEngineProgress.hidden = !showEngineProgress;
  elements.creatorEngineProgress.textContent = showEngineProgress ? `기동 ${engineProgress}%` : '';
  const engineBar = document.getElementById('creatorEngineBar');
  if (engineBar) {
    engineBar.hidden = !showEngineProgress;
    engineBar.style.setProperty('--gs-engine', `${engineProgress}%`);
  }
  updateAppModeStatus();
  updateModeUi();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  if (!state.creatorOpen) return;

  const running = state.creator.state === 'running';
  const failed = ['missing', 'error'].includes(state.creator.state);
  const wasLoadingVisible = elements.creatorLoading && !elements.creatorLoading.hidden;
  clearTimeout(applyCreatorStatus.doneTimer);
  if (!failed && running && becameRunning && wasLoadingVisible && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    elements.creatorLoading.setAttribute('data-gs70-state', 'done');
    elements.creatorStudio.hidden = false;
    applyCreatorStatus.doneTimer = setTimeout(() => {
      if (state.creator.state === 'running') elements.creatorLoading.hidden = true;
      elements.creatorLoading.setAttribute('data-gs70-state', 'spin');
    }, 380);
  } else {
    elements.creatorLoading?.setAttribute('data-gs70-state', 'spin');
    elements.creatorLoading.hidden = !failed;
    elements.creatorStudio.hidden = failed;
  }
  elements.creatorRetryButton.hidden = !failed;
  elements.creatorRetryButton.textContent = '다시 시도';
  elements.creatorRetryButton.classList.remove('attention');
  const capabilityKey = state.creatorTab === 'moss' ? 'moss' : state.creatorTab === 'qwen' ? 'qwen' : state.creatorTab === 'ming' ? 'ming' : state.creatorTab === 'real' ? 'realistic' : state.creatorTab === 'anima' ? 'image' : state.creatorTab === 'video' ? 'video' : '';
  const capabilityReady = !capabilityKey || Boolean(state.creator.capabilities?.[capabilityKey]);
  elements.creatorGenerateButton.disabled = state.creatorGenerating || !capabilityReady || !['ready', 'running'].includes(state.creator.state);
  if (typeof syncCreatorGenerateReason === 'function') syncCreatorGenerateReason();
  syncCreatorHiresFixButton();
  if (running) {
    elements.creatorJobStatus.textContent = state.creatorGenerating ? elements.creatorJobStatus.textContent : '대기 중';
    if (state.creatorTab !== 'meta') {
      if (!state.creatorLatestByKind[state.creatorTab]) loadCreatorGallery({ previewLatest: true, previewKind: state.creatorTab });
      else showCreatorPreview(state.creatorLatestByKind[state.creatorTab]);
    }
  } else {
    elements.creatorLoadingTitle.textContent = failed ? 'Creator 엔진을 시작하지 못했습니다' : 'Creator 엔진을 준비하는 중';
    elements.creatorLoadingDetail.textContent = state.creator.detail || 'Qwen 연결을 정리하고 ComfyUI를 불러옵니다. 첫 실행에는 1~2분 정도 걸릴 수 있습니다.';
    if (!failed) {
      elements.creatorJobStatus.textContent = '엔진 준비 중 · 설정을 먼저 입력할 수 있습니다';
      elements.creatorJobPercent.textContent = '';
    }
  }
  syncQwenReadiness();
  syncMossReadiness();
  if (typeof syncMingReadiness === 'function') syncMingReadiness();
}

const comicEditor = {
  arrangedScene: '비 오는 밤, 골목에서 유나와 준호가 다시 만난다.',
  artStyle: 'manga',
  selectedId: 'panel-1',
  items: [
    { id: 'panel-1', kind: 'panel', name: '컷 1 · 도입', x: 2, y: 2, w: 47, h: 37, text: '비 오는 밤의 골목. 유나가 우산을 들고 서 있다.', imagePrompt: 'single young adult Korean woman Yuna with long black hair, beige coat and white blouse, standing alone under a transparent umbrella in a narrow Seoul alley at night, rain, wet pavement reflections, wide establishing shot, serious expression, cinematic lighting' },
    { id: 'panel-2', kind: 'panel', name: '컷 2 · 반응', x: 51, y: 2, w: 47, h: 37, text: '준호가 놀란 얼굴로 돌아본다.', imagePrompt: 'single young adult Korean man Junho with short dark hair and dark jacket, turning his head with a surprised flustered expression in the same rainy Seoul alley at night, close-up reaction shot, looking left, wet neon reflections, cinematic lighting' },
    { id: 'panel-3', kind: 'panel', name: '컷 3 · 메인', x: 2, y: 41, w: 96, h: 57, text: '두 사람이 빗속에서 서로 마주 본다.', imagePrompt: 'exactly two young adult Korean characters facing each other from a distance in the same rainy Seoul alley at night: Yuna with long black hair, beige coat, white blouse and transparent umbrella; Junho with short dark hair and dark jacket; long shot, tense reunion, wet pavement reflections, cinematic lighting' },
    { id: 'bubble-1', kind: 'bubble', name: '유나', x: 8, y: 7, w: 27, h: 10, text: '너 여기서 뭐해?', style: 'speech' },
    { id: 'bubble-2', kind: 'bubble', name: '준호', x: 61, y: 9, w: 24, h: 10, text: '어... 그게.', style: 'speech' },
    { id: 'bubble-3', kind: 'bubble', name: '내레이션', x: 60, y: 84, w: 31, h: 8, text: '그날부터 모든 것이 달라졌다.', style: 'narration' }
  ]
};
let comicEditorLoaded = false;
let comicEditorLoadPromise = null;
let comicEditorSaveTimer = 0;
let comicDirectorStartedAt = 0;
let comicDirectorElapsedTimer = 0;
let comicDirectorHideTimer = 0;
let comicTaskKind = '';
let comicTaskPercent = 0;
let comicTaskEstimatedTotalMs = 0;
let comicImagePanelIndex = 0;
let comicImagePanelTotal = 0;
let comicAnimationPanelIndex = 0;
let comicAnimationPanelTotal = 0;
let comicAnimationComposing = false;
const comicUndoStack = [];
const comicRedoStack = [];
const COMIC_HISTORY_LIMIT = 50;
let comicHistoryInputKey = '';
let comicHistoryInputTimer = 0;
let comicWorkflowBusy = false;

function captureComicHistoryState() {
  return {
    arrangedScene: comicEditor.arrangedScene,
    artStyle: comicEditor.artStyle,
    selectedId: comicEditor.selectedId,
    items: comicEditor.items.map(item => ({ ...item }))
  };
}

function updateComicHistoryButtons() {
  if (elements.comicUndoButton) elements.comicUndoButton.disabled = comicWorkflowBusy || !comicUndoStack.length;
  if (elements.comicRedoButton) elements.comicRedoButton.disabled = comicWorkflowBusy || !comicRedoStack.length;
}

function pushComicHistorySnapshot(snapshot) {
  comicUndoStack.push(snapshot);
  if (comicUndoStack.length > COMIC_HISTORY_LIMIT) comicUndoStack.shift();
  comicRedoStack.length = 0;
  updateComicHistoryButtons();
}

function recordComicHistory() { pushComicHistorySnapshot(captureComicHistoryState()); }

function recordComicInputHistory(element) {
  const key = element?.id || 'comic-inspector';
  if (comicHistoryInputKey !== key) recordComicHistory();
  comicHistoryInputKey = key;
  clearTimeout(comicHistoryInputTimer);
  comicHistoryInputTimer = setTimeout(() => { comicHistoryInputKey = ''; }, 700);
}

function resetComicInputHistoryGroup() {
  clearTimeout(comicHistoryInputTimer);
  comicHistoryInputTimer = 0;
  comicHistoryInputKey = '';
}

function restoreComicHistoryState(snapshot) {
  comicEditor.arrangedScene = snapshot.arrangedScene;
  comicEditor.artStyle = snapshot.artStyle;
  comicEditor.items = snapshot.items.map(item => ({ ...item }));
  comicEditor.selectedId = comicEditor.items.some(item => item.id === snapshot.selectedId) ? snapshot.selectedId : comicEditor.items[0]?.id || '';
  renderComicCanvas();
  scheduleComicEditorSave();
}

function undoComicEdit() {
  resetComicInputHistoryGroup();
  const snapshot = comicUndoStack.pop();
  if (!snapshot) return;
  comicRedoStack.push(captureComicHistoryState());
  restoreComicHistoryState(snapshot);
  updateComicHistoryButtons();
  showToast('Comic Studio 편집을 실행 취소했습니다.');
}

function redoComicEdit() {
  resetComicInputHistoryGroup();
  const snapshot = comicRedoStack.pop();
  if (!snapshot) return;
  comicUndoStack.push(captureComicHistoryState());
  restoreComicHistoryState(snapshot);
  updateComicHistoryButtons();
  showToast('Comic Studio 편집을 다시 실행했습니다.');
}

function formatComicApprox(milliseconds) {
  const seconds = Math.max(1, Math.ceil(milliseconds / 10000) * 10);
  const minutes = Math.floor(seconds / 60);
  return minutes ? `약 ${minutes}분${seconds % 60 ? ` ${seconds % 60}초` : ''}` : `약 ${seconds}초`;
}

function comicTaskTimingText() {
  const elapsed = Math.max(0, Date.now() - comicDirectorStartedAt);
  let remaining = Math.max(0, comicTaskEstimatedTotalMs - elapsed);
  if (comicTaskKind === 'images' && comicTaskPercent >= 3) remaining = elapsed * (100 - comicTaskPercent) / comicTaskPercent;
  const elapsedText = formatCreatorElapsed(elapsed);
  return remaining > 1000 ? `경과 ${elapsedText} · 예상 남음 ${formatComicApprox(remaining)}` : `경과 ${elapsedText} · 마무리 중`;
}

function refreshComicTaskTiming() {
  if (elements.comicDirectorElapsed && comicDirectorStartedAt) elements.comicDirectorElapsed.textContent = comicTaskTimingText();
}

function beginComicTask(kind, estimatedTotalMs) {
  clearTimeout(comicDirectorHideTimer);
  comicTaskKind = kind;
  comicTaskPercent = 0;
  comicTaskEstimatedTotalMs = estimatedTotalMs;
  comicDirectorStartedAt = Date.now();
  elements.comicDirectorProgress.hidden = false;
  elements.comicDirectorCancelButton.disabled = false;
  elements.comicTaskProgress.value = 0;
  clearInterval(comicDirectorElapsedTimer);
  comicDirectorElapsedTimer = setInterval(refreshComicTaskTiming, 1000);
  refreshComicTaskTiming();
}

function finishComicTask(detail, failed = false) {
  clearInterval(comicDirectorElapsedTimer);
  comicDirectorElapsedTimer = 0;
  elements.comicDirectorStatus.textContent = detail;
  elements.comicDirectorElapsed.textContent = comicDirectorStartedAt ? `총 ${formatCreatorElapsed(Date.now() - comicDirectorStartedAt)}` : '';
  elements.comicTaskProgress.value = failed ? comicTaskPercent : 100;
  elements.comicDirectorCancelButton.disabled = true;
  comicDirectorStartedAt = 0;
  comicTaskKind = '';
  comicDirectorHideTimer = setTimeout(() => { elements.comicDirectorProgress.hidden = true; }, 5000);
}

function comicDirectorErrorText(error) {
  const raw = String(error?.message || error || '알 수 없는 오류');
  if (raw.includes('Comic Director 작업을 취소했습니다')) return 'Comic Director 작업을 취소했습니다.';
  return raw.replace(/^Error invoking remote method '[^']+':\s*Error:\s*/i, '').trim();
}

function applyComicDirectorStatus(status = {}) {
  if (!elements.comicDirectorProgress) return;
  clearTimeout(comicDirectorHideTimer);
  if (status.active) {
    if (comicTaskKind !== 'director') {
      const panels = Math.max(1, Number($('#comicPanelCount')?.value) || 3);
      beginComicTask('director', (45 + panels * 35) * 1000);
    }
    comicTaskPercent = Math.max(comicTaskPercent, Number(status.progress) || 0);
    elements.comicDirectorProgress.hidden = false;
    elements.comicDirectorStatus.textContent = status.detail || 'Comic Director 처리 중';
    elements.comicTaskProgress.value = comicTaskPercent;
    refreshComicTaskTiming();
    elements.comicDirectorCancelButton.disabled = status.stage === 'canceling' || status.stage === 'restoring';
    return;
  }
  finishComicTask(status.detail || (status.stage === 'error' ? '콘티 구성 실패' : '콘티 구성 완료'), status.stage === 'error');
}

function beginComicImageTask(total) {
  comicImagePanelIndex = 0;
  comicImagePanelTotal = Math.max(1, total);
  beginComicTask('images', comicImagePanelTotal * 90 * 1000);
  elements.comicDirectorStatus.textContent = `컷 이미지 생성 준비 중 · 1/${comicImagePanelTotal}`;
}

function applyComicImageGeneration(update = {}) {
  if (comicTaskKind !== 'images') return;
  const innerPercent = Math.max(0, Math.min(100, Number(update.percent) || 0));
  const completedFraction = update.state === 'complete' ? 1 : innerPercent / 100;
  comicTaskPercent = Math.min(100, (comicImagePanelIndex + completedFraction) / comicImagePanelTotal * 100);
  elements.comicTaskProgress.value = comicTaskPercent;
  elements.comicDirectorStatus.textContent = `컷 ${comicImagePanelIndex + 1}/${comicImagePanelTotal} · ${update.message || '이미지 생성 중'}`;
  refreshComicTaskTiming();
}

function beginComicAnimationTask(total) {
  comicAnimationPanelIndex = 0;
  comicAnimationPanelTotal = Math.max(1, total);
  comicAnimationComposing = false;
  beginComicTask('animation', comicAnimationPanelTotal * 6 * 60 * 1000);
  elements.comicDirectorStatus.textContent = `Living Page 영상 준비 중 · 1/${comicAnimationPanelTotal}`;
}

function applyComicAnimationGeneration(update = {}) {
  if (comicTaskKind !== 'animation' || comicAnimationComposing) return;
  const innerPercent = Math.max(0, Math.min(100, Number(update.percent) || 0));
  const completedFraction = update.state === 'complete' ? 1 : innerPercent / 100;
  comicTaskPercent = Math.min(94, (comicAnimationPanelIndex + completedFraction) / comicAnimationPanelTotal * 94);
  elements.comicTaskProgress.value = comicTaskPercent;
  elements.comicDirectorStatus.textContent = `모션 컷 ${comicAnimationPanelIndex + 1}/${comicAnimationPanelTotal} · ${update.message || '영상 생성 중'}`;
  refreshComicTaskTiming();
}

function comicEditorSnapshot() {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    scenePrompt: $('#comicScenePrompt')?.value || comicEditor.arrangedScene,
    panelCount: Number($('#comicPanelCount')?.value) || 3,
    artStyle: $('#comicArtStyle')?.value || 'manga',
    animationColorMode: $('#comicAnimationColorMode')?.value || 'original',
    animationDuration: Number($('#comicAnimationDuration')?.value) || 3,
    arrangedScene: comicEditor.arrangedScene,
    arrangedArtStyle: comicEditor.artStyle,
    selectedId: comicEditor.selectedId,
    items: comicEditor.items.map(item => ({
      id: String(item.id), kind: item.kind === 'bubble' ? 'bubble' : 'panel', name: String(item.name || ''), text: String(item.text || ''),
      x: Number(item.x), y: Number(item.y), w: Number(item.w), h: Number(item.h), style: item.style || '',
      shot: String(item.shot || ''), characters: String(item.characters || ''), imagePrompt: String(item.imagePrompt || ''), negativePrompt: String(item.negativePrompt || ''), motionPrompt: String(item.motionPrompt || ''), imageUrl: String(item.imageUrl || ''), imagePath: String(item.imagePath || ''), videoPath: String(item.videoPath || '')
    }))
  };
}

function scheduleComicEditorSave() {
  if (!comicEditorLoaded) return;
  clearTimeout(comicEditorSaveTimer);
  if ($('#comicSaveStatus')) $('#comicSaveStatus').textContent = '저장 중…';
  comicEditorSaveTimer = setTimeout(() => window.gemma.saveComicEditorState(comicEditorSnapshot()).then(() => {
    if ($('#comicSaveStatus')) $('#comicSaveStatus').textContent = '자동 저장됨';
  }).catch(error => {
    if ($('#comicSaveStatus')) $('#comicSaveStatus').textContent = '저장 실패';
    showToast(`Comic Studio 자동 저장 실패: ${error.message}`);
  }), 180);
}

function ensureComicEditorLoaded() {
  if (comicEditorLoadPromise) return comicEditorLoadPromise;
  comicEditorLoadPromise = window.gemma.getComicEditorState().then(saved => {
    if (saved && Array.isArray(saved.items) && saved.items.length && saved.items.length <= 200) {
      const valid = saved.items.filter(item => ['panel', 'bubble'].includes(item.kind) && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y)) && Number.isFinite(Number(item.w)) && Number.isFinite(Number(item.h))).map(item => ({
        ...item,
        id: String(item.id), name: String(item.name || ''), text: String(item.text || ''),
        x: clampComic(Number(item.x), 0, 100), y: clampComic(Number(item.y), 0, 100),
        w: clampComic(Number(item.w), 4, 100), h: clampComic(Number(item.h), 4, 100)
      }));
      if (valid.length) comicEditor.items = valid;
      comicEditor.arrangedScene = String(saved.arrangedScene || comicEditor.arrangedScene);
      comicEditor.artStyle = ['manga', 'anime', 'webtoon'].includes(saved.arrangedArtStyle) ? saved.arrangedArtStyle : comicEditor.artStyle;
      comicEditor.selectedId = valid.some(item => item.id === saved.selectedId) ? saved.selectedId : valid[0]?.id || comicEditor.selectedId;
      if ($('#comicScenePrompt')) $('#comicScenePrompt').value = String(saved.scenePrompt || comicEditor.arrangedScene);
      if ($('#comicPanelCount')) $('#comicPanelCount').value = String(Math.max(1, Math.min(6, Number(saved.panelCount) || valid.filter(item => item.kind === 'panel').length || 3)));
      if ($('#comicArtStyle')) $('#comicArtStyle').value = ['manga', 'anime', 'webtoon'].includes(saved.artStyle) ? saved.artStyle : 'manga';
      if ($('#comicAnimationColorMode')) $('#comicAnimationColorMode').value = ['original', 'color', 'grayscale'].includes(saved.animationColorMode) ? saved.animationColorMode : 'original';
      if ($('#comicAnimationDuration')) $('#comicAnimationDuration').value = String([2, 3, 5].includes(Number(saved.animationDuration)) ? Number(saved.animationDuration) : 3);
    }
    comicEditorLoaded = true;
    if ($('#comicSaveStatus')) $('#comicSaveStatus').textContent = saved ? '저장값 복원됨' : '자동 저장 준비';
    renderComicCanvas();
  }).catch(error => {
    comicEditorLoaded = true;
    showToast(`Comic Studio 저장값을 불러오지 못했습니다: ${error.message}`);
    renderComicCanvas();
  });
  return comicEditorLoadPromise;
}

function clampComic(value, min, max) { return Math.max(min, Math.min(max, value)); }

function selectedComicItem() { return comicEditor.items.find(item => item.id === comicEditor.selectedId); }

function syncComicInspector() {
  const item = selectedComicItem();
  if (!item) return;
  elements.comicSelectionKind.textContent = item.kind === 'panel' ? '컷' : '말풍선';
  elements.comicSelectionName.value = item.name || '';
  elements.comicSelectionText.value = item.text || '';
  elements.comicGeometryX.value = Math.round(item.x);
  elements.comicGeometryY.value = Math.round(item.y);
  elements.comicGeometryW.value = Math.round(item.w);
  elements.comicGeometryH.value = Math.round(item.h);
  elements.comicBubbleStyle.closest('label').hidden = item.kind !== 'bubble';
  elements.comicBubbleStyle.value = item.style || 'speech';
  $$('.comic-panel-field').forEach(field => { field.hidden = item.kind !== 'panel'; });
  elements.comicPanelShot.value = item.shot || '';
  elements.comicPanelCharacters.value = item.characters || '';
  elements.comicPanelImagePrompt.value = item.imagePrompt || '';
  elements.comicPanelNegativePrompt.value = item.negativePrompt || '';
  elements.comicPanelMotionPrompt.value = item.motionPrompt || '';
}

function renderComicCanvas() {
  if (!elements.comicPageCanvas) return;
  const panelTotal = comicEditor.items.filter(item => item.kind === 'panel').length;
  const pageCount = document.querySelector('.comic-page-thumb small');
  if (pageCount) pageCount.textContent = `${panelTotal}컷`;
  elements.comicPageCanvas.replaceChildren(...comicEditor.items.map(item => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `comic-canvas-item ${item.kind} ${item.style || ''}`;
    node.dataset.comicId = item.id;
    node.classList.toggle('selected', item.id === comicEditor.selectedId);
    node.style.left = `${item.x}%`;
    node.style.top = `${item.y}%`;
    node.style.width = `${item.w}%`;
    node.style.height = `${item.h}%`;
    if (item.kind === 'panel') {
      if (item.imageUrl) {
        node.classList.add('has-image');
        node.style.backgroundImage = `url(${JSON.stringify(item.imageUrl).slice(1, -1)})`;
      }
      const title = document.createElement('span');
      const description = document.createElement('small');
      const grid = document.createElement('i');
      const handle = document.createElement('b');
      title.textContent = item.name;
      description.textContent = item.text;
      grid.className = 'comic-panel-grid';
      handle.className = 'comic-resize-handle';
      handle.setAttribute('aria-hidden', 'true');
      node.append(title, description, grid, handle);
    } else {
      const text = document.createElement('span');
      text.textContent = item.text;
      node.append(text, Object.assign(document.createElement('b'), { className: 'comic-resize-handle' }));
    }
    return node;
  }));
  syncComicInspector();
}

function loadComicExportImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('컷 이미지를 불러오지 못했습니다.'));
    image.src = source;
  });
}

function drawComicImageCover(context, image, x, y, width, height) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function wrapComicCanvasText(context, text, maxWidth, maxLines = 8) {
  const lines = [];
  let line = '';
  for (const character of String(text || '')) {
    if (character === '\n' || context.measureText(line + character).width > maxWidth) {
      if (line) lines.push(line.trim());
      line = character === '\n' ? '' : character;
      if (lines.length >= maxLines) break;
    } else line += character;
  }
  if (line && lines.length < maxLines) lines.push(line.trim());
  return lines;
}

async function renderComicPageImage(format = 'png') {
  const width = 1400;
  const height = 2100;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  const panels = comicEditor.items.filter(item => item.kind === 'panel');
  for (const panel of panels) {
    const x = Math.round(panel.x / 100 * width);
    const y = Math.round(panel.y / 100 * height);
    const w = Math.round(panel.w / 100 * width);
    const h = Math.round(panel.h / 100 * height);
    context.save();
    context.beginPath();
    context.rect(x, y, w, h);
    context.clip();
    context.fillStyle = '#eef0eb';
    context.fillRect(x, y, w, h);
    if (panel.imageUrl || panel.imagePath) {
      try {
        const source = panel.imagePath ? await window.gemma.getComicImageData(panel.imagePath) : panel.imageUrl;
        drawComicImageCover(context, await loadComicExportImage(source), x, y, w, h);
      }
      catch { /* Missing source is rendered as a labeled placeholder. */ }
    }
    if (!panel.imageUrl && !panel.imagePath) {
      context.fillStyle = '#222722';
      context.font = '700 28px "Malgun Gothic", sans-serif';
      const lines = wrapComicCanvasText(context, `${panel.name}\n${panel.text}`, Math.max(80, w - 60), 10);
      lines.forEach((line, index) => context.fillText(line, x + 30, y + 48 + index * 40));
    }
    context.restore();
    context.strokeStyle = '#111111';
    context.lineWidth = 8;
    context.strokeRect(x, y, w, h);
  }
  for (const bubble of comicEditor.items.filter(item => item.kind === 'bubble')) {
    const x = Math.round(bubble.x / 100 * width);
    const y = Math.round(bubble.y / 100 * height);
    const w = Math.round(bubble.w / 100 * width);
    const h = Math.round(bubble.h / 100 * height);
    context.save();
    context.fillStyle = '#ffffff';
    context.strokeStyle = '#161916';
    context.lineWidth = 4;
    context.beginPath();
    if (bubble.style === 'narration') context.roundRect(x, y, w, h, 8);
    else context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = '#111111';
    context.font = `${bubble.style === 'narration' ? 500 : 600} 25px "Malgun Gothic", sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const lines = wrapComicCanvasText(context, bubble.text, Math.max(50, w - 36), 5);
    const lineHeight = 34;
    const startY = y + h / 2 - (lines.length - 1) * lineHeight / 2;
    lines.forEach((line, index) => context.fillText(line, x + w / 2, startY + index * lineHeight));
    context.restore();
  }
  return canvas.toDataURL(format === 'webp' ? 'image/webp' : 'image/png', format === 'webp' ? .92 : undefined);
}

async function exportComicPage(format = 'png') {
  const button = format === 'webp' ? elements.comicExportWebpButton : elements.comicExportButton;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = '페이지 렌더링 중…';
  try {
    const result = await window.gemma.exportComicPage({ format, dataUrl: await renderComicPageImage(format) });
    if (result?.ok) showToast(`만화 페이지를 저장했습니다: ${result.path}`);
  } catch (error) {
    showToast(`페이지 내보내기 실패: ${comicDirectorErrorText(error)}`);
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function selectComicItem(id) {
  if (!comicEditor.items.some(item => item.id === id)) return;
  comicEditor.selectedId = id;
  renderComicCanvas();
  scheduleComicEditorSave();
}

function applyComicLayout(layout) {
  const panels = comicEditor.items.filter(item => item.kind === 'panel');
  const layouts = {
    three: [[2, 2, 47, 37], [51, 2, 47, 37], [2, 41, 96, 57]],
    vertical: [[2, 2, 96, 30], [2, 35, 96, 30], [2, 68, 96, 30]],
    focus: [[2, 2, 62, 96], [66, 2, 32, 46], [66, 50, 32, 48]]
  };
  recordComicHistory();
  (layouts[layout] || layouts.three).slice(0, panels.length).forEach((values, index) => Object.assign(panels[index], { x: values[0], y: values[1], w: values[2], h: values[3] }));
  renderComicCanvas();
  scheduleComicEditorSave();
}

function comicLayoutForCount(count) {
  const layouts = {
    1: [[2, 2, 96, 96]],
    2: [[2, 2, 96, 47], [2, 51, 96, 47]],
    3: [[2, 2, 47, 37], [51, 2, 47, 37], [2, 41, 96, 57]],
    4: [[2, 2, 47, 47], [51, 2, 47, 47], [2, 51, 47, 47], [51, 51, 47, 47]],
    5: [[2, 2, 47, 30], [51, 2, 47, 30], [2, 35, 47, 30], [51, 35, 47, 30], [2, 68, 96, 30]],
    6: [[2, 2, 47, 30], [51, 2, 47, 30], [2, 35, 47, 30], [51, 35, 47, 30], [2, 68, 47, 30], [51, 68, 47, 30]]
  };
  return layouts[Math.max(1, Math.min(6, count))];
}

function beginComicPointerEdit(event) {
  const initialTarget = event.target.closest('[data-comic-id]');
  if (!initialTarget || !elements.comicPageCanvas) return;
  event.preventDefault();
  const itemId = initialTarget.dataset.comicId;
  const resize = event.target.classList.contains('comic-resize-handle');
  selectComicItem(itemId);
  const target = [...elements.comicPageCanvas.querySelectorAll('[data-comic-id]')].find(node => node.dataset.comicId === itemId);
  if (!target) return;
  const item = selectedComicItem();
  const bounds = elements.comicPageCanvas.getBoundingClientRect();
  const start = { x: event.clientX, y: event.clientY, item: { ...item } };
  const historySnapshot = captureComicHistoryState();
  let historyRecorded = false;
  const move = moveEvent => {
    const dx = (moveEvent.clientX - start.x) / bounds.width * 100;
    const dy = (moveEvent.clientY - start.y) / bounds.height * 100;
    if (!historyRecorded && (Math.abs(dx) > .01 || Math.abs(dy) > .01)) {
      pushComicHistorySnapshot(historySnapshot);
      historyRecorded = true;
    }
    if (resize) {
      item.w = clampComic(start.item.w + dx, 4, 100 - item.x);
      item.h = clampComic(start.item.h + dy, 4, 100 - item.y);
    } else {
      item.x = clampComic(start.item.x + dx, 0, 100 - item.w);
      item.y = clampComic(start.item.y + dy, 0, 100 - item.h);
    }
    target.style.left = `${item.x}%`; target.style.top = `${item.y}%`;
    target.style.width = `${item.w}%`; target.style.height = `${item.h}%`;
    syncComicInspector();
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleComicEditorSave(); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up, { once: true });
}

function updateSelectedComicItem() {
  const item = selectedComicItem();
  if (!item) return;
  const previousText = item.text;
  item.name = elements.comicSelectionName.value;
  item.text = elements.comicSelectionText.value;
  if (item.kind === 'panel' && item.text !== previousText) item.imagePrompt = '';
  item.x = clampComic(Number(elements.comicGeometryX.value) || 0, 0, 100 - item.w);
  item.y = clampComic(Number(elements.comicGeometryY.value) || 0, 0, 100 - item.h);
  item.w = clampComic(Number(elements.comicGeometryW.value) || 4, 4, 100 - item.x);
  item.h = clampComic(Number(elements.comicGeometryH.value) || 4, 4, 100 - item.y);
  item.style = elements.comicBubbleStyle.value;
  if (item.kind === 'panel') {
    item.shot = elements.comicPanelShot.value;
    item.characters = elements.comicPanelCharacters.value;
    item.imagePrompt = elements.comicPanelImagePrompt.value;
    item.negativePrompt = elements.comicPanelNegativePrompt.value;
    item.motionPrompt = elements.comicPanelMotionPrompt.value;
  }
  renderComicCanvas();
  scheduleComicEditorSave();
}

function applyComicArrangement(result, scene) {
  recordComicHistory();
  const layout = comicLayoutForCount(result.panels.length);
  const stamp = Date.now();
  const panels = result.panels.map((panel, index) => ({ id: `panel-${stamp}-${index}`, kind: 'panel', name: panel.name, text: panel.text, shot: panel.shot, characters: panel.characters, imagePrompt: panel.imagePrompt, negativePrompt: panel.negativePrompt, motionPrompt: panel.motionPrompt || 'subtle natural character motion, gentle hair and clothing movement, ambient background motion, fixed camera, preserve identity and composition', x: layout[index][0], y: layout[index][1], w: layout[index][2], h: layout[index][3] }));
  const bubbles = result.bubbles.map((bubble, index) => {
    const panelIndex = Math.max(0, Math.min(panels.length - 1, Number(bubble.panelIndex) || 0));
    const panel = panels[panelIndex];
    const width = bubble.style === 'narration' ? Math.min(36, panel.w * .72) : Math.min(28, panel.w * .64);
    const height = bubble.style === 'narration' ? 8 : 10;
    return { id: `bubble-${stamp}-${index}`, kind: 'bubble', name: bubble.name, text: bubble.text, style: bubble.style, panelIndex, x: clampComic(panel.x + 5 + (index % 2) * Math.max(0, panel.w - width - 10), panel.x, panel.x + panel.w - width), y: clampComic(panel.y + 5 + Math.floor(index / 2) * 12, panel.y, panel.y + panel.h - height), w: width, h: height };
  });
  comicEditor.items = [...panels, ...bubbles];
  comicEditor.arrangedScene = scene;
  comicEditor.artStyle = $('#comicArtStyle')?.value || 'manga';
  comicEditor.selectedId = panels[0].id;
  renderComicCanvas();
  scheduleComicEditorSave();
}

// ── 프롬프트 변환 결과 인스펙터 ──────────────────────────────────────────────
// 자연어 요청이 각 모델의 지침에 맞는 영문 프롬프트로 어떻게 바뀌었는지 모델별
// 탭으로 보여 줍니다. 결과는 localStorage 에 남겨 앱을 다시 열어도 유지됩니다.
const PROMPT_VIA_TEXT = {
  llm: '모델 변환',
  text: 'JSON 계약 실패 · 제출 안 함',
  invalid: '출력 계약 실패 · 제출 안 함',
  offline: '모델 오프라인 · 제출 안 함',
  error: '변환 오류 · 제출 안 함',
  fallback: '기본 프롬프트',
  manual: '자동 변환 꺼짐 · 입력 그대로',
  'manual+appearance': '자동 변환 꺼짐 · 외형만 조립',
  'manual-bypass': '이번만 번역 없이',
  'rs-count': '인원 계약 실패 · 제출 안 함'
};
let creatorTranslateBypassOnce = false;
let creatorFormSilentDepth = 0;
let creatorFormRevision = 0;
let creatorGenerationCancel = false;
let creatorActiveRequestId = '';
let creatorRequestLedger = null;
let creatorConversionEpoch = 0;
let creatorSettingsSeq = 0;
let creatorPendingSettingsSave = Promise.resolve();
let creatorPreserveManualTags = loadPreserveManualTagsPref();

function loadPreserveManualTagsPref() {
  try {
    const raw = localStorage.getItem(PROMPT_PRESERVE_MANUAL_KEY);
    return raw === null ? true : raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

function savePreserveManualTagsPref(enabled) {
  creatorPreserveManualTags = enabled !== false;
  try {
    localStorage.setItem(PROMPT_PRESERVE_MANUAL_KEY, creatorPreserveManualTags ? '1' : '0');
  } catch {}
}

function creatorShouldPreserveManualTags() {
  const box = document.getElementById('cpiPreserveManualTags');
  return box ? box.checked !== false : creatorPreserveManualTags !== false;
}

function creatorRequestStillValid(tab, revision, epoch) {
  if (creatorGenerationCancel) return false;
  if (creatorFormRevision !== revision) return false;
  if (typeof creatorConversionEpoch === 'number' && typeof epoch === 'number' && epoch !== creatorConversionEpoch) return false;
  if (tab && state.creatorTab !== tab) return false;
  return true;
}

function creatorLedger() {
  if (!creatorRequestLedger && window.PromptContract) creatorRequestLedger = new window.PromptContract.RequestLedger();
  return creatorRequestLedger;
}

function creatorPinPolicyVersion() {
  const box = document.getElementById('creatorFindOtherNamesToggle');
  return box && box.checked === true ? 2 : 1;
}

function queueCreatorSettingsSave(patch = {}, saveOptions = {}) {
  const mySeq = typeof creatorSettingsSeq === 'number' ? ++creatorSettingsSeq : 1;
  state.settings = { ...(state.settings || {}), ...patch };
  if (saveOptions.affectConversion !== false) {
    creatorConversionEpoch += 1;
    if (creatorActiveRequestId && window.gemma && typeof window.gemma.invalidateCreatorRequest === 'function') {
      window.gemma.invalidateCreatorRequest(creatorActiveRequestId);
    }
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  }
  if (!window.gemma || typeof window.gemma.saveSettings !== 'function') return Promise.resolve(state.settings);
  creatorPendingSettingsSave = creatorPendingSettingsSave
    .catch(() => {})
    .then(async () => {
      const payload = { ...state.settings };
      const saved = await window.gemma.saveSettings(payload);
      if (saved && typeof saved === 'object' && (typeof creatorSettingsSeq !== 'number' || mySeq === creatorSettingsSeq)) {
        state.settings = { ...saved, ...state.settings };
        if (typeof creatorSettingsSeq !== 'number' || mySeq === creatorSettingsSeq) {
          state.settings = { ...state.settings, ...saved };
        }
      }
      return state.settings;
    });
  return creatorPendingSettingsSave;
}

async function awaitPendingCreatorSettings() {
  try { await creatorPendingSettingsSave; } catch {}
}

function creatorActiveModeForKind(kind) {
  if (kind === 'anima') return document.getElementById('creatorAnimaMode')?.value || 'text';
  if (kind === 'real') return document.getElementById('creatorRealMode')?.value || 'text';
  if (kind === 'qwen') return document.getElementById('creatorQwenMode')?.value || 'text';
  if (kind === 'moss') return document.getElementById('creatorMossMode')?.value || 'text';
  if (kind === 'ming') return document.getElementById('creatorMingMode')?.value || 'text';
  if (kind === 'video') return document.getElementById('creatorVideoMode')?.value || 'text';
  return 'text';
}

function creatorConversionSlotId(kind, mode = '') {
  const activeMode = String(mode || creatorActiveModeForKind(kind) || 'text');
  if (kind === 'anima') {
    if (activeMode === 'image') return 'creatorAnimaImagePrompt';
    if (activeMode === 'nude') return 'creatorAnimaNudePrompt';
    if (activeMode === 'random') return '';
    return 'creatorAnimaPrompt';
  }
  if (kind === 'real') return activeMode === 'random' ? '' : 'creatorRealPrompt';
  if (kind === 'qwen') return 'creatorQwenPrompt';
  if (kind === 'moss') return 'creatorMossPrompt';
  if (kind === 'ming') {
    if (activeMode === 'image') return 'creatorMingPrompt:image';
    if (activeMode === 'layer') return 'creatorMingPrompt:layer';
    return 'creatorMingPrompt';
  }
  if (kind === 'video') {
    if (activeMode === 'random') return '';
    const base = activeMode.replace(/_booster$/, '');
    if (base === 'image' || base === 'v2v' || base === 'controlnet') return 'creatorImageVideoPrompt';
    return 'creatorTextVideoPrompt';
  }
  return '';
}

const SNAPREF_UPSTREAM_NODE_REVISION = '50403066f6f157a65457a4a9d872d6491cc3d276';
let animaSnapRefMixDraggedIndex = null;

function normalizeAnimaSnapRefMixSlots(slots) {
  const list = Array.isArray(slots) ? slots : [];
  return list
    .map((slot, index) => {
      if (!slot || typeof slot !== 'object') return null;
      const filePath = String(slot.path || '').trim();
      if (!filePath) return null;
      const role = ['cs', 'char', 'style'].includes(slot.role) ? slot.role : (index === 0 ? 'char' : 'style');
      const parsedStrength = Number(slot.strength);
      const strength = Math.max(0, Math.min(2, Number.isFinite(parsedStrength) ? parsedStrength : 1));
      return {
        id: String(slot.id || `snapmix-${Date.now()}-${index}`),
        path: filePath,
        role,
        strength
      };
    })
    .filter(Boolean)
    .slice(0, 8);
}

function computeAnimaSnapRefDigest(kind, options = null, mixSlots = [], activeSnapMode = '') {
  if (kind !== 'anima' || !activeSnapMode) return '';
  const metaMap = state.creatorAnimaSnapRefMixMeta || {};
  const form = !options && typeof creatorAnimaSnapRefV3Form === 'function' ? creatorAnimaSnapRefV3Form() : null;
  const duo = options?.snapRefTwoCharacters === true || form?.twoCharacters === true;
  if (Array.isArray(options?.snapRefReferences)) {
    const parts = options.snapRefReferences.filter(slot => slot.path && slot.strength > 0).map(slot => ({
      p: slot.path,
      h: slot.sha256 || metaMap[slot.path]?.sha256 || '',
      r: slot.role
    }));
    const raw = JSON.stringify({ mode: activeSnapMode, policy: 'v3', twoCharacters: duo, parts });
    return window.PromptContract?.browserHash ? window.PromptContract.browserHash(raw) : raw;
  }
  const v3Mix = activeSnapMode === 'mix' && typeof creatorAnimaSnapRefV3MixSlots === 'function' && (options?.snapRefVersion === 'v3' || form?.mix);
  const mixMetadata = v3Mix ? creatorAnimaSnapRefV3MixSlots(options, form) : mixSlots;
  const parts = activeSnapMode === 'mix'
    ? (Array.isArray(mixMetadata) ? mixMetadata : [])
        .filter(slot => slot && slot.path && Number(slot.strength) > 0)
        .map(slot => {
          const meta = metaMap[slot.path];
          return {
            p: slot.path,
            h: meta?.sha256 || '',
            z: meta?.size || 0,
            r: slot.role,
            active: true
          };
        })
    : [
        { p: options?.snapRefImage ?? (duo ? form?.image1 : state.creatorAnimaSnapRefImage) ?? '', w: duo ? 1 : (options?.snapRefWeight1 ?? Number(creatorInputValue('creatorAnimaSnapRefWeight1') || 1)) },
        { p: options?.snapRefImage2 ?? (duo ? form?.image2 : state.creatorAnimaSnapRefImage2) ?? '', w: duo ? 1 : (options?.snapRefWeight2 ?? Number(creatorInputValue('creatorAnimaSnapRefWeight2') || 1)) },
        { p: duo ? '' : (options?.snapRefImage3 ?? state.creatorAnimaSnapRefImage3 ?? ''), w: options?.snapRefWeight3 ?? Number(creatorInputValue('creatorAnimaSnapRefWeight3') || 1) }
      ]
        .filter(item => item.p && (!Number.isFinite(Number(item.w)) || Number(item.w) > 0))
        .map(item => {
          const meta = metaMap[item.p];
          return {
            p: item.p,
            h: meta?.sha256 || '',
            z: meta?.size || 0,
            r: activeSnapMode,
            active: true
          };
        });
  if (!parts.length) return '';
  const raw = JSON.stringify({ mode: activeSnapMode, ...(v3Mix ? { version: 'v3' } : {}), ...(duo ? { twoCharacters: true } : {}), parts });
  return window.PromptContract?.browserHash ? window.PromptContract.browserHash(raw) : raw;
}

async function refreshAnimaSnapRefMixMeta(paths) {
  const list = Array.isArray(paths) ? paths.filter(Boolean) : [];
  if (!list.length || !window.gemma?.inspectCreatorImage) return;
  let updated = false;
  for (const p of list) {
    try {
      const info = await window.gemma.inspectCreatorImage(p);
      if (info && info.ok) {
        const prev = state.creatorAnimaSnapRefMixMeta?.[p];
        if (!prev || prev.sha256 !== info.sha256 || prev.size !== info.size || prev.width !== info.width || prev.height !== info.height) {
          state.creatorAnimaSnapRefMixMeta = { ...(state.creatorAnimaSnapRefMixMeta || {}), [p]: info };
          updated = true;
        }
      }
    } catch {}
  }
  if (updated) {
    if (typeof renderCreatorAnimaSnapRefMix === 'function' && !document.getElementById('creatorAnimaSnapRefMixPanel')?.hidden) {
      renderCreatorAnimaSnapRefMix();
    }
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  }
}

function moveAnimaSnapRefMixSlot(from, to) {
  const slots = state.creatorAnimaSnapRefReferences;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= slots.length || to >= slots.length || from === to) return;
  const [item] = slots.splice(from, 1);
  slots.splice(to, 0, item);
  creatorConversionEpoch += 1;
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function removeAnimaSnapRefMixSlot(index) {
  const slots = state.creatorAnimaSnapRefReferences;
  if (!Number.isInteger(index) || index < 0 || index >= slots.length) return;
  slots.splice(index, 1);
  creatorConversionEpoch += 1;
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function addAnimaSnapRefMixImages(paths) {
  const incoming = (Array.isArray(paths) ? paths : []).filter(p => typeof p === 'string' && p.trim());
  if (!incoming.length) return 0;
  if (!Array.isArray(state.creatorAnimaSnapRefReferences)) state.creatorAnimaSnapRefReferences = [];
  const slots = state.creatorAnimaSnapRefReferences;
  const remaining = 8 - slots.length;
  if (incoming.length > remaining) {
    showToast('SnapRef 참조는 최대 8장까지 추가할 수 있습니다.');
    return 0;
  }
  const mode = typeof creatorInputValue === 'function' ? (creatorInputValue('creatorAnimaSnapRefMode') || 'cs') : 'cs';
  const duoLimit = creatorChecked('creatorAnimaSnapRefTwoCharacters') ? 2 : 1;
  const charCount = slots.filter(slot => slot.role !== 'style' && slot.strength > 0).length;
  incoming.forEach((filePath, offset) => {
    slots.push({
      id: `snapref-${Date.now()}-${slots.length}-${offset}`,
      path: filePath,
      role: mode === 'mix' ? (charCount + offset < duoLimit ? 'char' : 'style') : mode,
      strength: 1
    });
  });
  creatorConversionEpoch += 1;
  refreshAnimaSnapRefMixMeta(incoming);
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  return incoming.length;
}

function creatorActiveSnapInfo(kind, options = null) {
  const mode = String(options?.mode || creatorActiveModeForKind(kind) || 'text');
  const useSnap = (options && options.useSnapRef !== undefined)
    ? (options.useSnapRef === true)
    : (kind === 'anima'
      ? document.getElementById('creatorAnimaUseSnapRef')?.checked === true
      : (kind === 'moss' ? document.getElementById('creatorMossUseSnapRef')?.checked === true : false));
  const rawSnapMode = options?.snapRefMode ?? (kind === 'anima' ? document.getElementById('creatorAnimaSnapRefMode')?.value : '');
  const activeSnapMode = mode === 'text' && useSnap
    ? (kind === 'moss' ? 'moss' : (['char', 'style', 'mix'].includes(rawSnapMode) ? rawSnapMode : 'cs'))
    : '';
  const simpleRefs = activeSnapMode && kind === 'anima'
    ? (Array.isArray(options?.snapRefReferences)
      ? options.snapRefReferences
      : (options?.useSnapRef === undefined && typeof creatorAnimaSnapRefV3Form === 'function'
        ? creatorAnimaSnapRefV3Form().references : null))
    : null;
  if (Array.isArray(simpleRefs)) {
    const active = simpleRefs.filter(slot => slot.path && slot.strength > 0);
    const characterCount = active.filter(slot => slot.role !== 'style').length;
    const twoCharacters = activeSnapMode !== 'style'
      && (options?.snapRefTwoCharacters ?? (typeof creatorChecked === 'function' ? creatorChecked('creatorAnimaSnapRefTwoCharacters') : false)) === true;
    return {
      activeSnapMode,
      activeSnapAdapter: String(options?.snapRefAdapter || creatorLastFeatureStatus?.snapRefV3Adapter || ''),
      snapRefRoles: active.map(slot => slot.role).join(','),
      snapRefHasChar: characterCount > 0,
      snapRefHasStyle: active.some(slot => slot.role !== 'char'),
      snapRefImageDigest: computeAnimaSnapRefDigest(kind, { snapRefReferences: active, snapRefTwoCharacters: twoCharacters }, [], activeSnapMode),
      snapRefNodeRevision: String(options?.snapRefNodeRevision || creatorLastFeatureStatus?.snapRefNodeRevision || ''),
      snapRefRolePolicy: 'v3',
      snapRefTwoCharacters: twoCharacters,
      snapRefTextCompanion: twoCharacters && characterCount === 1,
      snapRefCount: options?.snapRefCount ?? (typeof creatorInputValue === 'function' ? creatorInputValue('creatorAnimaSnapRefCount') : ''),
      mixSlots: active
    };
  }
  const featureCache = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus : null;
  const v3Selected = kind === 'anima' && (options
    ? options.snapRefVersion === 'v3'
    : typeof creatorAnimaSnapRefV3Form === 'function');
  const activeSnapAdapter = activeSnapMode
    ? String(v3Selected ? (featureCache?.snapRefV3Adapter || options?.snapRefAdapter || '')
      : (options?.snapRefAdapter || (activeSnapMode === 'moss'
        ? featureCache?.snapRefMossAdapter
        : (activeSnapMode === 'style' || activeSnapMode === 'mix')
          ? featureCache?.snapRefStyleAdapter
          : featureCache?.snapRefAdapter) || ''))
    : '';
  const mixRaw = options?.snapRefMixSlots ?? state?.creatorAnimaSnapRefMixSlots;
  const mixSlots = kind === 'anima'
    ? (activeSnapMode === 'mix' && v3Selected && typeof creatorAnimaSnapRefV3MixSlots === 'function'
      ? creatorAnimaSnapRefV3MixSlots(options)
      : (typeof normalizeAnimaSnapRefMixSlots === 'function'
        ? normalizeAnimaSnapRefMixSlots(mixRaw)
        : (Array.isArray(mixRaw) ? mixRaw.filter(s => s && s.path).slice(0, 8) : [])))
    : [];
  const activeMixSlots = activeSnapMode === 'mix'
    ? mixSlots.filter(slot => slot.path && Number(slot.strength) > 0)
    : [];
  const snapRefRoles = activeSnapMode === 'mix'
    ? activeMixSlots.map(slot => slot.role).join(',')
    : '';
  const snapRefHasChar = activeSnapMode === 'mix'
    ? activeMixSlots.some(slot => slot.role === 'char' || slot.role === 'cs')
    : (activeSnapMode === 'cs' || activeSnapMode === 'char');
  const snapRefHasStyle = activeSnapMode === 'mix'
    ? activeMixSlots.some(slot => slot.role === 'style' || slot.role === 'cs')
    : (activeSnapMode === 'cs' || activeSnapMode === 'style');
  const snapRefImageDigest = typeof computeAnimaSnapRefDigest === 'function'
    ? computeAnimaSnapRefDigest(kind, options, mixSlots, activeSnapMode)
    : '';
  const defaultRev = typeof SNAPREF_UPSTREAM_NODE_REVISION === 'string' ? SNAPREF_UPSTREAM_NODE_REVISION : '50403066f6f157a65457a4a9d872d6491cc3d276';
  const snapRefNodeRevision = activeSnapMode && kind === 'anima'
    ? String(options?.snapRefNodeRevision || featureCache?.snapRefNodeRevision || defaultRev)
    : '';
  return {
    activeSnapMode,
    activeSnapAdapter,
    snapRefRoles,
    snapRefHasChar,
    snapRefHasStyle,
    snapRefImageDigest,
    snapRefNodeRevision,
    mixSlots
  };
}

function extractPinsForConfig(sourceText, fallbackRecord = null) {
  const extractor = (typeof window !== 'undefined' && window.PromptExtractor)
    || (typeof PromptExtractor !== 'undefined' ? PromptExtractor : null);
  const raw = String(sourceText || '').trim();
  if (raw && extractor && typeof extractor.pinnedCharacterTags === 'function') {
    return extractor.pinnedCharacterTags(raw).map(item => item.tag);
  }
  return Array.isArray(fallbackRecord?.conversion?.pins) ? fallbackRecord.conversion.pins : [];
}

function buildCreatorConversionConfig(kind, options = null, fallbackRecord = null) {
  const mode = String(options?.mode || creatorActiveModeForKind(kind) || '');
  const {
    activeSnapMode = '',
    activeSnapAdapter = '',
    snapRefRoles = '',
    snapRefHasChar = false,
    snapRefHasStyle = false,
    snapRefImageDigest = '',
    snapRefNodeRevision = '',
    snapRefRolePolicy,
    snapRefTwoCharacters,
    snapRefTextCompanion,
    snapRefCount
  } = creatorActiveSnapInfo(kind, { ...(options || {}), mode });
  const appearanceOption = typeof creatorAppearanceOption === 'function' ? creatorAppearanceOption(kind) : true;
  const appearance = activeSnapMode
    ? ((activeSnapMode === 'style' || (activeSnapMode === 'mix' && !snapRefHasChar) || snapRefTextCompanion) ? appearanceOption : false)
    : appearanceOption;
  const useRsSampler = (kind === 'anima' && activeSnapMode === 'mix')
    ? false
    : ((options && options.useRsSampler !== undefined)
      ? options.useRsSampler === true
      : (kind === 'anima'
        ? document.getElementById('creatorAnimaUseRsSampler')?.checked === true
        : (kind === 'moss' ? document.getElementById('creatorMossUseRsSampler')?.checked === true : false)));
  const rawModelName = String(
    options?.modelName
    ?? (typeof creatorModelSelection !== 'undefined' ? creatorModelSelection?.[kind] : '')
    ?? ''
  );
  const modelName = (kind === 'ming' && mode === 'layer' && !rawModelName)
    ? 'ming_image_0.2_design_layer_int8_convrot.safetensors'
    : rawModelName;
  const animaProfile = kind === 'anima' && typeof creatorAnimaProfileId === 'function'
    ? String(creatorAnimaProfileId() || '')
    : (kind === 'moss' && window.PromptExtractor?.mossProfile
      ? String(window.PromptExtractor.mossProfile(modelName) || 'sft')
      : '');
  const contextText = typeof recentCreatorContext === 'function' && typeof activeConversation === 'function'
    ? String(recentCreatorContext(activeConversation()) || '')
    : '';
  const writerIdentity = String(state.backend?.remoteModel || state.backend?.modelName || fallbackRecord?.conversion?.writerIdentity || '');
  const dataRevision = String(state.creator?.dataRevision || fallbackRecord?.conversion?.dataRevision || '');
  const slotId = typeof creatorConversionSlotId === 'function' ? creatorConversionSlotId(kind, mode) : '';
  const field = slotId ? document.getElementById(String(slotId).split(':')[0]) : null;
  const pinSource = String(
    options?._pinSource
    ?? fallbackRecord?.source
    ?? options?.prompt
    ?? field?.value
    ?? ''
  );
  const pins = extractPinsForConfig(pinSource, fallbackRecord);
  const mingSourceList = kind === 'ming' && mode !== 'text'
    ? (Array.isArray(options?.sourceImages) && options.sourceImages.length
      ? options.sourceImages.filter(Boolean)
      : (mode === 'image' && Array.isArray(state.creatorMingSourceImages) && state.creatorMingSourceImages.length
        ? state.creatorMingSourceImages.filter(Boolean)
        : ((options?.sourceImage || state.creatorMingSourceImage) ? [String(options?.sourceImage || state.creatorMingSourceImage)] : [])))
    : [];
  const mingDigestMaterial = mingSourceList.map(p => {
    const meta = state.creatorMingImageMeta?.[p];
    return meta ? `${p}:${meta.sha256 || ''}:${meta.size || ''}` : p;
  });
  const sourceImageDigest = kind === 'ming' && mingDigestMaterial.length
    ? (window.PromptContract?.browserHash ? window.PromptContract.browserHash(JSON.stringify(mingDigestMaterial)) : JSON.stringify(mingDigestMaterial))
    : '';
  const mingKeepAspect = mode === 'layer' ? (options?.layerKeepAspect != null ? Boolean(options.layerKeepAspect) : creatorChecked('creatorMingKeepAspect')) : false;
  const mingLongEdge = mode === 'layer' ? Number(options?.layerLongEdge ?? (creatorInputValue('creatorMingLayerLongEdge') || 1024)) : 0;
  const primaryMingMeta = mingSourceList[0] ? state.creatorMingImageMeta?.[mingSourceList[0]] : null;
  const effectiveMingSize = kind === 'ming' && mode === 'layer' && mingKeepAspect
    ? `${mingLongEdge}:keep:${primaryMingMeta?.width || 0}x${primaryMingMeta?.height || 0}`
    : String(options?.mingSize ?? options?.size ?? creatorInputValue('creatorMingSize') ?? '1024x1024').trim();
  const raw = {
    kind,
    mode,
    safety: state.settings?.creatorSafetyLevel || 'sfw',
    fidelity: state.settings?.creatorFidelityLevel || 'balanced',
    translateEnabled: state.settings?.creatorPromptTranslate !== false,
    appearance,
    fcdb: state.settings?.creatorFcdbAppearance === true,
    pinPolicyVersion: creatorPinPolicyVersion(),
    pins,
    animaProfile,
    modelName,
    snapRefMode: activeSnapMode,
    snapRefAdapter: activeSnapAdapter,
    ...(activeSnapMode === 'mix' || snapRefRolePolicy ? {
      snapRefRoles,
      snapRefHasChar,
      snapRefHasStyle
    } : {}),
    ...(snapRefRolePolicy ? { snapRefRolePolicy, snapRefTwoCharacters, snapRefTextCompanion, snapRefCount } : {}),
    ...(activeSnapMode && snapRefImageDigest ? { snapRefImageDigest } : {}),
    ...(activeSnapMode && snapRefNodeRevision ? { snapRefNodeRevision } : {}),
    useRsSampler,
    writerIdentity,
    dataRevision,
    contextHash: window.PromptContract?.browserHash ? window.PromptContract.browserHash(contextText) : '',
    ...(kind === 'ming' ? {
      mingFormat: String(options?.mingFormat ?? (creatorInputValue('creatorMingFormat') || 'natural')).toLowerCase() === 'json' ? 'json' : 'natural',
      transparentBg: mode === 'text' && (options?.transparentBg != null ? Boolean(options.transparentBg) : creatorChecked('creatorMingTransparent')),
      sourceImageDigest,
      mingRegions: String(options?.mingRegions ?? creatorInputValue('creatorMingRegions') ?? '').trim(),
      mingSize: effectiveMingSize,
      mingLayers: mode === 'layer' ? Math.max(1, Math.min(12, Math.round(Number(options?.layers ?? creatorInputValue('creatorMingLayers') ?? 5) || 5))) : null
    } : {})
  };
  return window.PromptContract?.normalizeConversionConfig
    ? window.PromptContract.normalizeConversionConfig(raw)
    : raw;
}

function creatorExpandBlocked(expanded) {
  if (!expanded || !expanded.conversion) return '';
  const via = expanded.conversion.via || '';
  if (via === 'llm' && expanded.conversion.contractValidated === true) return '';
  if (via === 'text' || via === 'invalid' || via === 'offline' || via === 'error') return via;
  if (via === 'llm') return 'invalid';
  return '';
}

function creatorConversionBlockMessage(via) {
  if (via === 'text') return 'JSON 파싱에 실패했습니다. 변환되지 않은 문장은 넣지 않았습니다.';
  if (via === 'invalid') return '모델 출력이 계약을 통과하지 않아 생성하지 않았습니다.';
  if (via === 'offline') return '로컬 모델에 연결하지 못해 생성하지 않았습니다.';
  if (via === 'error') return '변환에 실패해 생성하지 않았습니다. 원문은 제출하지 않았습니다.';
  if (via === 'rs-count') return '자연어에서 2~6명으로 나누지 못했습니다. 누가 몇 명인지 분명히 적거나, 인물 사이에 ; 를 넣어 주세요.';
  return '프롬프트 변환에 실패해 생성하지 않았습니다.';
}

function showCreatorConversionRecovery(message) {
  const box = document.getElementById('cpiRecovery');
  const text = document.getElementById('cpiRecoveryText');
  if (text) text.textContent = message;
  if (box) box.hidden = false;
}

function hideCreatorConversionRecovery() {
  const box = document.getElementById('cpiRecovery');
  if (box) box.hidden = true;
}

function loadPromptConversions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROMPT_CONVERSIONS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePromptConversions() {
  try {
    localStorage.setItem(PROMPT_CONVERSIONS_KEY, JSON.stringify(state.promptConversions || {}));
  } catch {}
}

function defaultSlotIdForLegacyKind(kind) {
  if (kind === 'anima') return 'creatorAnimaPrompt';
  if (kind === 'real') return 'creatorRealPrompt';
  if (kind === 'qwen') return 'creatorQwenPrompt';
  if (kind === 'moss') return 'creatorMossPrompt';
  if (kind === 'ming') return 'creatorMingPrompt';
  if (kind === 'video') return 'creatorTextVideoPrompt';
  return '';
}

function loadPromptConversionSlots() {
  try {
    const raw = localStorage.getItem(PROMPT_CONVERSION_SLOTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  const migrated = {};
  const legacy = loadPromptConversions();
  for (const kind of PROMPT_INSPECTOR_KINDS) {
    const rec = legacy[kind];
    if (!rec || typeof rec !== 'object') continue;
    const slotId = String(rec.fieldId || defaultSlotIdForLegacyKind(kind));
    if (slotId) migrated[slotId] = { ...rec, fieldId: slotId };
  }
  return migrated;
}

function savePromptConversionSlots() {
  try {
    localStorage.setItem(PROMPT_CONVERSION_SLOTS_KEY, JSON.stringify(state.promptConversionSlots || {}));
  } catch {}
}

function creatorPromptWords(text) {
  const input = String(text || '');
  let out = '';
  let quote = '';
  let escape = false;
  let i = 0;
  let plain = '';
  const flushPlain = () => {
    if (!plain) return;
    out += plain.replace(/\(([^()\n]+):(-?\d+(?:\.\d+)?)\)/g, '$1');
    plain = '';
  };
  while (i < input.length) {
    const ch = input[i];
    if (quote) {
      out += ch;
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === '“') {
      flushPlain();
      quote = ch === '“' ? '”' : '"';
      out += ch;
      i += 1;
      continue;
    }
    plain += ch;
    i += 1;
  }
  flushPlain();
  return out.replace(/\s+/g, ' ').trim();
}

function creatorConvertedPromptFieldId(kind) {
  if (kind === 'anima') {
    const mode = document.getElementById('creatorAnimaMode')?.value;
    if (mode === 'image') return 'creatorAnimaImagePrompt';
    if (mode === 'nude') return 'creatorAnimaNudePrompt';
    if (mode === 'random') return '';
    return 'creatorAnimaPrompt';
  }
  if (kind === 'real') {
    const mode = document.getElementById('creatorRealMode')?.value;
    if (mode === 'random') return '';
    return 'creatorRealPrompt';
  }
  if (kind === 'qwen') return 'creatorQwenPrompt';
  if (kind === 'moss') return 'creatorMossPrompt';
  if (kind === 'ming') return 'creatorMingPrompt';
  if (kind === 'video') {
    const mode = document.getElementById('creatorVideoMode')?.value || 'text';
    if (mode === 'random') return '';
    const base = mode.replace(/_booster$/, '');
    if (base === 'image' || base === 'v2v' || base === 'controlnet') return 'creatorImageVideoPrompt';
    return 'creatorTextVideoPrompt';
  }
  return '';
}

const creatorMirrorTimers = {};
let creatorWeightField = null;

function creatorPromptTextarea(root) {
  if (!root) return null;
  return [...root.querySelectorAll('textarea')].find(el => !el.classList.contains('creator-source-keep-text')) || null;
}

function creatorPromptFieldKind(id) {
  const domId = String(id || '').split(':')[0];
  if (domId === 'creatorAnimaPrompt' || domId === 'creatorAnimaImagePrompt') return 'anima';
  if (domId === 'creatorRealPrompt') return 'real';
  if (domId === 'creatorQwenPrompt') return 'qwen';
  if (domId === 'creatorMossPrompt') return 'moss';
  if (domId === 'creatorMingPrompt') return 'ming';
  if (domId === 'creatorTextVideoPrompt' || domId === 'creatorImageVideoPrompt') return 'video';
  return '';
}

function saveCreatorSourceKeep(field, value) {
  const rawDomId = field && field.id ? String(field.id) : '';
  const kind = creatorPromptFieldKind(rawDomId);
  const slotId = rawDomId && kind ? (creatorConversionSlotId(kind) || rawDomId) : rawDomId;
  const current = (slotId && state.promptConversionSlots?.[slotId]) || (kind && state.promptConversions?.[kind]);
  if (!current) return;
  const text = String(value || '');
  if (current.source === text) return;
  current.source = text;
  const anchor = field && (field.closest?.('label') || field.parentElement);
  const note = anchor && [...(anchor.children || [])].find(el => el.classList?.contains('creator-source-keep'));
  const box = note && note.querySelector?.('textarea');
  if (box && box.value !== text) box.value = text;
  if (slotId) {
    state.promptConversionSlots = { ...(state.promptConversionSlots || {}), [slotId]: current };
    if (typeof savePromptConversionSlots === 'function') savePromptConversionSlots();
  }
  if (kind && (!current.fieldId || current.fieldId === slotId || creatorConvertedPromptFieldId(kind) === slotId)) {
    state.promptConversions = { ...(state.promptConversions || {}), [kind]: current };
    savePromptConversions();
  }
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  if (state.promptInspectorKind === kind) renderPromptInspector();
}

function creatorSourceKeep(field) {
  const anchor = field.closest('label') || field.parentElement || field;
  let note = [...anchor.children].find(el => el.classList.contains('creator-source-keep'));
  if (!note) {
    note = document.createElement('div');
    note.className = 'creator-source-keep';
    note.hidden = true;
    const label = document.createElement('span');
    label.textContent = '변환 전 원문';
    const body = document.createElement('textarea');
    body.className = 'creator-source-keep-text';
    body.rows = 2;
    body.spellcheck = false;
    body.placeholder = '원문';
    body.title = '고치거나 붙여 넣을 수 있습니다. 프롬프트로 보내기를 누르면 아래 칸에서 다시 변환합니다.';
    body.addEventListener('input', () => saveCreatorSourceKeep(field, body.value));
    const send = document.createElement('button');
    send.type = 'button';
    send.className = 'creator-source-send';
    send.textContent = '프롬프트로 보내기';
    send.title = '이 원문을 아래 프롬프트 칸에 넣습니다. 자연어로 고친 뒤 생성하면 다시 영어로 변환됩니다.';
    send.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      sendCreatorSourceToPrompt(field);
    });
    const tools = document.createElement('div');
    tools.className = 'creator-source-keep-tools';
    const actionBtns = typeof buildPromptActionButtons === 'function' ? buildPromptActionButtons(() => body) : [];
    tools.append(...actionBtns, send);
    const head = document.createElement('div');
    head.className = 'creator-source-keep-head';
    head.append(label, tools);
    note.append(head, body);
    anchor.prepend(note);
  }
  if (anchor.dataset.sourceKeep !== '1') {
    anchor.dataset.sourceKeep = '1';
    anchor.addEventListener('mousedown', event => {
      if (event.target.closest('.creator-source-keep, textarea, button, input, select')) return;
      const prompt = creatorPromptTextarea(anchor);
      if (!prompt) return;
      event.preventDefault();
      prompt.focus();
    });
  }
  return note;
}

function clearMirroredDataset(field) {
  if (!field || !field.dataset) return;
  for (const attr of [
    'mirroredWords', 'mirroredProfile', 'mirroredModelName', 'mirroredSnapMode', 'mirroredSnapAdapter',
    'mirroredSnapRoles', 'mirroredSnapHasChar', 'mirroredSnapHasStyle', 'mirroredSnapDigest', 'mirroredSnapNodeRevision',
    'mirroredSnapRolePolicy', 'mirroredSnapTwoCharacters', 'mirroredSnapTextCompanion', 'mirroredSnapCount',
    'mirroredContext', 'mirroredAutoScores', 'mirroredSafety', 'mirroredFidelity', 'mirroredAppearance',
    'mirroredFcdb', 'mirroredPinPolicy', 'mirroredMode', 'mirroredRs', 'mirroredWriter', 'mirroredDataRevision',
    'mirroredFieldId'
  ]) {
    delete field.dataset[attr];
  }
}

function sendCreatorSourceToPrompt(field) {
  const anchor = field.closest('label') || field.parentElement || field;
  const note = [...anchor.children].find(el => el.classList.contains('creator-source-keep'));
  const box = note && note.querySelector('textarea.creator-source-keep-text');
  const prompt = creatorPromptTextarea(anchor);
  const text = String(box && box.value || '');
  if (!prompt || !text.trim()) {
    showToast('보낼 원문이 없습니다.');
    return;
  }
  clearMirroredDataset(prompt);
  if (creatorWeightField === prompt) closeCreatorWeightPopover();
  if (prompt.value !== text) {
    prompt.value = text;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
  }
  prompt.focus();
  const end = prompt.value.length;
  try { prompt.setSelectionRange(end, end); } catch {}
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  const where = field.id === 'creatorAnimaPrompt' ? '텍스트 → 이미지 프롬프트' : '프롬프트 칸';
  showToast(`원문을 ${where}에 넣었습니다. 자연어로 고친 뒤 생성하면 다시 변환됩니다.`);
}

function insertCreatorSourcePhrase(field, phrase) {
  if (!field || !phrase) return false;
  const pinMatch = /«[^»]+»/.exec(phrase);
  const pin = pinMatch ? pinMatch[0] : '';
  const note = creatorSourceKeep(field);
  note.hidden = false;
  const box = note.querySelector('textarea.creator-source-keep-text');
  if (!box) return false;
  let current = box.value || '';
  if (pin && current.includes(pin)) return 'exists';
  if (!current.trim()) {
    const kind = creatorPromptFieldKind(field.id);
    const saved = kind && state.promptConversions?.[kind];
    const savedSource = String(saved?.source || '');
    if (savedSource.trim()) current = savedSource;
    else if (/[가-힣]/.test(field.value || '')) current = field.value;
  }
  if (pin && current.includes(pin)) {
    if (box.value !== current) box.value = current;
    return 'exists';
  }
  const next = current.trim() ? current.replace(/\s*$/, '') + '\n' + phrase : phrase;
  box.value = next;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  saveCreatorSourceKeep(field, box.value);
  box.focus();
  const end = box.value.length;
  try { box.setSelectionRange(end, end); } catch {}
  if (note.offsetParent) note.scrollIntoView({ block: 'nearest' });
  return true;
}

function showCreatorSourceKeep(field, source, english) {
  if (!field) return;
  const original = String(source || '');
  const trimmed = original.trim();
  const converted = String(english || '').trim();
  const anchor = field.closest('label') || field.parentElement || field;
  if (!trimmed || trimmed === converted) {
    const existingNote = [...(anchor.children || [])].find(el => el.classList?.contains('creator-source-keep'));
    if (existingNote) {
      const box = existingNote.querySelector('textarea');
      if (box && box.value) box.value = '';
      existingNote.hidden = true;
    }
    return;
  }
  const note = creatorSourceKeep(field);
  const box = note.querySelector('textarea');
  if (box.value !== original) box.value = original;
  note.hidden = false;
}

function applyMirroredPromptDatasets(field, meta = {}) {
  if (!field || !field.dataset) return;
  const text = String(meta.text || field.value || '').trim();
  field.dataset.mirroredWords = creatorPromptWords(text);
  field.dataset.mirroredProfile = String(meta.profile || '');
  field.dataset.mirroredModelName = String(meta.modelName || '');
  field.dataset.mirroredSnapMode = String(meta.snapRefMode || '');
  field.dataset.mirroredSnapAdapter = String(meta.snapRefAdapter || '');
  field.dataset.mirroredSnapRoles = String(meta.snapRefRoles || '');
  field.dataset.mirroredSnapHasChar = meta.snapRefHasChar == null ? '' : String(Boolean(meta.snapRefHasChar));
  field.dataset.mirroredSnapHasStyle = meta.snapRefHasStyle == null ? '' : String(Boolean(meta.snapRefHasStyle));
  field.dataset.mirroredSnapDigest = String(meta.snapRefImageDigest || '');
  field.dataset.mirroredSnapNodeRevision = String(meta.snapRefNodeRevision || '');
  field.dataset.mirroredSnapRolePolicy = String(meta.snapRefRolePolicy || '');
  field.dataset.mirroredSnapTwoCharacters = meta.snapRefTwoCharacters == null ? '' : String(Boolean(meta.snapRefTwoCharacters));
  field.dataset.mirroredSnapTextCompanion = meta.snapRefTextCompanion == null ? '' : String(Boolean(meta.snapRefTextCompanion));
  field.dataset.mirroredSnapCount = String(meta.snapRefCount || '');
  field.dataset.mirroredContext = String(meta.context || '');
  field.dataset.mirroredAutoScores = JSON.stringify(Array.isArray(meta.autoScores) ? meta.autoScores : []);
  field.dataset.mirroredSafety = String(meta.safety || '');
  field.dataset.mirroredFidelity = String(meta.fidelity || '');
  field.dataset.mirroredAppearance = meta.appearance == null ? '' : String(Boolean(meta.appearance));
  field.dataset.mirroredFcdb = meta.fcdb == null ? '' : String(Boolean(meta.fcdb));
  field.dataset.mirroredPinPolicy = String(meta.pinPolicyVersion ?? '');
  field.dataset.mirroredMode = String(meta.mode || '');
  field.dataset.mirroredRs = meta.useRsSampler == null ? '' : String(Boolean(meta.useRsSampler));
  field.dataset.mirroredWriter = String(meta.writerIdentity || '');
  field.dataset.mirroredDataRevision = String(meta.dataRevision || '');
  field.dataset.mirroredFieldId = String(meta.fieldId || field.id || '');
}

function mirrorConvertedPrompt(kind, prompt, meta = {}) {
  const text = String(prompt || '').trim();
  const via = String(meta.via || '');
  if (!text || !PROMPT_INSPECTOR_KINDS.includes(kind)) return;
  if (via !== 'llm' && via !== 'offline') return;
  const id = String(meta.fieldId || creatorConversionSlotId(kind, meta.mode) || creatorConvertedPromptFieldId(kind) || '');
  const field = id ? document.getElementById(String(id).split(':')[0]) : null;
  if (!field) return;
  const sameAsSource = text === String(meta.source || '').trim();
  if (via === 'llm' && !sameAsSource) {
    const hashedContext = String(
      meta.contextHash
      || (window.PromptContract?.browserHash ? window.PromptContract.browserHash(String(meta.context || '')) : String(meta.context || ''))
    );
    field.dataset.mirroredWords = creatorPromptWords(text);
    field.dataset.mirroredProfile = String(meta.profile || '');
    field.dataset.mirroredModelName = String(meta.modelName || '');
    field.dataset.mirroredSnapMode = String(meta.snapRefMode || '');
    field.dataset.mirroredSnapAdapter = String(meta.snapRefAdapter || '');
    field.dataset.mirroredSnapRoles = String(meta.snapRefRoles || '');
    field.dataset.mirroredSnapHasChar = meta.snapRefHasChar == null ? '' : String(Boolean(meta.snapRefHasChar));
    field.dataset.mirroredSnapHasStyle = meta.snapRefHasStyle == null ? '' : String(Boolean(meta.snapRefHasStyle));
    field.dataset.mirroredSnapDigest = String(meta.snapRefImageDigest || '');
    field.dataset.mirroredSnapNodeRevision = String(meta.snapRefNodeRevision || '');
    field.dataset.mirroredSnapRolePolicy = String(meta.snapRefRolePolicy || '');
    field.dataset.mirroredSnapTwoCharacters = meta.snapRefTwoCharacters == null ? '' : String(Boolean(meta.snapRefTwoCharacters));
    field.dataset.mirroredSnapTextCompanion = meta.snapRefTextCompanion == null ? '' : String(Boolean(meta.snapRefTextCompanion));
    field.dataset.mirroredSnapCount = String(meta.snapRefCount || '');
    field.dataset.mirroredContext = hashedContext;
    field.dataset.mirroredAutoScores = JSON.stringify(Array.isArray(meta.autoScores) ? meta.autoScores : []);
    field.dataset.mirroredSafety = String(meta.safety || '');
    field.dataset.mirroredFidelity = String(meta.fidelity || '');
    field.dataset.mirroredAppearance = meta.appearance == null ? '' : String(Boolean(meta.appearance));
    field.dataset.mirroredFcdb = meta.fcdb == null ? '' : String(Boolean(meta.fcdb));
    field.dataset.mirroredPinPolicy = String(meta.pinPolicyVersion ?? '');
    field.dataset.mirroredMode = String(meta.mode || '');
    field.dataset.mirroredRs = meta.useRsSampler == null ? '' : String(Boolean(meta.useRsSampler));
    field.dataset.mirroredWriter = String(meta.writerIdentity || '');
    field.dataset.mirroredDataRevision = String(meta.dataRevision || '');
    field.dataset.mirroredFieldId = id;
  }
  const current = (id && state.promptConversionSlots?.[id]) || state.promptConversions?.[kind];
  if (current) {
    const basePrompt = String(meta.basePrompt || '').trim();
    const sameWords = creatorPromptWords(current.prompt) === creatorPromptWords(text);
    let dirty = false;
    if (current.fieldPrompt !== text) {
      current.fieldPrompt = text;
      dirty = true;
    }
    if (basePrompt && current.prompt !== basePrompt) {
      current.prompt = basePrompt;
      dirty = true;
    } else if (!basePrompt && sameWords && current.prompt !== text) {
      current.prompt = text;
      dirty = true;
    }
    if (dirty) {
      if (id && state.promptConversionSlots) {
        state.promptConversionSlots[id] = current;
        if (typeof savePromptConversionSlots === 'function') savePromptConversionSlots();
      }
      savePromptConversions();
      if (sameWords) renderPromptInspector();
    }
  }
  showCreatorSourceKeep(field, meta.source, text);
  if (field.value === text) return;
  const studio = document.getElementById('creatorStudio');
  if (studio && !studio.hidden && state.creatorTab !== kind) setCreatorTab(kind);
  if (creatorWeightField === field) closeCreatorWeightPopover();
  creatorFormSilentDepth += 1;
  try {
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    creatorFormSilentDepth -= 1;
  }
  field.classList.add('creator-prompt-mirrored');
  clearTimeout(creatorMirrorTimers[id]);
  creatorMirrorTimers[id] = setTimeout(() => field.classList.remove('creator-prompt-mirrored'), 1600);
  const sourceAnchor = field.closest('label') || field.parentElement || field;
  const sourceNote = [...sourceAnchor.children].find(el => el.classList.contains('creator-source-keep'));
  const scrollTarget = sourceNote && sourceNote.classList.contains('creator-source-keep') && !sourceNote.hidden ? sourceNote : field;
  if (scrollTarget.offsetParent) scrollTarget.scrollIntoView({ block: 'nearest' });
}

function syncActiveConversionForKind(kind) {
  if (!PROMPT_INSPECTOR_KINDS.includes(kind)) return;
  const activeFieldId = typeof creatorConversionSlotId === 'function'
    ? creatorConversionSlotId(kind)
    : creatorConvertedPromptFieldId(kind);
  const slots = state.promptConversionSlots || {};
  const slotRecord = activeFieldId ? slots[activeFieldId] : null;
  if (slotRecord) {
    state.promptConversions = { ...(state.promptConversions || {}), [kind]: slotRecord };
  } else if (activeFieldId && state.promptConversions?.[kind]?.fieldId && state.promptConversions[kind].fieldId !== activeFieldId) {
    const next = { ...(state.promptConversions || {}) };
    delete next[kind];
    state.promptConversions = next;
  }
  const activeField = activeFieldId ? document.getElementById(String(activeFieldId).split(':')[0]) : null;
  if (activeField) {
    const rec = slotRecord || state.promptConversions?.[kind];
    if (rec && rec.source) showCreatorSourceKeep(activeField, rec.source, activeField.value);
    else showCreatorSourceKeep(activeField, '', '');
  }
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function restoreMirroredPromptMarkers() {
  const slots = state.promptConversionSlots || {};
  const pairs = [];
  for (const [slotId, rec] of Object.entries(slots)) {
    if (rec && typeof rec === 'object') pairs.push([slotId, rec]);
  }
  for (const kind of PROMPT_INSPECTOR_KINDS) {
    const rec = state.promptConversions?.[kind];
    const slotId = String(rec?.fieldId || creatorConversionSlotId(kind, rec?.conversion?.mode) || creatorConvertedPromptFieldId(kind) || '');
    if (rec && slotId && !slots[slotId]) pairs.push([slotId, rec]);
  }
  for (const [id, record] of pairs) {
    const base = String(record?.fieldPrompt || record?.prompt || '').trim();
    if (!base || !id) continue;
    const field = document.getElementById(String(id).split(':')[0]);
    if (!field) continue;
    if (record.kind === 'ming' && id !== creatorConversionSlotId('ming')) continue;
    const words = creatorPromptWords(base);
    if (words && creatorPromptWords(field.value) === words) {
      const conv = record?.conversion || {};
      field.dataset.mirroredWords = words;
      field.dataset.mirroredProfile = String(conv.animaProfile || '');
      field.dataset.mirroredModelName = String(conv.modelName || '');
      field.dataset.mirroredSnapMode = String(conv.snapRefMode || '');
      field.dataset.mirroredSnapAdapter = String(conv.snapRefAdapter || '');
      field.dataset.mirroredSnapRoles = String(conv.snapRefRoles || '');
      field.dataset.mirroredSnapHasChar = conv.snapRefHasChar == null ? '' : String(Boolean(conv.snapRefHasChar));
      field.dataset.mirroredSnapHasStyle = conv.snapRefHasStyle == null ? '' : String(Boolean(conv.snapRefHasStyle));
      field.dataset.mirroredSnapDigest = String(conv.snapRefImageDigest || '');
      field.dataset.mirroredSnapNodeRevision = String(conv.snapRefNodeRevision || '');
      field.dataset.mirroredSnapRolePolicy = String(conv.snapRefRolePolicy || '');
      field.dataset.mirroredSnapTwoCharacters = conv.snapRefTwoCharacters == null ? '' : String(Boolean(conv.snapRefTwoCharacters));
      field.dataset.mirroredSnapTextCompanion = conv.snapRefTextCompanion == null ? '' : String(Boolean(conv.snapRefTextCompanion));
      field.dataset.mirroredSnapCount = String(conv.snapRefCount || '');
      field.dataset.mirroredContext = String(conv.contextHash || (window.PromptContract?.browserHash ? window.PromptContract.browserHash('') : ''));
      field.dataset.mirroredAutoScores = JSON.stringify(Array.isArray(conv.autoScores) ? conv.autoScores : []);
      field.dataset.mirroredSafety = String(conv.safety || '');
      field.dataset.mirroredFidelity = String(conv.fidelity || '');
      field.dataset.mirroredAppearance = conv.appearanceEnabled == null ? '' : String(Boolean(conv.appearanceEnabled));
      field.dataset.mirroredFcdb = conv.fcdb == null ? '' : String(Boolean(conv.fcdb));
      field.dataset.mirroredPinPolicy = String(conv.pinPolicyVersion ?? '');
      field.dataset.mirroredMode = String(conv.mode || '');
      field.dataset.mirroredRs = conv.useRsSampler == null ? '' : String(Boolean(conv.useRsSampler));
      field.dataset.mirroredWriter = String(conv.writerIdentity || '');
      field.dataset.mirroredDataRevision = String(conv.dataRevision || '');
      field.dataset.mirroredFieldId = id;
      showCreatorSourceKeep(field, record.source, field.value);
    }
  }
  for (const kind of PROMPT_INSPECTOR_KINDS) syncActiveConversionForKind(kind);
}

function recordPromptConversion(kind, record) {
  if (!PROMPT_INSPECTOR_KINDS.includes(kind)) return;
  const source = String(record.source || '').trim();
  const prompt = String(record.prompt || '').trim();
  if (!source && !prompt) return;
  const slotId = String(
    record.fieldId
    || (typeof creatorConversionSlotId === 'function' ? creatorConversionSlotId(kind, record.conversion?.mode) : creatorConvertedPromptFieldId(kind))
    || ''
  );
  const existing = (slotId && state.promptConversionSlots?.[slotId]) || state.promptConversions?.[kind] || null;
  const nextVia = record.via || record.conversion?.via || 'fallback';
  const failedVia = ['error', 'offline', 'invalid', 'text', 'rs-count'].includes(nextVia) && !prompt;
  let nextEntry;
  if (failedVia && existing && String(existing.prompt || '').trim()) {
    const failedMessage = creatorConversionBlockMessage(nextVia);
    nextEntry = {
      ...existing,
      kind,
      fieldId: slotId || existing.fieldId || '',
      source: source || existing.source,
      lastError: {
        via: nextVia,
        code: record.conversion?.contractCode || '',
        message: failedMessage,
        attemptedSource: source,
        config: record.conversion || null,
        at: Date.now()
      }
    };
  } else {
    nextEntry = {
      kind,
      fieldId: slotId,
      source,
      convertedSource: record.convertedSource != null
        ? String(record.convertedSource).trim()
        : (nextVia === 'llm' ? source : (existing?.convertedSource || '')),
      prompt,
      fieldPrompt: String(record.fieldPrompt || prompt).trim(),
      negativePrompt: String(record.negativePrompt || '').trim(),
      audioPrompt: String(record.audioPrompt || '').trim(),
      via: nextVia,
      conversion: record.conversion || null,
      checkpoint: String(record.checkpoint || record.conversion?.modelName || ''),
      snapRef: record.snapRef || null,
      recommendation: record.recommendation || null,
      manualEdits: record.manualEdits || null,
      mergedPrompt: String(record.mergedPrompt || record.fieldPrompt || '').trim(),
      reconvertReasons: Array.isArray(record.reconvertReasons) ? record.reconvertReasons : [],
      lastError: failedVia
        ? {
            via: nextVia,
            code: record.conversion?.contractCode || '',
            message: creatorConversionBlockMessage(nextVia),
            attemptedSource: source,
            config: record.conversion || null,
            at: Date.now()
          }
        : null,
      at: Date.now()
    };
  }
  if (slotId) {
    state.promptConversionSlots = { ...(state.promptConversionSlots || {}), [slotId]: nextEntry };
    if (typeof savePromptConversionSlots === 'function') savePromptConversionSlots();
  }
  state.promptConversions = {
    ...state.promptConversions,
    [kind]: nextEntry
  };
  // 방금 변환한 모델 탭을 바로 보여 줍니다.
  state.promptInspectorKind = kind;
  savePromptConversions();
  renderPromptInspector();
}

function setPromptInspectorKind(kind) {
  if (!PROMPT_INSPECTOR_KINDS.includes(kind)) return;
  state.promptInspectorKind = kind;
  // 사용자가 직접 고른 탭은 비어 있어도 그대로 유지합니다.
  state.promptInspectorPinned = true;
  renderPromptInspector();
}

function buildMossInspectorRows(record, mossCompat, activeWeights, snapWeights) {
  const rt = record?.submission?.snapRefRuntime;
  if (!rt || (record?.conversion?.kind && record.conversion.kind !== 'moss') || rt.registeredCount == null) return [];
  const perRefText = Array.isArray(rt.perRefKeys) && rt.perRefKeys.length
    ? rt.perRefKeys.map(r => `${r.label}: ${r.validKeys}/${r.totalKeys} (${r.maskSource})`).join(' · ')
    : (rt.runtimeStatus === 'passthrough-unchanged' ? '0 (모델 미변경 통과)' : '미측정 (캐시 재사용)');
  const ensuredText = rt.keyEnsuredMeasured ? `${rt.keyEnsuredRefCount}장` : '미측정 (캐시 재사용)';
  const kvText = rt.kvMbMeasured
    ? `${rt.kvMb} MB${rt.encodeSeconds != null ? ` (${rt.encodeSeconds}s)` : ''}`
    : (rt.runtimeStatus === 'passthrough-unchanged' ? '0 MB (미적용)' : '미측정 (캐시 재사용 · 재인코딩 생략)');
  const bgActualText = rt.backgroundActual
    || (rt.runtimeStatus === 'passthrough-unchanged' ? '미적용' : '미측정 (캐시 재사용)');
  const appliedParam = rt.strength != null || rt.fidelity != null
    ? `${rt.adapter || '—'} · 강도 ${rt.strength ?? '—'} · Fidelity ${rt.fidelity ?? '—'}`
    : '';
  return [
    ['실제 적용 체크포인트', rt.checkpoint || ''],
    ['실제 적용 설정', appliedParam],
    ['등록 참조 수', `${rt.registeredCount}장`],
    ['활성 참조 (Weight>0)', `${rt.activeSlotCount}장`],
    ['유효 Key 확보 참조', ensuredText],
    ['참조별 Key (유효/전체)', perRefText],
    ['Reference K/V 메모리', kvText],
    ['실제 배경 처리', bgActualText],
    ['SnapRef 경고', rt.emptyRefTokenWarning || '']
  ].filter(([, value]) => Boolean(value));
}

const SAFETY_LABELS_KO = { sfw: '전체이용가', mild: '약한 노출', nsfw: '성인', explicit: '노골적' };
const FIDELITY_LABELS_KO = { strict: '설명에 충실', balanced: '균형', creative: '창작 확장' };

function creatorConversionDiffForKind(kind, options = null) {
  const slotId = typeof creatorConversionSlotId === 'function' ? creatorConversionSlotId(kind, options?.mode) : creatorConvertedPromptFieldId(kind);
  const record = (slotId && state.promptConversionSlots?.[slotId]) || state.promptConversions?.[kind] || null;
  const field = slotId ? document.getElementById(String(slotId).split(':')[0]) : null;
  const currentConfig = typeof buildCreatorConversionConfig === 'function'
    ? buildCreatorConversionConfig(kind, options, record)
    : {};
  const recordConfig = record?.conversion
    ? (window.PromptContract?.normalizeConversionConfig
        ? window.PromptContract.normalizeConversionConfig(record.conversion)
        : record.conversion)
    : null;
  const diff = recordConfig && window.PromptContract?.diffConversionConfigs
    ? window.PromptContract.diffConversionConfigs(recordConfig, currentConfig)
    : { stale: false, reasons: [], labels: [] };
  const reasons = Array.isArray(diff.labels) && diff.labels.length
    ? [...diff.labels]
    : (Array.isArray(diff.reasons) ? [...diff.reasons] : []);
  const changed = Array.isArray(diff.reasons) ? [...diff.reasons] : [];
  const keptSource = String(record?.source || '').trim();
  const convertedSource = String(record?.convertedSource || (record?.via === 'llm' ? record?.source : '') || '').trim();
  const sourceChanged = Boolean(record && convertedSource && keptSource && keptSource !== convertedSource);
  if (sourceChanged && !reasons.includes('원문 수정')) {
    reasons.unshift('원문 수정');
    changed.unshift('source');
  }
  const basePrompt = String(record?.prompt || '').trim();
  const fieldPrompt = String(field?.value ?? record?.fieldPrompt ?? '').trim();
  const manualEdits = basePrompt && window.PromptContract?.analyzeManualEdits
    ? window.PromptContract.analyzeManualEdits(basePrompt, fieldPrompt)
    : { replacedAll: false, weightOnly: true, addedTags: [], removedTags: [], weightOverrides: {} };
  const failedState = Boolean(record?.lastError) || (['error', 'offline', 'invalid', 'text', 'rs-count'].includes(record?.via) && !basePrompt);
  let status = 'empty';
  if (state.creatorConverting) status = 'converting';
  else if (failedState && !basePrompt) status = 'error';
  else if (currentConfig.translateEnabled === false) status = 'manual';
  else if (record) status = (diff.stale || sourceChanged) ? 'stale' : (failedState ? 'error' : 'fresh');
  return {
    kind,
    slotId,
    record,
    currentConfig,
    recordConfig,
    stale: Boolean(diff.stale || sourceChanged),
    sourceChanged,
    changed,
    reasons,
    manualEdits,
    status
  };
}

function syncPromptConversionStatus() {
  const activeKind = PROMPT_INSPECTOR_KINDS.includes(state.creatorTab)
    ? state.creatorTab
    : state.promptInspectorKind;
  const targetKind = PROMPT_INSPECTOR_KINDS.includes(state.promptInspectorKind)
    ? state.promptInspectorKind
    : activeKind;
  const diff = creatorConversionDiffForKind(targetKind || 'real');
  const badge = document.getElementById('cpiSyncBadge');
  const reconvBtn = document.getElementById('cpiReconvertButton');
  const compare = document.getElementById('cpiConfigCompare');
  const preserveBox = document.getElementById('cpiPreserveManualTags');
  if (preserveBox) preserveBox.checked = creatorPreserveManualTags !== false;
  if (badge) {
    badge.className = 'cpi-sync-badge';
    if (diff.status === 'empty') {
      badge.hidden = true;
      badge.textContent = '';
      badge.title = '';
    } else {
      badge.hidden = false;
      badge.classList.add(diff.status);
      if (diff.status === 'converting') badge.textContent = '변환 중';
      else if (diff.status === 'error') badge.textContent = '변환 실패';
      else if (diff.status === 'manual') badge.textContent = '수동 입력';
      else if (diff.status === 'stale') badge.textContent = `재변환 필요${diff.reasons.length ? ` · ${diff.reasons.join(', ')}` : ''}`;
      else badge.textContent = '최신 상태';
      badge.title = badge.textContent;
    }
  }
  if (reconvBtn) {
    const slotField = diff.slotId ? document.getElementById(String(diff.slotId).split(':')[0]) : null;
    const hasInput = Boolean(diff.record?.source || slotField?.value?.trim());
    reconvBtn.disabled = state.creatorConverting || state.creatorGenerating || !hasInput;
    reconvBtn.classList.toggle('needs-reconvert', diff.status === 'stale');
  }
  if (compare) {
    if (!diff.record || diff.status === 'empty') {
      compare.hidden = true;
      if (compare.dataset) delete compare.dataset.gs94Signature;
      compare.textContent = '';
    } else {
      const cur = diff.currentConfig || {};
      const prev = diff.recordConfig || {};
      const curSafety = SAFETY_LABELS_KO[cur.safety] || cur.safety || '-';
      const prevSafety = SAFETY_LABELS_KO[prev.safety] || prev.safety || '-';
      const curFid = ((cur.target || cur.kind) === 'moss' && cur.snapRefMode === 'moss')
        ? 'SNAPREF_CONCISE'
        : (FIDELITY_LABELS_KO[cur.fidelity] || cur.fidelity || '-');
      const prevFid = ((prev.target || prev.kind) === 'moss' && prev.snapRefMode === 'moss')
        ? 'SNAPREF_CONCISE'
        : (FIDELITY_LABELS_KO[prev.fidelity] || prev.fidelity || '-');
      const curAppear = cur.appearance ? '외형 ON' : '외형 OFF';
      const prevAppear = prev.appearance ? '외형 ON' : '외형 OFF';
      const curProfile = cur.modelProfile || cur.animaProfile || '';
      const prevProfile = prev.modelProfile || prev.animaProfile || '';
      const parts = [
        `현재: ${curSafety} · ${curFid} · ${curAppear}${curProfile ? ` · ${curProfile}` : ''}`,
        `마지막 변환: ${prevSafety} · ${prevFid} · ${prevAppear}${prevProfile ? ` · ${prevProfile}` : ''}`
      ];
      if (diff.reasons.length) parts.push(`사유: ${diff.reasons.join(', ')}`);
      if (diff.record?.lastError?.message) parts.push(`최근 오류: ${diff.record.lastError.message}`);
      const checkpointName = cur.checkpoint || cur.modelName || prev.checkpoint || prev.modelName || diff.record?.modelName || '';
      if (checkpointName) parts.push(`체크포인트: ${checkpointName}`);
      const recSummary = diff.record?.recommendedMeta?.appliedText || (diff.record?.recommendedApplied ? '권장값 적용' : '');
      if (recSummary) parts.push(`권장 수치: ${recSummary}`);
      if (diff.record?.writerIdentity) parts.push(`변환 LLM: ${diff.record.writerIdentity}`);
      if (diff.record?.via) parts.push(`방식: ${PROMPT_VIA_TEXT[diff.record.via] || diff.record.via}`);
      if (cur.snapRefMode && cur.snapRefMode !== 'none') parts.push(`SnapRef: ${cur.snapRefMode}`);
      if (typeof cur.useRsSampler === 'boolean') parts.push(`RS 샘플러: ${cur.useRsSampler ? 'ON' : 'OFF'}`);
      if (diff.record?.pinPolicyVersion) parts.push(`고정 정책: v${diff.record.pinPolicyVersion}`);
      if (diff.record?.submission?.stage) parts.push(`제출 단계: ${diff.record.submission.stage}`);
      if (diff.record?.at) parts.push(`변환 시각: ${new Date(diff.record.at).toLocaleTimeString('ko-KR')}`);

      compare.hidden = false;
      compare.classList.toggle('stale', diff.stale || diff.status === 'error');

      if (typeof compare.replaceChildren === 'function' && typeof document?.createElement === 'function') {
        // Motion Prompt #094 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#094
        compare.classList.add('gs94-marquee');
        compare.title = parts.join(' | ');
        const sig = `${diff.stale ? '1' : '0'}::${parts.join('||')}`;
        if (compare.dataset?.gs94Signature !== sig) {
          compare.dataset.gs94Signature = sig;
          const makeGroup = cloned => {
            const grp = document.createElement('div');
            grp.className = 'gs94-group';
            if (cloned) grp.setAttribute('aria-hidden', 'true');
            parts.forEach(entry => {
              const colonIdx = entry.indexOf(':');
              const span = document.createElement('span');
              span.className = 'gs94-item';
              if (colonIdx > 0 && colonIdx < 16) {
                const k = document.createElement('strong');
                k.textContent = entry.slice(0, colonIdx + 1);
                span.append(k, document.createTextNode(' ' + entry.slice(colonIdx + 1).trim()));
              } else {
                span.textContent = entry;
              }
              const dot = document.createElement('i');
              dot.className = 'gs94-dot';
              dot.setAttribute('aria-hidden', 'true');
              grp.append(span, dot);
            });
            return grp;
          };
          const viewport = document.createElement('div');
          viewport.className = 'gs94-viewport';
          const track = document.createElement('div');
          track.className = 'gs94-track';
          const firstGroup = makeGroup(false);
          track.append(firstGroup, makeGroup(true));
          viewport.append(track);
          compare.replaceChildren(viewport);
          requestAnimationFrame(() => {
            const unitWidth = firstGroup.getBoundingClientRect().width;
            if (unitWidth > 0) {
              const dur = Math.max(12, Math.min(48, Math.round((unitWidth / 64) * 10) / 10));
              compare.style.setProperty('--gs94-dur', `${dur}s`);
            }
          });
        }
      } else {
        compare.textContent = parts.join('  |  ');
      }
    }
  }
}

async function reconvertCreatorPrompt({ bypassCache = true } = {}) {
  const kind = PROMPT_INSPECTOR_KINDS.includes(state.creatorTab)
    ? state.creatorTab
    : state.promptInspectorKind;
  if (!PROMPT_INSPECTOR_KINDS.includes(kind)) return showToast('현재 탭에서는 프롬프트 변환을 지원하지 않습니다.');
  if (state.creatorTab !== kind) setCreatorTab(kind);
  return startCreatorGeneration({ convertOnly: true, forceReconvert: true, bypassCache: bypassCache !== false });
}

// C7: colour each part of the converted prompt by where it came from. Falls back to plain text when the
// recorded prompt is not the text the ranges were computed on (edited, merged or another model).
const CPI_ORIGIN_LABELS = { user: '직접 입력', 'user-chip': '직접 입력 (칩)', llm: 'LLM 변환', profile: '프로필 (품질 · 수위)', appearance: '단부루 외형', snapref: 'SnapRef' };
const CPI_LINT_LABELS = { unknown: 'DB에 없는 표현', weak: '게시물이 적은 약한 태그' };
function renderCpiPromptText(el, record, conversion) {
  const text = String(record.prompt || '');
  const legend = $('#cpiOriginLegend');
  const data = conversion && conversion.promptSegments;
  const items = data && data.text === text && Array.isArray(data.items) ? data.items : null;
  const valid = Boolean(text && items && items.length) && items.every((seg, i) => Number.isInteger(seg.s) && Number.isInteger(seg.e)
    && seg.s >= 0 && seg.s < seg.e && seg.e <= text.length && (i === 0 || seg.s >= items[i - 1].e));
  if (legend) legend.hidden = !valid;
  if (!valid) {
    el.textContent = text || '(변환 결과 없음)';
    return;
  }
  const frag = document.createDocumentFragment();
  let at = 0;
  for (const seg of items) {
    if (seg.s > at) frag.append(text.slice(at, seg.s));
    const span = document.createElement('span');
    const origin = seg.o === 'user-chip' ? 'user' : (CPI_ORIGIN_LABELS[seg.o] ? seg.o : 'llm');
    span.className = `cpi-o-${origin}${seg.l && CPI_LINT_LABELS[seg.l] ? ` cpi-lint-${seg.l}` : ''}`;
    span.title = `출처: ${CPI_ORIGIN_LABELS[seg.o] || CPI_ORIGIN_LABELS.llm}${seg.l && CPI_LINT_LABELS[seg.l] ? ` · ${CPI_LINT_LABELS[seg.l]}` : ''}`;
    span.textContent = text.slice(seg.s, seg.e);
    frag.append(span);
    at = seg.e;
  }
  if (at < text.length) frag.append(text.slice(at));
  el.replaceChildren(frag);
}

// B4: plain-language summary of the Anima tag linter result kept with the conversion.
function creatorTagLintLines(lint) {
  if (!lint || !Number(lint.checked)) return [];
  const lines = [`LLM이 쓴 태그 ${lint.checked}개를 확인했습니다.`];
  if (lint.aliases?.length) lines.push(`별칭을 정식 태그로 바꿈: ${lint.aliases.map(item => `${item.from} → ${item.to}`).join(', ')}`);
  if (lint.artists?.length) lines.push(`작가 태그에 @를 붙임: ${lint.artists.join(', ')}`);
  if (lint.escaped?.length) lines.push(`괄호를 가중치로 읽지 않게 처리: ${lint.escaped.join(', ')}`);
  if (lint.reordered) lines.push('캐릭터 · 작품 · 작가 태그를 일반 태그 앞으로 옮김');
  if (lint.weak?.length) lines.push(`게시물이 ${lint.weakBelow || 50}개 미만이라 효과가 약할 수 있는 태그: ${lint.weak.map(item => `${item.tag} (${item.count})`).join(', ')}`);
  if (lint.unknown?.length) lines.push(`DB에 없는 표현 (그대로 둠, 자연어 구절이거나 LLM이 지어낸 태그일 수 있음): ${lint.unknown.join(', ')}`);
  if (lines.length === 1) lines.push('모두 DB에 있는 정식 태그입니다.');
  return lines;
}

function renderPromptInspector() {
  const root = $('#creatorPromptInspector');
  if (!root) return;
  root.classList.toggle('collapsed', !state.promptInspectorOpen);
  $('#cpiToggle')?.setAttribute('aria-expanded', String(state.promptInspectorOpen));

  // 첫 렌더에서만 데이터가 있는 모델로 이동합니다. 사용자가 고른 탭은 존중합니다.
  if (!state.promptInspectorPinned && !state.promptConversions[state.promptInspectorKind] && state.promptInspectorKind !== state.creatorTab) {
    const withData = PROMPT_INSPECTOR_KINDS.find(item => state.promptConversions[item]);
    if (withData) state.promptInspectorKind = withData;
  }

  $$('#cpiTabs [data-cpi-kind]').forEach(button => {
    const kind = button.dataset.cpiKind;
    const active = kind === state.promptInspectorKind;
    button.classList.toggle('active', active);
    button.classList.toggle('has-result', Boolean(state.promptConversions[kind]));
    button.setAttribute('aria-selected', String(active));
    button.title = state.promptConversions[kind]
      ? `${PROMPT_INSPECTOR_LABELS[kind]} · 마지막 변환 ${new Date(state.promptConversions[kind].at).toLocaleTimeString('ko-KR')}`
      : `${PROMPT_INSPECTOR_LABELS[kind]} · 아직 변환 기록이 없습니다`;
  });

  const record = state.promptConversions[state.promptInspectorKind] || null;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  if ($('#cpiEmpty')) {
    $('#cpiEmpty').hidden = Boolean(record);
    if (!record) {
      $('#cpiEmpty').textContent = `${PROMPT_INSPECTOR_LABELS[state.promptInspectorKind]} 변환 기록이 없습니다. 이 모델로 프롬프트를 변환하면 여기에 표시됩니다.`;
    }
  }
  if ($('#cpiGrid')) $('#cpiGrid').hidden = !record;
  if ($('#cpiMetaBlock')) $('#cpiMetaBlock').hidden = !record;
  if ($('#cpiMeta')) $('#cpiMeta').hidden = !record;
  if (!record) {
    if ($('#cpiStamp')) $('#cpiStamp').textContent = '';
    if ($('#cpiVia')) $('#cpiVia').textContent = '';
    return;
  }

  const via = record.via || 'fallback';
  const conversion = record.conversion || {};
  if ($('#cpiStamp')) $('#cpiStamp').textContent = new Date(record.at).toLocaleTimeString('ko-KR');
  if ($('#cpiSourceText')) $('#cpiSourceText').textContent = record.source || '(입력 없음)';
  if ($('#cpiPromptText')) renderCpiPromptText($('#cpiPromptText'), record, conversion);
  const submitBlock = $('#cpiSubmitBlock');
  if (submitBlock) {
    const submitted = record.submission && record.submission.positive != null ? String(record.submission.positive) : '';
    submitBlock.hidden = !record.submission;
    if ($('#cpiSubmitText')) $('#cpiSubmitText').textContent = submitted || '(전송 그래프에서 문장을 읽지 못했습니다)';
  }
  const viaBadge = $('#cpiVia');
  if (viaBadge) {
    viaBadge.textContent = PROMPT_VIA_TEXT[via] || via;
    viaBadge.classList.toggle('warn', via !== 'llm');
  }
  const negativeBlock = $('#cpiNegativeBlock');
  if (negativeBlock) {
    negativeBlock.hidden = !record.negativePrompt;
    if ($('#cpiNegativeText')) $('#cpiNegativeText').textContent = record.negativePrompt || '';
  }
  const lintBlock = $('#cpiLintBlock');
  if (lintBlock) {
    const lintLines = creatorTagLintLines(conversion.tagLint);
    lintBlock.hidden = lintLines.length === 0;
    if ($('#cpiLintText')) $('#cpiLintText').textContent = lintLines.join('\n');
  }
  const audioBlock = $('#cpiAudioBlock');
  if (audioBlock) {
    audioBlock.hidden = !record.audioPrompt;
    if ($('#cpiAudioText')) $('#cpiAudioText').textContent = record.audioPrompt || '';
  }
  const looks = Array.isArray(conversion.looks) ? conversion.looks : [];
  const looksBlock = $('#cpiLooksBlock');
  if (looksBlock) {
    const lines = looks.map(hit => {
      const series = hit.copyright ? ' · ' + hit.copyright : '';
      return (hit.name || hit.tag) + series + '\n' + (Array.isArray(hit.traits) ? hit.traits.join(', ') : '');
    });
    // B5: say when the online appearance lookup failed instead of silently dropping the character.
    const issueReason = { 'rate-limited': '요청 제한 (429)', timeout: '응답 시간 초과', network: '연결 실패' };
    const issueFallback = { saved: '저장된 외형으로 대체', fcdb: '로컬 FCDB 외형으로 대체 시도', none: '외형 생략됨' };
    const issues = Array.isArray(conversion.appearanceIssues) ? conversion.appearanceIssues : [];
    if (issues.length) {
      lines.push(issues.map(item => `⚠ 단부루 외형 조회 실패 · ${item.name || item.tag}: ${issueReason[item.reason] || (/^http-/.test(item.reason) ? `서버 응답 ${item.reason.slice(5)}` : item.reason)} → ${issueFallback[item.fallback] || item.fallback}`).join('\n'));
    }
    looksBlock.hidden = lines.length === 0;
    if ($('#cpiLooksText')) $('#cpiLooksText').textContent = lines.join('\n\n');
  }
  const meta = $('#cpiMeta');
  if (meta) {
    const snapModeLabels = {
      cs: '캐릭터와 화풍 (cs)',
      char: '캐릭터만 (char)',
      style: '화풍만 (style)',
      mix: '캐릭터·화풍 혼합 (Mix · 실험)',
      moss: 'MOSS SnapRef 참조'
    };
    const snapInfo = record.submission?.snapRef || record.snapRef || (conversion.snapRefMode ? { mode: conversion.snapRefMode, adapter: conversion.snapRefAdapter } : null);
    const snapRuntime = record.submission?.snapRefRuntime || null;
    const checkpointName = record.submission?.unet || record.checkpoint || conversion.modelName || '';
    const mossCompat = state.promptInspectorKind === 'moss' && typeof mossCheckpointCompatInfo === 'function' ? mossCheckpointCompatInfo(checkpointName) : null;
    const snapWeights = Array.isArray(snapInfo?.weights) ? snapInfo.weights : [];
    const activeWeights = snapWeights.filter(item => Number(item.weight) > 0);
    const snapRefCountText = (() => {
      if (!snapInfo || !Number.isFinite(snapInfo.refCount) || snapInfo.refCount <= 0) return '';
      if (snapWeights.length && activeWeights.length !== snapInfo.refCount) {
        return `유효 ${activeWeights.length}/${snapInfo.refCount}장 (${snapInfo.mode === 'mix' ? '강도' : '비중'} 0 제외)`;
      }
      return `${snapInfo.refCount}장`;
    })();
    const snapWeightsText = snapWeights.length && snapInfo?.mode !== 'mix'
      ? snapWeights.map(item => `${item.slot}번:${item.weight}${Number(item.weight) <= 0 ? '(제외)' : ''}`).join(', ')
        + (activeWeights.length === 1 && snapInfo?.strengthScale !== 'linear' ? ' (단일 참조 · 총 강도 무관)' : '')
      : '';
    const snapMixSlotsText = snapInfo?.mode === 'mix' && snapWeights.length
      ? snapWeights.map(item => {
        const role = item.role || (Array.isArray(snapInfo.mixRoles) ? snapInfo.mixRoles[Number(item.slot) - 1] : '') || 'cs';
        return `${item.slot}번[${role}]:${item.weight}${Number(item.weight) <= 0 ? '(제외)' : ''}`;
      }).join(', ')
      : '';
    const snapNodeText = snapRuntime?.engine
      ? `${snapRuntime.engine}${snapRuntime.revision ? ` (${String(snapRuntime.revision).slice(0, 8)})` : ''}`
      : (snapInfo?.nodeClass || snapInfo?.nodeType || '');
    const snapAdapterName = snapInfo?.adapter || conversion.snapRefAdapter || snapRuntime?.adapterName || '';
    const snapAdapterShaShort = snapRuntime?.adapterSha256 ? String(snapRuntime.adapterSha256).slice(0, 8) : '';
    const snapAdapterText = snapAdapterName
      ? `${snapAdapterName}${snapAdapterShaShort ? ` (SHA256:${snapAdapterShaShort})` : ''}`
      : '';
    const snapModeText = snapInfo?.mode
      ? (snapModeLabels[snapInfo.mode] || snapInfo.mode)
      : '';
    const snapMixStyleBlockText = snapInfo?.mode === 'mix'
      ? (snapRuntime?.styleAppliedFromBlock
        ? `block ${String(snapRuntime.styleAppliedFromBlock).includes('/') ? snapRuntime.styleAppliedFromBlock : `${snapRuntime.styleAppliedFromBlock}/28`}`
        : (snapRuntime?.engine !== 'SnapRefSimple' && activeWeights.some(item => ['style', 'cs'].includes(item.role || snapInfo.mixRoles?.[Number(item.slot) - 1])) ? 'block 10/28' : ''))
      : '';
    const snapKvStatusText = snapRuntime?.kvCacheStatus || '';
    const recInfo = record.submission?.recommendation || record.recommendation || null;
    const recAppliedText = recInfo
      ? (recInfo.enabled
        ? `켜짐 · ${recInfo.applyMode === 'full' ? '전체 파라미터' : '스텝·CFG만'}${recInfo.appliedFields?.length ? ` (${recInfo.appliedFields.join(', ')})` : ''}`
        : '꺼짐 · 수동 입력 사용')
      : '';
    const recSourceText = recInfo
      ? `${recInfo.source === 'user' ? '사용자 수정' : recInfo.source === 'manual' ? '수동 입력' : (recInfo.provenanceTierLabel || recInfo.provenanceLabel || '기본')}${recInfo.modelLabel ? ` · ${recInfo.modelLabel}` : ''}${recInfo.modeLabel ? ` · ${recInfo.modeLabel}` : ''}${recInfo.checkedDate ? ` (${recInfo.checkedDate})` : ''}`
      : '';
    const negSupportText = recInfo?.negativeSupport?.summary
      || (typeof PromptExtractor !== 'undefined' ? PromptExtractor : globalThis?.PromptExtractor)?.profiles?.[state.promptInspectorKind]?.negativeSupport
      || '';
    const sentParamParts = [];
    if (record.submission?.steps != null) sentParamParts.push(`${record.submission.steps}스텝`);
    else if (recInfo?.appliedValues?.steps != null) sentParamParts.push(`${recInfo.appliedValues.steps}스텝`);
    if (record.submission?.cfg != null) sentParamParts.push(`CFG ${record.submission.cfg}`);
    else if (recInfo?.appliedValues?.cfg != null) sentParamParts.push(`CFG ${recInfo.appliedValues.cfg}`);
    if (record.submission?.sampler) sentParamParts.push(record.submission.sampler);
    else if (recInfo?.appliedValues?.sampler) sentParamParts.push(recInfo.appliedValues.sampler);
    if (record.submission?.scheduler) sentParamParts.push(record.submission.scheduler);
    else if (recInfo?.appliedValues?.scheduler) sentParamParts.push(recInfo.appliedValues.scheduler);
    if (recInfo?.appliedValues?.shift != null) sentParamParts.push(`Shift ${recInfo.appliedValues.shift}`);
    const diffInfo = typeof creatorConversionDiffForKind === 'function'
      ? creatorConversionDiffForKind(state.promptInspectorKind)
      : { currentConfig: {}, reasons: [], manualEdits: null };
    const curCfg = diffInfo.currentConfig || {};
    const safetyNames = typeof SAFETY_LABELS_KO !== 'undefined' ? SAFETY_LABELS_KO : { sfw: '전체이용가', mild: '약한 노출', nsfw: '성인', explicit: '노골적' };
    const fidNames = typeof FIDELITY_LABELS_KO !== 'undefined' ? FIDELITY_LABELS_KO : { strict: '설명에 충실', balanced: '균형', creative: '창작 확장' };
    const curSafetyText = safetyNames[curCfg.safety] || curCfg.safety || '';
    const lastSafetyText = conversion.safetyLabel || safetyNames[conversion.safety] || conversion.safety || '';
    const curFidText = fidNames[curCfg.fidelity] || curCfg.fidelity || '';
    const lastFidText = conversion.fidelityLabel || fidNames[conversion.fidelity] || conversion.fidelity || '';
    const policyText = (conversion.kind === 'moss' && conversion.snapRefMode === 'moss')
      ? 'MOSS SNAPREF_CONCISE 고정'
      : `${lastFidText || '기본'}${curCfg.translateEnabled === false ? ' · 자동 변환 꺼짐' : ''}`;
    const cacheStatusText = via === 'llm'
      ? (conversion.bypassCache ? '캐시 우회 재변환' : (conversion.cacheHit ? '캐시 적중' : '신규 LLM 호출'))
      : '';
    const reconvertReasonText = (Array.isArray(record.reconvertReasons) && record.reconvertReasons.length)
      ? record.reconvertReasons.join(', ')
      : (diffInfo.reasons.length ? `대기 중 (${diffInfo.reasons.join(', ')})` : '');
    const manualSummaryParts = [];
    const editsSummary = record.manualEdits || diffInfo.manualEdits;
    if (editsSummary && !editsSummary.replacedAll) {
      const addedList = Array.isArray(editsSummary.addedTags) ? editsSummary.addedTags : (Array.isArray(editsSummary.added) ? editsSummary.added : []);
      const removedList = Array.isArray(editsSummary.removedTags) ? editsSummary.removedTags : (Array.isArray(editsSummary.removed) ? editsSummary.removed : []);
      const weightObj = editsSummary.weightOverrides || editsSummary.weights || {};
      if (addedList.length) manualSummaryParts.push(`추가: ${addedList.join(', ')}`);
      if (removedList.length) manualSummaryParts.push(`제외: ${removedList.join(', ')}`);
      const wKeys = Object.keys(weightObj);
      if (wKeys.length) manualSummaryParts.push(`가중치 ${wKeys.length}개`);
    }
    const rows = [
      ['모델', conversion.profile?.label || PROMPT_INSPECTOR_LABELS[state.promptInspectorKind]],
      ['적용 프로필', conversion.animaProfile || conversion.mode || ''],
      ['체크포인트', checkpointName],
      ['체크포인트 호환', mossCompat?.badge || ''],
      ['권장값 적용', recAppliedText],
      ['권장 출처', recSourceText],
      ['적용 파라미터', sentParamParts.join(' · ')],
      ['네거티브 작동', negSupportText],
      ['프롬프트 규칙 요약', recInfo?.promptPolicySummary || ''],
      ['SnapRef 노드/리비전', snapNodeText],
      ['SnapRef 어댑터', snapAdapterText],
      ['SnapRef 모드', snapModeText],
      ['활성 참조 수', snapRefCountText],
      ['슬롯별 역할·강도', snapMixSlotsText],
      ['참조 비중', snapWeightsText],
      ['참조 강도', snapInfo?.mode === 'mix' ? (snapWeights.length ? '슬롯별 선형 배율 (0~2)' : '') : (snapInfo && snapInfo.strength != null ? String(snapInfo.strength) : '')],
      ['Mix 스타일 블록', snapMixStyleBlockText],
      ['K/V 캐시 상태', snapKvStatusText],
      ['Fidelity', snapInfo && snapInfo.fidelity != null ? String(snapInfo.fidelity) : ''],
      ['배경 처리', snapInfo?.background || ''],
      ...(typeof buildMossInspectorRows === 'function' ? buildMossInspectorRows(record, mossCompat, activeWeights, snapWeights) : []),
      ['지침', conversion.profile?.guidance || ''],
      ['현재 수위', curSafetyText],
      ['마지막 수위', lastSafetyText],
      ['현재 충실도', curFidText],
      ['마지막 충실도', lastFidText],
      ['적용 정책', policyText],
      ['변환 LLM', conversion.writerIdentity || ''],
      ['캐시 상태', cacheStatusText],
      ['재변환 사유', reconvertReasonText],
      ['수동 변경', manualSummaryParts.join(' · ')],
      ['방식', PROMPT_VIA_TEXT[via] || via],
      ['길이', `${record.prompt.length.toLocaleString('ko-KR')}자`],
      ['요청', record.submission && record.submission.requestId],
      ['제출 단계', record.submission && record.submission.submitKey],
      ['단계 원장', record.submission && Array.isArray(record.submission.stages)
        ? record.submission.stages.map(item => `${item.submitKey}:${item.status}${item.queueId ? '=' + item.queueId : item.cacheId ? '=' + item.cacheId : ''}`).join(' · ')
        : ''],
      ['컨디셔닝 출처', record.submission && record.submission.conditioning ? (record.submission.conditioning.source || '미확인') : ''],
      ['컨디셔닝 문장', record.submission && record.submission.conditioning ? (record.submission.conditioning.positive || record.submission.conditioning.textStatus || '미확인') : ''],
      ['컨디셔닝 오디오', record.submission && record.submission.conditioning
        ? (record.submission.conditioning.audio || (record.submission.conditioning.audioStatus === 'empty' ? '빈 값' : record.submission.conditioning.audioStatus === 'none' ? '' : (record.submission.conditioning.audioStatus || '')))
        : ''],
      ['접수 상태', record.submission && (record.submission.status || record.submission.submissionStatus)],
      ['Style DNA', record.submission?.styleDna ? `${record.submission.styleDna.model_id} · ${record.submission.styleDna.strength} · ${record.submission.styleDna.applied_items?.length || 0}항목 · ${String(record.submission.styleDna.style_hash || '').slice(0, 10)}` : ''],
      ['카메라 각도', record.submission?.camera?.enabled ? [
        record.submission.camera.viewpointPrompt ? `시점: ${record.submission.camera.viewpointPrompt}` : '',
        `LoRA: ${record.submission.camera.loraName ? `${record.submission.camera.loraName} (${record.submission.camera.loraStrength})` : '미사용(0)'}`,
        record.submission.camera.negativeGuardApplied ? `네거티브 보호: ${record.submission.camera.negativeGuardTags.join(', ')}` : '네거티브 보호: 사용자 요청 보존',
        record.submission.camera.rearFaceFiltered ? `후면 얼굴태그 제외 ${record.submission.camera.removedFaceTags.length}개` : '',
        '컨트롤 이미지: 없음'
      ].filter(Boolean).join(' · ') : ''],
      ['최근 오류', record.lastError?.message || '']
    ].filter(([, value]) => value);
    meta.replaceChildren(...rows.map(([term, value]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    }));
  }
}

// ── 프롬프트 변환 결과 인스펙터 끝 ───────────────────────────────────────────

// C6: say why the generate button is unavailable right below it, not only in the page header.
function creatorGenerateReasonText(input) {
  const { generating, engineState, progress, capabilityReady, featureReady, hidden } = input || {};
  if (generating || hidden) return '';
  if (engineState === 'starting') return `엔진 준비 중 ${Math.max(0, Math.min(100, Math.round(Number(progress) || 0)))}% · 끝나면 생성할 수 있습니다`;
  if (engineState === 'stopping') return '엔진 종료 중입니다';
  if (engineState === 'missing') return '생성 엔진 구성요소가 없습니다 · 상단 "모델 다운로드"에서 설치';
  if (engineState === 'error') return '엔진 시작 오류 · 위의 "다시 시도"를 눌러 주세요';
  if (!['ready', 'running'].includes(engineState)) return '엔진 상태를 확인하는 중입니다';
  if (capabilityReady === false || featureReady === false) return '이 탭의 모델이 설치되지 않았습니다 · 상단 "모델 다운로드"에서 설치';
  return '';
}

function syncCreatorGenerateReason() {
  const el = document.getElementById('creatorGenerateReason');
  if (!el) return;
  const tab = state.creatorTab;
  const featureId = tab === 'moss' ? 'moss' : tab === 'qwen' ? 'qwen' : tab === 'ming' ? 'ming' : tab === 'real' ? 'realistic' : tab === 'anima' ? 'image' : tab === 'video' ? 'video' : '';
  const feature = featureId ? state.models?.features?.find(item => item.id === featureId) : null;
  const reason = creatorGenerateReasonText({
    generating: state.creatorGenerating,
    engineState: state.creator?.state,
    progress: state.creator?.progress,
    capabilityReady: featureId ? Boolean(state.creator?.capabilities?.[featureId]) : true,
    featureReady: deploymentUi && featureId ? Boolean(feature?.ready) : true,
    hidden: ['gallery', 'comic', 'meta'].includes(tab)
  });
  el.hidden = !reason;
  el.textContent = reason;
  if (reason) elements.creatorGenerateButton.title = reason;
}

function setCreatorTab(tab) {
  const next = ['video', 'real', 'anima', 'qwen', 'moss', 'ming', 'comic', 'gallery', 'meta'].includes(tab) ? tab : 'video';
  const changed = state.creatorTab !== next;
  state.creatorTab = next;
  if (changed && creatorActiveRequestId && window.gemma && typeof window.gemma.invalidateCreatorRequest === 'function') {
    window.gemma.invalidateCreatorRequest(creatorActiveRequestId);
  }
  if (next !== 'video') document.querySelector('#creatorSourceVideoPreview video')?.pause();
  $$('.creator-tabs [data-creator-tab]').forEach(button => button.classList.toggle('active', button.dataset.creatorTab === next));
  $$('[data-creator-panel]').forEach(panel => { panel.hidden = panel.dataset.creatorPanel !== next; });
  elements.creatorStudioMain?.classList.toggle('comic-mode', next === 'comic');
  document.getElementById('creatorAmbient')?.setAttribute('data-tab', next);
  // C2: the conversion inspector shows the current tab's record; its own tabs stay for looking at others.
  if (changed && PROMPT_INSPECTOR_KINDS.includes(next) && state.promptInspectorKind !== next) {
    state.promptInspectorKind = next;
    state.promptInspectorPinned = false;
    if (typeof renderPromptInspector === 'function') renderPromptInspector();
  }
  if (typeof scheduleCreatorSafetyScope === 'function') scheduleCreatorSafetyScope();
  const previewGenerate = document.getElementById('creatorPreviewGenerate');
  const hideGenerate = next === 'gallery' || next === 'comic' || next === 'meta';
  const quickBar = document.getElementById('creatorPromptQuickBar');
  if (quickBar) {
    quickBar.hidden = hideGenerate;
    const qbTitle = document.getElementById('creatorQuickBarTitle');
    const qbDesc = document.getElementById('creatorQuickBarDesc');
    const isSlotKind = CREATOR_ARTIST_KINDS.includes(next);
    if (qbTitle) qbTitle.textContent = isSlotKind ? '캐릭터 · 작가 · 작품 · 태그 빠른 삽입' : '프롬프트·태그 빠른 삽입';
    if (qbDesc) qbDesc.textContent = isSlotKind
      ? '캐릭터는 프롬프트 커서에, 작가·작품·태그는 고정 슬롯에 즉시 들어갑니다'
      : '검색한 태그·캐릭터·작품을 현재 프롬프트 커서 위치에 즉시 넣습니다';
  }
  elements.creatorGenerateButton.hidden = hideGenerate;
  window.GemmaU001?.creatorGenerate?.setVisible(!hideGenerate);
  if (previewGenerate) previewGenerate.hidden = hideGenerate;
  if (next !== 'qwen' && !state.creatorGenerating) {
    syncCreatorGenerateButtonVisual({ label: '생성하기', glyph: '✦', generating: false, stateOverride: 'idle' });
    elements.creatorGenerateButton.title = '';
  }
  const featureId = next === 'moss' ? 'moss' : next === 'qwen' ? 'qwen' : next === 'ming' ? 'ming' : next === 'real' ? 'realistic' : next === 'anima' ? 'image' : next === 'video' ? 'video' : '';
  const feature = state.models.features?.find(item => item.id === featureId);
  elements.creatorGenerateButton.disabled = state.creatorGenerating || Boolean(featureId && !state.creator.capabilities?.[featureId]) || !['ready','running'].includes(state.creator.state);
  if (deploymentUi && featureId && !feature?.ready) {
    elements.creatorGenerateButton.disabled = true;
    elements.creatorJobStatus.textContent = '기본 모델 다운로드 후 생성할 수 있습니다';
  }
  if (typeof syncCreatorGenerateReason === 'function') syncCreatorGenerateReason();
  if (next === 'qwen') syncQwenFields();
  if (next === 'moss') { syncMossReadiness(); syncMossFields(); }
  if (next === 'ming' && typeof syncMingFields === 'function') { syncMingReadiness(); syncMingFields(); }
  if (PROMPT_INSPECTOR_KINDS.includes(next)) {
    if (typeof syncActiveConversionForKind === 'function') syncActiveConversionForKind(next);
    if (!state.promptInspectorPinned && state.promptInspectorKind !== next) {
      state.promptInspectorKind = next;
    }
    renderPromptInspector();
  }
  syncCreatorHiresFixButton();
  syncCreatorArtistBar();
  syncCreatorSamplerRecommend();
  if (next === 'comic') {
    renderComicCanvas();
    ensureComicEditorLoaded();
  } else if (next === 'gallery') {
    loadCreatorGallery({ previewLatest: true });
  } else if (next !== 'meta') {
    loadCreatorGallery({ previewLatest: true, previewKind: next });
  }
  window.GemmaStyleDna?.onContextChanged?.({ tab: next, preserveFocus: true });
}

function creatorInputValue(id) {
  return document.getElementById(id)?.value ?? '';
}

function creatorChecked(id) {
  return Boolean(document.getElementById(id)?.checked);
}

// An empty number input is "", and Number("") is 0. A blank seed means random.
// A typed 0 stays a fixed seed.
function creatorSeedChoice(seedId, randomId) {
  const raw = String(document.getElementById(seedId)?.value ?? '').trim();
  if (!raw) return { seed: 1, randomSeed: true };
  const parsed = Number(raw);
  const seed = Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 1;
  return { seed, randomSeed: creatorChecked(randomId) };
}

function calculatedVideoSize() {
  const megapixels = Math.max(.1, Math.min(1.5, Number(creatorInputValue('creatorVideoMegapixels')) || .3));
  const parts = creatorInputValue('creatorVideoAspect').split(':').map(Number);
  const ratioWidth = parts[0] || 16;
  const ratioHeight = parts[1] || 9;
  const pixels = megapixels * 1_000_000;
  const width = Math.max(64, Math.round(Math.sqrt(pixels * ratioWidth / ratioHeight) / 32) * 32);
  const height = Math.max(64, Math.round(Math.sqrt(pixels * ratioHeight / ratioWidth) / 32) * 32);
  if (elements.creatorVideoCalculated) elements.creatorVideoCalculated.textContent = `실제 출력 · ${width} × ${height}`;
  return `${width}x${height}`;
}

let creatorEstimateContext = {};
let creatorEstimateRefresh = null;

function creatorEstimateOptions(kind) {
  const value = id => creatorInputValue(id);
  if (kind === 'video') {
    const mode = creatorVideoBaseMode();
    const videoSteps = creatorUsesRecommendedSampler() ? creatorSamplerRecommendation('video').steps : currentCreatorVideoSteps();
    return { kind, mode, videoModel: creatorVideoModel(), useReference: creatorVideoReferenceEnabled(), ...motionBoosterOptions(), quality: creatorVideoQuality(), steps: videoSteps, size: calculatedVideoSize(), duration: Number(value('creatorVideoDuration')), enableAudio: (['v2v', 'controlnet'].includes(mode)) ? false : creatorChecked(elements.creatorVideoMode.value === 'random' ? 'creatorVideoRandomAudioEnabled' : 'creatorEnableVideoAudio'), saveAnimatedWebp: creatorChecked('creatorSaveWebp') };
  }
  const prefix = kind === 'real' ? 'creatorReal' : 'creatorAnima';
  const estimateSteps = value => creatorUsesRecommendedSampler() ? creatorSamplerRecommendation(kind).steps : Number(value);
  if (kind === 'real') return {kind, mode:value('creatorRealMode') === 'random' ? 'text' : value('creatorRealMode'), model:creatorEstimateContext.model, size:`${value('creatorRealWidth')}x${value('creatorRealHeight')}`, steps:estimateSteps(value('creatorRealSteps')), sampler:value('creatorRealSampler'), referenceMethod:value('fineReferenceMethod'), inpaintInnerSteps:Number(value('fineInpaintInner'))};
  const animaMode = value('creatorAnimaMode');
  const animaSize = animaMode === 'image' && typeof computeAnimaImagePlanUi === 'function'
    ? (() => {
        const plan = computeAnimaImagePlanUi();
        return plan ? `${plan.width}x${plan.height}` : `${value(`${prefix}Width`)}x${value(`${prefix}Height`)}`;
      })()
    : `${value(`${prefix}Width`)}x${value(`${prefix}Height`)}`;
  const estimatePipeline = creatorAnimaPipeline();
  const effectivePostprocess = animaMode === 'image' && estimatePipeline.mode !== 'detail'
    ? creatorInputValue('creatorAnimaPostprocess')
    : 'none';
  return {
    kind,
    mode: animaMode,
    editMethod: '',
    model: creatorEstimateContext.model,
    modelName: creatorModelSelection.anima,
    animaProfile: creatorAnimaProfileId(),
    animaPostprocess: effectivePostprocess,
    animaQuality: estimatePipeline,
    size: animaSize,
    steps: estimateSteps(value(`${prefix}Steps`)),
    sampler: value(`${prefix}Sampler`),
    useTextFusionLora: false,
    useReference: false,
    referenceStrength: 0,
    useSnapRef: animaMode === 'text' && creatorChecked('creatorAnimaUseSnapRef'),
    snapRefMode: creatorInputValue('creatorAnimaSnapRefMode') || 'cs',
    useLoras: creatorChecked('creatorAnimaUseLoras')
  };
}

function renderCreatorEstimates() {
  if (!document.getElementById('creatorVideoEstimate')) return;
  const hardware = creatorEstimateContext.hardware;
  const device = hardware ? `${hardware.name}${hardware.vramGB ? ` · VRAM ${Math.round(hardware.vramGB)}GB` : ''} · RAM ${hardware.ramGB}GB` : '하드웨어 확인 중';
  const shortDevice = hardware ? hardware.name.replace(/cuda:\d+\s*/i, '').replace(/\s*:\s*cudaMallocAsync.*/i, '').replace(/\s+/g, ' ').trim() : '';
  const show = (id, result, label = '예상 생성시간') => {
    const box = document.getElementById(id);
    box.querySelector('strong').textContent = `${label} · 약 ${CreatorEstimates.duration(result.center)}${result.typicalRange ? ` · 평소 ${CreatorEstimates.range(result)}` : ''}`;
    const chip = shortDevice ? `${shortDevice}${hardware.vramGB ? ` ${Math.round(hardware.vramGB)}GB` : ''}` : '';
    box.querySelector('small').textContent = result.measured ? `실측 ${result.count}회${chip ? ` · ${chip}` : ''}` : `임시 추정${chip ? ` · ${chip}` : ''}`;
    box.title = `${device}. ${result.measured ? `유사 설정 ${result.count}회 중앙값. 평소 범위는 가운데 50%이며 최대 시간이 아닙니다.` : '실측 전 임시 추정입니다.'} 모델 로딩, 캐시, 다른 작업에 따라 달라집니다. 엔진 기동과 모델 다운로드는 제외합니다.`;
  };
  for (const [kind, id] of [['video', 'creatorVideoEstimate'], ['real', 'creatorRealEstimate'], ['anima', 'creatorAnimaEstimate']]) {
    show(id, CreatorEstimates.estimate(creatorEstimateOptions(kind), creatorEstimateContext));
  }
  const count = Number(creatorInputValue('comicPanelCount')) || 3;
  const imageEstimate = CreatorEstimates.estimate({ kind: 'anima', mode: 'text', modelName: 'anima-base-v1.0.safetensors', animaProfile: 'base', size: '1152x896', steps: 40, sampler: 'er_sde' }, creatorEstimateContext);
  const videoEstimate = CreatorEstimates.estimate({ kind: 'video', mode: 'image', quality: 'turbo', size: '608x352', duration: Number(creatorInputValue('comicAnimationDuration')) || 3 }, creatorEstimateContext);
  const multiply = (estimate, n) => ({ ...estimate, center: estimate.center * n, low: estimate.low * n, high: estimate.high * n });
  const panelCount = comicEditor.items.filter(item => item.kind === 'panel').length || count;
  show('creatorComicEstimate', multiply(imageEstimate, count), `${count}컷 이미지 예상`);
  document.querySelector('#creatorComicEstimate strong').textContent += ` · Living Page 약 ${CreatorEstimates.range(multiply(videoEstimate, panelCount))} (${panelCount}컷)`;
  document.querySelector('#creatorComicEstimate small').textContent += ' · 컷별 변동';
  document.querySelector('#creatorComicEstimate').title += ' 컷 크기에 따라 달라집니다. 콘티 구성과 최종 페이지 합성 시간은 별도입니다.';
}

async function refreshCreatorEstimates() {
  if (creatorEstimateRefresh) return creatorEstimateRefresh;
  creatorEstimateRefresh = (async () => {
    try { creatorEstimateContext = await window.gemma.getCreatorEstimateContext(); } catch {}
    renderCreatorEstimates();
  })();
  try { await creatorEstimateRefresh; } finally { creatorEstimateRefresh = null; }
}

function mountCreatorEstimates() {
  for (const [id, anchor] of [
    ['creatorVideoEstimate', document.getElementById('creatorVideoMode').closest('label')],
    ['creatorRealEstimate', document.getElementById('creatorRealModeBar')],
    ['creatorAnimaEstimate', document.getElementById('creatorAnimaMode').closest('label')],
    ['creatorComicEstimate', document.querySelector('.comic-toolbar')]
  ]) {
    const box = document.createElement('div');
    box.id = id;
    box.className = 'creator-time-estimate';
    box.setAttribute('role', 'status');
    box.innerHTML = '<strong></strong><small></small>';
    anchor.after(box);
  }
  let timer;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(renderCreatorEstimates, 120); };
  document.querySelector('.creator-page').addEventListener('input', schedule);
  document.querySelector('.creator-page').addEventListener('change', schedule);
  document.querySelector('.creator-page').addEventListener('click', schedule);
  renderCreatorEstimates();
  refreshCreatorEstimates();
}

function creatorVideoBaseMode() {
  return elements.creatorVideoMode.value === 'random' ? 'text' : elements.creatorVideoMode.value.replace(/_booster$/, '');
}
function creatorVideoQuality() {
  if (creatorVideoModel() === '10eros-beta5-turbo') return 'turbo';
  if (creatorVideoModel() === 'h3-triprism') return 'quality';
  return elements.creatorVideoQuality.value;
}
function creatorVideoModelAllowed(model) {
  if (model === '10eros-beta5-turbo') return ['text', 'image', 'random'].includes(elements.creatorVideoMode.value) && !creatorVideoReferenceEnabled();
  if (model === 'h3-singularity') return ['text', 'v2v'].includes(creatorVideoBaseMode());
  if (model === 'h3-triprism') {
    const mode = elements.creatorVideoMode.value;
    return ['text', 'image', 'random', 'v2v'].includes(mode);
  }
  return model === 'h3';
}
function creatorVideoModel() {
  const selected = creatorInputValue('creatorVideoModel');
  return creatorVideoModelAllowed(selected) ? selected : 'h3';
}
function motionBoosterOptions() {
  return { motionBoosterMode: elements.creatorVideoMode.value.endsWith('_booster'), useMotionBooster: creatorChecked('creatorVideoUseMotionBooster'), motionBoosterStrength: Number(creatorInputValue('creatorVideoMotionBoosterStrength') || 0.7) };
}
async function refreshAnimaSourceMeta(filePath) {
  if (!filePath || !window.gemma?.inspectCreatorImage) {
    syncAnimaImageSizeInfo();
    return null;
  }
  try {
    const info = await window.gemma.inspectCreatorImage(filePath);
    if (info && info.ok && info.width > 0 && info.height > 0) {
      state.creatorAnimaSourceMeta = { ...(state.creatorAnimaSourceMeta || {}), [filePath]: info };
      syncAnimaImageSizeInfo();
      if (state.creatorTab === 'anima') renderCreatorEstimates();
      return info;
    }
  } catch {}
  syncAnimaImageSizeInfo();
  return null;
}

function setAnimaSourceImage(filePath, { save = true, invalidate = true } = {}) {
  const next = String(filePath || '');
  const changed = next !== (state.creatorAnimaSourceImage || '');
  state.creatorAnimaSourceImage = next;
  syncCreatorSourcePreviews();
  if (elements.creatorAnimaSourceName) {
    elements.creatorAnimaSourceName.textContent = next ? next.split(/[\\/]/).pop() : '이미지를 선택하지 않았습니다.';
  }
  const clearBtn = document.getElementById('creatorClearAnimaImageButton');
  if (clearBtn) clearBtn.hidden = !next;
  if (next) refreshAnimaSourceMeta(next);
  else syncAnimaImageSizeInfo();
  if (invalidate && changed) {
    creatorFormRevision += 1;
    creatorConversionEpoch += 1;
    if (creatorActiveRequestId && window.gemma?.invalidateCreatorRequest) {
      window.gemma.invalidateCreatorRequest(creatorActiveRequestId);
    }
  }
  if (save) saveCreatorForm();
}

function computeAnimaImagePlanUi() {
  const src = state.creatorAnimaSourceImage || '';
  const meta = src ? state.creatorAnimaSourceMeta?.[src] : null;
  const keepAspect = creatorChecked('creatorAnimaKeepAspect');
  const basis = creatorInputValue('creatorAnimaImageSizeBasis') || 'auto';
  const fitMode = creatorInputValue('creatorAnimaImageFitMode') === 'crop' ? 'crop' : (keepAspect ? 'pad' : 'crop');
  const customW = Math.max(256, Math.min(4096, Math.round(Number(creatorInputValue('creatorAnimaWidth')) || 1024)));
  const customH = Math.max(256, Math.min(4096, Math.round(Number(creatorInputValue('creatorAnimaHeight')) || 1024)));
  const srcW = Number(meta?.width) || 0;
  const srcH = Number(meta?.height) || 0;
  let width = customW;
  let height = customH;
  if (keepAspect && srcW > 0 && srcH > 0) {
    if (basis === 'source') {
      const cap = Math.max(srcW, srcH) > 2048 ? 2048 / Math.max(srcW, srcH) : (Math.min(srcW, srcH) < 256 ? Math.min(2048 / Math.max(srcW, srcH), 256 / Math.min(srcW, srcH)) : 1);
      width = Math.max(256, Math.min(2048, Math.round(srcW * cap)));
      height = Math.max(256, Math.min(2048, Math.round(srcH * cap)));
    } else if (basis === 'custom') {
      if (fitMode === 'pad') {
        const s = Math.min(customW / srcW, customH / srcH, 2048 / Math.max(srcW, srcH));
        width = Math.max(64, Math.min(2048, Math.round(srcW * s)));
        height = Math.max(64, Math.min(2048, Math.round(srcH * s)));
      }
    } else {
      const area = srcW * srcH;
      if (area >= 780000 && area <= 1350000 && srcW >= 512 && srcH >= 512 && srcW <= 1600 && srcH <= 1600) {
        width = srcW;
        height = srcH;
      } else {
        const s = Math.sqrt((1024 * 1024) / area);
        width = Math.max(256, Math.min(2048, Math.round(srcW * s)));
        height = Math.max(256, Math.min(2048, Math.round(srcH * s)));
      }
    }
  }
  const internalWidth = Math.ceil(width / 16) * 16;
  const internalHeight = Math.ceil(height / 16) * 16;
  const upscale = creatorInputValue('creatorAnimaPostprocess') === 'upscale';
  return {
    srcW, srcH, width, height, internalWidth, internalHeight, keepAspect, basis, fitMode,
    outW: upscale ? Math.round(width * 1.5) : width,
    outH: upscale ? Math.round(height * 1.5) : height,
    upscale
  };
}

function syncAnimaImageSizeInfo() {
  const dimsEl = document.getElementById('creatorAnimaSourceDimensions');
  const infoEl = document.getElementById('creatorAnimaImageOutputInfo');
  const clearBtn = document.getElementById('creatorClearAnimaImageButton');
  const aspectRow = document.getElementById('creatorAnimaImageAspectRow');
  const src = state.creatorAnimaSourceImage || '';
  if (clearBtn) clearBtn.hidden = !src;
  const plan = computeAnimaImagePlanUi();
  if (aspectRow) aspectRow.hidden = !plan.keepAspect;
  if (dimsEl) {
    if (src && plan.srcW && plan.srcH) {
      const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
      const g = gcd(plan.srcW, plan.srcH);
      dimsEl.textContent = `원본 ${plan.srcW}×${plan.srcH} (비율 ${Math.round(plan.srcW / g)}:${Math.round(plan.srcH / g)})`;
      dimsEl.hidden = false;
    } else if (src) {
      dimsEl.textContent = '원본 크기 확인 중…';
      dimsEl.hidden = false;
    } else {
      dimsEl.textContent = '';
      dimsEl.hidden = true;
    }
  }
  if (!infoEl) return;
  if (!src || !plan.srcW || !plan.srcH) {
    infoEl.textContent = plan.keepAspect
      ? '원본 이미지를 고르면 원본 종횡비와 16px 정렬 크기를 자동 계산합니다.'
      : `종횡비 유지 꺼짐 · 지정 크기 ${plan.width}×${plan.height} (중앙 크롭)`;
    return;
  }
  const padInfo = plan.fitMode === 'pad'
    ? (plan.internalWidth !== plan.width || plan.internalHeight !== plan.height
      ? `16px 정렬 ${plan.internalWidth}×${plan.internalHeight} 패딩 후 ${plan.width}×${plan.height} 복원`
      : `16px 정렬 일치 · 패딩 없음 · 잘림 없음`)
    : `16px 정렬 ${plan.internalWidth}×${plan.internalHeight} (중앙 크롭)`;
  const postInfo = plan.upscale ? ` · 1.5배 후처리 ${plan.outW}×${plan.outH}` : '';
  infoEl.textContent = `원본 ${plan.srcW}×${plan.srcH} → 실제 생성 ${plan.width}×${plan.height} (${padInfo}${postInfo})`;
}

function syncAnimaDenoiseUi() {
  const val = Number(creatorInputValue('creatorAnimaDenoise'));
  document.querySelectorAll('#creatorAnimaDenoisePresets [data-anima-denoise]').forEach(btn => {
    const preset = Number(btn.dataset.animaDenoise);
    btn.classList.toggle('is-active', Number.isFinite(val) && Math.abs(val - preset) < 0.005);
  });
  const hint = document.getElementById('creatorAnimaDenoiseHint');
  if (!hint) return;
  const prof = typeof creatorAnimaProfileId === 'function' ? creatorAnimaProfileId() : 'base';
  const isTurbo = prof === 'turbo' || prof === 'turbo_b';
  hint.textContent = isTurbo
    ? 'Turbo v1.2/v1.2b(8스텝·CFG 1)는 Denoise ≤0.40에서 부분 스텝 부족으로 잔류 노이즈가 생길 수 있어 0.65~0.80(권장 0.70)을 권장하며, 정밀 원본 보존(0.25~0.55)은 Base/Aesthetic을 권장합니다. 자동 추천 켜짐 상태에서도 사용자 Denoise는 덮어쓰지 않습니다.'
    : '낮을수록 원본 구도·외형을 유지(0.25)하고 높을수록 새 화풍을 강하게 반영(0.55~0.80)합니다. 자동 추천 켜짐 상태에서도 사용자 Denoise는 덮어쓰지 않습니다.';
}

function syncCreatorSourcePreviews() {
  const mode = creatorVideoBaseMode();
  for (const [id, filePath, active] of [
    ['creatorSourceImagePreview', state.creatorSourceImage, creatorVideoReferenceEnabled() || mode === 'image' || (['v2v', 'controlnet'].includes(mode))],
    ['creatorSourceVideoPreview', state.creatorSourceVideo, (['v2v', 'controlnet'].includes(mode))],
    ['creatorRealSourcePreview', state.creatorRealSourceImage, ['reference','inpaint','edit'].includes(elements.creatorRealMode.value)],
    ['creatorAnimaSourcePreview', state.creatorAnimaSourceImage, elements.creatorAnimaMode.value === 'image' || elements.creatorAnimaMode.value === 'nude'],
    ['creatorMossSourcePreview', state.creatorMossSourceImage, creatorInputValue('creatorMossMode') !== 'text'],
    ['creatorQwenSourcePreview', state.creatorQwenSourceImage, creatorInputValue('creatorQwenMode') === 'image'],
    ['creatorMingSourcePreview', state.creatorMingSourceImage, creatorInputValue('creatorMingMode') === 'layer']
  ]) {
    const preview = document.getElementById(id);
    const media = preview.querySelector('img, video');
    const error = preview.querySelector('small');
    preview.hidden = !active || !filePath;
    if (media.tagName === 'VIDEO' && preview.hidden) media.pause();
    if (media.dataset.sourcePath === filePath) continue;
    media.dataset.sourcePath = filePath;
    media.hidden = false;
    error.hidden = true;
    media.onerror = () => { media.hidden = true; error.hidden = false; };
    if (media.tagName === 'VIDEO') {
      const durationLabel = document.getElementById('creatorReferenceVideoDuration');
      durationLabel.hidden = !filePath;
      durationLabel.textContent = filePath ? '영상 길이 확인 중…' : '';
      const updateDuration = () => {
        if (media.dataset.sourcePath !== filePath || !filePath) return;
        durationLabel.textContent = Number.isFinite(media.duration) && media.duration > 0
          ? `참조 영상 길이 · ${Number(media.duration.toFixed(1))}초`
          : '영상 길이를 확인할 수 없습니다.';
      };
      media.onloadedmetadata = updateDuration;
      media.ondurationchange = updateDuration;
      media.onerror = () => {
        media.hidden = true;
        error.hidden = false;
        durationLabel.textContent = '영상 길이를 확인할 수 없습니다.';
      };
    }
    if (!filePath) {
      media.removeAttribute('src');
      if (media.tagName === 'VIDEO') media.load();
      continue;
    }
    const normalized = filePath.replace(/\\/g, '/');
    const encoded = normalized.split('/').map((part, index) => index === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)).join('/');
    media.src = normalized.startsWith('//') ? `file:${encoded}` : `file:///${encoded}`;
  }
}

function creatorVideoReferenceEnabled() {
  return elements.creatorVideoMode.value !== 'random' && creatorVideoBaseMode() === 'text' && creatorChecked('creatorVideoUseReference');
}

function syncVideoModeFields() {
  const randomMode = elements.creatorVideoMode.value === 'random';
  document.getElementById('creatorVideoRandomPanel').hidden = !randomMode;
  if (randomMode) currentCreatorRandomPrompt('video');
  const reference = creatorVideoReferenceEnabled();
  document.getElementById('creatorVideoReferencePanel').hidden = randomMode || creatorVideoBaseMode() !== 'text';
  document.getElementById('creatorVideoUseReference').setAttribute('aria-expanded', String(reference));
  const mode = creatorVideoBaseMode();
  const imageMode = mode === 'image';
  const v2vMode = (['v2v', 'controlnet'].includes(mode));
  const controlnet = mode === 'controlnet';
  document.getElementById('creatorReferenceIdentityFields').hidden = !v2vMode;
  document.getElementById('creatorReferencePriorityField').hidden = mode !== 'v2v';
  document.getElementById('creatorIdentityCropLabel').textContent = controlnet ? '기준 이미지의 인물·의상 영역 참조' : '기준 이미지의 얼굴 중심으로 외형 참조';
  document.getElementById('creatorControlStrengthField').hidden = !controlnet;
  document.getElementById('creatorReferenceVideoLabel').textContent = controlnet ? '참조 영상 · 포즈 자동 추출, 5~15초' : '참조 영상 · 24fps, 2~15초 권장';
  document.getElementById('creatorVideoDuration').min = controlnet ? '5' : '1';
  document.getElementById('creatorVideoDuration').max = controlnet ? '15' : '149';
  if (controlnet) document.getElementById('creatorVideoDuration').value = String(Math.min(15, Math.max(5, Number(document.getElementById('creatorVideoDuration').value) || 5)));
  const booster = elements.creatorVideoMode.value.endsWith('_booster');
  document.getElementById('creatorMotionBoosterPanel').hidden = !booster;
  elements.creatorVideoQuality.disabled = false;
  elements.creatorVideoQuality.querySelector('option[value="turbo"]').textContent = v2vMode ? '빠르게' : 'Turbo';
  elements.creatorVideoQualityField.hidden = false;
  elements.creatorVideoSourceRow.hidden = !imageMode && !v2vMode && !reference;
  elements.creatorReferenceVideoRow.hidden = !v2vMode;
  elements.creatorImageSourceLabel.textContent = reference ? '레퍼런스 이미지 · 드래그 앤 드롭' : v2vMode ? '기준 이미지' : '시작 이미지';
  elements.creatorTextVideoPromptField.hidden = randomMode || mode !== 'text';
  elements.creatorImageVideoPromptField.hidden = !imageMode;
  elements.creatorVideoPromptHeading.hidden = randomMode || v2vMode;
  elements.creatorV2VAudioToggle.hidden = !v2vMode;
  const generatedAudio = !v2vMode && elements.creatorEnableVideoAudio.checked;
  elements.creatorAudioToggle.hidden = randomMode || v2vMode;
  elements.creatorAudioPromptField.hidden = randomMode || !generatedAudio;
  elements.creatorSpeechRow.hidden = randomMode || !generatedAudio;
  elements.creatorDialogue.disabled = !generatedAudio || !elements.creatorUseSpeech.checked;
  syncCreatorSourcePreviews();
  syncVideoQualityNote();
  if (state.creatorTab === 'video') elements.creatorGenerateButton.disabled = state.creatorGenerating || !state.creator.capabilities?.video || !['ready', 'running'].includes(state.creator.state);
}

function currentCreatorVideoStepsId() {
  if (creatorVideoModel() === '10eros-beta5-turbo') return 'creatorVideoBeta5Steps';
  if (creatorVideoModel() === 'h3-triprism') return 'creatorVideoTriPrismSteps';
  if (creatorVideoReferenceEnabled() || (creatorVideoModel() === 'h3-singularity' && !elements.creatorVideoMode.value.endsWith('_booster'))) return creatorVideoQuality() === 'turbo' ? 'creatorVideoReferenceSteps' : 'creatorVideoStandardSteps';
  if (elements.creatorVideoMode.value.endsWith('_booster')) {
    const fast = creatorVideoQuality() === 'turbo';
    return { text: fast ? 'creatorVideoBoosterTextTurboSteps' : 'creatorVideoBoosterTextSteps', image: fast ? 'creatorVideoBoosterImageTurboSteps' : 'creatorVideoBoosterImageSteps', v2v: fast ? 'creatorVideoMotionBoosterTurboSteps' : 'creatorVideoMotionBoosterSteps', controlnet: fast ? 'creatorVideoBoosterControlTurboSteps' : 'creatorVideoBoosterControlSteps' }[creatorVideoBaseMode()];
  }
  if (elements.creatorVideoMode.value === 'controlnet') return elements.creatorVideoQuality.value === 'turbo' ? 'creatorVideoControlTurboSteps' : 'creatorVideoControlStandardSteps';
  return elements.creatorVideoQuality.value !== 'turbo' ? 'creatorVideoStandardSteps'
    : ['v2v', 'controlnet'].includes(creatorVideoBaseMode()) ? 'creatorVideoReferenceSteps' : 'creatorVideoTurboSteps';
}

function currentCreatorVideoSteps() {
  return CreatorEstimates.videoSteps({ videoModel: creatorVideoModel(), mode: creatorVideoBaseMode(), quality: creatorVideoQuality(), steps: creatorInputValue(currentCreatorVideoStepsId()) });
}

function syncVideoQualityNote() {
  if (!elements.creatorVideoQualityNote) return;
  const beta5 = creatorVideoModel() === '10eros-beta5-turbo';
  const singularity = creatorVideoModel() === 'h3-singularity';
  const triprism = creatorVideoModel() === 'h3-triprism';
  const picker = document.getElementById('creatorVideoModel');
  for (const option of picker.options) option.disabled = !creatorVideoModelAllowed(option.value);
  const modelAllowed = creatorVideoModelAllowed(picker.value);
  picker.disabled = ![...picker.options].some(option => option.value !== 'h3' && !option.disabled);
  document.getElementById('creatorVideoModelNote').hidden = modelAllowed && !beta5 && !singularity && !triprism;
  document.getElementById('creatorVideoModelNote').textContent = !modelAllowed
    ? '이 생성 방식은 원본 MiniMax H3를 사용합니다. 해당 생성 방식으로 돌아가면 선택한 모델이 복원됩니다.'
    : triprism
      ? 'Tri-PRISM TurboFusion · INT8 약 21GB · 8스텝 Euler · 영상 shift 12 · 오디오 shift 3. 터보와 리얼리즘은 가중치에 포함되어 있습니다. 모델 다운로드에서 설치할 수 있습니다.'
    : singularity
      ? 'Singularity Ref2VA · 선택 모델 약 21GB · 모델 다운로드에서 설치할 수 있습니다. 동일 시드·해상도·길이로 원본 H3와 비교해 보세요.'
      : 'Beta5 TURBO · 선택 모델 약 21GB · 모델 다운로드에서 설치할 수 있습니다. 동일 시드·해상도·길이로 원본 H3와 비교해 보세요.';
  elements.creatorVideoQualityField.hidden = beta5 || triprism;
  const selectedId = currentCreatorVideoStepsId();
  const recommendedSteps = CreatorEstimates.videoSteps({ videoModel: creatorVideoModel(), mode: creatorVideoBaseMode(), useReference: creatorVideoReferenceEnabled(), quality: creatorVideoQuality() });
  document.getElementById('creatorVideoStepsLabel').textContent = `스텝 (1~100 · 권장 ${recommendedSteps})`;
  for (const id of ['creatorVideoBeta5Steps', 'creatorVideoTriPrismSteps', 'creatorVideoBoosterTextSteps', 'creatorVideoBoosterTextTurboSteps', 'creatorVideoBoosterImageSteps', 'creatorVideoBoosterImageTurboSteps', 'creatorVideoMotionBoosterTurboSteps', 'creatorVideoBoosterControlSteps', 'creatorVideoBoosterControlTurboSteps', 'creatorVideoMotionBoosterSteps', 'creatorVideoStandardSteps', 'creatorVideoTurboSteps', 'creatorVideoReferenceSteps', 'creatorVideoControlStandardSteps', 'creatorVideoControlTurboSteps']) document.getElementById(id).hidden = id !== selectedId;
  const v2vMode = creatorVideoReferenceEnabled() || ['v2v', 'controlnet'].includes(creatorVideoBaseMode());
  const steps = creatorUsesRecommendedSampler() ? creatorSamplerRecommendation('video').steps : currentCreatorVideoSteps();
  elements.creatorVideoQualityNote.textContent = creatorVideoQuality() === 'turbo'
    ? v2vMode
      ? `Ref2VA · 전용 LoRA · ${steps}스텝 · 기준 이미지는 최대 원본 크기로 참조 · 기본 4스텝, 스텝을 늘려도 표준 모드와 같아지지는 않습니다.`
      : `Turbo · v4 EMA LoRA · ${steps}스텝 · 기본 8스텝`
    : v2vMode
      ? `Ref2VA · 표준 · ${steps}스텝 · 기준 이미지는 최대 원본 크기로 참조`
      : `표준 모드 · ${steps}스텝`;
  if (elements.creatorVideoMode.value.endsWith('_booster')) elements.creatorVideoQualityNote.textContent = `${creatorVideoBaseMode() === 'controlnet' ? 'ControlNet + ' : ''}Motion Booster · ${creatorVideoQuality() === 'turbo' ? '빠르게' : '표준'} · ${steps}스텝 · LoRA ${creatorChecked('creatorVideoUseMotionBooster') ? '켜짐' : '꺼짐'} · 기본 강도 0.7`;
  if (elements.creatorVideoMode.value === 'controlnet') {
    elements.creatorVideoQualityNote.textContent = `ControlNet · ${elements.creatorVideoQuality.value === 'turbo' ? '빠르게' : '표준'} · ${steps}스텝 · 기준 이미지는 출력 면적에 맞춰 축소`;

  }
  if (singularity && creatorVideoBaseMode() === 'text' && !creatorVideoReferenceEnabled() && !elements.creatorVideoMode.value.endsWith('_booster')) elements.creatorVideoQualityNote.textContent = creatorVideoQuality() === 'turbo'
    ? `Singularity · Ref2VA 4스텝 LoRA · ${steps}스텝 · 기본 4스텝`
    : `Singularity · 표준 · ${steps}스텝`;
  if (beta5) elements.creatorVideoQualityNote.textContent = `Beta5 TURBO · ${steps}스텝 · 권장 6~8 · 추가 Turbo LoRA·블록 캐시 없음`;
  if (triprism) elements.creatorVideoQualityNote.textContent = `Tri-PRISM · ${steps}스텝 · Euler · 영상 shift 12 · 오디오 shift 3 · 추가 Turbo LoRA·모션 부스터 없음`;
  syncCreatorSamplerRecommend();
}

const CREATOR_ARTIST_KINDS = ['real', 'anima', 'qwen', 'moss', 'ming'];
const CREATOR_ARTIST_KEY = 'gemma-studio-creator-artists';
const creatorArtistPicks = { real: [], anima: [], qwen: [], moss: [], ming: [] };
let creatorArtistTimer = 0;
let creatorArtistSeq = 0;
let creatorArtistItems = [];
let creatorArtistActive = 0;
let creatorArtistInflight = false;

function syncCreatorMemoOpen() {
  for (const id of ['creatorRealMemo', 'creatorAnimaMemo', 'creatorMossMemo']) {
    const field = document.getElementById(id);
    const box = field && field.closest('details');
    if (box && String(field.value || '').trim()) box.open = true;
  }
}

function creatorArtistBox() {
  let box = document.getElementById('creatorArtistSuggest');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'creatorArtistSuggest';
  box.className = 'creator-artist-suggest';
  box.hidden = true;
  box.setAttribute('role', 'listbox');
  document.body.appendChild(box);
  return box;
}

function closeCreatorArtistSuggest() {
  const box = document.getElementById('creatorArtistSuggest');
  if (box) box.hidden = true;
  creatorArtistItems = [];
}

function markCreatorArtistActive(index) {
  const box = creatorArtistBox();
  const buttons = [...box.querySelectorAll('button')];
  creatorArtistActive = Math.max(0, Math.min(index, buttons.length - 1));
  buttons.forEach((button, item) => {
    button.setAttribute('aria-selected', item === creatorArtistActive ? 'true' : 'false');
  });
}

// B11: Anima allows up to 2.2 (its model card asks for stronger weights than SDXL); other models stay at 1.8.
function creatorArtistWeightMax(kind) {
  return kind === 'anima' ? 2.2 : 1.8;
}

function creatorArtistWeight(value, kind) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0.5, Math.min(creatorArtistWeightMax(kind), Math.round(n * 10) / 10));
}

function loadCreatorArtists() {
  try {
    const saved = JSON.parse(localStorage.getItem(CREATOR_ARTIST_KEY) || '{}');
    for (const kind of CREATOR_ARTIST_KINDS) {
      creatorArtistPicks[kind] = (Array.isArray(saved[kind]) ? saved[kind] : [])
        .map(item => ({
          tag: String(item.tag || ''),
          name: String(item.name || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(),
          weight: creatorArtistWeight(item.weight, kind)
        }))
        .filter(item => /^[a-z0-9_]+$/.test(item.tag) && item.name)
        .slice(0, 6);
    }
  } catch {}
}

function saveCreatorArtists() {
  try { localStorage.setItem(CREATOR_ARTIST_KEY, JSON.stringify(creatorArtistPicks)); } catch {}
}

function renderCreatorArtistPicks() {
  const box = document.getElementById('creatorArtistPicks');
  const hint = document.getElementById('creatorArtistHint');
  const kind = state.creatorTab;
  if (hint) {
    const max = creatorArtistWeightMax(kind).toFixed(1);
    hint.textContent = kind === 'anima' ? `@작가 · 0.5–${max}` : `작가 문장 · 0.5–${max}`;
    hint.title = `변환 뒤에 붙습니다. − + 로 0.1씩, 기본 1.0, 범위 0.5~${max}.${kind === 'anima' ? ' Anima는 SDXL보다 높은 가중치가 필요해 상한이 2.2입니다.' : ''}`;
  }
  if (!box) return;
  box.replaceChildren();
  for (const pick of creatorArtistPicks[kind] || []) {
    const chip = document.createElement('span');
    chip.className = 'creator-artist-chip';
    const down = document.createElement('button');
    down.type = 'button';
    down.textContent = '−';
    down.title = '이 작가의 화풍을 0.1 약하게';
    down.addEventListener('click', () => stepCreatorArtistWeight(kind, pick.tag, -0.1));
    const name = document.createElement('strong');
    name.textContent = pick.name;
    const weight = document.createElement('b');
    weight.className = 'creator-artist-weight';
    weight.textContent = creatorArtistWeight(pick.weight, kind).toFixed(1);
    const up = document.createElement('button');
    up.type = 'button';
    up.textContent = '+';
    up.title = '이 작가의 화풍을 0.1 강하게';
    up.addEventListener('click', () => stepCreatorArtistWeight(kind, pick.tag, 0.1));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '이 작가를 뺍니다';
    remove.addEventListener('click', () => {
      creatorArtistPicks[kind] = (creatorArtistPicks[kind] || []).filter(item => item.tag !== pick.tag);
      saveCreatorArtists();
      renderCreatorArtistPicks();
    });
    chip.append(down, name, weight, up, remove);
    box.append(chip);
  }
}

function stepCreatorArtistWeight(kind, tag, delta) {
  const pick = (creatorArtistPicks[kind] || []).find(item => item.tag === tag);
  if (!pick) return;
  pick.weight = creatorArtistWeight((Number(pick.weight) || 1) + delta, kind);
  saveCreatorArtists();
  renderCreatorArtistPicks();
}

function syncCreatorArtistBar() {
  const bar = document.getElementById('creatorArtistBar');
  if (bar) bar.hidden = !CREATOR_ARTIST_KINDS.includes(state.creatorTab);
  closeCreatorArtistSuggest();
  closeCreatorTagSuggest();
  closeCreatorStyleSuggest();
  renderCreatorArtistPicks();
  renderCreatorStylePicks();
  renderCreatorTagPicks();
}

function withCreatorArtists(prompt, kind) {
  if (!window.PromptExtractor || typeof PromptExtractor.appendArtists !== 'function') return String(prompt || '');
  return PromptExtractor.appendArtists(prompt, creatorArtistPicks[kind] || [], kind);
}

const CREATOR_TAG_KEY = 'gemma-studio-creator-tags';
const creatorTagPicks = { real: [], anima: [], qwen: [], moss: [], ming: [] };
let creatorTagTimer = 0;
let creatorTagSeq = 0;
let creatorTagItems = [];
let creatorTagActive = 0;
let creatorTagInflight = false;

function creatorTagBox() {
  let box = document.getElementById('creatorTagSuggest');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'creatorTagSuggest';
  box.className = 'creator-artist-suggest';
  box.hidden = true;
  box.setAttribute('role', 'listbox');
  document.body.appendChild(box);
  return box;
}

function closeCreatorTagSuggest() {
  const box = document.getElementById('creatorTagSuggest');
  if (box) box.hidden = true;
  creatorTagItems = [];
}

function markCreatorTagActive(index) {
  const box = creatorTagBox();
  const buttons = [...box.querySelectorAll('button')];
  creatorTagActive = Math.max(0, Math.min(index, buttons.length - 1));
  buttons.forEach((button, item) => {
    button.setAttribute('aria-selected', item === creatorTagActive ? 'true' : 'false');
  });
}

function loadCreatorTags() {
  try {
    const saved = JSON.parse(localStorage.getItem(CREATOR_TAG_KEY) || '{}');
    for (const kind of CREATOR_ARTIST_KINDS) {
      creatorTagPicks[kind] = (Array.isArray(saved[kind]) ? saved[kind] : [])
        .map(item => ({
          tag: String(item.tag || ''),
          name: String(item.name || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(),
          category: Number(item.category)
        }))
        .filter(item => /^[a-z0-9_()]+$/.test(item.tag) && item.name && [0, 3, 5].includes(item.category))
        .slice(0, 8);
    }
  } catch {}
}

function saveCreatorTags() {
  try { localStorage.setItem(CREATOR_TAG_KEY, JSON.stringify(creatorTagPicks)); } catch {}
}

function renderCreatorTagPicks() {
  const box = document.getElementById('creatorTagPicks');
  const hint = document.getElementById('creatorTagHint');
  const kind = state.creatorTab;
  if (hint) {
    hint.textContent = kind === 'anima' ? '태그' : '태그 문장';
    hint.title = kind === 'anima'
      ? '변환 뒤에 단부루 표기로 붙습니다. 작가, 화풍, 캐릭터는 제외합니다.'
      : '변환 뒤에 영어 설명으로 붙습니다. 작가, 화풍, 캐릭터는 제외합니다.';
  }
  if (!box) return;
  box.replaceChildren();
  const labels = { 0: '일반', 3: '작품', 5: '메타' };
  for (const pick of creatorTagPicks[kind] || []) {
    const chip = document.createElement('span');
    chip.className = 'creator-artist-chip creator-tag-chip';
    const name = document.createElement('strong');
    name.textContent = pick.name;
    const kindLabel = document.createElement('small');
    kindLabel.textContent = labels[pick.category] || '';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '이 태그를 뺍니다';
    remove.addEventListener('click', () => {
      creatorTagPicks[kind] = (creatorTagPicks[kind] || []).filter(item => item.tag !== pick.tag);
      saveCreatorTags();
      renderCreatorTagPicks();
    });
    chip.append(name, kindLabel, remove);
    box.append(chip);
  }
}

function withCreatorTags(prompt, kind) {
  if (!window.PromptExtractor || typeof PromptExtractor.appendTags !== 'function') return String(prompt || '');
  return PromptExtractor.appendTags(prompt, creatorTagPicks[kind] || [], kind);
}

function creatorRsSegments(text) {
  return String(text || '').split(/\s*[;；]\s*/).map(part => part.trim()).filter(Boolean);
}

function creatorRsReady(options) {
  if (!options || options.useRsSampler !== true) return false;
  if (options.kind !== 'anima' && options.kind !== 'moss') return false;
  const count = creatorRsSegments(options.prompt).length;
  return count >= 2 && count <= 6;
}

function creatorRsLivePrompt(kind) {
  if (kind === 'moss') return creatorInputValue('creatorMossPrompt');
  if (elements.creatorAnimaMode.value === 'random') return currentAnimaRandomPrompt();
  return creatorInputValue('creatorAnimaPrompt');
}

function creatorRsSplitLabel(text, random) {
  const raw = String(text || '');
  const parts = creatorRsSegments(raw);
  const randomNote = random ? ' 전체 태그 랜덤은 뽑힌 태그를 사용합니다. 텍스트 → 이미지에서 나누세요.' : '';
  if (!raw.trim()) return `프롬프트가 비어 있습니다. 다음 인물 ; 넣기로 칸을 나누세요.${randomNote}`;
  if (parts.length === 1 && !/[;；]/.test(raw)) {
    const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length >= 2 && lines.length <= 6) return `세미콜론은 없고 줄이 ${lines.length}개입니다. 줄바꿈을 ; 로 누르면 ${lines.length}명이 됩니다.${randomNote}`;
    if (lines.length > 6) return `줄이 ${lines.length}개입니다. 6명까지만 나눌 수 있습니다.${randomNote}`;
    return `한 덩어리입니다. 인물 사이에 ; 를 넣어야 2명 이상으로 나뉩니다.${randomNote}`;
  }
  if (parts.length < 2) return `인물이 1명입니다. 2명부터 생성됩니다.${randomNote}`;
  if (parts.length > 6) return `${parts.length}명입니다. 6명까지만 생성됩니다.${randomNote}`;
  const brief = parts.map((part, index) => `${index + 1} ${part.replace(/\s+/g, ' ').slice(0, 28)}`).join(' · ');
  return `${parts.length}명 · 왼쪽부터 ${brief}`;
}

function creatorRsSummary(kind) {
  const parts = creatorRsSegments(creatorRsLivePrompt(kind));
  const count = parts.length >= 2 && parts.length <= 6 ? `${parts.length}명` : (parts.length > 6 ? `${parts.length}명 · 초과` : '인물 구분 없음');
  const commonId = kind === 'moss' ? 'creatorMossRsCommon' : 'creatorAnimaRsCommon';
  const common = creatorInputValue(commonId).trim().replace(/\s+/g, ' ');
  return common ? `${count} · ${common.slice(0, 36)}` : `${count} · 공통 장면 없음`;
}

function refreshCreatorRsSplit() {
  const anima = document.getElementById('creatorAnimaRsSplit');
  if (anima) anima.textContent = creatorRsSplitLabel(creatorRsLivePrompt('anima'), elements.creatorAnimaMode.value === 'random');
  const moss = document.getElementById('creatorMossRsSplit');
  if (moss) moss.textContent = creatorRsSplitLabel(creatorRsLivePrompt('moss'), false);
  const animaSummary = document.getElementById('creatorAnimaRsSummary');
  if (animaSummary && !animaSummary.hidden) animaSummary.textContent = creatorRsSummary('anima');
  const mossSummary = document.getElementById('creatorMossRsSummary');
  if (mossSummary && !mossSummary.hidden) mossSummary.textContent = creatorRsSummary('moss');
}

function creatorRsEditField(kind) {
  if (kind === 'anima' && elements.creatorAnimaMode.value === 'random') {
    showToast('전체 태그 랜덤은 뽑힌 태그를 사용합니다. 텍스트 → 이미지에서 인물을 나누세요.');
    return null;
  }
  const field = document.getElementById(kind === 'moss' ? 'creatorMossPrompt' : 'creatorAnimaPrompt');
  if (!field) {
    showToast('프롬프트 칸을 찾지 못했습니다.');
    return null;
  }
  return field;
}

function writeCreatorRsField(field, value, caret) {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
  const pos = Number.isFinite(caret) ? caret : field.value.length;
  try { field.setSelectionRange(pos, pos); } catch {}
  refreshCreatorRsSplit();
}

function insertCreatorRsSeparator(kind) {
  const field = creatorRsEditField(kind);
  if (!field) return;
  const value = field.value || '';
  const start = field.selectionStart ?? value.length;
  const end = field.selectionEnd ?? start;
  const before = value.slice(0, start);
  if (/[;；]\s*$/.test(before)) {
    showToast('커서 앞에 이미 인물 구분이 있습니다.');
    field.focus();
    return;
  }
  const sep = '; ';
  writeCreatorRsField(field, before + sep + value.slice(end), start + sep.length);
}

function joinCreatorRsLines(kind) {
  const field = creatorRsEditField(kind);
  if (!field) return;
  const value = field.value || '';
  if (/[;；]/.test(value)) {
    showToast('이미 세미콜론으로 나뉘어 있습니다.');
    return;
  }
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) {
    showToast('나눌 줄이 2개 이상이어야 합니다.');
    return;
  }
  if (lines.length > 6) {
    showToast(`줄이 ${lines.length}개입니다. 6명까지만 넣을 수 있습니다.`);
    return;
  }
  const joined = lines.join('; ');
  writeCreatorRsField(field, joined, joined.length);
  showToast(`${lines.length}명을 세미콜론으로 나눴습니다.`);
}

function appendCreatorRsCharacter(kind) {
  const field = creatorRsEditField(kind);
  if (!field) return;
  const tag = String(document.getElementById('gs2SelectedTag')?.textContent || '').trim();
  if (!tag) {
    showToast('캐릭터 외형에서 캐릭터를 먼저 선택하세요.');
    return;
  }
  const parts = creatorRsSegments(field.value);
  const tokens = parts.flatMap(part => part.split(',').map(item => item.trim()));
  if (parts.includes(tag) || tokens.includes(tag)) {
    showToast('이 캐릭터는 이미 인물 칸에 있습니다.');
    return;
  }
  const current = String(field.value || '').trim().replace(/[;；]\s*$/, '').trim();
  const next = current ? `${current}; ${tag}` : tag;
  writeCreatorRsField(field, next, next.length);
  showToast('선택한 캐릭터를 다음 인물로 붙였습니다.');
}

function applyCreatorRsAutoLines(options) {
  if (!options || options.useRsSampler !== true) return;
  const autoId = options.kind === 'anima' ? 'creatorAnimaRsAutoLines' : options.kind === 'moss' ? 'creatorMossRsAutoLines' : '';
  if (!autoId || !creatorChecked(autoId)) return;
  if (options.kind === 'anima' && elements.creatorAnimaMode.value === 'random') return;
  const prompt = String(options.prompt || '');
  if (/[;；]/.test(prompt)) return;
  const lines = prompt.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 6) return;
  const joined = lines.join('; ');
  options.prompt = joined;
  const field = document.getElementById(options.kind === 'moss' ? 'creatorMossPrompt' : 'creatorAnimaPrompt');
  if (field && field.value !== joined) {
    delete field.dataset.mirroredWords;
    delete field.dataset.mirroredProfile;
    delete field.dataset.mirroredContext;
    delete field.dataset.mirroredAutoScores;
    creatorFormSilentDepth += 1;
    try {
      field.value = joined;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
      creatorFormSilentDepth -= 1;
    }
  }
  refreshCreatorRsSplit();
}

function creatorRsPlainPart(text, fallback) {
  const plain = String(text || '').trim().replace(/[;；]/g, ',');
  return plain || String(fallback || '').trim();
}

function stampCreatorShared(options, apply) {
  const targetCommon = creatorRsReady(options);
  const before = String(targetCommon ? options.rsCommonPrompt || '' : options.prompt || '');
  const next = apply(before, options.kind);
  if (!next || next === before.trim()) return;
  if (targetCommon) {
    options.rsCommonPrompt = next;
    const field = document.getElementById(options.kind === 'moss' ? 'creatorMossRsCommon' : 'creatorAnimaRsCommon');
    if (field && field.value.trim() !== next.trim()) {
      field.value = next;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  options.prompt = next;
  const current = state.promptConversions?.[options.kind];
  if (current && (current.prompt === before || current.prompt === before.trim())) {
    current.prompt = next;
    savePromptConversions();
    renderPromptInspector();
  }
}

function stampCreatorTags(options) {
  if (!options || !CREATOR_ARTIST_KINDS.includes(options.kind)) return;
  stampCreatorShared(options, withCreatorTags);
}

const CREATOR_STYLE_KEY = 'gemma-studio-creator-styles';
const creatorStylePicks = { real: [], anima: [], qwen: [], moss: [], ming: [] };
let creatorStyleTimer = 0;
let creatorStyleSeq = 0;
let creatorStyleItems = [];
let creatorStyleActive = 0;
let creatorStyleInflight = false;

function creatorStyleBox() {
  let box = document.getElementById('creatorStyleSuggest');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'creatorStyleSuggest';
  box.className = 'creator-artist-suggest';
  box.hidden = true;
  box.setAttribute('role', 'listbox');
  document.body.appendChild(box);
  return box;
}

function closeCreatorStyleSuggest() {
  const box = document.getElementById('creatorStyleSuggest');
  if (box) box.hidden = true;
  creatorStyleItems = [];
}

function markCreatorStyleActive(index) {
  const box = creatorStyleBox();
  const buttons = [...box.querySelectorAll('button')];
  creatorStyleActive = Math.max(0, Math.min(index, buttons.length - 1));
  buttons.forEach((button, item) => {
    button.setAttribute('aria-selected', item === creatorStyleActive ? 'true' : 'false');
  });
}

function loadCreatorStyles() {
  try {
    const saved = JSON.parse(localStorage.getItem(CREATOR_STYLE_KEY) || '{}');
    for (const kind of CREATOR_ARTIST_KINDS) {
      creatorStylePicks[kind] = (Array.isArray(saved[kind]) ? saved[kind] : [])
        .map(item => ({
          tag: String(item.tag || ''),
          name: String(item.name || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim(),
          weight: creatorArtistWeight(item.weight, kind)
        }))
        .filter(item => /^[a-z0-9_()]+$/.test(item.tag) && item.name)
        .slice(0, 4);
    }
  } catch {}
}

function saveCreatorStyles() {
  try { localStorage.setItem(CREATOR_STYLE_KEY, JSON.stringify(creatorStylePicks)); } catch {}
}

function renderCreatorStylePicks() {
  const box = document.getElementById('creatorStylePicks');
  const hint = document.getElementById('creatorStyleHint');
  const kind = state.creatorTab;
  if (hint) {
    const max = creatorArtistWeightMax(kind).toFixed(1);
    hint.textContent = kind === 'anima' ? `작품·시리즈 태그 · 0.5–${max}` : `작품·시리즈 문장 · 0.5–${max}`;
    hint.title = `변환 뒤에 붙습니다. − + 로 0.1씩, 기본 1.0, 범위 0.5~${max}.`;
  }
  if (!box) return;
  box.replaceChildren();
  for (const pick of creatorStylePicks[kind] || []) {
    const chip = document.createElement('span');
    chip.className = 'creator-artist-chip creator-style-chip';
    const down = document.createElement('button');
    down.type = 'button';
    down.textContent = '−';
    down.title = '이 작품·시리즈를 0.1 약하게';
    down.addEventListener('click', () => stepCreatorStyleWeight(kind, pick.tag, -0.1));
    const name = document.createElement('strong');
    name.textContent = pick.name;
    const weight = document.createElement('b');
    weight.className = 'creator-artist-weight';
    weight.textContent = creatorArtistWeight(pick.weight, kind).toFixed(1);
    const up = document.createElement('button');
    up.type = 'button';
    up.textContent = '+';
    up.title = '이 작품·시리즈를 0.1 강하게';
    up.addEventListener('click', () => stepCreatorStyleWeight(kind, pick.tag, 0.1));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '이 작품·시리즈를 뺍니다';
    remove.addEventListener('click', () => {
      creatorStylePicks[kind] = (creatorStylePicks[kind] || []).filter(item => item.tag !== pick.tag);
      saveCreatorStyles();
      renderCreatorStylePicks();
    });
    chip.append(down, name, weight, up, remove);
    box.append(chip);
  }
}

function stepCreatorStyleWeight(kind, tag, delta) {
  const pick = (creatorStylePicks[kind] || []).find(item => item.tag === tag);
  if (!pick) return;
  pick.weight = creatorArtistWeight((Number(pick.weight) || 1) + delta, kind);
  saveCreatorStyles();
  renderCreatorStylePicks();
}

function withCreatorStyles(prompt, kind) {
  if (!window.PromptExtractor || typeof PromptExtractor.appendStyles !== 'function') return String(prompt || '');
  return PromptExtractor.appendStyles(prompt, creatorStylePicks[kind] || [], kind);
}

function creatorSnapRefCountTag() {
  const tag = creatorInputValue('creatorAnimaSnapRefCount');
  return ['2girls', '2boys', '1boy, 1girl'].includes(tag) ? tag : '';
}

function creatorPromptHasTokens(prompt, tag) {
  const tokens = new Set(String(prompt || '').toLowerCase().split(/[\s,]+/).map(part => part.replace(/^\(+|:[\d.]+\)?$/g, '').replace(/\)+$/g, '')).filter(Boolean));
  return tag.split(',').map(part => part.trim().toLowerCase()).every(part => tokens.has(part));
}

function withSnapRefCount(prompt, tag) {
  const text = String(prompt || '').trim();
  if (!tag || creatorPromptHasTokens(text, tag)) return text;
  return text ? `${text}, ${tag}` : tag;
}

function stampCreatorSnapRefCount(options) {
  if (!options || options.kind !== 'anima' || options.useSnapRef !== true) return;
  const tag = creatorSnapRefCountTag();
  if (!tag) return;
  if (options.useRsSampler === true) {
    options.rsCommonPrompt = withSnapRefCount(options.rsCommonPrompt, tag);
    return;
  }
  const before = String(options.prompt || '');
  const next = withSnapRefCount(before, tag);
  if (!next || next === before.trim()) return;
  options.prompt = next;
  const current = state.promptConversions?.[options.kind];
  if (current && (current.prompt === before || current.prompt === before.trim())) {
    current.prompt = next;
    savePromptConversions();
    renderPromptInspector();
  }
}

function stampCreatorStyles(options) {
  if (!options || !CREATOR_ARTIST_KINDS.includes(options.kind)) return;
  stampCreatorShared(options, withCreatorStyles);
}

function showCreatorStyleSuggest(field, rows, opts = {}) {
  const box = creatorStyleBox();
  box.replaceChildren();
  if (!rows.length) {
    closeCreatorStyleSuggest();
    return;
  }
  if (opts && opts.title) {
    const head = document.createElement('div');
    head.className = 'creator-suggest-head';
    head.textContent = opts.title;
    box.append(head);
  }
  creatorStyleItems = rows;
  rows.forEach((row, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    const name = document.createElement('strong');
    name.textContent = row.name;
    const count = document.createElement('small');
    count.textContent = [row.categoryLabel, row.ko, row.count ? Number(row.count).toLocaleString('ko-KR') : ''].filter(Boolean).join(' · ');
    button.append(name, count);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('mouseenter', () => markCreatorStyleActive(index));
    button.addEventListener('click', () => addCreatorStyle(row));
    box.append(button);
  });
  markCreatorStyleActive(0);
  const rect = field.getBoundingClientRect();
  const width = Math.min(420, Math.max(240, rect.width));
  box.style.width = width + 'px';
  box.hidden = false;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  box.style.left = left + 'px';
  const height = box.offsetHeight || 0;
  const below = rect.bottom + 4;
  box.style.top = (below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below) + 'px';
}

function addCreatorStyle(row) {
  const kind = state.creatorTab;
  const input = document.getElementById('creatorStyleQuery');
  if (!CREATOR_ARTIST_KINDS.includes(kind) || !row?.tag || !row.name) return;
  const picks = creatorStylePicks[kind] || [];
  if (!picks.some(item => item.tag === row.tag)) {
    if (picks.length >= 4) {
      showToast('작품·시리즈는 최대 4개까지 고를 수 있습니다.');
    } else {
      picks.push({ tag: row.tag, name: row.name, weight: 1 });
      creatorStylePicks[kind] = picks;
      saveCreatorStyles();
      renderCreatorStylePicks();
    }
  }
  closeCreatorStyleSuggest();
  if (input) {
    input.value = '';
    input.focus();
  }
}

async function creatorSearchV2(kind, raw, seq) {
  if (!window.gemma || typeof window.gemma.searchDanbooruTagsV2 !== 'function') return { rows: [], status: 'missing', providers: [] };
  const requestId = `${kind}-${seq}-${Date.now()}`;
  const result = await window.gemma.searchDanbooruTagsV2({
    version: 2,
    requestId,
    kind,
    query: raw,
    mode: 'on-miss'
  });
  const providers = Array.isArray(result && result.providers) ? result.providers : [];
  if (!result || result.requestId !== requestId || result.kind !== kind || result.query !== raw) return { rows: [], status: 'stale', providers };
  const status = String(result.status || '');
  if (status !== 'ok') return { rows: [], status, providers };
  const rows = (result.items || []).filter(item => item && item.canonicalTag).map(item => ({
    tag: item.canonicalTag,
    name: item.label || String(item.canonicalTag).replace(/_/g, ' '),
    category: item.category,
    count: item.postCount || 0
  }));
  return { rows, status, providers };
}

async function runCreatorStyleSearch(field, seq) {
  if (!window.PromptExtractor || seq !== creatorStyleSeq) return;
  const tabAtStart = state.creatorTab;
  const raw = String(field.value || '').trim();
  const openBox = document.getElementById('creatorStyleSuggest');
  if (!raw && openBox && !openBox.hidden) return;
  const query = raw ? PromptExtractor.tagQuery(field.value) : '';
  const noticeSearch = status => {
    if (typeof showToast !== 'function') return;
    const text = status === 'empty' ? '검색 결과 없음' : status === 'structure' ? '검색 응답 형식 오류' : (status === 'unavailable' || status === 'error') ? '검색 출처 오류' : status === 'unmapped' ? '미등록' : '';
    if (text) showToast(text);
  };
  if (raw && window.gemma && typeof window.gemma.searchDanbooruTagsV2 === 'function') {
    creatorStyleInflight = true;
    let found = { rows: [], status: '' };
    try { found = await creatorSearchV2('work', raw, seq); } catch { found = { rows: [], status: 'error' }; }
    if (seq === creatorStyleSeq) creatorStyleInflight = false;
    if (seq !== creatorStyleSeq || document.activeElement !== field || found.status === 'stale' || found.status === 'cancelled' || state.creatorTab !== tabAtStart) return;
    if (!String(field.value || '').trim() && openBox && !openBox.hidden) return;
    if (found.status !== 'ok') {
      noticeSearch(found.status);
      return;
    }
    const picked = new Set((creatorStylePicks[state.creatorTab] || []).map(item => item.tag));
    const usable = (found.rows || []).filter(row => row && row.category === 3 && /^[a-z0-9_().\/-]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, 12);
    showCreatorStyleSuggest(field, usable);
    return;
  }
  if ((raw && !query) || !window.gemma || typeof window.gemma.searchDanbooruStyles !== 'function') {
    closeCreatorStyleSuggest();
    return;
  }
  creatorStyleInflight = true;
  let rows = [];
  try {
    rows = await window.gemma.searchDanbooruStyles(raw ? query : '');
  } catch {
    rows = [];
  }
  if (seq === creatorStyleSeq) creatorStyleInflight = false;
  if (seq !== creatorStyleSeq || document.activeElement !== field) return;
  const picked = new Set((creatorStylePicks[state.creatorTab] || []).map(item => item.tag));
  const maxRows = raw ? 12 : 30;
  const usable = (Array.isArray(rows) ? rows : []).filter(row => row && /^[a-z0-9_().\/-]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, maxRows);
  showCreatorStyleSuggest(field, usable, { title: raw ? '' : '인기 작품·시리즈 순 TOP 30' });
}

function scheduleCreatorStyleSearch(field, delay = 250) {
  clearTimeout(creatorStyleTimer);
  const seq = ++creatorStyleSeq;
  if (delay <= 0) {
    runCreatorStyleSearch(field, seq);
    return;
  }
  creatorStyleTimer = setTimeout(() => runCreatorStyleSearch(field, seq), delay);
}

function onCreatorStyleKeydown(field, event) {
  if (event.isComposing) return;
  const box = document.getElementById('creatorStyleSuggest');
  const open = box && !box.hidden && creatorStyleItems.length;
  if (!open) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    markCreatorStyleActive(creatorStyleActive + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const row = creatorStyleItems[creatorStyleActive];
    if (row) addCreatorStyle(row);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeCreatorStyleSuggest();
  }
}

function showCreatorTagSuggest(field, rows, opts = {}) {
  const box = creatorTagBox();
  box.replaceChildren();
  if (!rows.length) {
    closeCreatorTagSuggest();
    return;
  }
  if (opts && opts.title) {
    const head = document.createElement('div');
    head.className = 'creator-suggest-head';
    head.textContent = opts.title;
    box.append(head);
  }
  creatorTagItems = rows;
  rows.forEach((row, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    const name = document.createElement('strong');
    name.textContent = row.name;
    const count = document.createElement('small');
    count.textContent = [row.categoryLabel, row.ko, row.count ? Number(row.count).toLocaleString('ko-KR') : ''].filter(Boolean).join(' · ');
    button.append(name, count);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('mouseenter', () => markCreatorTagActive(index));
    button.addEventListener('click', () => addCreatorTag(row));
    box.append(button);
  });
  markCreatorTagActive(0);
  const rect = field.getBoundingClientRect();
  const width = Math.min(420, Math.max(240, rect.width));
  box.style.width = width + 'px';
  box.hidden = false;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  box.style.left = left + 'px';
  const height = box.offsetHeight || 0;
  const below = rect.bottom + 4;
  box.style.top = (below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below) + 'px';
}

function addCreatorTag(row) {
  const kind = state.creatorTab;
  const input = document.getElementById('creatorTagQuery');
  if (!CREATOR_ARTIST_KINDS.includes(kind) || !row?.tag || !row.name) return;
  const picks = creatorTagPicks[kind] || [];
  if (!picks.some(item => item.tag === row.tag)) {
    if (picks.length >= 8) {
      showToast('태그는 최대 8개까지 고를 수 있습니다.');
    } else {
      picks.push({ tag: row.tag, name: row.name, category: Number(row.category) });
      creatorTagPicks[kind] = picks;
      saveCreatorTags();
      renderCreatorTagPicks();
    }
  }
  closeCreatorTagSuggest();
  if (input) {
    input.value = '';
    input.focus();
  }
}

async function runCreatorTagSearch(field, seq) {
  if (!window.PromptExtractor || seq !== creatorTagSeq) return;
  const tabAtStart = state.creatorTab;
  const raw = String(field.value || '').trim();
  const openBox = document.getElementById('creatorTagSuggest');
  if (!raw && openBox && !openBox.hidden) return;
  const query = raw ? PromptExtractor.tagQuery(field.value) : '';
  const noticeSearch = status => {
    if (typeof showToast !== 'function') return;
    const text = status === 'empty' ? '검색 결과 없음' : status === 'structure' ? '검색 응답 형식 오류' : (status === 'unavailable' || status === 'error') ? '검색 출처 오류' : status === 'unmapped' ? '미등록' : '';
    if (text) showToast(text);
  };
  if (raw && window.gemma && typeof window.gemma.searchDanbooruTagsV2 === 'function') {
    creatorTagInflight = true;
    let found = { rows: [], status: '' };
    try { found = await creatorSearchV2('general', raw, seq); } catch { found = { rows: [], status: 'error' }; }
    if (seq === creatorTagSeq) creatorTagInflight = false;
    if (seq !== creatorTagSeq || document.activeElement !== field || found.status === 'stale' || found.status === 'cancelled' || state.creatorTab !== tabAtStart) return;
    if (!String(field.value || '').trim() && openBox && !openBox.hidden) return;
    if (found.status !== 'ok') {
      noticeSearch(found.status);
      return;
    }
    const picked = new Set((creatorTagPicks[state.creatorTab] || []).map(item => item.tag));
    const usable = (found.rows || []).filter(row => row && row.category !== 4 && /^[a-z0-9_()]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, 8);
    showCreatorTagSuggest(field, usable);
    return;
  }
  if ((raw && !query) || !window.gemma || typeof window.gemma.searchDanbooruTags !== 'function') {
    closeCreatorTagSuggest();
    if (creatorTagInflight) {
      creatorTagInflight = false;
      window.gemma?.searchDanbooruTags?.('').catch(() => {});
    }
    return;
  }
  creatorTagInflight = true;
  let rows = [];
  try {
    rows = await window.gemma.searchDanbooruTags(raw ? query : '');
  } catch {
    rows = [];
  }
  if (seq === creatorTagSeq) creatorTagInflight = false;
  if (seq !== creatorTagSeq || document.activeElement !== field) return;
  const picked = new Set((creatorTagPicks[state.creatorTab] || []).map(item => item.tag));
  const maxRows = raw ? 8 : 30;
  const usable = (Array.isArray(rows) ? rows : []).filter(row => row && /^[a-z0-9_()]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, maxRows);
  showCreatorTagSuggest(field, usable, { title: raw ? '' : '인기 태그 순 TOP 30' });
}

function scheduleCreatorTagSearch(field, delay = 250) {
  clearTimeout(creatorTagTimer);
  const seq = ++creatorTagSeq;
  if (delay <= 0) {
    runCreatorTagSearch(field, seq);
    return;
  }
  creatorTagTimer = setTimeout(() => runCreatorTagSearch(field, seq), delay);
}

function onCreatorTagKeydown(field, event) {
  if (event.isComposing) return;
  const box = document.getElementById('creatorTagSuggest');
  const open = box && !box.hidden && creatorTagItems.length;
  if (!open) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    markCreatorTagActive(creatorTagActive + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const row = creatorTagItems[creatorTagActive];
    if (row) addCreatorTag(row);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeCreatorTagSuggest();
  }
}

function applyCreatorGenerationStamps(options) {
  if (!options || !window.PromptContract || typeof window.PromptContract.applyGenerationStamps !== 'function') {
    stampCreatorArtists(options);
    stampCreatorStyles(options);
    stampCreatorTags(options);
    stampCreatorSnapRefCount(options);
    return;
  }
  const kind = options.kind;
  const stamped = window.PromptContract.applyGenerationStamps(options, {
    artists: creatorArtistPicks[kind] || [],
    styles: creatorStylePicks[kind] || [],
    tags: creatorTagPicks[kind] || [],
    snapRefCount: creatorSnapRefCountTag()
  });
  const before = String(stamped.field === 'rsCommonPrompt' ? (options.rsCommonPrompt || '') : (options.prompt || ''));
  if (!stamped.text || stamped.text === before.trim()) return;
  if (stamped.field === 'rsCommonPrompt') {
    options.rsCommonPrompt = stamped.text;
    const field = document.getElementById(options.kind === 'moss' ? 'creatorMossRsCommon' : 'creatorAnimaRsCommon');
    if (field && field.value.trim() !== stamped.text.trim()) {
      field.value = stamped.text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  options.prompt = stamped.text;
  const current = state.promptConversions?.[options.kind];
  if (current && (current.prompt === before || current.prompt === before.trim())) {
    current.prompt = stamped.text;
    savePromptConversions();
    renderPromptInspector();
  }
}

function stampCreatorArtists(options) {
  if (!options || !CREATOR_ARTIST_KINDS.includes(options.kind)) return;
  stampCreatorShared(options, withCreatorArtists);
}

function showCreatorArtistSuggest(field, rows, opts = {}) {
  const box = creatorArtistBox();
  box.replaceChildren();
  if (!rows.length) {
    closeCreatorArtistSuggest();
    return;
  }
  if (opts && opts.title) {
    const head = document.createElement('div');
    head.className = 'creator-suggest-head';
    head.textContent = opts.title;
    box.append(head);
  }
  creatorArtistItems = rows;
  rows.forEach((row, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    const name = document.createElement('strong');
    name.textContent = row.name;
    const count = document.createElement('small');
    count.textContent = [row.categoryLabel, row.ko, row.count ? Number(row.count).toLocaleString('ko-KR') : ''].filter(Boolean).join(' · ');
    button.append(name, count);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('mouseenter', () => markCreatorArtistActive(index));
    button.addEventListener('click', () => addCreatorArtist(row));
    box.append(button);
  });
  markCreatorArtistActive(0);
  const rect = field.getBoundingClientRect();
  const width = Math.min(420, Math.max(240, rect.width));
  box.style.width = width + 'px';
  box.hidden = false;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  box.style.left = left + 'px';
  const height = box.offsetHeight || 0;
  const below = rect.bottom + 4;
  box.style.top = (below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below) + 'px';
}

function addCreatorArtist(row) {
  const kind = state.creatorTab;
  const input = document.getElementById('creatorArtistQuery');
  if (!CREATOR_ARTIST_KINDS.includes(kind) || !row?.tag || !row.name) return;
  const picks = creatorArtistPicks[kind] || [];
  if (!picks.some(item => item.tag === row.tag)) {
    if (picks.length >= 6) {
      showToast('작가는 최대 6명까지 고를 수 있습니다.');
    } else {
      picks.push({ tag: row.tag, name: row.name, weight: 1 });
      creatorArtistPicks[kind] = picks;
      saveCreatorArtists();
      renderCreatorArtistPicks();
    }
  }
  closeCreatorArtistSuggest();
  if (input) {
    input.value = '';
    input.focus();
  }
}

function applyCreatorEmphasis(textarea, delta) {
  if (!textarea || !window.PromptExtractor) return;
  const value = textarea.value;
  let start = textarea.selectionStart ?? 0;
  let end = textarea.selectionEnd ?? start;
  if (start === end) {
    const token = PromptExtractor.emphasisBounds(value, start);
    start = token.start;
    end = token.end;
  } else {
    while (start < end && /\s/.test(value[start])) start += 1;
    while (end > start && /\s/.test(value[end - 1])) end -= 1;
  }
  const selected = value.slice(start, end);
  if (!selected.trim()) return;
  const next = PromptExtractor.adjustEmphasis(selected, delta);
  if (!next || next === selected) return;
  textarea.focus();
  textarea.setRangeText(next, start, end, 'end');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

async function runCreatorArtistSearch(field, seq) {
  if (!window.PromptExtractor || seq !== creatorArtistSeq) return;
  const tabAtStart = state.creatorTab;
  const raw = String(field.value || '').trim();
  const openBox = document.getElementById('creatorArtistSuggest');
  if (!raw && openBox && !openBox.hidden) return;
  const query = raw ? PromptExtractor.artistQuery('anima', field.value) : '';
  const noticeSearch = status => {
    if (typeof showToast !== 'function') return;
    const text = status === 'empty' ? '검색 결과 없음' : status === 'structure' ? '검색 응답 형식 오류' : (status === 'unavailable' || status === 'error') ? '검색 출처 오류' : status === 'unmapped' ? '미등록' : '';
    if (text) showToast(text);
  };
  if (raw && window.gemma && typeof window.gemma.searchDanbooruTagsV2 === 'function') {
    creatorArtistInflight = true;
    let found = { rows: [], status: '' };
    try { found = await creatorSearchV2('artist', raw, seq); } catch { found = { rows: [], status: 'error' }; }
    if (seq === creatorArtistSeq) creatorArtistInflight = false;
    if (seq !== creatorArtistSeq || document.activeElement !== field || found.status === 'stale' || found.status === 'cancelled' || state.creatorTab !== tabAtStart) return;
    if (!String(field.value || '').trim() && openBox && !openBox.hidden) return;
    if (found.status !== 'ok') {
      noticeSearch(found.status);
      return;
    }
    const picked = new Set((creatorArtistPicks[state.creatorTab] || []).map(item => item.tag));
    const usable = (found.rows || []).filter(row => row && row.category === 1 && /^[a-z0-9_().\/-]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, 12);
    showCreatorArtistSuggest(field, usable);
    return;
  }
  if ((raw && !query) || !window.gemma || typeof window.gemma.searchDanbooruArtists !== 'function') {
    closeCreatorArtistSuggest();
    return;
  }
  creatorArtistInflight = true;
  let rows = [];
  try {
    rows = await window.gemma.searchDanbooruArtists(raw ? query : '');
  } catch {
    rows = [];
  }
  if (seq === creatorArtistSeq) creatorArtistInflight = false;
  if (seq !== creatorArtistSeq || document.activeElement !== field) return;
  const picked = new Set((creatorArtistPicks[state.creatorTab] || []).map(item => item.tag));
  const maxRows = raw ? 12 : 30;
  const usable = (Array.isArray(rows) ? rows : []).filter(row => row && /^[a-z0-9_().\/-]+$/.test(String(row.tag || '')) && row.name && !picked.has(row.tag)).slice(0, maxRows);
  showCreatorArtistSuggest(field, usable, { title: raw ? '' : '인기 작가 순 TOP 30' });
}

function scheduleCreatorArtistSearch(field, delay = 250) {
  clearTimeout(creatorArtistTimer);
  const seq = ++creatorArtistSeq;
  if (delay <= 0) {
    runCreatorArtistSearch(field, seq);
    return;
  }
  creatorArtistTimer = setTimeout(() => runCreatorArtistSearch(field, seq), delay);
}

function onCreatorArtistKeydown(field, event) {
  if (event.isComposing) return;
  const box = document.getElementById('creatorArtistSuggest');
  const open = box && !box.hidden && creatorArtistItems.length;
  if (!open) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    markCreatorArtistActive(creatorArtistActive + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const row = creatorArtistItems[creatorArtistActive];
    if (row) addCreatorArtist(row);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeCreatorArtistSuggest();
  }
}

function closeCreatorWeightPopover() {
  const pop = document.getElementById('creatorWeightPopover');
  if (pop) pop.hidden = true;
  creatorWeightField = null;
}

function ensureCreatorWeightPopover() {
  let pop = document.getElementById('creatorWeightPopover');
  if (pop) return pop;
  pop = document.createElement('div');
  pop.id = 'creatorWeightPopover';
  pop.className = 'creator-weight-popover';
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '프롬프트 가중치');
  const phrase = document.createElement('strong');
  phrase.className = 'creator-weight-phrase';
  const row = document.createElement('div');
  row.className = 'creator-weight-row';
  const down = document.createElement('button');
  down.type = 'button';
  down.dataset.emphasis = '-0.1';
  down.textContent = '−';
  down.title = '0.1 약하게';
  const value = document.createElement('span');
  value.className = 'creator-weight-value';
  value.textContent = '1.0';
  const up = document.createElement('button');
  up.type = 'button';
  up.dataset.emphasis = '0.1';
  up.textContent = '+';
  up.title = '0.1 강하게';
  const searchBtn = document.createElement('button');
  searchBtn.type = 'button';
  searchBtn.className = 'creator-weight-search-btn';
  searchBtn.dataset.weightSearch = '1';
  searchBtn.title = '이 문구로 프롬프트·태그 통합 검색창을 엽니다.';
  const svgNs = 'http://www.w3.org/2000/svg';
  const searchIcon = document.createElementNS(svgNs, 'svg');
  searchIcon.setAttribute('viewBox', '0 0 24 24');
  searchIcon.setAttribute('aria-hidden', 'true');
  const lensCircle = document.createElementNS(svgNs, 'circle');
  lensCircle.setAttribute('cx', '10.5');
  lensCircle.setAttribute('cy', '10.5');
  lensCircle.setAttribute('r', '6.5');
  const handlePath = document.createElementNS(svgNs, 'path');
  handlePath.setAttribute('d', 'm15.5 15.5 4.5 4.5');
  searchIcon.append(lensCircle, handlePath);
  const searchBtnText = document.createElement('span');
  searchBtnText.textContent = '태그 검색';
  searchBtn.append(searchIcon, searchBtnText);
  const note = document.createElement('small');
  note.textContent = '0.5–1.8 · 1.0이면 괄호를 풉니다';
  row.append(down, value, up, searchBtn);
  pop.append(phrase, row, note);
  document.body.appendChild(pop);
  pop.addEventListener('mousedown', event => event.preventDefault());
  pop.addEventListener('click', event => {
    const searchTrigger = event.target.closest('[data-weight-search]');
    if (searchTrigger && creatorWeightField) {
      const target = creatorWeightField;
      closeCreatorWeightPopover();
      window.GemmaPromptSearch?.openForField?.(target, { trigger: 'weight-popover' });
      return;
    }
    const button = event.target.closest('[data-emphasis]');
    if (!button || !creatorWeightField) return;
    applyCreatorEmphasis(creatorWeightField, Number(button.dataset.emphasis));
    const token = PromptExtractor.emphasisBounds(creatorWeightField.value, creatorWeightField.selectionStart || 0);
    if (token.text) creatorWeightField.setSelectionRange(token.start, token.end);
    refreshCreatorWeightPopover();
  });
  document.addEventListener('mousedown', event => {
    if (!pop || pop.hidden) return;
    if (pop.contains(event.target) || event.target === creatorWeightField) return;
    closeCreatorWeightPopover();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeCreatorWeightPopover();
  });
  return pop;
}

function refreshCreatorWeightPopover() {
  const pop = document.getElementById('creatorWeightPopover');
  const field = creatorWeightField;
  if (!pop || !field || !window.PromptExtractor) return;
  const token = PromptExtractor.emphasisBounds(field.value, field.selectionStart || 0);
  if (!String(token.text || '').trim()) {
    closeCreatorWeightPopover();
    return;
  }
  field.setSelectionRange(token.start, token.end);
  pop.querySelector('.creator-weight-phrase').textContent = PromptExtractor.emphasisPhrase(token.text);
  const weight = PromptExtractor.emphasisWeight(token.text);
  pop.querySelector('.creator-weight-value').textContent = weight.toFixed(1);
}

let creatorBooruAcCtrl = null;

function renderBooruDbStatusButton(info = null, check = null) {
  const btn = document.getElementById('creatorBooruDbUpdateBtn');
  if (!btn) return;
  const rows = Number(info?.rowCount) || 0;
  const ver = info?.versionDate ? ` · ${info.versionDate}` : '';
  const hasFull = info?.dbSource === 'hdiffusion-local';
  const countLabel = rows >= 1000 ? `${Math.round(rows / 1000)}K` : `${rows}`;
  btn.textContent = hasFull ? `DB ${countLabel}` : 'DB 받기';
  const avail = Boolean(check?.ok && check.updateAvailable);
  btn.classList.toggle('has-update', avail);
  const srcDesc = hasFull
    ? `Danbooru 전체 태그 DB ${rows.toLocaleString('ko-KR')}개${ver} (Apache-2.0)`
    : `기본 로컬 태그 ${rows.toLocaleString('ko-KR')}개 사용 중 (클릭해 Danbooru 155K 전체 DB 받기)`;
  const fullHelp = avail && check?.latestDate
    ? `${srcDesc}\n최신 스냅샷(${check.latestDate}) 업데이트 가능 — 클릭해 갱신하세요.`
    : srcDesc;
  btn.setAttribute('data-hover-help-title', 'Danbooru 공개 태그 DB');
  btn.setAttribute('data-hover-help', fullHelp);
  btn.removeAttribute('title');
}

function openCreatorPromptWeight(field, event) {
  if (creatorBooruAcCtrl) creatorBooruAcCtrl.close();
  if (!field || !window.PromptExtractor) return;
  const caret = field.selectionStart ?? 0;
  const token = PromptExtractor.emphasisBounds(field.value, caret);
  if (!String(token.text || '').trim()) return;
  field.setSelectionRange(token.start, token.end);
  creatorWeightField = field;
  const pop = ensureCreatorWeightPopover();
  pop.hidden = false;
  refreshCreatorWeightPopover();
  const rect = typeof pop.getBoundingClientRect === 'function' ? pop.getBoundingClientRect() : null;
  const width = Math.max(pop.offsetWidth || 0, Math.ceil(rect?.width || 0)) || 290;
  const height = Math.max(pop.offsetHeight || 0, Math.ceil(rect?.height || 0)) || 92;
  const rawX = Number(event?.clientX || 16);
  const rawY = Number(event?.clientY || 16);
  const left = Math.max(8, Math.min(rawX, window.innerWidth - width - 8));
  const preferTop = rawY + 12 + height <= window.innerHeight - 8 ? rawY + 12 : Math.max(8, rawY - height - 10);
  const top = Math.max(8, Math.min(preferTop, window.innerHeight - height - 8));
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

function ensureCreatorPromptContextMenu() {
  const menu = document.getElementById('creatorPromptContextMenu');
  if (!menu || menu.dataset.bound === '1') return menu;
  menu.dataset.bound = '1';
  menu.addEventListener('click', async event => {
    const btn = event.target.closest('[data-prompt-ctx]');
    if (!btn) return;
    const action = btn.dataset.promptCtx;
    const target = menu._targetField;
    menu.hidden = true;
    if (!target) return;
    const start = Number.isInteger(menu._selStart) ? menu._selStart : (target.selectionStart ?? 0);
    const end = Number.isInteger(menu._selEnd) ? menu._selEnd : (target.selectionEnd ?? start);
    if (action === 'search') {
      try { target.setSelectionRange(start, end); } catch {}
      window.GemmaPromptSearch?.openForField?.(target, { trigger: 'context-menu', selStart: start, selEnd: end });
      return;
    }
    const selectedText = target.value.slice(start, end);
    if (action === 'copy') {
      await copyPromptString(selectedText || target.value, selectedText ? '선택 문구' : '프롬프트');
      target.focus();
      return;
    }
    if (target.disabled || target.readOnly) return;
    if (action === 'cut') {
      if (!selectedText) { showToast('잘라낼 영역을 먼저 선택해 주세요.'); return; }
      await copyPromptString(selectedText, '선택 문구');
      target.setRangeText('', start, end, 'end');
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.focus();
      return;
    }
    if (action === 'paste') {
      try {
        const clip = String(await readPromptClipboardString() ?? '');
        if (!clip) { showToast('붙여넣을 내용이 클립보드에 없습니다.'); return; }
        target.setRangeText(clip, start, end, 'end');
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        target.focus();
      } catch (err) {
        showToast(`붙여넣기 실패: ${err?.message || err}`);
      }
    }
  });
  document.addEventListener('mousedown', event => {
    if (!menu.hidden && !menu.contains(event.target)) menu.hidden = true;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) menu.hidden = true;
  });
  return menu;
}

function bindCreatorPromptWeight() {
  const fields = new Set();
  document.querySelectorAll('.creator-prompt-assist').forEach(assist => {
    const field = creatorPromptTextarea(assist.parentElement);
    if (field) fields.add(field);
  });
  ['creatorTextVideoPrompt', 'creatorImageVideoPrompt', 'creatorAnimaNegative', 'creatorMossNegative', 'creatorQwenNegative', 'fineNegativePrompt', 'creatorMingNegative'].forEach(id => {
    const field = document.getElementById(id);
    if (field) fields.add(field);
  });
  ensureCreatorPromptContextMenu();
  const bindContextMenuOnly = document.getElementById('promptInput');
  if (bindContextMenuOnly && bindContextMenuOnly.dataset.promptMenu !== '1') {
    bindContextMenuOnly.dataset.promptMenu = '1';
    bindContextMenuOnly.addEventListener('dblclick', event => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        window.GemmaPromptSearch?.openForField?.(bindContextMenuOnly, { trigger: 'ctrl-dblclick' });
      }
    });
    bindContextMenuOnly.addEventListener('contextmenu', event => {
      const menu = ensureCreatorPromptContextMenu();
      if (!menu) return;
      event.preventDefault();
      const s = bindContextMenuOnly.selectionStart ?? 0;
      const e = bindContextMenuOnly.selectionEnd ?? s;
      menu._targetField = bindContextMenuOnly;
      menu._selStart = s;
      menu._selEnd = e;
      const extracted = window.PromptContract?.extractSearchQuery?.(bindContextMenuOnly.value, s, e, { preferCaretToken: true });
      const searchBtn = document.getElementById('creatorPromptCtxSearch');
      if (searchBtn) {
        const preview = extracted?.query ? extracted.query.slice(0, 24) : '';
        searchBtn.textContent = preview ? `"${preview}" 태그 검색` : '선택 문구 태그 검색';
      }
      menu.hidden = false;
      menu.style.left = `${Math.min(event.clientX, window.innerWidth - 210)}px`;
      menu.style.top = `${Math.min(event.clientY, window.innerHeight - 170)}px`;
    });
  }
  fields.forEach(field => {
    if (field.dataset.weightClick === '1') return;
    field.dataset.weightClick = '1';
    if (!field.title) field.title = '더블클릭: 가중치/검색 · Ctrl+더블클릭: 통합 검색 즉시 열기 · 우클릭: 메뉴';
    field.addEventListener('dblclick', event => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        closeCreatorWeightPopover();
        window.GemmaPromptSearch?.openForField?.(field, { trigger: 'ctrl-dblclick' });
        return;
      }
      const point = { clientX: event.clientX, clientY: event.clientY };
      setTimeout(() => openCreatorPromptWeight(field, point), 0);
    });
    field.addEventListener('contextmenu', event => {
      const menu = ensureCreatorPromptContextMenu();
      if (!menu) return;
      event.preventDefault();
      closeCreatorWeightPopover();
      const s = field.selectionStart ?? 0;
      const e = field.selectionEnd ?? s;
      menu._targetField = field;
      menu._selStart = s;
      menu._selEnd = e;
      const extracted = window.PromptContract?.extractSearchQuery?.(field.value, s, e, { preferCaretToken: true });
      const searchBtn = document.getElementById('creatorPromptCtxSearch');
      if (searchBtn) {
        const preview = extracted?.query ? extracted.query.slice(0, 24) : '';
        searchBtn.textContent = preview ? `"${preview}" 태그 검색` : '선택 문구 태그 검색';
      }
      menu.hidden = false;
      menu.style.left = `${Math.min(event.clientX, window.innerWidth - 210)}px`;
      menu.style.top = `${Math.min(event.clientY, window.innerHeight - 170)}px`;
    });
  });
  ensureCreatorWeightPopover();
}

async function copyPromptString(rawText, label = '프롬프트') {
  const text = String(rawText ?? '');
  if (!text.trim()) {
    showToast('복사할 내용이 없습니다.');
    return false;
  }
  try {
    if (window.gemma && typeof window.gemma.copyPromptText === 'function' && text.length <= 20000) {
      await window.gemma.copyPromptText(text);
    } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error('클립보드를 사용할 수 없습니다.');
    }
    showToast(`${label}를 복사했습니다.`);
    return true;
  } catch (error) {
    showToast(`복사 실패: ${error?.message || error}`);
    return false;
  }
}

async function readPromptClipboardString() {
  if (window.gemma && typeof window.gemma.readClipboardText === 'function') {
    const text = await window.gemma.readClipboardText();
    if (typeof text === 'string') return text;
  }
  if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
    return await navigator.clipboard.readText();
  }
  throw new Error('클립보드를 읽을 수 없습니다.');
}

function makePromptMiniActionBtn(act, label, title, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'creator-prompt-mini-btn';
  if (btn.dataset) btn.dataset.promptAct = act;
  btn.textContent = label;
  btn.title = title;
  btn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    onClick(event);
  });
  return btn;
}

function buildPromptActionButtons(getField) {
  const copyBtn = makePromptMiniActionBtn('copy', '복사', '입력창 내용을 클립보드에 복사합니다.', () => {
    const field = getField();
    if (field) copyPromptString(field.value);
  });
  const pasteBtn = makePromptMiniActionBtn('paste', '붙여넣기', '클립보드 내용을 현재 커서/선택 위치에 붙여넣습니다.', async () => {
    const field = getField();
    if (!field || field.disabled || field.readOnly) return;
    try {
      const clip = String(await readPromptClipboardString() ?? '');
      if (!clip) {
        showToast('붙여넣을 내용이 클립보드에 없습니다.');
        return;
      }
      const start = typeof field.selectionStart === 'number' ? field.selectionStart : field.value.length;
      const end = typeof field.selectionEnd === 'number' ? field.selectionEnd : field.value.length;
      if (typeof field.setRangeText === 'function') {
        field.setRangeText(clip, start, end, 'end');
      } else {
        field.value = field.value.slice(0, start) + clip + field.value.slice(end);
      }
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.focus();
      showToast('클립보드 내용을 붙여넣었습니다.');
    } catch (error) {
      showToast(`붙여넣기 실패: ${error?.message || error}`);
    }
  });
  const deleteBtn = makePromptMiniActionBtn('delete', '삭제', '입력창 내용을 모두 비웁니다.', () => {
    const field = getField();
    if (!field || field.disabled || field.readOnly) return;
    if (!field.value) {
      field.focus();
      showToast('지울 내용이 없습니다.');
      return;
    }
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    field.focus();
    showToast('입력 내용을 지웠습니다.');
  });
  return [copyBtn, pasteBtn, deleteBtn];
}

function extractCpiBlockText(block) {
  if (!block) return '';
  const meta = block.querySelector('#cpiMeta');
  if (meta) {
    return [...meta.children]
      .map(row => {
        const dt = row.querySelector('dt')?.textContent?.trim() || '';
        const dd = row.querySelector('dd')?.textContent?.trim() || '';
        return dt && dd ? `${dt}: ${dd}` : (dd || dt);
      })
      .filter(Boolean)
      .join('\n');
  }
  const pre = block.querySelector('pre');
  return pre ? String(pre.textContent || '') : '';
}

function bindCreatorPromptFieldTools() {
  document.querySelectorAll('#creatorPage label.creator-field, .creator-studio label.creator-field').forEach(fieldLabel => {
    if (fieldLabel.dataset.promptToolsBound === '1') return;
    const textarea = fieldLabel.querySelector('textarea:not(.creator-source-keep-text)');
    if (!textarea) return;
    fieldLabel.dataset.promptToolsBound = '1';
    const buttons = buildPromptActionButtons(() => textarea);
    const existingAssist = fieldLabel.querySelector(':scope > .creator-prompt-assist');
    if (existingAssist) {
      existingAssist.prepend(...buttons);
    } else {
      const toolbar = document.createElement('div');
      toolbar.className = 'creator-prompt-tools';
      toolbar.append(...buttons);
      const titleSpan = fieldLabel.querySelector(':scope > span:first-child');
      if (titleSpan && titleSpan.nextSibling) fieldLabel.insertBefore(toolbar, titleSpan.nextSibling);
      else fieldLabel.append(toolbar);
    }
  });

  document.querySelectorAll('#creatorPromptInspector .cpi-block, #gs2Panel .cpi-block').forEach(block => {
    const heading = block.querySelector('h4');
    if (!heading || heading.querySelector('.cpi-block-copy-btn')) return;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'cpi-block-copy-btn';
    copyBtn.textContent = '복사';
    copyBtn.title = '이 영역 내용을 복사합니다.';
    copyBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      copyPromptString(extractCpiBlockText(block), '내용');
    });
    heading.append(copyBtn);
  });
}

function bindCreatorPromptAssist() {
  loadCreatorArtists();
  loadCreatorTags();
  loadCreatorStyles();
  syncCreatorArtistBar();
  const field = document.getElementById('creatorArtistQuery');
  if (field && field.dataset.artistAssist !== '1') {
    field.dataset.artistAssist = '1';
    field.addEventListener('input', () => scheduleCreatorArtistSearch(field));
    field.addEventListener('keydown', event => onCreatorArtistKeydown(field, event));
    field.addEventListener('focus', () => {
      closeCreatorTagSuggest();
      closeCreatorStyleSuggest();
      if (!field.value.trim()) scheduleCreatorArtistSearch(field, 0);
    });
    field.addEventListener('click', () => {
      const box = document.getElementById('creatorArtistSuggest');
      if (!field.value.trim() && (!box || box.hidden)) scheduleCreatorArtistSearch(field, 0);
    });
    field.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement !== field) closeCreatorArtistSuggest();
    }, 120));
  }
  const tagField = document.getElementById('creatorTagQuery');
  if (tagField && tagField.dataset.tagAssist !== '1') {
    tagField.dataset.tagAssist = '1';
    tagField.addEventListener('input', () => scheduleCreatorTagSearch(tagField));
    tagField.addEventListener('keydown', event => onCreatorTagKeydown(tagField, event));
    tagField.addEventListener('focus', () => {
      closeCreatorArtistSuggest();
      closeCreatorStyleSuggest();
      if (!tagField.value.trim()) scheduleCreatorTagSearch(tagField, 0);
    });
    tagField.addEventListener('click', () => {
      const box = document.getElementById('creatorTagSuggest');
      if (!tagField.value.trim() && (!box || box.hidden)) scheduleCreatorTagSearch(tagField, 0);
    });
    tagField.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement !== tagField) closeCreatorTagSuggest();
    }, 120));
  }
  const styleField = document.getElementById('creatorStyleQuery');
  if (styleField && styleField.dataset.styleAssist !== '1') {
    styleField.dataset.styleAssist = '1';
    styleField.addEventListener('input', () => scheduleCreatorStyleSearch(styleField));
    styleField.addEventListener('keydown', event => onCreatorStyleKeydown(styleField, event));
    styleField.addEventListener('focus', () => {
      closeCreatorArtistSuggest();
      closeCreatorTagSuggest();
      if (!styleField.value.trim()) scheduleCreatorStyleSearch(styleField, 0);
    });
    styleField.addEventListener('click', () => {
      const box = document.getElementById('creatorStyleSuggest');
      if (!styleField.value.trim() && (!box || box.hidden)) scheduleCreatorStyleSearch(styleField, 0);
    });
    styleField.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement !== styleField) closeCreatorStyleSuggest();
    }, 120));
  }
  document.querySelectorAll('[data-emphasis]').forEach(button => {
    if (button.dataset.emphasisBound === '1') return;
    button.dataset.emphasisBound = '1';
    button.addEventListener('click', () => {
      const field = creatorPromptTextarea(button.closest('label'));
      if (!field) return;
      applyCreatorEmphasis(field, Number(button.dataset.emphasis));
      if (creatorWeightField === field) refreshCreatorWeightPopover();
    });
  });
  bindCreatorPromptWeight();
  bindCreatorPromptFieldTools();
  window.addEventListener('resize', () => {
    closeCreatorArtistSuggest();
    closeCreatorTagSuggest();
    closeCreatorStyleSuggest();
  });
  document.querySelectorAll('.creator-form-panel').forEach(panel => {
    panel.addEventListener('scroll', () => {
      closeCreatorArtistSuggest();
      closeCreatorTagSuggest();
      closeCreatorStyleSuggest();
      closeCreatorWeightPopover();
    });
  });
}

function applyCreatorReferenceImage(kind, filePath) {
  const selected = String(filePath || '').trim();
  if (!selected) return false;
  const base = selected.split(/[\\/]/).pop();
  if (kind === 'qwen') {
    state.creatorQwenSourceImage = selected;
    const mode = document.getElementById('creatorQwenMode');
    if (mode) mode.value = 'image';
    syncQwenFields();
    setCreatorTab('qwen');
  } else {
    state.creatorRealSourceImage = selected;
    const mode = document.getElementById('creatorRealMode');
    if (mode) mode.value = kind === 'edit' ? 'edit' : 'reference';
    const name = document.getElementById('creatorRealSourceName');
    if (name) name.textContent = base;
    syncCreatorImageModeFields('real');
    setCreatorTab('real');
  }
  saveCreatorForm();
  return true;
}

function syncCreatorImageModeFields(kind) {
  if (kind === 'real') {
    const randomMode = elements.creatorRealMode.value === 'random';
    document.getElementById('creatorRealRandomPanel').hidden = !randomMode;
    document.getElementById('creatorRealTextPromptField').hidden = randomMode;
    const realMemo = document.getElementById('creatorRealMemo')?.closest('.creator-memo');
    if (realMemo) realMemo.hidden = randomMode;
    if (randomMode) currentCreatorRandomPrompt('real');
    const imageMode = elements.creatorRealMode.value === 'reference';
    const inpaint = elements.creatorRealMode.value === 'inpaint';
    const edit = elements.creatorRealMode.value === 'edit';
    document.getElementById('fineEditPanel').hidden = !edit;
    document.getElementById('fineNegativePrompt').closest('label').hidden = randomMode || edit;
    elements.creatorRealSourceRow.hidden = !(imageMode || inpaint || edit);
    document.getElementById('fineUseReference').closest('label').hidden = randomMode || inpaint || edit;
    document.getElementById('creatorRealSampler').closest('label').hidden = inpaint || edit;
    document.getElementById('creatorRealScheduler').closest('label').hidden = inpaint || edit;
    document.getElementById('creatorRealRecommended').hidden = inpaint || edit;
    document.getElementById('creatorRealRecommendedNote').hidden = inpaint || edit;
    document.getElementById('fineReferenceStrengthField').hidden = !imageMode;
    document.getElementById('fineUseReference').checked = imageMode;
    document.getElementById('fineClearReference').disabled = !state.creatorRealSourceImage;
    elements.creatorRealModeBar.classList.toggle('image-mode', imageMode);
    syncCreatorSourcePreviews();
    FineV4Crop.render(imageMode);
    FineV4Inpaint.render(inpaint);
    elements.creatorRealSourceRow.querySelector('strong').textContent = edit || inpaint ? '원본 이미지' : '레퍼런스 이미지';
    syncRealRawConstraintUi();
    const realSamplerName = { euler: 'Euler', er_sde: 'ER-SDE', res_multistep: 'Res Multistep' }[creatorInputValue('creatorRealSampler')] || 'Euler';
    const realSchedulerName = { beta: 'Beta', simple: 'Simple', sgm_uniform: 'SGM Uniform', normal: 'Normal', linear_quadratic: 'Linear Quadratic' }[creatorInputValue('creatorRealScheduler')] || 'Simple';
    const realModelInfo = window.ModelPresets?.resolveModelKey?.('real', creatorModelSelection.real);
    const realVariant = realModelInfo?.baseModelKey === 'real:raw' ? 'Krea 2 Raw' : 'Krea 2 Turbo INT8';
    const realCfgValue = realModelInfo?.baseModelKey === 'real:raw' ? (creatorInputValue('creatorRealCfg') || '3.5') : (creatorInputValue('creatorRealCfg') === '0' ? '0' : '1');
    document.getElementById('creatorRealWorkflowNote').textContent = `${realVariant} · ${creatorInputValue('creatorRealSteps')}스텝 · CFG ${realCfgValue} · ${realSamplerName} + ${realSchedulerName} · LoRA 없음`;
    if (edit) {
      const editTask = creatorInputValue('fineEditTask') === 'general' ? 'general' : 'identity';
      const editPlace = creatorInputValue('fineEditPlacement');
      const editPlaceName = editPlace.startsWith('beside') ? '옆 배치' : editPlace.startsWith('bag') ? '특징만' : '학습 위치';
      const editLoraName = editTask === 'general' ? 'General Edit V2' : 'Identity Edit V2';
      const editNote = `Krea 2 · ${editLoraName} LoRA 1.0 · ${editPlaceName} · Euler + Simple · CFG ${realCfgValue} · ${realModelInfo?.baseModelKey === 'real:raw' ? '20~80스텝' : '8~12스텝'} · 2MP 이하`;
      document.getElementById('creatorRealWorkflowNote').textContent = `${editNote} · 단일 참조`;
      const editFoot = document.getElementById('fineEditFoot');
      if (editFoot) editFoot.textContent = editNote;
    }
    if (inpaint) document.getElementById('creatorRealWorkflowNote').textContent = 'Krea 2 · LanPaint · Euler + Normal · 마스크 밖 원본 유지';
    syncCreatorRealExtrasNote();
    syncCreatorSamplerRecommend();
    return;
  }
  const imageMode = elements.creatorAnimaMode.value === 'image';
  const nudeMode = elements.creatorAnimaMode.value === 'nude';
  const randomMode = elements.creatorAnimaMode.value === 'random';
  document.getElementById('creatorAnimaRandomPanel').hidden = !randomMode;
  if (randomMode) currentAnimaRandomPrompt();
  document.getElementById('creatorAnimaNegativeField').hidden = randomMode || nudeMode;
  document.getElementById('creatorAnimaMemoField').hidden = randomMode;
  elements.creatorAnimaTextPromptField.hidden = imageMode || randomMode || nudeMode;
  elements.creatorAnimaImagePromptField.hidden = !imageMode;
  document.getElementById('creatorAnimaNudePromptField').hidden = !nudeMode;
  document.getElementById('creatorAnimaNudeNote').hidden = !nudeMode;
  elements.creatorAnimaSourceRow.hidden = !(imageMode || nudeMode);
  elements.creatorAnimaDenoiseField.hidden = !imageMode;
  const animaDenoiseHint = document.getElementById('creatorAnimaDenoiseHint');
  if (animaDenoiseHint) animaDenoiseHint.hidden = !imageMode;
  const animaDenoisePresets = document.getElementById('creatorAnimaDenoisePresets');
  if (animaDenoisePresets) animaDenoisePresets.hidden = !imageMode;
  const animaSizeControls = document.getElementById('creatorAnimaImageSizeControls');
  if (animaSizeControls) animaSizeControls.hidden = !imageMode;
  const animaPanel = document.querySelector('[data-creator-panel="anima"]');
  const animaSettings = animaPanel.querySelector('.creator-image-settings-grid');
  const animaSwap = animaPanel.querySelector('.creator-swap-size');
  const animaBar = animaPanel.querySelector('.creator-settings-bar');
  const animaModels = animaPanel.querySelector('.creator-model-picker');
  if (animaSettings) animaSettings.hidden = nudeMode;
  if (animaBar) animaBar.hidden = nudeMode;
  if (animaSwap) animaSwap.hidden = nudeMode;
  if (animaModels) animaModels.hidden = nudeMode;
  document.getElementById('creatorAnimaSamplerNote').hidden = nudeMode;
  document.getElementById('creatorAnimaUserLora').hidden = nudeMode;
  elements.creatorAnimaModeBar.classList.toggle('image-mode', imageMode || nudeMode);
  syncCreatorSourcePreviews();
  renderCreatorFeatureTests();
  if (imageMode) {
    syncAnimaDenoiseUi();
    syncAnimaImageSizeInfo();
    if (state.creatorAnimaSourceImage && !state.creatorAnimaSourceMeta?.[state.creatorAnimaSourceImage]) {
      refreshAnimaSourceMeta(state.creatorAnimaSourceImage);
    }
  }
  if (state.creatorTab === 'anima') syncCreatorSamplerRecommend();
}

function creatorFileLabel(filePath) {
  return filePath ? filePath.split(/[\\/]/).pop() : '이미지 없음';
}

function applyCreatorFold(checkboxId, settingsId, foldId, summaryId, folded, summaryText) {
  const on = creatorChecked(checkboxId);
  const open = on && !folded;
  document.getElementById(checkboxId).setAttribute('aria-expanded', String(open));
  document.getElementById(settingsId).hidden = !open;
  const fold = document.getElementById(foldId);
  fold.hidden = !on;
  fold.textContent = folded ? '펼치기' : '접기';
  fold.setAttribute('aria-expanded', String(open));
  const summary = document.getElementById(summaryId);
  summary.hidden = !on || !folded;
  summary.textContent = summaryText;
}

function bindCreatorLocalPreview(previewId, nameId, clearId, filePath) {
  const preview = document.getElementById(previewId);
  const nameEl = document.getElementById(nameId);
  nameEl.textContent = filePath ? filePath.split(/[\\/]/).pop() : '이미지를 선택하지 않았습니다.';
  document.getElementById(clearId).disabled = !filePath;
  if (preview.dataset.sourcePath === filePath) return;
  preview.dataset.sourcePath = filePath;
  preview.hidden = !filePath;
  preview.onerror = () => { preview.hidden = true; nameEl.textContent = '이미지를 읽을 수 없습니다. 다시 선택해 주세요.'; };
  if (!filePath) {
    preview.removeAttribute('src');
    return;
  }
  const normalized = filePath.replace(/\\/g, '/');
  const encoded = normalized.split('/').map((part, index) => index === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)).join('/');
  preview.src = normalized.startsWith('//') ? `file:${encoded}` : `file:///${encoded}`;
}

function creatorCameraNumber(id, min, max, fallback) {
  const number = Number(creatorInputValue(id));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function creatorCameraAngleLabel(prefix = 'creatorAnimaCamera') {
  const azimuth = creatorCameraNumber(`${prefix}Azimuth`, -180, 180, 0);
  const elevation = creatorCameraNumber(`${prefix}Elevation`, -90, 90, 0);
  const distance = creatorCameraNumber(`${prefix}Distance`, 0, 1, 0.5);
  const wrapped = ((azimuth % 360) + 360) % 360;
  const signed = wrapped > 180 ? wrapped - 360 : wrapped;
  const near = (value, target) => Math.abs(value - target) <= 12;
  const side = near(signed, 0) ? '정면' : near(signed, 90) ? '오른쪽' : near(signed, -90) ? '왼쪽' : near(Math.abs(signed), 180) ? '뒤' : `좌우 ${Math.round(signed)}°`;
  const height = elevation > 12 ? `내려다봄 ${Math.round(elevation)}°` : elevation < -12 ? `올려다봄 ${Math.round(-elevation)}°` : '눈높이';
  const shot = distance < 0.2 ? '극근접' : distance < 0.4 ? '가까운 거리' : distance < 0.65 ? '중간 거리' : distance < 0.85 ? '먼 거리' : '원경';
  return `${side} · ${height} · ${shot}`;
}

function creatorWrapDegrees(value) {
  const wrapped = ((value + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

function creatorCameraProject(azimuth, elevation, distance) {
  const az = azimuth * Math.PI / 180;
  const el = elevation * Math.PI / 180;
  const reach = 28 + distance * 14;
  const x = Math.cos(el) * Math.sin(az);
  const y = Math.sin(el);
  const z = Math.cos(el) * Math.cos(az);
  const depth = 0.8 + 0.2 * z;
  return {
    x: 50 + x * reach * depth,
    y: 46 - y * reach * 0.7 + z * reach * 0.26,
    z,
    depth
  };
}

const creatorCameraControllers = {};

function syncCreatorCameraOrbit(prefix = 'creatorAnimaCamera') {
  const azimuth = creatorCameraNumber(`${prefix}Azimuth`, -180, 180, 0);
  const elevation = creatorCameraNumber(`${prefix}Elevation`, -90, 90, 0);
  const distance = creatorCameraNumber(`${prefix}Distance`, 0, 1, 0.5);
  const roll = creatorCameraNumber(`${prefix}Roll`, -45, 45, 0);
  const orbit = document.getElementById(`${prefix}Orbit`);
  const readout = document.getElementById(`${prefix}Readout`);
  if (!orbit || !readout) return;
  if (creatorCameraControllers[prefix]) {
    creatorCameraControllers[prefix].sync();
  }
  readout.textContent = creatorCameraAngleLabel(prefix);
  orbit.setAttribute('aria-valuenow', String(Math.round(azimuth)));
  orbit.setAttribute('aria-valuetext', readout.textContent);

  const preview = document.getElementById(`${prefix}TokenPreview`);
  if (!preview) return;
  const isAnima = prefix === 'creatorAnimaCamera';
  const enabled = isAnima
    ? creatorChecked('creatorAnimaUseCamera') && !(creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix')
    : creatorChecked('creatorMossUseCamera');
  const strength = creatorCameraNumber(`${prefix}Strength`, 0, 5, 1.2);
  const extra = String(creatorInputValue(`${prefix}Extra`) || '').trim();

  if (!enabled) {
    if (extra) {
      preview.textContent = `카메라 꺼짐 · 보조 태그: ${extra}`;
      preview.classList.add('is-active');
    } else {
      preview.textContent = '카메라 꺼짐 · 태그 없음';
      preview.classList.remove('is-active');
    }
    return;
  }

  if (isAnima && window.AnimaCameraAngle?.buildAnimaCameraPlan) {
    const loraStrength = creatorCameraNumber(`${prefix}Lora`, 0, 2, 0);
    const plan = window.AnimaCameraAngle.buildAnimaCameraPlan({
      cameraAzimuth: azimuth,
      cameraElevation: elevation,
      cameraDistance: distance,
      cameraRoll: roll,
      cameraStrength: strength,
      cameraLoraStrength: loraStrength,
      cameraExtra: extra,
      prompt: elements?.creatorAnimaPrompt?.value || '',
      negativePrompt: elements?.creatorAnimaNegative?.value || ''
    });
    if (!plan.enabled && !plan.viewpointPrompt) {
      preview.textContent = '시점 강도 0 · 시점 토큰을 추가하지 않습니다.';
      preview.classList.remove('is-active');
    } else if (!plan.enabled && plan.viewpointPrompt) {
      preview.textContent = `→ ${plan.viewpointPrompt}`;
      preview.classList.add('is-active');
    } else {
      const guardText = plan.negativeGuardApplied ? `네거티브 자동 보호(${plan.negativeGuardTags.join(', ')})` : '사용자 카메라 소품 요청 보존';
      preview.textContent = `→ ${plan.viewpointPrompt || '(없음)'} · ${guardText}`;
      preview.classList.add('is-active');
    }
  } else if (!isAnima && window.GemmaCameraStageUI?.buildMossCameraPreviewTags) {
    const tags = window.GemmaCameraStageUI.buildMossCameraPreviewTags({ azimuth, elevation, distance, roll }, strength, extra);
    if (tags) {
      preview.textContent = `→ ${tags}`;
      preview.classList.add('is-active');
    } else {
      preview.textContent = '시점 강도 0 · 시점 토큰을 추가하지 않습니다.';
      preview.classList.remove('is-active');
    }
  }
}

function setCreatorCameraAngle(azimuth, elevation, prefix = 'creatorAnimaCamera') {
  document.getElementById(`${prefix}Azimuth`).value = String(Math.round(Math.max(-180, Math.min(180, azimuth))));
  if (elevation !== undefined) document.getElementById(`${prefix}Elevation`).value = String(Math.round(Math.max(-90, Math.min(90, elevation))));
}



function animaSnapRefDuoPromptConflict(prompt) {
  const text = String(prompt || '');
  if (/\bsolo\b|혼자|한\s*명/i.test(text)) return true;
  const countTags = text.match(/\b(?:[1-9]\d*|multiple)(?:girls?|boys?|women|woman|men|man|people|person)\b/gi) || [];
  return countTags.length > 0 && countTags.every(tag => /^1\D/i.test(tag))
    && new Set(countTags.map(tag => tag.toLowerCase())).size === 1;
}

function isSameSnapRefSlot(a, b) {
  if (!a || !b) return false;
  const pathA = String(a.path || '').trim().toLowerCase();
  const pathB = String(b.path || '').trim().toLowerCase();
  if (pathA && pathA === pathB) return true;
  const metaMap = state.creatorAnimaSnapRefMixMeta || {};
  const shaA = String(a.sha256 || metaMap[a.path]?.sha256 || '').trim().toLowerCase();
  const shaB = String(b.sha256 || metaMap[b.path]?.sha256 || '').trim().toLowerCase();
  return Boolean(shaA && shaA === shaB);
}

function hasDuplicateSnapRefSlot(slots) {
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      if (isSameSnapRefSlot(slots[i], slots[j])) return true;
    }
  }
  return false;
}

function applySnapRefBlendWeights(ratioOrWeights) {
  const form = typeof creatorAnimaSnapRefV3Form === 'function' ? creatorAnimaSnapRefV3Form() : null;
  if (form && (form.legacy || form.twoCharacters || form.mode === 'style')) return false;
  const slots = state.creatorAnimaSnapRefReferences || [];
  const active = slots.filter(slot => slot.path && slot.strength > 0);
  const activeChars = active.filter(slot => (form?.mix ? slot.role : (form?.mode || slot.role)) !== 'style');
  if (active.length !== 2 || activeChars.length !== 2) return false;
  if (Array.isArray(ratioOrWeights) && ratioOrWeights.length === 2) {
    activeChars[0].strength = Math.max(0, Math.min(2, Math.round(Number(ratioOrWeights[0]) * 100) / 100));
    activeChars[1].strength = Math.max(0, Math.min(2, Math.round(Number(ratioOrWeights[1]) * 100) / 100));
  } else {
    const x = Math.max(0.1, Math.min(0.9, Math.round(Number(ratioOrWeights) * 100) / 100));
    activeChars[0].strength = x;
    activeChars[1].strength = Math.round((1 - x) * 100) / 100;
  }
  return true;
}

function renderAnimaSnapRefCardStatus() {
  const countEl = document.getElementById('creatorAnimaSnapRefMixCount');
  const guideEl = document.getElementById('creatorAnimaSnapRefMixGuide');
  const warningEl = document.getElementById('creatorAnimaSnapRefWarning');
  const clearBtn = document.getElementById('creatorAnimaSnapRefMixClear');
  const addBtn = document.getElementById('creatorAnimaSnapRefMixAdd');
  const blendBar = document.getElementById('creatorAnimaSnapRefBlendBar');
  const blendRange = document.getElementById('creatorAnimaSnapRefBlendRatio');
  const blendLabel = document.getElementById('creatorAnimaSnapRefBlendLabel');
  const form = creatorAnimaSnapRefV3Form();
  const slots = form.references || [];
  const active = slots.filter(slot => slot.strength > 0);
  const characters = active.filter(slot => slot.role !== 'style');
  if (countEl) countEl.textContent = `${slots.length}/8장 · 생성에 사용 ${active.length}장`;
  if (clearBtn) clearBtn.disabled = !slots.length;
  if (addBtn) addBtn.disabled = slots.length >= 8;
  if (guideEl) {
    const modeGuides = {
      cs: '캐릭터와 화풍: 인물 외형·화풍은 이미지가 담당합니다. 프롬프트에는 행동·표정·배경·구도를 적고, 각 이미지 강도(0~2, 0=제외)를 조절하세요.',
      char: '캐릭터만: 인물 외형은 이미지, 화풍은 프롬프트/모델이 담당합니다. 원하는 화풍·작가·장면을 프롬프트에 적고, 강도 0은 제외됩니다.',
      style: '화풍만: 화풍·질감은 이미지가 담당합니다. 인물·의상·장면을 프롬프트에 직접 적으세요 (두 캐릭터 미적용, 0=제외).',
      mix: 'Mix: 이미지마다 역할(Char/Style/C&S)을 선택합니다. 기본 강도는 1이며 0인 이미지는 생성에서 제외됩니다.'
    };
    guideEl.textContent = modeGuides[form.mode] || modeGuides.cs;
  }
  const showBlend = !form.legacy && !form.twoCharacters && form.mode !== 'style' && characters.length === 2 && active.length === 2;
  if (blendBar) {
    blendBar.hidden = !showBlend;
    if (showBlend) {
      const s1 = Number(characters[0].strength);
      const s2 = Number(characters[1].strength);
      const total = s1 + s2;
      const ratio = total > 0 ? Math.max(0.1, Math.min(0.9, Math.round((s1 / total) * 20) / 20)) : 0.5;
      if (blendRange) blendRange.value = String(ratio);
      if (blendLabel) blendLabel.textContent = `1번 ${s1.toFixed(2)} · 2번 ${s2.toFixed(2)}`;
    }
  }
  let warning = '';
  if (form.twoCharacters && (characters.length < 1 || characters.length > 2)) {
    warning = '두 캐릭터에는 활성 캐릭터 참조가 1~2장 필요합니다. Mix의 화풍 참조는 이 수에 포함되지 않습니다.';
  } else if (form.twoCharacters && characters.length === 2 && isSameSnapRefSlot(characters[0], characters[1])) {
    warning = '두 캐릭터에는 서로 다른 이미지를 선택해 주세요.';
  } else if (form.twoCharacters && animaSnapRefDuoPromptConflict(creatorInputValue('creatorAnimaPrompt'))) {
    warning = '두 캐릭터가 켜져 있지만 프롬프트에 한 명을 나타내는 표현이 있습니다. 인원 태그와 장면 설명을 확인하세요.';
  } else if (form.twoCharacters && characters.length === 1) {
    warning = '두 번째 캐릭터의 모습과 장면은 프롬프트에 적어 주세요.';
  } else if (hasDuplicateSnapRefSlot(active)) {
    warning = '동일한 참조 이미지가 중복 선택되어 있습니다.';
  }
  if (warningEl) {
    warningEl.textContent = warning;
    warningEl.hidden = !warning || form.legacy;
  }
}

function renderCreatorAnimaSnapRefMix() {
  const list = document.getElementById('creatorAnimaSnapRefMixList');
  if (!list) return;
  const form = creatorAnimaSnapRefV3Form();
  const slots = form.references || [];
  renderAnimaSnapRefCardStatus();
  const roleLabels = { char: '캐릭터 (Char)', style: '화풍 (Style)', cs: '캐릭터+화풍 (C&S)' };
  const existingById = new Map();
  for (const child of Array.from(list.children || [])) {
    if (child?.dataset?.slotId) existingById.set(child.dataset.slotId, child);
  }

  const createCard = (slotId) => {
    const card = document.createElement('div');
    card.draggable = true;
    card.dataset.slotId = slotId;
    card.ondragstart = event => {
      const idx = Number(card.dataset.mixIndex);
      animaSnapRefMixDraggedIndex = idx;
      event.dataTransfer.setData('application/x-gemma-snapmix-order', String(idx));
      event.dataTransfer.effectAllowed = 'move';
      card.classList.add('is-dragging');
    };
    card.ondragend = () => {
      animaSnapRefMixDraggedIndex = null;
      list.querySelectorAll('.is-dragging, .is-drop-target').forEach(el => el.classList.remove('is-dragging', 'is-drop-target'));
    };
    card.ondragover = event => {
      if (animaSnapRefMixDraggedIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      const idx = Number(card.dataset.mixIndex);
      list.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
      if (animaSnapRefMixDraggedIndex !== idx) card.classList.add('is-drop-target');
    };
    card.ondrop = event => {
      const fromText = event.dataTransfer?.getData('application/x-gemma-snapmix-order');
      const from = fromText !== '' ? Number(fromText) : animaSnapRefMixDraggedIndex;
      if (from == null || Number.isNaN(from)) return;
      event.preventDefault();
      event.stopPropagation();
      animaSnapRefMixDraggedIndex = null;
      moveAnimaSnapRefMixSlot(from, Number(card.dataset.mixIndex));
    };

    const top = document.createElement('div');
    top.className = 'creator-snapref-mix-card-top';
    const badge = document.createElement('span');
    const replaceBtn = document.createElement('button');
    replaceBtn.type = 'button';
    replaceBtn.textContent = '교체';
    replaceBtn.addEventListener('click', async () => {
      try {
        const selected = await window.gemma.pickCreatorImage();
        const curIdx = Number(card.dataset.mixIndex);
        const target = state.creatorAnimaSnapRefReferences.find(entry => entry.id === slotId) || state.creatorAnimaSnapRefReferences[curIdx];
        if (!selected || !target) return;
        target.path = selected;
        creatorConversionEpoch += 1;
        refreshAnimaSnapRefMixMeta([selected]);
        renderCreatorFeatureTests();
        saveCreatorForm();
        syncPromptConversionStatus();
      } catch (error) { showToast(error.message); }
    });
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = '삭제';
    removeBtn.addEventListener('click', event => {
      event.stopPropagation();
      removeAnimaSnapRefMixSlot(Number(card.dataset.mixIndex));
    });
    const actions = document.createElement('div');
    actions.className = 'creator-snapref-mix-move';
    actions.append(replaceBtn, removeBtn);
    top.append(badge, actions);

    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'creator-snapref-thumbnail-button';
    const img = document.createElement('img');
    img.className = 'creator-snapref-mix-thumb';
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    preview.append(img);
    preview.addEventListener('click', () => {
      if (typeof openCreatorLightbox === 'function') {
        const curPath = card.dataset.slotPath || '';
        openCreatorLightbox({ url: img.src, name: creatorFileLabel(curPath), isVideo: false });
      }
    });

    const nameEl = document.createElement('div');
    nameEl.className = 'creator-snapref-mix-name';

    const controls = document.createElement('div');
    controls.className = 'creator-snapref-mix-controls';

    const roleRow = document.createElement('div');
    roleRow.className = 'creator-snapref-mix-row';
    const roleLabel = document.createElement('span');
    roleLabel.textContent = '역할';
    const roleSelect = document.createElement('select');
    for (const [val, text] of [['char', 'Char (캐릭터)'], ['style', 'Style (화풍)'], ['cs', 'C&S (둘 다)']]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      roleSelect.appendChild(opt);
    }
    roleSelect.addEventListener('change', () => {
      const curIdx = Number(card.dataset.mixIndex);
      const target = state.creatorAnimaSnapRefReferences[curIdx];
      if (!target) return;
      target.role = roleSelect.value;
      creatorConversionEpoch += 1;
      renderCreatorFeatureTests();
      saveCreatorForm();
      if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    });
    roleRow.append(roleLabel, roleSelect);

    const strengthRow = document.createElement('div');
    strengthRow.className = 'creator-snapref-mix-row';
    const strengthLabel = document.createElement('span');
    const strengthWrap = document.createElement('div');
    strengthWrap.className = 'creator-snapref-mix-strength-wrap';
    const strengthRange = document.createElement('input');
    strengthRange.type = 'range';
    strengthRange.className = 'creator-snapref-strength-range';
    strengthRange.min = '0';
    strengthRange.max = '2';
    strengthRange.step = '0.05';
    const strengthInput = document.createElement('input');
    strengthInput.type = 'number';
    strengthInput.min = '0';
    strengthInput.max = '2';
    strengthInput.step = '0.05';
    const applyStrength = rawVal => {
      const curIdx = Number(card.dataset.mixIndex);
      const target = state.creatorAnimaSnapRefReferences[curIdx];
      if (!target) return;
      const wasActive = Number(target.strength) > 0;
      const parsed = Number(rawVal);
      const nextVal = Math.max(0, Math.min(2, Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 1));
      target.strength = nextVal;
      strengthRange.value = String(nextVal);
      if (document.activeElement !== strengthInput) strengthInput.value = String(nextVal);
      const nowActive = nextVal > 0;
      card.classList.toggle('is-inactive', !nowActive);
      strengthLabel.textContent = nowActive ? '강도 (0~2)' : '강도 (0=제외)';
      const roleNow = target.role || card.dataset.mixRole || 'cs';
      badge.textContent = `${curIdx + 1}번 · ${roleLabels[roleNow] || roleNow}${nowActive ? '' : ' (비활성)'}`;
      renderAnimaSnapRefCardStatus();
      if (wasActive !== nowActive) {
        creatorConversionEpoch += 1;
        if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
      }
      scheduleCreatorFormSave();
    };
    strengthRange.addEventListener('input', () => {
      strengthInput.value = strengthRange.value;
      applyStrength(strengthRange.value);
    });
    strengthRange.addEventListener('change', () => {
      renderAnimaSnapRefCardStatus();
      saveCreatorForm();
      if (typeof updateAnimaCompareSummary === 'function') updateAnimaCompareSummary();
    });
    strengthInput.addEventListener('input', () => {
      if (strengthInput.value.trim() === '') return;
      applyStrength(strengthInput.value);
    });
    strengthInput.addEventListener('change', () => {
      const curIdx = Number(card.dataset.mixIndex);
      strengthInput.value = String(state.creatorAnimaSnapRefReferences[curIdx]?.strength ?? strengthRange.value);
      renderAnimaSnapRefCardStatus();
      saveCreatorForm();
      if (typeof updateAnimaCompareSummary === 'function') updateAnimaCompareSummary();
    });
    strengthWrap.append(strengthRange, strengthInput);
    strengthRow.append(strengthLabel, strengthWrap);

    const moveRow = document.createElement('div');
    moveRow.className = 'creator-snapref-mix-row';
    const moveBtns = document.createElement('div');
    moveBtns.className = 'creator-snapref-mix-move';
    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.textContent = '◀';
    leftBtn.title = '앞으로 이동';
    leftBtn.addEventListener('click', () => {
      const curIdx = Number(card.dataset.mixIndex);
      moveAnimaSnapRefMixSlot(curIdx, curIdx - 1);
    });
    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.textContent = '▶';
    rightBtn.title = '뒤로 이동';
    rightBtn.addEventListener('click', () => {
      const curIdx = Number(card.dataset.mixIndex);
      moveAnimaSnapRefMixSlot(curIdx, curIdx + 1);
    });
    moveBtns.append(leftBtn, rightBtn);
    const dimTag = document.createElement('span');
    moveRow.append(moveBtns, dimTag);

    controls.append(roleRow, strengthRow, moveRow);
    card.append(top, preview, nameEl, controls);
    card._refs = { badge, replaceBtn, removeBtn, preview, img, nameEl, roleRow, roleSelect, strengthLabel, strengthRange, strengthInput, leftBtn, rightBtn, dimTag };
    return card;
  };

  const keptCards = [];
  const usedIds = new Set();
  slots.forEach((slot, index) => {
    const slotId = String(slot.id || `slot-${index}`);
    usedIds.add(slotId);
    let card = existingById.get(slotId);
    if (!card || !card._refs) {
      card = createCard(slotId);
    }
    const r = card._refs;
    const isInactive = Number(slot.strength) <= 0;
    card.className = `creator-snapref-mix-card${isInactive ? ' is-inactive' : ''}`;
    card.dataset.mixIndex = String(index);
    card.dataset.mixRole = slot.role;
    card.dataset.slotPath = slot.path;

    r.badge.className = `creator-snapref-mix-badge role-${slot.role}`;
    r.badge.textContent = `${index + 1}번 · ${roleLabels[slot.role] || slot.role}${isInactive ? ' (비활성)' : ''}`;
    r.replaceBtn.setAttribute('aria-label', `${index + 1}번 참조 이미지 교체`);
    r.removeBtn.setAttribute('aria-label', `${index + 1}번 참조 이미지 삭제`);
    r.preview.setAttribute('aria-label', `${index + 1}번 참조 이미지 확대`);

    const nextUrl = typeof mingPathToFileUrl === 'function' ? mingPathToFileUrl(slot.path) : `file:///${String(slot.path).replace(/\\/g, '/')}`;
    if (r.img.dataset.srcUrl !== nextUrl) {
      r.img.dataset.srcUrl = nextUrl;
      r.img.src = nextUrl;
    }

    r.nameEl.textContent = creatorFileLabel(slot.path);
    r.nameEl.title = slot.path;
    r.roleRow.hidden = !form.mix;
    r.roleSelect.setAttribute('aria-label', `${index + 1}번 슬롯 역할`);
    r.roleSelect.value = slot.role;

    r.strengthLabel.textContent = isInactive ? '강도 (0=제외)' : '강도 (0~2)';
    r.strengthRange.setAttribute('aria-label', `${index + 1}번 슬롯 강도 슬라이더`);
    if (document.activeElement !== r.strengthRange) r.strengthRange.value = String(slot.strength);
    r.strengthInput.setAttribute('aria-label', `${index + 1}번 슬롯 선형 강도`);
    if (document.activeElement !== r.strengthInput) r.strengthInput.value = String(slot.strength);

    r.leftBtn.disabled = index === 0;
    r.rightBtn.disabled = index === slots.length - 1;
    const metaInfo = state.creatorAnimaSnapRefMixMeta?.[slot.path];
    r.dimTag.textContent = metaInfo?.width && metaInfo?.height ? `${metaInfo.width}×${metaInfo.height}` : `#${index + 1}`;
    keptCards.push(card);
  });

  for (const child of Array.from(list.children || [])) {
    if (!usedIds.has(child?.dataset?.slotId)) child.remove();
  }
  keptCards.forEach((card, idx) => {
    const curAtIdx = list.children[idx];
    if (curAtIdx !== card) {
      list.insertBefore(card, curAtIdx || null);
    }
  });
}

function creatorAnimaPipeline(forSubmit = false) {
  const modeVal = elements.creatorAnimaMode.value;
  if (modeVal === 'nude') return { mode: 'fast', method: 'general', productionMode: 'fast', scale: 1.5, hiresDenoise: 0.15, face: false, eyes: false, upscale: false, hires: false, spectrum: false };
  const isActiveCheck = id => {
    const el = document.getElementById(id);
    return Boolean(el && el.checked && !el.disabled);
  };
  const activeSelectValue = (id, fallback) => {
    const el = document.getElementById(id);
    if (!el || el.disabled) return fallback;
    const opt = el.selectedOptions?.[0];
    if (opt && opt.disabled) return fallback;
    return el.value || fallback;
  };
  const qMode = creatorInputValue('creatorAnimaQualityMode') === 'detail' ? 'detail' : 'fast';
  const method = creatorInputValue('creatorAnimaQualityMethod') === 'dedicated' ? 'dedicated' : 'general';
  const scale = Number(activeSelectValue('creatorAnimaQualityScale', '1.5')) === 2 ? 2 : 1.5;
  const hdEl = document.getElementById('creatorAnimaHiresDenoise');
  const hdRaw = hdEl && !hdEl.disabled ? Number(hdEl.value) : 0.15;
  const hiresDenoise = Number.isFinite(hdRaw) ? Math.max(0.08, Math.min(0.30, hdRaw)) : 0.15;
  const detailOn = qMode === 'detail';
  const face = detailOn && isActiveCheck('creatorAnimaQualityFace');
  const eyes = detailOn && isActiveCheck('creatorAnimaQualityEyes') && (method !== 'dedicated' || face);
  const hires = detailOn && isActiveCheck('creatorAnimaQualityHires');
  const upscale = detailOn && !hires && isActiveCheck('creatorAnimaQualityUpscale');
  const spectrum = qMode === 'fast' && isActiveCheck('creatorAnimaSpectrum');
  const facePolicy = activeSelectValue('creatorAnimaQualityFacePolicy', 'auto');
  const scopeProfile = activeSelectValue('creatorAnimaQualityScopeProfile', 'fast_freq');
  const faceGuideSize = Number(activeSelectValue('creatorAnimaQualityFaceSize', '768')) === 512 ? 512 : 768;
  const faceMaxSize = faceGuideSize === 512 ? 768 : 1280;
  const multiFaceQuality = detailOn && isActiveCheck('creatorAnimaQualityMultiFace');
  return {
    mode: qMode,
    method,
    productionMode: detailOn ? method : 'fast',
    scale,
    hiresDenoise,
    face,
    eyes,
    upscale,
    hires,
    spectrum,
    facePolicy,
    scopeProfile,
    faceGuideSize,
    faceMaxSize,
    multiFaceQuality
  };
}

function applyCreatorAnimaQualityPreset(preset) {
  const modeEl = document.getElementById('creatorAnimaQualityMode');
  const methodEl = document.getElementById('creatorAnimaQualityMethod');
  const faceEl = document.getElementById('creatorAnimaQualityFace');
  const eyesEl = document.getElementById('creatorAnimaQualityEyes');
  const upEl = document.getElementById('creatorAnimaQualityUpscale');
  const hrEl = document.getElementById('creatorAnimaQualityHires');
  const specEl = document.getElementById('creatorAnimaSpectrum');
  if (!modeEl || !methodEl) return;
  if (preset === 'general' || preset === 'dedicated') {
    modeEl.value = 'detail';
    methodEl.value = preset;
    if (faceEl) faceEl.checked = true;
    if (eyesEl) eyesEl.checked = true;
    if (upEl) upEl.checked = true;
    if (hrEl) hrEl.checked = false;
    if (specEl) specEl.checked = false;
  } else {
    modeEl.value = 'fast';
    if (faceEl) faceEl.checked = false;
    if (eyesEl) eyesEl.checked = false;
    if (upEl) upEl.checked = false;
    if (hrEl) hrEl.checked = false;
  }
  syncCreatorAnimaQuality();
  if (state.creatorTab === 'anima') renderCreatorEstimates();
}

function syncCreatorAnimaQuality(capsOverride = null) {
  const panel = document.getElementById('creatorAnimaQualityPanel');
  if (!panel) return;
  const nudeMode = elements.creatorAnimaMode.value === 'nude';
  panel.hidden = nudeMode;
  const caps = capsOverride || creatorLastFeatureStatus?.animaQualityCaps || null;
  let q = creatorAnimaPipeline();
  const cameraBlocksDetail = elements.creatorAnimaMode.value === 'text'
    && creatorChecked('creatorAnimaUseCamera')
    && !(creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix');
  if (cameraBlocksDetail && q.mode === 'detail') {
    const modeEl = document.getElementById('creatorAnimaQualityMode');
    if (modeEl) modeEl.value = 'fast';
    q = creatorAnimaPipeline();
  }
  const detailOn = q.mode === 'detail';
  const dedicatedOn = detailOn && q.method === 'dedicated';

  // Sync production mode pill active states + readiness availability
  const genReady = caps ? Boolean(caps.generalFace || caps.generalUpscale) : true;
  const dedReady = caps ? Boolean(caps.dedicatedFace || caps.dedicatedUpscale) : true;
  document.querySelectorAll('#creatorAnimaQualityModeButtons [data-quality-preset]').forEach(btn => {
    const p = btn.dataset.qualityPreset;
    const isAct = (p === 'fast' && !detailOn) || (p === 'general' && detailOn && !dedicatedOn) || (p === 'dedicated' && dedicatedOn);
    btn.classList.toggle('is-active', isAct);
    if (p === 'general') btn.disabled = cameraBlocksDetail || (Boolean(caps && !genReady) && !detailOn);
    else if (p === 'dedicated') btn.disabled = cameraBlocksDetail || (Boolean(caps && !dedReady) && !dedicatedOn);
    else btn.disabled = false;
  });

  // Lancaster/Lanczos mutual exclusion with DETAIL without leaking inactive state across modes
  const postSel = document.getElementById('creatorAnimaPostprocess');
  if (postSel) {
    if (detailOn && postSel.value !== 'none') postSel.value = 'none';
    postSel.disabled = detailOn;
    postSel.title = detailOn ? 'DETAIL 모드에서는 AI 확대/HighRez가 출력 크기를 제어합니다.' : '';
  }

  // Toggle option visibility cleanly
  const detailOpts = document.getElementById('creatorAnimaDetailOptions');
  if (detailOpts) detailOpts.hidden = !detailOn;
  const hiresField = document.getElementById('creatorAnimaHiresDenoiseField');
  if (hiresField) hiresField.hidden = !(detailOn && q.hires);

  // Per-checkbox capability gating
  const faceEl = document.getElementById('creatorAnimaQualityFace');
  const eyesEl = document.getElementById('creatorAnimaQualityEyes');
  const upEl = document.getElementById('creatorAnimaQualityUpscale');
  const hrEl = document.getElementById('creatorAnimaQualityHires');
  const specEl = document.getElementById('creatorAnimaSpectrum');
  const modelNow = String(creatorModelSelection.anima || '').toLowerCase();
  const rawCfgNow = Number(creatorInputValue('creatorAnimaCfg'));
  const recNow = creatorUsesRecommendedSampler() && typeof creatorSamplerRecommendation === 'function'
    ? creatorSamplerRecommendation('anima', { kind: 'anima', mode: elements.creatorAnimaMode.value === 'image' ? 'image' : 'text', modelName: creatorModelSelection.anima })
    : null;
  const effectiveCfgNow = recNow && Number.isFinite(Number(recNow.cfg)) ? Number(recNow.cfg) : rawCfgNow;
  const turboNow = modelNow.includes('turbo') || (Number.isFinite(effectiveCfgNow) && effectiveCfgNow <= 1);
  if (faceEl) faceEl.disabled = !detailOn || Boolean(caps && !(dedicatedOn ? caps.dedicatedFace : caps.generalFace));
  if (eyesEl) eyesEl.disabled = !detailOn || (dedicatedOn && !q.face) || Boolean(caps && !(dedicatedOn ? caps.dedicatedFace : caps.generalEyes));
  if (upEl) upEl.disabled = !detailOn || q.hires || Boolean(caps && !(dedicatedOn ? caps.dedicatedUpscale : caps.generalUpscale));
  if (hrEl) hrEl.disabled = !detailOn || q.upscale || Boolean(caps && !caps.hires);
  if (specEl) {
    const blockedReason = detailOn || turboNow || elements.creatorAnimaMode.value !== 'text'
      || creatorChecked('creatorAnimaUseLoras') || creatorChecked('creatorAnimaUseSnapRef')
      || creatorChecked('creatorAnimaUseRsSampler') || creatorChecked('creatorAnimaUseCamera')
      || Boolean(caps && !caps.spectrum);
    if (blockedReason && specEl.checked) specEl.checked = false;
    specEl.disabled = blockedReason;
  }
  const facePolicyEl = document.getElementById('creatorAnimaQualityFacePolicy');
  if (facePolicyEl) {
    const freqOpt = facePolicyEl.querySelector('option[value="frequency_eye"]');
    const aesOpt = facePolicyEl.querySelector('option[value="aesthetic_refiner"]');
    if (freqOpt) freqOpt.disabled = !dedicatedOn;
    if (aesOpt) aesOpt.disabled = Boolean(caps && !caps.aestheticRefiner);
    const chosenOpt = facePolicyEl.selectedOptions?.[0];
    if (chosenOpt && chosenOpt.disabled) {
      facePolicyEl.value = 'auto';
      q = creatorAnimaPipeline();
    }
  }

  // Clear status + explicit refiner model disclosure
  const statusEl = document.getElementById('creatorAnimaQualityStatus');
  if (statusEl) {
    if (cameraBlocksDetail) {
      statusEl.textContent = 'Sphere Camera 사용 중에는 DETAIL/Spectrum을 사용할 수 없습니다 (FAST만 지원)';
    } else if (!caps) {
      statusEl.textContent = detailOn ? `${dedicatedOn ? 'DETAIL 전용' : 'DETAIL 일반'} 활성 · 노드 확인 중` : 'FAST 기본 생성 · 원본/Lanczos 1.5x';
    } else if (!detailOn) {
      const readinessParts = [];
      if (caps.dedicatedFace && caps.dedicatedUpscale) readinessParts.push('전용(LAKIS) 준비됨');
      if (caps.generalFace && caps.generalUpscale) readinessParts.push('DETAIL 일반 준비됨');
      if (!readinessParts.length) readinessParts.push('DETAIL 노드/가중치 미준비');
      statusEl.textContent = `FAST 기본 · ${readinessParts.join(' · ')}`;
    } else {
      const stages = [];
      if (q.face) stages.push(dedicatedOn ? 'LAKIS_DETAIL' : 'DetailerForEach');
      if (q.eyes) stages.push(dedicatedOn ? '눈 주파수' : '눈 확산');
      if (q.upscale) stages.push(dedicatedOn ? `LAKIS_SCOPE ${q.scale}x` : `USDU ${q.scale}x`);
      if (q.hires) stages.push(`HighRez ${q.scale}x`);
      const missing = [];
      if (q.face && !(dedicatedOn ? caps.dedicatedFace : caps.generalFace)) missing.push(dedicatedOn ? 'LAKIS_DETAIL/SAM3' : 'DetailerForEach/SAM3');
      if (q.upscale && !(dedicatedOn ? caps.dedicatedUpscale : caps.generalUpscale)) missing.push(dedicatedOn ? 'LAKIS_SCOPE/RealESRGAN' : 'UltimateSDUpscale/RealESRGAN');
      statusEl.textContent = missing.length
        ? `미준비: ${missing.join(', ')} (생성 시 FAST로 대체하지 않음)`
        : !stages.length
          ? `${dedicatedOn ? 'DETAIL 전용' : 'DETAIL 일반'} · 단계 선택 필요 (고급 품질 설정에서 1개 이상 선택하거나 FAST로 전환하세요)`
          : `${dedicatedOn ? 'DETAIL 전용' : 'DETAIL 일반'} 준비됨${caps.source === 'object_info' ? '(실시간 object_info)' : ''} · ${stages.join(' → ')}`;
    }
  }
  const refNote = document.getElementById('creatorAnimaQualityRefinerNote');
  if (refNote) {
    if (!detailOn || !(q.face || q.eyes)) {
      refNote.hidden = true;
      refNote.textContent = '';
    } else {
      const effectivePolicy = q.facePolicy === 'auto'
        ? (turboNow ? (dedicatedOn ? 'frequency_eye' : (caps?.aestheticRefiner ? 'aesthetic_refiner' : 'self_diffusion')) : 'self_diffusion')
        : q.facePolicy;
      if (effectivePolicy === 'aesthetic_refiner') {
        refNote.hidden = false;
        refNote.textContent = '명시적 보정 모델 전환: Turbo 본 패스 후 얼굴·눈 보정은 anima-aesthetic-v1.1.safetensors (CFG 4.0 · ER-SDE · Denoise 0.24)로 실행합니다.';
      } else if (effectivePolicy === 'frequency_eye' && dedicatedOn) {
        refNote.hidden = false;
        refNote.textContent = `Turbo 표정·피부 보존 정책: LAKIS_DETAIL 눈 주파수 보정(얼굴 재확산 최소) + ${q.scopeProfile === 'fast_freq' ? 'LAKIS_SCOPE 고속 주파수(2st·0.06·Quality ON)' : q.scopeProfile}.`;
      } else if (turboNow && effectivePolicy === 'self_diffusion') {
        refNote.hidden = false;
        refNote.textContent = '주의: Turbo(CFG 1) 자체 모델 저디노이즈 얼굴 확산은 미세 질감/표정 편차가 생길 수 있습니다. 눈 주파수 전용 또는 Aesthetic 보정 모델을 권장합니다.';
      } else {
        refNote.hidden = false;
        const upscaleNote = q.upscale
          ? (dedicatedOn ? (q.scopeProfile === 'fast_freq' ? 'LAKIS_SCOPE 고속 B(2st·0.06·ON)' : q.scopeProfile) : 'UltimateSDUpscale')
          : (q.hires ? `HighRez(${q.scale}x)` : '원본 해상도');
        refNote.textContent = `${q.multiFaceQuality ? '다인 얼굴 분리 보정 활성 · ' : ''}Guide ${q.faceGuideSize}px · ${upscaleNote}`;
      }
    }
  }
}

function creatorSnapRefV3ModelChoice(requested, choices) {
  const explicit = String(requested || '').trim().toLowerCase();
  const resolved = explicit || String(choices?.defaultModel || '').trim().toLowerCase();
  const allowed = explicit
    ? /^(?:anima-base-v1\.0|anima-turbo-v1\.2b?)\.safetensors$/.test(resolved)
    : resolved === 'anima-base-v1.0.safetensors';
  return allowed && Boolean(choices?.models?.some(entry => String(entry?.name || '').toLowerCase() === resolved));
}

function creatorAnimaSnapRefV3Form() {
  const mode = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
  const mix = mode === 'mix';
  const twoCharacters = ['cs', 'char', 'mix'].includes(mode) && creatorChecked('creatorAnimaSnapRefTwoCharacters');
  const mixCharacterStrength = mix ? Number(creatorInputValue('creatorAnimaSnapRefMixCharacterStrength') || '1') : 1;
  const mixStyleStrength = mix ? Number(creatorInputValue('creatorAnimaSnapRefMixStyleStrength') || '1') : 1;
  const legacy = typeof creatorChecked === 'function' && creatorChecked('creatorAnimaSnapRefLegacy');
  return {
    version: 'v3',
    mode,
    mix,
    legacy,
    ...(legacy ? {} : { references: (state.creatorAnimaSnapRefReferences || []).map(slot => ({
      ...slot,
      role: mix ? slot.role : mode
    })) }),
    twoCharacters,
    image1: mix || twoCharacters ? (state.creatorAnimaSnapRefDuoImage1 || '') : '',
    image2: twoCharacters ? (state.creatorAnimaSnapRefDuoImage2 || '') : '',
    styleImage: mix ? (state.creatorAnimaSnapRefMixStyleImage || '') : '',
    mixCharacterMode: mix && creatorInputValue('creatorAnimaSnapRefMixCharacterMode') === 'Character & Style' ? 'Character & Style' : 'Character',
    mixCharacterStrength,
    mixStyleStrength
  };
}

function creatorAnimaSnapRefV3MixSlots(options, form = null) {
  const f = form || (!options ? creatorAnimaSnapRefV3Form() : null);
  const duo = options?.snapRefTwoCharacters === true || f?.twoCharacters;
  const mode = options?.snapRefMixCharacterMode ?? f?.mixCharacterMode;
  const role = mode === 'Character & Style' ? 'cs' : 'char';
  const weight = Number(options?.snapRefMixCharacterStrength ?? f?.mixCharacterStrength ?? 1);
  return [
    { path: options?.snapRefImage ?? f?.image1, role, strength: weight },
    ...(duo ? [{ path: options?.snapRefImage2 ?? f?.image2, role, strength: weight }] : []),
    { path: options?.snapRefMixStyleImage ?? f?.styleImage, role: 'style', strength: Number(options?.snapRefMixStyleStrength ?? f?.mixStyleStrength ?? 1) }
  ].filter(slot => slot.path && slot.strength > 0);
}

function renderCreatorFeatureTests(forceRefresh = false) {
  const textMode = elements.creatorAnimaMode.value === 'text';
  const promptMode = elements.creatorAnimaMode.value !== 'image' && elements.creatorAnimaMode.value !== 'nude';
  const rawSnapMode = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
  const isMix = rawSnapMode === 'mix';
  const snapOn = textMode && creatorChecked('creatorAnimaUseSnapRef');
  if (snapOn && isMix) {
    let blockedOther = false;
    const rsChk = document.getElementById('creatorAnimaUseRsSampler');
    const camChk = document.getElementById('creatorAnimaUseCamera');
    if (rsChk && rsChk.checked) { rsChk.checked = false; blockedOther = true; }
    if (camChk && camChk.checked) { camChk.checked = false; blockedOther = true; }
    if (blockedOther && typeof showToast === 'function') {
      showToast('SnapRef Mix 모드에서는 다인 샘플러(RS)와 카메라 제어를 함께 사용할 수 없어 자동 해제했습니다.');
    }
  }
  const rsCheckEl = document.getElementById('creatorAnimaUseRsSampler');
  const camCheckEl = document.getElementById('creatorAnimaUseCamera');
  if (rsCheckEl) rsCheckEl.disabled = Boolean(snapOn && isMix);
  if (camCheckEl) camCheckEl.disabled = Boolean(snapOn && isMix);
  const rsOn = promptMode && creatorChecked('creatorAnimaUseRsSampler');
  const cameraOn = textMode && creatorChecked('creatorAnimaUseCamera');
  document.getElementById('creatorAnimaSnapRefPanel').hidden = !textMode;
  document.getElementById('creatorAnimaRsPanel').hidden = !promptMode;
  document.getElementById('creatorAnimaCameraPanel').hidden = !textMode;
  const legacyWrap = document.getElementById('creatorAnimaSnapRefLegacySlots');
  const mixPanel = document.getElementById('creatorAnimaSnapRefMixPanel');
  const strengthField = document.getElementById('creatorAnimaSnapRefStrengthField');
  const v3 = creatorAnimaSnapRefV3Form();
  const duoControl = document.getElementById('creatorAnimaSnapRefDuoControl');
  const duoCheck = document.getElementById('creatorAnimaSnapRefTwoCharacters');
  const duoSlots = document.getElementById('creatorAnimaSnapRefDuoSlots');
  const duoAllowed = ['cs', 'char', 'mix'].includes(rawSnapMode);
  if (duoControl) duoControl.hidden = false;
  if (duoCheck) {
    duoCheck.disabled = !duoAllowed;
    if (!duoAllowed) duoCheck.checked = false;
  }
  if (duoSlots) duoSlots.hidden = !v3.legacy || !(v3.twoCharacters || isMix);
  const secondSlot = document.getElementById('creatorAnimaSnapRefDuoSlot2');
  const mixStyle = document.getElementById('creatorAnimaSnapRefMixV3Style');
  if (secondSlot) secondSlot.hidden = !v3.twoCharacters;
  if (mixStyle) mixStyle.hidden = !isMix;
  if (mixStyle) bindCreatorLocalPreview('creatorAnimaSnapRefMixStylePreview', 'creatorAnimaSnapRefMixStyleName', 'creatorClearAnimaSnapRefMixStyle', state.creatorAnimaSnapRefMixStyleImage || '');
  for (const slot of [1, 2]) {
    if (document.getElementById(`creatorAnimaSnapRefDuoPreview${slot}`)) {
      bindCreatorLocalPreview(`creatorAnimaSnapRefDuoPreview${slot}`, `creatorAnimaSnapRefDuoName${slot}`, `creatorClearAnimaSnapRefDuo${slot}`, state[`creatorAnimaSnapRefDuoImage${slot}`] || '');
    }
  }
  if (legacyWrap) legacyWrap.hidden = !v3.legacy || isMix || v3.twoCharacters;
  if (mixPanel) mixPanel.hidden = v3.legacy;
  if (strengthField) strengthField.hidden = !v3.legacy || isMix;
  const fidRange = document.getElementById('creatorAnimaSnapRefFidelityRange');
  const fidNum = document.getElementById('creatorAnimaSnapRefFidelity');
  if (fidRange && fidNum && fidNum.value !== '') fidRange.value = fidNum.value;
  if (!v3.legacy && snapOn) renderCreatorAnimaSnapRefMix();
  if (typeof renderAnimaSnapRefCompare === 'function') renderAnimaSnapRefCompare();
  const snapPath = state.creatorAnimaSnapRefImage || '';
  bindCreatorLocalPreview('creatorAnimaSnapRefPreview', 'creatorAnimaSnapRefName', 'creatorClearAnimaSnapRef', snapPath);
  bindCreatorLocalPreview('creatorAnimaSnapRefPreview2', 'creatorAnimaSnapRefName2', 'creatorClearAnimaSnapRef2', state.creatorAnimaSnapRefImage2 || '');
  bindCreatorLocalPreview('creatorAnimaSnapRefPreview3', 'creatorAnimaSnapRefName3', 'creatorClearAnimaSnapRef3', state.creatorAnimaSnapRefImage3 || '');
  const snapStyle = rawSnapMode === 'style';
  const snapSubject = snapStyle ? '화풍' : (isMix ? '캐릭터·화풍 혼합(Mix)' : '같은 인물');
  document.getElementById('creatorAnimaSnapRefSlotTitle').textContent = `1번 · ${snapSubject}`;
  document.getElementById('creatorAnimaSnapRefSlotTitle2').textContent = `2번 · ${snapSubject}`;
  document.getElementById('creatorAnimaSnapRefSlotTitle3').textContent = `3번 · ${snapSubject}`;
  document.getElementById('creatorAnimaSnapRefIntro').textContent = !v3.legacy
    ? (isMix ? '이미지별 참조 역할을 선택합니다. 다인 샘플러와 카메라 제어는 Mix에서 해제됩니다.'
      : snapStyle ? '화풍을 참조합니다. 프롬프트로 인물과 장면을 지정하세요.'
        : '이미지마다 강도를 조절할 수 있습니다.')
    : isMix
    ? '캐릭터와 별도 화풍 참조를 조합합니다(실험). RS·카메라와는 함께 쓸 수 없습니다.'
    : v3.twoCharacters
      ? (rawSnapMode === 'char'
        ? '두 캐릭터 + 캐릭터만 조합은 실험 기능입니다. 다른 캐릭터의 참조를 각 슬롯에 한 장씩 넣어 주세요.'
        : '서로 다른 캐릭터 이미지 두 장을 각각 넣고 프롬프트에 인원과 장면도 적어 주세요.')
      : (snapStyle
        ? '화풍만 가져옵니다. 인물과 장면은 프롬프트에 적어 주세요. 두 캐릭터 기능은 이 모드에 적용되지 않습니다.'
        : '같은 인물의 다양한 참조를 세 장까지 넣거나, 두 캐릭터를 켜고 서로 다른 인물을 한 장씩 넣을 수 있습니다.');
  document.getElementById('creatorAnimaSnapRefWeightHint').textContent = snapStyle
    ? '1이 학습된 화풍 강도입니다. 0이면 그 그림을 읽지 않습니다. 여러 장은 같은 작가의 그림일 때 화풍이 더 안정됩니다.'
    : '사진이 한 장이고 비중이 1이면 지금까지와 같습니다. 0이면 이 사진을 읽지 않습니다.';
  document.getElementById('creatorAnimaSnapRefStrengthHint').textContent = snapStyle
    ? '0이 학습값입니다. 0보다 크면 그림 속 인물이 섞이기 시작합니다. 장마다 비중과는 다른 조절입니다.'
    : '0보다 크면 참조 전체를 더 따르고, 0보다 작으면 프롬프트를 더 따릅니다. 장마다 비중과는 다른 조절입니다.';
  const recNote = document.getElementById('creatorAnimaSnapRefRecommendedNote');
  if (recNote) {
    recNote.textContent = !v3.legacy
      ? '모델 권장 스텝·CFG와 Euler · Simple을 적용하고 각 이미지 강도와 Fidelity를 1로 맞춥니다.'
      : isMix
      ? 'Mix 권장값으로 개별 모델의 스텝·CFG, Euler · Simple · 캐릭터와 화풍 비중 1 · Fidelity 1을 설정합니다.'
      : '활성 Anima 모델의 공식/권장 스텝·CFG(Base 40/4.5, Aesthetic 30/4, Turbo 8/1), Euler · Simple · 참조 강도 0 · Fidelity 1 · 장 비중 1로 맞춥니다.';
  }
  const fidelityHint = document.getElementById('creatorAnimaSnapRefFidelityHint');
  if (fidelityHint) {
    const rawCfg = Number(creatorInputValue('creatorAnimaCfg'));
    const rec = creatorUsesRecommendedSampler() && typeof creatorSamplerRecommendation === 'function'
      ? creatorSamplerRecommendation('anima', { kind: 'anima', mode: 'text', modelName: creatorModelSelection.anima })
      : null;
    const effectiveCfg = rec && Number.isFinite(Number(rec.cfg)) ? Number(rec.cfg) : rawCfg;
    fidelityHint.textContent = Number.isFinite(effectiveCfg) && effectiveCfg <= 1
      ? (!v3.legacy || isMix
        ? 'Turbo 모델(CFG 1)에서는 원본 유지도가 적용되지 않습니다. 위 사진 카드의 강도 슬라이더로 조절하세요.'
        : 'Turbo 모델(CFG 1)에서는 원본 유지도가 적용되지 않습니다. 참조 강도 또는 장 비중으로 조절하세요.')
      : '1.0이면 참조 특징을 충실히 반영하고, 값을 낮추면 프롬프트 변화 여지를 더 줍니다.';
  }
  const extrasOpen = state.creatorAnimaSnapRefExtrasFolded === false;
  document.getElementById('creatorAnimaSnapRefExtras').hidden = !extrasOpen;
  const extrasFold = document.getElementById('creatorAnimaSnapRefExtrasFold');
  extrasFold.textContent = extrasOpen ? '2·3번 접기' : `${snapSubject} 2·3번 펼치기`;
  extrasFold.setAttribute('aria-expanded', String(extrasOpen));
  const extraLabels = [];
  if (state.creatorAnimaSnapRefImage2) extraLabels.push(`2번 ${creatorFileLabel(state.creatorAnimaSnapRefImage2)}`);
  if (state.creatorAnimaSnapRefImage3) extraLabels.push(`3번 ${creatorFileLabel(state.creatorAnimaSnapRefImage3)}`);
  const extrasSummary = document.getElementById('creatorAnimaSnapRefExtrasSummary');
  extrasSummary.hidden = extrasOpen || !extraLabels.length;
  extrasSummary.textContent = extraLabels.length ? `${extraLabels.join(' · ')} · 접혀 있어도 생성에 사용됩니다.` : '';
  const snapCount = creatorInputValue('creatorAnimaSnapRefCount');
  const snapFidelity = creatorInputValue('creatorAnimaSnapRefFidelity');
  const mixSlots = creatorAnimaSnapRefV3MixSlots(null, v3);
  const mixActive = mixSlots.length;
  const snapPhotos = v3.twoCharacters ? [v3.image1, v3.image2].filter(Boolean).length : isMix
    ? mixSlots.length
    : [snapPath, state.creatorAnimaSnapRefImage2, state.creatorAnimaSnapRefImage3].filter(Boolean).length;
  const foldSummaryText = !v3.legacy
    ? `${{ cs: '캐릭터와 화풍', char: '캐릭터', style: '화풍', mix: '혼합' }[rawSnapMode]} · 사용 ${v3.references.filter(slot => slot.strength > 0).length}/${v3.references.length}장${v3.twoCharacters ? ' · 두 캐릭터' : ''} · 유지도 ${snapFidelity || '1'}`
    : isMix
    ? `Mix · 유효 ${mixActive}/${mixSlots.length}장 · F ${snapFidelity === '' ? '1' : snapFidelity}${snapCount ? ` · ${snapCount}` : ''}`
    : `${v3.twoCharacters ? 'v3 · 두 캐릭터' : creatorFileLabel(snapPath) + ' · ' + snapSubject} ${snapPhotos}장 · 강도 ${creatorInputValue('creatorAnimaSnapRefStrength') || '0'} · F ${snapFidelity === '' ? '1' : snapFidelity}${snapCount ? ` · ${snapCount}` : ''}`;
  applyCreatorFold('creatorAnimaUseSnapRef', 'creatorAnimaSnapRefSettings', 'creatorAnimaSnapRefFold', 'creatorAnimaSnapRefSummary', state.creatorAnimaSnapRefFolded === true, foldSummaryText);
  applyCreatorFold('creatorAnimaUseRsSampler', 'creatorAnimaRsSettings', 'creatorAnimaRsFold', 'creatorAnimaRsSummary', state.creatorAnimaRsFolded === true, creatorRsSummary('anima'));
  const cameraSummary = creatorCameraAngleLabel();
  applyCreatorFold('creatorAnimaUseCamera', 'creatorAnimaCameraSettings', 'creatorAnimaCameraFold', 'creatorAnimaCameraSummary', state.creatorAnimaCameraFolded === true, cameraSummary);
  syncCreatorCameraOrbit();
  const snapStatus = document.getElementById('creatorAnimaSnapRefStatus');
  const rsStatus = document.getElementById('creatorAnimaRsStatus');
  const cameraStatus = document.getElementById('creatorAnimaCameraStatus');
  const weightsButton = document.getElementById('creatorOpenSnapRefWeights');
  const cameraButton = document.getElementById('creatorOpenCameraWeights');
  refreshCreatorRsSplit();
  syncCreatorAnimaQuality();
  if (!snapOn && !rsOn && !cameraOn && creatorLastFeatureStatus && !forceRefresh) return;
  if (snapOn) {
    snapStatus.textContent = '가중치 확인 중';
    weightsButton.hidden = true;
  }
  if (cameraOn) {
    cameraStatus.textContent = '카메라 가중치 확인 중';
    cameraButton.hidden = true;
  }
  const applyCamera = feature => {
    const loraStrength = Number(creatorInputValue('creatorAnimaCameraLora'));
    const file = String(feature?.cameraLora || '').replace(/\\/g, '/');
    if (!Number.isFinite(loraStrength) || loraStrength === 0) {
      cameraStatus.textContent = 'LoRA 강도 0 · 구도·시점 토큰과 네거티브 보호만 적용합니다 (카메라 물체 생성 방지).';
      cameraButton.hidden = true;
    } else if (file === 'anima/RS-CAMERA-CONTROL-v2.safetensors') {
      cameraStatus.textContent = '선택 LoRA 활성 · anima/RS-CAMERA-CONTROL-v2.safetensors';
      cameraButton.hidden = true;
    } else if (file) {
      cameraStatus.textContent = '가중치가 models/loras 바로 아래에 있습니다. anima 폴더 배치가 필요합니다.';
      cameraButton.hidden = false;
    } else {
      cameraStatus.textContent = '선택 LoRA 없음 · 강도 0으로 두면 가중치 없이 시점 토큰만 사용합니다.';
      cameraButton.hidden = true;
    }
  };
  const apply = feature => {
    if (feature) creatorLastFeatureStatus = feature;
    syncCreatorAnimaQuality(feature?.animaQualityCaps || null);
    const modeSelect = document.getElementById('creatorAnimaSnapRefMode');
    const styleMissing = Boolean(feature && !feature.snapRefV3Style);
    if (modeSelect) {
      const styleOpt = modeSelect.querySelector('option[value="style"]');
      const mixOpt = modeSelect.querySelector('option[value="mix"]');
      if (styleOpt) styleOpt.disabled = styleMissing;
      if (mixOpt) mixOpt.disabled = styleMissing || Boolean(feature && v3.legacy && !feature.snapRefV3Mix);
    }
    if (snapOn) {
      const modeNow = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
      const compatibleModel = creatorSnapRefV3ModelChoice(creatorModelSelection.anima, creatorModelChoicesCache?.anima);
      const validMode = !['mix', 'style'].includes(modeNow) || feature?.snapRefV3Style;
      if (!compatibleModel) snapStatus.textContent = 'SnapRef v3는 설치된 Anima Base v1.0, Turbo v1.2, Turbo v1.2b에서 사용할 수 있습니다.';
      else if (!v3.legacy && !feature?.snapRefV3Simple) snapStatus.textContent = 'SnapRefSimple 노드와 v3 전용 가중치가 필요합니다.';
      else if (v3.legacy && !feature?.snapRefV3Duo) snapStatus.textContent = 'SnapRef v3 노드와 전용 가중치가 필요합니다. 기존 버전으로 자동 전환하지 않습니다.';
      else if (v3.legacy && modeNow === 'mix' && !feature?.snapRefV3Mix) snapStatus.textContent = 'SnapRef v3 Mix 노드가 없습니다. 기존 버전으로 자동 전환하지 않습니다.';
      else if (!validMode) snapStatus.textContent = '화풍 분기가 있는 SnapRef v3 가중치가 필요합니다.';
      else snapStatus.textContent = 'SnapRef v3 준비됨 · ' + feature.snapRefV3Adapter;
      weightsButton.hidden = Boolean(feature?.snapRefV3Adapter);
    }
    if (rsOn) rsStatus.textContent = feature?.rsNode ? '노드 준비됨' : '다인 샘플러 노드 폴더가 없습니다.';
    if (cameraOn) applyCamera(feature);
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  };
  if (!window.gemma.creatorFeatureStatus) {
    if (snapOn) {
      snapStatus.textContent = '가중치 상태를 확인하지 못했습니다.';
      weightsButton.hidden = false;
    }
    if (cameraOn) {
      cameraStatus.textContent = '카메라 가중치 상태를 확인하지 못했습니다.';
      cameraButton.hidden = false;
    }
    return;
  }
  window.gemma.creatorFeatureStatus().then(apply).catch(() => {
    if (snapOn) {
      snapStatus.textContent = '가중치 상태를 확인하지 못했습니다.';
      weightsButton.hidden = false;
    }
    if (cameraOn) {
      cameraStatus.textContent = '카메라 가중치 상태를 확인하지 못했습니다.';
      cameraButton.hidden = false;
    }
  });
  refreshCreatorRsSplit();
}

let creatorLastFeatureStatus = null;
let lastMossSnapRefRuntime = null;

function getCreatorSnapRefRuntimeHints() {
  return {
    animaAdapter: creatorLastFeatureStatus?.snapRefV3Adapter || '',
    mossAdapter: creatorLastFeatureStatus?.snapRefMossAdapter || ''
  };
}

function applyCreatorOfficialSnapRefPresetState(opts = {}) {
  const comp = opts?.component === 'moss' ? 'moss' : 'anima';
  state.creatorSnapRefOfficialPresetUsed = Boolean(opts?.officialPresetUsed);
  state.creatorSnapRefWorkflowId = String(opts?.workflowId || '');
  if (comp === 'anima') {
    if (elements?.creatorAnimaMode) elements.creatorAnimaMode.value = 'text';
    const legacyEl = document.getElementById('creatorAnimaSnapRefLegacy');
    if (legacyEl) legacyEl.checked = false;
  } else {
    const mossModeEl = document.getElementById('creatorMossMode');
    if (mossModeEl) mossModeEl.value = 'text';
  }
  if (typeof syncCreatorImageModeFields === 'function') syncCreatorImageModeFields(comp);
  if (typeof creatorUsesRecommendedSampler === 'function' && creatorUsesRecommendedSampler()) {
    const toggle = document.getElementById('creatorSamplerRecommendToggle');
    const settingsBox = document.getElementById('creatorSamplerRecommendInput');
    if (toggle) toggle.checked = false;
    if (settingsBox) settingsBox.checked = false;
    if (state.settings && typeof state.settings === 'object') {
      state.settings.creatorUseRecommendedSampler = false;
    }
    if (typeof queueCreatorSettingsSave === 'function') {
      Promise.resolve(queueCreatorSettingsSave({ creatorUseRecommendedSampler: false }, { affectConversion: false })).catch(() => {});
    }
    if (typeof syncCreatorSamplerRecommend === 'function') syncCreatorSamplerRecommend();
  }
}

function mossCheckpointCompatInfo(modelName, choices = creatorModelChoicesCache?.moss) {
  const defaultModel = String(choices?.defaultModel || 'moss_image_sft_int8_convrot.safetensors');
  const raw = String(modelName || '').trim() || defaultModel;
  const base = raw.split(/[\\/]/).pop().toLowerCase();
  const matched = Array.isArray(choices?.models)
    ? choices.models.find(item => String(item.name || '').trim().toLowerCase() === raw.toLowerCase()
      || String(item.name || '').split(/[\\/]/).pop().toLowerCase() === base)
    : null;
  if (matched && matched.badge) {
    return {
      name: raw,
      compat: matched.compat || 'custom',
      verifiedOfficial: matched.verifiedOfficial === true,
      badge: matched.badge,
      label: matched.label || raw
    };
  }
  const presets = {
    'moss_image_sft_int8_convrot.safetensors': {
      compat: 'sft-int8-experimental',
      verifiedOfficial: false,
      badge: '비공식 SFT INT8 · 일반 기본 / SnapRef 편차 가능',
      label: 'SFT INT8 · 기본 (일반 MOSS용 · SnapRef는 Base 권장)'
    },
    'moss_image_base_int8_convrot.safetensors': {
      compat: 'base-int8-verified',
      verifiedOfficial: true,
      badge: 'Base INT8 ConvRot · SnapRef 호환 검증',
      label: 'Base INT8 ConvRot · SnapRef 호환 검증 (12~24GB 권장)'
    },
    'moss_image_base_bf16.safetensors': {
      compat: 'base-bf16-official',
      verifiedOfficial: true,
      badge: '공식 Base BF16 · SnapRef 공식 권장',
      label: 'Base BF16 · 공식 권장'
    },
    'moss_image_sft_bf16.safetensors': {
      compat: 'sft-bf16-experimental',
      verifiedOfficial: false,
      badge: '비공식 SFT BF16 · SnapRef 편차 가능',
      label: 'SFT BF16 · SnapRef 비공식(편차 가능)'
    },
    'mossyume_v02_int8_convrot.safetensors': {
      compat: 'mossyume-int8-experimental',
      verifiedOfficial: false,
      badge: 'MossYume v0.2 INT8 · 30스텝/CFG4/ER-SDE · SnapRef 실험(비공식)',
      label: 'MossYume v0.2 INT8 (애니·실사 · 30스텝 · CFG 4 · ER-SDE)'
    },
    'mossyume_v01_int8_convrot.safetensors': {
      compat: 'mossyume-int8-experimental',
      verifiedOfficial: false,
      badge: 'MossYume v0.1 INT8 · 30스텝/CFG4/ER-SDE · SnapRef 실험(비공식)',
      label: 'MossYume v0.1 INT8 (애니·실사 · 30스텝 · CFG 4 · ER-SDE)'
    },
    'mossyume_v02.safetensors': {
      compat: 'mossyume-bf16-experimental',
      verifiedOfficial: false,
      badge: 'MossYume v0.2 BF16 · 30스텝/CFG4/ER-SDE · SnapRef 실험(비공식)',
      label: 'MossYume v0.2 BF16 (비교용)'
    },
    'mossyume_v01.safetensors': {
      compat: 'mossyume-bf16-experimental',
      verifiedOfficial: false,
      badge: 'MossYume v0.1 BF16 · 30스텝/CFG4/ER-SDE · SnapRef 실험(비공식)',
      label: 'MossYume v0.1 BF16 (비교용)'
    }
  };
  if (presets[base]) return { name: raw, ...presets[base] };
  if (base.includes('mossyume') || base.includes('yume')) {
    return {
      name: raw,
      compat: 'mossyume-custom',
      verifiedOfficial: false,
      badge: 'MossYume 사용자 체크포인트 · SnapRef 실험(비공식)',
      label: raw
    };
  }
  const looksBase = /(?:^|[_-])base(?:[_.-]|$)/i.test(base);
  const looksSft = /(?:^|[_-])sft(?:[_.-]|$)/i.test(base);
  return {
    name: raw,
    compat: looksBase ? 'custom-base' : (looksSft ? 'custom-sft' : 'custom'),
    verifiedOfficial: looksBase,
    badge: looksBase ? 'Base 계열 사용자 체크포인트' : (looksSft ? 'SFT 계열 · SnapRef 편차 가능' : '사용자 체크포인트 · 호환 확인 필요'),
    label: raw
  };
}

function buildMossSnapRefDiagnostics(input = {}) {
  const compat = mossCheckpointCompatInfo(input.modelName, input.choices);
  const slots = Array.isArray(input.slots) ? input.slots : [];
  const registered = slots.filter(item => String(item?.image || '').trim());
  const active = registered.filter(item => Number(item.weight) > 0);
  const excluded = registered.filter(item => Number(item.weight) <= 0);
  const bg = ['auto', 'remove', 'keep'].includes(input.background) ? input.background : 'auto';
  const hasIsnetis = input.feature?.snapRefMossIsnetis === true;
  const rt = input.runtime || null;
  const preMaskHint = !active.length
    ? '활성 참조 없음 (Weight > 0 슬롯 필요)'
    : bg === 'keep'
      ? `배경 keep (${active.length}개 활성 슬롯 전체 유지 · 실행 전)`
      : bg === 'remove'
        ? (hasIsnetis ? `배경 remove (실행 시 알파/isnetis 검증 · 활성 ${active.length}장 · 확장자로 미확정)` : `배경 remove · isnetis.onnx 없음 (실행 시 알파/마스크 필수)`)
        : (hasIsnetis ? `배경 auto (실행 시 알파/isnetis 판별 · 활성 ${active.length}장 · 확장자로 미확정)` : `배경 auto (실행 시 알파/전체키 판별 · isnetis.onnx 없음)`);
  const maskHint = rt?.backgroundActual
    ? `실측 배경: ${rt.backgroundActual}`
    : preMaskHint;
  const refNote = !registered.length
    ? '등록 0장 · 활성 0장'
    : active.length === 1
      ? `등록 ${registered.length}장 · 활성(Weight>0) 1장 · 단일 참조에서는 0보다 큰 비중값이 총 강도에 영향을 주지 않습니다${excluded.length ? ` (제외 ${excluded.map(s => `${s.slot}번`).join(',')})` : ''}`
      : `등록 ${registered.length}장 · 활성(Weight>0) ${active.length}장 (비중 ${active.map(s => `${s.slot}번=${s.weight}`).join(', ')}${excluded.length ? ` · 제외 ${excluded.map(s => `${s.slot}번`).join(',')}` : ''})`;
  const steps = Number(input.effectiveSteps);
  const cfg = Number(input.effectiveCfg);
  const strength = Number.isFinite(Number(input.strength)) ? Number(input.strength) : 1;
  const fidelity = Number.isFinite(Number(input.fidelity)) ? Number(input.fidelity) : 1;
  const sampler = String(input.sampler || 'euler');
  const scheduler = String(input.scheduler || 'simple');
  const slgNote = input.slg === false ? 'SLG 꺼짐' : 'SLG(22)';
  const cfgWarn = Number.isFinite(cfg) && cfg < 2 ? ` · 주의: CFG ${cfg}은 낮음(권장 4)` : '';
  const modeSwitchPrefix = input.autoSwitchNotice ? `${input.autoSwitchNotice} | ` : '';
  const runtimeParts = [];
  if (rt) {
    const keyEnsured = rt.keyEnsuredMeasured ? `${rt.keyEnsuredRefCount}장` : '미측정(캐시 재사용)';
    const perRef = Array.isArray(rt.perRefKeys) && rt.perRefKeys.length
      ? rt.perRefKeys.map(r => `${r.label} ${r.validKeys}/${r.totalKeys}(${r.maskSource})`).join(', ')
      : (rt.runtimeStatus === 'passthrough-unchanged' ? '0(미적용 통과)' : '미측정(캐시 재사용)');
    const kvText = rt.kvMbMeasured
      ? `${rt.kvMb} MB${rt.encodeSeconds != null ? ` (${rt.encodeSeconds}s)` : ''}`
      : (rt.runtimeStatus === 'passthrough-unchanged' ? '0 MB' : '미측정(캐시 재사용)');
    runtimeParts.push(`실측 키확보 ${keyEnsured} [${perRef}] · K/V ${kvText} · 체크포인트 ${rt.checkpoint || compat.name} · 어댑터 ${rt.adapter || '—'}`);
  }
  const emptyWarning = rt?.emptyRefTokenWarning
    || (strength === 0 ? '경고: 참조 강도(Strength)가 0이므로 SnapRef가 사실상 적용되지 않습니다.' : '')
    || (registered.length > 0 && active.length === 0 ? '경고: 활성 참조(Weight > 0)가 0장이어서 SnapRef가 적용되지 않습니다.' : '');
  const summaryText = [
    `${modeSwitchPrefix}${compat.badge}`,
    `실전송 ${Number.isFinite(steps) ? steps : 28}스텝 · CFG ${Number.isFinite(cfg) ? cfg : 4} · ${sampler}/${scheduler} · ${slgNote}${cfgWarn}`,
    `강도 ${strength} · Fidelity ${fidelity} · ${maskHint}`,
    refNote,
    ...runtimeParts
  ].join(' | ');
  return { compat, registeredCount: registered.length, activeCount: active.length, excludedSlots: excluded.map(s => s.slot), maskHint, refNote, emptyWarning, summaryText };
}

function renderCreatorMossFeatureTests() {
  const textMode = creatorInputValue('creatorMossMode') === 'text';
  const snapRefOn = textMode && creatorChecked('creatorMossUseSnapRef');
  const rsOn = textMode && creatorChecked('creatorMossUseRsSampler');
  const cameraOn = textMode && creatorChecked('creatorMossUseCamera');
  const snapPanel = document.getElementById('creatorMossSnapRefPanel');
  if (snapPanel) snapPanel.hidden = !textMode;
  document.getElementById('creatorMossRsPanel').hidden = !textMode;
  document.getElementById('creatorMossCameraPanel').hidden = !textMode;
  if (snapPanel) {
    const snap1 = state.creatorMossSnapRefImage || '';
    bindCreatorLocalPreview('creatorMossSnapRefPreview', 'creatorMossSnapRefName', 'creatorClearMossSnapRef', snap1);
    bindCreatorLocalPreview('creatorMossSnapRefPreview2', 'creatorMossSnapRefName2', 'creatorClearMossSnapRef2', state.creatorMossSnapRefImage2 || '');
    bindCreatorLocalPreview('creatorMossSnapRefPreview3', 'creatorMossSnapRefName3', 'creatorClearMossSnapRef3', state.creatorMossSnapRefImage3 || '');
    bindCreatorLocalPreview('creatorMossSnapRefPreview4', 'creatorMossSnapRefName4', 'creatorClearMossSnapRef4', state.creatorMossSnapRefImage4 || '');
    const extrasOpen = state.creatorMossSnapRefExtrasFolded === false;
    const extrasBox = document.getElementById('creatorMossSnapRefExtras');
    if (extrasBox) extrasBox.hidden = !extrasOpen;
    const extrasFold = document.getElementById('creatorMossSnapRefExtrasFold');
    if (extrasFold) {
      extrasFold.textContent = extrasOpen ? '추가 참조 2~4번 접기' : '추가 참조 2~4번 펼치기';
      extrasFold.setAttribute('aria-expanded', String(extrasOpen));
    }
    const extraLabels = [
      state.creatorMossSnapRefImage2 ? `2번 ${creatorFileLabel(state.creatorMossSnapRefImage2)}` : '',
      state.creatorMossSnapRefImage3 ? `3번 ${creatorFileLabel(state.creatorMossSnapRefImage3)}` : '',
      state.creatorMossSnapRefImage4 ? `4번 ${creatorFileLabel(state.creatorMossSnapRefImage4)}` : ''
    ].filter(Boolean);
    const extrasSummary = document.getElementById('creatorMossSnapRefExtrasSummary');
    if (extrasSummary) {
      extrasSummary.hidden = extrasOpen || !extraLabels.length;
      extrasSummary.textContent = extraLabels.length ? `${extraLabels.join(' · ')} · 접혀 있어도 생성에 사용됩니다.` : '';
    }
    const snapWeights = [
      { slot: 1, image: snap1, weight: creatorInputValue('creatorMossSnapRefWeight1') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight1')) },
      { slot: 2, image: state.creatorMossSnapRefImage2 || '', weight: creatorInputValue('creatorMossSnapRefWeight2') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight2')) },
      { slot: 3, image: state.creatorMossSnapRefImage3 || '', weight: creatorInputValue('creatorMossSnapRefWeight3') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight3')) },
      { slot: 4, image: state.creatorMossSnapRefImage4 || '', weight: creatorInputValue('creatorMossSnapRefWeight4') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight4')) }
    ];
    const snapPhotos = snapWeights.filter(item => item.image).length;
    const activePhotos = snapWeights.filter(item => item.image && Number(item.weight) > 0).length;
    const mossStrength = creatorInputValue('creatorMossSnapRefStrength');
    const mossFidelity = creatorInputValue('creatorMossSnapRefFidelity');
    const mossBg = creatorInputValue('creatorMossSnapRefBackground') || 'auto';
    const photoSummary = activePhotos !== snapPhotos ? `유효 ${activePhotos}/${snapPhotos}장` : `${snapPhotos}장`;
    applyCreatorFold(
      'creatorMossUseSnapRef',
      'creatorMossSnapRefSettings',
      'creatorMossSnapRefFold',
      'creatorMossSnapRefSummary',
      state.creatorMossSnapRefFolded === true,
      `${creatorFileLabel(snap1)} · ${photoSummary} · 강도 ${mossStrength === '' ? '1' : mossStrength} · F ${mossFidelity === '' ? '1' : mossFidelity} · 배경 ${mossBg}`
    );
    const recSampler = applyCreatorSamplerRecommendation({
      kind: 'moss',
      mode: 'text',
      useSnapRef: true,
      modelName: creatorModelSelection.moss,
      steps: Number(creatorInputValue('creatorMossSteps')) || 28,
      cfg: Number(creatorInputValue('creatorMossCfg')) || 4,
      sampler: creatorInputValue('creatorMossSampler') || 'euler',
      scheduler: creatorInputValue('creatorMossScheduler') || 'simple',
      slg: creatorChecked('creatorMossSlg'),
      snapRefStrength: mossStrength === '' ? 1 : Number(mossStrength),
      snapRefFidelity: mossFidelity === '' ? 1 : Number(mossFidelity),
      snapRefBackground: mossBg
    });
    const diag = buildMossSnapRefDiagnostics({
      modelName: creatorModelSelection.moss,
      choices: creatorModelChoicesCache?.moss,
      feature: creatorLastFeatureStatus,
      runtime: lastMossSnapRefRuntime,
      autoSwitchNotice: typeof creatorMossAutoSwitchNotice === 'string' ? creatorMossAutoSwitchNotice : '',
      slots: snapWeights,
      strength: recSampler?.snapRefStrength ?? (mossStrength === '' ? 1 : Number(mossStrength)),
      fidelity: recSampler?.snapRefFidelity ?? (mossFidelity === '' ? 1 : Number(mossFidelity)),
      background: recSampler?.snapRefBackground || mossBg,
      effectiveSteps: recSampler?.steps ?? 28,
      effectiveCfg: recSampler?.cfg ?? 4,
      sampler: recSampler?.sampler || creatorInputValue('creatorMossSampler') || 'euler',
      scheduler: recSampler?.scheduler || creatorInputValue('creatorMossScheduler') || 'simple',
      slg: recSampler?.slg !== undefined ? recSampler.slg : creatorChecked('creatorMossSlg')
    });
    const modelSelectSnap = document.getElementById('creatorMossSnapRefModelSelect');
    if (modelSelectSnap && modelSelectSnap.value !== creatorModelSelection.moss) {
      modelSelectSnap.value = creatorModelSelection.moss;
    }
    const modelBadgeSnap = document.getElementById('creatorMossSnapRefModelBadge');
    if (modelBadgeSnap) {
      const switchTag = typeof creatorMossAutoSwitchNotice === 'string' && creatorMossAutoSwitchNotice ? ` · ${creatorMossAutoSwitchNotice}` : '';
      modelBadgeSnap.textContent = `${diag.compat.name} · ${diag.compat.badge}${switchTag}`;
    }
    const diagEl = document.getElementById('creatorMossSnapRefDiagnostics');
    if (diagEl) diagEl.textContent = diag.summaryText;
    const warnEl = document.getElementById('creatorMossSnapRefWarning');
    if (warnEl) {
      warnEl.hidden = !diag.emptyWarning;
      warnEl.textContent = diag.emptyWarning || '';
    }
  }
  applyCreatorFold('creatorMossUseRsSampler', 'creatorMossRsSettings', 'creatorMossRsFold', 'creatorMossRsSummary', state.creatorMossRsFolded === true, creatorRsSummary('moss'));
  const cameraSummary = creatorCameraAngleLabel('creatorMossCamera');
  applyCreatorFold('creatorMossUseCamera', 'creatorMossCameraSettings', 'creatorMossCameraFold', 'creatorMossCameraSummary', state.creatorMossCameraFolded === true, cameraSummary);
  syncCreatorCameraOrbit('creatorMossCamera');
  const snapMossStatus = document.getElementById('creatorMossSnapRefStatus');
  const rsStatus = document.getElementById('creatorMossRsStatus');
  const cameraStatus = document.getElementById('creatorMossCameraStatus');
  const cameraButton = document.getElementById('creatorOpenMossCameraWeights');
  refreshCreatorRsSplit();
  if (!snapRefOn && !rsOn && !cameraOn) return;
  if (snapRefOn && snapMossStatus) snapMossStatus.textContent = 'MOSS SnapRef 상태 확인 중';
  if (cameraOn) {
    cameraStatus.textContent = '카메라 가중치 확인 중';
    cameraButton.hidden = true;
  }
  const apply = feature => {
    if (feature) creatorLastFeatureStatus = feature;
    syncCreatorAnimaQuality(feature?.animaQualityCaps || null);
    if (snapRefOn && snapMossStatus) {
      if (!feature?.snapRefMossNode) {
        snapMossStatus.textContent = 'MOSS SnapRef 노드가 없습니다. Creator 엔진을 다시 시작해 주세요.';
      } else if (!feature?.snapRefMossAdapter) {
        snapMossStatus.textContent = '어댑터 없음 · models/snapref_moss/snapref_moss_v1_pre1.safetensors를 넣어 주세요.';
      } else {
        snapMossStatus.textContent = `준비됨 · ${feature.snapRefMossAdapter}${feature.snapRefMossIsnetis ? ' · 배경 분리(isnetis) 준비됨' : ' · isnetis.onnx 없음'}`;
      }
      const diagEl = document.getElementById('creatorMossSnapRefDiagnostics');
      if (diagEl) {
        const mossStrength = creatorInputValue('creatorMossSnapRefStrength');
        const mossFidelity = creatorInputValue('creatorMossSnapRefFidelity');
        const mossBg = creatorInputValue('creatorMossSnapRefBackground') || 'auto';
        const recSampler = applyCreatorSamplerRecommendation({
          kind: 'moss',
          mode: 'text',
          useSnapRef: true,
          modelName: creatorModelSelection.moss,
          steps: Number(creatorInputValue('creatorMossSteps')) || 28,
          cfg: Number(creatorInputValue('creatorMossCfg')) || 4,
          sampler: creatorInputValue('creatorMossSampler') || 'euler',
          scheduler: creatorInputValue('creatorMossScheduler') || 'simple',
          slg: creatorChecked('creatorMossSlg'),
          snapRefStrength: mossStrength === '' ? 1 : Number(mossStrength),
          snapRefFidelity: mossFidelity === '' ? 1 : Number(mossFidelity),
          snapRefBackground: mossBg
        });
        const diagResult = buildMossSnapRefDiagnostics({
          modelName: creatorModelSelection.moss,
          choices: creatorModelChoicesCache?.moss,
          feature,
          runtime: lastMossSnapRefRuntime,
          autoSwitchNotice: typeof creatorMossAutoSwitchNotice === 'string' ? creatorMossAutoSwitchNotice : '',
          slots: [
            { slot: 1, image: state.creatorMossSnapRefImage || '', weight: creatorInputValue('creatorMossSnapRefWeight1') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight1')) },
            { slot: 2, image: state.creatorMossSnapRefImage2 || '', weight: creatorInputValue('creatorMossSnapRefWeight2') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight2')) },
            { slot: 3, image: state.creatorMossSnapRefImage3 || '', weight: creatorInputValue('creatorMossSnapRefWeight3') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight3')) },
            { slot: 4, image: state.creatorMossSnapRefImage4 || '', weight: creatorInputValue('creatorMossSnapRefWeight4') === '' ? 1 : Number(creatorInputValue('creatorMossSnapRefWeight4')) }
          ],
          strength: recSampler?.snapRefStrength ?? (mossStrength === '' ? 1 : Number(mossStrength)),
          fidelity: recSampler?.snapRefFidelity ?? (mossFidelity === '' ? 1 : Number(mossFidelity)),
          background: recSampler?.snapRefBackground || mossBg,
          effectiveSteps: recSampler?.steps ?? 28,
          effectiveCfg: recSampler?.cfg ?? 4,
          sampler: recSampler?.sampler || creatorInputValue('creatorMossSampler') || 'euler',
          scheduler: recSampler?.scheduler || creatorInputValue('creatorMossScheduler') || 'simple',
          slg: recSampler?.slg !== undefined ? recSampler.slg : creatorChecked('creatorMossSlg')
        });
        diagEl.textContent = diagResult.summaryText;
        const warnEl = document.getElementById('creatorMossSnapRefWarning');
        if (warnEl) {
          warnEl.hidden = !diagResult.emptyWarning;
          warnEl.textContent = diagResult.emptyWarning || '';
        }
      }
    }
    if (rsOn) rsStatus.textContent = feature?.rsNode ? '노드 준비됨' : '다인 샘플러 노드 폴더가 없습니다.';
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    if (!cameraOn) return;
    const loraStrength = Number(creatorInputValue('creatorMossCameraLora'));
    if (Number.isFinite(loraStrength) && loraStrength === 0) {
      cameraStatus.textContent = 'LoRA 강도 0 · 시점 문장만 사용합니다. 가중치는 필요 없습니다.';
      cameraButton.hidden = true;
    } else if (feature?.mossCameraLora && feature?.mossCameraTokens) {
      cameraStatus.textContent = '가중치 준비됨 · moss/RS-CAMERA-CONTROL-MOSS.safetensors';
      cameraButton.hidden = true;
    } else {
      cameraStatus.textContent = 'MOSS 카메라 가중치가 없습니다. models/loras/moss 폴더를 확인해 주세요.';
      cameraButton.hidden = false;
    }
  };
  if (!window.gemma.creatorFeatureStatus) {
    if (snapRefOn && snapMossStatus) snapMossStatus.textContent = 'MOSS SnapRef 상태를 확인하지 못했습니다.';
    if (cameraOn) {
      cameraStatus.textContent = '카메라 가중치 상태를 확인하지 못했습니다.';
      cameraButton.hidden = false;
    }
    return;
  }
  window.gemma.creatorFeatureStatus().then(apply).catch(() => {
    if (snapRefOn && snapMossStatus) snapMossStatus.textContent = 'MOSS SnapRef 상태를 확인하지 못했습니다.';
    if (cameraOn) {
      cameraStatus.textContent = '카메라 가중치 상태를 확인하지 못했습니다.';
      cameraButton.hidden = false;
    }
  });
  refreshCreatorRsSplit();
}

function normalizedAnimaLoraSlots(value) {
  return (Array.isArray(value) ? value : []).slice(0, 4).map((slot, index) => {
    const parsedStrength = Number(slot?.strength);
    return {
      id: String(slot?.id || `anima-lora-${Date.now()}-${index}`),
      name: String(slot?.name || ''),
      strength: Math.max(-2, Math.min(2, Number.isFinite(parsedStrength) ? parsedStrength : 1)),
      enabled: slot?.enabled !== false
    };
  });
}

// Slot ids already drawn once; only newly added slots play the entrance animation,
// because every change re-renders the whole list.
const seenCreatorLoraSlots = new Set();

// Plays the leaving animation on a LoRA row, then runs the actual removal.
function removeLoraRowAnimated(row, remove) {
  if (row.classList.contains('leaving')) return;
  row.classList.add('leaving');
  setTimeout(remove, 200);
}

const CREATOR_LORA_MODEL_FAMILIES = [
  { id: 'anima', label: 'Anima', pattern: /(?:^|[\\/\s._-])anima(?:$|[\\/\s._-])/i },
  { id: 'qwen-image', label: 'Qwen Image', pattern: /qwen[\s._-]*image/i },
  { id: 'krea2', label: 'Krea 2', pattern: /krea[\s._-]*2/i },
  { id: 'flux', label: 'FLUX', pattern: /flux/i },
  { id: 'sdxl', label: 'SDXL', pattern: /sd[\s._-]*xl/i },
  { id: 'sd15', label: 'SD 1.5', pattern: /(?:sd|stable[\s._-]*diffusion)[\s._-]*1[._-]?5/i },
  { id: 'wan', label: 'Wan', pattern: /\bwan(?:[\s._-]*2(?:[._-]?\d+)?)?\b/i },
  { id: 'hunyuan', label: 'Hunyuan', pattern: /hunyuan/i },
  { id: 'minimax-h3', label: 'MiniMax H3', pattern: /(?:\bminimax\b|\bh3(?:[\s._-]*(?:video|ref|pdmd|triprism|singularity|motion|booster))?\b)/i },
  { id: '10eros', label: '10eros', pattern: /10[\s._-]*eros/i },
  { id: 'hidream', label: 'HiDream', pattern: /hidream/i },
  { id: 'z-image', label: 'Z-Image', pattern: /z[\s._-]*image/i },
  { id: 'pixart', label: 'PixArt', pattern: /pixart/i },
  { id: 'kolors', label: 'Kolors', pattern: /kolors/i },
  { id: 'moss', label: 'MOSS', pattern: /moss/i },
  { id: 'ming', label: 'Ming', pattern: /(?:^|[\\/\s._-])ming(?:$|[\\/\s._-])/i }
];

function creatorLoraModelFamily(value) {
  const text = String(value || '');
  return CREATOR_LORA_MODEL_FAMILIES.find(family => family.pattern.test(text)) || null;
}

function creatorLoraSelectedModel(tab) {
  if (tab === 'video') return creatorVideoModel();
  const selected = creatorModelSelection?.[tab];
  const fallback = creatorModelChoicesCache?.[tab]?.defaultModel;
  return selected || fallback || ({ anima: 'anima', real: 'krea2', qwen: 'qwen-image', moss: 'moss', ming: 'ming' })[tab] || '';
}

function creatorLoraOptionGroups(catalog, tab) {
  const activeFamily = creatorLoraModelFamily(creatorLoraSelectedModel(tab));
  const selected = [];
  const other = new Map();
  const unclassified = [];
  for (const name of catalog) {
    const family = creatorLoraModelFamily(name);
    if (!family) {
      unclassified.push(name);
    } else if (activeFamily && family.id === activeFamily.id) {
      selected.push(name);
    } else {
      if (!other.has(family.id)) other.set(family.id, { family, names: [] });
      other.get(family.id).names.push(name);
    }
  }
  const groups = [];
  if (selected.length) groups.push({ label: `선택 모델 추정 · ${activeFamily.label}`, names: selected });
  for (const { family, names } of other.values()) groups.push({ label: `다른 모델 · ${family.label}`, names });
  if (unclassified.length) groups.push({ label: '모델 미분류', names: unclassified });
  return groups;
}

function creatorLoraRow(slot, index, catalog, tab) {
  const row = document.createElement('div');
  row.className = 'creator-lora-slot';
  row.dataset.loraId = slot.id;
  if (!seenCreatorLoraSlots.has(slot.id)) {
    seenCreatorLoraSlots.add(slot.id);
    row.classList.add('entering');
  }

  const enabled = document.createElement('input');
  enabled.type = 'checkbox';
  enabled.className = 'creator-lora-enabled';
  enabled.checked = slot.enabled;
  enabled.title = `${index + 1}번 LoRA 켜기/끄기`;
  enabled.setAttribute('aria-label', `${index + 1}번 LoRA 켜기/끄기`);

  const selectLabel = document.createElement('label');
  const selectTitle = document.createElement('span');
  selectTitle.textContent = `LoRA ${index + 1}`;
  const select = document.createElement('select');
  select.className = 'creator-lora-select';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'LoRA 선택';
  select.append(placeholder);
  if (slot.name && !catalog.includes(slot.name)) {
    const missing = document.createElement('option');
    missing.value = slot.name;
    missing.textContent = `${slot.name} · 찾을 수 없음`;
    select.append(missing);
  }
  for (const group of creatorLoraOptionGroups(catalog, tab)) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const name of group.names) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      optgroup.append(option);
    }
    select.append(optgroup);
  }
  select.value = slot.name;
  selectLabel.append(selectTitle, select);

  const strengthLabel = document.createElement('label');
  const strengthTitle = document.createElement('span');
  strengthTitle.textContent = '강도';
  const strengthControl = document.createElement('div');
  strengthControl.className = 'creator-lora-strength-control';
  const range = document.createElement('input');
  range.type = 'range'; range.min = '-2'; range.max = '2'; range.step = '0.05'; range.value = String(slot.strength); range.className = 'creator-lora-strength-range';
  const number = document.createElement('input');
  number.type = 'number'; number.min = '-2'; number.max = '2'; number.step = '0.05'; number.value = String(slot.strength); number.className = 'creator-lora-strength-number';
  strengthControl.append(range, number);
  strengthLabel.append(strengthTitle, strengthControl);

  const remove = document.createElement('button');
  remove.type = 'button'; remove.className = 'creator-lora-remove'; remove.title = 'LoRA 제거'; remove.setAttribute('aria-label', `${index + 1}번 LoRA 제거`); remove.textContent = '×';
  row.append(enabled, selectLabel, strengthLabel, remove);
  return row;
}

function renderCreatorAnimaLoras() {
  const active = elements.creatorAnimaUseLoras.checked;
  elements.creatorAnimaLoraSettings.hidden = !active;
  elements.creatorAnimaLoraStatus.textContent = creatorAnimaLoraCatalog.length
    ? `${creatorAnimaLoraCatalog.length}개 인식됨 · 활성 슬롯 ${creatorAnimaLoraSlots.filter(slot => slot.enabled && slot.name).length}개`
    : '인식된 LoRA가 없습니다. models/loras 폴더를 확인해 주세요.';
  elements.creatorAnimaLoraList.replaceChildren();
  if (!creatorAnimaLoraSlots.length) {
    const empty = document.createElement('p');
    empty.className = 'creator-lora-empty';
    empty.textContent = creatorAnimaLoraCatalog.length ? '아래 버튼으로 첫 LoRA를 추가하세요.' : 'LoRA 파일을 추가한 뒤 다시 인식을 눌러 주세요.';
    elements.creatorAnimaLoraList.append(empty);
  }
  creatorAnimaLoraSlots.forEach((slot, index) => elements.creatorAnimaLoraList.append(creatorLoraRow(slot, index, creatorAnimaLoraCatalog, 'anima')));
  elements.creatorAddAnimaLora.disabled = creatorAnimaLoraSlots.length >= 4 || !creatorAnimaLoraCatalog.length;
  elements.creatorAddAnimaLora.textContent = creatorAnimaLoraSlots.length >= 4 ? '최대 4개까지 추가할 수 있습니다' : '＋ LoRA 추가';
}

// Slots saved before built-in LoRAs were hidden may still point at them; remove those.
async function dropBuiltInLoraSlots() {
  const builtIn = new Set((await window.gemma.getCreatorBuiltInLoras()).map(name => String(name).toLowerCase()));
  const keep = slot => !builtIn.has(String(slot.name || '').split(/[\\/]/).pop().toLowerCase());
  const before = creatorAnimaLoraSlots.length + creatorTabLoraSlots.real.length + creatorTabLoraSlots.video.length;
  creatorAnimaLoraSlots = creatorAnimaLoraSlots.filter(keep);
  creatorTabLoraSlots.real = creatorTabLoraSlots.real.filter(keep);
  creatorTabLoraSlots.video = creatorTabLoraSlots.video.filter(keep);
  if (creatorAnimaLoraSlots.length + creatorTabLoraSlots.real.length + creatorTabLoraSlots.video.length !== before) saveCreatorForm();
}

async function loadCreatorAnimaLoras() {
  elements.creatorRefreshAnimaLoras.disabled = true;
  elements.creatorAnimaLoraStatus.textContent = '설치된 LoRA를 확인하는 중입니다.';
  try {
    creatorAnimaLoraCatalog = await window.gemma.getCreatorLoras();
    if (!Array.isArray(creatorAnimaLoraCatalog)) creatorAnimaLoraCatalog = [];
    await dropBuiltInLoraSlots();
  } catch (error) {
    creatorAnimaLoraCatalog = [];
    elements.creatorAnimaLoraStatus.textContent = `LoRA 인식 실패: ${error.message}`;
  } finally {
    elements.creatorRefreshAnimaLoras.disabled = false;
    renderCreatorAnimaLoras();
    renderCreatorTabLoras('real');
    renderCreatorTabLoras('video');
    renderCreatorTabLoras('qwen');
    renderCreatorTabLoras('moss');
    renderCreatorTabLoras('ming');
    loadCreatorModelChoices();
  }
}

// Real and video tabs reuse the Anima LoRA slot UI with their own slot lists (max 4).
const creatorTabLoraSlots = { real: [], video: [], qwen: [], moss: [], ming: [] };

function creatorTabLoraElements(tab) {
  const key = ({ real: 'Real', video: 'Video', qwen: 'Qwen', moss: 'Moss', ming: 'Ming' })[tab] || 'Video';
  return {
    toggle: document.getElementById(`creator${key}UseLoras`),
    settings: document.getElementById(`creator${key}LoraSettings`),
    status: document.getElementById(`creator${key}LoraStatus`),
    list: document.getElementById(`creator${key}LoraList`),
    add: document.getElementById(`creatorAdd${key}Lora`),
    refresh: document.getElementById(`creatorRefresh${key}Loras`)
  };
}

function renderCreatorTabLoras(tab) {
  const ui = creatorTabLoraElements(tab);
  const slots = creatorTabLoraSlots[tab];
  const catalog = creatorAnimaLoraCatalog;
  ui.settings.hidden = !ui.toggle.checked;
  ui.status.textContent = catalog.length
    ? `${catalog.length}개 인식됨 · 활성 슬롯 ${slots.filter(slot => slot.enabled && slot.name).length}개`
    : '인식된 LoRA가 없습니다. models/loras 폴더를 확인해 주세요.';
  ui.list.replaceChildren();
  if (!slots.length) {
    const empty = document.createElement('p');
    empty.className = 'creator-lora-empty';
    empty.textContent = catalog.length ? '아래 버튼으로 첫 LoRA를 추가하세요.' : 'LoRA 파일을 추가한 뒤 다시 인식을 눌러 주세요.';
    ui.list.append(empty);
  }
  slots.forEach((slot, index) => ui.list.append(creatorLoraRow(slot, index, catalog, tab)));
  ui.add.disabled = slots.length >= 4 || !catalog.length;
  ui.add.textContent = slots.length >= 4 ? '최대 4개까지 추가할 수 있습니다' : '＋ LoRA 추가';
  if (tab === 'real') syncCreatorRealExtrasNote();
}

function creatorTabLoraOptions(tab) {
  return {
    useLoras: creatorTabLoraElements(tab).toggle.checked,
    loras: creatorTabLoraSlots[tab].filter(slot => slot.enabled && slot.name).map(slot => ({ name: slot.name, strength: slot.strength }))
  };
}

function bindCreatorTabLoras(tab) {
  const ui = creatorTabLoraElements(tab);
  const rerender = () => { renderCreatorTabLoras(tab); saveCreatorForm(); };
  ui.toggle.addEventListener('change', () => {
    if (ui.toggle.checked && !creatorTabLoraSlots[tab].length && creatorAnimaLoraCatalog.length) {
      creatorTabLoraSlots[tab].push({ id: uid(), name: creatorAnimaLoraCatalog[0], strength: 1, enabled: true });
    }
    rerender();
  });
  ui.refresh.addEventListener('click', loadCreatorAnimaLoras);
  ui.add.addEventListener('click', () => {
    const slots = creatorTabLoraSlots[tab];
    if (slots.length >= 4 || !creatorAnimaLoraCatalog.length) return;
    const unused = creatorAnimaLoraCatalog.find(name => !slots.some(slot => slot.name === name)) || creatorAnimaLoraCatalog[0];
    slots.push({ id: uid(), name: unused, strength: 1, enabled: true });
    rerender();
  });
  ui.list.addEventListener('click', event => {
    const row = event.target.closest('.creator-lora-slot');
    if (!event.target.closest('.creator-lora-remove') || !row) return;
    removeLoraRowAnimated(row, () => {
      creatorTabLoraSlots[tab] = creatorTabLoraSlots[tab].filter(slot => slot.id !== row.dataset.loraId);
      rerender();
    });
  });
  ui.list.addEventListener('change', event => {
    const row = event.target.closest('.creator-lora-slot');
    const slot = row && creatorTabLoraSlots[tab].find(item => item.id === row.dataset.loraId);
    if (!slot) return;
    if (event.target.classList.contains('creator-lora-enabled')) slot.enabled = event.target.checked;
    if (event.target.classList.contains('creator-lora-select')) slot.name = event.target.value;
    rerender();
  });
  ui.list.addEventListener('input', event => {
    if (!event.target.matches('.creator-lora-strength-range, .creator-lora-strength-number')) return;
    const row = event.target.closest('.creator-lora-slot');
    const slot = row && creatorTabLoraSlots[tab].find(item => item.id === row.dataset.loraId);
    if (!slot) return;
    slot.strength = Math.max(-2, Math.min(2, Number(event.target.value) || 0));
    const counterpart = row.querySelector(event.target.classList.contains('creator-lora-strength-range') ? '.creator-lora-strength-number' : '.creator-lora-strength-range');
    if (counterpart) counterpart.value = String(slot.strength);
    scheduleCreatorFormSave();
  });
}

// Model pickers at the bottom of the Real and Anima tabs. '' means the tab's built-in model.
const creatorModelSelection = { real: '', anima: '', qwen: '', moss: '', ming: '' };
const creatorMossModeModels = { normal: '', snapRef: null };
let creatorMossAppliedMode = null;
let creatorMossAutoSwitchNotice = '';
let creatorModelChoicesCache = null;

function isMossSnapRefActive() {
  return creatorInputValue('creatorMossMode') === 'text' && creatorChecked('creatorMossUseSnapRef');
}

function defaultMossSnapRefModel(choices = creatorModelChoicesCache?.moss) {
  const target = 'moss_image_base_int8_convrot.safetensors';
  const match = Array.isArray(choices?.models)
    ? choices.models.find(item => String(item?.name || '').split(/[\\/]/).pop().toLowerCase() === target)
    : null;
  return match ? match.name : '';
}

function resolveMossModeModelSelection(snapRefOn, choices = creatorModelChoicesCache?.moss, modeModels = creatorMossModeModels) {
  if (snapRefOn) {
    if (modeModels?.snapRef !== null && modeModels?.snapRef !== undefined) {
      return { modelName: String(modeModels.snapRef), autoSwitched: false, notice: '' };
    }
    const defSnap = defaultMossSnapRefModel(choices);
    return {
      modelName: defSnap,
      autoSwitched: Boolean(defSnap),
      notice: defSnap ? 'SnapRef 권장 기본 · Base INT8 ConvRot 자동 선택' : ''
    };
  }
  return {
    modelName: String(modeModels?.normal || ''),
    autoSwitched: false,
    notice: ''
  };
}

function migrateMossModeModels(values = {}) {
  const hasNewKeys = typeof values?.creatorMossNormalModelName === 'string'
    || Object.prototype.hasOwnProperty.call(values || {}, 'creatorMossSnapRefModelName');
  if (hasNewKeys) {
    return {
      normal: typeof values.creatorMossNormalModelName === 'string' ? values.creatorMossNormalModelName : '',
      snapRef: values.creatorMossSnapRefModelName == null ? null : String(values.creatorMossSnapRefModelName)
    };
  }
  const snapWasOn = values?.creatorMossUseSnapRef === true;
  const legacyModel = typeof values?.creatorMossModelName === 'string' ? values.creatorMossModelName : '';
  return {
    normal: snapWasOn ? '' : legacyModel,
    snapRef: snapWasOn && legacyModel ? legacyModel : null
  };
}

function mossActiveModelKey(modelName = creatorModelSelection.moss) {
  const file = String(modelName || '').trim().split(/[\\/]/).pop().toLowerCase();
  if (file.includes('mossyume') || file.includes('yume')) return 'yume_int8';
  if (/(?:^|[_-])base(?:[_.-]|$)/i.test(file)) return 'base_int8';
  return 'sft_int8';
}

function syncMossPresetButtons() {
  const active = mossActiveModelKey();
  for (const button of document.querySelectorAll('#creatorMossPresetRow [data-moss-preset]')) {
    button.classList.toggle('is-active', button.dataset.mossPreset === active);
  }
}

function applyMossRecommendationToForm({ forceFull = false } = {}) {
  const ctx = creatorPresetContext('moss');
  const rec = window.ModelPresets?.getEffectiveRecommendation?.(
    ctx,
    state.settings?.creatorModelRecommendations || {},
    creatorRecommendationApplyMode()
  );
  const values = rec?.values || rec || null;
  if (!values) return;
  const applyFull = forceFull || creatorRecommendationApplyMode() === 'full';
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (!el || v === undefined || v === null) return;
    if (el.type === 'checkbox') el.checked = Boolean(v);
    else el.value = String(v);
  };
  setVal('creatorMossSteps', values.steps);
  setVal('creatorMossCfg', values.cfg);
  if (applyFull) {
    setVal('creatorMossSampler', values.sampler);
    setVal('creatorMossScheduler', values.scheduler);
    setVal('creatorMossShift', values.shift);
    if (values.slg !== undefined) setVal('creatorMossSlg', values.slg);
  }
}

function applyMossPreset(presetKey) {
  const cleanKey = String(presetKey || '').replace(/^moss:/, '');
  const candidatesByKey = {
    sft_int8: ['moss_image_sft_int8_convrot.safetensors', 'moss_image_sft_bf16.safetensors'],
    base_int8: ['moss_image_base_int8_convrot.safetensors', 'moss_image_base_bf16.safetensors'],
    yume_int8: ['MossYume_v02_int8_convrot.safetensors', 'MossYume_v01_int8_convrot.safetensors', 'MossYume_v02.safetensors', 'MossYume_v01.safetensors']
  };
  const candidates = candidatesByKey[cleanKey];
  if (!candidates) return;
  const choices = creatorModelChoicesCache?.moss?.models || [];
  let selectedFile = cleanKey === 'sft_int8' ? '' : null;
  if (cleanKey !== 'sft_int8') {
    if (choices.length) {
      const hit = choices.find(item => candidates.some(c => c.toLowerCase() === String(item?.name || '').split(/[\\/]/).pop().toLowerCase()));
      selectedFile = hit ? hit.name : null;
      if (!selectedFile) {
        showToast(`${cleanKey === 'yume_int8' ? 'MossYume v0.2' : 'MOSS Base'} 모델 파일이 설치되어 있지 않습니다.`);
        return;
      }
    } else {
      selectedFile = candidates[0];
    }
  }
  const snapOn = isMossSnapRefActive();
  creatorMossModeModels[snapOn ? 'snapRef' : 'normal'] = selectedFile;
  creatorModelSelection.moss = selectedFile;
  creatorMossAutoSwitchNotice = '';
  lastMossSnapRefRuntime = null;
  renderCreatorModelPicker('moss');
  applyMossRecommendationToForm({ forceFull: true });
  syncMossPresetButtons();
  syncCreatorSamplerRecommend();
  renderCreatorMossFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  const label = cleanKey === 'yume_int8' ? 'MossYume v0.2 기본값' : cleanKey === 'base_int8' ? 'MOSS Base 기본값' : 'MOSS SFT 기본값';
  showToast(`${label} 적용 · ${creatorInputValue('creatorMossSteps')}스텝 · CFG ${creatorInputValue('creatorMossCfg')} · ${creatorInputValue('creatorMossSampler').toUpperCase()} · ${creatorInputValue('creatorMossScheduler')}`);
  window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
}

function syncMossModeCheckpoint({ notify = false } = {}) {
  const snapOn = isMossSnapRefActive();
  const prevModel = creatorModelSelection.moss;
  const resolved = resolveMossModeModelSelection(snapOn);
  creatorModelSelection.moss = resolved.modelName;
  const modeChanged = creatorMossAppliedMode !== null && creatorMossAppliedMode !== snapOn;
  if (snapOn) {
    creatorMossAutoSwitchNotice = resolved.notice || (modeChanged ? `SnapRef 선택 모델 복원 (${resolved.modelName || 'SFT INT8 기본'})` : '');
  } else {
    creatorMossAutoSwitchNotice = modeChanged ? `일반 MOSS 모델 복원 (${resolved.modelName || 'SFT INT8 기본'})` : '';
  }
  const mainSel = creatorModelSelect('moss');
  if (mainSel && mainSel.value !== resolved.modelName && [...mainSel.options].some(o => o.value === resolved.modelName)) {
    mainSel.value = resolved.modelName;
  }
  const snapSel = document.getElementById('creatorMossSnapRefModelSelect');
  if (snapSel && snapSel.value !== resolved.modelName && [...snapSel.options].some(o => o.value === resolved.modelName)) {
    snapSel.value = resolved.modelName;
  }
  if (modeChanged && prevModel !== resolved.modelName && creatorUsesRecommendedSampler()) {
    applyMossRecommendationToForm({ forceFull: false });
  }
  if (notify && modeChanged && prevModel !== resolved.modelName) {
    showToast(snapOn
      ? (resolved.autoSwitched
        ? 'MOSS SnapRef 모드: 권장 기본 Base INT8 ConvRot로 자동 전환했습니다.'
        : `MOSS SnapRef 모드: 저장된 체크포인트(${resolved.modelName || 'SFT INT8 기본'})로 복원했습니다.`)
      : `일반 MOSS 모드: 체크포인트(${resolved.modelName || 'SFT INT8 기본'})로 복원했습니다.`);
  }
  creatorMossAppliedMode = snapOn;
  syncCreatorModelNote('moss');
  renderCreatorTabLoras('moss');
  syncMossPresetButtons();
}

function creatorModelSelect(tab) {
  return document.getElementById(
    ({ real: 'creatorRealModel', anima: 'creatorAnimaModel',
      qwen: 'creatorQwenModel', moss: 'creatorMossModel', ming: 'creatorMingModel' })[tab] || 'creatorAnimaModel');
}

async function loadCreatorModelChoices() {
  try { creatorModelChoicesCache = await window.gemma.getCreatorModelChoices(); } catch { creatorModelChoicesCache = null; }
  renderCreatorModelPicker('real');
  renderCreatorModelPicker('anima');
  renderCreatorModelPicker('qwen');
  renderCreatorModelPicker('moss');
  renderCreatorAnimaLoras();
  for (const tab of ['real', 'video', 'qwen', 'moss', 'ming']) renderCreatorTabLoras(tab);
  renderCreatorModelPicker('ming');
}

function renderCreatorModelPicker(tab) {
  if (tab === 'moss') {
    const resolved = resolveMossModeModelSelection(isMossSnapRefActive());
    creatorModelSelection.moss = resolved.modelName;
    if (isMossSnapRefActive() && resolved.notice) creatorMossAutoSwitchNotice = resolved.notice;
    creatorMossAppliedMode = isMossSnapRefActive();
  }
  const populateSelect = select => {
    if (!select) return;
    const choices = creatorModelChoicesCache?.[tab];
    const saved = creatorModelSelection[tab];
    select.replaceChildren();
    const builtIn = document.createElement('option');
    builtIn.value = '';
    builtIn.textContent = choices?.defaultLabel ? `기본 · ${choices.defaultLabel}` : `기본 · ${choices?.defaultModel || '내장 모델'}`;
    select.append(builtIn);
    for (const item of choices?.models || []) {
      if (item.isDefault) continue;
      const option = document.createElement('option');
      option.value = item.name;
      const baseLabel = item.label || item.name;
      if (select.id === 'creatorMossSnapRefModelSelect' && window.ModelPresets?.resolveModelKey?.('moss', item.name)?.modelKey === 'moss:yume_int8') {
        const compat = mossCheckpointCompatInfo(item.name, choices);
        option.textContent = compat?.verifiedOfficial ? baseLabel : `${baseLabel.replace(/\s*\(실험[^)]*\)\s*$/, '')} · 실험 · SnapRef 미검증`;
      } else {
        option.textContent = baseLabel;
      }
      select.append(option);
    }
    if (saved && ![...select.options].some(option => option.value === saved)) {
      const missing = document.createElement('option');
      missing.value = saved;
      missing.textContent = `${saved} · 찾을 수 없음`;
      select.append(missing);
    }
    select.value = saved;
  };
  populateSelect(creatorModelSelect(tab));
  if (tab === 'moss') populateSelect(document.getElementById('creatorMossSnapRefModelSelect'));
  syncCreatorModelNote(tab);
  if (tab === 'moss') renderCreatorMossFeatureTests();
  if (tab === 'anima' || tab === 'moss') window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
}

function syncAnimaPresetButtons() {
  const current = creatorAnimaProfileId();
  for (const button of document.querySelectorAll('#creatorAnimaPresetRow [data-anima-preset]')) {
    button.classList.toggle('is-active', button.dataset.animaPreset === current);
  }
}

function syncCreatorModelNote(tab) {
  const noteId = ({ real: 'creatorRealModelNote', anima: 'creatorAnimaModelNote',
                    qwen: 'creatorQwenModelNote', moss: 'creatorMossModelNote', ming: 'creatorMingModelNote' })[tab];
  const noteEl = noteId && document.getElementById(noteId);
  if (tab === 'anima' && noteEl) {
    const profile = creatorAnimaProfile();
    const cfgText = Number.isInteger(profile.cfg) ? String(profile.cfg) : String(profile.cfg);
    noteEl.hidden = false;
    noteEl.textContent = `${profile.label} · ${profile.steps}스텝 · CFG ${cfgText} · ${profile.samplerLabel} · ${profile.schedulerLabel} · Shift ${profile.shift || 3}${profile.dropQuality ? ' · 품질태그 자동추가 끔' : ''}`;
    syncAnimaPresetButtons();
    if (state.creatorTab === 'anima') syncCreatorSamplerRecommend();
    return;
  }
  if (tab === 'moss' && noteEl) {
    const selected = creatorModelSelection.moss;
    const notice = creatorMossAutoSwitchNotice || '';
    noteEl.hidden = !selected && !notice;
    if (selected || notice) {
      const compat = mossCheckpointCompatInfo(selected);
      noteEl.textContent = notice ? `${compat.name} · ${compat.badge} · ${notice}` : `${compat.name} · ${compat.badge}`;
    }
    syncMossPresetButtons();
    if (typeof syncMossReadiness === 'function') syncMossReadiness();
    return;
  }
  if (noteEl) noteEl.hidden = !creatorModelSelection[tab];
  if (tab === 'real') {
    syncRealRawConstraintUi();
    syncCreatorRealExtrasNote();
  }
  if (tab === 'qwen' && typeof syncQwenNoctQUi === 'function') {
    syncQwenNoctQUi();
  }
  if (tab === 'ming' && noteEl) {
    const selected = String(creatorModelSelection.ming || '').toLowerCase();
    const isLayerModel = selected.includes('design_layer') || selected.includes('_layer');
    noteEl.hidden = false;
    noteEl.textContent = isLayerModel
      ? 'Design Layer INT8 + Ling-Mini-2.0-layer 체크포인트 사용 · CFGGuider(CFG=2) + LatentCutToBatch 실험 분기'
      : 'Ming-Image 0.2 Design INT8 + Ling-Mini-2.0-int8 · T2I Euler / Edit SamplerLCM · BasicGuider(CFG=1)';
  }
}

function syncCreatorRealExtrasNote() {
  const textFusion = creatorChecked('creatorRealUseTextFusionLora');
  document.getElementById('creatorRealTextFusionSettings').hidden = !textFusion;
  const note = document.getElementById('creatorRealWorkflowNote');
  const base = note.textContent.split(' · 추가: ')[0].replace(/ · LoRA 없음$/, '');
  const loraCount = creatorTabLoraElements('real').toggle.checked ? creatorTabLoraSlots.real.filter(slot => slot.enabled && slot.name).length : 0;
  const extras = [
    creatorModelSelection.real ? `모델 ${creatorModelSelection.real.split(/[\\/]/).pop()}` : '',
    textFusion ? `TextFusion ${creatorInputValue('creatorRealTextFusionStrength')}` : '',
    loraCount ? `LoRA ${loraCount}개` : ''
  ].filter(Boolean);
  note.textContent = extras.length ? `${base} · 추가: ${extras.join(' · ')}` : base.startsWith('Krea 2 Turbo INT8') ? `${base} · LoRA 없음` : base;
  note.title = note.textContent;
}

for (const tab of ['real', 'anima', 'qwen', 'moss', 'ming']) {
  creatorModelSelect(tab)?.addEventListener('change', event => {
    creatorModelSelection[tab] = event.target.value;
    if (tab === 'moss') {
      creatorMossModeModels[isMossSnapRefActive() ? 'snapRef' : 'normal'] = event.target.value;
      creatorMossAutoSwitchNotice = '';
      lastMossSnapRefRuntime = null;
      const snapSelect = document.getElementById('creatorMossSnapRefModelSelect');
      if (snapSelect) snapSelect.value = event.target.value;
      if (creatorUsesRecommendedSampler()) applyMossRecommendationToForm({ forceFull: false });
      syncMossPresetButtons();
    }
    if (tab === 'ming') {
      const valLower = String(event.target.value || '').toLowerCase();
      const modeEl = document.getElementById('creatorMingMode');
      if (modeEl) {
        if ((valLower.includes('design_layer') || valLower.includes('_layer')) && modeEl.value !== 'layer') {
          if (typeof setMingMode === 'function') setMingMode('layer');
          else modeEl.value = 'layer';
        } else if (!valLower.includes('_layer') && modeEl.value === 'layer') {
          if (typeof setMingMode === 'function') setMingMode('text');
          else modeEl.value = 'text';
        }
      }
      if (typeof syncMingFields === 'function') syncMingFields();
    }
    syncCreatorModelNote(tab);
    if (tab === 'anima') renderCreatorAnimaLoras();
    else renderCreatorTabLoras(tab);
    if (tab === 'moss') renderCreatorMossFeatureTests();
    if (tab === 'anima') { renderCreatorFeatureTests(); syncAnimaDenoiseUi(); }
    syncCreatorSamplerRecommend();
    saveCreatorForm();
    creatorConversionEpoch += 1;
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    if (tab === 'anima' || tab === 'moss') window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
  });
}
bindCreatorTabLoras('real');
bindCreatorTabLoras('video');
bindCreatorTabLoras('qwen');
bindCreatorTabLoras('moss');
bindCreatorTabLoras('ming');

function syncCreatorPreset(kind) {
  const size = creatorInputValue(kind === 'real' ? 'creatorRealSize' : 'creatorAnimaSize').split('x').map(Number);
  const prefix = kind === 'real' ? 'creatorReal' : 'creatorAnima';
  if (size.length === 2 && size.every(Number.isFinite)) {
    document.getElementById(`${prefix}Width`).value = size[0];
    document.getElementById(`${prefix}Height`).value = size[1];
  }
}

function syncAnimaSizeChoice() {
  const select = document.getElementById('creatorAnimaSize');
  const width = document.getElementById('creatorAnimaWidth');
  const height = document.getElementById('creatorAnimaHeight');
  if (!select || !width || !height) return;
  const value = `${width.value}x${height.value}`;
  for (const option of [...select.options]) if (option.dataset.customSize) option.remove();
  if (![...select.options].some(option => option.value === value)) {
    const option = document.createElement('option');
    option.value = value;
    option.dataset.customSize = '1';
    option.textContent = `${width.value} × ${height.value} · 현재 크기`;
    select.append(option);
  }
  select.value = value;
}

function applyAnimaPreset(profileId) {
  const profile = window.PromptExtractor?.animaProfile?.(profileId);
  if (!profile) return;
  const choices = creatorModelChoicesCache?.anima;
  const onDisk = !choices || (choices.models || []).some(item => item.name.toLowerCase() === profile.file.toLowerCase());
  if (!onDisk) {
    showToast(`${profile.label} 모델 파일이 없습니다.`);
    return;
  }
  creatorModelSelection.anima = profile.id === 'base' ? '' : profile.file;
  document.getElementById('creatorAnimaSteps').value = String(profile.steps);
  document.getElementById('creatorAnimaCfg').value = String(profile.cfg);
  document.getElementById('creatorAnimaSampler').value = profile.sampler;
  document.getElementById('creatorAnimaScheduler').value = profile.scheduler;
  const prompt = document.getElementById('creatorAnimaPrompt');
  const imagePrompt = document.getElementById('creatorAnimaImagePrompt');
  if (prompt) prompt.value = PromptExtractor.shapeAnimaPrompt(prompt.value, profile.id);
  if (imagePrompt && imagePrompt.value.trim()) imagePrompt.value = PromptExtractor.shapeAnimaPrompt(imagePrompt.value, profile.id);
  document.getElementById('creatorAnimaNegative').value = profile.negative;
  const randomNegative = document.getElementById('creatorAnimaRandomNegative');
  if (randomNegative) randomNegative.value = profile.negative;
  renderCreatorModelPicker('anima');
  renderCreatorAnimaLoras();
  syncCreatorSamplerRecommend();
  if (typeof renderCreatorFeatureTests === 'function') renderCreatorFeatureTests();
  if (typeof syncAnimaDenoiseUi === 'function') syncAnimaDenoiseUi();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
  showToast(`${profile.label} 기본값 · ${profile.steps}스텝 · CFG ${profile.cfg} · ${profile.samplerLabel} · ${profile.schedulerLabel}`);
}

// TagCanvas ports, applied to the converted prompt just before it is sent:
// - image style toggle: only the mode is passed; main.js (image-style.js) puts the phrase in front.
// - pose cards: fragments of the cards chosen for this field that the AI conversion dropped are put back.
function creatorApplyStyleAndCards(call, { cards = true } = {}) {
  if (!call || typeof call !== 'object' || typeof window === 'undefined') return call;
  const kind = String(call.kind || '');
  const styleMode = window.GemmaImageStyleUI?.modeFor ? window.GemmaImageStyleUI.modeFor(kind) : 'off';
  if (styleMode && styleMode !== 'off') call.imageStyle = styleMode;
  if (cards && window.GemmaPoseBrowser?.selectionForField && window.GemmaPoseCatalog?.ensureFragmentsInPrompt && typeof call.prompt === 'string' && call.prompt.trim()) {
    const slot = typeof creatorConversionSlotId === 'function' ? String(creatorConversionSlotId(kind, call.mode) || '') : '';
    const fieldId = slot.split(':')[0];
    if (fieldId) {
      const pick = window.GemmaPoseBrowser.selectionForField(fieldId, { kind });
      if (pick.fragments.length) {
        const out = window.GemmaPoseCatalog.ensureFragmentsInPrompt(call.prompt, pick.fragments, pick.dialect);
        if (out.added.length) {
          call.prompt = out.text;
          call.poseCardsAdded = out.added;
        }
      }
    }
  }
  return call;
}

function creatorGenerationOptions() {
  if (state.creatorTab === 'video') {
    const randomMode = elements.creatorVideoMode.value === 'random';
    const mode = creatorVideoBaseMode();
    const v2vMode = (['v2v', 'controlnet'].includes(mode));
    const generatedAudio = !v2vMode && (randomMode ? creatorChecked('creatorVideoRandomAudioEnabled') : elements.creatorEnableVideoAudio.checked);
    return {
      kind: 'video',
      videoModel: creatorVideoModel(),
      useReference: creatorVideoReferenceEnabled(),
      ...motionBoosterOptions(),
      mode,
      controlStrength: Number(creatorInputValue('creatorControlStrength')),
      identityCrop: v2vMode && creatorChecked('creatorReferenceIdentityCrop'),
      identityPriority: mode === 'v2v' && creatorInputValue('creatorReferencePriority') === 'identity',
      quality: creatorVideoQuality(), steps: currentCreatorVideoSteps(),
      size: calculatedVideoSize(),
      duration: Number(creatorInputValue('creatorVideoDuration')),
      ...creatorSeedChoice('creatorVideoSeed', 'creatorVideoRandomSeed'),
      sourceImage: state.creatorSourceImage,
      sourceVideo: state.creatorSourceVideo,
      prompt: randomMode ? currentCreatorRandomPrompt('video') : v2vMode ? '' : creatorInputValue(mode === 'image' ? 'creatorImageVideoPrompt' : 'creatorTextVideoPrompt'),
      enableAudio: v2vMode ? elements.creatorV2VIncludeAudio.checked : generatedAudio,
      includeReferenceAudio: v2vMode && elements.creatorV2VIncludeAudio.checked,
      audioPrompt: generatedAudio ? creatorInputValue(randomMode ? 'creatorVideoRandomAudio' : 'creatorAudioPrompt') : '',
      useSpeech: !randomMode && generatedAudio && elements.creatorUseSpeech.checked,
      dialogue: !randomMode && generatedAudio ? creatorInputValue('creatorDialogue') : '',
      saveAnimatedWebp: creatorChecked('creatorSaveWebp'),
      ...creatorTabLoraOptions('video'),
      outputDir: creatorInputValue('creatorVideoOutput')
    };
  }
  if (state.creatorTab === 'moss') {
    const mossText = creatorInputValue('creatorMossMode') === 'text';
    const useMossSnapRef = mossText && creatorChecked('creatorMossUseSnapRef');
    const numOr = (id, fallback) => {
      const raw = creatorInputValue(id);
      return raw === '' ? fallback : Number(raw);
    };
    return {
      kind:'moss', useLoras: creatorChecked('creatorMossUseLoras'),
      loras: creatorTabLoraSlots.moss.filter(slot => slot.enabled && slot.name).map(slot => ({name: slot.name, strength: slot.strength})),
      mode:creatorInputValue('creatorMossMode'), sourceImage:state.creatorMossSourceImage || '', denoise:Number(creatorInputValue('creatorMossDenoise')),
      sampler:creatorInputValue('creatorMossSampler'), scheduler:creatorInputValue('creatorMossScheduler'),
      ...window.MossInpaint.options(), prompt:creatorInputValue('creatorMossPrompt'), negative:creatorInputValue('creatorMossNegative'),
      size:creatorInputValue('creatorMossSize'), steps:Number(creatorInputValue('creatorMossSteps')), cfg:Number(creatorInputValue('creatorMossCfg')),
      shift:Number(creatorInputValue('creatorMossShift')), ...creatorSeedChoice('creatorMossSeed', 'creatorMossRandomSeed'), slg:creatorChecked('creatorMossSlg'),
      useSnapRef: useMossSnapRef,
      snapRefImage: state.creatorMossSnapRefImage || '',
      snapRefImage2: state.creatorMossSnapRefImage2 || '',
      snapRefImage3: state.creatorMossSnapRefImage3 || '',
      snapRefImage4: state.creatorMossSnapRefImage4 || '',
      snapRefWeight1: numOr('creatorMossSnapRefWeight1', 1),
      snapRefWeight2: numOr('creatorMossSnapRefWeight2', 1),
      snapRefWeight3: numOr('creatorMossSnapRefWeight3', 1),
      snapRefWeight4: numOr('creatorMossSnapRefWeight4', 1),
      snapRefStrength: numOr('creatorMossSnapRefStrength', 1),
      snapRefFidelity: numOr('creatorMossSnapRefFidelity', 1),
      snapRefBackground: ['auto', 'remove', 'keep'].includes(creatorInputValue('creatorMossSnapRefBackground')) ? creatorInputValue('creatorMossSnapRefBackground') : 'auto',
      snapRefOfficialPresetUsed: Boolean(state.creatorSnapRefOfficialPresetUsed),
      snapRefWorkflowId: state.creatorSnapRefWorkflowId || '',
      useRsSampler: mossText && !useMossSnapRef && creatorChecked('creatorMossUseRsSampler'), rsCommonPrompt: creatorInputValue('creatorMossRsCommon'),
      useCamera: mossText && !useMossSnapRef && creatorChecked('creatorMossUseCamera'), cameraAzimuth: Number(creatorInputValue('creatorMossCameraAzimuth')), cameraElevation: Number(creatorInputValue('creatorMossCameraElevation')), cameraDistance: Number(creatorInputValue('creatorMossCameraDistance')), cameraRoll: Number(creatorInputValue('creatorMossCameraRoll')), cameraStrength: Number(creatorInputValue('creatorMossCameraStrength')), cameraLoraStrength: Number(creatorInputValue('creatorMossCameraLora')), cameraExtra: creatorInputValue('creatorMossCameraExtra'), cameraAllowDownload: true,
      modelName: creatorModelSelection.moss
    };
  }
  if (state.creatorTab === 'qwen') {
    const qwenResolved = window.ModelPresets?.resolveModelKey?.('qwen', creatorModelSelection.qwen);
    const isNoctQ = qwenResolved?.baseModelKey === 'qwen:noctq';
    const qwenCfg = isNoctQ ? (Number(creatorInputValue('creatorQwenCfg')) || 3) : 1;
    const qwenNeg = isNoctQ ? creatorInputValue('creatorQwenNegative') : '';
    return {
      kind: 'qwen',
      modelName: creatorModelSelection.qwen,
      useLoras: creatorChecked('creatorQwenUseLoras'),
      loras: creatorTabLoraSlots.qwen.filter(slot => slot.enabled && slot.name).map(slot => ({ name: slot.name, strength: slot.strength })),
      sourceImages: [...(state.creatorQwenCompositeImages || [])],
      mode: creatorInputValue('creatorQwenMode'),
      sourceImage: state.creatorQwenSourceImage || '',
      prompt: creatorInputValue('creatorQwenPrompt'),
      negativePrompt: qwenNeg,
      size: creatorInputValue('creatorQwenSize'),
      steps: Number(creatorInputValue('creatorQwenSteps')),
      cfg: qwenCfg,
      scheduler: creatorInputValue('creatorQwenScheduler'),
      ...creatorSeedChoice('creatorQwenSeed', 'creatorQwenRandomSeed')
    };
  }
  if (state.creatorTab === 'ming') {
    const mingMode = creatorInputValue('creatorMingMode') || 'text';
    const mingFormat = creatorInputValue('creatorMingFormat') === 'json' ? 'json' : 'natural';
    const mingPrompt = creatorInputValue('creatorMingPrompt');
    const isStructuredJson = mingMode === 'text' && (mingFormat === 'json' || String(mingPrompt || '').trim().startsWith('{'));
    const multiImgs = Array.isArray(state.creatorMingSourceImages) ? state.creatorMingSourceImages.filter(Boolean).slice(0, 8) : [];
    const primarySource = (mingMode === 'image' ? (multiImgs[0] || state.creatorMingSourceImage) : state.creatorMingSourceImage) || multiImgs[0] || '';
    const sourceImages = mingMode === 'image'
      ? (multiImgs.length ? multiImgs : (primarySource ? [primarySource] : []))
      : (primarySource ? [primarySource] : []);
    const layerKeepAspect = mingMode === 'layer' ? creatorChecked('creatorMingKeepAspect') : false;
    const layerLongEdge = Number(creatorInputValue('creatorMingLayerLongEdge') || 1024);
    const layerPlanned = mingMode === 'layer' && layerKeepAspect && primarySource && typeof plannedMingLayerSize === 'function'
      ? plannedMingLayerSize(primarySource, layerLongEdge)
      : '';
    const effectiveSize = layerPlanned || creatorInputValue('creatorMingSize') || '1024x1024';
    return {
      kind: 'ming',
      mode: mingMode,
      modelName: creatorModelSelection.ming || (mingMode === 'layer' ? 'ming_image_0.2_design_layer_int8_convrot.safetensors' : ''),
      mingFormat,
      structuredJson: isStructuredJson,
      transparentBg: mingMode === 'text' && creatorChecked('creatorMingTransparent'),
      sourceImage: primarySource,
      sourceImages,
      layerKeepAspect,
      layerLongEdge,
      mingRegions: creatorInputValue('creatorMingRegions'),
      prompt: mingPrompt,
      negativePrompt: mingMode === 'layer' ? creatorInputValue('creatorMingNegative') : '',
      size: effectiveSize,
      mingSize: effectiveSize,
      steps: Number(creatorInputValue('creatorMingSteps')) || 12,
      sampler: creatorInputValue('creatorMingSampler') || (mingMode === 'image' ? 'lcm' : 'euler'),
      scheduler: creatorInputValue('creatorMingScheduler') || 'simple',
      cfg: mingMode === 'layer' ? (Number(creatorInputValue('creatorMingCfg')) || 2) : 1,
      baseShift: (() => { const n = Number(creatorInputValue('creatorMingBaseShift')); return Number.isFinite(n) && creatorInputValue('creatorMingBaseShift') !== '' ? n : 0.5; })(),
      maxShift: (() => { const n = Number(creatorInputValue('creatorMingMaxShift')); return Number.isFinite(n) && creatorInputValue('creatorMingMaxShift') !== '' ? n : 1.15; })(),
      layers: Number(creatorInputValue('creatorMingLayers') || 5),
      attentionBackend: creatorInputValue('creatorMingAttention') || 'comfy kitchen attention',
      useLoras: creatorChecked('creatorMingUseLoras'),
      loras: creatorTabLoraSlots.ming.filter(slot => slot.enabled && slot.name).map(slot => ({ name: slot.name, strength: slot.strength })),
      ...creatorSeedChoice('creatorMingSeed', 'creatorMingRandomSeed')
    };
  }
  if (state.creatorTab === 'real') {
    const isRealRaw = window.ModelPresets?.resolveModelKey?.('real', creatorModelSelection.real)?.baseModelKey === 'real:raw';
    const rawCfgValue = Number(creatorInputValue('creatorRealCfg'));
    const realCfg = isRealRaw
      ? (Number.isFinite(rawCfgValue) && rawCfgValue >= 2 ? rawCfgValue : 3.5)
      : (rawCfgValue === 0 ? 0 : 1);
    return { mode:elements.creatorRealMode.value === 'random' ? 'text' : creatorInputValue('creatorRealMode'),sourceImage:state.creatorRealSourceImage,referenceStrength:Number(creatorInputValue('fineReferenceStrength')),referenceMethod:creatorInputValue('fineReferenceMethod'),referenceCrop:FineV4Crop.crop(),...FineV4Inpaint.options(),editFidelity:Number(creatorInputValue('fineEditFidelity')),editGrounding:Number(creatorInputValue('fineEditGrounding')),editTask:creatorInputValue('fineEditTask') === 'general' ? 'general' : 'identity',editPlacement:creatorInputValue('fineEditPlacement'),kind:'real',size:`${creatorInputValue('creatorRealWidth')}x${creatorInputValue('creatorRealHeight')}`,steps:Number(creatorInputValue('creatorRealSteps')),cfg:realCfg,promptStrength:isRealRaw,...creatorSeedChoice('creatorRealSeed', 'creatorRealRandomSeed'),sampler:creatorInputValue('creatorRealSampler'),scheduler:creatorInputValue('creatorRealScheduler'),prompt:elements.creatorRealMode.value === 'random' ? currentCreatorRandomPrompt('real') : creatorInputValue('creatorRealPrompt'),negativePrompt:creatorInputValue(elements.creatorRealMode.value === 'random' ? 'creatorRealRandomNegative' : 'fineNegativePrompt'),useTextFusionLora:creatorChecked('creatorRealUseTextFusionLora'),textFusionStrength:Number(creatorInputValue('creatorRealTextFusionStrength')),...creatorTabLoraOptions('real'),modelName:creatorModelSelection.real,outputDir:creatorInputValue('creatorRealOutput')};
  }
  const v3 = creatorAnimaSnapRefV3Form();
  return {
    kind: 'anima', size: `${creatorInputValue('creatorAnimaWidth')}x${creatorInputValue('creatorAnimaHeight')}`, steps: Number(creatorInputValue('creatorAnimaSteps')),
    cfg: Number(creatorInputValue('creatorAnimaCfg')), ...creatorSeedChoice('creatorAnimaSeed', 'creatorAnimaRandomSeed'),
    animaPostprocess: elements.creatorAnimaMode.value === 'nude' || creatorAnimaPipeline(true).mode === 'detail' ? 'none' : creatorInputValue('creatorAnimaPostprocess') || 'none',
    animaPipeline: creatorAnimaPipeline(true),
    animaQuality: creatorAnimaPipeline(true),
    mode: elements.creatorAnimaMode.value === 'random' ? 'text' : creatorInputValue('creatorAnimaMode'),
    ...(elements.creatorAnimaMode.value === 'random' ? { presetMode: 'random' } : {}),
    sourceImage: state.creatorAnimaSourceImage,
    ...(elements.creatorAnimaMode.value === 'image' ? (() => {
      const plan = computeAnimaImagePlanUi();
      return {
        animaKeepAspect: plan.keepAspect,
        animaImageSizeBasis: plan.basis,
        animaImageFitMode: plan.fitMode,
        ...(plan.srcW > 0 && plan.srcH > 0 ? { sourceWidth: plan.srcW, sourceHeight: plan.srcH } : {}),
        size: plan.basis === 'custom'
          ? `${creatorInputValue('creatorAnimaWidth')}x${creatorInputValue('creatorAnimaHeight')}`
          : `${plan.width}x${plan.height}`
      };
    })() : {}),
    denoise: Number(creatorInputValue('creatorAnimaDenoise')),
    prompt: elements.creatorAnimaMode.value === 'random' ? currentAnimaRandomPrompt() : creatorInputValue(elements.creatorAnimaMode.value === 'image' ? 'creatorAnimaImagePrompt' : elements.creatorAnimaMode.value === 'nude' ? 'creatorAnimaNudePrompt' : 'creatorAnimaPrompt'), negativePrompt: creatorInputValue(elements.creatorAnimaMode.value === 'random' ? 'creatorAnimaRandomNegative' : 'creatorAnimaNegative'), sampler: creatorInputValue('creatorAnimaSampler'), scheduler: creatorInputValue('creatorAnimaScheduler'),
    useLoras: elements.creatorAnimaMode.value !== 'nude' && elements.creatorAnimaUseLoras.checked,
    useSnapRef: elements.creatorAnimaMode.value === 'text' && creatorChecked('creatorAnimaUseSnapRef'),
    snapRefMode: ['char', 'style', 'mix'].includes(creatorInputValue('creatorAnimaSnapRefMode')) ? creatorInputValue('creatorAnimaSnapRefMode') : 'cs',
    snapRefStrength: Number(creatorInputValue('creatorAnimaSnapRefStrength')),
    snapRefFidelity: creatorInputValue('creatorAnimaSnapRefFidelity') === '' ? 1 : Number(creatorInputValue('creatorAnimaSnapRefFidelity')),
    useRsSampler: elements.creatorAnimaMode.value !== 'image' && elements.creatorAnimaMode.value !== 'nude' && creatorChecked('creatorAnimaUseRsSampler') && !(elements.creatorAnimaMode.value === 'text' && creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix'),
    rsCommonPrompt: creatorInputValue('creatorAnimaRsCommon'),
    useCamera: elements.creatorAnimaMode.value === 'text' && creatorChecked('creatorAnimaUseCamera') && !(creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix'),
    cameraAzimuth: Number(creatorInputValue('creatorAnimaCameraAzimuth')),
    cameraElevation: Number(creatorInputValue('creatorAnimaCameraElevation')),
    cameraDistance: Number(creatorInputValue('creatorAnimaCameraDistance')),
    cameraRoll: Number(creatorInputValue('creatorAnimaCameraRoll')),
    cameraStrength: Number(creatorInputValue('creatorAnimaCameraStrength')),
    cameraLoraStrength: Number(creatorInputValue('creatorAnimaCameraLora')),
    cameraExtra: creatorInputValue('creatorAnimaCameraExtra'),
    cameraAllowDownload: true,
    ...(elements.creatorAnimaMode.value === 'text' && creatorChecked('creatorAnimaUseSnapRef')
      ? {
        snapRefVersion: 'v3',
        snapRefAdapter: creatorLastFeatureStatus?.snapRefV3Adapter || '',
        ...(v3.legacy ? {} : { snapRefReferences: v3.references }),
        snapRefCount: creatorInputValue('creatorAnimaSnapRefCount'),
        snapRefOfficialPresetUsed: Boolean(state.creatorSnapRefOfficialPresetUsed),
        snapRefWorkflowId: state.creatorSnapRefWorkflowId || ''
      } : {}),
    ...(v3.twoCharacters ? { snapRefTwoCharacters: true } : {}),
    snapRefImage: (v3.mix || v3.twoCharacters) ? v3.image1 : (state.creatorAnimaSnapRefImage || ''),
    snapRefImage2: (v3.mix || v3.twoCharacters) ? v3.image2 : (state.creatorAnimaSnapRefImage2 || ''),
    snapRefImage3: (v3.mix || v3.twoCharacters) ? '' : (state.creatorAnimaSnapRefImage3 || ''),
    snapRefWeight1: (v3.mix || v3.twoCharacters) ? 1 : Number(creatorInputValue('creatorAnimaSnapRefWeight1')),
    snapRefWeight2: (v3.mix || v3.twoCharacters) ? 1 : Number(creatorInputValue('creatorAnimaSnapRefWeight2')),
    snapRefWeight3: Number(creatorInputValue('creatorAnimaSnapRefWeight3')),
    ...(v3.mix ? {
      snapRefMixStyleImage: v3.styleImage,
      snapRefMixCharacterMode: v3.mixCharacterMode,
      snapRefMixCharacterStrength: v3.mixCharacterStrength,
      snapRefMixStyleStrength: v3.mixStyleStrength
    } : {}),
    loras: creatorAnimaLoraSlots.filter(slot => slot.enabled && slot.name).map(slot => ({ name: slot.name, strength: slot.strength })),
    modelName: creatorModelSelection.anima,
    outputDir: creatorInputValue('creatorAnimaOutput')
  };
}

const creatorPersistedIds = ['creatorMossMode','creatorMossDenoise','creatorMossSampler','creatorMossScheduler','creatorMossPrompt','creatorMossNegative','creatorMossSize','creatorMossSteps','creatorMossCfg','creatorMossShift','creatorMossSeed','creatorMossMemo','creatorMingMode','creatorMingSize','creatorMingLayerLongEdge','creatorMingFormat','creatorMingSteps','creatorMingSampler','creatorMingScheduler','creatorMingCfg','creatorMingBaseShift','creatorMingMaxShift','creatorMingLayers','creatorMingAttention','creatorMingSeed','creatorMingRegions','creatorMingPrompt','creatorMingNegative','creatorVideoModel', 'creatorVideoBeta5Steps', 'creatorVideoTriPrismSteps', 'creatorRealRolledTags', 'creatorRealFixedTags', 'creatorRealRandomCount', 'creatorVideoRolledTags', 'creatorVideoFixedTags', 'creatorVideoRandomCount', 'creatorRealRandomNegative', 'creatorVideoRandomAudio', 'creatorAnimaRolledTags', 'creatorAnimaRandomNegative', 'creatorAnimaFixedTags', 'creatorAnimaRandomCount', 'creatorQwenClothingScope','creatorQwenMode','creatorQwenSize','creatorQwenSteps','creatorQwenScheduler','creatorQwenSeed','creatorQwenPrompt','fineNegativePrompt', 'creatorReferencePriority',
  'creatorVideoBoosterTextSteps', 'creatorVideoBoosterTextTurboSteps', 'creatorVideoBoosterImageSteps', 'creatorVideoBoosterImageTurboSteps', 'creatorVideoMotionBoosterTurboSteps', 'creatorVideoBoosterControlSteps', 'creatorVideoBoosterControlTurboSteps',
  'creatorVideoMotionBoosterStrength', 'creatorVideoMotionBoosterSteps',
  'creatorVideoStandardSteps', 'creatorVideoTurboSteps', 'creatorVideoReferenceSteps', 'creatorVideoControlStandardSteps', 'creatorVideoControlTurboSteps', 'creatorControlStrength',
  'creatorVideoMode', 'creatorVideoQuality', 'creatorVideoAspect', 'creatorVideoMegapixels', 'creatorVideoDuration', 'creatorVideoSeed', 'creatorTextVideoPrompt', 'creatorImageVideoPrompt', 'creatorAudioPrompt', 'creatorQwenCfg', 'creatorQwenNegative',
  'creatorDialogue', 'creatorVideoOutput', 'creatorRealMode', 'fineEditFidelity', 'fineEditGrounding', 'fineEditTask', 'fineEditPlacement', 'fineInpaintDenoise', 'fineInpaintInner', 'fineInpaintPromptMode', 'fineReferenceStrength', 'fineReferenceMethod', 'fineCropX', 'fineCropY', 'fineCropW', 'fineCropH', 'creatorRealSize', 'creatorRealWidth', 'creatorRealHeight', 'creatorRealSteps', 'creatorRealCfg', 'creatorRealSampler', 'creatorRealScheduler', 'creatorRealSeed', 'creatorRealPrompt', 'creatorRealMemo', 'creatorRealTextFusionStrength', 'creatorRealHiresUpscaler', 'creatorRealHiresDenoise', 'creatorRealHiresScale', 'creatorRealOutput',
  'creatorAnimaMode', 'creatorAnimaDenoise', 'creatorAnimaImageSizeBasis', 'creatorAnimaImageFitMode', 'creatorAnimaSize', 'creatorAnimaWidth', 'creatorAnimaHeight', 'creatorAnimaSteps', 'creatorAnimaCfg', 'creatorAnimaSampler', 'creatorAnimaScheduler', 'creatorAnimaSeed', 'creatorAnimaPrompt', 'creatorAnimaImagePrompt', 'creatorAnimaNudePrompt', 'creatorAnimaNegative', 'creatorAnimaMemo', 'creatorAnimaOutput', 'creatorAnimaSnapRefMode', 'creatorAnimaSnapRefMixCharacterMode', 'creatorAnimaSnapRefMixCharacterStrength', 'creatorAnimaSnapRefMixStyleStrength', 'creatorAnimaSnapRefStrength', 'creatorAnimaSnapRefFidelity', 'creatorAnimaSnapRefCount', 'creatorAnimaSnapRefWeight1', 'creatorAnimaSnapRefWeight2', 'creatorAnimaSnapRefWeight3', 'creatorAnimaRsCommon', 'creatorAnimaCameraAzimuth', 'creatorAnimaCameraElevation', 'creatorAnimaCameraDistance', 'creatorAnimaCameraRoll', 'creatorAnimaCameraStrength', 'creatorAnimaCameraLora', 'creatorAnimaCameraExtra', 'creatorMossSnapRefStrength', 'creatorMossSnapRefFidelity', 'creatorMossSnapRefBackground', 'creatorMossSnapRefWeight1', 'creatorMossSnapRefWeight2', 'creatorMossSnapRefWeight3', 'creatorMossSnapRefWeight4', 'creatorMossRsCommon', 'creatorMossCameraAzimuth', 'creatorMossCameraElevation', 'creatorMossCameraDistance', 'creatorMossCameraRoll', 'creatorMossCameraStrength', 'creatorMossCameraLora', 'creatorMossCameraExtra',
  'creatorGenerateCount', 'creatorAnimaPostprocess',
  'creatorAnimaQualityMode', 'creatorAnimaQualityMethod', 'creatorAnimaQualityScale', 'creatorAnimaQualityFacePolicy', 'creatorAnimaQualityScopeProfile', 'creatorAnimaQualityFaceSize', 'creatorAnimaHiresDenoise'
];

const creatorPersistedChecks = ['creatorMossRandomSeed','creatorMossSlg','creatorMossUseSnapRef','creatorMossUseRsSampler','creatorMossRsAutoLines','creatorMossUseCamera','creatorMingRandomSeed','creatorMingTransparent','creatorMingKeepAspect','creatorAnimaKeepAspect','creatorMingUseLoras','creatorVideoRandomAudioEnabled', 'creatorQwenRandomSeed','creatorVideoUseReference', 'creatorAnimaUseSnapRef', 'creatorAnimaSnapRefTwoCharacters', 'creatorAnimaUseRsSampler', 'creatorAnimaRsAutoLines', 'creatorAnimaUseCamera', 'creatorReferenceIdentityCrop','creatorVideoUseMotionBooster', 'creatorEnableVideoAudio', 'creatorV2VIncludeAudio', 'creatorUseSpeech', 'creatorSaveWebp', 'creatorVideoRandomSeed', 'creatorRealRandomSeed', 'creatorRealUseTextFusionLora', 'creatorAnimaRandomSeed', 'creatorAnimaUseLoras', 'creatorRealUseLoras', 'creatorVideoUseLoras',
  'creatorAnimaQualityFace', 'creatorAnimaQualityEyes', 'creatorAnimaQualityUpscale', 'creatorAnimaQualityHires', 'creatorAnimaQualityMultiFace', 'creatorAnimaSpectrum'
];
let creatorSaveTimer = 0;

function saveCreatorForm(options = {}) {
  const values = Object.fromEntries(creatorPersistedIds.map(id => [id, creatorInputValue(id)]));
  for (const id of creatorPersistedChecks) values[id] = creatorChecked(id);
  values.fineV4R2IVersion = 1;
  values.fineV4IntegrationVersion = 1;
  values.creatorSourceImage = state.creatorSourceImage;
  values.creatorSourceVideo = state.creatorSourceVideo;
  values.creatorQwenCompositeImages = state.creatorQwenCompositeImages || [];
  values.creatorMossSourceImage = state.creatorMossSourceImage || '';
  values.creatorQwenSourceImage = state.creatorQwenSourceImage || '';
  values.creatorMingSourceImages = (state.creatorMingSourceImages || []).filter(p => typeof p === 'string' && p).slice(0, 8);
  values.creatorMingSourceImage = state.creatorMingSourceImage || values.creatorMingSourceImages[0] || '';
  const activeMingMode = typeof lastCreatorMingMode === 'string' && lastCreatorMingMode ? lastCreatorMingMode : (creatorInputValue('creatorMingMode') || 'text');
  if (activeMingMode === (creatorInputValue('creatorMingMode') || 'text')) {
    state.creatorMingModePrompts = { ...(state.creatorMingModePrompts || {}), [activeMingMode]: creatorInputValue('creatorMingPrompt') };
  }
  values.creatorMingModePrompts = state.creatorMingModePrompts;
  values.creatorRealSourceImage = state.creatorRealSourceImage;
  values.creatorAnimaSourceImage = state.creatorAnimaSourceImage;
  values.creatorAnimaSnapRefImage = state.creatorAnimaSnapRefImage || '';
  values.creatorAnimaSnapRefImage2 = state.creatorAnimaSnapRefImage2 || '';
  values.creatorAnimaSnapRefImage3 = state.creatorAnimaSnapRefImage3 || '';
  values.creatorAnimaSnapRefDuoImage1 = state.creatorAnimaSnapRefDuoImage1 || '';
  values.creatorAnimaSnapRefDuoImage2 = state.creatorAnimaSnapRefDuoImage2 || '';
  values.creatorAnimaSnapRefMixStyleImage = state.creatorAnimaSnapRefMixStyleImage || '';
  values.creatorAnimaSnapRefMixSlots = typeof normalizeAnimaSnapRefMixSlots === 'function'
    ? normalizeAnimaSnapRefMixSlots(state.creatorAnimaSnapRefMixSlots)
    : (Array.isArray(state.creatorAnimaSnapRefMixSlots) ? state.creatorAnimaSnapRefMixSlots : []);
  values.creatorAnimaSnapRefReferences = typeof normalizeAnimaSnapRefMixSlots === 'function'
    ? normalizeAnimaSnapRefMixSlots(state.creatorAnimaSnapRefReferences)
    : (Array.isArray(state.creatorAnimaSnapRefReferences) ? state.creatorAnimaSnapRefReferences : []);
  values.creatorAnimaSnapRefLegacy = typeof creatorChecked === 'function' ? creatorChecked('creatorAnimaSnapRefLegacy') : false;
  values.creatorAnimaSnapRefImageSplit = 1;
  values.creatorAnimaSnapRefFolded = state.creatorAnimaSnapRefFolded === true;
  values.creatorAnimaSnapRefExtrasFolded = state.creatorAnimaSnapRefExtrasFolded !== false;
  values.creatorMossSnapRefImage = state.creatorMossSnapRefImage || '';
  values.creatorMossSnapRefImage2 = state.creatorMossSnapRefImage2 || '';
  values.creatorMossSnapRefImage3 = state.creatorMossSnapRefImage3 || '';
  values.creatorMossSnapRefImage4 = state.creatorMossSnapRefImage4 || '';
  values.creatorMossSnapRefFolded = state.creatorMossSnapRefFolded === true;
  values.creatorMossSnapRefExtrasFolded = state.creatorMossSnapRefExtrasFolded !== false;
  values.creatorAnimaRsFolded = state.creatorAnimaRsFolded === true;
  values.creatorAnimaCameraFolded = state.creatorAnimaCameraFolded === true;
  values.creatorMossRsFolded = state.creatorMossRsFolded === true;
  values.creatorMossCameraFolded = state.creatorMossCameraFolded === true;
  values.creatorAnimaLoras = creatorAnimaLoraSlots;
  values.creatorRealLoras = creatorTabLoraSlots.real;
  values.creatorVideoLoras = creatorTabLoraSlots.video;
  values.creatorQwenLoras = creatorTabLoraSlots.qwen;
  values.creatorMossLoras = creatorTabLoraSlots.moss;
  values.creatorMingLoras = creatorTabLoraSlots.ming;
  values.creatorRealModelName = creatorModelSelection.real;
  values.creatorAnimaModelName = creatorModelSelection.anima;
  values.creatorQwenModelName = creatorModelSelection.qwen;
  values.creatorMossModelName = creatorModelSelection.moss;
  values.creatorMingModelName = creatorModelSelection.ming;
  values.creatorMossNormalModelName = typeof creatorMossModeModels !== 'undefined' ? creatorMossModeModels.normal : String(creatorModelSelection.moss || '');
  values.creatorMossSnapRefModelName = typeof creatorMossModeModels !== 'undefined' ? creatorMossModeModels.snapRef : null;
  const rawForm = localStorage.getItem('gemma-studio-creator-form');
  let previous = null;
  if (rawForm != null) {
    try { previous = JSON.parse(rawForm); } catch { previous = {}; }
  }
  const pinBox = document.getElementById('creatorFindOtherNamesToggle');
  const explicit = pinBox ? pinBox.checked === true : undefined;
  const pinVersion = window.PromptContract
    ? window.PromptContract.pinPolicyForSave(previous, explicit)
    : (explicit === true ? 2 : (explicit === false ? null : (previous && Number(previous.pinPolicyVersion) === 2 ? 2 : null)));
  if (pinVersion === 2) values.pinPolicyVersion = 2;
  localStorage.setItem('gemma-studio-creator-form', JSON.stringify(values));
  if (!options.silent) creatorFormRevision += 1;
}

function scheduleCreatorFormSave() {
  const silent = creatorFormSilentDepth > 0;
  if (!silent) {
    creatorFormRevision += 1;
    if (creatorActiveRequestId && window.gemma && typeof window.gemma.invalidateCreatorRequest === 'function') {
      window.gemma.invalidateCreatorRequest(creatorActiveRequestId);
    }
  }
  clearTimeout(creatorSaveTimer);
  creatorSaveTimer = setTimeout(() => saveCreatorForm({ silent: true }), 180);
}

function restoreCreatorForm() {
  let migratedRealDefaults = false;
  let healedBlankSeed = false;
  creatorFormSilentDepth += 1;
  try {
    const rawForm = localStorage.getItem('gemma-studio-creator-form');
    const stored = rawForm == null ? '{}' : rawForm;
    const pinSource = rawForm == null ? null : JSON.parse(stored);
    const previous = pinSource || {};
    const pinBox = document.getElementById('creatorFindOtherNamesToggle');
    if (pinBox) {
      const version = window.PromptContract
        ? window.PromptContract.resolvePinPolicyVersion(pinSource)
        : (pinSource == null ? 2 : (Number(pinSource.pinPolicyVersion) === 2 ? 2 : 1));
      pinBox.checked = version === 2;
    }
    if (previous.fineV4IntegrationVersion !== 1) {
      if (!localStorage.getItem('gemma-studio-before-finev4')) localStorage.setItem('gemma-studio-before-finev4', stored);
      migratedRealDefaults = true;
    }
    const values = FineV4Settings.migrate(previous);
    if (!values.fineV4R2IVersion) {
      if (values.creatorRealMode === 'image') values.creatorRealMode = 'reference';
      values.fineReferenceStrength = '0.85';
      migratedRealDefaults = true;
    }
    if ('finePrePrompt' in values || 'finePostPrompt' in values) {
      values.creatorRealPrompt = [values.finePrePrompt, values.creatorRealPrompt, values.finePostPrompt].map(v => String(v || '').trim()).filter(Boolean).join('. ');
      migratedRealDefaults = true;
    }
    if (values.creatorVideoMode === 'motion') values.creatorVideoMode = 'v2v';
    if (!values.creatorTextVideoPrompt && typeof values.creatorVideoPrompt === 'string') values.creatorTextVideoPrompt = values.creatorVideoPrompt;
    if (typeof values.creatorRandomSeed === 'boolean') {
      for (const id of ['creatorVideoRandomSeed', 'creatorRealRandomSeed', 'creatorAnimaRandomSeed']) if (values[id] === undefined) values[id] = values.creatorRandomSeed;
    }
    if (values.creatorAnimaRandomTags === true) values.creatorAnimaMode = 'random';
    for (const id of creatorPersistedIds) if (typeof values[id] === 'string' && document.getElementById(id)) document.getElementById(id).value = values[id];
    if (typeof values.creatorRealScheduler !== 'string') {
      const scheduler = document.getElementById('creatorRealScheduler');
      const sampler = document.getElementById('creatorRealSampler');
      if (scheduler && sampler) scheduler.value = sampler.value === 'euler' ? 'beta' : 'simple';
    }
    for (const id of creatorPersistedChecks) if (typeof values[id] === 'boolean' && document.getElementById(id)) document.getElementById(id).checked = values[id];
    if (!['text', 'random', 'reference', 'inpaint', 'edit'].includes(elements.creatorRealMode.value)) elements.creatorRealMode.value='text';
    const editTaskField = document.getElementById('fineEditTask');
    if (editTaskField && !['identity', 'general'].includes(editTaskField.value)) editTaskField.value = 'identity';
    const editPlaceField = document.getElementById('fineEditPlacement');
    if (editPlaceField && !['aligned (trained)', 'beside (right of target)', 'bag of features'].includes(editPlaceField.value)) editPlaceField.value = 'beside (right of target)';
    if (Array.isArray(values.creatorQwenCompositeImages)) state.creatorQwenCompositeImages = values.creatorQwenCompositeImages.filter(p => typeof p === 'string').slice(0,4);
    if (typeof values.creatorMossSourceImage === 'string') state.creatorMossSourceImage = values.creatorMossSourceImage;
    if (typeof values.creatorQwenSourceImage === 'string') state.creatorQwenSourceImage = values.creatorQwenSourceImage;
    if (Array.isArray(values.creatorMingSourceImages)) {
      state.creatorMingSourceImages = values.creatorMingSourceImages.filter(p => typeof p === 'string' && p).slice(0, 8);
    } else if (typeof values.creatorMingSourceImage === 'string' && values.creatorMingSourceImage) {
      state.creatorMingSourceImages = [values.creatorMingSourceImage];
    } else {
      state.creatorMingSourceImages = [];
    }
    state.creatorMingSourceImage = typeof values.creatorMingSourceImage === 'string' && values.creatorMingSourceImage
      ? values.creatorMingSourceImage
      : (state.creatorMingSourceImages[0] || '');
    if (state.creatorMingSourceImage && !state.creatorMingSourceImages.length) {
      state.creatorMingSourceImages = [state.creatorMingSourceImage];
    }
    if (window.PromptContract?.parseMingRegionsText) {
      state.creatorMingRegionsList = window.PromptContract.parseMingRegionsText(document.getElementById('creatorMingRegions')?.value || '');
    }
    if (values.creatorMingModePrompts && typeof values.creatorMingModePrompts === 'object') {
      state.creatorMingModePrompts = {
        text: String(values.creatorMingModePrompts.text || ''),
        image: String(values.creatorMingModePrompts.image || ''),
        layer: String(values.creatorMingModePrompts.layer || '')
      };
    } else {
      const mMode = ['text', 'image', 'layer'].includes(values.creatorMingMode) ? values.creatorMingMode : 'text';
      state.creatorMingModePrompts = { text: '', image: '', layer: '', [mMode]: String(values.creatorMingPrompt || '') };
    }
    if (typeof values.creatorSourceImage === 'string') state.creatorSourceImage = values.creatorSourceImage;
    if (typeof values.creatorSourceVideo === 'string') state.creatorSourceVideo = values.creatorSourceVideo;
    if (typeof values.creatorRealSourceImage === 'string') state.creatorRealSourceImage = values.creatorRealSourceImage;
    if (typeof values.creatorAnimaSourceImage === 'string') state.creatorAnimaSourceImage = values.creatorAnimaSourceImage;
    if (typeof values.creatorAnimaSnapRefImage === 'string') state.creatorAnimaSnapRefImage = values.creatorAnimaSnapRefImage;
    if (typeof values.creatorAnimaSnapRefImage2 === 'string') state.creatorAnimaSnapRefImage2 = values.creatorAnimaSnapRefImage2;
    for (const slot of [1, 2]) {
      const id = `creatorAnimaSnapRefDuoImage${slot}`;
      if (typeof values[id] === 'string') state[id] = values[id];
    }
    if (typeof values.creatorAnimaSnapRefImage3 === 'string') state.creatorAnimaSnapRefImage3 = values.creatorAnimaSnapRefImage3;
    else if (values.creatorAnimaSnapRefImageSplit !== 1 && typeof values.creatorAnimaReferenceImage === 'string' && values.creatorAnimaReferenceImage) {
      state.creatorAnimaSnapRefImage = values.creatorAnimaReferenceImage;
    }
    if (typeof values.creatorAnimaSnapRefMixStyleImage === 'string') state.creatorAnimaSnapRefMixStyleImage = values.creatorAnimaSnapRefMixStyleImage;
    state.creatorAnimaSnapRefMixSlots = typeof normalizeAnimaSnapRefMixSlots === 'function'
      ? normalizeAnimaSnapRefMixSlots(values.creatorAnimaSnapRefMixSlots)
      : (Array.isArray(values.creatorAnimaSnapRefMixSlots) ? values.creatorAnimaSnapRefMixSlots : []);
    state.creatorAnimaSnapRefReferences = typeof normalizeAnimaSnapRefMixSlots === 'function'
      ? normalizeAnimaSnapRefMixSlots(values.creatorAnimaSnapRefReferences)
      : (Array.isArray(values.creatorAnimaSnapRefReferences) ? values.creatorAnimaSnapRefReferences : []);
    const legacyEl = document.getElementById('creatorAnimaSnapRefLegacy');
    if (legacyEl) {
      legacyEl.checked = values.creatorAnimaSnapRefLegacy
        ?? (values.creatorAnimaUseSnapRef === true && Boolean(state.creatorAnimaSnapRefImage || state.creatorAnimaSnapRefDuoImage1));
    }
    if (typeof refreshAnimaSnapRefMixMeta === 'function') {
      refreshAnimaSnapRefMixMeta(state.creatorAnimaSnapRefReferences.map(slot => slot.path));
    }
    const fidNum = document.getElementById('creatorAnimaSnapRefFidelity');
    const fidRange = document.getElementById('creatorAnimaSnapRefFidelityRange');
    if (fidNum && fidRange && fidNum.value !== '') fidRange.value = fidNum.value;
    if (state.creatorAnimaSourceImage) refreshAnimaSourceMeta(state.creatorAnimaSourceImage);
    state.creatorAnimaSnapRefFolded = values.creatorAnimaSnapRefFolded === true;
    state.creatorAnimaSnapRefExtrasFolded = values.creatorAnimaSnapRefExtrasFolded !== false;
    if (typeof values.creatorMossSnapRefImage === 'string') state.creatorMossSnapRefImage = values.creatorMossSnapRefImage;
    if (typeof values.creatorMossSnapRefImage2 === 'string') state.creatorMossSnapRefImage2 = values.creatorMossSnapRefImage2;
    if (typeof values.creatorMossSnapRefImage3 === 'string') state.creatorMossSnapRefImage3 = values.creatorMossSnapRefImage3;
    if (typeof values.creatorMossSnapRefImage4 === 'string') state.creatorMossSnapRefImage4 = values.creatorMossSnapRefImage4;
    state.creatorMossSnapRefFolded = values.creatorMossSnapRefFolded === true;
    state.creatorMossSnapRefExtrasFolded = values.creatorMossSnapRefExtrasFolded !== false;
    state.creatorAnimaRsFolded = values.creatorAnimaRsFolded === true;
    state.creatorAnimaCameraFolded = values.creatorAnimaCameraFolded === true;
    state.creatorMossRsFolded = values.creatorMossRsFolded === true;
    state.creatorMossCameraFolded = values.creatorMossCameraFolded === true;
    creatorAnimaLoraSlots = normalizedAnimaLoraSlots(values.creatorAnimaLoras);
    creatorTabLoraSlots.real = normalizedAnimaLoraSlots(values.creatorRealLoras);
    creatorTabLoraSlots.video = normalizedAnimaLoraSlots(values.creatorVideoLoras);
    creatorTabLoraSlots.qwen = normalizedAnimaLoraSlots(values.creatorQwenLoras);
    creatorTabLoraSlots.moss = normalizedAnimaLoraSlots(values.creatorMossLoras);
    creatorTabLoraSlots.ming = normalizedAnimaLoraSlots(values.creatorMingLoras);
    if (typeof values.creatorRealModelName === 'string') creatorModelSelection.real = values.creatorRealModelName;
    if (typeof values.creatorAnimaModelName === 'string') {
      if (/anima_turbov11\.safetensors/i.test(values.creatorAnimaModelName)) {
        creatorModelSelection.anima = '';
        migratedRealDefaults = true;
      } else if (/anima-turbo-v1\.1\.safetensors/i.test(values.creatorAnimaModelName)) {
        creatorModelSelection.anima = 'anima-turbo-v1.2.safetensors';
        migratedRealDefaults = true;
      } else {
        creatorModelSelection.anima = values.creatorAnimaModelName;
      }
    }
    const animaNegative = document.getElementById('creatorAnimaNegative');
    const turboNegative = 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts';
    if (animaNegative && animaNegative.value.trim() === 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, bad hands, extra fingers, text, watermark, artist name') {
      animaNegative.value = turboNegative;
    }
    if (animaNegative && !animaNegative.value.trim() && /turbo/i.test(creatorModelSelection.anima)) {
      animaNegative.value = turboNegative;
      const randomNegative = document.getElementById('creatorAnimaRandomNegative');
      if (randomNegative && !randomNegative.value.trim()) randomNegative.value = turboNegative;
    }
    if (typeof values.creatorQwenModelName === 'string') creatorModelSelection.qwen = values.creatorQwenModelName;
    if (typeof values.creatorMingModelName === 'string') creatorModelSelection.ming = values.creatorMingModelName;
    if (typeof migrateMossModeModels === 'function' && typeof creatorMossModeModels !== 'undefined' && typeof resolveMossModeModelSelection === 'function') {
      const migratedMoss = migrateMossModeModels(values);
      creatorMossModeModels.normal = migratedMoss.normal;
      creatorMossModeModels.snapRef = migratedMoss.snapRef;
      creatorMossAppliedMode = null;
      creatorModelSelection.moss = resolveMossModeModelSelection(
        values.creatorMossMode === 'text' && values.creatorMossUseSnapRef === true
      ).modelName;
      if (!('creatorMossNormalModelName' in values) && !('creatorMossSnapRefModelName' in values)) {
        migratedRealDefaults = true;
      }
    } else if (typeof values.creatorMossModelName === 'string') {
      creatorModelSelection.moss = values.creatorMossModelName;
    }
    for (const [seedId, randomId] of [
      ['creatorVideoSeed', 'creatorVideoRandomSeed'],
      ['creatorRealSeed', 'creatorRealRandomSeed'],
      ['creatorAnimaSeed', 'creatorAnimaRandomSeed'],
      ['creatorQwenSeed', 'creatorQwenRandomSeed'],
      ['creatorMossSeed', 'creatorMossRandomSeed'],
      ['creatorMingSeed', 'creatorMingRandomSeed']
    ]) {
      const seed = document.getElementById(seedId);
      const random = document.getElementById(randomId);
      if (seed && random && String(seed.value).trim() === '' && !random.checked) {
        random.checked = true;
        healedBlankSeed = true;
      }
    }
  } catch {}
  finally { creatorFormSilentDepth = Math.max(0, creatorFormSilentDepth - 1); }
  syncCreatorMemoOpen();
  elements.creatorDialogue.disabled = !elements.creatorUseSpeech.checked;
  syncVideoModeFields();
  syncCreatorImageModeFields('real');
  syncCreatorImageModeFields('anima');
  renderCreatorAnimaLoras();
  renderCreatorTabLoras('real');
  renderCreatorTabLoras('video');
  renderCreatorTabLoras('qwen');
  renderCreatorTabLoras('moss');
  renderCreatorTabLoras('ming');
  renderCreatorModelPicker('moss');
  renderCreatorModelPicker('ming');
  if (typeof syncMingFields === 'function') syncMingFields({ skipModePromptSwap: true });
  syncVideoQualityNote();
  calculatedVideoSize();
  if (state.creatorSourceImage) elements.creatorVideoSourceName.textContent = state.creatorSourceImage.split(/[\\/]/).pop();
  if (state.creatorSourceVideo) elements.creatorReferenceVideoName.textContent = state.creatorSourceVideo.split(/[\\/]/).pop();
  if (state.creatorRealSourceImage) elements.creatorRealSourceName.textContent = state.creatorRealSourceImage.split(/[\\/]/).pop();
  if (state.creatorAnimaSourceImage) elements.creatorAnimaSourceName.textContent = state.creatorAnimaSourceImage.split(/[\\/]/).pop();
  if (migratedRealDefaults || healedBlankSeed) saveCreatorForm({ silent: true });
  syncAnimaSizeChoice();
  restoreMirroredPromptMarkers();
}

async function importOriginalCreatorState() {
  const migrationKey = 'gemma-studio-creator-original-state-v1';
  if (localStorage.getItem(migrationKey) === 'done') return false;
  const imported = await window.gemma.getCreatorImportedState();
  if (!imported?.values) return false;
  imported.values = FineV4Settings.migrate(imported.values);
  for (const [id, value] of Object.entries(imported.values)) {
    const input = document.getElementById(id);
    if (input && typeof value === 'string' && value.trim()) input.value = value;
  }
  for (const [id, checked] of Object.entries(imported.checks || {})) {
    const input = document.getElementById(id);
    if (input && typeof checked === 'boolean') input.checked = checked;
  }
  if (imported.sourceImage) {
    state.creatorSourceImage = imported.sourceImage;
    elements.creatorVideoSourceName.textContent = imported.sourceImage.split(/[\\/]/).pop();
  }
  elements.creatorDialogue.disabled = !elements.creatorUseSpeech.checked;
  syncVideoModeFields();
  syncCreatorImageModeFields('real');
  syncCreatorImageModeFields('anima');
  calculatedVideoSize();
  saveCreatorForm();
  localStorage.setItem(migrationKey, 'done');
  return true;
}

function creatorConfiguredRoots() {
  return [creatorInputValue('creatorVideoOutput'), creatorInputValue('creatorRealOutput'), creatorInputValue('creatorAnimaOutput')].filter(Boolean);
}

function syncCreatorHiresFixButton() {
  document.getElementById('creatorHiresFixButton').hidden = true; return;
  if (!elements.creatorHiresFixButton) return;
  const item = state.creatorLatestItem;
  const eligible = item?.kind === 'real' && !item.isVideo && Boolean(item.path);
  elements.creatorHiresFixButton.hidden = !eligible;
  elements.creatorHiresFixButton.disabled = !eligible || state.creatorGenerating || !['ready', 'running'].includes(state.creator.state);
}

function clearCreatorPreview(forgetKind = '') {
  if (forgetKind && state.creatorLatestByKind[forgetKind] !== undefined) state.creatorLatestByKind[forgetKind] = null;
  state.creatorLatestItem = null;
  elements.creatorPreviewImage.removeAttribute('src');
  elements.creatorPreviewVideo.pause();
  elements.creatorPreviewVideo.removeAttribute('src');
  elements.creatorPreviewImage.hidden = true;
  elements.creatorPreviewVideo.hidden = true;
  elements.creatorPreviewEmpty.hidden = false;
  elements.creatorPreviewKind.textContent = '아직 생성된 결과가 없습니다.';
  elements.creatorResultPath.textContent = '';
  const alphaBadge = document.getElementById('creatorPreviewAlphaBadge');
  if (alphaBadge) { alphaBadge.hidden = true; alphaBadge.textContent = ''; delete alphaBadge.dataset.alphaState; }
  const layerStrip = document.getElementById('creatorMingLayerStrip');
  if (layerStrip) { layerStrip.hidden = true; layerStrip.replaceChildren(); }
  renderCreatorCompareView(null);
  syncCreatorHiresFixButton();
}

function renderCreatorMingAlphaBadge(item) {
  const alphaBadge = document.getElementById('creatorPreviewAlphaBadge');
  if (!alphaBadge) return;
  const info = item?.kind === 'ming' ? item.alphaInfo : null;
  if (!info || typeof info !== 'object') {
    alphaBadge.hidden = true;
    alphaBadge.textContent = '';
    delete alphaBadge.dataset.alphaState;
    return;
  }
  const pct = Number.isFinite(info.transparentRatio) ? `${(info.transparentRatio * 100).toFixed(1)}%` : '';
  if (info.isTransparent === true) {
    alphaBadge.textContent = `RGBA 투명 채널 확인 (colorType=${info.colorType} · 투명 픽셀 ${pct})`;
    alphaBadge.dataset.alphaState = 'rgba-transparent';
  } else if (info.hasAlphaChannel) {
    alphaBadge.textContent = `RGBA 불투명 PNG (colorType=${info.colorType} · alphaMin=${info.alphaMin} · 투명 배경 아님)`;
    alphaBadge.dataset.alphaState = 'rgba-opaque';
  } else {
    alphaBadge.textContent = `RGB 불투명 PNG (colorType=${info.colorType} · 알파 채널 없음)`;
    alphaBadge.dataset.alphaState = 'rgb';
  }
  alphaBadge.hidden = false;
}

function renderCreatorMingLayerStrip(item) {
  const strip = document.getElementById('creatorMingLayerStrip');
  if (!strip) return;
  const layers = item?.kind === 'ming' && Array.isArray(item.mingLayers) && item.mingLayers.length >= 1 && item.layerVerification
    ? item.mingLayers
    : (item?.kind === 'ming' && Array.isArray(item.mingLayers) && item.mingLayers.length > 1 ? item.mingLayers : null);
  if (!layers) {
    strip.hidden = true;
    strip.replaceChildren();
    return;
  }
  strip.replaceChildren();
  const ver = item.layerVerification || {};
  const mae = ver.recompositeMae;
  const srcMae = ver.sourceFidelityMae;
  const plan = item.layerPlan || item.mingManifest?.sourceImage;
  const aspectLabel = plan?.aspectPreserved && plan?.originalWidth && plan?.originalHeight
    ? ` · 원본 ${plan.originalWidth}×${plan.originalHeight} → ${ver.composite?.width || plan.workingWidth || ''}×${ver.composite?.height || plan.workingHeight || ''}`
    : '';
  const header = document.createElement('div');
  header.className = 'creator-ming-layer-head';
  header.textContent = `분해 레이어 ${Math.max(0, layers.length - 1)}개${Number.isFinite(mae) ? ` · 재합성 오차 MAE ${mae}` : ''}${Number.isFinite(srcMae) ? ` · 원본 충실도 MAE ${srcMae}` : ''}${aspectLabel}`;
  strip.append(header);

  const warnings = Array.isArray(ver.warnings) ? ver.warnings : [];
  if (warnings.length) {
    const warnEl = document.createElement('div');
    warnEl.className = 'creator-ming-layer-warning';
    warnEl.textContent = `검증 경고: ${warnings.join(' / ')}`;
    strip.append(warnEl);
  }

  const actions = document.createElement('div');
  actions.className = 'creator-ming-layer-actions';
  if (item.recompositeItem?.url) {
    const recompBtn = document.createElement('button');
    recompBtn.type = 'button';
    recompBtn.textContent = '실제 재합성 보기';
    recompBtn.title = 'L1..LN Alpha-Over 실제 재합성 이미지를 모델 합성본과 구분해 확인합니다.';
    recompBtn.addEventListener('click', () => {
      openCreatorLightbox({ url: item.recompositeItem.url, name: `${item.recompositeItem.name || 'recomposite.png'} (L1..LN 실제 재합성)`, isVideo: false });
    });
    actions.append(recompBtn);
  }
  const zipBtn = document.createElement('button');
  zipBtn.type = 'button';
  zipBtn.id = 'creatorMingExportZipButton';
  zipBtn.textContent = '전체 레이어 ZIP 내보내기';
  zipBtn.title = '모델 합성본, 실제 재합성, L1..LN PNG 및 manifest.json을 ZIP으로 저장합니다.';
  zipBtn.addEventListener('click', async () => {
    try {
      const res = await window.gemma.exportMingLayerZip({ compositePath: item.path });
      if (res?.canceled) return;
      showToast(`레이어 패키지 저장 완료: ${res.name} (${res.entryNames?.length || 0}개 항목)`);
    } catch (error) {
      showToast(`레이어 ZIP 내보내기 실패: ${error.message}`);
    }
  });
  actions.append(zipBtn);
  strip.append(actions);

  const grid = document.createElement('div');
  grid.className = 'creator-ming-layer-grid';
  const displayEntries = item.recompositeItem ? [...layers, item.recompositeItem] : layers;
  for (const entry of displayEntries) {
    const wrap = document.createElement('div');
    wrap.className = 'creator-ming-layer-item';
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'creator-ming-layer-card';
    const roleText = entry.layerRole === 'composite'
      ? '모델 합성본'
      : entry.layerRole === 'actual_recomposite'
        ? '실제 재합성'
        : String(entry.layerRole || '').replace('layer_', 'L');
    const alphaText = entry.alphaInfo?.isTransparent ? '투명' : (entry.alphaInfo?.hasAlphaChannel ? '불투명RGBA' : 'RGB');
    const dimText = entry.alphaInfo?.width && entry.alphaInfo?.height ? `${entry.alphaInfo.width}×${entry.alphaInfo.height}` : '';
    card.title = `${roleText} (${dimText || entry.name}) 클릭하여 확대 보기`;
    const img = document.createElement('img');
    img.src = entry.url;
    img.alt = entry.layerRole || entry.name || 'layer';
    const label = document.createElement('span');
    label.textContent = `${roleText} · ${alphaText}`;
    card.append(img, label);
    card.addEventListener('click', () => openCreatorLightbox({ url: entry.url, name: `${entry.name || roleText} · ${roleText} (${alphaText}${dimText ? ` ${dimText}` : ''})`, isVideo: false }));

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'creator-ming-layer-card-save';
    saveBtn.textContent = 'PNG 저장';
    saveBtn.addEventListener('click', async event => {
      event.stopPropagation();
      try {
        const res = await window.gemma.saveCreatorPngAs({ sourcePath: entry.path, suggestedName: entry.name || `${roleText}.png` });
        if (!res?.canceled && res?.ok) showToast(`PNG 저장 완료: ${res.name}`);
      } catch (error) {
        showToast(`PNG 저장 실패: ${error.message}`);
      }
    });
    wrap.append(card, saveBtn);
    grid.append(wrap);
  }
  strip.append(grid);
  strip.hidden = false;
}

let gs87GlideRaf = 0;
let gs87Bound = false;
let gs58Bound = false;

function stopGs87Glide() {
  if (gs87GlideRaf) {
    cancelAnimationFrame(gs87GlideRaf);
    gs87GlideRaf = 0;
  }
}

function setGs87Position(percent) {
  const box = document.getElementById('creatorPreviewCompare');
  if (!box) return;
  const clamped = Math.max(2, Math.min(98, Number(percent) || 50));
  box.style.setProperty('--gs87-pos', `${clamped}%`);
  box.dataset.gs87Pos = String(Math.round(clamped * 10) / 10);
}

function playGs87IntroGlide() {
  // Motion Prompt #087 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#087
  stopGs87Glide();
  const box = document.getElementById('creatorPreviewCompare');
  if (!box || box.hidden || box.dataset.compareMode !== 'slider') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    setGs87Position(50);
    return;
  }
  const eIO = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const start = performance.now();
  const step = now => {
    const t = (now - start) / 1000;
    if (box.hidden || box.dataset.compareMode !== 'slider') {
      gs87GlideRaf = 0;
      return;
    }
    if (t < 0.8) {
      setGs87Position(50 + (24 - 50) * eIO(t / 0.8));
      gs87GlideRaf = requestAnimationFrame(step);
    } else if (t < 1.7) {
      setGs87Position(24 + (50 - 24) * eIO((t - 0.8) / 0.9));
      gs87GlideRaf = requestAnimationFrame(step);
    } else {
      setGs87Position(50);
      gs87GlideRaf = 0;
    }
  };
  gs87GlideRaf = requestAnimationFrame(step);
}

function bindGs87CompareInteractions() {
  if (gs87Bound) return;
  const box = document.getElementById('creatorPreviewCompare');
  const handle = document.getElementById('gs87Handle');
  if (!box) return;
  gs87Bound = true;

  const updateFromClientX = clientX => {
    const rect = box.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setGs87Position(pct);
  };

  let dragging = false;
  box.addEventListener('pointerdown', event => {
    if (box.dataset.compareMode !== 'slider') return;
    if (event.target.closest('.gs87-toolbar')) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    stopGs87Glide();
    dragging = true;
    box.classList.add('is-dragging');
    try { box.setPointerCapture(event.pointerId); } catch {}
    updateFromClientX(event.clientX);
    event.preventDefault();
    event.stopPropagation();
  });
  box.addEventListener('pointermove', event => {
    if (!dragging) return;
    updateFromClientX(event.clientX);
  });
  const endDrag = event => {
    if (!dragging) return;
    dragging = false;
    box.classList.remove('is-dragging');
    try { box.releasePointerCapture(event.pointerId); } catch {}
  };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  handle?.addEventListener('keydown', event => {
    if (box.dataset.compareMode !== 'slider') return;
    const cur = Number(box.dataset.gs87Pos || 50);
    const step = event.shiftKey ? 1 : 5;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stopGs87Glide();
      setGs87Position(cur - step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stopGs87Glide();
      setGs87Position(cur + step);
    }
  });

  box.querySelectorAll('[data-gs87-mode]').forEach(btn => {
    btn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      stopGs87Glide();
      const mode = btn.dataset.gs87Mode === 'split' ? 'split' : 'slider';
      box.dataset.compareMode = mode;
      box.querySelectorAll('[data-gs87-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.gs87Mode === mode));
      if (mode === 'slider') setGs87Position(50);
    });
  });

  box.querySelector('[data-gs87-zoom]')?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (state.creatorLatestItem) openCreatorLightbox(state.creatorLatestItem);
  });
}

function renderCreatorCompareView(item) {
  bindGs87CompareInteractions();
  const btn = document.getElementById('creatorCompareSourceButton');
  const box = document.getElementById('creatorPreviewCompare');
  const srcImg = document.getElementById('creatorCompareSourceImg');
  const resImg = document.getElementById('creatorCompareResultImg');
  const compareSrc = !item?.isVideo
    ? (item?.originalUrl || item?.originalPath || item?.sourceImagePath || (item?.path ? state.creatorCompareSourceByPath?.[item.path] : '') || '')
    : '';
  const fallbackSrc = !item?.isVideo ? (item?.originalPath || item?.sourceImagePath || '') : '';
  const isPairedOriginal = Boolean(!item?.isVideo && (item?.originalUrl || item?.originalPath));
  const hasCompare = Boolean(compareSrc && item?.url);
  if (!hasCompare) state.creatorCompareSourceMode = false;
  if (btn) {
    btn.hidden = !hasCompare;
    btn.classList.toggle('is-active', Boolean(state.creatorCompareSourceMode && hasCompare));
    btn.textContent = state.creatorCompareSourceMode ? '단일 결과 보기' : (isPairedOriginal ? '1차 원본 비교' : '원본 비교');
  }
  const active = Boolean(hasCompare && state.creatorCompareSourceMode);
  const wasHidden = box ? box.hidden : true;
  if (box) box.hidden = !active;
  if (!active) stopGs87Glide();
  if (active && srcImg && resImg) {
    const beforeCap = box?.querySelector('.gs87-before figcaption');
    if (beforeCap) beforeCap.textContent = isPairedOriginal ? '1차 원본 · BEFORE' : '원본 · BEFORE';
    srcImg.onerror = () => {
      srcImg.onerror = null;
      const altUrl = fallbackSrc ? mingPathToFileUrl(fallbackSrc) : '';
      if (altUrl && srcImg.src !== altUrl) srcImg.src = altUrl;
    };
    srcImg.src = mingPathToFileUrl(compareSrc);
    resImg.src = mingPathToFileUrl(item.url);
    if (wasHidden && box?.dataset.compareMode === 'slider') playGs87IntroGlide();
  }
  if (item && !item.isVideo && elements.creatorPreviewImage) {
    elements.creatorPreviewImage.hidden = active;
  }
}

function getCarouselItems() {
  const all = Array.isArray(state.creatorGalleryItems) ? state.creatorGalleryItems : [];
  if (!all.length) return [];
  return all.slice(0, 12);
}

function syncGs58CarouselPosition(activeIdx) {
  // Motion Prompt #058 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#058
  const root = document.getElementById('creatorResultCarousel');
  const viewport = document.getElementById('gs58Viewport');
  const track = document.getElementById('gs58Track');
  if (!root || root.hidden || !viewport || !track) return;
  const slides = [...track.querySelectorAll('.gs58-slide')];
  if (!slides.length) return;
  const safeIdx = Math.max(0, Math.min(slides.length - 1, activeIdx));
  slides.forEach((slide, idx) => slide.classList.toggle('is-active', idx === safeIdx));
  document.querySelectorAll('#gs58Dots .gs58-dot').forEach((dot, idx) => {
    const on = idx === safeIdx;
    dot.classList.toggle('is-active', on);
    dot.setAttribute('aria-selected', String(on));
  });
  const activeSlide = slides[safeIdx];
  const vpWidth = viewport.clientWidth;
  if (vpWidth && activeSlide) {
    const padLeft = parseFloat(getComputedStyle(viewport).paddingLeft) || 0;
    const centerInTrack = activeSlide.offsetLeft + activeSlide.offsetWidth / 2;
    const offset = vpWidth / 2 - padLeft - centerInTrack;
    track.style.transform = `translate3d(${offset}px, 0, 0)`;
  }
  const prevBtn = document.getElementById('gs58Prev');
  const nextBtn = document.getElementById('gs58Next');
  if (prevBtn) prevBtn.disabled = slides.length <= 1;
  if (nextBtn) nextBtn.disabled = slides.length <= 1;
}

function selectGs58Slide(index) {
  const list = getCarouselItems();
  if (!list.length) return;
  const targetIdx = ((index % list.length) + list.length) % list.length;
  const item = list[targetIdx];
  if (item) {
    showCreatorPreview(item);
    syncGs58CarouselPosition(targetIdx);
  }
}

function bindGs58CarouselEvents() {
  if (gs58Bound) return;
  const root = document.getElementById('creatorResultCarousel');
  if (!root) return;
  gs58Bound = true;

  document.getElementById('gs58Prev')?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const list = getCarouselItems();
    const cur = list.findIndex(item => item.path === state.creatorLatestItem?.path);
    selectGs58Slide((cur >= 0 ? cur : 0) - 1);
  });
  document.getElementById('gs58Next')?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const list = getCarouselItems();
    const cur = list.findIndex(item => item.path === state.creatorLatestItem?.path);
    selectGs58Slide((cur >= 0 ? cur : 0) + 1);
  });
  window.addEventListener('resize', () => {
    const list = getCarouselItems();
    const cur = Math.max(0, list.findIndex(item => item.path === state.creatorLatestItem?.path));
    syncGs58CarouselPosition(cur);
  });
}

function renderCreatorResultCarousel() {
  // Motion Prompt #058 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#058
  bindGs58CarouselEvents();
  const root = document.getElementById('creatorResultCarousel');
  const track = document.getElementById('gs58Track');
  const dots = document.getElementById('gs58Dots');
  if (!root || !track || !dots) return;
  const items = getCarouselItems();
  if (items.length < 2) {
    root.hidden = true;
    track.replaceChildren();
    dots.replaceChildren();
    return;
  }
  root.hidden = false;
  track.replaceChildren();
  dots.replaceChildren();

  items.forEach((item, idx) => {
    const slide = document.createElement('button');
    slide.type = 'button';
    slide.className = 'gs58-slide';
    slide.dataset.gs58Index = String(idx);
    slide.title = item.name || `결과 ${idx + 1}`;
    if (item.isVideo) {
      const vid = document.createElement('video');
      vid.src = mingPathToFileUrl(item.url);
      vid.muted = true;
      vid.preload = 'metadata';
      slide.append(vid);
    } else {
      const img = document.createElement('img');
      img.src = mingPathToFileUrl(item.url);
      img.alt = item.name || '';
      img.loading = 'lazy';
      slide.append(img);
    }
    slide.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      selectGs58Slide(idx);
    });
    track.append(slide);

    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'gs58-dot';
    dot.setAttribute('role', 'tab');
    dot.setAttribute('aria-label', `${idx + 1}번째 결과`);
    dot.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      selectGs58Slide(idx);
    });
    dots.append(dot);
  });

  const activeIdx = Math.max(0, items.findIndex(item => item.path === state.creatorLatestItem?.path));
  requestAnimationFrame(() => syncGs58CarouselPosition(activeIdx));
}

function showCreatorPreview(item) {
  if (!item) return;
  const compareTarget = item.originalPath || item.sourceImagePath || '';
  if (item.path && compareTarget) {
    state.creatorCompareSourceByPath = state.creatorCompareSourceByPath || {};
    state.creatorCompareSourceByPath[item.path] = compareTarget;
  }
  state.creatorLatestItem = item;
  if (state.creatorLatestByKind[item.kind] !== undefined) state.creatorLatestByKind[item.kind] = item;
  elements.creatorPreviewEmpty.hidden = true;
  elements.creatorPreviewImage.hidden = item.isVideo;
  elements.creatorPreviewVideo.hidden = !item.isVideo;
  if (item.isVideo) {
    elements.creatorPreviewImage.removeAttribute('src');
    elements.creatorPreviewVideo.src = item.url;
    elements.creatorPreviewVideo.load();
  } else {
    elements.creatorPreviewVideo.pause();
    elements.creatorPreviewVideo.removeAttribute('src');
    elements.creatorPreviewImage.src = item.url;
  }
  elements.creatorPreviewKind.textContent = item.kind === 'video' ? item.isVideo ? '완성 영상' : '영상 애니메이션 WebP' : item.kind === 'moss' ? 'MOSS-Image SFT' : item.kind === 'qwen' ? 'Qwen Image 2.1' : item.kind === 'ming' ? 'Ming 0.2 Design' : item.kind === 'anima' ? 'Anima 2D 이미지' : 'Real 실사 이미지';
  elements.creatorResultPath.textContent = item.path || '';
  renderCreatorCompareView(item);
  renderCreatorMingAlphaBadge(item);
  renderCreatorMingLayerStrip(item);
  syncCreatorHiresFixButton();
  if (document.getElementById('creatorResultCarousel')) {
    const list = getCarouselItems();
    const idx = list.findIndex(entry => entry.path === item.path);
    if (idx >= 0) syncGs58CarouselPosition(idx);
  }
}

elements.creatorPreviewImage.addEventListener('load', ({ currentTarget: image }) => {
  if (state.creatorLatestItem?.kind === 'anima' && !image.hidden && image.naturalWidth && image.naturalHeight) {
    elements.creatorPreviewKind.textContent = `Anima 2D 이미지 · ${image.naturalWidth}×${image.naturalHeight}`;
  }
});

const creatorLightboxView = {
  scale: 1,
  x: 0,
  y: 0,
  pointerId: null,
  lastX: 0,
  lastY: 0
};

function constrainCreatorLightboxView() {
  const image = elements.creatorLightboxImage;
  const maxX = Math.max(0, image.clientWidth * (creatorLightboxView.scale - 1) / 2);
  const maxY = Math.max(0, image.clientHeight * (creatorLightboxView.scale - 1) / 2);
  creatorLightboxView.x = Math.max(-maxX, Math.min(maxX, creatorLightboxView.x));
  creatorLightboxView.y = Math.max(-maxY, Math.min(maxY, creatorLightboxView.y));
}

function applyCreatorLightboxView() {
  constrainCreatorLightboxView();
  const { scale, x, y } = creatorLightboxView;
  elements.creatorLightboxImage.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  elements.creatorLightboxZoom.textContent = `${Math.round(scale * 100)}%`;
  elements.creatorLightboxMedia.classList.toggle('zoomed', scale > 1.001);
}

function fitCreatorLightboxImage() {
  const image = elements.creatorLightboxImage;
  if (image.hidden || !image.naturalWidth || !image.naturalHeight || elements.creatorLightbox.hidden) return;
  const mediaStyle = getComputedStyle(elements.creatorLightboxMedia);
  const horizontalPadding = parseFloat(mediaStyle.paddingLeft) + parseFloat(mediaStyle.paddingRight);
  const verticalPadding = parseFloat(mediaStyle.paddingTop) + parseFloat(mediaStyle.paddingBottom);
  const availableWidth = Math.max(1, elements.creatorLightboxMedia.clientWidth - horizontalPadding);
  const availableHeight = Math.max(1, elements.creatorLightboxMedia.clientHeight - verticalPadding);
  const fitScale = Math.min(1, availableWidth / image.naturalWidth, availableHeight / image.naturalHeight);
  image.style.width = `${Math.max(1, image.naturalWidth * fitScale)}px`;
  image.style.height = `${Math.max(1, image.naturalHeight * fitScale)}px`;
  applyCreatorLightboxView();
}

function resetCreatorLightboxView() {
  Object.assign(creatorLightboxView, { scale: 1, x: 0, y: 0, pointerId: null, lastX: 0, lastY: 0 });
  elements.creatorLightboxMedia.classList.remove('dragging');
  applyCreatorLightboxView();
}

function openCreatorLightbox(item) {
  if (!item?.url) return;
  resetCreatorLightboxView();
  elements.creatorLightboxImage.hidden = item.isVideo;
  elements.creatorLightboxVideo.hidden = !item.isVideo;
  elements.creatorLightboxZoomHint.hidden = item.isVideo;
  if (item.isVideo) {
    elements.creatorLightboxImage.removeAttribute('src');
    elements.creatorLightboxVideo.src = item.url;
    elements.creatorLightboxVideo.load();
  } else {
    elements.creatorLightboxVideo.pause();
    elements.creatorLightboxVideo.removeAttribute('src');
    elements.creatorLightboxImage.style.width = '';
    elements.creatorLightboxImage.style.height = '';
    elements.creatorLightboxImage.src = item.url;
  }
  elements.creatorLightboxCaption.textContent = item.name || item.path || '';
  elements.creatorLightbox.hidden = false;
  if (!item.isVideo && elements.creatorLightboxImage.complete) requestAnimationFrame(fitCreatorLightboxImage);
  window.gemma.applyTheme('dark').catch(() => {});
  elements.creatorLightboxClose.focus();
}

function closeCreatorLightbox() {
  elements.creatorLightboxVideo.pause();
  resetCreatorLightboxView();
  elements.creatorLightbox.hidden = true;
  window.gemma.applyTheme(resolvedTheme()).catch(() => {});
}

function renderCreatorGallery(items) {
  state.creatorGalleryItems = items || [];
  for (const kind of ['video', 'real', 'anima', 'qwen', 'moss', 'ming']) {
    const prev = state.creatorLatestByKind[kind];
    const fresh = state.creatorGalleryItems.find(item => item.kind === kind) || null;
    const freshHasHydratedGroup = Boolean(fresh && (fresh.layerVerification || (Array.isArray(fresh.mingLayers) && fresh.mingLayers.length > 1)));
    if (kind === 'ming' && prev && Array.isArray(prev.mingLayers) && prev.mingLayers.length > 1 && fresh && !freshHasHydratedGroup && prev.mingLayers.some(l => l.path === fresh.path)) {
      state.creatorLatestByKind[kind] = prev;
      continue;
    }
    if (fresh && prev && prev.path === fresh.path) {
      if (prev.alphaInfo && !fresh.alphaInfo) fresh.alphaInfo = prev.alphaInfo;
      if (prev.mingLayers && !freshHasHydratedGroup) fresh.mingLayers = prev.mingLayers;
      if (prev.layerVerification && !fresh.layerVerification) fresh.layerVerification = prev.layerVerification;
      if (prev.recompositeItem && !fresh.recompositeItem) fresh.recompositeItem = prev.recompositeItem;
      if (prev.mingManifest && !fresh.mingManifest) fresh.mingManifest = prev.mingManifest;
      if (prev.layerPlan && !fresh.layerPlan) fresh.layerPlan = prev.layerPlan;
      if (prev.sourceImagePath && !fresh.sourceImagePath) fresh.sourceImagePath = prev.sourceImagePath;
      if (prev.originalPath && !fresh.originalPath) fresh.originalPath = prev.originalPath;
      if (prev.originalUrl && !fresh.originalUrl) fresh.originalUrl = prev.originalUrl;
      if (prev.originalName && !fresh.originalName) fresh.originalName = prev.originalName;
    }
    if (fresh && !fresh.sourceImagePath && fresh.path && state.creatorCompareSourceByPath?.[fresh.path]) {
      fresh.sourceImagePath = state.creatorCompareSourceByPath[fresh.path];
    }
    state.creatorLatestByKind[kind] = fresh;
  }
  if (!state.creatorGalleryItems.length) {
    // Motion Prompt #072 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#072
    elements.creatorGallery.innerHTML = `<div class="gs72-empty" style="grid-column:1 / -1;padding:48px 20px;"><svg class="gs72-tray" viewBox="0 0 56 44" aria-hidden="true"><path d="M5 24l8-16h30l8 16v14H5z"/><path d="M5 24h14l3.5 6h11L37 24h14"/></svg><strong class="gs72-title">아직 생성된 결과가 없습니다</strong><small class="gs72-sub">프롬프트를 작성해 첫 이미지나 영상을 만들어 보세요.</small><button type="button" class="gs72-cta" data-gs72-gallery-cta="1">이미지 만들기</button></div>`;
    renderCreatorResultCarousel();
    return;
  }
  elements.creatorGallery.innerHTML = state.creatorGalleryItems.map((item, index) => `
    <article class="creator-gallery-item" data-creator-gallery-index="${index}">
      <div class="creator-gallery-thumb">${item.isVideo
        ? `<video src="${escapeAttribute(item.url)}" muted preload="metadata"></video>`
        : `<img src="${escapeAttribute(item.url)}" alt="">`}</div>
      <div class="creator-gallery-copy"><strong>${escapeHtml(item.name)}</strong><small>${item.originalPath ? '1차 원본 연결 · ' : ''}${new Date(item.createdAt).toLocaleString('ko-KR')}</small></div>
    </article>`).join('');
  window.GemmaGallery?.decorateAll?.();
  armCreatorGalleryLazy(elements.creatorGallery);
  renderCreatorResultCarousel();
}

function armCreatorGalleryLazy(root) {
  // Motion Prompt #090 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#090
  if (!root) return;
  root.querySelectorAll('.creator-gallery-thumb img').forEach(img => {
    if (img.classList.contains('gs-lazy')) return;
    img.classList.add('gs-lazy');
    const started = performance.now();
    const reveal = () => {
      const wait = Math.max(0, 450 - (performance.now() - started));
      window.setTimeout(() => img.classList.add('gs-lazy-in'), wait);
    };
    if (img.complete && img.naturalWidth) reveal();
    else {
      img.addEventListener('load', reveal, { once: true });
      img.addEventListener('error', () => img.classList.add('gs-lazy-in'), { once: true });
    }
  });
}

function creatorPreviewItem(items, kind = '') {
  const list = Array.isArray(items) ? items : [];
  return ['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(kind) ? list.find(item => item.kind === kind) || null : list[0] || null;
}

async function loadCreatorGallery({ previewLatest = false, previewKind = '' } = {}) {
  try {
    const items = await window.gemma.getCreatorGallery([
      { kind: 'video', directory: creatorInputValue('creatorVideoOutput') },
      { kind: 'real', directory: creatorInputValue('creatorRealOutput') },
      { kind: 'anima', directory: creatorInputValue('creatorAnimaOutput') }
    ]);
    renderCreatorGallery(items);
    if (previewLatest) {
      const kind = ['video', 'real', 'anima', 'qwen', 'moss', 'ming'].includes(previewKind) ? previewKind : '';
      const item = (kind && state.creatorLatestByKind[kind]) || creatorPreviewItem(items, kind);
      if (item) showCreatorPreview(item);
      else clearCreatorPreview(kind);
    }
  } catch (error) {
    elements.creatorGallery.innerHTML = `<p class="creator-gallery-empty">갤러리를 불러오지 못했습니다: ${escapeHtml(error.message)}</p>`;
  }
}

function formatCreatorElapsed(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(Number(milliseconds) / 1000) || 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function updateCreatorElapsed() {
  if (state.creatorGenerationStartedAt && state.creatorGenerating) state.creatorGenerationElapsed = Date.now() - state.creatorGenerationStartedAt;
  elements.creatorJobElapsed.textContent = state.creatorGenerationStartedAt ? formatCreatorElapsed(state.creatorGenerationElapsed) : '';
}

function updateCreatorUsedSeed(update) {
  // Preparation events can carry the configured seed before randomization.
  if (!['running', 'complete'].includes(update.state) || !Number.isSafeInteger(update.seed) || update.seed < 0) return;
  const kind = {video: 'Video', real: 'Real', anima: 'Anima', qwen: 'Qwen', moss: 'Moss', ming: 'Ming'}[update.kind];
  const output = kind && document.getElementById(`creator${kind}UsedSeed`);
  if (output) output.textContent = `사용 시드: ${update.seed}`;
}

function applyCreatorGeneration(update = {}) {
  updateCreatorUsedSeed(update);
  if (creatorRandomRun && ['canceled', 'error'].includes(update.state)) creatorRandomRun.canceled = true;
  const wasGenerating = state.creatorGenerating;
  const terminal = ['complete', 'error', 'canceled'].includes(update.state);
  state.creatorGenerating = !terminal && ['preparing', 'running', 'finishing'].includes(update.state);
  if (state.creatorGenerating && !wasGenerating) {
    document.getElementById('creatorPosePreview').hidden = true;
    document.getElementById('creatorPosePreviewImage').removeAttribute('src');
    state.creatorGenerationStartedAt = Date.now();
    state.creatorGenerationElapsed = 0;
    clearInterval(state.creatorGenerationTimer);
    state.creatorGenerationTimer = setInterval(updateCreatorElapsed, 1000);
  } else if (terminal && wasGenerating) {
    state.creatorGenerationElapsed = Date.now() - state.creatorGenerationStartedAt;
    clearInterval(state.creatorGenerationTimer);
    state.creatorGenerationTimer = 0;
  }
  updateCreatorElapsed();
  if (update.posePreviewUrl) {
    document.getElementById('creatorPosePreviewImage').src = update.posePreviewUrl;
    document.getElementById('creatorPosePreview').hidden = false;
  }
  elements.creatorGenerateButton.disabled = state.creatorGenerating || !['ready', 'running'].includes(state.creator.state);
  syncCreatorGenerateButtonVisual({
    label: state.creatorGenerating ? '생성 중' : '생성하기',
    glyph: '✦',
    generating: state.creatorGenerating,
    stateOverride: update.state === 'complete' ? 'ok' : terminal ? 'idle' : ''
  });
  elements.creatorCancelButton.hidden = !state.creatorGenerating;
  const generateCount = document.getElementById('creatorGenerateCount');
  if (generateCount) {
    generateCount.disabled = state.creatorGenerating;
    generateCount.parentElement?.querySelectorAll('[data-gs-step]').forEach(button => { button.disabled = state.creatorGenerating; });
  }
  document.documentElement.classList.toggle('is-creator-busy', state.creatorGenerating);
  // Motion Prompt #070 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#070
  const stageEl = document.getElementById('creatorPreviewStage');
  const stageOverlay = document.getElementById('creatorStageSpinnerOverlay');
  const stageOverlayLabel = document.getElementById('creatorStageSpinnerLabel');
  if (stageOverlay) {
    clearTimeout(applyCreatorGeneration.stageDoneTimer);
    clearTimeout(applyCreatorGeneration.stageExitTimer);
    if (stageEl) stageEl.scrollTop = 0;
    if (state.creatorGenerating) {
      stageOverlay.classList.remove('is-leaving');
      stageOverlay.setAttribute('data-gs70-state', 'spin');
      if (stageOverlayLabel) stageOverlayLabel.textContent = update.message || '생성 중';
      stageOverlay.hidden = false;
    } else if (update.state === 'complete') {
      stageOverlay.classList.remove('is-leaving');
      stageOverlay.setAttribute('data-gs70-state', 'done');
      if (stageOverlayLabel) stageOverlayLabel.textContent = '생성 완료';
      stageOverlay.hidden = false;
      const rm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      applyCreatorGeneration.stageDoneTimer = setTimeout(() => {
        stageOverlay.classList.add('is-leaving');
        applyCreatorGeneration.stageExitTimer = setTimeout(() => {
          stageOverlay.hidden = true;
          stageOverlay.classList.remove('is-leaving');
          stageOverlay.setAttribute('data-gs70-state', 'spin');
        }, rm ? 30 : 250);
      }, rm ? 120 : 580);
    } else if (terminal) {
      stageOverlay.hidden = true;
      stageOverlay.classList.remove('is-leaving');
      stageOverlay.setAttribute('data-gs70-state', 'spin');
    }
  }
  syncCreatorHiresFixButton();
  elements.creatorJobStatus.textContent = update.message || (state.creatorGenerating ? '생성 중' : '대기 중');
  const percent = Math.max(0, Math.min(100, Number(update.percent) || 0));
  elements.creatorJobProgress.value = percent;
  elements.creatorJobPercent.textContent = percent ? `${percent}%` : '';
  applyComicImageGeneration(update);
  applyComicAnimationGeneration(update);
  if (update.item) {
    showCreatorPreview(update.item);
    loadCreatorGallery();
  }
  if (state.creatorCommandMessageId && !terminal) updateCreatorCommandMessage('', {
    pending: true,
    phase: update.message || '생성 중',
    generation: { kind: update.kind || 'real', state: update.state || 'running', phase: update.message || '생성 중', percent }
  });
  if (update.state === 'error') showToast(`Creator 생성 실패: ${update.message}`);
  if (update.state === 'complete') {
    refreshCreatorEstimates();
    showToast(update.message || '생성이 완료되었습니다.');
    const completionKey = `${update.kind || ''}:${update.item?.path || update.item?.filename || ''}:${update.seed ?? ''}`;
    if (!creatorLayoutTest && completionKey !== lastCreatorCompletionKey) {
      lastCreatorCompletionKey = completionKey;
      playCreatorCompletionChime();
    }
  }
  syncQwenReadiness();
  syncMossReadiness();
  if (typeof syncMingReadiness === 'function') syncMingReadiness();
}

let creatorRandomRun = null;
function creatorRandomPrefix(kind) {
  return {anima:'creatorAnima', real:'creatorReal', video:'creatorVideo'}[kind];
}
function creatorRandomMode(kind) {
  const prefix = creatorRandomPrefix(kind);
  return Boolean(prefix && document.getElementById(`${prefix}Mode`).value === 'random');
}
function currentCreatorRandomPrompt(kind) {
  if (kind === 'anima') return currentAnimaRandomPrompt();
  const prefix = creatorRandomPrefix(kind);
  const prompt = CreatorRandomTags.compose(kind, creatorInputValue(`${prefix}RolledTags`), creatorInputValue(`${prefix}FixedTags`));
  document.getElementById(`${prefix}RandomPreview`).textContent = prompt || '태그 새로 뽑기를 눌러 주세요.';
  return prompt;
}
for (const kind of ['real', 'video']) {
  const prefix = creatorRandomPrefix(kind);
  document.getElementById(`${prefix}FixedTags`).addEventListener('input', () => currentCreatorRandomPrompt(kind));
  document.getElementById(`${prefix}RollTags`).addEventListener('click', () => {
    if (creatorRandomRun || state.creatorGenerating) return;
    document.getElementById(`${prefix}RolledTags`).value = CreatorRandomTags.generate(kind);
    currentCreatorRandomPrompt(kind);
    saveCreatorForm();
  });
}
function currentAnimaRandomPrompt() {
  const prompt = AnimaRandomTags.compose(creatorInputValue('creatorAnimaRolledTags'), creatorInputValue('creatorAnimaFixedTags'));
  document.getElementById('creatorAnimaRandomPreview').textContent = prompt || '태그 새로 뽑기를 눌러 주세요.';
  return prompt;
}
function rollAnimaTags() {
  document.getElementById('creatorAnimaRolledTags').value = AnimaRandomTags.generate();
  const prompt = currentAnimaRandomPrompt();
  saveCreatorForm();
  return prompt;
}
document.getElementById('creatorAnimaFixedTags').addEventListener('input', currentAnimaRandomPrompt);
function cancelCreatorWithRandomRun() {
  creatorGenerationCancel = true;
  if (creatorRandomRun) creatorRandomRun.canceled = true;
  if (creatorActiveRequestId && window.gemma && typeof window.gemma.invalidateCreatorRequest === 'function') {
    window.gemma.invalidateCreatorRequest(creatorActiveRequestId);
  }
  return window.gemma.cancelCreator();
}
document.getElementById('creatorAnimaRollTags').addEventListener('click', () => {
  if (!creatorRandomRun) rollAnimaTags();
});
async function expandCreatorRsPeople(options, parts) {
  const pieces = [];
  let negativePrompt = '';
  let audioPrompt = '';
  let via = 'fallback';
  let conversion = null;
  const activeSnapMode = options.mode === 'text' && options.useSnapRef === true
    ? (options.kind === 'moss' ? 'moss' : (['char', 'style'].includes(options.snapRefMode) ? options.snapRefMode : 'cs'))
    : '';
  const featureCache = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus : null;
  const activeSnapAdapter = activeSnapMode
    ? String(options.snapRefAdapter || (activeSnapMode === 'moss' ? featureCache?.snapRefMossAdapter : activeSnapMode === 'style' ? featureCache?.snapRefStyleAdapter : featureCache?.snapRefAdapter) || '')
    : '';
  const currentModelName = String(options.modelName || '');
  for (const part of parts) {
    const expanded = await window.gemma.expandCreatorPrompt({
      kind: options.kind,
      mode: options.mode || undefined,
      request: part,
      fallback: part,
      context: recentCreatorContext(activeConversation()),
      safety: state.settings.creatorSafetyLevel,
      fidelity: state.settings.creatorFidelityLevel,
      appearance: activeSnapMode && activeSnapMode !== 'style' ? false : creatorAppearanceOption(options.kind),
      animaProfile: options.kind === 'anima' ? creatorAnimaProfileId() : undefined,
      modelName: currentModelName || undefined,
      useSnapRef: options.useSnapRef === true || undefined,
      snapRefMode: activeSnapMode || undefined,
      snapRefAdapter: activeSnapAdapter || undefined,
      pinPolicyVersion: creatorPinPolicyVersion(),
      useRsSampler: true,
      ...(options.bypassCache ? { bypassCache: true } : {})
    });
    const blocked = creatorExpandBlocked(expanded);
    if (blocked) return { failed: true, expanded, blocked };
    pieces.push(creatorRsPlainPart(expanded?.prompt, part));
    if (!negativePrompt && expanded?.negativePrompt) negativePrompt = String(expanded.negativePrompt).trim();
    if (!audioPrompt && expanded?.audioPrompt) audioPrompt = expanded.audioPrompt;
    const partVia = expanded?.conversion?.via || 'fallback';
    if (partVia === 'llm' || via === 'fallback') via = partVia;
    conversion = expanded?.conversion || conversion;
  }
  return { failed: false, prompt: pieces.join('; '), negativePrompt, audioPrompt, via, conversion };
}

function writeCreatorRsCommon(kind, value) {
  const field = document.getElementById(kind === 'moss' ? 'creatorMossRsCommon' : 'creatorAnimaRsCommon');
  const next = String(value || '');
  if (!field || field.value === next) return;
  creatorFormSilentDepth += 1;
  try {
    field.value = next;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    creatorFormSilentDepth -= 1;
  }
}

async function expandCreatorRsNatural(options, request) {
  const activeSnapMode = options.mode === 'text' && options.useSnapRef === true
    ? (options.kind === 'moss' ? 'moss' : (['char', 'style'].includes(options.snapRefMode) ? options.snapRefMode : 'cs'))
    : '';
  const featureCache = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus : null;
  const activeSnapAdapter = activeSnapMode
    ? String(options.snapRefAdapter || (activeSnapMode === 'moss' ? featureCache?.snapRefMossAdapter : activeSnapMode === 'style' ? featureCache?.snapRefStyleAdapter : featureCache?.snapRefAdapter) || '')
    : '';
  const currentModelName = String(options.modelName || '');
  const expanded = await window.gemma.expandCreatorPrompt({
    kind: options.kind,
    mode: options.mode || undefined,
    request,
    fallback: request,
    context: recentCreatorContext(activeConversation()),
    safety: state.settings.creatorSafetyLevel,
    fidelity: state.settings.creatorFidelityLevel,
    appearance: activeSnapMode && activeSnapMode !== 'style' ? false : creatorAppearanceOption(options.kind),
    animaProfile: options.kind === 'anima' ? creatorAnimaProfileId() : undefined,
    modelName: currentModelName || undefined,
    useSnapRef: options.useSnapRef === true || undefined,
    snapRefMode: activeSnapMode || undefined,
    snapRefAdapter: activeSnapAdapter || undefined,
    pinPolicyVersion: creatorPinPolicyVersion(),
    rsLayout: true,
    rsPeopleVersion: 2,
    ...(options.bypassCache ? { bypassCache: true } : {})
  });
  const via = expanded?.conversion?.via || 'fallback';
  const blocked = creatorExpandBlocked(expanded);
  if (blocked) return { failed: true, expanded, blocked };
  if (via === 'rs-count' || expanded?.rsError === 'count') return { rsError: 'count', via: 'rs-count' };
  if (via !== 'llm') return { skipped: true, via, conversion: expanded?.conversion || null };
  const parts = (Array.isArray(expanded?.rsPeople) ? expanded.rsPeople : [])
    .map(part => creatorRsPlainPart(part, ''))
    .filter(Boolean);
  if (parts.length < 2 || parts.length > 6) return { rsError: 'count', via: 'rs-count' };
  return {
    failed: false,
    prompt: parts.join('; '),
    rsScene: String(expanded?.rsScene || '').trim(),
    negativePrompt: expanded?.negativePrompt,
    audioPrompt: expanded?.audioPrompt,
    via,
    conversion: expanded?.conversion || null
  };
}

async function applyCreatorRsScene(options, extractedScene) {
  const existing = String(options.rsCommonPrompt || '').trim();
  if (/[가-힣]/.test(existing)) {
    const activeSnapMode = options.mode === 'text' && options.useSnapRef === true
      ? (options.kind === 'moss' ? 'moss' : (['char', 'style'].includes(options.snapRefMode) ? options.snapRefMode : 'cs'))
      : '';
    const featureCache = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus : null;
    const activeSnapAdapter = activeSnapMode
      ? String(options.snapRefAdapter || (activeSnapMode === 'moss' ? featureCache?.snapRefMossAdapter : activeSnapMode === 'style' ? featureCache?.snapRefStyleAdapter : featureCache?.snapRefAdapter) || '')
      : '';
    const currentModelName = String(options.modelName || '');
    const expanded = await window.gemma.expandCreatorPrompt({
      kind: options.kind,
      mode: options.mode || undefined,
      request: existing,
      fallback: existing,
      context: recentCreatorContext(activeConversation()),
      safety: state.settings.creatorSafetyLevel,
      fidelity: state.settings.creatorFidelityLevel,
      appearance: false,
      animaProfile: options.kind === 'anima' ? creatorAnimaProfileId() : undefined,
      modelName: currentModelName || undefined,
      useSnapRef: options.useSnapRef === true || undefined,
      snapRefMode: activeSnapMode || undefined,
      snapRefAdapter: activeSnapAdapter || undefined,
      pinPolicyVersion: creatorPinPolicyVersion(),
      rsScene: true,
      ...(options.bypassCache ? { bypassCache: true } : {})
    });
    if (creatorExpandBlocked(expanded)) return { failed: true, expanded };
    const scene = creatorRsPlainPart(expanded?.prompt, '');
    if (scene && expanded?.conversion?.via === 'llm') return { failed: false, commit: true, scene };
    return { failed: false };
  }
  const scene = creatorRsPlainPart(extractedScene, '');
  if (!existing && scene) return { failed: false, commit: true, scene };
  return { failed: false };
}

async function startCreatorGeneration(control = {}) {
  const convertOnly = Boolean(control && control.convertOnly === true);
  const forceReconvert = Boolean(control && (control.forceReconvert === true || control.bypassCache === true));
  const bypassCache = Boolean(control && control.bypassCache === true);
  if (!convertOnly && (state.creatorGenerating || creatorRandomRun)) return;
  if (convertOnly && state.creatorConverting) return;
  creatorGenerationCancel = false;
  if (typeof awaitPendingCreatorSettings === 'function') await awaitPendingCreatorSettings();
  const attemptTab = state.creatorTab;
  if (!convertOnly) {
    if (state.creatorTab === 'moss' && (!state.creator.capabilities?.moss || state.creator.mossSupported === false)) return showToast('MOSS SFT 모델과 지원 엔진을 먼저 준비해 주세요.');
    if (state.creatorTab === 'ming') {
      if (state.creator.mingSupported === false) return showToast('Ming-Image 지원 ComfyUI 구성요소(TextEncodeMingImageEdit)가 필요합니다.');
      if (!state.creator.capabilities?.ming) return deploymentUi ? openMingModelSetup() : showToast('Ming-Image 0.2 Design 모델 파일이 설치되어 있지 않습니다.');
      if (creatorInputValue('creatorMingMode') === 'layer' && state.creator.mingLayerReady === false) {
        return deploymentUi ? openMingModelSetup() : showToast('Ming Design Layer 모델 파일(design_layer / ling_mini_2.0_layer)이 설치되어 있지 않습니다.');
      }
    }
    if (state.creatorTab === 'qwen') {
      if (qwenMissingFeatures().length) return deploymentUi ? openQwenModelSetup() : showToast('선택한 Qwen 모델이 설치되어 있지 않습니다.');
      if (state.creator.qwenSupported === false) return showToast('Qwen Image 2.1 지원 엔진 업데이트가 필요합니다.');
    }
    if (state.creatorTab === 'video' && elements.creatorVideoMode.value === 'motion') return showToast('움직임 추출 모드는 결과 품질 문제로 사용 중지되었습니다. 다른 생성 방식을 선택해 주세요.');
    if (state.creator.state === 'ready') {
      applyCreatorStatus({ ...state.creator, state: 'starting', detail: '다음 생성을 위해 Creator 엔진을 다시 준비하는 중' });
      const status = await window.gemma.startCreatorHub();
      applyCreatorStatus(status);
    }
    if (state.creator.state !== 'running') return showToast('Creator 엔진이 준비될 때까지 기다려 주세요.');
    prepareCreatorCompletionChime();
  }
  let options;
  try {
    options = applyCreatorSamplerRecommendation(creatorGenerationOptions());
  } catch (error) { return showToast(error.message); }
  const slotIdForConvert = typeof creatorConversionSlotId === 'function'
    ? creatorConversionSlotId(options.kind, options.mode)
    : creatorConvertedPromptFieldId(options.kind);
  const existingSlotRecord = (slotIdForConvert && state.promptConversionSlots?.[slotIdForConvert]) || state.promptConversions?.[options.kind] || null;
  const recommendationMeta = typeof buildCreatorRecommendationMeta === 'function'
    ? buildCreatorRecommendationMeta(options)
    : null;
  delete options.presetMode;
  const promptOptional = options.kind === 'video' && (['v2v', 'controlnet'].includes(options.mode));
  if (!promptOptional && !String(options.prompt || '').trim() && !(convertOnly && existingSlotRecord?.source)) {
    return showToast(creatorRandomMode(options.kind) ? '태그 새로 뽑기를 누르거나 고정 태그를 입력해 주세요.' : '프롬프트를 입력해 주세요.');
  }
  if (!convertOnly) {
    if (options.kind === 'video' && options.useReference && !options.sourceImage) return showToast('레퍼런스 이미지를 선택해 주세요.');
    if (options.kind === 'video' && options.mode === 'image' && !options.sourceImage) return showToast('시작 이미지를 선택해 주세요.');
    if (options.kind === 'video' && (['v2v', 'controlnet'].includes(options.mode)) && !options.sourceImage) return showToast('기준 이미지를 선택해 주세요.');
    if (options.kind === 'video' && (['v2v', 'controlnet'].includes(options.mode)) && !options.sourceVideo) return showToast('참조 영상을 선택해 주세요.');
    if (options.kind === 'real' && options.mode === 'reference' && options.referenceStrength > 0 && !options.sourceImage) return showToast('레퍼런스 이미지를 선택해 주세요.');
    if (options.kind === 'real' && options.mode === 'edit' && !options.sourceImage) return showToast('편집할 원본 이미지를 선택해 주세요.');
    if (options.kind !== 'video' && options.mode === 'image' && !options.sourceImage) return showToast('원본 이미지를 선택해 주세요.');
    if (options.kind === 'ming' && options.mode === 'layer' && !options.sourceImage) return showToast('레이어 분해할 원본 이미지를 선택해 주세요.');
    if (options.kind === 'moss' && options.useSnapRef && !options.snapRefImage) return showToast('MOSS SnapRef에는 1번 참조 이미지를 선택해 주세요.');
    if (options.kind === 'anima' && options.useSnapRef && options.snapRefVersion === 'v3') {
      if (!creatorSnapRefV3ModelChoice(options.modelName, creatorModelChoicesCache?.anima)) return showToast('SnapRef v3는 설치된 Anima Base v1.0, Turbo v1.2, Turbo v1.2b에서만 사용할 수 있습니다.');
      if (Array.isArray(options.snapRefReferences)) {
        const active = options.snapRefReferences.filter(slot => slot.strength > 0);
        const characters = active.filter(slot => slot.role !== 'style');
        if (!active.length) return showToast('강도가 0보다 큰 SnapRef 참조 이미지를 최소 한 장 추가해 주세요.');
        if (options.snapRefTwoCharacters && (characters.length < 1 || characters.length > 2)) return showToast('두 캐릭터에는 활성 캐릭터 참조가 1~2장 필요합니다.');
        if (options.snapRefTwoCharacters && characters.length === 2 && isSameSnapRefSlot(characters[0], characters[1])) {
          return showToast('두 캐릭터에는 서로 다른 참조 이미지가 필요합니다.');
        }
      } else if (options.snapRefMode === 'mix' && (!options.snapRefImage || (!options.snapRefTwoCharacters && (!options.snapRefMixStyleImage || !(options.snapRefMixStyleStrength > 0))))) {
        return showToast('한 캐릭터 Mix에는 캐릭터와 화풍 이미지를 각각 선택해 주세요.');
      } else if (options.snapRefTwoCharacters) {
        if (!options.snapRefImage || !options.snapRefImage2) return showToast('캐릭터 1과 캐릭터 2의 참조 이미지를 각각 한 장 선택해 주세요.');
        if (options.snapRefImage.toLowerCase() === options.snapRefImage2.toLowerCase()) return showToast('두 캐릭터에는 서로 다른 참조 이미지가 필요합니다.');
      }
    }
    if (options.kind === 'anima' && options.useSnapRef && options.snapRefMode === 'mix' && options.snapRefVersion !== 'v3') {
      const rawMix = Array.isArray(options.snapRefMixSlots) ? options.snapRefMixSlots : [];
      const mixActive = (typeof normalizeAnimaSnapRefMixSlots === 'function' ? normalizeAnimaSnapRefMixSlots(rawMix) : rawMix).filter(slot => slot && slot.path && Number(slot.strength) > 0);
      if (!mixActive.length) return showToast('SnapRef Mix 모드에서는 강도가 0보다 큰 참조 이미지를 최소 1장 이상 넣어 주세요.');
      const styleAdapter = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus?.snapRefStyleAdapter : '';
      if (typeof creatorLastFeatureStatus !== 'undefined' && creatorLastFeatureStatus && !styleAdapter) {
        return showToast('SnapRef Mix 모드는 snapref_v2s_pre1_fp8.safetensors가 필요합니다 (v2a 자동 대체 불가).');
      }
      options.useRsSampler = false;
      options.useCamera = false;
    }
    if (options.kind === 'anima' && options.mode === 'nude' && !options.sourceImage) return showToast('누드 필터에는 원본 이미지를 선택해 주세요.');
  }
  saveCreatorForm({ silent: true });
  const attemptRevision = creatorFormRevision;
  const attemptEpoch = typeof creatorConversionEpoch === 'number' ? creatorConversionEpoch : 0;
  const storedUserNegative = String(options.negativePrompt != null ? options.negativePrompt : (options.negative != null ? options.negative : ''));
  let negativeChoiceSource = 'user';
  const abandonStale = () => {
    if (creatorRequestStillValid(attemptTab, attemptRevision) && (typeof creatorConversionEpoch !== 'number' || creatorConversionEpoch === attemptEpoch)) return false;
    const message = creatorGenerationCancel ? '생성을 취소했습니다.' : '프롬프트 또는 변환 설정이 바뀌어 이번 변환 결과는 적용하지 않았습니다.';
    if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message, percent: 0 });
    return true;
  };
  applyCreatorRsAutoLines(options);
  if (options.kind === 'anima' && options.useSnapRef === true && typeof refreshAnimaSnapRefMixMeta === 'function') {
    const preSnapPaths = Array.isArray(options.snapRefReferences)
      ? options.snapRefReferences.filter(slot => slot.strength > 0).map(slot => slot.path)
      : options.snapRefMode === 'mix' && options.snapRefVersion === 'v3'
      ? creatorAnimaSnapRefV3MixSlots(options).map(slot => slot.path)
      : options.snapRefMode === 'mix'
      ? (Array.isArray(options.snapRefMixSlots) ? options.snapRefMixSlots : []).filter(s => s && s.path && Number(s.strength) > 0).map(s => s.path)
      : [options.snapRefImage, options.snapRefImage2, options.snapRefImage3].filter(Boolean);
    if (preSnapPaths.length) {
      await refreshAnimaSnapRefMixMeta(preSnapPaths);
      if (abandonStale()) return;
      if (Array.isArray(options.snapRefReferences)) {
        options.snapRefReferences = options.snapRefReferences.map(slot => {
          const sha256 = state.creatorAnimaSnapRefMixMeta?.[slot.path]?.sha256;
          return sha256 && slot.strength > 0 ? { ...slot, sha256 } : slot;
        });
      }
    }
  }
  const featureCache = typeof creatorLastFeatureStatus !== 'undefined' ? creatorLastFeatureStatus : null;
  const snapMetaInfo = typeof creatorActiveSnapInfo === 'function'
    ? creatorActiveSnapInfo(options.kind, options)
    : (() => {
        const activeMode = options.mode === 'text' && options.useSnapRef === true
          ? (options.kind === 'moss' ? 'moss' : (['char', 'style', 'mix'].includes(options.snapRefMode) ? options.snapRefMode : 'cs'))
          : '';
        const adapter = activeMode
          ? String(options.snapRefAdapter || (activeMode === 'moss' ? featureCache?.snapRefMossAdapter : (activeMode === 'style' || activeMode === 'mix') ? featureCache?.snapRefStyleAdapter : featureCache?.snapRefAdapter) || '')
          : '';
        return {
          activeSnapMode: activeMode,
          activeSnapAdapter: adapter,
          snapRefRoles: '',
          snapRefHasChar: activeMode === 'cs' || activeMode === 'char',
          snapRefHasStyle: activeMode === 'cs' || activeMode === 'style',
          snapRefImageDigest: '',
          snapRefNodeRevision: '',
          mixSlots: Array.isArray(options.snapRefMixSlots) ? options.snapRefMixSlots : []
        };
      })();
  const activeSnapMode = snapMetaInfo.activeSnapMode || '';
  const activeSnapAdapter = snapMetaInfo.activeSnapAdapter || '';
  const snapRefRoles = snapMetaInfo.snapRefRoles || '';
  const snapRefHasChar = snapMetaInfo.snapRefHasChar === true;
  const snapRefHasStyle = snapMetaInfo.snapRefHasStyle === true;
  const snapRefImageDigest = snapMetaInfo.snapRefImageDigest || '';
  const snapRefNodeRevision = snapMetaInfo.snapRefNodeRevision || '';
  const v3PromptPolicy = snapMetaInfo.snapRefRolePolicy ? {
    snapRefRolePolicy: snapMetaInfo.snapRefRolePolicy,
    snapRefTwoCharacters: snapMetaInfo.snapRefTwoCharacters,
    snapRefTextCompanion: snapMetaInfo.snapRefTextCompanion,
    snapRefCount: snapMetaInfo.snapRefCount
  } : {};
  const currentModelName = String(options.modelName || '');
  if (bypassCache) options.bypassCache = true;
  const activeSnapSummary = activeSnapMode ? (() => {
    if (Array.isArray(options.snapRefReferences)) {
      const slots = snapMetaInfo.mixSlots;
      return {
        nodeType: 'SnapRefSimple', version: 'v3', twoCharacters: snapMetaInfo.snapRefTwoCharacters,
        mode: activeSnapMode, adapter: activeSnapAdapter, pending: true,
        refCount: slots.length, mixRoles: slots.map(slot => slot.role),
        strengthScale: 'linear',
        weights: slots.map((slot, index) => ({ slot: index + 1, role: slot.role, weight: slot.strength })),
        fidelity: options.snapRefFidelity ?? 1
      };
    }
    if (activeSnapMode === 'mix') {
      const mixSlots = snapMetaInfo.mixSlots || [];
      return {
        nodeType: options.snapRefVersion === 'v3' ? 'SnapRefMixSockets' : 'SnapRefSimple',
        ...(options.snapRefVersion === 'v3' ? { version: 'v3', twoCharacters: options.snapRefTwoCharacters === true } : {}),
        mode: 'mix',
        adapter: activeSnapAdapter,
        refCount: mixSlots.length,
        mixRoles: mixSlots.map(s => s.role),
        strengthScale: 'linear',
        weights: mixSlots.map((slot, idx) => ({ slot: idx + 1, role: slot.role, weight: slot.strength })),
        strength: 1,
        fidelity: options.snapRefFidelity ?? 1,
        background: ''
      };
    }
    const imgs = activeSnapMode === 'moss'
      ? [options.snapRefImage, options.snapRefImage2, options.snapRefImage3, options.snapRefImage4]
      : [options.snapRefImage, options.snapRefImage2, options.snapRefImage3];
    const weights = [];
    imgs.forEach((img, idx) => {
      if (img) weights.push({ slot: idx + 1, weight: options[`snapRefWeight${idx + 1}`] ?? 1 });
    });
    return {
      mode: activeSnapMode,
      adapter: activeSnapAdapter,
      refCount: imgs.filter(Boolean).length,
      ...(options.snapRefVersion === 'v3' ? { version: 'v3', twoCharacters: options.snapRefTwoCharacters === true } : {}),
      weights,
      strength: options.snapRefStrength ?? (activeSnapMode === 'moss' ? 1 : 0),
      fidelity: options.snapRefFidelity ?? 1,
      background: activeSnapMode === 'moss' ? (options.snapRefBackground || 'auto') : ''
    };
  })() : null;
  // Translation is optional: with it off, a hand-written tag prompt is sent verbatim.
  const translateEnabled = state.settings?.creatorPromptTranslate !== false;
  const bypassOnce = !convertOnly && creatorTranslateBypassOnce === true;
  if (bypassOnce) creatorTranslateBypassOnce = false;
  if (convertOnly && !translateEnabled) {
    return showToast('자동 프롬프트 변환이 꺼져 있습니다. 하단 자동 변환 스위치를 켠 뒤 다시 시도해 주세요.');
  }
  if (!convertOnly) {
    applyCreatorGeneration({ state: 'preparing', message: translateEnabled && !bypassOnce ? '프롬프트를 모델 지침에 맞게 변환하는 중' : '생성 요청을 준비하는 중', percent: 1 });
  } else {
    state.creatorConverting = true;
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  }
  // Translate a Korean (or mixed) prompt into an English prompt that follows this
  // model's official guidance. Random-tag mode and video reference modes keep their
  // own prompt sources, so they are left untouched.
  const fieldId = slotIdForConvert || creatorConvertedPromptFieldId(options.kind);
  const field = fieldId ? document.getElementById(String(fieldId).split(':')[0]) : null;
  const anchorForKeep = field ? (field.closest('label') || field.parentElement) : null;
  const noteForKeep = anchorForKeep && [...(anchorForKeep.children || [])].find(el => el.classList?.contains('creator-source-keep'));
  const noteKeepText = noteForKeep ? String(noteForKeep.querySelector('textarea')?.value || '').trim() : '';
  const keptSource = noteKeepText || String(existingSlotRecord?.source || '').trim();
  const rawFieldPrompt = String(options.prompt || '').trim();
  const mirroredWords = field?.dataset.mirroredWords || '';
  const hasHangulInField = /[가-힣]/.test(rawFieldPrompt);
  const userTypedNewKorean = hasHangulInField && (!mirroredWords || creatorPromptWords(rawFieldPrompt) !== mirroredWords);
  const convertedSource = String(existingSlotRecord?.convertedSource || (existingSlotRecord?.via === 'llm' ? existingSlotRecord?.source : '') || '').trim();
  const sourceModified = Boolean(convertedSource && keptSource && keptSource !== convertedSource);
  const baseAutoPrompt = String(existingSlotRecord?.prompt || '').trim();
  const compareBaseline = baseAutoPrompt || String(existingSlotRecord?.fieldPrompt || existingSlotRecord?.source || '').trim();
  const candidateEdits = !userTypedNewKorean && baseAutoPrompt && window.PromptContract?.analyzeManualEdits
    ? window.PromptContract.analyzeManualEdits(baseAutoPrompt, rawFieldPrompt)
    : null;
  const baselineEdits = candidateEdits || (
    !userTypedNewKorean && rawFieldPrompt && compareBaseline && window.PromptContract?.analyzeManualEdits
      ? window.PromptContract.analyzeManualEdits(compareBaseline, rawFieldPrompt)
      : null
  );
  const promptReplacedInField = Boolean(
    rawFieldPrompt
    && !userTypedNewKorean
    && !sourceModified
    && baselineEdits?.replacedAll
  );
  const prePinSource = (userTypedNewKorean || promptReplacedInField)
    ? rawFieldPrompt
    : (keptSource || rawFieldPrompt);
  const prePinFallback = (userTypedNewKorean || promptReplacedInField) ? null : existingSlotRecord;
  const prePins = typeof extractPinsForConfig === 'function'
    ? extractPinsForConfig(prePinSource, prePinFallback)
    : (() => {
        const ext = (typeof window !== 'undefined' && window.PromptExtractor) || (typeof PromptExtractor !== 'undefined' ? PromptExtractor : null);
        if (prePinSource && ext && typeof ext.pinnedCharacterTags === 'function') return ext.pinnedCharacterTags(prePinSource).map(item => item.tag);
        return Array.isArray(prePinFallback?.conversion?.pins) ? prePinFallback.conversion.pins : [];
      })();
  const currentConfig = typeof buildCreatorConversionConfig === 'function'
    ? buildCreatorConversionConfig(options.kind, { ...options, _pinSource: prePinSource }, prePinFallback)
    : (window.PromptContract?.normalizeConversionConfig
      ? window.PromptContract.normalizeConversionConfig({
          kind: options.kind,
          mode: options.mode || '',
          safety: state.settings?.creatorSafetyLevel || 'sfw',
          fidelity: state.settings?.creatorFidelityLevel || 'balanced',
          translateEnabled,
          appearance: (!activeSnapMode || activeSnapMode === 'style' || (activeSnapMode === 'mix' && !snapRefHasChar) || snapMetaInfo.snapRefTextCompanion) ? creatorAppearanceOption(options.kind) : false,
          fcdb: state.settings?.creatorFidelityLevel ? state.settings?.creatorFcdbAppearance === true : (state.settings?.creatorFcdbAppearance === true),
          pinPolicyVersion: creatorPinPolicyVersion(),
          pins: prePins,
          animaProfile: options.kind === 'anima' ? creatorAnimaProfileId() : '',
          modelName: currentModelName,
          snapRefMode: activeSnapMode,
          snapRefAdapter: activeSnapAdapter,
          useRsSampler: options.useRsSampler === true,
          writerIdentity: state.backend?.remoteModel || state.backend?.modelName || existingSlotRecord?.conversion?.writerIdentity || '',
          dataRevision: state.creator?.dataRevision || existingSlotRecord?.conversion?.dataRevision || '',
          contextHash: window.PromptContract?.browserHash ? window.PromptContract.browserHash(String(recentCreatorContext(activeConversation()) || '')) : ''
        })
      : {});
  let activeConversionReasons = [];
  let activeManualEdits = null;
  let lastGoodBasePrompt = '';
  let mirroredRecord = null;
  const promptOptionalForTranslate = options.kind === 'video' && (['v2v', 'controlnet'].includes(options.mode));
  try {
  if (options.kind === 'ming') {
    const rawTrimForMing = String(options.prompt || '').trim();
    const looksJsonForMing = rawTrimForMing.startsWith('{') || /^```(?:json)?/i.test(rawTrimForMing);
    if (looksJsonForMing || ((!translateEnabled || bypassOnce) && options.structuredJson === true)) {
      const preCheck = window.PromptContract?.validateMingSchema
        ? window.PromptContract.validateMingSchema(rawTrimForMing, { requireValidJson: true })
        : { ok: true, errors: [] };
      if (!preCheck.ok) {
        const preMsg = `Ming 구조화 JSON 스키마 검증 실패로 제출하지 않았습니다: ${preCheck.errors.slice(0, 3).join('; ')}`;
        if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message: preMsg, percent: 0 });
        showCreatorConversionRecovery(preMsg);
        showToast(preMsg);
        return;
      }
    }
  }
  if (translateEnabled && !bypassOnce && !creatorRandomMode(options.kind) && !promptOptionalForTranslate && !(options.kind === 'anima' && options.mode === 'nude')) {
    try {
      if (rawFieldPrompt || (convertOnly && keptSource)) {
        const mirroredProfile = field?.dataset.mirroredProfile || '';
        const mirroredModelName = field?.dataset.mirroredModelName || '';
        const mirroredSnapMode = field?.dataset.mirroredSnapMode || '';
        const mirroredSnapAdapter = field?.dataset.mirroredSnapAdapter || '';
        const mirroredSnapRoles = field?.dataset.mirroredSnapRoles || '';
        const mirroredSnapHasChar = field?.dataset.mirroredSnapHasChar || '';
        const mirroredSnapHasStyle = field?.dataset.mirroredSnapHasStyle || '';
        const mirroredSnapDigest = field?.dataset.mirroredSnapDigest || '';
        const mirroredSnapNodeRevision = field?.dataset.mirroredSnapNodeRevision || '';
        const mirroredSnapRolePolicy = field?.dataset.mirroredSnapRolePolicy || '';
        const mirroredSnapTwoCharacters = field?.dataset.mirroredSnapTwoCharacters || '';
        const mirroredSnapTextCompanion = field?.dataset.mirroredSnapTextCompanion || '';
        const mirroredSnapCount = field?.dataset.mirroredSnapCount || '';
        const mirroredContext = field?.dataset.mirroredContext || '';
        const v3PolicyMismatch = Boolean(mirroredSnapRolePolicy || v3PromptPolicy.snapRefRolePolicy) && (
          mirroredSnapRolePolicy !== String(v3PromptPolicy.snapRefRolePolicy || '')
          || (mirroredSnapTwoCharacters ? mirroredSnapTwoCharacters !== String(Boolean(v3PromptPolicy.snapRefTwoCharacters)) : Boolean(v3PromptPolicy.snapRefTwoCharacters))
          || (mirroredSnapTextCompanion ? mirroredSnapTextCompanion !== String(Boolean(v3PromptPolicy.snapRefTextCompanion)) : Boolean(v3PromptPolicy.snapRefTextCompanion))
          || mirroredSnapCount !== String(v3PromptPolicy.snapRefCount || '')
        );
        const currentProfile = options.kind === 'anima' ? String(creatorAnimaProfileId() || '') : '';
        const rawCurrentContext = String(recentCreatorContext(activeConversation()) || '');
        const currentContext = window.PromptContract?.browserHash
          ? window.PromptContract.browserHash(rawCurrentContext)
          : rawCurrentContext;
        const datasetMismatch = Boolean(mirroredWords) && (
          (field?.dataset.mirroredSafety ? field.dataset.mirroredSafety !== currentConfig.safety : false)
          || (field?.dataset.mirroredFidelity ? field.dataset.mirroredFidelity !== currentConfig.fidelity : false)
          || (field?.dataset.mirroredAppearance ? field.dataset.mirroredAppearance !== String(currentConfig.appearance) : false)
          || (field?.dataset.mirroredFcdb ? field.dataset.mirroredFcdb !== String(currentConfig.fcdb) : false)
          || (field?.dataset.mirroredPinPolicy ? field.dataset.mirroredPinPolicy !== String(currentConfig.pinPolicyVersion) : false)
          || (field?.dataset.mirroredMode ? field.dataset.mirroredMode !== String(currentConfig.mode || '') : false)
          || (field?.dataset.mirroredRs ? field.dataset.mirroredRs !== String(currentConfig.useRsSampler ?? (currentConfig.rsPath === 'rs')) : false)
          || (field?.dataset.mirroredSnapRoles ? field.dataset.mirroredSnapRoles !== String(snapRefRoles || '') : false)
          || (field?.dataset.mirroredSnapDigest ? field.dataset.mirroredSnapDigest !== String(snapRefImageDigest || '') : false)
          || v3PolicyMismatch
          || (field?.dataset.mirroredWriter && currentConfig.writerIdentity ? field.dataset.mirroredWriter !== currentConfig.writerIdentity : false)
          || (field?.dataset.mirroredDataRevision && currentConfig.dataRevision ? field.dataset.mirroredDataRevision !== currentConfig.dataRevision : false)
        );
        const configDiff = existingSlotRecord?.conversion && window.PromptContract?.diffConversionConfigs
          ? window.PromptContract.diffConversionConfigs(existingSlotRecord.conversion, currentConfig)
          : { stale: false, reasons: [], labels: [] };
        const preserveEnabled = typeof creatorShouldPreserveManualTags === 'function' ? creatorShouldPreserveManualTags() : true;
        const candidateHasChanges = Boolean(
          candidateEdits
          && !candidateEdits.replacedAll
          && (
            (candidateEdits.addedTags?.length || 0) > 0
            || (candidateEdits.removedTags?.length || 0) > 0
            || Object.keys(candidateEdits.weightOverrides || {}).length > 0
          )
        );
        const shouldUseKeptSource = !userTypedNewKorean && !promptReplacedInField && Boolean(keptSource) && (
          forceReconvert
          || configDiff.stale
          || datasetMismatch
          || sourceModified
          || existingSlotRecord?.via === 'manual+appearance'
          || (Boolean(mirroredWords) && creatorPromptWords(rawFieldPrompt) === mirroredWords)
          || candidateHasChanges
        );
        const request = shouldUseKeptSource ? keptSource : rawFieldPrompt;
        const hasDynamicInRequest = Boolean(
          !(options.kind === 'ming' && (options.mingFormat === 'json' || /^\s*\{[\s\n]*"/.test(request)))
          && typeof window !== 'undefined'
          && typeof window.DynamicPrompts?.hasDynamicSyntax === 'function'
          && window.DynamicPrompts.hasDynamicSyntax(request)
        );
        const preserveEditsForMerge = shouldUseKeptSource && preserveEnabled && candidateHasChanges ? candidateEdits : null;
        if (forceReconvert) activeConversionReasons.push('수동 재변환');
        if (sourceModified) activeConversionReasons.push('원문 수정');
        const reasonList = Array.isArray(configDiff.labels) && configDiff.labels.length ? configDiff.labels : configDiff.reasons;
        if (Array.isArray(reasonList)) {
          for (const reason of reasonList) {
            if (reason && !activeConversionReasons.includes(reason)) activeConversionReasons.push(reason);
          }
        }
        let mirroredAutoScores = [];
        if (!promptReplacedInField && options.kind === 'anima' && field?.dataset.mirroredAutoScores) {
          let parsedAuto = [];
          try { parsedAuto = JSON.parse(field.dataset.mirroredAutoScores); } catch { parsedAuto = []; }
          if (Array.isArray(parsedAuto) && parsedAuto.length) {
            const prevPrompt = String(existingSlotRecord?.fieldPrompt || existingSlotRecord?.prompt || '').trim();
            const prevLead = prevPrompt.split(',').slice(0, 4).map(s => s.trim().toLowerCase()).join(',');
            const curLead = rawFieldPrompt.split(',').slice(0, 4).map(s => s.trim().toLowerCase()).join(',');
            if ((mirroredWords && creatorPromptWords(rawFieldPrompt) === mirroredWords) || (prevLead && curLead === prevLead)) {
              mirroredAutoScores = parsedAuto;
            }
          }
        }
        const directJsonEdit = Boolean(
          options.kind === 'ming'
          && !forceReconvert
          && !configDiff.stale
          && !datasetMismatch
          && !sourceModified
          && !userTypedNewKorean
          && candidateEdits?.jsonEdited
          && String(rawFieldPrompt || '').trim().replace(/^```(?:json)?\s*/i, '').startsWith('{')
        );
        // 변환 결과를 칸에 복사한 뒤 가중치만 바꾼 경우에는 다시 번역하지 않습니다.
        const weightOnly = !forceReconvert && !hasDynamicInRequest && !sourceModified && !configDiff.stale && !datasetMismatch
          && (
            directJsonEdit
            || (
              Boolean(mirroredWords) && creatorPromptWords(rawFieldPrompt) === mirroredWords
              && mirroredProfile === currentProfile && mirroredModelName === currentModelName
              && mirroredSnapMode === activeSnapMode && mirroredSnapAdapter === activeSnapAdapter
              && (!mirroredSnapRoles || mirroredSnapRoles === String(snapRefRoles || ''))
              && (!mirroredSnapHasChar || mirroredSnapHasChar === String(Boolean(snapRefHasChar)))
              && (!mirroredSnapHasStyle || mirroredSnapHasStyle === String(Boolean(snapRefHasStyle)))
              && (!mirroredSnapDigest || mirroredSnapDigest === String(snapRefImageDigest || ''))
              && (!mirroredSnapNodeRevision || mirroredSnapNodeRevision === String(snapRefNodeRevision || ''))
              && !v3PolicyMismatch
              && mirroredContext === currentContext
            )
          );
        if (directJsonEdit) {
          options.prompt = String(rawFieldPrompt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        }
        if (!weightOnly) {
        let effectiveRequest = request;
        if (hasDynamicInRequest && typeof window !== 'undefined' && window.gemma?.wildcards?.expand) {
          const dpSeed = options.randomSeed === false && Number.isFinite(Number(options.seed)) ? Number(options.seed) : undefined;
          const dpRes = await window.gemma.wildcards.expand({ text: request, seed: dpSeed });
          if (abandonStale()) return;
          if (dpRes && typeof dpRes.text === 'string' && dpRes.text.trim()) {
            effectiveRequest = dpRes.text.trim();
            if (dpRes.changed) activeConversionReasons.push('Dynamic Prompts');
          }
        }
        const rsParts = creatorRsSegments(effectiveRequest);
        const rsOn = options.useRsSampler === true && (options.kind === 'anima' || options.kind === 'moss');
        const splitPeople = rsOn && rsParts.length >= 2 && rsParts.length <= 6;
        const naturalSplit = rsOn && !splitPeople;
        const people = splitPeople
          ? await expandCreatorRsPeople(options, rsParts)
          : (naturalSplit ? await expandCreatorRsNatural(options, effectiveRequest) : null);
        const expanded = people ? null : await window.gemma.expandCreatorPrompt({
          kind: options.kind,
          mode: options.mode || undefined,
          request: effectiveRequest, fallback: effectiveRequest, context: rawCurrentContext,
          safety: state.settings.creatorSafetyLevel,
          fidelity: state.settings.creatorFidelityLevel,
          appearance: (!activeSnapMode || activeSnapMode === 'style' || (activeSnapMode === 'mix' && !snapRefHasChar) || snapMetaInfo.snapRefTextCompanion) ? creatorAppearanceOption(options.kind) : false,
          animaProfile: options.kind === 'anima' ? creatorAnimaProfileId() : undefined,
          modelName: currentModelName || undefined,
          useSnapRef: options.useSnapRef === true || undefined,
          snapRefMode: activeSnapMode || undefined,
          snapRefAdapter: activeSnapAdapter || undefined,
          ...(activeSnapMode ? {
            snapRefRoles: snapRefRoles || undefined,
            snapRefHasChar,
            snapRefHasStyle,
            snapRefImageDigest: snapRefImageDigest || undefined,
            snapRefNodeRevision: snapRefNodeRevision || undefined,
            ...v3PromptPolicy
          } : {}),
          ...(options.kind === 'ming' ? {
            mingFormat: options.mingFormat || 'natural',
            transparentBg: options.transparentBg === true,
            sourceImageDigest: currentConfig.sourceImageDigest || '',
            sourceImages: Array.isArray(options.sourceImages) ? options.sourceImages : (options.sourceImage ? [options.sourceImage] : []),
            mingRegions: options.mingRegions || '',
            mingSize: currentConfig.mingSize || options.size || '1024x1024',
            layers: currentConfig.mingLayers || undefined
          } : {}),
          // MOSS layout drafts are written on the generation canvas (hint only, not a cache key).
          ...(options.kind === 'moss' ? { mossSize: options.size || '1024x1024' } : {}),
          pinPolicyVersion: creatorPinPolicyVersion(),
          ...(bypassCache ? { bypassCache: true } : {}),
          ...(mirroredAutoScores.length ? { mirroredAutoScores } : {})
        });
        if (abandonStale()) return;
        const failed = people?.failed ? people.expanded : (creatorExpandBlocked(expanded) ? expanded : null);
        if (failed) {
          const via = failed?.conversion?.via || people?.blocked || 'error';
          recordPromptConversion(options.kind, {
            fieldId,
            source: request,
            prompt: '',
            negativePrompt: failed?.negativePrompt,
            audioPrompt: failed?.audioPrompt,
            conversion: failed?.conversion || null,
            via
          });
          const message = creatorConversionBlockMessage(via);
          if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message, percent: 0 });
          showCreatorConversionRecovery(message);
          showToast(message);
          return;
        }
        if (people?.rsError === 'count') {
          recordPromptConversion(options.kind, { fieldId, source: request, prompt: '', via: 'rs-count' });
          if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message: '인물을 2~6명으로 나누지 못했습니다.', percent: 0 });
          showToast('자연어에서 2~6명으로 나누지 못했습니다. 누가 몇 명인지 분명히 적거나, 인물 사이에 ; 를 넣어 주세요.');
          return;
        }
        if (people?.skipped) {
          const via = people.via || 'error';
          const message = creatorConversionBlockMessage(via);
          recordPromptConversion(options.kind, { fieldId, source: request, prompt: '', via, conversion: people.conversion || null });
          if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message, percent: 0 });
          showCreatorConversionRecovery(message);
          showToast(message);
          return;
        }
        const promptText = people ? people.prompt : expanded?.prompt;
        const negativeText = people ? people.negativePrompt : expanded?.negativePrompt;
        const audioText = people ? people.audioPrompt : expanded?.audioPrompt;
        if (naturalSplit && !promptText) {
          recordPromptConversion(options.kind, { fieldId, source: request, prompt: '', via: 'rs-count' });
          if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message: '인물을 2~6명으로 나누지 못했습니다.', percent: 0 });
          showToast('자연어에서 2~6명으로 나누지 못했습니다. 누가 몇 명인지 분명히 적거나, 인물 사이에 ; 를 넣어 주세요.');
          return;
        }
        let finalPromptText = String(promptText || '').trim();
        lastGoodBasePrompt = finalPromptText;
        if (promptText) {
          if (!people && preserveEditsForMerge && window.PromptContract?.mergeConvertedEdits) {
            const merged = window.PromptContract.mergeConvertedEdits(lastGoodBasePrompt, preserveEditsForMerge, {
              preserveManualEdits: preserveEnabled,
              preserveAutoScores: options.kind === 'anima' && creatorAnimaProfileId() !== 'aesthetic'
            });
            finalPromptText = merged && merged.text ? String(merged.text).trim() : lastGoodBasePrompt;
            activeManualEdits = preserveEditsForMerge;
          } else if (people && preserveEditsForMerge && window.PromptContract?.reapplyWeights && Object.keys(preserveEditsForMerge.weightOverrides || {}).length) {
            finalPromptText = finalPromptText
              .split(';')
              .map(seg => window.PromptContract.reapplyWeights(seg.trim(), rawFieldPrompt))
              .join('; ');
            activeManualEdits = preserveEditsForMerge;
          }
          options.prompt = finalPromptText;
          const recommended = String(negativeText || '').trim();
          if (creatorUsesConvertedNegative() && ['real', 'anima', 'qwen', 'moss'].includes(options.kind)) {
            let convertedText = recommended;
            if (options.kind === 'anima' && window.AnimaCompiler && typeof window.AnimaCompiler.selectNegative === 'function') {
              // selectNegative still applies the profile rules (Aesthetic/Turbo drop auto score_* tags).
              const chosen = window.AnimaCompiler.selectNegative({
                profile: creatorAnimaProfileId(),
                userNegative: '',
                convertedNegative: recommended,
                useConverted: true
              });
              convertedText = chosen.source === 'converted' ? chosen.text : '';
            }
            const merged = typeof mergeCreatorNegatives === 'function'
              ? mergeCreatorNegatives(storedUserNegative, convertedText)
              : (convertedText ? { text: convertedText, source: 'converted' } : { text: storedUserNegative, source: 'user' });
            const chosenText = merged.text;
            const chosenSource = merged.source;
            options.negativePrompt = chosenText;
            options.negative = chosenText;
            negativeChoiceSource = chosenSource;
          }
        }
        if (people && promptText) {
          const sceneResult = await applyCreatorRsScene(options, naturalSplit ? people.rsScene : '');
          if (abandonStale()) return;
          if (sceneResult?.commit && sceneResult.scene) {
            options.rsCommonPrompt = sceneResult.scene;
            writeCreatorRsCommon(options.kind, sceneResult.scene);
          }
          if (sceneResult?.failed) {
            const sceneFailed = sceneResult.expanded;
            recordPromptConversion(options.kind, {
              fieldId,
              source: request,
              prompt: '',
              negativePrompt: sceneFailed?.negativePrompt,
              conversion: sceneFailed?.conversion || null,
              via: sceneFailed?.conversion?.via || 'text'
            });
            const sceneMessage = creatorConversionBlockMessage(sceneFailed?.conversion?.via || 'text');
            if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message: sceneMessage, percent: 0 });
            showCreatorConversionRecovery(sceneMessage);
            showToast(sceneMessage);
            return;
          }
        }
        // 하단 인스펙터: 이 모델에 대해 어떤 영문 프롬프트가 만들어졌는지 기록합니다.
        recordPromptConversion(options.kind, {
          fieldId,
          source: request,
          convertedSource: request,
          prompt: lastGoodBasePrompt || request,
          fieldPrompt: finalPromptText || lastGoodBasePrompt || request,
          mergedPrompt: finalPromptText || lastGoodBasePrompt || request,
          negativePrompt: negativeText,
          audioPrompt: audioText,
          conversion: people ? people.conversion : expanded?.conversion || null,
          checkpoint: currentModelName || expanded?.conversion?.modelName || '',
          snapRef: activeSnapSummary,
          recommendation: recommendationMeta,
          manualEdits: activeManualEdits,
          reconvertReasons: activeConversionReasons,
          via: people ? people.via : (expanded?.conversion?.via || 'fallback')
        });
        options.promptSource = request;
        } else {
          if (directJsonEdit) {
            recordPromptConversion(options.kind, {
              fieldId,
              source: keptSource || rawFieldPrompt,
              convertedSource: existingSlotRecord?.convertedSource || keptSource || rawFieldPrompt,
              prompt: options.prompt,
              fieldPrompt: options.prompt,
              mergedPrompt: options.prompt,
              conversion: { ...currentConfig, via: 'manual' },
              checkpoint: currentModelName,
              recommendation: recommendationMeta,
              via: 'manual'
            });
          }
          options.promptSource = keptSource || String(existingSlotRecord?.source || '').trim();
        }
      }
    } catch (error) {
      const message = creatorConversionBlockMessage('error');
      showToast(`${message} ${error.message || ''}`.trim());
      recordPromptConversion(options.kind, {
        fieldId: slotIdForConvert,
        source: String(existingSlotRecord?.source || options.prompt || ''),
        prompt: '',
        negativePrompt: options.negativePrompt,
        via: 'error'
      });
      if (!convertOnly) applyCreatorGeneration({ state: 'canceled', message, percent: 0 });
      showCreatorConversionRecovery(message);
      return;
    }
  } else if ((!translateEnabled || bypassOnce) && !creatorRandomMode(options.kind) && String(options.prompt || '').trim()) {
    // 자동 변환이 꺼져 있으면 입력 그대로 전송된다는 사실을 인스펙터에 남깁니다.
    // GS-50: 외형 자동이 켜져 있으면 변환 없이 외형 태그만 덧붙인다.
    const rawManualSource = String(options.prompt || '').trim();
    let manualSource = rawManualSource;
    let manualPrompt = manualSource;
    let dpManualApplied = false;
    let manualLooks = [];
    let manualAppearance = '';
    if (
      !(options.kind === 'ming' && (options.mingFormat === 'json' || /^\s*\{[\s\n]*"/.test(manualSource)))
      && typeof window !== 'undefined'
      && typeof window.DynamicPrompts?.hasDynamicSyntax === 'function'
      && window.DynamicPrompts.hasDynamicSyntax(manualSource)
      && window.gemma?.wildcards?.expand
    ) {
      try {
        const dpSeed = options.randomSeed === false && Number.isFinite(Number(options.seed)) ? Number(options.seed) : undefined;
        const dpRes = await window.gemma.wildcards.expand({ text: manualSource, seed: dpSeed });
        if (abandonStale()) return;
        if (dpRes && typeof dpRes.text === 'string' && dpRes.text.trim()) {
          manualSource = dpRes.text.trim();
          manualPrompt = manualSource;
          options.prompt = manualPrompt;
          dpManualApplied = Boolean(dpRes.changed);
        }
      } catch {}
    }
    try {
      const skipAutoAppearance = activeSnapMode && activeSnapMode !== 'style' && !(activeSnapMode === 'mix' && !snapRefHasChar) && !snapMetaInfo.snapRefTextCompanion;
      const rsParts = creatorRsSegments(manualSource);
      if (!skipAutoAppearance && creatorRsReady(options) && typeof window.gs50ApplyAppearanceOnly === 'function') {
        const next = [];
        for (const part of rsParts) {
          const only = await window.gs50ApplyAppearanceOnly(options.kind, part, bypassOnce);
          if (only && only.prompt) {
            next.push(creatorRsPlainPart(only.prompt, part));
            if (Array.isArray(only.looks)) manualLooks.push(...only.looks);
            if (only.appearance) manualAppearance = manualAppearance ? `${manualAppearance}\n${only.appearance}` : String(only.appearance);
          } else next.push(part);
        }
        manualPrompt = next.join('; ');
      } else if (!skipAutoAppearance && typeof window.gs50ApplyAppearanceOnly === 'function') {
        const only = await window.gs50ApplyAppearanceOnly(options.kind, manualSource, bypassOnce);
        if (only && only.prompt) {
          manualPrompt = only.prompt;
          manualLooks = only.looks || [];
          manualAppearance = only.appearance || '';
        }
      }
    } catch (e) { /* 무시하고 원문 사용 */ }
    if (abandonStale()) return;
    if (manualPrompt !== rawManualSource) options.prompt = manualPrompt;
    recordPromptConversion(options.kind, {
      fieldId: slotIdForConvert,
      source: rawManualSource,
      convertedSource: rawManualSource,
      prompt: manualPrompt,
      fieldPrompt: manualPrompt,
      negativePrompt: options.negativePrompt,
      looks: manualLooks,
      appearance: manualAppearance,
      checkpoint: currentModelName,
      snapRef: activeSnapSummary,
      recommendation: recommendationMeta,
      conversion: { ...currentConfig, via: bypassOnce ? 'manual-bypass' : (manualPrompt !== manualSource ? 'manual+appearance' : (dpManualApplied ? 'dynamic-prompts' : 'manual')) },
      via: bypassOnce ? 'manual-bypass' : (manualPrompt !== manualSource ? 'manual+appearance' : (dpManualApplied ? 'dynamic-prompts' : 'manual'))
    });
    options.promptSource = rawManualSource;
  }
  if (abandonStale()) return;
  delete options.bypassCache;
  if (!convertOnly) applyCreatorGenerationStamps(options);
  const promptSource = String(options.promptSource || '').trim();
  delete options.promptSource;
  if (promptSource && promptSource !== String(options.prompt || '').trim()) options.memo = promptSource;
  mirroredRecord = (slotIdForConvert && state.promptConversionSlots?.[slotIdForConvert]) || state.promptConversions?.[options.kind] || null;
  mirrorConvertedPrompt(options.kind, options.prompt, {
    fieldId: slotIdForConvert,
    basePrompt: lastGoodBasePrompt || mirroredRecord?.prompt || '',
    via: mirroredRecord?.via,
    source: mirroredRecord?.source,
    profile: options.kind === 'anima' ? creatorAnimaProfileId() : '',
    modelName: currentModelName,
    snapRefMode: activeSnapMode,
    snapRefAdapter: activeSnapAdapter,
    snapRefRoles,
    snapRefHasChar,
    snapRefHasStyle,
    snapRefImageDigest,
    snapRefNodeRevision,
    ...v3PromptPolicy,
    context: recentCreatorContext(activeConversation()),
    contextHash: window.PromptContract?.browserHash ? window.PromptContract.browserHash(String(recentCreatorContext(activeConversation()) || '')) : '',
    autoScores: mirroredRecord?.conversion?.autoScores || [],
    safety: currentConfig.safety,
    fidelity: currentConfig.fidelity,
    appearance: currentConfig.appearance,
    fcdb: currentConfig.fcdb,
    pinPolicyVersion: currentConfig.pinPolicyVersion,
    mode: currentConfig.mode,
    mingFormat: currentConfig.mingFormat || '',
    transparentBg: currentConfig.transparentBg,
    sourceImageDigest: currentConfig.sourceImageDigest || '',
    mingRegions: currentConfig.mingRegions || '',
    mingSize: currentConfig.mingSize || '',
    useRsSampler: currentConfig.rsPath === 'rs' || options.useRsSampler === true,
    writerIdentity: mirroredRecord?.conversion?.writerIdentity || currentConfig.writerIdentity,
    dataRevision: mirroredRecord?.conversion?.dataRevision || currentConfig.dataRevision
  });
  if (convertOnly) {
    hideCreatorConversionRecovery();
    showToast('현재 설정과 원문을 기준으로 프롬프트를 다시 변환했습니다.');
    return;
  }
  } finally {
    if (convertOnly) {
      state.creatorConverting = false;
      if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    }
  }
  if (options.kind === 'ming' && (options.structuredJson === true || String(options.prompt || '').trim().startsWith('{'))) {
    const schemaCheck = window.PromptContract?.validateMingSchema
      ? window.PromptContract.validateMingSchema(options.prompt, { requireValidJson: true })
      : { ok: true, errors: [] };
    if (!schemaCheck.ok) {
      const schemaMsg = `Ming 구조화 JSON 스키마 검증 실패로 제출하지 않았습니다: ${schemaCheck.errors.slice(0, 3).join('; ')}`;
      applyCreatorGeneration({ state: 'canceled', message: schemaMsg, percent: 0 });
      showCreatorConversionRecovery(schemaMsg);
      showToast(schemaMsg);
      return;
    }
  }
  const styleDnaRandomMode = typeof creatorRandomMode === 'function'
    ? creatorRandomMode(options.kind)
    : (options.presetMode === 'random');
  if (window.GemmaStyleDna && !convertOnly) {
    const stylePrep = await window.GemmaStyleDna.prepareSubmission(options, {
      randomMode: styleDnaRandomMode,
      sourcePrompt: String(options.memo || mirroredRecord?.source || '')
    });
    if (stylePrep?.aborted) {
      applyCreatorGeneration({ state: 'canceled', message: stylePrep.message || 'Style DNA 준비가 취소되었습니다.', percent: 0 });
      showToast(stylePrep.message || 'Style DNA 준비가 취소되었습니다.');
      return;
    }
    if (stylePrep?.active === true) {
      options.prompt = stylePrep.finalPrompt;
      options.styleDnaSnapshot = stylePrep.snapshot;
    }
  }
  const ledger = creatorLedger();
  const attempt = {
    requestId: `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    formRevision: attemptRevision
  };
  if (ledger) {
    const gate = ledger.begin({
      requestId: attempt.requestId,
      formRevision: attempt.formRevision,
      currentFormRevision: creatorFormRevision,
      canceled: creatorGenerationCancel
    });
    if (!gate.ok) {
      const message = gate.reason === 'stale-form'
        ? '프롬프트가 바뀌어 이번 변환 결과는 제출하지 않았습니다.'
        : '같은 요청은 다시 자동 제출하지 않습니다.';
      applyCreatorGeneration({ state: 'canceled', message, percent: 0 });
      showToast(message);
      return;
    }
  }
  options.trace = {
    requestId: attempt.requestId,
    formRevision: attempt.formRevision,
    currentFormRevision: creatorFormRevision,
    canceled: creatorGenerationCancel,
    path: options.useRsSampler ? 'rs' : options.kind,
    via: mirroredRecord?.via || (bypassOnce ? 'manual-bypass' : 'manual'),
    contractValidated: mirroredRecord?.conversion?.contractValidated === true,
    cacheHit: mirroredRecord?.conversion?.cacheHit === true,
    bypass: bypassOnce ? 'continue-without-translation' : '',
    seedMode: options.randomSeed ? 'random' : 'fixed',
    subjectIds: mirroredRecord?.conversion?.subjectIds || [],
    dataRevision: mirroredRecord?.conversion?.dataRevision || '',
    negativeSource: negativeChoiceSource,
    userNegative: storedUserNegative,
    convertedNegative: mirroredRecord?.negativePrompt || '',
    recommendation: recommendationMeta,
    conversionMeta: {
      config: currentConfig,
      reconvertReasons: activeConversionReasons,
      manualEdits: activeManualEdits
    },
    ...(options.styleDnaSnapshot ? {
      styleDna: {
        model_id: options.styleDnaSnapshot.model_id,
        style_hash: options.styleDnaSnapshot.style_hash,
        final_hash: options.styleDnaSnapshot.final_hash,
        strength: options.styleDnaSnapshot.strength,
        applied_count: (options.styleDnaSnapshot.applied_items || []).length
      }
    } : {})
  };
  hideCreatorConversionRecovery();
  const randomMode = creatorRandomMode(options.kind);
  const randomPrefix = creatorRandomPrefix(options.kind);
  const typedCount = Math.max(1, Math.min(8, Math.floor(Number(document.getElementById('creatorGenerateCount')?.value) || 1)));
  const run = randomMode ? {
    canceled: false,
    random: true,
    count: Math.max(1, Math.min(100, Math.floor(Number(creatorInputValue(`${randomPrefix}RandomCount`)) || 1)))
  } : (typedCount > 1 ? { canceled: false, random: false, count: typedCount } : null);
  creatorRandomRun = run;
  let completed = 0;
  let failed = false;
  const status = randomMode ? document.getElementById(`${randomPrefix}RandomStatus`) : null;
  try {
    for (let index = 0; index < (run?.count || 1); index++) {
      if (run?.canceled) break;
      if (run?.random) {
        status.textContent = `랜덤 생성 ${index + 1} / ${run.count}`;
        applyCreatorGeneration({ state: 'preparing', message: status.textContent, percent: 1 });
      } else if (run) {
        applyCreatorGeneration({ state: 'preparing', message: `생성 ${index + 1} / ${run.count}`, percent: 1 });
      }
      if (run && index > 0 && options.kind === 'video') {
        applyCreatorStatus(await window.gemma.startCreatorHub());
        if (run.canceled) break;
        if (state.creator.state !== 'running') throw new Error('다음 영상을 위한 엔진을 준비하지 못했습니다.');
      }
      if (abandonStale()) { if (run) run.canceled = true; break; }
      const call = { ...options, trace: { ...(options.trace || {}), sampleIndex: index, canceled: creatorGenerationCancel, currentFormRevision: creatorFormRevision } };
      if (typeof creatorApplyStyleAndCards === 'function') creatorApplyStyleAndCards(call);
      if (!call.randomSeed && index > 0) {
        const base = Number(call.seed);
        call.seed = (Number.isSafeInteger(base) && base >= 0 ? base : 1) + index;
      }
      creatorActiveRequestId = call.trace.requestId;
      let result;
      try {
        result = await window.gemma.generateCreator(call);
      } finally {
        if (creatorActiveRequestId === call.trace.requestId) creatorActiveRequestId = '';
      }
      if (result && result.submissionStatus === 'submission-unknown') {
        const current = state.promptConversions?.[options.kind];
        if (current) {
          current.submission = {
            status: 'submission-unknown',
            requestId: result.requestId || attempt.requestId,
            submitKey: result.submitKey || ''
          };
          renderPromptInspector();
        }
      }
      if (result?.submission) {
        if (!result.submission.recommendation && recommendationMeta) result.submission.recommendation = recommendationMeta;
        const current = state.promptConversions?.[options.kind];
        if (current) {
          current.submission = result.submission;
          if (recommendationMeta) current.recommendation = recommendationMeta;
          renderPromptInspector();
        }
        if (options.kind === 'moss') {
          const mossRuntime = result.submission.snapRefRuntime || null;
          if (typeof lastMossSnapRefRuntime !== 'undefined') lastMossSnapRefRuntime = mossRuntime;
          if (typeof renderCreatorMossFeatureTests === 'function') renderCreatorMossFeatureTests();
          if (mossRuntime?.emptyRefTokenWarning && typeof showToast === 'function') {
            showToast(mossRuntime.emptyRefTokenWarning);
          }
        }
      }
      if (result?.canceled || result?.ok === false) { if (run) run.canceled = true; break; }
      completed++;
    }
    if (ledger) ledger.markSent(attempt.requestId, state.promptConversions?.[options.kind]?.submission?.queueId || null);
  } catch (error) {
    failed = true;
    if (ledger) ledger.markUnknown(attempt.requestId);
    const status = error && error.submissionStatus;
    if (status) {
      const current = state.promptConversions?.[options.kind];
      if (current) {
        current.submission = { status, requestId: attempt.requestId };
        renderPromptInspector();
      }
    }
    applyCreatorGeneration({ state: 'error', message: error.message, percent: 0 });
  } finally {
    if (run?.random && status) status.textContent = `랜덤 생성 ${failed ? '실패' : run.canceled ? '중지' : '완료'} · ${completed} / ${run.count}${options.kind === 'video' ? '개' : '장'}`;
    creatorRandomRun = null;
  }
}

async function startCreatorHiresFix() {
  const item = state.creatorLatestItem;
  if (item?.kind !== 'real' || item.isVideo || !item.path) return showToast('Hires.fix를 적용할 실사 결과를 먼저 선택해 주세요.');
  if (state.creator.state === 'ready') {
    applyCreatorStatus({ ...state.creator, state: 'starting', detail: 'Hires.fix를 위해 Creator 엔진을 다시 준비하는 중' });
    const status = await window.gemma.startCreatorHub();
    applyCreatorStatus(status);
  }
  if (state.creator.state !== 'running') return showToast('Creator 엔진이 준비될 때까지 기다려 주세요.');
  const prompt = String(item.prompt || creatorInputValue('creatorRealPrompt') || creatorInputValue('creatorRealPrompt')).trim();
  if (!prompt) return showToast('Hires.fix 재샘플링에 사용할 실사 프롬프트를 입력해 주세요.');
  prepareCreatorCompletionChime();
  saveCreatorForm();
  applyCreatorGeneration({ state: 'preparing', kind: 'real', message: 'Hires.fix 요청을 준비하는 중', percent: 1 });
  try {
    const hiresSampler = applyCreatorSamplerRecommendation({ kind: 'real', steps: Number(creatorInputValue('creatorRealSteps')), cfg: Number(creatorInputValue('creatorRealCfg')) });
    await window.gemma.hiresFixCreator({
      sourceImage: item.path,
      roots: creatorConfiguredRoots(),
      prompt,
      upscaler: creatorInputValue('creatorRealHiresUpscaler'),
      denoise: Number(creatorInputValue('creatorRealHiresDenoise')),
      scale: Number(creatorInputValue('creatorRealHiresScale')),
      steps: hiresSampler.steps,
      cfg: hiresSampler.cfg,
      sampler: creatorInputValue('creatorRealSampler'),
      ...creatorSeedChoice('creatorRealSeed', 'creatorRealRandomSeed'),
      useTextFusionLora: creatorChecked('creatorRealUseTextFusionLora'),
      textFusionStrength: Number(creatorInputValue('creatorRealTextFusionStrength')),
      outputDir: creatorInputValue('creatorRealOutput')
    });
  } catch (error) {
    applyCreatorGeneration({ state: 'error', kind: 'real', message: error.message, percent: 0 });
  }
}

async function openCreatorHub(preferredTab = state.creatorTab) {
  if (state.busy) return showToast('답변 생성을 먼저 마친 뒤 Creator Hub를 열어 주세요.');
  setCreatorTab(preferredTab);
  state.creatorOpen = true;
  elements.creatorPage.hidden = false;
  elements.mainPanel.classList.add('creator-open');
  applyCreatorStatus({ ...state.creator, state: 'starting', detail: 'Qwen 연결을 정리하고 내장 ComfyUI를 불러오는 중' });
  showToast('메인 화면에서 Creator Hub를 준비합니다.');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  try {
    const status = await window.gemma.startCreatorHub();
    if (!state.creatorOpen || state.creatorClosing) return;
    applyCreatorStatus(status);
    if (status.error) showToast(status.error);
  } catch (error) {
    if (!state.creatorOpen || state.creatorClosing) return;
    applyCreatorStatus({ ...state.creator, state: 'error', detail: error.message });
    showToast(`Creator Hub 시작 실패: ${error.message}`);
  }
}

async function closeCreatorHub() {
  if (!state.creatorOpen || state.creatorClosing) return;
  state.creatorClosing = true;
  try {
  if (state.creatorGenerating) await window.gemma.cancelCreator();
  applyCreatorStatus({ ...state.creator, state: 'stopping', detail: 'Creator 엔진을 종료하고 Qwen 연결을 다시 확인하는 중' });
  const status = await window.gemma.stopCreatorHub();
  state.creatorOpen = false;
  elements.creatorPage.hidden = true;
  elements.mainPanel.classList.remove('creator-open');
  applyCreatorStatus(status);
  elements.prompt.focus();
  showToast('채팅으로 돌아왔습니다. Qwen 모델을 다시 시작합니다.');
  } catch (error) { showToast(`Creator Hub 종료 실패: ${error.message}`); }
  finally { state.creatorClosing = false; }
}

function showToast(message) {
  // Motion Prompt #056 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#056
  clearTimeout(showToast.timer);
  clearTimeout(showToast.exit);
  const toast = elements.toast;
  const raw = String(message ?? '');
  const tone = /실패|오류|불가|없습니다|못했습니다|손상/.test(raw)
    ? 'error'
    : /주의|부족|제한|중지|경고|취소/.test(raw)
      ? 'warn'
      : 'ok';
  toast.dataset.toastTone = tone;
  let badge = toast.querySelector('.toast-badge');
  let text = toast.querySelector('.toast-text');
  if (!badge || !text) {
    toast.replaceChildren();
    badge = document.createElement('span');
    badge.className = 'toast-badge';
    badge.setAttribute('aria-hidden', 'true');
    text = document.createElement('span');
    text.className = 'toast-text';
    const bar = document.createElement('i');
    bar.className = 'toast-time';
    bar.setAttribute('aria-hidden', 'true');
    toast.append(badge, text, bar);
  }
  badge.innerHTML = tone === 'ok'
    ? '<svg viewBox="0 0 16 16"><path d="M3.5 8.4l3 3 6-6.4"/></svg>'
    : '<svg viewBox="0 0 16 16"><path d="M8 4v4.6M8 11.6h.01"/></svg>';
  text.textContent = raw;
  toast.classList.remove('toast-leave');
  toast.hidden = false;
  toast.style.animation = 'none';
  void toast.offsetWidth;
  toast.style.animation = '';
  const bar = toast.querySelector('.toast-time');
  if (bar) {
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
  }
  showToast.timer = setTimeout(() => {
    toast.classList.add('toast-leave');
    showToast.exit = setTimeout(() => {
      toast.hidden = true;
      toast.classList.remove('toast-leave');
    }, 350);
  }, 2150);
}

function closeConfirmAnimated(value) {
  // Motion Prompt #049 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#049
  const dialog = elements.confirmDialog;
  if (dialog.classList.contains('gs49-closing')) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finish = () => {
    dialog.classList.remove('gs49-closing');
    dialog.close(value);
  };
  if (reduce) {
    finish();
    return;
  }
  dialog.classList.add('gs49-closing');
  setTimeout(finish, 280);
}

function showConfirmDialog(message, { title = '삭제 확인', confirmLabel = '삭제', keepOriginalLabel = '' } = {}) {
  const previousFocus = document.activeElement;
  elements.confirmDialogTitle.textContent = title;
  elements.confirmDialogMessage.textContent = String(message);
  elements.confirmDialogAccept.textContent = confirmLabel;
  const keepBtn = document.getElementById('confirmDialogKeepOriginal');
  if (keepBtn) {
    keepBtn.hidden = !keepOriginalLabel;
    if (keepOriginalLabel) keepBtn.textContent = keepOriginalLabel;
  }
  elements.confirmDialog.returnValue = 'cancel';
  elements.confirmDialog.classList.remove('gs49-closing');
  if (!showConfirmDialog.bound) {
    showConfirmDialog.bound = true;
    elements.confirmDialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeConfirmAnimated('cancel');
    });
    elements.confirmDialog.querySelector('form')?.addEventListener('submit', event => {
      event.preventDefault();
      closeConfirmAnimated(event.submitter?.value || 'cancel');
    });
  }
  elements.confirmDialog.showModal();
  elements.confirmDialogCancel.focus();
  return new Promise(resolve => {
    elements.confirmDialog.addEventListener('close', () => {
      const rv = elements.confirmDialog.returnValue;
      resolve(keepOriginalLabel ? rv : rv === 'confirm');
      requestAnimationFrame(() => {
        if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') previousFocus.focus();
      });
    }, { once: true });
  });
}

function selectConversation(id) {
  if (!state.conversations.some(item => item.id === id)) return;
  state.activeId = id;
  state.mode = activeConversation().mode || 'assistant';
  state.webSearch = state.mode === 'search';
  saveConversations();
  renderAll();
  if (innerWidth <= 760) elements.sidebar.classList.remove('mobile-open');
  syncSidebarToggle();
}

function conversationMarkdown(conversation) {
  const lines = [`# ${conversation.title}`, '', `> Gemma Studio · ${new Date(conversation.updatedAt).toLocaleString('ko-KR')}`, ''];
  for (const message of conversation.messages) {
    lines.push(`## ${message.role === 'user' ? '나' : 'Qwen'}`, '', message.content || '', '');
    if (message.sources?.length) {
      lines.push('### 출처', '', ...message.sources.map((source, index) => `${index + 1}. [${source.title || source.url}](${source.url})`), '');
    }
    if (message.imageSearch?.results?.length) {
      lines.push('### 이미지 검색 결과', '', ...message.imageSearch.results.map(item => `- [${item.title || item.source || '이미지'}](${item.pageUrl})`), '');
    }
  }
  return lines.join('\n');
}

async function exportCurrent() {
  const conversation = activeConversation();
  if (!conversation) return;
  const ok = await window.gemma.exportConversation({ title: conversation.title, content: conversationMarkdown(conversation) });
  if (ok) showToast('대화를 Markdown 파일로 저장했습니다.');
}

async function openSettings() {
  state.settings = await window.gemma.getSettings();
  const info = state.appInfo || await window.gemma.getAppInfo();
  applyModelsStatus(await window.gemma.getModelsStatus());
  const themeRadio = $(`input[name="themePreference"][value="${themePreference}"]`);
  if (themeRadio) themeRadio.checked = true;
  // 삭제된 로컬 GGUF 경로가 아니라 현재 연결된 원격 모델을 보여줍니다.
  $('#modelPathInput').value = state.backend?.remoteModel || '';
  $('#contextSizeInput').value = state.settings.contextSize;
  $('#gpuLayersInput').value = state.settings.gpuLayers;
  $('#threadsInput').value = state.settings.threads;
  $('#maxTokensInput').value = state.settings.maxTokens;
  $('#temperatureInput').value = state.settings.temperature;
  $('#temperatureValue').value = Number(state.settings.temperature).toFixed(2);
  $('#systemPromptInput').value = state.settings.systemPrompt || '';
  const provider = state.settings.searchProvider || 'duckduckgo';
  const providerRadio = $(`input[name="searchProvider"][value="${provider}"]`);
  if (providerRadio) providerRadio.checked = true;
  $('#searxngUrlInput').value = state.settings.searxngUrl || '';
  $('#tavilyApiKeyInput').value = state.settings.tavilyApiKey || '';
  $('#creatorPromptTranslateInput').checked = state.settings.creatorPromptTranslate !== false;
  $('#creatorPromptTranslateToggle').checked = state.settings.creatorPromptTranslate !== false;
  const useConvertedNegative = creatorUsesConvertedNegative();
  if ($('#creatorConvertedNegativeInput')) $('#creatorConvertedNegativeInput').checked = useConvertedNegative;
  if ($('#creatorConvertedNegativeToggle')) $('#creatorConvertedNegativeToggle').checked = useConvertedNegative;
  syncCreatorSamplerRecommend();
  renderCreatorFeatureTests();
  syncCreatorCharacterAppearance();
  syncCreatorFcdbAppearance();
  const safety = ['sfw', 'mild', 'nsfw', 'explicit'].includes(state.settings.creatorSafetyLevel) ? state.settings.creatorSafetyLevel : 'sfw';
  $('#creatorSafetyLevelInput').value = safety;
  $('#creatorSafetyLevelSelect').value = safety;
  if (typeof scheduleCreatorSafetyScope === 'function') scheduleCreatorSafetyScope();
  const fidelity = ['strict', 'balanced', 'creative'].includes(state.settings.creatorFidelityLevel) ? state.settings.creatorFidelityLevel : 'balanced';
  $('#creatorFidelityLevelInput').value = fidelity;
  $('#creatorFidelityLevelSelect').value = fidelity;
  const chatSafety = document.getElementById('chatSafetyLevel');
  const chatFidelity = document.getElementById('chatFidelityLevel');
  if (chatSafety) chatSafety.value = safety;
  if (chatFidelity) chatFidelity.value = fidelity;
  $('#imageSearchProviderInput').value = ['yandex', 'duckduckgo', 'searxng'].includes(state.settings.imageSearchProvider) ? state.settings.imageSearchProvider : 'yandex';
  updateSearxngState();
  $('#deviceInfo').innerHTML = `<h3>이 기기</h3><dl>
    <dt>CPU</dt><dd>${escapeHtml(info.cpu)} · ${info.cpuThreads} 스레드</dd>
    <dt>메모리</dt><dd>${info.totalMemoryGb}GB (현재 여유 ${info.freeMemoryGb}GB)</dd>
    <dt>포터블 경로</dt><dd>${escapeHtml(info.bundleDir)}</dd>
    <dt>모델 원본</dt><dd>${escapeHtml(info.modelRepo)}</dd>
    <dt>앱 버전</dt><dd>${escapeHtml(info.version)}</dd>
  </dl>`;
  applyBackendStatus(await window.gemma.getBackendStatus());
  elements.settingsDialog.showModal();
}

function updateSearxngState() {
  const provider = $('input[name="searchProvider"]:checked')?.value;
  $('#searxngUrlInput').disabled = provider !== 'searxng';
  const keyInput = $('#tavilyApiKeyInput');
  if (keyInput) {
    keyInput.disabled = provider !== 'tavily';
    keyInput.placeholder = provider === 'tavily' ? 'tvly-... (필수)' : 'tvly-... (Tavily 사용 시)';
  }
}

async function saveSettingsFromDialog() {
  const saveCtrl = window.GemmaU001?.settingsSave;
  if (saveCtrl?.isLoading()) return;
  saveCtrl?.setState('load', '설정을 저장하는 중');
  const next = {
    // modelPath 는 더 이상 UI 에서 편집하지 않습니다(로컬 GGUF 제거, 원격 추론 전용).
    contextSize: Number($('#contextSizeInput').value),
    gpuLayers: Number($('#gpuLayersInput').value),
    threads: Number($('#threadsInput').value),
    maxTokens: Number($('#maxTokensInput').value),
    temperature: Number($('#temperatureInput').value),
    systemPrompt: $('#systemPromptInput').value.trim(),
    searchProvider: $('input[name="searchProvider"]:checked')?.value || 'duckduckgo',
    searxngUrl: $('#searxngUrlInput').value.trim(),
    tavilyApiKey: $('#tavilyApiKeyInput').value.trim(),
    creatorPromptTranslate: $('#creatorPromptTranslateInput').checked,
    creatorUseConvertedNegative: $('#creatorConvertedNegativeInput')?.checked === true,
    creatorUseRecommendedSampler: $('#creatorSamplerRecommendInput')?.checked === true,
    creatorUseCharacterAppearance: $('#creatorCharacterAppearanceInput')?.checked === true,
    creatorFcdbAppearance: $('#creatorFcdbAppearanceToggle')?.checked === true,
    creatorSafetyLevel: $('#creatorSafetyLevelInput').value,
    creatorFidelityLevel: $('#creatorFidelityLevelInput').value,
    imageSearchProvider: $('#imageSearchProviderInput').value
  };
  try {
    await queueCreatorSettingsSave(next);
    if ($('#creatorPromptTranslateToggle')) $('#creatorPromptTranslateToggle').checked = next.creatorPromptTranslate;
    if ($('#creatorConvertedNegativeToggle')) $('#creatorConvertedNegativeToggle').checked = next.creatorUseConvertedNegative;
    if ($('#creatorSamplerRecommendToggle')) $('#creatorSamplerRecommendToggle').checked = next.creatorUseRecommendedSampler;
    if ($('#creatorCharacterAppearanceToggle')) $('#creatorCharacterAppearanceToggle').checked = next.creatorUseCharacterAppearance;
    if ($('#creatorSafetyLevelSelect')) $('#creatorSafetyLevelSelect').value = next.creatorSafetyLevel;
    if ($('#creatorFidelityLevelSelect')) $('#creatorFidelityLevelSelect').value = next.creatorFidelityLevel;
    if ($('#chatSafetyLevel')) $('#chatSafetyLevel').value = next.creatorSafetyLevel;
    if ($('#chatFidelityLevel')) $('#chatFidelityLevel').value = next.creatorFidelityLevel;
    syncCreatorSamplerRecommend();
    renderCreatorFeatureTests();
    syncCreatorCharacterAppearance();
    syncCreatorFcdbAppearance();
    if (saveCtrl) {
      saveCtrl.setState('ok', '저장했어요', { okText: '저장했어요' });
      const holdMs = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 120 : 620;
      await new Promise(resolve => setTimeout(resolve, holdMs));
    }
    elements.settingsDialog.close();
    saveCtrl?.setState('idle', '');
    showToast('설정을 저장했습니다. 모델을 다시 시작합니다.');
    applyBackendStatus({ ...state.backend, state: 'loading', detail: '새 설정을 적용하는 중' });
    applyBackendStatus(await window.gemma.restartBackend());
  } catch (error) {
    saveCtrl?.setState('idle', '');
    showToast(`설정 저장 실패: ${error?.message || error}`);
  }
}

async function handleConversationAction(action) {
  const conversation = activeConversation();
  if (!conversation) return;
  elements.conversationMenu.hidden = true;
  if (action === 'export') return exportCurrent();
  if (action === 'rename') {
    const title = prompt('대화 이름', conversation.title);
    if (title?.trim()) {
      conversation.title = title.trim().slice(0, 80);
      conversation.titleOrigin = 'manual';
      delete conversation.autoTitlePrompt;
      conversation.updatedAt = Date.now();
      saveConversations();
      renderAll();
    }
  }
  if (action === 'clear' && await showConfirmDialog('이 대화의 모든 메시지를 지울까요?', { title: '메시지 비우기', confirmLabel: '비우기' })) {
    conversation.messages = [];
    conversation.title = '새 대화';
    delete conversation.titleOrigin;
    delete conversation.autoTitlePrompt;
    delete conversation.creatorKind;
    delete conversation.creatorPrompt;
    conversation.updatedAt = Date.now();
    saveConversations();
    renderAll();
  }
  if (action === 'delete' && await showConfirmDialog('이 대화를 삭제할까요? 이 작업은 되돌릴 수 없습니다.', { title: '대화 삭제' })) {
    state.conversations = state.conversations.filter(item => item.id !== conversation.id);
    state.activeId = state.conversations[0]?.id || '';
    if (!state.activeId) createConversation(); else { saveConversations(); renderAll(); }
  }
}

elements.newChat.addEventListener('click', async () => {
  if (state.creatorOpen) await closeCreatorHub();
  createConversation();
});
elements.creatorHubButton.addEventListener('click', async () => {
  if (state.creatorOpen) await closeCreatorHub();
  else await openCreatorHub();
});
elements.creatorRetryButton.addEventListener('click', async () => {
  await openCreatorHub();
});
$$('.creator-tabs [data-creator-tab]').forEach(button => button.addEventListener('click', () => setCreatorTab(button.dataset.creatorTab)));
elements.comicPageCanvas?.addEventListener('pointerdown', beginComicPointerEdit);
for (const input of [elements.comicSelectionName, elements.comicSelectionText, elements.comicPanelShot, elements.comicPanelCharacters, elements.comicPanelImagePrompt, elements.comicPanelNegativePrompt, elements.comicPanelMotionPrompt]) input?.addEventListener('input', event => { recordComicInputHistory(event.currentTarget); updateSelectedComicItem(); });
for (const input of [elements.comicGeometryX, elements.comicGeometryY, elements.comicGeometryW, elements.comicGeometryH, elements.comicBubbleStyle]) input?.addEventListener('change', () => { recordComicHistory(); updateSelectedComicItem(); });
$('#comicScenePrompt')?.addEventListener('input', scheduleComicEditorSave);
$('#comicPanelCount')?.addEventListener('change', scheduleComicEditorSave);
$('#comicArtStyle')?.addEventListener('change', scheduleComicEditorSave);
$('#comicAnimationColorMode')?.addEventListener('change', scheduleComicEditorSave);
$('#comicAnimationDuration')?.addEventListener('change', scheduleComicEditorSave);
$('#comicPromptToggleButton')?.addEventListener('click', () => { $('#comicPromptComposer').hidden = !$('#comicPromptComposer').hidden; });
elements.comicDirectorCancelButton?.addEventListener('click', async () => {
  elements.comicDirectorCancelButton.disabled = true;
  if (comicTaskKind === 'animation') {
    elements.comicDirectorStatus.textContent = comicAnimationComposing ? 'Living Page 합성을 중단하는 중' : '현재 모션 컷 생성을 중단하는 중';
    if (comicAnimationComposing) await window.gemma.cancelComicAnimation(); else await window.gemma.cancelCreator();
  } else if (comicTaskKind === 'images') {
    elements.comicDirectorStatus.textContent = '현재 컷 생성을 중단하는 중';
    await window.gemma.cancelCreator();
  } else {
    elements.comicDirectorStatus.textContent = '현재 응답을 중단하고 엔진을 복구하는 중';
    await window.gemma.cancelComicDirector();
  }
});
elements.comicExportButton?.addEventListener('click', () => exportComicPage('png'));
elements.comicExportWebpButton?.addEventListener('click', () => exportComicPage('webp'));
elements.comicUndoButton?.addEventListener('click', undoComicEdit);
elements.comicRedoButton?.addEventListener('click', redoComicEdit);
$$('[data-comic-layout]').forEach(button => button.addEventListener('click', () => applyComicLayout(button.dataset.comicLayout)));
$('#comicAddBubbleButton')?.addEventListener('click', () => {
  recordComicHistory();
  const id = `bubble-${Date.now()}`;
  comicEditor.items.push({ id, kind: 'bubble', name: '새 대사', x: 35, y: 45, w: 28, h: 10, text: '새 대사를 입력하세요.', style: 'speech' });
  selectComicItem(id);
});
$('#comicDuplicateButton')?.addEventListener('click', () => {
  const item = selectedComicItem(); if (!item) return;
  recordComicHistory();
  const copy = { ...item, id: `${item.kind}-${Date.now()}`, name: `${item.name} 복사`, x: clampComic(item.x + 3, 0, 100 - item.w), y: clampComic(item.y + 3, 0, 100 - item.h) };
  comicEditor.items.push(copy); selectComicItem(copy.id);
});
$('#comicDeleteButton')?.addEventListener('click', () => {
  const item = selectedComicItem(); if (!item || item.kind === 'panel' && comicEditor.items.filter(entry => entry.kind === 'panel').length <= 1) return;
  recordComicHistory();
  comicEditor.items = comicEditor.items.filter(entry => entry.id !== item.id);
  comicEditor.selectedId = comicEditor.items[0]?.id || ''; renderComicCanvas(); scheduleComicEditorSave();
});
function setComicWorkflowBusy(busy) {
  comicWorkflowBusy = busy;
  for (const id of ['comicArrangeButton', 'comicGenerateButton', 'comicAutoCreateButton', 'comicAnimateButton']) {
    const button = $(`#${id}`);
    if (button) button.disabled = busy;
  }
  updateComicHistoryButtons();
}

async function arrangeComicStoryboard() {
  const result = await window.gemma.arrangeComicScene({ prompt: $('#comicScenePrompt').value, panelCount: Number($('#comicPanelCount').value), artStyle: $('#comicArtStyle').value });
  applyComicArrangement(result, $('#comicScenePrompt').value.trim());
  showToast(`Qwen이 만든 ${result.panels.length}컷 콘티를 편집 캔버스에 반영했습니다.`);
  return result;
}

async function generateComicImages() {
  const panels = comicEditor.items.filter(item => item.kind === 'panel');
  if (!panels.length) throw new Error('먼저 1단계에서 콘티를 구성해 주세요.');
  const scene = $('#comicScenePrompt').value.trim();
  if (scene !== comicEditor.arrangedScene || panels.length !== Number($('#comicPanelCount').value) || comicEditor.artStyle !== $('#comicArtStyle').value) {
    throw new Error('제작 프롬프트가 콘티와 달라졌습니다. 먼저 1단계 ‘콘티 구성’을 다시 실행하거나 ‘전체 자동 제작’을 사용하세요.');
  }
  recordComicHistory();
  beginComicImageTask(panels.length);
  for (let index = 0; index < panels.length; index += 1) {
    comicImagePanelIndex = index;
    const panel = panels[index];
    elements.comicDirectorStatus.textContent = `컷 ${index + 1}/${panels.length} · Creator 엔진 준비 중`;
    const orientation = panel.w / panel.h;
    const size = orientation > 1.2 ? '1152x896' : orientation < .82 ? '832x1216' : '1024x1024';
    const stylePrompt = { manga: 'highly detailed black and white manga illustration, clean ink lineart, screentone shading', anime: 'highly detailed color anime illustration, clean lineart, cinematic color lighting', webtoon: 'highly detailed color webtoon illustration, polished digital painting, clean lineart' }[$('#comicArtStyle').value] || 'highly detailed manga illustration';
    const singleFramePrompt = [
      `masterpiece, best quality, ${stylePrompt}, ONE SINGLE CONTINUOUS SCENE, ONE CAMERA VIEW, full-bleed artwork, no page layout, no panel border`,
      panel.imagePrompt || panel.text,
      panel.shot ? `Camera and composition: ${panel.shot}` : '',
      panel.characters ? `Characters and continuity: ${panel.characters}` : '',
      `The image must depict only this exact shot: ${panel.text}. Match the requested number of characters, action, expression, camera distance, gaze direction, setting and lighting exactly.`
    ].join('. ');
    const result = await window.gemma.generateCreator({
      kind: 'anima', mode: 'text', size, steps: 40, cfg: 5.5, sampler: 'er_sde', randomSeed: true,
      prompt: singleFramePrompt,
      negativePrompt: `${panel.negativePrompt || ''}, comic page, manga page, page layout, multiple panels, multi-panel, split screen, collage, contact sheet, grid, frame border, gutters, storyboard, montage, multiple scenes, duplicated character, crowd unless explicitly requested, speech bubble, dialogue balloon, caption, text, letters, watermark, logo, worst quality, low quality, blurry, bad anatomy, extra limbs, extra fingers`,
      outputDir: ''
    });
    if (!result?.ok || !result.item?.url) throw new Error(`${index + 1}번 컷 결과를 받지 못했습니다.`);
    panel.imageUrl = result.item.url;
    panel.imagePath = result.item.path;
    comicTaskPercent = (index + 1) / panels.length * 100;
    elements.comicTaskProgress.value = comicTaskPercent;
    renderComicCanvas();
    scheduleComicEditorSave();
  }
  finishComicTask(`${panels.length}개 컷 이미지 생성을 완료했습니다.`);
  showToast(`${panels.length}개 컷 이미지 생성을 완료했습니다.`);
}

async function generateLivingComicPage() {
  const panels = comicEditor.items.filter(item => item.kind === 'panel');
  if (!panels.length || panels.some(panel => !panel.imagePath)) throw new Error('모든 컷 이미지를 먼저 생성해야 합니다. 2단계 ‘컷 이미지 생성’을 실행하세요.');
  const duration = Math.max(2, Math.min(5, Number($('#comicAnimationDuration').value) || 3));
  const colorMode = $('#comicAnimationColorMode').value;
  recordComicHistory();
  beginComicAnimationTask(panels.length);
  const outputDir = state.creator.root ? `${state.creator.root}\\ComfyUI\\output` : '';
  for (let index = 0; index < panels.length; index += 1) {
    comicAnimationPanelIndex = index;
    const panel = panels[index];
    const orientation = panel.w / panel.h;
    const size = orientation > 1.2 ? '608x352' : orientation < .82 ? '352x608' : '512x512';
    elements.comicDirectorStatus.textContent = `모션 컷 ${index + 1}/${panels.length} · MiniMax H3 준비 중`;
    const motionPrompt = [
      'Create a seamless short looping animation from this exact comic panel.',
      panel.motionPrompt || 'subtle natural character motion, gentle hair and clothing movement, ambient background motion, fixed camera',
      `Preserve the exact character identity, clothing, face, composition, number of people and setting. Keep the camera locked unless explicitly requested. No cuts, no scene change, no text, no speech bubbles.`
    ].join(' ');
    const result = await window.gemma.generateCreator({
      kind: 'video', mode: 'image', quality: 'turbo', size, duration, randomSeed: true,
      sourceImage: panel.imagePath, prompt: motionPrompt,
      enableAudio: false, includeReferenceAudio: false, audioPrompt: '', useSpeech: false, dialogue: '',
      saveAnimatedWebp: false, outputDir, keepVideoModelLoaded: index < panels.length - 1
    });
    if (result?.canceled) throw new Error('Living Page 생성을 취소했습니다.');
    if (!result?.ok || !result.item?.path) throw new Error(`${index + 1}번 컷의 모션 영상을 받지 못했습니다.`);
    panel.videoPath = result.item.path;
    comicTaskPercent = (index + 1) / panels.length * 94;
    elements.comicTaskProgress.value = comicTaskPercent;
    scheduleComicEditorSave();
  }
  comicAnimationComposing = true;
  comicTaskPercent = 96;
  elements.comicTaskProgress.value = 96;
  elements.comicDirectorStatus.textContent = '모든 컷을 한 페이지에서 동시에 재생되도록 합성하는 중';
  elements.comicDirectorCancelButton.disabled = false;
  const result = await window.gemma.exportComicAnimation({
    duration,
    colorMode,
    panels: panels.map(panel => ({ x: panel.x, y: panel.y, w: panel.w, h: panel.h, videoPath: panel.videoPath })),
    bubbles: comicEditor.items.filter(item => item.kind === 'bubble').map(bubble => ({ x: bubble.x, y: bubble.y, w: bubble.w, h: bubble.h, text: bubble.text, style: bubble.style }))
  });
  if (!result?.ok) {
    if (result?.canceled) throw new Error('Living Page 저장을 취소했습니다. 생성된 컷 영상은 보존됩니다.');
    throw new Error('Living Page 합성 결과를 받지 못했습니다.');
  }
  comicAnimationComposing = false;
  finishComicTask('Living Page 애니메이션 WebP와 MP4를 완성했습니다.');
  showToast(`Living Page 저장 완료: ${result.webpPath}`);
}

function handleComicWorkflowError(error, label) {
  comicAnimationComposing = false;
  const detail = comicDirectorErrorText(error);
  if (comicDirectorStartedAt) finishComicTask(detail, true);
  showToast(detail.includes('취소') ? detail : `${label}: ${detail}`);
}

$('#comicArrangeButton')?.addEventListener('click', async () => {
  setComicWorkflowBusy(true);
  try {
    await arrangeComicStoryboard();
  } catch (error) { handleComicWorkflowError(error, 'Comic Director 실패'); }
  finally { setComicWorkflowBusy(false); }
});
$('#comicGenerateButton')?.addEventListener('click', async () => {
  setComicWorkflowBusy(true);
  try {
    await generateComicImages();
  } catch (error) { handleComicWorkflowError(error, '컷 이미지 생성 실패'); }
  finally { setComicWorkflowBusy(false); }
});
$('#comicAutoCreateButton')?.addEventListener('click', async () => {
  setComicWorkflowBusy(true);
  try {
    await arrangeComicStoryboard();
    await generateComicImages();
  } catch (error) { handleComicWorkflowError(error, '전체 자동 제작 실패'); }
  finally { setComicWorkflowBusy(false); }
});
$('#comicAnimateButton')?.addEventListener('click', async () => {
  setComicWorkflowBusy(true);
  try { await generateLivingComicPage(); }
  catch (error) { handleComicWorkflowError(error, 'Living Page 생성 실패'); }
  finally { setComicWorkflowBusy(false); }
});
elements.creatorVideoMode.addEventListener('change', () => {
  if (elements.creatorVideoMode.value === 'controlnet') elements.creatorVideoQuality.value = 'turbo';
  syncVideoModeFields();
  renderCreatorTabLoras('video');
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncActiveConversionForKind('video');
  renderPromptInspector();
});
elements.creatorRealMode.addEventListener('change', () => {
  syncCreatorImageModeFields('real');
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncActiveConversionForKind('real');
  renderPromptInspector();
});
document.getElementById('fineEditTask').addEventListener('change', () => {
  const placement = document.getElementById('fineEditPlacement');
  placement.value = document.getElementById('fineEditTask').value === 'general' ? 'aligned (trained)' : 'beside (right of target)';
  syncCreatorImageModeFields('real');
});
document.getElementById('fineEditPlacement').addEventListener('change', () => syncCreatorImageModeFields('real'));
elements.creatorRealUseTextFusionLora.addEventListener('change', () => syncCreatorImageModeFields('real'));
elements.creatorRealTextFusionStrength.addEventListener('input', () => syncCreatorImageModeFields('real'));
elements.creatorAnimaMode.addEventListener('change', () => {
  syncCreatorImageModeFields('anima');
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncActiveConversionForKind('anima');
  renderPromptInspector();
});
document.getElementById('fineUseReference').addEventListener('change', event => {
  elements.creatorRealMode.value = event.target.checked ? 'reference' : 'text';
  syncCreatorImageModeFields('real'); saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
document.getElementById('fineClearReference').addEventListener('click', () => {
  state.creatorRealSourceImage = '';
  elements.creatorRealSourceName.textContent = '이미지를 선택하지 않았습니다.';
  syncCreatorImageModeFields('real'); saveCreatorForm();
});
document.getElementById('creatorVideoUseReference').addEventListener('change', () => { syncVideoModeFields(); renderCreatorTabLoras('video'); saveCreatorForm(); });
document.getElementById('creatorAnimaUseSnapRef').addEventListener('change', event => {
  if (event.target.checked) state.creatorAnimaSnapRefFolded = false;
  renderCreatorFeatureTests();
  syncCreatorSamplerRecommend();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
document.getElementById('creatorAnimaUseRsSampler').addEventListener('change', event => {
  if (event.target.checked && creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix') {
    event.target.checked = false;
    showToast('SnapRef Mix 모드에서는 다인 샘플러(RS)를 함께 사용할 수 없습니다.');
    return;
  }
  if (event.target.checked) state.creatorAnimaRsFolded = false;
  renderCreatorFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
document.getElementById('creatorAnimaUseCamera').addEventListener('change', event => {
  if (event.target.checked && creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix') {
    event.target.checked = false;
    showToast('SnapRef Mix 모드에서는 카메라 제어를 함께 사용할 수 없습니다.');
    return;
  }
  if (event.target.checked) state.creatorAnimaCameraFolded = false;
  renderCreatorFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorAnimaSnapRefFold').addEventListener('click', () => {
  state.creatorAnimaSnapRefFolded = !state.creatorAnimaSnapRefFolded;
  renderCreatorFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorAnimaSnapRefExtrasFold').addEventListener('click', () => {
  state.creatorAnimaSnapRefExtrasFolded = state.creatorAnimaSnapRefExtrasFolded === false;
  renderCreatorFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorAnimaRsFold').addEventListener('click', () => {
  state.creatorAnimaRsFolded = !state.creatorAnimaRsFolded;
  renderCreatorFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorAnimaRsInsert').addEventListener('click', () => insertCreatorRsSeparator('anima'));
document.getElementById('creatorAnimaRsFromLines').addEventListener('click', () => joinCreatorRsLines('anima'));
document.getElementById('creatorAnimaRsFromCharacter').addEventListener('click', () => appendCreatorRsCharacter('anima'));
document.getElementById('creatorMossRsInsert').addEventListener('click', () => insertCreatorRsSeparator('moss'));
document.getElementById('creatorMossRsFromLines').addEventListener('click', () => joinCreatorRsLines('moss'));
document.getElementById('creatorMossRsFromCharacter').addEventListener('click', () => appendCreatorRsCharacter('moss'));
['creatorAnimaPrompt', 'creatorMossPrompt', 'creatorAnimaRsCommon', 'creatorMossRsCommon'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', refreshCreatorRsSplit);
});
document.getElementById('creatorAnimaCameraFold').addEventListener('click', () => {
  state.creatorAnimaCameraFolded = !state.creatorAnimaCameraFolded;
  renderCreatorFeatureTests();
  saveCreatorForm();
});
function bindCreatorCameraOrbit(pad, prefix) {
  const isAnima = prefix === 'creatorAnimaCamera';
  const refresh = isAnima ? renderCreatorFeatureTests : renderCreatorMossFeatureTests;
  if (window.GemmaCameraStageUI?.createStageController) {
    creatorCameraControllers[prefix] = window.GemmaCameraStageUI.createStageController({
      prefix,
      orbitId: `${prefix}Orbit`,
      canvasId: `${prefix}Canvas`,
      presetsId: `${prefix}Presets`,
      chipsId: `${prefix}Chips`,
      resetBtnId: `${prefix}Reset`,
      onAutoEnable: () => {
        const chk = document.getElementById(isAnima ? 'creatorAnimaUseCamera' : 'creatorMossUseCamera');
        if (!chk || chk.checked) return;
        if (isAnima && creatorChecked('creatorAnimaUseSnapRef') && creatorInputValue('creatorAnimaSnapRefMode') === 'mix') return;
        chk.checked = true;
        if (isAnima) state.creatorAnimaCameraFolded = false;
        else state.creatorMossCameraFolded = false;
        refresh();
      },
      onChange: ({ commit } = {}) => {
        refresh();
        if (commit) saveCreatorForm();
        else scheduleCreatorFormSave();
      }
    });
    return;
  }
  let lastX = 0;
  let lastY = 0;
  pad.addEventListener('pointerdown', event => {
    pad.setPointerCapture(event.pointerId);
    lastX = event.clientX;
    lastY = event.clientY;
    pad.focus();
  });
  pad.addEventListener('pointermove', event => {
    if (!pad.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (dx === 0 && dy === 0) return;
    const rect = pad.getBoundingClientRect();
    const azimuth = creatorWrapDegrees(creatorCameraNumber(`${prefix}Azimuth`, -180, 180, 0) + dx * (rect.width > 0 ? 220 / rect.width : 0.6));
    const elevation = creatorCameraNumber(`${prefix}Elevation`, -90, 90, 0) - dy * (rect.height > 0 ? 140 / rect.height : 0.5);
    setCreatorCameraAngle(azimuth, elevation, prefix);
    syncCreatorCameraOrbit(prefix);
    scheduleCreatorFormSave();
  });
  pad.addEventListener('pointerup', () => {
    document.getElementById(`${prefix}Summary`).textContent = creatorCameraAngleLabel(prefix);
    saveCreatorForm();
  });
  pad.addEventListener('keydown', event => {
    const step = event.shiftKey ? 15 : 5;
    const azimuth = creatorCameraNumber(`${prefix}Azimuth`, -180, 180, 0);
    const elevation = creatorCameraNumber(`${prefix}Elevation`, -90, 90, 0);
    if (event.key === 'ArrowLeft') setCreatorCameraAngle(creatorWrapDegrees(azimuth - step), elevation, prefix);
    else if (event.key === 'ArrowRight') setCreatorCameraAngle(creatorWrapDegrees(azimuth + step), elevation, prefix);
    else if (event.key === 'ArrowUp') setCreatorCameraAngle(azimuth, Math.min(90, elevation + step), prefix);
    else if (event.key === 'ArrowDown') setCreatorCameraAngle(azimuth, Math.max(-90, elevation - step), prefix);
    else return;
    event.preventDefault();
    syncCreatorCameraOrbit(prefix);
    scheduleCreatorFormSave();
  });
}
bindCreatorCameraOrbit(document.getElementById('creatorAnimaCameraOrbit'), 'creatorAnimaCamera');
for (const cameraId of ['creatorAnimaCameraAzimuth', 'creatorAnimaCameraElevation', 'creatorAnimaCameraDistance', 'creatorAnimaCameraRoll', 'creatorAnimaCameraStrength', 'creatorAnimaCameraLora', 'creatorAnimaCameraExtra']) {
  document.getElementById(cameraId).addEventListener('input', () => {
    renderCreatorFeatureTests();
    scheduleCreatorFormSave();
  });
}
document.getElementById('creatorOpenCameraWeights').addEventListener('click', () => window.gemma.openExternal('https://huggingface.co/raspie/RS-CAMERA-CONTROL'));
document.getElementById('creatorMossUseSnapRef').addEventListener('change', event => {
  lastMossSnapRefRuntime = null;
  if (event.target.checked) {
    state.creatorMossSnapRefFolded = false;
    let turnedOffOther = false;
    if (document.getElementById('creatorMossUseRsSampler').checked) {
      document.getElementById('creatorMossUseRsSampler').checked = false;
      turnedOffOther = true;
    }
    if (document.getElementById('creatorMossUseCamera').checked) {
      document.getElementById('creatorMossUseCamera').checked = false;
      turnedOffOther = true;
    }
    if (turnedOffOther) showToast('MOSS SnapRef는 다인 샘플러·카메라 테스트와 함께 쓸 수 없어 해제했습니다.');
  }
  syncMossModeCheckpoint({ notify: true });
  syncCreatorSamplerRecommend();
  renderCreatorMossFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
document.getElementById('creatorMossSnapRefFold').addEventListener('click', () => {
  state.creatorMossSnapRefFolded = !state.creatorMossSnapRefFolded;
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorMossSnapRefExtrasFold').addEventListener('click', () => {
  state.creatorMossSnapRefExtrasFolded = state.creatorMossSnapRefExtrasFolded === false;
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
function bindCreatorMossSnapRefSlot(slot) {
  const suffix = slot === 1 ? '' : String(slot);
  document.getElementById(`creatorPickMossSnapRef${suffix}`).addEventListener('click', async () => {
    try {
      const selected = await window.gemma.pickCreatorImage();
      if (!selected) return;
      state[`creatorMossSnapRefImage${suffix}`] = selected;
      lastMossSnapRefRuntime = null;
      renderCreatorMossFeatureTests();
      saveCreatorForm();
    } catch (error) { showToast(error.message); }
  });
  document.getElementById(`creatorClearMossSnapRef${suffix}`).addEventListener('click', () => {
    state[`creatorMossSnapRefImage${suffix}`] = '';
    lastMossSnapRefRuntime = null;
    renderCreatorMossFeatureTests();
    saveCreatorForm();
  });
}
for (const slot of [1, 2, 3, 4]) bindCreatorMossSnapRefSlot(slot);
for (const id of ['creatorMossSnapRefStrength', 'creatorMossSnapRefFidelity', 'creatorMossSnapRefWeight1', 'creatorMossSnapRefWeight2', 'creatorMossSnapRefWeight3', 'creatorMossSnapRefWeight4']) {
  document.getElementById(id).addEventListener('input', () => {
    lastMossSnapRefRuntime = null;
    renderCreatorMossFeatureTests();
    scheduleCreatorFormSave();
  });
}
document.getElementById('creatorMossSnapRefBackground').addEventListener('change', () => {
  lastMossSnapRefRuntime = null;
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorMossSnapRefModelSelect')?.addEventListener('change', event => {
  creatorModelSelection.moss = event.target.value;
  creatorMossModeModels[isMossSnapRefActive() ? 'snapRef' : 'normal'] = event.target.value;
  creatorMossAutoSwitchNotice = '';
  lastMossSnapRefRuntime = null;
  const mainSelect = creatorModelSelect('moss');
  if (mainSelect) mainSelect.value = event.target.value;
  if (creatorUsesRecommendedSampler()) applyMossRecommendationToForm({ forceFull: false });
  syncCreatorModelNote('moss');
  renderCreatorTabLoras('moss');
  renderCreatorMossFeatureTests();
  syncCreatorSamplerRecommend();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
for (const id of ['creatorMossSteps', 'creatorMossCfg', 'creatorMossSampler', 'creatorMossScheduler', 'creatorMossSlg']) {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener(el.tagName === 'INPUT' && el.type === 'number' ? 'input' : 'change', () => {
      if (creatorChecked('creatorMossUseSnapRef')) renderCreatorMossFeatureTests();
    });
  }
}
document.getElementById('creatorMossSnapRefRecommended').addEventListener('click', () => {
  document.getElementById('creatorMossSampler').value = 'euler';
  document.getElementById('creatorMossScheduler').value = 'simple';
  document.getElementById('creatorMossSteps').value = '28';
  document.getElementById('creatorMossCfg').value = '4';
  document.getElementById('creatorMossSlg').checked = true;
  document.getElementById('creatorMossSnapRefStrength').value = '1';
  document.getElementById('creatorMossSnapRefFidelity').value = '1';
  document.getElementById('creatorMossSnapRefBackground').value = 'auto';
  for (const weightId of ['creatorMossSnapRefWeight1', 'creatorMossSnapRefWeight2', 'creatorMossSnapRefWeight3', 'creatorMossSnapRefWeight4']) {
    document.getElementById(weightId).value = '1';
  }
  syncCreatorSamplerRecommend();
  renderCreatorMossFeatureTests();
  saveCreatorForm();
  showToast('MOSS SnapRef 권장값 · 28스텝 · CFG 4 · Euler · Simple · SLG 켜짐');
});
document.getElementById('creatorMossUseRsSampler').addEventListener('change', event => {
  if (event.target.checked) {
    state.creatorMossRsFolded = false;
    if (document.getElementById('creatorMossUseSnapRef').checked) {
      document.getElementById('creatorMossUseSnapRef').checked = false;
      syncMossModeCheckpoint({ notify: true });
      syncCreatorSamplerRecommend();
      showToast('다인 샘플러는 MOSS SnapRef와 함께 쓸 수 없어 해제했습니다.');
    }
  }
  renderCreatorMossFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
document.getElementById('creatorMossUseCamera').addEventListener('change', event => {
  if (event.target.checked) {
    state.creatorMossCameraFolded = false;
    if (document.getElementById('creatorMossUseSnapRef').checked) {
      document.getElementById('creatorMossUseSnapRef').checked = false;
      syncMossModeCheckpoint({ notify: true });
      syncCreatorSamplerRecommend();
      showToast('카메라 테스트는 MOSS SnapRef와 함께 쓸 수 없어 해제했습니다.');
    }
  }
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorMossRsFold').addEventListener('click', () => {
  state.creatorMossRsFolded = !state.creatorMossRsFolded;
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
document.getElementById('creatorMossCameraFold').addEventListener('click', () => {
  state.creatorMossCameraFolded = !state.creatorMossCameraFolded;
  renderCreatorMossFeatureTests();
  saveCreatorForm();
});
bindCreatorCameraOrbit(document.getElementById('creatorMossCameraOrbit'), 'creatorMossCamera');
for (const cameraId of ['creatorMossCameraAzimuth', 'creatorMossCameraElevation', 'creatorMossCameraDistance', 'creatorMossCameraRoll', 'creatorMossCameraStrength', 'creatorMossCameraLora', 'creatorMossCameraExtra']) {
  document.getElementById(cameraId).addEventListener('input', () => {
    renderCreatorMossFeatureTests();
    scheduleCreatorFormSave();
  });
}
document.getElementById('creatorOpenMossCameraWeights').addEventListener('click', () => window.gemma.openExternal('https://huggingface.co/raspie/RS-CAMERA-CONTROL-MOSS'));
document.getElementById('creatorMossRsCommon').addEventListener('input', scheduleCreatorFormSave);
document.getElementById('creatorAnimaSnapRefMode').addEventListener('change', () => {
  const modeVal = creatorInputValue('creatorAnimaSnapRefMode');
  if ((modeVal === 'style' || modeVal === 'mix') && creatorLastFeatureStatus && !creatorLastFeatureStatus.snapRefV3Style) {
    showToast('Style/Mix 모드는 화풍 분기가 있는 SnapRef v3 가중치가 필요합니다.');
  }
  renderCreatorFeatureTests();
  syncCreatorSamplerRecommend();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
});
for (const id of ['creatorAnimaSnapRefLegacy', 'creatorAnimaSnapRefTwoCharacters', 'creatorAnimaSnapRefMixCharacterMode', 'creatorAnimaSnapRefMixCharacterStrength', 'creatorAnimaSnapRefMixStyleStrength']) {
  document.getElementById(id)?.addEventListener('change', () => {
    renderCreatorFeatureTests();
    syncCreatorSamplerRecommend();
    saveCreatorForm();
    creatorConversionEpoch += 1;
    syncPromptConversionStatus();
  });
}
for (const slot of [1, 2]) {
  const update = path => {
    state[`creatorAnimaSnapRefDuoImage${slot}`] = path;
    renderCreatorFeatureTests();
    saveCreatorForm();
    creatorConversionEpoch += 1;
    syncPromptConversionStatus();
  };
  document.getElementById(`creatorPickAnimaSnapRefDuo${slot}`)?.addEventListener('click', async () => {
    try {
      const selected = await window.gemma.pickCreatorImage();
      if (selected) update(selected);
    } catch (error) { showToast(error.message); }
  });
  document.getElementById(`creatorClearAnimaSnapRefDuo${slot}`)?.addEventListener('click', () => update(''));
}
function setCreatorAnimaSnapRefMixStyle(path) {
  state.creatorAnimaSnapRefMixStyleImage = path;
  renderCreatorFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  syncPromptConversionStatus();
}
document.getElementById('creatorPickAnimaSnapRefMixStyle')?.addEventListener('click', async () => {
  try {
    const selected = await window.gemma.pickCreatorImage();
    if (selected) setCreatorAnimaSnapRefMixStyle(selected);
  } catch (error) { showToast(error.message); }
});
document.getElementById('creatorClearAnimaSnapRefMixStyle')?.addEventListener('click', () => setCreatorAnimaSnapRefMixStyle(''));
document.getElementById('creatorAnimaSnapRefStrength').addEventListener('input', scheduleCreatorFormSave);
document.getElementById('creatorAnimaSnapRefFidelity').addEventListener('input', () => {
  const fidNum = document.getElementById('creatorAnimaSnapRefFidelity');
  const fidRange = document.getElementById('creatorAnimaSnapRefFidelityRange');
  if (fidRange && fidNum && fidNum.value !== '') fidRange.value = fidNum.value;
  renderCreatorFeatureTests();
  scheduleCreatorFormSave();
});
document.getElementById('creatorAnimaSnapRefFidelityRange')?.addEventListener('input', event => {
  const fidNum = document.getElementById('creatorAnimaSnapRefFidelity');
  if (fidNum) fidNum.value = event.target.value;
  renderCreatorFeatureTests();
  scheduleCreatorFormSave();
});
async function handleAnimaSnapRefPaste() {
  if (!window.gemma?.pasteCreatorImage) return false;
  try {
    const pastedPath = await window.gemma.pasteCreatorImage();
    if (!pastedPath) {
      showToast('클립보드에 붙여넣을 이미지가 없습니다.');
      return false;
    }
    addAnimaSnapRefMixImages([pastedPath]);
    return true;
  } catch (error) {
    showToast(`이미지 붙여넣기 실패: ${error.message}`);
    return false;
  }
}
document.getElementById('creatorAnimaSnapRefMixPaste')?.addEventListener('click', handleAnimaSnapRefPaste);
document.getElementById('creatorAnimaSnapRefMixPanel')?.addEventListener('paste', async event => {
  const hasImage = Array.from(event.clipboardData?.items || []).some(item => item.type.startsWith('image/'));
  if (!hasImage && !window.gemma?.pasteCreatorImage) return;
  if (hasImage) {
    event.preventDefault();
    event.stopPropagation();
    await handleAnimaSnapRefPaste();
  }
});
document.addEventListener('paste', async event => {
  if (state.creatorTab !== 'anima' || !creatorChecked('creatorAnimaUseSnapRef')) return;
  if (creatorChecked('creatorAnimaSnapRefLegacy')) return;
  const activeTag = document.activeElement?.tagName?.toLowerCase();
  if (activeTag === 'textarea' || (activeTag === 'input' && document.activeElement?.type !== 'range' && document.activeElement?.type !== 'checkbox')) return;
  const hasImage = Array.from(event.clipboardData?.items || []).some(item => item.type.startsWith('image/'));
  if (!hasImage) return;
  event.preventDefault();
  await handleAnimaSnapRefPaste();
});
document.getElementById('creatorAnimaSnapRefBlendRatio')?.addEventListener('input', event => {
  if (applySnapRefBlendWeights(event.target.value)) {
    renderCreatorFeatureTests();
    scheduleCreatorFormSave();
  }
});
document.getElementById('creatorAnimaSnapRefBlendBar')?.addEventListener('click', event => {
  const btn = event.target.closest('[data-snapref-blend]');
  if (!btn) return;
  const parts = String(btn.dataset.snaprefBlend || '').split(',').map(Number);
  if (parts.length === 2 && applySnapRefBlendWeights(parts)) {
    renderCreatorFeatureTests();
    saveCreatorForm();
  }
});
function readAnimaSnapRefSets() {
  if (!window.SnapRefSets) return [];
  const raw = localStorage.getItem(window.SnapRefSets.STORAGE_KEY);
  const parsed = window.SnapRefSets.parseSets(raw || '[]');
  return parsed.sets || [];
}
function writeAnimaSnapRefSets(sets) {
  if (!window.SnapRefSets) return;
  localStorage.setItem(window.SnapRefSets.STORAGE_KEY, JSON.stringify(sets));
}
function renderAnimaSnapRefSets() {
  const sel = document.getElementById('creatorAnimaSnapRefSetSelect');
  if (!sel) return;
  const currentVal = sel.value;
  const sets = readAnimaSnapRefSets();
  sel.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = sets.length ? `저장된 참조 세트 (${sets.length}개)…` : '저장된 참조 세트…';
  sel.appendChild(placeholder);
  for (const s of sets) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.name} (${s.references.length}장 · ${s.mode})`;
    if (s.id === currentVal) opt.selected = true;
    sel.appendChild(opt);
  }
}
renderAnimaSnapRefSets();
document.getElementById('creatorAnimaSnapRefSetSave')?.addEventListener('click', async () => {
  if (!window.SnapRefSets) return;
  try {
    const nameInput = document.getElementById('creatorAnimaSnapRefSetName');
    const paths = (state.creatorAnimaSnapRefReferences || []).map(s => s.path).filter(Boolean);
    if (paths.length) await refreshAnimaSnapRefMixMeta(paths);
    const refsWithHash = (state.creatorAnimaSnapRefReferences || []).map(slot => ({
      ...slot,
      sha256: slot.sha256 || state.creatorAnimaSnapRefMixMeta?.[slot.path]?.sha256 || ''
    }));
    const setObj = window.SnapRefSets.serializeSet(nameInput?.value, {
      mode: creatorInputValue('creatorAnimaSnapRefMode') || 'cs',
      twoCharacters: creatorChecked('creatorAnimaSnapRefTwoCharacters'),
      fidelity: Number(creatorInputValue('creatorAnimaSnapRefFidelity') || '1'),
      countTag: creatorInputValue('creatorAnimaSnapRefCount'),
      references: refsWithHash
    });
    const sets = readAnimaSnapRefSets().filter(item => item.name !== setObj.name);
    sets.unshift(setObj);
    writeAnimaSnapRefSets(sets);
    renderAnimaSnapRefSets();
    const sel = document.getElementById('creatorAnimaSnapRefSetSelect');
    if (sel) sel.value = setObj.id;
    if (nameInput) nameInput.value = '';
    showToast(`참조 세트 "${setObj.name}"을(를) 저장했습니다.`);
  } catch (error) {
    showToast(error.message);
  }
});
document.getElementById('creatorAnimaSnapRefSetLoad')?.addEventListener('click', async () => {
  if (!window.SnapRefSets) return;
  const sel = document.getElementById('creatorAnimaSnapRefSetSelect');
  const chosen = readAnimaSnapRefSets().find(s => s.id === sel?.value);
  if (!chosen) return showToast('불러올 참조 세트를 선택해 주세요.');
  try {
    const inspectMap = {};
    for (const ref of chosen.references) {
      try {
        const meta = window.gemma?.inspectCreatorImage ? await window.gemma.inspectCreatorImage(ref.path) : null;
        inspectMap[ref.path] = meta ? { exists: true, sha256: meta.sha256 || '' } : { exists: false };
      } catch {
        inspectMap[ref.path] = { exists: false };
      }
    }
    const check = window.SnapRefSets.validateRestoredSet(chosen, inspectMap);
    state.creatorAnimaSnapRefReferences = check.validReferences;
    const modeEl = document.getElementById('creatorAnimaSnapRefMode');
    if (modeEl) modeEl.value = chosen.mode;
    const duoEl = document.getElementById('creatorAnimaSnapRefTwoCharacters');
    if (duoEl) duoEl.checked = chosen.twoCharacters;
    const fidEl = document.getElementById('creatorAnimaSnapRefFidelity');
    if (fidEl) fidEl.value = String(chosen.fidelity);
    const countEl = document.getElementById('creatorAnimaSnapRefCount');
    if (countEl) countEl.value = chosen.countTag || '';
    const legacyEl = document.getElementById('creatorAnimaSnapRefLegacy');
    if (legacyEl) legacyEl.checked = false;
    creatorConversionEpoch += 1;
    renderCreatorFeatureTests();
    saveCreatorForm();
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    if (check.warnings.length) showToast(check.warnings.join(' '));
    else showToast(`참조 세트 "${chosen.name}"을(를) 불러왔습니다.`);
  } catch (error) {
    showToast(error.message);
  }
});
document.getElementById('creatorAnimaSnapRefSetDelete')?.addEventListener('click', () => {
  const sel = document.getElementById('creatorAnimaSnapRefSetSelect');
  const id = sel?.value;
  if (!id) return;
  const next = readAnimaSnapRefSets().filter(s => s.id !== id);
  writeAnimaSnapRefSets(next);
  renderAnimaSnapRefSets();
  showToast('선택한 참조 세트를 삭제했습니다.');
});
function getAnimaCompareVariants() {
  if (!Array.isArray(state.creatorAnimaSnapRefCompareVariants) || state.creatorAnimaSnapRefCompareVariants.length < 2) {
    const mode = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
    const fidelity = Number(creatorInputValue('creatorAnimaSnapRefFidelity') || '1');
    const twoChars = creatorChecked('creatorAnimaSnapRefTwoCharacters');
    const strengths = (state.creatorAnimaSnapRefReferences || []).map(s => Number(s.strength ?? 1));
    const altStrengths = strengths.map((s, idx) => (idx === 1 ? 0.4 : s));
    state.creatorAnimaSnapRefCompareVariants = [
      { label: '비교 A (기준)', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: fidelity, strengths },
      { label: '비교 B (변형)', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: fidelity, strengths: altStrengths }
    ];
  }
  return state.creatorAnimaSnapRefCompareVariants;
}
function renderAnimaSnapRefCompare() {
  const listEl = document.getElementById('creatorAnimaSnapRefCompareList');
  const sumEl = document.getElementById('creatorAnimaSnapRefCompareSummary');
  const addBtn = document.getElementById('creatorAnimaSnapRefCompareAdd');
  if (!listEl) return;
  const variants = getAnimaCompareVariants();
  if (addBtn) addBtn.disabled = variants.length >= 4;
  listEl.replaceChildren();
  variants.forEach((v, idx) => {
    const row = document.createElement('div');
    row.className = 'creator-snapref-compare-row';
    const labelIn = document.createElement('input');
    labelIn.type = 'text';
    labelIn.value = v.label || `비교 ${idx + 1}`;
    labelIn.setAttribute('aria-label', `${idx + 1}번 비교 이름`);
    labelIn.addEventListener('input', () => { v.label = labelIn.value; updateAnimaCompareSummary(); });
    const fidIn = document.createElement('input');
    fidIn.type = 'number';
    fidIn.min = '0';
    fidIn.max = '1';
    fidIn.step = '0.05';
    fidIn.value = String(v.snapRefFidelity ?? 1);
    fidIn.title = '원본 유지도 (0~1)';
    fidIn.setAttribute('aria-label', `${idx + 1}번 원본 유지도`);
    fidIn.addEventListener('input', () => {
      const n = Number(fidIn.value);
      if (Number.isFinite(n)) { v.snapRefFidelity = Math.max(0, Math.min(1, n)); updateAnimaCompareSummary(); }
    });
    const strIn = document.createElement('input');
    strIn.type = 'text';
    strIn.value = Array.isArray(v.strengths) ? v.strengths.join(', ') : '';
    strIn.placeholder = '예: 1, 0.4';
    strIn.title = '사진별 강도 (쉼표로 구분)';
    strIn.setAttribute('aria-label', `${idx + 1}번 사진별 강도`);
    strIn.addEventListener('input', () => {
      v.strengths = strIn.value.split(',').map(x => Number(x.trim())).filter(n => Number.isFinite(n) && n >= 0 && n <= 2);
      updateAnimaCompareSummary();
    });
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.textContent = '×';
    rmBtn.setAttribute('aria-label', `${idx + 1}번 비교 삭제`);
    rmBtn.disabled = variants.length <= 2;
    rmBtn.addEventListener('click', () => {
      if (variants.length <= 2) return;
      variants.splice(idx, 1);
      renderAnimaSnapRefCompare();
    });
    row.append(labelIn, fidIn, strIn, rmBtn);
    listEl.appendChild(row);
  });
  updateAnimaCompareSummary();
}
function updateAnimaCompareSummary() {
  const sumEl = document.getElementById('creatorAnimaSnapRefCompareSummary');
  if (!sumEl || !window.SnapRefCompare) return;
  try {
    const base = {
      ...creatorGenerationOptions(),
      promptSource: String(state.promptConversions?.anima?.source || '')
    };
    const compareMode = creatorInputValue('creatorAnimaSnapRefCompareMode') || 'settings-only';
    const plan = window.SnapRefCompare.buildComparePlan(base, getAnimaCompareVariants(), { compareMode });
    sumEl.textContent = plan.summaryText.replace(/\n/g, ' | ');
  } catch (error) {
    sumEl.textContent = error.message;
  }
}
document.getElementById('creatorAnimaSnapRefCompareMode')?.addEventListener('change', updateAnimaCompareSummary);
document.getElementById('creatorAnimaSnapRefComparePresetHf08')?.addEventListener('click', () => {
  const mode = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
  const twoChars = mode !== 'style' && creatorChecked('creatorAnimaSnapRefTwoCharacters');
  const slots = state.creatorAnimaSnapRefReferences || [];
  const baseStrengths = slots.length ? slots.map(s => Number(s.strength ?? 1)) : [1.0, 1.0];
  const altStrengths = baseStrengths.map((s, idx) => (idx === 1 ? 0.4 : (idx === 0 ? 1.0 : s)));
  if (altStrengths.length === 1) altStrengths[0] = 0.5;
  state.creatorAnimaSnapRefCompareVariants = [
    { label: '기본 강도 (1.0 / 1.0)', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: 1.0, strengths: baseStrengths.map((s, idx) => (idx < 2 ? 1.0 : s)) },
    { label: altStrengths.length > 1 ? '약한 2번 (1.0 / 0.4)' : '절반 강도 (0.5)', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: 1.0, strengths: altStrengths }
  ];
  renderAnimaSnapRefCompare();
});
document.getElementById('creatorAnimaSnapRefComparePresetFidelity')?.addEventListener('click', () => {
  const mode = creatorInputValue('creatorAnimaSnapRefMode') || 'cs';
  const twoChars = mode !== 'style' && creatorChecked('creatorAnimaSnapRefTwoCharacters');
  const strengths = (state.creatorAnimaSnapRefReferences || []).map(s => Number(s.strength ?? 1));
  state.creatorAnimaSnapRefCompareVariants = [
    { label: '원본 유지도 1.0', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: 1.0, strengths },
    { label: '원본 유지도 0.5', snapRefMode: mode, snapRefTwoCharacters: twoChars, snapRefFidelity: 0.5, strengths }
  ];
  renderAnimaSnapRefCompare();
});
document.getElementById('creatorAnimaSnapRefCompareAdd')?.addEventListener('click', () => {
  const variants = getAnimaCompareVariants();
  if (variants.length >= 4) return;
  const last = variants[variants.length - 1];
  variants.push({ ...last, label: `비교 ${variants.length + 1}`, strengths: [...(last.strengths || [])] });
  renderAnimaSnapRefCompare();
});
document.getElementById('creatorAnimaSnapRefCompareRun')?.addEventListener('click', async () => {
  if (!window.SnapRefCompare) return;
  if (state.creatorGenerating) return showToast('이미 생성 작업이 진행 중입니다.');
  const refs = state.creatorAnimaSnapRefReferences || [];
  if (!refs.some(s => s.path && s.strength > 0)) return showToast('강도가 0보다 큰 SnapRef 참조 이미지를 최소 1장 추가해 주세요.');
  const base = {
    ...creatorGenerationOptions(),
    promptSource: String(state.promptConversions?.anima?.source || '')
  };
  const compareMode = creatorInputValue('creatorAnimaSnapRefCompareMode') || 'settings-only';
  let plan;
  try {
    plan = window.SnapRefCompare.buildComparePlan(base, getAnimaCompareVariants(), { compareMode });
  } catch (error) {
    return showToast(error.message);
  }
  if (typeof window.confirm === 'function' && !window.confirm(plan.summaryText)) return;
  const paths = [...new Set(plan.jobs.flatMap(j => (j.options.snapRefReferences || []).filter(s => s.strength > 0).map(s => s.path)))];
  if (paths.length && typeof refreshAnimaSnapRefMixMeta === 'function') await refreshAnimaSnapRefMixMeta(paths);
  let completed = 0;
  try {
    for (const job of plan.jobs) {
      applyCreatorGeneration({ state: 'preparing', message: `SnapRef Compare ${job.index + 1}/${plan.count} (${job.label})`, percent: 2 });
      job.options.snapRefReferences = (job.options.snapRefReferences || []).map(slot => {
        const sha256 = state.creatorAnimaSnapRefMixMeta?.[slot.path]?.sha256;
        return sha256 && slot.strength > 0 ? { ...slot, sha256 } : slot;
      });
      if (!job.skipPromptConversion && state.settings?.creatorPromptTranslate !== false && String(job.options.prompt || '').trim()) {
        const snapMeta = creatorActiveSnapInfo('anima', job.options);
        const expanded = await window.gemma.expandCreatorPrompt({
          kind: 'anima',
          mode: 'text',
          request: job.options.prompt,
          fallback: job.options.prompt,
          safety: state.settings.creatorSafetyLevel,
          fidelity: state.settings.creatorFidelityLevel,
          appearance: (!snapMeta.activeSnapMode || snapMeta.activeSnapMode === 'style' || (snapMeta.activeSnapMode === 'mix' && !snapMeta.snapRefHasChar) || snapMeta.snapRefTextCompanion) ? creatorAppearanceOption('anima') : false,
          animaProfile: creatorAnimaProfileId(),
          modelName: job.options.modelName || undefined,
          useSnapRef: true,
          snapRefMode: snapMeta.activeSnapMode,
          snapRefAdapter: snapMeta.activeSnapAdapter,
          snapRefRoles: snapMeta.snapRefRoles,
          snapRefHasChar: snapMeta.snapRefHasChar,
          snapRefHasStyle: snapMeta.snapRefHasStyle,
          snapRefImageDigest: snapMeta.snapRefImageDigest,
          snapRefNodeRevision: snapMeta.snapRefNodeRevision,
          snapRefRolePolicy: snapMeta.snapRefRolePolicy,
          snapRefTwoCharacters: snapMeta.snapRefTwoCharacters,
          snapRefTextCompanion: snapMeta.snapRefTextCompanion,
          snapRefCount: snapMeta.snapRefCount
        });
        if (expanded?.prompt) job.options.prompt = expanded.prompt;
        if (expanded?.negativePrompt && creatorUsesConvertedNegative()) {
          job.options.negativePrompt = typeof mergeCreatorNegatives === 'function'
            ? mergeCreatorNegatives(job.options.negativePrompt != null ? job.options.negativePrompt : job.options.negative, expanded.negativePrompt).text
            : expanded.negativePrompt;
        }
      }
      if (typeof applyCreatorGenerationStamps === 'function') applyCreatorGenerationStamps(job.options);
      job.options.trace = {
        requestId: `cmp-${Date.now().toString(36)}-${job.index}`,
        formRevision: creatorFormRevision,
        currentFormRevision: creatorFormRevision,
        canceled: false,
        path: 'anima',
        seedMode: 'fixed',
        compareMode: job.compareMode,
        compareLabel: job.label
      };
      const res = await window.gemma.generateCreator(job.options);
      if (res?.ok !== false) completed += 1;
    }
    showToast(`SnapRef 비교 생성 ${completed}/${plan.count}건 완료 (고정 시드 ${plan.seed})`);
    if (typeof loadCreatorGallery === 'function') loadCreatorGallery({ previewLatest: true, previewKind: 'anima' });
  } catch (error) {
    showToast(`SnapRef 비교 생성 중단: ${error.message}`);
  } finally {
    applyCreatorGeneration({ state: 'idle', message: '', percent: 0 });
  }
});
document.getElementById('creatorAnimaSnapRefMixAdd')?.addEventListener('click', async () => {
  try {
    const selected = await window.gemma.pickCreatorImages({ maxCount: 8, title: 'SnapRef 참조 이미지 선택 (최대 8장)' });
    if (Array.isArray(selected) && selected.length) addAnimaSnapRefMixImages(selected);
  } catch (error) { showToast(error.message); }
});
document.getElementById('creatorAnimaSnapRefMixClear')?.addEventListener('click', () => {
  const v3 = typeof creatorAnimaSnapRefV3Form === 'function' ? creatorAnimaSnapRefV3Form() : null;
  if (v3 && !v3.legacy) {
    if (!state.creatorAnimaSnapRefReferences?.length) return;
    state.creatorAnimaSnapRefReferences = [];
  } else {
    if (!state.creatorAnimaSnapRefMixSlots?.length) return;
    state.creatorAnimaSnapRefMixSlots = [];
  }
  creatorConversionEpoch += 1;
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
{
  const mixPanelEl = document.getElementById('creatorAnimaSnapRefMixPanel');
  if (mixPanelEl) {
    mixPanelEl.addEventListener('dragover', event => {
      if (Array.from(event.dataTransfer?.types || []).includes('Files')) {
        event.preventDefault();
        event.stopPropagation();
        mixPanelEl.classList.add('creator-drop-active');
      }
    });
    mixPanelEl.addEventListener('dragleave', event => {
      if (!mixPanelEl.contains(event.relatedTarget)) mixPanelEl.classList.remove('creator-drop-active');
    });
    mixPanelEl.addEventListener('drop', event => {
      event.preventDefault();
      event.stopPropagation();
      mixPanelEl.classList.remove('creator-drop-active');
      if (typeof fileDragDepth !== 'undefined') fileDragDepth = 0;
      const files = Array.from(event.dataTransfer?.files || []);
      const imgs = files
        .map(f => { try { return window.gemma?.getDroppedFilePath ? window.gemma.getDroppedFilePath(f) : ''; } catch { return ''; } })
        .filter(p => /\.(png|jpe?g|webp|bmp)$/i.test(p));
      if (!imgs.length) {
        if (files.length && typeof showToast === 'function') showToast('SnapRef 참조에는 지원하는 이미지 파일(PNG/JPG/WEBP/BMP)을 넣어 주세요.');
        return;
      }
      addAnimaSnapRefMixImages(imgs);
    });
  }
}
document.getElementById('creatorAnimaSnapRefRecommended').addEventListener('click', () => {
  const profile = creatorAnimaProfile();
  const snapModeNow = creatorInputValue('creatorAnimaSnapRefMode');
  const snapTarget = window.ModelPresets?.resolveTarget?.({ kind: 'anima', modelName: creatorModelSelection.anima, mode: 'text', useSnapRef: true, snapRefMode: snapModeNow });
  document.getElementById('creatorAnimaSampler').value = snapTarget?.defaults?.sampler || 'euler';
  document.getElementById('creatorAnimaScheduler').value = snapTarget?.defaults?.scheduler || 'simple';
  document.getElementById('creatorAnimaSteps').value = String(snapTarget?.defaults?.steps ?? profile.steps);
  document.getElementById('creatorAnimaCfg').value = String(snapTarget?.defaults?.cfg ?? profile.cfg);
  document.getElementById('creatorAnimaSnapRefFidelity').value = '1';
  const v3 = typeof creatorAnimaSnapRefV3Form === 'function' ? creatorAnimaSnapRefV3Form() : null;
  if (v3 && !v3.legacy) {
    let reactivated = false;
    state.creatorAnimaSnapRefReferences = (state.creatorAnimaSnapRefReferences || []).map(slot => {
      if (Number(slot.strength) <= 0) reactivated = true;
      return { ...slot, strength: 1 };
    });
    if (reactivated) creatorConversionEpoch += 1;
  } else if (snapModeNow === 'mix') {
    document.getElementById('creatorAnimaSnapRefMixCharacterStrength').value = '1';
    document.getElementById('creatorAnimaSnapRefMixStyleStrength').value = '1';
    creatorConversionEpoch += 1;
  } else {
    document.getElementById('creatorAnimaSnapRefStrength').value = '0';
    for (const weightId of ['creatorAnimaSnapRefWeight1', 'creatorAnimaSnapRefWeight2', 'creatorAnimaSnapRefWeight3']) document.getElementById(weightId).value = '1';
  }
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
for (const weightId of ['creatorAnimaSnapRefWeight1', 'creatorAnimaSnapRefWeight2', 'creatorAnimaSnapRefWeight3']) {
  document.getElementById(weightId).addEventListener('input', scheduleCreatorFormSave);
}
function bindCreatorSnapRefSlot(slot) {
  const suffix = slot === 1 ? '' : String(slot);
  document.getElementById(`creatorPickAnimaSnapRef${suffix}`).addEventListener('click', async () => {
    try {
      const selected = await window.gemma.pickCreatorImage();
      if (!selected) return;
      state[`creatorAnimaSnapRefImage${suffix}`] = selected;
      renderCreatorFeatureTests();
      saveCreatorForm();
    } catch (error) { showToast(error.message); }
  });
  document.getElementById(`creatorClearAnimaSnapRef${suffix}`).addEventListener('click', () => {
    state[`creatorAnimaSnapRefImage${suffix}`] = '';
    renderCreatorFeatureTests();
    saveCreatorForm();
  });
}
bindCreatorSnapRefSlot(2);
bindCreatorSnapRefSlot(3);
document.getElementById('creatorAnimaSnapRefCount').addEventListener('change', () => {
  renderCreatorFeatureTests();
  saveCreatorForm();
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
document.getElementById('creatorAnimaRsCommon').addEventListener('input', scheduleCreatorFormSave);
document.getElementById('creatorOpenSnapRefWeights').addEventListener('click', () => window.gemma.openExternal('https://huggingface.co/0ppxnhximxr/snapref-v3'));
document.getElementById('creatorPickAnimaSnapRef').addEventListener('click', async () => {
  try {
    const selected = await window.gemma.pickCreatorImage();
    if (!selected) return;
    state.creatorAnimaSnapRefImage = selected;
    renderCreatorFeatureTests();
    saveCreatorForm();
  } catch (error) { showToast(error.message); }
});
document.getElementById('creatorClearAnimaSnapRef').addEventListener('click', () => {
  state.creatorAnimaSnapRefImage = '';
  renderCreatorFeatureTests();
  saveCreatorForm();
});
elements.creatorAnimaUseLoras.addEventListener('change', () => {
  if (elements.creatorAnimaUseLoras.checked && !creatorAnimaLoraSlots.length && creatorAnimaLoraCatalog.length) {
    creatorAnimaLoraSlots.push({ id: uid(), name: creatorAnimaLoraCatalog[0], strength: 1, enabled: true });
  }
  renderCreatorAnimaLoras();
  syncCreatorAnimaQuality();
  saveCreatorForm();
});
elements.creatorRefreshAnimaLoras.addEventListener('click', loadCreatorAnimaLoras);
elements.creatorAddAnimaLora.addEventListener('click', () => {
  if (creatorAnimaLoraSlots.length >= 4 || !creatorAnimaLoraCatalog.length) return;
  const unused = creatorAnimaLoraCatalog.find(name => !creatorAnimaLoraSlots.some(slot => slot.name === name)) || creatorAnimaLoraCatalog[0];
  creatorAnimaLoraSlots.push({ id: uid(), name: unused, strength: 1, enabled: true });
  renderCreatorAnimaLoras();
  syncCreatorAnimaQuality();
  saveCreatorForm();
});
elements.creatorAnimaLoraList.addEventListener('click', event => {
  const remove = event.target.closest('.creator-lora-remove');
  const row = event.target.closest('.creator-lora-slot');
  if (!remove || !row) return;
  removeLoraRowAnimated(row, () => {
    creatorAnimaLoraSlots = creatorAnimaLoraSlots.filter(slot => slot.id !== row.dataset.loraId);
    renderCreatorAnimaLoras();
    saveCreatorForm();
  });
});
elements.creatorAnimaLoraList.addEventListener('change', event => {
  const row = event.target.closest('.creator-lora-slot');
  const slot = row && creatorAnimaLoraSlots.find(item => item.id === row.dataset.loraId);
  if (!slot) return;
  if (event.target.classList.contains('creator-lora-enabled')) slot.enabled = event.target.checked;
  if (event.target.classList.contains('creator-lora-select')) slot.name = event.target.value;
  renderCreatorAnimaLoras();
  syncCreatorAnimaQuality();
  saveCreatorForm();
});
elements.creatorAnimaLoraList.addEventListener('input', event => {
  if (!event.target.matches('.creator-lora-strength-range, .creator-lora-strength-number')) return;
  const row = event.target.closest('.creator-lora-slot');
  const slot = row && creatorAnimaLoraSlots.find(item => item.id === row.dataset.loraId);
  if (!slot) return;
  const strength = Math.max(-2, Math.min(2, Number(event.target.value) || 0));
  slot.strength = strength;
  const counterpart = row.querySelector(event.target.classList.contains('creator-lora-strength-range') ? '.creator-lora-strength-number' : '.creator-lora-strength-range');
  if (counterpart) counterpart.value = String(strength);
  scheduleCreatorFormSave();
});
document.getElementById('creatorVideoModel').addEventListener('change', () => {
  syncVideoModeFields();
  renderCreatorTabLoras('video');
  saveCreatorForm();
  renderCreatorEstimates();
});
elements.creatorVideoQuality.addEventListener('change', syncVideoQualityNote);
document.getElementById('creatorVideoUseMotionBooster').addEventListener('change', syncVideoQualityNote);
document.getElementById('creatorVideoMotionBoosterSteps').addEventListener('input', syncVideoQualityNote);
for (const id of ['creatorVideoBeta5Steps', 'creatorVideoTriPrismSteps', 'creatorVideoStandardSteps', 'creatorVideoTurboSteps', 'creatorVideoReferenceSteps', 'creatorVideoControlStandardSteps', 'creatorVideoControlTurboSteps']) {
  document.getElementById(id).addEventListener('input', syncVideoQualityNote);
  document.getElementById(id).addEventListener('change', event => {
    event.target.value = String(CreatorEstimates.videoSteps({ mode: id === 'creatorVideoControlTurboSteps' ? 'controlnet' : id === 'creatorVideoReferenceSteps' ? 'v2v' : 'text', quality: ['creatorVideoStandardSteps', 'creatorVideoControlStandardSteps'].includes(id) ? 'quality' : 'turbo', steps: event.target.value }));
    syncVideoQualityNote();
    saveCreatorForm();
    renderCreatorEstimates();
  });
}
elements.creatorVideoAspect.addEventListener('change', calculatedVideoSize);
elements.creatorVideoMegapixels.addEventListener('input', calculatedVideoSize);
for (const id of ['creatorVideoDuration', 'creatorVideoMegapixels']) {
  document.getElementById(id).addEventListener('input', syncVideoQualityNote);
}
elements.creatorUseSpeech.addEventListener('change', () => {
  elements.creatorDialogue.disabled = !elements.creatorUseSpeech.checked;
  saveCreatorForm();
});
elements.creatorEnableVideoAudio.addEventListener('change', () => {
  syncVideoModeFields();
  saveCreatorForm();
});
elements.creatorV2VIncludeAudio.addEventListener('change', saveCreatorForm);
elements.creatorPickImageButton.addEventListener('click', async () => {
  const selected = await window.gemma.pickCreatorImage();
  if (!selected) return;
  state.creatorSourceImage = selected;
  syncCreatorSourcePreviews();
  elements.creatorVideoSourceName.textContent = selected.split(/[\\/]/).pop();
  saveCreatorForm();
});
elements.creatorPickVideoButton.addEventListener('click', async () => {
  const selected = await window.gemma.pickCreatorVideo();
  if (!selected) return;
  state.creatorSourceVideo = selected;
  syncCreatorSourcePreviews();
  elements.creatorReferenceVideoName.textContent = selected.split(/[\\/]/).pop();
  saveCreatorForm();
});
elements.creatorPickRealImageButton.addEventListener('click', async () => {
  const selected = await window.gemma.pickCreatorImage();
  if (!selected) return;
  state.creatorRealSourceImage = selected;
  syncCreatorImageModeFields('real');
  elements.creatorRealSourceName.textContent = selected.split(/[\\/]/).pop();
  saveCreatorForm();
});
elements.creatorPickAnimaImageButton.addEventListener('click', async () => {
  const selected = await window.gemma.pickCreatorImage();
  if (!selected) return;
  setAnimaSourceImage(selected);
});
document.getElementById('creatorClearAnimaImageButton')?.addEventListener('click', () => {
  setAnimaSourceImage('');
});
document.getElementById('creatorAnimaDenoise')?.addEventListener('input', () => {
  syncAnimaDenoiseUi();
  scheduleCreatorFormSave();
});
document.getElementById('creatorAnimaDenoisePresets')?.addEventListener('click', event => {
  const btn = event.target.closest('[data-anima-denoise]');
  if (!btn) return;
  const input = document.getElementById('creatorAnimaDenoise');
  if (input) input.value = String(btn.dataset.animaDenoise);
  syncAnimaDenoiseUi();
  saveCreatorForm();
});
for (const id of ['creatorAnimaKeepAspect', 'creatorAnimaImageSizeBasis', 'creatorAnimaImageFitMode', 'creatorAnimaPostprocess']) {
  document.getElementById(id)?.addEventListener('change', () => {
    syncAnimaImageSizeInfo();
    if (state.creatorTab === 'anima') renderCreatorEstimates();
    saveCreatorForm();
  });
}
document.getElementById('creatorAnimaQualityModeButtons')?.addEventListener('click', event => {
  const btn = event.target.closest('[data-quality-preset]');
  if (!btn || btn.disabled) return;
  applyCreatorAnimaQualityPreset(btn.dataset.qualityPreset);
  saveCreatorForm();
});
document.getElementById('creatorAnimaQualityPanel')?.addEventListener('change', event => {
  const targetId = event.target?.id || '';
  if (targetId === 'creatorAnimaQualityHires' && event.target.checked) {
    const upEl = document.getElementById('creatorAnimaQualityUpscale');
    if (upEl) upEl.checked = false;
  } else if (targetId === 'creatorAnimaQualityUpscale' && event.target.checked) {
    const hrEl = document.getElementById('creatorAnimaQualityHires');
    if (hrEl) hrEl.checked = false;
  } else if (targetId === 'creatorAnimaQualityFace' && !event.target.checked && creatorInputValue('creatorAnimaQualityMethod') === 'dedicated') {
    const eyesEl = document.getElementById('creatorAnimaQualityEyes');
    if (eyesEl) eyesEl.checked = false;
  }
  syncCreatorAnimaQuality();
  if (state.creatorTab === 'anima') renderCreatorEstimates();
  saveCreatorForm();
});
for (const id of ['creatorAnimaCfg']) {
  document.getElementById(id)?.addEventListener('input', () => {
    renderCreatorFeatureTests();
  });
}
document.getElementById('creatorCompareSourceButton')?.addEventListener('click', () => {
  state.creatorCompareSourceMode = !state.creatorCompareSourceMode;
  if (state.creatorLatestItem) renderCreatorCompareView(state.creatorLatestItem);
});
$('#creatorRandomPromptButton').addEventListener('click', () => {
  const presets = [
    { visual: '새벽 안개가 낮게 깔린 제주 해안도로. 클래식 자동차가 천천히 해안선을 달리고 카메라는 낮은 각도에서 부드럽게 추적한다. 사실적인 바람과 시네마틱 조명.', audio: '잔잔한 파도, 약한 바람, 멀리서 들리는 갈매기 소리와 낮은 자동차 엔진음. 대사와 내레이션 없음.' },
    { visual: '해 질 녘 유리 온실. 따뜻한 역광 속에서 나비들이 꽃 사이를 날고 카메라는 천천히 앞으로 이동한다. 얕은 심도와 섬세한 자연광.', audio: '나뭇잎이 스치는 소리, 작은 새소리, 온실의 잔잔한 공간음. 음악과 사람 목소리 없음.' },
    { visual: '눈 내리는 산속 오두막의 밤. 창문 안쪽의 불빛이 눈 위에 번지고 카메라는 숲 사이에서 오두막으로 천천히 다가간다. 안정적인 시네마틱 촬영.', audio: '부드러운 눈보라, 장작 타는 소리, 멀리서 들리는 겨울 숲의 바람. 대사 없음.' }
  ];
  const preset = presets[Math.floor(Math.random() * presets.length)];
  document.getElementById(creatorVideoBaseMode() === 'image' ? 'creatorImageVideoPrompt' : 'creatorTextVideoPrompt').value = preset.visual;
  document.getElementById('creatorAudioPrompt').value = preset.audio;
  saveCreatorForm();
});
['real', 'anima'].forEach(kind => {
  document.getElementById(kind === 'real' ? 'creatorRealSize' : 'creatorAnimaSize').addEventListener('change', () => {
    syncCreatorPreset(kind);
    if (kind === 'anima') {
      syncAnimaSizeChoice();
      syncAnimaImageSizeInfo();
      if (state.creatorTab === 'anima') renderCreatorEstimates();
    }
    saveCreatorForm();
  });
});
for (const id of ['creatorAnimaWidth', 'creatorAnimaHeight']) {
  document.getElementById(id).addEventListener('input', () => {
    syncAnimaSizeChoice();
    syncAnimaImageSizeInfo();
    if (state.creatorTab === 'anima') renderCreatorEstimates();
  });
}
$$('[data-creator-swap]').forEach(button => button.addEventListener('click', () => {
  const prefix = button.dataset.creatorSwap === 'real' ? 'creatorReal' : 'creatorAnima';
  const width = document.getElementById(`${prefix}Width`);
  const height = document.getElementById(`${prefix}Height`);
  [width.value, height.value] = [height.value, width.value];
  if (button.dataset.creatorSwap === 'anima') {
    syncAnimaSizeChoice();
    syncAnimaImageSizeInfo();
    if (state.creatorTab === 'anima') renderCreatorEstimates();
  }
  saveCreatorForm();
}));
document.getElementById('creatorAnimaPresetRow').addEventListener('click', event => {
  const button = event.target.closest('[data-anima-preset]');
  if (!button) return;
  applyAnimaPreset(button.dataset.animaPreset);
});
document.getElementById('creatorMossPresetRow')?.addEventListener('click', event => {
  const button = event.target.closest('[data-moss-preset]');
  if (!button) return;
  applyMossPreset(button.dataset.mossPreset);
});
$$('[data-creator-output]').forEach(button => button.addEventListener('click', async () => {
  const kind = button.dataset.creatorOutput;
  await window.gemma.openCreatorOutput(kind);
}));
elements.creatorGenerateButton.addEventListener('click', startCreatorGeneration);
elements.creatorHiresFixButton.addEventListener('click', startCreatorHiresFix);
for (const id of creatorPromptShortcutIds) {
  const input = document.getElementById(id);
  if (!input) continue;
  input.title = 'Ctrl+Enter로 바로 생성';
  input.addEventListener('keydown', event => {
    if (!isCreatorGenerateShortcut(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (state.creatorGenerating) return;
    startCreatorGeneration();
  });
}
elements.creatorCancelButton.addEventListener('click', cancelCreatorWithRandomRun);
elements.creatorRefreshGallery.addEventListener('click', () => loadCreatorGallery());
elements.creatorOpenFolder.addEventListener('click', () => {
  const kind = state.creatorTab === 'gallery' ? state.creatorLatestItem?.kind : state.creatorTab;
  const directory = kind === 'qwen' ? '' : kind === 'video' ? creatorInputValue('creatorVideoOutput') : kind === 'real' ? creatorInputValue('creatorRealOutput') : creatorInputValue('creatorAnimaOutput');
  window.gemma.openCreatorOutput(kind, directory);
});
elements.creatorGallery.addEventListener('click', event => {
  if (event.target.closest('.gs-card-tools, .gs9-checkwrap, .gs6-actions')) return;
  const item = event.target.closest('[data-creator-gallery-index]');
  if (item) {
    const result = state.creatorGalleryItems?.[Number(item.dataset.creatorGalleryIndex)];
    showCreatorPreview(result);
    if (window.GemmaImageWorkbench?.handleImageLeftClick && result && !result.isVideo) {
      window.GemmaImageWorkbench.handleImageLeftClick(result);
    } else {
      openCreatorLightbox(result);
    }
  }
});
elements.creatorPreviewStage.addEventListener('click', event => {
  if (event.target.closest('video, .gs87-compare, .gs58-carousel')) return;
  const item = state.creatorLatestItem;
  if (window.GemmaImageWorkbench?.handleImageLeftClick && item && !item.isVideo) {
    window.GemmaImageWorkbench.handleImageLeftClick(item);
  } else {
    openCreatorLightbox(item);
  }
});
elements.creatorLightboxClose.addEventListener('click', closeCreatorLightbox);
elements.creatorLightbox.addEventListener('click', event => {
  if (event.target === elements.creatorLightbox || event.target.classList.contains('creator-lightbox-media')) closeCreatorLightbox();
});
elements.creatorLightboxMedia.addEventListener('wheel', event => {
  if (elements.creatorLightboxImage.hidden) return;
  event.preventDefault();
  const previousScale = creatorLightboxView.scale;
  const nextScale = Math.max(0.5, Math.min(8, previousScale * Math.exp(-event.deltaY * 0.0015)));
  if (Math.abs(nextScale - previousScale) < 0.001) return;
  const rect = elements.creatorLightboxMedia.getBoundingClientRect();
  const cursorX = event.clientX - (rect.left + rect.width / 2);
  const cursorY = event.clientY - (rect.top + rect.height / 2);
  const ratio = nextScale / previousScale;
  creatorLightboxView.x = nextScale <= 1 ? 0 : cursorX - (cursorX - creatorLightboxView.x) * ratio;
  creatorLightboxView.y = nextScale <= 1 ? 0 : cursorY - (cursorY - creatorLightboxView.y) * ratio;
  creatorLightboxView.scale = nextScale;
  applyCreatorLightboxView();
}, { passive: false });
elements.creatorLightboxImage.addEventListener('pointerdown', event => {
  if (event.button !== 0 || creatorLightboxView.scale <= 1.001) return;
  event.preventDefault();
  creatorLightboxView.pointerId = event.pointerId;
  creatorLightboxView.lastX = event.clientX;
  creatorLightboxView.lastY = event.clientY;
  elements.creatorLightboxImage.setPointerCapture(event.pointerId);
  elements.creatorLightboxMedia.classList.add('dragging');
});
elements.creatorLightboxImage.addEventListener('pointermove', event => {
  if (creatorLightboxView.pointerId !== event.pointerId) return;
  creatorLightboxView.x += event.clientX - creatorLightboxView.lastX;
  creatorLightboxView.y += event.clientY - creatorLightboxView.lastY;
  creatorLightboxView.lastX = event.clientX;
  creatorLightboxView.lastY = event.clientY;
  applyCreatorLightboxView();
});
function finishCreatorLightboxDrag(event) {
  if (creatorLightboxView.pointerId !== event.pointerId) return;
  creatorLightboxView.pointerId = null;
  elements.creatorLightboxMedia.classList.remove('dragging');
}
elements.creatorLightboxImage.addEventListener('pointerup', finishCreatorLightboxDrag);
elements.creatorLightboxImage.addEventListener('pointercancel', finishCreatorLightboxDrag);
elements.creatorLightboxImage.addEventListener('dblclick', event => {
  event.preventDefault();
  resetCreatorLightboxView();
});
elements.creatorLightboxImage.addEventListener('load', () => requestAnimationFrame(fitCreatorLightboxImage));
let creatorLightboxResizeFrame = 0;
window.addEventListener('resize', () => {
  if (elements.creatorLightbox.hidden || elements.creatorLightboxImage.hidden) return;
  cancelAnimationFrame(creatorLightboxResizeFrame);
  creatorLightboxResizeFrame = requestAnimationFrame(fitCreatorLightboxImage);
});
async function handleCreatorResultSnapRefAction(action, item) {
  if (!item?.path || item.isVideo || item.kind === 'video' || !/\.(png|jpe?g|webp|bmp)$/i.test(item.path)) {
    return showToast('정지 이미지 결과에서만 사용할 수 있습니다.');
  }
  if (action === 'snapref-seed') {
    if (!window.gemma?.readCreatorImageMetadata) return showToast('이미지 메타데이터 읽기 기능을 찾지 못했습니다.');
    try {
      const report = await window.gemma.readCreatorImageMetadata(item.path);
      const rawSeed = report?.generation?.seed;
      const seed = (rawSeed !== undefined && rawSeed !== null && String(rawSeed).trim() !== '') ? Number(rawSeed) : NaN;
      if (!Number.isSafeInteger(seed) || seed < 0) {
        return showToast('이 이미지에서 복원할 수 있는 시드를 찾지 못했습니다.');
      }
      if (typeof setCreatorTab === 'function') setCreatorTab('anima');
      const seedEl = document.getElementById('creatorAnimaSeed');
      const randEl = document.getElementById('creatorAnimaRandomSeed');
      if (seedEl) seedEl.value = String(seed);
      if (randEl) randEl.checked = false;
      saveCreatorForm();
      showToast(`이미지 시드 ${seed}을(를) Anima에 복원했습니다.`);
    } catch (error) {
      showToast(`시드 복원 실패: ${error.message}`);
    }
    return;
  }
  if (typeof setCreatorTab === 'function') setCreatorTab('anima');
  const useSnap = document.getElementById('creatorAnimaUseSnapRef');
  const modeEl = document.getElementById('creatorAnimaSnapRefMode');
  const legacyEl = document.getElementById('creatorAnimaSnapRefLegacy');
  if (useSnap) useSnap.checked = true;
  if (legacyEl) legacyEl.checked = false;
  if (!Array.isArray(state.creatorAnimaSnapRefReferences)) state.creatorAnimaSnapRefReferences = [];
  if (action === 'snapref-char') {
    if (modeEl) modeEl.value = 'char';
    state.creatorAnimaSnapRefReferences = [{ id: `snapref-${Date.now()}-0`, path: item.path, role: 'char', strength: 1 }];
    showToast('선택한 결과를 SnapRef 캐릭터 참조로 넣었습니다.');
  } else if (action === 'snapref-style') {
    if (modeEl) modeEl.value = 'style';
    state.creatorAnimaSnapRefReferences = [{ id: `snapref-${Date.now()}-0`, path: item.path, role: 'style', strength: 1 }];
    showToast('선택한 결과를 SnapRef 화풍 참조로 넣었습니다.');
  } else if (action === 'snapref-add') {
    if (state.creatorAnimaSnapRefReferences.length >= 8) {
      return showToast('SnapRef 참조는 최대 8장까지 추가할 수 있습니다.');
    }
    addAnimaSnapRefMixImages([item.path]);
    return;
  }
  creatorConversionEpoch += 1;
  if (typeof refreshAnimaSnapRefMixMeta === 'function') refreshAnimaSnapRefMixMeta([item.path]);
  renderCreatorFeatureTests();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}
function canReadCreatorResultMetadata(item) {
  return Boolean(item?.path && !item.isVideo && item.kind !== 'video' && /\.(png|jpe?g|webp|bmp)$/i.test(item.path));
}
function openCreatorResultContextMenu(event, item) {
  if (!item?.path) return;
  if (window.GemmaImageWorkbench?.openContextMenu) {
    window.GemmaImageWorkbench.openContextMenu(event, item, {
      onLegacyAction: async (action, targetItem) => {
        if (action === 'metadata-view' || action === 'metadata-copy') {
          if (!canReadCreatorResultMetadata(targetItem)) return;
          if (action === 'metadata-view' && (creatorActiveRequestId || state.creatorGenerating)) {
            showToast('생성 요청이 처리 중입니다. 잠시 후 이미지 정보를 열어 주세요.');
            return;
          }
          const inspector = window.GemmaMetaInspector;
          const handler = action === 'metadata-view' ? inspector?.openCreatorImage : inspector?.copyCreatorImage;
          if (!handler) { showToast('이미지 정보 기능을 찾지 못했습니다.'); return; }
          await handler(targetItem);
          return;
        }
        if (action === 'snapref-char' || action === 'snapref-style' || action === 'snapref-add' || action === 'snapref-seed') {
          if (!canReadCreatorResultMetadata(targetItem)) return;
          if (typeof handleCreatorResultSnapRefAction === 'function') await handleCreatorResultSnapRefAction(action, targetItem);
          return;
        }
        if (action === 'desktop') {
          try {
            const result = await window.gemma.copyCreatorOutputToDesktop({ path: targetItem.path, roots: creatorConfiguredRoots() });
            showToast(`바탕화면에 저장했습니다: ${result.name}`);
          } catch (error) {
            showToast(`바탕화면 저장 실패: ${error.message}`);
          }
          return;
        }
        if (action === 'delete') await deleteCreatorGalleryItem(targetItem);
      }
    });
    return;
  }
  event.preventDefault();
  state.creatorResultContextItem = item;
  const menu = elements.creatorResultContextMenu;
  for (const button of menu.querySelectorAll('[data-creator-result-action^="metadata-"], [data-creator-result-action^="snapref-"]')) button.hidden = !canReadCreatorResultMetadata(item);
  menu.hidden = false;
  menu.style.left = `${Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight - 4))}px`;
}
elements.creatorPreviewStage.addEventListener('contextmenu', event => openCreatorResultContextMenu(event, state.creatorLatestItem));
elements.creatorGallery.addEventListener('contextmenu', event => {
  const card = event.target.closest('[data-creator-gallery-index]');
  if (card) openCreatorResultContextMenu(event, state.creatorGalleryItems?.[Number(card.dataset.creatorGalleryIndex)]);
});
elements.creatorResultContextMenu.addEventListener('click', async event => {
  const actionButton = event.target.closest('[data-creator-result-action]');
  if (!actionButton) return;
  const item = state.creatorResultContextItem;
  elements.creatorResultContextMenu.hidden = true;
  const action = actionButton.dataset.creatorResultAction;
  if (action === 'metadata-view' || action === 'metadata-copy') {
    if (!canReadCreatorResultMetadata(item)) return;
    if (action === 'metadata-view' && (creatorActiveRequestId || state.creatorGenerating)) {
      showToast('생성 요청이 처리 중입니다. 잠시 후 이미지 정보를 열어 주세요.');
      return;
    }
    const inspector = window.GemmaMetaInspector;
    const handler = action === 'metadata-view' ? inspector?.openCreatorImage : inspector?.copyCreatorImage;
    if (!handler) { showToast('이미지 정보 기능을 찾지 못했습니다.'); return; }
    await handler(item);
    return;
  }
  if (action === 'snapref-char' || action === 'snapref-style' || action === 'snapref-add' || action === 'snapref-seed') {
    if (!canReadCreatorResultMetadata(item)) return;
    if (typeof handleCreatorResultSnapRefAction === 'function') {
      await handleCreatorResultSnapRefAction(action, item);
    }
    return;
  }
  if (actionButton.dataset.creatorResultAction === 'desktop') {
    if (!item?.path) return;
    try {
      const result = await window.gemma.copyCreatorOutputToDesktop({ path: item.path, roots: creatorConfiguredRoots() });
      showToast(`바탕화면에 저장했습니다: ${result.name}`);
    } catch (error) {
      showToast(`바탕화면 저장 실패: ${error.message}`);
    }
    return;
  }
  if (actionButton.dataset.creatorResultAction !== 'delete') return;
  await deleteCreatorGalleryItem(item);
});

async function deleteCreatorGalleryItem(item, { confirm = true } = {}) {
  if (!item?.path) return;
  const hasOriginal = Boolean(item.originalPath);
  let deleteMode = 'keep-original';
  if (hasOriginal) {
    const choice = await showConfirmDialog(
      `최종 이미지 '${item.name}'을 삭제할까요?\n연결된 1차 원본('${item.originalName || String(item.originalPath).split(/[\\/]/).pop()}') 보존 여부를 선택하세요.`,
      {
        title: '원본 및 최종 이미지 삭제 선택',
        confirmLabel: '원본까지 함께 삭제',
        keepOriginalLabel: '최종만 삭제 (원본 보존)'
      }
    );
    if (choice === 'cancel') return;
    deleteMode = choice === 'confirm' ? 'delete-all' : 'keep-original';
  } else if (confirm && !await showConfirmDialog(`최근 결과 '${item.name}'을 삭제할까요?\n파일은 Windows 휴지통으로 이동합니다.`, { title: '생성 결과 삭제' })) {
    return;
  }
  const roots = creatorConfiguredRoots();
  try {
    const idx = state.creatorGalleryItems.findIndex(entry => entry.path === item.path);
    const card = idx >= 0 ? elements.creatorGallery?.querySelector(`[data-creator-gallery-index="${idx}"]`) : null;
    if (card && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      card.classList.add('gs72-row-removing');
    }
    await window.gemma.deleteCreatorOutput({ path: item.path, roots });
    if (hasOriginal && deleteMode === 'delete-all') {
      await window.gemma.deleteCreatorOutput({ path: item.originalPath, roots });
    }
    if (state.creatorLatestItem?.path === item.path) clearCreatorPreview(item.kind);
    if (state.creatorResultContextItem?.path === item.path) state.creatorResultContextItem = null;
    await loadCreatorGallery({ previewLatest: true, previewKind: state.creatorTab === 'gallery' ? '' : state.creatorTab });
    showToast(hasOriginal ? (deleteMode === 'delete-all' ? '최종 이미지와 1차 원본을 함께 휴지통으로 이동했습니다.' : '최종 이미지만 삭제하고 1차 원본은 보존했습니다.') : '생성 결과를 휴지통으로 이동했습니다.');
  } catch (error) {
    showToast(`결과 삭제 실패: ${error.message}`);
  }
}

async function deleteCreatorGalleryItems(items) {
  const list = (Array.isArray(items) ? items : []).filter(item => item?.path);
  if (!list.length) return { removed: 0, failed: [] };
  const anyOriginal = list.some(item => Boolean(item.originalPath));
  let deleteOriginals = false;
  if (anyOriginal) {
    const choice = await showConfirmDialog(
      `선택한 ${list.length}개 항목 중 1차 원본이 연결된 이미지가 있습니다.\n1차 원본 파일도 함께 삭제할까요?`,
      {
        title: '일괄 삭제 · 원본 처리 선택',
        confirmLabel: '원본까지 함께 삭제',
        keepOriginalLabel: '최종만 삭제 (원본 보존)'
      }
    );
    if (choice === 'cancel') return { removed: 0, failed: [], canceled: true };
    deleteOriginals = choice === 'confirm';
  }
  const roots = creatorConfiguredRoots();
  const failed = [];
  let removed = 0;
  for (const item of list) {
    try {
      await window.gemma.deleteCreatorOutput({ path: item.path, roots });
      if (deleteOriginals && item.originalPath) {
        await window.gemma.deleteCreatorOutput({ path: item.originalPath, roots });
      }
      removed += 1;
      if (state.creatorLatestItem?.path === item.path) clearCreatorPreview(item.kind);
      if (state.creatorResultContextItem?.path === item.path) state.creatorResultContextItem = null;
    } catch (error) {
      failed.push(item.name || String(item.path).split(/[\\/]/).pop());
    }
  }
  await loadCreatorGallery({ previewLatest: true, previewKind: state.creatorTab === 'gallery' ? '' : state.creatorTab });
  if (!removed && failed.length) showToast(`결과 삭제 실패: ${failed.join(', ')}`);
  else if (failed.length) showToast(`${removed}개를 휴지통으로 옮겼습니다. 실패 ${failed.length}개`);
  else showToast(anyOriginal ? (deleteOriginals ? `${removed}개(연결 원본 포함)를 휴지통으로 이동했습니다.` : `${removed}개를 삭제하고 1차 원본은 보존했습니다.`) : `${removed}개를 휴지통으로 이동했습니다.`);
  return { removed, failed };
}
creatorPersistedIds.forEach(id => {
  document.getElementById(id)?.addEventListener('input', () => {
    if (id === 'creatorMingPrompt') {
      const m = typeof lastCreatorMingMode === 'string' && lastCreatorMingMode ? lastCreatorMingMode : (creatorInputValue('creatorMingMode') || 'text');
      state.creatorMingModePrompts = { ...(state.creatorMingModePrompts || {}), [m]: creatorInputValue('creatorMingPrompt') };
    }
    if (id === 'creatorMingRegions' && typeof syncMingRegionsFromInput === 'function') syncMingRegionsFromInput();
    scheduleCreatorFormSave();
    if (creatorFormSilentDepth === 0 && (creatorPromptFieldKind(id) || id === 'creatorMingRegions')) syncPromptConversionStatus();
    if (id === 'creatorAnimaPrompt' && typeof renderAnimaSnapRefCardStatus === 'function' && creatorChecked('creatorAnimaUseSnapRef')) {
      renderAnimaSnapRefCardStatus();
    }
    if (['creatorAnimaPrompt', 'creatorAnimaNegative', 'creatorMossPrompt', 'creatorMossNegative'].includes(id)) {
      window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
    }
  });
  document.getElementById(id)?.addEventListener('change', () => {
    saveCreatorForm();
    if (id === 'creatorMingRegions' && typeof syncMingRegionsFromInput === 'function') syncMingRegionsFromInput();
    if (id === 'creatorMingLayerLongEdge' && typeof syncMingFields === 'function') syncMingFields({ skipModePromptSwap: true });
    if (creatorFormSilentDepth === 0 && (creatorPromptFieldKind(id) || id === 'creatorMossMode' || id === 'creatorQwenMode' || ['creatorMingMode', 'creatorMingFormat', 'creatorMingSize', 'creatorMingLayerLongEdge', 'creatorMingRegions', 'creatorMingLayers'].includes(id))) {
      creatorConversionEpoch += 1;
      syncPromptConversionStatus();
    }
    if (['creatorAnimaMode', 'creatorMossMode', 'creatorAnimaPrompt', 'creatorAnimaNegative', 'creatorMossPrompt', 'creatorMossNegative'].includes(id)) {
      window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
    }
  });
});
bindCreatorPromptAssist();
creatorPersistedChecks.forEach(id => document.getElementById(id)?.addEventListener('change', () => {
  saveCreatorForm();
  if (id === 'creatorMingKeepAspect' && typeof syncMingFields === 'function') syncMingFields({ skipModePromptSwap: true });
  if (creatorFormSilentDepth === 0 && (id === 'creatorMingTransparent' || id === 'creatorMingKeepAspect')) {
    creatorConversionEpoch += 1;
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  }
}));
document.getElementById('creatorFindOtherNamesToggle')?.addEventListener('change', saveCreatorForm);
document.getElementById('creatorFindOtherNamesToggle')?.addEventListener('change', () => {
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
elements.themeToggle.addEventListener('click', () => {
  applyThemePreference(resolvedTheme() === 'dark' ? 'light' : 'dark');
});
elements.threadSearch.addEventListener('input', renderThreads);
elements.threadList.addEventListener('click', event => {
  const button = event.target.closest('[data-thread-id]');
  if (button) {
    if (state.creatorOpen) closeCreatorHub().then(() => selectConversation(button.dataset.threadId));
    else selectConversation(button.dataset.threadId);
  }
});
elements.threadList.addEventListener('contextmenu', event => {
  const button = event.target.closest('[data-thread-id]');
  if (!button) return;
  event.preventDefault();
  state.contextThreadId = button.dataset.threadId;
  const menu = elements.threadContextMenu;
  menu.hidden = false;
  const width = 150;
  const height = 42;
  menu.style.left = `${Math.min(event.clientX, innerWidth - width - 8)}px`;
  menu.style.top = `${Math.min(event.clientY, innerHeight - height - 8)}px`;
});
elements.threadContextMenu.addEventListener('click', async event => {
  if (!event.target.closest('[data-thread-action="delete"]')) return;
  const id = state.contextThreadId;
  elements.threadContextMenu.hidden = true;
  if (!id || !await showConfirmDialog('이 대화를 삭제할까요? 이 작업은 되돌릴 수 없습니다.', { title: '대화 삭제' })) return;
  const rowEl = elements.threadList?.querySelector(`[data-thread-id="${CSS.escape(id)}"]`);
  if (rowEl && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    rowEl.classList.add('gs72-row-removing');
    await new Promise(resolve => setTimeout(resolve, 280));
  }
  state.conversations = state.conversations.filter(item => item.id !== id);
  if (state.activeId === id) state.activeId = state.conversations[0]?.id || '';
  state.contextThreadId = '';
  if (!state.activeId) createConversation();
  else { saveConversations(); renderAll(); }
});
function syncSidebarToggle() {
  const expanded = innerWidth <= 760
    ? elements.sidebar.classList.contains('mobile-open')
    : !document.body.classList.contains('sidebar-collapsed');
  const label = expanded ? '사이드바 접기' : '사이드바 펼치기';
  for (const button of [elements.sidebarToggle, elements.sidebarCollapseButton]) {
    if (!button) continue;
    button.title = `${label} (Ctrl+B)`;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-expanded', String(expanded));
  }
  const collapseLabel = elements.sidebarCollapseButton?.querySelector('span');
  if (collapseLabel) collapseLabel.textContent = label;
  // On desktop the collapsed sidebar stays usable as an icon rail; only the mobile drawer hides it.
  elements.sidebar.inert = innerWidth <= 760 && !expanded;
}

function toggleSidebar() {
  if (innerWidth <= 760) elements.sidebar.classList.toggle('mobile-open');
  else {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    localStorage.setItem('gemma-studio-sidebar-collapsed', String(collapsed));
  }
  syncSidebarToggle();
}

document.body.classList.toggle('sidebar-collapsed', localStorage.getItem('gemma-studio-sidebar-collapsed') === 'true');
syncSidebarToggle();
window.addEventListener('resize', syncSidebarToggle);
elements.sidebarToggle.addEventListener('click', toggleSidebar);
elements.sidebarCollapseButton?.addEventListener('click', toggleSidebar);
document.addEventListener('keydown', event => {
  if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.key.toLowerCase() === 'b') {
    event.preventDefault();
    toggleSidebar();
  }
});
elements.attachButton.addEventListener('click', pickAttachments);
elements.workspaceButton.addEventListener('click', pickWorkspace);
elements.attachmentStrip.addEventListener('click', event => {
  const button = event.target.closest('[data-remove-attachment]');
  if (!button) return;
  state.attachments.splice(Number(button.dataset.removeAttachment), 1);
  renderAttachmentStrip();
});
document.addEventListener('error', event => {
  if (event.target.matches?.('.attachment-visual img')) event.target.hidden = true;
}, true);
function handleCreatorFileDrop(event) {
  const files = Array.from(event.dataTransfer?.files || []);
  const paths = files.map(file => {
    try { return window.gemma.getDroppedFilePath(file); } catch { return ''; }
  });
  const images = paths.filter(path => /\.(png|jpe?g|webp|bmp)$/i.test(path));
  const videos = paths.filter(path => /\.(mp4|mov|webm|mkv)$/i.test(path));
  const row = event.target.closest?.('.creator-source-row');
  let accepted = 0;
  if (creatorRandomMode(state.creatorTab)) return showToast('랜덤 모드에서는 고정 태그로 원하는 특징을 지정해 주세요.');
  if (state.creatorTab === 'video') {
    const videoOnly = row?.id === 'creatorReferenceVideoRow';
    const imageOnly = row?.id === 'creatorVideoSourceRow';
    if (videos.length && !imageOnly) {
      if (!['v2v', 'controlnet'].includes(creatorVideoBaseMode())) elements.creatorVideoMode.value = 'v2v';
      state.creatorSourceVideo = videos[0];
      elements.creatorReferenceVideoName.textContent = videos[0].split(/[\\/]/).pop();
      accepted++;
    }
    if (images.length && !videoOnly) {
      if (creatorVideoBaseMode() === 'text') document.getElementById('creatorVideoUseReference').checked = true;
      state.creatorSourceImage = images[0];
      elements.creatorVideoSourceName.textContent = images[0].split(/[\\/]/).pop();
      accepted++;
    }
    syncVideoModeFields();
  } else if (state.creatorTab === 'real' && images.length) {
    state.creatorRealSourceImage = images[0];
    if (!['inpaint','edit'].includes(elements.creatorRealMode.value)) elements.creatorRealMode.value = 'reference';
    elements.creatorRealSourceName.textContent = images[0].split(/[\\/]/).pop();
    syncCreatorImageModeFields('real');
    accepted++;
  } else if (state.creatorTab === 'moss' && images.length) {
    const mossSnapTarget = {
      creatorMossSnapRefSourceRow: 'creatorMossSnapRefImage',
      creatorMossSnapRefSourceRow2: 'creatorMossSnapRefImage2',
      creatorMossSnapRefSourceRow3: 'creatorMossSnapRefImage3',
      creatorMossSnapRefSourceRow4: 'creatorMossSnapRefImage4'
    }[row?.id];
    if (mossSnapTarget && creatorInputValue('creatorMossMode') === 'text') {
      state[mossSnapTarget] = images[0];
      document.getElementById('creatorMossUseSnapRef').checked = true;
      document.getElementById('creatorMossUseRsSampler').checked = false;
      document.getElementById('creatorMossUseCamera').checked = false;
      state.creatorMossSnapRefFolded = false;
      syncCreatorSamplerRecommend();
      renderCreatorMossFeatureTests();
      accepted = 1;
    } else {
      state.creatorMossSourceImage = images[0];
      if (creatorInputValue('creatorMossMode') === 'text') $('#creatorMossMode').value = 'image';
      syncMossFields(); accepted = 1;
    }
  } else if (state.creatorTab === 'qwen' && images.length) {
    if (creatorInputValue('creatorQwenMode') === 'composite' || images.length > 1) {
      $('#creatorQwenMode').value = 'composite';
      accepted = addQwenCompositeImages(images);
    } else {
      state.creatorQwenSourceImage = images[0];
      $('#creatorQwenMode').value = 'image';
      accepted = 1;
    }
    syncQwenFields();
    if (!accepted) return;
  } else if (state.creatorTab === 'ming' && images.length) {
    const modeNow = creatorInputValue('creatorMingMode') || 'text';
    if (modeNow === 'layer') {
      state.creatorMingSourceImage = images[0];
      state.creatorMingSourceImages = [images[0], ...(state.creatorMingSourceImages || []).filter(p => p && p !== images[0])].slice(0, 8);
      if (typeof refreshMingImagesMeta === 'function') refreshMingImagesMeta([images[0]]);
      syncMingFields({ skipModePromptSwap: true });
      accepted = 1;
    } else {
      if (modeNow === 'text') setMingMode('image');
      accepted = typeof addMingSourceImages === 'function' ? addMingSourceImages(images) : 0;
      if (!accepted) return;
    }
    creatorConversionEpoch += 1;
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  } else if (state.creatorTab === 'anima' && images.length) {
    if (elements.creatorAnimaMode.value === 'random') return showToast('랜덤 모드에서는 고정 태그로 원하는 특징을 지정해 주세요.');
    if (elements.creatorAnimaMode.value === 'text') {
      const snapTarget = {
        creatorAnimaSnapRefSourceRow: 'creatorAnimaSnapRefImage',
        creatorAnimaSnapRefSourceRow2: 'creatorAnimaSnapRefImage2',
        creatorAnimaSnapRefSourceRow3: 'creatorAnimaSnapRefImage3'
      }[row?.id];
      const inSnapPanel = Boolean(event.target?.closest?.('#creatorAnimaSnapRefPanel'));
      const snapForm = creatorAnimaSnapRefV3Form();
      const explicitTarget = {
        creatorAnimaSnapRefDuoRow1: (snapForm.mix || snapForm.twoCharacters) ? 'creatorAnimaSnapRefDuoImage1' : '',
        creatorAnimaSnapRefDuoRow2: snapForm.twoCharacters ? 'creatorAnimaSnapRefDuoImage2' : '',
        creatorAnimaSnapRefMixStyleRow: snapForm.mix ? 'creatorAnimaSnapRefMixStyleImage' : ''
      }[row?.id];
      if (explicitTarget) {
        state[explicitTarget] = images[0];
        document.getElementById('creatorAnimaUseSnapRef').checked = true;
        state.creatorAnimaSnapRefFolded = false;
        renderCreatorFeatureTests();
        syncCreatorSamplerRecommend();
        creatorConversionEpoch += 1;
        syncPromptConversionStatus();
      } else if (inSnapPanel && (snapForm.mix || snapForm.twoCharacters)) {
        return showToast('캐릭터 1·2 또는 별도 화풍 중 원하는 슬롯에 이미지를 한 장씩 놓아 주세요.');
      } else if (snapTarget) {
        state[snapTarget] = images[0];
        document.getElementById('creatorAnimaUseSnapRef').checked = true;
        state.creatorAnimaSnapRefFolded = false;
        renderCreatorFeatureTests();
      } else {
        const dialog = document.getElementById('creatorAnimaDropChoiceDialog');
        const applyDropToSnapRef = () => {
          document.getElementById('creatorAnimaUseSnapRef').checked = true;
          state.creatorAnimaSnapRefFolded = false;
          if (snapForm.mix || snapForm.twoCharacters) {
            renderCreatorFeatureTests();
            return showToast('캐릭터 1·2 또는 별도 화풍 중 원하는 슬롯에 이미지를 한 장씩 놓아 주세요.');
          }
          state.creatorAnimaSnapRefImage = images[0];
          renderCreatorFeatureTests();
          syncCreatorSamplerRecommend();
          saveCreatorForm();
          showToast('드롭한 이미지를 SnapRef 참조 이미지로 등록했습니다.');
        };
        const applyDropToI2I = () => {
          elements.creatorAnimaMode.value = 'image';
          syncCreatorImageModeFields('anima');
          setAnimaSourceImage(images[0]);
          creatorConversionEpoch += 1;
          syncActiveConversionForKind('anima');
          renderPromptInspector();
          showToast('이미지 → 이미지 모드로 전환하고 원본 이미지를 등록했습니다.');
        };
        if (dialog && typeof dialog.showModal === 'function') {
          const msg = document.getElementById('creatorAnimaDropChoiceMessage');
          if (msg) msg.textContent = `"${images[0].split(/[\\/]/).pop()}" 이미지를 SnapRef 참조로 넣을지, 이미지 → 이미지 원본으로 사용할지 선택하세요.`;
          dialog.returnValue = 'cancel';
          const onCancel = () => { dialog.returnValue = 'cancel'; };
          const onClose = () => {
            dialog.removeEventListener('cancel', onCancel);
            dialog.removeEventListener('close', onClose);
            if (dialog.returnValue === 'snapref') applyDropToSnapRef();
            else if (dialog.returnValue === 'i2i') applyDropToI2I();
          };
          dialog.addEventListener('cancel', onCancel, { once: true });
          dialog.addEventListener('close', onClose, { once: true });
          dialog.showModal();
        } else {
          showToast('SnapRef 영역에 놓으면 참조 이미지가 등록되고, 이미지 → 이미지 모드에서는 원본으로 등록됩니다.');
        }
        return;
      }
    } else {
      setAnimaSourceImage(images[0], { save: false });
    }
    accepted++;
  }
  if (accepted) saveCreatorForm();
  showToast(accepted ? `참조 파일 ${accepted}개를 추가했습니다.${files.length > accepted ? ' 각 입력에는 파일 하나만 넣을 수 있습니다. 나머지 파일은 제외했습니다.' : ''}` : '이 입력에는 지원하는 이미지 또는 영상 파일을 넣어 주세요.');
}

for (const row of $$('.creator-source-row')) {
  row.title = '파일을 여기에 드래그 앤 드롭하거나 선택 버튼을 누르세요.';
  row.addEventListener('dragover', event => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files')) row.classList.add('creator-drop-active');
  });
  row.addEventListener('dragleave', () => row.classList.remove('creator-drop-active'));
  row.addEventListener('drop', () => row.classList.remove('creator-drop-active'));
}

let fileDragDepth = 0;
const hasDraggedFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');
document.addEventListener('dragenter', event => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  fileDragDepth += 1;
  elements.fileDropOverlay.hidden = state.creatorOpen;
});
document.addEventListener('dragover', event => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('dragleave', event => {
  if (!fileDragDepth) return;
  fileDragDepth = Math.max(0, fileDragDepth - 1);
  if (!fileDragDepth) elements.fileDropOverlay.hidden = true;
});
document.addEventListener('drop', event => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  fileDragDepth = 0;
  elements.fileDropOverlay.hidden = true;
  if (state.creatorOpen) handleCreatorFileDrop(event);
  else inspectDroppedFiles(event.dataTransfer.files);
});
window.addEventListener('blur', () => {
  fileDragDepth = 0;
  elements.fileDropOverlay.hidden = true;
});
elements.prompt.addEventListener('input', autoResizeComposer);
let scrollUpdateFrame = 0;
elements.scroll.addEventListener('scroll', () => {
  if (scrollUpdateFrame) cancelAnimationFrame(scrollUpdateFrame);
  scrollUpdateFrame = requestAnimationFrame(() => {
    scrollUpdateFrame = 0;
    const nearBottom = isNearBottom();
    updateActiveCheckpoint();
    if (nearBottom !== state.followOutput) setFollowOutput(nearBottom);
    else updateScrollFollowUi();
  });
});
elements.checkpointList.addEventListener('click', event => {
  const button = event.target.closest('[data-checkpoint-message]');
  if (!button) return;
  const article = elements.messageList.querySelector(`[data-message-id="${CSS.escape(button.dataset.checkpointMessage)}"]`);
  if (!article) return;
  setFollowOutput(false);
  elements.scroll.scrollTo({ top: Math.max(0, article.offsetTop - 78), behavior: 'smooth' });
});
elements.jumpToBottom.addEventListener('click', () => {
  setFollowOutput(true);
  scrollToBottom(false, true);
});
elements.prompt.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendMessage();
  }
});
elements.send.addEventListener('click', () => state.busy ? stopGeneration() : sendMessage());
elements.webToggle.addEventListener('click', () => {
  state.webSearch = !state.webSearch;
  updateModeUi();
});
elements.deepThinkToggle.addEventListener('click', () => {
  state.deepThink = !state.deepThink;
  updateModeUi();
  showToast(state.deepThink ? '깊은 추론을 사용합니다. 답변이 더 오래 걸릴 수 있습니다.' : '빠른 답변 모드로 전환했습니다.');
});
elements.modeChip.addEventListener('click', event => {
  event.stopPropagation();
  elements.modeMenu.hidden = !elements.modeMenu.hidden;
});
elements.modeMenu.addEventListener('click', event => {
  const button = event.target.closest('[data-mode]');
  if (button) setMode(button.dataset.mode);
});
$$('.mode-button').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
$('#suggestionGrid').addEventListener('click', event => {
  const creatorButton = event.target.closest('[data-creator-mode]');
  if (creatorButton) {
    const examples = {
      real: '비 오는 밤 네온사인이 반사되는 서울 골목의 실사 이미지를 만들어줘',
      video: '새벽 안개가 낀 제주 해안도로를 달리는 클래식 자동차 영상을 만들어줘',
      anima: '노을 진 기차역에 서 있는 검은 단발머리 캐릭터 그림을 그려줘'
    };
    elements.prompt.value = examples[creatorButton.dataset.creatorMode] || '';
    autoResizeComposer();
    elements.prompt.focus();
    return;
  }
  const button = event.target.closest('[data-prompt]');
  if (!button) return;
  elements.prompt.value = button.dataset.prompt;
  autoResizeComposer();
  elements.prompt.focus();
});
elements.exportButton.addEventListener('click', exportCurrent);
elements.moreButton.addEventListener('click', event => {
  event.stopPropagation();
  elements.conversationMenu.hidden = !elements.conversationMenu.hidden;
});
elements.conversationMenu.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button) handleConversationAction(button.dataset.action);
});
elements.messageList.addEventListener('click', async event => {
  const external = event.target.closest('[data-external="true"]');
  if (external) { event.preventDefault(); window.gemma.openExternal(external.href); return; }
  const source = event.target.closest('[data-source-url]');
  if (source) { window.gemma.openExternal(source.dataset.sourceUrl); return; }
  const imageResult = event.target.closest('[data-image-page-url]');
  if (imageResult) { window.gemma.openExternal(imageResult.dataset.imagePageUrl); return; }
  const moreImages = event.target.closest('[data-image-search-more]');
  if (moreImages) { window.gemma.openMoreImages(moreImages.dataset.imageSearchMore, moreImages.dataset.imageSearchProvider); return; }
  const codeCopy = event.target.closest('[data-code-copy]');
  if (codeCopy) {
    await navigator.clipboard.writeText(codeCopy.closest('.code-block')?.querySelector('code')?.textContent || '');
    flashCopied(codeCopy);
    return;
  }
  const citation = event.target.closest('[data-source-index]');
  if (citation) {
    const article = citation.closest('.message');
    const card = article?.querySelector(`[data-source-number="${citation.dataset.sourceIndex}"]`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#8fbf9f';
    card?.animate([{ outline: `2px solid ${accent}`, transform: 'translateY(-3px)' }, { outline: '0 solid transparent', transform: 'none' }], { duration: 900, easing: 'ease-out' });
    return;
  }
  const action = event.target.closest('[data-message-action]');
  if (!action) return;
  const messageId = action.closest('.message')?.dataset.messageId;
  const conversation = activeConversation();
  const message = conversation?.messages.find(item => item.id === messageId);
  if (!message) return;
  if (action.dataset.messageAction === 'copy') {
    await navigator.clipboard.writeText(message.content || '');
    flashCopied(action);
    showToast('클립보드에 복사했습니다.');
  } else if (action.dataset.messageAction === 'retry') {
    const index = conversation.messages.findIndex(item => item.id === messageId);
    const user = [...conversation.messages.slice(0, index)].reverse().find(item => item.role === 'user');
    if (user) { conversation.messages.splice(index, 1); await sendMessage(user.content, { retry: true, attachments: user.attachments || [] }); }
  }
});
elements.messageList.addEventListener('error', event => {
  if (event.target.matches?.('.image-search-card img')) event.target.closest('.image-search-card')?.classList.add('image-error');
}, true);
elements.settingsButton.addEventListener('click', openSettings);
elements.statusButton.addEventListener('click', openSettings);
$('#modelDownloadHeaderButton')?.addEventListener('click', async () => {
  await openSettings();
  $('#modelDownloadSection')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#downloadSelectedModelsButton')?.addEventListener('click', async () => {
  const selected = $$('#modelFeatureList input:checked:not(:disabled)').map(input => input.value);
  if (!selected.length) return showToast('다운로드할 기능을 하나 이상 선택해 주세요.');
  applyModelsStatus({ state: 'downloading', percent: 0, detail: '다운로드를 준비하는 중입니다.' });
  await window.gemma.downloadMissingModels(selected);
});
$('#cancelModelDownloadButton')?.addEventListener('click', () => window.gemma.cancelModelDownload());
elements.bannerAction.addEventListener('click', async () => {
  // 오프라인 배너는 설정을 열기 전에 연결을 바로 다시 확인합니다.
  if (state.backend.state === 'offline') {
    applyBackendStatus({ ...state.backend, state: 'loading', detail: 'DGX Spark 연결을 다시 확인하는 중' });
    applyBackendStatus(await window.gemma.getBackendStatus());
    showToast(state.backend.state === 'ready' ? 'DGX Spark에 다시 연결되었습니다.' : 'DGX Spark에 아직 연결되지 않았습니다.');
    return;
  }
  await openSettings();
});
elements.settingsForm.addEventListener('submit', event => {
  event.preventDefault();
  if (event.submitter?.value === 'cancel') elements.settingsDialog.close();
  else saveSettingsFromDialog();
});
$('#selectModelButton').addEventListener('click', async () => {
  // 로컬 모델을 고르는 버튼이 아니라, 원격 모델 ID를 복사하는 버튼입니다.
  const value = $('#modelPathInput').value || '';
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    showToast('원격 모델 ID를 복사했습니다.');
  } catch {
    showToast(value);
  }
});
$('#restartBackendButton').addEventListener('click', async () => {
  showToast('DGX Spark 연결을 다시 확인합니다.');
  applyBackendStatus({ ...state.backend, state: 'loading', detail: '다시 시작하는 중' });
  applyBackendStatus(await window.gemma.restartBackend());
});
$('#openDataButton').addEventListener('click', () => window.gemma.openDataFolder());
$('#showLogsButton').addEventListener('click', () => elements.logDialog.showModal());
$('#closeLogButton').addEventListener('click', () => elements.logDialog.close());
$('#temperatureInput').addEventListener('input', event => { $('#temperatureValue').value = Number(event.target.value).toFixed(2); });
$$('input[name="searchProvider"]').forEach(input => input.addEventListener('change', updateSearxngState));

// ── 프롬프트 변환 결과 인스펙터 UI ────────────────────────────────────────────
$('#cpiToggle')?.addEventListener('click', () => {
  state.promptInspectorOpen = !state.promptInspectorOpen;
  try { localStorage.setItem('gemma-studio-cpi-open', state.promptInspectorOpen ? '1' : '0'); } catch {}
  renderPromptInspector();
});
$$('#cpiTabs [data-cpi-kind]').forEach(button => {
  button.addEventListener('click', () => setPromptInspectorKind(button.dataset.cpiKind));
});
$('#cpiCopyButton')?.addEventListener('click', async () => {
  const record = state.promptConversions[state.promptInspectorKind];
  const text = String(record?.prompt || '').trim();
  if (!text) return showToast('복사할 변환 결과가 없습니다.');
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${PROMPT_INSPECTOR_LABELS[state.promptInspectorKind]} 영문 프롬프트를 복사했습니다.`);
  } catch {
    showToast('클립보드에 복사하지 못했습니다.');
  }
});
$('#cpiReconvertButton')?.addEventListener('click', () => {
  hideCreatorConversionRecovery();
  reconvertCreatorPrompt({ bypassCache: true });
});
$('#cpiPreserveManualTags')?.addEventListener('change', event => {
  savePreserveManualTagsPref(event.target.checked === true);
  syncPromptConversionStatus();
});
$('#cpiRetryConvert')?.addEventListener('click', () => {
  hideCreatorConversionRecovery();
  startCreatorGeneration();
});
$('#cpiBypassOnce')?.addEventListener('click', () => {
  creatorTranslateBypassOnce = true;
  hideCreatorConversionRecovery();
  startCreatorGeneration();
});
$('#cpiClearButton')?.addEventListener('click', () => {
  if (!Object.keys(state.promptConversions || {}).length && !Object.keys(state.promptConversionSlots || {}).length) {
    return showToast('지울 변환 기록이 없습니다.');
  }
  state.promptConversions = {};
  state.promptConversionSlots = {};
  savePromptConversions();
  savePromptConversionSlots();
  renderPromptInspector();
  showToast('프롬프트 변환 기록을 지웠습니다.');
});
renderPromptInspector();

// Creator prompt-translation switch: the actionbar toggle applies immediately and is
// mirrored into settings; the dialog checkbox only takes effect on "저장하고 적용".
$('#creatorPromptTranslateToggle').addEventListener('change', async event => {
  const enabled = event.target.checked;
  $('#creatorPromptTranslateInput').checked = enabled;
  await queueCreatorSettingsSave({ creatorPromptTranslate: enabled });
  showToast(enabled ? '프롬프트 자동 변환을 켰습니다.' : '프롬프트 자동 변환을 껐습니다. 입력한 그대로 사용합니다.');
});

$('#creatorConvertedNegativeToggle')?.addEventListener('change', async event => {
  const enabled = event.target.checked;
  if ($('#creatorConvertedNegativeInput')) $('#creatorConvertedNegativeInput').checked = enabled;
  await queueCreatorSettingsSave({ creatorUseConvertedNegative: enabled });
  showToast(enabled ? '이미지 생성에 변환 추천 네거티브를 넣습니다.' : '이미지 생성은 ComfyUI 기본 네거티브를 사용합니다.');
});

$('#creatorSamplerRecommendToggle')?.addEventListener('change', async event => {
  const enabled = event.target.checked;
  if ($('#creatorSamplerRecommendInput')) $('#creatorSamplerRecommendInput').checked = enabled;
  await queueCreatorSettingsSave({ creatorUseRecommendedSampler: enabled }, { affectConversion: false });
  syncCreatorSamplerRecommend();
  if (typeof renderCreatorFeatureTests === 'function') renderCreatorFeatureTests();
  showToast(enabled ? '생성을 ComfyUI 추천 스텝·CFG로 맞춥니다. 입력칸은 그대로 둡니다.' : '스텝과 CFG는 입력칸의 값을 사용합니다.');
});

$('#creatorCharacterAppearanceToggle')?.addEventListener('change', async event => {
  const enabled = event.target.checked;
  if ($('#creatorCharacterAppearanceInput')) $('#creatorCharacterAppearanceInput').checked = enabled;
  syncCreatorCharacterAppearance();
  await queueCreatorSettingsSave({ creatorUseCharacterAppearance: enabled });
  showToast(enabled ? '단부루 외형 자동을 켰습니다. 캐릭터 이름을 찾아 머리·눈·의상을 붙입니다.' : '단부루 외형 자동을 껐습니다.');
});

$('#creatorFcdbAppearanceToggle')?.addEventListener('change', async event => {
  const enabled = event.target.checked === true;
  syncCreatorFcdbAppearance();
  await queueCreatorSettingsSave({ creatorFcdbAppearance: enabled });
  showToast(enabled ? 'fcdb 로컬 DB 로 외형을 보강합니다. 인터넷이 없어도 동작합니다.' : '단부루 API 결과만 사용합니다.');
});

$('#creatorBooruAutocompleteToggle')?.addEventListener('change', async event => {
  const enabled = event.target.checked === true;
  if (!enabled && creatorBooruAcCtrl) creatorBooruAcCtrl.close();
  await queueCreatorSettingsSave({ creatorBooruAutocomplete: enabled }, { affectConversion: false });
  showToast(enabled ? 'Danbooru 태그 자동완성을 켰습니다.' : 'Danbooru 태그 자동완성을 껐습니다.');
});

$('#creatorBooruDbUpdateBtn')?.addEventListener('click', async event => {
  const btn = event.currentTarget;
  if (!btn || btn.disabled || !window.gemma?.booruDb?.update) return;
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'DB 받는 중...';
  try {
    const res = await window.gemma.booruDb.update({ force: false });
    if (!res || res.ok === false) {
      showToast(`태그 DB 업데이트 실패: ${res?.error || '네트워크 오류'}`);
      btn.textContent = prevText;
      return;
    }
    renderBooruDbStatusButton(res, { ok: true, updateAvailable: false });
    if (res.alreadyLatest) {
      showToast(`이미 최신 Danbooru 태그 DB (${Number(res.rowCount || 0).toLocaleString('ko-KR')}개 · ${res.versionDate || '최신'})입니다.`);
    } else {
      showToast(`Danbooru 태그 DB 업데이트 완료 (${Number(res.rowCount || 0).toLocaleString('ko-KR')}개 · ${res.versionDate || ''})`);
    }
  } catch (error) {
    btn.textContent = prevText;
    showToast(`태그 DB 업데이트 실패: ${error?.message || error}`);
  } finally {
    btn.disabled = false;
  }
});

// Creator content-rating selector: applies immediately from the actionbar.
$('#creatorSafetyLevelSelect').addEventListener('change', async event => {
  const level = event.target.value;
  $('#creatorSafetyLevelInput').value = level;
  const chatSafety = document.getElementById('chatSafetyLevel');
  if (chatSafety) chatSafety.value = level;
  const savePromise = queueCreatorSettingsSave({ creatorSafetyLevel: level });
  const labels = { sfw: '전체이용가', mild: '약한 노출', nsfw: '성인', explicit: '노골적' };
  showToast(`콘텐츠 수위를 "${labels[level] || level}"(으)로 설정했습니다.`);
  await savePromise;
});

// Prompt-fidelity selector: how much creative liberty the rewriter may take.
$('#creatorFidelityLevelSelect').addEventListener('change', async event => {
  const level = event.target.value;
  $('#creatorFidelityLevelInput').value = level;
  const chatFidelity = document.getElementById('chatFidelityLevel');
  if (chatFidelity) chatFidelity.value = level;
  const savePromise = queueCreatorSettingsSave({ creatorFidelityLevel: level });
  const labels = { strict: '설명에 충실', balanced: '균형', creative: '창작 확장' };
  showToast(`프롬프트 변환을 "${labels[level] || level}"(으)로 설정했습니다.`);
  await savePromise;
});
const chatPromptMode = document.getElementById('chatPromptMode');
const chatPromptKind = document.getElementById('chatPromptKind');
const chatPromptMethod = document.getElementById('chatPromptMethod');
if (chatPromptMode) {
  chatPromptMode.checked = localStorage.getItem('gemma-studio-chat-prompt-mode') === '1';
  chatPromptMode.addEventListener('change', () => {
    localStorage.setItem('gemma-studio-chat-prompt-mode', chatPromptMode.checked ? '1' : '0');
    elements.prompt.placeholder = chatPromptMode.checked
      ? '장면만 입력하면 선택한 모델용 프롬프트로 변환합니다.'
      : 'DGX 모델에게 메시지 보내기';
  });
  if (chatPromptMode.checked) elements.prompt.placeholder = '장면만 입력하면 선택한 모델용 프롬프트로 변환합니다.';
}
if (chatPromptKind) {
  const savedKind = localStorage.getItem('gemma-studio-chat-prompt-kind');
  if (['real', 'anima', 'qwen', 'moss', 'ming', 'video'].includes(savedKind)) chatPromptKind.value = savedKind;
  chatPromptKind.addEventListener('change', () => localStorage.setItem('gemma-studio-chat-prompt-kind', chatPromptKind.value));
}
if (chatPromptMethod) {
  const savedMethod = localStorage.getItem('gemma-studio-chat-prompt-method');
  if (savedMethod === 'vision' || savedMethod === 'tagger') chatPromptMethod.value = savedMethod;
  chatPromptMethod.addEventListener('change', () => localStorage.setItem('gemma-studio-chat-prompt-method', chatPromptMethod.value));
}
document.getElementById('chatSafetyLevel')?.addEventListener('change', async event => {
  const level = event.target.value;
  $('#creatorSafetyLevelInput').value = level;
  $('#creatorSafetyLevelSelect').value = level;
  await queueCreatorSettingsSave({ creatorSafetyLevel: level });
});
document.getElementById('chatFidelityLevel')?.addEventListener('change', async event => {
  const level = event.target.value;
  $('#creatorFidelityLevelInput').value = level;
  $('#creatorFidelityLevelSelect').value = level;
  await queueCreatorSettingsSave({ creatorFidelityLevel: level });
});
$$('input[name="themePreference"]').forEach(input => input.addEventListener('change', event => {
  applyThemePreference(event.target.value);
}));
systemThemeQuery.addEventListener('change', () => {
  if (themePreference === 'system') applyThemePreference('system', { persist: false });
});
document.addEventListener('click', event => {
  if (!event.target.closest('#modeMenu, #modeChip')) elements.modeMenu.hidden = true;
  if (!event.target.closest('#conversationMenu, #moreButton')) elements.conversationMenu.hidden = true;
  if (!event.target.closest('#threadContextMenu')) elements.threadContextMenu.hidden = true;
  if (!event.target.closest('#creatorResultContextMenu')) elements.creatorResultContextMenu.hidden = true;
});
document.addEventListener('keydown', event => {
  const comicShortcut = state.creatorOpen && state.creatorTab === 'comic' && event.ctrlKey && !event.altKey && !comicWorkflowBusy;
  if (comicShortcut && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) redoComicEdit(); else undoComicEdit();
    return;
  }
  if (comicShortcut && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    redoComicEdit();
    return;
  }
  if (event.ctrlKey && event.key.toLowerCase() === 'n') { event.preventDefault(); createConversation(); }
  if (event.key === 'Escape') elements.threadContextMenu.hidden = true;
  if (event.key === 'Escape') elements.creatorResultContextMenu.hidden = true;
  if (event.key === 'Escape' && !elements.creatorLightbox.hidden) { closeCreatorLightbox(); return; }
  if (event.key === 'Escape' && state.busy) stopGeneration();
  else if (event.key === 'Escape' && (state.creatorGenerating || creatorRandomRun)) cancelCreatorWithRandomRun();
});

const composerObserver = new ResizeObserver(syncComposerOffset);
composerObserver.observe(elements.composerWrap);
window.addEventListener('resize', syncComposerOffset);

window.gemma.onBackendStatus(applyBackendStatus);
window.gemma.onModelsStatus(applyModelsStatus);
window.gemma.onCreatorStatus(applyCreatorStatus);
window.gemma.onComicDirectorStatus(applyComicDirectorStatus);
window.gemma.onCreatorGeneration(applyCreatorGeneration);
window.gemma.onBackendLog(lines => {
  state.backend.logs = [...(state.backend.logs || []), ...(lines || [])].slice(-500);
  elements.logOutput.textContent = state.backend.logs.join('\n') || '로그가 없습니다.';
  elements.logOutput.scrollTop = elements.logOutput.scrollHeight;
});
window.gemma.onAssistantPhase(({ requestId, text }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  message.phase = text;
  scheduleStreamRender();
});
window.gemma.onAssistantSources(({ requestId, sources }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  message.sources = sources || [];
});
window.gemma.onAssistantReasoning(({ requestId, text }) => {
  const message = requestedMessage(requestId);
  if (message) message.reasoning += text;
});
window.gemma.onAssistantChunk(({ requestId, text }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  if (message.creatorClaimBlocked) return;
  message.content += text;
  if (!message.media && !message.generation && fakeCreatorClaim(message.content)) {
    message.creatorClaimBlocked = true;
    message.content = '실제 Creator 생성 작업이 시작되지 않았습니다. 생성 실행 카드가 없는 답변은 작업 상태가 아닙니다.';
  }
  scheduleStreamRender();
});
window.gemma.onAssistantDone(({ requestId }) => {
  if (String(requestId) === state.requestId) finishRequest();
});
window.gemma.onAssistantError(({ requestId, error }) => {
  if (String(requestId) === state.requestId) finishWithError(error);
});
window.gemma.onAgentPhase(({ requestId, text }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  message.phase = text;
  scheduleStreamRender();
});
window.gemma.onAgentTool(({ requestId, status, tool, summary, result }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  message.toolSteps ||= [];
  if (status === 'running') message.toolSteps.push({ tool, summary, status });
  else {
    const item = [...message.toolSteps].reverse().find(step => step.tool === tool && step.status === 'running');
    if (item) Object.assign(item, { status, result: String(result || '').slice(0, 1800) });
    else message.toolSteps.push({ tool, summary, status, result: String(result || '').slice(0, 1800) });
  }
  renderAll();
});
window.gemma.onAgentAttachments(() => {});
window.gemma.onAgentDone(({ requestId, message: content }) => {
  const message = requestedMessage(requestId);
  if (!message) return;
  message.content = String(content || '작업을 마쳤습니다.');
  finishRequest();
});
window.gemma.onAgentError(({ requestId, error }) => {
  if (String(requestId) === state.requestId) finishWithError(error);
});

async function initialize() {
  const layoutTest = layoutTestMode;
  applyThemePreference(themePreference, { persist: false });
  window.__gemmaDetectCreatorCommand = detectCreatorCommand;
  window.__gemmaCreatorRoutingCandidate = (input, contextKind = '') => creatorRoutingCandidate(input, contextKind ? { creatorKind: contextKind, messages: [] } : null);
  window.__gemmaDetectImageSearchCommand = detectImageSearchCommand;
  // 진단용 훅: 생성 엔진을 띄우지 않고도 변환 결과 패널을 검증할 수 있습니다.
  window.__gemmaRecordPromptConversion = recordPromptConversion;
  window.__gemmaRenderPromptInspector = renderPromptInspector;
  window.__gemmaPromptConversions = () => JSON.parse(JSON.stringify(state.promptConversions || {}));
  await loadConversations();
  restoreCreatorForm();
  if (!layoutTest) await importOriginalCreatorState();
  await loadCreatorAnimaLoras();
  setCreatorTab('video');
  window.__gemmaStartedFresh = activeConversation()?.title === '새 대화' && activeConversation()?.messages?.length === 0;
  if (layoutTest) {
    window.__gemmaSummarizeTitle = summarizePromptForTitle;
    const longAnswer = Array.from({ length: 18 }, (_, index) =>
      `## 긴 답변 섹션 ${index + 1}\n\n이 문단은 답변이 화면보다 훨씬 길어졌을 때 입력창이 창 하단에 고정되고, 사용자가 이전 내용을 자유롭게 읽을 수 있는지 검증합니다. 자동 스크롤은 맨 아래에 있을 때만 이어져야 하며 사용자가 위로 이동하면 현재 위치를 존중해야 합니다.`
    ).join('\n\n');
    const testConversation = {
      id: 'layout-test',
      title: '긴 답변 레이아웃 테스트',
      mode: 'assistant',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        { id: 'layout-user', role: 'user', content: '아주 긴 답변을 작성해줘.', createdAt: Date.now() },
        { id: 'layout-assistant', role: 'assistant', content: longAnswer, reasoning: '', sources: [], pending: false, createdAt: Date.now() },
        {
          id: 'layout-image-search', role: 'assistant', content: '**서울 야경** 이미지 검색 결과입니다.', reasoning: '', sources: [], pending: false, createdAt: Date.now(),
          imageSearch: {
            query: '서울 야경', provider: 'DuckDuckGo', safeSearch: 'off',
            results: Array.from({ length: 6 }, (_, index) => ({
              id: `layout-image-${index}`, title: `서울 야경 참고 이미지 ${index + 1}`, source: index % 2 ? 'example.net' : 'example.com',
              pageUrl: `https://example.com/image-${index + 1}`, thumbnailUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL+WQAAAABJRU5ErkJggg==',
              width: 1200 + index * 80, height: 800
            }))
          }
        }
      ]
    };
    state.conversations = [testConversation];
    state.activeId = testConversation.id;
    state.busy = true;
    window.__gemmaLayoutTestAppendChunk = () => {
      const assistant = testConversation.messages.find(message => message.id === 'layout-assistant');
      state.requestConversationId = testConversation.id;
      state.requestMessageId = assistant.id;
      assistant.content += '\n\n## 새로 도착한 스트리밍 청크\n\n사용자가 위 내용을 읽는 동안 이 문장이 추가되어도 스크롤 위치는 움직이지 않아야 합니다.';
      updateStreamingMessage();
    };
  }
  renderAll();
  state.appInfo = await window.gemma.getAppInfo();
  if (window.HeaderReleaseHub?.init) {
    window.HeaderReleaseHub.init({
      appInfo: state.appInfo,
      openExternal: url => window.gemma?.openExternal?.(url),
      copyText: text => window.gemma?.copyPromptText?.(text),
      showToast
    });
  }
  state.settings = await window.gemma.getSettings();
  const initSafety = ['sfw', 'mild', 'nsfw', 'explicit'].includes(state.settings?.creatorSafetyLevel) ? state.settings.creatorSafetyLevel : 'sfw';
  const initFidelity = ['strict', 'balanced', 'creative'].includes(state.settings?.creatorFidelityLevel) ? state.settings.creatorFidelityLevel : 'balanced';
  const initTranslate = state.settings?.creatorPromptTranslate !== false;
  if ($('#creatorPromptTranslateToggle')) $('#creatorPromptTranslateToggle').checked = initTranslate;
  if ($('#creatorPromptTranslateInput')) $('#creatorPromptTranslateInput').checked = initTranslate;
  if ($('#creatorSafetyLevelSelect')) $('#creatorSafetyLevelSelect').value = initSafety;
  if ($('#creatorSafetyLevelInput')) $('#creatorSafetyLevelInput').value = initSafety;
  if ($('#chatSafetyLevel')) $('#chatSafetyLevel').value = initSafety;
  if ($('#creatorFidelityLevelSelect')) $('#creatorFidelityLevelSelect').value = initFidelity;
  if ($('#creatorFidelityLevelInput')) $('#creatorFidelityLevelInput').value = initFidelity;
  if ($('#chatFidelityLevel')) $('#chatFidelityLevel').value = initFidelity;
  if ($('#creatorBooruAutocompleteToggle')) $('#creatorBooruAutocompleteToggle').checked = state.settings?.creatorBooruAutocomplete !== false;
  if (!creatorBooruAcCtrl && window.BooruAutoComplete && window.gemma?.booruDb?.search) {
    creatorBooruAcCtrl = window.BooruAutoComplete.init({
      search: (q, opts) => window.gemma.booruDb.search(q, opts),
      listWildcards: () => window.gemma?.wildcards?.list?.(),
      isEnabled: () => state.settings?.creatorBooruAutocomplete !== false,
      getKind: field => {
        const id = String(field?.id || '');
        if (id.includes('Anima')) return 'anima';
        if (id.includes('Moss')) return 'moss';
        if (id.includes('Qwen')) return 'qwen';
        if (id.includes('Ming')) return 'ming';
        if (id.includes('Real') || id.includes('fine')) return 'real';
        return 'anima';
      },
      fieldIds: [
        'creatorAnimaPrompt', 'creatorAnimaImagePrompt', 'creatorAnimaNegative',
        'creatorAnimaFixedTags', 'creatorAnimaRandomNegative', 'creatorAnimaRsCommon',
        'creatorMossPrompt', 'creatorMossNegative', 'creatorMossRsCommon',
        'creatorRealPrompt', 'fineNegativePrompt',
        'creatorQwenPrompt', 'creatorQwenNegative',
        'creatorMingPrompt', 'creatorMingNegative'
      ]
    });
  }
  if (window.GemmaPromptToolbar && window.gemma?.promptFavorites && window.gemma?.wildcards) {
    window.GemmaPromptToolbar.init({
      api: window.gemma,
      showToast,
      onWildcardsChanged: () => creatorBooruAcCtrl?.refreshWildcards?.(),
      getSourceForField: (fieldId, textarea) => {
        const slotId = typeof creatorConversionSlotId === 'function'
          ? creatorConversionSlotId(creatorPromptFieldKind(fieldId) || state.creatorTab)
          : fieldId;
        const rec = (slotId && state.promptConversionSlots?.[slotId]) || state.promptConversions?.[creatorPromptFieldKind(fieldId)] || null;
        const anchor = textarea?.closest?.('label') || textarea?.parentElement;
        const keepBox = anchor?.querySelector?.('textarea.creator-source-keep-text');
        const keepText = String(keepBox?.value || '').trim();
        return keepText || String(rec?.source || '').trim();
      },
      applyLoadedFavorite: (cfg, textarea, item) => {
        if (!item?.source) return;
        const slotId = typeof creatorConversionSlotId === 'function' ? creatorConversionSlotId(cfg.kind) : cfg.id;
        if (slotId && state.promptConversionSlots?.[slotId]) {
          state.promptConversionSlots[slotId].source = String(item.source || '');
          if (typeof savePromptConversionSlots === 'function') savePromptConversionSlots();
        }
        const anchor = textarea?.closest?.('label') || textarea?.parentElement;
        const keepBox = anchor?.querySelector?.('textarea.creator-source-keep-text');
        if (keepBox) keepBox.value = String(item.source || '');
      }
    });
  }
  if (window.gemma?.booruDb?.status) {
    window.gemma.booruDb.status().then(info => {
      renderBooruDbStatusButton(info, null);
      if (window.gemma?.booruDb?.checkUpdate) {
        window.gemma.booruDb.checkUpdate().then(chk => renderBooruDbStatusButton(info, chk)).catch(() => {});
      }
    }).catch(() => {});
  }
  if ($('#creatorConvertedNegativeToggle')) $('#creatorConvertedNegativeToggle').checked = creatorUsesConvertedNegative();
  syncCreatorSamplerRecommend();
  renderCreatorFeatureTests();
  syncCreatorCharacterAppearance();
  syncCreatorFcdbAppearance();
  state.workspacePath = (await window.gemma.getWorkspace()).path || '';
  updateModeUi();
  applyModelsStatus(await window.gemma.getModelsStatus());
  applyCreatorStatus(await window.gemma.getCreatorStatus());
  applyBackendStatus(await window.gemma.getBackendStatus());
  renderPromptInspector();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  syncComposerOffset();
  renderAttachmentStrip();
  elements.prompt.focus();
  mountCreatorEstimates();
  if (window.GemmaStyleDnaFactory && window.gemma?.styleDna) {
    window.GemmaStyleDna = window.GemmaStyleDnaFactory.createStyleDnaController({
      api: window.gemma.styleDna,
      showToast,
      getContext: () => {
        const tab = state.creatorTab;
        if (tab === 'anima') {
          const mode = creatorInputValue('creatorAnimaMode') || 'text';
          const useSnapRef = mode === 'text' && creatorChecked('creatorAnimaUseSnapRef');
          const useRsSampler = mode !== 'image' && mode !== 'nude' && creatorChecked('creatorAnimaUseRsSampler');
          return {
            kind: 'anima',
            modelName: creatorModelSelection.anima || '',
            mode: mode === 'random' ? 'text' : mode,
            presetMode: mode === 'random' ? 'random' : '',
            randomMode: mode === 'random',
            useSnapRef,
            useRsSampler,
            basePrompt: mode === 'random' ? currentAnimaRandomPrompt() : creatorInputValue(mode === 'image' ? 'creatorAnimaImagePrompt' : mode === 'nude' ? 'creatorAnimaNudePrompt' : 'creatorAnimaPrompt'),
            negativePrompt: creatorInputValue(mode === 'random' ? 'creatorAnimaRandomNegative' : 'creatorAnimaNegative')
          };
        }
        if (tab === 'moss') {
          const mode = creatorInputValue('creatorMossMode') || 'text';
          const useSnapRef = mode === 'text' && creatorChecked('creatorMossUseSnapRef');
          const useRsSampler = mode === 'text' && !useSnapRef && creatorChecked('creatorMossUseRsSampler');
          return {
            kind: 'moss',
            modelName: creatorModelSelection.moss || '',
            mode,
            useSnapRef,
            useRsSampler,
            basePrompt: creatorInputValue('creatorMossPrompt'),
            negativePrompt: creatorInputValue('creatorMossNegative')
          };
        }
        return { kind: tab, modelName: creatorModelSelection[tab] || '', mode: 'text', basePrompt: '', negativePrompt: '' };
      }
    });
    window.GemmaStyleDna.init({ tab: state.creatorTab }).catch(() => {});
    for (const toggleId of ['creatorAnimaUseSnapRef', 'creatorAnimaUseRsSampler', 'creatorAnimaSnapRefMode', 'creatorMossUseSnapRef', 'creatorMossUseRsSampler']) {
      document.getElementById(toggleId)?.addEventListener('change', () => {
        window.GemmaStyleDna?.onContextChanged?.({ preserveFocus: true });
      });
    }
  }
  window.__gemmaUiReady = true;
}

initialize().catch(error => showToast(`초기화 실패: ${error.message}`));

for (const id of ['creatorRealSampler','creatorRealSteps','creatorRealScheduler']) document.getElementById(id).addEventListener('change', () => syncCreatorImageModeFields('real'));
document.getElementById('creatorRealRecommended').addEventListener('click', () => {
  document.getElementById('creatorRealSampler').value = 'euler';
  document.getElementById('creatorRealScheduler').value = 'simple';
  document.getElementById('creatorRealSteps').value = '8';
  syncCreatorImageModeFields('real');
  saveCreatorForm();
});

function syncQwenNoctQUi() {
  const qwenModelInfo = window.ModelPresets?.resolveModelKey?.('qwen', creatorModelSelection.qwen);
  const isNoctQ = qwenModelInfo?.baseModelKey === 'qwen:noctq';
  if ($('#creatorQwenCfgField')) $('#creatorQwenCfgField').hidden = !isNoctQ;
  if ($('#creatorQwenNegativeField')) $('#creatorQwenNegativeField').hidden = !isNoctQ;
  if (isNoctQ && $('#creatorQwenCfg') && Number($('#creatorQwenCfg').value) <= 1) $('#creatorQwenCfg').value = '3';
  const qwenSamplerNote = document.getElementById('creatorQwenSamplerNote');
  if (qwenSamplerNote) {
    qwenSamplerNote.textContent = isNoctQ
      ? 'Noct-Q V3/V4 파생 권장 25스텝 · CFG 3 · Simple · 네거티브 프롬프트 활성 (CFG 1은 고속 모드).'
      : 'Comfy-Org 공식 템플릿 추천 25스텝 · Simple · CFG 1 (제작자 정밀 권장 40스텝).';
  }
  if (state.creatorTab === 'qwen') syncCreatorSamplerRecommend();
}

function syncQwenFields() {
  $('#creatorQwenSourceName').textContent = (state.creatorQwenSourceImage || '선택 안 됨').split(/[\\/]/).pop();
  const editing = creatorInputValue('creatorQwenMode') === 'image';
  $('#creatorQwenSourceRow').hidden = !editing;
  const composite = creatorInputValue('creatorQwenMode') === 'composite';
  $('#creatorQwenComposite').hidden = !composite;
  $('#creatorQwenSize').disabled = editing || composite;
  syncQwenNoctQUi();
  renderQwenComposite();
  syncCreatorSourcePreviews();
  syncQwenReadiness();
  syncMossReadiness();
  if (state.creatorTab === 'qwen') syncCreatorSamplerRecommend();
}
$('#creatorQwenMode').addEventListener('change', syncQwenFields);
$('#creatorPickQwenImageButton').addEventListener('click', async () => {
  try {
    const selected = await window.gemma.pickCreatorImage();
    if (!selected) return;
    state.creatorQwenSourceImage = selected;
    saveCreatorForm();
    syncQwenFields();
  } catch (error) { showToast(error.message); }
});

function qwenMissingFeatures() {
  const required = ['qwen'];
  return required.filter(id => {
    const feature = state.models.features?.find(item => item.id === id);
    return feature ? !feature.ready : id === 'qwen' ? !state.creator.capabilities?.qwen : true;
  });
}
function syncQwenReadiness() {
  const missing = qwenMissingFeatures();
  const downloading = ['downloading','verifying'].includes(state.models.state);
  const labels = {qwen:'Image 2.1 기본 모델'};
  $('#creatorQwenReadiness').textContent = missing.length
    ? `${missing.map(id => labels[id]).join(' · ')} 필요${downloading ? ` · 다운로드 ${Math.round(state.models.percent || 0)}%` : deploymentUi ? ' · 모델 관리에서 다운로드하세요.' : ' · 선택한 모델의 설치 상태를 확인하세요.'}`
    : state.creator.qwenSupported === false ? 'Qwen 2.1 지원 엔진 업데이트가 필요합니다.' : '선택한 작업의 모델 준비 완료';
  if (state.creatorTab !== 'qwen') return;
  elements.creatorGenerateButton.disabled = state.creatorGenerating || ['starting','stopping'].includes(state.creator.state) || (!deploymentUi && missing.length > 0);
  syncCreatorGenerateButtonVisual({
    label: state.creatorGenerating ? '생성 중' : (missing.length && deploymentUi ? '모델 준비하기' : '생성하기'),
    glyph: state.creatorGenerating ? '✦' : (missing.length && deploymentUi ? '↓' : '✦'),
    generating: state.creatorGenerating
  });
  elements.creatorGenerateButton.title = $('#creatorQwenReadiness').textContent;
}
async function openQwenModelSetup() {
  if (!deploymentUi) return;
  await openSettings();
  const required = new Set(qwenMissingFeatures());
  $$('#modelFeatureList input:not(:disabled)').forEach(input => { input.checked = required.has(input.value); });
  $('#modelDownloadSection').scrollIntoView({behavior:'smooth', block:'center'});
}
$('#creatorQwenSetup').addEventListener('click', openQwenModelSetup);
$('#creatorClearQwenImageButton').addEventListener('click', () => {
  state.creatorQwenSourceImage = ''; syncQwenFields(); saveCreatorForm();
});
$('#creatorQwenSourcePreview img').addEventListener('click', event => {
  if (state.creatorQwenSourceImage && !event.target.hidden) openCreatorLightbox({url:event.target.src, name:$('#creatorQwenSourceName').textContent, isVideo:false});
});

function addQwenCompositeImages(paths) {
  const combined = [...new Set([...(state.creatorQwenCompositeImages || []), ...paths])];
  if (combined.length > 4) { showToast('합성 이미지는 최대 4장까지 선택할 수 있습니다.'); return 0; }
  const added = combined.length - (state.creatorQwenCompositeImages || []).length;
  state.creatorQwenCompositeImages = combined;
  syncQwenFields(); saveCreatorForm();
  return added;
}
function renderQwenComposite() {
  const list = $('#creatorQwenCompositeList');
  list.replaceChildren();
  (state.creatorQwenCompositeImages || []).forEach((file, index) => {
    const card = document.createElement('div');
    card.className = 'qwen-composite-card'; card.draggable = true; card.dataset.qwenIndex = index;
    card.tabIndex = 0; card.title = '드래그로 순서 변경 · Alt+방향키로 이동';
    card.ondragstart = event => {
      qwenDraggedIndex = index;
      event.dataTransfer.setData('application/x-gemma-qwen-order', String(index));
      event.dataTransfer.effectAllowed = 'move'; card.classList.add('qwen-dragging');
    };
    card.ondragend = clearQwenDrag;
    card.ondragover = event => {
      if (qwenDraggedIndex === null) return;
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move';
      $$('.qwen-insert-target').forEach(el => el.classList.remove('qwen-insert-target'));
      if (qwenDraggedIndex !== index) card.classList.add('qwen-insert-target');
    };
    card.ondragleave = event => { if (!card.contains(event.relatedTarget)) card.classList.remove('qwen-insert-target'); };
    card.ondrop = event => {
      if (qwenDraggedIndex === null) return;
      event.preventDefault(); event.stopPropagation();
      moveQwenCompositeImage(qwenDraggedIndex,index); clearQwenDrag();
    };
    card.onkeydown = event => {
      if (!event.altKey || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault(); const target = index + (['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1);
      moveQwenCompositeImage(index,target); $('#creatorQwenCompositeList').children[Math.max(0,Math.min(target,list.children.length-1))]?.focus();
    };
    const name = file.split(/[\\/]/).pop();
    const role = document.createElement('span'); role.className = 'qwen-image-role'; role.textContent = index === 0 ? '1번 · 기준' : `${index + 1}번 · 참고`;
    const label = document.createElement('strong'); label.textContent = name; label.title = name;
    const img = document.createElement('img'); img.draggable = false; img.alt = `${index + 1}번 합성 원본`;
    const normalized = file.replace(/\\/g, '/');
    const encoded = normalized.split('/').map((part,i) => i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)).join('/');
    img.src = 'file:///' + encoded;
    const error = document.createElement('small'); error.hidden = true; error.textContent = '이미지를 불러올 수 없습니다. 다시 선택하세요.';
    img.onerror = () => { img.hidden = true; error.hidden = false; };
    img.onclick = () => openCreatorLightbox({url:img.src,name,isVideo:false});
    const remove = document.createElement('button'); remove.textContent = '제거';
    remove.onclick = () => { state.creatorQwenCompositeImages.splice(index,1); syncQwenFields(); saveCreatorForm(); };
    card.append(role,img,label,error,remove); list.append(card);
  });
}
$('#creatorAddQwenImages').addEventListener('click', async () => {
  try { addQwenCompositeImages(await window.gemma.pickCreatorImages()); } catch(error) { showToast(error.message); }
});

let qwenDraggedIndex = null;
function clearQwenDrag() {
  qwenDraggedIndex = null;
  $$('.qwen-dragging, .qwen-insert-target').forEach(el => el.classList.remove('qwen-dragging','qwen-insert-target'));
}
function moveQwenCompositeImage(from,to) {
  const images = state.creatorQwenCompositeImages || [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= images.length || to >= images.length || from === to) return;
  const [item] = images.splice(from,1); images.splice(to,0,item);
  renderQwenComposite(); saveCreatorForm();
}
const qwenDropZone = $('#creatorQwenComposite');
qwenDropZone.addEventListener('dragenter', event => { if (hasDraggedFiles(event)) qwenDropZone.classList.add('creator-drop-active'); });
qwenDropZone.addEventListener('dragover', event => { if (hasDraggedFiles(event)) { event.preventDefault(); qwenDropZone.classList.add('creator-drop-active'); } });
qwenDropZone.addEventListener('dragleave', event => { if (!qwenDropZone.contains(event.relatedTarget)) qwenDropZone.classList.remove('creator-drop-active'); });
document.addEventListener('drop', () => qwenDropZone.classList.remove('creator-drop-active'));
window.addEventListener('blur', () => { qwenDropZone.classList.remove('creator-drop-active'); clearQwenDrag(); });

function qwenClothingPrompt(scope) {
  const targets = {
    upper: 'Replace only the upper-body garment worn by the person in <image1> with the upper-body garment shown in <image2>. Keep the lower-body clothing unchanged.',
    lower: 'Replace only the lower-body garment worn by the person in <image1> with the lower-body garment shown in <image2>. Keep the upper-body clothing unchanged.',
    outfit: 'Replace the clothing worn by the person in <image1> with the outfit shown in <image2>.'
  };
  if (!targets[scope]) throw new Error('의상 교체 범위를 선택해 주세요.');
  return targets[scope] + ' Use <image1> as the base image and <image2> only as a clothing reference. Transfer the garment design, cut, colors, patterns, and material from <image2>, fitting the clothing to the existing body and pose in <image1> with appropriate folds and occlusion. Preserve the person’s identity, face, hair, body proportions, pose, background, framing, and original rendering style from <image1>. Do not copy any person, mannequin, background, or pose from <image2>. Produce one edited image, not a side-by-side comparison.';
}
function qwenCompositePresetPrompt(preset) {
  const instructions = {
    'person-add': 'Add the person from <image2> naturally into the scene in <image1>. Preserve existing people and the scene in <image1>. Match scale, perspective, lighting and shadows; preserve the added person’s identity and clothing.',
    'person-replace': 'Replace the main person in <image1> with the person from <image2>, using their face, hair, identity and clothing. Keep the original pose, placement, background and composition of <image1>. Fit the replacement naturally to the scene.',
    pose: 'Change only the main person’s pose in <image1> to match the body posture, limb positions and head orientation in <image2>. Preserve the identity, face, hair, clothing, body proportions, background and rendering style of <image1>. Adapt clothing folds and occlusion naturally to the new pose with anatomically coherent limbs. Do not copy the person, clothing or background from <image2>.',
    expression: 'Change only the main person’s facial expression in <image1> to match the expression in <image2>. Preserve the facial identity, age, facial proportions, hair, head orientation, body pose, clothing, background and rendering style of <image1>. Use <image2> only for expression cues, not facial identity.',
    hair: 'Replace only the main person’s hairstyle and hair color in <image1> with the hairstyle and hair color from <image2>. Fit the hair naturally to the existing head orientation and lighting. Preserve the face, identity, expression, body pose, clothing, background and rendering style of <image1>. Do not copy the face or accessories from <image2>.',
    background: 'Replace only the background of <image1> with the setting from <image2>. Preserve the foreground subject’s identity, clothing, pose, size and placement in <image1>. Match lighting and perspective. Do not import people from <image2>.',
    object: 'Add the main object from <image2> naturally into <image1>. Preserve the existing people, background and composition of <image1>. Match object scale, perspective, lighting, shadows and occlusion. Do not copy the background of <image2>.',
    style: 'Apply only the visual style, palette and texture of <image2> to <image1>. Preserve the subjects, identities, poses, objects, background layout and composition of <image1>. Do not import subjects or objects from <image2>.'
  };
  if (!instructions[preset]) throw new Error('합성 프리셋을 선택해 주세요.');
  return 'Use <image1> as the base image and <image2> only as a reference. ' + instructions[preset] + ' Keep the aspect ratio and framing of <image1>. Produce one edited image, not a side-by-side comparison.';
}
function applyQwenCompositePreset(preset) {
  $('#creatorQwenClothingOptions').hidden = preset !== 'clothing';
  $$('.qwen-presets button').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.qwenPreset || 'clothing') === preset)));
  if ((state.creatorQwenCompositeImages || []).length !== 2) return showToast('프리셋은 1번 기준 + 2번 참고, 총 2장으로 사용하세요.');
  $('#creatorQwenPrompt').value = preset === 'clothing'
    ? qwenClothingPrompt(creatorInputValue('creatorQwenClothingScope')) : qwenCompositePresetPrompt(preset);
  saveCreatorForm(); $('#creatorQwenPrompt').focus();
  showToast('1번 기준으로 지시를 적용했습니다. 아래 프롬프트를 수정할 수 있습니다.');
}
$('#creatorQwenClothingPrompt').addEventListener('click', () => applyQwenCompositePreset('clothing'));
$('#creatorQwenClothingScope').addEventListener('change', () => applyQwenCompositePreset('clothing'));
$('#creatorQwenPrompt').addEventListener('input', () => {
  $$('.qwen-presets button').forEach(button => button.setAttribute('aria-pressed', 'false'));
});
$$('[data-qwen-preset]').forEach(button => button.addEventListener('click', () => applyQwenCompositePreset(button.dataset.qwenPreset)));

function chooseChatImageModel(command) {
  const dialog = $('#imageModelDialog');
  if (dialog.open) return Promise.resolve(null);
  dialog.returnValue = '';
  $('#imageModelDialogTitle').textContent = command.promptExtraction ? '프롬프트 대상 모델' : '이미지 모델 선택';
  $('#promptVideoModelChoice').hidden = !command.promptExtraction;
  $('#promptAnalysisMethodField').hidden = !command.promptExtraction;
  $('#promptAnalysisMethod').value = 'tagger';
  $('#imageModelDialogDescription').textContent = command.promptExtraction ? '어떤 모델에 사용할 프롬프트를 만들까요? 결과는 채팅에 표시됩니다.' : command.edit ? '첨부한 이미지 편집에 사용할 모델을 선택하세요.' : '이번 이미지 생성에 사용할 모델을 선택하세요.';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      const selected = dialog.returnValue;
      resolve((command.promptExtraction ? ['real','anima','qwen','moss','ming','video'] : ['real','anima','qwen','moss','ming']).includes(selected) ? selected : null);
      if (!selected) elements.prompt.focus();
    }, {once:true});
    dialog.showModal();
    dialog.querySelector(`button[value="${['real','anima','qwen','moss','ming'].includes(command.kind) ? command.kind : 'qwen'}"]`).focus();
  });
}

function syncMossReadiness() {
  const label = document.getElementById('creatorMossReadiness');
  const activeKey = typeof mossActiveModelKey === 'function' ? mossActiveModelKey() : 'sft_int8';
  const selectedName = String(creatorModelSelection.moss || '').trim();
  const models = creatorModelChoicesCache?.moss?.models || [];
  const selectedInstalled = !selectedName || models.some(m => String(m?.name || '').toLowerCase() === selectedName.toLowerCase());
  let text = 'MOSS SFT 모델 설치 필요';
  if (state.creator.mossSupported === false) {
    text = 'MOSS 지원 엔진 업데이트 필요';
  } else if (state.creator.capabilities?.moss) {
    if (activeKey === 'yume_int8' || activeKey === 'moss:yume_int8') {
      text = selectedInstalled ? 'MossYume v0.2 INT8 · 준비됨' : 'MossYume 모델 미설치 (SFT/Base 사용 가능)';
    } else if (activeKey === 'base_int8' || activeKey === 'moss:base_int8') {
      text = 'MOSS-Image Base INT8 · 준비됨';
    } else {
      text = 'MOSS-Image SFT INT8 · 준비됨';
    }
  }
  if (label) label.textContent = text;
  if (state.creatorTab === 'moss' && state.creator.mossSupported === false) elements.creatorGenerateButton.disabled = true;
}
document.getElementById('creatorMossSetup').addEventListener('click', async () => {
  if (!deploymentUi) return;
  await openSettings();
  $$('#modelFeatureList input:not(:disabled)').forEach(input => { input.checked = input.value === 'moss'; });
  $('#modelDownloadSection').scrollIntoView({behavior:'smooth', block:'center'});
});

function syncMossFields() {
 const mode=creatorInputValue('creatorMossMode');
 $('#creatorMossImageFields').hidden=mode==='text';
 $('#creatorMossSourceName').textContent=(state.creatorMossSourceImage || '선택 안 됨').split(/[\\/]/).pop();
 $('#creatorMossDenoiseValue').textContent=creatorInputValue('creatorMossDenoise');
 syncCreatorSourcePreviews(); window.MossInpaint.render(mode==='inpaint');
 if (typeof syncMossModeCheckpoint === 'function') syncMossModeCheckpoint({ notify: false });
 if (state.creatorTab === 'moss' && typeof syncCreatorSamplerRecommend === 'function') syncCreatorSamplerRecommend();
 renderCreatorMossFeatureTests();
}
$('#creatorMossMode').addEventListener('change',syncMossFields);
$('#creatorMossDenoise').addEventListener('input',syncMossFields);
$('#creatorPickMossImageButton').addEventListener('click',async()=>{try {const selected=await window.gemma.pickCreatorImage();if(selected){state.creatorMossSourceImage=selected;syncMossFields();saveCreatorForm();}}catch(error){showToast(error.message);}});
$('#creatorClearMossImageButton').addEventListener('click',()=>{state.creatorMossSourceImage='';syncMossFields();saveCreatorForm();});
$('#creatorMossSourcePreview img').addEventListener('click',event=>{if(state.creatorMossSourceImage&&!event.target.hidden)openCreatorLightbox({url:event.target.src,name:$('#creatorMossSourceName').textContent,isVideo:false});});
$('#creatorMossResetSettings').addEventListener('click',()=>{
  const target = window.ModelPresets?.resolveTarget?.(creatorPresetContext('moss'));
  const defs = target?.defaults || { steps: 50, cfg: 3, sampler: 'euler', scheduler: 'sgm_uniform', shift: 5, slg: true, denoise: 0.55 };
  $('#creatorMossSteps').value = defs.steps ?? 50;
  $('#creatorMossCfg').value = defs.cfg ?? 3;
  $('#creatorMossShift').value = defs.shift ?? 5;
  $('#creatorMossSampler').value = defs.sampler || 'euler';
  $('#creatorMossScheduler').value = defs.scheduler || 'sgm_uniform';
  $('#creatorMossDenoise').value = defs.denoise ?? 0.55;
  $('#creatorMossSlg').checked = defs.slg !== false;
  syncMossFields();
  saveCreatorForm();
});

let lastCreatorMingMode = 'text';

function syncMingReadiness() {
  const label = document.getElementById('creatorMingReadiness');
  const mode = creatorInputValue('creatorMingMode') || 'text';
  const baseReady = Boolean(state.creator.capabilities?.ming);
  const engineOk = state.creator.mingSupported !== false;
  const layerReady = Boolean(state.creator.mingLayerReady);
  const downloading = ['downloading', 'verifying'].includes(state.models.state);
  let text = 'Ming-Image 0.2 Design INT8 · 준비됨';
  if (!engineOk) text = 'Ming-Image 지원 ComfyUI 구성요소(TextEncodeMingImageEdit)가 필요합니다.';
  else if (!baseReady) text = downloading ? `Ming-Image 0.2 Design 모델 다운로드 ${Math.round(state.models.percent || 0)}%` : (deploymentUi ? 'Ming-Image 0.2 Design 기본 모델 필요 · 모델 관리에서 다운로드하세요.' : 'Ming-Image 0.2 Design 모델 파일 설치 필요');
  else if (mode === 'layer' && !layerReady) text = 'Design Layer 선택 모델(ming_image_0.2_design_layer_int8_convrot) 미설치 · T2I/Edit는 정상 사용 가능';
  else if (mode === 'layer') text = 'Ming-Image 0.2 Design Layer INT8 (실험) · 준비됨';
  if (label) label.textContent = text;
  if (state.creatorTab === 'ming') {
    const missing = !baseReady || (mode === 'layer' && !layerReady);
    elements.creatorGenerateButton.disabled = state.creatorGenerating || !engineOk || ['starting', 'stopping'].includes(state.creator.state) || (!deploymentUi && missing);
    syncCreatorGenerateButtonVisual({
      label: state.creatorGenerating ? '생성 중' : (missing && deploymentUi ? '모델 준비하기' : '생성하기'),
      glyph: state.creatorGenerating ? '✦' : (missing && deploymentUi ? '↓' : '✦'),
      generating: state.creatorGenerating
    });
    elements.creatorGenerateButton.title = text;
  }
}

async function openMingModelSetup() {
  if (!deploymentUi) return;
  await openSettings();
  const mode = creatorInputValue('creatorMingMode') || 'text';
  const targetId = mode === 'layer' && !state.creator.mingLayerReady ? 'ming-layer' : 'ming';
  $$('#modelFeatureList input:not(:disabled)').forEach(input => { input.checked = input.value === targetId; });
  $('#modelDownloadSection')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function setMingMode(nextMode) {
  const modeEl = document.getElementById('creatorMingMode');
  if (!modeEl || !['text', 'image', 'layer'].includes(nextMode)) return;
  modeEl.value = nextMode;
  syncMingFields({ modeChanged: true });
}

function mingPathToFileUrl(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return '';
  if (/^(file|data|blob|https?):/i.test(raw)) return raw;
  const normalized = raw.replace(/\\/g, '/');
  const encoded = normalized.split('/').map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');
  return 'file:///' + encoded;
}

function plannedMingLayerSize(filePath, longEdge = 1024) {
  const meta = filePath ? state.creatorMingImageMeta?.[filePath] : null;
  if (!meta || !meta.width || !meta.height) return '';
  const edge = Number(longEdge) || 1024;
  const scale = edge / Math.max(meta.width, meta.height);
  const sw = Math.max(64, Math.min(edge, Math.round(meta.width * scale)));
  const sh = Math.max(64, Math.min(edge, Math.round(meta.height * scale)));
  const mw = Math.min(1024, Math.max(64, Math.ceil(sw / 16) * 16));
  const mh = Math.min(1024, Math.max(64, Math.ceil(sh / 16) * 16));
  return `${mw}x${mh}`;
}

async function refreshMingImagesMeta(paths) {
  const list = Array.isArray(paths) ? paths.filter(Boolean) : [];
  if (!list.length || !window.gemma?.inspectCreatorImage) return;
  let updated = false;
  for (const p of list) {
    try {
      const info = await window.gemma.inspectCreatorImage(p);
      if (info && info.ok) {
        state.creatorMingImageMeta = { ...(state.creatorMingImageMeta || {}), [p]: info };
        updated = true;
      }
    } catch {}
  }
  if (updated) {
    syncCreatorMingLayerSizeInfo();
    renderCreatorMingRegionEditor();
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  }
}

function syncCreatorMingLayerSizeInfo() {
  const infoEl = document.getElementById('creatorMingLayerSizeInfo');
  if (!infoEl) return;
  const mode = creatorInputValue('creatorMingMode') || 'text';
  if (mode !== 'layer') {
    infoEl.hidden = true;
    infoEl.textContent = '';
    return;
  }
  const src = state.creatorMingSourceImage || state.creatorMingSourceImages?.[0] || '';
  const keepAspect = creatorChecked('creatorMingKeepAspect');
  const longEdge = Number(creatorInputValue('creatorMingLayerLongEdge') || 1024);
  if (!src) {
    infoEl.textContent = keepAspect ? `원본 미선택 · 긴 변 ${longEdge}px (원본 비율 유지 · 16px 정렬)` : '원본 미선택';
    infoEl.hidden = false;
    return;
  }
  const meta = state.creatorMingImageMeta?.[src];
  if (!meta || !meta.width || !meta.height) {
    infoEl.textContent = '원본 이미지 크기 확인 중…';
    infoEl.hidden = false;
    refreshMingImagesMeta([src]);
    return;
  }
  if (!keepAspect) {
    const explicit = creatorInputValue('creatorMingSize') || '1024x1024';
    infoEl.textContent = `원본 ${meta.width}×${meta.height} → 강제 크기 ${explicit} (비율 유지 꺼짐 · 변형 가능)`;
    infoEl.hidden = false;
    return;
  }
  const scale = longEdge / Math.max(meta.width, meta.height);
  const sw = Math.max(64, Math.min(longEdge, Math.round(meta.width * scale)));
  const sh = Math.max(64, Math.min(longEdge, Math.round(meta.height * scale)));
  const mw = Math.min(1024, Math.max(64, Math.ceil(sw / 16) * 16));
  const mh = Math.min(1024, Math.max(64, Math.ceil(sh / 16) * 16));
  const padR = Math.max(0, mw - sw);
  const padB = Math.max(0, mh - sh);
  infoEl.textContent = padR || padB
    ? `원본 ${meta.width}×${meta.height} → 비율 맞춤 ${sw}×${sh} (16px 정렬 ${mw}×${mh} 투명 패딩 우${padR}·하${padB}px 후 크롭 복원)`
    : `원본 ${meta.width}×${meta.height} → 모델 정렬 ${mw}×${mh} (패딩 없음 · 비율 보존)`;
  infoEl.hidden = false;
}

let mingDraggedIndex = null;

function moveMingSourceImage(from, to) {
  const images = state.creatorMingSourceImages || [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= images.length || to >= images.length || from === to) return;
  const [item] = images.splice(from, 1);
  images.splice(to, 0, item);
  state.creatorMingSourceImage = images[0] || '';
  creatorConversionEpoch += 1;
  syncMingFields({ skipModePromptSwap: true });
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function addMingSourceImages(paths) {
  const incoming = (Array.isArray(paths) ? paths : []).filter(p => typeof p === 'string' && p.trim());
  if (!incoming.length) return 0;
  const existing = (state.creatorMingSourceImages || []).filter(Boolean);
  const combined = [...new Set([...existing, ...incoming])];
  if (combined.length > 8) {
    showToast('Ming 편집 참조 이미지는 최대 8장까지 선택할 수 있습니다.');
    return 0;
  }
  const added = combined.length - existing.length;
  state.creatorMingSourceImages = combined;
  state.creatorMingSourceImage = combined[0] || '';
  creatorConversionEpoch += 1;
  refreshMingImagesMeta(incoming);
  syncMingFields({ skipModePromptSwap: true });
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  return added;
}

function renderCreatorMingEditImages() {
  const wrap = document.getElementById('creatorMingEditMulti');
  const list = document.getElementById('creatorMingEditImageList');
  const countEl = document.getElementById('creatorMingMultiCount');
  const mode = creatorInputValue('creatorMingMode') || 'text';
  if (!wrap || !list) return;
  if (mode !== 'image') {
    wrap.hidden = true;
    list.replaceChildren();
    return;
  }
  const images = (state.creatorMingSourceImages || []).filter(Boolean);
  wrap.hidden = false;
  if (countEl) {
    countEl.textContent = images.length >= 5
      ? `참조 이미지 ${images.length} / 8 (다중 참조 · VRAM 주의)`
      : `참조 이미지 ${images.length} / 8`;
  }
  list.replaceChildren();
  images.forEach((file, index) => {
    const card = document.createElement('div');
    card.className = 'qwen-composite-card';
    card.draggable = true;
    card.dataset.mingIndex = String(index);
    card.tabIndex = 0;
    card.title = '드래그 또는 ▲▼/Alt+방향키로 순서 변경';
    card.ondragstart = event => {
      mingDraggedIndex = index;
      event.dataTransfer.setData('application/x-gemma-ming-order', String(index));
      event.dataTransfer.effectAllowed = 'move';
      card.classList.add('qwen-dragging');
    };
    card.ondragend = () => {
      mingDraggedIndex = null;
      list.querySelectorAll('.qwen-dragging, .qwen-insert-target').forEach(el => el.classList.remove('qwen-dragging', 'qwen-insert-target'));
    };
    card.ondragover = event => {
      if (mingDraggedIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      list.querySelectorAll('.qwen-insert-target').forEach(el => el.classList.remove('qwen-insert-target'));
      if (mingDraggedIndex !== index) card.classList.add('qwen-insert-target');
    };
    card.ondrop = event => {
      if (mingDraggedIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      moveMingSourceImage(mingDraggedIndex, index);
      mingDraggedIndex = null;
    };
    card.onkeydown = event => {
      if (!event.altKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const target = index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1);
      moveMingSourceImage(index, target);
    };
    const name = file.split(/[\\/]/).pop();
    const role = document.createElement('span');
    role.className = 'qwen-image-role';
    role.textContent = index === 0 ? '1번 · 기준' : `${index + 1}번 · 참고`;
    const img = document.createElement('img');
    img.draggable = false;
    img.alt = `${index + 1}번 참조 이미지`;
    img.src = mingPathToFileUrl(file);
    img.onclick = () => openCreatorLightbox({ url: img.src, name, isVideo: false });
    const label = document.createElement('strong');
    label.textContent = name;
    label.title = name;
    const controls = document.createElement('div');
    controls.className = 'creator-ming-card-actions';
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.textContent = '◀';
    upBtn.title = '앞으로 이동';
    upBtn.disabled = index === 0;
    upBtn.onclick = () => moveMingSourceImage(index, index - 1);
    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.textContent = '▶';
    downBtn.title = '뒤로 이동';
    downBtn.disabled = index === images.length - 1;
    downBtn.onclick = () => moveMingSourceImage(index, index + 1);
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = '제거';
    removeBtn.onclick = () => {
      state.creatorMingSourceImages.splice(index, 1);
      state.creatorMingSourceImage = state.creatorMingSourceImages[0] || '';
      creatorConversionEpoch += 1;
      syncMingFields({ skipModePromptSwap: true });
      saveCreatorForm();
      if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    };
    controls.append(upBtn, downBtn, removeBtn);
    card.append(role, img, label, controls);
    list.append(card);
  });
}

function syncMingRegionsFromInput() {
  const input = document.getElementById('creatorMingRegions');
  if (!input || !window.PromptContract?.parseMingRegionsText) return;
  state.creatorMingRegionsList = window.PromptContract.parseMingRegionsText(input.value);
  renderCreatorMingRegionEditor();
}

function commitMingRegions(regions) {
  state.creatorMingRegionsList = Array.isArray(regions) ? regions : [];
  const input = document.getElementById('creatorMingRegions');
  const mode = creatorInputValue('creatorMingMode') || 'text';
  if (input && window.PromptContract?.serializeMingRegions) {
    creatorFormSilentDepth += 1;
    try {
      input.value = window.PromptContract.serializeMingRegions(state.creatorMingRegionsList, mode === 'layer' ? 'xyxy1000' : 'cxcywh');
    } finally {
      creatorFormSilentDepth = Math.max(0, creatorFormSilentDepth - 1);
    }
  }
  creatorConversionEpoch += 1;
  renderCreatorMingRegionEditor();
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
}

function renderCreatorMingRegionEditor() {
  const toggleBtn = document.getElementById('creatorMingToggleRegionEditor');
  const editor = document.getElementById('creatorMingRegionEditor');
  const stageImg = document.getElementById('creatorMingRegionImage');
  const overlay = document.getElementById('creatorMingRegionOverlay');
  const listEl = document.getElementById('creatorMingRegionList');
  const labelInput = document.getElementById('creatorMingRegionLabel');
  const mode = creatorInputValue('creatorMingMode') || 'text';
  const primary = (mode === 'image' ? state.creatorMingSourceImages?.[0] : state.creatorMingSourceImage) || state.creatorMingSourceImage || '';
  if (!toggleBtn || !editor) return;
  const eligible = (mode === 'image' || mode === 'layer') && Boolean(primary);
  toggleBtn.hidden = !eligible;
  if (!eligible) {
    editor.hidden = true;
    return;
  }
  toggleBtn.textContent = state.creatorMingRegionOpen ? '영역 박스 편집 닫기' : '영역 박스 편집 열기';
  editor.hidden = !state.creatorMingRegionOpen;
  if (!state.creatorMingRegionOpen) return;
  if (stageImg) {
    const nextUrl = mingPathToFileUrl(primary);
    if (stageImg.dataset.srcPath !== primary) {
      stageImg.dataset.srcPath = primary;
      stageImg.src = nextUrl;
    }
  }
  const boxes = Array.isArray(state.creatorMingRegionsList) ? state.creatorMingRegionsList : [];
  if (overlay) {
    overlay.replaceChildren();
    boxes.forEach((box, idx) => {
      const selected = box.id === state.creatorMingSelectedRegionId;
      const x = Math.round((box.x1 ?? (box.cx - box.w / 2)) * 1000);
      const y = Math.round((box.y1 ?? (box.cy - box.h / 2)) * 1000);
      const w = Math.max(10, Math.round((box.w ?? ((box.x2 ?? 0) - (box.x1 ?? 0))) * 1000));
      const h = Math.max(10, Math.round((box.h ?? ((box.y2 ?? 0) - (box.y1 ?? 0))) * 1000));
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(w));
      rect.setAttribute('height', String(h));
      rect.setAttribute('fill', selected ? 'rgba(92, 184, 138, 0.24)' : 'rgba(120, 170, 255, 0.14)');
      rect.setAttribute('stroke', selected ? '#66bb6a' : '#90caf9');
      rect.setAttribute('stroke-width', selected ? '6' : '4');
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', String(Math.min(960, x + 8)));
      text.setAttribute('y', String(Math.max(26, y + 24)));
      text.setAttribute('fill', '#ffffff');
      text.setAttribute('font-size', '28');
      text.setAttribute('font-weight', '700');
      text.textContent = `${idx + 1}. ${box.label || `영역 ${idx + 1}`}`;
      overlay.append(rect, text);
    });
  }
  if (listEl) {
    listEl.replaceChildren();
    boxes.forEach((box, idx) => {
      const chip = document.createElement('span');
      chip.className = `creator-ming-region-chip${box.id === state.creatorMingSelectedRegionId ? ' active' : ''}`;
      chip.textContent = `${idx + 1}. ${box.label} (${box.cx},${box.cy},${box.w},${box.h})`;
      chip.onclick = () => {
        state.creatorMingSelectedRegionId = box.id;
        if (labelInput) labelInput.value = box.label || '';
        renderCreatorMingRegionEditor();
      };
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '×';
      rm.onclick = event => {
        event.stopPropagation();
        const next = boxes.filter(b => b.id !== box.id);
        if (state.creatorMingSelectedRegionId === box.id) state.creatorMingSelectedRegionId = next[0]?.id || '';
        commitMingRegions(next);
      };
      chip.append(rm);
      listEl.append(chip);
    });
  }
  if (labelInput && state.creatorMingSelectedRegionId) {
    const sel = boxes.find(b => b.id === state.creatorMingSelectedRegionId);
    if (sel && document.activeElement !== labelInput) labelInput.value = sel.label || '';
  }
}

function syncMingFields({ skipModePromptSwap = false, modeChanged = false } = {}) {
  const mode = ['text', 'image', 'layer'].includes(creatorInputValue('creatorMingMode')) ? creatorInputValue('creatorMingMode') : 'text';
  const promptEl = document.getElementById('creatorMingPrompt');
  if (!skipModePromptSwap && promptEl && lastCreatorMingMode && lastCreatorMingMode !== mode) {
    state.creatorMingModePrompts = {
      ...(state.creatorMingModePrompts || {}),
      [lastCreatorMingMode]: promptEl.value
    };
    creatorFormSilentDepth += 1;
    try {
      promptEl.value = String(state.creatorMingModePrompts[mode] || '');
      clearMirroredDataset(promptEl);
    } finally {
      creatorFormSilentDepth = Math.max(0, creatorFormSilentDepth - 1);
    }
  }
  lastCreatorMingMode = mode;

  if (modeChanged) {
    const samplerEl = document.getElementById('creatorMingSampler');
    if (samplerEl) samplerEl.value = mode === 'image' ? 'lcm' : 'euler';
    const currentIsLayer = /design_layer|_layer/i.test(String(creatorModelSelection.ming || ''));
    const layerHit = (creatorModelChoicesCache?.ming?.models || []).find(item => /design_layer|_layer/i.test(String(item?.name || '')));
    if (mode === 'layer' && !currentIsLayer && layerHit) {
      creatorModelSelection.ming = layerHit.name;
      renderCreatorModelPicker('ming');
    } else if (mode !== 'layer' && currentIsLayer) {
      creatorModelSelection.ming = '';
      renderCreatorModelPicker('ming');
    }
  }

  if (mode === 'image' && state.creatorMingSourceImages?.length) {
    state.creatorMingSourceImage = state.creatorMingSourceImages[0] || '';
  } else if (state.creatorMingSourceImage && !(state.creatorMingSourceImages || []).length) {
    state.creatorMingSourceImages = [state.creatorMingSourceImage];
  }

  const primary = (mode === 'image' ? state.creatorMingSourceImages?.[0] : state.creatorMingSourceImage) || '';
  const nameEl = document.getElementById('creatorMingSourceName');
  if (nameEl) nameEl.textContent = (primary || '선택 안 됨').split(/[\\/]/).pop();
  const pickBtn = document.getElementById('creatorPickMingImageButton');
  if (pickBtn) pickBtn.textContent = mode === 'image' ? '이미지 추가 (최대 8장)' : '원본 이미지 선택';
  const clearBtn = document.getElementById('creatorClearMingImageButton');
  if (clearBtn) clearBtn.textContent = mode === 'image' ? '전체 비우기' : '제거';

  if (document.getElementById('creatorMingSourceRow')) document.getElementById('creatorMingSourceRow').hidden = mode === 'text';
  if (document.getElementById('creatorMingFormatField')) document.getElementById('creatorMingFormatField').hidden = mode !== 'text';
  if (document.getElementById('creatorMingTransparentField')) document.getElementById('creatorMingTransparentField').hidden = mode !== 'text';
  if (document.getElementById('creatorMingCfgField')) document.getElementById('creatorMingCfgField').hidden = mode !== 'layer';
  if (document.getElementById('creatorMingLayersField')) document.getElementById('creatorMingLayersField').hidden = mode !== 'layer';
  if (document.getElementById('creatorMingNegativeField')) document.getElementById('creatorMingNegativeField').hidden = mode !== 'layer';
  if (document.getElementById('creatorMingLayerLongEdgeField')) document.getElementById('creatorMingLayerLongEdgeField').hidden = mode !== 'layer';
  if (document.getElementById('creatorMingKeepAspectField')) document.getElementById('creatorMingKeepAspectField').hidden = mode !== 'layer';

  const keepAspect = mode === 'layer' && creatorChecked('creatorMingKeepAspect');
  const sizeField = document.getElementById('creatorMingSizeField');
  if (sizeField) sizeField.hidden = keepAspect;
  const sizeEl = document.getElementById('creatorMingSize');
  if (sizeEl && mode === 'layer' && !sizeEl.value) sizeEl.value = '1024x1024';

  const sourceHint = document.getElementById('creatorMingSourceHint');
  const multiCount = (state.creatorMingSourceImages || []).length;
  if (sourceHint) {
    if (mode === 'layer') {
      sourceHint.textContent = 'Design Layer는 원본 비율을 보존(긴 변 512/768/1024 · 16px 정렬 · 필요시 투명 패딩 후 복원)해 N개 RGBA 레이어로 분해합니다.';
    } else if (multiCount >= 5) {
      sourceHint.textContent = `Edit 모드 다중 참조 ${multiCount}/8장 선택됨 — 5장 이상이나 2K 조합은 24GB+ VRAM 및 처리 시간 증가가 발생할 수 있습니다.`;
    } else {
      sourceHint.textContent = 'Edit 모드는 JoinImageWithAlpha + TextEncodeMingImageEdit로 최대 8장 참조 편집을 지원하며, 이미지·개수·순서 변경 시 변환 캐시를 무효화합니다.';
    }
  }
  const missingMeta = (state.creatorMingSourceImages || []).filter(p => p && !state.creatorMingImageMeta?.[p]);
  if (missingMeta.length) refreshMingImagesMeta(missingMeta);
  syncCreatorModelNote('ming');
  renderCreatorMingEditImages();
  syncCreatorMingLayerSizeInfo();
  renderCreatorMingRegionEditor();
  syncCreatorSourcePreviews();
  syncMingReadiness();
  if (typeof syncActiveConversionForKind === 'function') syncActiveConversionForKind('ming');
  if (typeof restoreMirroredPromptMarkers === 'function' && !skipModePromptSwap) restoreMirroredPromptMarkers();
  if (state.creatorTab === 'ming' && typeof syncCreatorSamplerRecommend === 'function') syncCreatorSamplerRecommend();
}

document.getElementById('creatorMingMode')?.addEventListener('change', () => {
  syncMingFields({ modeChanged: true });
  saveCreatorForm();
  creatorConversionEpoch += 1;
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
document.getElementById('creatorMingSetup')?.addEventListener('click', openMingModelSetup);
document.getElementById('creatorPickMingImageButton')?.addEventListener('click', async () => {
  try {
    const mode = creatorInputValue('creatorMingMode') || 'text';
    if (mode === 'image') {
      const selected = await window.gemma.pickCreatorImages({ maxCount: 8, title: 'Ming 편집 이미지 선택 (최대 8장)' });
      if (Array.isArray(selected) && selected.length) addMingSourceImages(selected);
      return;
    }
    const selected = await window.gemma.pickCreatorImage();
    if (!selected) return;
    state.creatorMingSourceImage = selected;
    state.creatorMingSourceImages = [selected, ...(state.creatorMingSourceImages || []).filter(p => p && p !== selected)].slice(0, 8);
    creatorConversionEpoch += 1;
    refreshMingImagesMeta([selected]);
    syncMingFields({ skipModePromptSwap: true });
    saveCreatorForm();
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
  } catch (error) { showToast(error.message); }
});
document.getElementById('creatorClearMingImageButton')?.addEventListener('click', () => {
  state.creatorMingSourceImage = '';
  state.creatorMingSourceImages = [];
  creatorConversionEpoch += 1;
  syncMingFields({ skipModePromptSwap: true });
  saveCreatorForm();
  if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
});
document.querySelector('#creatorMingSourcePreview img')?.addEventListener('click', event => {
  if (state.creatorMingSourceImage && !event.target.hidden) {
    openCreatorLightbox({ url: event.target.src, name: document.getElementById('creatorMingSourceName')?.textContent || 'Ming 원본 이미지', isVideo: false });
  }
});

document.getElementById('creatorMingToggleRegionEditor')?.addEventListener('click', () => {
  state.creatorMingRegionOpen = !state.creatorMingRegionOpen;
  if (state.creatorMingRegionOpen && !state.creatorMingRegionsList?.length && window.PromptContract?.parseMingRegionsText) {
    state.creatorMingRegionsList = window.PromptContract.parseMingRegionsText(document.getElementById('creatorMingRegions')?.value || '');
  }
  renderCreatorMingRegionEditor();
});

(() => {
  const stage = document.getElementById('creatorMingRegionStage');
  const overlay = document.getElementById('creatorMingRegionOverlay');
  if (!stage || !overlay) return;
  let dragStart = null;
  let previewRect = null;
  const relCoords = event => {
    const rect = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragStart = relCoords(event);
    stage.setPointerCapture?.(event.pointerId);
    previewRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    previewRect.setAttribute('fill', 'rgba(255, 213, 79, 0.18)');
    previewRect.setAttribute('stroke', '#ffd54f');
    previewRect.setAttribute('stroke-width', '5');
    previewRect.setAttribute('stroke-dasharray', '12 8');
    overlay.append(previewRect);
  });
  stage.addEventListener('pointermove', event => {
    if (!dragStart || !previewRect) return;
    const cur = relCoords(event);
    const x1 = Math.min(dragStart.x, cur.x);
    const y1 = Math.min(dragStart.y, cur.y);
    const w = Math.max(0.01, Math.abs(cur.x - dragStart.x));
    const h = Math.max(0.01, Math.abs(cur.y - dragStart.y));
    previewRect.setAttribute('x', String(Math.round(x1 * 1000)));
    previewRect.setAttribute('y', String(Math.round(y1 * 1000)));
    previewRect.setAttribute('width', String(Math.round(w * 1000)));
    previewRect.setAttribute('height', String(Math.round(h * 1000)));
  });
  const finishDrag = event => {
    if (!dragStart) return;
    const end = relCoords(event);
    if (previewRect) previewRect.remove();
    previewRect = null;
    const x1 = Number(Math.min(dragStart.x, end.x).toFixed(3));
    const y1 = Number(Math.min(dragStart.y, end.y).toFixed(3));
    const x2 = Number(Math.max(dragStart.x, end.x).toFixed(3));
    const y2 = Number(Math.max(dragStart.y, end.y).toFixed(3));
    dragStart = null;
    if ((x2 - x1) < 0.015 || (y2 - y1) < 0.015) return;
    const labelInput = document.getElementById('creatorMingRegionLabel');
    const existing = Array.isArray(state.creatorMingRegionsList) ? [...state.creatorMingRegionsList] : [];
    const customLabel = String(labelInput?.value || '').trim();
    const id = `r${Date.now().toString(36).slice(-4)}${existing.length + 1}`;
    const box = {
      id,
      label: customLabel || `영역 ${existing.length + 1}`,
      x1, y1, x2, y2,
      cx: Number(((x1 + x2) / 2).toFixed(3)),
      cy: Number(((y1 + y2) / 2).toFixed(3)),
      w: Number((x2 - x1).toFixed(3)),
      h: Number((y2 - y1).toFixed(3))
    };
    existing.push(box);
    state.creatorMingSelectedRegionId = id;
    commitMingRegions(existing);
    if (labelInput) labelInput.focus();
  };
  stage.addEventListener('pointerup', finishDrag);
  stage.addEventListener('pointercancel', finishDrag);
})();

document.getElementById('creatorMingRegionApply')?.addEventListener('click', () => {
  const boxes = Array.isArray(state.creatorMingRegionsList) ? [...state.creatorMingRegionsList] : [];
  if (!boxes.length) return showToast('먼저 이미지 위를 드래그해 영역 박스를 추가해 주세요.');
  const targetId = state.creatorMingSelectedRegionId || boxes[boxes.length - 1].id;
  const text = String(document.getElementById('creatorMingRegionLabel')?.value || '').trim();
  if (!text) return showToast('영역 대상 설명을 입력해 주세요.');
  const updated = boxes.map(b => (b.id === targetId ? { ...b, label: text } : b));
  commitMingRegions(updated);
});

document.getElementById('creatorMingRegionDelete')?.addEventListener('click', () => {
  const boxes = Array.isArray(state.creatorMingRegionsList) ? state.creatorMingRegionsList : [];
  if (!boxes.length) return;
  const targetId = state.creatorMingSelectedRegionId || boxes[boxes.length - 1].id;
  const next = boxes.filter(b => b.id !== targetId);
  state.creatorMingSelectedRegionId = next[0]?.id || '';
  commitMingRegions(next);
});

document.getElementById('creatorMingRegionClear')?.addEventListener('click', () => {
  state.creatorMingSelectedRegionId = '';
  const labelInput = document.getElementById('creatorMingRegionLabel');
  if (labelInput) labelInput.value = '';
  commitMingRegions([]);
});
;
;
;


/* ===== GS-2: 캐릭터 교체 (v16) ===== */
/**
 * GS-2 교체 엔진 v2 — 실제 GemmaStudio 프롬프트 구조 대응
 *
 * v1 실패 원인 (사용자 스크린샷으로 확인):
 *   1) Anima 프롬프트는 "산문 문단 + 태그 목록" 혼합인데
 *      문장 신호만 보고 자연어로 오판 → 태그를 못 찾음
 *   2) 대상이 한국어("젠틸돈나를 하츠네 미쿠로")인데
 *      프롬프트 안의 한국어 이름을 찾는 로직이 없음
 *
 * v2 해결:
 *   - 요청에서 "A를 B로" 패턴을 분해해 원본 이름/새 이름을 뽑는다
 *   - 프롬프트를 줄 단위로 분석해 태그 줄을 찾는다 (콤마 밀도 기준)
 *   - 태그 줄과 산문 양쪽에서 원본 이름을 찾아 교체한다
 *   - 태그가 있으면 태그 모드, 없으면 자연어 모드
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------ 분류 사전
  const HAIR = ['hair', 'bangs', 'ponytail', 'twintails', 'braid',
    'sidelocks', 'ahoge', 'hairband', 'hair bow', 'hair ribbon',
    'hairclip', 'hair intakes', 'hair between eyes', 'hair over one eye',
    'hair behind ear', 'drill hair', 'bob cut'];

  const EYES = ['eyes', 'pupils', 'eyelashes', 'eyebrows', 'eyepatch',
    'sclera', 'heterochromia'];

  const BODY = ['skin', 'freckles', 'mole', 'scar', 'tattoo', 'ears',
    'tail', 'horns', 'wings', 'fangs', 'fang', 'abs'];

  const CLOTHING = ['shirt', 'dress', 'skirt', 'pants', 'shorts', 'jacket',
    'coat', 'uniform', 'suit', 'kimono', 'yukata', 'swimsuit', 'bikini',
    'lingerie', 'underwear', 'bra', 'panties', 'stockings', 'thighhighs',
    'socks', 'boots', 'shoes', 'heels', 'sandals', 'gloves', 'scarf',
    'necktie', 'bowtie', 'belt', 'hat', 'cap', 'helmet', 'crown',
    'glasses', 'earrings', 'necklace', 'bracelet', 'ring', 'apron',
    'cape', 'cloak', 'armor', 'robe', 'hoodie', 'sweater', 'vest',
    'leotard', 'bodysuit', 'camisole', 'collar', 'ribbon', 'frills',
    'lace', 'sleeves', 'pantyhose', 'legwear', 'headwear', 'halterneck',
    'off-shoulder', 'cleavage', 'navel'];

  const POSE = ['sitting', 'standing', 'lying', 'kneeling', 'squatting',
    'crouching', 'walking', 'running', 'jumping', 'leaning', 'reclining',
    'bending', 'crossed legs', 'crossed arms', 'arms behind',
    'hands on', 'holding', 'carrying', 'eating', 'drinking', 'reading',
    'looking', 'gazing', 'smiling', 'laughing', 'crying', 'sleeping',
    'dancing', 'singing', 'reaching', 'pointing', 'waving', 'hugging',
    'on back', 'on stomach', 'on side', 'all fours', 'seiza', 'wariza',
    'spread legs', 'legs up', 'leg up', 'open mouth', 'closed eyes',
    'clenched', 'arm support', 'stretching'];

  const CAMERA = ['full body', 'upper body', 'lower body', 'cowboy shot',
    'portrait', 'close-up', 'closeup', 'from side', 'from behind',
    'from above', 'from below', 'side view', 'front view', 'back view',
    'dutch angle', 'wide shot', 'medium shot', 'headshot', 'bust',
    'depth of field', 'blurry background', 'focus', 'profile'];

  const BACKGROUND = ['background', 'indoors', 'outdoors', 'sky', 'cloud',
    'room', 'bedroom', 'kitchen', 'bathroom', 'classroom', 'office',
    'street', 'forest', 'beach', 'ocean', 'sea', 'mountain', 'city',
    'garden', 'window', 'door', 'wall', 'floor', 'ceiling', 'chair',
    'desk', 'bed', 'table', 'sofa', 'couch', 'stage', 'scenery',
    'landscape', 'nature', 'night', 'day', 'sunset', 'sunrise', 'rain',
    'snow', 'fog', 'plain', 'simple background', 'white background',
    'gradient background', 'transparent background'];

  const COUNT = ['1girl', '1boy', '2girls', '2boys', '3girls', '3boys',
    '4girls', '4boys', '6+girls', '6+boys', 'multiple girls',
    'multiple boys', 'solo', 'duo', 'trio', 'group', 'male focus',
    'female', 'no humans', '1other', '2others'];

  const CHARACTER = ['character', 'cosplay', 'personification'];

  const QUALITY_RE = new RegExp(
    '^(masterpiece|best quality|high quality|highres|absurdres'
    + '|score[_ ]?\\d+[\\w]*|safe|sensitive|nsfw|explicit|general'
    + '|commentary|translation request|watermark|signature|text'
    + '|jpeg artifacts|lowres|worst quality|low quality'
    + '|very aesthetic|aesthetic|newest|recent|old'
    + '|amazing quality|bad [\\w ]+|artist name)$', 'i');

  const WEIGHT_RE = /^(\(+)(.+?)((?::[\d.]+)?\)+)$/;
  const LORA_RE = /^<lora:[^>]+>$/i;

  function normalize(token) {
    let text = String(token || '').trim();
    const weight = WEIGHT_RE.exec(text);
    if (weight) text = weight[2];
    text = text.replace(/:[\d.]+\s*$/, '').trim();
    text = text.replace(/^[()\[\]{} \t]+|[()\[\]{} \t]+$/g, '');
    return text.toLowerCase();
  }

  function wordHit(text, pattern) {
    const pat = String(pattern || '').trim();
    if (!pat) return false;
    if (pat.indexOf(' ') >= 0) return text.indexOf(pat) >= 0;
    const escaped = pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?<![a-z0-9])' + escaped + '(?![a-z0-9])').test(text);
  }

  function anyHit(text, patterns) {
    for (const p of patterns) if (wordHit(text, p)) return true;
    return false;
  }

  function classify(token) {
    const raw = String(token || '').trim();
    if (!raw) return 'empty';
    if (LORA_RE.test(raw)) return 'lora';
    const text = normalize(raw);
    if (!text) return 'empty';
    if (QUALITY_RE.test(text)) return 'meta';
    if (COUNT.indexOf(text) >= 0 || anyHit(text, COUNT)) return 'count';
    if (anyHit(text, HAIR)) return 'hair';
    if (anyHit(text, EYES)) return 'eyes';
    if (anyHit(text, CHARACTER)) return 'character';
    if (anyHit(text, POSE)) return 'pose';
    if (anyHit(text, CAMERA)) return 'camera';
    if (anyHit(text, CLOTHING)) return 'clothing';
    if (anyHit(text, BACKGROUND)) return 'background';
    if (anyHit(text, BODY)) return 'body';
    return 'other';
  }

  // ------------------------------------------------------------ 요청 분석
  /**
   * 한국어 요청을 분해한다.
   *   "젠틸돈나를 하츠네 미쿠로 변경"
   *     → { source: '젠틸돈나', target: '하츠네 미쿠' }
   *   "금발 숏컷 여성으로 변경"
   *     → { source: '', target: '금발 숏컷 여성' }
   */
  const SPLIT_PATTERNS = [
    // "A를 B로" / "A을 B로" / "A에서 B로"
    /^\s*(.+?)\s*(?:를|을|에서|대신)\s*(.+?)\s*(?:로|으로)\s*(?:변경|교체|바꿔|바꾸기)?\s*$/,
    // "A 말고 B"
    /^\s*(.+?)\s*말고\s*(.+?)\s*$/,
    // "A → B"
    /^\s*(.+?)\s*(?:→|->|>)\s*(.+?)\s*$/,
  ];

  function parseRequest(target) {
    const text = String(target || '').trim();
    if (!text) return { source: '', dest: '', raw: text };

    for (const pattern of SPLIT_PATTERNS) {
      const m = pattern.exec(text);
      if (m) {
        const source = m[1].trim();
        const dest = m[2].trim()
          .replace(/\s*(로|으로)\s*$/, '')
          .replace(/\s*(변경|교체|바꿔|바꾸기)\s*$/, '')
          .trim();
        if (source && dest) return { source: source, dest: dest, raw: text };
      }
    }

    // 단순 값 — 쉼표 구분이면 그대로
    const cleaned = text
      .replace(/\s*(으로|로)\s*(변경|교체|바꿔|바꾸기)?\s*$/, '')
      .replace(/(를|을|이|가|은|는)\s*$/, '')
      .trim();
    return { source: '', dest: cleaned, raw: text };
  }

  // ------------------------------------------------------------ 줄 분석
  /** 프롬프트를 줄 단위로 보고 태그 줄을 찾는다. */
  function analyzeLines(text) {
    const lines = String(text || '').split(/\r?\n/);
    const scored = lines.map(function (line, index) {
      const trimmed = line.trim();
      if (!trimmed) return { index: index, line: line, commas: 0, tags: [], score: 0 };

      // TAGS: 접두사
      const isMoss = /^\s*TAGS\s*:/i.test(trimmed);
      const body = isMoss
        ? trimmed.replace(/^\s*TAGS\s*:\s*/i, '')
        : trimmed;

      // 괄호·중괄호 안의 콤마는 무시
      let depth = 0;
      let count = 0;
      let inStr = false;
      for (let i = 0; i < body.length; i += 1) {
        const ch = body[i];
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === '(' || ch === '[' || ch === '{') depth += 1;
        else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
        else if (ch === ',' && depth === 0) count += 1;
      }

      const tags = body.split(',').map(function (t) { return t.trim(); })
        .filter(Boolean);

      // 태그 점수: 콤마 개수 + 실제 태그로 분류되는 비율
      let classified = 0;
      for (const tag of tags) {
        if (classify(tag) !== 'other') classified += 1;
      }
      const ratio = tags.length ? classified / tags.length : 0;
      const score = count + ratio * 10;

      return {
        index: index, line: line, commas: count, tags: tags,
        ratio: ratio, score: score, isMoss: isMoss
      };
    });

    scored.sort(function (a, b) { return b.score - a.score; });
    const best = scored[0];

    // 문장 신호 — 태그 줄로 오판하면 문장이 파괴된다
    const fullText = String(text || '');
    const sentenceSignals = [
      /\b(wearing|sits|sitting by|standing|holding|looking at|who|while)\b/i,
      /\b(A|An|The)\s+[a-z]+/,
      /[.!?]\s+[A-Z]/,
      /\b(she|he|they|her|his|their)\b/i,
    ];
    let sentenceHits = 0;
    for (const re of sentenceSignals) {
      if (re.test(fullText)) sentenceHits += 1;
    }

    // 태그 밀도가 높으면 문장 신호보다 태그로 본다
    // (MOSS TAGS: 줄은 산문이 섞여도 태그다)
    const heavyTags = best && best.ratio >= 0.6 && best.commas >= 3;

    // 문장 신호가 2개 이상이면 태그 줄이 아니다 (단, 태그 밀도가 높으면 예외)
    const isTagLine = best && best.commas >= 2 && best.ratio >= 0.3
      && (sentenceHits < 2 || heavyTags);

    return {
      lines: lines,
      best: best,
      isTagLine: isTagLine,
      isMoss: best && best.isMoss,
      sentenceHits: sentenceHits,
    };
  }

  /**
   * 태그 목록에서 "태그가 아닌 꼬리"를 분리한다.
   *
   * 실제 사례:
   *   'white background. 캐릭터는 젠틸돈나(우마무스메 프리티 더비) [색 스프레드...]'
   *   → 앞부분 'white background' 는 태그,
   *     뒤부분 '캐릭터는 젠틸돈나...' 는 산문이 태그 줄에 섞인 것.
   */
  function splitTagTail(token) {
    const raw = String(token || '').trim();
    if (!raw) return { tag: '', tail: '' };

    // 태그 뒤에 '. ' 또는 '。 ' 로 문장이 시작되면 분리
    const sentence = /^([^.!?]{1,120}?)[.!?]\s+(.+)$/.exec(raw);
    if (sentence) {
      const head = sentence[1].trim();
      const rest = sentence[2].trim();
      // 앞부분이 실제 태그로 분류되면 분리한다
      if (head && classify(head) !== 'other') {
        return { tag: head, tail: rest };
      }
    }

    // 한글이 중간부터 나오면 그 앞까지를 태그로 본다
    const korean = /^([\x20-\x7E]{2,80}?)\s*[가-힣]/.exec(raw);
    if (korean) {
      const head = korean[1].trim().replace(/[,.\s]+$/, '');
      const rest = raw.slice(korean[1].length).trim();
      if (head && classify(head) !== 'other') {
        return { tag: head, tail: rest };
      }
    }

    return { tag: raw, tail: '' };
  }

  // ------------------------------------------------------------ 이름 교체
  /**
   * 텍스트 안에서 원본 이름을 찾아 새 이름으로 바꾼다.
   * 한글·영문 모두 지원하며, 괄호 주석도 함께 처리한다.
   */
  function swapName(text, source, dest) {
    if (!source || !dest) return { text: text, changed: false };
    let out = text;
    let changed = false;

    // 1) 정확히 일치하는 구간 (대소문자 무시)
    const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');
    if (re.test(out)) {
      out = out.replace(re, dest);
      changed = true;
      return { text: out, changed: changed };
    }

    // 2) 괄호 주석 제거 후 비교 — "젠틸돈나(우마무스메 프리티 더비)"
    const reWithNote = new RegExp(
      escaped + '\\s*[\\(（][^\\)）]*[\\)）]', 'gi');
    if (reWithNote.test(out)) {
      out = out.replace(reWithNote, dest);
      changed = true;
    }
    return { text: out, changed: changed };
  }

  // ------------------------------------------------------------ 교체 실행
  function replaceTagList(tokens, request) {
    const before = tokens.join(', ');
    const additions = parseRequest(request.target);

    // 대상 태그 결정
    let newTags = [];
    if (request.mode === 'character') {
      newTags = [additions.dest].filter(Boolean);
    } else {
      newTags = tokensFromTarget(additions.dest || request.target);
    }
    if (!newTags.length) {
      return { ok: false, before: before, after: before,
               message: '변경할 캐릭터나 외형을 입력하세요.' };
    }

    const dropKinds = request.mode === 'character'
      ? ['character', 'hair', 'eyes']
      : ['hair', 'eyes', 'body'];

    const removed = [];
    const kept = [];

    tokens.forEach(function (token, index) {
      let kind = classify(token);
      if (kind === 'other' && request.mode === 'character'
          && looksLikeCharacterName(token, index, tokens)) {
        kind = 'character';
      }
      if (dropKinds.indexOf(kind) >= 0) removed.push(token);
      else kept.push(token);
    });

    // 원본 이름이 태그에 있으면 그것도 제거
    if (additions.source) {
      const srcNorm = normalize(additions.source);
      for (let i = kept.length - 1; i >= 0; i -= 1) {
        if (normalize(kept[i]) === srcNorm) {
          removed.push(kept[i]);
          kept.splice(i, 1);
        }
      }
    }

    const existing = {};
    kept.forEach(function (t) { existing[normalize(t)] = true; });
    const unique = newTags.filter(function (t) {
      return existing[normalize(t)] !== true;
    });

    const final = unique.concat(kept);
    const after = final.join(', ');
    const verified = verifyKept(tokens, final, request, dropKinds);
    const failed = Object.keys(verified).filter(function (k) {
      return !verified[k];
    });

    return {
      ok: true, before: before, after: after,
      message: request.mode === 'character'
        ? '캐릭터 태그 ' + removed.length + '개를 제거하고 '
          + unique.length + '개를 추가했습니다.'
        : '외형 태그 ' + removed.length + '개를 교체했습니다.',
      removed: removed, added: unique, kept: kept,
      keptVerified: verified,
      needsReview: failed.length > 0,
      reviewReason: failed.length
        ? '일부 유지 요소가 확인되지 않았습니다.' : '',
    };
  }

  function tokensFromTarget(target) {
    const text = String(target || '').trim();
    if (!text) return [];
    const parts = text.split(',').map(function (t) { return t.trim(); })
      .filter(Boolean);
    if (parts.length > 1) return parts;
    const cleaned = text
      .replace(/\s*(으로|로)\s*(변경|교체|바꿔|바꾸기)?\s*$/, '')
      .replace(/(를|을|이|가|은|는)\s*$/, '')
      .trim();
    return cleaned ? [cleaned] : [];
  }

  function looksLikeCharacterName(token, index, tokens) {
    const raw = String(token || '').trim();
    if (!raw || raw.length < 3) return false;
    const text = normalize(raw);
    if (!text || /^\d+$/.test(text)) return false;
    if (QUALITY_RE.test(text)) return false;
    const generic = HAIR.concat(EYES, CLOTHING, POSE, CAMERA, BACKGROUND,
      BODY, COUNT, CHARACTER);
    if (anyHit(text, generic)) return false;
    if (index + 1 < tokens.length) {
      const next = classify(tokens[index + 1]);
      if (next === 'hair' || next === 'eyes' || next === 'body'
          || next === 'character') return true;
    }
    if (index === 0) return true;
    return text.indexOf(' ') >= 0 || text.indexOf('_') >= 0;
  }

  function verifyKept(before, after, request, dropKinds) {
    const result = {};
    const afterNorm = {};
    after.forEach(function (t) { afterNorm[normalize(t)] = true; });

    const keepMap = {
      clothing: request.keepClothing,
      pose: request.keepPose,
      camera: request.keepComposition,
      background: request.keepBackground,
      count: true, meta: true, lora: true,
    };

    const groups = {};
    before.forEach(function (t) {
      const kind = classify(t);
      if (dropKinds.indexOf(kind) >= 0) return;
      if (!keepMap[kind]) return;
      if (!groups[kind]) groups[kind] = [];
      groups[kind].push(t);
    });

    Object.keys(groups).forEach(function (kind) {
      result[kind] = groups[kind].every(function (t) {
        return afterNorm[normalize(t)] === true;
      });
    });
    return result;
  }

  function makeRequest(options) {
    const o = options || {};
    return {
      mode: o.mode === 'appearance' ? 'appearance' : 'character',
      target: String(o.target || ''),
      keepClothing: o.keepClothing !== false,
      keepComposition: o.keepComposition !== false,
      keepBackground: o.keepBackground !== false,
      keepPose: o.keepPose !== false,
    };
  }

  // ------------------------------------------------------------ 메인
  function apply(text, options) {
    const source = String(text || '');
    const request = makeRequest(options);

    if (!source.trim()) {
      return { ok: false, before: source, after: source,
               message: '프롬프트가 비어 있습니다.' };
    }
    if (!request.target.trim()) {
      return { ok: false, before: source, after: source,
               message: '변경할 캐릭터나 외형을 입력하세요.' };
    }

    const parsed = parseRequest(request.target);

    // --- 1단계: 이름 치환을 먼저 (모든 위치) ---
    let working = source;
    const nameRemoved = [];
    const nameAdded = [];
    let nameSwapped = false;

    if (parsed.source && parsed.dest) {
      const swapped = swapName(working, parsed.source, parsed.dest);
      if (swapped.changed) {
        working = swapped.text;
        nameSwapped = true;
        nameRemoved.push(parsed.source);
        nameAdded.push(parsed.dest);
      }
    }

    // --- 2단계: 태그 줄 찾기 (이름 치환 후 기준) ---
    const analysis = analyzeLines(working);

    // A) 태그 줄이 있으면 태그 교체
    if (analysis.isTagLine) {
      const best = analysis.best;

      // 태그 목록에서 산문 꼬리를 분리한다
      const cleanTags = [];
      const tails = [];
      best.tags.forEach(function (raw) {
        const split = splitTagTail(raw);
        if (split.tag) cleanTags.push(split.tag);
        if (split.tail) tails.push(split.tail);
      });

      const result = replaceTagList(cleanTags, request);

      if (result.ok) {
        const lines = analysis.lines.slice();
        const prefix = best.isMoss ? 'TAGS: ' : '';
        const original = lines[best.index];
        const indent = (/^\s*/.exec(original) || [''])[0];
        let rebuilt = indent + prefix + result.after;
        if (tails.length) rebuilt += '. ' + tails.join(', ');
        lines[best.index] = rebuilt;

        return {
          ok: true,
          before: source,
          after: lines.join('\n'),
          message: result.message + (nameSwapped
            ? ' 본문의 이름도 함께 교체했습니다.' : ''),
          removed: result.removed.concat(nameRemoved),
          added: result.added.concat(nameAdded),
          kept: result.kept,
          keptVerified: result.keptVerified,
          needsReview: result.needsReview,
          reviewReason: result.reviewReason,
          detected: nameSwapped ? 'tags+name' : 'tags',
        };
      }

      // 태그 교체 실패했지만 이름은 바뀐 경우
      if (nameSwapped) {
        const verified = verifyNatural(source, working, request);
        return {
          ok: true, before: source, after: working,
          message: result.message + ' 이름만 교체했습니다.',
          removed: nameRemoved, added: nameAdded,
          keptVerified: verified, needsReview: false,
          detected: 'name',
        };
      }
      return result;
    }

    // B) 이름 치환 (한글 포함)
    if (parsed.source) {
      const swapped = swapName(source, parsed.source, parsed.dest);
      if (swapped.changed) {
        const verified = verifyNatural(source, swapped.text, request);
        const failed = Object.keys(verified).filter(function (k) {
          return !verified[k];
        });
        return {
          ok: true, before: source, after: swapped.text,
          message: '이름을 교체했습니다: '
            + parsed.source + ' → ' + parsed.dest,
          removed: [parsed.source], added: [parsed.dest],
          keptVerified: verified,
          needsReview: failed.length > 0,
          reviewReason: failed.length
            ? '일부 유지 요소를 확인하지 못했습니다.' : '',
          detected: 'name',
        };
      }
    }

    // B-2) 원본 이름이 없으면 문장 주어를 새 이름으로 바꾼다
    if (request.mode === 'character' && parsed.dest) {
      const swapped = swapSubject(working, parsed.dest);
      if (swapped.changed) {
        const verified = verifyNatural(source, swapped.text, request);
        const failed = Object.keys(verified).filter(function (k) {
          return !verified[k];
        });
        return {
          ok: true, before: source, after: swapped.text,
          message: '캐릭터 주어를 교체했습니다: '
            + swapped.from + ' → ' + parsed.dest,
          removed: [swapped.from], added: [parsed.dest],
          keptVerified: verified,
          needsReview: failed.length > 0,
          reviewReason: failed.length
            ? '일부 유지 요소를 확인하지 못했습니다.' : '',
          detected: 'subject',
        };
      }
    }

    // C) 자연어 — 머리색 등
    return replaceNatural(source, request, parsed);
  }

  /**
   * 문장 맨 앞의 주어를 새 이름으로 교체한다.
   * "A woman with brown hair wearing..." → "Hatsune Miku with brown hair wearing..."
   */
  function swapSubject(text, dest) {
    const source = String(text || '');
    const name = String(dest || '').replace(/^(A|An|The)\s+/i, '').trim();
    if (!name) return { text: source, changed: false, from: '' };

    // 1) 일반 명사 주어: "A woman", "The girl" 등
    const generic = /^(A|An|The)\s+(woman|man|girl|boy|person|character|child|lady|guy)\b/i
      .exec(source);
    if (generic) {
      const from = generic[0];
      return {
        text: source.replace(from, name),
        changed: true,
        from: from,
      };
    }

    // 2) 고유명사 주어
    const proper = /^([A-Z][\w'\u00C0-\u024F\-]*(?:\s+[A-Z][\w'\u00C0-\u024F\-]*){0,3}?)(?=,|\s+with\b|\s+wearing\b|\s+sitting\b|\s+standing\b|\s+is\b|\s+was\b|\.)/.exec(source);
    if (proper) {
      const from = proper[1].trim();
      const skip = ['Anime', 'A', 'The', 'An', 'She', 'He', 'It', 'They'];
      if (from.length >= 2 && skip.indexOf(from) < 0) {
        return {
          text: source.replace(from, name),
          changed: true,
          from: from,
        };
      }
    }

    return { text: source, changed: false, from: '' };
  }

  function verifyNatural(before, after, request) {
    const result = {};
    const b = before.toLowerCase();
    const a = after.toLowerCase();
    if (request.keepClothing && anyHit(b, CLOTHING)) {
      result.clothing = anyHit(a, CLOTHING);
    }
    if (request.keepPose && anyHit(b, POSE)) {
      result.pose = anyHit(a, POSE);
    }
    if (request.keepComposition && anyHit(b, CAMERA)) {
      result.camera = anyHit(a, CAMERA);
    }
    if (request.keepBackground && anyHit(b, BACKGROUND)) {
      result.background = anyHit(a, BACKGROUND);
    }
    return result;
  }

  function replaceNatural(source, request, parsed) {
    const target = String(request.target || '').trim();
    let after = source;
    const removed = [];
    const added = [];

    // 머리색
    const colors = ['black', 'brown', 'blonde', 'blond', 'blue', 'red',
      'pink', 'purple', 'green', 'white', 'grey', 'gray', 'silver',
      'orange', 'golden', 'auburn'];
    const colorRe = new RegExp('\\b(' + colors.join('|') + ')\\s+hair\\b', 'i');
    if (request.mode === 'appearance') {
      const found = colorRe.exec(after);
      const wanted = colorRe.exec(target);
      if (found && wanted) {
        removed.push(found[0]);
        after = after.replace(found[0], wanted[0]);
        added.push(wanted[0]);
      }
    }

    if (after === source) {
      return {
        ok: false, before: source, after: source,
        message: '교체 대상을 찾지 못했습니다. '
          + '"A를 B로" 형태로 입력하거나 태그를 확인하세요.',
        needsReview: true,
      };
    }

    const verified = verifyNatural(source, after, request);
    const failed = Object.keys(verified).filter(function (k) {
      return !verified[k];
    });
    return {
      ok: true, before: source, after: after,
      message: '자연어 프롬프트에서 대상 부분만 교체했습니다.',
      removed: removed, added: added,
      keptVerified: verified,
      needsReview: failed.length > 0,
      detected: 'natural',
    };
  }

  // ------------------------------------------------------------ 공개
  const BLOCKED = {
    layout: 'Layout 은 좌표 구조라 캐릭터 교체를 지원하지 않습니다.',
    video: '영상 프로필은 시간 흐름이 있어 아직 지원하지 않습니다.',
  };

  function supported(kind) {
    const key = String(kind || '').toLowerCase();
    if (BLOCKED[key]) return { ok: false, reason: BLOCKED[key] };
    return { ok: true, reason: '' };
  }

  function detectPersonGroups(tokens) {
    const countToken = tokens.find(function (t) {
      const n = normalize(t);
      return /^(\d+\+?|multiple)\s*(girls?|boys?|others?)$/.test(n)
        || n === 'solo';
    });
    if (!countToken) return { count: 1, groups: [], splittable: false };
    const norm = normalize(countToken);
    let count = 1;
    if (norm === 'solo') count = 1;
    else if (/^multiple/.test(norm)) count = 2;
    else {
      const m = /^(\d+)/.exec(norm);
      count = m ? Math.min(Number(m[1]), 6) : 1;
    }
    const appearance = [];
    tokens.forEach(function (t, i) {
      const k = classify(t);
      if (k === 'hair' || k === 'eyes' || k === 'body' || k === 'character') {
        appearance.push(i);
      }
    });
    return {
      count: count, groups: appearance,
      splittable: count > 1 && appearance.length > 0,
      countToken: countToken,
    };
  }

  root.GemmaCharReplace = {
    classify: classify,
    normalize: normalize,
    analyzeLines: analyzeLines,
    parseRequest: parseRequest,
    swapName: swapName,
    replaceTagList: replaceTagList,
    tokensFromTarget: tokensFromTarget,
    looksLikeCharacterName: looksLikeCharacterName,
    detectPersonGroups: detectPersonGroups,
    supported: supported,
    apply: apply,
  };
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-2 LLM 교체 엔진 — 문맥 이해 기반
 *
 * 문자열 치환의 한계를 넘는다:
 *   - 캐릭터 이름만 바꾸면 그 캐릭터에 맞지 않는 태그가 남는다
 *   - "1girl, smile, bikini" 가 새 캐릭터에 맞는지 LLM 이 판단해야 한다
 *
 * GemmaStudio 의 기존 expandCreatorPrompt 를 재사용한다.
 * 새 제공자·새 모델 연결 없음. 로컬 LLM 서버 그대로.
 */
(function (root) {
  'use strict';

  /**
   * 교체 요청을 LLM 에 보낼 지시문으로 만든다.
   * 기존 프롬프트를 context 로 넘겨 "전면 재창작"을 막는다.
   */
  function buildInstruction(options) {
    const o = options || {};
    const mode = o.mode === 'appearance' ? 'appearance' : 'character';
    const target = String(o.target || '').trim();
    const keeps = [];
    if (o.keepPose !== false) keeps.push('포즈·동작');
    if (o.keepClothing !== false) keeps.push('의상·소품');
    if (o.keepComposition !== false) keeps.push('구도·카메라');
    if (o.keepBackground !== false) keeps.push('배경·공간');
    keeps.push('인물 수량');

    const keepText = keeps.join(', ');

    if (mode === 'character') {
      return [
        '아래 [기존 프롬프트]에서 캐릭터만 교체하세요.',
        '[새 캐릭터] ' + target,
        '[반드시 유지] ' + keepText + ', 품질 태그, 화면 문자',
        '[교체 대상] 캐릭터 이름, 그 캐릭터 고유의 머리색·헤어스타일·눈 색',
        '[네거티브]',
        '기존 네거티브가 있으면 새 캐릭터에 맞게 조정하세요.',
        '(예: 새 캐릭터 머리색이 들어 있으면 그 색을 네거티브에서 빼세요.)',
        '출력은 아래 형식 그대로 두 줄로만 쓰세요.',
        'POSITIVE: <교체된 프롬프트>',
        'NEGATIVE: <조정된 네거티브. 없으면 원문 유지>',
        '[주의]',
        '1. 새 캐릭터의 전용 의상·소품·배경을 임의로 추가하지 마세요.',
        '2. 기존 장면의 포즈·의상·구도·배경 문장은 그대로 두세요.',
        '3. 새 캐릭터의 외형을 모른다면 이름만 넣고 외형을 지어내지 마세요.',
        '4. 기존 프롬프트의 형식(태그/자연어/혼합)을 그대로 유지하세요.',
        '5. POSITIVE:, NEGATIVE: 외에 다른 말은 쓰지 마세요.',
      ].join('\n');
    }

    return [
      '아래 [기존 프롬프트]에서 외형 묘사만 수정하세요.',
      '[수정 내용] ' + target,
      '[반드시 유지] ' + keepText + ', 캐릭터 정체성, 품질 태그',
      '[네거티브]',
      '기존 네거티브가 있으면 수정 내용에 맞게 조정하세요.',
      '출력은 아래 형식 그대로 두 줄로만 쓰세요.',
      'POSITIVE: <수정된 프롬프트>',
      'NEGATIVE: <조정된 네거티브. 없으면 원문 유지>',
      '[주의]',
      '1. 캐릭터 이름은 바꾸지 마세요.',
      '2. 지정된 외형만 바꾸고 나머지는 그대로 두세요.',
      '3. 기존 프롬프트의 형식을 그대로 유지하세요.',
      '4. POSITIVE:, NEGATIVE: 외에 다른 말은 쓰지 마세요.',
    ].join('\n');
  }

  /** expandCreatorPrompt 호출 — 기존 IPC 채널 재사용 */
  async function rewriteViaLlm(prompt, options) {
    const gemma = root.gemma;
    if (!gemma || typeof gemma.expandCreatorPrompt !== 'function') {
      return { ok: false, reason: 'LLM 함수를 찾을 수 없습니다.' };
    }

    const instruction = buildInstruction(options);
    const kind = detectKind();

    const started = Date.now();
    let result;
    try {
      result = await gemma.expandCreatorPrompt({
        kind: kind,
        request: instruction,
        context: '기존 프롬프트:\n' + prompt,
        fallback: prompt,
        appearance: false,
        animaProfile: kind === 'anima' && typeof creatorAnimaProfileId === 'function' ? creatorAnimaProfileId() : undefined
      });
    } catch (error) {
      return {
        ok: false,
        reason: 'LLM 호출 실패: ' + (error && error.message || error),
      };
    }

    const elapsed = Date.now() - started;
    const raw = result && (result.prompt || result.positive);
    const via = (result && result.conversion && result.conversion.via) || 'unknown';

    if (!raw || !String(raw).trim()) {
      return { ok: false, reason: 'LLM 이 빈 결과를 반환했습니다.', via: via };
    }

    // POSITIVE: / NEGATIVE: 형식 파싱
    const parsed = parseReply(String(raw));

    // LLM 이 원문을 그대로 돌려준 경우 = 실패로 간주
    if (parsed.positive.trim() === String(prompt).trim()) {
      return {
        ok: false,
        reason: 'LLM 이 프롬프트를 바꾸지 않았습니다. (via: ' + via + ')',
        via: via,
      };
    }

    return {
      ok: true,
      after: parsed.positive.trim(),
      negative: parsed.negative.trim(),
      negativeProvided: parsed.hasNegative,
      via: via,
      elapsedMs: elapsed,
    };
  }

  /**
   * LLM 응답에서 POSITIVE / NEGATIVE 를 분리한다.
   * 형식을 지키지 않으면 전체를 positive 로 본다.
   */
  function parseReply(text) {
    const src = String(text || '').trim();
    const posMatch = /POSITIVE\s*[:：]\s*([\s\S]*?)(?=\n\s*NEGATIVE\s*[:：]|$)/i.exec(src);
    const negMatch = /NEGATIVE\s*[:：]\s*([\s\S]*)$/i.exec(src);

    if (posMatch) {
      return {
        positive: posMatch[1].replace(/^["'`]|["'`]$/g, '').trim(),
        negative: negMatch ? negMatch[1].replace(/^["'`]|["'`]$/g, '').trim() : '',
        hasNegative: !!negMatch,
      };
    }

    // 형식 미준수 → 전체를 positive 로
    return {
      positive: src.replace(/^```[\w]*\n?|\n?```$/g, '').trim(),
      negative: '',
      hasNegative: false,
    };
  }

  /** 현재 활성 모델 종류 */
  function detectKind() {
    const candidates = [
      ['creatorAnimaPrompt', 'anima'],
      ['creatorMossPrompt', 'moss'],
      ['creatorQwenPrompt', 'qwen'],
      ['creatorRealPrompt', 'real'],
      ['creatorTextVideoPrompt', 'video'],
    ];
    for (const pair of candidates) {
      const el = document.getElementById(pair[0]);
      if (el && el.offsetParent !== null) return pair[1];
    }
    for (const pair of candidates) {
      const el = document.getElementById(pair[0]);
      if (el && el.value) return pair[1];
    }
    return 'real';
  }

  /**
   * 변경 내역 계산 — 적용 후 비교용
   */
  function diffSummary(before, after) {
    const tokenize = function (text) {
      return String(text || '').toLowerCase()
        .split(/[,\n]/)
        .map(function (t) { return t.trim(); })
        .filter(Boolean);
    };
    const a = tokenize(before);
    const b = tokenize(after);
    const setA = {};
    const setB = {};
    a.forEach(function (t) { setA[t] = true; });
    b.forEach(function (t) { setB[t] = true; });

    const removed = a.filter(function (t) { return !setB[t]; });
    const added = b.filter(function (t) { return !setA[t]; });
    const kept = a.filter(function (t) { return setB[t]; });

    // 주요 요소 보존 확인
    const KEEP_MARKERS = {
      pose: ['sitting', 'standing', 'lying', 'kneeling', 'walking',
        'running', 'holding', 'squatting'],
      clothing: ['bikini', 'dress', 'shirt', 'skirt', 'uniform',
        'swimsuit', 'jacket', 'coat', 'stockings'],
      camera: ['full body', 'upper body', 'from side', 'from behind',
        'side view', 'portrait', 'close-up'],
      background: ['background', 'indoors', 'outdoors', 'office',
        'beach', 'room', 'sky'],
      count: ['1girl', '1boy', '2girls', '2boys', 'solo', 'multiple'],
    };
    const verified = {};
    Object.keys(KEEP_MARKERS).forEach(function (key) {
      const markers = KEEP_MARKERS[key];
      const hadBefore = a.some(function (t) {
        return markers.some(function (m) { return t.indexOf(m) >= 0; });
      });
      if (!hadBefore) return;
      const stillThere = b.some(function (t) {
        return markers.some(function (m) { return t.indexOf(m) >= 0; });
      });
      verified[key] = stillThere;
    });

    const failed = Object.keys(verified).filter(function (k) {
      return !verified[k];
    });

    return {
      removed: removed.slice(0, 20),
      added: added.slice(0, 20),
      kept: kept.slice(0, 20),
      keptVerified: verified,
      needsReview: failed.length > 0,
      reviewReason: failed.length
        ? 'LLM 결과에서 일부 유지 요소가 사라졌습니다: ' + failed.join(', ')
        : '',
    };
  }

  root.GemmaCharReplaceLLM = {
    buildInstruction: buildInstruction,
    rewrite: rewriteViaLlm,
    detectKind: detectKind,
    diffSummary: diffSummary,
  };
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-3: 캐릭터 검색 — 한국어 이름으로 정식 태그 찾기
 *
 * 왜 이 방식인가
 * -------------
 * "젠틸돈나를 하츠네 미쿠로" 같은 자연어는 해석이 필요하고 틀리기 쉽다.
 * 캐릭터 태그를 직접 고르면 정식 표기가 확정된다.
 *
 * 데이터: danbooru-tags-characters-kr (MIT, 60,002명)
 *   hatsune miku → 키워드: 하츠네 미쿠, 미쿠, 보컬로이드
 *
 * LLM 은 이 위에서 "외형 태그 보완"만 담당한다.
 */
(function (root) {
  'use strict';

  const state = {
    index: null,        // [{tag, path, kw, desc, count}]
    tagMap: null,       // tag -> record
    keywordMap: null,   // keyword -> [tag]
    loading: false,
    error: '',
    ready: false,
  };

  // ------------------------------------------------------------ 데이터 로드
  /**
   * CSV 텍스트를 파싱해 인덱스를 만든다.
   * 형식: tag,category,count,"[작품 > 이름] 설명. 키워드: <분류>, 이름1, 이름2"
   */
  function parseCsv(text) {
    const records = [];
    const lines = String(text || '').split(/\r?\n/);
    const PATH_RE = /^\[([^\]]+)\]\s*([\s\S]*)$/;
    const KW_RE = /키워드\s*[:：]\s*([\s\S]*)$/;

    for (const line of lines) {
      if (!line.trim()) continue;
      // 간단 CSV 파싱 (따옴표 필드 지원)
      const fields = [];
      let cur = '';
      let inQuote = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuote && line[i + 1] === '"') { cur += '"'; i += 1; }
          else inQuote = !inQuote;
        } else if (ch === ',' && !inQuote) {
          fields.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      fields.push(cur);
      if (fields.length < 4) continue;

      const tag = fields[0].trim();
      if (!tag) continue;
      const category = fields[1].trim();
      if (category && category !== '4') continue;   // 캐릭터만

      const countText = fields[2].trim();
      const count = /^\d+$/.test(countText) ? Number(countText) : 0;
      const raw = fields[3].trim();

      const pm = PATH_RE.exec(raw);
      const path = pm ? pm[1].trim() : '';
      let body = pm ? pm[2] : raw;

      let keywords = [];
      const km = KW_RE.exec(body);
      if (km) {
        keywords = km[1].split(',').map(function (k) {
          return k.trim();
        }).filter(Boolean);
        body = body.slice(0, km.index).trim();
      }

      records.push({
        tag: tag,
        path: path,
        desc: body,
        keywords: keywords,
        count: count,
      });
    }
    return records;
  }

  /** 인덱스 구축 */
  function buildIndex(records) {
    const tagMap = {};
    const keywordMap = {};

    for (const rec of records) {
      tagMap[rec.tag] = rec;
      const keys = new Set();
      keys.add(rec.tag.toLowerCase());
      for (const kw of rec.keywords) {
        const clean = kw.replace(/^<|>$/g, '').trim().toLowerCase();
        if (clean && clean.length >= 2 && clean[0] !== '<') {
          keys.add(clean);
        }
      }
      for (const key of keys) {
        if (!keywordMap[key]) keywordMap[key] = [];
        keywordMap[key].push(rec.tag);
      }
    }
    return { tagMap: tagMap, keywordMap: keywordMap };
  }

  /** CSV 텍스트로 바로 로드 (IPC 로 받은 문자열) */
  function loadFromText(text) {
    if (state.ready) return true;
    try {
      const records = parseCsv(text);
      if (!records.length) throw new Error('캐릭터가 없습니다');
      const index = buildIndex(records);
      state.index = records;
      state.tagMap = index.tagMap;
      state.keywordMap = index.keywordMap;
      state.ready = true;
      state.error = '';
      return true;
    } catch (error) {
      state.error = '캐릭터 사전 파싱 실패: '
        + (error && error.message || error);
      return false;
    }
  }

  /** CSV 파일을 로드한다. */
  async function load(url) {
    if (state.ready || state.loading) return state.ready;
    state.loading = true;
    try {
      const response = await fetch(url || '/static/danbooru-characters.csv');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const text = await response.text();
      const records = parseCsv(text);
      if (!records.length) throw new Error('캐릭터가 없습니다');

      const index = buildIndex(records);
      state.index = records;
      state.tagMap = index.tagMap;
      state.keywordMap = index.keywordMap;
      state.ready = true;
      state.error = '';
      return true;
    } catch (error) {
      state.error = '캐릭터 사전 로드 실패: '
        + (error && error.message || error);
      return false;
    } finally {
      state.loading = false;
    }
  }

  // ------------------------------------------------------------ 검색
  /**
   * 한국어·영어 이름으로 캐릭터를 찾는다.
   * @returns {Array} 최대 limit 개
   */
  function search(query, limit) {
    if (!state.ready) return [];
    const text = String(query || '').trim().toLowerCase();
    const altText = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const max = limit || 12;

    const scored = {};
    const add = function (tag, score, reason) {
      const prev = scored[tag];
      if (!prev || prev.score < score) {
        scored[tag] = { tag: tag, score: score, reason: reason };
      }
    };

    const needles = altText && altText !== text ? [text, altText] : [text];
    for (const q of needles) {
      // 1) 키워드 정확 일치
      const exact = state.keywordMap[q];
      if (exact) {
        for (const tag of exact) add(tag, 100, '이름 일치');
      }

      // 2) 키워드 부분 일치
      for (const key of Object.keys(state.keywordMap)) {
        if (key === q) continue;
        if (key.indexOf(q) === 0) {
          for (const tag of state.keywordMap[key]) add(tag, 80, '이름 시작');
        } else if (key.indexOf(q) > 0) {
          for (const tag of state.keywordMap[key]) add(tag, 55, '이름 포함');
        }
      }

      // 3) 태그 자체 부분 일치
      for (const tag of Object.keys(state.tagMap)) {
        const low = tag.toLowerCase();
        const spaced = low.replace(/_/g, ' ');
        if (low === q || spaced === q) add(tag, 98, '태그 일치');
        else if (low.indexOf(q) === 0 || spaced.indexOf(q) === 0) add(tag, 70, '태그 시작');
        else if (low.indexOf(q) > 0 || spaced.indexOf(q) > 0) add(tag, 40, '태그 포함');
      }
    }

    const list = Object.keys(scored).map(function (tag) {
      const s = scored[tag];
      const rec = state.tagMap[tag];
      let workLabel = '';
      if (rec?.path && rec.path.includes('>')) {
        const lead = rec.path.split('>')[0].trim();
        if (lead && lead !== '캐릭터') workLabel = lead;
      }
      if (!workLabel && Array.isArray(rec?.keywords)) {
        const seriesKw = rec.keywords.find(k => !/^</.test(k) && !/^[a-z0-9_.\s()-]+$/i.test(k));
        if (seriesKw) workLabel = seriesKw;
      }
      if (!workLabel) {
        const pm = String(tag).match(/\(([^()]+)\)\s*$/);
        if (pm) workLabel = pm[1].replace(/_/g, ' ');
      }
      return {
        tag: tag,
        path: rec ? rec.path : '',
        work: workLabel,
        desc: rec ? rec.desc : '',
        count: rec ? rec.count : 0,
        score: s.score,
        reason: s.reason,
      };
    });

    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.count - a.count;
    });
    return list.slice(0, max);
  }

  /** 태그의 상세 정보 */
  function info(tag) {
    if (!state.ready) return null;
    return state.tagMap[String(tag || '').trim()] || null;
  }

  /**
   * 자동 채울 외형 태그를 제안한다.
   * 캐릭터 설명에서 머리·눈 관련 단서를 뽑는다.
   */
  function suggestAppearance(tag) {
    const rec = info(tag);
    if (!rec) return { hair: [], eyes: [], note: '' };

    const text = ((rec.desc || '') + ' ' + rec.keywords.join(' ')).toLowerCase();
    const hair = [];
    const eyes = [];

    const COLORS = ['검은', '흑발', '갈색', '금발', '은발', '백발', '흰',
      '파란', '청록', '붉은', '빨간', '분홍', '보라', '초록', '주황'];
    const EN_COLORS = { '검은': 'black', '흑발': 'black', '갈색': 'brown',
      '금발': 'blonde', '은발': 'silver', '백발': 'white', '흰': 'white',
      '파란': 'blue', '청록': 'teal', '붉은': 'red', '빨간': 'red',
      '분홍': 'pink', '보라': 'purple', '초록': 'green', '주황': 'orange' };

    for (const color of COLORS) {
      if (text.indexOf(color) >= 0) {
        const en = EN_COLORS[color];
        if (/머리|발/.test(text.slice(Math.max(0, text.indexOf(color)), text.indexOf(color) + 8))) {
          if (hair.indexOf(en + ' hair') < 0) hair.push(en + ' hair');
        }
        if (/눈/.test(text.slice(Math.max(0, text.indexOf(color)), text.indexOf(color) + 8))) {
          if (eyes.indexOf(en + ' eyes') < 0) eyes.push(en + ' eyes');
        }
      }
    }

    return {
      hair: hair,
      eyes: eyes,
      note: rec.desc || '',
    };
  }

  root.GemmaCharSearch = {
    load: load,
    loadFromText: loadFromText,
    parseCsv: parseCsv,
    search: search,
    info: info,
    suggestAppearance: suggestAppearance,
    get ready() { return state.ready; },
    get error() { return state.error; },
    get size() { return state.index ? state.index.length : 0; },
    _state: state,
  };
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-2 UI v3 — 캐릭터 선택 방식
 *
 * 흐름:
 *   1) 캐릭터 검색 (한국어) → 후보 목록
 *   2) 선택 → 정식 태그 확정
 *   3) LLM 교체 → 기존 장면 유지하며 캐릭터만 변경
 */
(function (root) {
  'use strict';

  const state = {
    preview: null,
    baseText: '',
    undoText: '',
    targetEl: null,
    busy: false,
    selected: '',
    searchTimer: 0,
    dataLoaded: false,
  };

  function $(id) { return document.getElementById(id); }

  function activePromptEl() {
    const candidates = [
      'creatorAnimaPrompt', 'creatorAnimaImagePrompt',
      'creatorMossPrompt', 'creatorQwenPrompt', 'creatorMingPrompt',
      'creatorRealPrompt', 'creatorTextVideoPrompt',
      'creatorImageVideoPrompt',
    ];
    for (const id of candidates) {
      const el = $(id);
      if (!el) continue;
      const panel = el.closest('section, .creator-panel, .creator-tab, body');
      if (panel && panel.offsetParent === null) continue;
      if (el.offsetParent !== null || el.value) return el;
    }
    for (const id of candidates) {
      const el = $(id);
      if (el && el.value) return el;
    }
    return null;
  }

  function setNote(text, kind) {
    const note = $('gs2Note');
    if (!note) return;
    note.textContent = text || '';
    note.className = 'gs2-note' + (kind ? ' ' + kind : '');
  }

  function setButton(id, enabled) {
    const el = $(id);
    if (el) el.disabled = !enabled;
  }

  /* ------------------------------------------------ 캐릭터 사전 */
  async function ensureData() {
    const CS = root.GemmaCharSearch;
    if (!CS) return false;
    if (CS.ready) { state.dataLoaded = true; return true; }
    if (state.dataLoaded) return CS.ready;

    const gemma = root.gemma;
    if (!gemma || typeof gemma.loadCharacterData !== 'function') {
      setNote('캐릭터 사전 IPC 를 찾지 못했습니다.', 'bad');
      return false;
    }

    setNote('캐릭터 사전을 불러오는 중…');
    try {
      const result = await gemma.loadCharacterData();
      if (!result || !result.ok) {
        setNote('캐릭터 사전 로드 실패: '
          + (result && result.error || '알 수 없음'), 'bad');
        return false;
      }
      const ok = await CS.loadFromText(result.text);
      state.dataLoaded = true;
      if (ok) {
        setNote('캐릭터 ' + CS.size.toLocaleString()
          + '명 준비됨 · 이름을 입력하세요');
        return true;
      }
      setNote('캐릭터 사전 파싱 실패', 'bad');
      return false;
    } catch (error) {
      setNote('캐릭터 사전 로드 실패: '
        + (error && error.message || error), 'bad');
      return false;
    }
  }

  /* ------------------------------------------------ 검색 */
  function renderResults(hits) {
    const box = $('gs2Results');
    if (!box) return;
    box.textContent = '';
    if (!hits.length) {
      const p = document.createElement('p');
      p.className = 'gs2-empty';
      p.textContent = '결과가 없습니다. 영문 태그로 시도해 보세요.';
      box.appendChild(p);
      return;
    }
    hits.forEach(function (hit) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'gs2-result';
      row.dataset.tag = hit.tag;

      const name = document.createElement('code');
      name.className = 'gs2-result-tag';
      name.textContent = hit.tag;
      row.appendChild(name);

      const meta = document.createElement('small');
      meta.className = 'gs2-result-meta';
      meta.textContent = (hit.path || '') + ' · ' + hit.reason
        + ' · ' + hit.count.toLocaleString() + ' posts';
      row.appendChild(meta);

      if (hit.desc) {
        const desc = document.createElement('small');
        desc.className = 'gs2-result-desc';
        desc.textContent = hit.desc;
        row.appendChild(desc);
      }

      row.addEventListener('click', function () {
        selectCharacter(hit);
      });
      box.appendChild(row);
    });
  }

  function selectCharacter(hit) {
    state.selected = hit.tag;
    const tagEl = $('gs2SelectedTag');
    if (tagEl) tagEl.textContent = hit.tag;
    const descEl = $('gs2SelectedDesc');
    if (descEl) {
      const bits = [];
      if (hit.path) bits.push(hit.path);
      if (hit.desc) bits.push(hit.desc);
      descEl.textContent = bits.join(' · ');
    }
    const box = $('gs2Selected');
    if (box) box.hidden = false;
    const results = $('gs2Results');
    if (results) results.textContent = '';
    const query = $('gs2Query');
    if (query) query.value = '';
    setButton('gs2ToSource', true);
    setNote('"' + hit.tag + '" 선택됨 · 원문에 넣으면 이 작품으로 고정됩니다.');
  }

  function clearSelected() {
    state.selected = '';
    const box = $('gs2Selected');
    if (box) box.hidden = true;
    setButton('gs2ToSource', false);
    setNote('');
  }

  function visiblePromptEl() {
    const candidates = [
      'creatorAnimaPrompt', 'creatorAnimaImagePrompt',
      'creatorMossPrompt', 'creatorQwenPrompt', 'creatorMingPrompt',
      'creatorRealPrompt', 'creatorTextVideoPrompt',
      'creatorImageVideoPrompt',
    ];
    for (const id of candidates) {
      const el = $(id);
      if (el && el.offsetParent !== null) return el;
    }
    return null;
  }

  function characterSourcePhrase(tag) {
    const clean = String(tag || '').trim();
    const rec = root.GemmaCharSearch && typeof root.GemmaCharSearch.info === 'function'
      ? root.GemmaCharSearch.info(clean) : null;
    const path = rec && rec.path ? rec.path : '';
    const series = String(path).split('>').map(function (part) { return part.trim(); }).filter(Boolean).pop() || '';
    const keywords = rec && rec.keywords ? rec.keywords : [];
    const hangul = keywords.map(function (word) {
      return String(word || '').replace(/^<|>$/g, '').trim();
    }).filter(function (word) {
      return /^[가-힣](?:[가-힣\s]{0,24})$/.test(word);
    }).sort(function (a, b) { return a.length - b.length; });
    const name = hangul[0] || '';
    const pin = '«' + clean + '»';
    if (name && series) return name + ' (' + series + ') ' + pin;
    if (name) return name + ' ' + pin;
    if (series) return '(' + series + ') ' + pin;
    return pin;
  }

  function insertSelectedIntoSource() {
    if (!state.selected) {
      setNote('캐릭터를 먼저 검색해서 선택하세요.', 'bad');
      return;
    }
    const el = visiblePromptEl();
    if (!el || typeof insertCreatorSourcePhrase !== 'function') {
      setNote('보이는 프롬프트 칸이 없습니다. 이미지 탭을 연 뒤 다시 누르세요.', 'bad');
      return;
    }
    const phrase = characterSourcePhrase(state.selected);
    const placed = insertCreatorSourcePhrase(el, phrase);
    if (placed === 'exists') {
      setNote('이 캐릭터는 이미 변환 전 원문에 있습니다.');
      showToast('이 캐릭터는 이미 변환 전 원문에 있습니다.');
      return;
    }
    if (!placed) {
      setNote('변환 전 원문에 넣지 못했습니다.', 'bad');
      return;
    }
    setNote('변환 전 원문에 넣었습니다. 프롬프트로 보낸 뒤 생성하면 이 캐릭터로 고정됩니다.');
    showToast('변환 전 원문에 넣었습니다. 프롬프트로 보낸 뒤 생성하면 이 작품으로 고정됩니다.');
  }

  function onQueryInput() {
    const query = $('gs2Query');
    if (!query) return;
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(async function () {
      const text = query.value.trim();
      if (!text) {
        const box = $('gs2Results');
        if (box) box.textContent = '';
        return;
      }
      const ready = await ensureData();
      if (!ready) return;
      const hits = root.GemmaCharSearch.search(text, 8);
      renderResults(hits);
    }, 220);
  }

  /* ------------------------------------------------ 교체 실행 */
  function collectOptions() {
    return {
      mode: 'character',
      target: state.selected,
      keepClothing: !!($('gs2KeepClothing') || {}).checked,
      keepComposition: !!($('gs2KeepComposition') || {}).checked,
      keepBackground: !!($('gs2KeepBackground') || {}).checked,
      keepPose: !!($('gs2KeepPose') || {}).checked,
    };
  }

  function guards() {
    const el = activePromptEl();
    if (!el) { setNote('먼저 프롬프트를 생성하세요.', 'bad'); return null; }
    const text = el.value || '';
    if (!text.trim()) { setNote('프롬프트가 비어 있습니다.', 'bad'); return null; }
    if (!state.selected) {
      setNote('캐릭터를 먼저 검색해서 선택하세요.', 'bad');
      return null;
    }
    return { el: el, text: text, options: collectOptions() };
  }

  const KEEP_LABEL = {
    clothing: '의상', pose: '포즈', camera: '구도',
    background: '배경', count: '인물 수', meta: '품질 태그',
    lora: 'LoRA',
  };

  function renderDiff(result, engineLabel) {
    const box = $('gs2Diff');
    if (box) box.hidden = false;
    const before = $('gs2Before');
    const after = $('gs2After');
    if (before) before.textContent = result.before || '';
    if (after) after.textContent = result.after || '';

    const changes = $('gs2Changes');
    if (!changes) return;
    changes.hidden = false;
    changes.textContent = '';

    if (engineLabel) {
      const tag = document.createElement('div');
      tag.className = 'gs2-keep';
      tag.textContent = '방식: ' + engineLabel;
      changes.appendChild(tag);
    }

    const line = function (label, items, cls) {
      if (!items || !items.length) return;
      const row = document.createElement('div');
      row.className = cls;
      row.textContent = label + ': ' + items.join(', ');
      changes.appendChild(row);
    };
    line('제거', result.removed, 'gs2-del');
    line('추가', result.added, 'gs2-add');

    const v = result.keptVerified || {};
    const keys = Object.keys(v);
    const ok = keys.filter(function (k) { return v[k]; });
    const bad = keys.filter(function (k) { return !v[k]; });
    if (ok.length) line('유지 확인',
      ok.map(function (k) { return KEEP_LABEL[k] || k; }), 'gs2-keep');
    if (bad.length) line('유지 실패',
      bad.map(function (k) { return KEEP_LABEL[k] || k; }), 'gs2-warn');

    if (result.needsReview) {
      const warn = document.createElement('div');
      warn.className = 'gs2-warn';
      warn.textContent = '⚠️ ' + (result.reviewReason
        || '일부 요소를 확인하지 못했습니다.');
      changes.appendChild(warn);
    }
  }

  function hideDiff() {
    const box = $('gs2Diff');
    if (box) box.hidden = true;
    const c = $('gs2Changes');
    if (c) c.hidden = true;
  }

  async function llmReplace() {
    if (state.busy) return;
    const g = guards();
    if (!g) return;

    const LLM = root.GemmaCharReplaceLLM;
    if (!LLM) { setNote('LLM 모듈 없음', 'bad'); return; }

    state.busy = true;
    setButton('gs2Llm', false);
    setButton('gs2Preview', false);
    setNote('LLM 이 문맥을 분석하는 중… (10~30초)');

    try {
      const result = await LLM.rewrite(g.text, g.options);
      state.busy = false;
      setButton('gs2Llm', true);
      setButton('gs2Preview', true);

      if (!result.ok) {
        setNote('LLM 교체 실패: ' + result.reason, 'bad');
        return;
      }

      const diff = LLM.diffSummary(g.text, result.after);
      const preview = {
        ok: true, before: g.text, after: result.after,
        message: 'LLM 교체 완료 (' + (result.elapsedMs / 1000).toFixed(1)
          + '초, ' + result.via + ')',
        removed: diff.removed, added: diff.added, kept: diff.kept,
        keptVerified: diff.keptVerified,
        needsReview: diff.needsReview,
        reviewReason: diff.reviewReason,
        // GS-18: 네거티브 보관
        negative: String(result.negative || '').trim(),
        baseNegative: (root.GemmaNegative
          ? root.GemmaNegative.readNegative() : ''),
      };

      state.preview = preview;
      state.baseText = g.text;
      state.targetEl = g.el;
      renderDiff(preview, 'LLM 문맥 이해');
      setButton('gs2Apply', true);
      setButton('gs2Cancel', true);
      setButton('gs2ToPrompt', true);
      setButton('gs2CopyCandidate', true);
      // GS-18: 네거티브가 있으면 알린다
      const hasNeg = !!(result.negative && String(result.negative).trim());
      setNote(preview.message + (hasNeg
        ? ' · 네거티브도 함께 바뀝니다.' : ''));
    } catch (error) {
      state.busy = false;
      setButton('gs2Llm', true);
      setButton('gs2Preview', true);
      setNote('LLM 교체 실패: ' + (error && error.message || error), 'bad');
    }
  }

  function quickPreview() {
    if (state.busy) return;
    const g = guards();
    if (!g) return;
    const CR = root.GemmaCharReplace;
    if (!CR) { setNote('교체 모듈 없음', 'bad'); return; }

    const result = CR.apply(g.text, g.options);
    if (!result.ok) {
      state.preview = null;
      setButton('gs2Apply', false);
      hideDiff();
      setNote(result.message || '미리보기 실패', 'bad');
      return;
    }
    state.preview = result;
    state.baseText = g.text;
    state.targetEl = g.el;
    renderDiff(result, '문자열 치환 (빠름)');
    setButton('gs2Apply', true);
    setButton('gs2Cancel', true);
    setButton('gs2ToPrompt', true);
    setButton('gs2CopyCandidate', true);
    setNote(result.message);
  }

  function apply() {
    const result = state.preview;
    const el = state.targetEl;
    if (!result || !el) return;
    if ((el.value || '') !== state.baseText) {
      setNote('미리보기 후 프롬프트가 수정되었습니다. '
        + '다시 미리보기를 만드세요.', 'bad');
      setButton('gs2Apply', false);
      return;
    }
    state.undoText = el.value;
    el.value = result.after;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));

    // GS-18: 네거티브도 함께 적용
    let negNote = '';
    const NEG = root.GemmaNegative;
    if (NEG && result.negative) {
      const kind = NEG.detectKind();
      const cur = NEG.readNegative(kind);
      const merged = NEG.mergeNegative(cur, result.negative);
      if (merged !== cur) {
        const w = NEG.writeNegative(merged, kind);
        if (w.ok) {
          state.undoNegative = cur;
          negNote = ' (네거티브도 반영)';
        }
      }
    }

    state.preview = null;
    setButton('gs2Apply', false);
    setButton('gs2Cancel', false);
    setButton('gs2Undo', true);
    setNote('적용했습니다' + negNote + '. 필요하면 "되돌리기"를 누르세요.');
    if (typeof root.showToast === 'function') {
      root.showToast('캐릭터 변경을 적용했습니다.');
    }
  }

  function cancelPreview() {
    state.preview = null;
    state.baseText = '';
    setButton('gs2Apply', false);
    setButton('gs2Cancel', false);
    hideDiff();
    setNote('미리보기를 취소했습니다.');
  }

  function undo() {
    const el = state.targetEl || activePromptEl();
    if (!el || !state.undoText) return;
    el.value = state.undoText;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    state.undoText = '';

    // GS-18: 네거티브도 되돌린다
    if (state.undoNegative !== undefined && state.undoNegative !== null) {
      const NEG = root.GemmaNegative;
      if (NEG) NEG.writeNegative(state.undoNegative);
      state.undoNegative = null;
    }

    setButton('gs2Undo', false);
    setNote('변경 전으로 되돌렸습니다.');
  }

  function updateHint() {
    const hint = $('gs2Hint');
    if (!hint) return;
    const el = activePromptEl();
    if (!el) {
      hint.textContent = '프롬프트를 생성하면 사용할 수 있습니다.';
      return;
    }
    hint.textContent = '대상: ' + (el.id || '프롬프트');
  }

  function init() {
    const bind = function (id, fn, evt) {
      const el = $(id);
      if (el) el.addEventListener(evt || 'click', fn);
    };
    bind('gs2Query', onQueryInput, 'input');
    bind('gs2ClearSelected', clearSelected);
    bind('gs2ToSource', insertSelectedIntoSource);
    bind('gs2Llm', llmReplace);
    bind('gs2Preview', quickPreview);
    bind('gs2Apply', apply);
    bind('gs2Cancel', cancelPreview);
    bind('gs2Undo', undo);

    const panel = $('gs2Panel');
    if (panel) {
      panel.addEventListener('toggle', function () {
        if (panel.open) updateHint();
      });
    }
    // 처음 열 때 사전 미리 로드
    const toggle = $('gs2Toggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        ensureData();
      });
    }
    updateHint();
  }

  root.GemmaCharReplaceUI = {
    init: init,
    llmReplace: llmReplace,
    quickPreview: quickPreview,
    apply: apply,
    cancel: cancelPreview,
    undo: undo,
    ensureData: ensureData,
    selectCharacter: selectCharacter,
    _state: state,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-4: 프롬프트 적용 + 시드 표시 개선
 *
 * 요청 1) 변경 후보를 실제 프롬프트 입력란에 넣는 기능 (복사 가능)
 * 요청 2) "매번 랜덤 시드" 해제 시 마지막 사용 시드를 입력칸에 채우기
 */
(function (root) {
  'use strict';

  /* ============================================================
     요청 2) 시드 표시 개선
     - 랜덤 시드 체크 해제 → 마지막 사용 시드를 입력칸에 채운다
     - 생성 완료 시 마지막 시드를 기억한다
     ============================================================ */

  const lastSeed = {};   // kind -> seed

  const KIND_IDS = {
    anima: { seed: 'creatorAnimaSeed', random: 'creatorAnimaRandomSeed', used: 'creatorAnimaUsedSeed' },
    real: { seed: 'creatorRealSeed', random: 'creatorRealRandomSeed', used: 'creatorRealUsedSeed' },
    moss: { seed: 'creatorMossSeed', random: 'creatorMossRandomSeed', used: 'creatorMossUsedSeed' },
    qwen: { seed: 'creatorQwenSeed', random: 'creatorQwenRandomSeed', used: 'creatorQwenUsedSeed' },
    ming: { seed: 'creatorMingSeed', random: 'creatorMingRandomSeed', used: 'creatorMingUsedSeed' },
    video: { seed: 'creatorVideoSeed', random: 'creatorVideoRandomSeed', used: 'creatorVideoUsedSeed' },
  };

  function $(id) { return document.getElementById(id); }

  /** 생성 이벤트에서 시드를 가로채 기억한다 */
  function captureSeed(kind, seed) {
    if (!kind || !Number.isSafeInteger(seed) || seed < 0) return;
    lastSeed[kind] = seed;
    const ids = KIND_IDS[kind];
    if (!ids) return;
    const output = $(ids.used);
    if (output) output.textContent = '사용 시드: ' + seed;
  }

  /** 랜덤 시드 체크 해제 시 입력칸 채우기 */
  function onRandomToggle(kind) {
    const ids = KIND_IDS[kind];
    if (!ids) return;
    const random = $(ids.random);
    const seedInput = $(ids.seed);
    if (!random || !seedInput) return;

    if (random.checked) {
      // 랜덤이면 입력칸은 비활성 느낌으로
      seedInput.removeAttribute('readonly');
      return;
    }

    // 고정 모드 — 마지막 사용 시드를 채운다. 0은 비어 있는 값이 아니다.
    const remembered = lastSeed[kind];
    if (remembered !== undefined) {
      seedInput.value = String(remembered);
      seedInput.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (seedInput.value.trim() === '') {
      seedInput.value = String(Math.floor(Math.random() * 1e9));
      seedInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 숫자를 넣으면 그 시드로 고정하고, 칸을 비우면 랜덤으로 되돌린다.
  // 체크 이벤트를 다시 보내면 방금 입력한 값을 마지막 시드로 덮어쓴다.
  function onSeedInput(kind) {
    const ids = KIND_IDS[kind];
    const random = $(ids.random);
    const seedInput = $(ids.seed);
    if (!random || !seedInput) return;
    const raw = seedInput.value.trim();
    if (!raw) {
      if (!random.checked) random.checked = true;
      return;
    }
    if (random.checked) random.checked = false;
  }

  function parseUsedSeedText(text) {
    const m = String(text || '').match(/(\d+)\s*$/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }

  function applyUsedSeed(kind) {
    const ids = KIND_IDS[kind];
    if (!ids) return null;
    const used = $(ids.used);
    const seedInput = $(ids.seed);
    const random = $(ids.random);
    const seed = parseUsedSeedText(used?.textContent);
    if (seed === null || !seedInput) {
      if (typeof showToast === 'function') showToast('복원할 직전 사용 시드가 없습니다.');
      return null;
    }
    seedInput.value = String(seed);
    if (random) random.checked = false;
    seedInput.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof showToast === 'function') showToast(`사용 시드 ${seed}을(를) 고정했습니다.`);
    return seed;
  }

  function bindSeedFix() {
    const applyBtn = $('creatorAnimaApplyUsedSeed');
    if (applyBtn && applyBtn.dataset.gsUsedSeedBound !== '1') {
      applyBtn.dataset.gsUsedSeedBound = '1';
      applyBtn.addEventListener('click', function () {
        applyUsedSeed('anima');
      });
    }
    Object.keys(KIND_IDS).forEach(function (kind) {
      const ids = KIND_IDS[kind];
      const random = $(ids.random);
      if (!random || random.dataset.gs4Bound === '1') return;
      random.dataset.gs4Bound = '1';
      random.addEventListener('change', function () {
        onRandomToggle(kind);
      });
      const seedInput = $(ids.seed);
      if (seedInput && seedInput.dataset.gs4SeedBound !== '1') {
        seedInput.dataset.gs4SeedBound = '1';
        seedInput.addEventListener('input', function () {
          onSeedInput(kind);
        });
      }
    });

    // generateCreator / 생성 결과에서 시드를 읽어 기억
    const gemma = root.gemma;
    if (gemma && typeof gemma.onCreatorGeneration === 'function') {
      gemma.onCreatorGeneration(function (update) {
        if (!update) return;
        const kinds = { Video: 'video', Real: 'real', Anima: 'anima',
                        Qwen: 'qwen', Moss: 'moss', Ming: 'ming' };
        const kind = kinds[update.kind] || String(update.kind || '').toLowerCase();
        if (['running', 'complete'].indexOf(update.state) >= 0) {
          captureSeed(kind, update.seed);
        }
      });
    }
  }

  /* ============================================================
     요청 1) 변경 후보 → 실제 프롬프트 입력란에 적용 + 복사
     ============================================================ */

  function activePromptEl() {
    const candidates = [
      'creatorAnimaPrompt', 'creatorAnimaImagePrompt',
      'creatorMossPrompt', 'creatorQwenPrompt', 'creatorMingPrompt',
      'creatorRealPrompt', 'creatorTextVideoPrompt',
      'creatorImageVideoPrompt',
    ];
    for (const id of candidates) {
      const el = $(id);
      if (!el) continue;
      if (el.offsetParent !== null || el.value) return el;
    }
    return null;
  }

  /** 변경 후보를 프롬프트 입력란에 직접 넣는다 */
  function applyToPrompt() {
    const UI = root.GemmaCharReplaceUI;
    if (!UI) return;
    const preview = UI._state && UI._state.preview;
    if (!preview || !preview.after) {
      setNote('먼저 미리보기를 만드세요.', 'bad');
      return;
    }
    const el = UI._state.targetEl || activePromptEl();
    if (!el) {
      setNote('프롬프트 입력란을 찾지 못했습니다.', 'bad');
      return;
    }
    if ((el.value || '') !== UI._state.baseText) {
      setNote('미리보기 후 프롬프트가 수정되었습니다. '
        + '다시 미리보기를 만드세요.', 'bad');
      return;
    }
    UI._state.undoText = el.value;
    el.value = preview.after;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));

    // GS-18: 네거티브도 함께 넣는다
    let negNote = '';
    const NEG = root.GemmaNegative;
    if (NEG && preview.negative) {
      const kind = NEG.detectKind();
      const cur = NEG.readNegative(kind);
      const merged = NEG.mergeNegative(cur, preview.negative);
      if (merged !== cur) {
        const w = NEG.writeNegative(merged, kind);
        if (w.ok) {
          UI._state.undoNegative = cur;
          negNote = ' 네거티브도 함께 넣었습니다.';
        }
      }
    }

    UI._state.preview = null;
    setNote('프롬프트 입력란에 넣었습니다.' + negNote
      + ' 필요하면 "되돌리기"를 누르세요.');
    const applyBtn = $('gs2Apply');
    if (applyBtn) applyBtn.disabled = true;
    const undoBtn = $('gs2Undo');
    if (undoBtn) undoBtn.disabled = false;
    if (typeof root.showToast === 'function') {
      root.showToast('프롬프트 입력란에 적용했습니다.');
    }
  }

  /** 변경 후보를 클립보드에 복사 */
  async function copyCandidate() {
    const UI = root.GemmaCharReplaceUI;
    if (!UI) return;
    const preview = UI._state && UI._state.preview;
    if (!preview || !preview.after) {
      setNote('먼저 미리보기를 만드세요.', 'bad');
      return;
    }
    try {
      if (root.gemma && typeof root.gemma.copyPromptText === 'function') {
        await root.gemma.copyPromptText(preview.after);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(preview.after);
      }
      setNote('변경 후보를 복사했습니다.');
      if (typeof root.showToast === 'function') {
        root.showToast('복사했습니다.');
      }
    } catch (error) {
      setNote('복사 실패: ' + (error && error.message || error), 'bad');
    }
  }

  function setNote(text, kind) {
    const note = $('gs2Note');
    if (!note) return;
    note.textContent = text || '';
    note.className = 'gs2-note' + (kind ? ' ' + kind : '');
  }

  function bindPromptApply() {
    const applyBtn = $('gs2ToPrompt');
    if (applyBtn && applyBtn.dataset.gs4Bound !== '1') {
      applyBtn.dataset.gs4Bound = '1';
      applyBtn.addEventListener('click', applyToPrompt);
    }
    const copyBtn = $('gs2CopyCandidate');
    if (copyBtn && copyBtn.dataset.gs4Bound !== '1') {
      copyBtn.dataset.gs4Bound = '1';
      copyBtn.addEventListener('click', copyCandidate);
    }
  }

  function init() {
    bindSeedFix();
    bindPromptApply();
    // 패널이 나중에 열릴 수 있으므로 재시도
    let tries = 0;
    const timer = setInterval(function () {
      bindSeedFix();
      bindPromptApply();
      tries += 1;
      if (tries > 20) clearInterval(timer);
    }, 500);
  }

  root.GemmaGS4 = {
    init: init,
    applyToPrompt: applyToPrompt,
    copyCandidate: copyCandidate,
    captureSeed: captureSeed,
    onRandomToggle: onRandomToggle,
    get lastSeeds() { return lastSeed; },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-18: 네거티브 프롬프트 적용
 *
 * 문제: LLM 이 negative 를 반환해도 UI 가 버린다.
 * 해결: 미리보기·적용·프롬프트 넣기 모든 경로에서 네거티브도 함께 반영한다.
 */
(function (root) {
  'use strict';

  /** 모델별 네거티브 입력란 */
  const NEGATIVE_IDS = {
    anima: ['creatorAnimaNegative', 'creatorAnimaRandomNegative'],
    real: ['creatorRealNegative', 'creatorRealRandomNegative'],
    moss: ['creatorMossNegative'],
    qwen: ['creatorQwenNegative'],
    ming: ['creatorMingNegative'],
    video: ['creatorVideoNegative', 'creatorTextVideoNegative'],
  };

  function $(id) { return document.getElementById(id); }

  /** 현재 활성 모델 종류 */
  function detectKind() {
    const order = ['creatorAnimaPrompt', 'creatorRealPrompt', 'creatorMossPrompt',
                   'creatorQwenPrompt', 'creatorMingPrompt', 'creatorTextVideoPrompt'];
    const kinds = ['anima', 'real', 'moss', 'qwen', 'ming', 'video'];
    for (let i = 0; i < order.length; i += 1) {
      const el = $(order[i]);
      if (el && (el.offsetParent !== null || el.value)) return kinds[i];
    }
    return 'anima';
  }

  /** 네거티브 입력란 찾기 */
  function findNegativeEl(kind) {
    const ids = NEGATIVE_IDS[kind] || [];
    for (const id of ids) {
      const el = $(id);
      if (el) return el;
    }
    return null;
  }

  /** 현재 네거티브 값 읽기 */
  function readNegative(kind) {
    const el = findNegativeEl(kind || detectKind());
    return el ? String(el.value || '') : '';
  }

  /** 네거티브 쓰기 */
  function writeNegative(text, kind) {
    const k = kind || detectKind();
    const el = findNegativeEl(k);
    if (!el) return { ok: false, reason: '입력란 없음 (' + k + ')' };
    el.value = String(text || '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, id: el.id };
  }

  /**
   * 네거티브 병합 — 기존 값에 새 값을 합치되 중복은 제거
   * LLM 이 만든 네거티브가 비어 있으면 기존 값을 그대로 둔다.
   */
  function mergeNegative(before, after) {
    const split = function (text) {
      return String(text || '')
        .split(/[,\n]/)
        .map(function (t) { return t.trim().toLowerCase(); })
        .filter(Boolean);
    };
    const oldTokens = split(before);
    const newTokens = split(after);
    if (!newTokens.length) return before;

    const seen = {};
    const merged = [];
    // 새 값 우선, 그 다음 기존 값 중 없는 것
    for (const t of newTokens.concat(oldTokens)) {
      if (seen[t]) continue;
      seen[t] = true;
      merged.push(t);
    }
    return merged.join(', ');
  }

  /** UI 상태에 네거티브 보관 */
  function attachNegativeToPreview(UI, negative, baseNegative) {
    if (!UI || !UI._state) return;
    const st = UI._state;
    if (!st.preview) return;
    st.preview.negative = negative || '';
    st.preview.baseNegative = baseNegative || '';
  }

  root.GemmaNegative = {
    detectKind: detectKind,
    findNegativeEl: findNegativeEl,
    readNegative: readNegative,
    writeNegative: writeNegative,
    mergeNegative: mergeNegative,
    attachNegativeToPreview: attachNegativeToPreview,
    NEGATIVE_IDS: NEGATIVE_IDS,
  };
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-9: 갤러리 다중선택 + 메타 일괄 기록 + EXIF 상세 보기
 *
 * 1) 다중선택: 체크박스로 여러 이미지 선택 → 일괄 액션
 * 2) 메타 일괄 기록: 선택한 이미지에 프롬프트 정보를 PNG 에 주입
 * 3) EXIF 상세 보기: 전체 메타를 모달로 표시 + 복사
 *
 * 이미지 파일을 수정하므로 백업을 먼저 만든다.
 */
(function (root) {
  'use strict';

  const store = {
    selected: new Set(),
    items: new Map(),      // path -> item
    metaCache: {},
    busy: {},
  };

  const KIND_LABEL = {
    video: 'H3 영상', real: '실사 Krea2', anima: 'Anima 2D',
    qwen: 'Qwen Image', moss: 'MOSS SFT', ming: 'Ming Design',
  };

  function $(id) { return document.getElementById(id); }

  function toast(text, bad) {
    if (typeof root.showToast === 'function') root.showToast(text, bad);
  }

  /* ------------------------------------------------ 카드 → 파일 경로 */
  function itemFromCard(card) {
    const img = card.querySelector('img');
    const video = card.querySelector('video');
    const media = img || video;
    if (!media) return null;

    const src = media.getAttribute('src') || media.currentSrc || '';
    if (!src) return null;

    let filePath = src;
    if (filePath.indexOf('file://') === 0) {
      try { filePath = decodeURIComponent(filePath.replace('file://', '')); }
      catch (e) { /* keep */ }
    }
    filePath = filePath.split('?')[0];

    const nameEl = card.querySelector('.creator-gallery-copy strong');
    const name = nameEl ? nameEl.textContent.trim()
      : filePath.split(/[\\/]/).pop();

    let kind = 'real';
    if (/^Anima/i.test(name)) kind = 'anima';
    else if (/^MOSS/i.test(name)) kind = 'moss';
    else if (/^Qwen/i.test(name)) kind = 'qwen';
    else if (/^Ming/i.test(name)) kind = 'ming';
    else if (/^MiniMaxH3/i.test(name) || video) kind = 'video';

    return { path: filePath, url: src, name, kind, isVideo: !!video };
  }

  /* ------------------------------------------------ 메타 읽기 */
  async function fetchMeta(item) {
    if (!item || !item.path) return null;
    if (store.metaCache[item.path] !== undefined) return store.metaCache[item.path];
    if (store.busy[item.path]) return null;
    const gemma = root.gemma;
    if (!gemma || typeof gemma.readImageMeta !== 'function') return null;

    store.busy[item.path] = true;
    try {
      const r = await gemma.readImageMeta({ url: item.path });
      store.metaCache[item.path] = r && r.ok ? r : null;
      return store.metaCache[item.path];
    } catch (e) {
      store.metaCache[item.path] = null;
      return null;
    } finally {
      store.busy[item.path] = false;
    }
  }

  function metaLines(meta) {
    if (!meta) return [];
    const out = [];
    const c = meta.comfy;
    if (c) {
      if (c.model) out.push({ text: c.model.replace(/\.safetensors$/i, ''), strong: true });
      if (c.size) out.push({ text: c.size });
      const parts = [];
      if (c.steps) parts.push(c.steps + '스텝');
      if (c.cfg) parts.push('CFG ' + c.cfg);
      if (c.sampler) parts.push(c.sampler);
      if (parts.length) out.push({ text: parts.join(' · ') });
      if (c.seed) out.push({ text: '시드 ' + c.seed });
    } else {
      if (meta.width && meta.height) out.push({ text: meta.width + 'x' + meta.height, strong: true });
      if (meta.format) out.push({ text: meta.format });
    }
    return out;
  }

  /* ------------------------------------------------ 다중선택 */
  function updateSelectionBar() {
    const bar = $('gs9SelectBar');
    if (!bar) return;
    const n = store.selected.size;
    bar.hidden = n === 0;
    const count = $('gs9SelCount');
    if (count) count.textContent = n + '개 선택';
  }

  function toggleSelect(card, item) {
    const key = item.path;
    if (store.selected.has(key)) {
      store.selected.delete(key);
      card.classList.remove('gs9-selected');
      const cb = card.querySelector('.gs9-check');
      if (cb) cb.checked = false;
    } else {
      store.selected.add(key);
      store.items.set(key, item);
      card.classList.add('gs9-selected');
      const cb = card.querySelector('.gs9-check');
      if (cb) cb.checked = true;
    }
    updateSelectionBar();
  }

  function clearSelection() {
    store.selected.clear();
    const gallery = $('creatorGallery');
    if (gallery) {
      gallery.querySelectorAll('.gs9-selected').forEach(function (c) {
        c.classList.remove('gs9-selected');
        const cb = c.querySelector('.gs9-check');
        if (cb) cb.checked = false;
      });
    }
    updateSelectionBar();
  }

  /* ------------------------------------------------ 일괄 액션 */
  async function bulkCopyPrompts() {
    const paths = Array.from(store.selected);
    if (!paths.length) return;
    const lines = [];
    for (const p of paths) {
      const meta = await fetchMeta({ path: p });
      if (meta && meta.comfy && meta.comfy.positive) {
        lines.push('=== ' + p.split(/[\\/]/).pop() + ' ===');
        lines.push(meta.comfy.positive);
        lines.push('');
      }
    }
    if (!lines.length) {
      toast('선택한 이미지에 프롬프트 정보가 없습니다.', true);
      return;
    }
    await copyText(lines.join('\n'), lines.length / 3 + '개 프롬프트를 복사했습니다.');
  }

  async function bulkCopyInfo() {
    const paths = Array.from(store.selected);
    if (!paths.length) return;
    const lines = [];
    for (const p of paths) {
      const meta = await fetchMeta({ path: p });
      if (meta && meta.readable) {
        lines.push('====================');
        lines.push(meta.readable);
        lines.push('');
      }
    }
    if (!lines.length) { toast('정보가 없습니다.', true); return; }
    await copyText(lines.join('\n'), '이미지 정보를 복사했습니다.');
  }

  let bulkDeleting = false;
  async function bulkDeleteSelected() {
    if (bulkDeleting) return;
    const cards = Array.from(document.querySelectorAll('#creatorGallery .creator-gallery-item.gs9-selected'));
    const items = cards.map(cardGalleryItem).filter(item => item?.path);
    if (!items.length || typeof root.deleteCreatorGalleryItems !== 'function') return;
    bulkDeleting = true;
    clearSelection();
    try {
      await root.deleteCreatorGalleryItems(items);
    } finally {
      bulkDeleting = false;
    }
  }

  async function copyText(text, message) {
    try {
      if (root.gemma && typeof root.gemma.copyPromptText === 'function') {
        await root.gemma.copyPromptText(text);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      toast(message);
    } catch (e) {
      toast('복사 실패: ' + (e && e.message || e), true);
    }
  }

  /* ------------------------------------------------ EXIF 상세 모달 */
  function ensureModal() {
    let modal = $('gs9ExifModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'gs9ExifModal';
    modal.className = 'gs9-modal';
    modal.hidden = true;
    modal.innerHTML = [
      '<div class="gs9-modal-box">',
      '  <div class="gs9-modal-head">',
      '    <strong id="gs9ModalTitle">이미지 정보</strong>',
      '    <div class="gs9-modal-actions">',
      '      <button type="button" id="gs9ModalCopy">전체 복사</button>',
      '      <button type="button" id="gs9ModalClose">닫기</button>',
      '    </div>',
      '  </div>',
      '  <pre id="gs9ModalBody" class="gs9-modal-body"></pre>',
      '</div>',
    ].join('\n');
    document.body.appendChild(modal);

    modal.addEventListener('click', function (e) {
      if (e.target === modal) modal.hidden = true;
    });
    const close = $('gs9ModalClose');
    if (close) close.addEventListener('click', function () { modal.hidden = true; });
    return modal;
  }

  async function showExifModal(item) {
    if (root.GemmaMetaInspector && typeof root.GemmaMetaInspector.openItem === 'function') {
      return root.GemmaMetaInspector.openItem(item);
    }
    const modal = ensureModal();
    const body = $('gs9ModalBody');
    const title = $('gs9ModalTitle');
    if (!modal || !body) return;

    modal.hidden = false;
    if (title) title.textContent = item.name || '이미지 정보';
    body.textContent = '읽는 중…';

    const meta = await fetchMeta(item);
    if (!meta) {
      body.textContent = '메타데이터를 읽지 못했습니다.\n\n'
        + '이 이미지는 생성 시 프롬프트 정보가 저장되지 않았습니다.\n'
        + '새로 생성하는 이미지부터 정보가 기록됩니다.';
      return;
    }
    body.textContent = meta.readable || '정보 없음';

    const copyBtn = $('gs9ModalCopy');
    if (copyBtn) {
      copyBtn.onclick = function () {
        copyText(meta.readable || '', '이미지 정보를 복사했습니다.');
      };
    }
  }

  /* ------------------------------------------------ 카드 장식 */
  function buildActionBar(item) {
    const bar = document.createElement('div');
    bar.className = 'gs6-actions';
    bar.addEventListener('click', function (e) { e.stopPropagation(); });

    const mk = function (label, cls, fn) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gs6-btn' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        e.preventDefault();
        fn();
      });
      return b;
    };

    bar.appendChild(mk('정보 보기', 'gs6-primary',
      function () { showExifModal(item); }));
    if (!item.isVideo) {
      bar.appendChild(mk('같은 설정', '', function () {
        if (root.GemmaGallery && root.GemmaGallery.regenerate) {
          root.GemmaGallery.regenerate(item);
        }
      }));
      bar.appendChild(mk('복사', '', function () {
        if (root.GemmaGallery && root.GemmaGallery.copyPrompt) {
          root.GemmaGallery.copyPrompt(item);
        }
      }));
      if (item.originalPath || item.originalUrl) {
        bar.appendChild(mk('원본 비교', '', function () {
          state.creatorCompareSourceMode = true;
          showCreatorPreview(item);
        }));
      }
    }
    return bar;
  }

  function cardGalleryItem(card) {
    const index = Number(card?.dataset?.creatorGalleryIndex);
    const listed = state.creatorGalleryItems?.[index];
    if (listed?.path) return listed;
    return itemFromCard(card);
  }

  function iconSvg(kind) {
    if (kind === 'delete') {
      return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.6h9.6M6.1 4.6V3.2h3.8v1.4M4.5 4.6l.55 8.1h6l.55-8.1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round"/></svg>';
    }
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.15" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M8 7.15v4.05" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/><circle cx="8" cy="4.7" r=".85" fill="currentColor"/></svg>';
  }

  function ensureCardTools(card) {
    if (!card || card.querySelector('.gs-card-tools')) return;
    const tools = document.createElement('div');
    tools.className = 'gs-card-tools';
    const add = (action, label, kind) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gs-card-tool' + (action === 'delete' ? ' gs-card-tool-delete' : '');
      button.dataset.gsCardAction = action;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.innerHTML = iconSvg(kind);
      tools.appendChild(button);
    };
    add('info', '정보 보기', 'info');
    add('delete', '삭제', 'delete');
    tools.addEventListener('click', event => {
      event.stopPropagation();
      const button = event.target.closest('[data-gs-card-action]');
      if (!button) return;
      event.preventDefault();
      const current = cardGalleryItem(card);
      if (!current) return;
      if (button.dataset.gsCardAction === 'info') showExifModal(current);
      else if (button.dataset.gsCardAction === 'delete') deleteCreatorGalleryItem(current, { confirm: false });
    });
    card.appendChild(tools);
  }

  async function decorateCard(card) {
    const item = itemFromCard(card);
    if (!item) return;
    ensureCardTools(card);
    if (card.dataset.gs9Path === item.path) return;
    card.dataset.gs9Path = item.path;
    store.items.set(item.path, item);

    // 체크박스
    if (!card.querySelector('.gs9-check')) {
      const label = document.createElement('label');
      label.className = 'gs9-checkwrap';
      label.addEventListener('click', function (e) { e.stopPropagation(); });
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'gs9-check';
      cb.addEventListener('change', function () { toggleSelect(card, item); });
      label.appendChild(cb);
      card.appendChild(label);
    }

    const copy = card.querySelector('.creator-gallery-copy');
    if (copy && !copy.querySelector('.gs6-kind')) {
      const badge = document.createElement('span');
      badge.className = 'gs6-kind';
      badge.textContent = KIND_LABEL[item.kind] || item.kind;
      copy.appendChild(badge);
    }

    let metaBox = card.querySelector('.gs6-meta');
    if (!metaBox) {
      metaBox = document.createElement('div');
      metaBox.className = 'gs6-meta';
      metaBox.textContent = '정보 읽는 중…';
      card.appendChild(metaBox);
    }

    if (!card.querySelector('.gs6-actions')) {
      card.appendChild(buildActionBar(item));
    }

    const meta = await fetchMeta(item);
    const lines = metaLines(meta);
    metaBox.textContent = '';
    if (lines.length) {
      lines.forEach(function (line) {
        const span = document.createElement('span');
        if (line.strong) span.className = 'gs6-meta-strong';
        span.textContent = line.text;
        metaBox.appendChild(span);
      });
    } else {
      metaBox.textContent = '메타데이터 없음';
      metaBox.classList.add('gs6-meta-empty');
    }
  }

  function decorateAll() {
    const gallery = $('creatorGallery');
    if (!gallery) return false;
    const cards = gallery.querySelectorAll('[data-creator-gallery-index]');
    if (!cards.length) return false;

    // 선택 바 삽입
    if (!$('gs9SelectBar')) {
      const bar = document.createElement('div');
      bar.id = 'gs9SelectBar';
      bar.className = 'gs9-selectbar';
      bar.hidden = true;
      bar.innerHTML = [
        '<span id="gs9SelCount">0개 선택</span>',
        '<button type="button" id="gs9BulkPrompt">프롬프트 일괄 복사</button>',
        '<button type="button" id="gs9BulkInfo">정보 일괄 복사</button>',
        '<button type="button" id="gs9BulkDelete" class="gs9-danger">선택 삭제</button>',
        '<button type="button" id="gs9BulkClear">선택 해제</button>',
      ].join('');
      gallery.parentNode.insertBefore(bar, gallery);

      const bp = $('gs9BulkPrompt');
      if (bp) bp.addEventListener('click', bulkCopyPrompts);
      const bi = $('gs9BulkInfo');
      if (bi) bi.addEventListener('click', bulkCopyInfo);
      const bd = $('gs9BulkDelete');
      if (bd) bd.addEventListener('click', bulkDeleteSelected);
      const bc = $('gs9BulkClear');
      if (bc) bc.addEventListener('click', clearSelection);
    }

    cards.forEach(function (card) {
      decorateCard(card).catch(function () {});
    });
    updateSelectionBar();
    return true;
  }

  function init() {
    let tries = 0;
    const timer = setInterval(function () {
      const ok = decorateAll();
      tries += 1;
      if (tries > 80) clearInterval(timer);
    }, 400);

    document.addEventListener('click', function (e) {
      const tab = e.target.closest('[data-creator-tab]');
      if (tab && tab.dataset.creatorTab === 'gallery') {
        setTimeout(decorateAll, 300);
        setTimeout(decorateAll, 900);
        setTimeout(decorateAll, 1800);
      }
    }, true);

    // ESC 로 모달 닫기
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        const m = $('gs9ExifModal');
        if (m && !m.hidden) m.hidden = true;
      }
    });
  }

  root.GemmaGallery = root.GemmaGallery || {};
  Object.assign(root.GemmaGallery, {
    init: init,
    decorateAll: decorateAll,
    itemFromCard: itemFromCard,
    showExifModal: showExifModal,
    clearSelection: clearSelection,
    bulkCopyPrompts: bulkCopyPrompts,
    bulkCopyInfo: bulkCopyInfo,
    bulkDeleteSelected: bulkDeleteSelected,
    fetchMeta: fetchMeta,
    _store: store,
    get selection() { return Array.from(store.selected); },
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}(typeof window !== 'undefined' ? window : globalThis));

/**
 * GS-13: 갤러리 탭 전용 레이아웃
 *
 * 요구: 갤러리에서는 하단 "프롬프트 변환" / "캐릭터 변경" / 생성 액션바를 숨기고
 *       EXIF·정보 패널을 보여준다.
 *
 * 구현: setCreatorTab 이 html 에 data 속성을 남기지 않으므로
 *       갤러리 패널의 hidden 여부를 MutationObserver 로 감시해
 *       body 에 .gs-gallery-mode 클래스를 토글한다.
 *       → CSS 는 그 클래스만 보면 된다 (Electron 버전 무관, :has 불필요)
 */
(function (root) {
  'use strict';

  function $(id) { return document.getElementById(id); }

  /* ---------------------------------------------- 갤러리 모드 토글 */
  function isGalleryOpen() {
    const panel = document.querySelector('[data-creator-panel="gallery"]');
    return panel ? !panel.hidden : false;
  }

  function applyMode() {
    const on = isGalleryOpen();
    document.body.classList.toggle('gs-gallery-mode', on);
    return on;
  }

  /* ---------------------------------------------- 정보 패널 */
  function ensureInfoPanel() {
    if ($('gs13GalleryInfo')) return $('gs13GalleryInfo');

    const gallery = $('creatorGallery');
    if (!gallery) return null;

    const section = document.createElement('section');
    section.id = 'gs13GalleryInfo';
    section.innerHTML = [
      '<div class="gs13-head">',
      '  <strong>이미지 정보 (EXIF)</strong>',
      '  <div class="gs13-actions">',
      '    <button type="button" id="gs13Copy">전체 복사</button>',
      '    <button type="button" id="gs13Clear">선택 해제</button>',
      '  </div>',
      '</div>',
      '<img id="gs13Thumb" alt="" hidden>',
      '<div id="gs13Body" class="gs13-empty">카드를 클릭하면 정보가 표시됩니다.</div>',
    ].join('\n');

    // 갤러리 패널 안, 갤러리 그리드 뒤에 넣는다
    gallery.parentNode.insertBefore(section, gallery.nextSibling);

    const copy = $('gs13Copy');
    if (copy) copy.addEventListener('click', copyCurrent);
    const clear = $('gs13Clear');
    if (clear) clear.addEventListener('click', function () {
      if (root.GemmaGallery && root.GemmaGallery.clearSelection) {
        root.GemmaGallery.clearSelection();
      }
      setBody('카드를 클릭하면 정보가 표시됩니다.', true);
      const thumb = $('gs13Thumb');
      if (thumb) { thumb.hidden = true; thumb.removeAttribute('src'); }
      currentInfo = null;
    });

    return section;
  }

  let currentInfo = '';

  function setBody(text, empty) {
    const body = $('gs13Body');
    if (!body) return;
    body.textContent = text || '';
    body.classList.toggle('gs13-empty', !!empty);
  }

  function setThumb(url) {
    const thumb = $('gs13Thumb');
    if (!thumb) return;
    if (url) { thumb.src = url; thumb.hidden = false; }
    else { thumb.hidden = true; thumb.removeAttribute('src'); }
  }

  async function copyCurrent() {
    if (!currentInfo) {
      if (typeof root.showToast === 'function') {
        root.showToast('복사할 정보가 없습니다.', true);
      }
      return;
    }
    try {
      if (root.gemma && typeof root.gemma.copyPromptText === 'function') {
        await root.gemma.copyPromptText(currentInfo);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(currentInfo);
      }
      if (typeof root.showToast === 'function') {
        root.showToast('이미지 정보를 복사했습니다.');
      }
    } catch (e) {
      if (typeof root.showToast === 'function') {
        root.showToast('복사 실패: ' + (e && e.message || e), true);
      }
    }
  }

  /** 카드 클릭 → 정보 표시 */
  async function showForCard(card) {
    const G = root.GemmaGallery;
    if (!G || typeof G.itemFromCard !== 'function') return;

    const item = G.itemFromCard(card);
    if (!item) return;

    const img = card.querySelector('img');
    setThumb(img ? img.getAttribute('src') : '');
    setBody('정보를 읽는 중…', false);

    const meta = await G.fetchMeta(item);
    if (!meta) {
      setBody('메타데이터가 없습니다.\n\n'
        + '이 이미지는 생성 시 프롬프트 정보가 저장되지 않았습니다.\n'
        + '새로 생성하는 이미지부터 정보가 자동 기록됩니다.');
      currentInfo = '';
      return;
    }
    currentInfo = meta.readable || '';
    setBody(currentInfo, !currentInfo);
  }

  /* ---------------------------------------------- 이벤트 */
  function bindGalleryClick() {
    const gallery = $('creatorGallery');
    if (!gallery || gallery.dataset.gs13Bound === '1') return;
    gallery.dataset.gs13Bound = '1';

    // 카드 클릭 → 정보 패널 갱신 (원본 라이트박스도 그대로 동작)
    gallery.addEventListener('click', function (e) {
      if (e.target.closest('.gs9-checkwrap')) return;
      if (e.target.closest('.gs6-actions, .gs-card-tools')) return;
      const card = e.target.closest('[data-creator-gallery-index]');
      if (!card) return;
      showForCard(card).catch(function () {});
    }, true);

    // 갤러리가 다시 그려지면 패널 보장
    new MutationObserver(function () {
      ensureInfoPanel();
      applyMode();
    }).observe(gallery, { childList: true });
  }

  /* ---------------------------------------------- 초기화 */
  function init() {
    let tries = 0;
    const timer = setInterval(function () {
      ensureInfoPanel();
      bindGalleryClick();
      applyMode();
      tries += 1;
      if (tries > 80) clearInterval(timer);
    }, 400);

    // 탭 전환 감지
    document.addEventListener('click', function (e) {
      const tab = e.target.closest('[data-creator-tab]');
      if (!tab) return;
      setTimeout(applyMode, 50);
      setTimeout(applyMode, 300);
      if (tab.dataset.creatorTab === 'gallery') {
        setTimeout(function () {
          ensureInfoPanel();
          bindGalleryClick();
        }, 400);
      }
    }, true);

    // 페이지 전환(hidden 변화) 감시
    const panel = document.querySelector('[data-creator-panel="gallery"]');
    if (panel) {
      new MutationObserver(applyMode).observe(panel, {
        attributes: true, attributeFilter: ['hidden'],
      });
    }

    // 전체 패널 감시 — 탭이 바뀔 때마다
    document.querySelectorAll('[data-creator-panel]').forEach(function (p) {
      new MutationObserver(applyMode).observe(p, {
        attributes: true, attributeFilter: ['hidden'],
      });
    });
  }

  root.GemmaGalleryInfo = {
    init: init,
    applyMode: applyMode,
    showForCard: showForCard,
    isGalleryOpen: isGalleryOpen,
    copyCurrent: copyCurrent,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}(typeof window !== 'undefined' ? window : globalThis));

/* ===== GS-2 끝 ===== */


/* ===== GS-34: DGX 호스트 선택 UI ===== */
(function () {
  'use strict';
  var btn = document.getElementById('gs34HostBtn');
  var pop = document.getElementById('gs34HostPop');
  var list = document.getElementById('gs34HostList');
  var autoBtn = document.getElementById('gs34HostAuto');
  var wrap = document.getElementById('gs34HostWrap');
  if (!btn || !pop || !list) return;

  var current = null;

  function api() {
    return (window.gemma && window.gemma.listDgxHosts) ? window.gemma : null;
  }

  function paint(data) {
    current = data;
    list.innerHTML = '';
    var curHost = data.current && data.current.host;
    var curPort = data.current && data.current.port;

    (data.candidates || []).forEach(function (c) {
      var isCur = !data.autoSelect && c.host === curHost && c.port === curPort;
      var row = document.createElement('button');
      row.type = 'button';
      row.style.cssText = 'display:block;width:100%;text-align:left;background:'
        + (isCur ? '#243128' : 'transparent')
        + ';color:#d8e0d9;border:0;padding:6px;font-size:12px;cursor:pointer;border-radius:4px;';
      row.innerHTML = (isCur ? '● ' : '○ ') + c.name
        + '<span style="color:#8d968e;font-size:11px;"> &nbsp;' + c.host + ':' + c.port + '</span>';
      row.onclick = function () {
        row.textContent = '연결 중…';
        var a = api();
        if (!a) return;
        a.selectDgxHost(c.id).then(function (r) {
          if (r && r.ok) {
            btn.textContent = c.name + ' ▾';
            pop.hidden = true;
            refresh();
          } else {
            row.textContent = '실패: ' + ((r && r.error) || '알 수 없음');
          }
        }).catch(function (e) {
          row.textContent = '실패: ' + e.message;
        });
      };
      list.appendChild(row);
    });

    // 자동 모드에서도 지금 응답하는 DGX1 모델과 연결 경로를 보여 준다 (Control Center 전환 후 자동 갱신).
    var active = data.active || {};
    var activeName = active.model ? String(active.model).split('/').pop() : '';
    if (data.autoSelect) {
      btn.textContent = 'DGX 자동' + (activeName ? ' · ' + activeName : ' · 연결 확인 중') + ' ▾';
    } else if (data.current && data.current.selected) {
      btn.textContent = data.current.selected.name + (activeName ? ' · ' + activeName : '') + ' ▾';
    }
    btn.title = activeName
      ? ('사용 중인 LLM: ' + active.model + (active.label ? ' · ' + active.label : ''))
      : '사용 가능한 DGX LLM 없음 (모델 전환 중이거나 연결이 끊김)';
  }

  function refresh() {
    var a = api();
    if (!a) return;
    a.listDgxHosts().then(paint).catch(function () {});
  }

  btn.onclick = function (e) {
    e.stopPropagation();
    pop.hidden = !pop.hidden;
    if (!pop.hidden) refresh();
  };

  document.addEventListener('click', function (e) {
    if (wrap && !wrap.contains(e.target)) pop.hidden = true;
  });

  if (autoBtn) {
    autoBtn.onclick = function () {
      autoBtn.textContent = '전환 중…';
      var a = api();
      if (!a) return;
      a.setDgxAuto().then(function () {
        autoBtn.textContent = '⟳ 자동 (실제 추론 지연 기준)';
        pop.hidden = true;
        refresh();
      }).catch(function () {
        autoBtn.textContent = '⟳ 자동 (실제 추론 지연 기준)';
      });
    };
  }

  document.addEventListener('DOMContentLoaded', refresh);
  setTimeout(refresh, 1500);
  // IPC only (reads the saved choice and the last probe result): no extra SSH or network polling.
  setInterval(refresh, 15000);
})();
/* ===== GS-34 끝 ===== */


/* ===== GS-50: 외형 기능 독립 실행 ===== */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  /** 자동변환이 꺼져 있을 때 외형 토글의 상태를 알린다 */
  function syncAppearanceDependency() {
    var translate = $('creatorPromptTranslateToggle');
    var translateInput = $('creatorPromptTranslateInput');
    var autoConvert = (translate && translate.checked !== false) || (translateInput && translateInput.checked !== false);
    var ids = ['creatorCharacterAppearanceField', 'creatorFcdbAppearanceField'];
    for (var i = 0; i < ids.length; i += 1) {
      var field = $(ids[i]);
      if (!field) continue;
      var label = field.querySelector('span');
      if (autoConvert) {
        field.style.opacity = '';
        field.title = field.dataset.gs50Title || field.title;
      } else {
        field.style.opacity = '0.62';
        if (!field.dataset.gs50Title) field.dataset.gs50Title = field.title || '';
        field.title = (field.dataset.gs50Title || '')
          + ' · 지금은 프롬프트 자동 변환이 꺼져 있어 원문에 외형 태그만 덧붙입니다.';
      }
      if (label) label.style.textDecoration = autoConvert ? '' : 'dotted';
    }
  }

  /** 자동변환 OFF + 외형 ON 이면, 외형만 조회해 프롬프트에 붙인다 */
  window.gs50ApplyAppearanceOnly = async function (kind, prompt, force) {
    try {
      var translate = $('creatorPromptTranslateToggle');
      var translateInput = $('creatorPromptTranslateInput');
      var autoConvert = (translate && translate.checked !== false) || (translateInput && translateInput.checked !== false);
      if (autoConvert && !force) return null;
      var wants = (typeof creatorUsesCharacterAppearance === 'function' && creatorUsesCharacterAppearance())
        || ($('creatorCharacterAppearanceInput') && $('creatorCharacterAppearanceInput').checked === true)
        || ($('creatorCharacterAppearanceToggle') && $('creatorCharacterAppearanceToggle').checked === true);
      if (!wants) return null;
      if (!window.gemma || !window.gemma.appearanceOnly) return null;
      var r = await window.gemma.appearanceOnly({
        request: String(prompt || ''),
        kind: kind,
        animaProfile: kind === 'anima' && typeof creatorAnimaProfileId === 'function' ? creatorAnimaProfileId() : undefined,
        safety: state.settings.creatorSafetyLevel,
        pinPolicyVersion: typeof creatorPinPolicyVersion === 'function' ? creatorPinPolicyVersion() : 1
      });
      if (!r || !r.ok || !r.prompt) return null;
      return r;
    } catch (e) {
      return null;
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    syncAppearanceDependency();
    var ids = ['creatorPromptTranslateToggle', 'creatorPromptTranslateInput'];
    for (var i = 0; i < ids.length; i += 1) {
      var el = $(ids[i]);
      if (el) el.addEventListener('change', function () { setTimeout(syncAppearanceDependency, 30); });
    }
    // 탭 전환 등으로 상태가 바뀔 때도 다시 계산
    setInterval(syncAppearanceDependency, 1500);
  });
})();
/* ===== GS-50 끝 ===== */

/* ===== GS-80: 선택 목록을 앱 색으로 연다. Windows 기본 팝업은 열지 않는다 ===== */
(function () {
  'use strict';

  var menu = null;
  var owner = null;
  var activeIndex = -1;

  function elOf(target) {
    if (!target) return null;
    return target.nodeType === 1 ? target : target.parentElement;
  }

  function isDropdown(select) {
    return !!(select && select.tagName === 'SELECT' && !select.multiple && Number(select.size || 0) <= 1 && !select.disabled);
  }

  function selectFromLabel(target) {
    var el = elOf(target);
    if (!el || !el.closest) return null;
    if (el.closest('input, textarea, button, select, a')) return null;
    var label = el.closest('label');
    if (!label) return null;
    var linked = label.htmlFor ? document.getElementById(label.htmlFor) : null;
    if (isDropdown(linked)) return linked;
    var controls = label.querySelectorAll('input, textarea, button, select');
    if (controls.length === 1 && isDropdown(controls[0])) return controls[0];
    return null;
  }

  function markSelect(select, open) {
    if (!select) return;
    select.classList.toggle('gs-select-open', open);
    var label = select.closest('label');
    if (label) label.classList.toggle('gs-select-open', open);
  }

  function closeMenu() {
    // Motion Prompt #053 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#053
    var current = menu;
    var select = owner;
    menu = null;
    owner = null;
    activeIndex = -1;
    markSelect(select, false);
    if (select) select.removeAttribute('aria-expanded');
    if (!current) return;
    current.classList.add('gs-select-leave');
    window.setTimeout(function () {
      if (current.hidePopover && current.matches(':popover-open')) {
        try { current.hidePopover(); } catch (err) { /* already closed */ }
      }
      current.remove();
    }, 150);
  }

  function placeMenu(select) {
    var rect = select.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.margin = '0';
    menu.style.right = 'auto';
    menu.style.bottom = 'auto';
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.style.minWidth = Math.ceil(rect.width) + 'px';
    menu.style.width = 'max-content';
    var width = menu.offsetWidth;
    var height = menu.offsetHeight;
    var top = rect.bottom + 4;
    if (top + height > window.innerHeight - 8 && rect.top - height - 4 >= 8) top = rect.top - height - 4;
    var left = rect.left;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
    if (left < 8) left = 8;
    if (top < 8) top = 8;
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function reveal(button) {
    var top = button.offsetTop;
    var bottom = top + button.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
  }

  function setActive(index) {
    activeIndex = index;
    if (!menu) return;
    var buttons = menu.querySelectorAll('.gs-select-option');
    for (var i = 0; i < buttons.length; i += 1) {
      var on = Number(buttons[i].dataset.index) === index;
      buttons[i].classList.toggle('active', on);
      if (on) {
        buttons[i].setAttribute('aria-selected', 'true');
        reveal(buttons[i]);
      } else {
        buttons[i].removeAttribute('aria-selected');
      }
    }
  }

  function addOption(opt, index) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'gs-select-option';
    button.textContent = opt.textContent || opt.label || opt.value || '';
    button.disabled = !!opt.disabled;
    button.setAttribute('role', 'option');
    button.dataset.index = String(index);
    if (opt.selected) {
      button.classList.add('active');
      button.setAttribute('aria-selected', 'true');
      activeIndex = index;
    }
    menu.appendChild(button);
  }

  function openMenu(select) {
    if (owner === select) {
      closeMenu();
      return;
    }
    closeMenu();
    if (!isDropdown(select) || !select.options.length) return;
    var rect = select.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    owner = select;
    activeIndex = select.selectedIndex;
    menu = document.createElement('div');
    menu.className = 'gs-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('popover', 'manual');
    var nodes = select.children;
    var index = 0;
    for (var c = 0; c < nodes.length; c += 1) {
      var node = nodes[c];
      if (node.tagName === 'OPTION') {
        addOption(node, index);
        index += 1;
      } else if (node.tagName === 'OPTGROUP') {
        var heading = document.createElement('div');
        heading.className = 'gs-select-group';
        heading.textContent = node.label || '';
        menu.appendChild(heading);
        var nested = node.children;
        for (var n = 0; n < nested.length; n += 1) {
          if (nested[n].tagName !== 'OPTION') continue;
          addOption(nested[n], index);
          index += 1;
        }
      }
    }
    document.body.appendChild(menu);
    var popped = false;
    if (menu.showPopover) {
      try { menu.showPopover(); popped = true; } catch (err) { popped = false; }
    }
    if (!popped) menu.removeAttribute('popover');
    select.setAttribute('aria-expanded', 'true');
    markSelect(select, true);
    placeMenu(select);
    if (activeIndex >= 0) setActive(activeIndex);
  }

  function choose(index) {
    if (!owner || !owner.options[index] || owner.options[index].disabled) return;
    var select = owner;
    var previous = select.selectedIndex;
    select.selectedIndex = index;
    var changed = select.selectedIndex !== previous;
    closeMenu();
    if (!changed) return;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function moveActive(dir) {
    if (!owner) return;
    var count = owner.options.length;
    if (!count) return;
    var index = activeIndex;
    for (var step = 0; step < count; step += 1) {
      index = (index + dir + count) % count;
      if (!owner.options[index].disabled) {
        setActive(index);
        return;
      }
    }
  }

  function matchType(letter) {
    if (!owner) return;
    var needle = letter.toLowerCase();
    var count = owner.options.length;
    for (var step = 1; step <= count; step += 1) {
      var index = (activeIndex + step + count) % count;
      var text = (owner.options[index].textContent || '').trim().toLowerCase();
      if (!owner.options[index].disabled && text.indexOf(needle) === 0) {
        setActive(index);
        return;
      }
    }
  }

  document.addEventListener('mousedown', function (event) {
    if (event.button !== 0) return;
    var el = elOf(event.target);
    if (!el) return;
    if (menu && menu.contains(el)) {
      event.preventDefault();
      return;
    }
    var select = el.tagName === 'SELECT' ? el : selectFromLabel(el);
    if (isDropdown(select) && select.closest('dialog')) {
      if (menu) closeMenu();
      return;
    }
    if (isDropdown(select)) {
      event.preventDefault();
      if (document.activeElement !== select) select.focus({ preventScroll: true });
      openMenu(select);
      return;
    }
    if (menu) closeMenu();
  }, true);

  document.addEventListener('click', function (event) {
    var el = elOf(event.target);
    if (!el) return;
    if (menu && menu.contains(el)) {
      var button = el.closest('.gs-select-option');
      if (button && !button.disabled) choose(Number(button.dataset.index));
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    var labeled = selectFromLabel(el);
    if (isDropdown(labeled) && !labeled.closest('dialog')) event.preventDefault();
  }, true);

  document.addEventListener('keydown', function (event) {
    var key = event.key;
    if (menu && owner) {
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        var select = owner;
        closeMenu();
        if (select) select.focus({ preventScroll: true });
        return;
      }
      if (key === 'Tab') {
        closeMenu();
        return;
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        moveActive(key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (key === 'Home' || key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        var count = owner.options.length;
        var start = key === 'Home' ? 0 : count - 1;
        var stepDir = key === 'Home' ? 1 : -1;
        for (var step = 0; step < count; step += 1) {
          var index = start + (stepDir * step);
          if (!owner.options[index].disabled) {
            setActive(index);
            break;
          }
        }
        return;
      }
      if (key === 'Enter' || key === ' ' || key === 'F4') {
        event.preventDefault();
        event.stopPropagation();
        if (key === 'F4') closeMenu();
        else choose(activeIndex);
        return;
      }
      if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        matchType(key);
      }
      return;
    }
    var select = document.activeElement;
    if (!isDropdown(select) || select.closest('dialog')) return;
    var opens = key === 'Enter' || key === ' ' || key === 'F4' || (event.altKey && (key === 'ArrowDown' || key === 'ArrowUp'));
    if (!opens) return;
    event.preventDefault();
    event.stopPropagation();
    openMenu(select);
  }, true);

  window.addEventListener('resize', closeMenu);
  document.addEventListener('scroll', function (event) {
    if (!menu) return;
    var target = event.target;
    if (target === menu || (target && menu.contains && menu.contains(target))) return;
    closeMenu();
  }, true);
  document.addEventListener('focusin', function (event) {
    if (!menu || !owner) return;
    var el = elOf(event.target);
    if (el === owner || (el && menu.contains(el))) return;
    closeMenu();
  });
})();
/* ===== GS-80 끝 ===== */

/* ===== GS-97: 수량 스테퍼, 선택 화살표, 기능 설명 툴팁 ===== */
(function () {
  'use strict';
  // Motion Prompt #063 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#063
  // Motion Prompt #053 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#053

  function placeChevrons() {
    document.querySelectorAll('.creator-editor .gs-chevron').forEach(function (mark) {
      var select = mark.previousElementSibling;
      var label = mark.parentElement;
      if (!select || select.tagName !== 'SELECT' || !label) return;
      if (window.getComputedStyle(label).position === 'static') label.style.position = 'relative';
      var lr = label.getBoundingClientRect();
      var sr = select.getBoundingClientRect();
      if (sr.width < 2 || sr.height < 2) return;
      mark.style.top = (sr.top - lr.top + (sr.height / 2) - 4) + 'px';
      mark.style.left = (sr.right - lr.left - 18) + 'px';
    });
  }

  function installChevrons() {
    document.querySelectorAll('.creator-editor select').forEach(function (select) {
      if (select.nextElementSibling && select.nextElementSibling.classList && select.nextElementSibling.classList.contains('gs-chevron')) return;
      var mark = document.createElement('i');
      mark.className = 'gs-chevron';
      mark.setAttribute('aria-hidden', 'true');
      select.after(mark);
    });
    placeChevrons();
  }

  document.addEventListener('click', function (event) {
    var emptyAction = event.target.closest && event.target.closest('#creatorPreviewEmptyCta, [data-gs72-gallery-cta], [data-gs72-thread-action]');
    if (emptyAction) {
      var focusPromptForTab = function (tab) {
        var map = {
          anima: 'creatorAnimaPrompt',
          real: 'creatorRealPrompt',
          video: 'creatorTextVideoPrompt',
          moss: 'creatorMossPrompt',
          qwen: 'creatorQwenPrompt',
          ming: 'creatorMingPrompt'
        };
        var el = document.getElementById(map[tab] || 'creatorAnimaPrompt');
        if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      };
      if (emptyAction.id === 'creatorPreviewEmptyCta') {
        var stageBox = document.getElementById('creatorPreviewStage');
        if (stageBox) stageBox.scrollTop = 0;
        focusPromptForTab(state.creatorTab);
        return;
      }
      if (emptyAction.hasAttribute('data-gs72-gallery-cta')) {
        if (typeof setCreatorTab === 'function') setCreatorTab('anima');
        setTimeout(function () { focusPromptForTab('anima'); }, 60);
        return;
      }
      var tAct = emptyAction.getAttribute('data-gs72-thread-action');
      if (tAct === 'clear-search' && elements.threadSearch) {
        elements.threadSearch.value = '';
        renderThreads();
        elements.threadSearch.focus();
      } else if (tAct === 'new-chat' && typeof createConversation === 'function') {
        createConversation();
      }
      return;
    }
    var button = event.target.closest && event.target.closest('[data-gs-step]');
    if (button) {
      var input = button.closest('.gs-stepper')?.querySelector('input[type="number"]') || document.getElementById('creatorGenerateCount');
      if (!input || input.disabled || button.disabled) return;
      event.preventDefault();
      var min = input.min !== '' ? Number(input.min) : -Infinity;
      var max = input.max !== '' ? Number(input.max) : Infinity;
      var step = Number(input.step || 1);
      if (!Number.isFinite(step) || step <= 0) step = 1;
      var delta = (Number(button.getAttribute('data-gs-step')) || 0) * step;
      var current = Number(input.value);
      if (!Number.isFinite(current)) current = Number.isFinite(min) ? min : 1;
      var precision = String(step).includes('.') ? String(step).split('.')[1].length : 0;
      var next = Math.min(max, Math.max(min, Number((current + delta).toFixed(precision))));
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.classList.remove('gs-step-pop');
      void input.offsetWidth;
      input.classList.add('gs-step-pop');
      button.classList.add('gs-step-press');
      window.setTimeout(function () { button.classList.remove('gs-step-press'); }, 200);
      return;
    }
    if (event.target.closest && (event.target.closest('.creator-editor') || event.target.closest('[data-creator-tab]'))) {
      window.requestAnimationFrame(placeChevrons);
      window.setTimeout(placeChevrons, 80);
    }
  });

  document.addEventListener('mouseover', function (event) {
    var small = event.target.closest && event.target.closest('.creator-lora-master small');
    if (!small) return;
    var text = (small.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && small.title !== text) small.title = text;
  });

  window.addEventListener('resize', placeChevrons);
  document.addEventListener('change', function () {
    window.requestAnimationFrame(placeChevrons);
    window.setTimeout(placeChevrons, 60);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installChevrons);
  else installChevrons();
  window.setTimeout(placeChevrons, 300);
})();
/* ===== GS-97 끝 ===== */

/* ===== GS108 모델별 권장값 관리 UI ===== */
(function initCreatorPresetManager() {
  const dialog = document.getElementById('creatorPresetDialog');
  const openBtn = document.getElementById('creatorOpenPresetManager');
  if (!dialog || !openBtn || !window.ModelPresets) return;

  const modelSelect = document.getElementById('creatorPresetModelSelect');
  const modeSelect = document.getElementById('creatorPresetModeSelect');
  const provBadge = document.getElementById('creatorPresetProvenanceBadge');
  const tierBadge = document.getElementById('creatorPresetTierBadge');
  const sourceBadge = document.getElementById('creatorPresetSourceBadge');
  const basisEl = document.getElementById('creatorPresetBasis');
  const detailsEl = document.getElementById('creatorPresetDetails');
  const noticeEl = document.getElementById('creatorPresetNotice');
  const fieldsEl = document.getElementById('creatorPresetFields');
  const fixedEl = document.getElementById('creatorPresetFixed');
  const errorsEl = document.getElementById('creatorPresetErrors');
  const previewEl = document.getElementById('creatorPresetPreview');
  const saveBtn = document.getElementById('creatorPresetSave');
  const captureBtn = document.getElementById('creatorPresetCaptureForm');
  const applyFormBtn = document.getElementById('creatorPresetApplyToForm');
  const restoreLegacyBtn = document.getElementById('creatorPresetRestoreLegacy');
  const resetModelBtn = document.getElementById('creatorPresetResetModel');
  const resetAllBtn = document.getElementById('creatorPresetResetAll');

  const TAB_LABELS = {
    anima: 'Anima (일러스트)',
    moss: 'MOSS-Image',
    real: 'Krea 2 (실사)',
    qwen: 'Qwen Image 2.1',
    ming: 'Ming-Image 0.2 Design',
    video: 'MiniMax H3 (영상)'
  };

  function currentTarget() {
    const baseTarget = window.ModelPresets.resolveTarget({ modelKey: modelSelect.value });
    const tab = baseTarget?.tab || '';
    const activeCtx = tab ? creatorPresetContext(tab) : {};
    const activeResolved = tab ? window.ModelPresets.resolveModelKey(tab, activeCtx.modelName || '') : null;
    const checkpointFile = activeResolved && activeResolved.modelKey === modelSelect.value
      ? (activeCtx.modelName || '')
      : '';
    return window.ModelPresets.resolveTarget({
      modelKey: modelSelect.value,
      modeKey: modeSelect.value,
      checkpointFile
    });
  }

  function currentPolicy() {
    const checked = dialog.querySelector('input[name="creatorPresetApplyMode"]:checked');
    return checked?.value === 'full' ? 'full' : 'steps_cfg';
  }

  function populateModels(preferredKey = '') {
    const models = window.ModelPresets.listCatalogModels(creatorModelChoicesCache || {});
    const prev = preferredKey || modelSelect.value;
    modelSelect.replaceChildren();
    for (const tab of ['anima', 'moss', 'real', 'qwen', 'ming', 'video']) {
      const groupModels = models.filter(m => m.tab === tab);
      if (!groupModels.length) continue;
      const optgroup = document.createElement('optgroup');
      optgroup.label = TAB_LABELS[tab] || tab;
      for (const m of groupModels) {
        const option = document.createElement('option');
        option.value = m.modelKey;
        option.textContent = m.label;
        optgroup.append(option);
      }
      modelSelect.append(optgroup);
    }
    if (prev && [...modelSelect.options].some(o => o.value === prev)) {
      modelSelect.value = prev;
    }
  }

  function populateModes(preferredMode = '') {
    const target = window.ModelPresets.resolveTarget({ modelKey: modelSelect.value });
    const base = window.ModelPresets.MODEL_CATALOG[target?.baseModelKey || 'anima:base'];
    const prev = preferredMode || modeSelect.value;
    modeSelect.replaceChildren();
    for (const m of Object.values(base?.modes || {})) {
      const option = document.createElement('option');
      option.value = m.modeKey;
      option.textContent = m.label;
      modeSelect.append(option);
    }
    if (prev && [...modeSelect.options].some(o => o.value === prev)) {
      modeSelect.value = prev;
    }
  }

  function readDraftValues(target) {
    const draft = {};
    for (const field of target?.editableFields || []) {
      const input = fieldsEl.querySelector(`[data-preset-field="${field}"]`);
      if (!input) continue;
      const spec = window.ModelPresets.fieldSpecFor(target, field);
      if (spec.type === 'boolean') draft[field] = input.checked;
      else if (spec.type === 'select') {
        const sample = target.defaults?.[field];
        draft[field] = typeof sample === 'number' ? Number(input.value) : input.value;
      } else {
        draft[field] = input.value === '' ? '' : Number(input.value);
      }
    }
    return draft;
  }

  function renderValidationAndPreview(target) {
    if (!target) return;
    const draft = readDraftValues(target);
    const checked = window.ModelPresets.validatePreset(target, draft);
    if (!checked.ok) {
      errorsEl.hidden = false;
      errorsEl.textContent = checked.errors.join(' · ');
    } else {
      errorsEl.hidden = true;
      errorsEl.textContent = '';
    }
    if (!target.editableFields.length) {
      previewEl.textContent = `고정 파이프라인: ${Object.entries(target.fixedFields).map(([k, v]) => `${k}=${v}`).join(' · ')}`;
      return;
    }
    const previewValues = { ...target.defaults, ...checked.normalized };
    const policy = currentPolicy();
    const parts = Object.entries(previewValues).map(([k, v]) => `${window.ModelPresets.fieldSpecFor(target, k).label}: ${v}`);
    previewEl.textContent = `유효 권장값 (${policy === 'full' ? '전체 파라미터 적용' : '스텝·CFG만 적용'}): ${parts.join(' · ')}`;
  }

  function renderFields() {
    const target = currentTarget();
    if (!target) return;
    const rec = window.ModelPresets.getEffectiveRecommendation(
      target,
      state.settings?.creatorModelRecommendations || {},
      currentPolicy()
    );
    const hasModelOverrides = Boolean(
      state.settings?.creatorModelRecommendations?.[target.modelKey]
      && Object.keys(state.settings.creatorModelRecommendations[target.modelKey]).length
    );
    provBadge.textContent = target.provenanceLabel;
    provBadge.dataset.provenance = target.provenance;
    if (tierBadge) {
      const showTier = Boolean(target.provenanceTierLabel && target.provenanceTierLabel !== target.provenanceLabel);
      tierBadge.hidden = !showTier;
      if (showTier) {
        tierBadge.textContent = target.provenanceTierLabel;
        tierBadge.dataset.tier = target.provenanceTier || '';
      }
    }
    sourceBadge.textContent = rec.source === 'user' ? '사용자 수정값' : '공식/기준 기본값';
    sourceBadge.dataset.source = rec.source;
    basisEl.textContent = target.basis;

    if (detailsEl) {
      const detailRows = [];
      if (target.sourceUrl || target.checkedDate) {
        detailRows.push(['출처 · 확인일', `${target.checkedDate || '2026-12-03'} · ${target.sourceUrl || ''}`]);
      }
      if (target.teVae) {
        detailRows.push(['TE / VAE', `${(target.teVae.textEncoders || []).join(', ')} · VAE ${target.teVae.vae || ''}`]);
      }
      if (target.negativeSupport?.summary) {
        detailRows.push(['네거티브 작동', target.negativeSupport.summary]);
      }
      if (target.promptPolicySummary) {
        detailRows.push(['프롬프트 정책', target.promptPolicySummary]);
      }
      if (target.videoSpecs) {
        detailRows.push(['영상 규격', `${target.videoSpecs.fps}fps · ${target.videoSpecs.lengthFormula} · ${(target.videoSpecs.resolutions || []).join(', ')}`]);
      }
      if (target.installedLoras?.length) {
        detailRows.push(['설치 가중치/LoRA', target.installedLoras.join(', ')]);
      }
      if (target.legacyOperational?.defaults) {
        const legacyParts = Object.entries(target.legacyOperational.defaults)
          .map(([k, v]) => `${window.ModelPresets.fieldSpecFor(target, k).label}: ${v}`)
          .join(' · ');
        const officialParts = Object.entries(target.defaults || {})
          .filter(([k]) => Object.prototype.hasOwnProperty.call(target.legacyOperational.defaults, k))
          .map(([k, v]) => `${window.ModelPresets.fieldSpecFor(target, k).label}: ${v}`)
          .join(' · ');
        detailRows.push(['샘플링 이전 비교', `현재 기본(${officialParts}) ← 이전(${legacyParts}) · ${target.legacyOperational.note || ''}`, true]);
      }
      detailsEl.hidden = detailRows.length === 0;
      detailsEl.replaceChildren(...detailRows.map(([k, v, isLegacy]) => {
        const row = document.createElement('div');
        row.className = `preset-detail-row${isLegacy ? ' is-legacy' : ''}`;
        const strong = document.createElement('strong');
        strong.textContent = k;
        const span = document.createElement('span');
        span.textContent = v;
        row.append(strong, span);
        return row;
      }));
    }

    const notices = [];
    if (target.tab === 'anima' && target.modeKey === 'snapref_mix') {
      notices.push('Anima SnapRef Mix는 v3 전용 가중치를 사용합니다. 캐릭터와 화풍 강도는 별도로 조절하며 기본값은 1입니다. CFG 1에서는 Fidelity 효과가 제한됩니다.');
    } else if (target.tab === 'anima' && target.modeKey.startsWith('snapref_')) {
      notices.push('Anima SnapRef 강도는 −3~3 로그 스케일이며 0이 학습 기본값입니다 (MOSS SnapRef 0~2 선형/기본 1과 별도 관리).');
    } else if (target.tab === 'moss' && target.modeKey === 'snapref') {
      notices.push('MOSS SnapRef 강도는 0~2 선형 스케일이며 1이 기본값입니다. 공식 기준은 Base INT8 ConvRot입니다.');
    }
    if (target.baseModelKey === 'real:turbo') {
      notices.push('Krea 2 Turbo는 스텝 8~12, CFG 0 또는 1(ComfyUI 가이던스 OFF = CLI --cfg 0.0)만 허용됩니다 (Raw 20~80스텝/CFG 2~8과 엄격 분리).');
    } else if (target.baseModelKey === 'real:raw') {
      notices.push('Krea 2 Raw는 스텝 20~80, CFG 2~8 범위입니다. Raw 체크포인트 파일이 설치되어 있어야 생성에 사용할 수 있습니다.');
    }
    if (target.baseModelKey === 'qwen:default') {
      notices.push('Qwen Image 2.1 표준 워크플로는 CFG=1 · Euler · denoise=1이 고정되어 스텝과 스케줄러만 수정할 수 있습니다.');
    } else if (target.baseModelKey === 'qwen:noctq') {
      notices.push('Noct-Q V3/V4는 전체 파라미터 적용 시 제작자 권장 CFG 3(네거티브 활성)을 사용할 수 있습니다.');
    }
    if (target.baseModelKey === 'ming:design_02') {
      notices.push('Ming-Image 0.2 Design은 BasicGuider(CFG=1) 단일 분기로 Negative Prompt를 사용하지 않으며, T2I는 Euler / Edit는 SamplerLCM이 공식 기준입니다.');
    } else if (target.baseModelKey === 'ming:design_layer_02') {
      notices.push('Ming Design Layer는 공식 80GiB BF16 기준 모델의 RTX 5090 INT8 + LatentCutToBatch 실험 분기입니다.');
    }
    if (target.isUnknownCustom) {
      notices.push('설치 폴더의 미인식 커스텀 모델입니다. 호환 탭 기본값을 임시 적용하므로 필요시 수치를 직접 저장하세요.');
    }
    if (target.legacyOperational?.defaults) {
      notices.push('이전 운영 샘플링 전환은 스텝·CFG·샘플러·스케줄러 등 샘플링 파라미터만 복원하며, 현재 프롬프트 정책과 자동 품질태그 규칙은 변경하지 않습니다.');
    }
    if (!target.editableFields.length) {
      notices.push('이 모드는 워크플로 고정 파이프라인으로 수정·저장이 제한됩니다.');
    }
    noticeEl.hidden = notices.length === 0;
    noticeEl.textContent = notices.join(' ');

    fieldsEl.replaceChildren();
    for (const field of target.editableFields) {
      const spec = window.ModelPresets.fieldSpecFor(target, field);
      const val = rec.values[field];
      const defVal = target.defaults[field];
      const label = document.createElement('label');
      if (spec.type === 'boolean') {
        label.className = 'creator-preset-check';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.dataset.presetField = field;
        input.checked = Boolean(val);
        const span = document.createElement('span');
        span.textContent = `${spec.label} (기본: ${defVal ? '켜짐' : '꺼짐'})`;
        input.addEventListener('change', () => renderValidationAndPreview(target));
        label.append(input, span);
      } else if (spec.type === 'select') {
        const title = document.createElement('span');
        title.textContent = spec.label;
        const select = document.createElement('select');
        select.dataset.presetField = field;
        for (const opt of spec.options || []) {
          const option = document.createElement('option');
          option.value = String(opt.value);
          option.textContent = opt.label;
          select.append(option);
        }
        select.value = String(val);
        const hint = document.createElement('small');
        hint.textContent = `기본값: ${defVal}`;
        select.addEventListener('change', () => renderValidationAndPreview(target));
        label.append(title, select, hint);
      } else {
        const title = document.createElement('span');
        title.textContent = spec.label;
        const input = document.createElement('input');
        input.type = 'number';
        input.dataset.presetField = field;
        if (spec.min != null) input.min = String(spec.min);
        if (spec.max != null) input.max = String(spec.max);
        if (spec.step != null) input.step = String(spec.step);
        input.value = String(val ?? defVal ?? '');
        const hint = document.createElement('small');
        const rangeText = spec.allowedValues
          ? `허용: ${spec.allowedValues.join(', ')}`
          : `범위: ${spec.min ?? '—'}~${spec.max ?? '—'}`;
        hint.textContent = `${rangeText} · 기본: ${defVal}`;
        input.addEventListener('input', () => renderValidationAndPreview(target));
        label.append(title, input, hint);
      }
      fieldsEl.append(label);
    }

    const fixedEntries = Object.entries(target.fixedFields || {});
    fixedEl.hidden = fixedEntries.length === 0;
    fixedEl.replaceChildren();
    if (fixedEntries.length) {
      const lead = document.createElement('span');
      lead.innerHTML = '<strong>고정 파라미터(읽기 전용):</strong>';
      fixedEl.append(lead);
      for (const [k, v] of fixedEntries) {
        const item = document.createElement('span');
        item.textContent = `${k}: ${v}`;
        fixedEl.append(item);
      }
    }

    saveBtn.disabled = target.editableFields.length === 0;
    captureBtn.disabled = target.editableFields.length === 0;
    if (restoreLegacyBtn) {
      restoreLegacyBtn.hidden = !target.legacyOperational?.defaults;
      restoreLegacyBtn.disabled = !target.legacyOperational?.defaults;
    }
    resetModelBtn.disabled = !hasModelOverrides;
    renderValidationAndPreview(target);
  }

  function readCreatorFormForTarget(target) {
    const out = {};
    if (target.tab === 'anima') {
      out.steps = Number(creatorInputValue('creatorAnimaSteps'));
      out.cfg = Number(creatorInputValue('creatorAnimaCfg'));
      out.sampler = creatorInputValue('creatorAnimaSampler');
      out.scheduler = creatorInputValue('creatorAnimaScheduler');
      out.denoise = Number(creatorInputValue('creatorAnimaDenoise'));
      out.snapRefStrength = Number(creatorInputValue('creatorAnimaSnapRefStrength'));
      out.snapRefFidelity = Number(creatorInputValue('creatorAnimaSnapRefFidelity'));
    } else if (target.tab === 'moss') {
      out.steps = Number(creatorInputValue('creatorMossSteps'));
      out.cfg = Number(creatorInputValue('creatorMossCfg'));
      out.sampler = creatorInputValue('creatorMossSampler');
      out.scheduler = creatorInputValue('creatorMossScheduler');
      out.denoise = Number(creatorInputValue('creatorMossDenoise'));
      out.shift = Number(creatorInputValue('creatorMossShift'));
      out.slg = creatorChecked('creatorMossSlg');
      out.snapRefStrength = Number(creatorInputValue('creatorMossSnapRefStrength'));
      out.snapRefFidelity = Number(creatorInputValue('creatorMossSnapRefFidelity'));
      out.snapRefBackground = creatorInputValue('creatorMossSnapRefBackground');
    } else if (target.tab === 'real') {
      out.steps = Number(creatorInputValue('creatorRealSteps'));
      out.cfg = Number(creatorInputValue('creatorRealCfg'));
      out.sampler = creatorInputValue('creatorRealSampler');
      out.scheduler = creatorInputValue('creatorRealScheduler');
      out.referenceStrength = Number(creatorInputValue('fineReferenceStrength'));
      out.editFidelity = Number(creatorInputValue('fineEditFidelity'));
      out.editGrounding = Number(creatorInputValue('fineEditGrounding'));
    } else if (target.tab === 'qwen') {
      out.steps = Number(creatorInputValue('creatorQwenSteps'));
      if (target.editableFields.includes('cfg')) out.cfg = Number(creatorInputValue('creatorQwenCfg'));
      out.scheduler = creatorInputValue('creatorQwenScheduler');
    } else if (target.tab === 'ming') {
      out.steps = Number(creatorInputValue('creatorMingSteps'));
      if (target.editableFields.includes('cfg')) out.cfg = Number(creatorInputValue('creatorMingCfg'));
      out.sampler = creatorInputValue('creatorMingSampler');
      out.scheduler = creatorInputValue('creatorMingScheduler');
      out.baseShift = Number(creatorInputValue('creatorMingBaseShift'));
      out.maxShift = Number(creatorInputValue('creatorMingMaxShift'));
      if (target.editableFields.includes('layers')) out.layers = Number(creatorInputValue('creatorMingLayers'));
    } else if (target.tab === 'video') {
      out.steps = currentCreatorVideoSteps();
      out.controlStrength = Number(creatorInputValue('creatorControlStrength'));
      out.motionBoosterStrength = Number(creatorInputValue('creatorVideoMotionBoosterStrength'));
    }
    const filtered = {};
    for (const f of target.editableFields || []) {
      if (out[f] !== undefined && !(typeof out[f] === 'number' && Number.isNaN(out[f]))) {
        filtered[f] = out[f];
      }
    }
    return filtered;
  }

  function applyValuesToCreatorForm(target, values) {
    if (!target || !values) return false;
    if (typeof setCreatorTab === 'function' && state.creatorTab !== target.tab) {
      setCreatorTab(target.tab);
    }
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (!el || v === undefined || v === null) return;
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = String(v);
    };
    const choices = creatorModelChoicesCache?.[target.tab]?.models || [];
    const findDiskCheckpoint = candidates => {
      const lowers = candidates.map(c => c.toLowerCase());
      const hit = choices.find(m => lowers.includes(String(m?.name || '').split(/[\\/]/).pop().toLowerCase()));
      return hit ? hit.name : null;
    };

    if (target.tab === 'anima') {
      if (target.baseModelKey === 'anima:base') creatorModelSelection.anima = '';
      else if (target.baseModelKey === 'anima:aesthetic') creatorModelSelection.anima = findDiskCheckpoint(['anima-aesthetic-v1.1.safetensors']) ?? creatorModelSelection.anima;
      else if (target.baseModelKey === 'anima:turbo_b') creatorModelSelection.anima = findDiskCheckpoint(['anima-turbo-v1.2b.safetensors']) ?? creatorModelSelection.anima;
      else if (target.baseModelKey === 'anima:turbo') creatorModelSelection.anima = findDiskCheckpoint(['anima-turbo-v1.2.safetensors']) ?? creatorModelSelection.anima;
      if (target.modeKey === 'image') {
        setVal('creatorAnimaMode', 'image');
        setVal('creatorAnimaUseSnapRef', false);
      } else if (target.modeKey === 'random') {
        setVal('creatorAnimaMode', 'random');
        setVal('creatorAnimaUseSnapRef', false);
      } else if (target.modeKey === 'nude') {
        setVal('creatorAnimaMode', 'nude');
        setVal('creatorAnimaUseSnapRef', false);
      } else {
        setVal('creatorAnimaMode', 'text');
        if (target.modeKey.startsWith('snapref_')) {
          setVal('creatorAnimaUseSnapRef', true);
          setVal('creatorAnimaSnapRefMode', target.modeKey.replace('snapref_', ''));
        } else {
          setVal('creatorAnimaUseSnapRef', false);
        }
      }
      renderCreatorModelPicker('anima');
      syncCreatorImageModeFields('anima');
      setVal('creatorAnimaSteps', values.steps);
      setVal('creatorAnimaCfg', values.cfg);
      setVal('creatorAnimaSampler', values.sampler);
      setVal('creatorAnimaScheduler', values.scheduler);
      setVal('creatorAnimaDenoise', values.denoise);
      syncAnimaDenoiseUi();
      if (values.snapRefStrength !== undefined) setVal('creatorAnimaSnapRefStrength', values.snapRefStrength);
      setVal('creatorAnimaSnapRefFidelity', values.snapRefFidelity);
      renderCreatorFeatureTests();
    } else if (target.tab === 'moss') {
      const isSnap = target.modeKey === 'snapref';
      setVal('creatorMossMode', isSnap ? 'text' : target.modeKey);
      setVal('creatorMossUseSnapRef', isSnap);
      const checkpoints = window.ModelPresets.MODEL_CATALOG[target.baseModelKey]?.checkpoints || [];
      const diskFile = target.isUnknownCustom
        ? (findDiskCheckpoint([target.checkpointFile]) || target.checkpointFile)
        : (target.baseModelKey === 'moss:sft_int8' ? '' : (checkpoints.length && findDiskCheckpoint(checkpoints)));
      if (diskFile !== null && diskFile !== undefined) {
        creatorMossModeModels[isSnap ? 'snapRef' : 'normal'] = diskFile;
        creatorModelSelection.moss = diskFile;
      } else if (!isSnap && target.baseModelKey === 'moss:sft_int8') {
        creatorMossModeModels.normal = '';
        creatorModelSelection.moss = '';
      }
      renderCreatorModelPicker('moss');
      syncMossFields();
      setVal('creatorMossSteps', values.steps);
      setVal('creatorMossCfg', values.cfg);
      setVal('creatorMossSampler', values.sampler);
      setVal('creatorMossScheduler', values.scheduler);
      setVal('creatorMossDenoise', values.denoise);
      setVal('creatorMossShift', values.shift);
      if (values.slg !== undefined) setVal('creatorMossSlg', values.slg);
      setVal('creatorMossSnapRefStrength', values.snapRefStrength);
      setVal('creatorMossSnapRefFidelity', values.snapRefFidelity);
      setVal('creatorMossSnapRefBackground', values.snapRefBackground);
      syncMossFields();
    } else if (target.tab === 'real') {
      if (target.baseModelKey === 'real:raw') {
        const rawDisk = findDiskCheckpoint(['krea2_raw_int8_convrot.safetensors']);
        if (!rawDisk) {
          showToast('krea2_raw_int8_convrot.safetensors 파일이 설치되어 있지 않아 체크포인트는 변경하지 못했습니다.');
        } else {
          creatorModelSelection.real = rawDisk;
        }
      } else if (target.isUnknownCustom) {
        creatorModelSelection.real = findDiskCheckpoint([target.checkpointFile]) || target.checkpointFile;
      } else {
        const curResolved = window.ModelPresets.resolveModelKey('real', creatorModelSelection.real);
        if (curResolved?.baseModelKey !== 'real:turbo') creatorModelSelection.real = '';
      }
      setVal('creatorRealMode', target.modeKey);
      renderCreatorModelPicker('real');
      syncCreatorImageModeFields('real');
      setVal('creatorRealSteps', values.steps);
      setVal('creatorRealCfg', values.cfg);
      setVal('creatorRealSampler', values.sampler);
      setVal('creatorRealScheduler', values.scheduler);
      setVal('fineReferenceStrength', values.referenceStrength);
      setVal('fineEditFidelity', values.editFidelity);
      setVal('fineEditGrounding', values.editGrounding);
      syncCreatorImageModeFields('real');
    } else if (target.tab === 'qwen') {
      if (target.baseModelKey === 'qwen:noctq') {
        const curQwenResolved = window.ModelPresets.resolveModelKey('qwen', creatorModelSelection.qwen);
        if (curQwenResolved?.baseModelKey !== 'qwen:noctq') {
          creatorModelSelection.qwen = findDiskCheckpoint(['NoctQ_V4_int8_convrot.safetensors', 'NoctQ_V3_base_int8_convrot.safetensors']) ?? creatorModelSelection.qwen;
        }
      } else if (!target.isUnknownCustom) {
        const curQwenResolved = window.ModelPresets.resolveModelKey('qwen', creatorModelSelection.qwen);
        if (curQwenResolved?.baseModelKey !== 'qwen:default') creatorModelSelection.qwen = '';
      }
      renderCreatorModelPicker('qwen');
      setVal('creatorQwenMode', target.modeKey);
      setVal('creatorQwenSteps', values.steps);
      if (values.cfg != null) setVal('creatorQwenCfg', values.cfg);
      setVal('creatorQwenScheduler', values.scheduler);
      syncQwenFields();
    } else if (target.tab === 'ming') {
      if (target.baseModelKey === 'ming:design_layer_02') {
        creatorModelSelection.ming = findDiskCheckpoint(['ming_image_0.2_design_layer_int8_convrot.safetensors']) ?? creatorModelSelection.ming;
      } else if (!target.isUnknownCustom) {
        creatorModelSelection.ming = '';
      }
      renderCreatorModelPicker('ming');
      if (typeof setMingMode === 'function') setMingMode(target.modeKey);
      else setVal('creatorMingMode', target.modeKey);
      setVal('creatorMingSteps', values.steps);
      if (values.cfg != null) setVal('creatorMingCfg', values.cfg);
      setVal('creatorMingSampler', values.sampler);
      setVal('creatorMingScheduler', values.scheduler);
      setVal('creatorMingBaseShift', values.baseShift);
      setVal('creatorMingMaxShift', values.maxShift);
      if (values.layers != null) setVal('creatorMingLayers', values.layers);
      syncMingFields();
    } else if (target.tab === 'video') {
      const videoModelId = target.modelKey.replace(/^video:/, '');
      const booster = target.modeKey.includes('_booster');
      const baseMode = target.modeKey.replace(/_(quality|turbo)$/, '').replace(/_booster$/, '');
      if (baseMode === 'r2v') {
        setVal('creatorVideoMode', 'text');
        setVal('creatorVideoUseReference', true);
      } else {
        setVal('creatorVideoMode', booster ? `${baseMode}_booster` : baseMode);
        if (baseMode === 'text') setVal('creatorVideoUseReference', false);
      }
      const videoPicker = document.getElementById('creatorVideoModel');
      if (videoPicker) {
        for (const opt of videoPicker.options) opt.disabled = false;
      }
      setVal('creatorVideoModel', videoModelId);
      setVal('creatorVideoQuality', target.modeKey.endsWith('_turbo') ? 'turbo' : 'quality');
      syncVideoModeFields();
      const stepEl = document.getElementById(currentCreatorVideoStepsId());
      if (stepEl && values.steps != null) stepEl.value = String(values.steps);
      setVal('creatorControlStrength', values.controlStrength);
      setVal('creatorVideoMotionBoosterStrength', values.motionBoosterStrength);
      syncVideoQualityNote();
    }
    syncCreatorSamplerRecommend();
    saveCreatorForm();
    creatorConversionEpoch += 1;
    if (typeof syncActiveConversionForKind === 'function') syncActiveConversionForKind(target.tab);
    if (typeof syncPromptConversionStatus === 'function') syncPromptConversionStatus();
    return true;
  }

  async function persistPresetSettings(nextStore, nextPolicy = currentPolicy()) {
    state.settings = await window.gemma.saveSettings({
      ...state.settings,
      creatorRecommendationApplyMode: nextPolicy,
      creatorModelRecommendations: nextStore
    });
    syncCreatorSamplerRecommend();
    renderCreatorFeatureTests();
  }

  function openManager() {
    const activeCtx = creatorPresetContext(state.creatorTab);
    const activeTarget = window.ModelPresets.resolveTarget(activeCtx);
    populateModels(activeTarget?.modelKey || '');
    populateModes(activeTarget?.modeKey || '');
    const policy = creatorRecommendationApplyMode();
    const radio = dialog.querySelector(`input[name="creatorPresetApplyMode"][value="${policy}"]`);
    if (radio) radio.checked = true;
    renderFields();
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
  }

  openBtn.addEventListener('click', openManager);
  document.getElementById('creatorPresetCloseTop').addEventListener('click', () => dialog.close());
  document.getElementById('creatorPresetCloseFooter').addEventListener('click', () => dialog.close());
  modelSelect.addEventListener('change', () => { populateModes(); renderFields(); });
  modeSelect.addEventListener('change', renderFields);

  dialog.querySelectorAll('input[name="creatorPresetApplyMode"]').forEach(input => {
    input.addEventListener('change', async () => {
      renderValidationAndPreview(currentTarget());
      try {
        await persistPresetSettings(state.settings?.creatorModelRecommendations || {}, currentPolicy());
      } catch (error) { showToast(error.message); }
    });
  });

  saveBtn.addEventListener('click', async () => {
    const presetSaveCtrl = window.GemmaU001?.presetSave;
    if (presetSaveCtrl?.isLoading()) return;
    const target = currentTarget();
    if (!target) return;
    const draft = readDraftValues(target);
    const result = window.ModelPresets.saveUserOverride(
      state.settings?.creatorModelRecommendations || {},
      target,
      draft
    );
    if (!result.ok) {
      errorsEl.hidden = false;
      errorsEl.textContent = result.errors.join(' · ');
      presetSaveCtrl?.setState('idle', '');
      return;
    }
    presetSaveCtrl?.setState('load', '권장값을 저장하는 중');
    try {
      await persistPresetSettings(result.store, currentPolicy());
      renderFields();
      presetSaveCtrl?.setState('ok', '저장했어요', { okText: '저장했어요', autoResetMs: 1800 });
      showToast(`${target.modelLabel} · ${target.modeLabel} 권장값을 저장했습니다.`);
    } catch (error) {
      presetSaveCtrl?.setState('idle', '');
      showToast(error.message);
    }
  });

  captureBtn.addEventListener('click', async () => {
    const target = currentTarget();
    if (!target) return;
    if (state.creatorTab !== target.tab) {
      showToast(`"${TAB_LABELS[target.tab] || target.tab}" 탭의 현재 폼 값을 가져와 저장하려면 먼저 해당 탭에서 값을 입력하거나 탭이 선택된 상태에서 눌러 주세요.`);
      return;
    }
    const captured = readCreatorFormForTarget(target);
    for (const [k, v] of Object.entries(captured)) {
      const input = fieldsEl.querySelector(`[data-preset-field="${k}"]`);
      if (!input) continue;
      if (input.type === 'checkbox') input.checked = Boolean(v);
      else input.value = String(v);
    }
    const result = window.ModelPresets.saveUserOverride(
      state.settings?.creatorModelRecommendations || {},
      target,
      captured
    );
    if (!result.ok) {
      errorsEl.hidden = false;
      errorsEl.textContent = result.errors.join(' · ');
      return;
    }
    try {
      await persistPresetSettings(result.store, currentPolicy());
      renderFields();
      showToast(`현재 생성 설정을 ${target.modelLabel} 권장값으로 저장했습니다.`);
    } catch (error) { showToast(error.message); }
  });

  applyFormBtn.addEventListener('click', () => {
    const target = currentTarget();
    if (!target) return;
    const draft = readDraftValues(target);
    const checked = window.ModelPresets.validatePreset(target, draft);
    if (!checked.ok) {
      errorsEl.hidden = false;
      errorsEl.textContent = checked.errors.join(' · ');
      return;
    }
    const merged = { ...target.defaults, ...checked.normalized };
    applyValuesToCreatorForm(target, merged);
    showToast(`${target.modelLabel} · ${target.modeLabel} 설정을 생성 폼에 적용했습니다 (프롬프트·참조 이미지·시드 유지).`);
  });

  if (restoreLegacyBtn) {
    restoreLegacyBtn.addEventListener('click', async () => {
      const target = currentTarget();
      if (!target || !target.legacyOperational?.defaults) return;
      const result = window.ModelPresets.restoreLegacyPreset(
        state.settings?.creatorModelRecommendations || {},
        target
      );
      if (!result.ok) {
        errorsEl.hidden = false;
        errorsEl.textContent = result.errors.join(' · ');
        return;
      }
      try {
        await persistPresetSettings(result.store, currentPolicy());
        renderFields();
        showToast(`${target.modelLabel} · ${target.modeLabel}의 샘플링 권장값만 이전 GS108 운영값으로 전환했습니다 (프롬프트 정책·품질태그 규칙은 유지).`);
      } catch (error) { showToast(error.message); }
    });
  }

  resetModelBtn.addEventListener('click', async () => {
    const target = currentTarget();
    if (!target) return;
    const confirmed = await showConfirmDialog(
      `${target.modelLabel}의 사용자 수정 권장값을 모두 기본 권장값으로 되돌릴까요?`,
      { title: '선택 모델 기본값 복원', confirmLabel: '복원' }
    );
    if (!confirmed) return;
    try {
      const nextStore = window.ModelPresets.resetModelOverrides(
        state.settings?.creatorModelRecommendations || {},
        target.modelKey
      );
      await persistPresetSettings(nextStore, currentPolicy());
      renderFields();
      showToast(`${target.modelLabel} 권장값을 기본값으로 복원했습니다.`);
    } catch (error) { showToast(error.message); }
  });

  resetAllBtn.addEventListener('click', async () => {
    const confirmed = await showConfirmDialog(
      '모든 모델·모드의 사용자 권장값 수정과 적용 정책을 초기 기본값으로 되돌릴까요?',
      { title: '전체 기본값 복원', confirmLabel: '모두 복원' }
    );
    if (!confirmed) return;
    try {
      const nextStore = window.ModelPresets.resetAllOverrides();
      const radio = dialog.querySelector('input[name="creatorPresetApplyMode"][value="steps_cfg"]');
      if (radio) radio.checked = true;
      await persistPresetSettings(nextStore, 'steps_cfg');
      renderFields();
      showToast('모든 모델의 권장값을 기본값으로 복원했습니다.');
    } catch (error) { showToast(error.message); }
  });
})();
/* ===== GS108 모델별 권장값 관리 UI 끝 ===== */

/* ===== Lucian UX/UI Prompt #471 · Ctrl+K 프롬프트·태그 통합 검색 팔레트 ===== */
(function initU471PromptSearch() {
  const dialog = document.getElementById('u471SearchDialog');
  const searchInput = document.getElementById('u471SearchInput');
  const resultsBox = document.getElementById('u471Results');
  const statusEl = document.getElementById('u471Status');
  const targetLabelEl = document.getElementById('u471TargetLabel');
  const closeBtn = document.getElementById('u471CloseBtn');
  const filterTabs = document.getElementById('u471FilterTabs');
  const replaceToggle = document.getElementById('u471ReplaceMode');
  const preserveWeightToggle = document.getElementById('u471PreserveWeight');
  const insertMultiBtn = document.getElementById('u471InsertMultiBtn');
  const undoBtn = document.getElementById('u471UndoBtn');
  const feedbackBanner = document.getElementById('u471FeedbackBanner');
  const feedbackTextEl = document.getElementById('u471FeedbackText');
  const feedbackCloseBtn = document.getElementById('u471FeedbackCloseBtn');
  const charDetailBox = document.getElementById('u471CharDetail');
  const charDetailName = document.getElementById('u471CharDetailName');
  const charDetailSource = document.getElementById('u471CharDetailSource');
  const charDetailMeta = document.getElementById('u471CharDetailMeta');
  const charTraitList = document.getElementById('u471CharTraitList');
  const lookupAppearBtn = document.getElementById('u471LookupAppearBtn');
  const insertCharOnlyBtn = document.getElementById('u471InsertCharOnlyBtn');
  const insertCharAppearBtn = document.getElementById('u471InsertCharAppearBtn');
  const triggerButtons = [
    document.getElementById('creatorQuickSearchBtn'),
    document.getElementById('chatQuickSearchBtn')
  ].filter(Boolean);
  if (!dialog || !searchInput || !resultsBox || !triggerButtons.length) return;

  const isMac = /mac|iphone|ipad|ipod/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scopeState = {
    scope: 'all',
    items: [],
    active: 0,
    seq: 0,
    sessionId: 0,
    charLookupSeq: 0,
    activeCharTag: '',
    activeAppearance: null,
    selectedTraits: [],
    appearanceLoading: false,
    appearanceCache: new Map(),
    feedbackLocked: false,
    feedbackType: '',
    timer: 0,
    targetField: null,
    targetTab: null,
    originalValue: '',
    sourceType: 'button',
    extractedFromCaret: false,
    selStart: null,
    selEnd: null,
    lastTrigger: null,
    multiPicks: [],
    undoStack: []
  };

  const controllers = triggerButtons.map(btn => {
    const root = btn.closest('.u471') || btn;
    const caps = root.querySelectorAll('.u471-k');
    const mod = caps[0];
    const key = caps[1];
    if (mod) {
      mod.classList.toggle('is-wide', !isMac);
      const face = mod.querySelector('.u471-t');
      if (face) face.textContent = isMac ? '⌘' : 'Ctrl';
    }
    btn.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');

    let hovered = false;
    let modHeld = false;
    let pressed = false;
    const later = (fn, ms) => setTimeout(() => { if (root.isConnected) fn(); }, ms);
    const down = cap => { if (!cap) return; cap.classList.add('is-down'); cap._at = performance.now(); };
    const up = cap => {
      if (!cap) return;
      const left = 150 - (performance.now() - (cap._at || 0));
      clearTimeout(cap._t);
      if (left > 0) cap._t = later(() => cap.classList.remove('is-down'), left);
      else cap.classList.remove('is-down');
    };
    const answer = () => {
      const ks = root.querySelector('.u471-ks');
      if (ks && btn.offsetWidth) {
        const br = btn.getBoundingClientRect();
        const kr = ks.getBoundingClientRect();
        const sc = br.width / btn.offsetWidth || 1;
        const rp = document.createElement('span');
        rp.className = 'u471-rp';
        rp.style.left = ((kr.left + kr.width / 2 - br.left) / sc) + 'px';
        rp.style.top = ((kr.top + kr.height / 2 - br.top) / sc) + 'px';
        btn.appendChild(rp);
        later(() => rp.remove(), 800);
      }
      btn.classList.remove('is-pop');
      void btn.offsetWidth;
      btn.classList.add('is-hit', 'is-pop');
      clearTimeout(btn._t);
      btn._t = later(() => btn.classList.remove('is-hit'), 420);
      later(() => btn.classList.remove('is-pop'), 600);
    };
    const chord = () => {
      if (key) key.classList.remove('is-ask');
      const wasHeld = mod?.classList.contains('is-down');
      if (!wasHeld) down(mod);
      later(() => {
        down(key);
        answer();
        later(() => {
          up(key);
          if (!modHeld) up(mod);
        }, reducedMotion() ? 120 : 170);
      }, wasHeld || reducedMotion() ? 0 : 70);
    };
    const isModKey = e => e.key === 'Meta' || e.key === 'Control' || e.key === 'OS';
    btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      pressed = true;
      btn.classList.add('is-down');
      down(mod);
      later(() => { if (pressed) down(key); }, reducedMotion() ? 0 : 50);
    });
    const release = () => {
      if (!pressed) return;
      pressed = false;
      btn.classList.remove('is-down');
      up(key);
      later(() => { if (!modHeld) up(mod); }, reducedMotion() ? 0 : 40);
    };
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => btn.addEventListener(t, release));
    root.addEventListener('pointerenter', () => { hovered = true; });
    root.addEventListener('pointerleave', () => {
      hovered = false;
      if (modHeld) { modHeld = false; key?.classList.remove('is-ask'); up(mod); }
    });
    window.addEventListener('keydown', e => {
      if (!isModKey(e) || e.repeat || !hovered || !btn.offsetParent) return;
      modHeld = true;
      down(mod);
      key?.classList.add('is-ask');
    }, true);
    window.addEventListener('keyup', e => {
      if (!isModKey(e) || !modHeld) return;
      modHeld = false;
      key?.classList.remove('is-ask');
      up(mod);
    }, true);
    window.addEventListener('blur', () => {
      modHeld = false;
      hovered = false;
      pressed = false;
      key?.classList.remove('is-ask');
      mod?.classList.remove('is-down');
      key?.classList.remove('is-down');
      btn.classList.remove('is-down');
    });
    btn.addEventListener('click', e => {
      if (e.detail === 0) chord();
      else answer();
      openPalette(btn, { sourceType: 'button' });
    });
    return { btn, chord };
  });

  function currentActiveTabKey() {
    return state.creatorOpen ? String(state.creatorTab || 'real') : 'chat';
  }

  function activePromptField(preferredEl = null) {
    const editableIds = new Set([
      'promptInput',
      'creatorAnimaPrompt', 'creatorAnimaImagePrompt', 'creatorAnimaFixedTags', 'creatorAnimaRsCommon', 'creatorAnimaNegative',
      'creatorRealPrompt', 'creatorRealFixedTags', 'fineNegativePrompt',
      'creatorTextVideoPrompt', 'creatorImageVideoPrompt', 'creatorVideoFixedTags',
      'creatorMossPrompt', 'creatorMossRsCommon', 'creatorMossNegative',
      'creatorQwenPrompt', 'creatorQwenNegative',
      'creatorMingPrompt', 'creatorMingNegative',
      'comicScenePrompt', 'comicPanelImagePrompt'
    ]);
    if (preferredEl && editableIds.has(preferredEl.id) && preferredEl.offsetParent !== null) return preferredEl;
    if (!state.creatorOpen) return document.getElementById('promptInput');
    const tabMap = {
      anima: ['creatorAnimaFixedTags', 'creatorAnimaImagePrompt', 'creatorAnimaPrompt', 'creatorAnimaRsCommon'],
      real: ['creatorRealFixedTags', 'creatorRealPrompt'],
      video: ['creatorVideoFixedTags', 'creatorImageVideoPrompt', 'creatorTextVideoPrompt'],
      moss: ['creatorMossPrompt', 'creatorMossRsCommon'],
      qwen: ['creatorQwenPrompt'],
      ming: ['creatorMingPrompt'],
      comic: ['comicPanelImagePrompt', 'comicScenePrompt']
    };
    const candidates = tabMap[state.creatorTab] || [];
    for (const id of candidates) {
      const el = document.getElementById(id);
      if (el && el.offsetParent !== null && !el.closest('[hidden]')) return el;
    }
    return null;
  }

  function setModalFeedback(type, message, { lock = false } = {}) {
    if (!feedbackBanner || !feedbackTextEl) return;
    if (!message) {
      feedbackBanner.hidden = true;
      feedbackBanner.className = 'u471-feedback';
      feedbackTextEl.textContent = '';
      scopeState.feedbackLocked = false;
      scopeState.feedbackType = '';
      return;
    }
    feedbackBanner.className = `u471-feedback is-${type || 'info'}`;
    feedbackTextEl.textContent = String(message);
    feedbackBanner.hidden = false;
    scopeState.feedbackLocked = Boolean(lock || type === 'error' || type === 'warning');
    scopeState.feedbackType = type || 'info';
  }

  function clearModalFeedback(force = false) {
    if (!force && scopeState.feedbackLocked) return;
    setModalFeedback('', '', { lock: false });
  }

  feedbackCloseBtn?.addEventListener('click', () => clearModalFeedback(true));

  function updateActionBarState() {
    if (insertMultiBtn) {
      const count = scopeState.multiPicks.length;
      insertMultiBtn.hidden = count === 0;
      insertMultiBtn.disabled = count === 0;
      insertMultiBtn.textContent = count > 0 ? `선택 일괄 삽입 (${count})` : '선택 일괄 삽입 (0)';
    }
    if (undoBtn) {
      undoBtn.hidden = scopeState.undoStack.length === 0;
      undoBtn.disabled = scopeState.undoStack.length === 0;
    }
  }

  function syncCharAppearButtonState() {
    if (!insertCharAppearBtn) return;
    const count = scopeState.selectedTraits.length;
    const loading = scopeState.appearanceLoading;
    insertCharAppearBtn.disabled = loading || count === 0;
    if (loading) {
      insertCharAppearBtn.textContent = '외형 조회 중…';
      insertCharAppearBtn.title = '캐릭터 외형 정보를 조회하는 중입니다.';
    } else if (count > 0) {
      insertCharAppearBtn.textContent = `외형 태그 함께 삽입 (${count})`;
      insertCharAppearBtn.title = `선택한 외형 태그 ${count}개: ${scopeState.selectedTraits.join(', ')}`;
    } else {
      insertCharAppearBtn.textContent = '외형 태그 함께 삽입';
      insertCharAppearBtn.title = '확인된 외형 태그가 없거나 모두 선택 해제되었습니다.';
    }
  }

  function buildCharAppearanceTagList(item) {
    if (!item || item.kind !== 'character') return [item?.tag || ''].filter(Boolean);
    const out = [item.tag];
    const seen = new Set([window.PromptContract?.canonicalPromptTag ? window.PromptContract.canonicalPromptTag(item.tag) : String(item.tag).toLowerCase()]);
    const selected = scopeState.activeCharTag === item.tag && scopeState.selectedTraits.length
      ? scopeState.selectedTraits
      : (scopeState.activeCharTag === item.tag && scopeState.activeAppearance?.allTraits ? scopeState.activeAppearance.allTraits : []);
    const addPart = rawPart => {
      const pieces = Array.isArray(rawPart) ? rawPart : String(rawPart || '').split(',');
      for (const piece of pieces) {
        const clean = String(piece || '').trim();
        if (!clean) continue;
        const canon = window.PromptContract?.canonicalPromptTag ? window.PromptContract.canonicalPromptTag(clean) : clean.toLowerCase();
        if (!canon || seen.has(canon)) continue;
        seen.add(canon);
        out.push(clean);
      }
    };
    if (selected.length) {
      addPart(selected);
      return out;
    }
    const CS = window.GemmaCharSearch;
    const appear = item.appear || (CS && typeof CS.suggestAppearance === 'function' ? CS.suggestAppearance(item.tag) : null);
    if (appear) {
      addPart(appear.hair);
      addPart(appear.eyes);
    }
    return out;
  }

  function renderCharTraitCheckboxes(appearData) {
    const traits = Array.isArray(appearData?.allTraits) ? appearData.allTraits : [];
    scopeState.selectedTraits = traits.slice();
    if (!charTraitList) {
      syncCharAppearButtonState();
      return;
    }
    charTraitList.replaceChildren();
    if (!traits.length) {
      charTraitList.hidden = true;
      syncCharAppearButtonState();
      return;
    }
    const detailByTag = new Map();
    for (const d of appearData?.traitDetails || []) {
      if (d?.tag) detailByTag.set(d.tag, d);
    }
    traits.forEach(tag => {
      const label = document.createElement('label');
      label.className = 'u471-trait-chip is-checked';
      const detail = detailByTag.get(tag);
      if (detail?.sourceLabel) label.title = `출처: ${detail.sourceLabel}`;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.value = tag;
      cb.addEventListener('change', () => {
        label.classList.toggle('is-checked', cb.checked);
        if (cb.checked) {
          if (!scopeState.selectedTraits.includes(tag)) scopeState.selectedTraits.push(tag);
        } else {
          scopeState.selectedTraits = scopeState.selectedTraits.filter(t => t !== tag);
        }
        syncCharAppearButtonState();
      });
      const textSpan = document.createElement('span');
      textSpan.textContent = tag.replace(/_/g, ' ');
      label.append(cb, textSpan);
      charTraitList.appendChild(label);
    });
    charTraitList.hidden = false;
    syncCharAppearButtonState();
  }

  function applyAppearanceToDetailUi(item, appearData) {
    const CS = window.GemmaCharSearch;
    const info = item.info || (CS && typeof CS.info === 'function' ? CS.info(item.tag) : null);
    const workText = appearData?.work || info?.work || '';
    if (charDetailName) charDetailName.textContent = workText ? `${workText} · ${item.tag}` : item.tag;
    if (charDetailSource) {
      if (appearData?.loading) {
        charDetailSource.textContent = '외형 정보 조회 중…';
      } else if (Array.isArray(appearData?.sources) && appearData.sources.length) {
        charDetailSource.textContent = `출처: ${appearData.sources.join(' + ')}`;
      } else if (appearData?.status === 'rate-limited') {
        charDetailSource.textContent = 'Danbooru 속도 제한 (429)';
      } else {
        charDetailSource.textContent = '확인된 외형 정보 없음';
      }
    }
    if (charDetailMeta) {
      const parts = [];
      if (appearData?.hair?.length) parts.push(`머리: ${appearData.hair.join(', ')}`);
      if (appearData?.eyes?.length) parts.push(`눈: ${appearData.eyes.join(', ')}`);
      if (appearData?.features?.length) parts.push(`특징: ${appearData.features.join(', ')}`);
      if (appearData?.attire?.length && !parts.length) parts.push(`기타: ${appearData.attire.slice(0, 6).join(', ')}`);
      if (!parts.length && info?.desc) parts.push(info.desc);
      if (!parts.length && item.desc) parts.push(item.desc);
      charDetailMeta.textContent = parts.join(' · ') || '확인된 외형 태그 없음 · 캐릭터 태그만 삽입 가능합니다.';
    }
    if (lookupAppearBtn) {
      lookupAppearBtn.disabled = Boolean(appearData?.loading);
      lookupAppearBtn.textContent = appearData?.needsOnline && !appearData?.sources?.includes('Danbooru')
        ? '외형 추가 조회'
        : '외형 다시 조회';
    }
    renderCharTraitCheckboxes(appearData);
  }

  async function updateCharDetailPanel(item, { allowOnline = false } = {}) {
    if (!charDetailBox) return;
    if (!item || item.kind !== 'character') {
      scopeState.activeCharTag = '';
      scopeState.activeAppearance = null;
      scopeState.selectedTraits = [];
      scopeState.appearanceLoading = false;
      charDetailBox.hidden = true;
      return;
    }
    if (!allowOnline && scopeState.activeCharTag === item.tag && scopeState.appearanceLoading) {
      return;
    }
    const seq = ++scopeState.charLookupSeq;
    scopeState.activeCharTag = item.tag;
    charDetailBox.hidden = false;

    const cacheKey = `${item.tag}::${allowOnline ? 'online' : 'local'}`;
    if (scopeState.appearanceCache.has(cacheKey)) {
      const cached = scopeState.appearanceCache.get(cacheKey);
      scopeState.activeAppearance = cached;
      scopeState.appearanceLoading = false;
      applyAppearanceToDetailUi(item, cached);
      return;
    }

    // Fallback quick local hint before IPC completes (without Korean description prose)
    const CS = window.GemmaCharSearch;
    const localQuick = item.appear || (CS && typeof CS.suggestAppearance === 'function' ? CS.suggestAppearance(item.tag) : null);
    const quickTraits = []
      .concat(Array.isArray(localQuick?.hair) ? localQuick.hair : [])
      .concat(Array.isArray(localQuick?.eyes) ? localQuick.eyes : [])
      .filter(Boolean);

    if (window.gemma && typeof window.gemma.lookupCharacterAppearance === 'function') {
      scopeState.appearanceLoading = true;
      applyAppearanceToDetailUi(item, { loading: true, allTraits: [], sources: [] });
      if (allowOnline) setModalFeedback('loading', `'${item.tag}' 외형 정보 조회 중…`);
      let res = null;
      try {
        res = await window.gemma.lookupCharacterAppearance({ tag: item.tag, name: item.name || '', allowOnline });
      } catch (err) {
        res = { ok: false, status: 'error', error: String(err?.message || err) };
      }
      if (seq !== scopeState.charLookupSeq || scopeState.activeCharTag !== item.tag || !dialog.open) return;
      scopeState.appearanceLoading = false;
      if (res && res.ok) {
        scopeState.appearanceCache.set(cacheKey, res);
        if (allowOnline && res.allTraits?.length) scopeState.appearanceCache.set(`${item.tag}::local`, res);
        scopeState.activeAppearance = res;
        applyAppearanceToDetailUi(item, res);
        if (allowOnline) {
          if (res.allTraits?.length) {
            setModalFeedback('success', `외형 태그 ${res.allTraits.length}개 확인됨 (출처: ${(res.sources || []).join(', ') || '확인됨'})`);
          } else if (res.status === 'rate-limited') {
            setModalFeedback('warning', 'Danbooru 속도 제한(429)으로 외형 조회에 실패했습니다. 잠시 후 다시 시도하세요.', { lock: true });
          } else {
            setModalFeedback('warning', '확인된 외형 정보가 없습니다. 캐릭터만 삽입할 수 있습니다.', { lock: true });
          }
        }
        return;
      }
      const errFallback = {
        ok: false,
        allTraits: quickTraits,
        hair: Array.isArray(localQuick?.hair) ? localQuick.hair : [],
        eyes: Array.isArray(localQuick?.eyes) ? localQuick.eyes : [],
        features: [],
        attire: [],
        sources: quickTraits.length ? ['로컬 설명'] : [],
        status: res?.status || 'error'
      };
      scopeState.activeAppearance = errFallback;
      applyAppearanceToDetailUi(item, errFallback);
      setModalFeedback('error', `외형 정보 조회 오류: ${res?.error || '다시 시도해 주세요.'}`, { lock: true });
      return;
    }

    // Pure test/offline renderer fallback (uses GemmaCharSearch verified hair/eyes only)
    const fallbackData = {
      ok: true,
      allTraits: quickTraits,
      hair: Array.isArray(localQuick?.hair) ? localQuick.hair : [],
      eyes: Array.isArray(localQuick?.eyes) ? localQuick.eyes : [],
      features: [],
      attire: [],
      sources: quickTraits.length ? ['로컬 사전'] : [],
      status: quickTraits.length ? 'ok' : 'local-empty'
    };
    scopeState.appearanceLoading = false;
    scopeState.activeAppearance = fallbackData;
    applyAppearanceToDetailUi(item, fallbackData);
  }

  function validatePromptSessionBeforeWrite(target) {
    if (!target || !target.isConnected) return { ok: false, reason: '대상 입력창을 찾을 수 없습니다.' };
    if (target.disabled || target.readOnly) return { ok: false, reason: '대상 입력창이 비활성 상태입니다.' };
    if (scopeState.targetTab && currentActiveTabKey() !== scopeState.targetTab) {
      return { ok: false, reason: '검색창을 연 뒤 탭이 전환되어 삽입이 취소되었습니다.' };
    }
    if (String(target.value || '') !== scopeState.originalValue) {
      return { ok: false, reason: '대상 프롬프트가 변경되어 삽입이 취소되었습니다.' };
    }
    return { ok: true };
  }

  function insertTokensIntoPrompt(target, tokenList, options = {}) {
    const tokens = (Array.isArray(tokenList) ? tokenList : [tokenList]).map(v => String(v || '').trim()).filter(Boolean);
    if (!target || !tokens.length) {
      setModalFeedback('warning', '삽입할 태그가 없습니다.', { lock: true });
      return { ok: false, reason: 'empty' };
    }
    const staleCheck = validatePromptSessionBeforeWrite(target);
    if (!staleCheck.ok) {
      setModalFeedback('error', staleCheck.reason, { lock: true });
      if (!dialog.open) showToast(staleCheck.reason);
      return { ok: false, reason: 'stale', message: staleCheck.reason };
    }
    const prevValue = String(target.value || '');
    const start = Number.isInteger(scopeState.selStart) && scopeState.targetField === target ? scopeState.selStart : (target.selectionStart ?? prevValue.length);
    const end = Number.isInteger(scopeState.selEnd) && scopeState.targetField === target ? scopeState.selEnd : (target.selectionEnd ?? start);
    const mode = replaceToggle?.checked ? 'replace' : 'insert';
    const preserveWeight = Boolean(preserveWeightToggle?.checked);
    const isChatProse = target.id === 'promptInput' && !prevValue.includes(',');
    const isMossProse = target.id === 'creatorMossPrompt' && !prevValue.includes(',');
    const useProse = isChatProse || isMossProse;
    const isMingOrMoss = ['ming', 'moss'].includes(scopeState.targetTab || '');

    let workingText = prevValue;
    let curStart = start;
    let curEnd = end;
    let curMode = mode;
    let curPreserve = preserveWeight;
    let blockedReason = '';
    const insertedTokens = [];
    const skippedDuplicates = [];
    const canonFn = window.PromptContract?.canonicalPromptTag
      ? window.PromptContract.canonicalPromptTag
      : (v => String(v || '').toLowerCase().replace(/_/g, ' ').trim());

    // Atomic check when character + appearance are inserted together: if character already matches selected phrase or prompt,
    // skip the character token as duplicate and switch to append-after mode so trait[0] NEVER overwrites the character name!
    let startIdx = 0;
    if (options.hasPrimaryCharacter && tokens.length >= 1) {
      const charToken = tokens[0];
      const charCanon = canonFn(charToken);
      const selectedCanon = curMode === 'replace' && curEnd > curStart ? canonFn(prevValue.slice(curStart, curEnd)) : '';
      const existingCanonMatch = prevValue.split(/[,;\n\r]/).some(seg => canonFn(seg) === charCanon)
        || (charCanon && selectedCanon === charCanon);
      if (existingCanonMatch) {
        skippedDuplicates.push(charToken);
        startIdx = 1;
        curStart = curEnd;
        curMode = 'insert';
        curPreserve = false;
      }
    }

    for (let i = startIdx; i < tokens.length; i += 1) {
      const token = tokens[i];
      let result = null;
      const tokenProse = i === startIdx ? useProse : false;
      if (window.PromptContract && typeof window.PromptContract.applySearchInsertion === 'function') {
        result = window.PromptContract.applySearchInsertion(workingText, curStart, curEnd, token, {
          mode: curMode,
          preserveWeight: curPreserve,
          dedupe: true,
          prose: tokenProse,
          isMingOrMoss
        });
      } else {
        const before = workingText.slice(0, curStart);
        const after = workingText.slice(curEnd);
        const sepBefore = !before ? '' : (tokenProse ? (/\s$/.test(before) ? '' : ' ') : (/[,;\n]\s*$/.test(before) ? '' : ', '));
        const sepAfter = !after ? '' : (tokenProse ? (/^[\s.,!?;:)\]]/.test(after) ? '' : ' ') : (/^\s*(?:[,;\n]|[.!?](?:\s|$|\r|\n))/.test(after) ? '' : ', '));
        const ins = `${sepBefore}${token}${sepAfter}`;
        result = { ok: true, reason: curMode, text: `${before}${ins}${after}`, caret: curStart + ins.length };
      }
      if (!result?.ok) {
        if (result?.reason === 'duplicate') {
          skippedDuplicates.push(token);
          if (curMode === 'replace') {
            curStart = curEnd;
            curMode = 'insert';
            curPreserve = false;
          }
          continue;
        }
        blockedReason = result?.reason || 'blocked';
        break;
      }
      workingText = result.text;
      curStart = result.caret ?? curStart;
      curEnd = curStart;
      curMode = 'insert';
      curPreserve = false;
      insertedTokens.push(token);
    }

    if (blockedReason === 'json-guard') {
      const msg = 'JSON 구조 보호로 삽입할 수 없습니다. JSON 블록 밖의 프롬프트 영역에서 삽입하세요.';
      setModalFeedback('error', msg, { lock: true });
      if (!dialog.open) showToast(msg);
      return { ok: false, reason: 'json-guard', message: msg };
    }
    if (blockedReason) {
      const msg = `태그 삽입 실패(${blockedReason}): 입력창이 변경되지 않았습니다.`;
      setModalFeedback('error', msg, { lock: true });
      return { ok: false, reason: blockedReason, message: msg };
    }
    if (!insertedTokens.length && skippedDuplicates.length) {
      const msg = `이미 포함된 태그입니다 (중복 ${skippedDuplicates.length}개 제외): ${skippedDuplicates.join(', ')}`;
      setModalFeedback('warning', msg, { lock: true });
      if (!dialog.open) showToast(msg);
      return { ok: true, skippedDuplicate: true, insertedTokens: [], skippedDuplicates, message: msg };
    }
    if (!insertedTokens.length || workingText === prevValue) {
      const msg = '대상 입력창의 내용이 변경되지 않았습니다.';
      setModalFeedback('warning', msg, { lock: true });
      return { ok: false, reason: 'no-op', message: msg };
    }

    target.value = workingText;
    if (String(target.value || '') !== workingText) {
      setModalFeedback('error', '대상 입력창 값 반영 확인에 실패했습니다.', { lock: true });
      return { ok: false, reason: 'write-verify-failed' };
    }
    try { target.setSelectionRange(curStart, curEnd); } catch {}
    scopeState.undoStack.push({
      field: target,
      targetTab: scopeState.targetTab,
      prevValue,
      afterValue: String(target.value || ''),
      prevStart: start,
      prevEnd: end
    });
    scopeState.selStart = curStart;
    scopeState.selEnd = curEnd;
    scopeState.originalValue = String(target.value || '');
    target.dispatchEvent(new Event('input', { bubbles: true }));
    updateActionBarState();

    const dupNote = skippedDuplicates.length ? ` · 중복 ${skippedDuplicates.length}개 제외` : '';
    const okMsg = options.hasPrimaryCharacter
      ? (insertedTokens.length === 1 && !skippedDuplicates.length
        ? `캐릭터 태그 '${insertedTokens[0]}' 삽입 완료`
        : `외형 태그 포함 ${insertedTokens.length}개 삽입 완료${dupNote}`)
      : `태그 ${insertedTokens.length}개 삽입 완료 (${insertedTokens.join(', ')})${dupNote}`;
    setModalFeedback('success', okMsg, { lock: false });
    return { ok: true, insertedTokens, skippedDuplicates, message: okMsg };
  }

  function undoLastInsert() {
    const entry = scopeState.undoStack.pop();
    if (!entry || !entry.field || !entry.field.isConnected) {
      updateActionBarState();
      return false;
    }
    if (entry.targetTab && currentActiveTabKey() !== entry.targetTab) {
      const msg = '탭이 전환되어 실행 취소를 진행하지 않았습니다.';
      setModalFeedback('warning', msg, { lock: true });
      if (!dialog.open) showToast(msg);
      scopeState.undoStack.push(entry);
      updateActionBarState();
      return false;
    }
    if (entry.afterValue != null && String(entry.field.value || '') !== String(entry.afterValue)) {
      const msg = '이후 프롬프트가 수정되어 이전 상태로 덮어쓰지 않았습니다.';
      setModalFeedback('warning', msg, { lock: true });
      if (!dialog.open) showToast(msg);
      updateActionBarState();
      return false;
    }
    entry.field.value = entry.prevValue;
    try { entry.field.setSelectionRange(entry.prevStart, entry.prevEnd); } catch {}
    if (scopeState.targetField === entry.field) {
      scopeState.selStart = entry.prevStart;
      scopeState.selEnd = entry.prevEnd;
      scopeState.originalValue = entry.prevValue;
    }
    entry.field.dispatchEvent(new Event('input', { bubbles: true }));
    updateActionBarState();
    setModalFeedback('info', '실행 취소 완료: 직전 삽입 상태로 복원했습니다.', { lock: false });
    if (!dialog.open) showToast('실행 취소 완료');
    return true;
  }

  function applyResultItem(item, { keepOpen = false, forceTarget = 'auto', withAppearance = false } = {}) {
    if (!item) return;
    if (withAppearance && item.kind === 'character') {
      if (scopeState.appearanceLoading) {
        setModalFeedback('loading', '외형 정보를 조회하는 중입니다. 잠시 후 다시 클릭해 주세요.', { lock: true });
        return;
      }
      if (!scopeState.selectedTraits.length) {
        setModalFeedback('warning', '확인된 외형 정보가 없거나 선택된 외형 태그가 없습니다. "캐릭터만 삽입" 또는 "외형 추가 조회"를 이용하세요.', { lock: true });
        return;
      }
    }
    const inCreatorSlotTab = Boolean(state.creatorOpen && CREATOR_ARTIST_KINDS.includes(state.creatorTab));
    const openedFromField = ['weight-popover', 'ctrl-dblclick', 'context-menu', 'field-ctrl-k'].includes(scopeState.sourceType);
    const preferPrompt = forceTarget === 'prompt' || (forceTarget === 'auto' && openedFromField);
    const canSlotArtist = !preferPrompt && inCreatorSlotTab && item.kind === 'artist' && typeof addCreatorArtist === 'function';
    const canSlotWork = !preferPrompt && inCreatorSlotTab && item.kind === 'work' && typeof addCreatorStyle === 'function';
    const canSlotTag = !preferPrompt && inCreatorSlotTab && item.kind === 'tag' && typeof addCreatorTag === 'function';

    let appliedLabel = item.tag;
    if (canSlotArtist) {
      addCreatorArtist({ tag: item.tag, name: item.name || item.tag, count: item.count || 0 });
      appliedLabel = `작가 슬롯 추가: ${item.tag}`;
    } else if (canSlotWork) {
      addCreatorStyle({ tag: item.tag, name: item.name || item.tag, count: item.count || 0 });
      appliedLabel = `작품 슬롯 추가: ${item.tag}`;
    } else if (canSlotTag) {
      addCreatorTag({ tag: item.tag, name: item.name || item.tag, category: item.category ?? 0, count: item.count || 0 });
      appliedLabel = `태그 슬롯 추가: ${item.tag}`;
    } else {
      const target = activePromptField(scopeState.targetField);
      if (!target) {
        navigator.clipboard?.writeText?.(item.tag).catch(() => {});
        appliedLabel = `복사됨: ${item.tag}`;
        if (!keepOpen) closePalette();
        showToast(appliedLabel);
        return;
      }
      const tokenList = withAppearance && item.kind === 'character' ? buildCharAppearanceTagList(item) : [item.tag];
      const res = insertTokensIntoPrompt(target, tokenList, { hasPrimaryCharacter: item.kind === 'character' });
      if (!res.ok || res.skippedDuplicate) return;
      appliedLabel = res.message || `프롬프트 삽입: ${res.insertedTokens.join(', ')}`;
    }
    if (keepOpen) {
      searchInput.focus();
      setTimeout(() => { if (dialog.open) searchInput.focus(); }, 0);
    } else {
      closePalette();
      showToast(appliedLabel);
    }
  }

  function applyMultiPickBatch() {
    if (!scopeState.multiPicks.length) return;
    const target = activePromptField(scopeState.targetField);
    if (!target) {
      const text = scopeState.multiPicks.map(p => p.tag).join(', ');
      navigator.clipboard?.writeText?.(text).catch(() => {});
      scopeState.multiPicks = [];
      updateActionBarState();
      closePalette();
      showToast(`복사됨: ${text}`);
      return;
    }
    const tokens = [];
    for (const pick of scopeState.multiPicks) {
      tokens.push(pick.tag);
    }
    const res = insertTokensIntoPrompt(target, tokens);
    if (!res.ok || res.skippedDuplicate) return;
    scopeState.multiPicks = [];
    updateActionBarState();
    closePalette();
    showToast(res.message || `일괄 삽입 완료: ${res.insertedTokens.join(', ')}`);
  }

  function toggleMultiPick(item) {
    if (!item?.tag) return;
    const key = `${item.kind}::${item.tag}`;
    const idx = scopeState.multiPicks.findIndex(p => `${p.kind}::${p.tag}` === key);
    if (idx >= 0) scopeState.multiPicks.splice(idx, 1);
    else scopeState.multiPicks.push(item);
    updateActionBarState();
    renderPaletteRows(scopeState.items);
  }

  function renderPaletteRows(items) {
    scopeState.items = items;
    resultsBox.replaceChildren();
    if (!items.length) {
      updateCharDetailPanel(null);
      const empty = document.createElement('p');
      empty.className = 'u471-dlg-empty';
      empty.textContent = searchInput.value.trim()
        ? '일치하는 항목이 없습니다. 영문 태그 또는 다른 분류로 검색해 보세요.'
        : '검색어를 입력하면 캐릭터·작가·작품·일반 태그를 즉시 찾습니다.';
      resultsBox.appendChild(empty);
      return;
    }
    const badgeLabels = { character: '캐릭터', artist: '작가', work: '작품', tag: '태그' };
    const openedFromField = ['weight-popover', 'ctrl-dblclick', 'context-menu', 'field-ctrl-k'].includes(scopeState.sourceType);
    const inSlotTab = Boolean(state.creatorOpen && CREATOR_ARTIST_KINDS.includes(state.creatorTab));
    items.forEach((item, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'u471-row' + (index === scopeState.active ? ' is-active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(index === scopeState.active));

      const main = document.createElement('div');
      main.className = 'u471-row-main';
      const top = document.createElement('div');
      top.className = 'u471-row-top';
      const badge = document.createElement('span');
      badge.className = `u471-row-badge kind-${item.kind}`;
      badge.textContent = badgeLabels[item.kind] || '태그';
      const tagCode = document.createElement('code');
      tagCode.className = 'u471-row-tag';
      tagCode.textContent = item.tag;
      top.append(badge, tagCode);
      if (item.name && item.name !== item.tag) {
        const nameSpan = document.createElement('span');
        nameSpan.className = 'u471-row-name';
        nameSpan.textContent = item.name;
        top.appendChild(nameSpan);
      }
      main.appendChild(top);
      if (item.desc) {
        const desc = document.createElement('small');
        desc.className = 'u471-row-desc';
        desc.textContent = item.desc;
        main.appendChild(desc);
      }

      const side = document.createElement('div');
      side.className = 'u471-row-side';
      if (item.count) {
        const countEl = document.createElement('small');
        countEl.className = 'u471-row-count';
        countEl.textContent = Number(item.count).toLocaleString('ko-KR');
        side.appendChild(countEl);
      }
      const isPicked = scopeState.multiPicks.some(p => p.kind === item.kind && p.tag === item.tag);
      const pickBtn = document.createElement('span');
      pickBtn.className = 'u471-row-pick' + (isPicked ? ' is-picked' : '');
      pickBtn.setAttribute('role', 'button');
      pickBtn.tabIndex = -1;
      pickBtn.textContent = isPicked ? '선택됨 ✓' : '선택';
      pickBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        toggleMultiPick(item);
      });
      side.appendChild(pickBtn);

      const canSlotKind = inSlotTab && ['artist', 'work', 'tag'].includes(item.kind);
      if (canSlotKind && openedFromField) {
        const slotBtn = document.createElement('span');
        slotBtn.className = 'u471-row-pick';
        slotBtn.setAttribute('role', 'button');
        slotBtn.tabIndex = -1;
        slotBtn.textContent = '슬롯';
        slotBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          applyResultItem(item, { keepOpen: e.shiftKey, forceTarget: 'slot' });
        });
        side.appendChild(slotBtn);
      } else if (canSlotKind && !openedFromField && scopeState.targetField) {
        const promptBtn = document.createElement('span');
        promptBtn.className = 'u471-row-pick';
        promptBtn.setAttribute('role', 'button');
        promptBtn.tabIndex = -1;
        promptBtn.textContent = '프롬프트';
        promptBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          applyResultItem(item, { keepOpen: e.shiftKey, forceTarget: 'prompt' });
        });
        side.appendChild(promptBtn);
      }

      const actionBadge = document.createElement('span');
      actionBadge.className = 'u471-row-action';
      actionBadge.textContent = (!openedFromField && canSlotKind) ? '슬롯 추가' : '프롬프트 삽입';
      side.appendChild(actionBadge);

      btn.append(main, side);
      btn.addEventListener('mouseenter', () => markActiveRow(index));
      btn.addEventListener('click', e => applyResultItem(item, { keepOpen: e.shiftKey }));
      resultsBox.appendChild(btn);
    });
    updateCharDetailPanel(items[scopeState.active] || null);
  }

  function markActiveRow(index) {
    if (!scopeState.items.length) return;
    const len = scopeState.items.length;
    scopeState.active = ((index % len) + len) % len;
    Array.from(resultsBox.children).forEach((el, idx) => {
      const on = idx === scopeState.active;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', String(on));
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
    updateCharDetailPanel(scopeState.items[scopeState.active] || null);
  }

  async function ensureCharDictLoaded() {
    const CS = window.GemmaCharSearch;
    if (!CS) return false;
    if (CS.ready) return true;
    if (window.gemma && typeof window.gemma.loadCharacterData === 'function') {
      try {
        const res = await window.gemma.loadCharacterData();
        if (res && res.ok && res.text) return Boolean(CS.loadFromText(res.text));
      } catch {}
    }
    return Boolean(CS.ready);
  }

  async function runUnifiedSearch(seq, sessionId = scopeState.sessionId) {
    const raw = String(searchInput.value || '').trim();
    const scope = scopeState.scope;
    const wantChar = scope === 'all' || scope === 'character';
    const wantArtist = scope === 'all' || scope === 'artist';
    const wantWork = scope === 'all' || scope === 'work';
    const wantTag = scope === 'all' || scope === 'tag';

    statusEl.textContent = raw ? `'${raw}' 통합 검색 중…` : '추천 작가 · 작품 · 캐릭터 불러오는 중…';
    const seen = new Set();
    const buckets = { character: [], artist: [], work: [], tag: [] };
    const bucketOrder = ['character', 'artist', 'work', 'tag'];
    const providerNotices = [];
    const buildOrderedRows = () => {
      if (scope !== 'all') return [...(buckets[scope] || [])];
      const out = [];
      const cursors = { character: 0, artist: 0, work: 0, tag: 0 };
      for (let round = 0; round < 3; round++) {
        for (const kind of bucketOrder) {
          const list = buckets[kind];
          if (cursors[kind] < list.length) {
            out.push(list[cursors[kind]++]);
          }
        }
      }
      for (const kind of bucketOrder) {
        const list = buckets[kind];
        while (cursors[kind] < list.length) {
          out.push(list[cursors[kind]++]);
        }
      }
      return out;
    };
    const isCurrent = () => seq === scopeState.seq && sessionId === scopeState.sessionId && dialog.open;
    const flush = (done = false) => {
      if (!isCurrent()) return;
      const ordered = buildOrderedRows();
      scopeState.active = Math.min(scopeState.active, Math.max(0, ordered.length - 1));
      renderPaletteRows(ordered);
      const noticeSuffix = providerNotices.length ? ` · ${Array.from(new Set(providerNotices)).join(', ')}` : '';
      if (done) {
        statusEl.textContent = (ordered.length
          ? `${ordered.length}개 항목 찾음`
          : (raw ? `'${raw}' 검색 결과 없음` : '검색어를 입력하세요.')) + noticeSuffix;
      } else if (ordered.length) {
        statusEl.textContent = `${ordered.length}개 항목 표시 중 · 추가 검색 중…${noticeSuffix}`;
      }
    };
    const pushRows = rows => {
      if (!isCurrent()) return;
      let added = false;
      for (const entry of rows || []) {
        if (!entry?.tag) continue;
        const kind = bucketOrder.includes(entry.kind) ? entry.kind : 'tag';
        const k = `${kind}::${entry.tag}`;
        if (seen.has(k)) continue;
        seen.add(k);
        buckets[kind].push({ ...entry, kind });
        added = true;
      }
      if (added) flush(false);
    };
    const recordProviderFailure = v2 => {
      if (!v2 || v2.status === 'ok' || v2.status === 'empty' || v2.status === 'stale' || v2.status === 'cancelled') return;
      const has429 = v2.status === 'rate-limited' || v2.status === '429'
        || (Array.isArray(v2.providers) && v2.providers.some(p => Number(p?.errorCode) === 429 || /429|rate.?limit/i.test(String(p?.state || p?.error || ''))));
      if (has429) {
        providerNotices.push('외부 검색 속도 제한(로컬 결과 표시)');
        setModalFeedback('warning', '외부 검색 속도 제한(429)으로 로컬 검색 결과만 표시됩니다. 잠시 후 다시 시도하세요.', { lock: true });
      } else if (v2.status === 'unavailable' || v2.status === 'error') {
        providerNotices.push('일부 외부 검색 응답 불가');
        setModalFeedback('warning', '외부 태그 검색 연결에 실패해 로컬 검색 결과만 표시됩니다.', { lock: true });
      }
    };
    const withTimeout = (promise, ms = 1800) => Promise.race([
      promise,
      new Promise(resolve => setTimeout(() => resolve([]), ms))
    ]);
    const tasks = [];

    if (wantChar) {
      tasks.push((async () => {
        if (!raw) return;
        await ensureCharDictLoaded();
        if (!isCurrent()) return;
        const CS = window.GemmaCharSearch;
        const localHits = CS && CS.ready ? CS.search(raw, 10).map(hit => {
          const info = typeof CS.info === 'function' ? CS.info(hit.tag) : null;
          const appear = typeof CS.suggestAppearance === 'function' ? CS.suggestAppearance(hit.tag) : null;
          return {
            kind: 'character',
            tag: hit.tag,
            name: info?.work ? `${info.work} · ${hit.reason || '캐릭터'}` : (hit.desc ? `${hit.path || ''} · ${hit.reason || '캐릭터'}` : (hit.path || '')),
            desc: hit.desc || '',
            category: 4,
            count: hit.count || 0,
            info,
            appear
          };
        }) : [];
        pushRows(localHits);
      })());
    }

    if (wantArtist) {
      tasks.push((async () => {
        const sub = [];
        if (window.gemma?.searchDanbooruArtists) {
          const q = raw && window.PromptExtractor ? PromptExtractor.artistQuery('anima', raw) : '';
          if (!raw || q) {
            sub.push(window.gemma.searchDanbooruArtists(q).then(rows => {
              pushRows((Array.isArray(rows) ? rows : []).slice(0, raw ? 6 : 5).map(r => ({
                kind: 'artist', tag: r.tag, name: r.name || r.tag, category: 1, count: r.count || 0
              })));
            }).catch(() => { providerNotices.push('작가 외부 검색 오류'); }));
          }
        }
        if (raw && typeof creatorSearchV2 === 'function') {
          sub.push(withTimeout(creatorSearchV2('artist', raw, seq).then(v2 => {
            recordProviderFailure(v2);
            if (v2.status !== 'ok') return;
            pushRows(v2.rows.filter(r => r.category === 1).slice(0, 6).map(r => ({ kind: 'artist', ...r })));
          }).catch(() => { providerNotices.push('작가 외부 검색 오류'); })));
        }
        await Promise.allSettled(sub);
      })());
    }

    if (wantWork) {
      tasks.push((async () => {
        const sub = [];
        if (window.gemma?.searchDanbooruStyles) {
          const q = raw && window.PromptExtractor ? PromptExtractor.tagQuery(raw) : '';
          if (!raw || q) {
            sub.push(window.gemma.searchDanbooruStyles(q).then(rows => {
              pushRows((Array.isArray(rows) ? rows : []).slice(0, raw ? 6 : 5).map(r => ({
                kind: 'work', tag: r.tag, name: r.name || r.tag, category: 3, count: r.count || 0
              })));
            }).catch(() => { providerNotices.push('작품 외부 검색 오류'); }));
          }
        }
        if (raw && typeof creatorSearchV2 === 'function') {
          sub.push(withTimeout(creatorSearchV2('work', raw, seq).then(v2 => {
            recordProviderFailure(v2);
            if (v2.status !== 'ok') return;
            pushRows(v2.rows.filter(r => r.category === 3).slice(0, 6).map(r => ({ kind: 'work', ...r })));
          }).catch(() => { providerNotices.push('작품 외부 검색 오류'); })));
        }
        await Promise.allSettled(sub);
      })());
    }

    if (wantTag) {
      tasks.push((async () => {
        if (!raw) {
          pushRows([
            { kind: 'tag', tag: '1girl', name: '여성 1인', category: 0, count: 0 },
            { kind: 'tag', tag: 'solo', name: '단독 인물', category: 0, count: 0 },
            { kind: 'tag', tag: 'cinematic lighting', name: '영화 같은 조명', category: 0, count: 0 },
            { kind: 'tag', tag: 'depth of field', name: '피사계 심도', category: 0, count: 0 }
          ]);
          return;
        }
        const sub = [];
        if (window.gemma?.searchDanbooruTags && window.PromptExtractor) {
          const q = PromptExtractor.tagQuery(raw);
          if (q) {
            sub.push(window.gemma.searchDanbooruTags(q).then(rows => {
              pushRows((Array.isArray(rows) ? rows : []).slice(0, 8).map(r => ({
                kind: 'tag', tag: r.tag, name: r.name || r.tag, category: Number(r.category) || 0, count: r.count || 0
              })));
            }).catch(() => { providerNotices.push('태그 외부 검색 오류'); }));
          }
        }
        if (typeof creatorSearchV2 === 'function') {
          sub.push(withTimeout(creatorSearchV2('general', raw, seq).then(v2 => {
            recordProviderFailure(v2);
            if (v2.status !== 'ok') return;
            pushRows(v2.rows.filter(r => r.category !== 4).slice(0, 8).map(r => ({ kind: 'tag', ...r })));
          }).catch(() => { providerNotices.push('태그 외부 검색 오류'); })));
        }
        await Promise.allSettled(sub);
      })());
    }

    await Promise.allSettled(tasks);
    flush(true);
  }

  function scheduleUnifiedSearch(delayMs = 160) {
    clearTimeout(scopeState.timer);
    const seq = ++scopeState.seq;
    const sessionId = scopeState.sessionId;
    if (delayMs <= 0) {
      runUnifiedSearch(seq, sessionId);
    } else {
      scopeState.timer = setTimeout(() => runUnifiedSearch(seq, sessionId), delayMs);
    }
  }

  function updateScopeTabUi(nextScope) {
    scopeState.scope = nextScope;
    scopeState.active = 0;
    scopeState.items = [];
    resultsBox.replaceChildren();
    filterTabs?.querySelectorAll('[data-u471-scope]').forEach(tabBtn => {
      const on = tabBtn.dataset.u471Scope === nextScope;
      tabBtn.classList.toggle('is-active', on);
      tabBtn.setAttribute('aria-selected', String(on));
    });
  }

  function openPalette(sourceTrigger = null, options = {}) {
    if (dialog.open) return;
    const sessionId = ++scopeState.sessionId;
    const prevActive = options.field || document.activeElement;
    const resolvedTarget = activePromptField(prevActive);
    const sourceType = options.sourceType || (resolvedTarget && prevActive === resolvedTarget && sourceTrigger === null ? 'field-ctrl-k' : 'button');
    const rawVal = resolvedTarget ? String(resolvedTarget.value || '') : '';
    const selStart = Number.isInteger(options.selStart) ? options.selStart : (resolvedTarget && Number.isInteger(resolvedTarget.selectionStart) ? resolvedTarget.selectionStart : null);
    const selEnd = Number.isInteger(options.selEnd) ? options.selEnd : (resolvedTarget && Number.isInteger(resolvedTarget.selectionEnd) ? resolvedTarget.selectionEnd : selStart);

    const extracted = resolvedTarget && window.PromptContract?.extractSearchQuery
      ? window.PromptContract.extractSearchQuery(rawVal, selStart ?? 0, selEnd ?? 0, {
        preferCaretToken: ['weight-popover', 'ctrl-dblclick', 'context-menu'].includes(sourceType)
      })
      : { query: '', start: selStart ?? 0, end: selEnd ?? 0, hasSelection: Boolean(selEnd > selStart), fromCaret: false };

    const effectiveStart = Number.isInteger(extracted.start) ? extracted.start : (selStart ?? 0);
    const effectiveEnd = Number.isInteger(extracted.end) ? extracted.end : (selEnd ?? effectiveStart);
    const initialQuery = typeof options.prefill === 'string' && options.prefill.trim()
      ? options.prefill.trim()
      : (extracted.query || String(options.selectionText || '').trim());

    scopeState.targetField = resolvedTarget;
    scopeState.targetTab = currentActiveTabKey();
    scopeState.originalValue = rawVal;
    scopeState.sourceType = sourceType;
    scopeState.extractedFromCaret = Boolean(extracted.fromCaret);
    scopeState.selStart = resolvedTarget ? effectiveStart : null;
    scopeState.selEnd = resolvedTarget ? effectiveEnd : null;
    scopeState.lastTrigger = sourceTrigger;
    scopeState.multiPicks = [];
    scopeState.active = 0;

    if (replaceToggle) {
      replaceToggle.checked = Boolean(resolvedTarget && effectiveEnd > effectiveStart);
    }
    if (preserveWeightToggle && typeof options.keepWeight === 'boolean') {
      preserveWeightToggle.checked = options.keepWeight;
    }
    searchInput.value = initialQuery;
    clearModalFeedback(true);

    if (targetLabelEl) {
      const baseTarget = resolvedTarget
        ? (resolvedTarget.id === 'promptInput' ? '대상: 채팅 프롬프트 입력창' : `대상: Creator (${state.creatorTab}) · ${resolvedTarget.id}`)
        : '대상: 클립보드 복사';
      targetLabelEl.textContent = initialQuery ? `${baseTarget} · 선택어 "${initialQuery}"` : baseTarget;
    }

    updateActionBarState();
    updateCharDetailPanel(null);
    dialog.showModal();
    searchInput.focus();
    searchInput.select();
    ensureCharDictLoaded();
    runUnifiedSearch(++scopeState.seq, sessionId);
  }

  function closePalette() {
    if (!dialog.open) return;
    scopeState.seq += 1;
    scopeState.charLookupSeq += 1;
    clearTimeout(scopeState.timer);
    dialog.close();
    const field = scopeState.targetField;
    if (field && field.isConnected && field.offsetParent !== null) {
      field.focus();
      if (Number.isInteger(scopeState.selStart) && Number.isInteger(scopeState.selEnd)) {
        try { field.setSelectionRange(scopeState.selStart, scopeState.selEnd); } catch {}
      }
    }
  }

  window.GemmaPromptSearch = {
    openForField(fieldOrOpts = {}, maybeOpts = {}) {
      const normalized = (fieldOrOpts && typeof fieldOrOpts === 'object' && ('tagName' in fieldOrOpts || 'value' in fieldOrOpts || 'id' in fieldOrOpts))
        ? { ...maybeOpts, field: fieldOrOpts }
        : { ...(fieldOrOpts || {}), ...(maybeOpts || {}) };
      if (dialog.open) closePalette();
      openPalette(null, { ...normalized, sourceType: normalized.trigger || normalized.sourceType || 'context-menu' });
    },
    undoLastInsert,
    getSessionState() {
      return {
        open: dialog.open,
        scope: scopeState.scope,
        sourceType: scopeState.sourceType,
        targetTab: scopeState.targetTab,
        targetFieldId: scopeState.targetField?.id || null,
        selStart: scopeState.selStart,
        selEnd: scopeState.selEnd,
        query: searchInput.value,
        multiPickCount: scopeState.multiPicks.length,
        undoCount: scopeState.undoStack.length,
        itemCount: scopeState.items.length,
        selectedTraits: scopeState.selectedTraits.slice(),
        appearanceLoading: scopeState.appearanceLoading,
        feedbackType: scopeState.feedbackType,
        feedbackMessage: feedbackTextEl?.textContent || ''
      };
    }
  };

  insertMultiBtn?.addEventListener('click', applyMultiPickBatch);
  undoBtn?.addEventListener('click', undoLastInsert);
  lookupAppearBtn?.addEventListener('click', () => {
    const item = scopeState.items[scopeState.active];
    if (item && item.kind === 'character') {
      scopeState.appearanceCache.delete(`${item.tag}::online`);
      updateCharDetailPanel(item, { allowOnline: true });
    }
  });
  insertCharOnlyBtn?.addEventListener('click', () => {
    const item = scopeState.items[scopeState.active];
    if (item) applyResultItem(item, { forceTarget: 'prompt', withAppearance: false });
  });
  insertCharAppearBtn?.addEventListener('click', () => {
    const item = scopeState.items[scopeState.active];
    if (item) applyResultItem(item, { forceTarget: 'prompt', withAppearance: true });
  });

  filterTabs?.addEventListener('click', e => {
    const btn = e.target.closest('[data-u471-scope]');
    if (!btn) return;
    clearModalFeedback(true);
    updateScopeTabUi(btn.dataset.u471Scope);
    searchInput.focus();
    scheduleUnifiedSearch(0);
  });

  searchInput.addEventListener('input', () => {
    clearModalFeedback(true);
    scheduleUnifiedSearch(160);
  });
  searchInput.addEventListener('compositionend', () => {
    clearModalFeedback(true);
    scheduleUnifiedSearch(60);
  });
  searchInput.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      markActiveRow(scopeState.active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && scopeState.multiPicks.length) {
        applyMultiPickBatch();
        return;
      }
      const item = scopeState.items[scopeState.active];
      if (item) applyResultItem(item, { keepOpen: e.shiftKey });
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const tabs = Array.from(filterTabs?.querySelectorAll('[data-u471-scope]') || []);
      const curIdx = tabs.findIndex(t => t.dataset.u471Scope === scopeState.scope);
      if (tabs.length) {
        const nextBtn = tabs[(curIdx + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length];
        updateScopeTabUi(nextBtn.dataset.u471Scope);
        scheduleUnifiedSearch(0);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closePalette();
    }
  });
  closeBtn?.addEventListener('click', closePalette);
  dialog.addEventListener('click', e => {
    if (e.target === dialog) closePalette();
  });
  dialog.addEventListener('cancel', e => {
    e.preventDefault();
    closePalette();
  });

  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      e.stopPropagation();
      if (dialog.open) {
        closePalette();
        return;
      }
      const prevEl = document.activeElement;
      const focusedField = activePromptField(prevEl);
      const fromField = Boolean(focusedField && prevEl === focusedField);
      const preferredId = state.creatorOpen ? 'creatorQuickSearchBtn' : 'chatQuickSearchBtn';
      const activeCtrl = controllers.find(c => c.btn.id === preferredId && c.btn.offsetParent !== null)
        || controllers.find(c => c.btn.offsetParent !== null)
        || controllers[0];
      activeCtrl?.chord();
      openPalette(activeCtrl?.btn || null, {
        field: focusedField,
        sourceType: fromField ? 'field-ctrl-k' : 'button'
      });
    }
  }, true);
})();
/* ===== Lucian UX/UI Prompt #471 끝 ===== */

/* ===== Lucian UX/UI Prompt #001 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#001 ===== */
function syncCreatorGenerateButtonVisual({ label = '생성하기', glyph = '✦', generating = false, stateOverride = '' } = {}) {
  const ctrl = window.GemmaU001?.creatorGenerate;
  if (ctrl) {
    ctrl.setLabel(label, glyph);
    if (generating) {
      ctrl.setState('load', '이미지를 생성하는 중');
    } else if (stateOverride === 'ok') {
      ctrl.setState('ok', '생성이 완료되었어요', { okText: '생성 완료', autoResetMs: 2200 });
    } else if (stateOverride === 'idle') {
      ctrl.setState('idle', '');
    } else if (ctrl.getState() === 'load') {
      ctrl.setState('idle', '');
    }
    return;
  }
  const btn = document.getElementById('creatorGenerateButton');
  if (!btn) return;
  const labelEl = btn.querySelector('.u001-label');
  const glyphEl = btn.querySelector('.u001-glyph');
  if (labelEl && glyphEl) {
    labelEl.textContent = label;
    glyphEl.textContent = glyph;
  } else {
    btn.innerHTML = generating ? '<span class="gs-spin" aria-hidden="true"></span> 생성 중' : `<span>${glyph}</span> ${label}`;
  }
}

(function initU001ActionButtons() {
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function createController(wrapId, { pullRadius = 170, pullStrength = 0.16, defaultOkText = '저장했어요' } = {}) {
    const root = document.getElementById(wrapId);
    const btn = root?.querySelector('.u001-btn');
    const mag = root?.querySelector('.u001-mag');
    const live = root?.querySelector('.u001-live');
    if (!root || !btn || !mag) return null;

    let timers = [];
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const later = (fn, ms) => {
      const id = setTimeout(() => { if (root.isConnected) fn(); }, ms);
      timers.push(id);
    };
    const resetPull = () => { mag.style.translate = '0px 0px'; };

    root.addEventListener('pointermove', e => {
      if (btn.disabled) {
        resetPull();
        return;
      }
      const r = btn.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const rm = reducedMotion();
      const pull = rm ? 0 : Math.max(0, 1 - Math.hypot(dx, dy) / pullRadius);
      mag.style.translate = `${(dx * pullStrength * pull).toFixed(1)}px ${(dy * pullStrength * pull).toFixed(1)}px`;
      btn.style.setProperty('--mx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      btn.style.setProperty('--my', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    });
    root.addEventListener('pointerleave', resetPull);
    window.addEventListener('blur', resetPull);

    return {
      root,
      btn,
      resetPull,
      getState: () => root.dataset.state || 'idle',
      isLoading: () => root.dataset.state === 'load',
      setVisible(visible) {
        root.hidden = !visible;
        btn.hidden = !visible;
      },
      setLabel(label, glyph = '') {
        const labelEl = btn.querySelector('.u001-label');
        const glyphEl = btn.querySelector('.u001-glyph');
        if (labelEl && label !== undefined) labelEl.textContent = String(label);
        if (glyphEl && glyph !== undefined && glyph !== '') glyphEl.textContent = String(glyph);
      },
      setState(nextState, liveText = '', { okText = defaultOkText, autoResetMs = 0 } = {}) {
        clear();
        const normalized = nextState === 'load' || nextState === 'ok' ? nextState : 'idle';
        root.dataset.state = normalized;
        if (normalized === 'load') {
          btn.setAttribute('aria-busy', 'true');
        } else {
          btn.removeAttribute('aria-busy');
        }
        const okEl = btn.querySelector('.u001-ok-label');
        if (okEl && okText) okEl.textContent = okText;
        if (live) live.textContent = liveText || '';
        if (normalized === 'idle') resetPull();
        if (autoResetMs > 0 && normalized !== 'idle') {
          const wait = reducedMotion() ? Math.min(autoResetMs, 650) : autoResetMs;
          later(() => {
            if (root.dataset.state === normalized) {
              root.dataset.state = 'idle';
              if (live) live.textContent = '';
            }
          }, wait);
        }
      }
    };
  }

  window.GemmaU001 = {
    creatorGenerate: createController('creatorGenerateWrap', { pullRadius: 190, pullStrength: 0.16, defaultOkText: '생성 완료' }),
    chatSend: createController('sendButtonWrap', { pullRadius: 96, pullStrength: 0.18, defaultOkText: '' }),
    settingsSave: createController('saveSettingsWrap', { pullRadius: 150, pullStrength: 0.15, defaultOkText: '저장했어요' }),
    presetSave: createController('creatorPresetSaveWrap', { pullRadius: 150, pullStrength: 0.15, defaultOkText: '저장했어요' })
  };

function initGsHelpPopovers() {
  const popover = document.getElementById('gsHelpPopover');
  if (!popover || popover.dataset.bound === '1') return;
  popover.dataset.bound = '1';
  let activeBtn = null;
  let pinned = false;
  let closeTimer = 0;
  let hoverOpenTimer = 0;
  let lastKeyboardTs = 0;

  document.addEventListener('keydown', e => {
    if (e.key === 'Tab' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      lastKeyboardTs = Date.now();
    }
  }, true);

  const clearTimer = () => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = 0;
    }
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer);
      hoverOpenTimer = 0;
    }
  };

  const renderPopoverBody = (title, rawText) => {
    popover.replaceChildren();
    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'gs-help-popover-title';
      titleEl.textContent = title;
      popover.appendChild(titleEl);
    }
    const bodyEl = document.createElement('div');
    bodyEl.className = 'gs-help-popover-body';
    const lines = String(rawText || '').split(/\\n|\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const p = document.createElement('p');
      if (line.startsWith('• ')) {
        p.className = 'gs-help-bullet';
        p.textContent = line.slice(2).trim();
      } else {
        p.textContent = line;
      }
      bodyEl.appendChild(p);
    }
    popover.appendChild(bodyEl);
  };

  const positionPopover = btn => {
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    popover.style.left = '0px';
    popover.style.top = '0px';
    const popRect = popover.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    let left = Math.min(Math.max(margin, rect.left), vw - popRect.width - margin);
    let top = rect.bottom + 8;
    if (top + popRect.height > vh - margin && rect.top - popRect.height - 8 >= margin) {
      top = rect.top - popRect.height - 8;
    } else if (top + popRect.height > vh - margin) {
      top = Math.max(margin, vh - popRect.height - margin);
    }
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  };

  const isHelpButtonEl = el => Boolean(el && (el.getAttribute?.('data-help') || el.classList?.contains?.('gs-help-btn')));

  const hidePopover = (force = false) => {
    clearTimer();
    if (!force && pinned) return;
    if (activeBtn) {
      if (isHelpButtonEl(activeBtn)) {
        activeBtn.setAttribute('aria-expanded', 'false');
      }
      activeBtn = null;
    }
    pinned = false;
    popover.hidden = true;
    if (popover.parentElement && popover.parentElement !== document.body) {
      document.body.appendChild(popover);
    }
  };

  const showPopover = (btn, pin = false) => {
    clearTimer();
    const help = btn.getAttribute('data-help') || btn.getAttribute('data-hover-help') || btn.getAttribute('title');
    if (!help) return;
    if (activeBtn && activeBtn !== btn && isHelpButtonEl(activeBtn)) {
      activeBtn.setAttribute('aria-expanded', 'false');
    }
    const hostDialog = btn.closest?.('dialog[open]');
    const targetParent = hostDialog || document.body;
    if (popover.parentElement !== targetParent) {
      targetParent.appendChild(popover);
    }
    activeBtn = btn;
    if (pin) pinned = true;
    if (isHelpButtonEl(btn)) btn.setAttribute('aria-expanded', 'true');
    const titleText = btn.getAttribute('data-help-title') || btn.getAttribute('data-hover-help-title') || '';
    renderPopoverBody(titleText, help);
    popover.hidden = false;
    positionPopover(btn);
  };

  const scheduleHoverClose = () => {
    clearTimer();
    if (pinned) return;
    closeTimer = setTimeout(() => hidePopover(false), 160);
  };

  document.addEventListener('click', event => {
    const btn = event.target?.closest?.('.gs-help-btn');
    if (btn) {
      event.preventDefault();
      event.stopPropagation();
      if (activeBtn === btn && pinned) {
        hidePopover(true);
      } else {
        showPopover(btn, true);
      }
      return;
    }
    if (activeBtn && !popover.contains(event.target)) {
      hidePopover(true);
    }
  });

  document.addEventListener('pointerover', event => {
    const btn = event.target?.closest?.('.gs-help-btn');
    if (btn) {
      if (!pinned || activeBtn === btn) showPopover(btn, pinned);
      return;
    }
    const hoverEl = event.target?.closest?.('[data-hover-help]');
    if (hoverEl && !pinned) {
      if (activeBtn === hoverEl && !popover.hidden) {
        clearTimer();
        return;
      }
      clearTimer();
      hoverOpenTimer = setTimeout(() => showPopover(hoverEl, false), 180);
      return;
    }
    if (popover.contains(event.target)) clearTimer();
  });

  document.addEventListener('pointerout', event => {
    const trigger = event.target?.closest?.('.gs-help-btn, [data-hover-help]');
    const enteringPopover = event.relatedTarget && popover.contains(event.relatedTarget);
    const enteringTrigger = event.relatedTarget?.closest?.('.gs-help-btn, [data-hover-help]');
    if (trigger && trigger !== enteringTrigger && !enteringPopover) scheduleHoverClose();
  });

  popover.addEventListener('pointerenter', clearTimer);
  popover.addEventListener('pointerleave', () => {
    if (!pinned) scheduleHoverClose();
  });

  document.addEventListener('focusin', event => {
    const btn = event.target?.closest?.('.gs-help-btn');
    if (btn && !pinned && (Date.now() - lastKeyboardTs < 250)) showPopover(btn, false);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !popover.hidden) {
      const returnFocus = activeBtn;
      hidePopover(true);
      if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
    }
  });

  window.addEventListener('scroll', () => {
    if (activeBtn && !popover.hidden) {
      if (pinned) positionPopover(activeBtn);
      else hidePopover(false);
    }
  }, true);
}

  if (elements?.send?.disabled) window.GemmaU001.chatSend?.resetPull();
  initGsHelpPopovers();
})();
/* ===== Lucian UX/UI Prompt #001 끝 ===== */

window.GemmaRendererHooks = {
  getState: () => state,
  getElements: () => elements,
  getLightboxView: () => creatorLightboxView,
  applyLightboxView: () => applyCreatorLightboxView(),
  fitLightboxImage: () => fitCreatorLightboxImage(),
  resetLightboxView: () => resetCreatorLightboxView(),
  showPreview: item => showCreatorPreview(item),
  openLightbox: item => openCreatorLightbox(item),
  closeLightbox: () => closeCreatorLightbox(),
  loadGallery: opts => loadCreatorGallery(opts),
  setCreatorTab: tab => setCreatorTab(tab),
  saveCreatorForm: opts => saveCreatorForm(opts),
  applyReferenceImage: (kind, filePath) => applyCreatorReferenceImage(kind, filePath),
  setAnimaSourceImage: (filePath, opts) => {
    if (elements.creatorAnimaMode) elements.creatorAnimaMode.value = 'image';
    if (typeof syncCreatorImageModeFields === 'function') syncCreatorImageModeFields('anima');
    setAnimaSourceImage(filePath, opts);
    setCreatorTab('anima');
  },
  setMossSourceImage: (filePath) => {
    state.creatorMossSourceImage = String(filePath || '');
    const mode = document.getElementById('creatorMossMode');
    if (mode && mode.value === 'text') mode.value = 'edit';
    if (typeof syncMossFields === 'function') syncMossFields();
    setCreatorTab('moss');
    saveCreatorForm();
  },
  setMingSourceImage: (filePath) => {
    state.creatorMingSourceImage = String(filePath || '');
    const mode = document.getElementById('creatorMingMode');
    if (mode && mode.value !== 'layer') mode.value = 'layer';
    if (typeof syncMingFields === 'function') syncMingFields();
    setCreatorTab('ming');
    saveCreatorForm();
  }
};
