// @vitest-environment jsdom
/**
 * Rauchtest der Karte „Proportionen und Einordnung“: Sätze je Messgröße, Skalen dekorativ, Tabelle als Alternative,
 * Einordnung der Körpergröße und Sprache aus den Einstellungen.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BodyInsightsCard, type InsightPerson } from '@/components/compare/BodyInsightsCard';
import { heightPlacement } from '@/domain/statistics/population';
import { useSettings } from '@/state/settings';

const ALL = { inseam: true, hipHeight: true, shoulderWidth: true, hipWidth: true, footLength: true };
const body = (h: number, inseam: number) => ({ heightMm: h, legLengthMm: h * inseam, hipHeightMm: h * 0.513, shoulderWidthMm: h * 0.237, hipWidthMm: h * 0.197, footLengthMm: h * 0.154 });

const persons: InsightPerson[] = [
  { id: 'k', alias: 'Kai', color: '#3366cc', sex: 'male', body: body(1860, 0.4913), entered: ALL, placement: heightPlacement('male', 1860) },
  { id: 'b', alias: 'Ben', color: '#cc6633', sex: 'male', body: body(1740, 0.4791), entered: { ...ALL, inseam: false }, placement: null },
  { id: 'bodyref:female-mean', alias: 'Frau Ø (167,1 cm)', color: '#33aa66', sex: 'female', body: body(1671, 0.4802), entered: ALL, placement: heightPlacement('female', 1671) },
];

const norm = (s: string | null) => (s ?? '').replace(/[  ]/g, ' ');

describe('BodyInsightsCard', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettings.setState({ language: 'de', unitSystem: 'metric' });
  });
  afterEach(cleanup);

  it('Sätze je Messgröße, Modellwerte mit „≈“, Tabelle und Einordnung', () => {
    render(<BodyInsightsCard persons={persons} unit="cm" />);
    const card = screen.getByTestId('insights-card');
    expect(card.getAttribute('aria-labelledby')).toBeTruthy();
    expect(card.textContent).toContain('Proportionen und Einordnung');
    const sentences = screen.getAllByTestId('insights-sentence').map((s) => norm(s.textContent));
    expect(sentences).toHaveLength(5);
    expect(sentences[0]).toBe('Kai hat im Verhältnis zur Größe die längsten Beine (Innenbein 49,1 %), Ben die kürzesten (≈ 47,9 %).');
    // Skalen sind dekorativ, Werte stehen als Text in Satz und Tabelle
    for (const plot of card.querySelectorAll('.insights-plot')) expect(plot.getAttribute('aria-hidden')).toBe('true');
    const table = screen.getByTestId('insights-table');
    expect(within(table).getAllByRole('row')).toHaveLength(1 + persons.length + 2);
    expect(norm(table.textContent)).toContain('≈ 47,9 %');
    expect(norm(table.textContent)).toContain('48,2 %');
    // Einordnung: nur mit Körpergröße, Hinweis für die anderen
    const list = screen.getByTestId('insights-placement');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(norm(screen.getByTestId('insights-placement-k').textContent)).toBe('Kai: 186,0 cm – größer als etwa 80 % der Männer in Deutschland (18–59 Jahre)');
    expect(norm(screen.getByTestId('insights-placement-bodyref:female-mean').textContent)).toContain('der Frauen in Deutschland');
    expect(card.textContent).toContain('Ohne angegebene Körpergröße keine Einordnung: Ben.');
    expect(card.textContent).toContain('Mikrozensus 2025');
  });

  it('folgt der Sprache', () => {
    useSettings.setState({ language: 'fr', unitSystem: 'metric' });
    render(<BodyInsightsCard persons={persons} unit="cm" />);
    expect(screen.getByTestId('insights-card').textContent).toContain('Proportions et repères');
    expect(norm(screen.getAllByTestId('insights-sentence')[0]!.textContent)).toContain('les jambes les plus longues (entrejambe 49,1 %)');
  });
});
