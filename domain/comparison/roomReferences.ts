/**
 * Raum-Referenzen in Originalgröße für den Ganzkörper-Vergleich: Zimmertür, Küchenarbeitsplatte, Hängeschrank,
 * Bartisch, Basketballkorb und Raumdecke – je mit Bezugshöhe ab Boden, Grundlage (Norm, Regelwerk oder „typisch“)
 * und Quelle in allen Oberflächensprachen (Deutsch = Quellsprache). Rein (ohne 3D-Bibliothek).
 *
 * Die Gegenstände stehen neben der Reihe der Personen (nie zwischen ihnen): in der Frontansicht rechts der Reihe
 * (−Z), bei Paar-Anordnungen (Seitenansicht) rechts des Paares (+X). Die Raumdecke spannt über die ganze Szene.
 *
 * Lokale Koordinaten eines Gegenstands: Vorderseite zeigt nach +X (zur Kamera der Hauptansicht), Breite entlang Z
 * (mittig um 0), Boden bei y = 0, mm.
 */
import type { Locale } from '../i18n/locale';

export const ROOM_REF_IDS = ['door', 'worktop', 'wallCupboard', 'barTable', 'basketballRim', 'ceiling'] as const;
export type RoomRefId = (typeof ROOM_REF_IDS)[number];

export function isRoomRefId(v: unknown): v is RoomRefId {
  return typeof v === 'string' && (ROOM_REF_IDS as readonly string[]).includes(v);
}

/**
 * Zimmertür nach DIN 18100/18101 (Baurichtmaß 875 × 2 000 mm): Wandöffnung 885 × 2 005 mm; lichter Durchgang durch
 * die Zarge je nach Zargenart etwa 811–819 × 1 968–1 972 mm. Bezugshöhe ist der lichte Durchgang (dort stößt man
 * an), die Zarge füllt die Wandöffnung, die Bekleidung steht 50 mm über.
 */
export const DOOR = {
  openingWidthMm: 885,
  openingHeightMm: 2005,
  clearWidthMm: 815,
  clearHeightMm: 1970,
  trimMm: 50,
  depthMm: 120,
} as const;

/** FIBA-Regeln (Basketball Equipment): Ring-Oberkante 3 050 mm, Spielbrett 1 800 × 1 050 mm ab 2 900 mm. */
export const RIM = {
  ringHeightMm: 3050,
  ringInnerDiameterMm: 450,
  /** Abstand Spielbrett-Vorderseite → Ring-Innenkante. */
  ringBoardGapMm: 151,
  boardWidthMm: 1800,
  boardHeightMm: 1050,
  boardBottomMm: 2900,
  boardThicknessMm: 30,
  /** Innenrechteck über dem Ring. */
  innerRectWidthMm: 590,
  innerRectHeightMm: 450,
} as const;

/** Typische Werte (keine Norm): Küche, Bartisch, Raumhöhe. */
export const WORKTOP = { heightMm: 900, widthMm: 600, depthMm: 600, topThicknessMm: 40 } as const;
export const WALL_CUPBOARD = { bottomMm: 1500, heightMm: 720, widthMm: 600, depthMm: 350 } as const;
export const BAR_TABLE = { heightMm: 1100, topDiameterMm: 600, topThicknessMm: 30, baseDiameterMm: 450 } as const;
export const CEILING = { heightMm: 2500, thicknessMm: 40, overhangMm: 400 } as const;

export interface RoomReference {
  id: RoomRefId;
  /** Bezugshöhe ab Boden (mm): Türdurchgang, Oberkante, Unterkante bzw. Ring-Oberkante. */
  heightMm: number;
  /** Kein Norm-/Regelwert, sondern ein üblicher Wert. */
  typical: boolean;
  label: string;
  /** Kurz: Norm/Regelwerk bzw. „typisch“. */
  basis: string;
  source: string;
}

interface RoomText {
  label: string;
  basis: string;
  source: string;
}

const de: Record<RoomRefId, RoomText> = {
  door: {
    label: 'Zimmertür (Durchgang)',
    basis: 'DIN 18100/18101',
    source:
      'Wandöffnung 885 × 2 005 mm nach DIN 18100 (Baurichtmaß 875 × 2 000 mm); lichter Durchgang durch die Zarge je nach Zargenart etwa 811–819 × 1 968–1 972 mm (Maßbezüge nach DIN 18101) – hier 815 × 1 970 mm.',
  },
  worktop: { label: 'Küchenarbeitsplatte', basis: 'typisch', source: 'Übliche Arbeitshöhe in Küchen (etwa 85–95 cm); Koordinationsmaße für Küchenmöbel regelt DIN EN 1116.' },
  wallCupboard: { label: 'Hängeschrank (Unterkante)', basis: 'typisch', source: 'Übliche Unterkante von Hängeschränken, etwa 50–60 cm über einer 90 cm hohen Arbeitsplatte.' },
  barTable: { label: 'Bartisch', basis: 'typisch', source: 'Übliche Höhe von Bar- und Stehtischen (etwa 1,05–1,15 m).' },
  basketballRim: {
    label: 'Basketballkorb (Ring)',
    basis: 'FIBA',
    source: 'FIBA-Regeln (Basketball Equipment): Oberkante des Rings 3 050 mm über dem Boden, Ring-Innendurchmesser 450–459 mm; Spielbrett 1 800 × 1 050 mm, Unterkante 2 900 mm.',
  },
  ceiling: { label: 'Raumdecke', basis: 'typisch', source: 'Übliche lichte Raumhöhe in Wohnungen; die Bauordnungen der Länder verlangen für Aufenthaltsräume meist mindestens 2,40 m.' },
};

const en: Record<RoomRefId, RoomText> = {
  door: {
    label: 'Interior door (clear passage)',
    basis: 'DIN 18100/18101',
    source:
      'Wall opening 885 × 2,005 mm per DIN 18100 (nominal size 875 × 2,000 mm); clear passage through the frame about 811–819 × 1,968–1,972 mm depending on the frame type (dimensions per DIN 18101) – here 815 × 1,970 mm.',
  },
  worktop: { label: 'Kitchen worktop', basis: 'typical', source: 'Usual working height in kitchens (about 85–95 cm); coordinating sizes for kitchen furniture are set out in EN 1116.' },
  wallCupboard: { label: 'Wall cupboard (bottom edge)', basis: 'typical', source: 'Usual bottom edge of wall cupboards, about 50–60 cm above a 90 cm worktop.' },
  barTable: { label: 'Bar table', basis: 'typical', source: 'Usual height of bar and standing tables (about 1.05–1.15 m).' },
  basketballRim: {
    label: 'Basketball hoop (ring)',
    basis: 'FIBA',
    source: 'FIBA rules (Basketball Equipment): top of the ring 3,050 mm above the floor, inside ring diameter 450–459 mm; backboard 1,800 × 1,050 mm, bottom edge 2,900 mm.',
  },
  ceiling: { label: 'Ceiling', basis: 'typical', source: 'Usual clear room height in German homes; the German state building codes mostly require at least 2.40 m for habitable rooms.' },
};

const fr: Record<RoomRefId, RoomText> = {
  door: {
    label: 'Porte intérieure (passage)',
    basis: 'DIN 18100/18101',
    source:
      'Baie de 885 × 2 005 mm selon DIN 18100 (dimension nominale 875 × 2 000 mm) ; passage libre dans l’huisserie d’environ 811–819 × 1 968–1 972 mm selon le type d’huisserie (cotes selon DIN 18101) – ici 815 × 1 970 mm.',
  },
  worktop: { label: 'Plan de travail de cuisine', basis: 'typique', source: 'Hauteur de travail usuelle en cuisine (environ 85–95 cm) ; les dimensions de coordination des meubles de cuisine relèvent de la norme EN 1116.' },
  wallCupboard: { label: 'Meuble haut (bord inférieur)', basis: 'typique', source: 'Bord inférieur usuel des meubles hauts, environ 50–60 cm au-dessus d’un plan de travail de 90 cm.' },
  barTable: { label: 'Table haute (bar)', basis: 'typique', source: 'Hauteur usuelle des tables hautes et mange-debout (environ 1,05–1,15 m).' },
  basketballRim: {
    label: 'Panier de basket (cercle)',
    basis: 'FIBA',
    source: 'Règles FIBA (équipement) : bord supérieur du cercle à 3 050 mm du sol, diamètre intérieur 450–459 mm ; panneau de 1 800 × 1 050 mm, bord inférieur à 2 900 mm.',
  },
  ceiling: { label: 'Plafond', basis: 'typique', source: 'Hauteur libre usuelle des logements en Allemagne ; les codes de construction des Länder exigent le plus souvent au moins 2,40 m pour les pièces de séjour.' },
};

const TEXT: Record<Locale, Record<RoomRefId, RoomText>> = { de, en, fr };

const HEIGHT: Record<RoomRefId, number> = {
  door: DOOR.clearHeightMm,
  worktop: WORKTOP.heightMm,
  wallCupboard: WALL_CUPBOARD.bottomMm,
  barTable: BAR_TABLE.heightMm,
  basketballRim: RIM.ringHeightMm,
  ceiling: CEILING.heightMm,
};

const TYPICAL: Record<RoomRefId, boolean> = { door: false, worktop: true, wallCupboard: true, barTable: true, basketballRim: false, ceiling: true };

function build(locale: Locale): RoomReference[] {
  return ROOM_REF_IDS.map((id) => ({ id, heightMm: HEIGHT[id], typical: TYPICAL[id], ...TEXT[locale][id] }));
}

const BY_LOCALE: Record<Locale, RoomReference[]> = { de: build('de'), en: build('en'), fr: build('fr') };

/** Alle Raum-Referenzen in der gewünschten Sprache (feste Reihenfolge). */
export function roomReferences(locale: Locale = 'de'): RoomReference[] {
  return BY_LOCALE[locale];
}

export function roomReferenceById(id: RoomRefId, locale: Locale = 'de'): RoomReference {
  return BY_LOCALE[locale].find((r) => r.id === id)!;
}

/** Passt bei dieser Höhe (Körpergröße + Schuhe, mm) nicht aufrecht durch den lichten Türdurchgang. */
export function exceedsDoor(heightMm: number): boolean {
  return heightMm > DOOR.clearHeightMm;
}

// ------------------------------------------------------------------------------------------ Aufstellung --

export interface Box3 {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}

/** Lokale Hüllbox je Gegenstand (Vorderseite +X, Breite entlang Z). */
export function roomRefBox(id: Exclude<RoomRefId, 'ceiling'>): { min: [number, number, number]; max: [number, number, number] } {
  switch (id) {
    case 'door': {
      const hw = DOOR.openingWidthMm / 2 + DOOR.trimMm;
      return { min: [-DOOR.depthMm / 2, 0, -hw], max: [DOOR.depthMm / 2, DOOR.openingHeightMm + DOOR.trimMm, hw] };
    }
    case 'worktop':
      return { min: [-WORKTOP.depthMm / 2, 0, -WORKTOP.widthMm / 2], max: [WORKTOP.depthMm / 2, WORKTOP.heightMm, WORKTOP.widthMm / 2] };
    case 'wallCupboard':
      // Rückwand bündig mit der Rückseite der Arbeitsplatte (gemeinsamer Platz „Küche“)
      return {
        min: [-WORKTOP.depthMm / 2, WALL_CUPBOARD.bottomMm, -WALL_CUPBOARD.widthMm / 2],
        max: [-WORKTOP.depthMm / 2 + WALL_CUPBOARD.depthMm, WALL_CUPBOARD.bottomMm + WALL_CUPBOARD.heightMm, WALL_CUPBOARD.widthMm / 2],
      };
    case 'barTable':
      return { min: [-BAR_TABLE.topDiameterMm / 2, 0, -BAR_TABLE.topDiameterMm / 2], max: [BAR_TABLE.topDiameterMm / 2, BAR_TABLE.heightMm, BAR_TABLE.topDiameterMm / 2] };
    case 'basketballRim': {
      const ring = rimRingCenterX() + RIM.ringInnerDiameterMm / 2 + 10;
      return { min: [RIM_BOARD_X - 160, 0, -RIM.boardWidthMm / 2], max: [ring, RIM.boardBottomMm + RIM.boardHeightMm, RIM.boardWidthMm / 2] };
    }
  }
}

/** Lage des Spielbretts (Rückseite, lokal x) – Ring davor. */
export const RIM_BOARD_X = -300;
/** Mittelpunkt des Rings (lokal x). */
export function rimRingCenterX(): number {
  return RIM_BOARD_X + RIM.boardThicknessMm + RIM.ringBoardGapMm + RIM.ringInnerDiameterMm / 2;
}

export type RoomAxis = 'x' | 'z';

export interface RoomSlot {
  /** Gegenstände im Platz (Arbeitsplatte und Hängeschrank teilen sich einen Platz „Küche“). */
  ids: Exclude<RoomRefId, 'ceiling'>[];
  /** Mitte des Platzes am Boden (Welt, mm). */
  center: [number, number, number];
  /** Drehung um die Hochachse (lokales +X → Kamera der Hauptansicht). */
  yaw: number;
  /** Breite entlang der Reihe (mm). */
  widthMm: number;
}

export interface RoomLayout {
  /** Richtung der Aufreihung (z: Frontansicht, x: Seitenansicht). */
  axis: RoomAxis;
  slots: RoomSlot[];
  /** Raumdecke über der ganzen Szene (Unterseite bei `CEILING.heightMm`). */
  ceiling: { min: [number, number, number]; max: [number, number, number] } | null;
  /** Hüllbox aller Gegenstände (mit Platz für die Beschriftungen) – für die Kamera. */
  bounds: { min: [number, number, number]; max: [number, number, number] } | null;
}

/** Abstand zur Reihe und zwischen den Gegenständen (mm). */
export const ROOM_GAP_MM = 250;
/** Platz über einem Gegenstand für seine Beschriftung (mm). */
export const ROOM_LABEL_ROOM_MM = 320;

/**
 * Aufstellung neben der Reihe: `axis = 'z'` (Personen nebeneinander, Frontansicht) – rechts im Bild, also zu
 * kleinerem z hin; `axis = 'x'` (Paar, Seitenansicht) – rechts im Bild, zu größerem x hin. Arbeitsplatte und
 * Hängeschrank teilen sich einen Platz. Die Raumdecke reicht über Reihe und Gegenstände (mit Überstand).
 */
export function roomLayout(ids: readonly RoomRefId[], row: Box3, axis: RoomAxis, gapMm = ROOM_GAP_MM): RoomLayout {
  const want = new Set(ids.filter(isRoomRefId));
  const groups: Exclude<RoomRefId, 'ceiling'>[][] = [];
  if (want.has('door')) groups.push(['door']);
  const kitchen = (['worktop', 'wallCupboard'] as const).filter((id) => want.has(id));
  if (kitchen.length) groups.push([...kitchen]);
  if (want.has('barTable')) groups.push(['barTable']);
  if (want.has('basketballRim')) groups.push(['basketballRim']);

  const yaw = axis === 'z' ? 0 : -Math.PI / 2;
  const min: [number, number, number] = [row.min[0], 0, row.min[2]];
  const max: [number, number, number] = [row.max[0], row.max[1], row.max[2]];
  const grow = (x: number, y: number, z: number) => {
    min[0] = Math.min(min[0], x);
    min[1] = Math.min(min[1], y);
    min[2] = Math.min(min[2], z);
    max[0] = Math.max(max[0], x);
    max[1] = Math.max(max[1], y);
    max[2] = Math.max(max[2], z);
  };
  const slots: RoomSlot[] = [];
  // Cursor: Kante der Reihe, von der aus nach außen aufgereiht wird
  let cursor = axis === 'z' ? row.min[2] - gapMm : row.max[0] + gapMm;
  for (const g of groups) {
    const boxes = g.map(roomRefBox);
    const zMin = Math.min(...boxes.map((b) => b.min[2]));
    const zMax = Math.max(...boxes.map((b) => b.max[2]));
    const width = zMax - zMin;
    // Mitte so, dass die lokale Breite [zMin, zMax] direkt an den Cursor anschließt
    const center: [number, number, number] = axis === 'z' ? [0, 0, cursor - zMax] : [cursor + zMax, 0, 0];
    cursor = axis === 'z' ? cursor - width - gapMm : cursor + width + gapMm;
    slots.push({ ids: g, center, yaw, widthMm: width });
    for (const b of boxes) {
      for (const x of [b.min[0], b.max[0]])
        for (const z of [b.min[2], b.max[2]]) {
          // lokales (x, z) → Welt: z-Achse unverändert; x-Achse: Drehung −90° (x' = −z, z' = x)
          const wx = axis === 'z' ? center[0] + x : center[0] - z;
          const wz = axis === 'z' ? center[2] + z : center[2] + x;
          grow(wx, 0, wz);
          grow(wx, b.max[1] + ROOM_LABEL_ROOM_MM, wz);
        }
    }
  }
  let ceiling: RoomLayout['ceiling'] = null;
  if (want.has('ceiling')) {
    const o = CEILING.overhangMm;
    ceiling = { min: [min[0] - o, CEILING.heightMm, min[2] - o], max: [max[0] + o, CEILING.heightMm + CEILING.thicknessMm, max[2] + o] };
    grow(ceiling.min[0], CEILING.heightMm + CEILING.thicknessMm + ROOM_LABEL_ROOM_MM / 2, ceiling.min[2]);
    grow(ceiling.max[0], 0, ceiling.max[2]);
  }
  if (!slots.length && !ceiling) return { axis, slots, ceiling, bounds: null };
  return { axis, slots, ceiling, bounds: { min, max } };
}
