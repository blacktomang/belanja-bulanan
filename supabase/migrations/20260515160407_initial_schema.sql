-- Belanja Bulanan — initial schema
-- Tables, helper functions, triggers, RLS policies, and realtime publication.
-- Translates the original firestore.rules into Postgres equivalents.

-- =========================================================================
-- Private schema for security-definer helpers (not exposed via the Data API).
-- =========================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- =========================================================================
-- Tables
-- =========================================================================

create table public.households (
  id uuid primary key,
  name text not null check (char_length(name) <= 200),
  created_at bigint not null
);

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) <= 100),
  household_id uuid not null references public.households(id),
  role text not null check (role in ('sender','shopper','helper'))
);
create index users_household_idx on public.users(household_id);

create table public.lists (
  id uuid primary key,
  household_id uuid not null references public.households(id),
  status text not null check (status in ('draft','active','archived')),
  created_at bigint not null,
  started_at bigint,
  shopper_id uuid references auth.users(id),
  invite_token text unique
);
-- Partial index covering the hot path: "the household's draft/active list".
create index lists_household_active_idx
  on public.lists(household_id, created_at desc)
  where status in ('draft','active');
-- Lookup by invite_token during the join flow.
create index lists_invite_token_idx on public.lists(invite_token) where invite_token is not null;

create table public.items (
  id uuid primary key,
  list_id uuid not null references public.lists(id) on delete cascade,
  household_id uuid not null references public.households(id),
  category text not null,
  name text not null check (char_length(name) <= 200),
  brand text,
  variant text,
  size text,
  quantity text not null check (char_length(quantity) <= 50),
  notes text,
  reference_image_url text,
  status text not null check (status in ('pending','bought','substituted','oos','skipped')),
  substitute jsonb
);
create index items_list_idx on public.items(list_id);

create table public.messages (
  id uuid primary key,
  household_id uuid not null references public.households(id),
  sender_user_id uuid not null references auth.users(id),
  body text not null check (char_length(body) <= 1000),
  created_at bigint not null
);
create index messages_household_created_idx on public.messages(household_id, created_at);

-- =========================================================================
-- Security-definer helpers (private schema, not exposed via Data API)
-- =========================================================================

-- The current user's household_id, looked up once per query.
-- Used by RLS policies so we don't recurse into users-on-users.
create or replace function private.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from public.users where id = auth.uid();
$$;

-- Is the current user a member of the given household?
create or replace function private.is_member_of(hh uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select hh is not null and hh = private.my_household_id();
$$;

-- RLS policies in the public schema need to call these. Grant execute to the
-- API roles; the functions themselves still live in `private` (not exposed).
grant usage on schema private to anon, authenticated;
grant execute on function private.my_household_id() to anon, authenticated;
grant execute on function private.is_member_of(uuid) to anon, authenticated;

-- =========================================================================
-- Triggers — enforce column whitelists that RLS alone cannot express.
-- These mirror "incoming.diff(existing).affectedKeys().hasOnly([...])" from
-- the original firestore.rules.
-- =========================================================================

-- Lists: status/shopper_id/invite_token/started_at are the only mutable cols.
create or replace function public.lists_restrict_update_cols()
returns trigger language plpgsql as $$
begin
  if new.id <> old.id
     or new.household_id <> old.household_id
     or new.created_at <> old.created_at then
    raise exception 'list update may only touch status, shopper_id, invite_token, started_at';
  end if;
  return new;
end;
$$;

create trigger lists_restrict_update_cols
  before update on public.lists
  for each row execute function public.lists_restrict_update_cols();

-- Items: during an active trip, only status + substitute may change.
create or replace function public.items_restrict_update_cols()
returns trigger language plpgsql as $$
declare
  parent_status text;
begin
  select status into parent_status from public.lists where id = old.list_id;
  if parent_status = 'active' then
    if new.id <> old.id
       or new.list_id <> old.list_id
       or new.household_id <> old.household_id
       or new.category <> old.category
       or new.name <> old.name
       or coalesce(new.brand,'') <> coalesce(old.brand,'')
       or coalesce(new.variant,'') <> coalesce(old.variant,'')
       or coalesce(new.size,'') <> coalesce(old.size,'')
       or new.quantity <> old.quantity
       or coalesce(new.notes,'') <> coalesce(old.notes,'')
       or coalesce(new.reference_image_url,'') <> coalesce(old.reference_image_url,'') then
      raise exception 'during active trip, only status and substitute may change';
    end if;
  end if;
  return new;
end;
$$;

create trigger items_restrict_update_cols
  before update on public.items
  for each row execute function public.items_restrict_update_cols();

-- Users: id is immutable.
create or replace function public.users_restrict_update_cols()
returns trigger language plpgsql as $$
begin
  if new.id <> old.id then
    raise exception 'user id is immutable';
  end if;
  return new;
end;
$$;

create trigger users_restrict_update_cols
  before update on public.users
  for each row execute function public.users_restrict_update_cols();

-- Households: only name may change.
create or replace function public.households_restrict_update_cols()
returns trigger language plpgsql as $$
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'household id and created_at are immutable';
  end if;
  return new;
end;
$$;

create trigger households_restrict_update_cols
  before update on public.households
  for each row execute function public.households_restrict_update_cols();

-- =========================================================================
-- Row Level Security
-- =========================================================================

alter table public.households enable row level security;
alter table public.users      enable row level security;
alter table public.lists      enable row level security;
alter table public.items      enable row level security;
alter table public.messages   enable row level security;

-- --- users ---
-- Visible to self + same-household members. Tighter than the Firestore rule
-- (which allowed any signed-in user to GET any user by id) because PostgREST
-- has no get-vs-list distinction; we can't allow get-by-id without also
-- allowing enumeration.
create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or household_id = private.my_household_id());

create policy users_insert_self on public.users
  for insert to authenticated
  with check (id = auth.uid());

create policy users_update_self on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- --- households ---
create policy households_select_member on public.households
  for select to authenticated
  using (private.is_member_of(id));

-- Any signed-in user can create a household. They immediately become a
-- member via the subsequent users insert.
create policy households_insert_signed_in on public.households
  for insert to authenticated
  with check (auth.uid() is not null);

create policy households_update_member on public.households
  for update to authenticated
  using (private.is_member_of(id))
  with check (private.is_member_of(id));

-- --- lists ---
create policy lists_select_member on public.lists
  for select to authenticated
  using (private.is_member_of(household_id));

-- Allow a prospective shopper (not yet a member) to fetch a list by its
-- invite_token so the join flow can resolve the household.
create policy lists_select_by_invite_token on public.lists
  for select to authenticated
  using (invite_token is not null);

create policy lists_insert_member on public.lists
  for insert to authenticated
  with check (private.is_member_of(household_id) and status = 'draft');

create policy lists_update_member on public.lists
  for update to authenticated
  using (private.is_member_of(household_id))
  with check (private.is_member_of(household_id));

-- The join-trip update: a non-member with the invite_token claims the trip.
-- WITH CHECK requires they become the shopper and the list goes active.
create policy lists_update_by_invite on public.lists
  for update to authenticated
  using (invite_token is not null)
  with check (shopper_id = auth.uid() and status = 'active');

-- --- items ---
create policy items_select_member on public.items
  for select to authenticated
  using (private.is_member_of(household_id));

create policy items_insert_draft on public.items
  for insert to authenticated
  with check (
    private.is_member_of(household_id)
    and exists (
      select 1 from public.lists
      where lists.id = items.list_id
        and lists.household_id = items.household_id
        and lists.status = 'draft'
    )
  );

create policy items_update_member on public.items
  for update to authenticated
  using (
    private.is_member_of(household_id)
    and exists (
      select 1 from public.lists
      where lists.id = items.list_id
        and (
          lists.status = 'draft'
          or (lists.status = 'active' and lists.shopper_id = auth.uid())
        )
    )
  )
  with check (private.is_member_of(household_id));

create policy items_delete_draft on public.items
  for delete to authenticated
  using (
    private.is_member_of(household_id)
    and exists (
      select 1 from public.lists
      where lists.id = items.list_id and lists.status = 'draft'
    )
  );

-- --- messages ---
create policy messages_select_member on public.messages
  for select to authenticated
  using (private.is_member_of(household_id));

create policy messages_insert_member on public.messages
  for insert to authenticated
  with check (
    private.is_member_of(household_id)
    and sender_user_id = auth.uid()
  );

-- =========================================================================
-- Realtime publication
-- =========================================================================

alter publication supabase_realtime add table public.users;
alter publication supabase_realtime add table public.lists;
alter publication supabase_realtime add table public.items;
alter publication supabase_realtime add table public.messages;
