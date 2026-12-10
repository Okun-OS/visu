/**
 * Umriss-Prüfung der Penislänge (ADR-0019, Ergänzung 0.17.0) gegen den echten Server mit Selbstauskunft
 * (`AGE_VERIFICATION=self`, `VISU_VERIFICATION=1`, Port siehe playwright.config.ts): Eine Person ohne echte
 * Altersbestätigung misst per Foto (synthetisches Testbild, kein echtes Foto), reicht „Als Umriss einreichen“ ein und
 * sieht vorher genau das Umrissbild, das gesendet wird. Die Moderation – ebenfalls ohne echte Altersbestätigung – sieht
 * nur den Umriss (nie ein Foto), hakt die drei Prüfpunkte ab und bestätigt. Danach: „verifiziert“, „per Umriss geprüft“.
 */
import { deflateSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_SELF_VERIFY_PORT } from '../../playwright.config';
import { syntheticPhoto } from '../fixtures/syntheticPenisPhoto';
import { confirmAgeBeforeLoad, fillAdultDeclaration } from './helpers';

const SERVER = `http://127.0.0.1:${API_SELF_VERIFY_PORT}`;
const PASSWORD = 'e2e-passwort-sehr-lang-42';

test.describe.configure({ mode: 'serial' });
test.setTimeout(420_000);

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

/** Konto mit Selbstauskunft (keine echte Altersbestätigung). */
async function person(browser: Browser, pseudonym: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await confirmAgeBeforeLoad(page);
  await enableOnline(page);
  await register(page, pseudonym);
  return page;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** RGBA → PNG (RGB, 8 Bit) – das synthetische Testbild als Datei für die Foto-Messung. */
function rgbPng(data: Uint8ClampedArray | Uint8Array, w: number, h: number): Buffer {
  const raw = Buffer.alloc(h * (1 + 3 * w));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) raw[y * (1 + 3 * w) + 1 + 3 * x + c] = data[(y * w + x) * 4 + c]!;
  const chunk = (type: string, body: Buffer) => {
    const td = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    let c = 0xffffffff;
    for (const b of td) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('Penislänge per Umriss: Selbstauskunft → „Als Umriss einreichen“ → Moderation ohne Altersbestätigung prüft nur den Umriss → „per Umriss geprüft“', async ({ browser }) => {
  const suffix = Date.now().toString(36).slice(-5);
  // Synthetisches Testbild (wie in der Machbarkeitsmatrix): mittlerer Hautton, blaues Tuch, Zollstock oben
  const photo = syntheticPhoto({ skin: 'medium', background: 'blue', width: 1280, height: 720, ppm: 4 });
  const W = photo.image.width;
  const H = photo.image.height;
  const [base, tip] = photo.measurement.points as [{ x: number; y: number }, { x: number; y: number }];
  const { a, b } = photo.measurement.scale;

  // Moderation zuerst: Umrisse werden für alle nicht gesperrten Moderationskonten verschlüsselt
  const mod = await person(browser, 'UmrissModE2E');
  const user = await person(browser, `Umriss${suffix}`);

  // Studio: Penislänge mit Foto messen – Marken A/B (0 und 100 mm), Ansatz (Nullpunkt) und Spitze
  await user.getByRole('link', { name: 'Studio' }).first().click();
  await user.getByTestId('photo-measure-penisLength').scrollIntoViewIfNeeded();
  await user.getByTestId('photo-measure-penisLength').click();
  await user.getByTestId('photo-measure-dialog').waitFor();
  await user.getByTestId('pm-file-camera').setInputFiles({ name: 'messung.png', mimeType: 'image/png', buffer: rgbPng(photo.image.data, W, H) });
  await user.getByTestId('pm-canvas').waitFor();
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
  const clickAt = async (p: { x: number; y: number }) => {
    const box = (await stableBox())!;
    const s = Math.min(box.width / W, box.height / H);
    await user.mouse.click(box.x + (box.width - W * s) / 2 + p.x * s, box.y + (box.height - H * s) / 2 + p.y * s);
  };
  await clickAt(a);
  await clickAt(b);
  await user.getByTestId('pm-next').click();
  await clickAt(base);
  await clickAt(tip);
  await user.getByTestId('pm-evaluate').click();
  // 145 mm laut Szene; Antippen auf dem verkleinerten Bild kann ±1 mm verschieben
  const value = (await user.getByTestId('pm-result-value').textContent())!.match(/14,[4-6]/)?.[0];
  expect(value).toBeTruthy();
  await user.getByTestId('pm-apply').click();
  await expect(user.getByTestId('photo-measure-dialog')).toHaveCount(0);

  // Community → Meine Modellkarten → Verifizierung: ohne echte Altersbestätigung nur „Als Umriss einreichen“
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
  await expect(user.locator('[data-testid^=verification-submit-]')).toHaveCount(0);
  await user.locator('[data-testid^=verification-silhouette-]').first().click();
  await expect(user.getByTestId('verification-dialog')).toBeVisible();
  // Vorschau = genau das gesendete Umrissbild; erst danach lässt sich absenden
  await expect(user.getByTestId('silhouette-preview')).toBeVisible({ timeout: 60_000 });
  await expect(user.getByTestId('silhouette-step')).toHaveAttribute('data-phase', 'ready');
  await expect(user.getByTestId('verification-dialog')).toContainText('nur der Umriss');
  await user.getByTestId('verification-consent').check();
  await user.getByTestId('verification-confirm').click();
  const sub = user.locator('[data-testid^=verification-sub-]').first();
  await expect(sub).toHaveAttribute('data-status', 'pending', { timeout: 30_000 });
  await expect(sub).toHaveAttribute('data-evidence', 'silhouette');

  // Moderation ohne echte Altersbestätigung: Warteschlange zeigt den Umriss, nie ein Foto
  await mod.goto('/community/?view=moderation');
  await mod.getByTestId('mod-tabs').getByRole('radio', { name: /Verifizierung/ }).click();
  const unlock = mod.getByTestId('unlock-password');
  if (await unlock.first().isVisible().catch(() => false)) {
    await unlock.first().fill(PASSWORD);
    await mod.getByTestId('unlock-submit').first().click();
  }
  await expect(mod.getByTestId('mod-verification-needs-age')).toBeVisible();
  const queue = mod.getByTestId('mod-verification-queue');
  await expect(queue.locator('[data-testid^=mod-verification-evidence-]')).toHaveCount(1, { timeout: 60_000 });
  await queue.getByRole('button', { name: /Umriss öffnen/ }).first().click();
  await expect(mod.getByTestId('mod-verification-silhouette')).toBeVisible({ timeout: 60_000 });
  await expect(mod.getByTestId('mod-verification-photo')).toHaveCount(0);
  await expect(mod.getByTestId('mod-verification-silhouette-invalid')).toHaveCount(0);
  await expect(mod.getByTestId('mod-verification-claimed')).toContainText(value!);
  const approve = mod.getByTestId('mod-verification-approve');
  await expect(approve).toBeDisabled();
  for (const k of ['scale', 'tip', 'shape']) await mod.getByTestId(`mod-silhouette-check-${k}`).check();
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(mod.getByTestId('mod-verification-review')).toHaveCount(0, { timeout: 30_000 });

  // Person: Wert ist „verifiziert“, Grundlage „per Umriss geprüft“
  await user.getByTestId('community-tab-overview').click();
  await user.getByTestId('community-tab-myCards').click();
  await expect(user.getByTestId('verification-verified')).toContainText(value!, { timeout: 30_000 });
  await expect(user.getByTestId('verification-basis-penisLength')).toHaveText('per Umriss geprüft');
});
