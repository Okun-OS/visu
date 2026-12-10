/**
 * Minimaler, **strenger** PNG-Codec für Umrissbilder (ADR-0019, Ergänzung 0.17.0) – rein, ohne DOM.
 *
 * Format (genau so, sonst abgelehnt): Signatur, `IHDR` (Palette, 2 Bit je Pixel, ohne Interlacing), `PLTE` mit exakt der
 * vereinbarten Palette, ein oder mehrere `IDAT` (zlib), `IEND` – keine weiteren Blöcke (keine Metadaten, kein Gamma,
 * kein Farbprofil, keine Transparenz), alle Prüfsummen korrekt, jede Zeile mit Filter 0, Füllbits 0.
 *
 * Die Moderation decodiert das entschlüsselte Bild **selbst** mit diesem Code (nie mit dem PNG-Decoder des Browsers)
 * und zeichnet die Palettenindizes direkt in Pixel. Ein manipuliertes „Umrissbild“ (Foto, JPEG, andere Palette) wird
 * so erkannt, bevor irgendetwas angezeigt wird. Entpacken ist auf die erwartete Größe begrenzt (keine „ZIP-Bomben“).
 */

export type Palette = readonly (readonly [number, number, number])[];

export type PngRejection =
  /** Keine PNG-Signatur (z. B. JPEG). */
  | 'not-png'
  /** Blockfolge, Blocklänge oder unbekannter Block. */
  | 'structure'
  /** Prüfsumme falsch. */
  | 'crc'
  /** Kopf: nicht Palette/2 Bit, Interlacing, Größe. */
  | 'format'
  /** Palette weicht ab. */
  | 'palette'
  /** Bilddaten: Länge, Filter, Index außerhalb der Palette, Füllbits. */
  | 'data';

export interface DecodedIndexedPng {
  width: number;
  height: number;
  /** Palettenindizes, zeilenweise (ein Byte je Pixel). */
  indices: Uint8Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const BIT_DEPTH = 2;
const COLOR_TYPE_PALETTE = 3;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG-Signatur? */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIGNATURE.every((b, i) => bytes[i] === b);
}

/** Datenstrom aus einem Puffer (ohne `Blob.stream()` – das fehlt in manchen Umgebungen). */
function streamOf(data: Uint8Array<ArrayBuffer>): ReadableStream<BufferSource> {
  return new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  });
}

async function readAll(stream: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const rowBytes = (width: number) => Math.ceil((width * BIT_DEPTH) / 8);

/**
 * Codiert Palettenindizes (0…palette.length − 1, höchstens 4 Farben) als PNG mit 2 Bit je Pixel. Keine Metadaten.
 */
export async function encodeIndexedPng(indices: Uint8Array, width: number, height: number, palette: Palette): Promise<Uint8Array<ArrayBuffer>> {
  if (palette.length < 1 || palette.length > 4 || indices.length !== width * height || width < 1 || height < 1) throw new Error('png: Eingabe ungültig');
  const rb = rowBytes(width);
  const raw = new Uint8Array(new ArrayBuffer(height * (1 + rb)));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + rb);
    // Filterbyte 0 (keiner); Indizes MSB zuerst
    for (let x = 0; x < width; x++) {
      const v = indices[y * width + x]!;
      if (v >= palette.length) throw new Error('png: Index außerhalb der Palette');
      raw[row + 1 + (x >> 2)] = raw[row + 1 + (x >> 2)]! | (v << (6 - 2 * (x & 3)));
    }
  }
  const compressed = await readAll(streamOf(raw).pipeThrough(new CompressionStream('deflate')), Number.MAX_SAFE_INTEGER);
  if (!compressed) throw new Error('png: Kompression fehlgeschlagen');
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr.set([BIT_DEPTH, COLOR_TYPE_PALETTE, 0, 0, 0], 8);
  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((c, i) => plte.set(c, i * 3));
  const chunks: [string, Uint8Array][] = [
    ['IHDR', ihdr],
    ['PLTE', plte],
    ['IDAT', compressed],
    ['IEND', new Uint8Array(0)],
  ];
  const size = 8 + chunks.reduce((n, [, d]) => n + 12 + d.length, 0);
  const out = new Uint8Array(new ArrayBuffer(size));
  out.set(SIGNATURE, 0);
  let at = 8;
  const view = new DataView(out.buffer);
  for (const [type, data] of chunks) {
    view.setUint32(at, data.length);
    for (let i = 0; i < 4; i++) out[at + 4 + i] = type.charCodeAt(i);
    out.set(data, at + 8);
    view.setUint32(at + 8 + data.length, crc32(out, at + 4, at + 8 + data.length));
    at += 12 + data.length;
  }
  return out;
}

/**
 * Decodiert ein PNG **nur**, wenn es genau dem Umrissformat mit der erwarteten Palette entspricht. `maxPixels`
 * begrenzt Speicher und Rechenzeit (Breite × Höhe).
 */
export async function decodeIndexedPng(
  bytes: Uint8Array,
  expected: { palette: Palette; maxPixels: number },
): Promise<{ ok: true; image: DecodedIndexedPng } | { ok: false; reason: PngRejection }> {
  if (!isPng(bytes)) return { ok: false, reason: 'not-png' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** Erlaubte Folge: IHDR → PLTE → IDAT (ein- oder mehrfach, zusammenhängend) → IEND. */
  const NEXT: Record<string, string[]> = { start: ['IHDR'], IHDR: ['PLTE'], PLTE: ['IDAT'], IDAT: ['IDAT', 'IEND'] };
  let prev = 'start';
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  let at = 8;
  let ended = false;
  while (at < bytes.length) {
    if (ended || at + 12 > bytes.length) return { ok: false, reason: 'structure' };
    const len = view.getUint32(at);
    if (at + 12 + len > bytes.length) return { ok: false, reason: 'structure' };
    const type = String.fromCharCode(bytes[at + 4]!, bytes[at + 5]!, bytes[at + 6]!, bytes[at + 7]!);
    if (crc32(bytes, at + 4, at + 8 + len) !== view.getUint32(at + 8 + len)) return { ok: false, reason: 'crc' };
    const data = bytes.subarray(at + 8, at + 8 + len);
    if (!(NEXT[prev] ?? []).includes(type)) return { ok: false, reason: 'structure' };
    prev = type;
    if (type === 'IHDR') {
      if (len !== 13) return { ok: false, reason: 'structure' };
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      const [depth, color, comp, filter, interlace] = [data[8], data[9], data[10], data[11], data[12]];
      if (depth !== BIT_DEPTH || color !== COLOR_TYPE_PALETTE || comp !== 0 || filter !== 0 || interlace !== 0) return { ok: false, reason: 'format' };
      if (width < 1 || height < 1 || width * height > expected.maxPixels) return { ok: false, reason: 'format' };
    } else if (type === 'PLTE') {
      if (len !== expected.palette.length * 3) return { ok: false, reason: 'palette' };
      for (let i = 0; i < expected.palette.length; i++) {
        const c = expected.palette[i]!;
        if (data[i * 3] !== c[0] || data[i * 3 + 1] !== c[1] || data[i * 3 + 2] !== c[2]) return { ok: false, reason: 'palette' };
      }
    } else if (type === 'IDAT') {
      idat.push(data);
    } else {
      if (len !== 0) return { ok: false, reason: 'structure' };
      ended = true;
    }
    at += 12 + len;
  }
  if (!ended || idat.length === 0) return { ok: false, reason: 'structure' };
  const rb = rowBytes(width);
  const expectedRaw = height * (1 + rb);
  const zipped = new Uint8Array(new ArrayBuffer(idat.reduce((n, d) => n + d.length, 0)));
  let o = 0;
  for (const d of idat) {
    zipped.set(d, o);
    o += d.length;
  }
  let raw: Uint8Array | null;
  try {
    raw = await readAll(streamOf(zipped).pipeThrough(new DecompressionStream('deflate')), expectedRaw);
  } catch {
    return { ok: false, reason: 'data' };
  }
  if (!raw || raw.length !== expectedRaw) return { ok: false, reason: 'data' };
  const indices = new Uint8Array(width * height);
  const n = expected.palette.length;
  const pad = rb * 4 - width;
  for (let y = 0; y < height; y++) {
    const row = y * (1 + rb);
    if (raw[row] !== 0) return { ok: false, reason: 'data' };
    for (let x = 0; x < width; x++) {
      const v = (raw[row + 1 + (x >> 2)]! >> (6 - 2 * (x & 3))) & 3;
      if (v >= n) return { ok: false, reason: 'data' };
      indices[y * width + x] = v;
    }
    // Füllbits am Zeilenende müssen 0 sein
    if (pad > 0 && (raw[row + rb]! & ((1 << (2 * pad)) - 1)) !== 0) return { ok: false, reason: 'data' };
  }
  return { ok: true, image: { width, height, indices } };
}
