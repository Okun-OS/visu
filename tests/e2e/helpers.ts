import { expect, type Locator, type Page } from '@playwright/test';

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

/** Geburtsdatum für Tests: 1. Januar 1990 (Alter in Jahren = aktuelles Jahr − 1990, auch am 1. Januar). */
export const TEST_BIRTH = { day: '1', month: '1', year: '1990' } as const;
export const testAgeYears = () => String(new Date().getFullYear() - 1990);

/** Altersabfrage beim ersten Start: Geburtsdatum + Versicherung. */
export async function passAgeGate(page: Page): Promise<void> {
  await page.getByTestId('age-birth-day').fill(TEST_BIRTH.day);
  await page.getByTestId('age-birth-month').fill(TEST_BIRTH.month);
  await page.getByTestId('age-birth-year').fill(TEST_BIRTH.year);
  await page.getByTestId('age-checkbox').check();
  await page.getByTestId('age-confirm').click();
}

/** Registrierung: Geburtsdatum (falls nicht vorausgefüllt), Alter in Jahren und Versicherung. */
export async function fillAdultDeclaration(scope: Page | Locator): Promise<void> {
  const day = scope.getByTestId('register-birth-day');
  if ((await day.inputValue()) === '') {
    await day.fill(TEST_BIRTH.day);
    await scope.getByTestId('register-birth-month').fill(TEST_BIRTH.month);
    await scope.getByTestId('register-birth-year').fill(TEST_BIRTH.year);
  }
  await scope.getByTestId('register-age-years').fill(testAgeYears());
  await scope.getByTestId('register-consent-adult').check();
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
