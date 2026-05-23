import { supabase } from '../supabase';
import { db } from '../db';
import type { Item } from '../types';
import { createKeyedStore } from './_create';

const EMPTY: Item[] = [];

export const itemsStore = createKeyedStore<Item[]>(EMPTY, (listId) => ({ set }) => {
  let cancelled = false;

  const refresh = async () => {
    const data = await db.fetchItems(listId);
    if (cancelled) return;
    set(data);
  };
  void refresh();

  const channel = supabase
    .channel(`items-${listId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` },
      () => void refresh(),
    )
    .subscribe();

  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
});
