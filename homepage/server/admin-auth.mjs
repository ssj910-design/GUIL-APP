import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { db, storeConfigured } from './store.mjs';
const scrypt=promisify(scryptCallback);
const productionOrigins=new Set(['https://www.guil.kr','https://guil.kr','https://guil-app-homepage.vercel.app']);
export const adminConfigured=()=>storeConfigured() && Boolean(process.env.HOMEPAGE_ADMIN_USER) && /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(process.env.HOMEPAGE_ADMIN_PASSWORD_HASH || '') && (process.env.HOMEPAGE_ADMIN_SECRET || '').length>=32;
const local=()=>!process.env.VERCEL && process.env.HOMEPAGE_LOCAL_DEV==='1';
export const cookieName=()=>local()?'guil_home_admin_dev':'__Host-guil_home_admin';
export function allowedOrigin(request) {
  const origin=request.headers.get('origin');
  return productionOrigins.has(origin) || (local() && origin==='http://127.0.0.1:4196');
}
export const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',...extra}});
export async function readJSON(request, limit=16000) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw Object.assign(new Error('요청 형식을 확인해 주세요.'),{status:415});
  if (Number(request.headers.get('content-length') || 0)>limit) throw Object.assign(new Error('입력 내용이 너무 깁니다.'),{status:413});
  const raw=await request.text();
  if (Buffer.byteLength(raw)>limit) throw Object.assign(new Error('입력 내용이 너무 깁니다.'),{status:413});
  try { const data=JSON.parse(raw); if(!data || typeof data!=='object' || Array.isArray(data)) throw new Error(); return data; }
  catch { throw Object.assign(new Error('입력 내용을 확인해 주세요.'),{status:400}); }
}
function equal(a,b) { const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y); }
export async function validCredentials(username,password) {
  if (typeof username!=='string' || typeof password!=='string' || username.length>120 || password.length>256) return false;
  const [,salt,expected]=(process.env.HOMEPAGE_ADMIN_PASSWORD_HASH || '').split('$');
  if (!salt || !expected) return false;
  const result=await scrypt(password,salt,64);
  return equal(result.toString('hex'),expected)&&equal(username,process.env.HOMEPAGE_ADMIN_USER || '');
}
function sessionHash(token) { return createHmac('sha256',`${process.env.HOMEPAGE_ADMIN_SECRET}:${process.env.HOMEPAGE_ADMIN_PASSWORD_HASH}`).update(token).digest('hex'); }
export function sessionCookie(token,seconds=8*3600) { return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${local()?'':'; Secure'}`; }
export async function createSession() {
  const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');
  await db('homepage_admin_sessions',{method:'POST',body:{token_hash:sessionHash(token),csrf,expires_at:new Date(Date.now()+8*3600*1000).toISOString()}});
  return {cookie:sessionCookie(token),csrf};
}
export async function getSession(request) {
  if (!adminConfigured()) return null;
  const prefix=`${cookieName()}=`,part=(request.headers.get('cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(prefix));
  const token=part?.slice(prefix.length);
  if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
  const hash=sessionHash(token);
  const {data}=await db(`homepage_admin_sessions?token_hash=eq.${hash}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=csrf&limit=1`);
  return data?.[0]?{hash,csrf:data[0].csrf}:null;
}
export const validCSRF=(request,session)=>allowedOrigin(request)&&equal(request.headers.get('x-csrf-token') || '',session.csrf);
export async function endSession(session) { await db(`homepage_admin_sessions?token_hash=eq.${session.hash}`,{method:'DELETE'}); }
