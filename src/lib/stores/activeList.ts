import { supabase } from '../supabase';
import { db } from '../db';
import type { ShoppingList } from '../types';
import { createKeyedStore } from './_create';

export const activeListStore = createKeyedStore<ShoppingList | null>(null, (householdId) => ({ set }) => {
  let cancelled = false;

  const refresh = async () => {
    const data = await db.fetchActiveList(householdId);
    if (cancelled) return;
    set(data);
  };
  void refresh();

  const channel = supabase
    .channel(`lists-${householdId}`)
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
