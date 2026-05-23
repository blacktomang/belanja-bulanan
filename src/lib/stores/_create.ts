// Generic keyed external store for useSyncExternalStore.
//
// Each domain (messages, items, activeList) keeps a registry of caches keyed
// by id (householdId / listId). The first React component to subscribe with a
// given id opens the Supabase Realtime channel + runs the seed fetch; when
// the last subscriber unmounts, the channel is closed and the cache cleared.
//
// This is the React-recommended shape for subscribing to external mutable
// systems (https://react.dev/learn/you-might-not-need-an-effect — see the
// "Subscribing to an external store" section). It lets us avoid synchronous
// setState in useEffect bodies, satisfying react-hooks/set-state-in-effect.

export type ExternalStore<V> = {
  subscribe(cb: () => void): () => void;
  getSnapshot(): V;
};

type Initializer<V> = (handle: {
  set(v: V): void;
  get(): V;
}) => () => void;

export function createKeyedStore<V>(
  empty: V,
  initialize: (key: string) => Initializer<V>,
) {
  type Entry = {
    data: V;
    listeners: Set<() => void>;
    teardown: (() => void) | null;
  };

  const entries = new Map<string, Entry>();

  function getOrCreate(key: string): Entry {
    let entry = entries.get(key);
    if (!entry) {
      entry = { data: empty, listeners: new Set(), teardown: null };
      entries.set(key, entry);
    }
    return entry;
  }

  const noopStore: ExternalStore<V> = {
    subscribe: () => () => {},
    getSnapshot: () => empty,
  };

  return {
    for(key: string | null | undefined): ExternalStore<V> {
      if (!key) return noopStore;
      const k = key;
      return {
        subscribe(cb) {
          const entry = getOrCreate(k);
          entry.listeners.add(cb);
          if (!entry.teardown) {
            const init = initialize(k);
            entry.teardown = init({
              set: (v) => {
                entry.data = v;
                entry.listeners.forEach((l) => l());
              },
              get: () => entry.data,
            });
          }
          return () => {
            entry.listeners.delete(cb);
            if (entry.listeners.size === 0 && entry.teardown) {
              entry.teardown();
              entry.teardown = null;
              entry.data = empty;
            }
          };
        },
        getSnapshot() {
          return entries.get(k)?.data ?? empty;
        },
      };
    },
  };
}
