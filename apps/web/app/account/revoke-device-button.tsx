'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function RevokeDeviceButton({ shopId, deviceId }: { shopId: string; deviceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const revoke = async () => {
    if (!confirm('Remove this PC? It will stop receiving print requests until you sign in on it again.')) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/shops/${shopId}/devices/${deviceId}/revoke`, { method: 'POST' });
    setBusy(false);
    if (!res.ok) {
      setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Could not remove the PC.');
      return;
    }
    router.refresh();
  };
  return (
    <div className="text-right">
      <button onClick={revoke} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
        {busy ? 'Removing…' : 'Remove'}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
