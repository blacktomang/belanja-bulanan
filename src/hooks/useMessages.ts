import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { db, messageFromRow } from '../lib/db';
import type { Message } from '../lib/types';

const NO_MESSAGES: Message[] = [];

export function useMessages(householdId: string | null | undefined): Message[] {
  const [messages, setMessages] = useState<Message[]>(NO_MESSAGES);

  useEffect(() => {
    if (!householdId) {
      setMessages(NO_MESSAGES);
      return;
    }
    let cancelled = false;

    (async () => {
      const data = await db.fetchMessages(householdId);
      if (cancelled) return;
      setMessages(data);
    })();

    const channel = supabase
      .channel(`messages-${householdId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `household_id=eq.${householdId}` },
        (payload) => {
          const msg = messageFromRow(payload.new as Record<string, unknown>);
          setMessages((prev) => prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]);
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [householdId]);

  return messages;
}
