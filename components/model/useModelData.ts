'use client';
import { useDeferredValue, useMemo } from 'react';
import { resolveModel, type ResolvedModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { validateProfile, type ValidationOptions, type ValidationResult } from '@/domain/measurement/validation';
import { lengthUnitFor } from '@/domain/units';
import { useSettings } from '@/state/settings';
import { useLocale } from '@/i18n';
import { computeModelMetrics, type ModelMetrics } from '@/domain/model/metrics';
import { buildModelMeshes, type ModelMeshes } from '@/rendering/geometry/mesh';

export interface ModelData {
  validation: ValidationResult;
  model: ResolvedModel | null;
  meshes: ModelMeshes | null;
  metrics: ModelMetrics | null;
}

/** Reine Ableitung: Profilinhalt → Validierung, Modell, Netz, Kennzahlen. */
export function computeModelData(
  content: ProfileContent,
  quality: 'high' | 'low' = 'high',
  opts: ValidationOptions = {},
): ModelData {
  const validation = validateProfile(content, opts);
  if (validation.hasErrors) return { validation, model: null, meshes: null, metrics: null };
  const r = resolveModel(content, opts.locale);
  if (!r.ok) return { validation, model: null, meshes: null, metrics: null };
  const ap = content.appearance;
  const meshes = buildModelMeshes(
    r.model,
    quality === 'high'
      ? { detail: { veins: ap.veinProminence ?? 0.5, seed: ap.veinPattern ?? 1 } }
      : { segments: 48, glansRings: 60, shaftStepMm: 4 },
  );
  const metrics = computeModelMetrics(r.model, meshes.profile);
  return { validation, model: r.model, meshes, metrics };
}

export function useModelData(content: ProfileContent, quality: 'high' | 'low' = 'high'): ModelData & { stale: boolean } {
  const locale = useLocale();
  const lengthUnit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const deferred = useDeferredValue(content);
  const key = JSON.stringify(deferred);
  const data = useMemo(
    () => computeModelData(deferred, quality, { locale, lengthUnit }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, quality, locale, lengthUnit],
  );
  // Validierung immer für den aktuellen (nicht verzögerten) Stand, damit Meldungen sofort erscheinen.
  const liveValidation = useMemo(() => validateProfile(content, { locale, lengthUnit }), [content, locale, lengthUnit]);
  return { ...data, validation: liveValidation, stale: deferred !== content };
}
