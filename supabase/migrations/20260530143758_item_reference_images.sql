-- Reference photos for shopping items — the picture a sender attaches so the
-- shopper knows exactly which product to buy. PRIVATE bucket: only the list
-- creator and the assigned shopper may view an image, mirroring list access.
-- Object path layout encodes that relationship:
--     <creatorUid>/<listId>/<filename>
-- Reads are served via short-lived signed URLs (minted client-side; the SELECT
-- policy below gates who can mint one). Public buckets would bypass read RLS,
-- so the bucket must stay private.

insert into storage.buckets (id, name, public)
values ('item-images', 'item-images', false)
on conflict (id) do update set public = excluded.public;

-- storage.objects already has RLS enabled by Supabase; just add our policies.

-- READ: the folder owner (the creator) OR the shopper of the list in the path.
-- The list-id path segment (folder [2]) is matched against the set of lists the
-- caller shops via IN (...). We must NOT reference `name` inside the subquery:
-- public.lists also has a `name` column, which would shadow storage.objects.name
-- and break the match. Comparing l.id::text avoids casting untrusted path text.
create policy item_images_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'item-images'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (storage.foldername(name))[2] in (
        select l.id::text from public.lists l where l.shopper_id = auth.uid()
      )
    )
  );

-- INSERT: only the list's creator, into their own uid folder, under a list
-- they own. Same name-shadow caveat as the read policy -> IN (...) subquery.
create policy item_images_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] in (
      select l.id::text from public.lists l where l.created_by = auth.uid()
    )
  );

-- UPDATE / DELETE: the creator manages files within their own folder.
create policy item_images_update
  on storage.objects for update to authenticated
  using (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy item_images_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text);
