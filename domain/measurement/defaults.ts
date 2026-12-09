/**
 * Standardwerte und Vorlagen.
 *
 * Referenzvorlagen übernehmen ausschließlich **Mittelwerte** aus zitierten Quellen
 * (siehe domain/statistics/datasets.ts). Formvarianten sind synthetisch (keine Messdaten).
 */
import type { Locale } from '../i18n/locale';
import { CURRENT_SCHEMA_VERSION, type Profile, type ProfileContent } from './schema';

export function defaultContent(): ProfileContent {
  return {
    measurements: {
      // Startwert: Mittelwerte erigiert, Veale et al. 2015 (klinisch). Synthetischer Ausgangspunkt.
      lengthMm: 131.2,
      circumferenceMidMm: 116.6,
    },
    shape: {
      glansShape: 'rounded',
      glansScale: 1,
      crossSectionRatio: 1,
      curvatureDeg: 0,
      curvatureDirectionDeg: 0,
      circumcision: 'circumcised',
      foreskinCoverage: 0.15,
      elevationDeg: 0,
    },
    measurementProtocol: {
      state: 'erect',
      lengthReference: 'bonePressed',
      lengthPath: 'straight',
      primaryCircumference: 'mid',
      measuredBy: 'unknown',
    },
    bodyParameters: {},
    appearance: { skinTone: 't3', bodyHair: 'light' },
    provenance: 'synthetic',
  };
}

export function newProfile(id: string, alias: string, now: Date, content: ProfileContent = defaultContent()): Profile {
  const iso = now.toISOString();
  return {
    id,
    alias,
    createdAt: iso,
    updatedAt: iso,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    ...structuredClone(content),
    favorite: false,
    tags: [],
  };
}

export interface Preset {
  id: string;
  /** Deutsch (Quellsprache). */
  label: string;
  description: string;
  /** Übersetzungen der sichtbaren Texte. */
  l10n: Record<Exclude<Locale, 'de'>, { label: string; description: string }>;
  kind: 'reference' | 'shape';
  /** Teilweise Änderung des Inhalts. */
  apply: (c: ProfileContent) => ProfileContent;
}

const withContent = (c: ProfileContent, patch: Partial<ProfileContent>): ProfileContent => ({
  ...structuredClone(c),
  ...structuredClone(patch),
});

/** Sichtbarer Titel und Beschreibung einer Vorlage in der gewählten Sprache. */
export function presetText(p: Preset, locale: Locale = 'de'): { label: string; description: string } {
  return locale === 'de' ? { label: p.label, description: p.description } : p.l10n[locale];
}

export const PRESETS: Preset[] = [
  {
    id: 'ref-veale-erect',
    label: 'Referenz: erigiert (klinisch)',
    description: 'Mittelwerte Veale et al. 2015: Länge 13,12 cm, Umfang 11,66 cm (Knochen-gedrückt, dorsal).',
    l10n: {
      en: { label: 'Reference: erect (clinical)', description: 'Means from Veale et al. 2015: length 13.12 cm, girth 11.66 cm (bone-pressed, dorsal).' },
      fr: { label: 'Référence : en érection (clinique)', description: 'Moyennes de Veale et al. 2015 : longueur 13,12 cm, circonférence 11,66 cm (appuyée sur l’os, dorsale).' },
    },
    kind: 'reference',
    apply: (c) =>
      withContent(c, {
        measurements: { lengthMm: 131.2, circumferenceMidMm: 116.6 },
        measurementProtocol: {
          state: 'erect',
          lengthReference: 'bonePressed',
          lengthPath: 'straight',
          primaryCircumference: 'mid',
          measuredBy: 'clinician',
        },
        shape: { ...c.shape, curvatureDeg: 0, elevationDeg: 0 },
        provenance: 'reference',
      }),
  },
  {
    id: 'ref-veale-flaccid',
    label: 'Referenz: schlaff (klinisch)',
    description: 'Mittelwerte Veale et al. 2015: Länge 9,16 cm, Umfang 9,31 cm.',
    l10n: {
      en: { label: 'Reference: flaccid (clinical)', description: 'Means from Veale et al. 2015: length 9.16 cm, girth 9.31 cm.' },
      fr: { label: 'Référence : au repos (clinique)', description: 'Moyennes de Veale et al. 2015 : longueur 9,16 cm, circonférence 9,31 cm.' },
    },
    kind: 'reference',
    apply: (c) =>
      withContent(c, {
        measurements: { lengthMm: 91.6, circumferenceMidMm: 93.1 },
        measurementProtocol: {
          state: 'flaccid',
          lengthReference: 'bonePressed',
          lengthPath: 'straight',
          primaryCircumference: 'mid',
          measuredBy: 'clinician',
        },
        shape: { ...c.shape, curvatureDeg: 0, elevationDeg: -70, foreskinCoverage: 1 },
        provenance: 'reference',
      }),
  },
  {
    id: 'ref-veale-stretched',
    label: 'Referenz: gestreckt (klinisch)',
    description: 'Mittelwert Veale et al. 2015: gestreckte Länge 13,24 cm; Umfang schlaff 9,31 cm.',
    l10n: {
      en: { label: 'Reference: stretched (clinical)', description: 'Mean from Veale et al. 2015: stretched length 13.24 cm; flaccid girth 9.31 cm.' },
      fr: { label: 'Référence : étiré (clinique)', description: 'Moyenne de Veale et al. 2015 : longueur étirée 13,24 cm ; circonférence au repos 9,31 cm.' },
    },
    kind: 'reference',
    apply: (c) =>
      withContent(c, {
        measurements: { lengthMm: 132.4, circumferenceMidMm: 93.1 },
        measurementProtocol: {
          state: 'stretched',
          lengthReference: 'bonePressed',
          lengthPath: 'straight',
          primaryCircumference: 'mid',
          measuredBy: 'clinician',
        },
        shape: { ...c.shape, curvatureDeg: 0, elevationDeg: 0, foreskinCoverage: 0.6 },
        provenance: 'reference',
      }),
  },
  {
    id: 'ref-herbenick-erect',
    label: 'Referenz: erigiert (Selbstmessung)',
    description: 'Mittelwerte Herbenick et al. 2014: Länge 14,15 cm, Umfang 12,23 cm (Selbstmessung, Protokoll nicht im Detail geprüft).',
    l10n: {
      en: { label: 'Reference: erect (self-measured)', description: 'Means from Herbenick et al. 2014: length 14.15 cm, girth 12.23 cm (self-measured, protocol not verified in detail).' },
      fr: { label: 'Référence : en érection (automesure)', description: 'Moyennes de Herbenick et al. 2014 : longueur 14,15 cm, circonférence 12,23 cm (automesure, protocole non vérifié en détail).' },
    },
    kind: 'reference',
    apply: (c) =>
      withContent(c, {
        measurements: { lengthMm: 141.5, circumferenceMidMm: 122.3 },
        measurementProtocol: {
          state: 'erect',
          lengthReference: 'unknown',
          lengthPath: 'unknown',
          primaryCircumference: 'mid',
          measuredBy: 'self',
        },
        shape: { ...c.shape, curvatureDeg: 0, elevationDeg: 0 },
        provenance: 'reference',
      }),
  },
  {
    id: 'shape-curve-up',
    label: 'Form: Krümmung nach oben',
    description: 'Synthetische Formvariante: 20° dorsal gekrümmt.',
    l10n: {
      en: { label: 'Shape: upward curve', description: 'Synthetic shape variant: 20° dorsal curvature.' },
      fr: { label: 'Forme : courbure vers le haut', description: 'Variante de forme synthétique : courbure dorsale de 20°.' },
    },
    kind: 'shape',
    apply: (c) => withContent(c, { shape: { ...c.shape, curvatureDeg: 20, curvatureDirectionDeg: 0 } }),
  },
  {
    id: 'shape-curve-left',
    label: 'Form: Krümmung nach links',
    description: 'Synthetische Formvariante: 15° nach links gekrümmt.',
    l10n: {
      en: { label: 'Shape: curve to the left', description: 'Synthetic shape variant: 15° curvature to the left.' },
      fr: { label: 'Forme : courbure vers la gauche', description: 'Variante de forme synthétique : courbure de 15° vers la gauche.' },
    },
    kind: 'shape',
    apply: (c) => withContent(c, { shape: { ...c.shape, curvatureDeg: 15, curvatureDirectionDeg: 270 } }),
  },
  {
    id: 'shape-conical',
    label: 'Form: konische Eichel',
    description: 'Synthetische Formvariante: konische Eichelform.',
    l10n: {
      en: { label: 'Shape: conical glans', description: 'Synthetic shape variant: conical glans shape.' },
      fr: { label: 'Forme : gland conique', description: 'Variante de forme synthétique : gland de forme conique.' },
    },
    kind: 'shape',
    apply: (c) => withContent(c, { shape: { ...c.shape, glansShape: 'conical' } }),
  },
  {
    id: 'shape-tapered',
    label: 'Form: zur Spitze schmaler',
    description: 'Synthetisch: Basisumfang 10 % größer, distal 8 % kleiner als Schaftmitte.',
    l10n: {
      en: { label: 'Shape: tapering towards the tip', description: 'Synthetic: base girth 10 % larger, distal 8 % smaller than mid-shaft.' },
      fr: { label: "Forme : s’affinant vers l’extrémité", description: 'Synthétique : circonférence de base 10 % plus grande, distale 8 % plus petite qu’à mi-hampe.' },
    },
    kind: 'shape',
    apply: (c) => {
      const mid = c.measurements.circumferenceMidMm ?? c.measurements.circumferenceBaseMm ?? c.measurements.circumferenceDistalMm ?? 116.6;
      return withContent(c, {
        measurements: { ...c.measurements, circumferenceBaseMm: mid * 1.1, circumferenceMidMm: mid, circumferenceDistalMm: mid * 0.92 },
      });
    },
  },
  {
    id: 'shape-uncircumcised',
    label: 'Form: unbeschnitten',
    description: 'Vorhaut vorhanden, Bedeckung 30 %.',
    l10n: {
      en: { label: 'Shape: uncircumcised', description: 'Foreskin present, 30 % coverage.' },
      fr: { label: 'Forme : non circoncis', description: 'Prépuce présent, recouvrement de 30 %.' },
    },
    kind: 'shape',
    apply: (c) => withContent(c, { shape: { ...c.shape, circumcision: 'uncircumcised', foreskinCoverage: 0.3 } }),
  },
  {
    id: 'shape-oval',
    label: 'Form: ovaler Querschnitt',
    description: 'Synthetisch: Breite/Höhe = 1,15.',
    l10n: {
      en: { label: 'Shape: oval cross-section', description: 'Synthetic: width/height = 1.15.' },
      fr: { label: 'Forme : section ovale', description: 'Synthétique : largeur/hauteur = 1,15.' },
    },
    kind: 'shape',
    apply: (c) => withContent(c, { shape: { ...c.shape, crossSectionRatio: 1.15 } }),
  },
];
