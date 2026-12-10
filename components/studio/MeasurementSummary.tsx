'use client';
import { AlertTriangle, Info } from 'lucide-react';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { Assumption } from '@/domain/measurement/resolve';
import type { ValidationResult } from '@/domain/measurement/validation';
import { heightRatio, type ModelMetrics } from '@/domain/model/metrics';
import { formatLength, formatPercent, formatVolume, lengthUnitFor, type UnitSystem } from '@/domain/units';
import { InfoTip } from '@/components/ui/InfoTip';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { EvidenceBadge } from '@/components/verification/EvidenceBadge';
import { useT } from '@/i18n';
import { directionLabel } from '@/i18n/format';

export function MeasurementSummary({
  content,
  metrics,
  assumptions,
  validation,
  unitSystem,
}: {
  content: ProfileContent;
  metrics: ModelMetrics | null;
  assumptions: Assumption[];
  validation: ValidationResult;
  unitSystem: UnitSystem;
}) {
  const t = useT();
  const ts = t.studio.summary;
  const e = t.enums;
  const unit = lengthUnitFor(unitSystem);
  const L = (mm: number) => formatLength(mm, unit);
  const p = content.measurementProtocol;
  const ratio = heightRatio(content);
  const errors = validation.issues.filter((i) => i.severity === 'error');
  const warnings = validation.issues.filter((i) => i.severity === 'warning');

  return (
    <div className="card summary" aria-label={ts.title} data-testid="measurement-summary">
      <div className="card-head">
        <h2>{ts.title}</h2>
        <span className="spacer" />
        <ProvenanceBadge provenance={content.provenance} />
      </div>
      <div className="card-body">
        {errors.length > 0 && (
          <div className="callout danger" role="alert">
            <AlertTriangle size={16} />
            <div>
              <strong>{ts.cannotBuild}</strong>
              <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                {errors.map((err) => (
                  <li key={err.code + err.path}>{err.message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {metrics && (
          <>
            <dl className="kv">
              <dt>
                {ts.lengthInput}
                <InfoTip text={ts.lengthInputHelp(e.lengthRef[p.lengthReference], e.lengthPath[p.lengthPath])} />{' '}
                <EvidenceBadge content={content} target={{ kind: 'penisLength' }} unit={unit} testId="sum-evidence-length" />
              </dt>
              <dd data-testid="sum-length">{L(content.measurements.lengthMm)}</dd>
              <dt>{ts.visibleChord}</dt>
              <dd data-testid="sum-chord">{L(metrics.visibleChordMm)}</dd>
              <dt>{ts.visibleArc}</dt>
              <dd data-testid="sum-arc">{L(metrics.visibleArcLengthMm)}</dd>
              {metrics.hiddenLengthMm > 0 && (
                <>
                  <dt>{ts.hiddenFat}</dt>
                  <dd>{L(metrics.hiddenLengthMm)}</dd>
                  <dt>{ts.fromBone}</dt>
                  <dd>{L(metrics.chordFromBoneMm)}</dd>
                </>
              )}
              {metrics.curvatureDeg > 0 && (
                <>
                  <dt>{ts.curvature}</dt>
                  <dd>
                    {Math.round(metrics.curvatureDeg)}° {directionLabel(content.shape.curvatureDirectionDeg, t)}
                  </dd>
                  <dt>
                    {ts.tipDeviation}
                    <InfoTip text={ts.tipDeviationHelp} />
                  </dt>
                  <dd>{L(metrics.tipDeviationMm)}</dd>
                </>
              )}
            </dl>

            <div className="table-wrap">
              <table className="table" aria-label={ts.sectionsAria}>
                <thead>
                  <tr>
                    <th>{ts.position}</th>
                    <th className="num">{ts.girth}</th>
                    <th className="num" title={ts.widthHeightTitle}>
                      {ts.widthHeight}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.crossSections.map((c) => (
                    <tr key={c.position}>
                      <td>
                        {e.circPos[c.position]} <EvidenceBadge content={content} target={{ kind: 'penisGirth', position: c.position }} unit={unit} testId={`sum-evidence-girth-${c.position}`} />
                      </td>
                      <td className="num" data-testid={`sum-circ-${c.position}`}>
                        {L(c.circumferenceMm)}
                      </td>
                      <td className="num">
                        {formatLength(c.widthMm, unit, { withUnit: false })} × {L(c.heightMm)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>{ts.glansRow}</td>
                    <td className="num">{L(metrics.glansCircumferenceMm)}</td>
                    <td className="num">{ts.glansLengthCell(L(metrics.glansLengthMm))}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <dl className="kv">
              <dt>
                {ts.volume} <span className="badge info">{ts.modelEstimate}</span>
                <InfoTip text={ts.volumeHelp} />
              </dt>
              <dd data-testid="sum-volume">{formatVolume(metrics.volumeModelMm3, unitSystem)}</dd>
              <dt>
                {ts.cylinder}
                <InfoTip text={ts.cylinderHelp} />
              </dt>
              <dd>{formatVolume(metrics.volumeCylinderMm3, unitSystem)}</dd>
              <dt>{ts.heightRatio}</dt>
              <dd>{ratio === null ? <span className="faint">{ts.heightMissing}</span> : formatPercent(ratio, 2)}</dd>
            </dl>
          </>
        )}

        <div className="protocol-chip small muted">
          <strong>{ts.protocol}</strong> {e.state[p.state]} · {e.lengthRef[p.lengthReference]} · {e.lengthPath[p.lengthPath]} · {ts.girthWord}{' '}
          {e.circPos[p.primaryCircumference]} · {e.measuredBy[p.measuredBy]}
        </div>

        {(assumptions.length > 0 || warnings.length > 0) && (
          <div className="stack" style={{ gap: 8 }}>
            {warnings.length > 0 && (
              <div className="callout warning">
                <AlertTriangle size={16} />
                <ul className="small" style={{ margin: 0, paddingLeft: 16 }}>
                  {warnings.map((w) => (
                    <li key={w.code + w.path}>{w.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {assumptions.length > 0 && (
              <div className="callout" data-testid="assumptions">
                <Info size={16} />
                <div className="small">
                  <strong>{ts.assumptions(assumptions.length)}</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                    {assumptions.map((a) => (
                      <li key={a.field}>
                        {a.label}
                        {a.value !== undefined && a.field.startsWith('measurements') ? ` = ${L(a.value)}` : ''}: {a.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}
        <p className="small faint">{ts.disclaimer}</p>
      </div>
    </div>
  );
}
