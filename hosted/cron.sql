-- Replace PROJECT_REF with the dedicated Supabase project reference.
create or replace function orbit.dispatch() returns void
language plpgsql set search_path='' as $$
declare token uuid;
begin
 if not exists(select from orbit.worker where public_key is null) and
    not exists(select from orbit.deliveries where due<=now()) and
    not exists(select from orbit.deposits where body->>'status' in ('Attesting','Minting') and attempts<240 and next_attempt<=now()) then return; end if;
 update orbit.worker set ticket=gen_random_uuid()
 where lease_until is null or lease_until<now() returning ticket into token;
 if token is not null then
  perform net.http_post(url:='https://PROJECT_REF.supabase.co/functions/v1/orbit/tick',
    headers:=jsonb_build_object('Content-Type','application/json','x-orbit-ticket',token::text),
    body:='{}'::jsonb,timeout_milliseconds:=90000);
 end if;
end $$;
revoke all on function orbit.dispatch() from public,anon,authenticated;
select cron.schedule('orbit-settlement','20 seconds','select orbit.dispatch()');
select cron.schedule('orbit-cleanup','15 3 * * *',$job$delete from orbit.limits where expires<now(); delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname like 'orbit-%') and end_time<now()-interval '3 days';$job$);
select orbit.dispatch();
