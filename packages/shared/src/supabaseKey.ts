/**
 * Detects Supabase keys that must never reach a browser or the desktop app:
 * new-style secret keys (`sb_secret_...`) and legacy JWT keys whose `role`
 * claim is not `anon`. A legacy key's role is inside the base64url payload, so
 * it has to be decoded; the plain text never contains "service_role".
 */
export function isSecretSupabaseKey(key: string): boolean {
  const k = key.trim();
  if (k.startsWith('sb_secret_')) return true;
  if (k.startsWith('sb_publishable_')) return false;
  const parts = k.split('.');
  if (parts.length !== 3) return false;
  try {
    const b64 = (parts[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='))) as { role?: unknown };
    return payload.role !== 'anon';
  } catch {
    return false;
  }
}
