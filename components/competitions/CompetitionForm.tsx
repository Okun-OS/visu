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
import { DATASETS } from '@/domain/statistics/datasets';
import { Dialog } from '@/components/ui/Dialog';
import { SelectField } from '@/components/ui/SelectField';
import { CIRC_POS_LABEL, LENGTH_PATH_LABEL, LENGTH_REF_LABEL, MEASURED_BY_LABEL, STATE_LABEL } from '@/components/model/labels';

type MetricKind = CompetitionMetric['kind'];

const METRIC_LABEL: Record<MetricKind, string> = {
  length: 'Länge',
  circumference: 'Umfang',
  volume: 'Geschätztes Volumen (Modell)',
  heightRatio: 'Verhältnis zur Körpergröße',
  referenceDeviation: 'Geringste Abweichung vom Referenzmittelwert',
  custom: 'Frei definiertes numerisches Kriterium',
};

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};

const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));

export function CompetitionForm({ open, onClose, onSave, ownerId, initial }: { open: boolean; onClose: () => void; onSave: (c: Competition) => void; ownerId: string; initial?: Competition }) {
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
  const errors = validateCompetition(c);
  const set = (patch: Partial<Competition>) => setC((x) => ({ ...x, ...patch }));
  const setMetricKind = (kind: MetricKind) => {
    const metric: CompetitionMetric =
      kind === 'circumference'
        ? { kind, position: 'mid' }
        : kind === 'referenceDeviation'
          ? { kind, datasetId: 'veale2015-erect-length' }
          : kind === 'custom'
            ? { kind, label: 'Kriterium', unit: '' }
            : { kind };
    set({ metric, direction: kind === 'referenceDeviation' ? 'asc' : c.direction });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? 'Wettbewerb bearbeiten' : 'Neuer privater Wettbewerb'}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={errors.length > 0 || !adultsConfirmed}
            onClick={() => onSave({ ...c, updatedAt: new Date().toISOString() })}
            data-testid="competition-save"
          >
            Speichern
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field-label" htmlFor="c-title">
          Titel
        </label>
        <input id="c-title" className="input" maxLength={80} value={c.title} onChange={(e) => set({ title: e.target.value })} data-testid="competition-title" />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="c-desc">
          Beschreibung (optional)
        </label>
        <textarea id="c-desc" className="input" maxLength={500} value={c.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
      </div>
      <div className="grid-2">
        <SelectField label="Kriterium" value={c.metric.kind} options={opts(METRIC_LABEL)} onChange={setMetricKind} />
        <SelectField
          label="Gewinnt"
          value={c.direction}
          disabled={c.metric.kind === 'referenceDeviation'}
          options={[
            { value: 'desc', label: 'größter Wert' },
            { value: 'asc', label: 'kleinster Wert' },
          ]}
          onChange={(v) => set({ direction: v })}
        />
      </div>
      {c.metric.kind === 'circumference' && (
        <SelectField label="Umfangsposition" value={c.metric.position} options={opts(CIRC_POS_LABEL)} onChange={(position) => set({ metric: { kind: 'circumference', position } })} />
      )}
      {c.metric.kind === 'referenceDeviation' && (
        <SelectField
          label="Referenzdatensatz"
          value={c.metric.datasetId}
          options={DATASETS.map((d) => ({ value: d.id, label: d.label }))}
          onChange={(datasetId) => set({ metric: { kind: 'referenceDeviation', datasetId } })}
        />
      )}
      {c.metric.kind === 'custom' && (
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="c-cl">
              Bezeichnung
            </label>
            <input id="c-cl" className="input" maxLength={60} value={c.metric.label} onChange={(e) => set({ metric: { kind: 'custom', label: e.target.value, unit: c.metric.kind === 'custom' ? c.metric.unit : '' } })} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="c-cu">
              Einheit
            </label>
            <input id="c-cu" className="input" maxLength={12} value={c.metric.unit} onChange={(e) => set({ metric: { kind: 'custom', label: c.metric.kind === 'custom' ? c.metric.label : '', unit: e.target.value } })} />
          </div>
        </div>
      )}
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label">Verbindliches Messprotokoll</legend>
        <div className="grid-2">
          <SelectField label="Zustand" value={c.protocol.state} options={opts(STATE_LABEL)} onChange={(state) => set({ protocol: { ...c.protocol, state } })} />
          <SelectField label="Längenbezug" value={c.protocol.lengthReference} options={opts(LENGTH_REF_LABEL)} onChange={(lengthReference) => set({ protocol: { ...c.protocol, lengthReference } })} />
          <SelectField label="Längenpfad" value={c.protocol.lengthPath} options={opts(LENGTH_PATH_LABEL)} onChange={(lengthPath) => set({ protocol: { ...c.protocol, lengthPath } })} />
          <SelectField label="Umfangsposition" value={c.protocol.primaryCircumference} options={opts(CIRC_POS_LABEL)} onChange={(primaryCircumference) => set({ protocol: { ...c.protocol, primaryCircumference } })} />
          <SelectField label="Messung durch" value={c.protocol.measuredBy} options={opts(MEASURED_BY_LABEL)} onChange={(measuredBy) => set({ protocol: { ...c.protocol, measuredBy } })} />
        </div>
      </fieldset>
      <div className="grid-2">
        <SelectField
          label="Sichtbarkeit"
          help="Öffentliche Wettbewerbe sind erst nach Datenschutz- und Moderationsprüfung vorgesehen."
          value={c.visibility}
          options={[
            { value: 'inviteOnly', label: 'Nur mit Einladungscode' },
            { value: 'private', label: 'Privat (nur dieses Gerät)' },
          ]}
          onChange={(visibility) => set({ visibility })}
        />
        <SelectField
          label="Gleichstand"
          value={c.tiePolicy}
          options={[
            { value: 'shared', label: 'Gleicher Rang (1-2-2-4)' },
            { value: 'dense', label: 'Gleicher Rang, ohne Lücke (1-2-2-3)' },
            { value: 'earliestWins', label: 'Früherer Eintrag gewinnt' },
          ] as { value: TiePolicy; label: string }[]}
          onChange={(tiePolicy) => set({ tiePolicy })}
        />
      </div>
      <div className="grid-3">
        <div className="field">
          <label className="field-label" htmlFor="c-lim">
            Teilnehmerlimit
          </label>
          <input id="c-lim" className="input" type="number" min={2} max={1000} value={c.participantLimit} onChange={(e) => set({ participantLimit: Math.round(Number(e.target.value)) })} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="c-start">
            Start
          </label>
          <input id="c-start" className="input" type="datetime-local" value={toLocalInput(c.startAt)} onChange={(e) => e.target.value && set({ startAt: new Date(e.target.value).toISOString() })} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="c-end">
            Ende
          </label>
          <input id="c-end" className="input" type="datetime-local" value={toLocalInput(c.endAt)} onChange={(e) => e.target.value && set({ endAt: new Date(e.target.value).toISOString() })} />
        </div>
      </div>
      <SelectField
        label="Status"
        value={c.status}
        options={[
          { value: 'active', label: 'Aktiv' },
          { value: 'draft', label: 'Entwurf (keine Teilnahme)' },
          { value: 'archived', label: 'Archiviert' },
        ]}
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
        <span>Teilnahme ausschließlich für volljährige Personen; keine Fotos, keine Belästigung, Teilnahme freiwillig.</span>
      </label>
    </Dialog>
  );
}
