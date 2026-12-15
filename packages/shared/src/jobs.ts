import type { AttemptState } from './attempts';
import { printOptionsSchema, type PrintOptions } from './printOptions';

export type PrintJobStatus =
  | 'pending_approval'
  | 'approved'
  | 'spooled'
  | 'needs_check'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export const JOB_STATUS_LABEL: Record<PrintJobStatus, string> = {
  pending_approval: 'Waiting for approval',
  approved: 'Approved, ready to print',
  spooled: 'Sent to print queue',
  needs_check: 'Check printer',
  completed: 'Printed',
  rejected: 'Rejected',
  cancelled: 'Cancelled'
};

/** Columns of public.print_jobs that the apps read. */
export interface PrintJobRow {
  id: string;
  shop_id: string;
  job_number: number;
  status: PrintJobStatus;
  customer_name: string | null;
  customer_phone: string | null;
  customer_note: string | null;
  copies: number;
  page_range: string;
  paper_size: string;
  orientation: string;
  color_mode: string;
  duplex: string;
  scaling: string;
  page_count: number | null;
  amount_paise: number | null;
  approved_at: string | null;
  completed_at: string | null;
  rejected_reason: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobFileRow {
  id: string;
  job_id: string;
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  page_count: number | null;
}

/**
 * Print options of a job, validated with the same schema the print engine
 * uses. Returns null if the stored values are not printable.
 */
export function jobPrintOptions(job: Pick<PrintJobRow, 'copies' | 'page_range' | 'paper_size' | 'orientation' | 'color_mode' | 'duplex' | 'scaling'>): PrintOptions | null {
  const parsed = printOptionsSchema.safeParse({
    copies: job.copies,
    pageRange: job.page_range,
    paperSize: job.paper_size,
    orientation: job.orientation,
    colorMode: job.color_mode,
    duplex: job.duplex,
    scaling: job.scaling
  });
  return parsed.success ? parsed.data : null;
}

/** Jobs the operator may (re)print from the desktop queue. */
export function isPrintable(status: PrintJobStatus): boolean {
  return status === 'approved' || status === 'spooled' || status === 'needs_check';
}

/**
 * Attempt states the desktop reports to the server. "preparing" and "sending"
 * are transient and stay local; "sending" left by a crash becomes "uncertain"
 * locally first and is reported then.
 */
export function isReportableAttemptState(state: AttemptState): boolean {
  return state !== 'preparing' && state !== 'sending';
}
