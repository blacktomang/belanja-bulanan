import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { User } from '../lib/types';

// Slim projection of supabase's auth.users that the UI actually needs.
// Distinct from `User` (our public.users profile row).
export type AuthUser = {
  id: string;
  email: string | null;
  fullName: string | null;
};

type AuthValue = {
  authUser: AuthUser | null;
  user: User | null;
  authResolved: boolean;
  signInWithGoogle: (redirectTo: string) => Promise<void>;
  signOut: () => Promise<void>;
  upsertProfile: (user: User) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

function userFromRow(r: any): User {
  return { id: r.id, displayName: r.display_name, householdId: r.household_id, role: r.role };
}

function userToRow(u: User) {
  return { id: u.id, display_name: u.displayName, household_id: u.householdId, role: u.role };
}

function authUserFromSession(session: Session | null): AuthUser | null {
  if (!session?.user) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    fullName: (session.user.user_metadata?.full_name as string | undefined) ?? null,
  };
}

async function loadProfile(uid: string): Promise<User | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', uid)
    .maybeSingle();
  if (error) {
    console.error('loadProfile failed:', error);
    return null;
  }
  return data ? userFromRow(data) : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let profileChannel: RealtimeChannel | null = null;

    const teardownProfileChannel = () => {
      if (profileChannel) {
        supabase.removeChannel(profileChannel);
        profileChannel = null;
      }
    };

    const applySession = async (session: Session | null) => {
      const nextAuthUser = authUserFromSession(session);
      setAuthUser(nextAuthUser);

      if (nextAuthUser) {
        const profile = await loadProfile(nextAuthUser.id);
        if (cancelled) return;
        setUser(profile);

        teardownProfileChannel();
        profileChannel = supabase
          .channel(`user-${nextAuthUser.id}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'users', filter: `id=eq.${nextAuthUser.id}` },
            async () => {
              const fresh = await loadProfile(nextAuthUser.id);
              if (cancelled) return;
              setUser(fresh);
            },
          )
          .subscribe();
      } else {
        setUser(null);
        teardownProfileChannel();
      }
    };

    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        await applySession(data.session);
      } finally {
        if (!cancelled) setAuthResolved(true);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void applySession(session);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      teardownProfileChannel();
    };
  }, []);

  const value: AuthValue = {
    authUser,
    user,
    authResolved,
    signInWithGoogle: async (redirectTo) => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw error;
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
    upsertProfile: async (u) => {
      const { error } = await supabase.from('users').upsert(userToRow(u));
      if (error) throw error;
      setUser(u);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
