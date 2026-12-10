/**
 * Umriss-Prüfung – Machbarkeit der Segmentierung auf synthetischen, realistischen Bildern (keine echten Fotos):
 * Hauttöne, Hintergründe, Körper gleicher Farbe am Ansatz, Hodensack, Schatten, Helligkeitsverlauf, Rauschen,
 * JPEG-ähnliche Kompression, Drehung, Zollstock oben/unten, Spitze richtig / zu weit / zu kurz markiert.
 *
 * Gemessen wird u. a. der Abstand des Umriss-Endes zur wahren Spitze (mm), wie viel vom Zollstock fälschlich im
 * Umriss landet und ob die Teilstriche im binarisierten Band erhalten bleiben.
 */
import { describe, expect, it } from 'vitest';
import { inspectSilhouette, PAL_BLACK, PAL_SHAPE, renderSilhouette, segmentSilhouette, type SilhouetteResult } from '@/domain/verification/silhouette';
import { BASE_SCENE, syntheticPhoto, type Scene } from '../fixtures/syntheticPenisPhoto';

interface Outcome {
  name: string;
  result: SilhouetteResult;
  /** Umriss-Ende minus wahre Spitze (mm, entlang der Achse). */
  endErr?: number;
  /** Umriss-Ende minus markierte Spitze (mm) – das sieht die Moderation. */
  endVsMarker?: number;
  /** Anteil des Zollstock-Körpers (zwischen 5 mm und Länge − 5 mm), der im Umriss liegt. */
  rulerInShape?: number;
  /** Anteil der Schaftfläche (mind. 1,5 mm innen), die fehlt. */
  missed?: number;
  /** Fläche außerhalb von Schaft/Eichel/Körper (mehr als 1,5 mm entfernt), die im Umriss liegt (Anteil der Umrissfläche). */
  spurious?: number;
  /** Anteil der Teilstrich-Pixel im Band, die schwarz sind, und der Zollstock-Fläche ohne Striche, die weiß ist. */
  ticksBlack?: number;
  rulerWhite?: number;
  /** Ergebnis der Prüfung, die auch die Moderation durchführt („ok“ oder Grund). */
  guard?: string;
}

function evaluate(name: string, over: Partial<Scene>): Outcome {
  const sc = { ...BASE_SCENE, ...over };
  const photo = syntheticPhoto(sc);
  const result = segmentSilhouette(photo.image, photo.measurement);
  if (!result.ok) return { name, result };
  const g = result.shape.geometry;
  const trueT = (photo.trueTip.x - g.base.x) * g.u.x + (photo.trueTip.y - g.base.y) * g.u.y;
  const idx = renderSilhouette(photo.image, result.shape);
  const inspected = inspectSilhouette(idx, sc.width, sc.height, photo.measurement);
  const guard = inspected.ok ? 'ok' : inspected.reason;
  const r = sc.diameter / 2;
  const { top, bottom, tick } = photo.rulerY;
  let rulerTot = 0;
  let rulerHit = 0;
  let shaftTot = 0;
  let shaftMiss = 0;
  let shapeTot = 0;
  let spurious = 0;
  let tickTot = 0;
  let tickBlack = 0;
  let bodyTot = 0;
  let bodyWhite = 0;
  const glansStart = sc.len - sc.glansLen;
  for (let y = 0; y < sc.height; y++) {
    for (let x = 0; x < sc.width; x++) {
      const v = idx[y * sc.width + x]!;
      const p = photo.toScene(x + 0.5, y + 0.5);
      const inShaft = p.x > 2 && p.x < glansStart && Math.abs(p.y) < r - 1.5;
      const inGlans = p.x >= glansStart && Math.hypot((p.x - glansStart) / sc.glansLen, p.y / (r * 1.06)) < 1 - 1.5 / Math.min(sc.glansLen, r);
      const nearObject =
        (p.x > -12 && p.x < glansStart + 3 && Math.abs(p.y) < r + 1.5) ||
        (p.x >= glansStart && Math.hypot((p.x - glansStart) / (sc.glansLen + 1.5), p.y / (r * 1.06 + 1.5)) < 1) ||
        p.x < sc.bodyOffset - 0.0018 * p.y * p.y + 1.5 ||
        (sc.scrotum && Math.hypot((p.x - 10) / 20.5, (p.y - (r + 20)) / 25.5) < 1);
      const inRulerBody = p.x > 5 && p.x < sc.len - 5 && p.y > top + 1 && p.y < bottom - 1;
      if (v === PAL_SHAPE) {
        shapeTot++;
        if (!nearObject) spurious++;
      }
      if (inShaft || inGlans) {
        shaftTot++;
        if (v !== PAL_SHAPE) shaftMiss++;
      }
      if (inRulerBody) {
        rulerTot++;
        if (v === PAL_SHAPE) rulerHit++;
      }
      // Teilstriche (nur Kern) innerhalb des Bands (±7 mm um die Strichkante)
      if (p.x > 3 && p.x < sc.len + 60 && Math.abs(p.y - tick) < 7 && p.y > top + 0.5 && p.y < bottom - 0.5) {
        const mm = Math.round(p.x);
        const tickLen = mm % 10 === 0 ? 6 : mm % 5 === 0 ? 4 : 2.5;
        // Pixelmitte höchstens einen halben Pixel neben der Strichmitte (Strichbreite 0,36 mm)
        if (Math.abs(p.x - mm) < Math.min(0.15, 0.5 / sc.ppm) && Math.abs(p.y - tick) < tickLen - 0.5) {
          tickTot++;
          if (v === PAL_BLACK) tickBlack++;
        }
      }
      // Zollstock-Fläche ohne Striche und Ziffern: 3,2–3,8 mm von der Strichkante, abseits der 5-mm- und 10-mm-Striche
      const dTick = Math.abs(p.y - tick);
      const five = Math.round(p.x / 5) * 5;
      if (p.x > 3 && p.x < sc.len + 60 && dTick > 3.2 && dTick < 3.8 && p.y > top && p.y < bottom && Math.abs(p.x - five) > 0.6 + 1 / sc.ppm && v !== PAL_SHAPE) {
        bodyTot++;
        if (v !== PAL_BLACK) bodyWhite++;
      }
    }
  }
  return {
    name,
    result,
    endErr: (result.shape.endPx - trueT) * g.mmPerPx,
    endVsMarker: result.stats.endOffsetMm,
    rulerInShape: rulerTot ? rulerHit / rulerTot : 0,
    missed: shaftTot ? shaftMiss / shaftTot : 0,
    spurious: shapeTot ? spurious / shapeTot : 0,
    ticksBlack: tickTot ? tickBlack / tickTot : 0,
    rulerWhite: bodyTot ? bodyWhite / bodyTot : 0,
    guard,
  };
}

/** Matrix: Hauttöne × Hintergründe (ohne Beige) mit wechselnden Störungen. */
function matrix(): [string, Partial<Scene>][] {
  const cases: [string, Partial<Scene>][] = [];
  const skins = ['light', 'medium', 'dark'] as const;
  const bgs = ['white', 'blue', 'green', 'darkgrey'] as const;
  let seed = 1;
  for (const skin of skins) {
    for (const background of bgs) {
      const variants: [string, Partial<Scene>][] = [
        ['Grundfall', {}],
        ['Drehung 9°, Zollstock unten', { rotationDeg: 9, rulerSide: 'below' }],
        ['Drehung −6°, Striche außen, gelber Zollstock', { rotationDeg: -6, tickEdge: 'far', ruler: 'yellow' }],
        ['Spitze 15 mm zu weit', { tipError: 15 }],
        ['Spitze 25 mm zu kurz, Zollstock unten, Striche außen, Drehung 4°', { tipError: -25, rulerSide: 'below', tickEdge: 'far', rotationDeg: 4 }],
        ['Hodensack, Körper 8 mm vor dem Nullpunkt', { scrotum: true, bodyOffset: 8 }],
        ['starker Verlauf, JPEG 60, Rauschen 5', { gradient: [0.35, 0.25], jpegQuality: 60, noise: 5 }],
        ['3 px/mm, schlaff kurz (90 mm, Ø 30)', { ppm: 3, width: 960, height: 540, len: 90, diameter: 30, glansLen: 24 }],
      ];
      for (const [label, v] of variants) cases.push([`${skin}/${background}: ${label}`, { skin, background, seed: seed++, ...v }]);
    }
  }
  return cases;
}

const fmt = (v: number | undefined, d = 1) => (v === undefined ? '–' : v.toFixed(d));

describe('Segmentierung auf synthetischen Bildern', () => {
  it('Matrix: Ende des Umrisses trifft die wahre Spitze, Zollstock bleibt draußen und lesbar', { timeout: 300_000 }, () => {
    const outcomes = matrix().map(([name, over]) => evaluate(name, over));
    const ok = outcomes.filter((o) => o.result.ok);
    const errs = ok.map((o) => Math.abs(o.endErr!)).sort((a, b) => a - b);
    const lines = outcomes.map((o) =>
      o.result.ok
        ? `${o.name.padEnd(78)} ok  Ende−Spitze ${fmt(o.endErr).padStart(5)} mm · Ende−Marke ${fmt(o.endVsMarker).padStart(6)} mm · Breite ${fmt(o.result.stats.widthMm)} · fehlt ${fmt(100 * o.missed!)} % · falsch ${fmt(100 * o.spurious!)} % · Zollstock im Umriss ${fmt(100 * o.rulerInShape!)} % · Striche schwarz ${fmt(100 * o.ticksBlack!)} % · Fläche weiß ${fmt(100 * o.rulerWhite!)} % · Prüfung ${o.guard}`
        : `${o.name.padEnd(78)} FEHLER ${o.result.reason}`,
    );
    const q = (p: number) => errs[Math.min(errs.length - 1, Math.floor(p * errs.length))] ?? NaN;
    console.warn(
      [
        ...lines,
        `Erfolgreich: ${ok.length}/${outcomes.length}`,
        `|Ende − wahre Spitze| (mm): Median ${fmt(q(0.5), 2)}, 90 % ${fmt(q(0.9), 2)}, max ${fmt(errs[errs.length - 1], 2)}`,
      ].join('\n'),
    );
    expect(ok.length).toBe(outcomes.length);
    for (const o of ok) {
      // 3 px/mm (Foto aus über 1 m Abstand): 1-mm-Striche sind nach Unschärfe und JPEG kaum noch aufgelöst
      const low = o.name.includes('3 px/mm');
      expect(Math.abs(o.endErr!), o.name).toBeLessThan(2.5);
      expect(o.rulerInShape!, o.name).toBeLessThan(low ? 0.06 : 0.01);
      expect(o.missed!, o.name).toBeLessThan(0.01);
      expect(o.spurious!, o.name).toBeLessThan(0.03);
      expect(o.ticksBlack!, o.name).toBeGreaterThan(low ? 0.25 : 0.7);
      expect(o.rulerWhite!, o.name).toBeGreaterThan(0.95);
      expect(o.guard, o.name).toBe('ok');
    }
  });
});

describe('Grenzfälle: geordnetes Scheitern statt falschem Umriss', () => {
  it('hautfarbener Untergrund → Fehler mit Grund (neu aufnehmen), kein Umriss', () => {
    const photo = syntheticPhoto({ background: 'skintone', skin: 'medium' });
    const r = segmentSilhouette(photo.image, photo.measurement);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(['low-contrast', 'no-end', 'leak', 'too-large']).toContain(r.reason);
  });

  it('kein Schaft im Korridor (nur Untergrund und Zollstock) → Fehler', () => {
    const photo = syntheticPhoto({ diameter: 0.01, glansLen: 0.01, bodyOffset: -60, shadow: false });
    expect(segmentSilhouette(photo.image, photo.measurement).ok).toBe(false);
  });

  it('Bildgröße passt nicht, Umfang oder unvollständige Messung, Korridor außerhalb des Fotos', () => {
    const photo = syntheticPhoto({ width: 640, height: 400, ppm: 2 });
    const m = photo.measurement;
    expect(segmentSilhouette({ ...photo.image, width: 639 }, m)).toEqual({ ok: false, reason: 'image-mismatch' });
    expect(segmentSilhouette(photo.image, { ...m, kind: 'penisGirth' })).toEqual({ ok: false, reason: 'unsupported' });
    expect(segmentSilhouette(photo.image, { ...m, points: [m.points[0]!] })).toEqual({ ok: false, reason: 'unsupported' });
    const outside = { ...m, points: [{ x: 630, y: 10 }, { x: 1200, y: 10 }] };
    expect(segmentSilhouette(photo.image, outside)).toEqual({ ok: false, reason: 'outside-image' });
  });
});
