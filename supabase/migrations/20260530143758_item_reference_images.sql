-- Reference photos for shopping items — the picture a sender attaches so the
-- shopper knows exactly which product to buy. Stored in a public bucket: the
-- content is a product reference, not sensitive, and public-read avoids
-- per-object RLS that would have to mirror list access. Writes are restricted
-- to authenticated users.

insert into storage.buckets (id, name, public)
values ('item-images', 'item-images', true)
on conflict (id) do nothing;

-- storage.objects already has RLS enabled by Supabase; just add our policies.
create policy "item_images_public_read"
  on storage.objects for select
  using (bucket_id = 'item-images');

create policy "item_images_authenticated_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images');

create policy "item_images_authenticated_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'item-images')
  with check (bucket_id = 'item-images');

create policy "item_images_authenticated_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'item-images');
