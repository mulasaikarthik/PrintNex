// Regenerates the PDF test fixtures: node tests/fixtures/generate.mjs
// (Run from the repo root after npm install; uses pdf-lib from the desktop workspace.)
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../apps/desktop/package.json'));
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const MM = 72 / 25.4;
const A4 = [210 * MM, 297 * MM];
const LETTER = [612, 792];

async function makePdf(pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h, label], i) => {
    const page = doc.addPage([w, h]);
    // 10 mm inset border to check scaling and cropping on paper.
    page.drawRectangle({ x: 10 * MM, y: 10 * MM, width: w - 20 * MM, height: h - 20 * MM, borderColor: rgb(0, 0, 0), borderWidth: 1 });
    page.drawText(`Page ${i + 1}`, { x: 20 * MM, y: h - 40 * MM, size: 36, font });
    page.drawText(label, { x: 20 * MM, y: h - 52 * MM, size: 14, font });
    page.drawRectangle({ x: 20 * MM, y: 20 * MM, width: 30 * MM, height: 15 * MM, color: rgb(0.9, 0.1, 0.1) });
    page.drawRectangle({ x: 55 * MM, y: 20 * MM, width: 30 * MM, height: 15 * MM, color: rgb(0.1, 0.6, 0.2) });
    page.drawRectangle({ x: 90 * MM, y: 20 * MM, width: 30 * MM, height: 15 * MM, color: rgb(0.1, 0.2, 0.9) });
  });
  return doc.save();
}

writeFileSync(path.join(here, 'a4-3-pages.pdf'), await makePdf([[...A4, 'A4 portrait'], [...A4, 'A4 portrait'], [...A4, 'A4 portrait']]));
writeFileSync(
  path.join(here, 'mixed-sizes.pdf'),
  await makePdf([[...A4, 'A4 portrait'], [A4[1], A4[0], 'A4 landscape'], [...LETTER, 'US Letter portrait']])
);
writeFileSync(path.join(here, 'not-really.pdf'), Buffer.from('MZ\x90\x00 this is not a PDF, it only has a .pdf name'));
writeFileSync(path.join(here, 'damaged.pdf'), Buffer.from('%PDF-1.7\n% header only, the rest of the file is missing\n'));
console.log('fixtures written');
