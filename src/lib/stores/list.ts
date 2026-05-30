import { supabase } from '../supabase';
import { db } from '../db';
import type { ShoppingList } from '../types';
import { createKeyedStore } from './_create';

// A single list keyed by its id, kept in sync via Realtime. The detail screen
// reads this so it sees status/shopper transitions (e.g. a shopper joining)
// without polling.
export const listStore = createKeyedStore<ShoppingList | null>(null, (listId) => ({ set }) => {
  let cancelled = false;

  const refresh = async () => {
    const data = await db.fetchList(listId);
    if (cancelled) return;
    set(data);
  };
  void refresh();

  const channel = supabase
    .channel(`list-${listId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lists', filter: `id=eq.${listId}` },
      () => void refresh(),
    )
    .subscribe();

  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
});
