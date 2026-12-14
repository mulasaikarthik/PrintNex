import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/env';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const notice =
    params.confirmed === '1' ? 'Email confirmed. You can log in now.' : params.signedout === '1' ? 'You have been signed out.' : undefined;
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Log in to PrintNex</h1>
      <p className="mt-1.5 text-sm text-muted">Use the same account in the Windows app.</p>
      <div className="mt-6">
        <LoginForm next={safeNextPath(params.next)} notice={notice} />
      </div>
      <p className="mt-6 text-center text-sm text-muted">
        New to PrintNex?{' '}
        <Link href="/signup" className="font-semibold text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
