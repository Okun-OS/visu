'use client';
/**
 * Ganzkörper-Vergleich: Körper der Personen (platziert) mit Namens-/Größenbeschriftung über dem Kopf,
 * und die Auswertung „reicht bis“ (Scheitel, Augenhöhe, Penisansatz der einen Person am Körper der anderen).
 */
import type { ReactNode } from 'react';
import { placePoint } from '@/domain/comparison/arrangement';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatPercent, type LengthUnit } from '@/domain/units';
import { HumanBody } from '@/rendering/HumanBody';
import { reachOn, type BodyLevel, type BodyLevelId } from '@/rendering/human/bodyLevels';
import { Label } from '@/rendering/parts/Label';
import { skinTone } from '@/rendering/skin';
import { useT } from '@/i18n';
import type { ScenePerson } from './usePeopleScene';

const HAIR: Record<ProfileContent['appearance']['bodyHair'], number> = { none: 0, light: 0.35, medium: 0.65, dense: 1 };

export function PeopleBodies({
  persons,
  items,
  unit,
  showLabels = true,
  onBodyClick,
}: {
  persons: ScenePerson[];
  items: { id: string; content: ProfileContent; color: string }[];
  unit: LengthUnit;
  showLabels?: boolean;
  /** Klick auf einen Körper (z. B. Zoom auf das Becken). */
  onBodyClick?: () => void;
}) {
  return (
    <>
      {persons.map((p, idx) => {
        const it = items.find((x) => x.id === p.id);
        if (!it) return null;
        const tone = skinTone(it.content.appearance.skinTone);
        const eyeX = (p.human.landmarks.eyes[0]!.center[0] + p.human.landmarks.eyes[1]!.center[0]) / 2;
        return (
          <group key={p.id}>
            <group
              position={[p.placement.x, 0, p.placement.z]}
              rotation={[0, p.placement.yaw, 0]}
              {...(onBodyClick
                ? {
                    onClick: (e: { stopPropagation: () => void; delta: number }) => {
                      // Nur echte Klicks, kein Verschieben der Ansicht
                      if (e.delta > 4) return;
                      e.stopPropagation();
                      onBodyClick();
                    },
                  }
                : {})}
            >
              <HumanBody
                human={p.human}
                skinColor={tone.body}
                areolaColor={tone.glans}
                hairDensity={HAIR[it.content.appearance.bodyHair]}
                headHair={(it.content.appearance.headHair ?? 'buzz') === 'buzz'}
                medical={false}
              />
            </group>
            {showLabels && (
            <Label position={placePoint(p.placement, [eyeX - 60, p.heightMm + 70 + (idx > 0 && Math.abs(persons[idx - 1]!.heightMm - p.heightMm) < 120 ? 110 * (idx % 2) : 0), 0])} testId="person-label">
              <div className="dim-label person" style={{ borderLeftColor: it.color }}>
                {p.alias}
                <span>{formatLength(p.heightMm, unit)}</span>
              </div>
            </Label>
            )}
          </group>
        );
      })}
    </>
  );
}

function levelY(levels: readonly BodyLevel[], id: BodyLevelId): number | null {
  return levels.find((l) => l.id === id)?.y ?? null;
}

/** Abstand ≤ 15 mm gilt als „auf Höhe“. */
const AT_LEVEL_MM = 15;

export function ReachList({ persons, unit, baselineId }: { persons: ScenePerson[]; unit: LengthUnit; baselineId: string }): ReactNode {
  const t = useT();
  const tc = t.compare;
  const base = persons.find((p) => p.id === baselineId) ?? persons[0];
  if (!base || persons.length < 2) return null;
  const fmtPct = (x: number) => formatPercent(x, 0);
  const phrase = (levels: readonly BodyLevel[], heightMm: number, y: number) => {
    const r = reachOn(levels, heightMm, y);
    const d = Math.abs(r.offsetMm);
    const where = d <= AT_LEVEL_MM ? tc.levelAt[r.nearest] : (r.offsetMm > 0 ? tc.above : tc.below)(formatLength(d, unit), tc.levelRel[r.nearest]);
    return { where, share: tc.reachShare(fmtPct(r.fractionOfHeight)) };
  };
  const rows: { key: string; label: string; where: string; share: string }[] = [];
  const notes: string[] = [];
  for (const p of persons) if (p.heightAssumed) notes.push(tc.heightAssumed(p.alias, formatLength(p.heightMm, unit)));
  for (const other of persons) {
    if (other.id === base.id) continue;
    const [tall, short] = base.heightMm >= other.heightMm ? [base, other] : [other, base];
    const diff = tall.heightMm - short.heightMm;
    rows.push({
      key: `${other.id}-diff`,
      label: diff < 5 ? tc.heightSame(tall.alias, short.alias) : tc.heightDiff(tall.alias, short.alias, formatLength(diff, unit), `−${fmtPct(diff / tall.heightMm)}`),
      where: '',
      share: '',
    });
    const crown = phrase(tall.levels, tall.heightMm, short.heightMm);
    rows.push({ key: `${other.id}-crown`, label: tc.reachCrown(short.alias, tall.alias), ...crown });
    const eyes = levelY(short.levels, 'eyes');
    if (eyes !== null) rows.push({ key: `${other.id}-eyes`, label: tc.reachEyes(short.alias, tall.alias), ...phrase(tall.levels, tall.heightMm, eyes) });
    const baseT = levelY(tall.levels, 'penisBase');
    const baseS = levelY(short.levels, 'penisBase');
    if (baseT !== null) rows.push({ key: `${other.id}-baseT`, label: tc.reachBase(tall.alias, short.alias), ...phrase(short.levels, short.heightMm, baseT) });
    if (baseS !== null) rows.push({ key: `${other.id}-baseS`, label: tc.reachBase(short.alias, tall.alias), ...phrase(tall.levels, tall.heightMm, baseS) });
  }
  return (
    <>
      <ul className="reach-list" data-testid="reach-list">
        {rows.map((r) => (
          <li key={r.key}>
            <strong>{r.label}</strong>
            {r.where && <span>{r.where}</span>}
            {r.share && <span className="small muted">{r.share}</span>}
          </li>
        ))}
      </ul>
      {notes.map((n) => (
        <p key={n} className="small muted">
          {n}
        </p>
      ))}
    </>
  );
}
