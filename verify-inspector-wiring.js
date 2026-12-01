const fs=require('fs'),crypto=require('crypto');
const asar=process.argv[2];
const buf=fs.readFileSync(asar);
const size2=buf.readUInt32LE(8), jsonLen=buf.readUInt32LE(12);
const header=JSON.parse(buf.slice(16,16+jsonLen).toString('utf8'));
const base=12+size2;
function find(node,prefix,want){
  for(const [name,entry] of Object.entries(node.files)){
    const rel=prefix?prefix+'/'+name:name;
    if(entry.files){const r=find(entry,rel,want); if(r)return r; continue;}
    if(rel===want) return buf.slice(base+Number(entry.offset),base+Number(entry.offset)+entry.size).toString('utf8');
  }
  return null;
}
const src=find(header,'','src/renderer.js');
if(!src){console.error('renderer.js not found');process.exit(1);}
let ok=true;
function bodyOf(fnName){
  const start=src.indexOf('async function '+fnName+'(');
  if(start<0) return null;
  // end = next top-level "async function " or "function " at column 0
  const rest=src.slice(start+10);
  const re=/\n(?:async )?function /;
  const m=rest.match(re);
  return m? src.slice(start, start+10+m.index) : src.slice(start);
}
const cases=[
  ['executeCreatorCommand','recordPromptConversion(command.kind'],
  ['startCreatorGeneration','recordPromptConversion(options.kind']
];
for(const [fn,needle] of cases){
  const body=bodyOf(fn);
  if(!body){console.log(`${fn}: FUNCTION NOT FOUND`);ok=false;continue;}
  const hasExpand=body.includes('expandCreatorPrompt');
  const hasRecord=body.includes(needle);
  const order = hasExpand&&hasRecord ? body.indexOf('expandCreatorPrompt') < body.indexOf(needle) : false;
  console.log(`${fn}: len=${body.length} expand=${hasExpand} record=${hasRecord} recordAfterExpand=${order} ${hasExpand&&hasRecord&&order?'OK':'FAIL'}`);
  if(!(hasExpand&&hasRecord&&order)) ok=false;
}
// hooks present in shipped artifact
for(const needle of ['__gemmaRecordPromptConversion','promptConversions:','PROMPT_CONVERSIONS_KEY','renderPromptInspector']){
  const hit=src.includes(needle);
  console.log(`hook ${needle}: ${hit?'present':'MISSING'}`);
  if(!hit) ok=false;
}
const html=find(header,'','src/index.html')||'';
for(const needle of ['creatorPromptInspector','cpiTabs','data-cpi-kind="qwen"']){
  const hit=html.includes(needle);
  console.log(`html ${needle}: ${hit?'present':'MISSING'}`);
  if(!hit) ok=false;
}
console.log(ok?'\nSHIPPED ARTIFACT OK':'\nSHIPPED ARTIFACT FAIL');
process.exit(ok?0:1);

