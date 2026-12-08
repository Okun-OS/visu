'use client';
import { AlertTriangle, Info } from 'lucide-react';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { Assumption } from '@/domain/measurement/resolve';
import type { ValidationResult } from '@/domain/measurement/validation';
import { heightRatio, type ModelMetrics } from '@/domain/model/metrics';
import { formatLength, formatPercent, formatVolume, lengthUnitFor, type UnitSystem } from '@/domain/units';
import { InfoTip } from '@/components/ui/InfoTip';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { CIRC_POS_LABEL, directionLabel, LENGTH_PATH_LABEL, LENGTH_REF_LABEL, MEASURED_BY_LABEL, STATE_LABEL } from '@/components/model/labels';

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
  const unit = lengthUnitFor(unitSystem);
  const L = (mm: number) => formatLength(mm, unit);
  const p = content.measurementProtocol;
  const ratio = heightRatio(content);
  const errors = validation.issues.filter((i) => i.severity === 'error');
  const warnings = validation.issues.filter((i) => i.severity === 'warning');

  return (
    <div className="card summary" aria-label="Messübersicht" data-testid="measurement-summary">
      <div className="card-head">
        <h2>Messübersicht</h2>
        <span className="spacer" />
        <ProvenanceBadge provenance={content.provenance} />
      </div>
      <div className="card-body">
        {errors.length > 0 && (
          <div className="callout danger" role="alert">
            <AlertTriangle size={16} />
            <div>
              <strong>Modell kann nicht erzeugt werden.</strong>
              <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                {errors.map((e) => (
                  <li key={e.code + e.path}>{e.message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {metrics && (
          <>
            <dl className="kv">
              <dt>
                Länge (Eingabe)
                <InfoTip text={`Wie eingegeben: ${LENGTH_REF_LABEL[p.lengthReference]}, ${LENGTH_PATH_LABEL[p.lengthPath]}.`} />
              </dt>
              <dd data-testid="sum-length">{L(content.measurements.lengthMm)}</dd>
              <dt>Sichtbar, gerade Strecke</dt>
              <dd data-testid="sum-chord">{L(metrics.visibleChordMm)}</dd>
              <dt>Sichtbar, entlang Mittellinie</dt>
              <dd data-testid="sum-arc">{L(metrics.visibleArcLengthMm)}</dd>
              {metrics.hiddenLengthMm > 0 && (
                <>
                  <dt>Fettpolster (nicht sichtbar)</dt>
                  <dd>{L(metrics.hiddenLengthMm)}</dd>
                  <dt>Ab Schambein, gerade</dt>
                  <dd>{L(metrics.chordFromBoneMm)}</dd>
                </>
              )}
              {metrics.curvatureDeg > 0 && (
                <>
                  <dt>Krümmung</dt>
                  <dd>
                    {Math.round(metrics.curvatureDeg)}° {directionLabel(content.shape.curvatureDirectionDeg)}
                  </dd>
                  <dt>
                    Auslenkung der Spitze
                    <InfoTip text="Abstand der Spitze von der verlängerten Achse an der Basis." />
                  </dt>
                  <dd>{L(metrics.tipDeviationMm)}</dd>
                </>
              )}
            </dl>

            <div className="table-wrap">
              <table className="table" aria-label="Querschnitte">
                <thead>
                  <tr>
                    <th>Position</th>
                    <th className="num">Umfang</th>
                    <th className="num" title="Breite × Höhe (Durchmesser)">B × H</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.crossSections.map((c) => (
                    <tr key={c.position}>
                      <td>{CIRC_POS_LABEL[c.position]}</td>
                      <td className="num" data-testid={`sum-circ-${c.position}`}>
                        {L(c.circumferenceMm)}
                      </td>
                      <td className="num">
                        {formatLength(c.widthMm, unit, { withUnit: false })} × {L(c.heightMm)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>Eichel (Korona)</td>
                    <td className="num">{L(metrics.glansCircumferenceMm)}</td>
                    <td className="num">Länge {L(metrics.glansLengthMm)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <dl className="kv">
              <dt>
                Volumen <span className="badge info">Modellschätzung</span>
                <InfoTip text="Volumen des sichtbaren synthetischen Modells (numerische Integration). Keine Messung." />
              </dt>
              <dd data-testid="sum-volume">{formatVolume(metrics.volumeModelMm3, unitSystem)}</dd>
              <dt>
                Zylinder-Näherung
                <InfoTip text="Kontrollwert: Länge × Umfang² / (4π) mit dem Umfang der Schaftmitte." />
              </dt>
              <dd>{formatVolume(metrics.volumeCylinderMm3, unitSystem)}</dd>
              <dt>Verhältnis zur Körpergröße</dt>
              <dd>{ratio === null ? <span className="faint">Körpergröße fehlt</span> : formatPercent(ratio, 2)}</dd>
            </dl>
          </>
        )}

        <div className="protocol-chip small muted">
          <strong>Protokoll:</strong> {STATE_LABEL[p.state]} · {LENGTH_REF_LABEL[p.lengthReference]} · {LENGTH_PATH_LABEL[p.lengthPath]} · Umfang{' '}
          {CIRC_POS_LABEL[p.primaryCircumference]} · {MEASURED_BY_LABEL[p.measuredBy]}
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
                  <strong>Annahmen ({assumptions.length})</strong>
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
        <p className="small faint">Synthetisches Modell – keine Rekonstruktion einer realen Person, keine medizinische Bewertung.</p>
      </div>
    </div>
  );
}
