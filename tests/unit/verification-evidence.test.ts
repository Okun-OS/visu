// @vitest-environment jsdom
/**
 * Nachweise je Wert („Selbstangabe“ / „foto-gemessen“ / „verifiziert“): Schema (abwärtskompatibel, Roundtrip),
 * Übernahme einer Foto-Messung, veralteter Nachweis nach Handänderung (Editor, Rückgängig), Zustandswechsel.
 */
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { defaultContent, newProfile } from '@/domain/measurement/defaults';
import { ProfileSchema, type ProfileContent, type ValueVerificationSchema } from '@/domain/measurement/schema';
import { withState } from '@/domain/measurement/states';
import { validateProfile } from '@/domain/measurement/validation';
import { applyPhotoMeasurement, conditionsFor, evidenceFor, isVerificationCurrent, pruneStaleVerifications } from '@/domain/verification/evidence';
import type { PhotoMeasurement, ValueVerification } from '@/domain/verification/types';
import { useEditor } from '@/state/editor';
import { usePhotoMeasurements } from '@/state/photoMeasurements';

const AT = '2026-12-10T09:30:00.000Z';

function photo(kind: PhotoMeasurement['kind'], valueMm: number, conditions?: PhotoMeasurement['conditions']): PhotoMeasurement {
  return {
    kind,
    valueMm,
    scale: { a: { x: 0, y: 0 }, b: { x: 0, y: 500 }, distanceMm: 1000 },
    points: [
      { x: 10, y: 0 },
      { x: 10, y: 400 },
    ],
    image: { width: 600, height: 800 },
    liveCapture: true,
    capturedAt: AT,
    warnings: [],
    ...(conditions ? { conditions } : {}),
  };
}

const content = (): ProfileContent => structuredClone(defaultContent());

describe('Schema: Nachweise im Profil', () => {
  it('entspricht dem gemeinsamen Typ ValueVerification', () => {
    expectTypeOf<z.infer<typeof ValueVerificationSchema>>().toMatchTypeOf<ValueVerification>();
    expectTypeOf<ValueVerification>().toMatchTypeOf<z.infer<typeof ValueVerificationSchema>>();
  });

  it('alte Profile ohne Nachweise bleiben gültig; Nachweise überstehen JSON-Export/Import unverändert', () => {
    const old = newProfile('p1', 'Alt', new Date(AT));
    expect(ProfileSchema.safeParse(old).success).toBe(true);
    expect('verifications' in ProfileSchema.parse(old)).toBe(false);

    const c = content();
    c.bodyParameters.heightMm = 1780;
    applyPhotoMeasurement(c, photo('bodyHeight', 1780));
    const p = ProfileSchema.parse(newProfile('p2', 'Neu', new Date(AT), c));
    const roundTrip = ProfileSchema.parse(JSON.parse(JSON.stringify(p)));
    expect(roundTrip.verifications).toEqual([{ kind: 'bodyHeight', evidence: 'photo', valueMm: 1780, at: AT }]);
    expect(roundTrip).toEqual(p);
    expect(validateProfile(c).hasErrors).toBe(false);
  });

  it('ungültige Nachweise werden abgelehnt (kein Bild, nur Ergebnis + Datum)', () => {
    const base = newProfile('p3', 'X', new Date(AT));
    const bad = (v: unknown) => ProfileSchema.safeParse({ ...base, verifications: [v] }).success;
    expect(bad({ kind: 'bodyHeight', evidence: 'photo', valueMm: -5, at: AT })).toBe(false);
    expect(bad({ kind: 'shoeSize', evidence: 'photo', valueMm: 5, at: AT })).toBe(false);
    expect(bad({ kind: 'bodyHeight', evidence: 'selfie', valueMm: 5, at: AT })).toBe(false);
    expect(bad({ kind: 'penisGirth', evidence: 'verified', valueMm: 120, at: AT, by: 'mod-1', conditions: { state: 'erect', circumferencePosition: 'mid' } })).toBe(true);
    // Unbekannte Zusatzfelder (z. B. ein Bild) werden nicht übernommen
    const parsed = ProfileSchema.parse({ ...base, verifications: [{ kind: 'bodyHeight', evidence: 'photo', valueMm: 1700, at: AT, image: 'data:…' }] });
    expect(parsed.verifications?.[0]).not.toHaveProperty('image');
  });
});

describe('Übernahme einer Foto-Messung', () => {
  it('Körpergröße: Wert + Nachweis „foto-gemessen“ mit Datum, Herkunft „eigene Angabe“', () => {
    const c = content();
    expect(c.provenance).toBe('synthetic');
    applyPhotoMeasurement(c, photo('bodyHeight', 1783));
    expect(c.bodyParameters.heightMm).toBe(1783);
    expect(c.provenance).toBe('selfReported');
    expect(evidenceFor(c, { kind: 'bodyHeight' })).toEqual({ evidence: 'photo', current: { kind: 'bodyHeight', evidence: 'photo', valueMm: 1783, at: AT } });
    // Andere Felder bleiben Selbstangabe
    expect(evidenceFor(c, { kind: 'penisLength' }).evidence).toBe('self');
  });

  it('Penislänge setzt das Messprotokoll (Knochen-gedrückt, gerade, selbst gemessen)', () => {
    const c = content();
    c.measurementProtocol.lengthReference = 'skinSurface';
    c.measurementProtocol.lengthPath = 'alongCurvature';
    const m = photo('penisLength', 142, conditionsFor(c, { kind: 'penisLength' }));
    applyPhotoMeasurement(c, m);
    expect(c.measurements.lengthMm).toBe(142);
    expect(c.measurementProtocol).toMatchObject({ lengthReference: 'bonePressed', lengthPath: 'straight', measuredBy: 'self', state: 'erect' });
    expect(evidenceFor(c, { kind: 'penisLength' }).evidence).toBe('photo');
    // Protokoll später geändert → Nachweis passt nicht mehr
    c.measurementProtocol.lengthReference = 'skinSurface';
    expect(evidenceFor(c, { kind: 'penisLength' })).toMatchObject({ evidence: 'self', outdated: { valueMm: 142 } });
  });

  it('Umfang gilt nur für die gemessene Position', () => {
    const c = content();
    applyPhotoMeasurement(c, photo('penisGirth', 121, { state: 'erect', circumferencePosition: 'base' }));
    expect(c.measurements.circumferenceBaseMm).toBe(121);
    expect(evidenceFor(c, { kind: 'penisGirth', position: 'base' }).evidence).toBe('photo');
    expect(evidenceFor(c, { kind: 'penisGirth', position: 'mid' })).toEqual({ evidence: 'self' });
  });

  it('neue Foto-Messung ersetzt die alte desselben Feldes; „verifiziert“ hat Vorrang', () => {
    const c = content();
    applyPhotoMeasurement(c, photo('bodyHeight', 1700));
    applyPhotoMeasurement(c, { ...photo('bodyHeight', 1702), capturedAt: '2026-12-11T00:00:00.000Z' });
    expect(c.verifications).toHaveLength(1);
    expect(c.verifications![0]!.valueMm).toBe(1702);
    c.verifications!.push({ kind: 'bodyHeight', evidence: 'verified', valueMm: 1702, at: '2026-12-01T00:00:00.000Z', by: 'mod-7' });
    expect(evidenceFor(c, { kind: 'bodyHeight' })).toMatchObject({ evidence: 'verified', current: { by: 'mod-7' } });
  });

  it('Zustandswechsel (erigiert ⇄ schlaff) verliert den Nachweis nicht', () => {
    const c = content();
    c.measurements.otherState = { state: 'flaccid', lengthMm: 90 };
    applyPhotoMeasurement(c, photo('penisLength', 140, conditionsFor(c, { kind: 'penisLength' })));
    const flaccid = withState(c, 'flaccid')!;
    // Hauptzustand jetzt schlaff: dort kein Nachweis, der erigierte Wert liegt unverändert in otherState
    expect(evidenceFor(flaccid, { kind: 'penisLength' })).toEqual({ evidence: 'self' });
    expect(isVerificationCurrent(flaccid, flaccid.verifications![0]!)).toBe(true);
    expect(pruneStaleVerifications(flaccid)).toBe(false);
    const back = withState(flaccid, 'erect')!;
    expect(evidenceFor(back, { kind: 'penisLength' }).evidence).toBe('photo');
  });
});

describe('Handänderung nach der Foto-Messung', () => {
  it('Nachweis wird „veraltet“, beim Bereinigen entfernt; gleicher Wert gilt wieder', () => {
    const c = content();
    applyPhotoMeasurement(c, photo('bodyHeight', 1780));
    c.bodyParameters.heightMm = 1785;
    const s = evidenceFor(c, { kind: 'bodyHeight' });
    expect(s.evidence).toBe('self');
    expect(s.outdated?.valueMm).toBe(1780);
    expect(s.current).toBeUndefined();
    const copy = structuredClone(c);
    expect(pruneStaleVerifications(copy)).toBe(true);
    expect(copy).not.toHaveProperty('verifications');
    expect(evidenceFor(copy, { kind: 'bodyHeight' })).toEqual({ evidence: 'self' });
    c.bodyParameters.heightMm = 1780;
    expect(evidenceFor(c, { kind: 'bodyHeight' }).evidence).toBe('photo');
    delete c.bodyParameters.heightMm;
    expect(evidenceFor(c, { kind: 'bodyHeight' }).outdated).toBeDefined();
  });

  it('im Editor: Übernahme ist ein Rückgängig-Schritt, Handänderung macht den Nachweis veraltet, Rückgängig stellt ihn her', () => {
    useEditor.getState().newDraft();
    const ed = () => useEditor.getState();
    ed().update((c) => applyPhotoMeasurement(c, photo('bodyHeight', 1790)), 'verification.photo');
    expect(evidenceFor(ed().content, { kind: 'bodyHeight' }).evidence).toBe('photo');
    ed().update((c) => void (c.bodyParameters.heightMm = 1800), 'bodyParameters.heightMm');
    expect(evidenceFor(ed().content, { kind: 'bodyHeight' })).toMatchObject({ evidence: 'self', outdated: { valueMm: 1790 } });
    ed().undo();
    expect(ed().content.bodyParameters.heightMm).toBe(1790);
    expect(evidenceFor(ed().content, { kind: 'bodyHeight' }).evidence).toBe('photo');
    ed().undo();
    expect(ed().content.bodyParameters.heightMm).toBeUndefined();
    expect(ed().content.verifications).toBeUndefined();
  });

  it('Laden eines gespeicherten Profils übernimmt die Nachweise in den Editor', () => {
    const c = content();
    applyPhotoMeasurement(c, photo('bodyHeight', 1750));
    const p = ProfileSchema.parse(newProfile('p9', 'Geladen', new Date(AT), c));
    useEditor.getState().load(p);
    expect(evidenceFor(useEditor.getState().content, { kind: 'bodyHeight' }).evidence).toBe('photo');
  });
});

describe('Sitzungsspeicher der Foto-Messungen', () => {
  beforeEach(() => usePhotoMeasurements.getState().clear());

  it('nur im Arbeitsspeicher: nichts landet im localStorage', () => {
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    usePhotoMeasurements.getState().add({ id: 's1', profileId: null, measurement: photo('bodyHeight', 1780), image });
    expect(usePhotoMeasurements.getState().items).toHaveLength(1);
    for (let i = 0; i < localStorage.length; i++) {
      const v = localStorage.getItem(localStorage.key(i)!) ?? '';
      expect(v).not.toContain('image/jpeg');
      expect(v).not.toContain('"points"');
    }
  });
});
