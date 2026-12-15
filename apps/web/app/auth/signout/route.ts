import { NextResponse, type NextRequest } from 'next/server';
import { AccessError, assertSameOrigin } from '@/lib/auth/guards';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Signs out this browser (POST only, same origin). */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Not configured or already signed out: nothing to clear.
  }
  return NextResponse.redirect(new URL('/login?signedout=1', request.url), { status: 303 });
}
