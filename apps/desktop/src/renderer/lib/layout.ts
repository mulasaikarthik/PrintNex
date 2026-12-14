import { A4_MM, type Orientation } from '@printnex/shared';

/** Safety margin in "fit" mode, wider than the unprintable edge of most office printers. */
export const FIT_MARGIN_MM = 6;
/** Upper bound on pixels for one rendered page (about A4 at 300 DPI plus headroom). */
export const MAX_PAGE_PIXELS = 3600 * 3600;

const MM_PER_PT = 25.4 / 72;

export interface SizeMm {
  widthMm: number;
  heightMm: number;
}

export type SheetOrientation = 'portrait' | 'landscape';

export function pointsToMm(widthPt: number, heightPt: number): SizeMm {
  return { widthMm: widthPt * MM_PER_PT, heightMm: heightPt * MM_PER_PT };
}

/** "auto" follows the shape of the first printed page. */
export function chooseOrientation(option: Orientation, firstPage: SizeMm): SheetOrientation {
  if (option !== 'auto') return option;
  return firstPage.widthMm > firstPage.heightMm ? 'landscape' : 'portrait';
}

export function sheetSize(orientation: SheetOrientation): SizeMm {
  return orientation === 'portrait'
    ? { widthMm: A4_MM.width, heightMm: A4_MM.height }
    : { widthMm: A4_MM.height, heightMm: A4_MM.width };
}

export interface Placement extends SizeMm {
  /** Scale relative to the page's own physical size. */
  scale: number;
  marginMm: number;
}

/**
 * Places one page on an A4 sheet, always preserving aspect ratio.
 * fit:    scale up or down to fill the area inside FIT_MARGIN_MM.
 * actual: print at 100% with no margin; only shrink if the page is larger
 *         than the sheet. Edges may fall in the printer's unprintable area.
 */
export function placePage(page: SizeMm, sheet: SizeMm, scaling: 'fit' | 'actual'): Placement {
  if (!(page.widthMm > 0 && page.heightMm > 0)) throw new Error('Page has no size');
  const marginMm = scaling === 'fit' ? FIT_MARGIN_MM : 0;
  const areaW = sheet.widthMm - 2 * marginMm;
  const areaH = sheet.heightMm - 2 * marginMm;
  const fitScale = Math.min(areaW / page.widthMm, areaH / page.heightMm);
  // Treat sizes within 0.5% of the sheet as exact, so an A4 PDF prints at 100%.
  const scale = scaling === 'fit' ? fitScale : fitScale >= 0.995 ? 1 : fitScale;
  return { widthMm: page.widthMm * scale, heightMm: page.heightMm * scale, scale, marginMm };
}

/** Pixel size to render a placed page at the given DPI, capped to MAX_PAGE_PIXELS. */
export function renderPixels(placed: SizeMm, dpi: number, maxPixels = MAX_PAGE_PIXELS): { width: number; height: number } {
  let width = (placed.widthMm / 25.4) * dpi;
  let height = (placed.heightMm / 25.4) * dpi;
  const total = width * height;
  if (total > maxPixels) {
    const k = Math.sqrt(maxPixels / total);
    width *= k;
    height *= k;
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

/** Converts RGBA pixels to grayscale in place using Rec. 601 luma. */
export function toGrayscale(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    data[i] = y;
    data[i + 1] = y;
    data[i + 2] = y;
  }
}
