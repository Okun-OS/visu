'use client';
/**
 * Kennzahlen der Person (Körper): dargestellte Maße des Körpermodells, Fuß/Schuhgröße, Verhältnisse,
 * nicht exakt darstellbare Eingaben und Darstellungsannahmen. Keine Bewertung.
 */
import { Info } from 'lucide-react';
import { bmi } from '@/domain/body/proportions';
import { effectiveFootLength, shoeSizeFromFootLength } from '@/domain/body/feet';
import type { ProfileContent } from '@/domain/measurement/schema';
import { heightRatio } from '@/domain/model/metrics';
import { formatLength, formatNumber, formatPercent, type LengthUnit } from '@/domain/units';
import type { FittedHuman } from '@/rendering/human/humanModel';
import { useT } from '@/i18n';
import { EvidenceBadge } from '@/components/verification/EvidenceBadge';

const eu = (mm: number) => formatNumber(shoeSizeFromFootLength('eu', mm), 1).replace(/[.,]0$/, '');

export function BodySummary({ content, human, unit }: { content: ProfileContent; human: FittedHuman | null; unit: LengthUnit }) {
  const t = useT();
  const tb = t.body;
  const b = content.bodyParameters;
  const index = bmi(b.weightKg, b.heightMm);
  const ratio = heightRatio(content);
  const foot = effectiveFootLength(b);
  const a = human?.achieved;
  return (
    <section className="card" aria-labelledby="body-summary-title" data-testid="body-summary">
      <div className="card-head">
        <h2 id="body-summary-title">{t.studio.panel.sections.groupBody}</h2>
      </div>
      <div className="card-body">
        <dl className="kv">
          <dt>
            {tb.modelHeight} <EvidenceBadge content={content} target={{ kind: 'bodyHeight' }} unit={unit} testId="sum-evidence-height" />
          </dt>
          <dd data-testid="body-height">{a ? formatLength(a.heightMm, unit) : b.heightMm !== undefined ? formatLength(b.heightMm, unit) : '–'}</dd>
          {a && (
            <>
              <dt>{tb.modelLegShoulderHip}</dt>
              <dd>
                {formatLength(a.legLengthMm, unit)} / {formatLength(a.shoulderWidthMm, unit)} / {formatLength(a.hipWidthMm, unit)}
              </dd>
              <dt>{tb.modelHipHeight}</dt>
              <dd data-testid="body-hip-height">{formatLength(a.hipHeightMm, unit)}</dd>
              <dt>{tb.modelFoot}</dt>
              <dd data-testid="body-foot">
                {formatLength(a.footLengthMm, unit)} <span className="faint">(EU ≈ {eu(a.footLengthMm)})</span>
              </dd>
            </>
          )}
          <dt>{tb.lengthToHeight}</dt>
          <dd>{ratio === null ? <span className="faint">{tb.heightMissing}</span> : formatPercent(ratio, 2)}</dd>
          <dt>{tb.bmi}</dt>
          <dd>{index === null ? <span className="faint">{tb.weightHeightMissing}</span> : formatNumber(index, 1)}</dd>
        </dl>
        {human && human.notes.length > 0 && (
          <div className="callout warning" data-testid="fit-notes">
            <Info size={16} />
            <div className="small">
              <strong>{tb.fitNotesTitle}</strong>
              {tb.fitNotesIntro}
              <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                {human.notes.map((n) => (
                  <li key={n.field}>{tb.fitNote(tb.fitField[n.field], formatLength(n.requestedMm, unit), formatLength(n.achievedMm, unit))}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {a && (
          <details className="callout small">
            <summary>
              <strong>{tb.assumptionsTitle}</strong>
              {tb.assumptionsRealistic}
            </summary>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              {b.heightMm === undefined && <li>{tb.assumeHeight(formatLength(a.heightMm, unit))}</li>}
              <li>{tb.assumeShape}</li>
              {b.legLengthMm === undefined && b.hipHeightMm === undefined && <li>{tb.assumeLeg(formatLength(a.legLengthMm, unit))}</li>}
              {b.hipHeightMm === undefined && <li>{tb.assumeHipHeight(formatLength(a.hipHeightMm, unit))}</li>}
              {foot === null && <li>{tb.assumeFoot(formatLength(a.footLengthMm, unit))}</li>}
              {foot?.source === 'shoeSize' && <li>{tb.footFromShoe(formatLength(foot.mm, unit))}</li>}
              {b.shoulderWidthMm === undefined && <li>{tb.assumeShoulder(formatLength(a.shoulderWidthMm, unit))}</li>}
              {b.hipWidthMm === undefined && <li>{tb.assumeHip(formatLength(a.hipWidthMm, unit))}</li>}
              <li>{tb.assumeArms}</li>
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
