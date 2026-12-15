import { ArrowRight, BadgeIndianRupee, Clock3, FileCheck2, MonitorSmartphone, Printer, ShieldCheck } from 'lucide-react';
import { MONTHLY_PRICE_INR, TRIAL_DAYS } from '@printnex/shared';
import { PhoneIllustration, PrinterIllustration, QrCardIllustration } from '@/components/illustrations';
import { ProductDemo } from '@/components/product-demo';
import { ButtonLink, Container, SectionHeading } from '@/components/ui';

const FEATURES = [
  { icon: MonitorSmartphone, title: 'No app for customers', text: 'They scan your QR code and upload from any phone browser.' },
  { icon: FileCheck2, title: 'You approve every job', text: 'Nothing prints until you check the file, pages and price.' },
  { icon: Printer, title: 'Prints to your printer', text: 'Pick the printer once. PrintNex never switches printers on its own.' },
  { icon: ShieldCheck, title: 'Private by design', text: 'Files are stored privately and only your shop can open them.' },
  { icon: Clock3, title: 'Honest print status', text: '"Sent to printer" and "printed" are shown separately. No silent reprints.' },
  { icon: BadgeIndianRupee, title: 'Your prices', text: 'Set black & white and colour rates per page. Revenue adds up for you.' }
];

export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden bg-white">
        <Container className="grid gap-12 py-16 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:py-24">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-navy ring-1 ring-brand-100">
              For print and xerox shops in India
            </p>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[56px]">
              Print requests from a QR code, <span className="text-brand">straight to your printer.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Customers upload documents from their phone. You approve on your Windows PC. PrintNex prints with the right copies, pages and
              colour.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/signup" className="px-5 py-3 text-base">
                Start {TRIAL_DAYS}-day free trial <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/how-it-works" variant="secondary" className="px-5 py-3 text-base">
                See how it works
              </ButtonLink>
            </div>
            <p className="mt-4 text-sm text-muted">
              Then ₹{MONTHLY_PRICE_INR}/month per shop. No card needed for the trial.
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-lg" aria-hidden>
            <div className="absolute inset-x-8 bottom-6 top-10 rounded-[40px] bg-canvas" />
            <PrinterIllustration className="relative w-full" />
            <div className="absolute left-0 top-4 w-28 sm:-left-2 animate-float sm:w-32">
              <QrCardIllustration className="w-full drop-shadow-sm" />
            </div>
            <div className="absolute -right-1 bottom-2 w-24 animate-float [animation-delay:-3s] sm:w-28">
              <PhoneIllustration className="w-full drop-shadow-md" />
            </div>
          </div>
        </Container>
      </section>

      <section className="py-16 sm:py-24" id="demo">
        <Container>
          <SectionHeading eyebrow="See it in action" title="From phone to paper in three steps" />
          <div className="mt-10">
            <ProductDemo />
          </div>
        </Container>
      </section>

      <section className="bg-white py-16 sm:py-24">
        <Container>
          <SectionHeading eyebrow="Features" title="Built for a busy counter" intro="Fast on older shop computers, clear about what printed and what did not." />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="group rounded-xl border border-line bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-lift">
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand transition group-hover:bg-brand group-hover:text-white">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold text-ink">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-16 sm:py-20">
        <Container>
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-navy px-6 py-10 text-white sm:px-10 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">Try PrintNex free for {TRIAL_DAYS} days</h2>
              <p className="mt-2 text-white/75">One plan: ₹{MONTHLY_PRICE_INR}/month per shop after the trial.</p>
            </div>
            <div className="flex gap-3">
              <ButtonLink href="/signup" className="bg-white !text-navy hover:bg-brand-50">
                Create account
              </ButtonLink>
              <ButtonLink href="/pricing" variant="ghost" className="text-white hover:bg-white/10">
                Pricing details
              </ButtonLink>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
