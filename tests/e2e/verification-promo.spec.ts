/**
 * Werbung für die Verifizierung gegen den echten Server mit eingeschalteter Foto-Verifizierung (zweiter Testserver,
 * `VISU_VERIFICATION=1`, siehe playwright.config.ts): Hinweise für ein frisch registriertes Konto (Community-Übersicht,
 * „Meine Modellkarten“, Ranglisten, Studio, Statistik, Vergleich, Bibliothek), Stand im Kontomenü, „Später“ übersteht
 * das Neuladen, und die Hinweise bestehen die axe-Prüfung in Dunkel und Hell.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { API_MOCK_AGE_PORT } from '../../playwright.config';
import { confirmAgeBeforeLoad, fillAdultDeclaration } from './helpers';

const SERVER = `http://127.0.0.1:${API_MOCK_AGE_PORT}`;
const PASSWORD = 'e2e-passwort-sehr-lang-42';

// Netzwerk, Schlüsselableitung bei der Registrierung und Software-WebGL im Studio: großzügige Zeitgrenze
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
  const recovery = page.locator('[data-testid="recovery-key-dialog"][open]');
  await expect(recovery.or(page.getByTestId('community-overview')).first()).toBeVisible({ timeout: 60_000 });
  if (await recovery.isVisible()) {
    await page.getByTestId('recovery-key-saved').check();
    await page.getByTestId('recovery-key-continue').click();
  }
  await expect(page.getByTestId('community-overview')).toBeVisible({ timeout: 60_000 });
}

/** axe (WCAG 2.x A/AA) nur für die Hinweise – schwere und kritische Verstöße. */
async function axeSerious(page: Page, selector: string): Promise<string[]> {
  const results = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

test('Werbung für die Verifizierung: Hinweise, Stand im Kontomenü, „Später“ übersteht das Neuladen', async ({ browser }) => {
  const suffix = Date.now().toString(36).slice(-5);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page);
  await register(page, `Promo${suffix}`);

  // Community-Übersicht: Banner mit drei Schritten und Weg ins Studio
  const banner = page.getByTestId('verify-promo-overview');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute('data-stage', 'none');
  await expect(banner.getByRole('heading', { name: 'Lass deine Werte verifizieren' })).toBeVisible();
  await expect(banner.locator('.vpromo-steps li')).toHaveText([/Mit Foto und Zollstock messen/, /Einreichen/, /Abzeichen „verifiziert“/]);
  await expect(page.getByTestId('verify-promo-overview-cta')).toHaveAttribute('href', '/#verify');
  expect(await axeSerious(page, '[data-testid="verify-promo-overview"]')).toEqual([]);
  // Hell: Farbübergänge der Knöpfe abwarten, sonst misst axe Zwischenstände
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await page.waitForTimeout(400);
  expect(await axeSerious(page, '[data-testid="verify-promo-overview"]')).toEqual([]);
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.waitForTimeout(400);

  // Kontomenü: Stand je Art und „Verifizieren“ → „Meine Modellkarten“ mit Banner über dem Bereich „Verifizierung“
  await page.getByTestId('account-menu').click();
  const chip = page.getByTestId('verify-promo-account');
  await expect(chip).toBeVisible();
  await expect(page.getByTestId('verify-promo-account-body')).toHaveAttribute('data-state', 'none');
  await expect(page.getByTestId('verify-promo-account-penis')).toHaveAttribute('data-state', 'none');
  await expect(chip).toContainText('Körpergröße');
  expect(await axeSerious(page, '[data-testid="verify-promo-account"]')).toEqual([]);
  await page.getByTestId('verify-promo-account-link').click();
  await expect(page).toHaveURL(/view=mycards/);
  await expect(page.getByTestId('account-menu-panel')).toHaveCount(0);
  const mycards = page.getByTestId('verify-promo-mycards');
  await expect(mycards).toBeVisible();
  await expect(page.getByTestId('verify-promo-mycards-dismiss')).toHaveCount(0);
  await expect(page.getByTestId('verification-section')).toBeVisible();
  // Reihenfolge: Banner direkt über dem Bereich „Verifizierung“
  const above = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="verify-promo-mycards"]');
    const s = document.querySelector('[data-testid="verification-section"]');
    return !!b && !!s && b.nextElementSibling === s;
  });
  expect(above).toBe(true);

  // Ranglisten: Hinweis beim Filter „nur verifizierte“
  await page.getByTestId('community-tab-rankings').click();
  await expect(page.getByTestId('ranking-only-verified')).toBeVisible();
  await expect(page.getByTestId('verify-promo-rankings')).toContainText('nur verifizierte');

  // Statistik und Vergleich
  await page.goto('/statistics/');
  await expect(page.getByTestId('verify-promo-statistics')).toBeVisible();
  await page.goto('/compare/');
  await expect(page.getByTestId('verify-promo-compare')).toContainText('Abzeichen „verifiziert“');

  // Bibliothek: „Später“ blendet aus – auch nach dem Neuladen
  await page.goto('/library/');
  const library = page.getByTestId('verify-promo-library');
  await expect(library).toBeVisible();
  await page.getByTestId('verify-promo-library-dismiss').click();
  await expect(library).toHaveCount(0);
  const snooze = await page.evaluate(() => Number(localStorage.getItem('visu-promo-verify-library')));
  expect(snooze).toBeGreaterThan(Date.now() + 13 * 24 * 3600_000);
  const mineLoaded = page.waitForResponse((r) => r.url().endsWith('/verification/mine') && r.ok());
  await page.reload();
  await mineLoaded;
  await expect(page.getByTestId('profile-table').or(page.locator('.library-layout .empty')).first()).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('verify-promo-library')).toHaveCount(0);

  // Studio über „Im Studio mit Foto messen“: Hinweis wird angesprungen, Knopf startet die vorhandene Foto-Messung
  await page.goto('/community/');
  await page.getByTestId('verify-promo-overview-cta').click();
  const studio = page.getByTestId('verify-promo-studio');
  await expect(studio).toBeVisible({ timeout: 30_000 });
  const cta = page.getByTestId('verify-promo-studio-cta');
  await expect(cta).toBeFocused();
  // Die Sprungmarke wird aus der Adresse entfernt (Neuladen springt nicht erneut)
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  await cta.click();
  await expect(page.getByTestId('pm-flow')).toBeVisible();
  await ctx.close();
});
