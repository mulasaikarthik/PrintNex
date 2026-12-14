// Types shared by the main process, the preload scripts and the renderers.
// Type-only: nothing here runs in more than one process.
import type {
  ColorMode,
  FileKind,
  MarkAttemptRequest,
  PrintAttempt,
  PrintDocumentRequest,
  PrintOptions,
  TestPrintRequest
} from '@printnex/shared';

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PrinterSummary {
  /** System printer name, passed to the print API unchanged. */
  name: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  /** Status as reported by the OS, or null when it reports none. */
  status: string | null;
}

export interface ImportedFile {
  fileId: string;
  name: string;
  kind: FileKind;
  sizeBytes: number;
  sha256: string;
}

export type PrintOutcome =
  | { type: 'attempt'; attempt: PrintAttempt }
  | { type: 'busy'; message: string }
  | { type: 'needs_confirmation'; message: string };

export interface PrintNexApi {
  printers: {
    list(): Promise<IpcResult<PrinterSummary[]>>;
  };
  files: {
    openDialog(): Promise<IpcResult<ImportedFile | null>>;
    importDropped(file: File): Promise<IpcResult<ImportedFile>>;
    read(fileId: string): Promise<IpcResult<Uint8Array>>;
    remove(fileId: string): Promise<IpcResult<null>>;
  };
  print: {
    document(request: PrintDocumentRequest): Promise<IpcResult<PrintOutcome>>;
    test(request: TestPrintRequest): Promise<IpcResult<PrintOutcome>>;
  };
  attempts: {
    list(): Promise<IpcResult<PrintAttempt[]>>;
    mark(request: MarkAttemptRequest): Promise<IpcResult<PrintAttempt>>;
    onChange(listener: () => void): () => void;
  };
}

/** What the hidden print window receives. */
export type PrintJobPayload =
  | { kind: 'document'; fileKind: FileKind; bytes: Uint8Array; options: PrintOptions }
  | {
      kind: 'test';
      options: PrintOptions;
      test: { printerName: string; attemptId: string; createdAt: string; colorMode: ColorMode };
    };

/** Sent by the print window once every page is rendered and decoded. */
export interface PrintReadyReport {
  documentPageCount: number;
  printedPageCount: number;
  orientation: 'portrait' | 'landscape';
}

export interface PrintJobBridge {
  getJob(): Promise<PrintJobPayload>;
  ready(report: PrintReadyReport): void;
  fail(message: string): void;
}

export const IPC = {
  printersList: 'printers:list',
  filesOpenDialog: 'files:open-dialog',
  filesImportPath: 'files:import-path',
  filesRead: 'files:read',
  filesRemove: 'files:remove',
  printDocument: 'print:document',
  printTest: 'print:test',
  attemptsList: 'attempts:list',
  attemptsMark: 'attempts:mark',
  attemptsChanged: 'attempts:changed',
  jobGet: 'print-job:get',
  jobReady: 'print-job:ready',
  jobFail: 'print-job:fail'
} as const;
