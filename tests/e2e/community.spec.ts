/**
 * Online-Funktionen gegen den echten Server (Playwright startet ihn mit frischer In-Memory-Datenbank, siehe
 * playwright.config.ts). Zwei Konten in getrennten Browser-Kontexten: Forum, Ende-zu-Ende-Nachricht, Blockieren,
 * Modellkarte veröffentlichen und in der Galerie sehen. Zusätzlich (zweiter Server mit Test-Altersprüfdienst):
 * Altersbestätigung über den Anbieter-Ablauf und der Bereich „Verifizierung“ (ADR-0019).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_MOCK_AGE_PORT, API_PORT } from '../../playwright.config';
import { confirmAgeBeforeLoad } from './helpers';

const SERVER = `http://127.0.0.1:${API_PORT}`;
const MOCK_AGE_SERVER = `http://127.0.0.1:${API_MOCK_AGE_PORT}`;
const PASSWORD = 'e2e-passwort-sehr-lang-42';

// Netzwerk, Schlüsselableitung (PBKDF2, 310 000 Runden) und Software-WebGL: großzügige Zeitgrenzen
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

async function enableOnline(page: Page, server = SERVER): Promise<void> {
  await page.goto('/settings/');
  const url = page.getByTestId('online-server-url');
  await url.fill(server);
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
  // Wiederherstellungsschlüssel wird einmal angezeigt (modal) – als gespeichert bestätigen
  const recovery = page.locator('[data-testid="recovery-key-dialog"][open]');
  await expect(recovery.or(page.getByTestId('community-overview')).first()).toBeVisible({ timeout: 60_000 });
  if (await recovery.isVisible()) {
    await page.getByTestId('recovery-key-saved').check();
    await page.getByTestId('recovery-key-continue').click();
  }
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

test('Altersbestätigung über den Test-Anbieter, danach Bereich „Verifizierung“', async ({ browser }) => {
  const suffix = Date.now().toString(36).slice(-5);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page, MOCK_AGE_SERVER);
  await register(page, `Vera${suffix}`);

  // Ohne Bestätigung: Hinweis oben; die Community verlangt die Altersbestätigung
  await expect(page.getByTestId('community-age-required')).toBeVisible();
  await page.goto('/community/?view=account');
  const start = page.getByTestId('age-start');
  await expect(start).toContainText('Alter bestätigen (dauert ca. 1 Minute)');
  await start.click();

  // Test-Anbieter (Seite des Servers) → „volljährig“ → zurück in die App
  await expect(page.getByTestId('mock-age-adult')).toBeVisible();
  await page.getByTestId('mock-age-adult').click();
  await page.waitForURL(/\/community\/\?view=account/);
  await expect(page.getByTestId('age-status')).toHaveAttribute('data-verified', 'true', { timeout: 30_000 });
  await expect(page.getByTestId('community-age-required')).toHaveCount(0);
  expect(page.url()).not.toContain('age=ok');

  // Verifizierung unter „Meine Modellkarten“: nach dem Rücksprung (Neuladen) ist nur noch der Schlüssel gesperrt
  await page.goto('/community/?view=mycards');
  await expect(page.getByTestId('verification-section')).toBeVisible();
  await expect(page.getByTestId('verification-blockers')).toHaveAttribute('data-blockers', 'locked');
  await page.getByTestId('verification-blockers').getByTestId('unlock-password').fill(PASSWORD);
  await page.getByTestId('verification-blockers').getByTestId('unlock-submit').click();
  await expect(page.getByTestId('verification-blockers')).toHaveCount(0, { timeout: 60_000 });
  // Ohne Foto-Messung in dieser Sitzung gibt es nichts einzureichen
  await expect(page.getByTestId('verification-session-empty')).toBeVisible();
  await ctx.close();
});

/** Konto auf dem Server mit Test-Altersprüfdienst: registrieren und Alter über den Anbieter-Ablauf bestätigen. */
async function ageVerifiedPerson(browser: Browser, pseudonym: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page, MOCK_AGE_SERVER);
  await register(page, pseudonym);
  await page.goto('/community/?view=account');
  await page.getByTestId('age-start').click();
  await page.getByTestId('mock-age-adult').click();
  await page.waitForURL(/\/community\/\?view=account/);
  await expect(page.getByTestId('age-status')).toHaveAttribute('data-verified', 'true', { timeout: 30_000 });
  return page;
}

/** Synthetisches Foto: Lineal oben am Schaft (1 mm = 4 px ab x = 300), Spitze bei x = 848 → 13,7 cm. */
async function rulerPhoto(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 1000;
    const g = c.getContext('2d')!;
    g.fillStyle = '#20252c';
    g.fillRect(0, 0, 1600, 1000);
    g.fillStyle = '#b98d6f';
    g.fillRect(0, 0, 300, 1000);
    g.fillStyle = '#c49a7c';
    g.beginPath();
    g.roundRect(290, 468, 558, 124, 60);
    g.fill();
    g.fillStyle = '#f5f1e6';
    g.fillRect(290, 395, 880, 70);
    g.strokeStyle = '#222';
    g.lineWidth = 2;
    for (let mm = 0; mm <= 210; mm++) {
      const x = 300 + mm * 4;
      g.beginPath();
      g.moveTo(x, 465);
      g.lineTo(x, 465 - (mm % 10 === 0 ? 34 : 14));
      g.stroke();
    }
    return c.toDataURL('image/jpeg', 0.92).split(',')[1]!;
  });
  return Buffer.from(b64, 'base64');
}

test('Verifizierung komplett: Foto-Messung → einreichen → Moderation bestätigt → „verifiziert“', async ({ browser }) => {
  test.setTimeout(420_000);
  const suffix = Date.now().toString(36).slice(-5);
  // Moderation zuerst: Fotos werden für alle prüfberechtigten (altersbestätigten) Moderatoren verschlüsselt
  const mod = await ageVerifiedPerson(browser, 'PruefModE2E');
  const user = await ageVerifiedPerson(browser, `Mess${suffix}`);

  // Studio: Penislänge mit Foto messen (Kamera-Eingabe), Maßstab 0–100 mm, Punkte Ansatz und Spitze
  await user.getByRole('link', { name: 'Studio' }).first().click();
  await user.getByTestId('photo-measure-penisLength').scrollIntoViewIfNeeded();
  await user.getByTestId('photo-measure-penisLength').click();
  await user.getByTestId('photo-measure-dialog').waitFor();
  await user.getByTestId('pm-file-camera').setInputFiles({ name: 'messung.jpg', mimeType: 'image/jpeg', buffer: await rulerPhoto(user) });
  await user.getByTestId('pm-canvas').waitFor();
  // Erst messen, wenn die Zeichenfläche ihre Größe nicht mehr ändert (unter Last wächst der Dialog noch nach dem Laden)
  const stableBox = async () => {
    let prev = await user.getByTestId('pm-canvas').boundingBox();
    for (let i = 0; i < 40; i++) {
      await user.waitForTimeout(150);
      const cur = await user.getByTestId('pm-canvas').boundingBox();
      if (prev && cur && prev.x === cur.x && prev.y === cur.y && prev.width === cur.width && prev.height === cur.height) return cur;
      prev = cur;
    }
    return prev;
  };
  const screen = async () => {
    const box = (await stableBox())!;
    const s = Math.min(box.width / 1600, box.height / 1000);
    return (x: number, y: number) => ({ x: box.x + (box.width - 1600 * s) / 2 + x * s, y: box.y + (box.height - 1000 * s) / 2 + y * s });
  };
  const clickAt = async (x: number, y: number) => {
    const P = await screen();
    await user.mouse.click(P(x, y).x, P(x, y).y);
  };
  await clickAt(300, 440);
  await clickAt(700, 440);
  await user.getByTestId('pm-next').click();
  await clickAt(300, 465);
  await clickAt(848, 530);
  await user.getByTestId('pm-evaluate').click();
  await expect(user.getByTestId('pm-result-value')).toContainText('13,7');
  await user.getByTestId('pm-apply').click();
  await expect(user.getByTestId('photo-measure-dialog')).toHaveCount(0);

  // Ohne Neuladen (die Messung liegt nur im Arbeitsspeicher) zu „Meine Modellkarten“ → Verifizierung
  await user.getByRole('link', { name: 'Community' }).first().click();
  await user.getByTestId('community-tab-myCards').click();
  await expect(user.getByTestId('verification-section')).toBeVisible();
  const blockers = user.getByTestId('verification-blockers');
  if (await blockers.isVisible()) {
    await blockers.getByTestId('unlock-password').fill(PASSWORD);
    await blockers.getByTestId('unlock-submit').click();
    await expect(blockers).toHaveCount(0, { timeout: 60_000 });
  }
  await expect(user.getByTestId('verification-session')).toBeVisible();
  await user.locator('[data-testid^=verification-submit-]').first().click();
  await expect(user.getByTestId('verification-dialog')).toBeVisible();
  await user.getByTestId('verification-consent').check();
  await user.getByTestId('verification-confirm').click();
  await expect(user.locator('[data-testid^=verification-sub-]').first()).toHaveAttribute('data-status', 'pending', { timeout: 30_000 });

  // Moderation: Warteschlange → Foto wird im Browser entschlüsselt → bestätigen
  await mod.goto('/community/?view=moderation');
  await mod.getByTestId('mod-tabs').getByRole('radio', { name: /Verifizierung/ }).click();
  const unlock = mod.getByTestId('unlock-password');
  if (await unlock.first().isVisible().catch(() => false)) {
    await unlock.first().fill(PASSWORD);
    await mod.getByTestId('unlock-submit').first().click();
  }
  const queue = mod.getByTestId('mod-verification-queue');
  await expect(queue).toBeVisible({ timeout: 60_000 });
  await queue.getByRole('button').first().click();
  await expect(mod.getByTestId('mod-verification-photo')).toBeVisible({ timeout: 60_000 });
  await expect(mod.getByTestId('mod-verification-claimed')).toContainText('13,7');
  await mod.getByTestId('mod-verification-approve').click();

  // Nutzer: Wert gilt als verifiziert
  await user.getByTestId('community-tab-overview').click();
  await user.getByTestId('community-tab-myCards').click();
  await expect(user.getByTestId('verification-verified')).toContainText('13,7', { timeout: 30_000 });
});
