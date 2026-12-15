import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

export const FIXTURES = path.resolve(__dirname, '../../../tests/fixtures');
/** Name of a real (virtual) printer for spooler tests, e.g. a CUPS-PDF queue. */
export const TEST_PRINTER = process.env.PRINTNEX_E2E_PRINTER ?? '';
/** Folder where that printer writes its output, so tests can inspect pages. */
export const PRINTER_OUTPUT_DIR = process.env.PRINTNEX_E2E_PRINTER_OUTPUT ?? '';

export async function launch(userDataDir?: string): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const userData = userDataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-e2e-'));
  const args = [path.resolve(__dirname, '..')];
  // Chromium's OS sandbox cannot start as root in Linux containers. The
  // renderer-level sandbox (sandbox: true, contextIsolation) still applies.
  if (process.platform === 'linux' && process.getuid?.() === 0) args.unshift('--no-sandbox');
  // A private temp folder per launch keeps the temp-file checks isolated.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-e2e-tmp-'));
  // PRINTNEX_E2E=1 (honoured only by unpackaged builds) runs without cloud
  // settings, so the print engine can be tested without an account.
  const app = await electron.launch({ args, env: { ...process.env, PRINTNEX_USER_DATA_DIR: userData, TMPDIR: tmp, PRINTNEX_E2E: '1' } });
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'Open local printing' }).click();
  await page.waitForSelector('[data-testid="printer-select"]');
  return { app, page, userData };
}

/** Makes the next "Choose file" dialog return the given file. */
export async function stubOpenDialog(app: ElectronApplication, filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog;
  }, filePath);
}

export async function openFile(app: ElectronApplication, page: Page, name: string): Promise<void> {
  await stubOpenDialog(app, path.join(FIXTURES, name));
  await page.getByRole('button', { name: /Choose (another )?file/ }).click();
}

export function clearPrinterOutput(): void {
  if (!PRINTER_OUTPUT_DIR) return;
  for (const f of fs.readdirSync(PRINTER_OUTPUT_DIR)) fs.rmSync(path.join(PRINTER_OUTPUT_DIR, f), { force: true });
}

export async function waitForPrinterOutput(count = 1, timeoutMs = 60_000): Promise<string[]> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const files = fs.readdirSync(PRINTER_OUTPUT_DIR).filter((f) => f.endsWith('.pdf'));
    if (files.length >= count) {
      await new Promise((r) => setTimeout(r, 1000)); // let the backend finish writing
      return files.map((f) => path.join(PRINTER_OUTPUT_DIR, f));
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Printer produced no output');
}
