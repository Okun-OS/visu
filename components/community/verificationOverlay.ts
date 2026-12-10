/**
 * Überlagerung für die Prüfung eines Verifizierungsfotos (ADR-0019): Skalenmarken, Messpunkte und ein Wasserzeichen
 * mit dem Pseudonym der prüfenden Person werden direkt in die Pixel des Canvas gezeichnet – wer ein Bildschirmfoto
 * oder „Bild speichern“ nutzt, trägt das Wasserzeichen mit.
 */
import type { ImagePoint, PhotoMeasurement } from '@/domain/verification/types';

export interface OverlayGeometry {
  scale: { a: ImagePoint; b: ImagePoint; distanceMm: number };
  points: ImagePoint[];
  /** Millimeter je angezeigtem Pixel (aus den Skalenmarken). */
  mmPerPixel: number;
  /** Aus erstem und letztem Messpunkt berechneter Wert (Länge/Körpergröße), sonst `null`. */
  measuredMm: number | null;
  stroke: number;
  font: number;
}

const dist = (p: ImagePoint, q: ImagePoint) => Math.hypot(p.x - q.x, p.y - q.y);

/** Punkte der Messung (in Originalpixeln) auf die angezeigte Bildgröße umrechnen. */
export function overlayGeometry(m: PhotoMeasurement, width: number, height: number): OverlayGeometry {
  const sx = width / m.image.width;
  const sy = height / m.image.height;
  const map = (p: ImagePoint): ImagePoint => ({ x: p.x * sx, y: p.y * sy });
  const a = map(m.scale.a);
  const b = map(m.scale.b);
  const points = m.points.map(map);
  const scalePx = dist(a, b);
  const mmPerPixel = scalePx > 0 ? m.scale.distanceMm / scalePx : 0;
  const measuredMm = m.kind !== 'penisGirth' && points.length >= 2 && mmPerPixel > 0 ? dist(points[0]!, points[points.length - 1]!) * mmPerPixel : null;
  const base = Math.max(width, height);
  return { scale: { a, b, distanceMm: m.scale.distanceMm }, points, mmPerPixel, measuredMm, stroke: Math.max(2, base / 400), font: Math.max(14, Math.round(base / 45)) };
}

function marker(g: CanvasRenderingContext2D, p: ImagePoint, r: number) {
  g.beginPath();
  g.arc(p.x, p.y, r, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(p.x - r * 1.6, p.y);
  g.lineTo(p.x + r * 1.6, p.y);
  g.moveTo(p.x, p.y - r * 1.6);
  g.lineTo(p.x, p.y + r * 1.6);
  g.stroke();
}

function label(g: CanvasRenderingContext2D, text: string, p: ImagePoint, font: number, color: string) {
  g.font = `600 ${font}px system-ui, sans-serif`;
  const w = g.measureText(text).width;
  g.fillStyle = 'rgba(0, 0, 0, 0.65)';
  g.fillRect(p.x + font * 0.4, p.y - font * 1.2, w + font * 0.6, font * 1.5);
  g.fillStyle = color;
  g.fillText(text, p.x + font * 0.7, p.y);
}

/** Skalenmarken (cyan) und Messpunkte (magenta) mit Beschriftung. */
export function drawOverlay(g: CanvasRenderingContext2D, geo: OverlayGeometry, labels: { scale: string; value: string }): void {
  g.save();
  g.lineWidth = geo.stroke;
  g.strokeStyle = '#22d3ee';
  marker(g, geo.scale.a, geo.stroke * 4);
  marker(g, geo.scale.b, geo.stroke * 4);
  g.setLineDash([geo.stroke * 4, geo.stroke * 3]);
  g.beginPath();
  g.moveTo(geo.scale.a.x, geo.scale.a.y);
  g.lineTo(geo.scale.b.x, geo.scale.b.y);
  g.stroke();
  g.setLineDash([]);
  label(g, labels.scale, { x: (geo.scale.a.x + geo.scale.b.x) / 2, y: (geo.scale.a.y + geo.scale.b.y) / 2 }, geo.font, '#22d3ee');
  g.strokeStyle = '#f0abfc';
  if (geo.points.length >= 2) {
    g.beginPath();
    g.moveTo(geo.points[0]!.x, geo.points[0]!.y);
    for (const p of geo.points.slice(1)) g.lineTo(p.x, p.y);
    g.stroke();
  }
  for (const p of geo.points) marker(g, p, geo.stroke * 3);
  const last = geo.points[geo.points.length - 1];
  if (last) label(g, labels.value, last, geo.font, '#f0abfc');
  g.restore();
}

/** Wiederholtes, schräges Wasserzeichen über das ganze Bild. */
export function drawWatermark(g: CanvasRenderingContext2D, text: string, width: number, height: number): void {
  const font = Math.max(16, Math.round(Math.max(width, height) / 30));
  g.save();
  g.font = `700 ${font}px system-ui, sans-serif`;
  g.fillStyle = 'rgba(255, 255, 255, 0.22)';
  g.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  g.lineWidth = Math.max(1, font / 16);
  g.translate(width / 2, height / 2);
  g.rotate(-Math.PI / 6);
  const step = font * 4;
  const span = Math.hypot(width, height);
  const w = g.measureText(text).width + font * 2;
  for (let y = -span; y < span; y += step) {
    for (let x = -span; x < span; x += w) {
      g.strokeText(text, x, y);
      g.fillText(text, x, y);
    }
  }
  g.restore();
}
