-- Fire Web Push on the coordination moments that happen on another device:
--   * shopper accepts/claims a trip  -> notify the creator
--   * trip finished (archived)        -> notify the creator
--   * creator assigns a known shopper -> notify that shopper
--
-- The push itself is sent by the `send-push` Edge Function. This trigger calls
-- it asynchronously via pg_net so the originating write never blocks on HTTP.
--
-- Two settings must be configured once for the trigger to do anything (until
-- then it no-ops, so this migration is safe to apply before they're set):
--   alter database postgres set app.settings.edge_url =
--     'https://<project-ref>.supabase.co/functions/v1/send-push';
--   alter database postgres set app.settings.service_role_key = '<service-role-key>';
-- (Locally: edge_url = 'http://host.docker.internal:54321/functions/v1/send-push'.)

create extension if not exists pg_net;

create or replace function private.notify_list_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  edge_url    text := current_setting('app.settings.edge_url', true);
  service_key text := current_setting('app.settings.service_role_key', true);
  target_user uuid;
  title       text;
  body        text;
begin
  -- Not configured yet → do nothing (writes still succeed).
  if edge_url is null or edge_url = '' or service_key is null or service_key = '' then
    return new;
  end if;

  if new.status = 'active' and old.status = 'draft' and new.shopper_id is not null then
    -- Shopper accepted an invite / claimed the link: tell the creator.
    target_user := new.created_by;
    title := 'Belanja dimulai 🛒';
    body  := coalesce(new.name, 'Belanja') || ' lagi dibelanjain sekarang.';
  elsif new.status = 'archived' and old.status = 'active' then
    -- Trip finished: tell the creator.
    target_user := new.created_by;
    title := 'Belanja selesai ✅';
    body  := coalesce(new.name, 'Belanja') || ' udah kelar.';
  elsif new.status = 'draft'
        and new.shopper_id is not null
        and new.shopper_id is distinct from old.shopper_id then
    -- Creator assigned a known shopper (pending invite): tell that shopper.
    target_user := new.shopper_id;
    title := 'Kamu diminta belanja 🛍️';
    body  := 'Daftar "' || coalesce(new.name, 'Belanja') || '" menunggu kamu.';
  else
    return new;
  end if;

  if target_user is null then
    return new;
  end if;

  perform net.http_post(
    url     := edge_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_key
    ),
    body    := jsonb_build_object(
      'userId', target_user,
      'title',  title,
      'body',   body,
      'url',    '/list/' || new.id,
      'tag',    'list-' || new.id
    )
  );

  return new;
end;
$$;

create trigger lists_notify_push
  after update on public.lists
  for each row execute function private.notify_list_event();
