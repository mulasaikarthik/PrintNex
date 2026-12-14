export type PageRangeResult =
  | { ok: true; pages: number[] }
  | { ok: false; error: string };

/**
 * Parses a page range such as "1-3, 5, 8-10" against a document's page count.
 * An empty string means every page. Pages are returned in the order written,
 * with duplicates removed; reversed ranges ("5-3") are rejected.
 */
export function parsePageRange(input: string, pageCount: number): PageRangeResult {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    return { ok: false, error: 'The document has no pages.' };
  }
  const text = input.trim();
  if (text === '') {
    return { ok: true, pages: Array.from({ length: pageCount }, (_, i) => i + 1) };
  }
  if (!/^[\d\s,\-]+$/.test(text)) {
    return { ok: false, error: 'Use page numbers, commas and dashes only, for example 1-3, 5.' };
  }
  const seen = new Set<number>();
  const pages: number[] = [];
  for (const rawPart of text.split(',')) {
    const part = rawPart.trim();
    if (part === '') return { ok: false, error: 'The page range has an empty entry.' };
    const match = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part);
    if (!match) return { ok: false, error: `"${part}" is not a valid page or range.` };
    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);
    if (start < 1 || end < 1) return { ok: false, error: 'Page numbers start at 1.' };
    if (start > end) return { ok: false, error: `"${part}" goes backwards.` };
    if (end > pageCount) {
      return { ok: false, error: `Page ${end} does not exist; the document has ${pageCount} page${pageCount === 1 ? '' : 's'}.` };
    }
    for (let p = start; p <= end; p++) {
      if (!seen.has(p)) {
        seen.add(p);
        pages.push(p);
      }
    }
  }
  return { ok: true, pages };
}
