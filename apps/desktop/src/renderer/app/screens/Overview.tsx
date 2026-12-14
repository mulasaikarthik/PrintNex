import { AlertTriangle, ArrowRight, FileText, Inbox, Printer, QrCode } from 'lucide-react';
import { describeSubscription, formatInr, ATTEMPT_STATE_LABEL } from '@printnex/shared';
import { api, timeAgo, useLoad, useSelectedPrinter } from '../../lib/api';
import { StateBadge } from '../History';
import { Button, Card, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

export function Overview() {
  const { ctx, online, go } = useWorkspace();
  const [printerName] = useSelectedPrinter();
  const active = useLoad(() => api.jobs.list('active'), [online], 30_000);
  const today = useLoad(() => (ctx.shop.role === 'owner' ? api.revenue.summary(1) : Promise.resolve({ ok: true as const, data: [] })), [online]);
  const printers = useLoad(() => api.printers.list(), []);
  const attempts = useLoad(() => api.attempts.list(), []);
  const sub = describeSubscription(ctx.subscription);

  const waiting = active.data?.filter((j) => j.status === 'pending_approval').length;
  const check = active.data?.filter((j) => j.status === 'needs_check' || j.status === 'spooled').length;
  const ready = active.data?.filter((j) => j.status === 'approved').length;
  const todayRow = today.data?.[0];
  const printer = printers.data?.find((p) => p.name === printerName) ?? null;
  const needsCheckLocal = attempts.data?.filter((a) => a.state === 'uncertain').length ?? 0;

  return (
    <ScreenBody>
      <PageHeader title="Overview" subtitle={`${ctx.shop.name} · ${ctx.shop.city}`} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Waiting for approval" value={waiting} onClick={() => go('queue')} />
        <Stat label="Approved, to print" value={ready} onClick={() => go('queue')} />
        <Stat label="Check printer" value={check} onClick={() => go('queue')} warn={!!check} />
        <Stat
          label="Revenue today"
          value={ctx.shop.role !== 'owner' ? undefined : todayRow ? formatInr(todayRow.amountPaise) : today.data ? formatInr(0) : undefined}
          hint={todayRow ? `${todayRow.jobs} job${todayRow.jobs === 1 ? '' : 's'} completed` : 'From completed requests'}
        />
      </div>
      {active.error && (
        <div className="mt-3">
          <Notice tone={online ? 'error' : 'warn'}>{online ? active.error : 'Offline: request counts will update when the connection returns.'}</Notice>
        </div>
      )}
      {needsCheckLocal > 0 && (
        <div className="mt-3">
          <Notice tone="warn">
            {needsCheckLocal} print{needsCheckLocal === 1 ? ' has' : 's have'} an unknown outcome. Check the printer and mark them in Print History.
          </Notice>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card title="Recent prints on this PC" action={<Button variant="ghost" onClick={() => go('history')}>View all <ArrowRight className="size-3.5" /></Button>}>
          {attempts.data && attempts.data.length === 0 && <p className="text-[13px] text-muted">Nothing printed on this PC yet.</p>}
          <ul className="divide-y divide-line">
            {attempts.data?.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
                <span className="text-xs text-muted">{timeAgo(a.createdAt)}</span>
                <span title={ATTEMPT_STATE_LABEL[a.state]}>
                  <StateBadge state={a.state} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card title="Printer">
            <div className="flex items-center gap-3">
              <Printer className="size-5 text-navy" aria-hidden />
              <div className="min-w-0 flex-1 text-[13px]">
                {printerName ? (
                  <>
                    <p className="truncate font-medium">{printer?.displayName ?? printerName}</p>
                    <p className="text-xs text-muted">{printer ? (printer.status ?? 'Status not reported by Windows') : printers.data ? 'Not found on this PC' : 'Checking…'}</p>
                  </>
                ) : (
                  <p className="text-muted">No printer chosen</p>
                )}
              </div>
              <Button onClick={() => go('printers')}>Manage</Button>
            </div>
            {printerName && printers.data && !printer && (
              <div className="mt-3">
                <Notice tone="error">The chosen printer is not available. Printing is blocked until you choose another one.</Notice>
              </div>
            )}
          </Card>
          <Card title="Subscription">
            <p className="text-[13px] font-medium">{sub.title}</p>
            <p className="mt-0.5 text-xs text-muted">{sub.detail}</p>
          </Card>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => go('preview')} className="justify-start py-2">
              <FileText className="size-4" /> Print a file
            </Button>
            <Button onClick={() => go('qr')} className="justify-start py-2">
              <QrCode className="size-4" /> Shop QR
            </Button>
          </div>
        </div>
      </div>
    </ScreenBody>
  );
}

function Stat({ label, value, hint, onClick, warn }: { label: string; value: number | string | undefined; hint?: string; onClick?: () => void; warn?: boolean }) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {warn ? <AlertTriangle className="size-3.5 text-amber-600" /> : label.startsWith('Waiting') ? <Inbox className="size-3.5" /> : null}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value ?? '–'}</p>
      {hint && <p className="mt-0.5 text-[11px] text-faint">{hint}</p>}
    </>
  );
  const cls = 'rounded-xl border border-line bg-surface p-4 text-left';
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} transition-colors hover:border-brand/40`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
