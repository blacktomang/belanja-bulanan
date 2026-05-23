import { useSyncExternalStore, useMemo } from 'react';
import { itemsStore } from '../lib/stores/items';
import type { Item } from '../lib/types';

export function useItems(listId: string | null | undefined): Item[] {
  const store = useMemo(() => itemsStore.for(listId), [listId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
