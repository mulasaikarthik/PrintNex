'use client';

import { useEffect, useState } from 'react';
import { Check, FileText, Printer, QrCode, Smartphone, Upload } from 'lucide-react';

const STEPS = [
  { icon: QrCode, title: 'Customer scans and uploads', text: 'No app to install. They pick a PDF or photo and choose copies, pages and colour.' },
  { icon: FileText, title: 'You review on the shop PC', text: 'Each request appears in the Print Queue with a preview and the price at your rates.' },
  { icon: Printer, title: 'Approve and it prints', text: 'PrintNex sends it to the printer you chose. You confirm the pages came out.' }
];

/** Animated walkthrough of the real flow. Sample content, clearly labelled. */
export function ProductDemo() {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 3600);
    return () => clearInterval(t);
  }, [paused]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-center" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ol className="space-y-2" aria-label="Product walkthrough">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const active = i === step;
          return (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => setStep(i)}
                aria-current={active ? 'step' : undefined}
                className={`flex w-full gap-4 rounded-xl border p-4 text-left transition duration-200 ${active ? 'border-brand/30 bg-white shadow-lift' : 'border-transparent hover:bg-white/60'}`}
              >
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg transition ${active ? 'bg-brand text-white' : 'bg-white text-navy ring-1 ring-line'}`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink">
                    {i + 1}. {s.title}
                  </span>
                  <span className="mt-1 block text-sm text-muted">{s.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="relative overflow-hidden rounded-2xl border border-line bg-white p-4 shadow-card sm:p-6" aria-live="polite">
        <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted">Product preview · sample data</p>
        <div key={step} className="animate-fade-up">
          {step === 0 && <UploadMock />}
          {step === 1 && <QueueMock />}
          {step === 2 && <PrintMock />}
        </div>
      </div>
    </div>
  );
}

function UploadMock() {
  return (
    <div className="mx-auto max-w-xs rounded-[28px] border-8 border-ink bg-canvas p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Smartphone className="size-4 text-brand" aria-hidden /> Sri Sai Xerox
      </div>
      <div className="mt-3 flex flex-col items-center rounded-xl border border-dashed border-brand/50 bg-white px-4 py-6 text-center">
        <Upload className="size-6 text-brand" aria-hidden />
        <p className="mt-2 text-sm font-medium">Exam-notes.pdf</p>
        <p className="text-xs text-muted">12 pages · 1.8 MB</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <span className="rounded-lg bg-brand-100 px-2 py-2 text-center font-semibold text-navy">Black &amp; white</span>
        <span className="rounded-lg bg-white px-2 py-2 text-center ring-1 ring-line">2 copies</span>
      </div>
      <div className="mt-3 rounded-lg bg-brand py-2.5 text-center text-sm font-semibold text-white">Send to shop</div>
    </div>
  );
}

function QueueMock() {
  const rows = [
    { n: 14, name: 'Exam-notes.pdf', meta: '12 pages × 2 · B/W', price: '₹48', fresh: true },
    { n: 13, name: 'Aadhaar-copy.jpg', meta: '1 page · Colour', price: '₹10', fresh: false }
  ];
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="text-sm font-semibold">Print Queue</span>
        <span className="flex items-center gap-1.5 text-xs text-success">
          <span className="size-2 rounded-full bg-success animate-pulse-dot" /> Online
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.n} className={`flex items-center gap-3 px-4 py-3 ${r.fresh ? 'bg-brand-50/60' : ''}`}>
          <span className="flex size-9 items-center justify-center rounded-lg bg-white text-xs font-bold text-navy ring-1 ring-line">#{r.n}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{r.name}</p>
            <p className="text-xs text-muted">{r.meta}</p>
          </div>
          <span className="text-sm font-semibold">{r.price}</span>
          {r.fresh ? (
            <span className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white">Approve</span>
          ) : (
            <span className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted ring-1 ring-line">Printed</span>
          )}
        </div>
      ))}
    </div>
  );
}

function PrintMock() {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl border border-line p-4">
        <Printer className="size-8 text-navy" aria-hidden />
        <div className="flex-1">
          <p className="text-sm font-semibold">HP LaserJet M1005</p>
          <p className="text-xs text-muted">Printing job #14 · 24 pages</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas">
            <div className="h-full w-2/3 rounded-full bg-brand transition-all" />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-success-50 p-4">
        <Check className="size-5 text-success" aria-hidden />
        <p className="text-sm text-green-900">Pages came out? Mark the job printed. PrintNex never reprints on its own.</p>
      </div>
    </div>
  );
}
