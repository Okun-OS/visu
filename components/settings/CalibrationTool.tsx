'use client';
import { CheckCircle2, CreditCard, Ruler, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { checkCalibration, ID1_CARD_MM, PX_PER_MM_RANGE } from '@/domain/calibration/calibration';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { formatNumber } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { Segmented } from '@/components/ui/Segmented';
import { toast } from '@/components/ui/toast';
import { readDeviceContext, useCalibration } from '@/components/calibration/useCalibration';
import { clearCalibrations, saveCalibration } from '@/storage/calibrations';

/** Interaktive Bildschirmkalibrierung mit Ausweiskarte (ID-1) oder Lineal (10 cm). */
export function CalibrationTool() {
  const { calibration, ctx } = useCalibration();
  const t = useT();
  const locale = useLocale();
  const tc = t.settings.calibration;
  const tag = LOCALE_TAG[locale];
  // Prüfung hier lokal, damit die Gründe in der gewählten Sprache erscheinen.
  const check = checkCalibration(calibration ?? null, ctx, locale);
  const cardWidth = `${formatNumber(ID1_CARD_MM.width, 2, tag)} mm`;
  const [method, setMethod] = useState<'card' | 'ruler'>('card');
  const refMm = method === 'card' ? ID1_CARD_MM.width : 100;
  const initial = (calibration?.pixelsPerMm ?? 96 / 25.4) * refMm;
  const [px, setPx] = useState(Math.round(initial));
  const pxPerMm = px / refMm;
  const plausible = pxPerMm >= PX_PER_MM_RANGE.min && pxPerMm <= PX_PER_MM_RANGE.max;

  return (
    <div className="stack" id="kalibrierung">
      <p className="small muted">{tc.intro(cardWidth)}</p>
      <p className="small faint">{tc.safariHint}</p>
      <Segmented
        label={tc.method}
        value={method}
        onChange={(m) => {
          setMethod(m);
          const ppm = px / refMm;
          setPx(Math.round(ppm * (m === 'card' ? ID1_CARD_MM.width : 100)));
        }}
        options={[
          { value: 'card', label: (<><CreditCard size={14} /> {tc.card}</>) },
          { value: 'ruler', label: (<><Ruler size={14} /> {tc.ruler}</>) },
        ]}
      />
      <div className="calib-stage">
        {method === 'card' ? (
          <div
            className="calib-card"
            style={{ width: px, height: px * (ID1_CARD_MM.height / ID1_CARD_MM.width), borderRadius: px * (3.18 / ID1_CARD_MM.width) }}
            data-testid="calib-shape"
          >
            <span>{cardWidth}</span>
          </div>
        ) : (
          <div className="calib-ruler" style={{ width: px }} data-testid="calib-shape">
            {Array.from({ length: 11 }, (_, i) => (
              <span key={i} style={{ left: `${i * 10}%` }}>
                {i}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="field-row">
        <input
          type="range"
          aria-label={tc.sliderLabel}
          min={Math.round(PX_PER_MM_RANGE.min * refMm)}
          max={Math.round(Math.min(PX_PER_MM_RANGE.max * refMm, 1400))}
          step={1}
          value={px}
          style={{
            ['--fill' as string]: `${((px - PX_PER_MM_RANGE.min * refMm) / (Math.min(PX_PER_MM_RANGE.max * refMm, 1400) - PX_PER_MM_RANGE.min * refMm)) * 100}%`,
          }}
          onChange={(e) => setPx(Number(e.target.value))}
        />
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <button type="button" className="btn btn-sm btn-icon" aria-label={tc.narrower} onClick={() => setPx((p) => p - 1)}>
            −
          </button>
          <button type="button" className="btn btn-sm btn-icon" aria-label={tc.wider} onClick={() => setPx((p) => p + 1)}>
            +
          </button>
        </div>
      </div>
      <dl className="kv">
        <dt>{tc.result}</dt>
        <dd data-testid="calib-ppm">{formatNumber(pxPerMm, 3, tag)} px/mm</dd>
        <dt>{tc.pixelRatio}</dt>
        <dd>{ctx ? formatNumber(ctx.devicePixelRatio, 2, tag) : '–'}</dd>
        <dt>{tc.screen}</dt>
        <dd>{ctx ? `${ctx.screenWidth} × ${ctx.screenHeight}` : '–'}</dd>
        <dt>{tc.status}</dt>
        <dd>
          {check.valid ? (
            <span className="badge success">
              <CheckCircle2 size={12} /> {tc.valid(formatNumber(calibration!.pixelsPerMm, 3, tag))}
            </span>
          ) : (
            <span className="badge warning" title={check.reasons.join(' ')}>
              <TriangleAlert size={12} /> {check.reasons[0]}
            </span>
          )}
        </dd>
      </dl>
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!plausible}
          onClick={async () => {
            await saveCalibration(pxPerMm, method, readDeviceContext());
            toast.success(tc.saved);
          }}
          data-testid="calib-save"
        >
          {tc.save}
        </button>
        {calibration && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              await clearCalibrations();
              toast.info(tc.cleared);
            }}
          >
            {tc.clear}
          </button>
        )}
        {!plausible && <span className="field-msg error">{tc.implausible}</span>}
      </div>
    </div>
  );
}
