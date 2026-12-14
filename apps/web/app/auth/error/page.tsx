import Link from 'next/link';
import { Logo } from '@/components/logo';

const REASONS: Record<string, string> = {
  expired: 'This link has expired or was already used.',
  invalid: 'This link is not valid.',
  not_configured: 'Sign-in is not available yet: this website is not connected to its database.'
};

export default async function AuthErrorPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-5 text-center">
      <Logo />
      <div className="max-w-sm rounded-2xl border border-line bg-white p-6">
        <h1 className="text-lg font-semibold">Link problem</h1>
        <p className="mt-2 text-sm text-muted">{REASONS[reason ?? 'invalid'] ?? REASONS.invalid}</p>
        <div className="mt-5 flex justify-center gap-4 text-sm font-semibold text-brand">
          <Link href="/forgot-password">Reset password</Link>
          <Link href="/login">Log in</Link>
        </div>
      </div>
    </main>
  );
}
