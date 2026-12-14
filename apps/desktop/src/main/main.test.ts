import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PRINT_OPTIONS } from '@printnex/shared';
import { AttemptStore, renameWithRetry } from './attemptStore';
import { buildElectronPrintOptions } from './electronPrintOptions';
import { TempFileStore } from './fileStore';
import { describePrinterStatus, summarisePrinters } from './printers';
import { resolveInside } from './protocol';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-unit-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n%%EOF\n');

describe('AttemptStore', () => {
  const input = { kind: 'document' as const, printerName: 'P1', fileName: 'a.pdf', contentKey: 'h', options: DEFAULT_PRINT_OPTIONS };

  it('persists every transition to disk', () => {
    const file = path.join(dir, 'attempts.json');
    const store = new AttemptStore(file);
    store.load();
    const a = store.create(input);
    store.transition(a.id, 'sending', 'x');
    const reloaded = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(reloaded.attempts[0].state).toBe('sending');
    expect(fs.readdirSync(dir)).toEqual(['attempts.json']); // no leftover temp file
  });

  it('recovers a crash during sending as uncertain and during preparing as failed', () => {
    const file = path.join(dir, 'attempts.json');
    const first = new AttemptStore(file);
    first.load();
    const sending = first.create(input);
    first.transition(sending.id, 'sending', 'x');
    const preparing = first.create({ ...input, contentKey: 'other' });
    // Simulate the process dying here, then a fresh start.
    const second = new AttemptStore(file);
    expect(second.load()).toBe(2);
    expect(second.get(sending.id)?.state).toBe('uncertain');
    expect(second.get(preparing.id)?.state).toBe('failed');
    expect(second.hasActive()).toBe(false);
  });

  it('rejects illegal transitions such as retrying an uncertain job', () => {
    const store = new AttemptStore(path.join(dir, 'a.json'));
    store.load();
    const a = store.create(input);
    store.transition(a.id, 'sending', 'x');
    store.transition(a.id, 'uncertain', 'x');
    expect(() => store.transition(a.id, 'sending', 'retry')).toThrow();
  });

  it('retries a rename blocked by a temporary Windows file lock', () => {
    let calls = 0;
    const flaky = () => {
      calls++;
      if (calls < 3) throw Object.assign(new Error('locked'), { code: 'EPERM' });
    };
    renameWithRetry('a', 'b', 10, flaky);
    expect(calls).toBe(3);
    const missing = () => {
      throw Object.assign(new Error('gone'), { code: 'ENOENT' });
    };
    expect(() => renameWithRetry('a', 'b', 10, missing)).toThrow('gone');
  });

  it('keeps a corrupt file aside instead of overwriting it', () => {
    const file = path.join(dir, 'attempts.json');
    fs.writeFileSync(file, '{not json');
    const store = new AttemptStore(file);
    store.load();
    expect(store.list()).toEqual([]);
    expect(fs.readdirSync(dir).some((f) => f.startsWith('attempts.json.corrupt-'))).toBe(true);
  });
});

describe('TempFileStore', () => {
  it('imports by content, stores a private copy and deletes it', () => {
    const src = path.join(dir, 'doc.pdf');
    fs.writeFileSync(src, PDF_BYTES);
    const store = new TempFileStore(dir);
    store.init();
    const file = store.importFromPath(src);
    expect(file.kind).toBe('pdf');
    expect(file.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.readdirSync(store.directory)).toEqual([file.fileId]);
    expect(Buffer.from(store.read(file.fileId))).toEqual(Buffer.from(PDF_BYTES));
    store.remove(file.fileId);
    expect(fs.readdirSync(store.directory)).toEqual([]);
    expect(() => store.read(file.fileId)).toThrow();
    const storeDir = store.directory;
    store.dispose();
    expect(fs.existsSync(storeDir)).toBe(false);
  });

  it('rejects wrong extensions, fake content, empty files and folders', () => {
    const store = new TempFileStore(dir);
    store.init();
    const exe = path.join(dir, 'tool.exe');
    fs.writeFileSync(exe, 'MZ');
    expect(() => store.importFromPath(exe)).toThrow(/not a PDF, JPG or PNG/);
    const fake = path.join(dir, 'fake.pdf');
    fs.writeFileSync(fake, 'MZ\x90\x00');
    expect(() => store.importFromPath(fake)).toThrow(/not a valid/);
    const empty = path.join(dir, 'empty.png');
    fs.writeFileSync(empty, '');
    expect(() => store.importFromPath(empty)).toThrow(/empty/);
    const folder = path.join(dir, 'folder.pdf');
    fs.mkdirSync(folder);
    expect(() => store.importFromPath(folder)).toThrow(/not a file/);
    expect(() => store.importFromPath('relative.pdf')).toThrow();
    store.dispose();
  });

  it('removes stale folders left by a crashed session', () => {
    const stale = path.join(dir, 'printnex-jobs-old');
    fs.mkdirSync(stale);
    fs.writeFileSync(path.join(stale, 'x'), 'secret');
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(stale, old, old);
    const store = new TempFileStore(dir);
    store.init();
    expect(fs.existsSync(stale)).toBe(false);
    store.dispose();
  });
});

describe('printers', () => {
  it('reports CUPS and Windows statuses, and null when none is given', () => {
    expect(describePrinterStatus({ name: 'a', options: { 'printer-state': '3' } })).toBe('Idle');
    expect(describePrinterStatus({ name: 'a', status: 0 })).toBe('Ready');
    expect(describePrinterStatus({ name: 'a', status: 0x80 | 0x10 })).toBe('Out of paper, Offline');
    expect(describePrinterStatus({ name: 'a', options: {} })).toBeNull();
  });
  it('summarises and sorts printers', () => {
    const list = summarisePrinters([
      { name: 'Z', displayName: 'Zebra', options: {} },
      { name: 'A', displayName: '', options: {} },
      { name: '', displayName: 'broken' }
    ]);
    expect(list.map((p) => p.displayName)).toEqual(['A', 'Zebra']);
  });
});

describe('buildElectronPrintOptions', () => {
  it('always prints silently to exactly the chosen printer', () => {
    const o = buildElectronPrintOptions('HP LaserJet', { ...DEFAULT_PRINT_OPTIONS, copies: 3, colorMode: 'grayscale', duplex: 'longEdge' }, 'landscape');
    expect(o).toMatchObject({
      silent: true,
      deviceName: 'HP LaserJet',
      copies: 3,
      color: false,
      duplexMode: 'longEdge',
      landscape: true,
      pageSize: 'A4'
    });
    expect(() => buildElectronPrintOptions('', DEFAULT_PRINT_OPTIONS, 'portrait')).toThrow();
  });
});

describe('resolveInside', () => {
  it('blocks path traversal out of the renderer folder', () => {
    const root = path.join(dir, 'renderer');
    expect(resolveInside(root, '/index.html')).toBe(path.join(root, 'index.html'));
    expect(resolveInside(root, '/../secret.txt')).toBe(path.join(root, 'secret.txt'));
    expect(resolveInside(root, '/%2e%2e/%2e%2e/etc/passwd')).toBe(path.join(root, 'etc', 'passwd'));
    expect(resolveInside(root, '/%00')).toBeNull();
    expect(resolveInside(root, '/%E0%A4%A')).toBeNull();
  });
});
