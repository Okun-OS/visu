/**
 * Mehrsprachigkeit: Vollständigkeit der Kataloge und sprachabhängige Fachmeldungen.
 */
import { describe, expect, it } from 'vitest';
import { detectLocale, LOCALES, LOCALE_TAG, type Locale } from '@/domain/i18n/locale';
import { defaultContent, PRESETS, presetText } from '@/domain/measurement/defaults';
import { MEASUREMENT_MESSAGES } from '@/domain/measurement/messages';
import { resolveModel } from '@/domain/measurement/resolve';
import { validateProfile } from '@/domain/measurement/validation';
import { MESSAGES } from '@/i18n';
import { directionLabel } from '@/i18n/format';

type Node = string | ((...a: never[]) => string) | { [k: string]: Node };

/** Liefert alle Blattpfade mit Typ ('string' | 'function'). */
function leaves(n: Node, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof n === 'string' || typeof n === 'function') {
    out.set(prefix, typeof n);
    return out;
  }
  for (const [k, v] of Object.entries(n)) for (const [p, t] of leaves(v as Node, prefix ? `${prefix}.${k}` : k)) out.set(p, t);
  return out;
}

const content = () => structuredClone(defaultContent());

describe('Sprachen', () => {
  it('Browser-Sprache wird erkannt, sonst Deutsch', () => {
    expect(detectLocale(['fr-CH', 'en'])).toBe('fr');
    expect(detectLocale(['en-GB'])).toBe('en');
    expect(detectLocale(['es-ES', 'it'])).toBe('de');
    expect(detectLocale(undefined)).toBe('de');
    expect(LOCALES.map((l) => l.id)).toEqual(['de', 'en', 'fr']);
    expect(LOCALE_TAG.en).toBe('en-US');
  });

  it.each(['en', 'fr'] as const)('Oberflächenkatalog %s ist vollständig und nicht leer', (l) => {
    const ref = leaves(MESSAGES.de as unknown as Node);
    const other = leaves(MESSAGES[l] as unknown as Node);
    expect([...other.keys()].sort()).toEqual([...ref.keys()].sort());
    for (const [path, type] of ref) expect(other.get(path), path).toBe(type);
    for (const [path, type] of other) {
      if (type !== 'string') continue;
      const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], MESSAGES[l]);
      expect(String(value).trim().length, path).toBeGreaterThan(0);
    }
  });

  it.each(['en', 'fr'] as const)('Fachmeldungen %s haben dieselben Feldbezeichnungen wie Deutsch', (l) => {
    expect(Object.keys(MEASUREMENT_MESSAGES[l].field).sort()).toEqual(Object.keys(MEASUREMENT_MESSAGES.de.field).sort());
  });

  it('Vorlagen sind in allen Sprachen benannt', () => {
    for (const p of PRESETS) {
      for (const l of ['de', 'en', 'fr'] as Locale[]) {
        const txt = presetText(p, l);
        expect(txt.label.length).toBeGreaterThan(3);
        expect(txt.description.length).toBeGreaterThan(3);
      }
    }
    expect(presetText(PRESETS[0]!, 'de').label).toBe(PRESETS[0]!.label);
  });

  it('Krümmungsrichtung wird sprachabhängig benannt', () => {
    expect(directionLabel(0, MESSAGES.de)).toBe('oben (dorsal)');
    expect(directionLabel(180, MESSAGES.en)).toMatch(/down|ventral/i);
    expect(directionLabel(37, MESSAGES.fr)).toBe('37°');
  });
});

describe('Sprachabhängige Validierung', () => {
  it('Plausibilitätswarnung erscheint in der gewählten Sprache und Einheit', () => {
    const c = content();
    c.measurements.lengthMm = 300; // außerhalb des Plausibilitätsbereichs (erigiert)
    const de = validateProfile(c);
    const en = validateProfile(c, { locale: 'en', lengthUnit: 'in' });
    const fr = validateProfile(c, { locale: 'fr' });
    const w = (r: ReturnType<typeof validateProfile>) => r.issues.find((i) => i.code === 'out-of-soft-range')!.message;
    expect(w(de)).toContain('außerhalb des dokumentierten Plausibilitätsbereichs');
    expect(w(de)).toContain('30,0 cm');
    expect(w(en)).toContain('outside the documented plausibility range');
    expect(w(en)).toContain('11.81 in');
    expect(w(fr)).toContain('plage de plausibilité');
    expect(w(fr)).toContain('30,0 cm');
    // Gleiche Codes und Schweregrade in allen Sprachen – nur der Text unterscheidet sich.
    expect(en.issues.map((i) => [i.code, i.severity, i.path])).toEqual(de.issues.map((i) => [i.code, i.severity, i.path]));
  });

  it('Annahmen der Modellauflösung sind übersetzt, Werte identisch', () => {
    const c = content();
    delete c.measurements.glansLengthMm;
    const de = resolveModel(c);
    const en = resolveModel(c, 'en');
    expect(de.ok && en.ok).toBe(true);
    if (!de.ok || !en.ok) return;
    const gl = (r: typeof de) => r.model.assumptions.find((a) => a.field === 'measurements.glansLengthMm')!;
    expect(gl(de).label).toBe('Eichellänge');
    expect(gl(en).label).toBe('Glans length');
    expect(gl(en).reason).toMatch(/model assumption \d+% of the visible length/);
    expect(gl(en).value).toBe(gl(de).value);
    expect(en.model.glansLengthMm).toBe(de.model.glansLengthMm);
  });
});
