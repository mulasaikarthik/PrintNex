import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Refreshes the Supabase session cookie on each page request, so Server
 * Components always see a current session. Authorization itself happens in
 * the pages and route handlers (lib/auth/guards.ts), never only here.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      }
    }
  });
  // Validates and, if needed, refreshes the session. Do not remove.
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ['/account/:path*', '/reset-password', '/login', '/signup', '/api/shops/:path*']
};
