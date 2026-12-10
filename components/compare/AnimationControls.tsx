'use client';
/**
 * Seitenleiste „Animation“ im Ganzkörper-Vergleich – alles per Tastatur bedienbar (Knöpfe, Auswahl, Regler):
 * Szene wählen, abspielen, stoppen, überspringen; Show; Bühne (Drehteller, Sonne, überlagert, Höhenlinien);
 * Ego-Perspektive; Fotobox; „Was wäre wenn?“ (vorübergehende Körpergröße, nie gespeichert).
 */
import { Camera, Clapperboard, Eye, FastForward, Play, RotateCcw, Square, Wand2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { clampWhatIf, WHAT_IF_MAX_MM, WHAT_IF_MIN_MM, WHAT_IF_STEP_MM } from '@/domain/comparison/whatIf';
import { formatLength, type LengthUnit } from '@/domain/units';
import { useT } from '@/i18n';
import { SCENE_KINDS, useCompareAnim, type SceneKind } from '@/state/compareAnim';
import { gazeText } from './stage/SceneVisuals';

export interface AnimPerson {
  id: string;
  alias: string;
  color: string;
  /** Körpergröße wie angepasst (mm). */
  heightMm: number;
  /** Ursprüngliche Größe (ohne „Was wäre wenn“). */
  baseHeightMm: number;
}

function ToggleRow({ label, checked, onChange, testId, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; testId: string; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" data-testid={testId} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Group({ title, icon, children, testId, open = false }: { title: string; icon: ReactNode; children: ReactNode; testId: string; open?: boolean }) {
  return (
    <details className="anim-group" data-testid={testId} open={open}>
      <summary className="field-label">
        {icon} {title}
      </summary>
      <div className="anim-group-body">{children}</div>
    </details>
  );
}

export function AnimationControls({
  persons,
  pair,
  canDoor,
  unit,
  reduced,
  onShowStart,
  showAvailable,
  onPhoto,
}: {
  persons: AnimPerson[];
  /** Paar für Rücken an Rücken und Begegnung (Basis + zweite Person bzw. Nachbar). */
  pair: [string, string] | null;
  canDoor: boolean;
  unit: LengthUnit;
  reduced: boolean;
  onShowStart: () => void;
  showAvailable: boolean;
  onPhoto: () => void;
}) {
  const tc = useT().compare;
  const a = useCompareAnim();
  const [kind, setKind] = useState<SceneKind>('walkIn');
  const [drag, setDrag] = useState<{ id: string; mm: number } | null>(null);
  const needsPair = kind === 'backToBack' || kind === 'encounter';
  const unavailable = (needsPair && !pair) || (kind === 'door' && !canDoor);
  const running = a.scene;
  const done = running && a.doneToken === running.token;
  const nameOf = (id: string) => (persons.find((p) => p.id === id)?.alias ?? id).split(' · ')[0];
  const whatIfNames = persons.filter((p) => a.whatIf[p.id] !== undefined).map((p) => p.alias.split(' · ')[0]);
  // Übernehmen nur nach einer Änderung am Regler (Tab/Fokuswechsel allein ändert nichts)
  const commit = (id: string) => {
    if (!drag || drag.id !== id) return;
    const p = persons.find((x) => x.id === id);
    setDrag(null);
    a.commitWhatIf(id, p && Math.abs(drag.mm - p.baseHeightMm) < WHAT_IF_STEP_MM / 2 ? null : drag.mm);
  };

  return (
    <div className="field anim-controls" data-testid="anim-controls">
      <Group title={tc.animSection} icon={<Play size={12} aria-hidden />} testId="anim-group" open>
        <div className="field">
          <label className="field-label" htmlFor="anim-scene">
            {tc.animScene}
          </label>
          <select id="anim-scene" className="select input" data-testid="anim-scene" value={kind} onChange={(e) => setKind(e.target.value as SceneKind)}>
            {SCENE_KINDS.map((k) => (
              <option key={k} value={k}>
                {tc.sceneNames[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="anim-buttons" role="group" aria-label={tc.animSection}>
          <button type="button" className="btn btn-sm btn-primary" data-testid="anim-play" disabled={unavailable || !persons.length} onClick={() => a.play(kind, needsPair && pair ? pair : undefined)}>
            <Play size={13} aria-hidden /> {tc.animPlay}
          </button>
          <button type="button" className="btn btn-sm" data-testid="anim-stop" disabled={!running && !a.egoId} onClick={() => (a.egoId ? a.setEgo(null) : a.stopScene())}>
            <Square size={13} aria-hidden /> {tc.animStop}
          </button>
          <button type="button" className="btn btn-sm" data-testid="anim-skip" disabled={!running || !!done || running.skipped} onClick={a.skipScene}>
            <FastForward size={13} aria-hidden /> {tc.animSkip}
          </button>
        </div>
        {needsPair && pair && <span className="small muted">{tc.animPair(nameOf(pair[0]) ?? '', nameOf(pair[1]) ?? '')}</span>}
        {needsPair && !pair && <span className="small muted">{tc.animNeedsPair}</span>}
        {kind === 'door' && !canDoor && <span className="small muted">{tc.animNeedsDoor}</span>}
        <span className="small" role="status" aria-live="polite" data-testid="anim-status">
          {running ? (done ? tc.animDone(tc.sceneNames[running.kind]) : tc.animRunning(tc.sceneNames[running.kind])) : ''}
        </span>
        {reduced && <span className="small muted">{tc.animReduced}</span>}
        <ToggleRow label={tc.animSound} checked={a.sound} onChange={(v) => a.setFlag('sound', v)} testId="anim-sound" />
        <span className="small muted">{tc.animHint}</span>
      </Group>

      <Group title={tc.showStart} icon={<Clapperboard size={12} aria-hidden />} testId="show-group" open>
        <div className="anim-buttons">
          {!a.show ? (
            <button type="button" className="btn btn-sm btn-primary" data-testid="show-start" disabled={!showAvailable} onClick={onShowStart}>
              <Clapperboard size={13} aria-hidden /> {tc.showStart}
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-sm" data-testid="show-skip" onClick={() => a.setShow({ ...a.show!, index: a.show!.index + 1, token: a.show!.token })}>
                <FastForward size={13} aria-hidden /> {tc.showSkip}
              </button>
              <button type="button" className="btn btn-sm" data-testid="show-stop" onClick={() => a.setShow(null)}>
                <Square size={13} aria-hidden /> {tc.showStop}
              </button>
            </>
          )}
        </div>
        <span className="small muted">{showAvailable ? tc.showHint : tc.showNeedsPeople}</span>
      </Group>

      <Group title={tc.stageSection} icon={<Wand2 size={12} aria-hidden />} testId="stage-group">
        <ToggleRow label={tc.turntable} checked={a.turntable} onChange={(v) => a.setFlag('turntable', v)} testId="turntable" />
        <ToggleRow label={tc.sun} checked={a.sun} onChange={(v) => a.setFlag('sun', v)} testId="sun" />
        {a.sun && a.lowEnd && (
          <span className="small muted" data-testid="sun-lowend">
            {tc.sunLowEnd}
          </span>
        )}
        <ToggleRow label={tc.overlayPeople} checked={a.overlay} onChange={(v) => a.setFlag('overlay', v)} testId="overlay-people" />
        {a.overlay && <span className="small muted">{tc.overlayHint}</span>}
        <ToggleRow label={tc.heightLinesToggle} checked={a.heightLines} onChange={(v) => a.setFlag('heightLines', v)} testId="height-lines" />
      </Group>

      <Group title={tc.egoSection} icon={<Eye size={12} aria-hidden />} testId="ego-group">
        <div className="field">
          <label className="field-label" htmlFor="ego-person">
            {tc.egoLabel}
          </label>
          <select id="ego-person" className="select input" data-testid="ego-person" value={a.egoId ?? ''} onChange={(e) => a.setEgo(e.target.value || null)} disabled={persons.length < 2}>
            <option value="">{tc.egoNone}</option>
            {persons.map((p) => (
              <option key={p.id} value={p.id}>
                {p.alias}
              </option>
            ))}
          </select>
        </div>
        {a.egoId && (
          <button type="button" className="btn btn-sm" data-testid="ego-exit" onClick={() => a.setEgo(null)}>
            {tc.egoExit}
          </button>
        )}
        {a.egoId && a.egoInfo && a.egoInfo.egoId === a.egoId && (
          <div className="small" data-testid="ego-info">
            <div>{tc.egoEye(nameOf(a.egoId) ?? '', formatLength(a.egoInfo.eyeMm, unit))}</div>
            <ul className="ego-list">
              {a.egoInfo.rows.map((r) => (
                <li key={r.id}>{tc.egoRow(nameOf(r.id) ?? '', gazeText(tc, r.angleRad), r.riseMm >= 0 ? tc.eyesHigher(formatLength(Math.abs(r.riseMm), unit)) : tc.eyesLower(formatLength(Math.abs(r.riseMm), unit)))}</li>
              ))}
            </ul>
          </div>
        )}
        <span className="small muted">{tc.egoHint}</span>
      </Group>

      <Group title={tc.photoBox} icon={<Camera size={12} aria-hidden />} testId="photo-group">
        <button type="button" className="btn btn-sm" data-testid="photo-box" disabled={a.photo.phase !== 'idle' || !persons.length} onClick={onPhoto}>
          <Camera size={13} aria-hidden /> {tc.photoBox}
        </button>
        <span className="small muted">{tc.photoHint}</span>
      </Group>

      <Group title={tc.whatIfSection} icon={<Wand2 size={12} aria-hidden />} testId="whatif-group">
        {persons.map((p) => {
          const shown = drag?.id === p.id ? drag.mm : (a.whatIf[p.id] ?? p.heightMm);
          const value = clampWhatIf(shown);
          return (
            <div key={p.id} className="whatif-row">
              <label className="small" htmlFor={`whatif-${p.id}`}>
                <span className="legend-swatch" style={{ background: p.color }} aria-hidden /> {p.alias.split(' · ')[0]}: <b>{formatLength(shown, unit)}</b>
              </label>
              <input
                id={`whatif-${p.id}`}
                type="range"
                data-testid={`whatif-${p.id}`}
                aria-label={tc.whatIfFor(p.alias)}
                min={WHAT_IF_MIN_MM}
                max={WHAT_IF_MAX_MM}
                step={WHAT_IF_STEP_MM}
                value={value}
                onChange={(e) => {
                  const mm = Number(e.target.value);
                  setDrag({ id: p.id, mm });
                  a.previewWhatIf(p.id, mm);
                }}
                onPointerUp={() => commit(p.id)}
                onKeyUp={() => commit(p.id)}
                onBlur={() => commit(p.id)}
              />
            </div>
          );
        })}
        <button type="button" className="btn btn-sm btn-ghost" data-testid="whatif-reset" disabled={!whatIfNames.length} onClick={a.resetWhatIf}>
          <RotateCcw size={13} aria-hidden /> {tc.whatIfReset}
        </button>
        {whatIfNames.length > 0 && (
          <span className="small" data-testid="whatif-active">
            {tc.whatIfActive(whatIfNames.join(', '))}
          </span>
        )}
        <span className="small muted">{tc.whatIfHint}</span>
      </Group>
    </div>
  );
}
