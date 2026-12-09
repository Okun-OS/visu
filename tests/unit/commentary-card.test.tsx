// @vitest-environment jsdom
/**
 * Rauchtest der Karte „Vergleich in Worten“: Liste mit Sätzen, Tonfall-Umschalter (gespeichert), Neu würfeln,
 * Ein-/Ausblenden und Sprache aus den Einstellungen.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CommentaryPerson } from '@/domain/comparison/commentary';
import { CommentaryCard } from '@/components/compare/CommentaryCard';
import { COMMENTARY_STORAGE_KEY, useCommentary } from '@/state/commentary';
import { useSettings } from '@/state/settings';

const persons: CommentaryPerson[] = [
  { id: 'k', alias: 'Kai', heightMm: 1862, heightAssumed: false, penis: { state: 'erect', lengthMm: 185, girthMm: 124, volumeMm3: 226_000 }, footLengthMm: 281, footSource: 'measured' },
  { id: 'b', alias: 'Ben', heightMm: 1738, heightAssumed: false, penis: { state: 'erect', lengthMm: 164, girthMm: 118, volumeMm3: 182_000 }, footLengthMm: 266, footSource: 'shoeSize' },
];

const lineTexts = () => screen.getAllByTestId('commentary-line').map((li) => li.textContent ?? '');

describe('CommentaryCard', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettings.setState({ language: 'de', unitSystem: 'metric' });
    useCommentary.setState({ tone: 'playful', visible: true });
  });
  afterEach(cleanup);

  it('zeigt Sätze als Liste, Tonfall umschaltbar und gespeichert, neu würfeln', () => {
    render(<CommentaryCard persons={persons} baselineId="k" />);
    const card = screen.getByTestId('commentary-card');
    expect(card.textContent).toContain('Vergleich in Worten');
    expect(screen.getByTestId('commentary-list').getAttribute('aria-live')).toBe('polite');
    const playful = lineTexts();
    expect(playful.length).toBeGreaterThanOrEqual(5);
    expect(playful.join(' ')).toContain('12,4');

    // Neu würfeln: gleiche Zeilenzahl, irgendwann andere Formulierungen
    const before = playful.join('\n');
    let changed = false;
    for (let i = 0; i < 6 && !changed; i++) {
      act(() => fireEvent.click(screen.getByTestId('commentary-reshuffle')));
      changed = lineTexts().join('\n') !== before;
    }
    expect(changed).toBe(true);
    expect(lineTexts()).toHaveLength(playful.length);

    // Sachlich
    act(() => fireEvent.click(screen.getByRole('radio', { name: 'Sachlich' })));
    expect(useCommentary.getState().tone).toBe('neutral');
    expect(JSON.parse(localStorage.getItem(COMMENTARY_STORAGE_KEY)!).state).toEqual({ tone: 'neutral', visible: true });
    expect(lineTexts()[0]).toMatch(/Kai ist 12,4\scm größer als Ben\.|Ben ist 12,4\scm kleiner als Kai\.|Kai überragt Ben um 12,4\scm\./);
  });

  it('lässt sich ausblenden und folgt Sprache und Einheit', () => {
    useSettings.setState({ language: 'en', unitSystem: 'imperial' });
    render(<CommentaryCard persons={persons} baselineId="k" />);
    expect(screen.getByTestId('commentary-card').textContent).toContain('The comparison in words');
    expect(lineTexts().join(' ')).toMatch(/4\.88\sin/);
    const toggle = screen.getByTestId('commentary-toggle');
    act(() => fireEvent.click(toggle));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)!.hidden).toBe(true);
  });
});
