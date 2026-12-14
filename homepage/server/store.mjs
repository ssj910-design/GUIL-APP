import { createHmac } from 'node:crypto';

export const hasStoreSettings = () => Boolean(process.env.HOMEPAGE_SUPABASE_URL || process.env.HOMEPAGE_SUPABASE_SERVICE_ROLE_KEY);
export const storeConfigured = () => /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(process.env.HOMEPAGE_SUPABASE_URL || '') && Boolean(process.env.HOMEPAGE_SUPABASE_SERVICE_ROLE_KEY) && (process.env.CONTACT_FORM_SECRET || '').length >= 32;
export function digest(value) { return createHmac('sha256', process.env.CONTACT_FORM_SECRET || '').update(value).digest('hex'); }
export async function db(path, {method='GET', body, prefer}={}) {
  if (!storeConfigured()) throw new Error('store_unconfigured');
  const key=process.env.HOMEPAGE_SUPABASE_SERVICE_ROLE_KEY;
  const response=await fetch(`${process.env.HOMEPAGE_SUPABASE_URL.replace(/\/$/,'')}/rest/v1/${path}`, {
    method, headers:{apikey:key, ...(key.startsWith('eyJ')?{Authorization:`Bearer ${key}`} : {}),'Content-Type':'application/json', ...(prefer?{Prefer:prefer}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}), signal:AbortSignal.timeout(12000), cache:'no-store'
  });
  if (!response.ok) throw Object.assign(new Error('store_request_failed'),{status:response.status});
  const text=await response.text();
  return {data:text?JSON.parse(text):null, count:Number(response.headers.get('content-range')?.split('/')[1])};
}
export async function limitRequest(key, maximum, seconds) {
  const {data}=await db('rpc/homepage_take_rate_limit',{method:'POST',body:{p_key:digest(key),p_limit:maximum,p_seconds:seconds}});
  return data===true;
}
export function requestIP(request) { return request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'; }
export async function saveInquiry(form, submissionId) {
  const submissionKey=digest(`submission:${submissionId}`), payloadHash=digest(JSON.stringify(form));
  const {data}=await db('homepage_inquiries?on_conflict=submission_key&select=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:{...form,submission_key:submissionKey,payload_hash:payloadHash,consent_version:'2026-12-14'}});
  if (data?.length) return {id:data[0].id,created:true};
  const {data:existing}=await db(`homepage_inquiries?submission_key=eq.${submissionKey}&select=id,payload_hash&limit=1`);
  if (existing?.[0]?.payload_hash!==payloadHash) throw Object.assign(new Error('submission_conflict'),{status:409});
  return {id:existing[0].id,created:false};
}
export async function setMailStatus(id, state) {
  await db(`homepage_inquiries?id=eq.${id}`,{method:'PATCH',body:{notification_status:state}});
}
