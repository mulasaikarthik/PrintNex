import { useEffect, useState } from 'react';
import { api, unwrap, useLoad } from '../../lib/api';
import { History, StateBadge } from '../History';
import { customerLabel, jobAmount, JobStatusBadge } from '../JobBits';
import { Card, Notice, PageHeader } from '../ui';
import { ScreenBody, useWorkspace } from '../Workspace';

export function HistoryScreen() {
  const { online } = useWorkspace();
  const [tab, setTab] = useState<'pc' | 'requests'>('pc');
  const attempts = useLoad(() => api.attempts.list(), []);
  const requests = useLoad(() => api.jobs.list('history'), [online, tab]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => api.attempts.onChange(() => void attempts.reload()), [attempts.reload]);

  return (
    <ScreenBody>
      <PageHeader title="Print History" subtitle="Every print attempt on this PC, and closed customer requests for your shop." />
      <div className="mb-3 flex rounded-lg bg-surface-2 p-0.5 text-xs font-medium" role="tablist" style={{ width: 'fit-content' }}>
        {(
          [
            ['pc', 'This PC'],
            ['requests', 'Customer requests']
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-md px-3 py-1 ${tab === id ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}>
            {label}
          </button>
        ))}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {tab === 'pc' ? (
        <Card>
          <p className="mb-3 text-xs text-muted">
            <StateBadge state="spooled" /> means Windows accepted the job. It does not prove paper came out. After checking the printer, mark the result.
          </p>
          <History
            attempts={attempts.data ?? []}
            onMark={(a, outcome) =>
              void api.attempts.mark({ attemptId: a.id, outcome }).then((r) => {
                try {
                  unwrap(r);
                } catch (e) {
                  setError((e as Error).message);
                }
              })
            }
          />
        </Card>
      ) : (
        <Card>
          {requests.error && <Notice tone="error">{requests.error}</Notice>}
          {requests.data?.length === 0 && <p className="text-[13px] text-muted">No closed requests yet.</p>}
          {!!requests.data?.length && (
            <table className="w-full text-left text-[13px]">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Customer</th>
                  <th className="py-2 pr-3 font-medium">File</th>
                  <th className="py-2 pr-3 font-medium">Amount</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {requests.data.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 pr-3 text-muted">{j.job_number}</td>
                    <td className="py-2 pr-3">{customerLabel(j)}</td>
                    <td className="max-w-56 truncate py-2 pr-3">{j.file?.original_name ?? '–'}</td>
                    <td className="py-2 pr-3">{jobAmount(j)}</td>
                    <td className="py-2 pr-3">
                      <JobStatusBadge status={j.status} />
                    </td>
                    <td className="py-2 text-muted">{new Date(j.completed_at ?? j.updated_at).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </ScreenBody>
  );
}
