-- Read-only monthly review. No customer rows are deleted automatically.
-- Review any legal retention grounds and email copies before deletion.
select id,created_at,closed_at,status
from public.homepage_inquiries
where closed_at < now()-interval '11 months'
order by closed_at;
