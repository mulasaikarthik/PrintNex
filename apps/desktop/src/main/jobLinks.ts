import { isReportableAttemptState, type AttemptState, type PrintAttempt } from '@printnex/shared';
import { readJsonFile, writeJsonFile } from './jsonFile';

interface Link {
  jobId: string;
  /** Last state the server acknowledged for this attempt. */
  reported: AttemptState | null;
}

export interface PendingReport {
  attempt: PrintAttempt;
  jobId: string;
}

/**
 * Remembers which local print attempts belong to which customer job, and
 * which outcome was last reported to the server. The print engine and its
 * attempt log stay unaware of jobs. Persisted so a crash or a lost connection
 * is reported later.
 */
export class JobLinkStore {
  private links: Record<string, Link>;

  constructor(private readonly filePath: string) {
    this.links = readJsonFile<{ links: Record<string, Link> }>(filePath, { links: {} }).links;
  }

  link(attemptId: string, jobId: string): void {
    this.links[attemptId] = { jobId, reported: null };
    writeJsonFile(this.filePath, { links: this.links });
  }

  jobFor(attemptId: string): string | null {
    return this.links[attemptId]?.jobId ?? null;
  }

  /** Linked attempts whose current, settled state the server has not seen. */
  pending(attempts: readonly PrintAttempt[]): PendingReport[] {
    const out: PendingReport[] = [];
    for (const attempt of attempts) {
      const link = this.links[attempt.id];
      if (!link || !isReportableAttemptState(attempt.state) || link.reported === attempt.state) continue;
      out.push({ attempt, jobId: link.jobId });
    }
    // Oldest first, so the server sees outcomes in order.
    return out.sort((a, b) => a.attempt.updatedAt.localeCompare(b.attempt.updatedAt));
  }

  markReported(attemptId: string, state: AttemptState): void {
    const link = this.links[attemptId];
    if (!link) return;
    link.reported = state;
    writeJsonFile(this.filePath, { links: this.links });
  }
}
