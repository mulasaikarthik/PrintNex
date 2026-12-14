import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACCEPTED_EXTENSIONS,
  MAX_FILE_BYTES,
  detectFileKind,
  fileExtension,
  type FileKind
} from '@printnex/shared';
import type { ImportedFile } from '../common/api';
import { UserError } from './errors';

const DIR_PREFIX = 'printnex-jobs-';
/** Leftover folders from a crashed session older than this are removed at start. */
const STALE_AFTER_MS = 60 * 60 * 1000;

interface StoredFile extends ImportedFile {
  path: string;
}

/**
 * Keeps private copies of files the operator chose to print, so a job cannot
 * change underneath us while it prints. Copies get random names with no
 * extension, are never opened by anything except our own code, and are
 * overwritten before deletion.
 */
export class TempFileStore {
  private dir: string | null = null;
  private readonly files = new Map<string, StoredFile>();

  constructor(private readonly baseDir: string) {}

  init(): void {
    this.purgeStale();
    this.dir = fs.mkdtempSync(path.join(this.baseDir, DIR_PREFIX));
    fs.chmodSync(this.dir, 0o700);
  }

  get directory(): string {
    if (!this.dir) throw new Error('TempFileStore not initialised');
    return this.dir;
  }

  importFromPath(sourcePath: string): ImportedFile {
    if (!path.isAbsolute(sourcePath)) throw new UserError('Only local files can be printed.');
    const name = path.basename(sourcePath);
    const ext = fileExtension(name);
    if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) {
      throw new UserError(`"${name}" is not a PDF, JPG or PNG file.`);
    }
    let stat: fs.Stats;
    try {
      stat = fs.statSync(sourcePath);
    } catch {
      throw new UserError(`"${name}" could not be opened.`);
    }
    if (!stat.isFile()) throw new UserError(`"${name}" is not a file.`);
    if (stat.size === 0) throw new UserError(`"${name}" is empty.`);
    if (stat.size > MAX_FILE_BYTES) {
      throw new UserError(`"${name}" is larger than ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB.`);
    }
    const bytes = fs.readFileSync(sourcePath);
    return this.importBytes(name, bytes);
  }

  importBytes(name: string, bytes: Uint8Array): ImportedFile {
    if (bytes.length === 0) throw new UserError(`"${name}" is empty.`);
    if (bytes.length > MAX_FILE_BYTES) throw new UserError(`"${name}" is too large.`);
    const kind: FileKind | null = detectFileKind(bytes);
    if (!kind) {
      throw new UserError(`"${name}" is not a valid PDF, JPG or PNG file. Its contents do not match a supported format.`);
    }
    const fileId = randomBytes(16).toString('hex');
    const filePath = path.join(this.directory, fileId);
    fs.writeFileSync(filePath, bytes, { mode: 0o600, flag: 'wx' });
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const record: StoredFile = { fileId, name, kind, sizeBytes: bytes.length, sha256, path: filePath };
    this.files.set(fileId, record);
    const { path: _omit, ...info } = record;
    return info;
  }

  info(fileId: string): ImportedFile {
    const record = this.files.get(fileId);
    if (!record) throw new UserError('That file is no longer loaded. Choose it again.');
    const { path: _omit, ...info } = record;
    return info;
  }

  read(fileId: string): Uint8Array {
    const record = this.files.get(fileId);
    if (!record) throw new UserError('That file is no longer loaded. Choose it again.');
    return fs.readFileSync(record.path);
  }

  remove(fileId: string): void {
    const record = this.files.get(fileId);
    if (!record) return;
    this.files.delete(fileId);
    secureDelete(record.path);
  }

  /** Removes every file and the session folder. Safe to call more than once. */
  dispose(): void {
    for (const id of [...this.files.keys()]) this.remove(id);
    if (this.dir) {
      fs.rmSync(this.dir, { recursive: true, force: true });
      this.dir = null;
    }
  }

  /** Deletes folders left behind by earlier sessions that crashed. */
  private purgeStale(): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(this.baseDir, { withFileTypes: true });
    } catch {
      return;
    }
    const now = Date.now();
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith(DIR_PREFIX)) continue;
      const full = path.join(this.baseDir, entry.name);
      try {
        if (now - fs.statSync(full).mtimeMs < STALE_AFTER_MS) continue;
        for (const f of fs.readdirSync(full)) secureDelete(path.join(full, f));
        fs.rmSync(full, { recursive: true, force: true });
      } catch {
        // Another running copy may own it; leave it.
      }
    }
  }
}

/**
 * Overwrites a file with zeros, flushes, then deletes it. On SSDs and
 * journalling file systems the old blocks may survive; this is best effort.
 */
export function secureDelete(filePath: string): void {
  try {
    const size = fs.statSync(filePath).size;
    const fd = fs.openSync(filePath, 'r+');
    try {
      const chunk = Buffer.alloc(Math.min(size, 1024 * 1024));
      let written = 0;
      while (written < size) {
        const n = Math.min(chunk.length, size - written);
        fs.writeSync(fd, chunk, 0, n, written);
        written += n;
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Fall through to unlink.
  }
  fs.rmSync(filePath, { force: true });
}
