import {createWorld} from './world.js?v=20261209-v26';
const host=document.querySelector('#model'),loader=document.querySelector('#loader'),buttons=[document.querySelector('#after'),document.querySelector('#before')];
let world=null,busy=false,closed=false;
async function show(next){
 if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);loader.hidden=false;loader.textContent='비교 화면을 준비하고 있습니다.';
 try{
  world?.dispose();world=null;host.replaceChildren();
  const result=await createWorld(host,()=>{},{compactSupport:next});
  if(closed){result.dispose();return;}world=result;
  // This is the exact KV camera at 02, displayed through a crop; no alternate lens.
  world.resize(1672,941);world.update(1.34,0,0,true);
  buttons[0].setAttribute('aria-pressed',String(next));buttons[1].setAttribute('aria-pressed',String(!next));
  document.querySelector('#model-label').innerHTML=(next?'짧아진 지지대':'길이 수정 전')+' <span>실시간 3D</span>';
  document.body.dataset.fitting=next?'after':'before';document.body.dataset.ready='true';loader.hidden=true;
 }catch(e){loader.textContent='비교 화면을 불러오지 못했습니다. 버튼을 눌러 다시 시도해 주세요.';console.error(e);}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
buttons[0].addEventListener('click',()=>show(true));buttons[1].addEventListener('click',()=>show(false));
document.querySelector('#zoom').addEventListener('click',e=>{const full=document.body.classList.toggle('full');e.currentTarget.textContent=full?'부품 확대':'전체 보기';e.currentTarget.setAttribute('aria-pressed',String(!full));document.querySelector('#caption').textContent=full?'카메라를 바꾸지 않고 02 승강로의 전체 구도를 비교합니다. 오른쪽 대표 부품 한 세트가 수정 대상입니다.':'오른쪽 대표 부품 한 세트를 확대했습니다. 오른쪽 레일과 연결 부품은 같은 축으로 이어집니다.';});
addEventListener('pagehide',()=>{closed=true;world?.dispose();});show(true);
