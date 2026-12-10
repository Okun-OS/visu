/**
 * Umriss-Prüfung (Ergänzung 0.17.0): strenger PNG-Codec mit fester Palette, Prüfung des Umrissbilds auf Seite der
 * Moderation (nur Palettenfarben, Lage, Zusammenhang, Löcher, Rand) und die Erzeugung auf dem Gerät.
 */
import { deflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeIndexedPng, encodeIndexedPng, isPng } from '@/domain/verification/png';
import {
  inBand,
  inCorridor,
  inspectSilhouette,
  PAL_BLACK,
  PAL_SHAPE,
  PAL_WHITE,
  silhouetteGeometry,
  SILHOUETTE_COLORS,
} from '@/domain/verification/silhouette';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { inspectSilhouettePng, prepareSilhouette, type PreparedSilhouette } from '@/online/verification';
import { syntheticPhoto } from '../fixtures/syntheticPenisPhoto';

const PAL = SILHOUETTE_COLORS;

// --- Hilfen: PNG-Dateien „von Hand“ (für Fälschungen und fremde Formate) ------------------------------------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const td = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.from(data)]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function ihdr(w: number, h: number, depth: number, color: number, interlace = 0): Buffer {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(w, 0);
  b.writeUInt32BE(h, 4);
  b[8] = depth;
  b[9] = color;
  b[12] = interlace;
  return chunk('IHDR', b);
}
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const plte = (colors: readonly (readonly number[])[]) => chunk('PLTE', Uint8Array.from(colors.flat()));
const iend = () => chunk('IEND', new Uint8Array(0));
const bytes = (...parts: Buffer[]) => new Uint8Array(Buffer.concat(parts));

/** „Foto“ als echtes Truecolor-PNG (RGB, 8 Bit) mit Verlauf und Rauschen. */
function photoPng(w: number, h: number): Uint8Array {
  const raw = Buffer.alloc(h * (1 + 3 * w));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (1 + 3 * w) + 1 + 3 * x;
      raw[o] = (x * 7 + y) & 255;
      raw[o + 1] = (y * 5) & 255;
      raw[o + 2] = (x ^ y) & 255;
    }
  return bytes(SIG, ihdr(w, h, 8, 2), chunk('IDAT', deflateSync(raw)), iend());
}

/** Palettenbild mit 2 Bit je Pixel aus Indizes (Filter frei wählbar, für Fälschungen). */
function packed(w: number, h: number, idx: (x: number, y: number) => number, filter = 0): Buffer {
  const rb = Math.ceil(w / 4);
  const raw = Buffer.alloc(h * (1 + rb));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + rb)] = filter;
    for (let x = 0; x < w; x++) raw[y * (1 + rb) + 1 + (x >> 2)]! |= (idx(x, y) & 3) << (6 - 2 * (x & 3));
  }
  return raw;
}

describe('PNG-Codec (Palette, 2 Bit)', () => {
  it('Hin und zurück exakt, auch bei Breiten, die kein Vielfaches von 4 sind; keine Metadaten-Blöcke', async () => {
    const w = 13;
    const h = 7;
    const idx = Uint8Array.from({ length: w * h }, (_, i) => (i * 7) % 3);
    const png = await encodeIndexedPng(idx, w, h, PAL);
    expect(isPng(png)).toBe(true);
    const types = [];
    for (let at = 8; at < png.length; ) {
      const len = new DataView(png.buffer).getUint32(at);
      types.push(String.fromCharCode(...png.subarray(at + 4, at + 8)));
      at += 12 + len;
    }
    expect(types).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
    const r = await decodeIndexedPng(png, { palette: PAL, maxPixels: 1000 });
    expect(r.ok && Array.from(r.image.indices)).toEqual(Array.from(idx));
    await expect(encodeIndexedPng(Uint8Array.from([3]), 1, 1, PAL)).rejects.toThrow();
  });

  it('lehnt JPEG, Truecolor-Fotos, fremde Paletten, Zusatzblöcke, falsche Prüfsummen und Datenfehler ab', async () => {
    const dec = (b: Uint8Array, maxPixels = 10_000) => decodeIndexedPng(b, { palette: PAL, maxPixels });
    const reason = async (b: Uint8Array, maxPixels?: number) => {
      const r = await dec(b, maxPixels);
      return r.ok ? 'ok' : r.reason;
    };
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(await reason(jpeg)).toBe('not-png');
    expect(await reason(photoPng(16, 16))).toBe('format');
    const ok = (extra: Buffer[] = [], pal = PAL as readonly (readonly number[])[], raw = packed(8, 8, () => 1)) =>
      bytes(SIG, ihdr(8, 8, 2, 3), plte(pal), ...extra, chunk('IDAT', deflateSync(raw)), iend());
    expect(await reason(ok())).toBe('ok');
    // Palette mit anderen Farben oder mit 256 Einträgen (quantisiertes Foto)
    expect(await reason(ok([], [PAL[0]!, [0x1f, 0x6f, 0x79], PAL[2]!]))).toBe('palette');
    expect(await reason(ok([], Array.from({ length: 256 }, (_, i) => [i, i, i])))).toBe('palette');
    // Zusatzblöcke (Text, Gamma) sind nicht erlaubt – auch nicht hinter PLTE
    expect(await reason(ok([chunk('tEXt', Buffer.from('Kommentar'))]))).toBe('structure');
    expect(await reason(bytes(SIG, ihdr(8, 8, 2, 3), chunk('gAMA', Buffer.alloc(4)), plte(PAL), chunk('IDAT', deflateSync(packed(8, 8, () => 0))), iend()))).toBe('structure');
    // Interlacing, 8 Bit Palette
    expect(await reason(bytes(SIG, ihdr(8, 8, 2, 3, 1), plte(PAL), chunk('IDAT', deflateSync(packed(8, 8, () => 0))), iend()))).toBe('format');
    expect(await reason(bytes(SIG, ihdr(8, 8, 8, 3), plte(PAL), chunk('IDAT', deflateSync(Buffer.alloc(8 * 9))), iend()))).toBe('format');
    // Falsche Prüfsumme
    const bad = ok();
    bad[bad.length - 20] = bad[bad.length - 20]! ^ 0xff;
    expect(['crc', 'data']).toContain(await reason(bad));
    // Index 3 (nicht in der Palette), Filter ≠ 0, falsche Datenlänge, „ZIP-Bombe“, Daten nach IEND, zu groß
    expect(await reason(ok([], PAL, packed(8, 8, (x) => (x === 3 ? 3 : 0))))).toBe('data');
    expect(await reason(ok([], PAL, packed(8, 8, () => 0, 1)))).toBe('data');
    expect(await reason(ok([], PAL, Buffer.alloc(10)))).toBe('data');
    expect(await reason(ok([], PAL, Buffer.alloc(50_000_000)))).toBe('data');
    expect(await reason(bytes(Buffer.from(ok()), Buffer.from([0, 0, 0, 0])))).toBe('structure');
    expect(await reason(ok(), 63)).toBe('format');
    // Füllbits am Zeilenende müssen 0 sein (Breite 7 → 1 Pixel Füllung)
    const raw7 = packed(7, 2, () => 0);
    raw7[2] = 0b00000011;
    expect(await reason(bytes(SIG, ihdr(7, 2, 2, 3), plte(PAL), chunk('IDAT', deflateSync(raw7)), iend()))).toBe('data');
  });
});

describe('Erzeugen auf dem Gerät und Prüfen wie die Moderation', () => {
  let photo: ReturnType<typeof syntheticPhoto>;
  let prepared: PreparedSilhouette;
  beforeAll(async () => {
    photo = syntheticPhoto({ ppm: 3, width: 900, height: 520, skin: 'medium', background: 'blue' });
    const r = await prepareSilhouette(photo.image, photo.measurement);
    if (!r.ok) throw new Error(`Umriss erwartet, erhalten ${r.reason}`);
    prepared = r.silhouette;
  });

  it('gültiges Umrissbild: nur drei Palettenfarben, Umriss im Korridor, Schwarz im Band; Vorschau = gesendete Bytes', async () => {
    const m = photo.measurement;
    expect(prepared.image.width).toBe(m.image.width);
    expect(prepared.image.height).toBe(m.image.height);
    expect(prepared.png.length).toBeLessThan(200_000);
    const r = await inspectSilhouettePng(prepared.png, m);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Array.from(r.image.indices)).toEqual(Array.from(prepared.image.indices));
    const g = silhouetteGeometry(m)!;
    const counts = [0, 0, 0];
    for (let y = 0; y < m.image.height; y++)
      for (let x = 0; x < m.image.width; x++) {
        const v = r.image.indices[y * m.image.width + x]!;
        counts[v]!++;
        if (v === PAL_SHAPE) expect(inCorridor(g, x + 0.5, y + 0.5, 1)).toBe(true);
        if (v === PAL_BLACK) expect(inBand(g, x + 0.5, y + 0.5, 1)).toBe(true);
      }
    expect(counts[PAL_SHAPE]).toBeGreaterThan(1000);
    expect(counts[PAL_BLACK]).toBeGreaterThan(100);
    expect(Math.abs(r.info.endOffsetMm)).toBeLessThan(2);
    expect(Math.abs(prepared.stats.endOffsetMm - r.info.endOffsetMm)).toBeLessThan(1);
  });

  it('lehnt ab: Truecolor-Foto, JPEG, falsche Größe, Schwarz außerhalb des Bands, Umriss außerhalb des Korridors', async () => {
    const m = photo.measurement;
    const { width: W, height: H } = m.image;
    const why = async (b: Uint8Array) => {
      const r = await inspectSilhouettePng(b, m);
      return r.ok ? 'ok' : r.reason;
    };
    expect(await why(photoPng(W, H))).toBe('format');
    expect(await why(Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, ...new Array<number>(500).fill(7)]))).toBe('not-png');
    expect(await why(await encodeIndexedPng(new Uint8Array(100 * 50), 100, 50, PAL))).toBe('size');
    const g = silhouetteGeometry(m)!;
    const edit = async (fn: (idx: Uint8Array) => void) => {
      const idx = Uint8Array.from(prepared.image.indices);
      fn(idx);
      return why(await encodeIndexedPng(idx, W, H, PAL));
    };
    // ein schwarzer Pixel weit weg vom Zollstock
    expect(await edit((idx) => (idx[(H - 3) * W + 2] = PAL_BLACK))).toBe('black-outside');
    // Umrissfarbe außerhalb des Korridors
    expect(await edit((idx) => (idx[2 * W + W - 3] = PAL_SHAPE))).toBe('shape-outside');
    // leeres Bild
    expect(await why(await encodeIndexedPng(new Uint8Array(W * H), W, H, PAL))).toBe('empty');
    expect(inspectSilhouette(new Uint8Array(W * H), W, H, { ...m, kind: 'penisGirth' })).toEqual({ ok: false, reason: 'geometry' });
    expect(g.mmPerPx).toBeGreaterThan(0);
  });

  it('lehnt gerasterte Fotos im Korridor ab (Punktraster, Linienraster, Löcher)', async () => {
    const m = photo.measurement;
    const { width: W, height: H } = m.image;
    const g = silhouetteGeometry(m)!;
    const why = async (fn: (x: number, y: number) => number) => {
      const idx = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inCorridor(g, x + 0.5, y + 0.5, -3)) idx[y * W + x] = fn(x, y);
      const r = await inspectSilhouettePng(await encodeIndexedPng(idx, W, H, PAL), m);
      return r.ok ? 'ok' : r.reason;
    };
    // Fehlerdiffusion/Schachbrett: viele Einzelpunkte
    expect(await why((x, y) => ((x + y) % 2 ? PAL_SHAPE : PAL_WHITE))).toBe('fragmented');
    // Halbton mit großen Punkten → viele Teilflächen
    expect(await why((x, y) => (Math.hypot((x % 12) - 6, (y % 12) - 6) < 4 ? PAL_SHAPE : PAL_WHITE))).toBe('fragmented');
    // Umgekehrter Halbton: zusammenhängende Fläche mit vielen kleinen bzw. dichten Löchern
    expect(await why((x, y) => (Math.hypot((x % 12) - 6, (y % 12) - 6) < 3 ? PAL_WHITE : PAL_SHAPE))).toBe('holes');
    expect(await why((x, y) => (Math.hypot((x % 6) - 3, (y % 6) - 3) < 2 ? PAL_WHITE : PAL_SHAPE))).toBe('ragged');
    // Wenige große Löcher (z. B. Augen, Konturen)
    expect(await why((x, y) => (Math.hypot(((x - 150) % 60) - 30, ((y - 30) % 60) - 30) < 12 ? PAL_WHITE : PAL_SHAPE))).toBe('holes');
    // Zeilenraster (Streifen) → zerfällt in Teile
    expect(await why((_, y) => (y % 3 === 0 ? PAL_WHITE : PAL_SHAPE))).toBe('fragmented');
    // Kamm/Baum aus breiten Linien (zusammenhängend, ohne Löcher, glatter Rand) – aber mehrere Abschnitte je
    // Querschnitt: so ließe sich eine Strichzeichnung verstecken
    const A = (x: number, y: number) => {
      const t = (x + 0.5 - g.base.x) * g.u.x + (y + 0.5 - g.base.y) * g.u.y;
      const s = (x + 0.5 - g.base.x) * g.n.x + (y + 0.5 - g.base.y) * g.n.y;
      return { t, s };
    };
    expect(
      await why((x, y) => {
        const { t, s } = A(x, y);
        return t < 12 || Math.abs(s) % 24 < 10 ? PAL_SHAPE : PAL_WHITE;
      }),
    ).toBe('cross-sections');
    // Volle Fläche im Korridor ist formal ein Umriss (Plausibilität prüft der Mensch)
    expect(await why(() => PAL_SHAPE)).toBe('ok');
  });

  it('nur Penislänge: Umfang hat keine Umriss-Prüfung', async () => {
    const m: PhotoMeasurement = { ...photo.measurement, kind: 'penisGirth' };
    expect(await prepareSilhouette(photo.image, m)).toEqual({ ok: false, reason: 'unsupported' });
  });
});
