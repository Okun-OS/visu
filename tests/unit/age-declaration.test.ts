import { describe, expect, it } from 'vitest';
import { ageOn, isAdult, parseBirthDate, splitBirthDate } from '@/domain/age/declaration';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

describe('Selbstauskunft: Geburtsdatum', () => {
  it('liefert ISO-Datum für gültige Eingaben (auch ohne führende Null)', () => {
    expect(parseBirthDate('7', '3', '1990', day(2026, 12, 10))).toEqual({ ok: true, iso: '1990-03-07' });
    expect(parseBirthDate(' 07 ', '03', '1990', day(2026, 12, 10))).toEqual({ ok: true, iso: '1990-03-07' });
  });

  it('meldet unvollständige, ungültige, zukünftige und unplausible Daten', () => {
    const today = day(2026, 12, 10);
    expect(parseBirthDate('', '3', '1990', today)).toEqual({ ok: false, error: 'incomplete' });
    expect(parseBirthDate('31', '2', '1990', today)).toEqual({ ok: false, error: 'invalid' });
    expect(parseBirthDate('29', '2', '1991', today)).toEqual({ ok: false, error: 'invalid' });
    expect(parseBirthDate('1', '13', '1990', today)).toEqual({ ok: false, error: 'invalid' });
    expect(parseBirthDate('1', '1', '90', today)).toEqual({ ok: false, error: 'invalid' });
    expect(parseBirthDate('1a', '1', '1990', today)).toEqual({ ok: false, error: 'invalid' });
    expect(parseBirthDate('11', '12', '2026', today)).toEqual({ ok: false, error: 'future' });
    expect(parseBirthDate('1', '1', '1800', today)).toEqual({ ok: false, error: 'implausible' });
    expect(parseBirthDate('29', '2', '2000', today)).toEqual({ ok: true, iso: '2000-02-29' });
  });

  it('wird genau am 18. Geburtstag volljährig, nicht am Tag davor', () => {
    expect(isAdult('2008-12-10', day(2026, 12, 9))).toBe(false);
    expect(isAdult('2008-12-10', day(2026, 12, 10))).toBe(true);
    expect(ageOn('2008-12-10', day(2026, 12, 10))).toBe(18);
    expect(ageOn('1990-03-07', day(2026, 12, 10))).toBe(36);
  });

  it('29. Februar: in Nicht-Schaltjahren am 1. März ein Jahr älter', () => {
    expect(isAdult('2008-02-29', day(2026, 2, 28))).toBe(false);
    expect(isAdult('2008-02-29', day(2026, 3, 1))).toBe(true);
  });

  it('zerlegt gespeicherte Daten für die Eingabefelder', () => {
    expect(splitBirthDate('1990-03-07')).toEqual({ day: '7', month: '3', year: '1990' });
    expect(splitBirthDate(null)).toEqual({ day: '', month: '', year: '' });
    expect(splitBirthDate('kaputt')).toEqual({ day: '', month: '', year: '' });
  });
});
