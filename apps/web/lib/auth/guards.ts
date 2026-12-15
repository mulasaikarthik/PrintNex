import 'server-only';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient, NotConfiguredError } from '../supabase/server';

export type ShopRole = 'owner' | 'staff';

export class AccessError extends Error {
  constructor(
    readonly status: 401 | 403 | 404,
    message: string
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The verified user for this request. getUser() asks Supabase Auth to
 * validate the session, so a forged or revoked cookie is rejected.
 */
export async function getVerifiedUser(supabase: SupabaseClient): Promise<User | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

/** For pages: redirects to the login page when nobody is signed in. */
export async function requireUserOrRedirect(nextPath: string) {
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    if (error instanceof NotConfiguredError) redirect('/auth/error?reason=not_configured');
    throw error;
  }
  const user = await getVerifiedUser(supabase);
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return { supabase, user };
}

/**
 * Confirms the user belongs to the shop with one of the roles, before any
 * shop_id that came from the client is used. Row level security enforces the
 * same rule in the database; this check gives a clear 403/404 first.
 */
export async function requireShopAccess(
  supabase: SupabaseClient,
  user: Pick<User, 'id'>,
  shopId: string,
  roles: readonly ShopRole[] = ['owner', 'staff']
): Promise<{ shopId: string; role: ShopRole }> {
  if (!UUID.test(shopId)) throw new AccessError(404, 'Shop not found.');
  const { data, error } = await supabase
    .from('shop_members')
    .select('role')
    .eq('shop_id', shopId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw new AccessError(403, 'Could not verify access to this shop.');
  if (!data) throw new AccessError(404, 'Shop not found.');
  const role = data.role as ShopRole;
  if (!roles.includes(role)) throw new AccessError(403, 'You do not have permission to do this.');
  return { shopId, role };
}

/** For route handlers: the verified user and an RLS-bound client, or a 401. */
export async function requireApiUser() {
  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedUser(supabase);
  if (!user) throw new AccessError(401, 'Sign in first.');
  return { supabase, user };
}

/**
 * Cookie-authenticated POST routes must come from our own pages. Browsers
 * always send Origin on cross-site POSTs, so a mismatch means CSRF.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) throw new AccessError(403, 'Request origin could not be verified.');
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AccessError(403, 'Request origin could not be verified.');
  }
  if (originHost !== host) throw new AccessError(403, 'Cross-site request blocked.');
}
