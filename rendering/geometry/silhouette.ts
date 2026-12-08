/**
 * Seitensilhouette für Druck/SVG-Export in echten Millimetern.
 *
 * Projektion auf die X-Y-Ebene (Seitenansicht, Pose ohne Neigung). Für jeden Ring werden die
 * äußersten Punkte senkrecht zur projizierten Mittellinie bestimmt. So bleibt die Kontur auch
 * bei Krümmung korrekt.
 */
import { centerlineFrame } from '@/domain/model/centerline';
import type { ModelMetrics } from '@/domain/model/metrics';
import { formatLength, type LengthUnit } from '@/domain/units';
import type { ModelMeshes } from './mesh';

export type Pt = [number, number];

export function sideOutline(meshes: ModelMeshes): Pt[] {
  const { body, rings, segments: M, profile } = meshes;
  const upper: Pt[] = [];
  const lower: Pt[] = [];
  for (const r of rings) {
    const f = centerlineFrame(profile.spec, r.s);
    let nx = -f.t[1];
    let ny = f.t[0];
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    let best = -Infinity;
    let worst = Infinity;
    let bp: Pt = [f.p[0], f.p[1]];
    let wp: Pt = [f.p[0], f.p[1]];
    for (let j = 0; j < M; j++) {
      const i = (r.start + j) * 3;
      const x = body.positions[i]!;
      const y = body.positions[i + 1]!;
      const d = (x - f.p[0]) * nx + (y - f.p[1]) * ny;
      if (d > best) {
        best = d;
        bp = [x, y];
      }
      if (d < worst) {
        worst = d;
        wp = [x, y];
      }
    }
    upper.push(bp);
    lower.push(wp);
  }
  return [...upper, [meshes.tip[0], meshes.tip[1]], ...lower.reverse()];
}

export interface SilhouetteItem {
  alias: string;
  meshes: ModelMeshes;
  metrics: ModelMetrics;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Erzeugt ein eigenständiges SVG (Einheit mm) mit Konturen, Maßangaben und 100-mm-Kontrollmaßstab. */
export function silhouetteSvg(items: SilhouetteItem[], unit: LengthUnit, now = new Date()): { svg: string; widthMm: number; heightMm: number } {
  const margin = 12;
  const gap = 18;
  const outlines = items.map((it) => {
    const pts = sideOutline(it.meshes);
    const ys = pts.map((p) => p[1]);
    const xs = pts.map((p) => p[0]);
    return { it, pts, minY: Math.min(...ys), maxY: Math.max(...ys), maxX: Math.max(...xs) };
  });
  const contentW = Math.max(100, ...outlines.map((o) => o.maxX));
  const widthMm = Math.ceil(contentW + 2 * margin + 10);
  let y = margin + 8;
  const parts: string[] = [];
  for (const o of outlines) {
    const top = y + 10;
    const oy = top + o.maxY; // Modell-Y nach oben → SVG-Y nach unten
    const path = o.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(margin + p[0]).toFixed(3)},${(oy - p[1]).toFixed(3)}`).join(' ') + ' Z';
    const chord = o.it.metrics.visibleChordMm;
    const mid = o.it.metrics.crossSections[1]!;
    parts.push(
      `<text x="${margin}" y="${top - 3}" font-size="3.6" font-weight="600">${esc(o.it.alias)}</text>`,
      `<path d="${path}" fill="#e9eef3" stroke="#111" stroke-width="0.35"/>`,
      `<line x1="${margin}" y1="${top - 1}" x2="${margin}" y2="${oy - o.minY + 2}" stroke="#c00" stroke-width="0.3" stroke-dasharray="1.2 0.8"/>`,
      `<text x="${margin + 2}" y="${oy - o.minY + 6}" font-size="2.8" fill="#333">Länge gerade: ${esc(formatLength(chord, unit))} · Umfang Mitte: ${esc(formatLength(mid.circumferenceMm, unit))}</text>`,
    );
    y = oy - o.minY + gap;
  }
  // Kontrollmaßstab 100 mm
  const sy = y + 4;
  const ticks: string[] = [];
  for (let mm = 0; mm <= 100; mm++) {
    const h = mm % 10 === 0 ? 4 : mm % 5 === 0 ? 2.8 : 1.6;
    ticks.push(`<line x1="${margin + mm}" y1="${sy}" x2="${margin + mm}" y2="${sy + h}" stroke="#111" stroke-width="0.15"/>`);
  }
  parts.push(
    `<rect x="${margin}" y="${sy}" width="100" height="1" fill="#111"/>`,
    ...ticks,
    `<text x="${margin}" y="${sy + 9}" font-size="3" fill="#111">Kontrollmaß 100 mm – nach dem Druck nachmessen. Abweichung = Druck nicht maßstabsgetreu (auf „100 %“ / „Tatsächliche Größe“ stellen).</text>`,
    `<text x="${margin}" y="${sy + 13.5}" font-size="2.6" fill="#555">Synthetisches Modell, Seitenansicht. Erstellt ${esc(now.toLocaleDateString('de-DE'))} mit Visu (lokal).</text>`,
  );
  const heightMm = Math.ceil(sy + 18);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${widthMm} ${heightMm}" font-family="Helvetica, Arial, sans-serif">
${parts.join('\n')}
</svg>`;
  return { svg, widthMm, heightMm };
}
