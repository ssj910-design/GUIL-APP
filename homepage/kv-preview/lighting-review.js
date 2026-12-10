import {createWorld} from './world.js?v=20261210-v29a';
const $=s=>document.querySelector(s),host=$('#model'),loader=$('#loader');
let world=null,busy=false,closed=false,refined=true,mode='shaft';
const versionButtons=[$('#before'),$('#after')];
function layout(){
 document.body.className=mode==='shaft'?'full':mode==='lights'?'lights':'';
 for(const id of ['shaft','lights','shadow'])$('#'+id).setAttribute('aria-pressed',String(mode===id));
 $('#caption').textContent=mode==='lights'?'같은 영역을 확대했습니다. 가까운 조명의 양 끝과 그 뒤 조명의 간격을 확인해 주세요.':mode==='shadow'?'같은 오른쪽 벽 영역입니다. 레일 아래의 부드러운 음영과 브래킷 접점을 비교합니다.':'02 승강로의 동일한 카메라입니다. 조명 보정 전/후를 바꾸어 위치와 벽면 명암을 비교할 수 있습니다.';
}
async function rebuild(){
 if(busy)return;busy=true;versionButtons.forEach(b=>b.disabled=true);loader.hidden=false;
 try{
  world?.dispose();world=null;host.replaceChildren();
  world=await createWorld(host,()=>{},{refinedLighting:refined});
  if(closed){world.dispose();return;}
  world.resize(1672,941);world.update(1.34,0,0,true);
  $('#model-label').innerHTML=(refined?'조명 보정 후':'조명 보정 전')+' <span>실시간 3D</span>';
  $('#after').setAttribute('aria-pressed',String(refined));$('#before').setAttribute('aria-pressed',String(!refined));
  loader.hidden=true;document.body.dataset.ready='true';
 }catch(e){loader.textContent='화면을 불러오지 못했습니다. 새로고침해 주세요.';console.error(e);}
 finally{busy=false;versionButtons.forEach(b=>b.disabled=false);}
}
$('#after').addEventListener('click',()=>{if(busy||refined)return;refined=true;rebuild();});
$('#before').addEventListener('click',()=>{if(busy||!refined)return;refined=false;rebuild();});
for(const id of ['shaft','lights','shadow'])$('#'+id).addEventListener('click',()=>{mode=id;layout();});
addEventListener('pagehide',()=>{closed=true;world?.dispose();});layout();rebuild();
