import { db, limitRequest, requestIP } from '../server/store.mjs';
import { adminConfigured,allowedOrigin,json,readJSON,validCredentials,createSession,getSession,validCSRF,endSession,sessionCookie } from '../server/admin-auth.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const states=new Set(['new','in_progress','completed','spam']);
const fail=()=>json({error:'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
export async function GET(request) {
  try {
    const url=new URL(request.url),action=url.searchParams.get('action');
    if (action==='session') {
      const configured=adminConfigured();const session=configured?await getSession(request):null;
      return json({configured,authenticated:Boolean(session),...(session?{csrf:session.csrf}:{} )});
    }
    if (!await getSession(request)) return json({error:'관리자 로그인이 필요합니다.'},401);
    if (action==='detail') {
      const id=url.searchParams.get('id');if(!uuid.test(id || ''))return json({error:'문의를 찾을 수 없습니다.'},400);
      const {data}=await db(`homepage_inquiries?id=eq.${id}&select=id,created_at,updated_at,name,phone,email,building,service,message,status,note,closed_at,notification_status&limit=1`);
      return data?.[0]?json({item:data[0]}):json({error:'문의를 찾을 수 없습니다.'},404);
    }
    if (action==='summary') {
      const counts=await Promise.all([...states].map(async state=>{
        const {count}=await db(`homepage_inquiries?status=eq.${state}&select=id&limit=1`,{prefer:'count=exact'});return [state,Number.isFinite(count)?count:0];
      }));return json({counts:Object.fromEntries(counts)});
    }
    const page=Math.max(1,Math.min(10000,Number.parseInt(url.searchParams.get('page') || '1',10)||1));
    const params=new URLSearchParams({select:'id,created_at,name,phone,building,service,status,notification_status',order:'created_at.desc,id.desc',limit:'20',offset:String((page-1)*20)});
    const status=url.searchParams.get('status');if(status&&states.has(status))params.set('status',`eq.${status}`);
    const q=(url.searchParams.get('q') || '').trim().replace(/[^\p{L}\p{N}\s-]/gu,'').slice(0,80);
    if(q) params.set('or',`(name.ilike.*${q}*,phone.ilike.*${q}*,building.ilike.*${q}*)`);
    const {data,count}=await db(`homepage_inquiries?${params}`,{prefer:'count=exact'});
    return json({items:data || [],total:Number.isFinite(count)?count:0,page,pageSize:20});
  } catch {return fail();}
}
export async function POST(request) {
  if(!allowedOrigin(request)) return json({error:'허용되지 않은 요청입니다.'},403);
  if(!adminConfigured())return json({error:'관리자 연결 설정이 완료되지 않았습니다.'},503);
  try {
    const action=new URL(request.url).searchParams.get('action');
    if(action==='login') {
      const data=await readJSON(request,2000);
      if(!await limitRequest(`login:${requestIP(request)}`,8,900))return json({error:'로그인 시도가 많습니다. 15분 후 다시 시도해 주세요.'},429);
      if(!await validCredentials(data.username,data.password))return json({error:'아이디 또는 비밀번호를 확인해 주세요.'},401);
      const session=await createSession();return json({ok:true,csrf:session.csrf},200,{'Set-Cookie':session.cookie});
    }
    const session=await getSession(request);if(!session)return json({error:'관리자 로그인이 필요합니다.'},401);
    if(!validCSRF(request,session))return json({error:'페이지를 새로고침한 후 다시 시도해 주세요.'},403);
    if(action==='logout') {await endSession(session);return json({ok:true},200,{'Set-Cookie':sessionCookie('',0)});}
    return json({error:'지원하지 않는 요청입니다.'},400);
  } catch(error) {return error.status&&error.status<500?json({error:error.message},error.status):fail();}
}
export async function PATCH(request) {
  try {
    if(!allowedOrigin(request))return json({error:'허용되지 않은 요청입니다.'},403);
    const session=await getSession(request);if(!session)return json({error:'관리자 로그인이 필요합니다.'},401);
    if(!validCSRF(request,session))return json({error:'페이지를 새로고침한 후 다시 시도해 주세요.'},403);
    const data=await readJSON(request);
    if(!uuid.test(data.id || '')||!states.has(data.status)||typeof data.note!=='string'||data.note.length>5000||!/^\d{4}-\d{2}-\d{2}T/.test(data.updated_at || '')||Number.isNaN(Date.parse(data.updated_at))) return json({error:'입력 내용을 확인해 주세요.'},400);
    const now=new Date().toISOString();
    const {data:rows}=await db(`homepage_inquiries?id=eq.${data.id}&updated_at=eq.${encodeURIComponent(data.updated_at)}`,{method:'PATCH',prefer:'return=representation',body:{status:data.status,note:data.note.trim(),updated_at:now,closed_at:['completed','spam'].includes(data.status)?now:null}});
    if(!rows?.length)return json({error:'다른 화면에서 변경된 문의입니다. 다시 열어 확인해 주세요.'},409);
    return json({ok:true,updated_at:rows[0].updated_at});
  } catch(error) {return error.status&&error.status<500?json({error:error.message},error.status):fail();}
}
