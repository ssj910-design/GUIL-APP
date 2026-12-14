const $ = id => document.getElementById(id);
const labels = {new:'신규',in_progress:'상담 중',completed:'완료',spam:'스팸'};
const demo = new URLSearchParams(location.search).get('demo') === '1';
const state = {csrf:'',page:1,total:0,selected:null,request:0};
const examples = [
  ['가상 담당자 A','유지관리','예시 공동주택','정기 유지관리 상담을 요청합니다.','new'],
  ['가상 담당자 B','안전장치 설치','예시 업무시설','보유 중인 승강기의 적용 항목을 확인하고 싶습니다.','in_progress'],
  ['가상 담당자 C','전면교체','예시 상업시설','교체 범위와 현장 확인 일정을 상담하고 싶습니다.','completed']
].map(([name,service,building,message,status],i)=>({id:String(i),name,phone:'02-0000-0000',email:'example@example.com',service,building,message,status,note:i===1?'현장 확인 일정 협의 중입니다.':'',created_at:new Date(Date.now()-i*86400000).toISOString(),updated_at:new Date().toISOString(),notification_status:'disabled'}));
const date = value => new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(value));
function message(id,text,error=false){$(id).textContent=text;$(id).classList.toggle('error',error);}
async function api(params={},options={}) {
  const response=await fetch(`/api/admin?${new URLSearchParams(params)}`,{credentials:'same-origin',cache:'no-store',...options,headers:{'Content-Type':'application/json',...(state.csrf?{'X-CSRF-Token':state.csrf}:{}),...options.headers}});
  const data=await response.json();
  if(response.status===401 && params.action!=='login'){showLogin();message('login-status','로그인 시간이 만료되었습니다. 다시 로그인해 주세요.');}
  if(!response.ok)throw new Error(data.error || '요청을 처리하지 못했습니다.');
  return data;
}
function showLogin(){state.csrf='';$('dashboard').hidden=true;$('login-view').hidden=false;$('logout').hidden=true;$('inquiry-list').replaceChildren();$('detail-dialog').close();state.selected=null;$('detail-fields').replaceChildren();$('detail-message').textContent='';$('update-form').reset();}
async function showDashboard(){ $('login-view').hidden=true;$('dashboard').hidden=false;$('logout').hidden=demo;await refresh(); }
function cell(text){const td=document.createElement('td');td.textContent=text;return td;}
function renderList(items,total){
  state.total=total;$('total-count').textContent=`${total}건`;$('inquiry-list').replaceChildren();$('empty').hidden=items.length>0;
  for(const item of items){
    const tr=document.createElement('tr');
    tr.append(cell(date(item.created_at)),cell(item.name),cell(item.service),cell(item.building || '—'));
    const status=cell(''),badge=document.createElement('span');badge.className=`badge ${item.status}`;badge.textContent=labels[item.status];status.append(badge);tr.append(status);
    const action=cell(''),button=document.createElement('button');button.textContent='열기 →';button.setAttribute('aria-label',`${item.name} 문의 상세 보기`);button.addEventListener('click',()=>openDetail(item.id,button));action.append(button);tr.append(action);$('inquiry-list').append(tr);
  }
  const pages=Math.max(1,Math.ceil(total/20));$('page-label').textContent=`${state.page} / ${pages}`;$('previous').disabled=state.page<=1;$('next').disabled=state.page>=pages;
}
async function refresh(){
  const serial=++state.request;message('list-status','불러오는 중…');$('refresh').disabled=true;
  try {
    const status=$('status-filter').value,q=$('query').value.trim();
    let list,summary;
    if(demo){const items=examples.filter(x=>(!status||x.status===status)&&(!q||[x.name,x.phone,x.building].some(v=>v.includes(q))));list={items,total:items.length};summary={counts:Object.fromEntries(Object.keys(labels).map(k=>[k,examples.filter(x=>x.status===k).length]))};}
    else [list,summary]=await Promise.all([api({page:state.page,status,q}),api({action:'summary'})]);
    if(serial!==state.request)return;
    renderList(list.items,list.total);for(const key of ['new','in_progress','completed'])$(`count-${key}`).textContent=summary.counts[key];message('list-status','');
  }catch(error){if(serial===state.request)message('list-status',error.message,true);}
  finally{if(serial===state.request)$('refresh').disabled=false;}
}
async function openDetail(id,button){
  button.disabled=true;
  try {
    const item=demo?{...examples.find(x=>x.id===id)}:(await api({action:'detail',id})).item;
    state.selected=item;$('detail-title').textContent=`${item.name} 님의 문의`;$('detail-date').textContent=date(item.created_at);$('detail-fields').replaceChildren();
    for(const [label,value] of [['문의 분야',item.service],['연락처',item.phone],['이메일',item.email||'미입력'],['건물명·주소',item.building||'미입력']]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;$('detail-fields').append(dt,dd);}
    $('detail-message').textContent=item.message;
    $('mail-status').textContent=({sent:'접수 알림 메일 전송 완료',failed:'문의는 저장되었습니다. 접수 알림 메일은 전송하지 못했습니다.',disabled:'메일 알림이 설정되어 있지 않습니다. 이 관리자 화면에서 문의를 확인해 주세요.',pending:'문의는 저장되었습니다. 메일 알림 처리 상태를 확인 중입니다.'})[item.notification_status];
    $('update-form').elements.status.value=item.status;$('update-form').elements.note.value=item.note;message('save-status','');$('detail-dialog').showModal();
  }catch(error){message('list-status',error.message,true);}finally{button.disabled=false;}
}
$('login-form').addEventListener('submit',async event=>{
  event.preventDefault();$('login-submit').disabled=true;message('login-status','로그인 중…');
  try {const form=new FormData(event.currentTarget);const result=await api({action:'login'},{method:'POST',body:JSON.stringify({username:form.get('username'),password:form.get('password')})});state.csrf=result.csrf;event.target.elements.password.value='';await showDashboard();}
  catch(error){message('login-status',error.message,true);}finally{$('login-submit').disabled=false;}
});
$('logout').addEventListener('click',async()=>{try{await api({action:'logout'},{method:'POST',body:'{}'});showLogin();message('login-status','로그아웃했습니다.');}catch(error){message('list-status',error.message,true);}});
$('update-form').addEventListener('submit',async event=>{
  event.preventDefault();if(!state.selected)return;$('save-button').disabled=true;message('save-status','저장 중…');
  const payload={id:state.selected.id,updated_at:state.selected.updated_at,status:event.target.elements.status.value,note:event.target.elements.note.value};
  try {let result;if(demo){result={updated_at:new Date().toISOString()};Object.assign(examples.find(x=>x.id===payload.id),payload,result);}else result=await api({},{method:'PATCH',body:JSON.stringify(payload)});state.selected.updated_at=result.updated_at;message('save-status',demo?'시안에만 반영했습니다. 새로고침하면 초기화됩니다.':'저장했습니다.');await refresh();}
  catch(error){message('save-status',error.message,true);}finally{$('save-button').disabled=false;}
});
$('close-detail').addEventListener('click',()=>$('detail-dialog').close());
$('detail-dialog').addEventListener('click',event=>{if(event.target===$('detail-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('search-form').addEventListener('submit',event=>{event.preventDefault();state.page=1;refresh();});
$('status-filter').addEventListener('change',()=>{state.page=1;refresh();});
$('refresh').addEventListener('click',refresh);
$('previous').addEventListener('click',()=>{if(state.page>1){state.page--;refresh();}});
$('next').addEventListener('click',()=>{if(state.page*20<state.total){state.page++;refresh();}});
async function init(){
  if(demo){$('demo-badge').hidden=false;$('demo-notice').hidden=false;await showDashboard();return;}
  try {const session=await api({action:'session'});$('login-submit').textContent='로그인';$('login-submit').disabled=!session.configured;if(!session.configured){message('login-status','관리자 연결 설정이 아직 완료되지 않았습니다. 아래에서 예시 화면을 확인할 수 있습니다.');return;}message('login-status','');if(session.authenticated){state.csrf=session.csrf;await showDashboard();}}
  catch(error){message('login-status','연결 상태를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요.',true);$('login-submit').textContent='연결 확인 필요';}
}
init();
