import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, supabaseConfigured } from '../services/supabase';
import { get } from '../services/api';
import type { Profile } from '../types';

interface Ctx {
  session: Session | null; loading: boolean; configured: boolean;
  profile: Profile | undefined; profileLoading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<{ needsConfirmation: boolean }>;
  signInWithGoogle(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  signOut(): Promise<void>;
}
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const profileQ = useQuery({
    queryKey: ['profile', session?.user.id], enabled: !!session,
    queryFn: async () => (await get<Profile>('/profile')).data,
  });

  const need = () => { if (!supabase) throw new Error('Authentication is not configured. Set the VITE_SUPABASE_* variables.'); return supabase; };
  const value = useMemo<Ctx>(() => ({
    session, loading, configured: supabaseConfigured, profile: profileQ.data, profileLoading: !!session && profileQ.isLoading,
    async signIn(email, password) { const { error } = await need().auth.signInWithPassword({ email, password }); if (error) throw error; },
    async signUp(email, password, name) {
      const { data, error } = await need().auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: window.location.origin } });
      if (error) throw error;
      return { needsConfirmation: !data.session };
    },
    async signInWithGoogle() { const { error } = await need().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }); if (error) throw error; },
    async resetPassword(email) { const { error } = await need().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` }); if (error) throw error; },
    async updatePassword(password) { const { error } = await need().auth.updateUser({ password }); if (error) throw error; },
    async signOut() { await need().auth.signOut(); qc.clear(); },
  }), [session, loading, profileQ.data, profileQ.isLoading, qc]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
};
