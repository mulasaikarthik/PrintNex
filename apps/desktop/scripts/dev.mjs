// Development runner: Vite dev server for the renderer, esbuild watch for the
// main/preload bundles, then Electron pointed at the dev server.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);

await new Promise((resolve, reject) => {
  const p = spawn(process.execPath, ['scripts/build-main.mjs'], { stdio: 'inherit' });
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('main build failed'))));
});
const watcher = spawn(process.execPath, ['scripts/build-main.mjs', '--watch'], { stdio: 'inherit' });
const stopWatcher = () => watcher.kill();
process.on('exit', stopWatcher);

let server;
try {
  server = await createServer({ server: { port: 5173, strictPort: true, host: '127.0.0.1' } });
  await server.listen();
} catch (error) {
  console.error(error);
  process.exit(1);
}
const url = 'http://127.0.0.1:5173/';
console.log(`Renderer dev server: ${url}`);

const electronPath = require('electron');
const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, PRINTNEX_DEV_SERVER_URL: url }
});
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
