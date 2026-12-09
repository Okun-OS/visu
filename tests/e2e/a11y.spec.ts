/**
 * Automatisierte Barrierefreiheitsprüfung (axe-core, WCAG 2.x A/AA) aller Hauptseiten.
 * Geprüft werden schwerwiegende und kritische Verstöße. Die 3D-Leinwand (role=img mit Label) ist enthalten.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Einblend-Animationen (Deckkraft) abwarten – sonst misst axe unter Last Zwischenstände der Kontraste. */
async function animationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getTiming().iterations ?? 1) === Infinity), undefined, { timeout: 10_000 });
}

const PAGES = ['/', '/compare/', '/statistics/', '/competitions/', '/library/', '/community/', '/settings/'];

for (const theme of ['dark', 'light'] as const) {
  for (const path of PAGES) {
    test(`a11y ${theme}: ${path}`, async ({ page }) => {
      await page.addInitScript((t) => {
        localStorage.setItem(
          'visu-settings',
          JSON.stringify({ state: { unitSystem: 'metric', theme: t, displayMode: 'realistic', showGrid: true, showDimensions: true, showCenterline: false, ageConfirmedAt: '2026-01-01T00:00:00.000Z' }, version: 1 }),
        );
      }, theme);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      await animationsSettled(page);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length}×) → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
}

test('a11y: Altersabfrage', async ({ page }) => {
  await page.goto('/');
  await animationsSettled(page);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

