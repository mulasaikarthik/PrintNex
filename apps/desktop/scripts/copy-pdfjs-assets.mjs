// Copies the PDF.js data files (character maps, standard fonts, WASM image
// decoders, colour profiles) into the renderer's public folder so they are
// served from the app's own origin. Run automatically by build and dev.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const pdfjsRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const target = path.join(here, '..', 'src', 'renderer', 'public', 'pdfjs');

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(path.join(pdfjsRoot, dir), path.join(target, dir), { recursive: true });
}
console.log(`Copied PDF.js assets to ${path.relative(process.cwd(), target)}`);
