'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import {
  COMPETITION_SCHEMA_VERSION,
  competitionFormat,
  competitionFormatLabel,
  validateCompetition,
  valueFromProfile,
  type Competition,
  type CompetitionFormat,
  type CompetitionMetric,
  type GuessReveal,
  type TiePolicy,
} from '@/domain/competition/competition';
import { DEFAULT_KNOCKOUT, knockoutTieRule } from '@/domain/competition/bracket';
import { DEFAULT_CLASS_BOUNDARIES_MM, DEFAULT_TEAM_MIN_SIZE, heightClassesFrom } from '@/domain/competition/formats';
import { syntheticGuessTarget } from '@/domain/competition/guess';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { createId, createSeed } from '@/domain/id';
import type { MeasurementProtocol } from '@/domain/measurement/schema';
import { DATASETS, datasetById, datasetLabel, SOURCES } from '@/domain/statistics/datasets';
import { datasetCompatibility } from '@/domain/statistics/reference';
import { formatLength, lengthUnitFor } from '@/domain/units';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';
import { SelectField } from '@/components/ui/SelectField';
import { Switch } from '@/components/ui/Switch';
import { computeModelData } from '@/components/model/useModelData';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { commitGuessTarget } from '@/storage/commitment';
import { listProfiles } from '@/storage/profiles';
import { heightClassLabel } from './CompetitionResults';
import { boundariesToText, metricInputUnit, parseBoundaries, parseMetricInput } from './metricInput';

type MetricKind = CompetitionMetric['kind'];
type TargetSource = NonNullable<GuessReveal['source']>;

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};

const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));

const FORMATS: CompetitionFormat[] = ['ranking', 'knockout', 'guess'];
/** Platzhalter-Verpflichtung nur für die Formularprüfung (die echte entsteht beim Speichern). */
const PREVIEW_COMMITMENT = '0'.repeat(64);

/** Erster Referenzdatensatz, dessen Protokoll zum Wettbewerb passt (vollständig passend bevorzugt). */
function firstCompatibleDataset(protocol: Omit<MeasurementProtocol, 'notes'>): string {
  const rated = DATASETS.map((d) => ({ d, c: datasetCompatibility(d, protocol, 0).compatibility }));
  return (rated.find((r) => r.c === 'compatible') ?? rated.find((r) => r.c === 'uncertain'))?.d.id ?? 'veale2015-erect-length';
}

export function CompetitionForm({ open, onClose, onSave, ownerId, initial }: { open: boolean; onClose: () => void; onSave: (c: Competition) => void; ownerId: string; initial?: Competition }) {
  const t = useT();
  const tc = t.competitions;
  const tf = tc.form;
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const unit = lengthUnitFor(unitSystem);
  const sep = locale === 'en' ? '.' : ',';
  const now = new Date();
  const [c, setC] = useState<Competition>(
    () =>
      initial ?? {
        id: createId(),
        schemaVersion: COMPETITION_SCHEMA_VERSION,
        ownerId,
        title: '',
        metric: { kind: 'length' },
        direction: 'desc',
        protocol: { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' },
        visibility: 'inviteOnly',
        participantLimit: 20,
        startAt: now.toISOString(),
        endAt: new Date(now.getTime() + 14 * 86400000).toISOString(),
        tiePolicy: 'shared',
        inviteCodes: [],
        status: 'active',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
  );
  const [adultsConfirmed, setAdultsConfirmed] = useState(!!initial);
  const [classesText, setClassesText] = useState(() => boundariesToText(initial?.heightClasses?.boundariesMm ?? DEFAULT_CLASS_BOUNDARIES_MM, unitSystem, sep));
  const [targetSource, setTargetSource] = useState<TargetSource>('manual');
  const [targetText, setTargetText] = useState('');
  const [targetProfileId, setTargetProfileId] = useState('');
  const [targetSeed, setTargetSeed] = useState(() => createSeed());
  const [saving, setSaving] = useState(false);
  const profiles = useLiveQuery(() => listProfiles(), []);

  const format = competitionFormat(c);
  const needsTarget = format === 'guess' && !c.guess;
  const targetProfile = profiles?.find((p) => p.id === targetProfileId) ?? profiles?.[0];
  const profileTarget = useMemo(() => {
    if (!needsTarget || targetSource !== 'profile' || !targetProfile) return null;
    const d = computeModelData(targetProfile, 'low', { locale, lengthUnit: unit });
    return d.metrics ? valueFromProfile(c.metric, targetProfile, d.metrics) : null;
  }, [needsTarget, targetSource, targetProfile, c.metric, locale, unit]);
  const pendingTarget = !needsTarget
    ? null
    : targetSource === 'manual'
      ? parseMetricInput(c, targetText, unitSystem)
      : targetSource === 'profile'
        ? profileTarget
        : syntheticGuessTarget(c, targetSeed);

  const classesParsed = c.heightClasses ? parseBoundaries(classesText, unitSystem) : null;
  const classesError = !!c.heightClasses && classesParsed === null;
  // Prüfung mit dem (noch unverbindlichen) Zielwert, damit Fehler vor dem Speichern sichtbar sind.
  const preview: Competition =
    needsTarget && pendingTarget !== null ? { ...c, guess: { algorithm: 'SHA-256', commitment: PREVIEW_COMMITMENT, reveal: { targetValue: pendingTarget, salt: PREVIEW_COMMITMENT } } } : c;
  const messages = [...validateCompetition(preview, locale).map((e) => e.message), ...(classesError ? [tf.classesParseError] : [])];

  const set = (patch: Partial<Competition>) => setC((x) => ({ ...x, ...patch }));
  const setFormat = (f: CompetitionFormat) => {
    const seed = createSeed();
    setC((x) => {
      const { format: _f, knockout: _k, guess: _g, heightClasses, teams, ...rest } = x;
      const next: Competition = { ...rest };
      if (f !== 'ranking') next.format = f;
      if (f === 'knockout') next.knockout = x.knockout ?? initial?.knockout ?? { seeding: 'value', seed };
      const guess = x.guess ?? initial?.guess;
      if (f === 'guess' && guess) next.guess = guess;
      // K.-o.-Duelle sind nicht mit Klassen/Teams kombinierbar; die Schalter sind dort ausgeblendet.
      if (f !== 'knockout') {
        if (heightClasses) next.heightClasses = heightClasses;
        if (teams) next.teams = teams;
      }
      if (f === 'guess' && next.metric.kind === 'referenceDeviation') next.metric = { kind: 'length' };
      return next;
    });
  };
  const setMetricKind = (kind: MetricKind) => {
    const metric: CompetitionMetric =
      kind === 'circumference'
        ? { kind, position: 'mid' }
        : kind === 'referenceDeviation'
          ? { kind, datasetId: firstCompatibleDataset(c.protocol) }
          : kind === 'custom'
            ? { kind, label: tf.customDefaultLabel, unit: '' }
            : { kind };
    set({ metric, direction: kind === 'referenceDeviation' ? 'asc' : c.direction });
  };
  const save = async () => {
    setSaving(true);
    try {
      let out: Competition = { ...c, updatedAt: new Date().toISOString() };
      if (needsTarget) {
        if (pendingTarget === null) return;
        out = { ...out, guess: await commitGuessTarget(out.id, pendingTarget, targetSource) };
      }
      onSave(out);
    } finally {
      setSaving(false);
    }
  };

  const metricOptions = opts<MetricKind>(tf.metric).filter((o) => format !== 'guess' || o.value !== 'referenceDeviation');
  const dataset = c.metric.kind === 'referenceDeviation' ? datasetById(c.metric.datasetId) : undefined;
  const datasetOptions = DATASETS.filter((d) => d.id === dataset?.id || datasetCompatibility(d, c.protocol, 0, locale).compatibility !== 'incompatible').map((d) => ({
    value: d.id,
    label: `${datasetLabel(d, locale)} – ${SOURCES[d.source].shortCitation}`,
  }));
  const knockout = c.knockout ?? DEFAULT_KNOCKOUT;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? tf.editTitle : tf.newTitle}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="button" className="btn btn-primary" disabled={messages.length > 0 || !adultsConfirmed || saving} onClick={save} data-testid="competition-save">
            {t.common.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field-label" htmlFor="c-title">
          {tf.title}
        </label>
        <input id="c-title" className="input" maxLength={80} value={c.title} onChange={(e) => set({ title: e.target.value })} data-testid="competition-title" />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="c-desc">
          {tf.description}
        </label>
        <textarea id="c-desc" className="input" maxLength={500} value={c.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
      </div>
      <div className="field" data-testid="competition-format">
        <span className="field-label">{tf.format}</span>
        <Segmented label={tf.format} value={format} onChange={setFormat} full options={FORMATS.map((f) => ({ value: f, label: competitionFormatLabel(f, locale) }))} />
        <p className="small muted">{tf.formatHint[format]}</p>
      </div>
      <div className="grid-2">
        <SelectField label={tf.criterion} value={c.metric.kind} options={metricOptions} disabled={format === 'guess' && !!c.guess} onChange={setMetricKind} />
        <div className="field" data-testid="competition-goal">
          <span className="field-label">{tf.goal}</span>
          {format === 'guess' ? (
            <p className="small muted">{tf.goalGuess}</p>
          ) : c.metric.kind === 'referenceDeviation' ? (
            <p className="small muted">{tf.goalDeviation}</p>
          ) : (
            <Segmented
              label={tf.goal}
              value={c.direction}
              full
              onChange={(direction) => set({ direction })}
              options={[
                { value: 'desc', label: tc.direction.desc },
                { value: 'asc', label: tc.direction.asc },
              ]}
            />
          )}
        </div>
      </div>
      {c.metric.kind === 'circumference' && (
        <SelectField label={tf.circumferencePosition} value={c.metric.position} options={opts(t.enums.circPos)} onChange={(position) => set({ metric: { kind: 'circumference', position } })} />
      )}
      {c.metric.kind === 'referenceDeviation' && (
        <div data-testid="competition-average">
          <SelectField label={tf.referenceDataset} value={c.metric.datasetId} options={datasetOptions} onChange={(datasetId) => set({ metric: { kind: 'referenceDeviation', datasetId } })} />
          {dataset && (
            <p className="small muted">
              {tf.averageSource(formatLength(dataset.distribution.meanMm, unit), `${SOURCES[dataset.source].citation} (n = ${dataset.sampleSize.toLocaleString(LOCALE_TAG[locale])})`)}
            </p>
          )}
          <p className="small faint">{tf.averageCompatibleOnly}</p>
        </div>
      )}
      {c.metric.kind === 'bodyHeight' && <p className="small muted">{tf.bodyHeightNote}</p>}
      {c.metric.kind === 'custom' && (
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="c-cl">
              {tf.customLabel}
            </label>
            <input id="c-cl" className="input" maxLength={60} value={c.metric.label} onChange={(e) => set({ metric: { kind: 'custom', label: e.target.value, unit: c.metric.kind === 'custom' ? c.metric.unit : '' } })} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="c-cu">
              {tf.customUnit}
            </label>
            <input id="c-cu" className="input" maxLength={12} value={c.metric.unit} onChange={(e) => set({ metric: { kind: 'custom', label: c.metric.kind === 'custom' ? c.metric.label : '', unit: e.target.value } })} />
          </div>
        </div>
      )}

      {format === 'knockout' && (
        <div data-testid="competition-knockout">
          <div className="grid-2">
            <SelectField label={tf.seeding} value={knockout.seeding} options={opts(tf.seedingOption)} onChange={(seeding) => set({ knockout: { ...knockout, seeding } })} />
            {knockout.seeding === 'random' && (
              <div className="field">
                <label className="field-label" htmlFor="c-seed">
                  {tf.seed}
                </label>
                <input
                  id="c-seed"
                  className="input"
                  type="number"
                  min={0}
                  max={2147483647}
                  value={knockout.seed}
                  onChange={(e) => set({ knockout: { ...knockout, seed: Math.round(Number(e.target.value)) } })}
                />
              </div>
            )}
          </div>
          <p className="small muted">{tc.bracket.tieRule[knockoutTieRule(c)]}</p>
        </div>
      )}

      {format === 'guess' && (
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-testid="competition-target">
          <legend className="field-label">{tf.targetTitle}</legend>
          {!needsTarget ? (
            <p className="small muted">{tf.targetLocked}</p>
          ) : (
            <>
              <Segmented label={tf.targetSource} value={targetSource} onChange={setTargetSource} full options={opts(tf.targetSourceOption)} />
              {targetSource === 'manual' && (
                <div className="field">
                  <label className="field-label" htmlFor="c-target">
                    {tf.targetValue(metricInputUnit(c, unitSystem))}
                  </label>
                  <input id="c-target" className="input" inputMode="decimal" autoComplete="off" value={targetText} onChange={(e) => setTargetText(e.target.value)} data-testid="competition-target-value" />
                </div>
              )}
              {targetSource === 'profile' &&
                (profiles && profiles.length > 0 ? (
                  <div className="field">
                    <label className="field-label" htmlFor="c-target-profile">
                      {tf.targetProfile}
                    </label>
                    <select id="c-target-profile" className="select input" value={targetProfile?.id ?? ''} onChange={(e) => setTargetProfileId(e.target.value)}>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.alias}
                        </option>
                      ))}
                    </select>
                    {profileTarget === null ? <p className="field-msg error">{tf.targetProfileMissing}</p> : <p className="small muted">{tf.targetHiddenNote}</p>}
                  </div>
                ) : (
                  <p className="small muted">{tf.noProfiles}</p>
                ))}
              {targetSource === 'synthetic' && (
                <div className="field">
                  <label className="field-label" htmlFor="c-target-seed">
                    {tf.seed}
                  </label>
                  <input
                    id="c-target-seed"
                    className="input"
                    type="number"
                    min={0}
                    max={2147483647}
                    value={targetSeed}
                    onChange={(e) => setTargetSeed(Math.max(0, Math.min(2147483647, Math.round(Number(e.target.value)) || 0)))}
                  />
                  <p className="small muted">{tf.targetHiddenNote}</p>
                </div>
              )}
            </>
          )}
          <p className="small faint">{tf.targetCommitNote}</p>
        </fieldset>
      )}

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label">{tf.protocol}</legend>
        <div className="grid-2">
          <SelectField label={t.fields.state} value={c.protocol.state} options={opts(t.enums.state)} onChange={(state) => set({ protocol: { ...c.protocol, state } })} />
          <SelectField label={tf.lengthReference} value={c.protocol.lengthReference} options={opts(t.enums.lengthRef)} onChange={(lengthReference) => set({ protocol: { ...c.protocol, lengthReference } })} />
          <SelectField label={tf.lengthPath} value={c.protocol.lengthPath} options={opts(t.enums.lengthPath)} onChange={(lengthPath) => set({ protocol: { ...c.protocol, lengthPath } })} />
          <SelectField label={tf.circumferencePosition} value={c.protocol.primaryCircumference} options={opts(t.enums.circPos)} onChange={(primaryCircumference) => set({ protocol: { ...c.protocol, primaryCircumference } })} />
          <SelectField label={tf.measuredBy} value={c.protocol.measuredBy} options={opts(t.enums.measuredBy)} onChange={(measuredBy) => set({ protocol: { ...c.protocol, measuredBy } })} />
        </div>
      </fieldset>

      {format !== 'knockout' && (
        <div className="stack" data-testid="competition-groups">
          <Switch
            checked={!!c.heightClasses}
            label={tf.classesToggle}
            onChange={(on) => {
              if (on) set({ heightClasses: { boundariesMm: parseBoundaries(classesText, unitSystem) ?? [...DEFAULT_CLASS_BOUNDARIES_MM] } });
              else setC(({ heightClasses: _h, ...rest }) => rest);
            }}
          />
          {c.heightClasses && (
            <div className="field">
              <label className="field-label" htmlFor="c-classes">
                {tf.classesBoundaries(unit)}
              </label>
              <input
                id="c-classes"
                className="input"
                inputMode="decimal"
                autoComplete="off"
                value={classesText}
                aria-invalid={classesError}
                data-testid="competition-classes"
                onChange={(e) => {
                  setClassesText(e.target.value);
                  const b = parseBoundaries(e.target.value, unitSystem);
                  if (b) set({ heightClasses: { boundariesMm: b } });
                }}
              />
              <p className="small muted">{tf.classesPreview(heightClassesFrom(c.heightClasses.boundariesMm).map((cls) => heightClassLabel(cls, tc.classRanking, unitSystem)).join(' · '))}</p>
              <p className="small faint">{tf.classesHelp}</p>
            </div>
          )}
          <Switch
            checked={!!c.teams}
            label={tf.teamsToggle}
            onChange={(on) => {
              if (on) set({ teams: { minSize: DEFAULT_TEAM_MIN_SIZE } });
              else setC(({ teams: _t, ...rest }) => rest);
            }}
          />
          {c.teams && (
            <div className="field">
              <label className="field-label" htmlFor="c-team-min">
                {tf.teamsMin}
              </label>
              <input
                id="c-team-min"
                className="input"
                type="number"
                min={1}
                max={50}
                value={c.teams.minSize}
                data-testid="competition-team-min"
                onChange={(e) => set({ teams: { minSize: Math.round(Number(e.target.value)) } })}
                style={{ width: 120 }}
              />
              <p className="small faint">{tf.teamsHelp}</p>
            </div>
          )}
        </div>
      )}

      <div className="grid-2">
        <SelectField label={tf.visibility} help={tf.visibilityHelp} value={c.visibility} options={opts(tf.visibilityOption)} onChange={(visibility) => set({ visibility })} />
        <SelectField label={tf.tie} value={c.tiePolicy} options={opts<TiePolicy>(tf.tieOption)} onChange={(tiePolicy) => set({ tiePolicy })} />
      </div>
      <div className="grid-3">
        <div className="field">
          <label className="field-label" htmlFor="c-lim">
            {tf.participantLimit}
          </label>
          <input id="c-lim" className="input" type="number" min={2} max={1000} value={c.participantLimit} onChange={(e) => set({ participantLimit: Math.round(Number(e.target.value)) })} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="c-start">
            {tf.start}
          </label>
          <input id="c-start" className="input" type="datetime-local" value={toLocalInput(c.startAt)} onChange={(e) => e.target.value && set({ startAt: new Date(e.target.value).toISOString() })} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="c-end">
            {tf.end}
          </label>
          <input id="c-end" className="input" type="datetime-local" value={toLocalInput(c.endAt)} onChange={(e) => e.target.value && set({ endAt: new Date(e.target.value).toISOString() })} />
        </div>
      </div>
      <SelectField label={tf.status} value={c.status} options={opts(tf.statusOption)} onChange={(status) => set({ status })} />
      {messages.length > 0 && (
        <ul className="field-msg error" style={{ margin: 0, paddingLeft: 16, display: 'block' }} data-testid="competition-errors">
          {messages.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <label className="switch">
        <input type="checkbox" checked={adultsConfirmed} onChange={(e) => setAdultsConfirmed(e.target.checked)} data-testid="competition-adults" />
        <span>{tf.adults}</span>
      </label>
    </Dialog>
  );
}
