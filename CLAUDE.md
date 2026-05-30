# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `pnpm dev` — Vite dev server on port 3000 (host 0.0.0.0).
- `pnpm dev:all` — boots Supabase (Docker) then runs Edge Functions hot-reload + Vite together via `concurrently`.
- `pnpm build` — Vite production build.
- `pnpm preview` — Preview the built bundle.
- `pnpm lint` — runs both `tsc --noEmit` and `eslint`. Use `pnpm lint:types` or `pnpm lint:eslint` to run them individually.

Package manager is pnpm (pinned via `packageManager` in `package.json`). README.md has the full deploy story (migrations, config, Edge Functions, Supabase prod).

### Supabase (local dev)

- `supabase start` — boots local Postgres/Auth/Realtime/Studio stack via Docker.
- `supabase status` — prints the local URL + publishable key for `.env.local`.
- `supabase db reset` — drops the local DB and re-applies every file in `supabase/migrations/`.
- `supabase migration new <name>` — scaffolds a timestamped migration file (don't invent the timestamp).
- `supabase db diff -f <name>` — generates a migration from ad-hoc schema changes you made via `supabase db query`. Workflow: iterate with `supabase db query`, then `db diff` to capture the result.
- `supabase db advisors --local` — runs Supabase's lint rules (security/performance). Run before committing a migration.

Auth provider config lives in `supabase/config.toml` (Google client id/secret pulled from env via `env(...)` substitution — see `.env.example`). For the local stack to accept Google OAuth, export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` before `supabase start`, and add `http://127.0.0.1:54321/auth/v1/callback` to the Google OAuth client's authorized redirect URIs.

### Env file split

- `.env.local` — client-side, **bundled into the browser**. Only `VITE_*` vars and the Google OAuth pair (read by `supabase start`). Never put secret API keys here.
- `supabase/functions/.env` — server-side, **never reaches the browser**. Loaded by `supabase functions serve` locally and pushed to prod via `pnpm secrets:push`. `GEMINI_API_KEY` lives here.

## Architecture

This is "Belanja Bulanan", an Indonesian-language household shopping coordination app. UI copy is intentionally Bahasa Indonesia — preserve it. The shell is a single mobile-width column (`max-w-md`) styled to look like a phone.

### State layers

The app has **two distinct kinds of state** and they live in different places. Don't conflate them.

**1. `AuthContext` (`src/contexts/auth.tsx`) — cross-cutting auth state.**
Owns: the supabase auth session (`authUser: { id, email, fullName }`), the matching `public.users` profile row (`user: User`), and an `authResolved` flag that flips true after the initial session check completes. Exposes `signInWithGoogle`, `signOut`, `upsertProfile`. Wraps `<App/>` in `main.tsx`. Components read it via `useAuth()`.

The provider's `useEffect` does: `supabase.auth.getSession()` (seed) + `supabase.auth.onAuthStateChange` (subscribe) + a Realtime channel on `public.users` filtered to the current uid (so a profile edit elsewhere propagates). When `session` is null, all of these clear. Use `authResolved` (not `user !== null`) to gate the initial spinner; the difference is "still loading" vs "definitely signed out."

**2. Domain hooks (`src/hooks/`) + external stores (`src/lib/stores/`) — reactive data.**
Each domain that needs Realtime is split in two: a thin React hook (`useLists`, `useList`, `useItems`, `useMessages`) and the keyed external store it reads from (`listsStore`, `listStore`, `itemsStore`, `messagesStore`). `useLists(householdId)` returns all of a household's lists (the home overview); `useList(listId)` returns one list (the detail screen). The hook is a one-liner over `useSyncExternalStore`. The store, built via the `createKeyedStore` factory in `src/lib/stores/_create.ts`, owns:
- a per-key cache (`Map<id, { data, listeners, teardown }>`),
- the Supabase Realtime channel (opened on first subscriber, closed when listener count hits zero),
- the seed-fetch (kicked off when the channel opens).

This is the shape React officially recommends for subscribing to external mutable systems (https://react.dev/learn/you-might-not-need-an-effect). It satisfies `react-hooks/set-state-in-effect` — no setState in any effect body — and dedupes work across consumers: if two components render `useMessages(sameId)`, they share one channel and one cache. Channel lifecycle is refcount-based: it stays open as long as at least one component is subscribed, regardless of which screen.

### `src/lib/db.ts` is stateless

Pure async queries and mutations against Supabase — no cache, no events, no React imports. Fetch methods: `fetchLists`, `fetchList`, `fetchItems`, `fetchMessages`. Mutations: `createHousehold`, `createList`, `renameList`, `deleteList`, `startTrip`, `joinTrip`, `finishTrip`, `cancelTrip`, `addItem`, `updateItemStatus`, `addMessage`. Two row mappers are exported (`itemFromRow`, `messageFromRow`) because the domain hooks need them to convert Realtime `postgres_changes` payloads from snake_case rows; everything else stays internal.

All writes funnel through `handleDbError`, which logs a structured `errInfo` and rethrows so callers get a useful stack trace.

### When to add a Context vs. a hook

Decision rule:

- **Context** when (1) two or more components at different tree positions consume the same state AND (2) the subscription should persist across navigation. `AuthContext` qualifies; everything else currently doesn't.
- **Hook** when the data is owned by a single screen, or when each consumer naturally has its own view (different `listId`, different filter).

If you find yourself prop-drilling data from a hook down through 3+ components, that's the signal to lift it into a Context — not before.

### Trip lifecycle

A `ShoppingList` (`status: 'draft' | 'active' | 'archived'`) is the unit of coordination. A household has **many** lists, each with a `name` (e.g. "Belanja Maret 01 2026") and a `created_by`. The home screen (`ListsScreen` at `/`) shows them all newest-first and lets the user create one (auto-named, editable); a list detail lives at `/list/:id` (`ListScreen`). Only `created_by` may rename (`renameList`) or delete (`deleteList`) a list — gated in the UI and enforced server-side (rename via the `lists_restrict_update_cols` trigger, delete via the `lists_delete_creator` RLS policy). Items can only be created/edited while `status == 'draft'`; during `'active'` only the `shopperId` user can update `status`/`substitute` on items (enforced in UI and in RLS policies + triggers). Two paths to `active`:
- Sender shops themselves → `startTrip(listId, shopperId=me)` flips status directly.
- Sender invites someone → `startTrip(listId)` mints an 8-char `inviteToken`, list stays `draft` but UI treats `inviteToken != null` as "waiting for shopper". The shopper opens `/join/:token`, `joinTrip` updates the list to `active`, sets `shopperId`, clears the token. The sender's `ListScreen` detects the transition via a Realtime update to the lists table (no app-level event bus — `useList` re-fetches, then a `useRef`-based transition detector fires the alert).

### Routing & auth

`react-router-dom@7` `BrowserRouter`. `App.tsx` defines two top-level routes: `/join/:token` (renders `JoinTrip` regardless of auth state, so fresh shoppers can hit it) and `/*` (renders `AppLayout` when `useAuth().user` is non-null, otherwise `Onboarding`). Inside `AppLayout`: `/` (lists overview), `/list/:id` (one list), `/chat`, `/settings`. Both auth callsites (Onboarding, JoinTrip) call `useAuth().signInWithGoogle(redirectTo)`, which delegates to `supabase.auth.signInWithOAuth({ provider: 'google' })` — a full-page **redirect**. Each stashes its form payload in `sessionStorage` before redirecting, then a `useEffect` reads `useAuth().authUser` and the stashed payload on mount to complete the flow.

### Database security model

`supabase/migrations/*_initial_schema.sql` is the authoritative spec — RLS policies + triggers enforce invariants the client cannot. Key constraints when adding features:
- RLS is enabled on every table; default deny.
- Membership is resolved via `private.is_member_of(household_id)` (security-definer helper in the private schema so it isn't exposed via the Data API). Adding a new household-scoped table means writing the same membership check on its policies.
- `lists` updates are restricted to mutable fields (`status`, `shopper_id`, `invite_token`, `started_at`, `name`) by the `lists_restrict_update_cols` trigger; `id`/`household_id`/`created_at`/`created_by` are immutable, and `name` may only change when `auth.uid() = created_by`. Adding a new mutable list field means updating that trigger. Deleting a list is creator-only (`lists_delete_creator`); items cascade-delete with it.
- `items` insert requires the parent list to be `status='draft'`; updates during `active` are limited to `status`/`substitute` and only by the `shopper_id` (enforced jointly by `items_update_member` policy and `items_restrict_update_cols` trigger).
- `users` self-update only validates that `id` doesn't change; the application restricts to `display_name`, `role`, `household_id`.

### Realtime + reactivity rules

When adding a new domain that needs Realtime, mirror the existing **store + hook** template (see `src/lib/stores/messages.ts` + `src/hooks/useMessages.ts` for the reference implementation):

1. **Create the store** in `src/lib/stores/<domain>.ts` using `createKeyedStore<V>(empty, initialize)`. The `initialize(key)` callback returns a function `({set, get}) => teardown` that opens the Realtime channel + seeds the cache via `db.fetch*`. Call `set(...)` whenever cached data changes; the factory handles listener fan-out. Return a cleanup function from the initializer that closes the channel and flips a `cancelled` flag for any in-flight async work.
2. **Create the hook** in `src/hooks/use<Domain>.ts` as a one-liner: `useMemo` the store handle keyed on the id, then `useSyncExternalStore(store.subscribe, store.getSnapshot)`.
3. **For append-only tables** (e.g. `messages`), the channel handler can map a single row via `*FromRow` and call `set([...get(), msg])`. **For tables where any row may change** (`lists`, `items`), the channel handler re-runs the seed query and calls `set(result)`.
4. **Empty defaults** must be module-level constants so `getSnapshot` returns a stable reference when there's no data (otherwise `useSyncExternalStore` will loop).

### Styling

Tailwind v4 via `@tailwindcss/vite` (no `tailwind.config.js` — theme lives in `src/index.css` `@theme` block). Brand tokens: `brand-yellow`, `brand-blue`, `brand-pink`, `brand-green`, `brand-purple`. The visual language is heavy rounded corners (`rounded-[2rem]`/`[2.5rem]`/`[3rem]`), thick borders, hard drop-shadows (`shadow-[0_4px_0_0_#...]`) for a chunky/playful feel. UI primitives are minimal — `Button` and `Input` in `src/components/ui.tsx`. Animations use `motion` (the renamed Framer Motion package) — see `SwipeableItem.tsx`.

## Conventions

- IDs are UUIDs generated client-side with `uuid` (PKs are not auto-generated by Postgres).
- Timestamps are JS `Date.now()` numbers stored as Postgres `bigint`, not `timestamptz`.
- All Supabase writes funnel through `handleDbError`. When adding a new write path, follow the existing `if (error) handleDbError(...)` pattern so logs stay useful.
- Schema changes flow through `supabase/migrations/`. Don't edit existing migrations; create a new one with `supabase migration new <name>`. For ad-hoc iteration, use `supabase db query`, then `supabase db diff -f <name>` to capture the change. Run `supabase db advisors --local` before committing.

## Reference-stability gotchas (React)

Three places where new-reference-every-render bites:
- **Inline lambdas in custom-hook dep arrays** → use a `useRef` to stash the latest callback so deps stay stable. ESLint guards against the most common variants (see `eslint.config.js`).
- **Freshly-derived arrays/objects as props** → derive in the consumer (call the hook locally), not the parent. Don't pipe filtered/sorted results through props and then try to bolt on `React.memo`.
- **Fallback `[]` / `{}` literals inside render** → hoist to a module-level `const NO_ITEMS: Item[] = []` (already done in the domain hooks).
