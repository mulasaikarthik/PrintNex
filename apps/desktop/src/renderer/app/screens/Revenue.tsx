import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { formatInr } from '@printnex/shared';
import type { RevenueDay } from '../../../common/api';
import { api, useLoad } from '../../lib/api';
import { Card, EmptyState, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

const RANGES = [7, 30, 90] as const;

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Revenue() {
  const { online } = useWorkspace();
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const data = useLoad(() => api.revenue.summary(days), [days, online]);

  // Fill missing days with zero so the time axis is honest.
  const series = useMemo(() => {
    const byDay = new Map((data.data ?? []).map((d) => [d.day, d]));
    const out: RevenueDay[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = isoDay(d);
      out.push(byDay.get(key) ?? { day: key, jobs: 0, pages: 0, amountPaise: 0 });
    }
    return out;
  }, [data.data, days]);
  const total = series.reduce((s, d) => ({ amount: s.amount + d.amountPaise, jobs: s.jobs + d.jobs, pages: s.pages + d.pages }), { amount: 0, jobs: 0, pages: 0 });
  const max = Math.max(...series.map((d) => d.amountPaise), 1);

  return (
    <ScreenBody>
      <PageHeader
        title="Revenue"
        subtitle="From customer requests marked as printed, at your prices. Walk-in prints from Document Preview are not counted."
        actions={
          <div className="flex rounded-lg bg-surface-2 p-0.5 text-xs font-medium" role="tablist" aria-label="Period">
            {RANGES.map((r) => (
              <button key={r} role="tab" aria-selected={days === r} onClick={() => setDays(r)} className={`rounded-md px-3 py-1 ${days === r ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
                {r} days
              </button>
            ))}
          </div>
        }
      />
      {data.error && <Notice tone="error">{data.error}</Notice>}
      <div className="grid grid-cols-3 gap-3">
        <Tile label={`Revenue, last ${days} days`} value={data.data ? formatInr(total.amount) : '–'} />
        <Tile label="Completed requests" value={data.data ? String(total.jobs) : '–'} />
        <Tile label="Pages printed" value={data.data ? String(total.pages) : '–'} />
      </div>
      <Card className="mt-4" title="Daily revenue">
        {data.data && total.jobs === 0 ? (
          <EmptyState icon={<BarChart3 className="size-5" />} title="No completed requests in this period">
            Revenue appears here when customer requests are printed and confirmed.
          </EmptyState>
        ) : (
          <>
            <div className="flex h-44 items-end gap-[2px] border-b border-line" role="img" aria-label={`Daily revenue for the last ${days} days`}>
              {series.map((d) => (
                <div key={d.day} className="group relative flex h-full flex-1 items-end">
                  <div className="w-full rounded-t-[4px] bg-brand transition-opacity group-hover:opacity-80" style={{ height: `${(d.amountPaise / max) * 100}%`, minHeight: d.amountPaise ? 2 : 0 }} />
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-[11px] shadow-md group-hover:block">
                    <p className="font-semibold">{new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
                    <p className="text-muted">
                      {formatInr(d.amountPaise)} · {d.jobs} request{d.jobs === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-faint">
              <span>{new Date(series[0]!.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
              <span>Today</span>
            </div>
            <details className="mt-3 text-[13px]">
              <summary className="cursor-pointer text-xs text-muted">Show as table</summary>
              <table className="mt-2 w-full text-left">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1 font-medium">Day</th>
                    <th className="py-1 font-medium">Requests</th>
                    <th className="py-1 font-medium">Pages</th>
                    <th className="py-1 font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {series.filter((d) => d.jobs > 0).map((d) => (
                    <tr key={d.day}>
                      <td className="py-1">{d.day}</td>
                      <td className="py-1">{d.jobs}</td>
                      <td className="py-1">{d.pages}</td>
                      <td className="py-1">{formatInr(d.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </Card>
    </ScreenBody>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}
