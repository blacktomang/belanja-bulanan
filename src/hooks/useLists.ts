import { useSyncExternalStore, useMemo } from 'react';
import { listsStore } from '../lib/stores/lists';
import type { ShoppingList } from '../lib/types';

export function useLists(householdId: string | null | undefined): ShoppingList[] {
  const store = useMemo(() => listsStore.for(householdId), [householdId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
