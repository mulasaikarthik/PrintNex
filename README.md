# PrintNex

Printing automation for Indian print shops. Customers scan a shop QR code,
upload documents from their phone and choose print settings; the shop owner
approves each request in the PrintNex Windows app, which prints it.

| Path | What it is |
| --- | --- |
| `apps/desktop` | Electron + React + Vite Windows app (Stage 1: local print engine) |
| `apps/web` | Next.js web app (placeholder until Stage 2) |
| `packages/shared` | Shared types, Zod schemas and utilities |
| `supabase/migrations` | Database migrations (from Stage 2) |
| `docs` | Build status and manual test plans |
| `tests` | Shared test fixtures |

Start with [`docs/BUILD_STATUS.md`](docs/BUILD_STATUS.md) for commands, URLs
and the current state, and [`CLAUDE.md`](CLAUDE.md) for architecture and rules.

Quick start (Windows, Node.js 22.13+):

```powershell
npm install
npm run desktop:start
```
