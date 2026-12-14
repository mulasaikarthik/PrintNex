import { JOB_STATUS_LABEL, formatInr, type PrintJobStatus } from '@printnex/shared';
import type { QueueJob } from '../../common/api';

const TONE: Record<PrintJobStatus, string> = {
  pending_approval: 'bg-brand-soft text-brand',
  approved: 'bg-brand-soft text-navy',
  spooled: 'bg-brand-soft text-navy',
  needs_check: 'bg-warn-soft text-amber-800 dark:text-amber-300',
  completed: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-red-700 dark:text-red-300',
  cancelled: 'bg-surface-2 text-muted'
};

export function JobStatusBadge({ status }: { status: PrintJobStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[status]}`}>{JOB_STATUS_LABEL[status]}</span>;
}

export function jobSummary(job: QueueJob): string {
  const pages = job.page_range ? `pages ${job.page_range}` : job.page_count ? `${job.page_count} page${job.page_count === 1 ? '' : 's'}` : 'all pages';
  const colour = job.color_mode === 'color' ? 'Colour' : 'B/W';
  const sides = job.duplex === 'simplex' ? 'one-sided' : 'two-sided';
  return `${pages} × ${job.copies} · ${colour} · ${sides}`;
}

export function jobAmount(job: QueueJob): string {
  return job.amount_paise === null ? '–' : formatInr(job.amount_paise);
}

export function customerLabel(job: QueueJob): string {
  return job.customer_name?.trim() || 'Walk-in customer';
}
