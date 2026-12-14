import fs from 'node:fs';
import path from 'node:path';

/** Reads a small JSON settings file, returning the fallback if missing or unreadable. */
export function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    return { ...fallback, ...(JSON.parse(fs.readFileSync(filePath, 'utf8')) as T) };
  } catch {
    return fallback;
  }
}

/** Writes JSON atomically (temp file, then rename). Not secret data only. */
export function writeJsonFile(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}
