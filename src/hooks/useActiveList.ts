import { useSyncExternalStore, useMemo } from 'react';
import { activeListStore } from '../lib/stores/activeList';
import type { ShoppingList } from '../lib/types';

export function useActiveList(householdId: string | null | undefined): ShoppingList | null {
  const store = useMemo(() => activeListStore.for(householdId), [householdId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
