import { isSecretSupabaseKey } from '@printnex/shared';

/**
 * Public configuration. Only NEXT_PUBLIC_* values may be read here, because
 * this module is also bundled for the browser. Server secrets live in
 * lib/supabase/server.ts and are never imported by client components.
 */
export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

export function supabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  if (isSecretSupabaseKey(anonKey)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is a secret (service role) key. Use the anon or publishable key.');
  }
  return { url, anonKey };
}

/** Public base URL of the website, used in emails and QR links. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export function supportEmail(): string | null {
  return process.env.NEXT_PUBLIC_SUPPORT_EMAIL || null;
}

export function desktopDownloadUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL;
  return url && url.startsWith('https://') ? url : null;
}

/** Only same-site relative paths are allowed as post-login redirects. */
export function safeNextPath(next: string | null | undefined, fallback = '/account'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}
