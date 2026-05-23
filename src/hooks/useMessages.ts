import { useSyncExternalStore, useMemo } from 'react';
import { messagesStore } from '../lib/stores/messages';
import type { Message } from '../lib/types';

export function useMessages(householdId: string | null | undefined): Message[] {
  const store = useMemo(() => messagesStore.for(householdId), [householdId]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
