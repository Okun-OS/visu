'use client';
/**
 * „Bild speichern“: die aktuelle 3D-Ansicht als PNG – WebGL-Leinwand (preserveDrawingBuffer) plus die eingeblendeten
 * Beschriftungen (HTML-Etiketten über der Leinwand), dazu eine Fußzeile. Die Datei wird nur lokal heruntergeladen;
 * der Dateiname enthält keine Messwerte.
 */

export interface ExportOptions {
  /** Fußzeile, z. B. „Visu · Vergleich · 10.12.2026 · maßstabsgetreu, synthetische Darstellung“. */
  footer: string;
  /** Dateiname ohne Endung. */
  fileName: string;
  theme: 'light' | 'dark';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Zeichnet Leinwand und Beschriftungen in ein neues Canvas (für Download oder Vorschau). */
export function composeViewerImage(stage: HTMLElement, opts: ExportOptions): HTMLCanvasElement | null {
  const gl = stage.querySelector('canvas');
  if (!gl || !gl.width || !gl.height) return null;
  const rect = gl.getBoundingClientRect();
  const s = gl.width / Math.max(1, rect.width);
  const footerH = Math.round(40 * s);
  const out = document.createElement('canvas');
  out.width = gl.width;
  out.height = gl.height + footerH;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  const dark = opts.theme === 'dark';
  // Hintergrund wie die Bühne (CSS-Verlauf liegt hinter der transparenten Leinwand)
  const g = ctx.createRadialGradient(out.width / 2, gl.height * 0.3, 0, out.width / 2, gl.height * 0.3, Math.max(out.width, gl.height) * 0.8);
  g.addColorStop(0, dark ? '#1e2740' : '#ffffff');
  g.addColorStop(0.6, dark ? '#111726' : '#eef1f7');
  g.addColorStop(1, dark ? '#0b0f17' : '#e3e8f1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, out.width, gl.height);
  ctx.drawImage(gl, 0, 0);
  // Beschriftungen (HTML über der Leinwand)
  const labels = Array.from(stage.querySelectorAll<HTMLElement>('.dim-label'));
  for (const el of labels) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const x = (r.left - rect.left) * s;
    const y = (r.top - rect.top) * s;
    const w = r.width * s;
    const h = r.height * s;
    if (x + w < 0 || y + h < 0 || x > gl.width || y > gl.height) continue;
    const cs = getComputedStyle(el);
    ctx.fillStyle = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : dark ? 'rgba(17,21,28,0.88)' : 'rgba(255,255,255,0.92)';
    roundRect(ctx, x, y, w, h, 6 * s);
    ctx.fill();
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    if (bl > 0) {
      ctx.fillStyle = cs.borderLeftColor;
      ctx.fillRect(x, y + 2 * s, bl * s, h - 4 * s);
    }
    const lines = el.innerText.split('\n').map((l) => l.trim()).filter(Boolean);
    const lineH = h / Math.max(1, lines.length);
    ctx.fillStyle = cs.color || (dark ? '#e8ecf3' : '#121821');
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = `${i === 0 ? 650 : 500} ${Math.round((i === 0 ? 12 : 10.5) * s)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
      const align = cs.textAlign === 'center' ? 'center' : 'left';
      ctx.textAlign = align;
      const tx = align === 'center' ? x + w / 2 : x + (bl + 8) * s;
      ctx.fillText(line, tx, y + lineH * (i + 0.5), w - 12 * s);
    });
  }
  // Fußzeile
  ctx.fillStyle = dark ? '#0b0e13' : '#f4f6f9';
  ctx.fillRect(0, gl.height, out.width, footerH);
  ctx.fillStyle = dark ? '#9aa5b8' : '#4f5b6d';
  ctx.font = `500 ${Math.round(12 * s)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.footer, 14 * s, gl.height + footerH / 2);
  return out;
}

/** Bild erzeugen und herunterladen. `false`, wenn keine 3D-Ansicht vorhanden ist. */
export async function downloadViewerImage(stage: HTMLElement, opts: ExportOptions): Promise<boolean> {
  const canvas = composeViewerImage(stage, opts);
  if (!canvas) return false;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${opts.fileName}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
