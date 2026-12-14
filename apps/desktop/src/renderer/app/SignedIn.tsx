import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import type { AppState, ShopContext } from '../../common/api';
import { api, unwrap } from '../lib/api';
import { DeviceSetup } from './screens/DeviceSetup';
import { Onboarding } from './screens/Onboarding';
import { Button, Notice } from './ui';
import { Workspace } from './Workspace';

export type ShopReady = Extract<ShopContext, { hasShop: true }>;

/** Signed in: load the shop, run onboarding or device setup, then the workspace. */
export function SignedIn({ state, setState }: { state: AppState; setState: Dispatch<SetStateAction<AppState | null>> }) {
  const [ctx, setCtx] = useState<ShopContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      let next = unwrap(await api.shop.getContext());
      // A shop with no device yet: register this PC automatically when no other PC is active.
      if (next.hasShop && next.device.state === 'unregistered' && next.shop.role === 'owner') {
        const device = unwrap(await api.shop.registerDevice({ replace: false }));
        next = { ...next, device };
      }
      setCtx(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    return api.app.onEvent((event) => {
      if (event.type === 'device-revoked') void load();
    });
  }, [load]);

  // Retry automatically when the connection comes back.
  useEffect(() => {
    if (state.connectivity === 'online' && error) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.connectivity]);

  const signOut = async () => {
    const auth = unwrap(await api.auth.signOut());
    setState((s) => (s ? { ...s, auth } : s));
  };

  if (error && !ctx) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <Notice tone="error">{error}</Notice>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void load()}>
              Try again
            </Button>
            <Button onClick={() => void signOut()}>
              <LogOut className="size-3.5" /> Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }
  if (!ctx) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[13px] text-muted">
        <Loader2 className="size-4 animate-spin" /> Loading your shop…
      </div>
    );
  }
  if (!ctx.hasShop) return <Onboarding state={state} onDone={() => void load()} onSignOut={() => void signOut()} />;
  if (ctx.device.state !== 'registered') return <DeviceSetup ctx={ctx} onDone={(device) => setCtx({ ...ctx, device })} onSignOut={() => void signOut()} />;
  return <Workspace state={state} setState={setState} ctx={ctx} reloadShop={load} onSignOut={() => void signOut()} />;
}
