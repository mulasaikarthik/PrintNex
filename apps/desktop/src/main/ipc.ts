import { BrowserWindow, dialog, ipcMain, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  emailSchema,
  fileIdSchema,
  localPathSchema,
  markAttemptRequestSchema,
  onboardingSchema,
  pagePricePaiseSchema,
  printDocumentRequestSchema,
  printerNameSchema,
  shopDetailsSchema,
  signInSchema,
  testPrintRequestSchema
} from '@printnex/shared';
import { IPC, type IpcResult, type PrintReadyReport, type PrinterSummary } from '../common/api';
import type { AppController } from './appController';
import type { AttemptStore } from './attemptStore';
import type { CloudService } from './cloud';
import { UserError } from './errors';
import type { TempFileStore } from './fileStore';
import type { JobPrinter } from './jobPrinter';
import type { PrintEngine } from './printEngine';
import { shopQr, shopQrUrl, writeShopQrPng } from './qr';
import { appSettingsSchema } from './settings';

export interface IpcDeps {
  mainWindow: () => BrowserWindow | null;
  isTrustedUrl: (url: string) => boolean;
  files: TempFileStore;
  attempts: AttemptStore;
  engine: PrintEngine;
  listPrinters: () => Promise<PrinterSummary[]>;
  onAttemptsChanged: () => void;
  controller: AppController;
  cloud: CloudService | null;
  jobPrinter: JobPrinter;
}

const uuidSchema = z.string().uuid();
const WEBSITE_PATHS = ['/signup', '/forgot-password', '/account', '/help', '/pricing', '/privacy', '/terms'] as const;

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
    deps.jobPrinter.forgetFile(fileId);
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

  // ---- Stage 2: app, account, shop and queue ----
  const cloud = (): CloudService => {
    if (!deps.cloud) throw new UserError('This copy of PrintNex is not connected to PrintNex cloud.');
    return deps.cloud;
  };
  const signedIn = (): CloudService => {
    const c = cloud();
    if (deps.controller.authState.status !== 'signed_in') throw new UserError('Sign in first.');
    return c;
  };

  handle(IPC.appState, null, () => deps.controller.state());
  handle(IPC.appOpenWebsite, z.enum(WEBSITE_PATHS), async (path) => {
    await shell.openExternal(`${cloud().webUrl}${path}`);
    return null;
  });

  handle(IPC.authSignIn, signInSchema, async ({ email, password }) => {
    const state = await cloud().signIn(email, password);
    deps.controller.setAuth(state);
    return state;
  });
  handle(IPC.authSignOut, null, async () => {
    const state = await cloud().signOut();
    deps.controller.setAuth(state);
    return state;
  });
  handle(IPC.authReset, z.object({ email: emailSchema }).strict(), async ({ email }) => {
    await cloud().requestPasswordReset(email);
    return null;
  });

  handle(IPC.shopContext, null, () => signedIn().shopContext());
  handle(IPC.shopOnboard, onboardingSchema, (input) => signedIn().completeOnboarding(input));
  handle(IPC.shopRegisterDevice, z.object({ replace: z.boolean() }).strict(), async ({ replace }) => {
    const state = await signedIn().registerDevice(replace);
    if (state.state === 'registered') void deps.controller.syncPrinters();
    return state;
  });
  handle(IPC.shopUpdate, shopDetailsSchema, async (details) => {
    await signedIn().updateShopDetails(details);
    return null;
  });
  handle(IPC.shopPricing, z.object({ bwPricePaise: pagePricePaiseSchema, colorPricePaise: pagePricePaiseSchema }).strict(), async (p) => {
    await signedIn().updatePricing(p.bwPricePaise, p.colorPricePaise);
    return null;
  });
  handle(IPC.shopAccepting, z.boolean(), async (accepting) => {
    await signedIn().setAcceptingJobs(accepting);
    return null;
  });
  const requireShop = async () => {
    const ctx = await signedIn().shopContext();
    if (!ctx.hasShop) throw new UserError('Finish shop setup first.');
    return ctx.shop;
  };
  handle(IPC.shopQr, null, async () => shopQr(cloud().webUrl, (await requireShop()).publicCode));
  handle(IPC.shopQrSave, null, async () => {
    const shop = await requireShop();
    const win = deps.mainWindow();
    const options: Electron.SaveDialogOptions = {
      title: 'Save shop QR code',
      defaultPath: `${shop.name.replace(/[^\w -]+/g, '').trim() || 'shop'} QR code.png`,
      filters: [{ name: 'PNG image', extensions: ['png'] }]
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    await writeShopQrPng(result.filePath, shopQrUrl(cloud().webUrl, shop.publicCode));
    return result.filePath;
  });

  handle(IPC.jobsList, z.enum(['active', 'history']), async (scope) => deps.jobPrinter.withLocalState(await signedIn().listJobs(scope)));
  handle(IPC.jobsApprove, uuidSchema, async (jobId) => {
    await signedIn().approveJob(jobId);
    return null;
  });
  handle(IPC.jobsReject, z.object({ jobId: uuidSchema, reason: z.string().max(300) }).strict(), async ({ jobId, reason }) => {
    await signedIn().rejectJob(jobId, reason);
    return null;
  });
  handle(IPC.jobsOpen, uuidSchema, (jobId) => {
    signedIn();
    return deps.jobPrinter.open(jobId);
  });
  handle(
    IPC.jobsPrint,
    z.object({ jobId: uuidSchema, fileId: fileIdSchema, printerName: printerNameSchema, confirmReprint: z.boolean().optional() }).strict(),
    (input) => {
      signedIn();
      return deps.jobPrinter.print(input);
    }
  );

  handle(IPC.revenueSummary, z.number().int().min(1).max(366), (days) => signedIn().revenue(days));
  handle(IPC.revenuePayments, null, () => signedIn().payments());

  handle(IPC.settingsUpdate, appSettingsSchema.partial().strict(), (patch) => deps.controller.updateSettings(patch));
  handle(IPC.printersSetShop, printerNameSchema, async (name) => {
    if (deps.cloud && deps.controller.authState.status === 'signed_in') {
      await deps.controller.syncPrinters();
      await deps.cloud.setShopPrinter(name);
    }
    return null;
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
