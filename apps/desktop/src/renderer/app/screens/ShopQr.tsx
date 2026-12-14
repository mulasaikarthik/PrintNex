import { useState } from 'react';
import { Copy, Download, ExternalLink } from 'lucide-react';
import { api, unwrap, useLoad } from '../../lib/api';
import { Button, Card, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

export function ShopQrScreen() {
  const { ctx, online } = useWorkspace();
  const qr = useLoad(() => api.shop.getQr(), [online]);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const save = async () => {
    try {
      const path = unwrap(await api.shop.saveQrPng());
      if (path) setMessage({ tone: 'success', text: `Saved to ${path}. Open it and print it for your counter.` });
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
    }
  };
  const copy = async () => {
    if (!qr.data) return;
    try {
      await navigator.clipboard.writeText(qr.data.url);
      setMessage({ tone: 'success', text: 'Link copied.' });
    } catch {
      setMessage({ tone: 'error', text: 'Could not copy. Select the link and copy it with Ctrl+C.' });
    }
  };

  return (
    <ScreenBody>
      <PageHeader title="Shop QR" subtitle="Customers scan this code to reach your shop's page." />
      {qr.error && <Notice tone="error">{qr.error}</Notice>}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <div className="flex flex-col items-center text-center">
            <div className="w-full max-w-[240px] rounded-xl border border-line bg-white p-3">
              {qr.data ? (
                <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.data.svg)}`} alt={`QR code for ${qr.data.url}`} className="w-full" data-testid="shop-qr" />
              ) : (
                <div className="aspect-square animate-pulse rounded bg-surface-2" />
              )}
            </div>
            <p className="mt-3 text-sm font-semibold">{ctx.shop.name}</p>
            <p className="text-xs text-muted">Scan to send a print request</p>
          </div>
        </Card>
        <div className="space-y-3">
          <Card title="Link">
            <p className="select-all break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">{qr.data?.url ?? '…'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void save()} disabled={!qr.data}>
                <Download className="size-3.5" /> Save as PNG
              </Button>
              <Button onClick={() => void copy()} disabled={!qr.data}>
                <Copy className="size-3.5" /> Copy link
              </Button>
              {qr.data && (
                <Button onClick={() => window.open(qr.data!.url, '_blank')}>
                  <ExternalLink className="size-3.5" /> Open page
                </Button>
              )}
            </div>
          </Card>
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Notice tone="info">
            The QR page shows your shop name today. Customer uploads from it open in the next PrintNex update; until then, the page asks customers to hand
            documents to you. This code stays the same, so you can print it now.
          </Notice>
        </div>
      </div>
    </ScreenBody>
  );
}
