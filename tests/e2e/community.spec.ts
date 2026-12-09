/**
 * Online-Funktionen gegen den echten Server (Playwright startet ihn mit frischer In-Memory-Datenbank, siehe
 * playwright.config.ts). Zwei Konten in getrennten Browser-Kontexten: Forum, Ende-zu-Ende-Nachricht, Blockieren,
 * Modellkarte veröffentlichen und in der Galerie sehen.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_PORT } from '../../playwright.config';
import { confirmAgeBeforeLoad } from './helpers';

const SERVER = `http://127.0.0.1:${API_PORT}`;
const PASSWORD = 'e2e-passwort-sehr-lang-42';

// Netzwerk, Schlüsselableitung (PBKDF2, 310 000 Runden) und Software-WebGL: großzügige Zeitgrenzen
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
  await page.getByTestId('register-consent-adult').check();
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('community-overview')).toBeVisible({ timeout: 60_000 });
}

/** Nach einem Neuladen liegt der Nachrichtenschlüssel nicht mehr im Speicher – wie ein Mensch mit dem Passwort entsperren. */
async function unlockIfNeeded(page: Page): Promise<void> {
  const unlock = page.getByTestId('unlock-form');
  const ready = page.getByTestId('dm-new-pseudonym');
  await expect(unlock.or(ready).first()).toBeVisible();
  if (await unlock.isVisible()) {
    await page.getByTestId('unlock-password').fill(PASSWORD);
    await page.getByTestId('unlock-submit').click();
    await expect(ready).toBeVisible({ timeout: 60_000 });
  }
}

async function person(browser: Browser, pseudonym: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page);
  await register(page, pseudonym);
  return page;
}

test('Community: Forum, Ende-zu-Ende-Nachricht, Blockieren', async ({ browser }) => {
  const suffix = Date.now().toString(36).slice(-5);
  const alexName = `Alex${suffix}`;
  const kimName = `Kim${suffix}`;
  const alex = await person(browser, alexName);
  const kim = await person(browser, kimName);

  // Alex eröffnet ein Thema
  await alex.goto('/community/?view=newThread');
  await expect(alex.getByTestId('forum-new-form')).toBeVisible();
  const cat = alex.getByTestId('thread-category');
  if ((await cat.locator('option').count()) > 1) await cat.selectOption({ index: 1 });
  await alex.getByTestId('thread-title').fill(`Messprotokoll ${suffix}`);
  await alex.getByTestId('thread-body').fill('Wie messt ihr den Umfang?\nIch nehme ein Maßband.');
  await alex.getByTestId('thread-submit').click();
  await expect(alex.getByTestId('thread-heading')).toContainText(`Messprotokoll ${suffix}`, { ignoreCase: true });

  // Kim findet das Thema und antwortet
  await kim.goto('/community/?view=forum');
  await kim.getByTestId('forum-search').fill(suffix);
  await kim.getByTestId('forum-search').press('Enter');
  await kim.getByTestId('forum-thread-list').getByText(`Messprotokoll ${suffix}`).click();
  await expect(kim.getByTestId('forum-thread')).toContainText('Ich nehme ein Maßband.');
  await kim.getByTestId('forum-reply-body').fill('In der Mitte des Schafts, locker anliegend.');
  await kim.getByTestId('forum-reply-submit').click();
  await expect(kim.getByTestId('forum-thread')).toContainText('In der Mitte des Schafts');

  // Kim schreibt Alex eine Ende-zu-Ende-verschlüsselte Nachricht
  await kim.goto('/community/?view=messages');
  await unlockIfNeeded(kim);
  await expect(kim.getByTestId('dm-e2e-banner')).toBeVisible();
  await kim.getByTestId('dm-new-pseudonym').fill(alexName);
  await kim.getByTestId('dm-new-start').click();
  await kim.getByTestId('dm-input').fill('Hallo Alex – nur wir beide können das lesen.');
  await kim.getByTestId('dm-send').click();
  await expect(kim.getByTestId('dm-log')).toContainText('nur wir beide können das lesen');

  // Alex liest sie entschlüsselt
  await alex.goto('/community/?view=messages');
  await unlockIfNeeded(alex);
  const conv = alex.getByTestId('dm-conversations');
  await expect(conv).toContainText(kimName);
  await conv.getByText(kimName).click();
  await expect(alex.getByTestId('dm-log')).toContainText('Hallo Alex – nur wir beide können das lesen.');

  // Kim blockiert Alex → Alex kann Kim nicht mehr schreiben
  await kim.goto(`/community/?view=user&id=${encodeURIComponent(alexName)}`);
  await kim.getByTestId('user-block').click();
  await kim.getByTestId('user-block-confirm').click();
  await expect(kim.getByTestId('user-unblock')).toBeVisible();
  await alex.goto('/community/?view=messages');
  await unlockIfNeeded(alex);
  await alex.getByTestId('dm-conversations').getByText(kimName).click();
  // Ob man blockiert wurde, verrät der Server erst beim Senden (keine vorsorgliche Offenlegung)
  await alex.getByTestId('dm-input').fill('Noch eine Frage …');
  await alex.getByTestId('dm-send').click();
  await expect(alex.getByTestId('dm-blocked-other')).toBeVisible();
  await expect(alex.getByTestId('dm-log')).not.toContainText('Noch eine Frage');
});
