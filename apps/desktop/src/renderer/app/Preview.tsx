import { useEffect, useRef, useState } from 'react';
import type { SizeMm } from '../lib/layout';
import type { PdfDocument } from '../lib/pdf';

const THUMB_WIDTH = 150;
export const MAX_THUMBNAILS = 120;

export function describeSize(size: SizeMm, isImage: boolean): string {
  if (isImage) return `${Math.round(size.widthMm)} × ${Math.round(size.heightMm)} px`;
  const w = Math.round(size.widthMm);
  const h = Math.round(size.heightMm);
  const portrait = h >= w;
  const [s, l] = portrait ? [w, h] : [h, w];
  const named = Math.abs(s - 210) <= 2 && Math.abs(l - 297) <= 2 ? 'A4' : Math.abs(s - 216) <= 2 && Math.abs(l - 279) <= 2 ? 'Letter' : null;
  return `${named ? `${named} ` : ''}${w} × ${h} mm`;
}

function PdfThumb({ pdf, pageNumber, grayscale }: { pdf: PdfDocument; pageNumber: number; grayscale: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled || !ref.current) return;
        const base = page.getViewport({ scale: 1 });
        const scale = (THUMB_WIDTH * window.devicePixelRatio) / base.width;
        const viewport = page.getViewport({ scale });
        const canvas = ref.current;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const render = page.render({ canvas, viewport, background: '#ffffff' });
        task = render;
        await render.promise;
      } catch (error) {
        if (!cancelled && (error as { name?: string })?.name !== 'RenderingCancelledException') setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, pageNumber]);
  if (failed) return <div className="flex h-40 items-center justify-center text-xs text-red-600">Page {pageNumber} failed to render</div>;
  return <canvas ref={ref} style={{ width: THUMB_WIDTH, filter: grayscale ? 'grayscale(1)' : undefined }} className="block h-auto bg-white" />;
}

export function Preview(props: {
  pdf: PdfDocument | null;
  imageUrl: string | null;
  pageSizes: SizeMm[];
  selected: Set<number> | null;
  grayscale: boolean;
}) {
  const { pdf, imageUrl, pageSizes, selected, grayscale } = props;
  const count = pageSizes.length;
  const shown = Math.min(count, MAX_THUMBNAILS);
  return (
    <div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-4" data-testid="preview-grid">
        {Array.from({ length: shown }, (_, i) => i + 1).map((n) => {
          const isSelected = !selected || selected.has(n);
          return (
            <figure
              key={n}
              data-testid="preview-page"
              className={`rounded-lg border p-2 transition ${isSelected ? 'border-indigo-300 bg-white shadow-sm' : 'border-slate-200 bg-slate-50 opacity-40'}`}
            >
              <div className="flex justify-center overflow-hidden rounded border border-slate-200 bg-white">
                {pdf ? (
                  <PdfThumb pdf={pdf} pageNumber={n} grayscale={grayscale} />
                ) : imageUrl ? (
                  <img src={imageUrl} alt="Uploaded image" style={{ width: THUMB_WIDTH, filter: grayscale ? 'grayscale(1)' : undefined }} />
                ) : null}
              </div>
              <figcaption className="mt-2 flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium">Page {n}</span>
                <span>{describeSize(pageSizes[n - 1]!, !pdf)}</span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      {count > shown && (
        <p className="mt-3 text-xs text-slate-500">
          Showing the first {shown} of {count} pages. All selected pages will print.
        </p>
      )}
    </div>
  );
}
