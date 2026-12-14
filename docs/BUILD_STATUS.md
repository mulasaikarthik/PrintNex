# PrintNex build status

Last updated: 14 December 2026, **Stage 1 complete and reviewed** (foundation and Windows print engine). Next: Stage 2.

## Stage 1 review (14 Dec 2026)

Fresh run of typecheck, unit tests, builds and all e2e tests: no unresolved
errors. Fixes made during the review, without changing the print engine design:

- Printer selection no longer calls a state setter inside another state
  update (could misfire under React StrictMode).
- The attempt log's atomic rename retries for up to ~1 s when Windows reports
  EPERM/EBUSY/EACCES (antivirus or backup tools briefly locking the file).
- New e2e test: dropping an item that is not a local file is rejected.

## Completed in Stage 1

| Feature | How it was verified |
| --- | --- |
| npm workspaces monorepo (`apps/web`, `apps/desktop`, `packages/shared`, `supabase/migrations`, `docs`, `tests`) | `npm install`, `npm run build`, `npm run typecheck` |
| Printer detection with `getPrintersAsync`, names and OS-reported status | E2E against a CUPS virtual printer (status "Idle"); unit tests for Windows status flags |
| Explicit printer selection, remembered between runs, never auto-switched | E2E: unknown printer fails with "never switches to a different printer"; UI blocks printing if the chosen printer disappears |
| Open PDF, JPG, PNG via file dialog or drag and drop; type checked by content | E2E: fake `.pdf`, damaged PDF and non-file drops rejected; unit tests for magic bytes. Dropping a real file from Explorer is a manual test |
| Preview with accurate page counts and page sizes (PDF.js) | E2E: 3-page A4, mixed A4/landscape/Letter, JPG, PNG |
| Copies, page ranges, A4, orientation (auto/portrait/landscape), colour/grayscale, duplex (simplex/long/short edge), fit/actual size | Unit tests for ranges, layout, options mapping; E2E prints through a real spooler |
| Rendering waits for every page before printing (300 DPI, decoded images) | E2E: spooled output has content on every page |
| Silent printing with Electron `webContents.print` | E2E: jobs reach the CUPS spooler; output PDFs inspected with `pdfinfo`/`pdftoppm` |
| Print fidelity | E2E: "Actual size" A4 PDF prints at 100% (10 mm border measured at 10 ± 1 mm); landscape photo keeps aspect ratio; grayscale output has no colour |
| Test Print button (A4 test page: colour, gray ramp, 150 mm ruler, text sizes, 10 mm border) | E2E: one A4 page reaches the spooler |
| Persistent print-attempt log with crash recovery | Unit tests: fsync'd state changes, `sending` -> `uncertain` and `preparing` -> `failed` after restart, corrupt file kept aside |
| Duplicate-click prevention and reprint confirmation | E2E: double click creates one job; reprint of the same file asks first |
| No automatic retry of uncertain jobs; operator records physical outcome | Unit tests for the state machine; E2E "Printed" button |
| Spooler submission shown separately from confirmed printing | UI states "Sent to Windows print queue" vs "Printed (confirmed)" |
| Errors for invalid files, missing printers, render and print failures | E2E and unit tests above |
| Secure temp files (private folder, random names, overwrite then delete, stale cleanup) | Unit tests; E2E checks the copy is deleted on Remove |
| Security: context isolation, sandbox, no Node in renderers, restricted preload, IPC validation, strict CSP, navigation blocked | E2E checks `require`/`process` absent, web preferences, malformed IPC rejected, navigation blocked; unit test for path traversal |
| Web app placeholder (Next.js + Tailwind) with `/api/health` | `next build`; `curl /api/health` returned `{"status":"ok"}` |

## Not verified (needs you, on Windows)

Automated tests ran on Linux with a CUPS-PDF virtual printer, which uses the
same Electron/Chromium print code but not the Windows spooler or real drivers.
Physical printing on Windows has **not** been tested. Follow
[`MANUAL_PRINTER_TESTS.md`](MANUAL_PRINTER_TESTS.md).

## Remaining work (later stages)

- Stage 2: Supabase schema and RLS, shop accounts (Supabase Auth), private
  storage, customer QR upload flow and print requests in `apps/web`.
- Desktop: sign in, receive approved requests from Supabase, approval queue.
- Subscription: 14-day trial, ₹250/month billing.
- Windows installer (electron-builder NSIS), code signing, auto-update.

## Commands

Run from the repository root. Requires Node.js 22.13 or newer.

| Command | What it does |
| --- | --- |
| `npm install` | Install all workspaces (downloads Electron) |
| `npm run desktop:start` | Build and run the desktop app (production mode, `app://printnex`) |
| `npm run desktop:dev` | Desktop app with hot reload (Vite dev server at http://127.0.0.1:5173, used by the app internally) |
| `npm run web:dev` | Web app at http://localhost:3000 (health check: http://localhost:3000/api/health) |
| `npm run build` | Build desktop and web |
| `npm run typecheck` | TypeScript checks in every workspace |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Desktop end-to-end tests (Playwright + Electron) |

### End-to-end tests with a virtual printer

Without extra setup, `npm run test:e2e` runs every test except the spooler
tests. To include them, point the tests at a printer that writes PDFs to a
folder (Linux: CUPS-PDF):

```bash
sudo apt-get install cups printer-driver-cups-pdf poppler-utils xvfb
sudo lpadmin -p PDF_Test_Printer -E -v cups-pdf:/ -m lsb/usr/cups-pdf/CUPS-PDF_opt.ppd
# set "Out /var/spool/cups-pdf/out" in /etc/cups/cups-pdf.conf, create the folder
PRINTNEX_E2E_PRINTER=PDF_Test_Printer PRINTNEX_E2E_PRINTER_OUTPUT=/var/spool/cups-pdf/out \
  xvfb-run -a npm run test:e2e
```

Run as a normal user: Chromium's sandbox will not start as root. Make sure
the CUPS scheduler is running (`lpstat -p`); if it is stopped, the spooler
tests time out.

### Latest results (14 Dec 2026 review, Linux, Electron 45.7.0)

- `npm test`: 32 passed
- `npm run test:e2e` with CUPS-PDF: 14 passed
- `npm run typecheck`, `npm run build`: pass

## Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | Not used yet (Stage 2) |
| `SUPABASE_SERVICE_ROLE_KEY` | web, server only | Not used yet (Stage 2). Never expose to the browser |
| `PRINTNEX_DEV_SERVER_URL` | desktop | Set by `desktop:dev`; ignored in packaged builds |
| `PRINTNEX_USER_DATA_DIR` | desktop | Tests only: isolates the attempt log |
| `PRINTNEX_E2E_PRINTER`, `PRINTNEX_E2E_PRINTER_OUTPUT` | e2e tests | Virtual printer name and its output folder |

Copy `apps/web/.env.example` to `apps/web/.env.local` when Stage 2 needs it.

## Data locations (desktop)

- Print-attempt log: `%APPDATA%\@printnex\desktop\print-attempts.json`
  (Electron `userData`).
- Temporary copies: `%TEMP%\printnex-jobs-*`, deleted on Remove, on exit, and
  at next start if left by a crash.

## Known limitations

- **Spooled is not printed.** Electron reports when Windows accepts a job,
  not when paper comes out. The operator confirms with "Printed" / "Not
  printed".
- **Printer status** depends on what Windows reports to Electron; many drivers
  report nothing, shown as "Not reported by the system". "Windows default" may
  not be marked for the same reason.
- **Duplex** cannot be detected in advance; on printers without it Windows
  prints one-sided.
- **Raster printing.** Pages are printed as 300 DPI images. Text is sharp at
  normal sizes, but jobs are larger than vector PDFs and long documents take
  longer to prepare (limit: 300 pages, 100 MB per file).
- **Mixed orientation PDFs** print on one orientation (from the first printed
  page, or the one chosen); other pages are scaled to fit.
- **Images** are always fitted to the page (they carry no reliable physical size).
- **Actual size** prints with no margin, so content within about 4 mm of the
  edge may be cut by the printer.
- Password-protected PDFs are rejected.
- Secure delete overwrites before deleting, but SSDs may keep old blocks.
- No installer yet: run from source with `npm run desktop:start`.
- Next.js pulls in `sharp` (libvips, LGPL-3.0, dynamically linked) for image
  optimisation in the web app only. All other dependencies are MIT/Apache-2.0.
