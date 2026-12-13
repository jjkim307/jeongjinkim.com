import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'preact',
  },
  test: {
    environment: 'jsdom',
    include: ['src/tasks/**/*.test.{ts,tsx}'],
    // Node's own experimental localStorage warns when supabase-js probes it; jsdom supplies storage instead.
    poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
  },
});
