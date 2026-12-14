-- Run once in the existing GUIL Supabase SQL editor.
-- Only homepage_* objects are created. Existing application tables/auth are not changed.
begin;
create table if not exists public.homepage_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submission_key text not null unique check (length(submission_key)=64),
  payload_hash text not null check (length(payload_hash)=64),
  name text not null check (char_length(name) between 1 and 60),
  phone text not null check (char_length(phone) between 8 and 30),
  email text not null default '' check (char_length(email)<=180),
  building text not null default '' check (char_length(building)<=150),
  service text not null check (service in ('유지관리','보수공사','전면교체','리모델링','안전장치 설치','설치공사','기타')),
  message text not null check (char_length(message) between 1 and 3000),
  status text not null default 'new' check (status in ('new','in_progress','completed','spam')),
  note text not null default '' check (char_length(note)<=5000),
  closed_at timestamptz,
  consent_version text not null,
  notification_status text not null default 'pending' check (notification_status in ('pending','sent','failed','disabled'))
);
create index if not exists homepage_inquiries_status_created_idx on public.homepage_inquiries(status,created_at desc,id desc);
create index if not exists homepage_inquiries_created_idx on public.homepage_inquiries(created_at desc,id desc);
create table if not exists public.homepage_admin_sessions (
  token_hash text primary key check (length(token_hash)=64),
  csrf text not null check (length(csrf)=48),
  expires_at timestamptz not null
);
create table if not exists public.homepage_rate_limits (
  key text primary key check (length(key)=64),
  count integer not null default 1,
  expires_at timestamptz not null
);
alter table public.homepage_inquiries enable row level security;
alter table public.homepage_admin_sessions enable row level security;
alter table public.homepage_rate_limits enable row level security;
-- Intentionally no anon/authenticated RLS policies; access is through server APIs only.
revoke all on public.homepage_inquiries,public.homepage_admin_sessions,public.homepage_rate_limits from public,anon,authenticated;
grant select,insert,update,delete on public.homepage_inquiries,public.homepage_admin_sessions,public.homepage_rate_limits to service_role;

create or replace function public.homepage_take_rate_limit(p_key text,p_limit integer,p_seconds integer)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare n integer;
begin
  if length(p_key)<>64 or p_limit<1 or p_limit>100 or p_seconds<1 or p_seconds>86400 then raise exception 'invalid rate limit'; end if;
  delete from public.homepage_rate_limits where expires_at<now()-interval '1 day';
  delete from public.homepage_admin_sessions where expires_at<now();
  insert into public.homepage_rate_limits as r(key,count,expires_at)
    values(p_key,1,now()+make_interval(secs=>p_seconds))
    on conflict(key) do update set
      count=case when r.expires_at<=now() then 1 else least(r.count+1,1000000) end,
      expires_at=case when r.expires_at<=now() then now()+make_interval(secs=>p_seconds) else r.expires_at end
    returning count into n;
  return n<=p_limit;
end $$;
revoke all on function public.homepage_take_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.homepage_take_rate_limit(text,integer,integer) to service_role;
commit;

-- Read-only setup check. Do not grant anon/authenticated access to these tables.
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('homepage_inquiries','homepage_admin_sessions','homepage_rate_limits');
