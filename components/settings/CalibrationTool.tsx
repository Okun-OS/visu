'use client';
import { CheckCircle2, CreditCard, Ruler, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { ID1_CARD_MM, PX_PER_MM_RANGE } from '@/domain/calibration/calibration';
import { formatNumber } from '@/domain/units';
import { Segmented } from '@/components/ui/Segmented';
import { toast } from '@/components/ui/toast';
import { readDeviceContext, useCalibration } from '@/components/calibration/useCalibration';
import { clearCalibrations, saveCalibration } from '@/storage/calibrations';

/** Interaktive Bildschirmkalibrierung mit Ausweiskarte (ID-1) oder Lineal (10 cm). */
export function CalibrationTool() {
  const { calibration, check, ctx } = useCalibration();
  const [method, setMethod] = useState<'card' | 'ruler'>('card');
  const refMm = method === 'card' ? ID1_CARD_MM.width : 100;
  const initial = (calibration?.pixelsPerMm ?? 96 / 25.4) * refMm;
  const [px, setPx] = useState(Math.round(initial));
  const pxPerMm = px / refMm;
  const plausible = pxPerMm >= PX_PER_MM_RANGE.min && pxPerMm <= PX_PER_MM_RANGE.max;

  return (
    <div className="stack" id="kalibrierung">
      <p className="small muted">
        Für die 1:1-Darstellung muss bekannt sein, wie viele Bildschirmpixel einem Millimeter entsprechen. Lege eine Bank- oder
        Ausweiskarte (ISO/IEC 7810 ID-1, 85,60 mm breit) oder ein Lineal an den Bildschirm und verschiebe den Regler, bis die Breite exakt
        übereinstimmt. Die Kalibrierung wird ungültig, sobald sich Browser-Zoom, Pixelverhältnis oder Bildschirm ändern.
      </p>
      <p className="small faint">
        Hinweis: Safari ändert beim Seitenzoom das Pixelverhältnis nicht, deshalb kann ein Zoomwechsel dort nicht automatisch erkannt
        werden. Vor der 1:1-Darstellung den Zoom auf 100 % stellen.
      </p>
      <Segmented
        label="Kalibriermethode"
        value={method}
        onChange={(m) => {
          setMethod(m);
          const ppm = px / refMm;
          setPx(Math.round(ppm * (m === 'card' ? ID1_CARD_MM.width : 100)));
        }}
        options={[
          { value: 'card', label: (<><CreditCard size={14} /> Karte</>) },
          { value: 'ruler', label: (<><Ruler size={14} /> Lineal 10 cm</>) },
        ]}
      />
      <div className="calib-stage">
        {method === 'card' ? (
          <div
            className="calib-card"
            style={{ width: px, height: px * (ID1_CARD_MM.height / ID1_CARD_MM.width), borderRadius: px * (3.18 / ID1_CARD_MM.width) }}
            data-testid="calib-shape"
          >
            <span>85,60 mm</span>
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
          aria-label="Breite der Kalibrierform in Pixeln"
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
          <button type="button" className="btn btn-sm btn-icon" aria-label="1 Pixel schmaler" onClick={() => setPx((p) => p - 1)}>
            −
          </button>
          <button type="button" className="btn btn-sm btn-icon" aria-label="1 Pixel breiter" onClick={() => setPx((p) => p + 1)}>
            +
          </button>
        </div>
      </div>
      <dl className="kv">
        <dt>Ergebnis</dt>
        <dd data-testid="calib-ppm">{formatNumber(pxPerMm, 3)} px/mm</dd>
        <dt>Pixelverhältnis (DPR)</dt>
        <dd>{ctx ? formatNumber(ctx.devicePixelRatio, 2) : '–'}</dd>
        <dt>Bildschirm</dt>
        <dd>{ctx ? `${ctx.screenWidth} × ${ctx.screenHeight}` : '–'}</dd>
        <dt>Status</dt>
        <dd>
          {check.valid ? (
            <span className="badge success">
              <CheckCircle2 size={12} /> gültig ({formatNumber(calibration!.pixelsPerMm, 3)} px/mm)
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
            toast.success('Kalibrierung gespeichert. 1:1 ist jetzt im Viewer verfügbar.');
          }}
          data-testid="calib-save"
        >
          Kalibrierung speichern
        </button>
        {calibration && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              await clearCalibrations();
              toast.info('Kalibrierung gelöscht.');
            }}
          >
            Kalibrierung löschen
          </button>
        )}
        {!plausible && <span className="field-msg error">Wert außerhalb des plausiblen Bereichs.</span>}
      </div>
    </div>
  );
}
