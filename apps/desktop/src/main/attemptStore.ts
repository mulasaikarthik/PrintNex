import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  canTransition,
  isActive,
  recoverInterruptedState,
  type AttemptKind,
  type AttemptState,
  type PrintAttempt,
  type PrintOptions
} from '@printnex/shared';

const FILE_VERSION = 1;
const MAX_RECORDS = 1000;

interface StoreFile {
  version: number;
  attempts: PrintAttempt[];
}

/**
 * Persistent record of every print attempt. Each change is written to disk
 * and flushed before the function returns, so the "sending" state is on disk
 * before Electron's print() is called. After a crash the next start knows
 * which jobs may have reached the printer.
 */
export class AttemptStore {
  private attempts: PrintAttempt[] = [];

  constructor(
    private readonly filePath: string,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** Loads the store and resolves attempts interrupted by a crash. Returns how many were recovered. */
  load(): number {
    this.attempts = [];
    if (fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoreFile;
        if (parsed.version !== FILE_VERSION || !Array.isArray(parsed.attempts)) throw new Error('bad format');
        this.attempts = parsed.attempts;
      } catch {
        // Keep the unreadable file for inspection rather than overwrite it.
        const backup = `${this.filePath}.corrupt-${Date.now()}`;
        fs.renameSync(this.filePath, backup);
        this.attempts = [];
      }
    }
    let recovered = 0;
    for (const attempt of this.attempts) {
      const next = recoverInterruptedState(attempt.state);
      if (next) {
        this.applyState(
          attempt,
          next,
          next === 'failed'
            ? 'PrintNex closed before this job was sent to the printer. Nothing was printed.'
            : 'PrintNex closed while sending this job. Check the printer: pages may or may not have printed.'
        );
        recovered++;
      }
    }
    if (recovered > 0) this.persist();
    return recovered;
  }

  list(): PrintAttempt[] {
    return [...this.attempts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): PrintAttempt | undefined {
    return this.attempts.find((a) => a.id === id);
  }

  hasActive(): boolean {
    return this.attempts.some((a) => isActive(a.state));
  }

  create(input: {
    kind: AttemptKind;
    printerName: string;
    fileName: string;
    contentKey: string;
    options: PrintOptions;
  }): PrintAttempt {
    const at = this.now().toISOString();
    const attempt: PrintAttempt = {
      id: randomBytes(16).toString('hex'),
      createdAt: at,
      updatedAt: at,
      pageCount: 0,
      state: 'preparing',
      detail: 'Rendering pages.',
      history: [{ state: 'preparing', at }],
      ...input
    };
    this.attempts.push(attempt);
    this.trim();
    this.persist();
    return structuredClone(attempt);
  }

  setPageCount(id: string, pageCount: number): void {
    const attempt = this.require(id);
    attempt.pageCount = pageCount;
    attempt.updatedAt = this.now().toISOString();
    this.persist();
  }

  transition(id: string, to: AttemptState, detail: string): PrintAttempt {
    const attempt = this.require(id);
    if (!canTransition(attempt.state, to)) {
      throw new Error(`Invalid attempt transition ${attempt.state} -> ${to}`);
    }
    this.applyState(attempt, to, detail);
    this.persist();
    return structuredClone(attempt);
  }

  private require(id: string): PrintAttempt {
    const attempt = this.get(id);
    if (!attempt) throw new Error(`Unknown attempt ${id}`);
    return attempt;
  }

  private applyState(attempt: PrintAttempt, state: AttemptState, detail: string): void {
    const at = this.now().toISOString();
    attempt.state = state;
    attempt.detail = detail;
    attempt.updatedAt = at;
    attempt.history.push({ state, at, note: detail });
  }

  private trim(): void {
    if (this.attempts.length <= MAX_RECORDS) return;
    this.attempts.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    // Never drop active or unresolved attempts.
    while (this.attempts.length > MAX_RECORDS) {
      const idx = this.attempts.findIndex((a) => !isActive(a.state) && a.state !== 'uncertain');
      if (idx === -1) break;
      this.attempts.splice(idx, 1);
    }
  }

  /** Atomic write: temp file, fsync, rename over the old file. */
  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const data: StoreFile = { version: FILE_VERSION, attempts: this.attempts };
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeSync(fd, JSON.stringify(data, null, 1));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    renameWithRetry(tmp, this.filePath);
  }
}

/**
 * On Windows, antivirus or backup tools can briefly lock the target file,
 * making rename fail with EPERM/EBUSY/EACCES. Retry for up to about 1 second.
 */
export function renameWithRetry(from: string, to: string, attempts = 10, rename = fs.renameSync): void {
  for (let i = 1; ; i++) {
    try {
      rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (i >= attempts || !(code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}
