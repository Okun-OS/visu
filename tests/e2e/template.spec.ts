/**
 * Vorlagenmodus (ADR-0013) mit synthetischer Vorlage: Die Dateien werden im Test erzeugt und per
 * Netzwerk-Abfang ausgeliefert – im Repository liegt nie ein Vorlagenmodell.
 */
import { expect, test } from '@playwright/test';
// @ts-expect-error – reines JS-Modul des Build-Skripts
import { packTemplate } from '../../scripts/lib/template-io.mjs';
import { makeSyntheticTemplate } from '../fixtures/syntheticTemplate';
import { confirmAgeBeforeLoad, summaryText } from './helpers';

// Der Service Worker würde Anfragen am Netzwerk-Abfang vorbei stellen – hier blockieren.
test.use({ serviceWorkers: 'block' });

const synth = makeSyntheticTemplate({ rings: 120, segments: 48 });
const { manifest, bin } = packTemplate({
  positions: synth.mesh.positions,
  uvs: synth.mesh.uvs,
  indices: synth.mesh.indices,
  images: [],
  hints: synth.hints,
  variant: 'circumcised',
  license: {
    title: 'Synthetische Testvorlage',
    author: 'Visu-Tests',
    source: 'tests/fixtures/syntheticTemplate.ts',
    license: 'eigene Arbeit (Test)',
    acquired: '2026-12-09',
    allowsModification: true,
    allowsDistributionInApp: true,
    isScanOfRealPerson: false,
    adultContentAllowed: true,
  },
  source: { file: 'synthetic', sha256: '0' },
});

test('Vorlagenmodus: Schalter, Quellenangabe, Messwerte unverändert', async ({ page }) => {
  await page.route('**/assets/genital-template/template.json', (r) => r.fulfill({ json: manifest }));
  await page.route('**/assets/genital-template/template.bin', (r) =>
    r.fulfill({ body: Buffer.from(bin), contentType: 'application/octet-stream' }),
  );
  await confirmAgeBeforeLoad(page);
  await page.goto('/');
  await expect(page.getByTestId('measurement-summary')).toBeVisible();
  const before = await summaryText(page, 'sum-circ-mid');
  const box = page.getByTestId('template-model');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Synthetische Testvorlage');
  await expect(box).toContainText('Visu-Tests');
  const toggle = box.getByRole('switch', { name: 'Fotorealistische Vorlage verwenden' });
  await expect(toggle).toBeChecked();
  await expect(page.locator('[data-testid=viewer-stage] canvas')).toBeVisible();
  // Unbeschnitten passt nicht zur Vorlage → Hinweis, parametrisches Modell
  await page.getByRole('radio', { name: 'unbeschnitten' }).click();
  await expect(box).toContainText('passt nicht zum gewählten Beschneidungsstatus');
  await page.getByRole('radio', { name: 'beschnitten', exact: true }).click();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  expect(await summaryText(page, 'sum-circ-mid')).toBe(before);
  await expect(page.getByTestId('sum-length')).toHaveText('13,1 cm');
});

test('Ohne Vorlage: kein Schalter, parametrisches Modell', async ({ page }) => {
  await page.route('**/assets/genital-template/**', (r) => r.fulfill({ status: 404, body: '' }));
  await confirmAgeBeforeLoad(page);
  await page.goto('/');
  await expect(page.getByTestId('measurement-summary')).toBeVisible();
  await expect(page.getByTestId('template-model')).toHaveCount(0);
});
