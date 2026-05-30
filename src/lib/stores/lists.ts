import { supabase } from '../supabase';
import { db } from '../db';
import type { ShoppingList } from '../types';
import { createKeyedStore } from './_create';

const EMPTY: ShoppingList[] = [];

// Every list a user is involved in — ones they created plus ones they've been
// assigned/invited to shop — kept in sync via Realtime. A single filter can't
// express "created_by = me OR shopper_id = me", so we attach two
// postgres_changes listeners (one per column) on the same channel; either fires
// a full re-fetch. Lists are few per user, so re-fetching keeps statuses/names
// correct cheaply, and it's what surfaces pending shopping invitations live.
export const listsStore = createKeyedStore<ShoppingList[]>(EMPTY, (userId) => ({ set }) => {
  let cancelled = false;

  const refresh = async () => {
    const data = await db.fetchLists(userId);
    if (cancelled) return;
    set(data);
  };
  void refresh();

  const channel = supabase
    .channel(`lists-of-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lists', filter: `created_by=eq.${userId}` },
      () => void refresh(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lists', filter: `shopper_id=eq.${userId}` },
      () => void refresh(),
    )
    .subscribe();

  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
});
