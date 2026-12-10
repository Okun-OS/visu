'use client';
/**
 * Parameterpanel des Studios, gegliedert nach Anatomie:
 * Schaft · Eichel · Vorhaut · Hodensack · Haut & Details · Krümmung & Pose · Messprotokoll · Körperbezug.
 *
 * Messwerte (Längen, Umfänge) werden immer in mm gespeichert. Breiten können wahlweise als Umfang oder als
 * kreisäquivalenter Durchmesser (Umfang ÷ π) eingegeben werden; gespeichert wird stets der Umfang.
 * Formregler (Kranz, Unterseitenwulst, Querschnitt) ändern nur die Form – alle Umfänge bleiben exakt.
 */
import type { ReactNode } from 'react';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { Assumption } from '@/domain/measurement/resolve';
import { issuesFor, type ValidationResult } from '@/domain/measurement/validation';
import { LENGTH_RANGES } from '@/domain/measurement/ranges';
import { lengthUnitFor, type UnitSystem } from '@/domain/units';
import { LengthField } from '@/components/ui/LengthField';
import { NumberField } from '@/components/ui/NumberField';
import { withState } from '@/domain/measurement/states';
import { Segmented } from '@/components/ui/Segmented';
import { SelectField } from '@/components/ui/SelectField';
import { IssueMessages } from '@/components/ui/IssueList';
import { InfoTip } from '@/components/ui/InfoTip';
import { Switch } from '@/components/ui/Switch';
import { useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { useGenitalTemplate } from '@/components/model/useGenitalTemplate';
import { templateFits } from '@/rendering/template/format';
import { SKIN_TONES } from '@/rendering/skin';
import { FieldEvidence } from '@/components/verification/FieldEvidence';
import type { StudioFilter } from '@/state/settings';
import { Section } from './Section';

type Update = (mutator: (c: ProfileContent) => void, key?: string) => void;

const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const GIRTH_KEYS = ['circumferenceBaseMm', 'circumferenceMidMm', 'circumferenceDistalMm'] as const;
const GIRTH_POSITIONS = ['base', 'mid', 'distal'] as const;

export function ParameterPanel({
  content,
  update,
  validation,
  assumptions,
  unitSystem,
  objects,
  bodySections,
  photoEvidence = true,
}: {
  content: ProfileContent;
  update: Update;
  validation: ValidationResult;
  assumptions: Assumption[];
  unitSystem: UnitSystem;
  /** Auswahl von Alltagsgegenständen (Ansichtszustand, nicht Teil des Profils). */
  objects?: ReactNode;
  /** Körperabschnitte der Person (Studio: ganze Person in einem Panel). */
  bodySections?: ReactNode;
  /** Nachweise und „Mit Foto messen“ an den Messfeldern (aus in „Modell bauen“). */
  photoEvidence?: boolean;
}) {
  const t = useT();
  const tp = t.studio.panel;
  const girthInput = useSettings((s) => s.girthInput);
  const setGirthInput = useSettings((s) => s.setGirthInput);
  const useTemplateModel = useSettings((s) => s.useTemplateModel);
  const toggleSetting = useSettings((s) => s.toggle);
  const filter = useSettings((s) => s.studioFilter);
  const setFilter = useSettings((s) => s.setStudioFilter);
  const showBody = !!bodySections && filter !== 'penis';
  const showPenis = !bodySections || filter !== 'body';
  const template = useGenitalTemplate(true);
  const asDiameter = girthInput === 'diameter';
  // Umrechnung Umfang ↔ kreisäquivalenter Durchmesser (nur Anzeige/Eingabe).
  const toView = (c: number | undefined) => (c === undefined ? undefined : asDiameter ? c / Math.PI : c);
  const fromView = (v: number) => (asDiameter ? v * Math.PI : v);

  const unit = lengthUnitFor(unitSystem);
  const m = content.measurements;
  const s = content.shape;
  const ap = content.appearance;
  const p = content.measurementProtocol;
  const lr = LENGTH_RANGES[p.state];
  const assumed = (field: string) => assumptions.find((a) => a.field === field)?.value;
  const assumedView = (field: string) => {
    const v = toView(assumed(field));
    return v === undefined ? {} : { assumed: v };
  };
  const iss = (path: string) => issuesFor(validation, path);
  const percent = (v: number | undefined, def: number) => Math.round((v ?? def) * 100);

  return (
    <div className="card params" aria-label={tp.aria}>
      {bodySections && (
        <div className="params-filter">
          <Segmented<StudioFilter>
            label={tp.filter}
            full
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: tp.filterAll },
              { value: 'body', label: tp.sections.groupBody },
              { value: 'penis', label: tp.sections.groupPenis },
            ]}
          />
        </div>
      )}
      {showBody && (
        <>
          <h3 className="params-group" data-testid="group-body">
            {tp.sections.groupBody}
          </h3>
          {bodySections}
        </>
      )}
      {showPenis && bodySections && (
        <h3 className="params-group" data-testid="group-penis">
          {tp.sections.groupPenis}
        </h3>
      )}
      {showPenis && (
      <>
      {/* --- Schaft ------------------------------------------------------------------------- */}
      <Section title={tp.sections.shaft} testId="section-shaft">
        <LengthField
          label={t.fields.length}
          testId="field-length"
          help={tp.lengthHelp}
          valueMm={m.lengthMm}
          unit={unit}
          sliderMinMm={lr.soft.min}
          sliderMaxMm={lr.soft.max}
          issues={iss('measurements.lengthMm')}
          onChange={(v) => v !== undefined && update((c) => void (c.measurements.lengthMm = v), 'measurements.lengthMm')}
          extra={photoEvidence ? <FieldEvidence target={{ kind: 'penisLength' }} content={content} update={update} unitSystem={unitSystem} /> : undefined}
        />
        <div className="field" data-testid="girth-mode">
          <span className="field-label">
            {tp.girthMode} <InfoTip text={tp.girthModeHelp} label={tp.girthMode} />
          </span>
          <Segmented label={tp.girthMode} full size="sm" value={girthInput} onChange={setGirthInput} options={opts(tp.girthModes)} />
        </div>
        {GIRTH_KEYS.map((key, i) => {
          const g = tp.girth[key];
          return (
            <LengthField
              key={key}
              label={asDiameter ? g.dLabel : g.label}
              help={`${g.help} ${asDiameter ? `${tp.diameterNote} ` : ''}${tp.emptyIsAssumption}`}
              testId={`field-${key}`}
              optional
              valueMm={toView(m[key])}
              {...assumedView(`measurements.${key}`)}
              unit={unit}
              sliderMinMm={asDiameter ? 40 / Math.PI : 40}
              sliderMaxMm={asDiameter ? 190 / Math.PI : 190}
              issues={iss(`measurements.${key}`)}
              onChange={(v) =>
                update((c) => {
                  if (v === undefined) delete c.measurements[key];
                  else c.measurements[key] = fromView(v);
                }, `measurements.${key}`)
              }
              extra={photoEvidence ? <FieldEvidence target={{ kind: 'penisGirth', position: GIRTH_POSITIONS[i]! }} content={content} update={update} unitSystem={unitSystem} /> : undefined}
            />
          );
        })}

        <NumberField
          label={tp.crossSection}
          help={tp.crossSectionHelp}
          value={s.crossSectionRatio}
          min={0.8}
          max={1.3}
          step={0.01}
          decimals={2}
          issues={iss('shape.crossSectionRatio')}
          onChange={(v) => v !== undefined && update((c) => void (c.shape.crossSectionRatio = v), 'shape.crossSectionRatio')}
        />
        <NumberField
          label={tp.ventralRidge}
          help={tp.ventralRidgeHelp}
          value={percent(s.ventralRidge, 0.5)}
          min={0}
          max={100}
          step={1}
          decimals={0}
          unit="%"
          issues={iss('shape.ventralRidge')}
          onChange={(v) => v !== undefined && update((c) => void (c.shape.ventralRidge = clamp01(v / 100)), 'shape.ventralRidge')}
        />
      </Section>

      {/* --- Eichel ------------------------------------------------------------------------- */}
      <Section title={tp.sections.glans} testId="section-glans">
        <div className="stack">
          <LengthField
            label={tp.glansLength}
            help={tp.glansLengthHelp}
            optional
            valueMm={m.glansLengthMm}
            {...(assumed('measurements.glansLengthMm') !== undefined ? { assumed: assumed('measurements.glansLengthMm')! } : {})}
            unit={unit}
            sliderMinMm={10}
            sliderMaxMm={60}
            issues={iss('measurements.glansLengthMm')}
            onChange={(v) =>
              update((c) => {
                if (v === undefined) delete c.measurements.glansLengthMm;
                else c.measurements.glansLengthMm = v;
              }, 'measurements.glansLengthMm')
            }
          />
          <LengthField
            label={asDiameter ? tp.glansDiameter : tp.glansCirc}
            help={`${tp.glansCircHelp}${asDiameter ? ` ${tp.diameterNote}` : ''}`}
            optional
            valueMm={toView(m.glansCircumferenceMm)}
            {...assumedView('measurements.glansCircumferenceMm')}
            unit={unit}
            sliderMinMm={asDiameter ? 40 / Math.PI : 40}
            sliderMaxMm={asDiameter ? 200 / Math.PI : 200}
            issues={iss('measurements.glansCircumferenceMm')}
            onChange={(v) =>
              update((c) => {
                if (v === undefined) delete c.measurements.glansCircumferenceMm;
                else c.measurements.glansCircumferenceMm = fromView(v);
              }, 'measurements.glansCircumferenceMm')
            }
          />
        </div>
        <div className="field">
          <span className="field-label">
            {tp.glansShape} <InfoTip text={tp.glansShapeHelp} label={tp.glansShape} />
          </span>
          <Segmented
            label={tp.glansShape}
            full
            value={s.glansShape}
            onChange={(v) => update((c) => void (c.shape.glansShape = v), 'shape.glansShape')}
            options={opts(t.enums.glansShape)}
          />
        </div>
        <NumberField
          label={tp.corona}
          help={tp.coronaHelp}
          value={percent(s.coronaProminence, 0.5)}
          min={0}
          max={100}
          step={1}
          decimals={0}
          unit="%"
          issues={iss('shape.coronaProminence')}
          onChange={(v) => v !== undefined && update((c) => void (c.shape.coronaProminence = clamp01(v / 100)), 'shape.coronaProminence')}
        />

        <NumberField
          label={tp.glansScale}
          help={tp.glansScaleHelp}
          value={s.glansScale}
          min={0.7}
          max={1.3}
          step={0.01}
          decimals={2}
          unit="×"
          disabled={m.glansLengthMm !== undefined && m.glansCircumferenceMm !== undefined}
          issues={iss('shape.glansScale')}
          onChange={(v) => v !== undefined && update((c) => void (c.shape.glansScale = v), 'shape.glansScale')}
        />
        <NumberField
          label={tp.glansTone}
          help={tp.glansToneHelp}
          value={Math.round((ap.glansTone ?? 0) * 100)}
          min={-100}
          max={100}
          step={1}
          decimals={0}
          issues={iss('appearance.glansTone')}
          onChange={(v) =>
            v !== undefined && update((c) => void (c.appearance.glansTone = Math.max(-1, Math.min(1, v / 100))), 'appearance.glansTone')
          }
        />
      </Section>

      {/* --- Vorhaut ------------------------------------------------------------------------ */}
      <Section title={tp.sections.foreskin} testId="section-foreskin">
        <div className="field">
          <span className="field-label">{tp.circumcision}</span>
          <Segmented
            label={tp.circumcision}
            full
            value={s.circumcision}
            onChange={(v) => update((c) => void (c.shape.circumcision = v), 'shape.circumcision')}
            options={opts(t.enums.circumcision)}
          />
        </div>
        {s.circumcision === 'uncircumcised' ? (
          <NumberField
            label={tp.foreskinCoverage}
            help={tp.foreskinCoverageHelp}
            value={Math.round(s.foreskinCoverage * 100)}
            min={0}
            max={100}
            step={1}
            decimals={0}
            unit="%"
            onChange={(v) => v !== undefined && update((c) => void (c.shape.foreskinCoverage = clamp01(v / 100)), 'shape.foreskinCoverage')}
          />
        ) : (
          <p className="small muted">{tp.circumcisedNote}</p>
        )}
        {s.circumcision === 'uncircumcised' && <IssueMessages issues={iss('shape.foreskinCoverage')} />}
      </Section>

      {/* --- Hodensack ---------------------------------------------------------------------- */}
      <Section title={tp.sections.scrotum} testId="section-scrotum">
        <Switch
          label={tp.showScrotum}
          checked={ap.showScrotum !== false}
          onChange={(v) => update((c) => void (c.appearance.showScrotum = v), 'appearance.showScrotum')}
        />
        {ap.showScrotum !== false && (
          <>
            <NumberField
              label={tp.scrotumScale}
              help={tp.scrotumScaleHelp}
              value={ap.scrotumScale ?? 1}
              min={0.7}
              max={1.3}
              step={0.01}
              decimals={2}
              unit="×"
              issues={iss('appearance.scrotumScale')}
              onChange={(v) => v !== undefined && update((c) => void (c.appearance.scrotumScale = v), 'appearance.scrotumScale')}
            />
            <NumberField
              label={tp.scrotumHang}
              help={tp.scrotumHangHelp}
              value={percent(ap.scrotumHang, 0.4)}
              min={0}
              max={100}
              step={1}
              decimals={0}
              unit="%"
              onChange={(v) =>
                v !== undefined && update((c) => void (c.appearance.scrotumHang = clamp01(v / 100)), 'appearance.scrotumHang')
              }
            />
          </>
        )}
      </Section>

      {/* --- Haut & Details ----------------------------------------------------------------- */}
      <Section title={tp.sections.skin} testId="section-skin">
        <div className="field">
          <span className="field-label" id="skin-label">
            {tp.skinTone}
          </span>
          <div className="row" role="radiogroup" aria-labelledby="skin-label">
            {SKIN_TONES.map((tone) => {
              const name = t.enums.skinTone[tone.id as keyof typeof t.enums.skinTone] ?? tone.label;
              return (
                <button
                  key={tone.id}
                  type="button"
                  className="swatch"
                  role="radio"
                  aria-checked={ap.skinTone === tone.id}
                  aria-label={name}
                  title={name}
                  style={{
                    background: `linear-gradient(135deg, ${tone.shaft} 55%, ${tone.glans} 55%)`,
                  }}
                  onClick={() => update((c) => void (c.appearance.skinTone = tone.id), 'appearance.skinTone')}
                />
              );
            })}
          </div>
        </div>
        <NumberField
          label={tp.veins}
          help={tp.veinsHelp}
          value={percent(ap.veinProminence, 0.5)}
          min={0}
          max={100}
          step={1}
          decimals={0}
          unit="%"
          onChange={(v) =>
            v !== undefined && update((c) => void (c.appearance.veinProminence = clamp01(v / 100)), 'appearance.veinProminence')
          }
        />
        <div className="field" data-testid="vein-pattern">
          <span className="field-label">
            {tp.veinPattern} <InfoTip text={tp.veinPatternHelp} label={tp.veinPattern} />
          </span>
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted">{tp.veinPatternLabel(ap.veinPattern ?? 1)}</span>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => update((c) => void (c.appearance.veinPattern = ((c.appearance.veinPattern ?? 1) % 9999) + 1), 'appearance.veinPattern')}
            >
              {tp.veinPatternNext}
            </button>
          </div>
        </div>
        {template && (
          <div className="stack" style={{ gap: 6 }} data-testid="template-model">
            <div className="row" style={{ gap: 6 }}>
              <Switch label={tp.template} checked={useTemplateModel} onChange={() => toggleSetting('useTemplateModel')} />
              <InfoTip text={tp.templateHelp} label={tp.template} />
            </div>
            <p className="small faint">
              {template.asset.manifest.license.attributionText ??
                tp.templateSource(template.asset.manifest.license.title, template.asset.manifest.license.author, template.asset.manifest.license.license)}
            </p>
            {template.asset.manifest.preview && (
              <p className="small" style={{ color: 'var(--warning)' }} data-testid="template-preview">
                {tp.templatePreview}
              </p>
            )}
            {useTemplateModel &&
              template.asset.manifest.variant &&
              !templateFits(template.asset.manifest.variant, s.circumcision === 'circumcised') && (
                <div className="stack" style={{ gap: 6 }}>
                  <p className="small muted">{tp.templateVariantMismatch}</p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      update((c) => {
                        c.shape.circumcision = template.asset.manifest.variant!;
                        if (template.asset.manifest.variant === 'uncircumcised') c.shape.foreskinCoverage = 0;
                      }, 'shape.circumcision')
                    }
                  >
                    {tp.templateSwitchVariant(t.enums.circumcision[template.asset.manifest.variant])}
                  </button>
                </div>
              )}
          </div>
        )}
      </Section>

      {/* --- Krümmung & Pose ---------------------------------------------------------------- */}
      <Section title={tp.sections.curvature} testId="section-curvature">
        <NumberField
          label={tp.curvature}
          help={tp.curvatureHelp}
          value={s.curvatureDeg}
          min={0}
          max={60}
          step={1}
          decimals={0}
          unit="°"
          issues={iss('shape.curvatureDeg')}
          onChange={(v) => v !== undefined && update((c) => void (c.shape.curvatureDeg = v), 'shape.curvatureDeg')}
        />
        <div className="field">
          <span className="field-label">{tp.curvatureDirection}</span>
          <Segmented
            label={tp.curvatureDirection}
            full
            value={String((((Math.round(s.curvatureDirectionDeg / 90) * 90) % 360) + 360) % 360)}
            onChange={(v) => update((c) => void (c.shape.curvatureDirectionDeg = Number(v)), 'shape.curvatureDirectionDeg')}
            options={[
              { value: '0', label: t.enums.directionShort.up },
              { value: '90', label: t.enums.directionShort.right },
              { value: '180', label: t.enums.directionShort.down },
              { value: '270', label: t.enums.directionShort.left },
            ]}
          />
        </div>
        <NumberField
          label={tp.elevation}
          help={tp.elevationHelp}
          value={s.elevationDeg}
          min={-90}
          max={90}
          step={1}
          decimals={0}
          unit="°"
          onChange={(v) => v !== undefined && update((c) => void (c.shape.elevationDeg = v), 'shape.elevationDeg')}
        />
      </Section>

      {/* --- Messprotokoll ------------------------------------------------------------------ */}
      <Section title={tp.sections.protocol} testId="section-protocol">
        <p className="small muted">{tp.protocolIntro}</p>
        <div className="field">
          <span className="field-label">{tp.state}</span>
          <Segmented
            label={tp.state}
            full
            value={p.state}
            onChange={(v) => update((c) => void (c.measurementProtocol.state = v), 'measurementProtocol.state')}
            options={opts(t.enums.stateShort)}
          />
        </div>
        <div className="field" data-testid="other-state">
          <span className="field-label">
            {tp.otherState} <InfoTip text={tp.otherStateHelp} label={tp.otherState} />
          </span>
          {m.otherState ? (
            <div className="stack" style={{ gap: 8 }}>
              <SelectField
                label={tp.otherStateWhich}
                value={m.otherState.state}
                options={opts(t.enums.stateShort).filter((o) => o.value !== p.state)}
                onChange={(v) => update((c) => void (c.measurements.otherState && (c.measurements.otherState.state = v)), 'measurements.otherState.state')}
              />
              <LengthField
                label={tp.otherLength}
                testId="field-other-length"
                valueMm={m.otherState.lengthMm}
                unit={unit}
                sliderMinMm={30}
                sliderMaxMm={260}
                onChange={(v) => v !== undefined && update((c) => void (c.measurements.otherState && (c.measurements.otherState.lengthMm = v)), 'measurements.otherState.lengthMm')}
              />
              <LengthField
                label={tp.otherGirth}
                testId="field-other-girth"
                optional
                valueMm={m.otherState.circumferenceMidMm}
                unit={unit}
                sliderMinMm={50}
                sliderMaxMm={200}
                onChange={(v) =>
                  update((c) => {
                    const o = c.measurements.otherState;
                    if (!o) return;
                    if (v === undefined) delete o.circumferenceMidMm;
                    else o.circumferenceMidMm = v;
                  }, 'measurements.otherState.circumferenceMidMm')
                }
              />
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  data-testid="swap-state"
                  onClick={() =>
                    update((c) => {
                      const o = c.measurements.otherState;
                      const n = o ? withState(c, o.state) : null;
                      if (n) Object.assign(c, n);
                    }, 'measurementProtocol.state')
                  }
                >
                  {tp.swapTo(t.enums.stateShort[m.otherState.state])}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => update((c) => void delete c.measurements.otherState, 'measurements.otherState')}>
                  {tp.otherStateRemove}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              data-testid="add-other-state"
              onClick={() =>
                update((c) => {
                  // Startwert: leer gibt es nicht (Länge ist Pflicht) – die aktuelle Länge als Ausgangspunkt, sichtbar und änderbar
                  c.measurements.otherState = { state: p.state === 'erect' ? 'flaccid' : 'erect', lengthMm: c.measurements.lengthMm };
                }, 'measurements.otherState')
              }
            >
              {tp.otherStateAdd}
            </button>
          )}
        </div>
        <SelectField
          label={tp.lengthRef}
          help={tp.lengthRefHelp}
          value={p.lengthReference}
          options={opts(t.enums.lengthRef)}
          onChange={(v) => update((c) => void (c.measurementProtocol.lengthReference = v), 'measurementProtocol.lengthReference')}
        />
        <SelectField
          label={tp.lengthPath}
          help={tp.lengthPathHelp}
          value={p.lengthPath}
          options={opts(t.enums.lengthPath)}
          onChange={(v) => update((c) => void (c.measurementProtocol.lengthPath = v), 'measurementProtocol.lengthPath')}
        />
        <div className="grid-2">
          <SelectField
            label={tp.primaryCirc}
            value={p.primaryCircumference}
            options={opts(t.enums.circPos)}
            onChange={(v) =>
              update((c) => void (c.measurementProtocol.primaryCircumference = v), 'measurementProtocol.primaryCircumference')
            }
          />
          <SelectField
            label={tp.measuredBy}
            value={p.measuredBy}
            options={opts(t.enums.measuredBy)}
            onChange={(v) => update((c) => void (c.measurementProtocol.measuredBy = v), 'measurementProtocol.measuredBy')}
          />
        </div>
        <SelectField
          label={tp.provenance}
          help={tp.provenanceHelp}
          value={content.provenance}
          options={(['selfReported', 'synthetic', 'reference'] as const).map((value) => ({ value, label: t.provenance[value].option }))}
          onChange={(v) => update((c) => void (c.provenance = v), 'provenance')}
        />
      </Section>

      </>
      )}

      {objects && (
        <Section title={tp.sections.objects} open={false} testId="section-objects">
          {objects}
        </Section>
      )}

    </div>
  );
}
