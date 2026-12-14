import type { Metadata } from 'next';
import Link from 'next/link';
import { Laptop, LogOut, QrCode } from 'lucide-react';
import { describeSubscription, formatDate, shopUploadPath, TRIAL_DAYS } from '@printnex/shared';
import { requireUserOrRedirect } from '@/lib/auth/guards';
import { siteUrl } from '@/lib/env';
import { getMyShop, listDevices } from '@/lib/shop';
import { Alert, ButtonLink, Container } from '@/components/ui';
import { Logo } from '@/components/logo';
import { RevokeDeviceButton } from './revoke-device-button';

export const metadata: Metadata = { title: 'Your account' };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const { supabase, user } = await requireUserOrRedirect('/account');
  const params = await searchParams;
  let loadError: string | null = null;
  let shop: Awaited<ReturnType<typeof getMyShop>> = null;
  let devices: Awaited<ReturnType<typeof listDevices>> = [];
  try {
    shop = await getMyShop(supabase, user.id);
    if (shop) devices = await listDevices(supabase, shop.id);
  } catch (error) {
    loadError = (error as Error).message;
  }
  const sub = shop ? describeSubscription(shop.subscription) : null;
  const name = (user.user_metadata?.full_name as string | undefined) ?? '';

  return (
    <main className="min-h-dvh">
      <header className="border-b border-line bg-white">
        <Container className="flex h-16 items-center justify-between">
          <Link href="/" aria-label="PrintNex home">
            <Logo />
          </Link>
          <form action="/auth/signout" method="post">
            <button className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-slate-100">
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </form>
        </Container>
      </header>
      <Container className="max-w-3xl space-y-6 py-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{name ? `Hello, ${name}` : 'Your account'}</h1>
          <p className="mt-1 text-sm text-muted">{user.email}</p>
        </div>
        {params.password === 'updated' && <Alert tone="success">Your password was changed.</Alert>}
        {loadError && <Alert tone="error">{loadError} Try again in a moment.</Alert>}

        {!loadError && !shop && (
          <section className="rounded-2xl border border-line bg-white p-6">
            <h2 className="font-semibold">Set up your shop in the Windows app</h2>
            <p className="mt-1.5 text-sm text-muted">
              Install PrintNex on the PC connected to your printer and sign in with this account. Your {TRIAL_DAYS}-day free trial starts when
              shop setup is complete.
            </p>
            <ButtonLink href="/download" className="mt-4">
              Download for Windows
            </ButtonLink>
          </section>
        )}

        {shop && sub && (
          <>
            <section className="rounded-2xl border border-line bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{shop.name}</h2>
                  <p className="text-sm text-muted">
                    {shop.city}, {shop.state} · {shop.phone}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${sub.hasService ? 'bg-success-50 text-success' : 'bg-amber-50 text-amber-800'}`}>
                  {sub.title}
                </span>
              </div>
              <p className="mt-3 text-sm text-muted">{sub.detail}</p>
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-canvas px-3 py-2.5 text-sm">
                <QrCode className="size-4 text-navy" aria-hidden />
                <span className="text-muted">Shop link:</span>
                <span className="truncate font-medium">{`${siteUrl()}${shopUploadPath(shop.public_code)}`}</span>
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-white p-6">
              <h2 className="font-semibold">Printing PC</h2>
              <p className="mt-1 text-sm text-muted">One PC per shop can receive and print customer requests.</p>
              <ul className="mt-4 divide-y divide-line">
                {devices.length === 0 && <li className="py-3 text-sm text-muted">No PC registered yet.</li>}
                {devices.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-3">
                    <Laptop className="size-5 text-navy" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {d.name}{' '}
                        <span className={`ml-1 text-xs ${d.status === 'active' ? 'text-success' : 'text-muted'}`}>{d.status === 'active' ? 'Active' : 'Removed'}</span>
                      </p>
                      <p className="text-xs text-muted">
                        Version {d.app_version} · last seen {formatDate(d.last_seen_at)}
                      </p>
                    </div>
                    {d.status === 'active' && shop.role === 'owner' && <RevokeDeviceButton shopId={shop.id} deviceId={d.id} />}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <section className="rounded-2xl border border-line bg-white p-6">
          <h2 className="font-semibold">Password</h2>
          <p className="mt-1 text-sm text-muted">We will email you a link to choose a new password.</p>
          <ButtonLink href="/forgot-password" variant="secondary" className="mt-4">
            Change password
          </ButtonLink>
        </section>
      </Container>
    </main>
  );
}
