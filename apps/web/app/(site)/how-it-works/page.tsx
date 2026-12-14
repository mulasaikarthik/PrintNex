import type { Metadata } from 'next';
import { CheckCircle2, Download, QrCode, Settings2, Store } from 'lucide-react';
import { ProductDemo } from '@/components/product-demo';
import { ButtonLink, Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'How it works' };

const SETUP = [
  { icon: Store, title: 'Create your account', text: 'Sign up on this website with your email and a password.' },
  { icon: Download, title: 'Install the Windows app', text: 'Sign in on the PC connected to your printer and complete shop setup. Your free trial starts here.' },
  { icon: Settings2, title: 'Choose printer and prices', text: 'Pick the printer for customer jobs and set your per-page rates.' },
  { icon: QrCode, title: 'Put up your QR code', text: 'Print the shop QR code from the app and place it at the counter.' }
];

export default function HowItWorksPage() {
  return (
    <>
      <section className="bg-white py-16 sm:py-20">
        <Container>
          <SectionHeading eyebrow="How it works" title="Set up once, then approve and print" intro="Customers never install anything. You stay in control of every page that prints." />
          <ol className="mt-12 grid gap-4 md:grid-cols-4">
            {SETUP.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="relative rounded-xl border border-line bg-white p-5">
                <span className="text-xs font-semibold text-muted">Step {i + 1}</span>
                <Icon className="mt-3 size-6 text-brand" aria-hidden />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>
      <section className="py-16 sm:py-20">
        <Container>
          <SectionHeading title="Every day at the counter" />
          <div className="mt-10">
            <ProductDemo />
          </div>
          <div className="mt-12 rounded-xl border border-line bg-white p-6">
            <h3 className="font-semibold">What &ldquo;sent&rdquo; and &ldquo;printed&rdquo; mean</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {[
                'Sent to print queue: Windows accepted the job. Paper may still jam or run out.',
                'Printed: you checked the printer and confirmed. Only then is the job complete.',
                'Check printer: the result is unknown. PrintNex never retries on its own, so nothing prints twice by accident.'
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-10">
            <ButtonLink href="/signup">Start free trial</ButtonLink>
          </div>
        </Container>
      </section>
    </>
  );
}
