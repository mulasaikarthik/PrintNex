# PrintNex build status

Last updated: 14 December 2026, **Stage 2 complete** (production UI,
authentication and database). Stage 1 (Windows print engine) is unchanged and
its tests still pass. Next: Stage 3 (customer uploads from the QR page,
payments, installer).

## Stage 2 summary

| Area | What was built | How it was verified |
| --- | --- | --- |
| Database | 4 migrations: 12 tables with foreign keys, checks and indexes; composite `(id, shop_id)` keys; RLS on every table; privileges revoked then granted per column; security-definer RPCs; private `job-files` bucket | `supabase/tests/rls_test.sql`: 60+ checks pass on PostgreSQL 16 with the real Supabase Auth schema (two tenants, anon, cross-shop reads/writes, device limit, trial reuse, job and attempt transitions, storage) |
| Onboarding + trial | `complete_shop_onboarding`: shop, owner, default prices and 14-day trial in one transaction; one trial per account ever (`profiles.trial_claimed_at`, not client-writable); repeat calls return the existing shop | SQL tests, including a deleted-and-recreated shop getting no new trial |
| Website auth | Sign up (email confirmation), log in, session cookies refreshed in `proxy.ts`, log out (POST, same-origin), forgot/reset password via `/auth/confirm` token links | `supabase/tests/web-auth-check.cjs` against real Supabase Auth (GoTrue) + `next start`: all 15 steps pass |
| Server-side authorization | `lib/auth/guards.ts`: `getVerifiedUser` (`auth.getUser()`), `requireShopAccess` (checks membership before any client `shop_id` is used), `assertSameOrigin`; route `POST /api/shops/[shopId]/devices/[deviceId]/revoke` | Unit tests; cross-shop revoke refused in the auth run |
| Website | Landing (animated product demo, original printer/QR/phone illustrations), How it works, Features, Pricing, Download, Login, Sign up, Forgot/Reset password, Help, Contact, Privacy and Terms (marked **draft for owner review**), Account, shop QR page `/s/<code>` | `next build`; screenshots at 1366 px and 390 px |
| Desktop sign-in | Login in the main process (renderer never sees tokens); session encrypted with Electron `safeStorage` (DPAPI on Windows); if OS encryption is unavailable the session is kept in memory only | Unit tests for the encrypted store; desktop sign-in, wrong password, sign-out and reset email against real Supabase Auth on Linux (session stayed in memory: Linux had no keyring) |
| Desktop workspace | Onboarding wizard, Overview, Print Queue, Document Preview (Stage 1 screen), Printers, Shop QR (PNG export), Print History, Revenue, Subscription, Settings; light/dark/system theme; tray with status and Quit; optional launch at Windows startup; online/offline indicator | Typecheck/build; screens reviewed with sample data in both themes; e2e for the local-only mode |
| Job printing | Approved requests are downloaded by the main process, checked (size, SHA-256, magic bytes), imported with `TempFileStore.importBytes`, printed by the unchanged `PrintEngine` with the request's own options; settled outcomes (`spooled`, `uncertain`, `failed`, `confirmed_*`) reported to `record_print_attempt`, retried when back online; never retried automatically | SQL tests for the server side; unit tests for the link/report store. **The download-and-print path against a real Supabase project has not been run** (see below) |
| One device | `register_device`: same PC re-registers silently; a second PC must confirm "Move printing to this PC" (old one is revoked) | SQL tests |

### Not verified in Stage 2 (needs a real Supabase project)

The build environment had PostgreSQL and Supabase Auth but no PostgREST or
Storage API (Docker images could not be downloaded). So these were **not run
end to end**: the desktop reading shop data after sign-in, onboarding from the
desktop wizard, the Print Queue against real data, file download from Storage,
and the account page's shop section. The SQL they call is tested; the
supabase-js calls are not. Check them with the steps in "Manual checks" below.
DPAPI session storage on Windows is also unverified (unit-tested with a fake).

### Manual checks after Supabase setup

1. Website: sign up, confirm by email, log in, reset password, log out.
2. Desktop (`npm run desktop:start` with `apps/desktop/.env`): sign in, finish
   the wizard, check Subscription shows "Free trial: 14 days left".
3. Close and reopen the app on Windows: you should still be signed in
   (session restored from DPAPI storage). Settings > This PC shows
   "Encrypted with Windows data protection".
4. Insert a test request in Supabase SQL Editor (customer uploads arrive in
   Stage 3), upload a PDF to `job-files/<shop_id>/<job_id>/<file_id>` and add the
   `job_files` row with its size and SHA-256; then approve, preview and print it
   from the Print Queue and mark it Printed. Revenue should show it.
5. Sign in on a second PC: it must ask before moving printing there.

## Not in Stage 2 (labelled in the UI)

- Customer upload form on the QR page (page shows the shop and "opens soon").
- Online subscription payment (Subscription screen says "Coming in a later update").
- Staff accounts, Windows installer, code signing, auto-update.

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

- Stage 3: customer upload flow on `/s/<code>` (Next.js route with the service
  role key, rate limiting, pricing quote), payments for the ₹250/month plan.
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

### Latest results (14 Dec 2026, Stage 2, Linux, Electron 45.7.0)

- `npm test`: 64 passed (shared, desktop main, web guards)
- `npm run test:e2e` with CUPS-PDF: 15 passed (all Stage 1 tests + a cloud-refusal test). Runs in local-only mode (`PRINTNEX_E2E=1`, ignored by packaged builds)
- `supabase/tests/rls_test.sql`: all checks pass
- `npm run typecheck`, `npm run build`: pass

## Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | Supabase project URL and anon (public) key |
| `NEXT_PUBLIC_SITE_URL` | web | Public website URL, used in email links and QR codes |
| `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL` | web | Optional: Contact page email, installer link |
| `SUPABASE_SERVICE_ROLE_KEY` | web, server only | Not used by Stage 2 code (Stage 3 uploads). Never expose to the browser |
| `PRINTNEX_SUPABASE_URL`, `PRINTNEX_SUPABASE_ANON_KEY`, `PRINTNEX_WEB_URL` | desktop, build time | Baked into the main process from `apps/desktop/.env`. Public values only; the build refuses a service role key |
| `PRINTNEX_E2E` | desktop e2e | `1` forces local-only mode (unpackaged builds only) |
| `PRINTNEX_DEV_SERVER_URL` | desktop | Set by `desktop:dev`; ignored in packaged builds |
| `PRINTNEX_USER_DATA_DIR` | desktop | Tests only: isolates the attempt log |
| `PRINTNEX_E2E_PRINTER`, `PRINTNEX_E2E_PRINTER_OUTPUT` | e2e tests | Virtual printer name and its output folder |

Copy `apps/web/.env.example` to `apps/web/.env.local` and `apps/desktop/.env.example` to `apps/desktop/.env`. Supabase setup: [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md).

## Data locations (desktop)

- Print-attempt log: `%APPDATA%\@printnex\desktop\print-attempts.json`
  (Electron `userData`).
- Temporary copies: `%TEMP%\printnex-jobs-*`, deleted on Remove, on exit, and
  at next start if left by a crash.
- Sign-in session: `session.bin` (DPAPI-encrypted; absent if the OS cannot encrypt).
- `device.json` (random installation id + registered device id), `settings.json`
  (theme, tray, startup), `job-links.json` (which local attempt belongs to which
  customer request, and what was reported).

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
- The Print Queue refreshes every 20 s (no realtime push yet).
- One file per print request (`job_files_one_per_job`).
- Launch at startup is only registered by packaged builds.
- Fonts: Inter (SIL OFL 1.1, a font licence that allows commercial embedding).
  Icons: Lucide (ISC). Supabase client libraries and `qrcode`: MIT.
- Next.js pulls in `sharp` (libvips, LGPL-3.0, dynamically linked) for image
  optimisation in the web app only. All other dependencies are MIT/Apache-2.0.
