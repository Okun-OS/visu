/**
 * Raum-Referenzen in Originalgröße: Werte und Quellen (alle Sprachen), Tür-Hinweis, Aufstellung neben der Reihe.
 */
import { describe, expect, it } from 'vitest';
import {
  BAR_TABLE,
  CEILING,
  DOOR,
  exceedsDoor,
  isRoomRefId,
  RIM,
  ROOM_GAP_MM,
  ROOM_REF_IDS,
  roomLayout,
  roomRefBox,
  roomReferenceById,
  roomReferences,
  WALL_CUPBOARD,
  WORKTOP,
  type Box3,
} from '@/domain/comparison/roomReferences';

const ROW: Box3 = { min: [-200, 0, -700], max: [300, 2200, 700] };

describe('Raum-Referenzen: Werte und Quellen', () => {
  it('Bezugshöhen: Norm- bzw. Regelwerte und typische Werte', () => {
    expect(DOOR.openingWidthMm).toBe(885);
    expect(DOOR.openingHeightMm).toBe(2005);
    expect(roomReferenceById('door').heightMm).toBe(DOOR.clearHeightMm);
    expect(DOOR.clearHeightMm).toBeLessThan(DOOR.openingHeightMm);
    expect(DOOR.clearWidthMm).toBeLessThan(DOOR.openingWidthMm);
    expect(roomReferenceById('basketballRim').heightMm).toBe(3050);
    expect(RIM.boardWidthMm).toBe(1800);
    expect(RIM.boardHeightMm).toBe(1050);
    expect(RIM.boardBottomMm).toBe(2900);
    expect(roomReferenceById('worktop').heightMm).toBe(WORKTOP.heightMm);
    expect(WORKTOP.heightMm).toBe(900);
    expect(roomReferenceById('barTable').heightMm).toBe(BAR_TABLE.heightMm);
    expect(BAR_TABLE.heightMm).toBe(1100);
    expect(roomReferenceById('wallCupboard').heightMm).toBe(WALL_CUPBOARD.bottomMm);
    expect(WALL_CUPBOARD.bottomMm).toBe(1500);
    expect(roomReferenceById('ceiling').heightMm).toBe(CEILING.heightMm);
    expect(CEILING.heightMm).toBe(2500);
    const typical = roomReferences().filter((r) => r.typical).map((r) => r.id);
    expect(typical.sort()).toEqual(['barTable', 'ceiling', 'wallCupboard', 'worktop']);
  });

  it('In allen Sprachen benannt, mit Grundlage und Quelle; „typisch“ wo keine Norm', () => {
    const typicalWord = { de: 'typisch', en: 'typical', fr: 'typique' } as const;
    for (const l of ['de', 'en', 'fr'] as const) {
      const list = roomReferences(l);
      expect(list.map((r) => r.id)).toEqual([...ROOM_REF_IDS]);
      for (const r of list) {
        expect(r.label.length).toBeGreaterThan(3);
        expect(r.source.length).toBeGreaterThan(20);
        expect(r.basis).toBe(r.typical ? typicalWord[l] : r.id === 'door' ? 'DIN 18100/18101' : 'FIBA');
      }
    }
    expect(roomReferenceById('door', 'de').source).toContain('DIN 18100');
    expect(roomReferenceById('basketballRim', 'en').source).toContain('3,050 mm');
    expect(isRoomRefId('door')).toBe(true);
    expect(isRoomRefId('window')).toBe(false);
  });

  it('Tür: passt nicht aufrecht, sobald höher als der lichte Durchgang', () => {
    expect(exceedsDoor(DOOR.clearHeightMm)).toBe(false);
    expect(exceedsDoor(DOOR.clearHeightMm + 1)).toBe(true);
    expect(exceedsDoor(1780 + 80)).toBe(false);
    expect(exceedsDoor(1950 + 30)).toBe(true);
  });
});

/** Hüllbox eines Platzes in Weltkoordinaten (aus den lokalen Boxen seiner Gegenstände). */
function slotWorld(s: ReturnType<typeof roomLayout>['slots'][number]): { min: [number, number, number]; max: [number, number, number] } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (const id of s.ids) {
    const b = roomRefBox(id);
    for (const x of [b.min[0], b.max[0]])
      for (const z of [b.min[2], b.max[2]]) {
        const c = Math.cos(s.yaw);
        const sn = Math.sin(s.yaw);
        xs.push(s.center[0] + x * c + z * sn);
        zs.push(s.center[2] - x * sn + z * c);
      }
  }
  return { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 0, Math.max(...zs)] };
}

describe('Raum-Referenzen: Aufstellung', () => {
  it('Frontansicht: rechts neben der Reihe (kleineres z), lückenlos ohne Überschneidung', () => {
    const lay = roomLayout(['basketballRim', 'door', 'barTable'], ROW, 'z');
    expect(lay.slots.map((s) => s.ids)).toEqual([['door'], ['barTable'], ['basketballRim']]);
    let edge = ROW.min[2] - ROOM_GAP_MM;
    for (const s of lay.slots) {
      const w = slotWorld(s);
      expect(w.max[2]).toBeCloseTo(edge, 6);
      expect(w.max[2] - w.min[2]).toBeCloseTo(s.widthMm, 6);
      edge = w.min[2] - ROOM_GAP_MM;
    }
    // Tür: Außenbreite = Wandöffnung + Bekleidung
    expect(lay.slots[0]!.widthMm).toBe(DOOR.openingWidthMm + 2 * DOOR.trimMm);
    expect(lay.slots[2]!.widthMm).toBe(RIM.boardWidthMm);
    // Hüllbox enthält Reihe und Gegenstände (Spielbrett bis 3 950 mm, plus Platz für die Beschriftung)
    expect(lay.bounds!.min[2]).toBeLessThanOrEqual(slotWorld(lay.slots[2]!).min[2]);
    expect(lay.bounds!.max[2]).toBe(ROW.max[2]);
    expect(lay.bounds!.max[1]).toBeGreaterThan(RIM.boardBottomMm + RIM.boardHeightMm);
    expect(lay.ceiling).toBeNull();
  });

  it('Seitenansicht (Paar): rechts des Paares (größeres x), Vorderseite zur Kamera', () => {
    const lay = roomLayout(['door', 'worktop'], ROW, 'x');
    expect(lay.axis).toBe('x');
    const door = slotWorld(lay.slots[0]!);
    expect(door.min[0]).toBeCloseTo(ROW.max[0] + ROOM_GAP_MM, 6);
    expect(lay.slots[0]!.yaw).toBeCloseTo(-Math.PI / 2, 12);
    // lokales +X (Vorderseite) zeigt zu +Z (Kamera der Seitenansicht)
    const s = lay.slots[0]!;
    expect(-Math.sin(s.yaw)).toBeCloseTo(1, 12);
    const kitchen = slotWorld(lay.slots[1]!);
    expect(kitchen.min[0]).toBeCloseTo(door.max[0] + ROOM_GAP_MM, 6);
  });

  it('Arbeitsplatte und Hängeschrank teilen sich einen Platz', () => {
    const lay = roomLayout(['wallCupboard', 'worktop'], ROW, 'z');
    expect(lay.slots).toHaveLength(1);
    expect(lay.slots[0]!.ids).toEqual(['worktop', 'wallCupboard']);
    const cup = roomRefBox('wallCupboard');
    expect(cup.min[1]).toBe(1500);
    expect(cup.max[1]).toBe(1500 + WALL_CUPBOARD.heightMm);
  });

  it('Raumdecke über der ganzen Szene; nichts gewählt → keine Hüllbox', () => {
    const lay = roomLayout(['ceiling', 'door'], ROW, 'z');
    const c = lay.ceiling!;
    expect(c.min[1]).toBe(CEILING.heightMm);
    expect(c.min[2]).toBeLessThan(slotWorld(lay.slots[0]!).min[2]);
    expect(c.max[2]).toBeGreaterThan(ROW.max[2]);
    expect(c.min[0]).toBeLessThan(ROW.min[0]);
    expect(lay.bounds!.max[1]).toBeGreaterThan(CEILING.heightMm);
    expect(roomLayout([], ROW, 'z').bounds).toBeNull();
    // Ungültige Kennungen werden ignoriert
    expect(roomLayout(['window' as never], ROW, 'z').slots).toEqual([]);
  });
});
