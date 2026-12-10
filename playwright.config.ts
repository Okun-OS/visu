import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Online-Server für die Community-Tests (In-Memory-Datenbank, nur für Tests). */
export const API_PORT = 8791;
/** Zweiter Server mit Test-Altersprüfdienst (`AGE_VERIFICATION=mock`) und Foto-Verifizierung (ADR-0019). */
export const API_MOCK_AGE_PORT = 8792;
/** Dritter Server im Kontomodus (`VISU_ACCOUNT_REQUIRED=1`): ohne Anmeldung nur „Modell bauen“. */
export const API_ACCOUNT_PORT = 8793;
/** Vierter Server: Selbstauskunft (`AGE_VERIFICATION=self`) mit Verifizierung – Penislänge nur per Umriss (0.17.0). */
export const API_SELF_VERIFY_PORT = 8794;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    // Oberflächensprache der Tests: Deutsch (Quellsprache der Kataloge).
    locale: 'de-DE',
    // Software-WebGL (SwiftShader), damit der 3D-Viewer auch ohne GPU getestet wird.
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: [
    {
      command: `node tests/e2e/static-server.mjs ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Frische In-Memory-Datenbank je Testlauf; Altersprüfung im Testmodus (Selbstauskunft)
      command: `node --no-warnings node_modules/tsx/dist/cli.mjs server/src/main.ts`,
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_PORT),
        HOST: '127.0.0.1',
        VISU_DB: ':memory:',
        VISU_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
        COOKIE_SECURE: '0',
        AGE_VERIFICATION: 'self',
        // Ausdrücklich ohne Kontomodus: die bisherigen Tests nutzen die App ohne Anmeldung
        VISU_ACCOUNT_REQUIRED: '0',
        NODE_ENV: 'test',
        // Viele Testkonten von einer Adresse
        VISU_RATE_LIMIT_SCALE: '50',
      },
    },
    {
      // Altersbestätigung über den Testanbieter (nie im Produktionsbetrieb), Verifizierung eingeschaltet
      command: `node --no-warnings node_modules/tsx/dist/cli.mjs server/src/main.ts`,
      url: `http://127.0.0.1:${API_MOCK_AGE_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_MOCK_AGE_PORT),
        HOST: '127.0.0.1',
        VISU_DB: ':memory:',
        VISU_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
        COOKIE_SECURE: '0',
        AGE_VERIFICATION: 'mock',
        VISU_VERIFICATION: '1',
        // Erstes Konto mit diesem Pseudonym wird Admin (darf moderieren) – für den Verifizierungs-Durchlauf
        VISU_BOOTSTRAP_ADMINS: 'PruefModE2E',
        VISU_ACCOUNT_REQUIRED: '0',
        NODE_ENV: 'test',
        VISU_RATE_LIMIT_SCALE: '50',
      },
    },
    {
      // Selbstauskunft mit Verifizierung: Körpergröße und Penislänge per Umriss prüfbar, Penisfotos gesperrt;
      // Moderation ohne echte Altersbestätigung (Bootstrap-Admin) sieht nur Körpergröße und Umrisse
      command: `node --no-warnings node_modules/tsx/dist/cli.mjs server/src/main.ts`,
      url: `http://127.0.0.1:${API_SELF_VERIFY_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_SELF_VERIFY_PORT),
        HOST: '127.0.0.1',
        VISU_DB: ':memory:',
        VISU_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
        COOKIE_SECURE: '0',
        AGE_VERIFICATION: 'self',
        VISU_VERIFICATION: '1',
        VISU_BOOTSTRAP_ADMINS: 'UmrissModE2E',
        VISU_ACCOUNT_REQUIRED: '0',
        NODE_ENV: 'test',
        VISU_RATE_LIMIT_SCALE: '50',
      },
    },
    {
      // Kontomodus (wie gehostet auf Railway): App gesperrt bis zur Anmeldung, offene Registrierung, Selbstauskunft
      command: `node --no-warnings node_modules/tsx/dist/cli.mjs server/src/main.ts`,
      url: `http://127.0.0.1:${API_ACCOUNT_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_ACCOUNT_PORT),
        HOST: '127.0.0.1',
        VISU_DB: ':memory:',
        VISU_APP_ORIGIN: `http://127.0.0.1:${PORT}`,
        COOKIE_SECURE: '0',
        AGE_VERIFICATION: 'self',
        VISU_ACCOUNT_REQUIRED: '1',
        NODE_ENV: 'test',
        VISU_RATE_LIMIT_SCALE: '50',
      },
    },
  ],
});
