(() => {
  const source = new Image();
  let active = false;
  const get = id => document.getElementById(id);
  function crop() {return {x:Number(get('fineCropX').value),y:Number(get('fineCropY').value),width:Number(get('fineCropW').value),height:Number(get('fineCropH').value)};}
  function render(enabled=active) {
    active=enabled;
    get('fineAppearancePanel').hidden=!active;
    const detail=active && get('fineReferenceMethod').value==='appearance';
    get('fineCropControls').hidden=!detail;
    const canvas=get('fineCropPreview'), status=get('fineCropStatus');
    canvas.hidden=true;
    if(!detail) return;
    const src=get('creatorRealSourcePreview').querySelector('img').getAttribute('src') || '';
    if(!src) {status.textContent='레퍼런스 이미지를 선택해 주세요.'; return;}
    if(source.getAttribute('src')!==src) {source.src=src; status.textContent='참조 이미지를 불러오는 중';return;}
    if(!source.complete || !source.naturalWidth) return;
    const c=crop();
    if(!Object.values(c).every(Number.isFinite) || c.x<0 || c.y<0 || c.width<=0 || c.height<=0 || c.x+c.width>100 || c.y+c.height>100) {status.textContent='영역이 이미지 밖입니다. 왼쪽+너비, 위+높이를 각각 100 이하로 맞춰 주세요.';return;}
    const w=source.naturalWidth,h=source.naturalHeight;
    const x=Math.min(w-1,Math.floor(w*c.x/100)),y=Math.min(h-1,Math.floor(h*c.y/100));
    const cw=Math.max(1,Math.floor(w*c.width/100)),ch=Math.max(1,Math.floor(h*c.height/100));
    const scale=Math.min(1,512/Math.max(cw,ch));canvas.width=Math.max(1,Math.round(cw*scale));canvas.height=Math.max(1,Math.round(ch*scale));
    canvas.getContext('2d').drawImage(source,x,y,cw,ch,0,0,canvas.width,canvas.height);
    canvas.hidden=false;status.textContent=`선택 영역 ${cw} × ${ch}px · 전체 이미지와 함께 별도 참조`;
  }
  source.onload=()=>render();source.onerror=()=>{get('fineCropPreview').hidden=true;get('fineCropStatus').textContent='참조 이미지를 읽을 수 없습니다.';};
  for(const id of ['fineReferenceMethod','fineCropX','fineCropY','fineCropW','fineCropH']) get(id).addEventListener('input',()=>render());
  for(const [id,values] of [['fineCropUpper',[15,0,70,65]],['fineCropFace',[25,0,50,35]]]) get(id).addEventListener('click',()=>{
    ['fineCropX','fineCropY','fineCropW','fineCropH'].forEach((key,i)=>{get(key).value=values[i];get(key).dispatchEvent(new Event('change'));});render();
  });
  window.FineV4Crop={render,crop};
})();
