/**
 * Körpermaße als echte Referenzverteilungen: ANSUR II (2012 Anthropometric Survey of U.S. Army Personnel),
 * öffentlicher Datensatz „ANSUR II MALE Public.csv“ (n = 4 082 Männer, 17–58 Jahre).
 *
 * Alle Kennzahlen (Mittelwert, SD, Perzentile P0–P100 mit linearer Interpolation, Histogramme) wurden am
 * 2026-12-09 selbst aus den Rohdaten berechnet (SHA-256 der Datei in docs/quellen.md, Skript-Beschreibung dort).
 * Perzentile sind **empirisch** (keine Normalverteilungsannahme). Definitionen laut Methodenbericht
 * Gordon et al., NATICK/TR-15/007.
 *
 * Einschränkung: Militärpersonal der USA – nicht repräsentativ für die Allgemeinbevölkerung anderer Länder.
 * Die Daten beschreiben Häufigkeiten, keine Bewertung.
 */
import type { LocalizedText } from '../i18n/locale';

export type BodyMeasureId = 'stature' | 'inseam' | 'hipHeight' | 'footLength' | 'weight';

export interface BodyMeasureStats {
  id: BodyMeasureId;
  /** Spaltenname im ANSUR-II-Datensatz. */
  column: string;
  /** Längen in mm, Gewicht in kg. */
  unit: 'mm' | 'kg';
  title: LocalizedText;
  definition: LocalizedText;
  n: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  /** Empirische Perzentile P0 … P100 (Index = Perzent). */
  percentiles: readonly number[];
  /** Häufigkeiten in gleich breiten Klassen [start + i·width, start + (i+1)·width). */
  histogram: { start: number; width: number; counts: readonly number[] };
}

export const ANSUR_MALE_SOURCE = {
  citation:
    'Gordon CC, Blackwell CL, Bradtmiller B, et al. 2012 Anthropometric Survey of U.S. Army Personnel: Methods and Summary Statistics. NATICK/TR-15/007. U.S. Army Natick Soldier RD&E Center; 2014. Öffentliche Daten: ANSUR II (Penn State OPEN Lab).',
  shortCitation: 'ANSUR II (US Army, 2012)',
  url: 'https://www.openlab.psu.edu/ansur2/',
  population: {
    de: '4 082 Männer der US-Armee (aktiv, Reserve, Nationalgarde), 17–58 Jahre, Erhebung 2010–2012.',
    en: '4,082 male US Army personnel (active duty, reserve, National Guard), aged 17–58, surveyed 2010–2012.',
    fr: '4 082 hommes de l’armée américaine (active, réserve, garde nationale), 17–58 ans, enquête 2010–2012.',
  } satisfies LocalizedText,
  limitation: {
    de: 'Militärpersonal der USA – nicht repräsentativ für die Allgemeinbevölkerung (z. B. in Deutschland sind Männer im Mittel etwas größer).',
    en: 'US military personnel – not representative of the general population of other countries.',
    fr: 'Personnel militaire américain – non représentatif de la population générale d’autres pays.',
  } satisfies LocalizedText,
} as const;

export const BODY_STATS: Record<BodyMeasureId, BodyMeasureStats> = {
  stature: {
    id: 'stature',
    column: 'stature',
    unit: 'mm',
    title: { de: 'Körpergröße', en: 'Body height', fr: 'Taille' },
    definition: { de: 'Scheitel bis Boden, stehend, ohne Schuhe.', en: 'Top of the head to the floor, standing, without shoes.', fr: 'Du sommet du crâne au sol, debout, sans chaussures.' },
    n: 4082,
    mean: 1756.2,
    sd: 68.6,
    min: 1491.0,
    max: 1993.0,
    percentiles: [1491.0, 1601.6, 1621.0, 1634.0, 1640.0, 1648.0, 1653.0, 1657.0, 1661.0, 1665.0, 1669.0, 1673.0, 1675.0, 1679.0, 1681.0, 1685.0, 1687.0, 1689.8, 1693.0, 1696.0, 1699.0, 1702.0, 1704.0, 1706.0, 1708.0, 1710.0, 1712.0, 1714.0, 1716.0, 1718.0, 1720.0, 1722.0, 1723.0, 1725.0, 1727.0, 1729.0, 1730.0, 1733.0, 1735.0, 1736.0, 1738.0, 1739.2, 1740.0, 1743.0, 1744.0, 1745.0, 1747.3, 1749.0, 1751.0, 1753.0, 1755.0, 1757.0, 1759.0, 1761.0, 1763.0, 1764.0, 1766.0, 1767.2, 1770.0, 1772.0, 1773.0, 1774.0, 1777.0, 1779.0, 1780.0, 1782.0, 1784.0, 1785.0, 1787.1, 1789.0, 1791.0, 1793.0, 1795.0, 1798.0, 1800.0, 1802.0, 1804.0, 1805.0, 1808.0, 1810.0, 1813.0, 1815.0, 1818.0, 1821.0, 1823.0, 1827.0, 1830.0, 1833.0, 1836.0, 1840.0, 1844.0, 1848.0, 1853.0, 1858.0, 1863.0, 1870.0, 1878.8, 1890.0, 1904.4, 1927.0, 1993.0],
    histogram: { start: 1480, width: 20, counts: [1, 0, 1, 2, 16, 17, 41, 79, 152, 230, 283, 395, 457, 457, 461, 424, 356, 260, 179, 112, 66, 38, 28, 18, 7, 2] },
  },
  inseam: {
    id: 'inseam',
    column: 'crotchheight',
    unit: 'mm',
    title: { de: 'Innenbeinlänge (Schritthöhe)', en: 'Inside leg length (crotch height)', fr: 'Longueur d’entrejambe (hauteur d’entrejambe)' },
    definition: { de: 'Boden bis Schritt, stehend (ANSUR II: crotch height).', en: 'Floor to crotch, standing (ANSUR II: crotch height).', fr: 'Du sol à l’entrejambe, debout (ANSUR II : crotch height).' },
    n: 4082,
    mean: 845.9,
    sd: 46.5,
    min: 702.0,
    max: 1031.0,
    percentiles: [702.0, 746.8, 758.0, 764.0, 768.0, 771.0, 775.0, 779.0, 782.0, 785.0, 788.0, 790.0, 792.0, 794.5, 796.0, 799.0, 801.0, 802.0, 804.0, 805.0, 807.0, 809.0, 810.0, 812.0, 812.0, 814.0, 815.0, 817.0, 818.0, 819.0, 820.0, 822.0, 823.0, 824.0, 825.0, 826.0, 827.0, 828.0, 830.0, 831.0, 832.0, 833.0, 834.0, 836.0, 837.0, 839.0, 840.0, 841.0, 842.0, 843.0, 845.0, 846.0, 847.0, 848.0, 849.0, 851.0, 852.0, 853.0, 855.0, 856.0, 857.0, 858.0, 860.0, 861.0, 862.0, 863.0, 864.0, 865.0, 867.0, 868.0, 870.0, 871.0, 872.0, 873.0, 875.0, 876.0, 877.0, 879.0, 880.0, 882.0, 883.0, 885.0, 887.0, 890.0, 891.0, 893.0, 896.0, 898.0, 901.0, 904.0, 906.0, 910.0, 912.0, 916.0, 920.0, 925.0, 931.0, 939.0, 948.0, 960.0, 1031.0],
    histogram: { start: 700, width: 10, counts: [4, 7, 8, 12, 17, 46, 89, 107, 152, 184, 243, 323, 350, 314, 352, 315, 331, 296, 230, 191, 140, 119, 81, 49, 45, 34, 20, 12, 2, 1, 2, 4, 1, 1] },
  },
  hipHeight: {
    id: 'hipHeight',
    column: 'trochanterionheight',
    unit: 'mm',
    title: { de: 'Hüfthöhe (Trochanter)', en: 'Hip height (trochanter)', fr: 'Hauteur de hanche (trochanter)' },
    definition: { de: 'Boden bis zum großen Rollhügel seitlich an der Hüfte (ANSUR II: trochanterion height).', en: 'Floor to the greater trochanter at the side of the hip (ANSUR II: trochanterion height).', fr: 'Du sol au grand trochanter sur le côté de la hanche (ANSUR II : trochanterion height).' },
    n: 4082,
    mean: 900.9,
    sd: 49.2,
    min: 731.0,
    max: 1095.0,
    percentiles: [731.0, 795.0, 805.6, 814.0, 820.0, 824.0, 828.9, 832.0, 835.0, 837.0, 840.0, 842.0, 845.0, 847.0, 848.0, 850.0, 852.0, 854.0, 856.0, 857.0, 859.0, 861.0, 862.0, 864.0, 866.0, 867.0, 868.0, 870.0, 871.0, 872.0, 874.0, 875.0, 876.0, 878.0, 880.0, 881.0, 882.0, 883.0, 885.0, 886.0, 887.0, 888.0, 890.0, 891.0, 892.0, 893.0, 894.0, 896.0, 897.0, 898.0, 899.0, 900.0, 901.0, 902.0, 904.0, 905.0, 907.0, 908.0, 909.0, 910.0, 911.0, 913.0, 914.0, 915.0, 916.0, 918.0, 919.0, 921.0, 922.0, 923.0, 925.0, 926.0, 928.0, 930.0, 931.0, 932.0, 934.0, 936.0, 937.0, 939.0, 941.0, 943.0, 945.0, 947.0, 950.0, 952.0, 953.0, 955.0, 958.0, 961.0, 964.0, 968.0, 971.0, 975.3, 980.1, 985.0, 993.0, 1001.0, 1011.0, 1022.0, 1095.0],
    histogram: { start: 730, width: 10, counts: [3, 1, 2, 2, 4, 16, 31, 42, 60, 94, 149, 189, 230, 270, 289, 331, 352, 323, 311, 276, 259, 192, 189, 119, 93, 76, 51, 42, 34, 23, 12, 3, 7, 2, 1, 2, 2] },
  },
  footLength: {
    id: 'footLength',
    column: 'footlength',
    unit: 'mm',
    title: { de: 'Fußlänge', en: 'Foot length', fr: 'Longueur du pied' },
    definition: { de: 'Ferse bis Spitze der längsten Zehe, stehend, ohne Schuhe.', en: 'Heel to the tip of the longest toe, standing, without shoes.', fr: 'Du talon à l’extrémité de l’orteil le plus long, debout, sans chaussures.' },
    n: 4082,
    mean: 271.2,
    sd: 13.1,
    min: 216.0,
    max: 323.0,
    percentiles: [216.0, 242.0, 244.0, 247.0, 249.0, 250.0, 251.0, 252.0, 253.0, 254.0, 254.0, 255.0, 256.0, 256.0, 257.0, 257.0, 258.0, 258.0, 259.0, 259.0, 260.0, 260.0, 261.0, 262.0, 262.0, 263.0, 263.0, 263.0, 264.0, 264.0, 264.0, 265.0, 265.0, 265.0, 266.0, 266.0, 267.0, 267.0, 267.0, 267.0, 268.0, 268.0, 268.0, 269.0, 269.0, 269.0, 270.0, 270.0, 270.0, 271.0, 271.0, 272.0, 272.0, 272.0, 273.0, 273.0, 273.0, 274.0, 274.0, 274.0, 274.0, 275.0, 275.0, 275.0, 276.0, 276.0, 277.0, 277.0, 277.0, 278.0, 278.0, 278.0, 279.0, 279.0, 280.0, 280.0, 280.0, 281.0, 281.0, 282.0, 282.0, 283.0, 283.0, 284.0, 284.0, 285.0, 285.0, 286.0, 287.0, 287.0, 288.0, 288.0, 289.0, 290.0, 292.0, 293.0, 294.0, 296.0, 298.4, 302.0, 323.0],
    histogram: { start: 216, width: 4, counts: [1, 0, 1, 2, 9, 15, 39, 67, 116, 238, 301, 333, 471, 468, 521, 431, 347, 296, 173, 117, 66, 40, 15, 8, 4, 2, 1] },
  },
  weight: {
    id: 'weight',
    column: 'weightkg',
    unit: 'kg',
    title: { de: 'Körpergewicht', en: 'Body weight', fr: 'Poids' },
    definition: { de: 'Gewicht in Kilogramm (ANSUR II: weightkg, in 0,1 kg erfasst).', en: 'Weight in kilograms (ANSUR II: weightkg, recorded in 0.1 kg).', fr: 'Poids en kilogrammes (ANSUR II : weightkg, relevé à 0,1 kg).' },
    n: 4082,
    mean: 85.5,
    sd: 14.2,
    min: 39.3,
    max: 144.2,
    percentiles: [39.3, 57.8, 60.1, 61.9, 63.3, 64.4, 65.4, 66.1, 66.8, 67.5, 68.2, 68.8, 69.2, 69.8, 70.3, 70.8, 71.4, 72.0, 72.5, 72.9, 73.4, 73.7, 74.3, 74.6, 75.1, 75.6, 76.0, 76.3, 76.7, 77.1, 77.4, 77.8, 78.1, 78.4, 78.8, 79.2, 79.6, 79.9, 80.2, 80.7, 81.0, 81.3, 81.7, 82.1, 82.4, 82.8, 83.1, 83.5, 83.9, 84.2, 84.6, 84.9, 85.3, 85.7, 86.0, 86.4, 86.7, 87.0, 87.3, 87.6, 88.0, 88.3, 88.7, 89.0, 89.4, 89.8, 90.2, 90.7, 91.0, 91.6, 92.0, 92.5, 93.0, 93.5, 93.9, 94.4, 94.9, 95.3, 95.7, 96.2, 96.6, 97.2, 97.7, 98.5, 99.4, 100.0, 100.8, 101.4, 102.2, 103.4, 104.4, 105.3, 106.4, 107.8, 109.3, 110.7, 112.6, 115.1, 118.9, 124.2, 144.2],
    histogram: { start: 37.5, width: 2.5, counts: [1, 0, 0, 2, 1, 2, 10, 21, 43, 57, 92, 132, 184, 190, 228, 262, 292, 287, 281, 308, 271, 232, 213, 221, 139, 128, 99, 88, 77, 55, 41, 29, 25, 22, 9, 16, 5, 4, 7, 3, 1, 2, 2] },
  },
};

/**
 * Anteil der Referenzgruppe mit kleinerem Wert (0 … 1), empirisch aus den Perzentilen interpoliert.
 * Außerhalb des beobachteten Bereichs 0 bzw. 1.
 */
export function empiricalFractionBelow(stats: Pick<BodyMeasureStats, 'percentiles'>, value: number): number {
  const p = stats.percentiles;
  if (value <= p[0]!) return 0;
  if (value >= p[p.length - 1]!) return 1;
  for (let i = 1; i < p.length; i++) {
    const hi = p[i]!;
    if (value <= hi) {
      const lo = p[i - 1]!;
      // Gleiche Perzentilwerte (Messraster) → Mitte des Plateaus
      const t = hi === lo ? 0.5 : (value - lo) / (hi - lo);
      return (i - 1 + t) / (p.length - 1);
    }
  }
  return 1;
}
