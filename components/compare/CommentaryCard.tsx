'use client';
/**
 * Karte „Vergleich in Worten“: Sätze zum Vergleich (Körpergröße, „reicht bis“, Penis, Füße, Gruppen-Fakten)
 * aus `domain/comparison/commentary.ts` – Tonfall sachlich oder verspielt, „neu würfeln“ wählt andere
 * Formulierungen. Zahlen in Sprache und Einheit der Einstellungen. Tonfall und Sichtbarkeit bleiben lokal gespeichert.
 */
import { useId, useMemo, useState, type CSSProperties } from 'react';
import { ArrowUpDown, ChevronDown, Dices, Footprints, MoveVertical, Ruler, Users, type LucideIcon } from 'lucide-react';
import { COMMENTARY_UI, commentary, type CommentaryKind, type CommentaryPerson, type CommentaryTone } from '@/domain/comparison/commentary';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { formatLength, formatNumber, formatVolume, lengthUnitFor, MM_PER_INCH, type UnitSystem } from '@/domain/units';
import { useLocale } from '@/i18n';
import { useSettings } from '@/state/settings';
import { useCommentary } from '@/state/commentary';
import { useHydrated } from '@/components/shell/useHydrated';
import { Segmented } from '@/components/ui/Segmented';

const KIND_ICON: Record<CommentaryKind, LucideIcon> = {
  height: MoveVertical,
  reach: ArrowUpDown,
  penis: Ruler,
  feet: Footprints,
  group: Users,
};

/** Lange Strecken (Summen, „Menschenturm“): ab 1 m in Metern bzw. ab 3 ft in Fuß und Zoll. */
function formatLongLength(mm: number, system: UnitSystem, tag: string): string {
  if (system === 'imperial') {
    const inches = Math.round(mm / MM_PER_INCH);
    if (inches < 36) return formatLength(mm, 'in', { locale: tag });
    return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
  }
  return mm >= 1000 ? `${formatNumber(mm / 1000, 2, tag)} m` : formatLength(mm, 'cm', { locale: tag });
}

/** Sichtbare Sätze, bevor „Alle zeigen“ gewählt wird. */
const COLLAPSED_LINES = 8;

export function CommentaryCard({ persons, baselineId }: { persons: CommentaryPerson[]; baselineId: string }) {
  const locale = useLocale();
  const hydrated = useHydrated();
  const unitSystem = useSettings((s) => s.unitSystem);
  const storedTone = useCommentary((s) => s.tone);
  const storedVisible = useCommentary((s) => s.visible);
  const setTone = useCommentary((s) => s.setTone);
  const toggleVisible = useCommentary((s) => s.toggleVisible);
  // Bis zur Hydration die Standardwerte (statischer Export), danach die gespeicherten.
  const tone: CommentaryTone = hydrated ? storedTone : 'playful';
  const visible = hydrated ? storedVisible : true;
  const [seed, setSeed] = useState(0);
  const titleId = useId();
  const bodyId = useId();
  const ui = COMMENTARY_UI[locale];

  const [expanded, setExpanded] = useState(false);
  const lines = useMemo(() => {
    const tag = LOCALE_TAG[locale];
    const unit = lengthUnitFor(unitSystem);
    const all = commentary({
      persons,
      baselineId,
      tone,
      locale,
      seed,
      formatLength: (mm) => formatLength(mm, unit, { locale: tag }),
      formatLongLength: (mm) => formatLongLength(mm, unitSystem, tag),
      formatVolume: (mm3) => formatVolume(mm3, unitSystem, { locale: tag }),
    });
    // Viele Personen: Gruppensätze (Reihenfolge, Summe, knappstes Paar) zuerst, dann die Einzelheiten
    return persons.length > 3 ? [...all.filter((l) => l.kind === 'group'), ...all.filter((l) => l.kind !== 'group')] : all;
  }, [persons, baselineId, tone, locale, seed, unitSystem]);
  const shown = expanded ? lines : lines.slice(0, COLLAPSED_LINES);

  return (
    <section className="card commentary-card" data-testid="commentary-card" data-tone={tone} aria-labelledby={titleId}>
      <div className="card-head">
        <h2 id={titleId}>{ui.title}</h2>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-sm no-print"
          aria-expanded={visible}
          aria-controls={bodyId}
          aria-label={visible ? ui.hide : ui.show}
          title={visible ? ui.hide : ui.show}
          data-testid="commentary-toggle"
          onClick={toggleVisible}
        >
          <ChevronDown size={16} className="commentary-chevron" aria-hidden />
        </button>
      </div>
      <div className="card-body" id={bodyId} hidden={!visible}>
        <div className="commentary-controls no-print">
          <div data-testid="commentary-tone">
            <Segmented<CommentaryTone>
              size="sm"
              label={ui.tone}
              value={tone}
              onChange={setTone}
              options={[
                { value: 'neutral', label: ui.neutral },
                { value: 'playful', label: ui.playful },
              ]}
            />
          </div>
          <button type="button" className="btn btn-sm commentary-reshuffle" data-testid="commentary-reshuffle" onClick={() => setSeed((s) => s + 1)}>
            <Dices size={14} aria-hidden />
            {ui.reshuffle}
          </button>
        </div>
        <p className="small muted">{tone === 'playful' ? ui.hintPlayful : ui.hintNeutral}</p>
        {lines.length === 0 ? (
          <p className="small muted" data-testid="commentary-empty">
            {ui.empty}
          </p>
        ) : (
          <ul className="commentary-list" aria-live="polite" data-testid="commentary-list">
            {shown.map((l, i) => {
              const Icon = KIND_ICON[l.kind];
              return (
                // Neuer Schlüssel bei neuem Text: geänderte Sätze blenden sanft ein, unveränderte bleiben stehen.
                <li key={`${l.id}|${l.text}`} className="commentary-line" data-kind={l.kind} data-testid="commentary-line" style={{ '--i': Math.min(i, 12) } as CSSProperties}>
                  <span className="commentary-icon" aria-hidden>
                    {l.emoji ?? <Icon size={15} />}
                  </span>
                  <span className="commentary-text">
                    {l.text}
                    {l.note && <span className="commentary-note">{l.note}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {lines.length > COLLAPSED_LINES && (
          <button type="button" className="btn btn-sm btn-ghost commentary-more no-print" data-testid="commentary-more" onClick={() => setExpanded((x) => !x)}>
            {expanded ? ui.showLess : ui.showAll(lines.length)}
          </button>
        )}
      </div>
    </section>
  );
}
