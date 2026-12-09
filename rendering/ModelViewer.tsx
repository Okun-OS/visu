'use client';
/**
 * Anatomischer Viewer (React Three Fiber).
 *
 * - Orthografische Kamera: keine perspektivische Verzerrung, Maßstab = Zoom (CSS-px pro mm).
 * - Ansichten: Seite, Front, Drauf, frei (Orbit). Kamerawechsel verändert keine Messdaten.
 * - 1:1-Modus: Zoom = kalibrierte px/mm, Zoomen gesperrt.
 */
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraMode } from '@/domain/comparison/comparison';
import type { ReferenceObject } from '@/domain/comparison/references';
import type { Appearance, SkinToneId } from '@/domain/measurement/schema';
import type { ModelMetrics } from '@/domain/model/metrics';
import type { LengthUnit } from '@/domain/units';
import type { ModelMeshes } from './geometry/mesh';
import { boundingBox } from './geometry/measure';
import { AnatomicalModel } from './parts/AnatomicalModel';
import { TemplateModel, TemplateScrotum, type LoadedTemplate } from './parts/TemplateModel';
import { templateFits } from './template/format';
import { Dimensions } from './parts/Dimensions';
import { Scrotum } from './parts/Scrotum';
import { scrotumDimensions } from './geometry/scrotum';
import { LabelLayerContext } from './parts/Label';
import { BasePlane, Lighting, MeasureGrid, ReferenceObject3D, type Bounds } from './parts/Scenery';
import { HandBands } from './parts/HandBands';
import { ModelTransition, prefersReducedMotion } from './parts/ModelTransition';
import { TapeMeasure } from './parts/TapeMeasure';
import { skinTone } from './skin';

export interface ViewerModel {
  key: string;
  meshes: ModelMeshes;
  metrics: ModelMetrics;
  skin: SkinToneId;
  elevationRad: number;
  offset?: [number, number, number];
  tint?: string;
  opacity?: number;
  showDimensions?: boolean;
  /** Nur Längenbeschriftung (z. B. im Vergleich, um Überlappungen zu vermeiden). */
  compactLabels?: boolean;
  /** Erscheinung (Hodensack etc.); ohne Angabe Standardwerte. */
  appearance?: Appearance;
  /** Drehung um die Hochachse (rad), z. B. π für „gegenüber“ oder „Rücken an Rücken“. */
  yaw?: number;
  /** Handbreiten entlang der Mittellinie anzeigen (Veranschaulichung, ANSUR II). */
  handBands?: { breadthMm: number; color: string; format?: (n: number) => string };
  /** Übergänge animieren (Wachsen/Schrumpfen bei Maßänderung, Erscheinen). */
  animate?: boolean;
  /** Maßband seitlich am Modell (side: Seite zur Kamera, −1 bei um 180° gedrehten Modellen). */
  tape?: { label?: string; side?: 1 | -1 };
}

/**
 * Vorlage nur im realistischen Modus, ohne Einfärbung und wenn sie zum Beschneidungsstatus passt (`templateFits`:
 * eine unbeschnittene Vorlage dient auch für „beschnitten“ in der Grundstellung mit zurückgezogener Vorhaut).
 */
export function usesTemplate(template: LoadedTemplate | null | undefined, m: ViewerModel, medical: boolean): boolean {
  if (!template || medical || m.tint) return false;
  return templateFits(template.asset.manifest.variant, m.meshes.profile.model.circumcised);
}

export interface PlacedReference {
  obj: ReferenceObject;
  position: [number, number, number];
  /** Verschieben per Maus/Finger: neue Position (mm, Weltkoordinaten). Ohne Angabe nicht verschiebbar. */
  onMove?: (position: [number, number, number]) => void;
}

/** Referenzobjekt, das sich in der Bildebene verschieben lässt (Kamerasteuerung ist währenddessen pausiert). */
function DraggableReference({ placed, unit }: { placed: PlacedReference; unit: LengthUnit }) {
  const get = useThree((s) => s.get);
  const drag = useRef<{ plane: THREE.Plane; offset: THREE.Vector3 } | null>(null);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const movable = !!placed.onMove;
  const setControls = (enabled: boolean) => {
    const c = get().controls as unknown as { enabled: boolean } | null;
    if (c) c.enabled = enabled;
  };
  return (
    <group
      position={placed.position}
      onPointerOver={movable ? () => (document.body.style.cursor = 'grab') : undefined}
      onPointerOut={movable ? () => (document.body.style.cursor = '') : undefined}
      onPointerDown={
        movable
          ? (e) => {
              e.stopPropagation();
              (e.target as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(e.pointerId);
              const cam = get().camera;
              const normal = cam.getWorldDirection(new THREE.Vector3());
              const origin = new THREE.Vector3(...placed.position);
              const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
              if (!e.ray.intersectPlane(plane, hit)) return;
              drag.current = { plane, offset: origin.clone().sub(hit) };
              setControls(false);
              document.body.style.cursor = 'grabbing';
            }
          : undefined
      }
      onPointerMove={
        movable
          ? (e) => {
              if (!drag.current) return;
              e.stopPropagation();
              if (!e.ray.intersectPlane(drag.current.plane, hit)) return;
              const p = hit.clone().add(drag.current.offset);
              placed.onMove!([p.x, p.y, p.z]);
            }
          : undefined
      }
      onPointerUp={
        movable
          ? (e) => {
              if (!drag.current) return;
              e.stopPropagation();
              (e.target as unknown as { releasePointerCapture?: (id: number) => void }).releasePointerCapture?.(e.pointerId);
              drag.current = null;
              setControls(true);
              document.body.style.cursor = 'grab';
            }
          : undefined
      }
    >
      <ReferenceObject3D obj={placed.obj} unit={unit} />
    </group>
  );
}

export interface ModelViewerProps {
  models: ViewerModel[];
  /** Lizenziertes Vorlagenmodell (optional, ADR-0013); ersetzt im realistischen Modus das parametrische Netz. */
  template?: LoadedTemplate | null;
  view: CameraMode;
  medical: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showCenterline: boolean;
  showBasePlane?: boolean;
  unit: LengthUnit;
  /** 1:1-Darstellung mit kalibrierten px/mm (null = Einpassen). */
  oneToOnePxPerMm?: number | null;
  references?: PlacedReference[];
  /** Erhöhen, um die Kamera neu einzupassen. */
  fitToken?: number;
  extra?: ReactNode;
  /** Zusätzliche Hüllbox (z. B. Avatar) für Einpassung und Raster. */
  extraBounds?: Bounds;
  ariaLabel: string;
  /** Umgebungsverdeckung (AO) und Tone-Mapping per Postprocessing (realistischer Modus). */
  highQuality?: boolean;
  /** Ändern erzwingt ein Neu-Einpassen der Kamera, auch nach manuellem Verschieben (z. B. Zoom auf das Becken). */
  refitKey?: string;
  /**
   * Eigener Schlüssel für das automatische Einpassen (sonst aus den Modell-Hüllen). Damit passt z. B. das Verschieben
   * von Personen die Kamera nicht laufend neu ein; „Einpassen“ berücksichtigt trotzdem die aktuelle Hüllbox.
   */
  fitKey?: string;
}

const VIEW_DIR: Record<CameraMode, { pos: THREE.Vector3; up: THREE.Vector3 }> = {
  side: { pos: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) },
  front: { pos: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) },
  top: { pos: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, -1) },
  free: { pos: new THREE.Vector3(0.75, 0.45, 0.9).normalize(), up: new THREE.Vector3(0, 1, 0) },
};

function transformedBounds(models: ViewerModel[], refs: PlacedReference[], extra?: Bounds): Bounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const v = new THREE.Vector3();
  const add = (x: number, y: number, z: number) => {
    min[0] = Math.min(min[0], x);
    min[1] = Math.min(min[1], y);
    min[2] = Math.min(min[2], z);
    max[0] = Math.max(max[0], x);
    max[1] = Math.max(max[1], y);
    max[2] = Math.max(max[2], z);
  };
  for (const m of models) {
    const bb = boundingBox(m.meshes.body.positions);
    const yaw = new THREE.Matrix4().makeRotationY(m.yaw ?? 0);
    const rot = new THREE.Matrix4().makeRotationZ(m.elevationRad).premultiply(yaw);
    const off = m.offset ?? [0, 0, 0];
    const addLocal = (x: number, y: number, z: number) => {
      v.set(x, y, z).applyMatrix4(yaw);
      add(v.x + off[0], v.y + off[1], v.z + off[2]);
    };
    for (const x of [bb.min[0], bb.max[0]])
      for (const y of [bb.min[1], bb.max[1]])
        for (const z of [bb.min[2], bb.max[2]]) {
          v.set(x, y, z).applyMatrix4(rot);
          add(v.x + off[0], v.y + off[1], v.z + off[2]);
        }
    addLocal(-m.metrics.hiddenLengthMm, 0, 0);
    if (!!m.appearance && m.appearance.showScrotum !== false && !m.tint) {
      const d = scrotumDimensions({
        baseCircumferenceMm: m.metrics.crossSections[0]!.circumferenceMm,
        scale: m.appearance?.scrotumScale ?? 1,
        hang: m.appearance?.scrotumHang ?? 0.4,
      });
      addLocal(d.center[0] - d.depth / 2, d.center[1] - d.height * 0.65, -d.width / 2);
      addLocal(d.center[0] + d.depth / 2, d.center[1] + d.height / 2, d.width / 2);
    }
  }
  for (const r of refs) {
    const d = r.obj.dimensionsMm;
    const half = Math.max(d[1] ?? d[0]!, d[0]!) / 2;
    add(r.position[0], r.position[1] - half, r.position[2] - half);
    add(r.position[0] + d[0]!, r.position[1] + half, r.position[2] + half);
  }
  if (extra) {
    add(...extra.min);
    add(...extra.max);
  }
  if (!Number.isFinite(min[0])) return { min: [-50, -50, -50], max: [50, 50, 50] };
  return { min, max };
}

function CameraRig({ view, bounds, oneToOne, fitToken, fitKey, refitKey }: { view: CameraMode; bounds: Bounds; oneToOne: number | null; fitToken: number; fitKey: string; refitKey: string }) {
  // Kamera und Controls werden innerhalb der Effekte über `get()` gelesen und dort verändert
  // (Three.js-Objekte sind veränderlich; React-State bleibt unberührt).
  const get = useThree((s) => s.get);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const controls = useThree((s) => s.controls);
  const userMoved = useRef(false);
  const prevView = useRef<CameraMode | null>(null);
  // Sanfte Kamerafahrt zwischen alter und neuer Einpassung (nicht beim ersten Einpassen, nicht im 1:1-Modus)
  const flight = useRef<{ start: number; from: CamPose; to: CamPose } | null>(null);
  const fitted = useRef(false);
  const prevRefit = useRef(refitKey);
  const prevToken = useRef(fitToken);

  useEffect(() => {
    const c = get().controls as unknown as OrbitControlsImpl | null;
    if (!c) return;
    const onStart = () => {
      userMoved.current = true;
      flight.current = null;
    };
    c.addEventListener('start', onStart);
    return () => c.removeEventListener('start', onStart);
  }, [controls, get]);

  useEffect(() => {
    const viewChanged = prevView.current !== view;
    prevView.current = view;
    // Ausdrücklich angefordertes Einpassen (Knopf „Einpassen“, Zoom-Wechsel) gilt auch nach manuellem Verschieben
    const forced = prevRefit.current !== refitKey || prevToken.current !== fitToken;
    prevRefit.current = refitKey;
    prevToken.current = fitToken;
    if (!viewChanged && !forced && userMoved.current && !oneToOne) return;
    userMoved.current = false;
    const state = get();
    const cam = state.camera as THREE.OrthographicCamera;
    const ctl = state.controls as unknown as OrbitControlsImpl | null;
    const from = camPose(cam, ctl);
    fitCamera(cam, ctl, view, bounds, width, height, oneToOne);
    if (fitted.current && !oneToOne && !prefersReducedMotion()) {
      flight.current = { start: performance.now(), from, to: camPose(cam, ctl) };
      applyPose(cam, ctl, from);
    }
    fitted.current = true;
    state.invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, fitKey, width, height, oneToOne, fitToken, refitKey, controls, get]);

  useFrame((state) => {
    const f = flight.current;
    if (!f) return;
    const t = Math.min(1, (performance.now() - f.start) / 550);
    const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    applyPose(state.camera as THREE.OrthographicCamera, state.controls as unknown as OrbitControlsImpl | null, lerpPose(f.from, f.to, k));
    if (t >= 1) flight.current = null;
    state.invalidate();
  });
  return null;
}

interface CamPose {
  target: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  up: THREE.Vector3;
  zoom: number;
}

function camPose(cam: THREE.OrthographicCamera, controls: OrbitControlsImpl | null): CamPose {
  const target = controls ? controls.target.clone() : new THREE.Vector3();
  const off = cam.position.clone().sub(target);
  const dist = off.length() || 1;
  return { target, dir: off.divideScalar(dist), dist, up: cam.up.clone(), zoom: cam.zoom };
}

function lerpPose(a: CamPose, b: CamPose, k: number): CamPose {
  const dir = a.dir.clone().lerp(b.dir, k);
  if (dir.lengthSq() < 1e-8) dir.copy(b.dir);
  const up = a.up.clone().lerp(b.up, k);
  if (up.lengthSq() < 1e-8) up.copy(b.up);
  return {
    target: a.target.clone().lerp(b.target, k),
    dir: dir.normalize(),
    dist: a.dist + (b.dist - a.dist) * k,
    up: up.normalize(),
    // Zoom logarithmisch interpolieren (gleichmäßiger Eindruck)
    zoom: Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * k),
  };
}

function applyPose(cam: THREE.OrthographicCamera, controls: OrbitControlsImpl | null, p: CamPose): void {
  cam.up.copy(p.up);
  cam.position.copy(p.target).addScaledVector(p.dir, p.dist);
  cam.lookAt(p.target);
  cam.zoom = p.zoom;
  cam.updateProjectionMatrix();
  if (controls) {
    controls.target.copy(p.target);
    controls.update();
  }
}

/** Positioniert die orthografische Kamera für eine Ansicht und passt den Zoom ein (oder setzt 1:1). */
function fitCamera(
  cam: THREE.OrthographicCamera,
  controls: OrbitControlsImpl | null,
  view: CameraMode,
  bounds: Bounds,
  width: number,
  height: number,
  oneToOne: number | null,
): void {
  const center = new THREE.Vector3((bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2);
  const dir = VIEW_DIR[view];
  cam.up.copy(dir.up);
  // Orthografisch: Abstand beeinflusst den Maßstab nicht; groß genug für ganze Personen nebeneinander.
  cam.position.copy(center).addScaledVector(dir.pos, 8000);
  cam.near = 1;
  cam.far = 20000;
  cam.lookAt(center);
  // Exakte Einpassung: Ecken der Hüllbox auf die Bildschirmachsen projizieren.
  const right = new THREE.Vector3().crossVectors(dir.up, dir.pos).normalize();
  const up = new THREE.Vector3().crossVectors(dir.pos, right).normalize();
  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity;
  const corner = new THREE.Vector3();
  for (const x of [bounds.min[0], bounds.max[0]])
    for (const y of [bounds.min[1], bounds.max[1]])
      for (const z of [bounds.min[2], bounds.max[2]]) {
        corner.set(x, y, z).sub(center);
        const r = corner.dot(right);
        const u = corner.dot(up);
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
      }
  const w = 2 * Math.max(Math.abs(minR), Math.abs(maxR));
  const h = 2 * Math.max(Math.abs(minU), Math.abs(maxU));
  const fit = Math.min(width / Math.max(w + 90, 1), height / Math.max(h + 90, 1));
  // Untergrenze klein genug für bis zu zwölf Personen nebeneinander
  cam.zoom = oneToOne ?? Math.max(0.04, fit);
  cam.updateProjectionMatrix();
  if (controls) {
    controls.target.copy(center);
    controls.update();
  }
}

class GLErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function ModelViewer(props: ModelViewerProps & { fallback: ReactNode }) {
  const { models, view, medical, showGrid, showDimensions, showCenterline, unit, references = [], fitToken = 0, extra, ariaLabel, fallback } = props;
  const oneToOne = props.oneToOnePxPerMm ?? null;
  const extraBounds = props.extraBounds;
  const bounds = useMemo(() => transformedBounds(models, references, extraBounds), [models, references, extraBounds]);
  // Neu einpassen nur, wenn sich Modelle oder die Auswahl der Gegenstände ändern – nicht beim Verschieben.
  const modelBounds = useMemo(() => transformedBounds(models, [], extraBounds), [models, extraBounds]);
  const fitKey =
    props.fitKey !== undefined
      ? props.fitKey + '|' + references.map((r) => r.obj.id).join(',')
      : modelBounds.min.map((x) => Math.round(x)).join(',') + '|' + modelBounds.max.map((x) => Math.round(x)).join(',') + '|' + references.map((r) => r.obj.id).join(',');
  const baseRadius = useMemo(
    () => Math.max(30, ...models.map((m) => Math.max(...m.metrics.crossSections.map((c) => Math.max(c.widthMm, c.heightMm))) * 1.2)),
    [models],
  );

  const labelLayer = useRef<HTMLDivElement>(null);

  return (
    <GLErrorBoundary fallback={fallback}>
      <div ref={labelLayer} className="label-layer" />
      <Canvas
        orthographic
        // Nur bei Änderungen rendern (Kamera, Props, Größe) – spart Rechenzeit und Akku.
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
        camera={{ position: [0, 0, 8000], zoom: 2, near: 1, far: 20000 }}
        aria-label={ariaLabel}
        role="img"
        style={{ position: 'absolute', inset: 0 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }}
      >
        <LabelLayerContext.Provider value={labelLayer}>
        <Lighting medical={medical} />
        {showGrid && <MeasureGrid view={view} bounds={bounds} unit={unit} />}
        {models.map((m) => (
          <group key={m.key} position={m.offset ?? [0, 0, 0]} rotation={[0, m.yaw ?? 0, 0]}>
            {props.showBasePlane !== false && (
              <group rotation={[0, 0, m.elevationRad]}>
                <BasePlane radius={baseRadius} medical={medical || !!m.tint} skinColor={skinTone(m.skin).body} />
              </group>
            )}
            {!!m.appearance && m.appearance.showScrotum !== false && !m.tint &&
              (usesTemplate(props.template, m, medical) && props.template!.asset.scrotum ? (
                <TemplateScrotum
                  template={props.template!}
                  profile={m.meshes.profile}
                  skin={m.skin}
                  scale={m.appearance.scrotumScale ?? 1}
                  hang={m.appearance.scrotumHang ?? 0.4}
                />
              ) : (
                <Scrotum
                  appearance={m.appearance ?? { skinTone: m.skin, bodyHair: 'none' }}
                  baseCircumferenceMm={m.metrics.crossSections[0]!.circumferenceMm}
                  medical={medical}
                />
              ))}
            <ModelTransition
              length={m.metrics.visibleArcLengthMm}
              girth={m.metrics.crossSections[1]?.circumferenceMm ?? m.metrics.crossSections[0]!.circumferenceMm}
              elevation={m.elevationRad}
              enabled={!!m.animate}
            >
              {usesTemplate(props.template, m, medical) ? (
                <TemplateModel
                  template={props.template!}
                  profile={m.meshes.profile}
                  skin={m.skin}
                  veins={m.appearance?.veinProminence ?? 0.5}
                  {...(m.opacity !== undefined ? { opacity: m.opacity } : {})}
                />
              ) : (
                <AnatomicalModel meshes={m.meshes} skin={m.skin} medical={medical} veins={m.appearance?.veinProminence ?? 0.5} glansTone={m.appearance?.glansTone ?? 0} {...(m.tint ? { tint: m.tint } : {})} {...(m.opacity !== undefined ? { opacity: m.opacity } : {})} />
              )}
              {showDimensions && m.showDimensions !== false && (
                <Dimensions meshes={m.meshes} metrics={m.metrics} unit={unit} view={view} showCenterline={showCenterline} compact={!!m.compactLabels} />
              )}
              {m.handBands && <HandBands profile={m.meshes.profile} breadthMm={m.handBands.breadthMm} color={m.handBands.color} {...(m.handBands.format ? { format: m.handBands.format } : {})} />}
              {m.tape && <TapeMeasure profile={m.meshes.profile} unit={unit} side={m.tape.side ?? 1} {...(m.tape.label ? { label: m.tape.label } : {})} />}
            </ModelTransition>
          </group>
        ))}
        {references.map((r) => (
          <DraggableReference key={r.obj.id} placed={r} unit={unit} />
        ))}
        {extra}
        <OrbitControls
          makeDefault
          enableRotate={view === 'free'}
          enableZoom={!oneToOne}
          enablePan
          enableDamping={false}
          zoomToCursor
          mouseButtons={{ LEFT: view === 'free' ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        />
        <CameraRig view={view} bounds={bounds} oneToOne={oneToOne} fitToken={fitToken} fitKey={fitKey} refitKey={props.refitKey ?? ''} />
        {props.highQuality && !medical && (
          <EffectComposer multisampling={4}>
            {/* Kontaktschatten in Furchen und Übergängen; Radius in mm (Weltmaßstab) */}
            <N8AO aoRadius={14} distanceFalloff={1.2} intensity={2.4} quality="medium" halfRes={false} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
        </LabelLayerContext.Provider>
      </Canvas>
    </GLErrorBoundary>
  );
}
