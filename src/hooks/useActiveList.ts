import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { db } from '../lib/db';
import type { ShoppingList } from '../lib/types';

export function useActiveList(householdId: string | null | undefined): ShoppingList | null {
  const [activeList, setActiveList] = useState<ShoppingList | null>(null);

  useEffect(() => {
    if (!householdId) {
      setActiveList(null);
      return;
    }
    let cancelled = false;

    const refresh = async () => {
      const data = await db.fetchActiveList(householdId);
      if (cancelled) return;
      setActiveList(data);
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
  }, [householdId]);

  return activeList;
}
