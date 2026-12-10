/**
 * Kontomodus gegen den echten Server (Playwright startet ihn mit `VISU_ACCOUNT_REQUIRED=1`, siehe playwright.config.ts).
 * Der statische Testserver hat eine andere Adresse als die API; die App wird deshalb – wie über die Einstellungen –
 * per localStorage mit dem Server verbunden (gehostet passiert das automatisch). Die Sperre hängt nur an
 * `accountRequired` aus `GET /health`.
 *
 * Abgemeldet: nur „Modell bauen“ nutzbar, alle anderen Seiten zeigen ihren Teaser; vor der Registrierung Englisch.
 * Registrieren (Wiederherstellungsschlüssel einmal angezeigt) → „Mein Modell übernehmen“ → ganze App; Abmelden und
 * Anmelden; Passwort vergessen mit Wiederherstellungsschlüssel; Anmeldung bleibt nach dem Neuladen.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ACCOUNT_PORT } from '../../playwright.config';
import { fillAdultDeclaration } from './helpers';

const SERVER = `http://127.0.0.1:${API_ACCOUNT_PORT}`;
const PASSWORD = 'e2e-konto-passwort-lang-1';
const NEW_PASSWORD = 'e2e-neues-passwort-lang-2';

// Schlüsselableitung (PBKDF2, 310 000 Runden) und Software-WebGL: großzügige Zeitgrenzen
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

/** Altersabfrage bestätigt, Sprache nicht gewählt, App mit dem Server im Kontomodus verbunden (noch ohne Einwilligung). */
async function visitor(browser: Browser, theme: 'dark' | 'light' = 'dark'): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(
    ([server, th]) => {
    if (!localStorage.getItem('visu-settings')) {
      localStorage.setItem('visu-settings', JSON.stringify({ state: { theme: th, ageConfirmedAt: '2026-01-01T00:00:00.000Z' }, version: 1 }));
    }
    if (!localStorage.getItem('visu-online')) {
      localStorage.setItem('visu-online', JSON.stringify({ state: { enabled: true, serverUrl: server, consentAt: null }, version: 1 }));
    }
    },
    [SERVER, theme] as const,
  );
  return page;
}

async function expectGate(page: Page, path: string, key: string): Promise<void> {
  await page.goto(path);
  const gate = page.getByTestId('auth-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toHaveAttribute('data-page', key);
  await expect(page.getByTestId('locked-preview')).toBeVisible();
}

test('abgemeldet: nur „Modell bauen“ nutzbar, andere Seiten zeigen ihren Teaser; vor der Registrierung Englisch', async ({ browser }) => {
  const page = await visitor(browser);
  await expectGate(page, '/', 'studio');
  // Englisch, obwohl der Browser Deutsch meldet (keine Sprache gewählt)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('locked-preview')).toContainText('Create free account');
  // Navigation: „Build a model“ zuerst, gesperrte Seiten mit Schloss
  const nav = page.locator('aside nav .nav-link');
  await expect(nav.first()).toHaveAttribute('data-testid', 'nav-builder');
  await expect(nav.first()).toContainText('Build a model');
  await expect(page.getByTestId('nav-compare')).toHaveAttribute('data-locked', 'true');
  await expect(page.getByTestId('nav-settings')).not.toHaveAttribute('data-locked', 'true');
  // Gesperrte Navigation öffnet den Teaser der Seite
  await page.getByTestId('nav-statistics').click();
  await expect(page.getByTestId('auth-gate')).toHaveAttribute('data-page', 'statistics');
  await expect(page.getByTestId('teaser-grid')).toBeVisible();

  for (const [path, key] of [
    ['/compare/', 'compare'],
    ['/competitions/', 'competitions'],
    ['/library/', 'library'],
    ['/community/', 'community'],
  ] as const) {
    await expectGate(page, path, key);
  }

  // Einstellungen: nur Sprache, Einheiten/Darstellung und Altersbestätigung
  await page.goto('/settings/');
  await expect(page.getByTestId('settings-locked')).toBeVisible();
  await expect(page.getByTestId('settings-language')).toBeVisible();
  await expect(page.getByTestId('btn-delete-all')).toHaveCount(0);
  await expect(page.getByTestId('storage-counts')).toHaveCount(0);

  // „Modell bauen“: frei nutzbar, mit Einladung zum kostenlosen Konto
  await page.getByTestId('nav-builder').click();
  await expect(page.getByTestId('builder-page')).toBeVisible();
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  await expect(page.getByTestId('builder-hero')).toContainText('Build your model – free');
  await expect(page.getByTestId('btn-save-image')).toBeVisible();
  await expect(page.getByTestId('group-body')).toHaveCount(0);
  await expect(page.getByTestId('section-shaft')).toBeVisible();
  await expect(page.getByTestId('builder-nudge')).toHaveCount(0);
  const length = page.locator('[data-testid=field-length] input.input');
  await length.fill('15.2');
  await length.blur();
  await expect(page.getByTestId('builder-nudge')).toBeVisible();
  // Speichern verlangt ein kostenloses Konto
  await page.getByTestId('builder-save').click();
  const dialog = page.getByTestId('auth-dialog');
  await expect(dialog.getByTestId('auth-reason')).toBeVisible();
  await expect(dialog.getByTestId('community-register-form')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByTestId('community-register-form')).toHaveCount(0);

  // Sprache bleibt wählbar
  await page.getByTestId('language-select').first().selectOption('de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.getByTestId('nav-builder')).toContainText('Modell bauen');
  await page.context().close();
});

test('registrieren (Wiederherstellungsschlüssel) → Modell übernehmen → ganze App; abmelden/anmelden; Passwort vergessen', async ({ browser }) => {
  const page = await visitor(browser);
  const name = `Kim${Date.now().toString(36).slice(-6)}`;

  // Erst ein Modell bauen, dann registrieren
  await page.goto('/modell/');
  const length = page.locator('[data-testid=field-length] input.input');
  await length.fill('15.7');
  await length.blur();
  await page.getByTestId('builder-cta').click();
  const dialog = page.getByTestId('auth-dialog');
  await dialog.getByTestId('register-pseudonym').fill(name);
  await dialog.getByTestId('register-password').fill(PASSWORD);
  await dialog.getByTestId('register-password2').fill(PASSWORD);
  // Zweite Stufe der Selbstauskunft: Das Alter in Jahren muss zum Geburtsdatum passen
  await dialog.getByTestId('register-birth-day').fill('1');
  await dialog.getByTestId('register-birth-month').fill('1');
  await dialog.getByTestId('register-birth-year').fill('1990');
  await dialog.getByTestId('register-age-years').fill('19');
  await expect(dialog.getByTestId('register-age-mismatch')).toBeVisible();
  await fillAdultDeclaration(dialog);
  await expect(dialog.getByTestId('register-age-mismatch')).toHaveCount(0);
  await dialog.getByTestId('register-consent-terms').check();
  await dialog.getByTestId('register-consent-sensitive').check();
  // Kontomodus: die Einwilligung zur Verbindung gibt es im Formular
  await dialog.getByTestId('register-consent-online').check();
  await dialog.getByTestId('register-submit').click();

  // Wiederherstellungsschlüssel: einmal angezeigt, „Continue“ erst nach Bestätigung
  const keyDialog = page.getByTestId('recovery-key-dialog');
  await expect(keyDialog.getByTestId('recovery-key')).toBeVisible({ timeout: 60_000 });
  const recoveryKey = (await keyDialog.getByTestId('recovery-key').textContent())!.trim();
  expect(recoveryKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
  await expect(keyDialog.getByTestId('recovery-key-continue')).toBeDisabled();
  const download = page.waitForEvent('download');
  await keyDialog.getByTestId('recovery-key-download').click();
  expect((await download).suggestedFilename()).toBe('visu-recovery-key.txt');
  await keyDialog.getByTestId('recovery-key-saved').check();
  await keyDialog.getByTestId('recovery-key-continue').click();

  // „Use my model“: Entwurf als neue Person ins Studio
  await page.getByTestId('takeover-accept').click();
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.getByTestId('alias-input')).toHaveValue('My model');
  await expect(page.locator('[data-testid=field-length] input.input')).toHaveValue('15.7');
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  await expect(page.getByTestId('nav-builder')).toHaveCount(0);
  await expect(page.locator('[data-locked=true]')).toHaveCount(0);
  await expect(page.getByTestId('account-menu')).toContainText(name);

  // Ganze App, auch nach dem Neuladen angemeldet (Sitzungs-Cookie)
  await page.goto('/compare/');
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('account-menu')).toBeVisible();
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  await page.goto('/library/');
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  await expect(page.getByText('My model').first()).toBeVisible();

  // Abmelden → Sperre; mit dem Formular der Sperre wieder anmelden
  await page.goto('/');
  await page.getByTestId('account-menu').click();
  await page.getByTestId('device-signout').click();
  await page.getByTestId('device-signout-dialog').getByTestId('device-signout-confirm').click();
  await expect(page.getByTestId('auth-gate')).toBeVisible();
  const gate = page.getByTestId('gate-form');
  await page.getByTestId('gate-cta-login').click();
  // Der Knopf springt ins erste Feld des Formulars
  await expect(gate.getByTestId('login-pseudonym')).toBeFocused();
  await gate.getByTestId('login-pseudonym').fill(name);
  await gate.getByTestId('login-password').fill(PASSWORD);
  await gate.getByTestId('login-submit').click();
  await expect(page.getByTestId('auth-gate')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('alias-input')).toBeVisible();

  // Passwort vergessen: falscher Schlüssel → Fehlermeldung; richtiger → neues Passwort, neuer Schlüssel
  await page.getByTestId('account-menu').click();
  await page.getByTestId('device-signout').click();
  await page.getByTestId('device-signout-dialog').getByTestId('device-signout-confirm').click();
  await expect(page.getByTestId('auth-gate')).toBeVisible();
  await page.getByTestId('gate-cta-login').click();
  await expect(gate.getByTestId('login-pseudonym')).toBeFocused();
  await gate.getByTestId('login-forgot').click();
  await gate.getByTestId('recover-pseudonym').fill(name);
  await gate.getByTestId('recover-key').fill('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA');
  await gate.getByTestId('recover-password').fill(NEW_PASSWORD);
  await gate.getByTestId('recover-password2').fill(NEW_PASSWORD);
  await gate.getByTestId('recover-submit').click();
  await expect(gate.getByTestId('recover-error')).toContainText('recovery key', { timeout: 60_000 });
  await gate.getByTestId('recover-key').fill(recoveryKey.toLowerCase().replace(/-/g, ' '));
  await gate.getByTestId('recover-submit').click();
  await expect(keyDialog.getByTestId('recovery-key')).toBeVisible({ timeout: 60_000 });
  const newKey = (await keyDialog.getByTestId('recovery-key').textContent())!.trim();
  expect(newKey).not.toBe(recoveryKey);
  await expect(keyDialog).toContainText('Your new recovery key');
  await keyDialog.getByTestId('recovery-key-saved').check();
  await keyDialog.getByTestId('recovery-key-continue').click();
  await expect(page.getByTestId('auth-gate')).toHaveCount(0);
  // Kein Übernehmen-Angebot nach dem Zurücksetzen
  await expect(page.getByTestId('takeover-accept')).toHaveCount(0);

  // Altes Passwort gilt nicht mehr, das neue schon
  await page.getByTestId('account-menu').click();
  await page.getByTestId('device-signout').click();
  await page.getByTestId('device-signout-dialog').getByTestId('device-signout-confirm').click();
  await page.getByTestId('gate-cta-login').click();
  // Der Knopf springt ins erste Feld des Formulars
  await expect(gate.getByTestId('login-pseudonym')).toBeFocused();
  await gate.getByTestId('login-pseudonym').fill(name);
  await gate.getByTestId('login-password').fill(PASSWORD);
  await gate.getByTestId('login-submit').click();
  await expect(page.getByText('Not logged in or wrong credentials.').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('auth-gate')).toBeVisible();
  await gate.getByTestId('login-password').fill(NEW_PASSWORD);
  await gate.getByTestId('login-submit').click();
  await expect(page.getByTestId('auth-gate')).toHaveCount(0, { timeout: 60_000 });

  // Konto: Wiederherstellungsschlüssel hinterlegt (Zeitpunkt), neuer Schlüssel nur mit Passwort
  await page.goto('/community/?view=account');
  await expect(page.getByTestId('recovery-card')).toHaveAttribute('data-enabled', 'true');
  await page.context().close();
});

for (const theme of ['dark', 'light'] as const) {
  test(`a11y ${theme}: Sperre, „Modell bauen“ und Registrierungsdialog`, async ({ browser }) => {
    const page = await visitor(browser, theme);
    const check = async () => {
      // Einblend-Animationen abwarten (Kontraste von Zwischenständen)
      await page.waitForTimeout(800);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    };
    await page.goto('/compare/');
    await expect(page.getByTestId('auth-gate')).toBeVisible();
    await check();
    await page.goto('/modell/');
    await expect(page.getByTestId('builder-hero')).toBeVisible();
    await check();
    await page.getByTestId('builder-cta').click();
    await expect(page.getByTestId('auth-dialog').getByTestId('community-register-form')).toBeVisible();
    await check();
    await page.context().close();
  });
}
