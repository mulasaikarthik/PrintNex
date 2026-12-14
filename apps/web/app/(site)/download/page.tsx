import type { Metadata } from 'next';
import { Cpu, Download, HardDrive, MonitorCheck } from 'lucide-react';
import { desktopDownloadUrl } from '@/lib/env';
import { Alert, ButtonLink, Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'Download' };

const REQUIREMENTS = [
  { icon: MonitorCheck, text: 'Windows 10 or 11 (64-bit)' },
  { icon: Cpu, text: '4 GB RAM or more recommended' },
  { icon: HardDrive, text: '500 MB free disk space' }
];

export default function DownloadPage() {
  const url = desktopDownloadUrl();
  return (
    <section className="bg-white py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Download" title="PrintNex for Windows" intro="Install it on the PC connected to your shop printer, then sign in with your PrintNex account." />
        <div className="mt-10 grid gap-8 md:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {url ? (
              <ButtonLink href={url} className="px-5 py-3 text-base">
                <Download className="size-4" aria-hidden /> Download for Windows
              </ButtonLink>
            ) : (
              <Alert tone="info">
                <strong>The Windows installer is not published yet.</strong> It is being prepared. Create your account now and we will email you
                when the download is ready.
              </Alert>
            )}
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted">
              <li>Run the installer and open PrintNex.</li>
              <li>Sign in with the email and password you used on this website.</li>
              <li>Complete shop setup. Your 14-day trial starts then.</li>
              <li>Choose your printer and print a test page.</li>
            </ol>
          </div>
          <div className="rounded-xl border border-line bg-canvas p-5">
            <h3 className="text-sm font-semibold">System requirements</h3>
            <ul className="mt-3 space-y-2.5">
              {REQUIREMENTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-2.5 text-sm">
                  <Icon className="size-4 text-navy" aria-hidden /> {text}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted">A printer installed in Windows Settings. Any printer Windows can print to will work.</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
