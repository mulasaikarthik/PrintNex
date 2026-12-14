import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDocument = pdfjs.PDFDocumentProxy;

/** Opens a PDF with PDF.js using only assets served by the app itself. */
const loadingTasks = new WeakMap<PdfDocument, pdfjs.PDFDocumentLoadingTask>();

export async function openPdf(bytes: Uint8Array): Promise<PdfDocument> {
  const assets = new URL('./pdfjs/', document.baseURI).href;
  const task = pdfjs.getDocument({
    // PDF.js takes ownership of the buffer, so give it a copy.
    data: bytes.slice(),
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
    enableXfa: false,
    useSystemFonts: false
  });
  try {
    const doc = await task.promise;
    loadingTasks.set(doc, task);
    return doc;
  } catch (error) {
    void task.destroy();
    throw error;
  }
}

/** Frees the document and its worker. */
export async function closePdf(doc: PdfDocument): Promise<void> {
  await loadingTasks.get(doc)?.destroy();
  loadingTasks.delete(doc);
}

export function describePdfError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'PasswordException') return 'This PDF is password-protected. Remove the password and try again.';
  if (name === 'InvalidPDFException') return 'This PDF is damaged or not a real PDF.';
  return 'This PDF could not be read.';
}

/** Page size in PDF points, after the page's own rotation is applied. */
export async function pageSizePt(doc: PdfDocument, pageNumber: number): Promise<{ widthPt: number; heightPt: number }> {
  const page = await doc.getPage(pageNumber);
  const vp = page.getViewport({ scale: 1 });
  return { widthPt: vp.width, heightPt: vp.height };
}
