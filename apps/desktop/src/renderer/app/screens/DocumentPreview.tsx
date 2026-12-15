import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_PRINT_OPTIONS,
  FILE_KIND_LABEL,
  MAX_COPIES,
  MAX_PAGES_PER_JOB,
  parsePageRange,
  type PrintAttempt,
  type PrintOptions
} from '@printnex/shared';
import type { ImportedFile, IpcResult, PrintOutcome, PrinterSummary } from '../../../common/api';
import { pointsToMm, type SizeMm } from '../../lib/layout';
import { closePdf, describePdfError, openPdf, type PdfDocument } from '../../lib/pdf';
import { History, StateBadge } from '../History';
import { Preview } from '../Preview';
import { Button, Card, Field, Notice, formatBytes, inputClass } from '../ui';

const api = window.printnex;
const PRINTER_KEY = 'printnex.selectedPrinter';

interface LoadedDoc {
  file: ImportedFile;
  pageSizes: SizeMm[];
  pdf: PdfDocument | null;
  imageUrl: string | null;
}

type Message = { tone: 'info' | 'warn' | 'error' | 'success'; text: string } | null;

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

/**
 * Local printing (Stage 1 print engine UI): open a file on this PC, preview it
 * and print. Works without sign-in or internet.
 */
export function DocumentPreview({ banner }: { banner?: ReactNode }) {
  // ---- printers ----
  const [printers, setPrinters] = useState<PrinterSummary[]>([]);
  const [printersLoading, setPrintersLoading] = useState(true);
  const [printerError, setPrinterError] = useState<string | null>(null);
  const [printerName, setPrinterName] = useState<string>('');
  const printerNameRef = useRef('');
  const [missingSaved, setMissingSaved] = useState<string | null>(null);

  const refreshPrinters = useCallback(async () => {
    setPrintersLoading(true);
    setPrinterError(null);
    try {
      const list = unwrap(await api.printers.list());
      setPrinters(list);
      // Keep the operator's choice even if it vanished; it is flagged below.
      if (!printerNameRef.current) {
        const saved = localStorage.getItem(PRINTER_KEY);
        if (saved && list.some((p) => p.name === saved)) {
          printerNameRef.current = saved;
          setPrinterName(saved);
        } else if (saved) {
          setMissingSaved(saved);
        }
      }
    } catch (error) {
      setPrinterError((error as Error).message);
    } finally {
      setPrintersLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPrinters();
  }, [refreshPrinters]);

  const selectedPrinter = printers.find((p) => p.name === printerName) ?? null;
  const printerMissing = printerName !== '' && !printersLoading && !selectedPrinter;

  const choosePrinter = (name: string) => {
    printerNameRef.current = name;
    setPrinterName(name);
    setMissingSaved(null);
    if (name) localStorage.setItem(PRINTER_KEY, name);
  };

  // ---- document ----
  const [doc, setDoc] = useState<LoadedDoc | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const docRef = useRef<LoadedDoc | null>(null);

  const releaseDoc = useCallback((d: LoadedDoc | null) => {
    if (!d) return;
    if (d.pdf) void closePdf(d.pdf);
    if (d.imageUrl) URL.revokeObjectURL(d.imageUrl);
    void api.files.remove(d.file.fileId);
  }, []);

  const loadImported = useCallback(
    async (importPromise: Promise<IpcResult<ImportedFile | null>>) => {
      setDocError(null);
      setDocLoading(true);
      let file: ImportedFile | null = null;
      try {
        file = unwrap(await importPromise);
        if (!file) return;
        const bytes = unwrap(await api.files.read(file.fileId));
        let loaded: LoadedDoc;
        if (file.kind === 'pdf') {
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
          loaded = { file, pdf, pageSizes: sizes, imageUrl: null };
        } else {
          const url = URL.createObjectURL(new Blob([bytes.slice()], { type: file.kind === 'png' ? 'image/png' : 'image/jpeg' }));
          const img = new Image();
          img.src = url;
          try {
            await img.decode();
          } catch {
            URL.revokeObjectURL(url);
            throw new Error('This image is damaged or in an unsupported format.');
          }
          loaded = { file, pdf: null, imageUrl: url, pageSizes: [{ widthMm: img.naturalWidth, heightMm: img.naturalHeight }] };
        }
        releaseDoc(docRef.current);
        docRef.current = loaded;
        setDoc(loaded);
        setOptions((o) => ({ ...o, pageRange: '' }));
        setMessage(null);
      } catch (error) {
        if (file) void api.files.remove(file.fileId);
        setDocError((error as Error).message);
      } finally {
        setDocLoading(false);
      }
    },
    [releaseDoc]
  );

  useEffect(() => () => releaseDoc(docRef.current), [releaseDoc]);

  const clearDoc = () => {
    releaseDoc(docRef.current);
    docRef.current = null;
    setDoc(null);
    setMessage(null);
  };

  // ---- options ----
  const [options, setOptions] = useState<PrintOptions>(DEFAULT_PRINT_OPTIONS);
  const pageCount = doc?.pageSizes.length ?? 0;
  const range = useMemo(() => (pageCount ? parsePageRange(options.pageRange, pageCount) : null), [options.pageRange, pageCount]);
  const selectedPages = range?.ok ? new Set(range.pages) : null;
  const tooManyPages = range?.ok && range.pages.length > MAX_PAGES_PER_JOB;

  // ---- attempts ----
  const [attempts, setAttempts] = useState<PrintAttempt[]>([]);
  const refreshAttempts = useCallback(async () => {
    const result = await api.attempts.list();
    if (result.ok) setAttempts(result.data);
  }, []);
  useEffect(() => {
    void refreshAttempts();
    return api.attempts.onChange(() => void refreshAttempts());
  }, [refreshAttempts]);

  // ---- printing ----
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // guards against double clicks before React re-renders
  const [message, setMessage] = useState<Message>(null);
  const [confirm, setConfirm] = useState<{ text: string; run: () => void } | null>(null);

  const reportOutcome = (outcome: PrintOutcome, retry: () => void) => {
    if (outcome.type === 'busy') return setMessage({ tone: 'warn', text: outcome.message });
    if (outcome.type === 'needs_confirmation') return setConfirm({ text: outcome.message, run: retry });
    const a = outcome.attempt;
    const tone = a.state === 'spooled' ? 'success' : a.state === 'uncertain' ? 'warn' : 'error';
    setMessage({ tone, text: a.detail });
  };

  const runExclusive = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage({ tone: 'info', text: 'Preparing pages and sending to the printer…' });
    try {
      await fn();
    } catch (error) {
      setMessage({ tone: 'error', text: (error as Error).message });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const printDocument = (confirmReprint = false) =>
    runExclusive(async () => {
      if (!doc || !selectedPrinter) return;
      const outcome = unwrap(
        await api.print.document({ fileId: doc.file.fileId, printerName: selectedPrinter.name, options, ...(confirmReprint ? { confirmReprint: true } : {}) })
      );
      reportOutcome(outcome, () => void printDocument(true));
    });

  const printTest = () =>
    runExclusive(async () => {
      if (!selectedPrinter) return;
      const outcome = unwrap(await api.print.test({ printerName: selectedPrinter.name, colorMode: options.colorMode }));
      reportOutcome(outcome, () => undefined);
    });

  const markAttempt = async (attempt: PrintAttempt, outcome: 'confirmed_printed' | 'confirmed_not_printed') => {
    const result = await api.attempts.mark({ attemptId: attempt.id, outcome });
    if (!result.ok) setMessage({ tone: 'error', text: result.error });
  };

  const canPrint = !!doc && !!selectedPrinter && !!range?.ok && !tooManyPages && !busy;
  const isImage = doc && doc.file.kind !== 'pdf';

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">Document Preview</h1>
          <p className="mt-0.5 text-[13px] text-muted">Open a PDF or photo on this PC, check every page, then print. Works offline.</p>
        </div>
        {selectedPrinter && (
          <div className="text-right text-xs text-muted">
            Printing to <span className="font-medium text-ink">{selectedPrinter.displayName}</span>
          </div>
        )}
      </div>
      {banner && <div className="px-5 pt-3">{banner}</div>}

      <div className="grid min-h-0 flex-1 grid-cols-[340px_1fr] gap-4 overflow-hidden p-5 pt-4">
        <aside className="space-y-4 overflow-y-auto pr-1">
          <Card
            title="Printer"
            action={
              <Button onClick={() => void refreshPrinters()} disabled={printersLoading} className="!px-2 !py-1 text-xs">
                {printersLoading ? 'Refreshing…' : 'Refresh'}
              </Button>
            }
          >
            <div className="space-y-3">
              {printerError && <Notice tone="error">Could not list printers: {printerError}</Notice>}
              {!printersLoading && printers.length === 0 && !printerError && (
                <Notice tone="warn">No printers found. Install a printer in Windows Settings, then press Refresh.</Notice>
              )}
              {missingSaved && (
                <Notice tone="warn">
                  The printer used last time, "{missingSaved}", is not available. Choose a printer below. PrintNex never switches printers on its own.
                </Notice>
              )}
              <Field label="Selected printer">
                <select data-testid="printer-select" className={inputClass} value={printerName} onChange={(e) => choosePrinter(e.target.value)}>
                  <option value="">Choose a printer…</option>
                  {printerMissing && <option value={printerName}>{printerName} (not found)</option>}
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName}
                      {p.isDefault ? ' (Windows default)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
              {printerMissing && <Notice tone="error">"{printerName}" is no longer available. Printing is blocked until you choose an available printer.</Notice>}
              {selectedPrinter && (
                <dl className="grid grid-cols-[90px_1fr] gap-y-1 text-xs">
                  <dt className="text-muted">System name</dt>
                  <dd className="break-all text-ink">{selectedPrinter.name}</dd>
                  <dt className="text-muted">Status</dt>
                  <dd className="text-ink" data-testid="printer-status">
                    {selectedPrinter.status ?? 'Not reported by the system'}
                  </dd>
                  {selectedPrinter.description && (
                    <>
                      <dt className="text-muted">Description</dt>
                      <dd className="text-ink">{selectedPrinter.description}</dd>
                    </>
                  )}
                </dl>
              )}
              <Button onClick={() => void printTest()} disabled={!selectedPrinter || busy} className="w-full" data-testid="test-print">
                Print test page
              </Button>
            </div>
          </Card>

          <Card title="Print settings">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Copies">
                <input
                  data-testid="copies"
                  type="number"
                  min={1}
                  max={MAX_COPIES}
                  className={inputClass}
                  value={options.copies}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    setOptions({ ...options, copies: Math.min(MAX_COPIES, Math.max(1, Number.isFinite(n) ? n : 1)) });
                  }}
                />
              </Field>
              <Field label="Paper">
                <select className={inputClass} value="A4" disabled>
                  <option value="A4">A4</option>
                </select>
              </Field>
              <div className="col-span-2">
                <Field
                  label="Pages"
                  hint={
                    range && !range.ok ? (
                      <span className="text-red-600">{range.error}</span>
                    ) : tooManyPages ? (
                      <span className="text-red-600">At most {MAX_PAGES_PER_JOB} pages per job.</span>
                    ) : range?.ok ? (
                      `${range.pages.length} of ${pageCount} page${pageCount === 1 ? '' : 's'} selected. Leave blank for all; e.g. 1-3, 5`
                    ) : (
                      'Leave blank for all pages, or e.g. 1-3, 5'
                    )
                  }
                >
                  <input
                    data-testid="page-range"
                    className={inputClass}
                    placeholder="All pages"
                    value={options.pageRange}
                    disabled={!doc}
                    onChange={(e) => setOptions({ ...options, pageRange: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Orientation">
                <select className={inputClass} value={options.orientation} onChange={(e) => setOptions({ ...options, orientation: e.target.value as PrintOptions['orientation'] })}>
                  <option value="auto">Auto (match page)</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </Field>
              <Field label="Colour">
                <select data-testid="color" className={inputClass} value={options.colorMode} onChange={(e) => setOptions({ ...options, colorMode: e.target.value as PrintOptions['colorMode'] })}>
                  <option value="color">Colour</option>
                  <option value="grayscale">Grayscale</option>
                </select>
              </Field>
              <Field label="Two-sided">
                <select className={inputClass} value={options.duplex} onChange={(e) => setOptions({ ...options, duplex: e.target.value as PrintOptions['duplex'] })}>
                  <option value="simplex">One-sided</option>
                  <option value="longEdge">Two-sided, long edge</option>
                  <option value="shortEdge">Two-sided, short edge</option>
                </select>
              </Field>
              <Field label="Scaling">
                <select className={inputClass} value={options.scaling} onChange={(e) => setOptions({ ...options, scaling: e.target.value as PrintOptions['scaling'] })}>
                  <option value="fit">Fit to page</option>
                  <option value="actual">Actual size</option>
                </select>
              </Field>
            </div>
            <p className="mt-3 text-xs text-muted">
              Two-sided printing works only if the printer supports it; otherwise Windows prints one-sided.
              {isImage && ' Images are always fitted to the page.'}
            </p>
          </Card>
        </aside>

        <main className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          <Card
            title="Document"
            action={
              doc && (
                <Button onClick={clearDoc} disabled={busy} className="!px-2 !py-1 text-xs">
                  Remove
                </Button>
              )
            }
          >
            <div
              data-testid="dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files[0];
                if (file) void loadImported(api.files.importDropped(file));
              }}
              className={`flex items-center justify-between gap-4 rounded-lg border-2 border-dashed px-4 py-4 ${dragging ? 'border-brand bg-brand-soft' : 'border-line'}`}
            >
              {doc ? (
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium text-ink" data-testid="doc-name">
                    {doc.file.name}
                  </p>
                  <p className="text-muted" data-testid="doc-meta">
                    {FILE_KIND_LABEL[doc.file.kind]} · {formatBytes(doc.file.sizeBytes)} ·{' '}
                    <span data-testid="page-count">
                      {pageCount} page{pageCount === 1 ? '' : 's'}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted">{docLoading ? 'Opening…' : 'Drop a PDF, JPG or PNG here, or choose a file.'}</p>
              )}
              <Button onClick={() => void loadImported(api.files.openDialog())} disabled={docLoading || busy}>
                {doc ? 'Choose another file' : 'Choose file'}
              </Button>
            </div>
            {docError && (
              <div className="mt-3">
                <Notice tone="error">{docError}</Notice>
              </div>
            )}
          </Card>

          <div className="flex items-center gap-3">
            <Button variant="primary" onClick={() => void printDocument()} disabled={!canPrint} data-testid="print-button" className="px-6">
              {busy ? 'Printing…' : `Print${range?.ok ? ` ${range.pages.length} page${range.pages.length === 1 ? '' : 's'}` : ''}${options.copies > 1 ? ` × ${options.copies}` : ''}`}
            </Button>
            {!selectedPrinter && doc && <span className="text-sm text-muted">Choose a printer first.</span>}
          </div>
          {message && (
            <div data-testid="message">
              <Notice tone={message.tone}>{message.text}</Notice>
            </div>
          )}

          {doc && (
            <Card title="Preview">
              <Preview pdf={doc.pdf} imageUrl={doc.imageUrl} pageSizes={doc.pageSizes} selected={selectedPages} grayscale={options.colorMode === 'grayscale'} />
            </Card>
          )}

          <Card title="Recent prints on this PC">
            <p className="mb-3 text-xs text-muted">
              <StateBadge state="spooled" /> means Windows accepted the job. It does not prove paper came out. After checking the printer, mark the result.
            </p>
            <History attempts={attempts} onMark={(a, o) => void markAttempt(a, o)} />
          </Card>
        </main>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-6" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-surface p-5 shadow-xl">
            <h3 className="text-base font-semibold text-ink">Print this file again?</h3>
            <p className="mt-2 text-sm text-muted" data-testid="confirm-text">
              {confirm.text}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant="primary"
                data-testid="confirm-reprint"
                onClick={() => {
                  const run = confirm.run;
                  setConfirm(null);
                  run();
                }}
              >
                Print again
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
