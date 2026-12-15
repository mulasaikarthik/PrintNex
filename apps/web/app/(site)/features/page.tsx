import type { Metadata } from 'next';
import { BarChart3, FileSearch, History, Moon, Printer, QrCode, ShieldCheck, WifiOff } from 'lucide-react';
import { Container, SectionHeading } from '@/components/ui';

export const metadata: Metadata = { title: 'Features' };

const AVAILABLE = [
  { icon: Printer, title: 'Reliable Windows printing', text: 'Silent printing to the exact printer you chose, with copies, page ranges, colour or grayscale, and two-sided where the printer supports it.' },
  { icon: FileSearch, title: 'Document preview', text: 'See every page before it prints, with accurate page counts and sizes. PDF, JPG and PNG.' },
  { icon: History, title: 'Print history', text: 'Every attempt is logged on the PC, including the ones you need to check. Mark each as printed or not printed.' },
  { icon: QrCode, title: 'Shop QR code', text: 'A unique QR code for your shop, ready to save and print for the counter.' },
  { icon: BarChart3, title: 'Revenue', text: 'Totals from completed customer jobs at your per-page prices.' },
  { icon: ShieldCheck, title: 'Secure accounts', text: 'Email and password sign-in. Your shop data is separated from every other shop at the database level.' },
  { icon: WifiOff, title: 'Clear online status', text: 'The app shows when it is offline. Local printing keeps working without the internet.' },
  { icon: Moon, title: 'Light and dark themes', text: 'A compact workspace that stays fast on older shop computers.' }
];

const LATER = ['Customer uploads from the QR page', 'Online subscription payments', 'Staff accounts', 'Windows installer with automatic updates'];

export default function FeaturesPage() {
  return (
    <section className="bg-white py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Features" title="What PrintNex does today" />
        <div className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {AVAILABLE.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand">
                <Icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-14 rounded-xl border border-dashed border-line bg-canvas p-6">
          <h3 className="font-semibold">Coming next</h3>
          <p className="mt-1 text-sm text-muted">Not available yet. We will list them above when they are ready.</p>
          <ul className="mt-3 grid gap-2 text-sm text-ink sm:grid-cols-2">
            {LATER.map((t) => (
              <li key={t} className="rounded-lg bg-white px-3 py-2 ring-1 ring-line">
                {t}
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
