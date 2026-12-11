// Prueba de humo de escritura en producción (spec puesta-en-produccion, design D1 del
// Sprint 7). Se lanza a mano, nunca en la CI ni con `pnpm test:e2e`:
//
//   E2E_URL=https://xdtech.store DIRECT_URL=<cadena directa de Neon> \
//     pnpm exec playwright test -c playwright.produccion.config.ts
//
// Sin reintentos: repetir una prueba de escritura duplicaría compras. La limpieza corre
// siempre en el globalTeardown.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/produccion',
  outputDir: 'test-results/produccion',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  globalSetup: './tests/produccion/preparar.ts',
  globalTeardown: './tests/produccion/limpiar.ts',
  use: {
    baseURL: process.env.E2E_URL,
    locale: 'es-PE',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
