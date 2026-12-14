import type { Metadata } from 'next';
import Link from 'next/link';
import { getVerifiedUser } from '@/lib/auth/guards';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { supabasePublicEnv } from '@/lib/env';
import { Alert } from '@/components/ui';
import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'Choose a new password' };
export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage() {
  const user = supabasePublicEnv() ? await getVerifiedUser(await createSupabaseServerClient()) : null;
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Choose a new password</h1>
      <div className="mt-6">
        {user ? (
          <>
            <p className="mb-4 text-sm text-muted">For {user.email}</p>
            <ResetForm />
          </>
        ) : (
          <Alert tone="error">
            This reset link has expired or was already used.{' '}
            <Link href="/forgot-password" className="font-semibold underline">
              Request a new link
            </Link>
            .
          </Alert>
        )}
      </div>
    </>
  );
}
