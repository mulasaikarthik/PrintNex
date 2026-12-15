import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { emailSchema, signInSchema } from '@printnex/shared';
import type { AppState, AuthState } from '../../../common/api';
import { api, unwrap } from '../../lib/api';
import { LogoMark } from '../Logo';
import { Button, Field, Notice, inputClass } from '../ui';

export function Login({ state, onSignedIn }: { state: AppState; onSignedIn: (auth: AuthState) => void }) {
  const [mode, setMode] = useState<'signin' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const offline = state.connectivity === 'offline';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);
    if (mode === 'signin') {
      const parsed = signInSchema.safeParse({ email, password });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check your details.');
      setBusy(true);
      try {
        onSignedIn(unwrap(await api.auth.signIn(parsed.data)));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    } else {
      const parsed = emailSchema.safeParse(email);
      if (!parsed.success) return setError('Enter a valid email address.');
      setBusy(true);
      try {
        unwrap(await api.auth.requestPasswordReset({ email: parsed.data }));
        setInfo(`If ${parsed.data} has a PrintNex account, we sent it a link to choose a new password. Open it in your browser, then sign in here.`);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <div className="grid h-full grid-cols-1 md:grid-cols-[1fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-[#163D79] p-10 text-white md:flex">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-8" />
          <span className="text-base font-semibold">PrintNex</span>
        </div>
        <div>
          <h2 className="max-w-sm text-2xl font-semibold leading-snug">Customer print requests, approved and printed from this PC.</h2>
          <ul className="mt-6 space-y-3 text-[13px] text-white/80">
            <li className="flex gap-2">
              <ShieldCheck className="size-4 shrink-0" aria-hidden /> Nothing prints until you approve it.
            </li>
            <li className="flex gap-2">
              <Lock className="size-4 shrink-0" aria-hidden /> Your sign-in is stored with Windows data protection.
            </li>
          </ul>
        </div>
        <p className="text-[11px] text-white/50">Version {state.version}</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="pn-in w-full max-w-sm" noValidate>
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-xl font-semibold tracking-tight">{mode === 'signin' ? 'Sign in' : 'Reset password'}</h1>
            <span className={`flex items-center gap-1.5 text-xs ${offline ? 'text-amber-600' : 'text-muted'}`} data-testid="login-connectivity">
              {offline ? <WifiOff className="size-3.5" /> : <Wifi className="size-3.5" />}
              {offline ? 'Offline' : state.connectivity === 'online' ? 'Online' : 'Connecting…'}
            </span>
          </div>
          <div className="space-y-3.5">
            {error && <Notice tone="error">{error}</Notice>}
            {info && <Notice tone="success">{info}</Notice>}
            {offline && <Notice tone="warn">No internet connection. Sign-in needs the internet.</Notice>}
            <Field label="Email">
              <input className={`${inputClass} py-2`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </Field>
            {mode === 'signin' && (
              <Field label="Password">
                <div className="relative">
                  <input
                    className={`${inputClass} py-2 pr-10`}
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-faint hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </Field>
            )}
            <Button type="submit" variant="primary" className="w-full py-2" busy={busy} disabled={busy}>
              {mode === 'signin' ? 'Sign in' : 'Send reset link'}
            </Button>
          </div>
          <div className="mt-5 flex items-center justify-between text-[13px]">
            <button type="button" className="font-medium text-brand hover:underline" onClick={() => { setMode(mode === 'signin' ? 'reset' : 'signin'); setError(null); setInfo(null); }}>
              {mode === 'signin' ? 'Forgot password?' : 'Back to sign in'}
            </button>
            <button type="button" className="text-muted hover:text-ink" onClick={() => void api.app.openWebsite('/signup')}>
              Create an account
            </button>
          </div>
          {!state.auth.persistent && (
            <p className="mt-6 text-[11px] text-faint">Secure storage is not available on this PC, so you will need to sign in each time PrintNex starts.</p>
          )}
        </form>
      </main>
    </div>
  );
}
