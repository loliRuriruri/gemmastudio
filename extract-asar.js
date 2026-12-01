const fs=require('fs'),path=require('path');
const src='I:\\GemmaStudio_Deployment\\_dgx_work\\payload\\app\\resources\\app.asar';
const out='I:\\GemmaStudio_Deployment\\_dgx_work\\asar';
const fd=fs.openSync(src,'r');
const head=Buffer.alloc(16); fs.readSync(fd,head,0,16,0);
const jsonSize=head.readUInt32LE(12);
const jsonBuf=Buffer.alloc(jsonSize); fs.readSync(fd,jsonBuf,0,jsonSize,16);
const header=JSON.parse(jsonBuf.toString('utf8').replace(/\0+$/,''));
const base=8+jsonSize; // payload offset: 4 size + 4 headerSize + 4 size2 + 4 jsonLen + json + 4 padding? standard: 16+jsonSize aligned
let off=16+jsonSize;
function walk(node,p){
  for(const [name,e] of Object.entries(node.files)){
    const rel=p?p+'/'+name:name;
    if(e.files){ walk(e,rel); continue; }
    if(e.link){ console.log('LINK',rel); continue; }
    const size=e.size||0;
    const dataStart=(e.offset!==undefined)? base+Number(e.offset) : off;
    const dest=path.join(out,rel);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    if(size>0){
      const buf=Buffer.alloc(size); fs.readSync(fd,buf,0,size,dataStart); fs.writeFileSync(dest,buf);
    } else { fs.writeFileSync(dest,Buffer.alloc(0)); }
  }
}
walk(header,'');
fs.closeSync(fd);
console.log('done');
