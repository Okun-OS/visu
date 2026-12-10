/**
 * Verschlüsselte Synchronisation (ADR-0020) gegen den echten Server: dasselbe Konto in zwei Browser-Kontexten.
 * Gerät A legt eine Person an, Gerät B sieht sie nach der Anmeldung; eine Änderung auf B kommt nach „Jetzt
 * synchronisieren“ auf A an; nach einem Neuladen synchronisiert B ohne erneute Passworteingabe.
 *
 * Voraussetzung: Die App-Hülle ruft `useVaultSync()` auf und zeigt `<SyncStatus />` (Kontomenü). Falls das Menü erst
 * geöffnet werden muss, öffnet `syncStatus()` es über `data-testid="account-menu"`. Anmeldung/Registrierung laufen
 * hier über die Community-Ansicht; mit dem neuen Anmeldebildschirm sind `register()`/`login()` anzupassen.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { API_PORT } from '../../playwright.config';
import { confirmAgeBeforeLoad, fillAdultDeclaration, saveDraftAs } from './helpers';

const SERVER = `http://127.0.0.1:${API_PORT}`;
const PASSWORD = 'e2e-sync-passwort-sehr-lang-7';

// Schlüsselableitung (PBKDF2, 310 000 Runden), Netzwerk und Software-WebGL: großzügige Zeitgrenzen
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

async function enableOnline(page: Page): Promise<void> {
  await page.goto('/settings/');
  const url = page.getByTestId('online-server-url');
  await url.fill(SERVER);
  await url.blur();
  await page.getByTestId('online-health-check').click();
  await expect(page.getByTestId('online-health-status')).toBeVisible();
  await page.getByTestId('online-consent').check();
  await page.getByTestId('online-enable').getByRole('switch').click();
  await expect(page.getByTestId('online-active-since')).toBeVisible();
}

async function register(page: Page, pseudonym: string): Promise<void> {
  await page.goto('/community/?view=account');
  const mode = page.getByTestId('account-mode');
  await expect(mode).toBeVisible();
  await mode.getByRole('radio', { name: /Registrieren/ }).click();
  await page.getByTestId('register-pseudonym').fill(pseudonym);
  await page.getByTestId('register-password').fill(PASSWORD);
  await page.getByTestId('register-password2').fill(PASSWORD);
  await page.getByTestId('register-consent-terms').check();
  await page.getByTestId('register-consent-sensitive').check();
  await fillAdultDeclaration(page);
  await page.getByTestId('register-submit').click();
  // Wiederherstellungsschlüssel wird einmal angezeigt (modal) – als gespeichert bestätigen
  const recovery = page.locator('[data-testid="recovery-key-dialog"][open]');
  await expect(recovery.or(page.getByTestId('community-overview')).first()).toBeVisible({ timeout: 60_000 });
  if (await recovery.isVisible()) {
    await page.getByTestId('recovery-key-saved').check();
    await page.getByTestId('recovery-key-continue').click();
  }
  await expect(page.getByTestId('community-overview')).toBeVisible({ timeout: 60_000 });
}

async function login(page: Page, pseudonym: string): Promise<void> {
  await page.goto('/community/?view=account');
  await expect(page.getByTestId('community-login-form')).toBeVisible();
  await page.getByTestId('login-pseudonym').fill(pseudonym);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('community-overview')).toBeVisible({ timeout: 60_000 });
}

async function device(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page);
  return page;
}

/** Statusanzeige der Synchronisation (ggf. Kontomenü öffnen). */
async function syncStatus(page: Page): Promise<Locator> {
  const status = page.getByTestId('sync-status').first();
  const menu = page.getByTestId('account-menu');
  // Nach einem Seitenwechsel erscheint das Kontomenü erst nach der Hydrierung – darauf warten statt sofort zu prüfen
  await expect(status.or(menu).first()).toBeVisible({ timeout: 30_000 });
  if (!(await status.isVisible())) await menu.click();
  await expect(status).toBeVisible({ timeout: 10_000 });
  return status;
}

/** Wartet, bis alles synchronisiert ist (Status „synchronisiert“ ohne wartende Änderungen). */
async function expectSynced(page: Page): Promise<void> {
  const status = await syncStatus(page);
  await expect(status).toHaveAttribute('data-phase', 'synced', { timeout: 60_000 });
  await expect(status).toHaveAttribute('data-pending', 'false', { timeout: 60_000 });
  await expect(page.getByTestId('sync-status-label').first()).toContainText('Synchronisiert');
}

async function syncNowAndWait(page: Page): Promise<void> {
  await syncStatus(page);
  await page.getByTestId('sync-now').first().click();
  await expectSynced(page);
}

test('Synchronisation: Person auf Gerät A anlegen, auf Gerät B nach der Anmeldung sehen', async ({ browser }) => {
  const suffix = Date.now().toString(36).slice(-5);
  const name = `Sync${suffix}`;
  const alias = `Sync-Person ${suffix}`;

  // Gerät A: registrieren, Person anlegen, hochladen
  const a = await device(browser);
  await register(a, name);
  await a.goto('/');
  await expect(a.getByTestId('measurement-summary')).toBeVisible();
  await saveDraftAs(a, alias, 'ref-veale-erect');
  await expectSynced(a);

  // Gerät B: anmelden → Person erscheint (Ende-zu-Ende entschlüsselt im Browser)
  const b = await device(browser);
  await login(b, name);
  await expectSynced(b);
  await b.goto('/library/');
  await expect(b.getByTestId('profile-table')).toContainText(alias, { timeout: 60_000 });
  await expect(b.getByTestId('profile-table')).toContainText('13,1 cm');

  // Gerät B legt eine zweite Person an; Gerät A holt sie mit „Jetzt synchronisieren“
  const second = `Zweite ${suffix}`;
  await b.goto('/');
  await expect(b.getByTestId('measurement-summary')).toBeVisible();
  await saveDraftAs(b, second, 'ref-veale-erect');
  await expectSynced(b);
  await a.goto('/library/');
  await syncNowAndWait(a);
  await expect(a.getByTestId('profile-table')).toContainText(second, { timeout: 60_000 });

  // Gerät B nach einem Neuladen: synchronisiert ohne erneute Passworteingabe (Tresorschlüssel bleibt auf dem Gerät)
  await b.reload();
  await expectSynced(b);
  await b.goto('/library/');
  await expect(b.getByTestId('profile-table')).toContainText(alias);
});
