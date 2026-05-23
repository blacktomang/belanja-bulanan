import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { db } from '../lib/db';
import type { Item } from '../lib/types';

const NO_ITEMS: Item[] = [];

export function useItems(listId: string | null | undefined): Item[] {
  const [items, setItems] = useState<Item[]>(NO_ITEMS);

  useEffect(() => {
    if (!listId) {
      setItems(NO_ITEMS);
      return;
    }
    let cancelled = false;

    const refresh = async () => {
      const data = await db.fetchItems(listId);
      if (cancelled) return;
      setItems(data);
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
  }, [listId]);

  return items;
}
