import type { Metadata } from 'next';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { supportEmail } from '@/lib/env';
import { Alert, Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'Contact' };

export default function ContactPage() {
  const email = supportEmail();
  return (
    <section className="bg-white py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Contact" title="Talk to us" intro="Questions about setup, printers or billing. Include your shop name and what you see on screen." />
        <div className="mt-10 max-w-xl">
          {email ? (
            <a href={`mailto:${email}`} className="flex items-center gap-4 rounded-xl border border-line p-5 transition hover:border-brand/40 hover:shadow-lift">
              <span className="flex size-11 items-center justify-center rounded-lg bg-brand-50 text-brand">
                <Mail className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block text-sm text-muted">Email support</span>
                <span className="block font-semibold">{email}</span>
              </span>
            </a>
          ) : (
            <Alert tone="info">The support email address has not been set up yet (owner: set NEXT_PUBLIC_SUPPORT_EMAIL).</Alert>
          )}
          <p className="mt-6 text-sm text-muted">
            Many answers are on the <Link href="/help" className="text-brand underline">Help page</Link>.
          </p>
        </div>
      </Container>
    </section>
  );
}
