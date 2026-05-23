import { supabase } from '../supabase';
import { db, messageFromRow } from '../db';
import type { Message } from '../types';
import { createKeyedStore } from './_create';

const EMPTY: Message[] = [];

export const messagesStore = createKeyedStore<Message[]>(EMPTY, (householdId) => ({ set, get }) => {
  let cancelled = false;

  void (async () => {
    const data = await db.fetchMessages(householdId);
    if (cancelled) return;
    set(data);
  })();

  const channel = supabase
    .channel(`messages-${householdId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `household_id=eq.${householdId}` },
      (payload) => {
        const msg = messageFromRow(payload.new as Record<string, unknown>);
        const current = get();
        if (current.some((m) => m.id === msg.id)) return;
        set([...current, msg]);
      },
    )
    .subscribe();

  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
});
