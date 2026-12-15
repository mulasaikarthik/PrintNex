import { useEffect, useState } from 'react';
import { CheckCircle2, Printer, RefreshCw } from 'lucide-react';
import type { PrinterSummary } from '../../../common/api';
import { api, unwrap, useLoad, useSelectedPrinter } from '../../lib/api';
import { Button, Card, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

export function Printers() {
  const { online } = useWorkspace();
  const printers = useLoad(() => api.printers.list(), []);
  const [selected, setSelected] = useSelectedPrinter();
  const [message, setMessage] = useState<{ tone: 'success' | 'warn' | 'error' | 'info'; text: string } | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  const choose = async (p: PrinterSummary) => {
    setSelected(p.name);
    setMessage({ tone: 'success', text: `${p.displayName} will be used for customer requests and walk-in prints on this PC.` });
    if (online) {
      const r = await api.printers.setShopPrinter(p.name);
      if (!r.ok) setMessage({ tone: 'warn', text: `Saved on this PC. ${r.error}` });
    }
  };

  // Keep the server's printer list current whenever this screen refreshes.
  useEffect(() => {
    if (printers.data && selected && online) void api.printers.setShopPrinter(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printers.data]);

  const test = async (p: PrinterSummary) => {
    if (testing) return;
    setTesting(p.name);
    setMessage({ tone: 'info', text: `Sending a test page to ${p.displayName}…` });
    try {
      const out = unwrap(await api.print.test({ printerName: p.name, colorMode: 'color' }));
      if (out.type === 'attempt') setMessage({ tone: out.attempt.state === 'spooled' ? 'success' : out.attempt.state === 'uncertain' ? 'warn' : 'error', text: out.attempt.detail });
      else setMessage({ tone: 'warn', text: out.message });
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
    } finally {
      setTesting(null);
    }
  };

  const missing = selected && printers.data && !printers.data.some((p) => p.name === selected);

  return (
    <ScreenBody>
      <PageHeader
        title="Printers"
        subtitle="Printers installed in Windows on this PC. PrintNex prints only to the printer you choose and never switches on its own."
        actions={
          <Button onClick={() => void printers.reload()} disabled={printers.loading}>
            <RefreshCw className={`size-3.5 ${printers.loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />
      <div className="space-y-3">
        {printers.error && <Notice tone="error">Could not list printers: {printers.error}</Notice>}
        {missing && <Notice tone="error">The chosen printer, &quot;{selected}&quot;, is not available. Choose another printer; printing is blocked until you do.</Notice>}
        {printers.data?.length === 0 && <Notice tone="warn">No printers found. Install a printer in Windows Settings &gt; Printers &amp; scanners, then press Refresh.</Notice>}
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Card>
          <ul className="-my-2 divide-y divide-line">
            {printers.data?.map((p) => {
              const isSel = p.name === selected;
              return (
                <li key={p.name} className="flex items-center gap-3 py-3">
                  <Printer className={`size-5 shrink-0 ${isSel ? 'text-brand' : 'text-faint'}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[13px] font-medium">
                      <span className="truncate">{p.displayName}</span>
                      {p.isDefault && <span className="rounded bg-surface-2 px-1.5 text-[11px] text-muted">Windows default</span>}
                      {isSel && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-success">
                          <CheckCircle2 className="size-3.5" /> In use
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {p.status ?? 'Status not reported by Windows'}
                      {p.description ? ` · ${p.description}` : ''}
                    </p>
                  </div>
                  <Button onClick={() => void test(p)} disabled={!!testing} busy={testing === p.name}>
                    Test page
                  </Button>
                  {!isSel && (
                    <Button variant="primary" onClick={() => void choose(p)}>
                      Use this printer
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <p className="text-xs text-muted">Two-sided printing works only if the printer supports it; otherwise Windows prints one-sided.</p>
      </div>
    </ScreenBody>
  );
}
