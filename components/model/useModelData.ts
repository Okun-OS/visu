'use client';
import { useDeferredValue, useMemo } from 'react';
import { resolveModel, type ResolvedModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { validateProfile, type ValidationResult } from '@/domain/measurement/validation';
import { computeModelMetrics, type ModelMetrics } from '@/domain/model/metrics';
import { buildModelMeshes, type ModelMeshes } from '@/rendering/geometry/mesh';

export interface ModelData {
  validation: ValidationResult;
  model: ResolvedModel | null;
  meshes: ModelMeshes | null;
  metrics: ModelMetrics | null;
}

/** Reine Ableitung: Profilinhalt → Validierung, Modell, Netz, Kennzahlen. */
export function computeModelData(content: ProfileContent, quality: 'high' | 'low' = 'high'): ModelData {
  const validation = validateProfile(content);
  if (validation.hasErrors) return { validation, model: null, meshes: null, metrics: null };
  const r = resolveModel(content);
  if (!r.ok) return { validation, model: null, meshes: null, metrics: null };
  const meshes = buildModelMeshes(r.model, quality === 'high' ? {} : { segments: 48, glansRings: 60, shaftStepMm: 4 });
  const metrics = computeModelMetrics(r.model, meshes.profile);
  return { validation, model: r.model, meshes, metrics };
}

export function useModelData(content: ProfileContent, quality: 'high' | 'low' = 'high'): ModelData & { stale: boolean } {
  const deferred = useDeferredValue(content);
  const key = JSON.stringify(deferred);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => computeModelData(deferred, quality), [key, quality]);
  // Validierung immer für den aktuellen (nicht verzögerten) Stand, damit Meldungen sofort erscheinen.
  const liveValidation = useMemo(() => validateProfile(content), [content]);
  return { ...data, validation: liveValidation, stale: deferred !== content };
}
