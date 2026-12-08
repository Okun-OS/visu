'use client';
import Link from 'next/link';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { Assumption } from '@/domain/measurement/resolve';
import { issuesFor, type ValidationResult } from '@/domain/measurement/validation';
import { LENGTH_RANGES } from '@/domain/measurement/ranges';
import { lengthUnitFor, type UnitSystem } from '@/domain/units';
import { LengthField } from '@/components/ui/LengthField';
import { NumberField } from '@/components/ui/NumberField';
import { Segmented } from '@/components/ui/Segmented';
import { SelectField } from '@/components/ui/SelectField';
import { IssueMessages } from '@/components/ui/IssueList';
import { InfoTip } from '@/components/ui/InfoTip';
import { Switch } from '@/components/ui/Switch';
import { SKIN_TONES } from '@/rendering/skin';
import {
  CIRC_POS_LABEL,
  CIRCUMCISION_LABEL,
  GLANS_SHAPE_LABEL,
  LENGTH_PATH_LABEL,
  LENGTH_REF_LABEL,
  MEASURED_BY_LABEL,
  PROVENANCE_LABEL,
  STATE_LABEL,
} from '@/components/model/labels';

type Update = (mutator: (c: ProfileContent) => void, key?: string) => void;

const opts = <T extends string>(m: Record<T, string>) => (Object.keys(m) as T[]).map((value) => ({ value, label: m[value] }));

export function ParameterPanel({
  content,
  update,
  validation,
  assumptions,
  unitSystem,
}: {
  content: ProfileContent;
  update: Update;
  validation: ValidationResult;
  assumptions: Assumption[];
  unitSystem: UnitSystem;
}) {
  const unit = lengthUnitFor(unitSystem);
  const m = content.measurements;
  const s = content.shape;
  const p = content.measurementProtocol;
  const lr = LENGTH_RANGES[p.state];
  const assumed = (field: string) => assumptions.find((a) => a.field === field)?.value;
  const iss = (path: string) => issuesFor(validation, path);

  return (
    <div className="card params" aria-label="Parameter">
      <details className="section" open>
        <summary>Maße</summary>
        <div className="section-body">
          <LengthField
            label="Länge"
            testId="field-length"
            help="Länge laut gewähltem Messprotokoll (Bezug und Pfad siehe „Messprotokoll“). Intern in Millimetern gespeichert."
            valueMm={m.lengthMm}
            unit={unit}
            sliderMinMm={lr.soft.min}
            sliderMaxMm={lr.soft.max}
            issues={iss('measurements.lengthMm')}
            onChange={(v) => v !== undefined && update((c) => void (c.measurements.lengthMm = v), 'measurements.lengthMm')}
          />
          {(
            [
              ['circumferenceBaseMm', 'Umfang Basis', 'Umfang direkt an der Basis (Übergang zum Körper).'],
              ['circumferenceMidMm', 'Umfang Schaftmitte', 'Umfang in der Mitte des Schafts (ohne Eichel).'],
              ['circumferenceDistalMm', 'Umfang unterhalb der Eichel', 'Umfang knapp unterhalb der Kranzfurche.'],
            ] as const
          ).map(([key, label, help]) => (
            <LengthField
              key={key}
              label={label}
              help={`${help} Leer lassen = Modellannahme.`}
              testId={`field-${key}`}
              optional
              valueMm={m[key]}
              assumed={assumed(`measurements.${key}`)}
              unit={unit}
              sliderMinMm={40}
              sliderMaxMm={190}
              issues={iss(`measurements.${key}`)}
              onChange={(v) =>
                update((c) => {
                  if (v === undefined) delete c.measurements[key];
                  else c.measurements[key] = v;
                }, `measurements.${key}`)
              }
            />
          ))}
          <div className="stack">
            <LengthField
              label="Eichellänge"
              help="Dorsale Länge von der Korona bis zur Spitze. Leer = Modellannahme."
              optional
              valueMm={m.glansLengthMm}
              assumed={assumed('measurements.glansLengthMm')}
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
              label="Eichelumfang"
              help="Umfang entlang des schräg verlaufenden Koronarands. Leer = Modellannahme."
              optional
              valueMm={m.glansCircumferenceMm}
              assumed={assumed('measurements.glansCircumferenceMm')}
              unit={unit}
              sliderMinMm={40}
              sliderMaxMm={200}
              issues={iss('measurements.glansCircumferenceMm')}
              onChange={(v) =>
                update((c) => {
                  if (v === undefined) delete c.measurements.glansCircumferenceMm;
                  else c.measurements.glansCircumferenceMm = v;
                }, 'measurements.glansCircumferenceMm')
              }
            />
          </div>
        </div>
      </details>

      <details className="section" open>
        <summary>Messprotokoll</summary>
        <div className="section-body">
          <p className="small muted">Das Protokoll bestimmt, wie der Längenwert ins Modell übersetzt wird und mit welchen Referenzdaten er vergleichbar ist.</p>
          <div className="field">
            <span className="field-label">Zustand</span>
            <Segmented
              label="Zustand"
              full
              value={p.state}
              onChange={(v) => update((c) => void (c.measurementProtocol.state = v), 'measurementProtocol.state')}
              options={opts(STATE_LABEL).map((o) => ({ ...o, label: o.label.replace(' (schlaff)', '') }))}
            />
          </div>
          <SelectField
            label="Längenbezug"
            help="Knochen-gedrückt: Lineal am Schambein angesetzt (Fettpolster eingedrückt), wie in klinischen Studien üblich."
            value={p.lengthReference}
            options={opts(LENGTH_REF_LABEL)}
            onChange={(v) => update((c) => void (c.measurementProtocol.lengthReference = v), 'measurementProtocol.lengthReference')}
          />
          <SelectField
            label="Längenpfad"
            help="Gerade Strecke: Abstand Basis–Spitze (Lineal). Entlang der Krümmung: Bogenlänge (Maßband). Bei 0° Krümmung identisch."
            value={p.lengthPath}
            options={opts(LENGTH_PATH_LABEL)}
            onChange={(v) => update((c) => void (c.measurementProtocol.lengthPath = v), 'measurementProtocol.lengthPath')}
          />
          <div className="grid-2">
            <SelectField
              label="Primärer Umfang"
              value={p.primaryCircumference}
              options={opts(CIRC_POS_LABEL)}
              onChange={(v) => update((c) => void (c.measurementProtocol.primaryCircumference = v), 'measurementProtocol.primaryCircumference')}
            />
            <SelectField
              label="Gemessen von"
              value={p.measuredBy}
              options={opts(MEASURED_BY_LABEL)}
              onChange={(v) => update((c) => void (c.measurementProtocol.measuredBy = v), 'measurementProtocol.measuredBy')}
            />
          </div>
          <SelectField
            label="Herkunft der Werte"
            help="Wird ein Referenzwert verändert, wechselt die Herkunft automatisch zu „synthetisch“."
            value={content.provenance}
            options={opts(PROVENANCE_LABEL)}
            onChange={(v) => update((c) => void (c.provenance = v), 'provenance')}
          />
        </div>
      </details>

      <details className="section" open>
        <summary>Form</summary>
        <div className="section-body">
          <div className="field">
            <span className="field-label">
              Eichelform <InfoTip text="Modellannahme der Profilkurve von der Korona zur Spitze." />
            </span>
            <Segmented
              label="Eichelform"
              full
              value={s.glansShape}
              onChange={(v) => update((c) => void (c.shape.glansShape = v), 'shape.glansShape')}
              options={opts(GLANS_SHAPE_LABEL)}
            />
          </div>
          <NumberField
            label="Eichelgröße (relativ)"
            help="Skaliert nur die Modellannahmen für Eichellänge und -umfang, wenn diese nicht gemessen wurden."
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
            label="Querschnitt Breite/Höhe"
            help="1 = rund. Ändert nur die Form; der Umfang bleibt exakt erhalten."
            value={s.crossSectionRatio}
            min={0.8}
            max={1.3}
            step={0.01}
            decimals={2}
            issues={iss('shape.crossSectionRatio')}
            onChange={(v) => v !== undefined && update((c) => void (c.shape.crossSectionRatio = v), 'shape.crossSectionRatio')}
          />
          <NumberField
            label="Krümmung"
            help="Winkel zwischen der Richtung an der Basis und an der Spitze (gleichmäßig verteilt). Keine medizinische Bewertung."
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
            <span className="field-label">Krümmungsrichtung</span>
            <Segmented
              label="Krümmungsrichtung"
              full
              value={String(((Math.round(s.curvatureDirectionDeg / 90) * 90) % 360 + 360) % 360)}
              onChange={(v) => update((c) => void (c.shape.curvatureDirectionDeg = Number(v)), 'shape.curvatureDirectionDeg')}
              options={[
                { value: '0', label: 'oben' },
                { value: '90', label: 'rechts' },
                { value: '180', label: 'unten' },
                { value: '270', label: 'links' },
              ]}
            />
          </div>
          <NumberField
            label="Darstellungswinkel"
            help="Nur Pose für die Darstellung (kein Messwert): Neigung gegenüber der Horizontalen."
            value={s.elevationDeg}
            min={-90}
            max={90}
            step={1}
            decimals={0}
            unit="°"
            onChange={(v) => v !== undefined && update((c) => void (c.shape.elevationDeg = v), 'shape.elevationDeg')}
          />
        </div>
      </details>

      <details className="section" open>
        <summary>Haut</summary>
        <div className="section-body">
          <div className="field">
            <span className="field-label">Beschneidungsstatus</span>
            <Segmented
              label="Beschneidungsstatus"
              full
              value={s.circumcision}
              onChange={(v) => update((c) => void (c.shape.circumcision = v), 'shape.circumcision')}
              options={opts(CIRCUMCISION_LABEL)}
            />
          </div>
          {s.circumcision === 'uncircumcised' && (
            <NumberField
              label="Vorhaut-Bedeckung der Eichel"
              help="0 % = zurückgezogen, 100 % = vollständig bedeckt. Längenmaße beziehen sich immer auf die Eichelspitze."
              value={Math.round(s.foreskinCoverage * 100)}
              min={0}
              max={100}
              step={1}
              decimals={0}
              unit="%"
              onChange={(v) => v !== undefined && update((c) => void (c.shape.foreskinCoverage = Math.max(0, Math.min(1, v / 100))), 'shape.foreskinCoverage')}
            />
          )}
          <IssueMessages issues={iss('shape.foreskinCoverage')} />
          <NumberField
            label="Venenzeichnung"
            help="Wie deutlich die Adern hervortreten – von kaum sichtbar bis sehr ausgeprägt. Nur Darstellung, keine Maßänderung."
            value={Math.round((content.appearance.veinProminence ?? 0.5) * 100)}
            min={0}
            max={100}
            step={1}
            decimals={0}
            unit="%"
            onChange={(v) => v !== undefined && update((c) => void (c.appearance.veinProminence = Math.max(0, Math.min(1, v / 100))), 'appearance.veinProminence')}
          />
          <Switch
            label="Hodensack anzeigen (Darstellung)"
            checked={content.appearance.showScrotum !== false}
            onChange={(v) => update((c) => void (c.appearance.showScrotum = v), 'appearance.showScrotum')}
          />
          {content.appearance.showScrotum !== false && (
            <div className="grid-2">
              <NumberField
                label="Größe (relativ)"
                help="Darstellungsannahme, keine Messgröße. 1 = Standardgröße relativ zum Basisumfang."
                value={content.appearance.scrotumScale ?? 1}
                min={0.7}
                max={1.3}
                step={0.01}
                decimals={2}
                unit="×"
                issues={iss('appearance.scrotumScale')}
                onChange={(v) => v !== undefined && update((c) => void (c.appearance.scrotumScale = v), 'appearance.scrotumScale')}
              />
              <NumberField
                label="Hängegrad"
                value={Math.round((content.appearance.scrotumHang ?? 0.4) * 100)}
                min={0}
                max={100}
                step={1}
                decimals={0}
                unit="%"
                onChange={(v) => v !== undefined && update((c) => void (c.appearance.scrotumHang = Math.max(0, Math.min(1, v / 100))), 'appearance.scrotumHang')}
              />
            </div>
          )}
          <div className="field">
            <span className="field-label" id="skin-label">
              Hautton
            </span>
            <div className="row" role="radiogroup" aria-labelledby="skin-label">
              {SKIN_TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="swatch"
                  role="radio"
                  aria-checked={content.appearance.skinTone === t.id}
                  aria-label={t.label}
                  title={t.label}
                  style={{ background: `linear-gradient(135deg, ${t.shaft} 55%, ${t.glans} 55%)` }}
                  onClick={() => update((c) => void (c.appearance.skinTone = t.id), 'appearance.skinTone')}
                />
              ))}
            </div>
          </div>
        </div>
      </details>

      <details className="section">
        <summary>Körperbezug</summary>
        <div className="section-body">
          <LengthField
            label="Körpergröße"
            help="Für das Verhältnis Länge / Körpergröße. Es werden keine Genitalmaße aus Körperdaten abgeleitet."
            optional
            valueMm={content.bodyParameters.heightMm}
            unit={unit}
            sliderMinMm={1400}
            sliderMaxMm={2200}
            issues={iss('bodyParameters.heightMm')}
            onChange={(v) =>
              update((c) => {
                if (v === undefined) delete c.bodyParameters.heightMm;
                else c.bodyParameters.heightMm = v;
              }, 'bodyParameters.heightMm')
            }
          />
          <LengthField
            label="Fettpolster (suprapubisch)"
            help="Nur bei Knochen-gedrückter Messung relevant: Der sichtbare Teil ist um diesen Wert kürzer."
            optional
            valueMm={content.bodyParameters.pubicFatPadMm}
            unit={unit}
            sliderMinMm={0}
            sliderMaxMm={60}
            issues={iss('bodyParameters.pubicFatPadMm')}
            onChange={(v) =>
              update((c) => {
                if (v === undefined) delete c.bodyParameters.pubicFatPadMm;
                else c.bodyParameters.pubicFatPadMm = v;
              }, 'bodyParameters.pubicFatPadMm')
            }
          />
          <p className="small muted">
            Weitere Körperparameter im <Link href="/body/">Body Studio</Link>.
          </p>
        </div>
      </details>
    </div>
  );
}
