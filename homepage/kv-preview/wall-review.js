import {createWorld} from './world.js?v=20261210-v30a';
const $=s=>document.querySelector(s),host=$('#model'),oldHost=$('#old-model'),loader=$('#loader');
let world=null,old=null,busy=false,closed=false,refined=true,mode='shaft';
const buttons=[...document.querySelectorAll('button')];
function render(){const p=mode==='entry'?Number($('#position').value):1.34;world?.update(p,0,0,true);old?.update(p,0,0,true);$('#position-value').value=p.toFixed(2);}
async function rebuild(){
 if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);loader.hidden=false;
 try{
  world?.dispose();old?.dispose();world=old=null;host.replaceChildren();oldHost.replaceChildren();
  world=await createWorld(host,()=>{},{separateServices:false,refinedLighting:false,refinedWalls:refined});world.resize(1672,941);
  if(mode==='entry'){old=await createWorld(oldHost,()=>{},{separateServices:false,refinedLighting:false,refinedWalls:false});old.resize(1672,941);}
  if(closed){world.dispose();old?.dispose();return;}
  document.body.classList.toggle('entry',mode==='entry');document.body.classList.toggle('full',mode!=='zoom');
  $('#reference').hidden=mode==='entry';oldHost.hidden=mode!=='entry';$('.entry-control').hidden=mode!=='entry';
  $('#reference-label').innerHTML=mode==='entry'?'수정 전 진입부 <span>동일 카메라</span>':'선택한 시안 <span>기준 이미지</span>';
  $('#model-label').innerHTML=(refined?'벽 보정 후':'벽 보정 전')+' <span>실시간 3D</span>';
  $('#caption').textContent=mode==='entry'?'두 화면은 같은 카메라 경로와 진행도입니다. 슬라이더로 벽·바닥판 접합부부터 승강로 안쪽까지 확인하세요.':mode==='zoom'?'오른쪽 벽의 기공·이음선·구멍과 레일 아래 음영을 비교합니다.':'같은 02 승강로 시점입니다. ‘벽 확대’에서 기공과 이음선을 확인할 수 있습니다.';
  ['shaft','zoom','entry'].forEach(id=>$('#'+id).setAttribute('aria-pressed',String(mode===id)));
  $('#after').setAttribute('aria-pressed',String(refined));$('#before').setAttribute('aria-pressed',String(!refined));
  render();loader.hidden=true;document.body.dataset.ready='true';
 }catch(e){loader.textContent='화면을 불러오지 못했습니다. 새로고침해 주세요.';console.error(e);}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
$('#after').addEventListener('click',()=>{if(busy)return;refined=true;rebuild();});$('#before').addEventListener('click',()=>{if(busy)return;refined=false;rebuild();});
['shaft','zoom','entry'].forEach(id=>$('#'+id).addEventListener('click',()=>{if(busy)return;mode=id;rebuild();}));
$('#position').addEventListener('input',render);addEventListener('pagehide',()=>{closed=true;world?.dispose();old?.dispose();});rebuild();
