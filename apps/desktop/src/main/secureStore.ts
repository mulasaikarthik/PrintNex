import fs from 'node:fs';
import path from 'node:path';

/** Encryption provided by the OS (Electron safeStorage: DPAPI on Windows). */
export interface OsCrypto {
  /** True only when real OS-protected encryption is available. */
  isAvailable(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(data: Buffer): string;
}

/**
 * Key-value storage for the Supabase Auth session (access and refresh
 * tokens). The whole map is encrypted with the OS key store and written
 * atomically. When OS encryption is not available, nothing is written to
 * disk: the session lives in memory and the operator signs in again after a
 * restart. Refresh tokens are never stored in plaintext.
 */
export class SecureSessionStore {
  private data = new Map<string, string>();
  private loaded = false;

  constructor(
    private readonly filePath: string,
    private readonly crypto: OsCrypto
  ) {}

  /** Whether sessions survive a restart on this PC. */
  get persistent(): boolean {
    return this.crypto.isAvailable();
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.persistent || !fs.existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(this.crypto.decrypt(fs.readFileSync(this.filePath))) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) if (typeof v === 'string') this.data.set(k, v);
    } catch {
      // Unreadable (e.g. copied from another Windows user): start signed out.
      this.data.clear();
      fs.rmSync(this.filePath, { force: true });
    }
  }

  private persist(): void {
    if (!this.persistent) return;
    if (this.data.size === 0) {
      fs.rmSync(this.filePath, { force: true });
      return;
    }
    const encrypted = this.crypto.encrypt(JSON.stringify(Object.fromEntries(this.data)));
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, encrypted, { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  // Async signatures match Supabase's SupportedStorage interface.
  async getItem(key: string): Promise<string | null> {
    this.load();
    return this.data.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.load();
    this.data.set(key, value);
    this.persist();
  }

  async removeItem(key: string): Promise<void> {
    this.load();
    this.data.delete(key);
    this.persist();
  }

  /** Forgets everything, on disk and in memory. */
  clear(): void {
    this.data.clear();
    this.loaded = true;
    fs.rmSync(this.filePath, { force: true });
  }
}
