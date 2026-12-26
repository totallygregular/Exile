"""Execute the real migration against a disposable, network-isolated Postgres."""

import subprocess as sp
import time
from pathlib import Path

BOOT = """
create role authenticated nologin;
create role anon nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
grant usage on schema auth to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
"""
TEST = """
insert into public.exile_owner(user_id) values ('00000000-0000-0000-0000-000000000001');
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
insert into events (id,kind,subject,version,at,source,data) values
 (gen_random_uuid(),'currency','orb',1,now(),'web','{"name":"Orb","amount":2,"reason":"test","league":"A"}'),
 (gen_random_uuid(),'note','one',1,now(),'web','{"notes":"private","goals":[]}'),
 (gen_random_uuid(),'item','two',1,now(),'mcp','{"league":"A","raw":"test","state":"Available"}'),
 (gen_random_uuid(),'plan','three',1,now(),'mcp','{"league":"A","name":"Private","shopping":[],"stage":"Active"}'),
 (gen_random_uuid(),'snapshot','four',1,now(),'pob','{"raw":{"character":{"id":"fixture"}}}');
do $$begin
 if (select count(*) from events)<>5 then raise exception 'owner read failed';end if;
 begin delete from events; raise exception 'delete granted'; exception when insufficient_privilege then null;end;
 begin update events set data='{}';raise exception 'update granted';exception when insufficient_privilege then null;end;
end$$;
insert into architect_jobs(character_id,league,spec) values('fixture','A','{"version":1}');
do $$declare j record;
begin
 select * into strict j from claim_architect_job();
 if j.attempt<>1 or exists (select from claim_architect_job()) then raise exception 'double claim'; end if;
 begin update architect_jobs set attempt=2; raise exception 'lease forgery'; exception when insufficient_privilege then null;end;
 update architect_jobs set status='cancelled' where id=j.id;
 update architect_jobs set status='complete',archive='XARCH1:test',tried=1 where status='running' and attempt=j.attempt;
 if found then raise exception 'cancel lost'; end if;
 delete from architect_jobs where id=j.id;
 insert into architect_jobs(character_id,league,spec) values('fixture','B','{"version":1}');
 perform 1 from claim_architect_job();
end$$;
reset role;
alter table architect_jobs disable trigger job_transition;
update architect_jobs set updated_at=now()-interval '15 minutes';
alter table architect_jobs enable trigger job_transition;
set role authenticated;
do $$declare j record;
begin
 select * into strict j from claim_architect_job();
 if j.attempt<>2 then raise exception 'stale recovery';end if;
 update architect_jobs set status='failed',failure='lost' where id=j.id and attempt=1;
 if found then raise exception 'stale write';end if;
 update architect_jobs set status='complete',archive='XARCH1:test',tried=2 where id=j.id and attempt=2;
 if not found then raise exception 'publish';end if;
 insert into architect_jobs(character_id,league,spec) values('fixture','A','{"version":1}');
end$$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$begin
 if exists(select from architect_jobs) or exists(select from claim_architect_job()) then raise exception 'foreign jobs';end if;
 begin insert into architect_jobs(character_id,league,spec) values('foreign','A','{"version":1}'); raise exception 'foreign insert';exception when insufficient_privilege then null;end;
 update architect_jobs set status='cancelled';
 if found then raise exception 'foreign update';end if;
end$$;
do $$begin
 if exists(select from events) or exists(select from exile_owner) then raise exception 'cross-account read';end if;
 begin insert into events(id,kind,subject,version,at,source,data) values(gen_random_uuid(),'note','intruder',1,now(),'web','{"notes":"","goals":[]}');raise exception 'cross-account write';exception when insufficient_privilege then null;end;
 begin insert into events(owner_id,id,kind,subject,version,at,source,data) values('00000000-0000-0000-0000-000000000001',gen_random_uuid(),'note','forged',1,now(),'web','{"notes":"","goals":[]}');raise exception 'forged owner';exception when insufficient_privilege then null;end;
 begin update exile_owner set user_id=auth.uid();raise exception 'owner reassignment';exception when insufficient_privilege then null;end;
end$$;
reset request.jwt.claim.sub;
set role anon;
do $$begin
 begin perform 1 from claim_architect_job();raise exception 'anon claim';exception when insufficient_privilege then null;end;
 begin perform 1 from architect_jobs;raise exception 'anon jobs';exception when insufficient_privilege then null;end;
 begin perform 1 from events;raise exception 'anon read';exception when insufficient_privilege then null;end;
 begin perform 1 from exile_owner;raise exception 'anon owner';exception when insufficient_privilege then null;end;
 begin insert into events default values;raise exception 'anon write';exception when insufficient_privilege then null;end;
end$$;
"""
container = sp.check_output(
    [
        "docker",
        "run",
        "--rm",
        "-d",
        "--network=none",
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        "postgres:17-alpine",
    ],
    text=True,
).strip()
try:
    cmd = ["docker", "exec", "-i", container]
    for _ in range(60):
        if (
            sp.run(
                cmd + ["pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                capture_output=True,
            ).returncode
            == 0
        ):
            break
        time.sleep(1)
    migration = "\n".join(
        f.read_text() for f in sorted(Path("supabase/migrations").glob("*.sql"))
    )
    sp.run(
        cmd + ["psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
        input=BOOT + migration + TEST,
        text=True,
        check=True,
    )
    print("Owner, immutable history, cross-account and anonymous checks passed")
finally:
    sp.run(["docker", "stop", container], check=True)
