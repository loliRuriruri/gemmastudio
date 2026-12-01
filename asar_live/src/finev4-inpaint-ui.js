(() => {
  const get = id => document.getElementById(id);
  const canvas = get('fineInpaintCanvas'), ctx = canvas.getContext('2d');
  const mask = document.createElement('canvas'), m = mask.getContext('2d', {willReadFrequently:true});
  const overlay = document.createElement('canvas');
  let source = null, sourceUrl = '', ready = false, drawing = false, previous = null;
  const undo = [];
  function redraw() {
    if (!ready) return;
    ctx.drawImage(source, 0, 0);
    overlay.width = mask.width; overlay.height = mask.height;
    const o = overlay.getContext('2d'), data = m.getImageData(0, 0, mask.width, mask.height);
    let count = 0;
    for(let i=0;i<data.data.length;i+=4) {
      const painted = data.data[i]>127; if(painted) count++;
      data.data[i]=255; data.data[i+1]=50; data.data[i+2]=50; data.data[i+3]=painted?115:0;
    }
    o.putImageData(data, 0, 0); ctx.drawImage(overlay, 0, 0);
    get('fineInpaintStatus').textContent = `${mask.width} × ${mask.height}px · 수정 영역 ${(count/(mask.width*mask.height)*100).toFixed(1)}% · 빨간 영역만 수정`;
    get('fineInpaintUndo').disabled = !undo.length;
  }
  function reset() {m.fillStyle='black';m.fillRect(0,0,mask.width,mask.height);undo.length=0;redraw();}
  function render(enabled) {
    get('fineInpaintPanel').hidden = !enabled;
    const url = get('creatorRealSourcePreview').querySelector('img').getAttribute('src') || '';
    if(url === sourceUrl) return;
    sourceUrl=url; source=null;ready=false;drawing=false;undo.length=0;canvas.hidden=true;
    get('fineInpaintStatus').textContent=url?'원본을 불러오는 중…':'원본 이미지를 선택해 주세요.';
    if(!url) return;
    const pending = new Image(); source=pending;
    pending.onload=()=>{
      if(source!==pending) return;
      if(pending.naturalWidth*pending.naturalHeight > 24000000) {get('fineInpaintStatus').textContent='24메가픽셀 이하의 원본을 사용해 주세요.';return;}
      mask.width=canvas.width=pending.naturalWidth;mask.height=canvas.height=pending.naturalHeight;
      ready=true;canvas.hidden=false;reset();
    };
    pending.onerror=()=>{if(source===pending)get('fineInpaintStatus').textContent='원본을 불러오지 못했습니다. 다시 선택해 주세요.';};
    pending.src=url;
  }
  const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
  function stroke(e) {
    const p=point(e), radius=Number(get('fineInpaintBrush').value)/2;
    m.fillStyle=m.strokeStyle=get('fineInpaintTool').value==='erase'?'black':'white';
    m.lineWidth=radius*2;m.lineCap='round';m.beginPath();m.moveTo(previous.x,previous.y);m.lineTo(p.x,p.y);m.stroke();
    m.beginPath();m.arc(p.x,p.y,radius,0,Math.PI*2);m.fill();previous=p;redraw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!ready || e.button!==0)return;
    // Keep a bounded history even for large originals.
    const limit=Math.max(1,Math.min(8,Math.floor(64000000/(mask.width*mask.height*4))));
    while(undo.length>=limit)undo.shift();undo.push(m.getImageData(0,0,mask.width,mask.height));
    drawing=true;previous=point(e);canvas.setPointerCapture(e.pointerId);stroke(e);
  });
  canvas.addEventListener('pointermove',e=>{if(drawing)stroke(e);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>drawing=false);
  get('fineInpaintClear').onclick=()=>{if(ready)reset();};
  get('fineInpaintUndo').onclick=()=>{const data=undo.pop();if(data){m.putImageData(data,0,0);redraw();}};
  function options() {
    if(get('creatorRealMode').value!=='inpaint')return {};
    if(!ready)throw new Error('원본 이미지를 먼저 선택해 주세요.');
    const pixels=m.getImageData(0,0,mask.width,mask.height).data;
    let nonempty=false;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>127){nonempty=true;break;}
    if(!nonempty)throw new Error('수정할 영역을 칠해 주세요.');
    return {maskDataUrl:mask.toDataURL('image/png'),inpaintDenoise:Number(get('fineInpaintDenoise').value),inpaintInnerSteps:Number(get('fineInpaintInner').value),inpaintPromptMode:get('fineInpaintPromptMode').value};
  }
  window.FineV4Inpaint={render,options};
})();
