import { useSyncExternalStore, useMemo } from 'react';
import { listsStore } from '../lib/stores/lists';
import type { ShoppingList } from '../lib/types';

export function useLists(userId: string | null | undefined): ShoppingList[] {
  const store = useMemo(() => listsStore.for(userId), [userId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
