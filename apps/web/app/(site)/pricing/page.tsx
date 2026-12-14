import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import { MONTHLY_PRICE_INR, TRIAL_DAYS } from '@printnex/shared';
import { ButtonLink, Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'Pricing' };

const INCLUDED = ['One shop and one printing PC', 'Unlimited print requests', 'Shop QR code', 'Print history and revenue', 'Email support'];

const FAQ = [
  ['When does the trial start?', `When you finish shop setup in the Windows app. It lasts ${TRIAL_DAYS} days.`],
  ['Can I start the trial again?', 'No. Each account gets one free trial, even if you reinstall the app or set up again.'],
  ['What happens when the trial ends?', 'You can still sign in and print from your PC. Approving customer requests needs an active subscription.'],
  ['How do I pay?', 'Online payment is not available yet. We will add it before the first trials end and email you.']
];

export default function PricingPage() {
  return (
    <section className="bg-white py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Pricing" title="One simple plan" intro={`Start with a ${TRIAL_DAYS}-day free trial. No card needed.`} />
        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
          <div className="rounded-2xl border border-brand/30 bg-white p-7 shadow-lift">
            <p className="text-sm font-semibold text-brand">PrintNex Standard</p>
            <p className="mt-3 flex items-baseline gap-1">
              <span className="text-5xl font-bold tracking-tight">₹{MONTHLY_PRICE_INR}</span>
              <span className="text-muted">/ month per shop</span>
            </p>
            <p className="mt-2 text-sm text-muted">after a {TRIAL_DAYS}-day free trial</p>
            <ul className="mt-6 space-y-2.5">
              {INCLUDED.map((t) => (
                <li key={t} className="flex gap-2 text-sm">
                  <Check className="mt-0.5 size-4 text-success" aria-hidden /> {t}
                </li>
              ))}
            </ul>
            <ButtonLink href="/signup" className="mt-7 w-full py-3">
              Start free trial
            </ButtonLink>
          </div>
          <dl className="divide-y divide-line rounded-2xl border border-line">
            {FAQ.map(([q, a]) => (
              <div key={q} className="p-5">
                <dt className="font-semibold">{q}</dt>
                <dd className="mt-1 text-sm text-muted">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Container>
    </section>
  );
}
