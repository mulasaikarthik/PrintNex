import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRINT_OPTIONS,
  canTransition,
  detectFileKind,
  evaluatePrintGate,
  extensionMatchesKind,
  parsePageRange,
  printDocumentRequestSchema,
  recoverInterruptedState,
  type PrintAttempt
} from './index';

describe('detectFileKind', () => {
  it('detects PDF, PNG and JPEG by content', () => {
    expect(detectFileKind(new TextEncoder().encode('%PDF-1.7\n'))).toBe('pdf');
    expect(detectFileKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png');
    expect(detectFileKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
  });
  it('rejects other content, including executables renamed to .pdf', () => {
    expect(detectFileKind(new TextEncoder().encode('MZ\x90\x00 this is an exe'))).toBeNull();
    expect(detectFileKind(new Uint8Array())).toBeNull();
    expect(detectFileKind(new TextEncoder().encode('<html>'))).toBeNull();
  });
  it('checks the extension matches the content', () => {
    expect(extensionMatchesKind('C:\\x\\a.PDF', 'pdf')).toBe(true);
    expect(extensionMatchesKind('photo.jpeg', 'jpeg')).toBe(true);
    expect(extensionMatchesKind('photo.png', 'jpeg')).toBe(false);
    expect(extensionMatchesKind('noext', 'pdf')).toBe(false);
  });
});

describe('parsePageRange', () => {
  it('returns all pages for an empty range', () => {
    expect(parsePageRange('  ', 3)).toEqual({ ok: true, pages: [1, 2, 3] });
  });
  it('parses lists and ranges, removing duplicates', () => {
    expect(parsePageRange('1-3, 5, 2, 7-8', 10)).toEqual({ ok: true, pages: [1, 2, 3, 5, 7, 8] });
  });
  it('rejects out-of-range, reversed and malformed input', () => {
    expect(parsePageRange('4', 3).ok).toBe(false);
    expect(parsePageRange('0', 3).ok).toBe(false);
    expect(parsePageRange('3-1', 3).ok).toBe(false);
    expect(parsePageRange('1,,2', 3).ok).toBe(false);
    expect(parsePageRange('a', 3).ok).toBe(false);
    expect(parsePageRange('1-2-3', 3).ok).toBe(false);
  });
});

describe('printDocumentRequestSchema', () => {
  const base = { fileId: 'a'.repeat(32), printerName: 'HP LaserJet', options: DEFAULT_PRINT_OPTIONS };
  it('accepts a valid request', () => {
    expect(printDocumentRequestSchema.safeParse(base).success).toBe(true);
  });
  it('rejects bad copies, unknown keys, bad ids and empty printer names', () => {
    expect(printDocumentRequestSchema.safeParse({ ...base, options: { ...DEFAULT_PRINT_OPTIONS, copies: 0 } }).success).toBe(false);
    expect(printDocumentRequestSchema.safeParse({ ...base, options: { ...DEFAULT_PRINT_OPTIONS, copies: 1.5 } }).success).toBe(false);
    expect(printDocumentRequestSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(printDocumentRequestSchema.safeParse({ ...base, fileId: '../../etc' }).success).toBe(false);
    expect(printDocumentRequestSchema.safeParse({ ...base, printerName: '' }).success).toBe(false);
    expect(printDocumentRequestSchema.safeParse({ ...base, options: { ...DEFAULT_PRINT_OPTIONS, paperSize: 'A3' } }).success).toBe(false);
  });
});

function attempt(partial: Partial<PrintAttempt>): PrintAttempt {
  return {
    id: 'x'.repeat(32),
    kind: 'document',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    printerName: 'P1',
    fileName: 'a.pdf',
    contentKey: 'hash1',
    options: DEFAULT_PRINT_OPTIONS,
    pageCount: 1,
    state: 'spooled',
    detail: '',
    history: [],
    ...partial
  };
}

describe('attempt state machine', () => {
  it('only allows forward transitions', () => {
    expect(canTransition('preparing', 'sending')).toBe(true);
    expect(canTransition('sending', 'spooled')).toBe(true);
    expect(canTransition('sending', 'failed')).toBe(false);
    expect(canTransition('uncertain', 'sending')).toBe(false);
    expect(canTransition('failed', 'sending')).toBe(false);
  });
  it('recovers interrupted attempts safely', () => {
    expect(recoverInterruptedState('preparing')).toBe('failed');
    expect(recoverInterruptedState('sending')).toBe('uncertain');
    expect(recoverInterruptedState('spooled')).toBeNull();
  });
});

describe('evaluatePrintGate', () => {
  it('blocks while another job is active (duplicate click)', () => {
    const g = evaluatePrintGate([attempt({ state: 'sending' })], { kind: 'document', contentKey: 'other' });
    expect(g).toMatchObject({ allowed: false, reason: 'busy' });
    const t = evaluatePrintGate([attempt({ state: 'preparing' })], { kind: 'test', contentKey: 'test:P1' });
    expect(t).toMatchObject({ allowed: false, reason: 'busy' });
  });
  it('requires confirmation to reprint spooled, printed or uncertain content', () => {
    for (const state of ['spooled', 'uncertain', 'confirmed_printed'] as const) {
      const g = evaluatePrintGate([attempt({ state })], { kind: 'document', contentKey: 'hash1' });
      expect(g).toMatchObject({ allowed: false, reason: 'needs_confirmation' });
    }
    const ok = evaluatePrintGate([attempt({ state: 'uncertain' })], { kind: 'document', contentKey: 'hash1', confirmReprint: true });
    expect(ok.allowed).toBe(true);
  });
  it('allows printing after a definite failure or for new content', () => {
    expect(evaluatePrintGate([attempt({ state: 'failed' })], { kind: 'document', contentKey: 'hash1' }).allowed).toBe(true);
    expect(evaluatePrintGate([attempt({ state: 'confirmed_not_printed' })], { kind: 'document', contentKey: 'hash1' }).allowed).toBe(true);
    expect(evaluatePrintGate([attempt({})], { kind: 'document', contentKey: 'hash2' }).allowed).toBe(true);
  });
});
