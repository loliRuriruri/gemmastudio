const fs=require('fs'),path=require('path');
const src='I:\\GemmaStudio_Deployment\\_dgx_work\\payload\\app\\resources\\app.asar';
const out='I:\\GemmaStudio_Deployment\\_dgx_work\\asar2';
const fd=fs.openSync(src,'r');
const h=Buffer.alloc(16); fs.readSync(fd,h,0,16,0);
const headerSize=h.readUInt32LE(4);
const jsonLen=h.readUInt32LE(12);
const jsonBuf=Buffer.alloc(jsonLen); fs.readSync(fd,jsonBuf,0,jsonLen,16);
const header=JSON.parse(jsonBuf.toString('utf8'));
// standard asar: payload begins at 8 + headerSize (headerSize includes the 8-byte size fields)
const base=8+headerSize;
console.log('headerSize',headerSize,'jsonLen',jsonLen,'base',base,'fileSize',fs.statSync(src).size);
let files=0,bytes=0;
function walk(node,p){
  for(const [name,e] of Object.entries(node.files||{})){
    const rel=p?p+'/'+name:name;
    if(e.files){ walk(e,rel); continue; }
    const size=e.size||0;
    const start=base+Number(e.offset||0);
    const dest=path.join(out,rel);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    if(size>0){ const buf=Buffer.alloc(size); fs.readSync(fd,buf,0,size,start); fs.writeFileSync(dest,buf); }
    else fs.writeFileSync(dest,Buffer.alloc(0));
    files++; bytes+=size;
  }
}
walk(header,'');
fs.closeSync(fd);
console.log('extracted',files,'files',bytes,'bytes');
