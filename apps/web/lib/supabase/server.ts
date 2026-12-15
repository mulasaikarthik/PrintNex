import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabasePublicEnv } from '../env';

export class NotConfiguredError extends Error {
  constructor() {
    super('Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }
}

/**
 * Supabase client acting as the signed-in visitor (anon key + their session
 * cookies). Row level security applies to everything it does.
 */
export async function createSupabaseServerClient() {
  // Reading cookies first marks the page as per-request (never prerendered).
  const cookieStore = await cookies();
  const env = supabasePublicEnv();
  if (!env) throw new NotConfiguredError();
  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies are read-only. The
          // proxy refreshes the session cookies on the next request instead.
        }
      }
    }
  });
}

export type ServerSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
