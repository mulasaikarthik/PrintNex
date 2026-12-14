import { CheckCircle2, Clock3 } from 'lucide-react';
import { describeSubscription, formatDate, formatInr, MONTHLY_PRICE_INR, TRIAL_DAYS } from '@printnex/shared';
import { api, useLoad } from '../../lib/api';
import { Card, ComingLater, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

export function Subscription() {
  const { ctx, online } = useWorkspace();
  const sub = describeSubscription(ctx.subscription);
  const payments = useLoad(() => (ctx.shop.role === 'owner' ? api.revenue.payments() : Promise.resolve({ ok: true as const, data: [] })), [online]);
  const s = ctx.subscription;
  const trialPct =
    s?.trial_started_at && s.trial_ends_at && sub.state === 'trial'
      ? Math.min(100, Math.max(0, ((Date.now() - Date.parse(s.trial_started_at)) / (Date.parse(s.trial_ends_at) - Date.parse(s.trial_started_at))) * 100))
      : null;

  return (
    <ScreenBody>
      <PageHeader title="Subscription" subtitle={`PrintNex Standard: ${TRIAL_DAYS}-day free trial, then ₹${MONTHLY_PRICE_INR}/month per shop.`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Plan">
          <div className="flex items-start gap-3">
            {sub.hasService ? <CheckCircle2 className="size-5 text-success" /> : <Clock3 className="size-5 text-amber-600" />}
            <div>
              <p className="text-[15px] font-semibold" data-testid="subscription-title">
                {sub.title}
              </p>
              <p className="mt-0.5 text-[13px] text-muted">{sub.detail}</p>
            </div>
          </div>
          {trialPct !== null && (
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{ width: `${trialPct}%` }} />
            </div>
          )}
          <dl className="mt-4 grid grid-cols-[140px_1fr] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Price</dt>
            <dd>{formatInr(s?.price_paise ?? MONTHLY_PRICE_INR * 100)} / month</dd>
            {s?.trial_started_at && (
              <>
                <dt className="text-muted">Trial started</dt>
                <dd>{formatDate(s.trial_started_at)}</dd>
              </>
            )}
            {s?.trial_ends_at && (
              <>
                <dt className="text-muted">Trial ends</dt>
                <dd>{formatDate(s.trial_ends_at)}</dd>
              </>
            )}
            {s?.current_period_end && (
              <>
                <dt className="text-muted">Paid until</dt>
                <dd>{formatDate(s.current_period_end)}</dd>
              </>
            )}
          </dl>
          <div className="mt-4 flex items-center gap-2 text-[13px] text-muted">
            Online payment <ComingLater>Coming in a later update</ComingLater>
          </div>
        </Card>
        <Card title="Payments">
          {payments.error && <Notice tone="error">{payments.error}</Notice>}
          {payments.data?.length === 0 && <p className="text-[13px] text-muted">No payments yet.</p>}
          <ul className="divide-y divide-line">
            {payments.data?.map((p) => (
              <li key={p.id} className="flex justify-between py-2 text-[13px]">
                <span>{formatDate(p.paidAt ?? p.createdAt)}</span>
                <span className="text-muted">{p.status}</span>
                <span className="font-medium">{formatInr(p.amountPaise)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {!sub.hasService && (
        <div className="mt-4">
          <Notice tone="warn">Approving customer requests needs an active trial or subscription. Local printing in Document Preview keeps working.</Notice>
        </div>
      )}
    </ScreenBody>
  );
}
