import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNextPath } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const OTP_TYPES: EmailOtpType[] = ['signup', 'email', 'recovery', 'invite', 'email_change', 'magiclink'];

/**
 * Landing point for links in Supabase Auth emails (sign-up confirmation and
 * password reset). Verifies the one-time token server-side, which sets the
 * session cookie, then continues to a same-site page.
 *
 * Email templates should link to:
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=<type>&next=<path>
 * The ?code= form (PKCE) is accepted too.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const code = searchParams.get('code');
  const next = safeNextPath(searchParams.get('next'), type === 'recovery' ? '/reset-password' : '/account');
  const fail = (reason: string) => NextResponse.redirect(new URL(`/auth/error?reason=${reason}`, request.url));

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return fail('not_configured');
  }

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return fail('expired');
    return NextResponse.redirect(new URL(next, request.url));
  }
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail('expired');
    return NextResponse.redirect(new URL(next, request.url));
  }
  return fail('invalid');
}
