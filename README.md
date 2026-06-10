# Belanja Bulanan

Indonesian-language household shopping coordination app. Mobile-width React + Vite frontend, Supabase (Postgres + Auth + Realtime) backend. UI copy is intentionally Bahasa Indonesia.

- **Frontend:** React 19, Vite, Tailwind v4, `motion`, `react-router-dom@7`
- **Backend:** Supabase (local stack via Docker; production via cloud project)
- **Package manager:** pnpm (pinned in `package.json`)

---

## 1. Prerequisites

- Node.js 20+
- [pnpm](https://pnpm.io/installation) (`corepack enable` will pick up the pinned version)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for local Supabase stack)
- [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) — `brew install supabase/tap/supabase`
- A Google Cloud OAuth 2.0 Client (Web application) — needed for sign-in to work locally

---

## 2. First-time setup

```bash
# 1. Install deps
pnpm install

# 2. Frontend env — client-side, gets bundled into the browser
cp .env.example .env.local
#    Then fill in:
#    - AUTH_EXTERNAL_GOOGLE_CLIENT_ID   (from Google Cloud Console)
#    - AUTH_EXTERNAL_GOOGLE_SECRET      (from Google Cloud Console)
#    VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY get filled in after
#    the first `supabase start` (see step 4).

# 3. Edge Function env — server-side only, never reaches the browser
cp supabase/functions/.env.example supabase/functions/.env
#    Fill in GEMINI_API_KEY if/when an Edge Function needs it.

# 4. Boot the local Supabase stack (Docker)
supabase start
#    On first run this pulls images and applies every migration in
#    supabase/migrations/. After it boots:
supabase status
#    Copy `API URL` → VITE_SUPABASE_URL and `publishable key` (a.k.a. anon
#    key) → VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.
```

### Google OAuth — one-time Google Cloud setup

In Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Client ID, add these **Authorized redirect URIs**:

- `http://127.0.0.1:54321/auth/v1/callback` (local)
- `https://<your-project-ref>.supabase.co/auth/v1/callback` (production, once you have a project)

The local Supabase Auth reads the client id/secret from your shell env at boot. The simplest pattern: keep them in `.env.local` and source it (or use a tool like [direnv](https://direnv.net/)) before `supabase start`. `supabase/config.toml` does `env(AUTH_EXTERNAL_GOOGLE_CLIENT_ID)` substitution.

---

## 3. Run locally

After first-time setup, the daily command is:

```bash
pnpm dev:all          # Supabase stack + Edge Functions + Vite, all in one
```

What it does, in order:

1. `supabase start` — boots Postgres, GoTrue (Auth), Realtime, Storage, Studio. Exits once the stack is up.
2. Then `concurrently` runs two long-running processes side-by-side with prefixed/coloured logs:
   - `supabase functions serve` — hot-reloads anything under `supabase/functions/**` (reads `supabase/functions/.env` automatically)
   - `vite` — dev server on `http://localhost:3000`

Ctrl-C kills both child processes cleanly (`concurrently -k`). To shut Supabase itself down afterwards, run `supabase stop`.

Useful local URLs:

| Service        | URL                              |
| -------------- | -------------------------------- |
| App            | http://localhost:3000            |
| Supabase API   | http://127.0.0.1:54321           |
| Supabase Studio| http://127.0.0.1:54323           |
| Inbucket (mail)| http://127.0.0.1:54324           |

```bash
supabase stop         # shut the local stack down when you're done
supabase status       # show URLs + keys for the running stack
pnpm lint             # tsc --noEmit (no test runner configured)
```

---

## 4. Database changes (migrations)

Authoritative spec lives in `supabase/migrations/`. Never edit an existing migration — always create a new one. Two workflows:

### A. Hand-written migration

```bash
supabase migration new add_some_table        # scaffolds timestamped .sql file
# edit the new file…
supabase db reset                            # wipes local db, re-applies all migrations
supabase db advisors --local                 # security/performance lint
```

### B. Iterate then capture (recommended for non-trivial changes)

```bash
supabase db query "alter table items add column note text;"   # iterate
# repeat until the schema looks right…
supabase db diff -f add_note_to_items                          # capture as migration
supabase db reset                                              # verify it replays cleanly
supabase db advisors --local
```

`db reset` is destructive — it drops your local data. That's the point: it proves the migration chain still produces the right schema from scratch.

---

## 5. Auth & config (`supabase/config.toml`)

`supabase/config.toml` is the source of truth for both local and remote auth settings (providers, email templates, rate limits, etc.).

- **Local:** changes take effect on the next `supabase start` (or `supabase stop && supabase start`).
- **Remote:** `pnpm config:push` (alias for `supabase config push`) syncs the file to the linked cloud project.

> ⚠️ `config push` will expand `env(...)` substitutions using your **current shell** env. To push prod values, export the production OAuth client id/secret in that shell before running it — or skip `config push` for OAuth and set provider credentials in the Supabase dashboard (Authentication → Providers) instead.

---

## 6. Edge Functions

Create:

```bash
supabase functions new gemini-proxy           # scaffolds supabase/functions/gemini-proxy/
```

Inside the function, read secrets with `Deno.env.get('GEMINI_API_KEY')`. Never import the Gemini SDK from `src/` — that re-exposes the key in the client bundle.

Local dev: `pnpm dev:all` already runs `functions:serve` alongside Vite (hot-reloads on save, auto-loads `supabase/functions/.env`). To run functions in isolation:

```bash
pnpm functions:serve                          # serves all functions standalone
# in another tab, call it:
curl -i http://127.0.0.1:54321/functions/v1/gemini-proxy
```

Deploy:

```bash
pnpm secrets:push                             # pushes supabase/functions/.env to the project
pnpm functions:deploy gemini-proxy            # deploys the function
```

---

## 6b. Push notifications (Web Push / VAPID)

Device push is delivered with the **Web Push API** — no Firebase, no OneSignal, no
cost. It works on Android (Chrome/Firefox/Edge) and on iOS 16.4+ **only when the
app is installed to the Home Screen** (PWA). The pieces:

| Piece | Where |
| --- | --- |
| Push + click handlers | `public/push-sw.js` (merged into the workbox SW via `importScripts` in `vite.config.ts`) |
| Subscribe / unsubscribe | `src/lib/push.ts`, toggled from Settings (`NotificationToggle`) |
| Stored subscriptions | `public.push_subscriptions` table (RLS: own rows only) |
| Sender | `send-push` Edge Function (`web-push` + VAPID, service-role read) |
| Trigger | `private.notify_list_event()` on `lists` UPDATE → `pg_net` → `send-push` |

**One-time setup:**

1. **Generate a VAPID keypair** (only once, ever):

   ```bash
   npx web-push generate-vapid-keys
   ```

   - Public key → `VITE_VAPID_PUBLIC_KEY` in `.env` **and** `VAPID_PUBLIC_KEY` in
     `supabase/functions/.env` (they must match).
   - Private key → `VAPID_PRIVATE_KEY` in `supabase/functions/.env` only.
   - Set `VAPID_SUBJECT` to a `mailto:` or `https:` contact URL.

2. **Point the DB trigger at the function.** It reads two Postgres settings and
   no-ops until they're set, so notifications only fire once configured:

   ```sql
   -- Production (run via supabase db query or the SQL editor):
   alter database postgres set app.settings.edge_url =
     'https://<project-ref>.supabase.co/functions/v1/send-push';
   alter database postgres set app.settings.service_role_key = '<service-role-key>';

   -- Local dev (the DB container reaches the functions runtime via host.docker.internal):
   alter database postgres set app.settings.edge_url =
     'http://host.docker.internal:54321/functions/v1/send-push';
   alter database postgres set app.settings.service_role_key = '<local-service-role-key>';
   ```

   (`supabase status` prints the local `service_role key`.)

3. **Ship it:** `pnpm db:push` (table + trigger), `pnpm secrets:push` (VAPID keys),
   `pnpm functions:deploy send-push`.

**Testing it:** open Settings, flip **Notifikasi** on (grant permission), then have
another user start/finish/assign a trip — the relevant party gets a push. To poke
the function directly:

```bash
curl -i http://127.0.0.1:54321/functions/v1/send-push \
  -H "Authorization: Bearer <service-role-key>" \
  -H "Content-Type: application/json" \
  -d '{"userId":"<a-subscribed-user-id>","title":"Tes 🛎️","body":"Halo!","url":"/"}'
```

> iOS note: Safari only exposes `PushManager` after the PWA is added to the Home
> Screen and opened standalone. In a normal Safari tab the toggle reports
> "unsupported" — that's expected.

---

## 7. Deploy to production

One-time link:

```bash
supabase login
supabase link --project-ref <your-project-ref>
```

Then, whenever you ship:

```bash
pnpm db:push                                  # apply new migrations to prod
pnpm config:push                              # sync config.toml (auth, etc.) to prod
pnpm secrets:push                             # push Edge Function secrets to prod
pnpm functions:deploy <function-name>         # deploy/update an Edge Function
```

Frontend deploy is just `pnpm build` → upload `dist/` to your host (Cloud Run, Vercel, Netlify, static bucket). `.env.production` already points at the live Supabase project; that's what `vite build` picks up.

### One-shot ship script

Most days, the full backend rollout is:

```bash
pnpm db:push && pnpm config:push && pnpm secrets:push
```

Add `pnpm functions:deploy <name>` if function code changed.

---

## 8. Environment files at a glance

| File                          | Loaded by           | Tracked? | Contains                                                          |
| ----------------------------- | ------------------- | -------- | ----------------------------------------------------------------- |
| `.env.example`                | nobody (template)   | ✅       | docs + placeholder values                                         |
| `.env.local`                  | Vite, `supabase start` | ❌    | `VITE_*` (client-safe) + Google OAuth client/secret (shell-only)  |
| `.env.production`             | Vite (build)        | ✅       | `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` for prod    |
| `supabase/functions/.env.example` | nobody (template) | ✅      | docs for server-side secrets                                      |
| `supabase/functions/.env`     | `functions serve`, `secrets:push` | ❌ | `GEMINI_API_KEY` and any other server-only secret           |

Anything in the client bundle is public. Treat `VITE_*` keys as published the moment they ship. RLS policies in `supabase/migrations/*` are what actually gate access.

---

## 9. Troubleshooting

- **`supabase start` hangs or fails:** make sure Docker Desktop is running. `supabase stop --no-backup && supabase start` clears a wedged stack.
- **Google sign-in fails locally with `redirect_uri_mismatch`:** the URI in Google Cloud Console must exactly match `http://127.0.0.1:54321/auth/v1/callback`.
- **`env(AUTH_EXTERNAL_GOOGLE_CLIENT_ID) is empty`:** the var wasn't exported in the shell that ran `supabase start`. Source `.env.local` or use direnv.
- **Migration applied locally but missing in prod:** `pnpm db:push` was skipped. Migrations are not auto-applied.
- **Realtime subscription doesn't fire:** confirm the table is in the `supabase_realtime` publication; see `supabase/migrations/*_initial_schema.sql` for the existing pattern.
