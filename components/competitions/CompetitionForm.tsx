'use client';
import { useState } from 'react';
import {
  COMPETITION_SCHEMA_VERSION,
  validateCompetition,
  type Competition,
  type CompetitionMetric,
  type TiePolicy,
} from '@/domain/competition/competition';
import { createId } from '@/domain/id';
import { DATASETS, datasetLabel } from '@/domain/statistics/datasets';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField } from '@/components/ui/SelectField';
import { useLocale, useT } from '@/i18n';

type MetricKind = CompetitionMetric['kind'];

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};

const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));

export function CompetitionForm({ open, onClose, onSave, ownerId, initial }: { open: boolean; onClose: () => void; onSave: (c: Competition) => void; ownerId: string; initial?: Competition }) {
  const t = useT();
  const tf = t.competitions.form;
  const locale = useLocale();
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
  const errors = validateCompetition(c, locale);
  const set = (patch: Partial<Competition>) => setC((x) => ({ ...x, ...patch }));
  const setMetricKind = (kind: MetricKind) => {
    const metric: CompetitionMetric =
      kind === 'circumference'
        ? { kind, position: 'mid' }
        : kind === 'referenceDeviation'
          ? { kind, datasetId: 'veale2015-erect-length' }
          : kind === 'custom'
            ? { kind, label: tf.customDefaultLabel, unit: '' }
            : { kind };
    set({ metric, direction: kind === 'referenceDeviation' ? 'asc' : c.direction });
  };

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
          <button
            type="button"
            className="btn btn-primary"
            disabled={errors.length > 0 || !adultsConfirmed}
            onClick={() => onSave({ ...c, updatedAt: new Date().toISOString() })}
            data-testid="competition-save"
          >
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
      <div className="grid-2">
        <SelectField label={tf.criterion} value={c.metric.kind} options={opts<MetricKind>(tf.metric)} onChange={setMetricKind} />
        <SelectField
          label={tf.wins}
          value={c.direction}
          disabled={c.metric.kind === 'referenceDeviation'}
          options={opts(t.competitions.direction)}
          onChange={(v) => set({ direction: v })}
        />
      </div>
      {c.metric.kind === 'circumference' && (
        <SelectField label={tf.circumferencePosition} value={c.metric.position} options={opts(t.enums.circPos)} onChange={(position) => set({ metric: { kind: 'circumference', position } })} />
      )}
      {c.metric.kind === 'referenceDeviation' && (
        <SelectField
          label={tf.referenceDataset}
          value={c.metric.datasetId}
          options={DATASETS.map((d) => ({ value: d.id, label: datasetLabel(d, locale) }))}
          onChange={(datasetId) => set({ metric: { kind: 'referenceDeviation', datasetId } })}
        />
      )}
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
      <div className="grid-2">
        <SelectField
          label={tf.visibility}
          help={tf.visibilityHelp}
          value={c.visibility}
          options={opts(tf.visibilityOption)}
          onChange={(visibility) => set({ visibility })}
        />
        <SelectField
          label={tf.tie}
          value={c.tiePolicy}
          options={opts<TiePolicy>(tf.tieOption)}
          onChange={(tiePolicy) => set({ tiePolicy })}
        />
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
      <SelectField
        label={tf.status}
        value={c.status}
        options={opts(tf.statusOption)}
        onChange={(status) => set({ status })}
      />
      {errors.length > 0 && (
        <ul className="field-msg error" style={{ margin: 0, paddingLeft: 16, display: 'block' }}>
          {errors.map((e) => (
            <li key={e.field + e.message}>{e.message}</li>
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
