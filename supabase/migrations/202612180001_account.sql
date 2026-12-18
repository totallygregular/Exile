begin;
create table public.exile_owner (
 singleton boolean primary key default true check (singleton),
 user_id uuid unique not null references auth.users(id)
);
create table public.events (
 seq bigint primary key,
 owner_id uuid not null default auth.uid() references public.exile_owner(user_id),
 id uuid unique not null,
 kind text not null check (kind in ('snapshot','currency','item','plan','note')),
 subject text not null check(length(subject) between 1 and 512),
 version integer not null check(version>=1),
 at timestamptz not null,
 source text not null check(source in ('pob','web','mcp')),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=9000000),
 unique(owner_id,kind,subject,version),
 check (case kind
 when 'snapshot' then version=1 and source='pob' and (data #>> '{raw,character,id}') is not null
 when 'currency' then data ?& array['name','league','amount','reason'] and jsonb_typeof(data->'amount')='number' and (data->>'amount')::bigint between 0 and 9000000000000
 when 'item' then data ?& array['league','raw','state'] and data->>'state' in ('Available','Equipped','Reserved')
 when 'note' then data ?& array['goals','notes']
 else data ?& array['league','name','shopping','stage'] end)
);
-- Serialize sequence assignment until commit, so incremental readers cannot
-- advance past an uncommitted lower sequence number.
create schema exile_private;
revoke all on schema exile_private from public, anon, authenticated;
create sequence exile_private.event_counter;
create function exile_private.assign_sequence() returns trigger language plpgsql
 security definer set search_path = '' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(732118);
 new.seq := pg_catalog.nextval('exile_private.event_counter');
 return new;
end $$;
revoke all on function exile_private.assign_sequence() from public,anon,authenticated;
create trigger events_seq before insert on public.events for each row execute function exile_private.assign_sequence();
alter table public.events enable row level security;
alter table public.exile_owner enable row level security;
revoke all on public.events, public.exile_owner from public, anon, authenticated;
grant select on public.exile_owner,public.events to authenticated;
grant insert(id,kind,subject,version,at,source,data) on public.events to authenticated;
create policy identify_owner on public.exile_owner for select to authenticated using(user_id=(select auth.uid()));
create policy read_own on public.events for select to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.exile_owner));
create policy append_own on public.events for insert to authenticated with check(owner_id=(select auth.uid()) and exists(select 1 from public.exile_owner));
commit;
