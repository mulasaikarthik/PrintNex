import type { Metadata } from 'next';
import { MONTHLY_PRICE_INR, TRIAL_DAYS } from '@printnex/shared';
import { Container, DraftBanner } from '@/components/ui';

export const metadata: Metadata = { title: 'Terms of service (draft)', robots: { index: false } };

export default function TermsPage() {
  return (
    <section className="bg-white py-16">
      <Container className="max-w-3xl">
        <DraftBanner />
        <article className="mt-8 space-y-5 text-[15px] leading-relaxed text-ink [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-muted">
          <h1 className="text-3xl font-bold">Terms of service</h1>
          <p>Draft version, December 2026. Owner to complete: legal entity, governing law and jurisdiction, liability limits.</p>
          <h2>The service</h2>
          <p>PrintNex lets a print shop receive print requests from its customers and print them on the shop&apos;s own printer using the PrintNex Windows app.</p>
          <h2>Trial and subscription</h2>
          <p>
            Each account gets one {TRIAL_DAYS}-day free trial, which starts when shop setup is completed in the Windows app. After the trial the
            subscription costs ₹{MONTHLY_PRICE_INR} per shop per month. Owner to add taxes, billing cycle, refunds and cancellation terms.
          </p>
          <h2>Your responsibilities</h2>
          <p>Keep your password safe, check documents before approving them, and do not print content you are not allowed to copy.</p>
          <h2>Printing outcomes</h2>
          <p>PrintNex reports when Windows accepts a job. Whether paper printed correctly depends on the printer; the shop confirms each job.</p>
        </article>
      </Container>
    </section>
  );
}
