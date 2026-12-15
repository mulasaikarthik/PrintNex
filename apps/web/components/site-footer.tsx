import Link from 'next/link';
import { Logo } from './logo';

const COLUMNS = [
  { title: 'Product', links: [['How it works', '/how-it-works'], ['Features', '/features'], ['Pricing', '/pricing'], ['Download', '/download']] },
  { title: 'Support', links: [['Help', '/help'], ['Contact', '/contact'], ['Log in', '/login']] },
  { title: 'Legal', links: [['Privacy (draft)', '/privacy'], ['Terms (draft)', '/terms']] }
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted">Print requests from your customers&apos; phones, approved and printed from your shop PC.</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="text-sm font-semibold text-ink">{col.title}</h3>
            <ul className="mt-3 space-y-2">
              {col.links.map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-muted transition hover:text-ink">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} PrintNex. Made for print shops in India.</div>
    </footer>
  );
}
