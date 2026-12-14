// Bundles the Electron main process and the two preload scripts to CommonJS.
// Sandboxed preloads must be a single CommonJS file, so everything they import
// (including @printnex/shared) is bundled in.
import { build, context } from 'esbuild';

const watch = process.argv.includes('--watch');

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
  external: ['electron'],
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
