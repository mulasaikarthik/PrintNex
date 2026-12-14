import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRINT_OPTIONS, type PrintAttempt } from '@printnex/shared';
import { toUserError } from './cloud';
import { loadCloudConfig } from './config';
import { JobLinkStore } from './jobLinks';
import { SecureSessionStore, type OsCrypto } from './secureStore';
import { SettingsStore } from './settings';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'printnex-s2-'));

/** Reversible stand-in for DPAPI: XOR, so the file is never plaintext. */
function fakeCrypto(available = true): OsCrypto {
  const xor = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a));
  return {
    isAvailable: () => available,
    encrypt: (s) => xor(Buffer.from(s, 'utf8')),
    decrypt: (b) => xor(b).toString('utf8')
  };
}

describe('SecureSessionStore', () => {
  const token = '{"access_token":"aaa","refresh_token":"SECRET-REFRESH"}';

  it('stores the session encrypted and reads it back after a restart', async () => {
    const file = path.join(tmp(), 'session.bin');
    const store = new SecureSessionStore(file, fakeCrypto());
    await store.setItem('printnex.auth', token);
    expect(fs.readFileSync(file).toString('utf8')).not.toContain('SECRET-REFRESH');
    const again = new SecureSessionStore(file, fakeCrypto());
    expect(await again.getItem('printnex.auth')).toBe(token);
    await again.removeItem('printnex.auth');
    expect(fs.existsSync(file)).toBe(false);
  });

  it('never writes to disk when OS encryption is unavailable', async () => {
    const dir = tmp();
    const store = new SecureSessionStore(path.join(dir, 'session.bin'), fakeCrypto(false));
    await store.setItem('printnex.auth', token);
    expect(await store.getItem('printnex.auth')).toBe(token);
    expect(store.persistent).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('starts signed out if the file cannot be decrypted', async () => {
    const file = path.join(tmp(), 'session.bin');
    fs.writeFileSync(file, 'garbage');
    const store = new SecureSessionStore(file, { ...fakeCrypto(), decrypt: () => { throw new Error('wrong user'); } });
    expect(await store.getItem('printnex.auth')).toBeNull();
    expect(fs.existsSync(file)).toBe(false);
  });
});

function attempt(id: string, state: PrintAttempt['state'], updatedAt: string): PrintAttempt {
  return {
    id,
    kind: 'document',
    createdAt: updatedAt,
    updatedAt,
    printerName: 'P',
    fileName: 'a.pdf',
    contentKey: 'k',
    options: DEFAULT_PRINT_OPTIONS,
    pageCount: 1,
    state,
    detail: '',
    history: []
  };
}

describe('JobLinkStore', () => {
  it('reports each settled state once, oldest first, and survives restarts', () => {
    const file = path.join(tmp(), 'links.json');
    const links = new JobLinkStore(file);
    const a = 'a'.repeat(32);
    const b = 'b'.repeat(32);
    links.link(a, 'job-1');
    links.link(b, 'job-2');
    const attempts = [attempt(a, 'spooled', '2026-12-14T10:05:00Z'), attempt(b, 'sending', '2026-12-14T10:01:00Z'), attempt('c'.repeat(32), 'spooled', '2026-12-14T10:00:00Z')];
    // sending stays local; unlinked attempts (walk-in prints) are never reported
    expect(links.pending(attempts).map((p) => p.jobId)).toEqual(['job-1']);
    links.markReported(a, 'spooled');
    expect(links.pending(attempts)).toEqual([]);
    const reopened = new JobLinkStore(file);
    attempts[0] = attempt(a, 'confirmed_printed', '2026-12-14T10:09:00Z');
    attempts[1] = attempt(b, 'uncertain', '2026-12-14T10:02:00Z');
    expect(reopened.pending(attempts).map((p) => `${p.jobId}:${p.attempt.state}`)).toEqual(['job-2:uncertain', 'job-1:confirmed_printed']);
  });
});

describe('loadCloudConfig', () => {
  const env = { PRINTNEX_SUPABASE_URL: 'https://x.supabase.co/', PRINTNEX_SUPABASE_ANON_KEY: 'anon', PRINTNEX_WEB_URL: 'https://printnex.example/' };
  it('reads development overrides and trims trailing slashes', () => {
    expect(loadCloudConfig(false, env)).toEqual({ supabaseUrl: 'https://x.supabase.co', anonKey: 'anon', webUrl: 'https://printnex.example' });
  });
  it('ignores environment overrides in packaged builds', () => {
    expect(loadCloudConfig(true, env)).toBeNull();
  });
  it('forces local-only mode for e2e tests, only when unpackaged', () => {
    expect(loadCloudConfig(false, { ...env, PRINTNEX_E2E: '1' })).toBeNull();
  });
  it('refuses plain http except localhost in development', () => {
    expect(loadCloudConfig(false, { ...env, PRINTNEX_SUPABASE_URL: 'http://evil.example' })).toBeNull();
    expect(loadCloudConfig(false, { ...env, PRINTNEX_SUPABASE_URL: 'http://127.0.0.1:54321' })?.supabaseUrl).toBe('http://127.0.0.1:54321');
  });
});

describe('toUserError', () => {
  it('passes through readable database messages and hides others', () => {
    expect(toUserError({ code: '42501', message: 'You do not have access to this shop.' }).message).toBe('You do not have access to this shop.');
    expect(toUserError({ code: 'XX000', message: 'internal: relation x' }).message).toBe('PrintNex could not complete this. Try again.');
    expect(toUserError(new TypeError('fetch failed')).message).toContain('Cannot reach PrintNex');
    expect(toUserError({ code: '23514', message: 'violates check constraint "shops_pincode_check"' }).message).toContain('not valid');
  });
});

describe('SettingsStore', () => {
  it('falls back to defaults for unreadable or invalid files and validates updates', () => {
    const file = path.join(tmp(), 'settings.json');
    fs.writeFileSync(file, '{"theme":"neon"}');
    const s = new SettingsStore(file);
    expect(s.get().theme).toBe('system');
    expect(s.update({ theme: 'dark' }).theme).toBe('dark');
    expect(new SettingsStore(file).get().theme).toBe('dark');
    expect(() => s.update({ theme: 'neon' as never })).toThrow();
  });
});
