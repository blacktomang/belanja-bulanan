-- Web Push subscriptions (VAPID). Each row is one browser/device push endpoint
-- belonging to one user. The send-push Edge Function (service role) reads these
-- and POSTs encrypted payloads to the endpoints; users manage only their own.

create table public.push_subscriptions (
  id         uuid primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at bigint not null
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

-- Users can see / insert / update / delete only their own subscriptions.
-- The Edge Function uses the service role key, which bypasses RLS entirely.
create policy push_select_self on public.push_subscriptions
  for select to authenticated
  using (user_id = auth.uid());

create policy push_insert_self on public.push_subscriptions
  for insert to authenticated
  with check (user_id = auth.uid());

create policy push_update_self on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy push_delete_self on public.push_subscriptions
  for delete to authenticated
  using (user_id = auth.uid());
