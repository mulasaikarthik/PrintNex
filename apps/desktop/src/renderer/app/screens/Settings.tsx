import { useState, type ReactNode } from 'react';
import { ExternalLink, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { INDIAN_STATES, rupeesToPaise, shopDetailsSchema, type ShopDetails } from '@printnex/shared';
import type { AppState } from '../../../common/api';
import { api, unwrap } from '../../lib/api';
import { Button, Card, Field, Notice, PageHeader, inputClass } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

type Msg = { tone: 'success' | 'error'; text: string } | null;

export function Settings() {
  const { state, setState, ctx, reloadShop, signOut } = useWorkspace();
  const owner = ctx.shop.role === 'owner';
  const [msg, setMsg] = useState<Msg>(null);

  const updateSettings = async (patch: Partial<AppState['settings']>) => {
    try {
      const settings = unwrap(await api.settings.update(patch));
      setState((s) => (s ? { ...s, settings } : s));
    } catch (e) {
      setMsg({ tone: 'error', text: (e as Error).message });
    }
  };

  return (
    <ScreenBody>
      <PageHeader title="Settings" />
      {msg && (
        <div className="mb-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card title="Appearance">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
            {(
              [
                ['system', 'System', Monitor],
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon]
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                role="radio"
                aria-checked={state.settings.theme === id}
                onClick={() => void updateSettings({ theme: id })}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] transition-colors ${state.settings.theme === id ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line-strong hover:bg-surface-2'}`}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        </Card>

        <Card title="Startup and tray">
          <Toggle
            label="Launch PrintNex when Windows starts"
            hint={state.canLaunchAtStartup ? 'Starts in the notification area so requests keep arriving.' : 'Available on Windows only.'}
            checked={state.settings.launchAtStartup}
            disabled={!state.canLaunchAtStartup}
            onChange={(v) => void updateSettings({ launchAtStartup: v })}
          />
          <Toggle
            label="Keep running in the notification area when closed"
            hint="Use the tray icon to open PrintNex or quit."
            checked={state.settings.closeToTray}
            onChange={(v) => void updateSettings({ closeToTray: v })}
          />
        </Card>

        <ShopDetailsCard owner={owner} onSaved={(t) => { setMsg({ tone: 'success', text: t }); void reloadShop(); }} onError={(t) => setMsg({ tone: 'error', text: t })} />
        <PricingCard owner={owner} onSaved={(t) => { setMsg({ tone: 'success', text: t }); void reloadShop(); }} onError={(t) => setMsg({ tone: 'error', text: t })} />

        <Card title="This PC">
          <dl className="grid grid-cols-[150px_1fr] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Printing PC</dt>
            <dd>{ctx.device.state === 'registered' ? ctx.device.name : 'Not registered'}</dd>
            <dt className="text-muted">App version</dt>
            <dd>{state.version}</dd>
            <dt className="text-muted">Sign-in storage</dt>
            <dd>{state.auth.persistent ? 'Encrypted with Windows data protection' : 'Memory only (sign in at each start)'}</dd>
          </dl>
        </Card>

        <Card title="Account">
          <p className="text-[13px]">{state.auth.status === 'signed_in' ? state.auth.user.email : ''}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void api.app.openWebsite('/forgot-password')}>
              <ExternalLink className="size-3.5" /> Change password
            </Button>
            <Button onClick={() => void api.app.openWebsite('/account')}>
              <ExternalLink className="size-3.5" /> Manage account online
            </Button>
            <Button variant="danger" onClick={signOut}>
              <LogOut className="size-3.5" /> Sign out
            </Button>
          </div>
        </Card>
      </div>
    </ScreenBody>
  );
}

function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-2 ${disabled ? 'opacity-60' : ''}`}>
      <span>
        <span className="block text-[13px] font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-brand' : 'bg-line-strong'}`}
      >
        <span className={`absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
      </button>
    </label>
  );
}

function ShopDetailsCard({ owner, onSaved, onError }: { owner: boolean; onSaved: (t: string) => void; onError: (t: string) => void }) {
  const { ctx } = useWorkspace();
  const s = ctx.shop;
  const [form, setForm] = useState<ShopDetails>({ name: s.name, phone: s.phone, addressLine: s.addressLine, city: s.city, state: s.state as ShopDetails['state'], pincode: s.pincode });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ShopDetails) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const save = async () => {
    const parsed = shopDetailsSchema.safeParse(form);
    if (!parsed.success) return onError(parsed.error.issues[0]?.message ?? 'Check the shop details.');
    setBusy(true);
    try {
      unwrap(await api.shop.updateDetails(parsed.data));
      onSaved('Shop details saved.');
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toggleAccepting = async () => {
    try {
      unwrap(await api.shop.setAcceptingJobs(!s.isAcceptingJobs));
      onSaved(s.isAcceptingJobs ? 'Your shop page now says you are not taking requests.' : 'Your shop is taking requests again.');
    } catch (e) {
      onError((e as Error).message);
    }
  };
  return (
    <Card title="Shop details">
      <fieldset disabled={!owner} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Shop name">
            <input className={inputClass} value={form.name} onChange={set('name')} />
          </Field>
        </div>
        <Field label="Phone">
          <input className={inputClass} value={form.phone} onChange={set('phone')} />
        </Field>
        <Field label="PIN code">
          <input className={inputClass} value={form.pincode} onChange={set('pincode')} maxLength={6} />
        </Field>
        <div className="col-span-2">
          <Field label="Address">
            <input className={inputClass} value={form.addressLine} onChange={set('addressLine')} />
          </Field>
        </div>
        <Field label="City">
          <input className={inputClass} value={form.city} onChange={set('city')} />
        </Field>
        <Field label="State">
          <select className={inputClass} value={form.state} onChange={set('state')}>
            {INDIAN_STATES.map((st) => (
              <option key={st}>{st}</option>
            ))}
          </select>
        </Field>
      </fieldset>
      {owner ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Toggle label="Taking customer requests" checked={s.isAcceptingJobs} onChange={() => void toggleAccepting()} />
          <Button variant="primary" onClick={() => void save()} busy={busy} disabled={busy}>
            Save details
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">Only the shop owner can change these.</p>
      )}
    </Card>
  );
}

function PricingCard({ owner, onSaved, onError }: { owner: boolean; onSaved: (t: string) => void; onError: (t: string) => void }) {
  const { ctx } = useWorkspace();
  const price = (mode: 'grayscale' | 'color') => ctx.pricing.find((p) => p.colorMode === mode && !p.twoSided)?.pricePerPagePaise ?? 0;
  const [bw, setBw] = useState(String(price('grayscale') / 100));
  const [color, setColor] = useState(String(price('color') / 100));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const ok = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) <= 1000;
    if (!ok(bw) || !ok(color)) return onError('Enter prices between ₹0 and ₹1000, like 2 or 2.50.');
    setBusy(true);
    try {
      unwrap(await api.shop.updatePricing({ bwPricePaise: rupeesToPaise(Number(bw)), colorPricePaise: rupeesToPaise(Number(color)) }));
      onSaved('Prices saved. New requests use the new prices.');
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Prices per A4 page">
      <fieldset disabled={!owner} className="grid grid-cols-2 gap-3">
        {(
          [
            ['Black & white', bw, setBw],
            ['Colour', color, setColor]
          ] as const
        ).map(([label, value, setter]) => (
          <Field key={label} label={label}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted">₹</span>
              <input className={`${inputClass} pl-6`} value={value} onChange={(e) => setter(e.target.value)} inputMode="decimal" />
            </div>
          </Field>
        ))}
      </fieldset>
      <p className="mt-2 text-xs text-muted">Two-sided pages use the same price per printed side.</p>
      {owner && (
        <Button variant="primary" className="mt-3" onClick={() => void save()} busy={busy} disabled={busy}>
          Save prices
        </Button>
      )}
    </Card>
  );
}
