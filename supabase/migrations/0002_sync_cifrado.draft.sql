-- DRAFT — DO NOT APPLY TO A PRODUCTION PROJECT. Design for V0.6 (docs/ARQUITETURA_V06.md).
-- End-to-end encrypted sync: the server stores only ciphertext of health records plus minimal metadata.
-- Supersedes the server-readable app.* tables of 0001 for health content (0001 stays as reference).

create schema if not exists sync;

-- One per family.
create table sync.household (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  key_version int not null default 1           -- current household key version (rotated on member removal)
);

create type sync.role as enum ('titular', 'cuidador', 'leitor');

create table sync.membership (
  household_id uuid not null references sync.household(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         sync.role not null,
  profile_ids  uuid[] null,                     -- null = all profiles; otherwise only these (caregiver scope)
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Member public keys (X25519) and the household key wrapped for each member / for the recovery code.
create table sync.member_key (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  public_key  bytea not null,
  created_at  timestamptz not null default now()
);

create table sync.key_grant (
  household_id uuid not null references sync.household(id) on delete cascade,
  key_version  int not null,
  recipient    text not null,                  -- 'user:<uuid>' or 'recovery'
  wrapped_key  bytea not null,                 -- household key encrypted for the recipient (opaque to the server)
  created_at   timestamptz not null default now(),
  primary key (household_id, key_version, recipient)
);

-- Encrypted records. Ids are stable (client-generated; dose ids deterministic) → idempotent upserts.
create table sync.record (
  id           uuid primary key,
  household_id uuid not null references sync.household(id) on delete cascade,
  kind         text not null check (kind in ('perfil','medicamento','dose','estoque','relato','config')),
  ciphertext   bytea not null,                 -- AES-256-GCM(household key) of the record JSON
  nonce        bytea not null,
  key_version  int not null,
  hlc          text not null,                  -- hybrid logical clock, lexicographically ordered
  device_id    text not null,
  deleted      boolean not null default false, -- tombstone
  updated_at   timestamptz not null default now()
);
create index on sync.record (household_id, hlc);

-- Versioned consent (LGPD art. 11, I).
create table sync.consent (
  user_id     uuid not null references auth.users(id) on delete cascade,
  scope       text not null,                   -- 'sync', 'compartilhar:<household>'
  version     text not null,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz null,
  primary key (user_id, scope, version)
);

-- ── Row Level Security ─────────────────────────────────────────────────────────
alter table sync.household  enable row level security;
alter table sync.membership enable row level security;
alter table sync.member_key enable row level security;
alter table sync.key_grant  enable row level security;
alter table sync.record     enable row level security;
alter table sync.consent    enable row level security;

create function sync.is_member(h uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from sync.membership m where m.household_id = h and m.user_id = auth.uid())
$$;
create function sync.can_write(h uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from sync.membership m where m.household_id = h and m.user_id = auth.uid() and m.role in ('titular','cuidador'))
$$;

create policy household_read  on sync.household  for select using (sync.is_member(id));
create policy membership_read on sync.membership for select using (sync.is_member(household_id));
create policy key_own         on sync.member_key for all    using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy key_public_read on sync.member_key for select using (exists (
  select 1 from sync.membership a join sync.membership b on a.household_id = b.household_id
  where a.user_id = auth.uid() and b.user_id = sync.member_key.user_id));
create policy grant_read      on sync.key_grant  for select using (sync.is_member(household_id) and (recipient = 'user:' || auth.uid()::text or recipient = 'recovery'));
create policy grant_write     on sync.key_grant  for insert with check (sync.can_write(household_id));
create policy record_read     on sync.record     for select using (sync.is_member(household_id));
create policy record_insert   on sync.record     for insert with check (sync.can_write(household_id));
-- Only newer clocks replace a record (idempotent, no lost updates); enforced in the update policy.
create policy record_update   on sync.record     for update using (sync.can_write(household_id)) with check (sync.can_write(household_id));
create policy consent_own     on sync.consent    for all    using (user_id = auth.uid()) with check (user_id = auth.uid());

create function sync.reject_older() returns trigger language plpgsql as $$
begin
  if new.hlc <= old.hlc then return old; end if;  -- ignore stale writes silently (client re-pulls)
  return new;
end $$;
create trigger record_newer_only before update on sync.record for each row execute function sync.reject_older();

-- Membership changes, invitations, account deletion and key rotation go through server functions
-- (not direct table writes) so they can be audited; to be written in phase 6.2/6.3.
