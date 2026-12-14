import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, FileText, Inbox, Phone, Printer, RefreshCw, X } from 'lucide-react';
import { FILE_KIND_LABEL, needsOperatorCheck, parsePageRange, type FileKind } from '@printnex/shared';
import type { OpenedJob, PrintOutcome, QueueJob } from '../../../common/api';
import { api, timeAgo, unwrap, useLoad, useSelectedPrinter } from '../../lib/api';
import { loadPreview, releasePreview, type LoadedPreview } from '../../lib/preview';
import { StateBadge } from '../History';
import { customerLabel, jobAmount, jobSummary, JobStatusBadge } from '../JobBits';
import { Preview } from '../Preview';
import { Button, EmptyState, Notice, formatBytes, inputClass } from '../ui';
import { useWorkspace } from '../Workspace';

type Message = { tone: 'info' | 'warn' | 'error' | 'success'; text: string } | null;

export function Queue() {
  const { online, go } = useWorkspace();
  const [scope, setScope] = useState<'active' | 'history'>('active');
  const jobs = useLoad(() => api.jobs.list(scope), [scope, online], 20_000);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = jobs.data?.find((j) => j.id === selectedId) ?? null;

  useEffect(() => api.attempts.onChange(() => void jobs.reload()), [jobs.reload]);

  return (
    <div className="grid h-full grid-cols-[minmax(300px,380px)_1fr]">
      <section className="flex min-h-0 flex-col border-r border-line bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex rounded-lg bg-surface-2 p-0.5 text-xs font-medium" role="tablist">
            {(['active', 'history'] as const).map((s) => (
              <button
                key={s}
                role="tab"
                aria-selected={scope === s}
                onClick={() => {
                  setScope(s);
                  setSelectedId(null);
                }}
                className={`rounded-md px-3 py-1 transition-colors ${scope === s ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
              >
                {s === 'active' ? 'Active' : 'Completed'}
              </button>
            ))}
          </div>
          <Button variant="ghost" onClick={() => void jobs.reload()} disabled={jobs.loading} aria-label="Refresh">
            <RefreshCw className={`size-3.5 ${jobs.loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {jobs.error && (
            <div className="p-3">
              <Notice tone="error">{jobs.error}</Notice>
            </div>
          )}
          {jobs.data && jobs.data.length === 0 && (
            <EmptyState icon={<Inbox className="size-5" />} title={scope === 'active' ? 'No print requests waiting' : 'No completed requests yet'}>
              Requests from customers who scan your shop QR code appear here. Customer uploads open in the next PrintNex update.
            </EmptyState>
          )}
          <ul className="divide-y divide-line">
            {jobs.data?.map((job) => (
              <li key={job.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(job.id)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${selectedId === job.id ? 'bg-brand-soft' : 'hover:bg-surface-2'}`}
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-xs font-bold text-navy">#{job.job_number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium">{job.file?.original_name ?? 'No file'}</span>
                      <span className="shrink-0 text-xs text-muted">{timeAgo(job.created_at)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {customerLabel(job)} · {jobSummary(job)}
                    </span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <JobStatusBadge status={job.status} />
                      <span className="text-xs font-semibold">{jobAmount(job)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="min-h-0 overflow-y-auto">
        {selected ? (
          <JobDetail key={selected.id} job={selected} onChanged={() => void jobs.reload()} goPrinters={() => go('printers')} />
        ) : (
          <EmptyState icon={<FileText className="size-5" />} title="Select a request">
            Review the file and settings, approve it, then print.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

function JobDetail({ job, onChanged, goPrinters }: { job: QueueJob; onChanged: () => void; goPrinters: () => void }) {
  const [printerName] = useSelectedPrinter();
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [message, setMessage] = useState<Message>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [opened, setOpened] = useState<OpenedJob | null>(null);
  const [preview, setPreview] = useState<LoadedPreview | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const openedRef = useRef<{ fileId: string; preview: LoadedPreview | null } | null>(null);

  const release = useCallback(() => {
    const o = openedRef.current;
    if (!o) return;
    releasePreview(o.preview);
    void api.files.remove(o.fileId);
    openedRef.current = null;
  }, []);
  useEffect(() => release, [release]);

  const run = async (label: string, fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const approve = () =>
    run('approve', async () => {
      unwrap(await api.jobs.approve(job.id));
      setMessage({ tone: 'success', text: 'Approved. Preview it and print when ready.' });
      onChanged();
    });

  const reject = () =>
    run('reject', async () => {
      unwrap(await api.jobs.reject({ jobId: job.id, reason }));
      setRejecting(false);
      onChanged();
    });

  const open = () =>
    run('open', async () => {
      release();
      const o = unwrap(await api.jobs.open(job.id));
      openedRef.current = { fileId: o.file.fileId, preview: null };
      const p = await loadPreview(o.file.fileId, o.file.kind as FileKind);
      openedRef.current.preview = p;
      setOpened(o);
      setPreview(p);
      setMessage(null);
    });

  const report = (outcome: PrintOutcome) => {
    if (outcome.type === 'busy') return setMessage({ tone: 'warn', text: outcome.message });
    if (outcome.type === 'needs_confirmation') return setConfirm(outcome.message);
    const a = outcome.attempt;
    setMessage({ tone: a.state === 'spooled' ? 'success' : a.state === 'uncertain' ? 'warn' : 'error', text: a.detail });
  };

  const print = (confirmReprint = false) =>
    run('print', async () => {
      if (!opened || !printerName) return;
      setMessage({ tone: 'info', text: 'Preparing pages and sending to the printer…' });
      report(unwrap(await api.jobs.print({ jobId: job.id, fileId: opened.file.fileId, printerName, ...(confirmReprint ? { confirmReprint: true } : {}) })));
      onChanged();
    });

  const mark = (outcome: 'confirmed_printed' | 'confirmed_not_printed') =>
    run('mark', async () => {
      if (!job.local) return;
      unwrap(await api.attempts.mark({ attemptId: job.local.attemptId, outcome }));
      setMessage({ tone: 'success', text: outcome === 'confirmed_printed' ? 'Marked as printed.' : 'Marked as not printed. You can print it again.' });
      onChanged();
    });

  const printable = job.status === 'approved' || job.status === 'spooled' || job.status === 'needs_check';
  const range = opened && preview ? parsePageRange(opened.options.pageRange, preview.pageSizes.length) : null;

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold">Request #{job.job_number}</h1>
            <JobStatusBadge status={job.status} />
          </div>
          <p className="mt-0.5 flex items-center gap-3 text-[13px] text-muted">
            <span>{customerLabel(job)}</span>
            {job.customer_phone && (
              <span className="flex items-center gap-1">
                <Phone className="size-3" /> {job.customer_phone}
              </span>
            )}
            <span>{new Date(job.created_at).toLocaleString('en-IN')}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold">{jobAmount(job)}</p>
          <p className="text-xs text-muted">at your prices</p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl border border-line bg-surface p-4 text-[13px] md:grid-cols-4">
        <Item label="File" value={job.file ? job.file.original_name : 'No file'} />
        <Item label="Size" value={job.file ? `${formatBytes(job.file.size_bytes)}${job.file.page_count ? ` · ${job.file.page_count} pages` : ''}` : '–'} />
        <Item label="Pages" value={job.page_range || 'All'} />
        <Item label="Copies" value={String(job.copies)} />
        <Item label="Colour" value={job.color_mode === 'color' ? 'Colour' : 'Black & white'} />
        <Item label="Sides" value={job.duplex === 'simplex' ? 'One-sided' : job.duplex === 'longEdge' ? 'Two-sided (long edge)' : 'Two-sided (short edge)'} />
        <Item label="Paper" value={`${job.paper_size}, ${job.scaling === 'fit' ? 'fit to page' : 'actual size'}`} />
        <Item label="On this PC" value={job.local ? <StateBadge state={job.local.state} /> : 'Not printed here yet'} />
      </dl>
      {job.customer_note && <Notice tone="info">Customer note: {job.customer_note}</Notice>}
      {job.last_error && job.status === 'approved' && <Notice tone="warn">Last attempt: {job.last_error}</Notice>}
      {job.rejected_reason && <Notice tone="warn">Rejected: {job.rejected_reason}</Notice>}

      <div className="flex flex-wrap items-center gap-2">
        {job.status === 'pending_approval' && (
          <>
            <Button variant="primary" onClick={() => void approve()} busy={busy === 'approve'} disabled={!!busy}>
              <Check className="size-3.5" /> Approve
            </Button>
            <Button variant="danger" onClick={() => setRejecting((r) => !r)} disabled={!!busy}>
              <X className="size-3.5" /> Reject
            </Button>
          </>
        )}
        {(job.status === 'pending_approval' || printable) && job.file && (
          <Button onClick={() => void open()} busy={busy === 'open'} disabled={!!busy}>
            <FileText className="size-3.5" /> {opened ? 'Reload file' : 'Preview file'}
          </Button>
        )}
        {printable && opened && (
          <Button variant="primary" onClick={() => void print()} busy={busy === 'print'} disabled={!!busy || !printerName || !range?.ok} data-testid="job-print">
            <Printer className="size-3.5" /> Print{range?.ok ? ` ${range.pages.length} page${range.pages.length === 1 ? '' : 's'}` : ''}
            {opened.options.copies > 1 ? ` × ${opened.options.copies}` : ''}
          </Button>
        )}
        {printable && !printerName && (
          <span className="text-xs text-muted">
            No printer chosen.{' '}
            <button className="font-medium text-brand hover:underline" onClick={goPrinters}>
              Choose one
            </button>
          </span>
        )}
        {printerName && printable && <span className="text-xs text-muted">Printer: {printerName}</span>}
      </div>

      {job.local && needsOperatorCheck(job.local.state) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/70 bg-warn-soft px-4 py-3 text-[13px]">
          <span className="flex-1">
            {job.local.state === 'uncertain'
              ? 'PrintNex could not confirm this print. Check the printer before printing again.'
              : 'Windows accepted the job. Check the printer and confirm the pages came out.'}
          </span>
          <Button variant="success" onClick={() => void mark('confirmed_printed')} disabled={!!busy}>
            Printed
          </Button>
          <Button onClick={() => void mark('confirmed_not_printed')} disabled={!!busy}>
            Not printed
          </Button>
        </div>
      )}

      {rejecting && (
        <div className="space-y-2 rounded-xl border border-line bg-surface p-4">
          <label className="block text-xs font-medium text-muted" htmlFor="reject-reason">
            Reason (optional, shown to the customer later)
          </label>
          <input id="reject-reason" className={inputClass} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. File is password protected" />
          <div className="flex gap-2">
            <Button variant="danger" onClick={() => void reject()} busy={busy === 'reject'} disabled={!!busy}>
              Reject request
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {range && !range.ok && <Notice tone="error">The requested pages do not fit this file: {range.error}</Notice>}

      {opened && preview && (
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="mb-3 text-xs text-muted">
            {FILE_KIND_LABEL[opened.file.kind]} · {preview.pageSizes.length} page{preview.pageSizes.length === 1 ? '' : 's'} · highlighted pages will print
          </p>
          <Preview pdf={preview.pdf} imageUrl={preview.imageUrl} pageSizes={preview.pageSizes} selected={range?.ok ? new Set(range.pages) : null} grayscale={opened.options.colorMode === 'grayscale'} />
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-6" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold">Print this request again?</h3>
            <p className="mt-2 text-[13px] text-muted">{confirm}</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirm(null);
                  void print(true);
                }}
              >
                Print again
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Item({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 truncate font-medium">{value}</dd>
    </div>
  );
}
