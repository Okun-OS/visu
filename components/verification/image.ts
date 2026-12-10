'use client';
/**
 * Foto-Verarbeitung für die Foto-Messung – ausschließlich im Arbeitsspeicher.
 *
 * Jedes Foto wird sofort über ein Canvas neu als JPEG codiert: Dabei gehen alle Metadaten (EXIF, GPS, Gerät,
 * Vorschaubilder) verloren; die Ausrichtung aus EXIF wird vorher angewendet. Das Ergebnis wird nie gespeichert
 * (kein IndexedDB/localStorage/Cache) und von dieser Funktion nicht hochgeladen.
 */

export interface ProcessedPhoto {
  /** Neu codiertes JPEG ohne Metadaten. */
  blob: Blob;
  width: number;
  height: number;
}

/** Größte Kantenlänge nach dem Neucodieren (begrenzt den Speicherbedarf; reicht für Antipp-Genauigkeit). */
export const MAX_PHOTO_SIDE = 4096;
const JPEG_QUALITY = 0.92;

/** Frisch mit der Kamera-App aufgenommen? (Datei über `capture` und höchstens so alt.) */
export const LIVE_FILE_MAX_AGE_MS = 2 * 60 * 1000;

function fitSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

function encode(source: CanvasImageSource, srcW: number, srcH: number, maxSide: number): Promise<ProcessedPhoto> {
  const { width, height } = fitSize(srcW, srcH, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas'));
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise<ProcessedPhoto>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        // Canvas-Speicher sofort freigeben
        canvas.width = 0;
        canvas.height = 0;
        if (blob) resolve({ blob, width, height });
        else reject(new Error('encode'));
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      // Fallback unten (z. B. ältere Browser ohne Optionen)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Datei (Kamera-App oder Galerie) → JPEG ohne Metadaten. */
export async function reencodeImageFile(file: Blob, maxSide = MAX_PHOTO_SIDE): Promise<ProcessedPhoto> {
  const d = await decode(file);
  try {
    return await encode(d.source, d.width, d.height, maxSide);
  } finally {
    d.release();
  }
}

/**
 * Foto (JPEG aus der Foto-Messung) → Pixel im Arbeitsspeicher, für die Umriss-Erzeugung auf dem Gerät. Die
 * Zeichenfläche wird danach sofort freigegeben; die Pixel verlassen das Gerät nie.
 */
export async function decodeToImageData(blob: Blob): Promise<ImageData> {
  const d = await decode(blob);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = d.width;
    canvas.height = d.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(d.source, 0, 0, d.width, d.height);
    return ctx.getImageData(0, 0, d.width, d.height);
  } finally {
    d.release();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Aktuelles Bild der Live-Vorschau → JPEG ohne Metadaten. */
export function captureVideoFrame(video: HTMLVideoElement, maxSide = MAX_PHOTO_SIDE): Promise<ProcessedPhoto> {
  if (!video.videoWidth || !video.videoHeight) return Promise.reject(new Error('video'));
  return encode(video, video.videoWidth, video.videoHeight, maxSide);
}

/** Live-Kamera verfügbar (sicherer Kontext, Media Devices API)? */
export function canUseLiveCamera(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
}

/** Rückkamera bevorzugt, hohe Auflösung erwünscht, kein Ton. */
export function openRearCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
  });
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
