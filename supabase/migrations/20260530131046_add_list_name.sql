-- Lists now carry a human name (e.g. "Belanja Maret 01 2026"). The home screen
-- shows a household's lists by name and lets the user pick one or create a new
-- one — replacing the previous single auto-created draft model.
alter table public.lists
  add column name text check (char_length(name) <= 200);

-- Backfill existing rows so the UI never renders an empty title.
update public.lists set name = 'Belanja' where name is null;

-- `name` is set at creation. The lists_restrict_update_cols trigger already only
-- forbids changing id/household_id/created_at, so renames remain possible without
-- a trigger change.
