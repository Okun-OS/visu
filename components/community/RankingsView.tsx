'use client';
/**
 * Ranglisten: nur Karten mit vergleichbarem Protokoll (Zustand, Längenbezug), nur mit Zustimmung der
 * Eigentümer/innen, Werte als Selbstauskunft „unverifiziert“, außer von der Moderation bestätigt („verifiziert“,
 * ADR-0019; Filter „nur verifizierte“). Keine Bewertung von Personen.
 */
import { Info } from 'lucide-react';
import { useId, useState } from 'react';
import type { z } from 'zod';
import type { PenileState, LengthReference } from '@/domain/measurement/schema';
import { rankingValueVerified, type RankingMetricSchema } from '@/domain/online/contract';
import { Switch } from '@/components/ui/Switch';
import { useT } from '@/i18n';
import { useApi, useAsync } from '@/online/hooks';
import { rankingMetricToCompetition } from '@/online/publish';
import { useSettings } from '@/state/settings';
import { formatMetricValue } from '@/components/competitions/metricInput';
import { LoadState, Pager, UserName, VerificationBadge, useTC } from './common';
import { go } from './route';
import { VerificationPromo } from '@/components/verification/VerificationPromo';

type Metric = z.infer<typeof RankingMetricSchema>;

const METRICS: readonly Metric[] = ['length', 'circumferenceMid', 'volume', 'heightRatio'];
const STATES: readonly PenileState[] = ['erect', 'flaccid', 'stretched'];
const REFS: readonly LengthReference[] = ['bonePressed', 'skinSurface', 'unknown'];

export function RankingsView() {
  const t = useT();
  const tc = useTC();
  const tr = tc.rankings;
  const api = useApi();
  const unitSystem = useSettings((s) => s.unitSystem);
  const id = useId();
  const [metric, setMetric] = useState<Metric>('length');
  const [state, setState] = useState<PenileState>('erect');
  const [lengthReference, setLengthReference] = useState<LengthReference>('bonePressed');
  const [direction, setDirection] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const list = useAsync(
    api ? () => api.rankings({ metric, state, lengthReference, direction, page, ...(onlyVerified ? { verified: true } : {}) }) : null,
    [api, metric, state, lengthReference, direction, page, onlyVerified],
  );
  const competitionMetric = { metric: rankingMetricToCompetition(metric) };

  const select = <T extends string>(key: string, label: string, value: T, options: readonly T[], labelOf: (v: T) => string, set: (v: T) => void, testId: string) => (
    <div className="field" key={key}>
      <label className="field-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <select
        id={`${id}-${key}`}
        className="select input"
        value={value}
        onChange={(e) => {
          setPage(1);
          set(e.target.value as T);
        }}
        data-testid={testId}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {labelOf(o)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section className="card" aria-labelledby="rank-h">
      <div className="card-head">
        <h2 id="rank-h">{tr.heading}</h2>
      </div>
      <div className="card-body stack">
        <div className="grid-4 ranking-filters">
          {select('metric', tr.metric, metric, METRICS, (m) => tr.metrics[m], setMetric, 'ranking-metric')}
          {select('state', tr.state, state, STATES, (s) => t.enums.state[s], setState, 'ranking-state')}
          {select('ref', tr.reference, lengthReference, REFS, (r) => t.enums.lengthRef[r], setLengthReference, 'ranking-reference')}
          {select('dir', tr.direction, direction, ['desc', 'asc'] as const, (d) => (d === 'desc' ? tr.desc : tr.asc), setDirection, 'ranking-direction')}
        </div>
        <div data-testid="ranking-only-verified" title={tc.verification.rankings.onlyVerifiedHint}>
          <Switch
            label={tc.verification.rankings.onlyVerified}
            checked={onlyVerified}
            onChange={(v) => {
              setPage(1);
              setOnlyVerified(v);
            }}
          />
        </div>
        <VerificationPromo variant="inline" place="rankings" />
        <div className="callout info small" data-testid="ranking-note">
          <Info size={16} />
          <span>{tr.note}</span>
        </div>
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && list.data.items.length === 0 && <p className="small muted">{tr.empty}</p>}
        {list.data && list.data.items.length > 0 && (
          <div className="table-wrap">
            <table className="table" data-testid="ranking-table">
              <caption className="sr-only">{tr.tableCaption(tr.metrics[metric])}</caption>
              <thead>
                <tr>
                  <th className="num">{tr.rank}</th>
                  <th>{tr.pseudonym}</th>
                  <th className="num">{tr.value}</th>
                  <th>{tr.card}</th>
                  <th>{tr.status}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((row, i) => (
                  <tr key={row.card.id} data-testid={`ranking-row-${(page - 1) * 20 + i + 1}`} data-rank={row.rank}>
                    <td className="num">{row.rank}</td>
                    <td>
                      <UserName user={row.card.owner} />
                    </td>
                    <td className="num">{formatMetricValue(competitionMetric, row.value, unitSystem)}</td>
                    <td>
                      <button type="button" className="link-btn" onClick={() => go('card', row.card.id)}>
                        {row.card.title}
                      </button>
                    </td>
                    <td>
                      {/* „verifiziert“ nur, wenn der Ranglistenwert selbst durch bestätigte Werte gedeckt ist */}
                      <VerificationBadge verification={row.card.verification} verifiedValues={rankingValueVerified(metric, row.card.verifiedValues) ? row.card.verifiedValues : undefined} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} testId="ranking-pager" />}
      </div>
    </section>
  );
}
