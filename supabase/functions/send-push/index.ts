// send-push — delivers a Web Push (VAPID) notification to every device a user
// has subscribed. Invoked server-side only: by a Postgres trigger (via pg_net)
// or another trusted backend. Authorization must carry the service role key.
//
// Body: { userId: string, title: string, body?: string, url?: string, tag?: string }
//
// Reads subscriptions with the service role (bypassing RLS) and prunes any
// endpoint the push service reports as gone (404/410).
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!;
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!;
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com';

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

interface PushBody {
  userId?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  // Gate: caller must present the service role key. The DB trigger sends it as
  // a Bearer token; this blocks anonymous browser callers.
  const auth = req.headers.get('Authorization') ?? '';
  if (auth !== `Bearer ${SERVICE_ROLE_KEY}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  let payload: PushBody;
  try {
    payload = await req.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const { userId, title } = payload;
  if (!userId || !title) {
    return new Response('Missing userId or title', { status: 400 });
  }

  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', userId);

  if (error) {
    console.error('Failed to load subscriptions:', error);
    return new Response('DB error', { status: 500 });
  }
  if (!subs || subs.length === 0) {
    return Response.json({ sent: 0, pruned: 0 });
  }

  const notification = JSON.stringify({
    title,
    body: payload.body ?? '',
    url: payload.url ?? '/',
    tag: payload.tag,
  });

  let sent = 0;
  const dead: string[] = [];

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          notification,
        );
        sent++;
      } catch (e: unknown) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          dead.push(s.endpoint); // subscription expired/unsubscribed
        } else {
          console.error('Push send failed:', status, e);
        }
      }
    }),
  );

  if (dead.length > 0) {
    await admin.from('push_subscriptions').delete().in('endpoint', dead);
  }

  return Response.json({ sent, pruned: dead.length });
});
