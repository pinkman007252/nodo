import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, supabaseConfigured } from './env.js';
import { ApiError } from '../utils/errors.js';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let admin: SupabaseClient | null = null;
let anon: SupabaseClient | null = null;

function assertConfigured() {
  if (!supabaseConfigured) {
    throw new ApiError(503, 'not_configured', 'Supabase is not configured. See docs/deployment.md.');
  }
}

/** Service-role client. Bypasses RLS. Use only for admin work and aggregate reads. */
export function adminClient(): SupabaseClient {
  assertConfigured();
  return (admin ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts));
}

/** Anonymous client. RLS shows only approved videos and public categories/paths. */
export function publicClient(): SupabaseClient {
  assertConfigured();
  return (anon ??= createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, opts));
}

/** Client acting as the signed-in user, so Row Level Security applies to every query. */
export function userClient(token: string): SupabaseClient {
  assertConfigured();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    ...opts,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}
