import { useSyncExternalStore, useMemo } from 'react';
import { listStore } from '../lib/stores/list';
import type { ShoppingList } from '../lib/types';

export function useList(listId: string | null | undefined): ShoppingList | null {
  const store = useMemo(() => listStore.for(listId), [listId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
