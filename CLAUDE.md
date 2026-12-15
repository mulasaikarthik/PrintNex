# PrintNex: project guide

Read this before changing anything. Update it, and `docs/BUILD_STATUS.md`, at
the end of every stage.

## Product vision

PrintNex is a commercial printing automation SaaS for Indian print shops.

1. A customer scans the shop's own QR code and opens the shop's upload page in
   a mobile browser (no app install).
2. They upload documents, choose print preferences (copies, pages, colour,
   two-sided) and submit a print request.
3. The shop owner sees the request in the PrintNex Windows app, approves it,
   and the app prints it automatically on the chosen printer.

Business model: 14-day free trial, then ₹250/month per shop
(`TRIAL_DAYS`, `MONTHLY_PRICE_INR` in `packages/shared/src/constants.ts`).

## Architecture

npm workspaces monorepo:

- `apps/web`: Next.js (App Router), TypeScript, Tailwind CSS. Customer upload
  pages, shop dashboard, and **all protected backend operations as Next.js
  server routes**.
- `apps/desktop`: Electron, React, Vite, TypeScript. The Windows print engine
  and shop owner app.
- `packages/shared`: types, Zod validation schemas, pure utilities used by both
  apps. No Node- or browser-only APIs here.
- `supabase/migrations`: SQL migrations. Supabase provides Postgres, Auth and
  private Storage.
- `docs`: build status, manual test plans.
- `tests`: shared fixtures (`tests/fixtures`).

Hard constraints: no FastAPI, no Docker, no extra servers. Backend logic lives
in Next.js server routes talking to Supabase.

### Desktop print engine (Stage 1)

```
renderer (React UI, sandboxed) --preload API--> main process
                                                  |- TempFileStore   private temp copies, secure delete
                                                  |- AttemptStore    persistent print-attempt log (JSON, fsync)
                                                  |- PrintEngine     gate -> render -> print -> record
                                                  '- hidden print window (sandboxed) renders pages with PDF.js
```

- Printers: `webContents.getPrintersAsync()`; status is shown only if the OS
  reports one (`src/main/printers.ts`).
- Rendering: PDF.js (Apache-2.0) renders each selected page at 300 DPI to PNG in
  a hidden window; each page is placed on an A4 sheet in millimetres
  (`src/renderer/lib/layout.ts`). Images are fitted to A4. The window reports
  "ready" only after every image has been decoded.
- Printing: `webContents.print({ silent: true, deviceName, ... })`
  (`src/main/electronPrintOptions.ts`). The printer is checked to exist before
  rendering and again right before printing. Never print without an explicit
  `deviceName`, and never fall back to another printer.
- Attempt states (`packages/shared/src/attempts.ts`):
  `preparing -> sending -> spooled | uncertain`, `preparing -> failed`,
  `spooled | uncertain -> confirmed_printed | confirmed_not_printed`.
  "spooled" means Windows accepted the job, **not** that paper came out. The
  `sending` state is written to disk (fsync) before `print()` is called; after a
  crash it becomes `uncertain`. Nothing is ever retried automatically. Printing
  the same file content again requires explicit operator confirmation.
- Only one job runs at a time (in-memory lock in `PrintEngine` plus a
  disabled button and a ref guard in the UI).

### Cloud layer (Stage 2)

```
renderer --preload API (app, auth, shop, jobs, revenue, settings)--> AppController (main)
   CloudService   Supabase client (anon key), main process only, net.fetch
   SecureStore    session encrypted with safeStorage (DPAPI on Windows);
                  if no OS encryption, memory only (never plaintext on disk)
   Connectivity   online / offline / cloud unreachable indicator
   DeviceIdentity random installation id -> register_device (one active device per shop)
   JobPrinter     approved job -> download (main) -> TempFileStore.importBytes
                  -> PrintEngine.printDocument -> record_print_attempt
   tray, close-to-tray, optional launch at startup (packaged builds, --hidden)
```

- The renderer never sees tokens or keys; it gets view models only.
- `PRINTNEX_E2E=1` (unpackaged builds only) disables the cloud and shows a
  "local printing" mode for the Stage 1 e2e tests.
- Web: `lib/supabase/server.ts` (cookie session via `@supabase/ssr`),
  `lib/auth/guards.ts` (`getVerifiedUser`, `requireShopAccess`,
  `requireApiUser`, `assertSameOrigin`), `proxy.ts` refreshes the session.
  Server routes check shop access themselves; RLS is the second wall.
- Database: tables, RLS and RPCs in `supabase/migrations` (order in its
  README). Status changes, trials, subscriptions, payments and audit logs are
  written only by security-definer functions that take the user from
  `auth.uid()` and verify membership and role. Onboarding is one atomic RPC;
  `profiles.trial_claimed_at` makes the trial once per account.
- Job status from attempts: `spooled -> spooled`, `uncertain -> needs_check`
  (shown to the owner, never retried), `confirmed_printed -> completed`,
  otherwise back to `approved`.

## Current status

Stage 1 (Windows print engine) and Stage 2 (website, auth, database, desktop
screens) are built; see `docs/BUILD_STATUS.md` for what is verified and what is
not. Supabase setup: `docs/SUPABASE_SETUP.md`. Physical printing on Windows
still needs the manual checks in `docs/MANUAL_PRINTER_TESTS.md`.

Next stage: customer upload page (`/s/[code]` is the entry point), Storage
uploads via a Next.js server route, payments (Razorpay or similar).

## Security requirements

- Every BrowserWindow: `contextIsolation: true`, `sandbox: true`,
  `nodeIntegration: false`, `webSecurity: true`. `app.enableSandbox()` is on.
- Renderers get only the fixed APIs in `src/preload/*.ts`; never expose
  `ipcRenderer` or Node objects.
- Every IPC handler checks the sender (main window or a registered print
  window, trusted origin) and validates input with Zod (`src/main/ipc.ts`).
- Production pages load from the custom `app://printnex` protocol with a strict
  CSP (`src/main/protocol.ts`); navigation, new windows, webviews and
  permission requests are denied.
- Uploaded content is never executed or opened by an external program. Files
  are identified by magic bytes, copied to a private temp folder under random
  names without extensions, overwritten and deleted after use.
- No arbitrary command execution, no shell calls in the app.
- No secrets in code. Web secrets come from environment variables; only
  `NEXT_PUBLIC_*` values may reach the browser. The Supabase service role key is
  server-only.
- Dependencies must be maintained and under licences compatible with closed
  commercial use (MIT, Apache-2.0, BSD, ISC; LGPL only as dynamically linked
  optional binaries). Check before adding one.

## Development conventions

- TypeScript strict everywhere. Shared logic goes in `packages/shared` with unit
  tests next to it (`*.test.ts`).
- Prefer small, plain modules over abstraction layers. Do not regenerate or
  rewrite working modules without a reason.
- No fake functionality. A feature is "working" only when it has been run; say
  what was verified automatically and what needs a physical test.
- User-facing errors are `UserError` with a message an operator can act on.
- Run before finishing any change:
  `npm run typecheck && npm test && npm run build`, plus
  `npm run test:e2e` for desktop changes (see BUILD_STATUS for the virtual
  printer setup).
- Update `docs/BUILD_STATUS.md` (and this file if architecture or rules change)
  at the end of each stage.
