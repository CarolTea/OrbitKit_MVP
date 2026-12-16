-- Private delivery queue. Endpoint and signing key are stored together in Vault.
create table orbit.hooks(
 owner uuid primary key references orbit.workspaces(id),
 revision uuid unique not null, vault_id uuid not null, host text not null
);
create table orbit.deliveries(
 id uuid primary key, owner uuid not null references orbit.workspaces(id),
 revision uuid not null, payload jsonb not null,
 created_at timestamptz not null default now(),
 due timestamptz default now(), attempts int not null default 0,
 status text not null default 'queued', code int
);
create index deliveries_by_owner on orbit.deliveries(owner,created_at desc);
create index deliveries_due on orbit.deliveries(due) where due is not null;
alter table orbit.hooks enable row level security;
alter table orbit.deliveries enable row level security;
revoke all on orbit.hooks,orbit.deliveries from public,anon,authenticated;
