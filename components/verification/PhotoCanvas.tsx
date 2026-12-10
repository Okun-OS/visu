'use client';
/**
 * Foto mit antippbaren Messpunkten: Zoom (Mausrad, zwei Finger, Tasten), Verschieben (Ziehen), Lupe beim Verschieben
 * eines Punktes bzw. beim Überfahren mit der Maus, Feinjustierung mit Pfeiltasten.
 *
 * Koordinaten der Punkte sind Bildpixel des Fotos. Antippen setzt den gewählten Punkt (`activeId`); ein gesetzter
 * Punkt wird durch Ziehen verschoben (mit Lupe über dem Finger).
 */
import { Maximize2, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { ImagePoint } from '@/domain/verification/types';

export interface CanvasMarker {
  id: string;
  /** Kurzbeschriftung am Punkt (z. B. „A“, „1“). */
  label: string;
  point: ImagePoint | null;
  tone: 'scale' | 'measure';
  /** Nicht verschiebbar (z. B. Maßstab im Schritt „Messpunkte“). */
  locked?: boolean;
}

interface View {
  /** Bildschirmpixel je Bildpixel. */
  s: number;
  ox: number;
  oy: number;
}

type Gesture =
  | { mode: 'idle' }
  | { mode: 'pending'; start: ImagePoint; view: View }
  | { mode: 'pan'; start: ImagePoint; view: View }
  | { mode: 'drag'; id: string; offset: ImagePoint }
  | { mode: 'pinch'; d0: number; mid0: ImagePoint; view: View }
  | { mode: 'wait' };

const HIT_PX = 26;
const TAP_SLOP_PX = 7;
const LOUPE_R = 70;
const MAX_ZOOM = 16;

const fitView = (w: number, h: number, iw: number, ih: number): View => {
  const s = Math.min(w / iw, h / ih) || 1;
  return { s, ox: (w - iw * s) / 2, oy: (h - ih * s) / 2 };
};

/** Fußpunkt von p auf der Geraden durch a und b. */
function foot(p: ImagePoint, a: ImagePoint, b: ImagePoint): ImagePoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/** Linie mit dunkler Kontur (auf jedem Fotohintergrund sichtbar). */
function Line({ a, b, cls, dashed }: { a: ImagePoint; b: ImagePoint; cls: string; dashed?: boolean }) {
  return (
    <g className={`pm-line ${cls}`}>
      <line className="pm-outline" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeDasharray={dashed ? '5 4' : undefined} />
    </g>
  );
}

function Overlay({ T, markers, activeId, axis }: { T: (p: ImagePoint) => ImagePoint; markers: CanvasMarker[]; activeId: string | null; axis: boolean }) {
  const scale = markers.filter((m) => m.tone === 'scale' && m.point).map((m) => m.point!);
  const measure = markers.filter((m) => m.tone === 'measure' && m.point).map((m) => m.point!);
  const [a, b] = scale;
  const ab = a && b ? ([a, b] as const) : null;
  const feet = ab && axis ? measure.map((p) => foot(p, ab[0], ab[1])) : [];
  return (
    <g>
      {ab && <Line a={T(ab[0])} b={T(ab[1])} cls="scale" />}
      {feet.map((f, i) => (
        <Line key={`c${i}`} a={T(measure[i]!)} b={T(f)} cls="measure thin" dashed />
      ))}
      {feet.length === 2 && <Line a={T(feet[0]!)} b={T(feet[1]!)} cls="measure thick" />}
      {markers.map((m) => {
        if (!m.point) return null;
        const c = T(m.point);
        const active = m.id === activeId;
        return (
          <g key={m.id} className={`pm-mk ${m.tone}${active ? ' active' : ''}${m.locked ? ' locked' : ''}`} transform={`translate(${c.x} ${c.y})`}>
            {active && <circle className="pm-halo" r={15} />}
            <circle className="pm-outline" r={9} />
            <circle r={9} />
            {/* Fadenkreuz mit Lücke: die genaue Stelle bleibt sichtbar */}
            {[
              [-15, 0, -3, 0],
              [3, 0, 15, 0],
              [0, -15, 0, -3],
              [0, 3, 0, 15],
            ].map(([x1, y1, x2, y2], i) => (
              <g key={i}>
                <line className="pm-outline" x1={x1} y1={y1} x2={x2} y2={y2} />
                <line x1={x1} y1={y1} x2={x2} y2={y2} />
              </g>
            ))}
            <g transform="translate(13 -13)">
              <rect className="pm-tag" x={0} y={-9} width={8 + m.label.length * 7} height={17} rx={8} />
              <text x={4 + m.label.length * 3.5} y={4} textAnchor="middle">
                {m.label}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

export function PhotoCanvas({
  src,
  width,
  height,
  markers,
  activeId,
  onActivate,
  onPlace,
  axis = false,
  ariaLabel,
  describedBy,
  labels,
  testId,
}: {
  src: string;
  width: number;
  height: number;
  markers: CanvasMarker[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onPlace: (id: string, p: ImagePoint) => void;
  /** Messpunkte auf die Gerade durch die Maßstabsmarken projizieren (Hilfslinien). */
  axis?: boolean;
  ariaLabel: string;
  describedBy?: string;
  labels: { zoomIn: string; zoomOut: string; zoomFit: string };
  testId?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  // null = eingepasst (folgt der Größe des Bereichs)
  const [view, setView] = useState<View | null>(null);
  const [loupe, setLoupe] = useState<{ sx: number; sy: number; p: ImagePoint; touch: boolean } | null>(null);
  const gesture = useRef<Gesture>({ mode: 'idle' });
  const pointers = useRef(new Map<number, ImagePoint>());

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      sizeRef.current = { w: r.width, h: r.height };
      setSize({ w: r.width, h: r.height });
      setView(null);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = () => fitView(sizeRef.current.w, sizeRef.current.h, width, height);
  const v = view ?? fitView(size.w, size.h, width, height);
  const clampS = (s: number) => {
    const f = fit().s;
    return Math.min(f * MAX_ZOOM, Math.max(f * 0.5, s));
  };
  const zoomAt = (anchor: ImagePoint, k: number) =>
    setView((prev) => {
      const cur = prev ?? fit();
      const s = clampS(cur.s * k);
      const ix = (anchor.x - cur.ox) / cur.s;
      const iy = (anchor.y - cur.oy) / cur.s;
      return { s, ox: anchor.x - ix * s, oy: anchor.y - iy * s };
    });

  // Mausrad: nicht-passiver Listener, damit die Seite nicht mitscrollt
  const zoomAtRef = useRef(zoomAt);
  useEffect(() => {
    zoomAtRef.current = zoomAt;
  });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAtRef.current({ x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const local = (e: { clientX: number; clientY: number }): ImagePoint => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toImage = (sp: ImagePoint, cur: View = v): ImagePoint => ({ x: (sp.x - cur.ox) / cur.s, y: (sp.y - cur.oy) / cur.s });
  const toScreen = (p: ImagePoint, cur: View = v): ImagePoint => ({ x: cur.ox + p.x * cur.s, y: cur.oy + p.y * cur.s });
  const insideImg = (p: ImagePoint) => p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height;
  const clampImg = (p: ImagePoint): ImagePoint => ({ x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) });

  const hit = (sp: ImagePoint): CanvasMarker | null => {
    let best: CanvasMarker | null = null;
    let bestD = HIT_PX;
    for (const m of markers) {
      if (!m.point || m.locked) continue;
      const c = toScreen(m.point);
      const d = Math.hypot(c.x - sp.x, c.y - sp.y);
      if (d < bestD) {
        best = m;
        bestD = d;
      }
    }
    return best;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const sp = local(e);
    pointers.current.set(e.pointerId, sp);
    if (pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()];
      gesture.current = { mode: 'pinch', d0: Math.hypot(p2!.x - p1!.x, p2!.y - p1!.y) || 1, mid0: { x: (p1!.x + p2!.x) / 2, y: (p1!.y + p2!.y) / 2 }, view: v };
      setLoupe(null);
      return;
    }
    const m = hit(sp);
    if (m) {
      const c = toScreen(m.point!);
      gesture.current = { mode: 'drag', id: m.id, offset: { x: c.x - sp.x, y: c.y - sp.y } };
      onActivate(m.id);
      setLoupe({ sx: sp.x, sy: sp.y, p: m.point!, touch: e.pointerType !== 'mouse' });
    } else gesture.current = { mode: 'pending', start: sp, view: v };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sp = local(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, sp);
    const g = gesture.current;
    switch (g.mode) {
      case 'pinch': {
        const pts = [...pointers.current.values()];
        if (pts.length < 2) return;
        const [p1, p2] = pts as [ImagePoint, ImagePoint];
        const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const s = clampS((g.view.s * d) / g.d0);
        const img = toImage(g.mid0, g.view);
        setView({ s, ox: mid.x - img.x * s, oy: mid.y - img.y * s });
        return;
      }
      case 'pending':
      case 'pan': {
        // Erst nach kurzer Bewegung verschieben, sonst bleibt es ein Antippen
        if (g.mode === 'pending' && Math.hypot(sp.x - g.start.x, sp.y - g.start.y) <= TAP_SLOP_PX) return;
        gesture.current = { mode: 'pan', start: g.start, view: g.view };
        setView({ s: g.view.s, ox: g.view.ox + sp.x - g.start.x, oy: g.view.oy + sp.y - g.start.y });
        return;
      }
      case 'drag': {
        const target = { x: sp.x + g.offset.x, y: sp.y + g.offset.y };
        const p = clampImg(toImage(target));
        onPlace(g.id, p);
        setLoupe({ sx: target.x, sy: target.y, p, touch: e.pointerType !== 'mouse' });
        return;
      }
      case 'idle':
        if (e.pointerType === 'mouse' && activeId) {
          const p = toImage(sp);
          setLoupe(insideImg(p) ? { sx: sp.x, sy: sp.y, p, touch: false } : null);
        }
        return;
      case 'wait':
        return;
    }
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!cancelled && g.mode === 'pending' && activeId) {
      const p = toImage(local(e));
      if (insideImg(p)) onPlace(activeId, p);
    }
    gesture.current = pointers.current.size > 0 ? { mode: 'wait' } : { mode: 'idle' };
    if (e.pointerType !== 'mouse' || g.mode === 'drag') setLoupe(null);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const center = { x: sizeRef.current.w / 2, y: sizeRef.current.h / 2 };
    const step = e.shiftKey ? 10 : 1;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const dir = arrows[e.key];
    if (dir) {
      const m = markers.find((x) => x.id === activeId);
      e.preventDefault();
      if (m && !m.locked) onPlace(m.id, clampImg(m.point ? { x: m.point.x + dir[0], y: m.point.y + dir[1] } : toImage(center)));
      return;
    }
    if (e.key === '+' || e.key === '=') zoomAt(center, 1.4);
    else if (e.key === '-' || e.key === '_') zoomAt(center, 1 / 1.4);
    else if (e.key === '0') setView(null);
    else return;
    e.preventDefault();
  };

  // Lupe: Ausschnitt um den Punkt, stärker vergrößert als die Ansicht
  const L = Math.max(v.s, Math.min(v.s * 3, 12));
  const loupePos = loupe
    ? (() => {
        const d = LOUPE_R * 2;
        let left = loupe.touch ? loupe.sx - LOUPE_R : loupe.sx + 22;
        let top = loupe.touch ? loupe.sy - d - 36 : loupe.sy - d - 18;
        if (left + d > size.w) left = loupe.touch ? size.w - d : loupe.sx - d - 22;
        if (left < 0) left = 0;
        if (top < 0) top = loupe.sy + (loupe.touch ? 44 : 22);
        return { left, top };
      })()
    : null;
  const TL = loupe ? (p: ImagePoint) => ({ x: LOUPE_R + (p.x - loupe.p.x) * L, y: LOUPE_R + (p.y - loupe.p.y) * L }) : null;

  return (
    <div
      ref={boxRef}
      className="pm-canvas"
      tabIndex={0}
      role="application"
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      data-testid={testId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && gesture.current.mode === 'idle') setLoupe(null);
      }}
      onKeyDown={onKeyDown}
    >
      {size.w > 0 && (
        <svg className="pm-svg" width={size.w} height={size.h} aria-hidden>
          <image href={src} x={v.ox} y={v.oy} width={width * v.s} height={height * v.s} preserveAspectRatio="none" />
          <Overlay T={(p) => toScreen(p)} markers={markers} activeId={activeId} axis={axis} />
        </svg>
      )}
      {loupe && loupePos && TL && (
        <div className="pm-loupe" style={{ left: loupePos.left, top: loupePos.top, width: LOUPE_R * 2, height: LOUPE_R * 2 }} aria-hidden>
          <svg width={LOUPE_R * 2} height={LOUPE_R * 2}>
            <image href={src} x={LOUPE_R - loupe.p.x * L} y={LOUPE_R - loupe.p.y * L} width={width * L} height={height * L} preserveAspectRatio="none" />
            <Overlay T={TL} markers={markers} activeId={activeId} axis={axis} />
            <g className="pm-cross">
              <line className="pm-outline" x1={LOUPE_R} y1={LOUPE_R - 22} x2={LOUPE_R} y2={LOUPE_R + 22} />
              <line className="pm-outline" x1={LOUPE_R - 22} y1={LOUPE_R} x2={LOUPE_R + 22} y2={LOUPE_R} />
              <line x1={LOUPE_R} y1={LOUPE_R - 22} x2={LOUPE_R} y2={LOUPE_R + 22} />
              <line x1={LOUPE_R - 22} y1={LOUPE_R} x2={LOUPE_R + 22} y2={LOUPE_R} />
            </g>
          </svg>
        </div>
      )}
      <div className="pm-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="btn btn-icon btn-sm" aria-label={labels.zoomIn} title={labels.zoomIn} onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1.5)}>
          <Plus size={15} />
        </button>
        <button type="button" className="btn btn-icon btn-sm" aria-label={labels.zoomOut} title={labels.zoomOut} onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1 / 1.5)}>
          <Minus size={15} />
        </button>
        <button type="button" className="btn btn-icon btn-sm" aria-label={labels.zoomFit} title={labels.zoomFit} onClick={() => setView(null)}>
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
}
