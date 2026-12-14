import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  PRINTER_OUTPUT_DIR,
  TEST_PRINTER,
  clearPrinterOutput,
  launch,
  openFile,
  waitForPrinterOutput
} from './helpers';

test.describe('security', () => {
  test('renderer has no Node access and only the fixed API', async () => {
    const { app, page } = await launch();
    const probe = await page.evaluate(() => ({
      require: typeof (window as unknown as { require?: unknown }).require,
      process: typeof (window as unknown as { process?: unknown }).process,
      apiKeys: Object.keys(window.printnex).sort(),
      origin: location.origin
    }));
    expect(probe).toEqual({
      require: 'undefined',
      process: 'undefined',
      apiKeys: ['app', 'attempts', 'auth', 'files', 'jobs', 'print', 'printers', 'revenue', 'settings', 'shop'],
      origin: 'app://printnex'
    });
    const prefs = await app.evaluate(({ BrowserWindow }) => {
      const wc = BrowserWindow.getAllWindows()[0]!.webContents;
      const p = (wc as unknown as { getLastWebPreferences(): Electron.WebPreferences }).getLastWebPreferences();
      return { sandbox: p.sandbox, contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration };
    });
    expect(prefs).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false });
    await app.close();
  });

  test('cloud calls are refused without cloud settings and no tokens reach the renderer', async () => {
    const { app, page } = await launch();
    const results = await page.evaluate(async () => {
      const api = window.printnex;
      const state = await api.app.getState();
      return {
        state,
        signIn: await api.auth.signIn({ email: 'a@b.co', password: 'x' }),
        jobs: await api.jobs.list('active'),
        badJob: await api.jobs.open('not-a-uuid'),
        badSettings: await api.settings.update({ theme: 'neon' } as never),
        storage: JSON.stringify({ ...localStorage })
      };
    });
    expect(results.state.ok && results.state.data.cloud).toBe('not_configured');
    expect(results.signIn.ok).toBe(false);
    expect(results.jobs.ok).toBe(false);
    expect(results.badJob).toEqual({ ok: false, error: 'Invalid request.' });
    expect(results.badSettings).toEqual({ ok: false, error: 'Invalid request.' });
    expect(results.storage).not.toMatch(/token|refresh/i);
    await app.close();
  });

  test('IPC rejects malformed input', async () => {
    const { app, page } = await launch();
    const results = await page.evaluate(async () => {
      const api = window.printnex;
      return [
        await api.files.read('../../etc/passwd'),
        await api.print.document({ fileId: 'nope', printerName: 'x', options: {} } as never),
        await api.print.test({ printerName: '', colorMode: 'color' }),
        await api.attempts.mark({ attemptId: 'a'.repeat(32), outcome: 'confirmed_printed' })
      ];
    });
    for (const r of results) expect(r.ok).toBe(false);
    await app.close();
  });

  test('cannot navigate away from the app', async () => {
    const { app, page } = await launch();
    await page.evaluate(() => {
      location.href = 'https://example.com/';
    });
    await page.waitForTimeout(500);
    expect(page.url()).toContain('app://printnex/');
    await app.close();
  });
});

test.describe('documents', () => {
  test('shows accurate page counts and page sizes', async () => {
    const { app, page } = await launch();
    await openFile(app, page, 'a4-3-pages.pdf');
    await expect(page.getByTestId('page-count')).toHaveText('3 pages');
    await expect(page.getByTestId('preview-page')).toHaveCount(3);

    await openFile(app, page, 'mixed-sizes.pdf');
    await expect(page.getByTestId('doc-name')).toHaveText('mixed-sizes.pdf');
    const captions = await page.getByTestId('preview-page').locator('figcaption').allTextContents();
    expect(captions).toEqual([
      'Page 1A4 210 × 297 mm',
      'Page 2A4 297 × 210 mm',
      'Page 3Letter 216 × 279 mm'
    ]);

    await openFile(app, page, 'landscape-photo.jpg');
    await expect(page.getByTestId('page-count')).toHaveText('1 page');
    await openFile(app, page, 'logo.png');
    await expect(page.getByTestId('doc-meta')).toContainText('PNG image');
    await app.close();
  });

  test('validates page ranges', async () => {
    const { app, page } = await launch();
    await openFile(app, page, 'a4-3-pages.pdf');
    await page.getByTestId('page-range').fill('2-5');
    await expect(page.getByText('Page 5 does not exist; the document has 3 pages.')).toBeVisible();
    await page.getByTestId('page-range').fill('1, 3');
    await expect(page.getByText('2 of 3 pages selected', { exact: false })).toBeVisible();
    await app.close();
  });

  test('rejects files that are not what they claim to be', async () => {
    const { app, page } = await launch();
    await openFile(app, page, 'not-really.pdf');
    await expect(page.getByRole('alert')).toContainText('not a valid PDF, JPG or PNG');
    await openFile(app, page, 'damaged.pdf');
    await expect(page.getByRole('alert')).toContainText('damaged');
    await app.close();
  });

  test('dropping something that is not a local file is rejected', async () => {
    const { app, page } = await launch();
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.items.add(new File(['%PDF-1.7'], 'in-memory.pdf', { type: 'application/pdf' }));
      document.querySelector('[data-testid="dropzone"]')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    await expect(page.getByRole('alert')).toContainText('not a local file');
    await app.close();
  });

  test('temporary copies are deleted when a file is removed', async () => {
    const { app, page } = await launch();
    await openFile(app, page, 'a4-3-pages.pdf');
    await expect(page.getByTestId('page-count')).toHaveText('3 pages');
    const tempDir = await app.evaluate(({ app: a }) => a.getPath('temp'));
    const listCopies = () =>
      fs
        .readdirSync(tempDir)
        .filter((d) => d.startsWith('printnex-jobs-'))
        .flatMap((d) => fs.readdirSync(path.join(tempDir, d)));
    expect(listCopies().length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect.poll(listCopies).toHaveLength(0);
    await app.close();
  });
});

test.describe('missing printer', () => {
  test('a printer that does not exist fails without printing elsewhere', async () => {
    const { app, page } = await launch();
    const result = await page.evaluate(() => window.printnex.print.test({ printerName: 'No Such Printer', colorMode: 'color' }));
    expect(result.ok).toBe(true);
    if (result.ok && result.data.type === 'attempt') {
      expect(result.data.attempt.state).toBe('failed');
      expect(result.data.attempt.detail).toContain('never switches to a different printer');
    } else {
      throw new Error('expected an attempt');
    }
    await app.close();
  });
});

test.describe('printing through a real spooler', () => {
  test.skip(!TEST_PRINTER || !PRINTER_OUTPUT_DIR, 'Set PRINTNEX_E2E_PRINTER and PRINTNEX_E2E_PRINTER_OUTPUT to a virtual PDF printer');

  test('lists the printer with its status', async () => {
    const { app, page } = await launch();
    await page.getByTestId('printer-select').selectOption(TEST_PRINTER);
    await expect(page.getByTestId('printer-status')).not.toHaveText('');
    await app.close();
  });

  test('test page prints one A4 page', async () => {
    clearPrinterOutput();
    const { app, page } = await launch();
    await page.getByTestId('printer-select').selectOption(TEST_PRINTER);
    await page.getByTestId('test-print').click();
    await expect(page.getByTestId('message')).toContainText('Windows accepted', { timeout: 60_000 });
    const [out] = await waitForPrinterOutput();
    const info = execFileSync('pdfinfo', [out!]).toString();
    expect(info).toMatch(/Pages:\s+1\n/);
    expect(info).toMatch(/Page size:\s+595(\.\d+)? x 84[12](\.\d+)? pts \(A4\)/);
    await app.close();
  });

  test('prints the selected pages, blocks double clicks and asks before reprinting', async () => {
    clearPrinterOutput();
    const { app, page } = await launch();
    await page.getByTestId('printer-select').selectOption(TEST_PRINTER);
    await openFile(app, page, 'a4-3-pages.pdf');
    await page.getByTestId('page-range').fill('1,3');
    // Two rapid clicks must produce one job.
    await page.getByTestId('print-button').dblclick();
    await expect(page.getByTestId('message')).toContainText('Windows accepted 2 page(s)', { timeout: 60_000 });
    const [out] = await waitForPrinterOutput();
    const info = execFileSync('pdfinfo', [out!]).toString();
    expect(info).toMatch(/Pages:\s+2\n/);
    expect(info).toMatch(/\(A4\)/);
    await page.waitForTimeout(3000);
    expect(fs.readdirSync(PRINTER_OUTPUT_DIR).filter((f) => f.endsWith('.pdf'))).toHaveLength(1);
    await expect(page.getByTestId('history-row')).toHaveCount(1);
    await expect(page.getByTestId('history-row').first()).toHaveAttribute('data-state', 'spooled');

    // A second print of the same file needs explicit confirmation.
    await page.getByTestId('print-button').click();
    await expect(page.getByTestId('confirm-text')).toContainText('already sent to');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('history-row')).toHaveCount(1);

    // The operator records the physical outcome.
    await page.getByRole('button', { name: 'Printed', exact: true }).click();
    await expect(page.getByTestId('history-row').first()).toHaveAttribute('data-state', 'confirmed_printed');
    await app.close();
  });

  test('grayscale image prints rotated onto A4 with its aspect ratio intact and no colour', async () => {
    clearPrinterOutput();
    const { app, page } = await launch();
    await page.getByTestId('printer-select').selectOption(TEST_PRINTER);
    await openFile(app, page, 'landscape-photo.jpg');
    await page.getByTestId('color').selectOption('grayscale');
    await page.getByTestId('print-button').click();
    await expect(page.getByTestId('message')).toContainText('Windows accepted', { timeout: 60_000 });
    const [out] = await waitForPrinterOutput();
    const info = execFileSync('pdfinfo', [out!]).toString();
    // The spooler receives a landscape job on A4 paper: the paper stays portrait, the content is rotated.
    expect(info).toMatch(/\(A4\)/);
    const ppmBase = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-ppm-')), 'page');
    execFileSync('pdftoppm', ['-r', '30', '-singlefile', out!, ppmBase]);
    const ppm = fs.readFileSync(`${ppmBase}.ppm`);
    const header = ppm.subarray(0, 20).toString('latin1').split(/\s+/);
    const width = Number(header[1]);
    const height = Number(header[2]);
    const offset = ppm.length - width * height * 3;
    let maxSpread = 0;
    let minX = width, maxX = 0, minY = height, maxY = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = offset + (y * width + x) * 3;
        const r = ppm[i]!, g = ppm[i + 1]!, b = ppm[i + 2]!;
        maxSpread = Math.max(maxSpread, Math.max(r, g, b) - Math.min(r, g, b));
        if (r < 128) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
    }
    expect(maxSpread).toBeLessThanOrEqual(8);
    // The 1200x800 photo's black border, rotated: 800 wide by 1200 tall.
    const ratio = (maxY - minY + 1) / (maxX - minX + 1);
    expect(ratio).toBeGreaterThan(1.42);
    expect(ratio).toBeLessThan(1.58);
    // Fitted: it fills nearly the full A4 height inside the 6 mm margin.
    expect((maxY - minY + 1) / height).toBeGreaterThan(0.9);
    await app.close();
  });

  test('actual size prints an A4 PDF at 100%', async () => {
    clearPrinterOutput();
    const { app, page } = await launch();
    await page.getByTestId('printer-select').selectOption(TEST_PRINTER);
    await openFile(app, page, 'a4-3-pages.pdf');
    await page.getByTestId('page-range').fill('2');
    await page.getByLabel('Scaling').selectOption('actual');
    await page.getByTestId('print-button').click();
    await expect(page.getByTestId('message')).toContainText('Windows accepted 1 page(s)', { timeout: 60_000 });
    const [out] = await waitForPrinterOutput();
    const ppmBase = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-ppm-')), 'page');
    execFileSync('pdftoppm', ['-r', '100', '-gray', '-singlefile', out!, ppmBase]);
    const pgm = fs.readFileSync(`${ppmBase}.pgm`);
    const header = pgm.subarray(0, 20).toString('latin1').split(/\s+/);
    const width = Number(header[1]);
    const height = Number(header[2]);
    const offset = pgm.length - width * height;
    // Find the 10 mm inset border drawn in the fixture along the middle row.
    const row = Math.floor(height / 2);
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (pgm[offset + row * width + x]! < 128) {
        if (left < 0) left = x;
        right = x;
      }
    }
    const mmPerPx = 25.4 / 100;
    expect(Math.abs(left * mmPerPx - 10)).toBeLessThan(1);
    expect(Math.abs((right - left) * mmPerPx - 190)).toBeLessThan(1.5);
    await app.close();
  });
});
