import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {GET,POST,PATCH} from '../api/admin.mjs';
import {createSession,cookieName} from '../server/admin-auth.mjs';
const request=(method,action='',data,headers={})=>new Request(`https://www.guil.kr/api/admin?action=${action}`,{method,headers:{origin:'https://www.guil.kr','content-type':'application/json',...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});
const id='12345678-1234-4234-8234-123456789abc';
function setup(t){
 const old={...process.env};Object.assign(process.env,{HOMEPAGE_SUPABASE_URL:'https://test-project.supabase.co',HOMEPAGE_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_TEST_ONLY',CONTACT_FORM_SECRET:'c'.repeat(40),HOMEPAGE_ADMIN_SECRET:'s'.repeat(40),HOMEPAGE_ADMIN_USER:'tester',HOMEPAGE_ADMIN_PASSWORD_HASH:`scrypt$${'a'.repeat(32)}$${scryptSync('test-only-password','a'.repeat(32),64).toString('hex')}`});
 t.after(()=>{for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);});
 const sessions=new Map(),calls=[];let limited=false,conflict=false;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const u=new URL(url),body=options.body?JSON.parse(options.body):null;calls.push({u,body,options});
  if(u.pathname.endsWith('homepage_take_rate_limit'))return Response.json(!limited);
  if(u.pathname.endsWith('homepage_admin_sessions')){
   if(options.method==='POST'){sessions.set(body.token_hash,body);return new Response(null,{status:201});}
   const key=u.searchParams.get('token_hash')?.slice(3);if(options.method==='DELETE'){sessions.delete(key);return new Response(null,{status:204});}
   return Response.json(sessions.has(key)?[{csrf:sessions.get(key).csrf}]:[]);
  }
  if(u.pathname.endsWith('homepage_inquiries')){
   if(options.method==='PATCH')return Response.json(conflict?[]:[{updated_at:body.updated_at}]);
   return Response.json([{id,name:'<img src=x onerror=alert(1)>',status:'new'}],{headers:{'content-range':'0-0/1'}});
  }
  throw new Error('Unexpected URL');
 });
 return {calls,setLimit(v){limited=v;},setConflict(v){conflict=v;}};
}
test('unauthenticated requests never return customer data',async t=>{const mock=setup(t);assert.equal((await GET(request('GET'))).status,401);assert.equal((await GET(request('GET','detail'))).status,401);assert.equal(mock.calls.length,0);});
test('login uses password hash, rate limits, and issues revocable secure session',async t=>{
 const mock=setup(t);
 assert.equal((await POST(request('POST','login',{username:'tester',password:'wrong'}))).status,401);
 const login=await POST(request('POST','login',{username:'tester',password:'test-only-password'}));assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);assert.ok(!cookie.includes('test-only-password'));
 const {csrf}=await login.json(),headers={cookie};assert.equal((await GET(request('GET','session',undefined,headers))).status,200);
 assert.equal((await POST(request('POST','logout',{},headers))).status,403);
 assert.equal((await POST(request('POST','logout',{}, {...headers,'x-csrf-token':csrf}))).status,200);
 assert.equal((await GET(request('GET','',undefined,headers))).status,401);
 mock.setLimit(true);assert.equal((await POST(request('POST','login',{username:'tester',password:'test-only-password'}))).status,429);
});
test('cross-origin login and updates rejected; optimistic update prevents overwrite',async t=>{
 const mock=setup(t);assert.equal((await POST(request('POST','login',{}, {origin:'https://evil.example'}))).status,403);
 const session=await createSession(),headers={cookie:session.cookie,'x-csrf-token':session.csrf};
 const payload={id,status:'completed',note:'내부 기록',updated_at:'2026-12-14T00:00:00.000Z'};
 assert.equal((await PATCH(request('PATCH','',payload,{...headers,origin:'https://evil.example'}))).status,403);
 assert.equal((await PATCH(request('PATCH','',payload,{...headers,'x-csrf-token':'wrong'}))).status,403);
 assert.equal((await PATCH(request('PATCH','',{...payload,status:'invalid'},headers))).status,400);
 assert.equal((await PATCH(request('PATCH','',payload,headers))).status,200);
 mock.setConflict(true);assert.equal((await PATCH(request('PATCH','',payload,headers))).status,409);
});
test('list filters cannot inject PostgREST query syntax or expose secret fields',async t=>{
 const mock=setup(t),session=await createSession();const req=new Request('https://www.guil.kr/api/admin?q='+encodeURIComponent('A*,email.neq.*'),{headers:{cookie:session.cookie}});
 assert.equal((await GET(req)).status,200);const query=mock.calls.at(-1).u.searchParams;
 assert.equal(query.get('or'),'(name.ilike.*Aemailneq*,phone.ilike.*Aemailneq*,building.ilike.*Aemailneq*)');assert.ok(!query.get('select').includes('payload_hash'));
});
