import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { confirmAgeBeforeLoad, lengthInput, passAgeGate, saveDraftAs, setLength, summaryText } from './helpers';

test.describe('Erststart', () => {
  test('Altersabfrage blockiert den Inhalt bis zur Bestätigung @mobile', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Nur für Erwachsene' })).toBeVisible();
    await expect(page.getByTestId('age-confirm')).toBeDisabled();
    // Ohne Geburtsdatum reicht das Häkchen nicht; unmögliche Daten werden erklärt
    await page.getByTestId('age-checkbox').check();
    await expect(page.getByTestId('age-confirm')).toBeDisabled();
    await page.getByTestId('age-birth-day').fill('31');
    await page.getByTestId('age-birth-month').fill('2');
    await page.getByTestId('age-birth-year').fill('1990');
    await expect(page.getByTestId('age-birth-error')).toContainText('gibt es nicht');
    await expect(page.getByTestId('age-confirm')).toBeDisabled();
    await page.getByTestId('age-birth-day').fill('1');
    await page.getByTestId('age-birth-month').fill('1');
    await page.getByTestId('age-confirm').click();
    await expect(page.getByTestId('measurement-summary')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('measurement-summary')).toBeVisible();
    // Das Geburtsdatum bleibt nur lokal (für die Registrierung vorausgefüllt)
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('visu-settings') ?? '{}').state?.birthDate);
    expect(stored).toBe('1990-01-01');
  });

  test('Altersabfrage: unter 18 → Hinweis und 24 Stunden Sperre auf dem Gerät', async ({ page }) => {
    await page.goto('/');
    const year = String(new Date().getFullYear() - 15);
    await page.getByTestId('age-birth-day').fill('1');
    await page.getByTestId('age-birth-month').fill('1');
    await page.getByTestId('age-birth-year').fill(year);
    await page.getByTestId('age-checkbox').check();
    await page.getByTestId('age-confirm').click();
    await expect(page.getByTestId('age-minor')).toBeVisible();
    await expect(page.getByTestId('measurement-summary')).toHaveCount(0);
    // Neu laden hilft nicht – kein schnelles Umtippen
    await page.reload();
    await expect(page.getByTestId('age-minor')).toBeVisible();
    await expect(page.getByTestId('age-birth-day')).toHaveCount(0);
  });
});

test.describe('Studio', () => {
  test.beforeEach(async ({ page }) => {
    await confirmAgeBeforeLoad(page);
    await page.goto('/');
    await expect(page.getByTestId('measurement-summary')).toBeVisible();
  });

  test('3D-Viewer rendert mit Maßbeschriftung @mobile', async ({ page }) => {
    await expect(page.locator('[data-testid=viewer-stage] canvas')).toBeVisible();
    await expect(page.getByTestId('dim-length')).toContainText('13,1 cm');
  });

  test('Einheitenwechsel ändert die physische Größe nicht (Roundtrip cm ↔ inch)', async ({ page }) => {
    await setLength(page, '14,5');
    await expect(page.getByTestId('sum-length')).toHaveText('14,5 cm');
    await page.getByRole('radio', { name: 'inch' }).click();
    await expect(page.getByTestId('sum-length')).toHaveText('5,71 in');
    await expect(lengthInput(page)).toHaveValue('5,709');
    await page.getByRole('radio', { name: 'cm' }).click();
    await expect(page.getByTestId('sum-length')).toHaveText('14,5 cm');
    await expect(lengthInput(page)).toHaveValue('14,5');
  });

  test('Ungültige und widersprüchliche Eingaben werden verständlich behandelt', async ({ page }) => {
    const input = lengthInput(page);
    await input.click();
    await input.fill('abc');
    await expect(page.getByText('Keine gültige Zahl (Beispiel: 13,5).')).toBeVisible();
    await input.fill('-5');
    await expect(page.getByText('Länge: Wert muss größer als 0 sein').first()).toBeVisible();
    await expect(page.getByTestId('btn-save')).toBeDisabled();
    await input.fill('30');
    await expect(page.getByText(/außerhalb des dokumentierten Plausibilitätsbereichs/).first()).toBeVisible();
    await expect(page.getByTestId('btn-save')).toBeEnabled();
  });

  test('Kamerawechsel verändert die Messdaten nicht; Tasten 1–4 wechseln die Ansicht', async ({ page }) => {
    const before = await Promise.all(['sum-length', 'sum-chord', 'sum-arc', 'sum-volume', 'sum-circ-mid'].map((id) => summaryText(page, id)));
    for (const name of ['Front', 'Oben', 'Frei', 'Seite']) {
      await page.getByRole('radio', { name, exact: true }).click();
      const after = await Promise.all(['sum-length', 'sum-chord', 'sum-arc', 'sum-volume', 'sum-circ-mid'].map((id) => summaryText(page, id)));
      expect(after).toEqual(before);
    }
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('2');
    await expect(page.getByRole('radio', { name: 'Front', exact: true })).toHaveAttribute('aria-checked', 'true');
  });

  test('Undo/Redo und Annahmen werden angezeigt', async ({ page }) => {
    await setLength(page, '15');
    await expect(page.getByTestId('sum-length')).toHaveText('15,0 cm');
    await page.getByRole('button', { name: 'Rückgängig' }).first().click();
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
    await page.getByRole('button', { name: 'Wiederholen' }).first().click();
    await expect(page.getByTestId('sum-length')).toHaveText('15,0 cm');
    await expect(page.getByTestId('assumptions')).toContainText('Umfang Basis');
  });

  test('Profil bleibt nach Reload erhalten und ist in der Library @mobile', async ({ page }) => {
    await saveDraftAs(page, 'E2E-Profil', 'ref-veale-erect');
    await page.reload();
    await expect(page.getByTestId('alias-input')).toHaveValue('E2E-Profil');
    await page.goto('/library/');
    await expect(page.getByTestId('profile-table')).toContainText('E2E-Profil');
    await expect(page.getByTestId('profile-table')).toContainText('13,1 cm');
  });

  test('WebGL-Ausfall zeigt numerische Tabelle statt 3D', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await confirmAgeBeforeLoad(page);
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...a: unknown[]) => unknown;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          if (type.startsWith('webgl')) return null; // WebGL nicht verfügbar simulieren
          return orig.call(this, type, ...rest);
        },
      });
    });
    await page.goto('/');
    await expect(page.getByTestId('webgl-fallback')).toBeVisible();
    await expect(page.getByTestId('webgl-fallback')).toContainText('3D-Darstellung nicht verfügbar');
    await expect(page.getByTestId('webgl-fallback').getByTestId('sum-length')).toHaveText('13,1 cm');
    await context.close();
  });

  test('Breite als Durchmesser: Eingabe wird exakt in den Umfang umgerechnet', async ({ page }) => {
    await page.getByTestId('girth-mode').getByRole('radio', { name: 'Durchmesser' }).click();
    const mid = page.locator('[data-testid=field-circumferenceMidMm]');
    await expect(mid.locator('.field-label')).toContainText('Durchmesser Schaftmitte');
    const input = mid.locator('input.input');
    await input.click();
    await input.fill('4');
    await input.blur();
    // 4 cm Durchmesser → Umfang 4 · π = 12,566 cm
    await expect(page.getByTestId('sum-circ-mid')).toHaveText('12,6 cm');
    await page.getByTestId('girth-mode').getByRole('radio', { name: 'Umfang' }).click();
    await expect(input).toHaveValue('12,57');
  });

  test('Größenvergleich: Alltagsgegenstände neben dem Modell, Messwerte unverändert', async ({ page }) => {
    await page.getByTestId('section-objects').locator('summary').click();
    const picker = page.getByTestId('studio-reference-picker');
    await picker.getByLabel('Tennisball', { exact: true }).check();
    await picker.getByLabel('Bank-/Ausweiskarte').check();
    await expect(page.locator('.dim-label.ref', { hasText: 'Tennisball' })).toBeVisible();
    await expect(page.locator('.dim-label.ref', { hasText: 'Bank-/Ausweiskarte' })).toBeVisible();
    await expect(picker.getByRole('button', { name: 'Anordnung zurücksetzen' })).toBeVisible();
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
  });

  test('Formregler (Kranz, Unterseite, Venen) ändern keine Messwerte', async ({ page }) => {
    const before = await summaryText(page, 'sum-circ-mid');
    for (const label of ['Ausprägung des Eichelkranzes', 'Wulst der Unterseite', 'Venenzeichnung']) {
      const field = page.locator('.field', { has: page.locator('label.field-label', { hasText: label }) }).locator('input.input');
      await field.click();
      await field.fill('90');
      await field.blur();
    }
    expect(await summaryText(page, 'sum-circ-mid')).toBe(before);
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
  });
});

test.describe('Module', () => {
  test.beforeEach(async ({ page }) => {
    await confirmAgeBeforeLoad(page);
    await page.goto('/');
    await expect(page.getByTestId('measurement-summary')).toBeVisible();
  });

  test('Vergleich: Differenzen und Protokollwarnungen', async ({ page }) => {
    // Langer Ablauf über drei Seiten mit Software-WebGL: großzügigere Zeitgrenze
    test.slow();
    await saveDraftAs(page, 'Klinisch', 'ref-veale-erect');
    await saveDraftAs(page, 'Selbst', 'ref-herbenick-erect');
    await page.goto('/library/');
    const boxes = page.locator('[data-testid=profile-table] tbody input[type=checkbox]');
    await expect(boxes).toHaveCount(2);
    for (const cb of await boxes.all()) await cb.check();
    await page.getByRole('button', { name: 'Vergleichen' }).click();
    await expect(page).toHaveURL(/compare/);
    const table = page.getByTestId('diff-table');
    await expect(table).toContainText('Klinisch');
    await expect(table).toContainText('Selbst');
    await page.getByLabel('Basis für Differenzen').selectOption({ label: 'Klinisch' });
    await expect(table).toContainText('+1,0 cm (+7,9 %)');
    await expect(page.getByTestId('protocol-warnings')).toContainText('Längenbezug');
  });

  test('Beispielpersonen: Rücken an Rücken mit „reicht bis“, Spitze an Spitze mit Handbreiten', async ({ page }) => {
    test.slow();
    await page.goto('/library/');
    const card = page.getByTestId('examples-card');
    await expect(card.locator('li')).toHaveCount(10);
    await card.getByRole('button', { name: /Sehr groß \+ klein vs\. sehr klein \+ groß/ }).click();
    await expect(page).toHaveURL(/compare/);
    // Ganzer Körper, Rücken an Rücken: Auswertung aus den angepassten Körpern
    const reach = page.getByTestId('reach-list');
    await expect(reach).toContainText('40,0 cm kleiner', { timeout: 60_000 });
    await expect(reach).toContainText('Scheitel von Beispiel: sehr klein (160 cm)');
    await expect(reach).toContainText('der Körpergröße');
    await expect(page.getByTestId('person-label')).toHaveCount(2);
    // Zoom auf das Becken: Namensschilder über den Köpfen werden ausgeblendet, zurück zeigt sie wieder
    await page.getByRole('radio', { name: 'Becken (Zoom)' }).click();
    await expect(page.getByTestId('person-label')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Ganzer Körper' }).nth(1).click();
    await expect(page.getByTestId('person-label')).toHaveCount(2);
    // Messwerte der Modelle unverändert (Tabelle)
    const table = page.getByTestId('diff-table');
    await expect(table).toContainText('10,6 cm');
    await expect(table).toContainText('15,6 cm');
    // Nur Modelle, Spitze an Spitze, Frauenhand
    await page.getByRole('radio', { name: 'Nur Modelle' }).click();
    await page.getByTestId('arrangement').selectOption('tipToTip');
    await page.getByRole('radio', { name: 'Frau Ø' }).click();
    const hands = page.getByTestId('hands-card');
    await expect(hands).toContainText('1,36 Handbreiten (1 volle + 2,8 cm)');
    await expect(hands).toContainText('1,99 Handbreiten (1 volle + 7,8 cm)');
    await expect(hands).toContainText('ANSUR II');
    await expect(page.getByTestId('hand-band-label').first()).toBeVisible();
  });

  test('Vergleich: viele Personen, Reihenfolge, Füße und Vergleich in Worten', async ({ page }) => {
    test.slow();
    await page.goto('/compare/');
    await page.getByTestId('compare-examples').locator('summary').click();
    await page.getByTestId('examples-add-all').click();
    await expect(page.getByTestId('person-count')).toContainText('11');
    // Vergleich in Worten: sachlich mit Zahlen, verspielt umschaltbar
    const card = page.getByTestId('commentary-card');
    await expect(card).toBeVisible();
    await card.getByTestId('commentary-tone').getByRole('radio', { name: 'Sachlich' }).click();
    await expect(card.getByTestId('commentary-line')).toHaveCount(8);
    await card.getByTestId('commentary-more').click();
    await expect(card).toContainText(/größer als/);
    await expect(card).not.toContainText(/^\s*\(Entwurf\)/);
    await expect(card).toContainText('Neue Person (Entwurf)');
    await card.getByTestId('commentary-tone').getByRole('radio', { name: 'Verspielt' }).click();
    await expect(card.getByTestId('commentary-line').first()).toContainText(/\d/);
    // Ganzer Körper: Reihe nach Körpergröße ordnen, ◀ ▶ verschieben
    await page.getByRole('radio', { name: 'Ganzer Körper' }).first().click();
    await expect(page.getByTestId('person-label')).toHaveCount(11, { timeout: 60_000 });
    await page.getByTestId('order-height').click();
    const list = page.getByTestId('person-list').locator('li');
    await expect(list.first()).toContainText('160 cm');
    const first = (await list.first().textContent()) ?? '';
    await list.first().getByRole('button', { name: /rechts/ }).click();
    await expect(list.nth(1)).toHaveText(first);
    // Füße: Fußlängen (Beispielpersonen: konstruierte Werte) und Unterschiede
    await page.getByTestId('scene-feet').click();
    const feet = page.getByTestId('feet-card');
    await expect(feet).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('feet-table')).toContainText('30,8 cm');
    await expect(page.getByTestId('feet-table')).toContainText('24,6 cm');
    // Standard: aufrecht in einer Reihe; Draufsicht im Raster umschaltbar
    await expect(page.getByTestId('feet-upright')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('foot-label')).toHaveCount(11);
    // Sohle an Sohle: Basis und zweite Person von der Seite, Unterschied der Zehenspitzen markiert
    await page.getByTestId('feet-soles').click();
    await expect(page.getByTestId('foot-label')).toHaveCount(2);
    await expect(page.getByTestId('soles-diff')).toContainText('Δ');
    await page.getByTestId('feet-grid').click();
    await expect(page.getByTestId('foot-label')).toHaveCount(11);
    await expect(page.getByTestId('feet-table')).toContainText('30,8 cm');
  });

  test('Vergleich: Frauen zum Größenvergleich (mit langen Haaren), Rücken an Rücken', async ({ page }) => {
    test.slow();
    await page.goto('/compare/');
    await page.getByTestId('compare-bodyrefs').locator('summary').click();
    await page.getByLabel('Frau Ø (167,1 cm)').check();
    await page.getByTestId('scene-people').click();
    await expect(page.getByTestId('person-label')).toHaveCount(2, { timeout: 60_000 });
    await expect(page.getByTestId('person-label').filter({ hasText: 'Frau Ø' })).toBeVisible();
    await page.getByTestId('arrangement').selectOption('backToBack');
    await expect(page.getByTestId('reach-list')).toContainText('Frau Ø', { timeout: 30_000 });
    // Nur Modelle: Frauen ohne Modell werden nicht gezeigt, mit Hinweis
    await page.getByTestId('scene-models').click();
    await expect(page.getByTestId('bodyref-models-note')).toContainText('Frau Ø');
  });

  test('Vergleich: aufrecht am Boden, schlaff/erigiert, Überblenden, Querschnitt, Ratemodus', async ({ page }) => {
    test.slow();
    await page.goto('/library/');
    await page.getByTestId('examples-card').getByRole('button', { name: /Gleiche Größe \(180 cm\)/ }).click();
    await expect(page).toHaveURL(/compare/);
    await page.getByRole('radio', { name: 'Nur Modelle' }).click();
    await page.getByTestId('arrangement').selectOption('upright');
    const table = page.getByTestId('diff-table');
    await expect(table).toContainText('10,6 cm');
    await expect(table).toContainText('15,6 cm');
    // Schlaff: Maße aus dem zweiten Zustand (Veale 2015 schlaff ± 1,5 SD), nicht abgeleitet
    await page.getByRole('radio', { name: 'Schlaff' }).click();
    await expect(table).toContainText('6,8 cm');
    await expect(table).toContainText('11,5 cm');
    await page.getByRole('radio', { name: 'Wie gespeichert' }).click();
    await expect(table).toContainText('15,6 cm');
    // Zustand je Modell über die Datenleiste; Maßband ein- und ausblendbar
    const strip = page.getByTestId('model-strip');
    await expect(strip.locator('.model-card')).toHaveCount(2);
    await strip.locator('.model-card').first().getByRole('button', { name: 'Schlaff' }).click();
    await expect(strip.locator('.model-card').first()).toContainText('6,8 cm');
    await expect(strip.locator('.model-card').nth(1)).toContainText('15,6 cm');
    await page.getByLabel('Maßband anlegen').check();
    await expect(page.getByTestId('tape-label').first()).toBeVisible();
    await page.getByLabel('Maßband anlegen').uncheck();
    await expect(page.getByTestId('tape-label')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Wie gespeichert' }).click();
    // Überblenden
    await page.getByTestId('arrangement').selectOption('blend');
    await expect(page.getByTestId('blend-info')).toContainText('Zwischenform 50 % A / 50 % B');
    // Querschnitt-Scheiben
    await page.getByTestId('arrangement').selectOption('sections');
    await expect(page.getByTestId('sections-card')).toContainText('10,0 cm');
    await expect(page.getByTestId('sections-card')).toContainText('13,3 cm');
    // Ratemodus: Namen, Maße und Tabelle verborgen bis zum Aufdecken
    await page.getByTestId('arrangement').selectOption('upright');
    await page.getByLabel('Ratemodus (anonym)').check();
    await expect(page.getByTestId('blind-note')).toBeVisible();
    await expect(table).toHaveCount(0);
    await page.getByTestId('blind-reveal').click();
    await expect(table).toContainText('15,6 cm');
  });

  test('Studio: zweiter Zustand (schlaff) eingeben und verlustfrei umschalten', async ({ page }) => {
    await page.getByTestId('add-other-state').click();
    const other = page.locator('[data-testid=field-other-length] input.input');
    await other.click();
    await other.fill('9');
    await other.blur();
    const before = await lengthInput(page).inputValue();
    await page.getByTestId('swap-state').click();
    await expect(lengthInput(page)).toHaveValue('9');
    await page.getByTestId('swap-state').click();
    await expect(lengthInput(page)).toHaveValue(before);
  });

  test('Statistik: Einordnung nur bei passendem Protokoll, Quellen sichtbar', async ({ page }) => {
    await page.getByTestId('preset-select').selectOption('ref-veale-erect');
    await page.goto('/statistics/');
    await expect(page.getByTestId('fraction-veale2015-erect-length')).toHaveText('50,0 %');
    await expect(page.getByText('BJU International. 2015;115(6):978–986.').first()).toBeVisible();
    await expect(page.getByText('Nicht vergleichbar (anderer Zustand)')).toBeVisible();
    await expect(page.getByTestId('sim-summary')).toContainText('5000');
  });

  test('Wettbewerb: anlegen, teilnehmen, Rangliste, Rückzug @mobile', async ({ page }) => {
    await page.goto('/competitions/');
    await page.getByTestId('btn-new-competition').click();
    await page.getByTestId('competition-title').fill('E2E-Wettbewerb');
    await page.getByTestId('competition-adults').check();
    await page.getByTestId('competition-save').click();
    await page.getByTestId('btn-join').click();
    await page.getByRole('radio', { name: 'Wert eingeben' }).click();
    await page.getByTestId('join-value').fill('14,2');
    await page.getByTestId('join-pseudonym').fill('Nordlicht');
    await page.getByTestId('join-consent').check();
    await page.getByTestId('join-submit').click();
    await page.getByTestId('btn-join').click();
    await page.getByRole('radio', { name: 'Wert eingeben' }).click();
    await page.getByTestId('join-value').fill('15');
    await page.getByTestId('join-pseudonym').fill('Südwind');
    await page.getByTestId('join-consent').check();
    await page.getByTestId('join-submit').click();
    const rows = page.locator('[data-testid=ranking-table] tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Südwind');
    await expect(rows.first()).toContainText('Selbstauskunft · unverifiziert');
    await page.getByRole('button', { name: 'Südwind zurückziehen' }).click();
    await page.getByTestId('confirm-withdraw').click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Nordlicht');
    await expect(rows.first().locator('td').first()).toHaveText('1');
  });

  test('Verschlüsselter Export, Löschen aller Daten und Import', async ({ page }) => {
    await saveDraftAs(page, 'Sicherung', 'ref-veale-erect');
    await page.goto('/settings/');
    await page.getByTestId('btn-export').click();
    await page.getByLabel('Passwort', { exact: true }).fill('e2e-geheimes-passwort');
    await page.getByLabel('Wiederholen').fill('e2e-geheimes-passwort');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export-confirm').click()]);
    const file = await download.path();
    const text = await readFile(file, 'utf8');
    expect(text).toContain('visu-encrypted');
    expect(text).not.toContain('Sicherung');

    await page.getByTestId('btn-delete-all').click();
    await page.getByTestId('delete-confirm-input').fill('LÖSCHEN');
    await page.getByTestId('btn-delete-confirm').click();
    // Altersbestätigung wurde mit gelöscht → Altersabfrage erscheint sofort
    await expect(page.getByRole('heading', { name: 'Nur für Erwachsene' })).toBeVisible();
    await passAgeGate(page);
    await expect(page.getByTestId('storage-counts')).toContainText('0');

    await page.getByTestId('import-file').setInputFiles(file);
    await page.getByLabel('Passwort', { exact: true }).fill('e2e-geheimes-passwort');
    await page.getByRole('button', { name: 'Entschlüsseln und importieren' }).click();
    await expect(page.getByTestId('import-report')).toContainText('1');
    await page.goto('/library/');
    await expect(page.getByTestId('profile-table')).toContainText('Sicherung');
  });

  test('Kalibrierung: 1:1 nur gültig kalibriert, ungültig nach Zoom-/DPR-Wechsel', async ({ page, context }) => {
    await expect(page.getByTestId('btn-one-to-one')).toBeDisabled();
    await page.goto('/settings/');
    await page.getByTestId('calib-save').click();
    // Erst nach dem Speichern (IndexedDB) die Seite wechseln – sonst bricht die Navigation das Schreiben ab
    await expect(page.getByText('Kalibrierung gespeichert.', { exact: false })).toBeVisible();
    await page.goto('/');
    await expect(page.getByTestId('btn-one-to-one')).toBeEnabled();
    await page.getByTestId('btn-one-to-one').click();
    await expect(page.getByText(/1:1 · kalibriert/)).toBeVisible();
    // Simulierter Browser-Zoom: anderes Pixelverhältnis
    await context.addInitScript(() => Object.defineProperty(window, 'devicePixelRatio', { get: () => 1.75 }));
    const p2 = await context.newPage();
    await p2.goto('/');
    await expect(p2.getByTestId('btn-one-to-one')).toBeDisabled();
    await expect(p2.getByText(/Kalibrierung ungültig/)).toBeVisible();
  });

  test('Studio ganze Person: realistischer Körper exakt auf eingegebene Größe skaliert, Füße und Hüfthöhe', async ({ page }) => {
    await page.getByRole('radio', { name: 'Ganzer Körper' }).click();
    await expect(page.getByTestId('body-height')).toHaveText('178,0 cm');
    await expect(page.getByRole('img', { name: 'Realistischer synthetischer Körper mit Modell' })).toBeVisible();
    const height = page.locator('[data-testid=field-height] input.input');
    await height.click();
    await height.fill('191,5');
    await height.blur();
    await expect(page.getByTestId('body-height')).toHaveText('191,5 cm');
    const foot = page.locator('[data-testid=field-foot-length] input.input');
    await foot.click();
    await foot.fill('27,5');
    await foot.blur();
    await expect(page.getByTestId('body-foot')).toContainText('27,5 cm');
    await expect(page.getByTestId('shoe-from-foot')).toContainText('EU 43,5');
    const hip = page.locator('[data-testid=field-hip-height] input.input');
    await hip.click();
    await hip.fill('101');
    await hip.blur();
    await expect(page.getByTestId('body-hip-height')).toHaveText('101,0 cm');
    await expect(page.getByTestId('fit-notes')).toHaveCount(0);
  });

  test('Studio: Personen anlegen, wechseln, ungespeicherte Änderungen werden nicht still verworfen', async ({ page }) => {
    // Jeder Wechsel baut Körper und Modell neu auf; mit Software-WebGL dauern die ersten Bilder danach einige Sekunden.
    test.setTimeout(120_000);
    await saveDraftAs(page, 'Person A');
    await page.getByTestId('person-new').click();
    await page.getByTestId('alias-input').fill('Person B');
    await setLength(page, '15');
    await page.getByTestId('btn-save').click();
    await expect(page.getByText('„Person B“ lokal gespeichert.')).toBeVisible();
    await expect(page.getByTestId('person-chip')).toHaveCount(2);
    await page.getByTestId('person-chip').filter({ hasText: 'Person A' }).click();
    await expect(page.getByTestId('alias-input')).toHaveValue('Person A');
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
    // Änderung ohne Speichern → Nachfrage beim Wechsel
    await setLength(page, '14');
    await page.getByTestId('person-chip').filter({ hasText: 'Person B' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByTestId('switch-save').click();
    await expect(page.getByTestId('alias-input')).toHaveValue('Person B');
    await page.getByTestId('person-chip').filter({ hasText: 'Person A' }).click({ timeout: 60_000 });
    await expect(page.getByTestId('sum-length')).toHaveText('14,0 cm');
  });

  test('Frühere Body-Seite führt ins Studio (Ganzkörperansicht)', async ({ page }) => {
    await page.goto('/body/');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('radio', { name: 'Ganzer Körper' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('section-legs-feet')).toBeVisible();
  });

  test('Studio: Körperkontext und Hodensack sind schaltbar', async ({ page }) => {
    await expect(page.getByTestId('btn-body-context')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('btn-body-context').click();
    await expect(page.getByTestId('btn-body-context')).toHaveAttribute('aria-pressed', 'false');
    const toggle = page.getByLabel('Hodensack anzeigen (Darstellung)');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(page.getByText('Hängegrad')).toHaveCount(0);
    // Messwerte bleiben unverändert
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
  });

  test('Studio: Körperdaten ändern keine Genitalmaße', async ({ page }) => {
    const before = await summaryText(page, 'sum-length');
    await page.getByRole('radio', { name: 'kräftig' }).click();
    await expect(page.getByText('Darstellungsannahmen')).toBeVisible();
    await page.reload();
    expect(await summaryText(page, 'sum-length')).toBe(before);
  });

  test('Sprache: Englisch und Französisch – Texte und Zahlenformat wechseln, Messwerte nicht', async ({ page }) => {
    await page.goto('/settings/');
    await page.getByTestId('settings-language').getByRole('radio', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Measurement overview' })).toBeVisible();
    await expect(page.getByTestId('sum-length')).toHaveText('13.1 cm');
    await expect(page.getByTestId('section-shaft').locator('summary')).toHaveText('Shaft');
    await page.getByTestId('language-select').selectOption('fr');
    await expect(page.getByRole('heading', { name: 'Aperçu des mesures' })).toBeVisible();
    await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.getByTestId('language-select').selectOption('de');
    await expect(page.getByRole('heading', { name: 'Messübersicht' })).toBeVisible();
  });

  test('Tastaturbedienung: Navigation per Tab erreichbar', async ({ page }) => {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Studio' }).first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Compare' }).first()).toBeFocused();
    await page.keyboard.press('Enter');
    // Unter Last (parallele Tests, Software-WebGL) kann der Seitenwechsel länger dauern
    await expect(page).toHaveURL(/\/compare\/$/, { timeout: 15_000 });
  });
});

test.describe('Vergleich: Animationen (Bewegung reduziert – Endzustände)', () => {
  test.beforeEach(async ({ page }) => {
    await confirmAgeBeforeLoad(page);
    // Endzustände sofort (prefers-reduced-motion): prüft Werte und Bedienung, nicht die Bewegung
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/library/');
    await page.getByTestId('examples-card').getByRole('button', { name: /Sehr groß \+ klein vs\. sehr klein \+ groß/ }).click();
    await expect(page).toHaveURL(/compare/);
    await expect(page.getByTestId('person-label')).toHaveCount(2, { timeout: 60_000 });
  });

  test('Szenen per Knopf: Messlatte, Wachsen, Reichhöhe, Rücken an Rücken mit Hand, Begegnung, Stopp', async ({ page }) => {
    test.slow();
    const status = page.getByTestId('anim-status');
    await expect(page.getByTestId('anim-group')).toContainText('Bewegung reduzieren');
    const play = async (scene: string) => {
      await page.getByTestId('anim-scene').selectOption(scene);
      await page.getByTestId('anim-play').click();
      await expect(status).toContainText('fertig', { timeout: 30_000 });
    };
    await play('measure');
    await expect(page.getByTestId('person-label')).toHaveCount(0);
    await expect(page.getByTestId('measure-label')).toHaveCount(2);
    await expect(page.getByTestId('measure-label').filter({ hasText: '200,0 cm' })).toHaveCount(1);
    await expect(page.getByTestId('measure-label').filter({ hasText: '160,0 cm' })).toHaveCount(1);
    await play('grow');
    await expect(page.getByTestId('grow-label').filter({ hasText: '200,0 cm' })).toHaveCount(1);
    await play('reach');
    await expect(page.getByTestId('reach-mark-label')).toHaveCount(2);
    await play('backToBack');
    await expect(page.getByTestId('hand-diff-label')).toContainText('Δ 40,0 cm');
    await play('encounter');
    await expect(page.getByTestId('gaze-label').filter({ hasText: 'nach oben' })).toHaveCount(1);
    await expect(page.getByTestId('gaze-label').filter({ hasText: 'nach unten' })).toHaveCount(1);
    await page.getByTestId('anim-stop').click();
    await expect(status).toHaveText('');
    await expect(page.getByTestId('person-label')).toHaveCount(2);
    // Werte bleiben exakt
    await expect(page.getByTestId('reach-list')).toContainText('40,0 cm kleiner');
    // Tür: nur mit Zimmertür und nebeneinander
    await page.getByTestId('anim-scene').selectOption('door');
    await expect(page.getByTestId('anim-play')).toBeDisabled();
    await expect(page.getByTestId('anim-group')).toContainText('Zimmertür');
    await page.getByTestId('arrangement').selectOption('sideBySide');
    await page.getByTestId('room-ref-door').check();
    await expect(page.getByTestId('anim-play')).toBeEnabled();
    await page.getByTestId('anim-play').click();
    await expect(status).toContainText('fertig', { timeout: 30_000 });
    await page.getByTestId('anim-stop').click();
  });

  test('Bühne, Ego-Perspektive, Was wäre wenn, Fotobox und Show', async ({ page }) => {
    test.slow();
    await page.getByTestId('arrangement').selectOption('sideBySide');
    await page.getByTestId('stage-group').locator('summary').click();
    await page.getByTestId('height-lines').check();
    await expect(page.getByTestId('height-line-label')).toHaveCount(8);
    await page.getByTestId('height-lines').uncheck();
    await expect(page.getByTestId('height-line-label')).toHaveCount(0);
    await page.getByTestId('overlay-people').check();
    await expect(page.getByTestId('person-label')).toHaveCount(2);
    await page.getByTestId('overlay-people').uncheck();
    await page.getByTestId('turntable').check();
    await page.getByTestId('turntable').uncheck();
    await page.getByTestId('sun').check();
    await expect(page.getByTestId('sun')).toBeChecked();
    await page.getByTestId('sun').uncheck();
    // Ego-Perspektive: Augenhöhe und Blickwinkel zu den anderen
    await page.getByTestId('ego-group').locator('summary').click();
    await page.getByTestId('ego-person').selectOption({ index: 1 });
    await expect(page.getByTestId('ego-info')).toContainText('Augenhöhe');
    await expect(page.getByTestId('ego-info')).toContainText('°');
    await expect(page.getByTestId('ego-angle-label')).toHaveCount(1);
    await page.getByTestId('ego-exit').click();
    await expect(page.getByTestId('ego-info')).toHaveCount(0);
    await expect(page.getByTestId('person-label')).toHaveCount(2);
    // Was wäre wenn: vorübergehend größer, gekennzeichnet, zurücksetzbar
    await page.getByTestId('whatif-group').locator('summary').click();
    const slider = page.locator('input[data-testid^="whatif-example"]').first();
    await slider.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('whatif-active')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('person-label').filter({ hasText: 'was wäre wenn' })).toHaveCount(1, { timeout: 60_000 });
    await page.getByTestId('whatif-reset').click();
    await expect(page.getByTestId('whatif-active')).toHaveCount(0);
    await expect(page.getByTestId('person-label').filter({ hasText: 'was wäre wenn' })).toHaveCount(0, { timeout: 60_000 });
    // Fotobox: speichert ein Bild (ohne Countdown bei reduzierter Bewegung)
    await page.getByTestId('photo-group').locator('summary').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('photo-box').click();
    expect((await download).suggestedFilename()).toMatch(/^visu-.*\.png$/);
    // Show: Kapitel bis zur Ergebnistafel, beenden jederzeit
    await page.getByTestId('show-start').click();
    await expect(page.getByTestId('show-title')).toBeVisible();
    await expect(page.getByTestId('show-board')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('show-board')).toContainText('200,0 cm');
    await expect(page.getByTestId('show-board')).toContainText('40,0 cm kleiner als die größte Person');
    await expect(page.getByTestId('show-prompt')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('show-close').click();
    await expect(page.getByTestId('show-board')).toHaveCount(0);
    await expect(page.getByTestId('show-start')).toBeVisible();
  });
});

test.describe('Offline (PWA)', () => {
  test('App lädt nach Installation des Service Workers auch offline', async ({ page, context }) => {
    await confirmAgeBeforeLoad(page);
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Seite erneut laden, damit sie vom Service Worker kontrolliert wird
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('measurement-summary')).toBeVisible();
    await page.goto('/statistics/');
    await expect(page.getByRole('heading', { name: 'Statistics Lab' })).toBeVisible();
    await context.setOffline(false);
  });
});
