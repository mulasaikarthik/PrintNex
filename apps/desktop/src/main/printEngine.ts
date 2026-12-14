import { BrowserWindow } from 'electron';
import path from 'node:path';
import {
  DEFAULT_PRINT_OPTIONS,
  MAX_PAGES_PER_JOB,
  evaluatePrintGate,
  type PrintAttempt,
  type PrintDocumentRequest,
  type PrintOptions,
  type TestPrintRequest
} from '@printnex/shared';
import type { PrintJobPayload, PrintOutcome, PrintReadyReport, PrinterSummary } from '../common/api';
import type { AttemptStore } from './attemptStore';
import { buildElectronPrintOptions } from './electronPrintOptions';
import type { TempFileStore } from './fileStore';
import { UserError } from './errors';

/** Rendering a very long PDF at 300 DPI can take a while; after this we give up before printing. */
const RENDER_TIMEOUT_MS = 10 * 60 * 1000;
/** If Electron has not reported a spooler result by then, the outcome is uncertain. */
const SPOOL_TIMEOUT_MS = 3 * 60 * 1000;

interface PendingJob {
  payload: PrintJobPayload;
  resolve: (report: PrintReadyReport) => void;
  reject: (error: Error) => void;
}

export interface PrintEngineDeps {
  attempts: AttemptStore;
  files: TempFileStore;
  listPrinters: () => Promise<PrinterSummary[]>;
  printPageUrl: () => string;
  preloadDir: string;
  onAttemptsChanged: () => void;
}

export class PrintEngine {
  private readonly pending = new Map<number, PendingJob>();
  /** Set synchronously before any await, so two quick clicks cannot both start a job. */
  private running = false;

  constructor(private readonly deps: PrintEngineDeps) {}

  async printDocument(request: PrintDocumentRequest): Promise<PrintOutcome> {
    const file = this.deps.files.info(request.fileId);
    return this.run({
      kind: 'document',
      printerName: request.printerName,
      fileName: file.name,
      contentKey: file.sha256,
      options: request.options,
      confirmReprint: request.confirmReprint,
      payload: () => ({
        kind: 'document',
        fileKind: file.kind,
        bytes: this.deps.files.read(request.fileId),
        options: request.options
      })
    });
  }

  async printTestPage(request: TestPrintRequest): Promise<PrintOutcome> {
    const options: PrintOptions = { ...DEFAULT_PRINT_OPTIONS, orientation: 'portrait', colorMode: request.colorMode };
    return this.run({
      kind: 'test',
      printerName: request.printerName,
      fileName: 'Test page',
      contentKey: `test:${request.printerName}`,
      options,
      payload: (attempt) => ({
        kind: 'test',
        options,
        test: {
          printerName: request.printerName,
          attemptId: attempt.id,
          createdAt: attempt.createdAt,
          colorMode: request.colorMode
        }
      })
    });
  }

  // ---- called by IPC handlers for the hidden print window ----

  jobFor(webContentsId: number): PrintJobPayload {
    const job = this.pending.get(webContentsId);
    if (!job) throw new Error('No print job for this window');
    return job.payload;
  }

  reportReady(webContentsId: number, report: PrintReadyReport): void {
    this.pending.get(webContentsId)?.resolve(report);
  }

  reportFailure(webContentsId: number, message: string): void {
    this.pending.get(webContentsId)?.reject(new UserError(message));
  }

  isPrintWindow(webContentsId: number): boolean {
    return this.pending.has(webContentsId);
  }

  // ---- internals ----

  private async run(job: {
    kind: 'document' | 'test';
    printerName: string;
    fileName: string;
    contentKey: string;
    options: PrintOptions;
    confirmReprint?: boolean;
    payload: (attempt: PrintAttempt) => PrintJobPayload;
  }): Promise<PrintOutcome> {
    if (this.running) {
      return { type: 'busy', message: 'Another job is being sent to the printer. Wait for it to finish.' };
    }
    const gate = evaluatePrintGate(this.deps.attempts.list(), {
      kind: job.kind,
      contentKey: job.contentKey,
      confirmReprint: job.confirmReprint
    });
    if (!gate.allowed) return { type: gate.reason, message: gate.message };

    this.running = true;
    const attempt = this.deps.attempts.create({
      kind: job.kind,
      printerName: job.printerName,
      fileName: job.fileName,
      contentKey: job.contentKey,
      options: job.options
    });
    this.deps.onAttemptsChanged();
    try {
      return { type: 'attempt', attempt: await this.execute(attempt, job.payload(attempt)) };
    } catch (error) {
      // Unexpected failure: close the attempt in the safe direction.
      const current = this.deps.attempts.get(attempt.id);
      const note = error instanceof UserError ? error.message : 'Unexpected error.';
      if (current?.state === 'preparing') {
        return { type: 'attempt', attempt: this.deps.attempts.transition(attempt.id, 'failed', `${note} Nothing was sent to the printer.`) };
      }
      if (current?.state === 'sending') {
        return {
          type: 'attempt',
          attempt: this.deps.attempts.transition(attempt.id, 'uncertain', `${note} Check the printer before printing again.`)
        };
      }
      throw error;
    } finally {
      this.running = false;
      this.deps.onAttemptsChanged();
    }
  }

  private async execute(attempt: PrintAttempt, payload: PrintJobPayload): Promise<PrintAttempt> {
    const fail = (detail: string) => this.deps.attempts.transition(attempt.id, 'failed', detail);

    // 1. The chosen printer must exist. We never fall back to another one.
    if (!(await this.printerExists(attempt.printerName))) {
      return fail(`Printer "${attempt.printerName}" was not found. Nothing was printed. PrintNex never switches to a different printer.`);
    }

    // 2. Render every page in a hidden, sandboxed window and wait until done.
    const win = this.createPrintWindow();
    const id = win.webContents.id;
    let report: PrintReadyReport;
    try {
      report = await this.waitForRender(win, payload);
    } catch (error) {
      this.closeWindow(win, id);
      const message = error instanceof UserError ? error.message : 'The document could not be prepared for printing.';
      return fail(`${message} Nothing was sent to the printer.`);
    }
    if (report.printedPageCount < 1 || report.printedPageCount > MAX_PAGES_PER_JOB) {
      this.closeWindow(win, id);
      return fail(`The job has ${report.printedPageCount} pages; the limit is ${MAX_PAGES_PER_JOB}. Nothing was sent to the printer.`);
    }
    this.deps.attempts.setPageCount(attempt.id, report.printedPageCount);

    // 3. Check the printer again: it may have been removed while rendering.
    if (!(await this.printerExists(attempt.printerName))) {
      this.closeWindow(win, id);
      return fail(`Printer "${attempt.printerName}" disappeared while the pages were prepared. Nothing was printed.`);
    }

    // 4. Record "sending" on disk BEFORE calling print(), so a crash from here
    //    on is recovered as "uncertain", never as "not printed".
    this.deps.attempts.transition(attempt.id, 'sending', `Sending ${report.printedPageCount} page(s) to ${attempt.printerName}.`);
    this.deps.onAttemptsChanged();

    const electronOptions = buildElectronPrintOptions(attempt.printerName, payload.options, report.orientation);
    const result = await new Promise<{ success: boolean; reason: string }>((resolve) => {
      const timer = setTimeout(() => resolve({ success: false, reason: 'timeout' }), SPOOL_TIMEOUT_MS);
      try {
        win.webContents.print(electronOptions, (success, failureReason) => {
          clearTimeout(timer);
          resolve({ success, reason: failureReason ?? '' });
        });
      } catch (error) {
        clearTimeout(timer);
        resolve({ success: false, reason: error instanceof Error ? error.message : 'print() threw' });
      }
    });
    this.closeWindow(win, id);

    if (result.success) {
      return this.deps.attempts.transition(
        attempt.id,
        'spooled',
        `Windows accepted ${report.printedPageCount} page(s) × ${payload.options.copies} cop${payload.options.copies === 1 ? 'y' : 'ies'} into the queue for ${attempt.printerName}. This does not prove the pages came out: check the printer and confirm.`
      );
    }
    const reason =
      result.reason === 'timeout'
        ? 'The printer did not respond within 3 minutes.'
        : `The print system reported "${result.reason || 'unknown error'}".`;
    return this.deps.attempts.transition(
      attempt.id,
      'uncertain',
      `${reason} Pages may or may not have printed. Check the printer before printing again. PrintNex will not retry automatically.`
    );
  }

  private async printerExists(name: string): Promise<boolean> {
    try {
      return (await this.deps.listPrinters()).some((p) => p.name === name);
    } catch {
      return false;
    }
  }

  private createPrintWindow(): BrowserWindow {
    return new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: {
        preload: path.join(this.deps.preloadDir, 'print.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        backgroundThrottling: false,
        spellcheck: false
      }
    });
  }

  private waitForRender(win: BrowserWindow, payload: PrintJobPayload): Promise<PrintReadyReport> {
    const id = win.webContents.id;
    return new Promise<PrintReadyReport>((resolve, reject) => {
      const timer = setTimeout(() => reject(new UserError('Preparing the pages took too long.')), RENDER_TIMEOUT_MS);
      const done = <T>(fn: (v: T) => void) => (v: T) => {
        clearTimeout(timer);
        fn(v);
      };
      this.pending.set(id, { payload, resolve: done(resolve), reject: done(reject) });
      win.webContents.once('render-process-gone', () => done(reject)(new UserError('The print renderer crashed.')));
      win.webContents.once('did-fail-load', () => done(reject)(new UserError('The print page failed to load.')));
      win.loadURL(this.deps.printPageUrl()).catch(() => undefined);
    });
  }

  private closeWindow(win: BrowserWindow, id: number): void {
    this.pending.delete(id);
    if (!win.isDestroyed()) win.destroy();
  }
}
