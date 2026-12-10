import {createWorld} from './world.js?v=20261210-v30a';
const host=document.querySelector('#model'),loader=document.querySelector('#loader'),buttons=[document.querySelector('#after'),document.querySelector('#before')];
let world=null,busy=false,closed=false;
async function show(next){
 if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);loader.hidden=false;loader.textContent='비교 화면을 준비하고 있습니다.';
 try{
  world?.dispose();world=null;host.replaceChildren();
  const result=await createWorld(host,()=>{},{separateServices:false,refinedLighting:false,unifiedFittings:next});
  if(closed){result.dispose();return;}world=result;
  // This is the exact KV camera at 02, displayed through a crop; no alternate lens.
  world.resize(1672,941);world.update(1.34,0,0,true);
  buttons[0].setAttribute('aria-pressed',String(next));buttons[1].setAttribute('aria-pressed',String(!next));
  document.querySelector('#model-label').innerHTML=(next?'전체 적용':'이전 시안')+' <span>실시간 3D</span>';
  document.body.dataset.fitting=next?'after':'before';document.body.dataset.ready='true';loader.hidden=true;
 }catch(e){loader.textContent='비교 화면을 불러오지 못했습니다. 버튼을 눌러 다시 시도해 주세요.';console.error(e);}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
buttons[0].addEventListener('click',()=>show(true));buttons[1].addEventListener('click',()=>show(false));
document.querySelector('#zoom').addEventListener('click',e=>{const full=document.body.classList.toggle('full');e.currentTarget.textContent=full?'부품 확대':'전체 보기';e.currentTarget.setAttribute('aria-pressed',String(!full));document.querySelector('#caption').textContent=full?'같은 02 승강로 시점에서 전체 구도를 비교합니다. 이전 시안은 오른쪽 한 세트만 새 재질을 적용한 상태입니다.':'오른쪽 부품 확대입니다. 이 형태와 금속 재질을 승강로 양쪽 전체에 적용했습니다.';});
addEventListener('pagehide',()=>{closed=true;world?.dispose();});show(true);
