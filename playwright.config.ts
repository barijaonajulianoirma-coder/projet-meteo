import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // La transformation à froid de Vite (Dashboard + Recharts) peut dépasser
  // 20 s lorsque quatre workers démarrent en parallèle : 60 s couvre ce cas.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    locale: 'fr-FR',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: 'static.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Build public GitHub Pages : Open-Meteo appelé directement, sans /api.
      name: 'static',
      testMatch: 'static.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4173/projet-meteo/' },
    },
  ],
  webServer: [
    {
      command: 'npm run dev:client -- --host 127.0.0.1',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'node scripts/previewStatic.mjs',
      url: 'http://127.0.0.1:4173/projet-meteo/',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
