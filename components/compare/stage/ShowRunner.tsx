'use client';
/**
 * Show-Modus und Fotobox (DOM-Seite): Kapitel nacheinander – Einlauf → Messlatte → nach Größe sortieren (sichtbare
 * Platztausche) → Rücken an Rücken (größte und kleinste Person, mit Hand) → Reichhöhe → Drehteller → Ergebnistafel
 * mit hochzählenden Zahlen → Fotobox-Aufforderung. Jedes Kapitel wartet auf das gemeldete Ende seiner Szene bzw. der
 * Umstellung; Überspringen und Beenden jederzeit. Dazu die Einblendungen über dem Viewer (Kapiteltitel, Tafel,
 * Countdown 3-2-1, Blitz).
 */
import { Camera, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { countUp, easeOutCubic } from '@/domain/animation/timeline';
import { formatLength, type LengthUnit } from '@/domain/units';
import { useT } from '@/i18n';
import { useCompareAnim } from '@/state/compareAnim';

export const SHOW_CHAPTERS = ['walkIn', 'measure', 'sort', 'backToBack', 'reach', 'turntable', 'results', 'photo'] as const;
export type ShowChapter = (typeof SHOW_CHAPTERS)[number];

/** Drehteller in der Show: eine volle Umdrehung in dieser Zeit (s). */
export const SHOW_TURN_S = 10;

export interface ShowCallbacks {
  /** Größte und kleinste Person (für „Rücken an Rücken“), sonst `null`. */
  extremes: () => [string, string] | null;
  /** Reihe nach Körpergröße ordnen (echte Umstellung mit sichtbaren Tauschen). */
  sortByHeight: () => void;
  reduced: boolean;
}

/** Ablauf der Show (Zeitgeber und Warten auf das Ende von Szenen/Umstellungen). */
export function useShowRunner(cb: ShowCallbacks): void {
  const show = useCompareAnim((s) => s.show);
  const cbRef = useRef(cb);
  useEffect(() => {
    cbRef.current = cb;
  });
  const index = show?.index ?? -1;
  const token = show?.token ?? 0;
  useEffect(() => {
    if (index < 0) return;
    const st = useCompareAnim.getState();
    const chapter = SHOW_CHAPTERS[index];
    if (!chapter) {
      st.setShow(null);
      return;
    }
    const reduced = cbRef.current.reduced;
    const timers: number[] = [];
    const unsubs: (() => void)[] = [];
    let alive = true;
    const later = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(() => alive && fn(), reduced ? Math.min(ms, 250) : ms));
    };
    const next = () => {
      const cur = useCompareAnim.getState().show;
      if (cur && cur.token === token && cur.index === index) useCompareAnim.getState().setShow({ ...cur, index: index + 1 });
    };
    /** Warten, bis die gerade gestartete Szene ihr Ende meldet, dann `hold` ms halten. */
    const afterScene = (hold: number, then: () => void) => {
      const tok = useCompareAnim.getState().scene?.token;
      if (tok === undefined) return later(hold, then);
      const check = (s: ReturnType<typeof useCompareAnim.getState>) => {
        if (s.doneToken === tok) {
          unsub();
          later(hold, then);
        }
      };
      const unsub = useCompareAnim.subscribe(check);
      unsubs.push(unsub);
      check(useCompareAnim.getState());
    };
    /** Warten, bis alle Umstellungen (Gehen zu neuen Plätzen) beendet sind. */
    const afterSettle = (hold: number, then: () => void) => {
      later(400, () => {
        const end = useCompareAnim.getState().settleEndMs;
        later(Math.max(0, end - performance.now()) + hold, then);
      });
    };
    // Kapitel beginnt: laufende Szene und Drehteller beenden (Personen gehen zurück an ihre Plätze)
    if (chapter !== 'turntable') st.setFlag('turntable', false);
    switch (chapter) {
      case 'walkIn':
        st.play('walkIn');
        afterScene(700, next);
        break;
      case 'measure':
        st.play('measure');
        afterScene(1800, next);
        break;
      case 'sort':
        st.stopScene();
        cbRef.current.sortByHeight();
        afterSettle(900, next);
        break;
      case 'backToBack': {
        const pair = cbRef.current.extremes();
        if (!pair) {
          next();
          break;
        }
        st.play('backToBack', pair);
        afterScene(2600, () => {
          useCompareAnim.getState().stopScene();
          afterSettle(500, next);
        });
        break;
      }
      case 'reach':
        st.play('reach');
        afterScene(2000, next);
        break;
      case 'turntable':
        st.stopScene();
        st.setFlag('turntable', true);
        later(SHOW_TURN_S * 1000, () => {
          useCompareAnim.getState().setFlag('turntable', false);
          later(1300, next);
        });
        break;
      case 'results': {
        const cur = useCompareAnim.getState().show;
        if (cur) useCompareAnim.getState().setShow({ ...cur, board: true });
        later(7000, next);
        break;
      }
      case 'photo': {
        const cur = useCompareAnim.getState().show;
        if (cur) useCompareAnim.getState().setShow({ ...cur, board: true, prompt: true });
        break;
      }
    }
    return () => {
      alive = false;
      for (const t of timers) window.clearTimeout(t);
      for (const u of unsubs) u();
    };
  }, [index, token]);

  // Show beendet: Szene und Drehteller aus
  const active = !!show;
  const wasActive = useRef(false);
  useEffect(() => {
    if (wasActive.current && !active) {
      const st = useCompareAnim.getState();
      st.stopScene();
      st.setFlag('turntable', false);
    }
    wasActive.current = active;
  }, [active]);
}

/** Fotobox: Countdown 3-2-1, Blitz, dann Bild speichern (`onShoot`). */
export function usePhotoBox(onShoot: () => void, reduced: boolean): () => void {
  const timers = useRef<number[]>([]);
  const shoot = useRef(onShoot);
  useEffect(() => {
    shoot.current = onShoot;
  });
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  return () => {
    const st = useCompareAnim.getState();
    if (st.photo.phase !== 'idle') return;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    if (reduced) {
      shoot.current();
      return;
    }
    st.setPhoto('countdown', 3);
    at(1000, () => useCompareAnim.getState().setPhoto('countdown', 2));
    at(2000, () => useCompareAnim.getState().setPhoto('countdown', 1));
    at(3000, () => {
      useCompareAnim.getState().setPhoto('flash');
      // Bild im Moment des Blitzes (Einblendungen über dem Viewer kommen nicht ins Bild)
      shoot.current();
    });
    at(3700, () => useCompareAnim.getState().setPhoto('idle'));
  };
}

export interface ResultPerson {
  id: string;
  alias: string;
  color: string;
  heightMm: number;
}

/** Zahl, die einmal bis zum Zielwert hochzählt (über `textContent`, kein Neurendern je Bild). */
function CountUp({ value, unit, durationMs, delayMs, reduced }: { value: number; unit: LengthUnit; durationMs: number; delayMs: number; reduced: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.textContent = formatLength(value, unit);
      return;
    }
    const start = performance.now() + delayMs;
    let raf = 0;
    const tick = () => {
      const k = easeOutCubic((performance.now() - start) / durationMs);
      el.textContent = formatLength(countUp(value, k), unit);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, unit, durationMs, delayMs, reduced]);
  return <span ref={ref}>{formatLength(reduced ? value : 0, unit)}</span>;
}

/** Einblendungen über dem Viewer: Kapiteltitel, Ergebnistafel, Fotobox-Aufforderung, Countdown und Blitz. */
export function StageOverlay({ results, unit, reduced, onPhoto }: { results: ResultPerson[]; unit: LengthUnit; reduced: boolean; onPhoto: () => void }) {
  const tc = useT().compare;
  const show = useCompareAnim((s) => s.show);
  const photo = useCompareAnim((s) => s.photo);
  const setShow = useCompareAnim((s) => s.setShow);
  const chapter = show ? SHOW_CHAPTERS[show.index] : undefined;
  const sorted = [...results].sort((a, b) => b.heightMm - a.heightMm);
  const tallest = sorted[0];
  // Titel kurz einblenden (neu bei jedem Kapitel)
  const titleKey = show ? `${show.token}-${show.index}` : '';
  return (
    <>
      {show && chapter && (
        <div className="show-title" key={titleKey} role="status" aria-live="polite" data-testid="show-title" aria-label={tc.showChapterAria(show.index + 1, SHOW_CHAPTERS.length, tc.showChapters[chapter])}>
          <span className="show-title-n">
            {show.index + 1} / {SHOW_CHAPTERS.length}
          </span>
          {tc.showChapters[chapter]}
        </div>
      )}
      {show?.board && (
        <div className="show-board" data-testid="show-board">
          <h3>{tc.showResultsTitle}</h3>
          <ol>
            {sorted.map((p, i) => (
              <li key={p.id}>
                <span className="legend-swatch" style={{ background: p.color }} aria-hidden />
                <span className="show-board-name">{p.alias.split(' · ')[0]}</span>
                <b>
                  <CountUp value={p.heightMm} unit={unit} durationMs={1200} delayMs={i * 180} reduced={reduced} />
                </b>
                <span className="small muted">{i === 0 || !tallest ? tc.showResultTallest : tc.showResultDiff(formatLength(tallest.heightMm - p.heightMm, unit))}</span>
              </li>
            ))}
          </ol>
          {show.prompt && (
            <div className="show-prompt" data-testid="show-prompt">
              <span>{tc.showPhotoPrompt}</span>
              <button type="button" className="btn btn-sm btn-primary" data-testid="show-photo" onClick={onPhoto} disabled={photo.phase !== 'idle'}>
                <Camera size={13} aria-hidden /> {tc.showTakePhoto}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" data-testid="show-close" onClick={() => setShow(null)}>
                <X size={13} aria-hidden /> {tc.showClose}
              </button>
            </div>
          )}
        </div>
      )}
      {photo.phase === 'countdown' && (
        <div className="photo-countdown" key={photo.n} role="status" aria-live="assertive" aria-label={tc.photoCountdown(photo.n)} data-testid="photo-countdown">
          {photo.n}
        </div>
      )}
      {photo.phase === 'flash' && <div className="photo-flash" data-testid="photo-flash" aria-hidden />}
    </>
  );
}
