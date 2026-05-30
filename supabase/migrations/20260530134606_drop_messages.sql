-- The in-app chat feature was removed. Drop its table; the RLS policies, index,
-- and supabase_realtime publication membership all go with it.
drop table if exists public.messages;
