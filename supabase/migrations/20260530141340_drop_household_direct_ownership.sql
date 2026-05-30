-- Remove the household concept entirely. Move to a direct ownership model:
-- a list is private to its creator (created_by) and its assigned shopper
-- (shopper_id), plus anyone holding a live invite_token until it is claimed.
-- No group sharing. Membership (private.is_member_of / household_id) is gone.

-- =========================================================================
-- 1. Drop everything that REFERENCES household before dropping the columns.
--    Policies first, then the households trigger/function.
-- =========================================================================

-- users
drop policy if exists users_select on public.users;

-- households
drop policy if exists households_select_member   on public.households;
drop policy if exists households_insert_signed_in on public.households;
drop policy if exists households_update_member    on public.households;

-- lists
drop policy if exists lists_select_member         on public.lists;
drop policy if exists lists_select_by_invite_token on public.lists;
drop policy if exists lists_insert_member         on public.lists;
drop policy if exists lists_update_member         on public.lists;
drop policy if exists lists_update_by_invite      on public.lists;
drop policy if exists lists_delete_creator        on public.lists;

-- items
drop policy if exists items_select_member on public.items;
drop policy if exists items_insert_draft  on public.items;
drop policy if exists items_update_member on public.items;
drop policy if exists items_delete_draft  on public.items;

-- households trigger + its function (table is about to be dropped)
drop trigger if exists households_restrict_update_cols on public.households;
drop function if exists public.households_restrict_update_cols();

-- =========================================================================
-- 2. Drop household_id columns, the households table, and the helpers.
--    Indexes referencing household_id drop automatically with the column,
--    but we drop them explicitly to be unambiguous. users.household_id is
--    NOT NULL — the constraint drops with the column.
-- =========================================================================

drop index if exists public.lists_household_active_idx;
drop index if exists public.users_household_idx;

alter table public.items drop column household_id;
alter table public.lists drop column household_id;
alter table public.users drop column household_id;

drop table if exists public.households;

drop function if exists private.is_member_of(uuid);
drop function if exists private.my_household_id();

-- =========================================================================
-- 3. New security-definer helpers (private schema). SECURITY DEFINER so the
--    inner read of public.lists does NOT re-trigger lists RLS — this breaks
--    any recursion cycle and keeps realtime policy evaluation cheap.
-- =========================================================================

-- Can the current user access this list? (creator or assigned shopper)
create or replace function private.can_access_list(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lists l
    where l.id = p_list_id
      and (l.created_by = auth.uid() or l.shopper_id = auth.uid())
  );
$$;

-- Is the list still in draft? (item insert/delete gating)
create or replace function private.list_is_draft(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lists l
    where l.id = p_list_id and l.status = 'draft'
  );
$$;

-- Is the current user the shopper of this ACTIVE list? (item update gating)
create or replace function private.list_active_shopper(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lists l
    where l.id = p_list_id and l.status = 'active' and l.shopper_id = auth.uid()
  );
$$;

-- Do I share any list with `other` (either direction)? (users visibility)
create or replace function private.shares_list_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lists l
    where (l.created_by = auth.uid() and l.shopper_id = other)
       or (l.shopper_id = auth.uid() and l.created_by = other)
  );
$$;

grant execute on function private.can_access_list(uuid)     to anon, authenticated;
grant execute on function private.list_is_draft(uuid)       to anon, authenticated;
grant execute on function private.list_active_shopper(uuid) to anon, authenticated;
grant execute on function private.shares_list_with(uuid)    to anon, authenticated;

-- =========================================================================
-- 4. New RLS policies.
-- =========================================================================

-- --- users ---
-- Self + anyone you share a list with (creator<->shopper, either direction).
create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or private.shares_list_with(id));

-- (users_insert_self / users_update_self remain from the initial migration —
--  they never referenced household, so they're untouched.)

-- --- lists ---
-- SELECT: creator OR shopper OR claimable (live invite_token). All conditions
-- reference the row's own columns => realtime-safe (no join needed).
create policy lists_select_access on public.lists
  for select to authenticated
  using (
    created_by = auth.uid()
    or shopper_id = auth.uid()
    or invite_token is not null
  );

create policy lists_insert_creator on public.lists
  for insert to authenticated
  with check (created_by = auth.uid() and status = 'draft');

-- Creator controls the full lifecycle; column whitelist is enforced by the
-- lists_restrict_update_cols trigger.
create policy lists_update_creator on public.lists
  for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- The assigned shopper may confirm (draft->active) or finish (->archived).
-- They must remain the shopper in the new row, which also keeps it visible to
-- them (the lists_select_access policy). Declining — which nulls shopper_id and
-- thus removes their own visibility — can't go through a direct UPDATE; it uses
-- the security-definer decline_trip() RPC below instead.
create policy lists_update_shopper on public.lists
  for update to authenticated
  using (shopper_id = auth.uid())
  with check (shopper_id = auth.uid());

-- Link claim: a holder of a live invite_token claims the list as its shopper.
create policy lists_update_by_invite on public.lists
  for update to authenticated
  using (invite_token is not null)
  with check (shopper_id = auth.uid() and status = 'active');

create policy lists_delete_creator on public.lists
  for delete to authenticated
  using (created_by = auth.uid());

-- --- items ---
create policy items_select_access on public.items
  for select to authenticated
  using (private.can_access_list(list_id));

create policy items_insert_creator_draft on public.items
  for insert to authenticated
  with check (private.can_access_list(list_id) and private.list_is_draft(list_id));

create policy items_update_access on public.items
  for update to authenticated
  using (
    private.can_access_list(list_id)
    and (private.list_is_draft(list_id) or private.list_active_shopper(list_id))
  )
  with check (private.can_access_list(list_id));

create policy items_delete_creator_draft on public.items
  for delete to authenticated
  using (private.can_access_list(list_id) and private.list_is_draft(list_id));

-- =========================================================================
-- 5. Rewrite the column-whitelist triggers to drop household_id references.
--    (The triggers themselves persist; CREATE OR REPLACE swaps the function.)
-- =========================================================================

create or replace function public.lists_restrict_update_cols()
returns trigger language plpgsql as $$
begin
  if new.id <> old.id
     or new.created_at <> old.created_at
     or new.created_by is distinct from old.created_by then
    raise exception 'list update may only touch status, shopper_id, invite_token, started_at, name';
  end if;
  if new.name is distinct from old.name
     and (old.created_by is null or old.created_by <> auth.uid()) then
    raise exception 'only the list creator may rename it';
  end if;
  return new;
end;
$$;

create or replace function public.items_restrict_update_cols()
returns trigger language plpgsql as $$
declare
  parent_status text;
begin
  select status into parent_status from public.lists where id = old.list_id;
  if parent_status = 'active' then
    if new.id <> old.id
       or new.list_id <> old.list_id
       or new.category <> old.category
       or new.name <> old.name
       or coalesce(new.brand,'')   <> coalesce(old.brand,'')
       or coalesce(new.variant,'') <> coalesce(old.variant,'')
       or coalesce(new.size,'')    <> coalesce(old.size,'')
       or new.quantity <> old.quantity
       or coalesce(new.notes,'')   <> coalesce(old.notes,'')
       or coalesce(new.reference_image_url,'') <> coalesce(old.reference_image_url,'') then
      raise exception 'during active trip, only status and substitute may change';
    end if;
  end if;
  return new;
end;
$$;

-- =========================================================================
-- 5b. Decline RPC. A shopper declining a pending invite nulls their own
--     shopper_id — which removes their visibility of the row, so Postgres
--     rejects it as a direct UPDATE (the post-update row fails the SELECT
--     policy). This security-definer function authorizes on shopper_id =
--     auth.uid() and performs the clear with RLS bypassed.
-- =========================================================================

create or replace function public.decline_trip(p_list_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.lists
     set shopper_id = null, started_at = null
   where id = p_list_id
     and shopper_id = auth.uid()
     and status = 'draft';
  if not found then
    raise exception 'not the pending shopper of this list';
  end if;
end;
$$;

grant execute on function public.decline_trip(uuid) to authenticated;

-- =========================================================================
-- 6. Replace the dropped household indexes; speed up the new ownership queries.
--    replica identity full so a shopper's confirm/decline reliably reaches the
--    creator's filtered realtime subscription (lists is low-volume).
-- =========================================================================

create index lists_creator_idx on public.lists(created_by);
create index lists_shopper_idx on public.lists(shopper_id);

alter table public.lists replica identity full;
