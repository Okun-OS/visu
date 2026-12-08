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
import { Avatar, avatarBounds, BodyDimensions, pubicFrontX } from '@/rendering/Avatar';
import { HumanBody } from '@/rendering/HumanBody';
import { fitHuman, macroFromBody, penisAnchor, type FittedHuman } from '@/rendering/human/humanModel';
import { SKIN_TONES, skinTone } from '@/rendering/skin';
import { useHumanAsset } from '@/components/model/useHumanAsset';
import type { Bounds } from '@/rendering/parts/Scenery';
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
  const [style, setStyle] = useState<'realistic' | 'mannequin'>('realistic');
  const data = useModelData(content, 'low');
  const b = content.bodyParameters;
  const dims = useMemo(() => avatarDimensions(b), [b]);
  const { asset, error: assetError } = useHumanAsset(style === 'realistic');
  const human: FittedHuman | null = useMemo(() => {
    if (!asset || style !== 'realistic') return null;
    return fitHuman(asset, {
      heightMm: dims.heightMm,
      ...(b.legLengthMm !== undefined ? { legLengthMm: b.legLengthMm } : {}),
      ...(b.shoulderWidthMm !== undefined ? { shoulderWidthMm: b.shoulderWidthMm } : {}),
      ...(b.hipWidthMm !== undefined ? { hipWidthMm: b.hipWidthMm } : {}),
      macro: macroFromBody(b),
    });
  }, [asset, style, dims.heightMm, b]);
  const iss = (k: BodyKey) => issuesFor(data.validation, `bodyParameters.${k}`);
  const setBody = (k: BodyKey, v: number | string | undefined) =>
    update((c: ProfileContent) => {
      if (v === undefined) delete c.bodyParameters[k];
      else (c.bodyParameters as Record<string, unknown>)[k] = v;
    }, `bodyParameters.${k}`);

  const tone = skinTone(content.appearance.skinTone);
  const avatarColor = medical ? '#b9c4d2' : tone.body;
  // Ansatzpunkt des Modells: Mittellinie vorne im Schambereich; Basis leicht in die Haut versenkt.
  const baseR = data.metrics ? data.metrics.crossSections[0]!.heightMm / 2 : 18;
  const anchor = useMemo((): [number, number, number] => (human ? penisAnchor(human, baseR) : [pubicFrontX(dims), dims.pubicHeightMm, 0]), [human, dims, baseR]);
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
              offset: anchor,
              showDimensions: false,
              appearance: content.appearance,
            },
          ]
        : [],
    [showModel, data.meshes, data.metrics, data.model, content.appearance, anchor],
  );
  const bounds = useMemo((): Bounds => {
    if (!human) return avatarBounds(dims);
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < human.renderVertexCount; i++) {
      for (let k = 0; k < 3; k++) {
        const v = human.positions[i * 3 + k]!;
        if (v < min[k]!) min[k] = v;
        if (v > max[k]!) max[k] = v;
      }
    }
    return { min, max };
  }, [human, dims]);
  const lineDims = human
    ? {
        heightMm: human.achieved.heightMm,
        legLengthMm: human.achieved.legLengthMm,
        shoulderWidthMm: human.achieved.shoulderWidthMm,
        hipWidthMm: human.achieved.hipWidthMm,
        shoulderHeightMm: (human.landmarks.acromionA[1] + human.landmarks.acromionB[1]) / 2,
        pubicHeightMm: anchor[1],
      }
    : dims;
  const hairDensity = { none: 0, light: 0.35, medium: 0.65, dense: 1 }[content.appearance.bodyHair];
  const index = bmi(b.weightKg, b.heightMm);
  const ratio = heightRatio(content);

  return (
    <>
      <PageHeader title="Body Studio" subtitle={`Proportionen für „${alias}“ – Körperdaten werden im selben Profil gespeichert`} />
      <div className="page">
        <div className="callout info">
          <ShieldCheck size={16} />
          <div className="small">
            Synthetischer Körper auf Basis des freien MakeHuman-Modells (CC0), exakt auf die eingegebene Körpergröße skaliert; Beinlänge,
            Schulter- und Hüftbreite werden angepasst. Aus Körpergröße, Gewicht oder Körperbau werden <strong>keine</strong> Genitalmaße
            abgeleitet; das Modell nutzt ausschließlich die Werte aus dem <Link href="/">Studio</Link>. Keine Nachbildung realer Personen.
          </div>
        </div>
        <div className="body-layout">
          <div className="card">
            <details className="section" open>
              <summary>Körpermaße</summary>
              <div className="section-body">
                <div className="field">
                  <span className="field-label">Körpermodell</span>
                  <Segmented
                    label="Körpermodell"
                    full
                    value={style}
                    onChange={setStyle}
                    options={[
                      { value: 'realistic', label: 'Realistisch' },
                      { value: 'mannequin', label: 'Gliederpuppe' },
                    ]}
                  />
                  {style === 'realistic' && !human && !assetError && <span className="field-hint">Körpermodell wird geladen …</span>}
                  {assetError && <span className="field-msg warning">{assetError} Gliederpuppe wird angezeigt.</span>}
                </div>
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
                <NumberField
                  label="Altersbild (Darstellung)"
                  help="Beeinflusst nur die Körperform des Modells (ab 25 Jahren modelliert). Keine Ableitung von Genitalmaßen."
                  optional
                  value={b.ageYears}
                  min={18}
                  max={90}
                  step={1}
                  decimals={0}
                  unit="J."
                  issues={iss('ageYears')}
                  onChange={(v) => setBody('ageYears', v)}
                />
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
                <div className="field">
                  <span className="field-label">Kopfhaar</span>
                  <Segmented
                    label="Kopfhaar"
                    full
                    value={content.appearance.headHair ?? 'buzz'}
                    onChange={(v) => update((c) => void (c.appearance.headHair = v), 'appearance.headHair')}
                    options={[
                      { value: 'buzz', label: 'kurz' },
                      { value: 'none', label: 'keines' },
                    ]}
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
              ariaLabel={human ? 'Realistischer synthetischer Körper' : 'Neutraler Körperavatar'}
              extra={
                human ? (
                  <>
                    <HumanBody
                      human={human}
                      skinColor={tone.body}
                      areolaColor={tone.glans}
                      hairDensity={hairDensity}
                      headHair={(content.appearance.headHair ?? 'buzz') === 'buzz'}
                      medical={medical}
                    />
                    {showDimensions && <BodyDimensions d={lineDims} unit={unit} view={view} />}
                  </>
                ) : (
                  <Avatar d={dims} color={avatarColor} hair={content.appearance.bodyHair} unit={unit} showDimensions={showDimensions} view={view} />
                )
              }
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
                  <dt>Körpergröße (Modell)</dt>
                  <dd data-testid="body-height">{formatLength(human ? human.achieved.heightMm : dims.heightMm, unit)}</dd>
                  {human && (
                    <>
                      <dt>Beinlänge / Schulter / Hüfte (Modell)</dt>
                      <dd>
                        {formatLength(human.achieved.legLengthMm, unit)} / {formatLength(human.achieved.shoulderWidthMm, unit)} /{' '}
                        {formatLength(human.achieved.hipWidthMm, unit)}
                      </dd>
                    </>
                  )}
                  <dt>Länge / Körpergröße</dt>
                  <dd>{ratio === null ? <span className="faint">Körpergröße fehlt</span> : formatPercent(ratio, 2)}</dd>
                  <dt>BMI (rechnerisch, ohne Bewertung)</dt>
                  <dd>{index === null ? <span className="faint">Gewicht/Größe fehlt</span> : formatNumber(index, 1)}</dd>
                </dl>
                {human && human.notes.length > 0 && (
                  <div className="callout warning" data-testid="fit-notes">
                    <Info size={16} />
                    <div className="small">
                      <strong>Nicht exakt darstellbar</strong> (Grenzen des Körpermodells, Eingabe bleibt unverändert gespeichert):
                      <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                        {human.notes.map((n) => (
                          <li key={n.field}>
                            {{ legLengthMm: 'Beinlänge', shoulderWidthMm: 'Schulterbreite', hipWidthMm: 'Hüftbreite' }[n.field]}: gewünscht{' '}
                            {formatLength(n.requestedMm, unit)}, dargestellt {formatLength(n.achievedMm, unit)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {human ? (
                  <div className="callout">
                    <Info size={16} />
                    <div className="small">
                      <strong>Darstellungsannahmen</strong> (keine Messdaten):
                      <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                        {b.heightMm === undefined && <li>Körpergröße nicht angegeben – {formatLength(dims.heightMm, unit)} angenommen</li>}
                        <li>Körperform aus Gewicht, Körperbau, Muskelmasse und Altersbild über MakeHuman-Formparameter angenähert</li>
                        {b.legLengthMm === undefined && <li>Beinlänge aus den Proportionen des Körpermodells ({formatLength(human.achieved.legLengthMm, unit)})</li>}
                        {b.shoulderWidthMm === undefined && <li>Schulterbreite aus den Proportionen des Körpermodells ({formatLength(human.achieved.shoulderWidthMm, unit)})</li>}
                        {b.hipWidthMm === undefined && <li>Hüftbreite aus den Proportionen des Körpermodells ({formatLength(human.achieved.hipWidthMm, unit)})</li>}
                        <li>Entspannte Armhaltung (Arme sind nicht Teil der Messungen)</li>
                      </ul>
                    </div>
                  </div>
                ) : (
                  dims.assumptions.length > 0 && (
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
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
