import { expect, type Page } from '@playwright/test';

/** Setzt die Altersbestätigung vorab (für Tests, die nicht die Altersabfrage selbst prüfen). */
export async function confirmAgeBeforeLoad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem('visu-settings')) {
      localStorage.setItem(
        'visu-settings',
        JSON.stringify({ state: { unitSystem: 'metric', theme: 'dark', displayMode: 'realistic', showGrid: true, showDimensions: true, showCenterline: false, ageConfirmedAt: '2026-01-01T00:00:00.000Z' }, version: 1 }),
      );
    }
  });
}

export const lengthInput = (page: Page) => page.locator('[data-testid=field-length] input.input');

export async function setLength(page: Page, text: string): Promise<void> {
  const input = lengthInput(page);
  await input.click();
  await input.fill(text);
  await input.blur();
}

export async function summaryText(page: Page, id: string): Promise<string> {
  return (await page.getByTestId(id).textContent())?.trim() ?? '';
}

export async function saveDraftAs(page: Page, alias: string, preset?: string): Promise<void> {
  await page.getByRole('button', { name: 'Neu', exact: true }).click();
  if (preset) await page.getByTestId('preset-select').selectOption(preset);
  await page.getByTestId('alias-input').fill(alias);
  await page.getByTestId('btn-save').click();
  await expect(page.getByText(`„${alias}“ lokal gespeichert.`)).toBeVisible();
}
