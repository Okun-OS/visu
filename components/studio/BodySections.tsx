'use client';
/**
 * Körperdaten der Person im Studio: Körpermaße · Beine & Füße · Becken & Proportionen · Erscheinung.
 *
 * Alle Körperangaben sind optional. Fehlende Werte zeigt das Panel als Annahme des Körpermodells (grau), ohne
 * sie zu speichern. Fußlänge hat Vorrang vor der Schuhgröße; die Umrechnung ist eine gekennzeichnete Näherung.
 */
import { useState } from 'react';
import { avatarDimensions } from '@/domain/body/proportions';
import { footLengthFromShoeSize, SHOE_SIZE_RANGE, SHOE_SYSTEMS, shoeSizeFromFootLength } from '@/domain/body/feet';
import type { BodyHair, BodyParameters, Build, ProfileContent, ShoeSizeSystem } from '@/domain/measurement/schema';
import { issuesFor, type ValidationResult } from '@/domain/measurement/validation';
import { formatLength, formatNumber, lengthUnitFor, type UnitSystem } from '@/domain/units';
import type { Achieved } from '@/rendering/human/humanModel';
import { LengthField } from '@/components/ui/LengthField';
import { NumberField } from '@/components/ui/NumberField';
import { Segmented } from '@/components/ui/Segmented';
import { FieldEvidence } from '@/components/verification/FieldEvidence';
import { useLocale, useT } from '@/i18n';
import { Section } from './Section';

type Update = (mutator: (c: ProfileContent) => void, key?: string) => void;
type BodyKey = keyof BodyParameters;

export function BodySections({
  content,
  update,
  validation,
  unitSystem,
  achieved,
}: {
  content: ProfileContent;
  update: Update;
  validation: ValidationResult;
  unitSystem: UnitSystem;
  /** Vom Körpermodell dargestellte Maße (für Annahmen bei fehlenden Angaben), sofern geladen. */
  achieved?: Achieved | null;
}) {
  const t = useT();
  const tb = t.body;
  const locale = useLocale();
  const unit = lengthUnitFor(unitSystem);
  const b = content.bodyParameters;
  const dims = avatarDimensions(b, locale);
  const iss = (k: BodyKey) => issuesFor(validation, `bodyParameters.${k}`);
  const setBody = (k: BodyKey, v: BodyParameters[BodyKey] | undefined) =>
    update((c) => {
      if (v === undefined) delete c.bodyParameters[k];
      else (c.bodyParameters as Record<string, unknown>)[k] = v;
    }, `bodyParameters.${k}`);
  // System vor der ersten Größeneingabe (wird erst mit einer Größe gespeichert)
  const [systemPick, setSystemPick] = useState<ShoeSizeSystem>('eu');
  const shoeSystem: ShoeSizeSystem = b.shoeSize?.system ?? systemPick;
  const shoeRange = SHOE_SIZE_RANGE[shoeSystem];
  const footFromShoe = b.shoeSize ? footLengthFromShoeSize(b.shoeSize.system, b.shoeSize.size) : undefined;
  const footShown = b.footLengthMm ?? footFromShoe ?? achieved?.footLengthMm;

  return (
    <>
      <Section title={tb.sectionMeasures} testId="section-body-measures">
        <LengthField
          label={t.fields.height}
          testId="field-height"
          optional
          valueMm={b.heightMm}
          {...(b.heightMm === undefined ? { assumed: dims.heightMm } : {})}
          unit={unit}
          sliderMinMm={1000}
          sliderMaxMm={2300}
          issues={iss('heightMm')}
          onChange={(v) => setBody('heightMm', v)}
          extra={<FieldEvidence target={{ kind: 'bodyHeight' }} content={content} update={update} unitSystem={unitSystem} />}
        />
        <NumberField label={t.fields.weight} optional value={b.weightKg} min={40} max={160} step={0.5} unit="kg" issues={iss('weightKg')} onChange={(v) => setBody('weightKg', v)} />
        <div className="field">
          <span className="field-label">{tb.build}</span>
          <Segmented
            label={tb.build}
            full
            value={b.build ?? 'average'}
            onChange={(v) => setBody('build', v)}
            options={(Object.keys(t.enums.build) as Build[]).map((k) => ({ value: k, label: t.enums.build[k] }))}
          />
        </div>
        <NumberField
          label={tb.age}
          help={tb.ageHelp}
          optional
          value={b.ageYears}
          min={18}
          max={90}
          step={1}
          decimals={0}
          unit={t.common.years}
          issues={iss('ageYears')}
          onChange={(v) => setBody('ageYears', v)}
        />
        <NumberField label={tb.bodyFatOptional} optional value={b.bodyFatPct} min={3} max={50} step={0.5} unit="%" issues={iss('bodyFatPct')} onChange={(v) => setBody('bodyFatPct', v)} />
        <NumberField label={tb.muscleMassOptional} optional value={b.muscleMassKg} min={15} max={80} step={0.5} unit="kg" issues={iss('muscleMassKg')} onChange={(v) => setBody('muscleMassKg', v)} />
      </Section>

      <Section title={tb.sectionLegsFeet} testId="section-legs-feet">
        <LengthField
          label={tb.legLength}
          testId="field-inseam"
          help={tb.inseamHelp}
          optional
          valueMm={b.legLengthMm}
          {...(b.legLengthMm === undefined ? { assumed: achieved?.legLengthMm ?? dims.legLengthMm } : {})}
          unit={unit}
          sliderMinMm={350}
          sliderMaxMm={1200}
          issues={iss('legLengthMm')}
          onChange={(v) => setBody('legLengthMm', v)}
        />
        <LengthField
          label={tb.hipHeight}
          testId="field-hip-height"
          help={tb.hipHeightHelp}
          optional
          valueMm={b.hipHeightMm}
          {...(b.hipHeightMm === undefined && achieved ? { assumed: achieved.hipHeightMm } : {})}
          unit={unit}
          sliderMinMm={400}
          sliderMaxMm={1250}
          issues={iss('hipHeightMm')}
          onChange={(v) => setBody('hipHeightMm', v)}
        />
        <LengthField
          label={tb.footLength}
          testId="field-foot-length"
          help={tb.footLengthHelp}
          optional
          valueMm={b.footLengthMm}
          {...(b.footLengthMm === undefined && footShown !== undefined ? { assumed: footShown } : {})}
          unit={unit}
          sliderMinMm={150}
          sliderMaxMm={350}
          issues={iss('footLengthMm')}
          onChange={(v) => setBody('footLengthMm', v)}
        />
        {b.footLengthMm !== undefined && (
          <span className="field-hint" data-testid="shoe-from-foot">
            {tb.shoeFromFoot(formatNumber(shoeSizeFromFootLength('eu', b.footLengthMm), 1).replace(/[.,]0$/, ''))}
          </span>
        )}
        <div className="field shoe-size" data-testid="field-shoe-size">
          <NumberField
            label={tb.shoeSize}
            help={tb.shoeSizeHelp}
            optional
            value={b.shoeSize?.size}
            min={shoeRange.min}
            max={shoeRange.max}
            step={shoeRange.step}
            decimals={1}
            onChange={(v) =>
              update((c) => {
                if (v === undefined) delete c.bodyParameters.shoeSize;
                else c.bodyParameters.shoeSize = { system: shoeSystem, size: v };
              }, 'bodyParameters.shoeSize')
            }
          />
          <div className="row shoe-system">
            <span className="small muted">{tb.shoeSystem}</span>
            <Segmented
              label={tb.shoeSystem}
              value={shoeSystem}
              onChange={(sys) => {
                setSystemPick(sys);
                // Mit Größe: dieselbe Fußlänge im neuen System ausdrücken (Näherung); ohne Größe nur das System merken
                if (!b.shoeSize) return;
                update((c) => {
                  const cur = c.bodyParameters.shoeSize;
                  if (!cur) return;
                  const foot = footLengthFromShoeSize(cur.system, cur.size);
                  c.bodyParameters.shoeSize = { system: sys, size: shoeSizeFromFootLength(sys, foot) };
                }, 'bodyParameters.shoeSize');
              }}
              options={SHOE_SYSTEMS.map((s) => ({ value: s, label: tb.shoeSystems[s] }))}
            />
          </div>
          {footFromShoe !== undefined && (
            <span className="field-hint" data-testid="shoe-approx">
              {b.footLengthMm !== undefined ? tb.shoeIgnored : tb.shoeApprox(formatLength(footFromShoe, unit))}
            </span>
          )}
        </div>
      </Section>

      <Section title={tb.sectionPelvis} open={false} testId="section-body-proportions">
        <LengthField
          label={t.fields.shoulderWidth}
          optional
          valueMm={b.shoulderWidthMm}
          {...(b.shoulderWidthMm === undefined ? { assumed: achieved?.shoulderWidthMm ?? dims.shoulderWidthMm } : {})}
          unit={unit}
          sliderMinMm={220}
          sliderMaxMm={600}
          issues={iss('shoulderWidthMm')}
          onChange={(v) => setBody('shoulderWidthMm', v)}
        />
        <LengthField
          label={t.fields.hipWidth}
          optional
          valueMm={b.hipWidthMm}
          {...(b.hipWidthMm === undefined ? { assumed: achieved?.hipWidthMm ?? dims.hipWidthMm } : {})}
          unit={unit}
          sliderMinMm={180}
          sliderMaxMm={550}
          issues={iss('hipWidthMm')}
          onChange={(v) => setBody('hipWidthMm', v)}
        />
        <LengthField
          label={t.fields.fatPad}
          help={tb.fatPadHelp}
          optional
          valueMm={b.pubicFatPadMm}
          unit={unit}
          sliderMinMm={0}
          sliderMaxMm={60}
          issues={iss('pubicFatPadMm')}
          onChange={(v) => setBody('pubicFatPadMm', v)}
        />
      </Section>

      <Section title={tb.sectionAppearance} open={false} testId="section-body-appearance">
        <div className="field">
          <span className="field-label">{tb.bodyHair}</span>
          <Segmented
            label={tb.bodyHair}
            full
            value={content.appearance.bodyHair}
            onChange={(v: BodyHair) => update((c) => void (c.appearance.bodyHair = v), 'appearance.bodyHair')}
            options={(Object.keys(t.enums.bodyHair) as BodyHair[]).map((k) => ({ value: k, label: t.enums.bodyHair[k] }))}
          />
        </div>
        <div className="field">
          <span className="field-label">{tb.headHair}</span>
          <Segmented
            label={tb.headHair}
            full
            value={content.appearance.headHair ?? 'buzz'}
            onChange={(v) => update((c) => void (c.appearance.headHair = v), 'appearance.headHair')}
            options={[
              { value: 'buzz', label: tb.headHairOption.buzz },
              { value: 'none', label: tb.headHairOption.none },
            ]}
          />
        </div>
      </Section>
    </>
  );
}
