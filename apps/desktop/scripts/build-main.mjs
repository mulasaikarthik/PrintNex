// Bundles the Electron main process and the two preload scripts to CommonJS.
// Sandboxed preloads must be a single CommonJS file, so everything they import
// (including @printnex/shared) is bundled in.
import fs from 'node:fs';
import { build, context } from 'esbuild';

const watch = process.argv.includes('--watch');

// Cloud settings are public values (Supabase URL and anon key, website URL)
// baked into the main process at build time from the environment or
// apps/desktop/.env. Secrets must never be put here.
function readDotEnv(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trimStart().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}
const fileEnv = readDotEnv('.env');
const env = (key) => process.env[key] ?? fileEnv[key] ?? '';
// Same rule as isSecretSupabaseKey in packages/shared/src/supabaseKey.ts.
function isSecretSupabaseKey(key) {
  const k = key.trim();
  if (k.startsWith('sb_secret_')) return true;
  if (k.startsWith('sb_publishable_')) return false;
  const parts = k.split('.');
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role !== 'anon';
  } catch {
    return false;
  }
}
if (isSecretSupabaseKey(env('PRINTNEX_SUPABASE_ANON_KEY'))) {
  throw new Error('PRINTNEX_SUPABASE_ANON_KEY is a secret (service role) key. Use the anon or publishable key.');
}
const define = {
  __PRINTNEX_SUPABASE_URL__: JSON.stringify(env('PRINTNEX_SUPABASE_URL')),
  __PRINTNEX_SUPABASE_ANON_KEY__: JSON.stringify(env('PRINTNEX_SUPABASE_ANON_KEY')),
  __PRINTNEX_WEB_URL__: JSON.stringify(env('PRINTNEX_WEB_URL'))
};

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
  external: ['electron'],
  define,
  logLevel: 'info'
};

const entries = [
  { entryPoints: ['src/main/main.ts'], outfile: 'dist/main/main.cjs' },
  { entryPoints: ['src/preload/app.ts'], outfile: 'dist/preload/app.cjs' },
  { entryPoints: ['src/preload/print.ts'], outfile: 'dist/preload/print.cjs' }
];

if (watch) {
  for (const entry of entries) {
    const ctx = await context({ ...common, ...entry });
    await ctx.watch();
  }
} else {
  await Promise.all(entries.map((entry) => build({ ...common, ...entry })));
}
