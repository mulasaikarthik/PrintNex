import type { FileKind } from '@printnex/shared';
import { api, unwrap } from './api';
import { pointsToMm, type SizeMm } from './layout';
import { closePdf, describePdfError, openPdf, type PdfDocument } from './pdf';

export interface LoadedPreview {
  pdf: PdfDocument | null;
  imageUrl: string | null;
  pageSizes: SizeMm[];
}

/** Loads a file already imported in the main process for on-screen preview. */
export async function loadPreview(fileId: string, kind: FileKind): Promise<LoadedPreview> {
  const bytes = unwrap(await api.files.read(fileId));
  if (kind === 'pdf') {
    let pdf: PdfDocument;
    try {
      pdf = await openPdf(bytes);
    } catch (error) {
      throw new Error(describePdfError(error));
    }
    const sizes: SizeMm[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const vp = (await pdf.getPage(i)).getViewport({ scale: 1 });
      sizes.push(pointsToMm(vp.width, vp.height));
    }
    return { pdf, imageUrl: null, pageSizes: sizes };
  }
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: kind === 'png' ? 'image/png' : 'image/jpeg' }));
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This image is damaged or in an unsupported format.');
  }
  return { pdf: null, imageUrl: url, pageSizes: [{ widthMm: img.naturalWidth, heightMm: img.naturalHeight }] };
}

export function releasePreview(p: LoadedPreview | null): void {
  if (!p) return;
  if (p.pdf) void closePdf(p.pdf);
  if (p.imageUrl) URL.revokeObjectURL(p.imageUrl);
}
