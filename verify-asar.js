const fs=require('fs'),path=require('path'),crypto=require('crypto');
const asar=process.argv[2];
const src=process.argv[3];
const buf=fs.readFileSync(asar);
const size2=buf.readUInt32LE(8), jsonLen=buf.readUInt32LE(12);
const header=JSON.parse(buf.slice(16,16+jsonLen).toString('utf8'));
const base=12+size2;
function find(node,p){for(const [n,e] of Object.entries(node.files)){const rel=p?p+'/'+n:n;if(e.files)continue;if(rel===arguments[0])return e;} }
function walk(node,prefix,want){for(const [name,entry] of Object.entries(node.files)){const rel=prefix?prefix+'/'+name:name;if(entry.files){const r=walk(entry,rel,want);if(r)return r;continue;}
 if(rel===want){const data=buf.slice(base+Number(entry.offset),base+Number(entry.offset)+entry.size);
  const sha=crypto.createHash('sha256').update(data).digest('hex');
  const srcSha=crypto.createHash('sha256').update(fs.readFileSync(path.join(src,rel))).digest('hex');
  return {data,size:entry.size,sha,srcSha,unpacked:!!entry.unpacked};}}return null;}
const targets=['src/main.js','src/renderer.js','src/index.html','src/prompt-extractor.js','src/finev4-workflow.js','src/styles.css'];
targets.push('src/preload.js', 'src/qa-isolation.js', 'src/style-dna-service.js',
  'src/style-dna-core.js', 'src/style-dna-store.js', 'src/style-dna-compiler.js',
  'src/style-dna-ui.js', 'src/style-dna-schema.json', 'src/style_dna_measure.py');
const probes={
 'src/main.js':['REMOTE_INFERENCE','probeRemote','scheduleRemoteReconnect','DGX Spark 연결됨','remoteModel'],
 'src/renderer.js':['DGX 오프라인','연결됨','원격 모델 ID를 복사','remoteModel'],
 'src/index.html':['DGX 연결 다시 확인','원격 추론에서는 미사용','aria-label="DGX 원격 모델 ID"'],
 'src/prompt-extractor.js':['safetyLevels','fidelityLevels'],
 'src/finev4-workflow.js':['RAW_MODEL'],
 'src/styles.css':['settings-section']
};
let ok=true;
for(const t of targets){
 const r=walk(header,'',t);
 if(!r){console.log('MISSING '+t);ok=false;continue;}
 const text=r.data.toString('utf8');
 const matched=(probes[t]||[]).filter(p=>text.includes(p));
 const all=(probes[t]||[]).length===matched.length;
 const same=r.sha===r.srcSha;
 console.log(`${t}: bytes=${r.size} shaMatchSource=${same} probes=${matched.length}/${(probes[t]||[]).length} ${all?'OK':'PROBE-FAIL'}`);
 if(!same||!all) ok=false;
}
console.log(ok?'\nALL CHECKS PASSED':'\nCHECKS FAILED');
process.exit(ok?0:1);

