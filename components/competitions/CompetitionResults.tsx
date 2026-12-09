'use client';
/**
 * Ergebnisansichten der Wettbewerbsformate (ADR-0017): Zielwert des Schätz-Duells, Ranglisten je
 * Größenklasse, Team-Wertung, K.-o.-Turnierbaum und 3D-Aufstellung.
 */
import { FileDown, FileUp, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { competitionFormat, type Competition, type Entry, type RankedEntry } from '@/domain/competition/competition';
import { computeBracket, type BracketSlot } from '@/domain/competition/bracket';
import { computeClassRankings, computeTeamRanking, type HeightClass } from '@/domain/competition/formats';
import { acceptGuessResultFile, createGuessResultFile, guessClosed, guessTargetVisible, verifyGuessReveal } from '@/domain/competition/guess';
import { LINEUP_MAX, lineupContent, lineupEntries, lineupSupported } from '@/domain/competition/lineup';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { lengthUnitFor, type UnitSystem } from '@/domain/units';
import { InfoTip } from '@/components/ui/InfoTip';
import { toast } from '@/components/ui/toast';
import { computeModelData } from '@/components/model/useModelData';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { downloadText } from '@/components/studio/PrintDialog';
import { useLocale, useT, type Messages } from '@/i18n';
import { useSettings } from '@/state/settings';
import { sha256Hex } from '@/storage/commitment';
import { putCompetition } from '@/storage/competitions';
import type { ViewerModel } from '@/rendering/ModelViewer';
import { Label } from '@/rendering/parts/Label';
import { formatDateTimeShort, formatLengthCompact, formatMetricValue } from './metricInput';

/** Bezeichnung einer Größenklasse, z. B. „170 cm bis unter 185 cm“. */
export function heightClassLabel(cls: HeightClass, t: Messages['competitions']['classRanking'], unitSystem: UnitSystem): string {
  const f = (mm: number) => formatLengthCompact(mm, unitSystem);
  if (cls.minMm === null) return cls.maxMm === null ? '–' : t.below(f(cls.maxMm));
  if (cls.maxMm === null) return t.from(f(cls.minMm));
  return t.between(f(cls.minMm), f(cls.maxMm));
}

// --- Schätz-Duell: Zielwert ------------------------------------------------------------------

export function GuessCard({ c, external }: { c: Competition; external: boolean }) {
  const t = useT();
  const tc = t.competitions;
  const tg = tc.guess;
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const now = new Date();
  const closed = guessClosed(c, now);
  const visible = guessTargetVisible(c, now);
  const fileRef = useRef<HTMLInputElement>(null);
  const guess = c.guess;
  const key = guess ? JSON.stringify(guess) : '';
  const [check, setCheck] = useState<{ key: string; ok: boolean } | null>(null);

  // Fingerabdruck der angezeigten Auflösung prüfen (auch bei der veranstaltenden Person).
  useEffect(() => {
    if (!visible || !guess?.reveal) return;
    let alive = true;
    verifyGuessReveal(c.id, guess.commitment, guess.reveal, sha256Hex).then((ok) => alive && setCheck({ key: JSON.stringify(guess), ok }));
    return () => {
      alive = false;
    };
  }, [visible, c.id, guess]);

  if (!guess) return null;
  const reveal = guess.reveal;
  return (
    <div className="card" data-testid="guess-target">
      <div className="card-head">
        <h2>{tg.title}</h2>
      </div>
      <div className="card-body">
        {visible && reveal ? (
          <p>
            <strong data-testid="guess-target-value">{formatMetricValue(c, reveal.targetValue, unitSystem)}</strong>
            {reveal.source && <span className="small muted"> · {tg.source[reveal.source]}</span>}
          </p>
        ) : (
          <p className="small muted">{closed && external ? tg.awaitResult : tg.hidden(formatDateTimeShort(c.endAt, LOCALE_TAG[locale]))}</p>
        )}
        {visible && check?.key === key && (
          <p className={`small row ${check.ok ? '' : 'field-msg error'}`} role="status" data-testid="guess-verified">
            {check.ok ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />} {check.ok ? tg.verified : tg.verifyFailed}
          </p>
        )}
        <dl className="kv">
          <dt>
            {tg.commitment}
            <InfoTip text={tg.commitmentHelp} label={tg.commitment} />
          </dt>
          <dd>
            <code title={guess.commitment} data-testid="guess-commitment">
              {guess.commitment.slice(0, 16)}…
            </code>
          </dd>
        </dl>
        {!external && visible && (
          <>
            <div className="row">
              <button
                type="button"
                className="btn"
                data-testid="btn-guess-export"
                onClick={() => {
                  const file = createGuessResultFile(c, new Date());
                  if (file) downloadText(tg.fileName(c.id.slice(0, 8)), JSON.stringify(file, null, 2));
                }}
              >
                <FileDown size={15} /> {tg.export}
              </button>
            </div>
            <p className="small faint">{tg.exportNote}</p>
          </>
        )}
        {external && closed && !visible && (
          <div className="row">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()} data-testid="btn-guess-import">
              <FileUp size={15} /> {tg.import}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              data-testid="import-guess-result"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                let json: unknown;
                try {
                  json = JSON.parse(await f.text());
                } catch {
                  toast.error(tc.invalidFile);
                  return;
                }
                const r = await acceptGuessResultFile(c, json, new Date(), sha256Hex, locale);
                if (!r.ok) return toast.error(r.errors.join(' '));
                await putCompetition(r.competition);
                toast.success(tg.imported);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// --- Kleine Ranglisten (Klassen) -------------------------------------------------------------

function MiniRanking({ c, ranking }: { c: Competition; ranking: RankedEntry[] }) {
  const tc = useT().competitions;
  const unitSystem = useSettings((s) => s.unitSystem);
  const guess = competitionFormat(c) === 'guess';
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="num">{tc.col.rank}</th>
            <th>{tc.col.pseudonym}</th>
            <th className="num">{guess ? tc.col.guess : tc.col.value}</th>
            {guess && <th className="num">{tc.col.difference}</th>}
          </tr>
        </thead>
        <tbody>
          {ranking.map((r) => (
            <tr key={r.entry.id}>
              <td className="num">
                {r.rank}
                {r.tied && <span className="faint small"> {tc.tied}</span>}
              </td>
              <td>
                {r.entry.pseudonym}
                {r.entry.provenance === 'synthetic' && (
                  <>
                    {' '}
                    <span className="badge info">{tc.synthetic}</span>
                  </>
                )}
              </td>
              <td className="num">{formatMetricValue(c, r.entry.submittedValue, unitSystem)}</td>
              {guess && <td className="num">{formatMetricValue(c, r.score, unitSystem)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ClassRankingCard({ c, entries }: { c: Competition; entries: Entry[] }) {
  const tc = useT().competitions;
  const tk = tc.classRanking;
  const unitSystem = useSettings((s) => s.unitSystem);
  // Bei jedem Rendern neu (günstig; hängt beim Schätz-Duell vom aktuellen Zeitpunkt ab).
  const result = computeClassRankings(c, entries, new Date());
  if (!c.heightClasses) return null;
  return (
    <div className="card" data-testid="class-ranking">
      <div className="card-head">
        <h2>{tk.title}</h2>
        <span className="small faint">{tk.hint}</span>
      </div>
      <div className="card-body stack">
        {result === null ? (
          <p className="small muted">{tc.guessPending}</p>
        ) : (
          <>
            {result.classes.map((k) => (
              <section key={k.cls.index} className="stack" style={{ gap: 6 }} aria-label={heightClassLabel(k.cls, tk, unitSystem)}>
                <h3 className="small" style={{ margin: 0 }}>
                  {heightClassLabel(k.cls, tk, unitSystem)} <span className="faint">· {tk.count(k.ranking.length)}</span>
                </h3>
                {k.ranking.length === 0 ? <p className="small muted">{tk.empty}</p> : <MiniRanking c={c} ranking={k.ranking} />}
              </section>
            ))}
            {result.unclassified.length > 0 && (
              <p className="small muted" data-testid="class-unclassified">
                {tk.unclassified}: {result.unclassified.map((e) => e.pseudonym).join(', ')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// --- Team-Wertung ----------------------------------------------------------------------------

export function TeamRankingCard({ c, entries }: { c: Competition; entries: Entry[] }) {
  const tc = useT().competitions;
  const tt = tc.teamRanking;
  const unitSystem = useSettings((s) => s.unitSystem);
  const result = computeTeamRanking(c, entries, new Date());
  if (!c.teams) return null;
  const guess = competitionFormat(c) === 'guess';
  return (
    <div className="card" data-testid="team-ranking">
      <div className="card-head">
        <h2>{tt.title}</h2>
        <span className="small faint">{tt.hint(c.teams.minSize)}</span>
      </div>
      <div className="card-body stack">
        {result === null ? (
          <p className="small muted">{tc.guessPending}</p>
        ) : result.ranked.length + result.unranked.length === 0 ? (
          <p className="small muted">{tt.empty}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">{tc.col.rank}</th>
                  <th>{tc.col.team}</th>
                  <th className="num">{tc.col.n}</th>
                  <th className="num">{guess ? `${tc.col.mean} (${tc.col.difference})` : tc.col.mean}</th>
                </tr>
              </thead>
              <tbody>
                {[...result.ranked, ...result.unranked].map((team) => (
                  <tr key={team.key}>
                    <td className="num">
                      {team.rank ?? '–'}
                      {team.tied && <span className="faint small"> {tc.tied}</span>}
                    </td>
                    <td>
                      {team.name}
                      {team.rank === null && <span className="small muted"> · {tt.unranked}</span>}
                    </td>
                    <td className="num">{team.n}</td>
                    <td className="num">{formatMetricValue(c, team.mean, unitSystem)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result && result.withoutTeam.length > 0 && <p className="small muted">{tt.withoutTeam(result.withoutTeam.length)}</p>}
      </div>
    </div>
  );
}

// --- K.-o.-Duelle ----------------------------------------------------------------------------

function roundName(t: Messages['competitions']['bracket'], round: number, total: number): string {
  const left = total - round;
  if (left === 1) return t.round.final;
  if (left === 2) return t.round.semi;
  if (left === 3) return t.round.quarter;
  if (left === 4) return t.round.eighth;
  return t.round.n(round + 1);
}

function Slot({ c, slot, win }: { c: Competition; slot: BracketSlot; win: boolean }) {
  const tb = useT().competitions.bracket;
  const unitSystem = useSettings((s) => s.unitSystem);
  return (
    <div className={`bracket-slot${win ? ' win' : ''}`}>
      <span className="seed" title={tb.seed(slot.seed)}>
        {slot.seed}
      </span>
      <span className="name">{slot.entry.pseudonym}</span>
      <span className="val">{formatMetricValue(c, slot.score, unitSystem)}</span>
    </div>
  );
}

export function BracketCard({ c, entries, provisional }: { c: Competition; entries: Entry[]; provisional: boolean }) {
  const tc = useT().competitions;
  const tb = tc.bracket;
  const b = useMemo(() => computeBracket(c, entries), [c, entries]);
  return (
    <div className="card" data-testid="bracket">
      <div className="card-head">
        <h2>{tb.title}</h2>
        {provisional && <span className="small faint">{tb.provisional}</span>}
      </div>
      <div className="card-body stack">
        {b.seeds.length < 2 ? (
          <p className="small muted">{tb.tooFew}</p>
        ) : (
          <div className="bracket">
            {b.rounds.map((duels, r) => (
              <section key={r} className="bracket-round" aria-label={roundName(tb, r, b.rounds.length)}>
                <h3>{roundName(tb, r, b.rounds.length)}</h3>
                <ol>
                  {duels.map((d) => (
                    <li
                      key={d.index}
                      className="bracket-duel"
                      data-testid="bracket-duel"
                      aria-label={tb.duelAria(d.a?.entry.pseudonym ?? tb.bye, d.b?.entry.pseudonym ?? tb.bye, d.winner?.entry.pseudonym ?? '–')}
                    >
                      {d.a ? <Slot c={c} slot={d.a} win={d.winner === d.a} /> : <div className="bracket-slot bye">{tb.bye}</div>}
                      {d.b ? <Slot c={c} slot={d.b} win={d.winner === d.b} /> : <div className="bracket-slot bye">{tb.bye}</div>}
                      {d.tie && <div className="bracket-note">{tb.tieNote[b.tieRule]}</div>}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
            {b.winner && (
              <section className="bracket-round" aria-label={tb.winner}>
                <h3>{tb.winner}</h3>
                <ol>
                  <li className="bracket-duel" data-testid="bracket-winner">
                    <Slot c={c} slot={b.winner} win />
                  </li>
                </ol>
              </section>
            )}
          </div>
        )}
        <p className="small muted">{tb.tieRule[b.tieRule]}</p>
      </div>
    </div>
  );
}

// --- Aufstellung -----------------------------------------------------------------------------

export function LineupCard({ c, ranking }: { c: Competition; ranking: RankedEntry[] }) {
  const tl = useT().competitions.lineup;
  const [show, setShow] = useState(false);
  if (!lineupSupported(c)) return null;
  return (
    <div className="card" data-testid="lineup">
      <div className="card-head">
        <h2>{tl.title}</h2>
        <span className="spacer" />
        <button type="button" className="btn btn-sm" aria-expanded={show} onClick={() => setShow((s) => !s)} data-testid="btn-lineup">
          {show ? tl.hide : tl.show}
        </button>
      </div>
      <div className="card-body stack">
        <div className="callout info">
          <span className="small" data-testid="lineup-note">
            {tl.note}
          </span>
        </div>
        <p className="small muted">{tl.limit(LINEUP_MAX)}</p>
        {show && (ranking.length === 0 ? <p className="small muted">{tl.empty}</p> : <LineupViewer c={c} ranking={ranking} />)}
      </div>
    </div>
  );
}

function LineupViewer({ c, ranking }: { c: Competition; ranking: RankedEntry[] }) {
  const tl = useT().competitions.lineup;
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const unit = lengthUnitFor(unitSystem);
  const [view, setView] = useState<CameraMode>('side');

  const scene = useMemo(() => {
    const items = lineupEntries(ranking).map((r) => {
      const content = lineupContent(c, r.entry.submittedValue);
      const data = content ? computeModelData(content, 'low', { locale, lengthUnit: unit }) : null;
      return { r, skin: content?.appearance.skinTone ?? 't3', meshes: data?.meshes ?? null, metrics: data?.metrics ?? null };
    });
    const shown = items.flatMap((i) => (i.meshes && i.metrics ? [{ ...i, meshes: i.meshes, metrics: i.metrics }] : []));
    const skipped = items.filter((i) => !i.meshes || !i.metrics).map((i) => i.r.entry.pseudonym);
    // Abstand aus der größten Modellbreite (aufrecht: Querschnitt bzw. Eichel), plus Luft für die Beschriftung
    const spacing = Math.max(60, ...shown.map((i) => Math.max(...i.metrics.crossSections.map((s) => Math.max(s.widthMm, s.heightMm)), i.metrics.glansCircumferenceMm / Math.PI) + 40));
    const below = Math.max(0, ...shown.map((i) => i.metrics.hiddenLengthMm)) + 24;
    const models: ViewerModel[] = shown.map((i, n) => ({
      key: i.r.entry.id,
      meshes: i.meshes,
      metrics: i.metrics,
      skin: i.skin,
      // Aufrecht: Schaftachse (+X) zeigt nach oben (+Y)
      elevationRad: Math.PI / 2,
      offset: [n * spacing, 0, 0],
      showDimensions: false,
      // Erscheinen: aus dem Boden wachsen
      animate: true,
    }));
    const top = Math.max(0, ...shown.map((i) => i.metrics.visibleChordMm));
    // Platz für zwei versetzte Beschriftungsreihen unter dem Boden
    const bounds = { min: [-spacing / 2, -below - 70, -10] as [number, number, number], max: [(shown.length - 1) * spacing + spacing / 2, top + 10, 10] as [number, number, number] };
    return { shown, skipped, spacing, below, models, bounds };
  }, [c, ranking, locale, unit]);

  const labels = (
    <>
      {scene.shown.map((i, n) => (
        <Label key={i.r.entry.id} position={[n * scene.spacing, -scene.below - (n % 2) * 40, 0]} testId={`lineup-label-${n + 1}`}>
          <div className="dim-label">
            {i.r.rank}. {i.r.entry.pseudonym}
            <span>{formatMetricValue(c, i.r.entry.submittedValue, unitSystem)}</span>
          </div>
        </Label>
      ))}
    </>
  );

  return (
    <>
      <ViewerPanel
        models={scene.models}
        view={view}
        onViewChange={setView}
        showBasePlane={false}
        ariaLabel={tl.aria(scene.models.length)}
        extra={labels}
        extraBounds={scene.bounds}
        height="min(56dvh, 520px)"
        fallback={
          <div className="small">
            <p className="muted">{tl.fallback}</p>
            <ol>
              {scene.shown.map((i) => (
                <li key={i.r.entry.id}>
                  {i.r.rank}. {i.r.entry.pseudonym} – {formatMetricValue(c, i.r.entry.submittedValue, unitSystem)}
                </li>
              ))}
            </ol>
          </div>
        }
      />
      {scene.skipped.length > 0 && <p className="small muted">{tl.skipped(scene.skipped.join(', '))}</p>}
    </>
  );
}
