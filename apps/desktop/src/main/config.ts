import { isSecretSupabaseKey } from '@printnex/shared';

// Public cloud settings, injected at build time by scripts/build-main.mjs.
declare const __PRINTNEX_SUPABASE_URL__: string;
declare const __PRINTNEX_SUPABASE_ANON_KEY__: string;
declare const __PRINTNEX_WEB_URL__: string;

export interface CloudConfig {
  supabaseUrl: string;
  anonKey: string;
  webUrl: string;
}

/**
 * Returns the cloud settings, or null when this build is not connected to a
 * PrintNex backend. Unpackaged (development/test) builds may override them
 * with environment variables; PRINTNEX_E2E=1 forces local-only mode for the
 * automated print engine tests. Packaged builds ignore both.
 */
export function loadCloudConfig(isPackaged: boolean, env: NodeJS.ProcessEnv = process.env): CloudConfig | null {
  if (!isPackaged && env.PRINTNEX_E2E === '1') return null;
  const pick = (key: string, baked: string) => (!isPackaged && env[key] !== undefined ? env[key]! : baked);
  const supabaseUrl = pick('PRINTNEX_SUPABASE_URL', __PRINTNEX_SUPABASE_URL__).replace(/\/+$/, '');
  const anonKey = pick('PRINTNEX_SUPABASE_ANON_KEY', __PRINTNEX_SUPABASE_ANON_KEY__);
  const webUrl = pick('PRINTNEX_WEB_URL', __PRINTNEX_WEB_URL__).replace(/\/+$/, '');
  if (!supabaseUrl || !anonKey || !webUrl) return null;
  if (isSecretSupabaseKey(anonKey)) return null;
  if (!/^https:\/\//.test(supabaseUrl) && !(!isPackaged && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(supabaseUrl))) return null;
  return { supabaseUrl, anonKey, webUrl };
}
