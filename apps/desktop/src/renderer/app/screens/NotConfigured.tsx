import { useState } from 'react';
import { CloudOff } from 'lucide-react';
import type { AppState } from '../../../common/api';
import { LogoMark } from '../Logo';
import { Button } from '../ui';
import { DocumentPreview } from './DocumentPreview';
import { Notice } from '../ui';

/**
 * Shown by development and test builds that have no Supabase settings.
 * Released builds are always configured. Only local printing is available.
 */
export function NotConfigured({ state }: { state: AppState }) {
  const [local, setLocal] = useState(false);
  if (local) {
    return (
      <div className="flex h-full flex-col">
        <DocumentPreview banner={<Notice tone="warn">Local printing only: this build is not connected to PrintNex cloud.</Notice>} />
      </div>
    );
  }
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="pn-in w-full max-w-md rounded-2xl border border-line bg-surface p-7 text-center">
        <LogoMark className="mx-auto size-10" />
        <CloudOff className="mx-auto mt-5 size-6 text-muted" aria-hidden />
        <h1 className="mt-2 text-base font-semibold">Not connected to PrintNex cloud</h1>
        <p className="mt-1.5 text-[13px] text-muted">
          This build has no cloud settings (PRINTNEX_SUPABASE_URL, PRINTNEX_SUPABASE_ANON_KEY, PRINTNEX_WEB_URL), so sign-in is not available. You
          can still test local printing.
        </p>
        <Button variant="primary" className="mt-5" onClick={() => setLocal(true)}>
          Open local printing
        </Button>
        <p className="mt-4 text-[11px] text-faint">Version {state.version}</p>
      </div>
    </div>
  );
}
