import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/ui',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  use: { reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:4198', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev:ui-review -- --host 127.0.0.1 --port 4198 --strictPort',
    url: 'http://127.0.0.1:4198/demo',
    reuseExistingServer: false
  }
});
