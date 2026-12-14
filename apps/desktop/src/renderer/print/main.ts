// Hidden print window: renders every requested page to an image at print
// resolution, waits until each image is decoded, then tells the main process
// it can call print(). Nothing here talks to a printer directly.
import { AnnotationMode } from 'pdfjs-dist';
import { MAX_PAGES_PER_JOB, PRINT_RENDER_DPI, parsePageRange, type ColorMode, type PrintOptions } from '@printnex/shared';
import type { PrintJobPayload } from '../../common/api';
import {
  chooseOrientation,
  placePage,
  pointsToMm,
  renderPixels,
  sheetSize,
  toGrayscale,
  type SheetOrientation,
  type SizeMm
} from '../lib/layout';
import { closePdf, describePdfError, openPdf } from '../lib/pdf';

class JobError extends Error {}

const container = document.getElementById('sheets')!;
const objectUrls: string[] = [];

function setPageOrientation(orientation: SheetOrientation): void {
  const style = document.createElement('style');
  style.textContent = `@page { size: A4 ${orientation}; margin: 0; }`;
  document.head.appendChild(style);
}

function addSheet(sheet: SizeMm, marginMm = 0): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'sheet';
  div.style.width = `${sheet.widthMm}mm`;
  // A hair under the full height avoids a blank trailing page from rounding.
  div.style.height = `${sheet.heightMm - 0.4}mm`;
  div.style.padding = `${marginMm}mm`;
  container.appendChild(div);
  return div;
}

async function addImage(sheetEl: HTMLElement, blob: Blob, placed: SizeMm): Promise<void> {
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  const img = new Image();
  img.src = url;
  img.style.width = `${placed.widthMm}mm`;
  img.style.height = `${placed.heightMm}mm`;
  sheetEl.appendChild(img);
  // decode() resolves only when the full image is ready to paint.
  await img.decode();
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new JobError('Could not encode a page image.'))), 'image/png')
  );
}

async function renderPdf(bytes: Uint8Array, options: PrintOptions) {
  let doc;
  try {
    doc = await openPdf(bytes);
  } catch (error) {
    throw new JobError(describePdfError(error));
  }
  try {
    const range = parsePageRange(options.pageRange, doc.numPages);
    if (!range.ok) throw new JobError(range.error);
    if (range.pages.length > MAX_PAGES_PER_JOB) {
      throw new JobError(`That is ${range.pages.length} pages; print at most ${MAX_PAGES_PER_JOB} at a time.`);
    }
    const first = await doc.getPage(range.pages[0]!);
    const firstVp = first.getViewport({ scale: 1 });
    const orientation = chooseOrientation(options.orientation, pointsToMm(firstVp.width, firstVp.height));
    const sheet = sheetSize(orientation);
    setPageOrientation(orientation);

    for (const pageNumber of range.pages) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const placed = placePage(pointsToMm(base.width, base.height), sheet, options.scaling);
      const px = renderPixels(placed, PRINT_RENDER_DPI);
      const viewport = page.getViewport({ scale: px.width / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new JobError('Could not create a drawing surface.');
      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        intent: 'print',
        annotationMode: AnnotationMode.ENABLE_STORAGE,
        background: '#ffffff'
      }).promise;
      if (options.colorMode === 'grayscale') grayscaleCanvas(ctx, canvas);
      const blob = await canvasToPng(canvas);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      await addImage(addSheet(sheet, placed.marginMm), blob, placed);
    }
    return { documentPageCount: doc.numPages, printedPageCount: range.pages.length, orientation };
  } finally {
    await closePdf(doc);
  }
}

function grayscaleCanvas(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  toGrayscale(image.data);
  ctx.putImageData(image, 0, 0);
}

async function renderImage(bytes: Uint8Array, mime: string, options: PrintOptions) {
  const range = parsePageRange(options.pageRange, 1);
  if (!range.ok) throw new JobError(range.error);
  let blob: Blob = new Blob([bytes.slice()], { type: mime });
  const probe = new Image();
  const probeUrl = URL.createObjectURL(blob);
  probe.src = probeUrl;
  try {
    await probe.decode();
  } catch {
    throw new JobError('This image is damaged or in an unsupported format.');
  } finally {
    URL.revokeObjectURL(probeUrl);
  }
  // naturalWidth/Height already include EXIF rotation.
  const w = probe.naturalWidth;
  const h = probe.naturalHeight;
  if (!w || !h) throw new JobError('This image has no size.');
  const relative: SizeMm = { widthMm: w, heightMm: h };
  const orientation = chooseOrientation(options.orientation, relative);
  const sheet = sheetSize(orientation);
  setPageOrientation(orientation);
  // Images carry no reliable physical size, so they are always fitted.
  const placed = placePage(relative, sheet, 'fit');

  if (options.colorMode === 'grayscale') {
    const px = renderPixels(placed, PRINT_RENDER_DPI);
    const scale = Math.min(1, px.width / w);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
    grayscaleCanvas(ctx, canvas);
    blob = await canvasToPng(canvas);
  }
  await addImage(addSheet(sheet, placed.marginMm), blob, placed);
  return { documentPageCount: 1, printedPageCount: 1, orientation };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildTestPage(info: { printerName: string; attemptId: string; createdAt: string; colorMode: ColorMode }) {
  setPageOrientation('portrait');
  const sheet = addSheet(sheetSize('portrait'));
  sheet.classList.add('test');
  const frame = el('div', 'frame');
  sheet.appendChild(frame);

  frame.appendChild(el('h1', undefined, 'PrintNex test page'));
  const meta = el('div', 'meta');
  const rows: Array<[string, string]> = [
    ['Printer', info.printerName],
    ['Sent at', new Date(info.createdAt).toLocaleString()],
    ['Colour mode', info.colorMode === 'color' ? 'Colour' : 'Grayscale'],
    ['Paper', 'A4 portrait (210 × 297 mm)'],
    ['Attempt ID', info.attemptId]
  ];
  for (const [k, v] of rows) {
    const line = el('div');
    line.appendChild(el('b', undefined, k));
    line.appendChild(document.createTextNode(v));
    meta.appendChild(line);
  }
  frame.appendChild(meta);

  frame.appendChild(el('h2', undefined, 'Colour'));
  const colors = el('div', 'row');
  const swatches: Array<[string, string, string]> = [
    ['Cyan', '#00aeef', '#000'],
    ['Magenta', '#ec008c', '#fff'],
    ['Yellow', '#fff200', '#000'],
    ['Black', '#000000', '#fff'],
    ['Red', '#ff0000', '#fff'],
    ['Green', '#00a651', '#fff'],
    ['Blue', '#0054a6', '#fff']
  ];
  for (const [name, bg, fg] of swatches) {
    const s = el('div', 'swatch', name);
    s.style.background = bg;
    s.style.color = fg;
    colors.appendChild(s);
  }
  frame.appendChild(colors);

  frame.appendChild(el('h2', undefined, 'Gray levels (0% to 100%)'));
  const grays = el('div', 'row');
  for (let i = 0; i <= 10; i++) {
    const v = Math.round(255 - (255 * i) / 10);
    const s = el('div', 'swatch', `${i * 10}%`);
    s.style.width = '13mm';
    s.style.background = `rgb(${v},${v},${v})`;
    s.style.color = i > 5 ? '#fff' : '#000';
    grays.appendChild(s);
  }
  frame.appendChild(grays);

  frame.appendChild(el('h2', undefined, 'Scale check: each mark is 10 mm. The ruler must measure 150 mm.'));
  const ruler = el('div', 'ruler');
  for (let mm = 0; mm <= 150; mm += 5) {
    const tick = el('span');
    tick.style.left = `${mm}mm`;
    tick.style.height = mm % 10 === 0 ? '4mm' : '2mm';
    ruler.appendChild(tick);
    if (mm % 10 === 0) {
      const label = el('em', undefined, String(mm / 10));
      label.style.left = `${mm}mm`;
      ruler.appendChild(label);
    }
  }
  frame.appendChild(ruler);

  frame.appendChild(el('h2', undefined, 'Text sizes'));
  const sizes = el('div', 'sizes');
  for (const pt of [6, 8, 10, 12, 14]) {
    const p = el('p', undefined, `${pt} pt: The quick brown fox jumps over the lazy dog 0123456789. मुद्रण परीक्षण`);
    p.style.fontSize = `${pt}pt`;
    sizes.appendChild(p);
  }
  frame.appendChild(sizes);

  frame.appendChild(
    el(
      'div',
      'footer',
      'The border is 10 mm from every edge of the A4 sheet. If any side of the border is missing, the printer is cropping or scaling the page.'
    )
  );
}

async function settle(): Promise<void> {
  await document.fonts.ready;
  // Give layout one more turn; rAF is not used because hidden windows may not paint.
  await new Promise((r) => setTimeout(r, 50));
}

async function main(): Promise<void> {
  let job: PrintJobPayload;
  try {
    job = await window.printJob.getJob();
  } catch {
    window.printJob.fail('The print job could not be loaded.');
    return;
  }
  try {
    let report;
    if (job.kind === 'test') {
      buildTestPage(job.test);
      report = { documentPageCount: 1, printedPageCount: 1, orientation: 'portrait' as const };
    } else if (job.fileKind === 'pdf') {
      report = await renderPdf(job.bytes, job.options);
    } else {
      report = await renderImage(job.bytes, job.fileKind === 'png' ? 'image/png' : 'image/jpeg', job.options);
    }
    await settle();
    window.printJob.ready(report);
  } catch (error) {
    window.printJob.fail(error instanceof JobError ? error.message : 'The document could not be prepared for printing.');
  }
}

window.addEventListener('beforeunload', () => objectUrls.forEach((u) => URL.revokeObjectURL(u)));
void main();
