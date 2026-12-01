'use strict';
const assert = require('node:assert/strict');
const nodeFs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
// EVIDENCE_ROOT points at the extracted evidence ZIP. CANDIDATE_ASAR can override
// the archive in that directory. Neither input is modified.
const root = path.resolve(process.env.EVIDENCE_ROOT || path.resolve(__dirname, '../gs108-evidence-2026-12-02'));
const candidate = path.resolve(process.env.CANDIDATE_ASAR || path.join(root, 'candidate', 'app.asar.gs108-prompt-v2-candidate'));
const archive = nodeFs.readFileSync(candidate);
const headerSize = archive.readUInt32LE(4);
const headerJsonLength = archive.readUInt32LE(12);
const archiveHeader = JSON.parse(archive.toString('utf8', 16, 16 + headerJsonLength));

function packedSource(entryPath) {
  let entry = archiveHeader;
  for (const name of entryPath.split('/')) entry = entry.files[name];
  assert.ok(entry && !entry.unpacked && entry.offset != null, entryPath);
  const start = 8 + headerSize + Number(entry.offset);
  return archive.toString('utf8', start, start + entry.size);
}
const readSource = name => nodeFs.readFileSync(path.join(root, 'source', name), 'utf8');
const main = readSource('main.js');
const renderer = readSource('renderer.js');
for (const name of ['main.js','renderer.js','character-profiles.js','prompt-search.js','prompt-contract.js','prompt-parts.js','anima-compiler.js']) {
  assert.equal(readSource(name), packedSource('src/' + name), name + ' differs from candidate contents');
}
const packedExtractor = {module:{exports:{}},require};
vm.runInNewContext(packedSource('src/prompt-extractor.js'), packedExtractor);
const PromptExtractor = packedExtractor.module.exports;
const CharacterProfiles = require(path.join(root, 'source/character-profiles.js'));
const PromptSearch = require(path.join(root, 'source/prompt-search.js'));
const PromptContract = require(path.join(root, 'source/prompt-contract.js'));
const PromptParts = require(path.join(root, 'source/prompt-parts.js'));
const AnimaCompiler = require(path.join(root, 'source/anima-compiler.js'));

function extract(source, name) {
  const pattern = new RegExp('^(?:async )?function ' + name + '\\([^\\n]*\\n[\\s\\S]*?^}', 'm');
  const code = source.match(pattern);
  assert.ok(code, name);
  return code[0];
}

const fs = Object.create(nodeFs);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs108-char-'));
const bundleDir = path.join(temp, 'bundle');
const active = path.join(bundleDir, 'prompt-v2', 'noob-wiki', 'active');
const dataDir = path.join(temp, 'other');
const manifestName = 'manifest.json';
const characterName = 'danbooru_character.pilot.csv';
const artistName = 'danbooru_artist.pilot.csv';
fs.mkdirSync(active, { recursive: true });
for (const name of [manifestName, characterName, artistName]) fs.copyFileSync(path.join(root, 'data', name), path.join(active, name));
const toHash = name => crypto.createHash('sha256').update(fs.readFileSync(path.join(active, name))).digest('hex');
const manifest = JSON.parse(fs.readFileSync(path.join(active, 'manifest.json')));
const joined = crypto.createHash('sha256').update(fs.readFileSync(path.join(active, characterName))).update(fs.readFileSync(path.join(active, artistName))).digest('hex');
assert.equal(joined, manifest.localSha256);
console.log('PILOT HASHES', JSON.stringify({ character: toHash(characterName), artist: toHash(artistName), joined }));

const names = [
  ['ganyu_(genshin_impact)', '감우', 10001], ['hatsune_miku', '미쿠', 10002],
  ['yuki_miku', '유키 미쿠', 10003], ['character_four', '하나리 나사라', 10004],
  ['character_five', '모래리 다카라', 10005], ['character_six', '바다리 다마라', 10006]
];
const legacyPath = path.join(bundleDir, 'danbooru-characters.csv');
const legacy = names.map(([tag, ko, count]) => `${tag},4,${count},"[작품 > 캐릭터] '${ko}' 등장. 키워드: ${ko}"`).join('\n');
let reported;
const handlers = new Map();
const response = (body, status=200) => ({status, ok: status === 200, headers: {get: () => 'application/json'}, json: async () => body});
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
const calls = [];
let publicStatus = 0;
let publicBody = [];
let writerReply = {people: [{subjectId:'s1',prompt:'1girl, standing'}, {subjectId:'s2',prompt:'1girl, sitting'}], scene:'park'};
const context = vm.createContext({
  fs, os, path, bundleDir, dataDir, __dirname: dataDir, PromptExtractor, CharacterProfiles, PromptContract, PromptParts, AnimaCompiler, PromptSearch,
  settings: { creatorFcdbAppearance: false }, SERVER_HOST: 'mock-host', SERVER_PORT: 1,
  creatorConversionCache: new PromptContract.ConversionCache(),
  checkServer: async () => true, AbortController, URL, URLSearchParams, setTimeout, clearTimeout,
  gs20ActiveModel: async () => 'mock-writer', appendServerLog() {},
  fetch: async (url, opts) => {
    calls.push({url, request: opts?.body ? JSON.parse(opts.body) : null});
    if (url.startsWith('https://')) {
      if (publicStatus) return response(publicBody,publicStatus);
      throw new Error('fixture offline');
    }
    if (url.startsWith('http://mock-host:1/')) {
      const body = JSON.parse(opts.body);
      const preamble = body.messages[0]?.content || '';
      return response({ choices: [{ message: { content: JSON.stringify(preamble.includes('프롬프트 설계자') ? writerReply : { characters: [] }) }, finish_reason: 'stop' }] });
    }
    throw new Error('unexpected transport');
  },
  ipcMain: {handle: (key, callback) => handlers.set(key, callback)}
});
const init = [
 'let characterAppearanceIndex = null; const characterAppearanceCache = new Map();',
 'let pilotCatalogCache = null; let appearanceSuccessStore = null;',
 'let fcdbAppearanceIndex = null; const DANBOORU_HOST = "danbooru.donmai.us";',
 'const PROMPT_PROFILES = {}; let danbooruArtistAbort = null; const danbooruPopularReady = { artist: null, style: null };'
];
const functions = [
  'characterDictionaryFile','fcdbKeyAliases','fcdbLookup','getFcdbAppearanceIndex','fcdbTraitsFromText','getCharacterAppearanceIndex','appearanceAbort',
  'extractAppearanceNames','danbooruBlocked','noteDanbooruResponse','lookupCharacterAppearance','danbooruV2Item','searchDanbooruTagsV2',
  'pilotArtistItems','appearanceSuccessFile','getAppearanceSuccessStore','getPilotCatalog','findCharacterAppearance','applyExplicitSubjectConstraints',
  'animaSafetyTag','animaLooksForCompiler','creatorConversionRoute','creatorPromptDataRevision','tidyRsText',
  'peelAnimaPerson','finishAnimaScene','recommendedNegative','finishRsLayoutV2','rememberConversion','applyAnimaSafetyTag','assignCreatorRsLooks',
  'rsLookMentioned','expandCreatorPrompt','containsSexualMinorRequest','creatorPromptFallback', 'searchDanbooruArtists', 'danbooruNamePattern', 'danbooruCountRows', 'fetchDanbooruTagIndex', 'fetchDanbooruPopular'
];
const repl = functions.filter(name => main.match(new RegExp('function ' + name + '\\('))).map(name => extract(main, name));
const fcdbBlock = main.match(/^const FCDB_BLOCKLIST = new Set\(\[[\s\S]*?^\]\);/m);
assert.ok(fcdbBlock);
vm.runInContext(init.concat(fcdbBlock[0], repl).join('\n'), context);
const show = (label, value) => console.log(label, JSON.stringify(value));
const tags = looks => looks.map(({tag,subjectId,traits,constraintNotes,eyeSides}) => ({tag,subjectId,traits,constraintNotes,eyeSides}));

async function run() {
  const pin2 = {pinPolicyVersion: 2, limit: 6};
  const old = {pinPolicyVersion: 1, limit: 6};
  const search = (kind, query, opts = {}) => context.searchDanbooruTagsV2({version:2,requestId:'a',kind,query,...opts});
  show('PILOT artist IPC', await search('artist','wlop'));
  show('PILOT only Korean category 4', await search('character','감우'));
  const withoutDictionary = tags(await context.findCharacterAppearance('감우와 하츠네 미쿠', pin2));
  show('PILOT only Korean appearance', withoutDictionary);
  same(withoutDictionary.map(item=>item.tag), ['hatsune_miku']);
  show('PILOT only English category 4', await search('character','ganyu_(genshin_impact)'));
  show('SEARCH unknown Korean', await search('general','알수없는별칭'));
  show('SEARCH general category guard', await search('general','감우'));
  show('SEARCH cancelled pilot', await search('artist','wlop',{cancelled:true}));
  show('SEARCH calls', calls.map(call => call.url));
  fs.writeFileSync(legacyPath, legacy);
  vm.runInContext('characterAppearanceIndex=null', context);
  calls.length = 0;
  const pair = '감우와 하츠네 미쿠';
  const pairLooks=tags(await context.findCharacterAppearance(pair,pin2));
  show('KNOWN pair with cold cache', pairLooks);
  same(pairLooks.map(item=>item.tag),['hatsune_miku','ganyu_(genshin_impact)']);
  assert.equal(calls.length,0);
  const pinnedInput = '«ganyu_(genshin_impact)», 하츠네 미쿠와 아리나 오리지널 캐릭터';
  show('PIN v1', tags(await context.findCharacterAppearance(pinnedInput, old)));
  show('PIN v2', tags(await context.findCharacterAppearance(pinnedInput, pin2)));
  show('KNOWN pair calls', calls.map(call => call.url));
  const original = '미쿠는 흰 머리, 왼쪽 파란 눈·오른쪽 분홍 눈, 기본복 대신 정장, 목방울 제외, 감우는 원래 모습, 코트 위에';
  const originalLooks = await context.findCharacterAppearance(original, pin2);
  show('EXPLICIT production looks', tags(originalLooks));
  assert.equal(originalLooks.some(hit=>hit.eyeSides || hit.traits.includes('white_hair') || hit.traits.includes('suit') || hit.traits.includes('coat')),false);
  const byOccurrenceKnown = names.map(([tag,ko]) => ({tag, name: ko}));
  const fakeAliasLooks = originalLooks.map(hit => ({...hit, name: byOccurrenceKnown.find(alias=>alias.tag===hit.tag).name, traits:hit.traits.slice()}));
  context.applyExplicitSubjectConstraints(original, fakeAliasLooks);
  const miku = fakeAliasLooks.find(hit=>hit.tag==='hatsune_miku');
  const ganyu = fakeAliasLooks.find(hit=>hit.tag==='ganyu_(genshin_impact)');
  show('EXPLICIT with manually provided aliases', tags(fakeAliasLooks));
  const mikuPrompt = '1girl, white hair, blue eyes, pink eyes, sitting';
  const ganyuPrompt = '1girl, standing';
  const finalColors=context.finishRsLayoutV2({people:[{subjectId:miku.subjectId,prompt:mikuPrompt},{subjectId:ganyu.subjectId,prompt:ganyuPrompt}]},fakeAliasLooks,'anima',original);
  show('RS actual assembly with corrected condition ownership',finalColors);
  assert.ok(finalColors.people.every(item=>!/(?:hair|eyes)/.test(item.prompt)));
  show('RS same canonical requested twice', tags(await context.findCharacterAppearance('왼쪽의 하츠네 미쿠와 오른쪽의 하츠네 미쿠', pin2)));
  const sixPinned = names.map(([tag])=>`«${tag}»`).join(', ');
  const sixPrompt = names.map(([,ko])=>ko).join(', ');
  const fourPrompt=names.slice(0,4).map(([,ko])=>ko).join(', ');
  show('RS six pinned extractor', PromptExtractor.pinnedCharacterTags(sixPinned));
  show('RS six names extractor', PromptExtractor.matchCharacterNames(sixPrompt, context.getCharacterAppearanceIndex()));
  show('RS six names answered production', tags(await context.findCharacterAppearance(sixPrompt, pin2)));
  const sameSubj = CharacterProfiles.planSubjects([{name:'미쿠',tag:'hatsune_miku'}]);
  const contradictory = CharacterProfiles.parseSubjectConstraints('미쿠는 흰 머리, 빨간 머리',sameSubj);
  show('EXPLICIT two separate clauses conflict', {constraints:contradictory,result:CharacterProfiles.applySubjectConstraints({subjects:sameSubj,constraints:contradictory})});
  const compound = CharacterProfiles.parseSubjectConstraints('미쿠는 흰 머리와 파란 눈',sameSubj);
  show('EXPLICIT simple compound', compound);
  show('RS scene writer input formatting', { ids: fakeAliasLooks.map(hit=>hit.subjectId), appearance: PromptExtractor.appearanceBlock(fakeAliasLooks) });

  const dictMissing = '외부카탈로그';
  const options = {kind:'anima',appearance:true,pinPolicyVersion:2,rsLayout:true,rsPeopleVersion:2};
  calls.length=0;
  const withOc = await context.expandCreatorPrompt({...options,request:'감우와 하츠네 미쿠, 미등록 OC 아리나가 같이 있다'});
  show('RS known two plus OC full route', {via:withOc.conversion.via,contractCode:withOc.contractCode,ids:withOc.subjectIds,rsPeople:withOc.rsPeople,writerIdList:calls[0]?.request?.messages[0]?.content.match(/people는.*?각 prompt/)[0],writerRequest:calls[0]?.request?.messages.at(-1)?.content});
  same(withOc.subjectIds,['s1','s2']);
  assert.equal(withOc.conversion.via,'llm');
  calls.length=0;
  const oneWithOc = await context.expandCreatorPrompt({...options,request:'감우와 미등록 OC 아리나가 같이 있다'});
  show('RS known one plus OC full route', {via:oneWithOc.conversion.via,contractCode:oneWithOc.contractCode,rsPeople:oneWithOc.rsPeople,transportCalls:calls.length});
  calls.length=0;
  writerReply={people:[{subjectId:'s2',prompt:'ganyu in the left'},{subjectId:'s1',prompt:'miku in the right'}],scene:'room'};
  const reversed = await context.expandCreatorPrompt({...options,request:'하츠네 미쿠가 오른쪽, 감우가 왼쪽'});
  show('RS reversed reply full route', {via:reversed.conversion.via,ids:reversed.subjectIds,rsPeople:reversed.rsPeople});
  same(reversed.subjectIds,['s2','s1']);
  calls.length=0;
  const noAppearance = await context.expandCreatorPrompt({...options,appearance:false,request:'하츠네 미쿠가 오른쪽, 감우가 왼쪽'});
  show('RS appearance OFF full route', {via:noAppearance.conversion.via,contractCode:noAppearance.contractCode,transportCalls:calls.length});
  writerReply={people:[{subjectId:'s1',prompt:'a girl'},{subjectId:'s2',prompt:'the other girl'},{subjectId:'s3',prompt:'another girl'}],scene:'room'};
  for (const [tag] of names.slice(3)) context.getAppearanceSuccessStore().writeSuccess(tag,{traits:['red_hair','red_eyes']});
  const fullFour = await context.expandCreatorPrompt({...options,request:fourPrompt});
  show('RS four known with appearance full route', {via:fullFour.conversion.via,ids:fullFour.subjectIds,rsPeople:fullFour.rsPeople});
  const fullSix = await context.expandCreatorPrompt({...options,request:sixPrompt});
  show('RS six known with appearance full route', {via:fullSix.conversion.via,ids:fullSix.subjectIds,rsPeople:fullSix.rsPeople});
  assert.equal(fullFour.rsPeople.length,3);
  assert.equal(fullSix.rsPeople.length,3);
  writerReply={people:['girl one','girl two'],scene:'room'};
  const legacyExpansion = await context.expandCreatorPrompt({...options,rsPeopleVersion:1,request:'하츠네 미쿠와 감우, 별개의 위치'});
  show('RS v1 no evidence of correspondence full route',{via:legacyExpansion.conversion.via,rsPeople:legacyExpansion.rsPeople});

  const fcdbFile = path.join(bundleDir,'fcdb-characters.csv');
  fs.writeFileSync(fcdbFile, 'ganyu_(genshin_impact),4,1100,"머리색 white. 가슴 large 엉덩이 large 의상: wool_coat, long_hair, cowboy_shot"\n');
  const toggle = {pinPolicyVersion:2,limit:6};
  const narrowPin = '«ganyu_(genshin_impact)»';
  const fcdbOff = await context.findCharacterAppearance(narrowPin,toggle);
  vm.runInContext('settings.creatorFcdbAppearance=true',context);
  const fcdbOn = await context.findCharacterAppearance(narrowPin,toggle);
  show('FCDB ON does not recover occurrence', {
    six: (await context.findCharacterAppearance(sixPrompt,toggle)).map(hit=>hit.tag),
    duplicate: (await context.findCharacterAppearance('왼쪽의 하츠네 미쿠와 오른쪽의 하츠네 미쿠',toggle)).map(hit=>hit.tag),
    pinnedWithOc: (await context.findCharacterAppearance(pinnedInput,toggle)).map(hit=>hit.tag)
  });
  show('FCDB actual path', {off:fcdbOff[0],on:fcdbOn[0]});
  vm.runInContext('settings.creatorFcdbAppearance=false',context);

  const store = context.getAppearanceSuccessStore();
  store.writeSuccess(dictMissing, {traits:['large_breasts','solo','long_hair','blue_eyes','red_hair']});
  const newStore = new CharacterProfiles.AppearanceStore(path.join(bundleDir,'prompt-v2','appearance-success.json'));
  show('CACHE reload direct', newStore.readSuccess(dictMissing));
  store.writeSuccess('oc_not_in_pilot', {traits:['large_breasts','solo','long_hair','blue_eyes','red_hair']});
  show('CACHE bypass of automatic filter', tags(await context.findCharacterAppearance('«oc_not_in_pilot»',pin2)));

  const field = {value:'wlop'};
  const ipcCalls = [];
  reported = null;
  const uiContext = vm.createContext({PromptExtractor, creatorArtistSeq:1, creatorArtistInflight:false, document:{activeElement:field},
    creatorArtistPicks:{anima:[]}, state:{creatorTab:'anima'},
    window:{PromptExtractor,gemma:{
      async searchDanbooruTagsV2(req){ipcCalls.push(['v2',req]);return context.searchDanbooruTagsV2(req);},
      async searchDanbooruArtists(query){ipcCalls.push(['v1',query]);return context.searchDanbooruArtists(query);}
    }},
    showCreatorArtistSuggest(_,rows){reported=rows;}, closeCreatorArtistSuggest(){reported=[];}
  });
  vm.runInContext(extract(renderer,'creatorSearchV2')+'\n'+extract(renderer,'runCreatorArtistSearch'),uiContext);
  calls.length=0;
  publicStatus=403;
  await uiContext.runCreatorArtistSearch(field,1);
  show('UI wlop with 403 failed legacy', {ipcCalls, rows:reported, transport:calls.map(call=>call.url)});
  same(ipcCalls,[['v1','wlop']]);
  same(reported,[]);
  assert.equal(calls.length,2);
  calls.length=0;
  const stillLocal=await search('artist','wlop');
  show('IPC wlop with 403 fixture active', {status:stillLocal.status,items:stillLocal.items,transportCalls:calls.length});
  assert.equal(stillLocal.items[0].canonicalTag,'wlop');
  assert.equal(stillLocal.items[0].category,1);
  assert.equal(calls.length,0);
  show('SEARCH refresh wlop with 403', await search('artist','wlop',{mode:'refresh'}));
  publicStatus=200;
  // Fixture follows Danbooru AutocompleteService tag results (value, not top-level name).
  const canonical = {name:'landscape',category:0,post_count:177641};
  publicBody=[{type:'tag',label:'landscape',value:'landscape',category:0,post_count:177641,antecedent:null,tag:canonical}];
  calls.length=0;
  const normal=await search('general','landscape');
  show('SEARCH HTTP 200 official tag result schema', {fixture:publicBody,response:normal,transportCalls:calls.length});
  assert.equal(normal.status,'empty');
  assert.equal(normal.items.length,0);
  assert.equal(calls.length,1);
  publicStatus=0;
  publicBody=[];

  const box = {checked:false};
  const poll = new Map();
  const registered = [];
  const fakeElements = new Proxy({}, {get:() => ({value:'text',checked:true})});
  const ui = vm.createContext({
    document:{getElementById(id){
      if (id==='creatorFindOtherNamesToggle') return box;
      return {value:'text',checked:true,addEventListener(type){registered.push([id,type]);}};
    }},
    window:{PromptContract}, state:{}, elements:fakeElements,
    localStorage:{getItem:k=>poll.get(k)??null,setItem:(k,v)=>poll.set(k,v)},
    creatorFormRevision:0,creatorFormSilentDepth:0,creatorAnimaLoraSlots:[],creatorTabLoraSlots:{},
    creatorModelSelection:{}, creatorInputValue:id=>id==='creatorAnimaPrompt'?'«ganyu_(genshin_impact)»':'',
    creatorChecked:() => false, FineV4Settings:{migrate: v=>v}, normalizedAnimaLoraSlots: v=>v||[],
    syncCreatorMemoOpen(){},syncVideoModeFields(){},syncCreatorImageModeFields(){},renderCreatorAnimaLoras(){},
    renderCreatorTabLoras(){},syncVideoQualityNote(){},calculatedVideoSize(){},syncAnimaSizeChoice(){},
    restoreMirroredPromptMarkers(){}, bindCreatorPromptAssist(){}
  });
  const uiDefs = renderer.match(/^const creatorPersistedIds = [\s\S]*?^const creatorPersistedChecks = .*;$/m)[0];
  const uiEvents = renderer.match(/^creatorPersistedIds\.forEach[\s\S]*?^creatorPersistedChecks\.forEach.*$/m)[0];
  vm.runInContext([uiDefs,...['saveCreatorForm','restoreCreatorForm','creatorPinPolicyVersion','scheduleCreatorFormSave'].map(name=>extract(renderer,name)),uiEvents].join('\n'),ui);
  const formKey='gemma-studio-creator-form';
  const fieldVersion=()=>({runtime:ui.creatorPinPolicyVersion(),stored: JSON.parse(poll.get(formKey)||'{}').pinPolicyVersion||1});
  ui.restoreCreatorForm();
  ui.saveCreatorForm();
  show('PIN actual new form and first pin save', {...fieldVersion(),prompt:JSON.parse(poll.get(formKey)).creatorAnimaPrompt});
  poll.set(formKey, JSON.stringify({fineV4R2IVersion:1,fineV4IntegrationVersion:1,creatorAnimaPrompt:'«ganyu_(genshin_impact)»'}));
  ui.restoreCreatorForm();
  ui.saveCreatorForm();
  show('PIN old ordinary save roundtrip',fieldVersion());
  box.checked=true;
  show('PIN old toggle-only before close', {...fieldVersion(),saveEventRegistered:registered.some(([id])=>id==='creatorFindOtherNamesToggle')});
  ui.restoreCreatorForm();
  show('PIN old reopen after toggle without other save',fieldVersion());
  box.checked=true;
  ui.saveCreatorForm();
  ui.restoreCreatorForm();
  show('PIN old switch when a separate save runs',fieldVersion());

  const staging = path.join(temp,'staging');
  const activeCopy = path.join(temp,'active-copy');
  fs.cpSync(active,activeCopy,{recursive:true});
  fs.cpSync(active,staging,{recursive:true});
  fs.appendFileSync(path.join(staging,artistName),'not a valid row\n');
  show('ACTIVATION invalid SHA, invalid short row', CharacterProfiles.activateDataset(activeCopy,staging,{...manifest,localSha256:'0'.repeat(64)}));
  show('ACTIVATION invalid content actual read', {invalidHash: JSON.parse(fs.readFileSync(path.join(activeCopy,manifestName))).localSha256, parser:CharacterProfiles.readArtistCsv(fs.readFileSync(path.join(activeCopy,artistName),'utf8')).code});
  const originalRename = nodeFs.renameSync;
  try {
    nodeFs.renameSync = (from,to) => {
      if (String(from)===activeCopy+'-next') throw Object.assign(new Error('fixture Windows EBUSY'),{code:'EBUSY'});
      return originalRename(from,to);
    };
    const result = CharacterProfiles.activateDataset(activeCopy,staging,manifest);
    show('ACTIVATION second rename failure', {result,activeExists:fs.existsSync(activeCopy),previousExists:fs.existsSync(activeCopy+'-previous')});
  } finally {nodeFs.renameSync=originalRename;}
}

run().catch(error => {console.error(error);process.exitCode=1;}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
