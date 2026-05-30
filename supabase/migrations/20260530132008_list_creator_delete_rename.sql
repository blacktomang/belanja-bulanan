-- Track who created a list so we can restrict deleting/renaming it to that
-- person. Legacy rows keep created_by NULL (no one can delete/rename them).
alter table public.lists
  add column created_by uuid references auth.users(id);

-- Deleting a list is creator-only (and they must still be a household member).
-- items.list_id has ON DELETE CASCADE, so a list's items go with it.
create policy lists_delete_creator on public.lists
  for delete to authenticated
  using (private.is_member_of(household_id) and created_by = auth.uid());

-- Extend the update-column whitelist trigger:
--   * created_by is immutable (like id/household_id/created_at).
--   * name is now mutable, but ONLY the list creator may change it.
-- Other mutable cols (status, shopper_id, invite_token, started_at) are still
-- driven by the trip lifecycle and unaffected here.
create or replace function public.lists_restrict_update_cols()
returns trigger language plpgsql as $$
begin
  if new.id <> old.id
     or new.household_id <> old.household_id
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
