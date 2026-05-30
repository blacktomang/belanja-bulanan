-- Drop the per-user `role` column.
--
-- Roles were a fixed capability split (sender / shopper / helper) baked into the
-- profile at registration. The app no longer distinguishes them: any household
-- member can compose a list, start a trip, invite a shopper, or be the shopper.
-- Who can act is now derived from trip state + `lists.shopper_id`, not a role.
--
-- Dropping the column also removes its NOT NULL + CHECK constraint. No RLS
-- policy or trigger referenced `role`, so nothing else needs updating.

alter table public.users drop column role;
