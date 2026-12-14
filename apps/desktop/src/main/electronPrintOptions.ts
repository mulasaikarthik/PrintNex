import type { PrintOptions } from '@printnex/shared';
import type { WebContentsPrintOptions } from 'electron';

/**
 * Maps PrintNex options onto Electron's webContents.print() options.
 *
 * - silent + an explicit deviceName: the job goes only to the chosen printer.
 * - Margins are "none" because the print page lays out each A4 sheet itself
 *   (including a safety margin in "fit" mode).
 * - Copies are collated by the driver; page selection is done by rendering
 *   only the chosen pages, so pageRanges is not used.
 */
export function buildElectronPrintOptions(
  printerName: string,
  options: PrintOptions,
  orientation: 'portrait' | 'landscape'
): WebContentsPrintOptions {
  if (!printerName) throw new Error('A printer name is required');
  return {
    silent: true,
    deviceName: printerName,
    printBackground: true,
    color: options.colorMode === 'color',
    landscape: orientation === 'landscape',
    copies: options.copies,
    collate: true,
    duplexMode: options.duplex,
    pageSize: 'A4',
    margins: { marginType: 'none' },
    scaleFactor: 100,
    pagesPerSheet: 1
  };
}
