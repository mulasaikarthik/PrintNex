import { BrowserWindow, dialog, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  fileIdSchema,
  localPathSchema,
  markAttemptRequestSchema,
  printDocumentRequestSchema,
  testPrintRequestSchema
} from '@printnex/shared';
import { IPC, type IpcResult, type PrintReadyReport } from '../common/api';
import type { AttemptStore } from './attemptStore';
import { UserError } from './errors';
import type { TempFileStore } from './fileStore';
import type { PrintEngine } from './printEngine';

export interface IpcDeps {
  mainWindow: () => BrowserWindow | null;
  isTrustedUrl: (url: string) => boolean;
  files: TempFileStore;
  attempts: AttemptStore;
  engine: PrintEngine;
  listPrinters: () => Promise<unknown>;
  onAttemptsChanged: () => void;
}

const printReadySchema = z
  .object({
    documentPageCount: z.number().int().min(1).max(100000),
    printedPageCount: z.number().int().min(0).max(100000),
    orientation: z.enum(['portrait', 'landscape'])
  })
  .strict();

function errorResult(error: unknown): IpcResult<never> {
  if (error instanceof UserError) return { ok: false, error: error.message };
  if (error instanceof z.ZodError) return { ok: false, error: 'Invalid request.' };
  console.error('[ipc] unexpected error', error);
  return { ok: false, error: 'Something went wrong. Please try again.' };
}

export function registerIpc(deps: IpcDeps): void {
  /** Only the main window's own page may call the app API. */
  const fromMainWindow = (event: IpcMainInvokeEvent): boolean => {
    const win = deps.mainWindow();
    const url = event.senderFrame?.url ?? '';
    return !!win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && deps.isTrustedUrl(url);
  };

  const handle = <S extends z.ZodTypeAny | null, R>(
    channel: string,
    schema: S,
    fn: (input: S extends z.ZodTypeAny ? z.infer<S> : undefined) => R | Promise<R>
  ) => {
    ipcMain.handle(channel, async (event, arg: unknown): Promise<IpcResult<R>> => {
      if (!fromMainWindow(event)) return { ok: false, error: 'Untrusted sender.' };
      try {
        const input = schema ? schema.parse(arg) : undefined;
        return { ok: true, data: await fn(input as never) };
      } catch (error) {
        return errorResult(error);
      }
    });
  };

  handle(IPC.printersList, null, () => deps.listPrinters());

  handle(IPC.filesOpenDialog, null, async () => {
    const win = deps.mainWindow();
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a document to print',
      properties: ['openFile'],
      filters: [{ name: 'PDF and images', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }]
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return null;
    return deps.files.importFromPath(filePath);
  });

  handle(IPC.filesImportPath, localPathSchema, (filePath) => deps.files.importFromPath(filePath));
  handle(IPC.filesRead, fileIdSchema, (fileId) => deps.files.read(fileId));
  handle(IPC.filesRemove, fileIdSchema, (fileId) => {
    deps.files.remove(fileId);
    return null;
  });

  handle(IPC.printDocument, printDocumentRequestSchema, (request) => deps.engine.printDocument(request));
  handle(IPC.printTest, testPrintRequestSchema, (request) => deps.engine.printTestPage(request));

  handle(IPC.attemptsList, null, () => deps.attempts.list());
  handle(IPC.attemptsMark, markAttemptRequestSchema, (request) => {
    const attempt = deps.attempts.get(request.attemptId);
    if (!attempt) throw new UserError('That print attempt no longer exists.');
    if (attempt.state !== 'spooled' && attempt.state !== 'uncertain') {
      throw new UserError('This attempt cannot be confirmed in its current state.');
    }
    const updated = deps.attempts.transition(
      request.attemptId,
      request.outcome,
      request.outcome === 'confirmed_printed'
        ? 'Operator confirmed the pages printed.'
        : 'Operator confirmed nothing printed.'
    );
    deps.onAttemptsChanged();
    return updated;
  });

  // ---- hidden print window channels ----
  const fromPrintWindow = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    deps.engine.isPrintWindow(event.sender.id) && deps.isTrustedUrl(event.senderFrame?.url ?? '');

  ipcMain.handle(IPC.jobGet, (event) => {
    if (!fromPrintWindow(event)) throw new Error('Untrusted sender');
    return deps.engine.jobFor(event.sender.id);
  });
  ipcMain.on(IPC.jobReady, (event, report: unknown) => {
    if (!fromPrintWindow(event)) return;
    const parsed = printReadySchema.safeParse(report);
    if (!parsed.success) {
      deps.engine.reportFailure(event.sender.id, 'The print page sent an invalid report.');
      return;
    }
    deps.engine.reportReady(event.sender.id, parsed.data as PrintReadyReport);
  });
  ipcMain.on(IPC.jobFail, (event, message: unknown) => {
    if (!fromPrintWindow(event)) return;
    deps.engine.reportFailure(event.sender.id, typeof message === 'string' ? message.slice(0, 500) : 'Unknown error.');
  });
}
