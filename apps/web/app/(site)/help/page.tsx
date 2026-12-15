import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'Help' };

const TOPICS: { q: string; a: ReactNode }[] = [
  { q: 'I did not get the confirmation email', a: 'Check your spam folder. The email comes from PrintNex and the link works once. If it expired, sign up again with the same email to get a new one.' },
  { q: 'I forgot my password', a: <>Use <Link className="text-brand underline" href="/forgot-password">Reset password</Link>. We email you a link to choose a new one.</> },
  { q: 'My printer is not in the list', a: 'Install the printer in Windows Settings > Bluetooth & devices > Printers & scanners, print a Windows test page, then press Refresh in PrintNex.' },
  { q: 'A job says "Check printer"', a: 'PrintNex could not confirm whether the pages printed. Look at the printer, then mark the job Printed or Not printed. PrintNex never retries on its own.' },
  { q: 'Two-sided printing came out one-sided', a: 'Your printer or its driver may not support automatic two-sided printing. Windows then prints one-sided.' },
  { q: 'Can I use PrintNex on two PCs?', a: 'One printing PC per shop for now. Signing in on a new PC asks whether to move printing to it.' },
  { q: 'The app says Offline', a: 'PrintNex cannot reach the internet. Local printing still works. Customer requests appear again when you are back online.' }
];

export default function HelpPage() {
  return (
    <section className="bg-white py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Help" title="Common questions" intro={<>Cannot find an answer? <Link href="/contact" className="text-brand underline">Contact us</Link>.</>} />
        <div className="mt-10 divide-y divide-line rounded-2xl border border-line">
          {TOPICS.map(({ q, a }) => (
            <details key={q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                {q}
                <span className="ml-4 text-muted transition group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
