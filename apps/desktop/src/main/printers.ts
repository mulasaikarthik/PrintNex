import type { PrinterSummary } from '../common/api';

interface RawPrinter {
  name: string;
  displayName?: string;
  description?: string;
  options?: object;
  // Older Electron versions and some platforms add these.
  status?: unknown;
  isDefault?: unknown;
}

const CUPS_STATES: Record<string, string> = { '3': 'Idle', '4': 'Printing', '5': 'Stopped' };

/**
 * Windows PRINTER_STATUS_* flags (winspool.h), used if the platform reports a
 * numeric status.
 */
const WINDOWS_STATUS_FLAGS: Array<[number, string]> = [
  [0x00000001, 'Paused'],
  [0x00000002, 'Error'],
  [0x00000004, 'Deleting'],
  [0x00000008, 'Paper jam'],
  [0x00000010, 'Out of paper'],
  [0x00000020, 'Manual feed'],
  [0x00000040, 'Paper problem'],
  [0x00000080, 'Offline'],
  [0x00000200, 'Busy'],
  [0x00000400, 'Printing'],
  [0x00000800, 'Output bin full'],
  [0x00001000, 'Not available'],
  [0x00002000, 'Waiting'],
  [0x00004000, 'Processing'],
  [0x00008000, 'Initializing'],
  [0x00010000, 'Warming up'],
  [0x00020000, 'Toner low'],
  [0x00040000, 'No toner'],
  [0x00080000, 'Page punt'],
  [0x00100000, 'User intervention needed'],
  [0x00200000, 'Out of memory'],
  [0x00400000, 'Door open'],
  [0x00800000, 'Server unknown'],
  [0x01000000, 'Power save']
];

/**
 * Turns whatever status the OS reported into a short label. Returns null when
 * nothing was reported: we never invent a status.
 */
export function describePrinterStatus(printer: RawPrinter): string | null {
  const options = (printer.options ?? {}) as Record<string, unknown>;
  const cupsState = options['printer-state'];
  if (typeof cupsState === 'string' && CUPS_STATES[cupsState]) {
    const reasons = options['printer-state-reasons'];
    const label = CUPS_STATES[cupsState]!;
    return typeof reasons === 'string' && reasons !== 'none' ? `${label} (${reasons})` : label;
  }
  const raw = printer.status ?? options['status'];
  const numeric = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : null;
  if (numeric !== null) {
    if (numeric === 0) return 'Ready';
    const labels = WINDOWS_STATUS_FLAGS.filter(([flag]) => (numeric & flag) !== 0).map(([, l]) => l);
    return labels.length ? labels.join(', ') : `Status code ${numeric}`;
  }
  return null;
}

export function summarisePrinters(raw: RawPrinter[]): PrinterSummary[] {
  return raw
    .filter((p) => typeof p.name === 'string' && p.name.length > 0)
    .map((p) => {
      const options = (p.options ?? {}) as Record<string, unknown>;
      return {
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description ?? '',
        isDefault: p.isDefault === true || options['is-default'] === 'true' || options['isDefault'] === 'true',
        status: describePrinterStatus(p)
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}
