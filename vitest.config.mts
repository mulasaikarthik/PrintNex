import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Build-time constants of the desktop main process (scripts/build-main.mjs).
  define: {
    __PRINTNEX_SUPABASE_URL__: JSON.stringify(''),
    __PRINTNEX_SUPABASE_ANON_KEY__: JSON.stringify(''),
    __PRINTNEX_WEB_URL__: JSON.stringify('')
  },
  resolve: {
    alias: {
      // 'server-only' throws outside React Server Components; tests run in Node.
      'server-only': path.resolve(__dirname, 'tests/unit/server-only-stub.ts'),
      '@': path.resolve(__dirname, 'apps/web')
    }
  },
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/desktop/src/**/*.test.ts',
      'apps/web/lib/**/*.test.ts',
      'tests/unit/**/*.test.ts'
    ],
    environment: 'node'
  }
});
