-- Apply once in the OrbitKit Supabase project. Private, no Data API access.
create table orbit.metric_access (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null default now(),
  key_hash text check (key_hash ~ '^[a-f0-9]{64}$')
);
insert into orbit.metric_access default values;
create table orbit.metric_events (
  visitor text not null check (visitor ~ '^[a-f0-9]{64}$'),
  page uuid not null,
  event_id uuid not null,
  kind text not null check (kind in ('visit','start','finish','github','npm','console')),
  channel text not null check (channel in ('whatsapp','x','dorahacks','telegram','linkedin','github','stellar','direct','other')),
  campaign text not null check (campaign in ('stellar','full-orbit','builders','community','none')),
  network text check (network in ('arc','ethereum','solana')),
  model text check (model in ('classic','direct','smart')),
  created_at timestamptz not null default now(),
  primary key(visitor,event_id,kind),
  check ((kind in ('start','finish')) = (network is not null and model is not null))
);
create index metric_day on orbit.metric_events(created_at);
create table orbit.metric_limits(bucket text primary key, hits int not null, expires timestamptz not null);
alter table orbit.metric_access enable row level security;
alter table orbit.metric_events enable row level security;
alter table orbit.metric_limits enable row level security;
revoke all on orbit.metric_access,orbit.metric_events,orbit.metric_limits from public,anon,authenticated;
select cron.schedule('orbit-metrics-cleanup','17 * * * *',$$
 delete from orbit.metric_events where created_at < now()-interval '30 days';
 delete from orbit.metric_limits where expires < now();
$$);
