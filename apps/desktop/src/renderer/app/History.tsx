import { ATTEMPT_STATE_LABEL, needsOperatorCheck, type AttemptState, type PrintAttempt } from '@printnex/shared';
import { Button } from './ui';

const BADGE: Record<AttemptState, string> = {
  preparing: 'bg-sky-100 text-sky-800',
  sending: 'bg-sky-100 text-sky-800',
  spooled: 'bg-indigo-100 text-indigo-800',
  failed: 'bg-red-100 text-red-800',
  uncertain: 'bg-amber-100 text-amber-900',
  confirmed_printed: 'bg-emerald-100 text-emerald-800',
  confirmed_not_printed: 'bg-slate-200 text-slate-800'
};

export function StateBadge({ state }: { state: AttemptState }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[state]}`}>{ATTEMPT_STATE_LABEL[state]}</span>;
}

export function History({
  attempts,
  onMark
}: {
  attempts: PrintAttempt[];
  onMark: (attempt: PrintAttempt, outcome: 'confirmed_printed' | 'confirmed_not_printed') => void;
}) {
  if (attempts.length === 0) return <p className="text-sm text-slate-500">No print attempts yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="history">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2 pr-3 font-medium">Time</th>
            <th className="py-2 pr-3 font-medium">Document</th>
            <th className="py-2 pr-3 font-medium">Printer</th>
            <th className="py-2 pr-3 font-medium">Pages × copies</th>
            <th className="py-2 pr-3 font-medium">Status</th>
            <th className="py-2 font-medium">Check printer</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 align-top">
          {attempts.slice(0, 50).map((a) => (
            <tr key={a.id} data-testid="history-row" data-state={a.state}>
              <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{new Date(a.createdAt).toLocaleString()}</td>
              <td className="max-w-56 truncate py-2 pr-3 text-slate-900" title={a.fileName}>
                {a.fileName}
              </td>
              <td className="max-w-48 truncate py-2 pr-3 text-slate-700" title={a.printerName}>
                {a.printerName}
              </td>
              <td className="py-2 pr-3 text-slate-700">
                {a.pageCount || '–'} × {a.options.copies}
              </td>
              <td className="py-2 pr-3">
                <StateBadge state={a.state} />
                <p className="mt-1 max-w-md text-xs text-slate-500">{a.detail}</p>
              </td>
              <td className="py-2">
                {needsOperatorCheck(a.state) ? (
                  <div className="flex gap-2">
                    <Button onClick={() => onMark(a, 'confirmed_printed')} className="!px-2 !py-1 text-xs">
                      Printed
                    </Button>
                    <Button onClick={() => onMark(a, 'confirmed_not_printed')} className="!px-2 !py-1 text-xs">
                      Not printed
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
