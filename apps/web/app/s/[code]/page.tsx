import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { Printer } from 'lucide-react';
import { publicCodeSchema } from '@printnex/shared';
import { supabasePublicEnv } from '@/lib/env';
import { Logo } from '@/components/logo';

export const metadata: Metadata = { title: 'Send a print request', robots: { index: false } };

/**
 * The page a shop's QR code opens. Stage 2 shows which shop it is; the upload
 * form arrives with customer uploads in the next stage.
 */
export default async function ShopQrPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!publicCodeSchema.safeParse(code).success) notFound();
  const env = supabasePublicEnv();
  if (!env) notFound();
  const supabase = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await supabase.rpc('get_public_shop', { p_code: code });
  const shop = (data as { name: string; city: string; is_accepting_jobs: boolean }[] | null)?.[0];
  if (!shop) notFound();

  return (
    <main className="flex min-h-dvh flex-col items-center px-5 py-10">
      <Logo />
      <div className="mt-10 w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-center shadow-card">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand">
          <Printer className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-bold">{shop.name}</h1>
        <p className="text-sm text-muted">{shop.city}</p>
        <p className="mt-5 rounded-lg bg-canvas px-4 py-3 text-sm text-ink">
          Online print requests for this shop open soon. Please hand your document to the shop for now.
        </p>
      </div>
      <Link href="/" className="mt-6 text-xs text-muted hover:text-ink">
        Powered by PrintNex
      </Link>
    </main>
  );
}
