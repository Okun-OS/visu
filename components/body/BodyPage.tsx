'use client';
import { Info, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { avatarDimensions, bmi } from '@/domain/body/proportions';
import { issuesFor } from '@/domain/measurement/validation';
import type { BodyParameters, ProfileContent } from '@/domain/measurement/schema';
import { heightRatio } from '@/domain/model/metrics';
import { formatLength, formatNumber, formatPercent, lengthUnitFor } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { LengthField } from '@/components/ui/LengthField';
import { NumberField } from '@/components/ui/NumberField';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { useModelData } from '@/components/model/useModelData';
import { BODY_HAIR_LABEL, BUILD_LABEL } from '@/components/model/labels';
import { Avatar, avatarBounds, pubicFrontX } from '@/rendering/Avatar';
import { SKIN_TONES, skinTone } from '@/rendering/skin';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';

type BodyKey = keyof BodyParameters;

export function BodyPage() {
  const content = useEditor((s) => s.content);
  const update = useEditor((s) => s.update);
  const alias = useEditor((s) => s.alias);
  const unitSystem = useSettings((s) => s.unitSystem);
  const medical = useSettings((s) => s.displayMode === 'medical');
  const showDimensions = useSettings((s) => s.showDimensions);
  const unit = lengthUnitFor(unitSystem);
  const [view, setView] = useState<CameraMode>('front');
  const [showModel, setShowModel] = useState(true);
  const data = useModelData(content, 'low');
  const b = content.bodyParameters;
  const dims = useMemo(() => avatarDimensions(b), [b]);
  const iss = (k: BodyKey) => issuesFor(data.validation, `bodyParameters.${k}`);
  const setBody = (k: BodyKey, v: number | string | undefined) =>
    update((c: ProfileContent) => {
      if (v === undefined) delete c.bodyParameters[k];
      else (c.bodyParameters as Record<string, unknown>)[k] = v;
    }, `bodyParameters.${k}`);

  const tone = skinTone(content.appearance.skinTone);
  const avatarColor = medical ? '#b9c4d2' : tone.body;
  const models = useMemo(
    () =>
      showModel && data.meshes && data.metrics && data.model
        ? [
            {
              key: 'body-model',
              meshes: data.meshes,
              metrics: data.metrics,
              skin: content.appearance.skinTone,
              elevationRad: data.model.elevationRad,
              offset: [pubicFrontX(dims), dims.pubicHeightMm, 0] as [number, number, number],
              showDimensions: false,
            },
          ]
        : [],
    [showModel, data.meshes, data.metrics, data.model, content.appearance.skinTone, dims],
  );
  const bounds = useMemo(() => avatarBounds(dims), [dims]);
  const index = bmi(b.weightKg, b.heightMm);
  const ratio = heightRatio(content);

  return (
    <>
      <PageHeader title="Body Studio" subtitle={`Proportionen für „${alias}“ – Körperdaten werden im selben Profil gespeichert`} />
      <div className="page">
        <div className="callout info">
          <ShieldCheck size={16} />
          <div className="small">
            Der Avatar ist eine neutrale, synthetische Gliederpuppe zur Proportionsdarstellung. Aus Körpergröße, Gewicht oder Körperbau
            werden <strong>keine</strong> Genitalmaße abgeleitet; das Modell nutzt ausschließlich die Werte aus dem{' '}
            <Link href="/">Studio</Link>.
          </div>
        </div>
        <div className="body-layout">
          <div className="card">
            <details className="section" open>
              <summary>Körpermaße</summary>
              <div className="section-body">
                <LengthField label="Körpergröße" optional valueMm={b.heightMm} assumed={b.heightMm === undefined ? dims.heightMm : undefined} unit={unit} sliderMinMm={1400} sliderMaxMm={2200} issues={iss('heightMm')} onChange={(v) => setBody('heightMm', v)} />
                <NumberField label="Gewicht" optional value={b.weightKg} min={40} max={160} step={0.5} unit="kg" issues={iss('weightKg')} onChange={(v) => setBody('weightKg', v)} />
                <div className="field">
                  <span className="field-label">Körperbau</span>
                  <Segmented
                    label="Körperbau"
                    full
                    value={b.build ?? 'average'}
                    onChange={(v) => setBody('build', v)}
                    options={(Object.keys(BUILD_LABEL) as (keyof typeof BUILD_LABEL)[]).map((k) => ({ value: k, label: BUILD_LABEL[k] }))}
                  />
                </div>
                <NumberField label="Körperfett (optional)" optional value={b.bodyFatPct} min={3} max={50} step={0.5} unit="%" issues={iss('bodyFatPct')} onChange={(v) => setBody('bodyFatPct', v)} />
                <NumberField label="Muskelmasse (optional)" optional value={b.muscleMassKg} min={15} max={80} step={0.5} unit="kg" issues={iss('muscleMassKg')} onChange={(v) => setBody('muscleMassKg', v)} />
              </div>
            </details>
            <details className="section" open>
              <summary>Proportionen</summary>
              <div className="section-body">
                <LengthField label="Schulterbreite" optional valueMm={b.shoulderWidthMm} assumed={b.shoulderWidthMm === undefined ? dims.shoulderWidthMm : undefined} unit={unit} sliderMinMm={300} sliderMaxMm={550} issues={iss('shoulderWidthMm')} onChange={(v) => setBody('shoulderWidthMm', v)} />
                <LengthField label="Hüftbreite" optional valueMm={b.hipWidthMm} assumed={b.hipWidthMm === undefined ? dims.hipWidthMm : undefined} unit={unit} sliderMinMm={250} sliderMaxMm={500} issues={iss('hipWidthMm')} onChange={(v) => setBody('hipWidthMm', v)} />
                <LengthField label="Beinlänge (Schritthöhe)" optional valueMm={b.legLengthMm} assumed={b.legLengthMm === undefined ? dims.legLengthMm : undefined} unit={unit} sliderMinMm={600} sliderMaxMm={1050} issues={iss('legLengthMm')} onChange={(v) => setBody('legLengthMm', v)} />
                <LengthField label="Fettpolster (suprapubisch)" help="Relevant für Knochen-gedrückte Längenmessung." optional valueMm={b.pubicFatPadMm} unit={unit} sliderMinMm={0} sliderMaxMm={60} issues={iss('pubicFatPadMm')} onChange={(v) => setBody('pubicFatPadMm', v)} />
              </div>
            </details>
            <details className="section" open>
              <summary>Erscheinung</summary>
              <div className="section-body">
                <div className="field">
                  <span className="field-label" id="body-skin">
                    Hautton
                  </span>
                  <div className="row" role="radiogroup" aria-labelledby="body-skin">
                    {SKIN_TONES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="swatch"
                        role="radio"
                        aria-checked={content.appearance.skinTone === t.id}
                        aria-label={t.label}
                        title={t.label}
                        style={{ background: t.body }}
                        onClick={() => update((c) => void (c.appearance.skinTone = t.id), 'appearance.skinTone')}
                      />
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span className="field-label">Körperbehaarung</span>
                  <Segmented
                    label="Körperbehaarung"
                    full
                    value={content.appearance.bodyHair}
                    onChange={(v) => update((c) => void (c.appearance.bodyHair = v), 'appearance.bodyHair')}
                    options={(Object.keys(BODY_HAIR_LABEL) as (keyof typeof BODY_HAIR_LABEL)[]).map((k) => ({ value: k, label: BODY_HAIR_LABEL[k] }))}
                  />
                </div>
                <Switch label="Modell maßstabsgetreu einblenden" checked={showModel} onChange={setShowModel} />
              </div>
            </details>
          </div>

          <div className="stack">
            <ViewerPanel
              models={models}
              view={view}
              onViewChange={setView}
              showBasePlane={false}
              ariaLabel="Neutraler Körperavatar"
              extra={<Avatar d={dims} color={avatarColor} hair={content.appearance.bodyHair} unit={unit} showDimensions={showDimensions} view={view} />}
              extraBounds={bounds}
              height="min(70dvh, 720px)"
              fallback={<p className="muted">Körpermaße: {formatLength(dims.heightMm, unit)}</p>}
            />
            <div className="card">
              <div className="card-head">
                <h2>Kennzahlen</h2>
              </div>
              <div className="card-body">
                <dl className="kv">
                  <dt>Körpergröße</dt>
                  <dd>{formatLength(dims.heightMm, unit)}</dd>
                  <dt>Länge / Körpergröße</dt>
                  <dd>{ratio === null ? <span className="faint">Körpergröße fehlt</span> : formatPercent(ratio, 2)}</dd>
                  <dt>BMI (rechnerisch, ohne Bewertung)</dt>
                  <dd>{index === null ? <span className="faint">Gewicht/Größe fehlt</span> : formatNumber(index, 1)}</dd>
                </dl>
                {dims.assumptions.length > 0 && (
                  <div className="callout">
                    <Info size={16} />
                    <div className="small">
                      <strong>Darstellungsannahmen</strong> (künstlerische Proportionsregeln, keine Messdaten):
                      <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                        {dims.assumptions.map((a) => (
                          <li key={a.field}>
                            {a.label} = {formatLength(a.value, unit)} – {a.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
