import { supabase } from '../supabase';
import { db } from '../db';
import type { ShoppingList } from '../types';
import { createKeyedStore } from './_create';

const EMPTY: ShoppingList[] = [];

// All of a household's lists, kept in sync via Realtime. Any row change
// (insert/update/delete) re-runs the seed query — lists are few per household,
// so a full re-fetch is cheap and keeps statuses/names correct.
export const listsStore = createKeyedStore<ShoppingList[]>(EMPTY, (householdId) => ({ set }) => {
  let cancelled = false;

  const refresh = async () => {
    const data = await db.fetchLists(householdId);
    if (cancelled) return;
    set(data);
  };
  void refresh();

  const channel = supabase
    .channel(`lists-all-${householdId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lists', filter: `household_id=eq.${householdId}` },
      () => void refresh(),
    )
    .subscribe();

  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
});
