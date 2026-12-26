begin;
-- Simulation requests are short-lived work, separate from immutable account history.
create table public.architect_jobs (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.exile_owner(user_id),
 character_id text not null check(length(character_id) between 1 and 512),
 league text not null check(length(league) between 1 and 180),
 spec jsonb not null check(jsonb_typeof(spec)='object' and spec->>'version' is not distinct from '1'
   and octet_length(spec::text)<=32000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 status text not null default 'queued' check(status in ('queued','running','complete','failed','cancelled')),
 attempt integer not null default 0 check(attempt between 0 and 3),
 tried integer check(tried between 1 and 12),
 archive text check(left(archive,7)='XARCH1:' and octet_length(archive)<=1500000),
 failure text check(length(failure) between 1 and 250),
 check ((status='complete')=(archive is not null) and (status='complete')=(tried is not null)
    and (status='failed')=(failure is not null))
);
create index architect_history on public.architect_jobs(owner_id,league,character_id,created_at desc);
create index architect_queue on public.architect_jobs(owner_id,created_at) where status in ('queued','running');
alter table public.architect_jobs enable row level security;
revoke all on public.architect_jobs from public,anon,authenticated;
grant select,insert(character_id,league,spec),update(status,archive,failure,tried),delete on public.architect_jobs to authenticated;
create policy jobs_owner on public.architect_jobs for all to authenticated
 using(owner_id=(select auth.uid()) and exists(select 1 from public.exile_owner))
 with check(owner_id=(select auth.uid()) and exists(select 1 from public.exile_owner));

-- Only the server sets timestamps and lease numbers. A cancelled or completed
-- job cannot be resurrected by a late worker. Retrying creates a new request.
create function exile_private.job_transition() returns trigger language plpgsql
 security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   perform pg_catalog.pg_advisory_xact_lock(732185);
   if (select count(*) from public.architect_jobs where status in ('queued','running')) >= 10 then
     raise exception 'Queue full';
   end if;
 elsif tg_op='DELETE' then
   if old.status in ('running','queued') then raise exception 'Cancel first'; end if;
   return old;
 elsif new.status='running' and (old.status='queued' or
   (old.status='running' and old.updated_at<now()-interval '10 minutes')) then
   new.attempt := old.attempt+1;
 elsif not ((old.status in ('queued','running') and new.status='cancelled')
         or (old.status='running' and new.status in ('complete','failed'))) then
   raise exception 'Invalid job transition';
 end if;
 new.updated_at := now();
 return new;
end $$;
revoke all on function exile_private.job_transition() from public,anon,authenticated;
create trigger job_transition before insert or update or delete on public.architect_jobs
 for each row execute function exile_private.job_transition();

create function public.claim_architect_job()
 returns table(id uuid,attempt integer,spec jsonb) language plpgsql
 security invoker set search_path='' as $$
begin
 update public.architect_jobs j set status='failed', failure='Worker interrupted three times. Check your companion and retry.'
 where j.status='running' and j.attempt=3 and j.updated_at<now()-interval '10 minutes';
 return query
 with candidate as (
   select q.id from public.architect_jobs q where q.status='queued'
     or (q.status='running' and q.attempt<3 and q.updated_at<now()-interval '10 minutes')
   order by q.created_at,q.id limit 1 for update skip locked
 )
 update public.architect_jobs j set status='running' from candidate c
 where j.id=c.id returning j.id,j.attempt,j.spec;
end $$;
revoke all on function public.claim_architect_job() from public,anon,authenticated;
grant execute on function public.claim_architect_job() to authenticated;
commit;
