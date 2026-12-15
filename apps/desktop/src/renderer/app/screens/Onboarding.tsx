import { useEffect, useState, type ReactNode } from 'react';
import { Check, CheckCircle2, LogOut, Printer, RefreshCw, Store, Tag } from 'lucide-react';
import {
  DEFAULT_BW_PRICE_PAISE,
  DEFAULT_COLOR_PRICE_PAISE,
  INDIAN_STATES,
  MONTHLY_PRICE_INR,
  TRIAL_DAYS,
  formatDate,
  formatInr,
  onboardingSchema,
  rupeesToPaise,
  type ShopDetails
} from '@printnex/shared';
import type { AppState, OnboardingResult, PrinterSummary } from '../../../common/api';
import { api, unwrap, useSelectedPrinter } from '../../lib/api';
import { LogoMark } from '../Logo';
import { Button, Field, Notice, inputClass } from '../ui';

const STEPS = [
  { title: 'Shop details', icon: Store },
  { title: 'Prices', icon: Tag },
  { title: 'Printer', icon: Printer },
  { title: 'Start trial', icon: CheckCircle2 }
];

type Errors = Partial<Record<keyof ShopDetails | 'bw' | 'color', string>>;

export function Onboarding({ state, onDone, onSignOut }: { state: AppState; onDone: () => void; onSignOut: () => void }) {
  const [step, setStep] = useState(0);
  const [shop, setShop] = useState<ShopDetails>({ name: '', phone: '', addressLine: '', city: '', state: 'Andhra Pradesh', pincode: '' });
  const [bw, setBw] = useState(String(DEFAULT_BW_PRICE_PAISE / 100));
  const [color, setColor] = useState(String(DEFAULT_COLOR_PRICE_PAISE / 100));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingResult | null>(null);

  const input = () => ({ shop, bwPricePaise: rupeesToPaise(Number(bw)), colorPricePaise: rupeesToPaise(Number(color)) });

  const validate = (upTo: number): boolean => {
    const parsed = onboardingSchema.safeParse(input());
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const [a, b] = issue.path as string[];
        const key = (a === 'shop' ? b : a === 'bwPricePaise' ? 'bw' : 'color') as keyof Errors;
        next[key] ??= key === 'bw' || key === 'color' ? 'Enter a price between ₹0 and ₹1000.' : issue.message;
      }
    }
    if (!/^\d+(\.\d{1,2})?$/.test(bw.trim())) next.bw = 'Enter a price like 2 or 2.50.';
    if (!/^\d+(\.\d{1,2})?$/.test(color.trim())) next.color = 'Enter a price like 10 or 10.50.';
    const relevant = Object.fromEntries(Object.entries(next).filter(([k]) => (upTo === 0 ? k !== 'bw' && k !== 'color' : true)));
    setErrors(relevant);
    return Object.keys(relevant).length === 0;
  };

  const finish = async () => {
    if (!validate(1) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = onboardingSchema.parse(input());
      setResult(unwrap(await api.shop.completeOnboarding(parsed)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <Centered>
        <CheckCircle2 className="size-9 text-success" aria-hidden />
        <h1 className="mt-3 text-lg font-semibold" data-testid="onboarding-done">
          {result.trialStarted ? 'Your free trial has started' : 'Your shop is ready'}
        </h1>
        <p className="mt-1.5 text-[13px] text-muted">
          {result.trialStarted && result.trialEndsAt
            ? `PrintNex is free until ${formatDate(result.trialEndsAt)}. After that it costs ₹${MONTHLY_PRICE_INR}/month.`
            : result.created
              ? 'This account has already used its free trial, so no new trial was started.'
              : 'This account already had a shop. Nothing was changed.'}
        </p>
        <Button variant="primary" className="mt-5" onClick={onDone}>
          Open workspace
        </Button>
      </Centered>
    );
  }

  const set = (k: keyof ShopDetails) => (e: { target: { value: string } }) => setShop({ ...shop, [k]: e.target.value });

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-line bg-surface px-6 py-3">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="font-semibold">Set up your shop</span>
        </div>
        <Button variant="ghost" onClick={onSignOut}>
          <LogOut className="size-3.5" /> Sign out
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 justify-center overflow-y-auto p-6">
        <div className="w-full max-w-xl">
          <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Setup steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-1.5" aria-current={i === step ? 'step' : undefined}>
                <span className={`h-1 rounded-full transition-colors ${i <= step ? 'bg-brand' : 'bg-line'}`} />
                <span className={`flex items-center gap-1 text-xs ${i === step ? 'font-semibold text-ink' : 'text-muted'}`}>
                  {i < step ? <Check className="size-3 text-success" /> : <s.icon className="size-3" />}
                  {s.title}
                </span>
              </li>
            ))}
          </ol>

          <div key={step} className="pn-in rounded-2xl border border-line bg-surface p-6">
            {step === 0 && (
              <div className="grid grid-cols-2 gap-3.5">
                <div className="col-span-2">
                  <Field label="Shop name" hint={errors.name && <Err>{errors.name}</Err>}>
                    <input className={inputClass} value={shop.name} onChange={set('name')} autoFocus placeholder="Sri Sai Xerox & Printing" />
                  </Field>
                </div>
                <Field label="Shop phone" hint={errors.phone && <Err>{errors.phone}</Err>}>
                  <input className={inputClass} value={shop.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
                </Field>
                <Field label="PIN code" hint={errors.pincode && <Err>{errors.pincode}</Err>}>
                  <input className={inputClass} value={shop.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={6} />
                </Field>
                <div className="col-span-2">
                  <Field label="Address (optional)" hint={errors.addressLine && <Err>{errors.addressLine}</Err>}>
                    <input className={inputClass} value={shop.addressLine} onChange={set('addressLine')} placeholder="Shop no., street, area" />
                  </Field>
                </div>
                <Field label="City" hint={errors.city && <Err>{errors.city}</Err>}>
                  <input className={inputClass} value={shop.city} onChange={set('city')} />
                </Field>
                <Field label="State" hint={errors.state && <Err>{errors.state}</Err>}>
                  <select className={inputClass} value={shop.state} onChange={set('state')}>
                    {INDIAN_STATES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <p className="text-[13px] text-muted">Price per printed page on A4. Customers see these prices. You can change them later in Settings.</p>
                <div className="grid grid-cols-2 gap-3.5">
                  <PriceField label="Black & white, per page" value={bw} onChange={setBw} error={errors.bw} />
                  <PriceField label="Colour, per page" value={color} onChange={setColor} error={errors.color} />
                </div>
              </div>
            )}

            {step === 2 && <PrinterStep />}

            {step === 3 && (
              <div className="space-y-3 text-[13px]">
                <dl className="grid grid-cols-[130px_1fr] gap-y-1.5">
                  <dt className="text-muted">Shop</dt>
                  <dd className="font-medium">{shop.name}</dd>
                  <dt className="text-muted">Location</dt>
                  <dd>
                    {shop.city}, {shop.state} {shop.pincode}
                  </dd>
                  <dt className="text-muted">Prices</dt>
                  <dd>
                    B/W {formatInr(rupeesToPaise(Number(bw)))} · Colour {formatInr(rupeesToPaise(Number(color)))} per page
                  </dd>
                </dl>
                <Notice tone="info">
                  Starting now gives this account a {TRIAL_DAYS}-day free trial. Each account gets one trial; reinstalling or setting up again does not
                  start a new one.
                </Notice>
                {error && <Notice tone="error">{error}</Notice>}
                {state.connectivity === 'offline' && <Notice tone="warn">You are offline. Connect to the internet to finish setup.</Notice>}
              </div>
            )}

            <div className="mt-6 flex justify-between">
              <Button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || busy}>
                Back
              </Button>
              {step < 3 ? (
                <Button variant="primary" onClick={() => validate(step) && setStep(step + 1)} data-testid="onboarding-next">
                  Continue
                </Button>
              ) : (
                <Button variant="primary" busy={busy} disabled={busy} onClick={() => void finish()} data-testid="onboarding-finish">
                  Start {TRIAL_DAYS}-day free trial
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="pn-in w-full max-w-md rounded-2xl border border-line bg-surface p-7 text-center [&>svg]:mx-auto">{children}</div>
    </div>
  );
}

function Err({ children }: { children: ReactNode }) {
  return <span className="text-red-600 dark:text-red-400">{children}</span>;
}

function PriceField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label={label} hint={error && <Err>{error}</Err>}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted">₹</span>
        <input className={`${inputClass} pl-6`} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" />
      </div>
    </Field>
  );
}

function PrinterStep() {
  const [printers, setPrinters] = useState<PrinterSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useSelectedPrinter();
  const [testMsg, setTestMsg] = useState<{ tone: 'success' | 'warn' | 'error'; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const refresh = async () => {
    setError(null);
    try {
      setPrinters(unwrap(await api.printers.list()));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);

  const test = async () => {
    if (!selected || testing) return;
    setTesting(true);
    setTestMsg(null);
    try {
      const out = unwrap(await api.print.test({ printerName: selected, colorMode: 'color' }));
      if (out.type === 'attempt') setTestMsg({ tone: out.attempt.state === 'spooled' ? 'success' : out.attempt.state === 'uncertain' ? 'warn' : 'error', text: out.attempt.detail });
      else setTestMsg({ tone: 'warn', text: out.message });
    } catch (e) {
      setTestMsg({ tone: 'error', text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <p className="text-[13px] text-muted">Choose the printer for customer requests. PrintNex always prints to this printer and never switches on its own.</p>
      {error && <Notice tone="error">{error}</Notice>}
      {printers && printers.length === 0 && <Notice tone="warn">No printers found. Install one in Windows Settings, then refresh. You can also do this later.</Notice>}
      <div className="flex gap-2">
        <select className={inputClass} value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Printer">
          <option value="">Choose a printer…</option>
          {(printers ?? []).map((p) => (
            <option key={p.name} value={p.name}>
              {p.displayName}
              {p.isDefault ? ' (Windows default)' : ''}
            </option>
          ))}
        </select>
        <Button onClick={() => void refresh()} aria-label="Refresh printers">
          <RefreshCw className="size-3.5" />
        </Button>
      </div>
      <Button onClick={() => void test()} disabled={!selected || testing} busy={testing}>
        Print a test page (optional)
      </Button>
      {testMsg && <Notice tone={testMsg.tone}>{testMsg.text}</Notice>}
    </div>
  );
}
