import { isPrintable, jobPrintOptions, type PrintAttempt } from '@printnex/shared';
import type { OpenedJob, PrintOutcome, QueueJob } from '../common/api';
import type { AttemptStore } from './attemptStore';
import type { CloudService } from './cloud';
import { UserError } from './errors';
import type { TempFileStore } from './fileStore';
import type { JobLinkStore } from './jobLinks';
import type { PrintEngine } from './printEngine';

/**
 * Connects customer print requests to the Stage 1 print engine without
 * changing it: downloads the file into TempFileStore, prints it with the
 * request's own options through PrintEngine (same gate, same attempt log),
 * and reports settled outcomes back to the server.
 */
export class JobPrinter {
  /** Set while a job is being printed, so its new attempt can be linked. */
  private expecting: { jobId: string; contentKey: string; since: string } | null = null;
  /** fileId -> jobId for files opened from the queue. */
  private readonly openedFiles = new Map<string, { jobId: string; sha256: string }>();
  private flushing = false;

  constructor(
    private readonly cloud: () => CloudService | null,
    private readonly files: TempFileStore,
    private readonly attempts: AttemptStore,
    private readonly engine: PrintEngine,
    private readonly links: JobLinkStore
  ) {}

  /** Adds this PC's latest attempt for each job. */
  withLocalState(jobs: Omit<QueueJob, 'local'>[]): QueueJob[] {
    const latest = new Map<string, PrintAttempt>();
    for (const a of this.attempts.list()) {
      const jobId = this.links.jobFor(a.id);
      if (jobId && !latest.has(jobId)) latest.set(jobId, a);
    }
    return jobs.map((j) => {
      const a = latest.get(j.id);
      return { ...j, local: a ? { attemptId: a.id, state: a.state } : null };
    });
  }

  async open(jobId: string): Promise<OpenedJob> {
    const cloud = this.requireCloud();
    const { job, file } = await cloud.getJob(jobId);
    if (!file) throw new UserError('This request has no file.');
    if (job.status !== 'pending_approval' && !isPrintable(job.status)) {
      throw new UserError('This request is closed and cannot be opened.');
    }
    const options = jobPrintOptions(job);
    if (!options) throw new UserError('This request has print settings PrintNex cannot use.');
    const bytes = await cloud.downloadJobFile(file);
    const imported = this.files.importBytes(file.original_name, bytes);
    this.openedFiles.set(imported.fileId, { jobId, sha256: imported.sha256 });
    const [withLocal] = this.withLocalState([{ ...job, file }]);
    return { job: withLocal!, file: imported, options };
  }

  async print(input: { jobId: string; fileId: string; printerName: string; confirmReprint?: boolean }): Promise<PrintOutcome> {
    const cloud = this.requireCloud();
    const opened = this.openedFiles.get(input.fileId);
    if (!opened || opened.jobId !== input.jobId) throw new UserError('Open this request again before printing.');
    const { job, file } = await cloud.getJob(input.jobId);
    if (!isPrintable(job.status)) {
      throw new UserError(job.status === 'pending_approval' ? 'Approve this request before printing.' : 'This request can no longer be printed.');
    }
    // The file must be the one stored with the request, and the options come
    // from the server record, not from the screen.
    if (!file || file.sha256 !== opened.sha256 || this.files.info(input.fileId).sha256 !== file.sha256) {
      throw new UserError('The file changed. Open the request again.');
    }
    const options = jobPrintOptions(job);
    if (!options) throw new UserError('This request has print settings PrintNex cannot use.');

    this.expecting = { jobId: input.jobId, contentKey: file.sha256, since: new Date().toISOString() };
    try {
      const outcome = await this.engine.printDocument({
        fileId: input.fileId,
        printerName: input.printerName,
        options,
        ...(input.confirmReprint ? { confirmReprint: true } : {})
      });
      if (outcome.type === 'attempt' && !this.links.jobFor(outcome.attempt.id)) this.links.link(outcome.attempt.id, input.jobId);
      return outcome;
    } finally {
      this.expecting = null;
      void this.flush();
    }
  }

  /**
   * Called whenever the attempt log changes. Links the job's new attempt as
   * soon as it is created (so a crash during printing is still reported
   * later), then sends any settled outcomes.
   */
  onAttemptsChanged(): void {
    const e = this.expecting;
    if (e) {
      const fresh = this.attempts
        .list()
        .find((a) => a.kind === 'document' && a.contentKey === e.contentKey && a.createdAt >= e.since && !this.links.jobFor(a.id));
      if (fresh) this.links.link(fresh.id, e.jobId);
    }
    void this.flush();
  }

  /** Reports settled outcomes the server has not seen. Safe to call often. */
  async flush(): Promise<void> {
    const cloud = this.cloud();
    if (!cloud || this.flushing) return;
    this.flushing = true;
    try {
      for (const { attempt, jobId } of this.links.pending(this.attempts.list())) {
        try {
          await cloud.reportAttempt(jobId, attempt);
          this.links.markReported(attempt.id, attempt.state);
        } catch (error) {
          // Offline or signed out: try again later. A rejected transition
          // (e.g. job closed meanwhile) is recorded so it is not retried forever.
          if (error instanceof UserError && /Cannot change|not approved|not found/i.test(error.message)) {
            this.links.markReported(attempt.id, attempt.state);
            continue;
          }
          break;
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  forgetFile(fileId: string): void {
    this.openedFiles.delete(fileId);
  }

  private requireCloud(): CloudService {
    const cloud = this.cloud();
    if (!cloud) throw new UserError('Sign in to work with customer requests.');
    return cloud;
  }
}
