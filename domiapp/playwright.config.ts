import { defineConfig, devices } from '@playwright/test'

// Pruebas de punta a punta en formato móvil (390×844, iPhone) contra el servidor de desarrollo.
// Usa el Chromium que Playwright ya tiene en ~/.cache/ms-playwright (versión 1.61 → chromium-1228).
// Si esa versión no está, exporta PW_CHROMIUM=/usr/bin/chromium para usar el del sistema.
const ejecutable = process.env.PW_CHROMIUM

export default defineConfig({
  testDir: 'tests/e2e',
  // Las pestañas comparten la base simulada en localStorage por origen: en serie para no pisarse.
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5173',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: ejecutable ? { executablePath: ejecutable } : {},
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
