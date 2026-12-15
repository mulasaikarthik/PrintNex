import { useState } from 'react';
import { Laptop, LogOut } from 'lucide-react';
import type { DeviceState } from '../../../common/api';
import { api, timeAgo, unwrap } from '../../lib/api';
import type { ShopReady } from '../SignedIn';
import { Button, Notice } from '../ui';

/** One printing PC per shop: ask before moving printing to this PC. */
export function DeviceSetup({ ctx, onDone, onSignOut }: { ctx: ShopReady; onDone: (d: DeviceState) => void; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const device = ctx.device;
  const register = async (replace: boolean) => {
    setBusy(true);
    setError(null);
    try {
      onDone(unwrap(await api.shop.registerDevice({ replace })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="pn-in w-full max-w-md rounded-2xl border border-line bg-surface p-6">
        <Laptop className="size-7 text-brand" aria-hidden />
        <h1 className="mt-3 text-base font-semibold">Use this PC for printing?</h1>
        {device.state === 'conflict' ? (
          <p className="mt-1.5 text-[13px] text-muted">
            {ctx.shop.name} prints customer requests on <strong className="text-ink">{device.activeName}</strong> (last online {timeAgo(device.lastSeenAt)}).
            Your plan includes one printing PC. Moving printing here stops requests on the other PC.
          </p>
        ) : (
          <p className="mt-1.5 text-[13px] text-muted">Only the shop owner can register a printing PC. Ask the owner to sign in on this PC.</p>
        )}
        {error && (
          <div className="mt-4">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          {device.state === 'conflict' && ctx.shop.role === 'owner' && (
            <Button variant="primary" busy={busy} disabled={busy} onClick={() => void register(true)}>
              Move printing to this PC
            </Button>
          )}
          <Button onClick={onSignOut}>
            <LogOut className="size-3.5" /> Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
