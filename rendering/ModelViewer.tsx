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
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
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
import { perspectiveDistance } from '@/domain/comparison/choreography';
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
  /**
   * Lage je Bild (Animation, z. B. ein Modell, das mit dem gehenden Körper mitgeht): wird in `useFrame` gelesen und
   * ersetzt `offset`/`yaw`, solange der Wert gesetzt ist. Der Schreiber sollte `useFrame(…, -1)` verwenden.
   */
  transformRef?: RefObject<ModelTransform | null>;
}

/** Lage eines Modells je Bild: Position (mm), Drehung (Quaternion `[x, y, z, w]`), gleichmäßiger Maßstab, Sichtbarkeit. */
export interface ModelTransform {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: number;
  visible: boolean;
}

/**
 * Kamera-Einstellung einer Animation (z. B. Kapitel einer Show). Die Kamera fliegt sanft dorthin und nach dem Ende
 * zurück zur eingepassten Ansicht.
 * - `ortho`: orthografisch (maßstäblich) aus Richtung `dir` auf `center`, eingepasst auf `width` × `height` (mm).
 * - `eye`: perspektivisch aus einem Augpunkt (Ego-Perspektive), Öffnungswinkel `fovDeg` (senkrecht).
 */
export type CameraShot =
  | { kind: 'ortho'; key: string; center: [number, number, number]; dir: [number, number, number]; up?: [number, number, number]; width: number; height: number; durationMs?: number }
  | { kind: 'eye'; key: string; eye: [number, number, number]; target: [number, number, number]; fovDeg: number; durationMs?: number };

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

/**
 * Lage eines Modells: statisch über `offset`/`yaw` oder – mit `transformRef` – je Bild aus der Animation
 * (Position, Drehung, Maßstab, Sichtbarkeit). Ohne gesetzten Wert gilt die statische Lage.
 */
function ModelPlacement({ model, children }: { model: ViewerModel; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const tr = model.transformRef;
  const off = model.offset;
  const yaw = model.yaw ?? 0;
  useFrame(() => {
    const g = ref.current;
    if (!g || !tr) return;
    const t = tr.current;
    if (!t) {
      g.position.set(off?.[0] ?? 0, off?.[1] ?? 0, off?.[2] ?? 0);
      g.quaternion.setFromAxisAngle(Y_AXIS, yaw);
      g.scale.setScalar(1);
      g.visible = true;
      return;
    }
    g.position.set(t.position[0], t.position[1], t.position[2]);
    g.quaternion.set(t.quaternion[0], t.quaternion[1], t.quaternion[2], t.quaternion[3]);
    g.scale.setScalar(t.scale);
    g.visible = t.visible;
  });
  if (tr) return <group ref={ref}>{children}</group>;
  return (
    <group position={off ?? [0, 0, 0]} rotation={[0, yaw, 0]}>
      {children}
    </group>
  );
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Kamerasteuerung, fest an die orthografische Messkamera gebunden (bleibt beim Wechsel in die perspektivische
 * Ego-Ansicht bestehen und ist währenddessen ausgeschaltet).
 */
function Controls({ view, oneToOne, enabled }: { view: CameraMode; oneToOne: boolean; enabled: boolean }) {
  const get = useThree((s) => s.get);
  const [camera] = useState(() => get().camera);
  return (
    <OrbitControls
      makeDefault
      camera={camera}
      enabled={enabled}
      enableRotate={view === 'free'}
      enableZoom={!oneToOne}
      enablePan
      enableDamping={false}
      zoomToCursor
      mouseButtons={{ LEFT: view === 'free' ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
    />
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
  /** Kamera-Einstellung einer Animation (überschreibt das Einpassen, solange gesetzt). */
  cameraShot?: CameraShot | null;
  /** Drehteller: Kamera kreist langsam um die Hochachse (rad/s; 0 = aus). */
  orbitSpeed?: number;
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

interface CameraRigProps {
  view: CameraMode;
  bounds: Bounds;
  oneToOne: number | null;
  fitToken: number;
  fitKey: string;
  refitKey: string;
  shot: CameraShot | null;
  orbitSpeed: number;
  /** Kamerasteuerung (Maus/Finger) erlauben – aus während der perspektivischen Ego-Ansicht. */
  onControlsEnabled: (enabled: boolean) => void;
  /** Perspektivische Kamera aktiv (z. B. Postprocessing aus). */
  onPerspective: (active: boolean) => void;
}

interface Flight {
  start: number;
  duration: number;
  from: CamPose;
  to: CamPose;
}

interface EyeFlight {
  start: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromLook: THREE.Vector3;
  toLook: THREE.Vector3;
  fromUp: THREE.Vector3;
  toUp: THREE.Vector3;
  /** Rückflug: am Ende zurück zur orthografischen Kamera mit dieser Einstellung. */
  exitTo: CamPose | null;
}

const smoothFlight = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const UP = new THREE.Vector3(0, 1, 0);

function CameraRig({ view, bounds, oneToOne, fitToken, fitKey, refitKey, shot, orbitSpeed, onControlsEnabled, onPerspective }: CameraRigProps) {
  // Kamera und Controls werden innerhalb der Effekte über `get()` gelesen und dort verändert
  // (Three.js-Objekte sind veränderlich; React-State bleibt unberührt).
  const get = useThree((s) => s.get);
  const set = useThree((s) => s.set);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const controls = useThree((s) => s.controls);
  const userMoved = useRef(false);
  const prevView = useRef<CameraMode | null>(null);
  // Sanfte Kamerafahrt zwischen alter und neuer Einpassung (nicht beim ersten Einpassen, nicht im 1:1-Modus)
  const flight = useRef<Flight | null>(null);
  const fitted = useRef(false);
  const prevRefit = useRef(refitKey);
  const prevToken = useRef(fitToken);
  // Orthografische Hauptkamera (Messkamera) und perspektivische Kamera der Ego-Ansicht
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  // Beim ersten Aufruf (Einpassen nach dem Einhängen) ist die Standardkamera die orthografische
  const orthoCam = () => (orthoRef.current ??= get().camera as THREE.OrthographicCamera);
  const perspCam = () => (perspRef.current ??= new THREE.PerspectiveCamera(50, 1, 40, 120000));
  const eye = useRef<{ active: boolean; flight: EyeFlight | null; look: THREE.Vector3 }>({ active: false, flight: null, look: new THREE.Vector3() });
  const prevShotKey = useRef<string | null>(null);
  const prevOrbit = useRef(0);
  const controlsOf = () => get().controls as unknown as OrbitControlsImpl | null;

  /** Ziel der orthografischen Kamera: Einstellung der Szene oder eingepasste Ansicht. */
  const orthoTarget = (s: CameraShot | null): CamPose =>
    s && s.kind === 'ortho' ? shotPose(s, width, height) : fitPose(view, bounds, width, height, oneToOne);

  const flyOrtho = (to: CamPose, duration: number) => {
    const ctl = controlsOf();
    if (prefersReducedMotion() || !fitted.current) {
      applyPose(orthoCam(), ctl, to);
      flight.current = null;
    } else flight.current = { start: performance.now(), duration, from: camPose(orthoCam(), ctl), to };
    fitted.current = true;
    get().invalidate();
  };

  /** Perspektivische Kamera mit demselben Bildausschnitt wie die orthografische (für einen nahtlosen Wechsel). */
  const perspFromOrtho = (p: CamPose, fovDeg: number) => {
    const visible = (orthoCam().top - orthoCam().bottom) / p.zoom;
    const d = perspectiveDistance(visible, fovDeg);
    return { pos: p.target.clone().addScaledVector(p.dir, d), look: p.target.clone(), up: p.up.clone() };
  };

  const enterEye = (s: Extract<CameraShot, { kind: 'eye' }>) => {
    flight.current = null;
    perspCam().fov = s.fovDeg;
    perspCam().aspect = width / Math.max(1, height);
    perspCam().updateProjectionMatrix();
    const from = eye.current.active
      ? { pos: perspCam().position.clone(), look: eye.current.look.clone(), up: perspCam().up.clone() }
      : perspFromOrtho(camPose(orthoCam(), controlsOf()), s.fovDeg);
    perspCam().position.copy(from.pos);
    perspCam().up.copy(from.up);
    perspCam().lookAt(from.look);
    eye.current.look.copy(from.look);
    if (!eye.current.active) {
      eye.current.active = true;
      onControlsEnabled(false);
      onPerspective(true);
      set({ camera: perspCam() });
    }
    eye.current.flight = {
      start: performance.now(),
      duration: prefersReducedMotion() ? 0 : (s.durationMs ?? 2200),
      fromPos: from.pos,
      toPos: new THREE.Vector3(...s.eye),
      fromLook: from.look,
      toLook: new THREE.Vector3(...s.target),
      fromUp: from.up,
      toUp: UP.clone(),
      exitTo: null,
    };
    get().invalidate();
  };

  const exitEye = (to: CamPose) => {
    const back = perspFromOrtho(to, perspCam().fov);
    eye.current.flight = {
      start: performance.now(),
      duration: prefersReducedMotion() ? 0 : 1700,
      fromPos: perspCam().position.clone(),
      toPos: back.pos,
      fromLook: eye.current.look.clone(),
      toLook: back.look,
      fromUp: perspCam().up.clone(),
      toUp: back.up,
      exitTo: to,
    };
    get().invalidate();
  };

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

  // Einstellung einer Animation (Kapitel, Ego-Perspektive) und Rückkehr zur eingepassten Ansicht
  const shotKey = shot ? `${shot.kind}:${shot.key}` : null;
  useEffect(() => {
    if (prevShotKey.current === shotKey) return;
    const had = prevShotKey.current !== null;
    prevShotKey.current = shotKey;
    if (shot && shot.kind === 'eye') {
      enterEye(shot);
      return;
    }
    if (!shot && !had) return;
    // Zurück (oder zu einer orthografischen Einstellung): zuerst aus der Ego-Ansicht herausfliegen
    const to = orthoTarget(shot);
    if (!shot) userMoved.current = false;
    if (eye.current.active) exitEye(to);
    else flyOrtho(to, shot?.durationMs ?? 1100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey]);

  // Drehteller aus: zurück zur Ansicht
  useEffect(() => {
    const was = prevOrbit.current;
    prevOrbit.current = orbitSpeed;
    if (was && !orbitSpeed && !eye.current.active) flyOrtho(orthoTarget(shot), 1100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbitSpeed]);

  useEffect(() => {
    const viewChanged = prevView.current !== view;
    prevView.current = view;
    // Ausdrücklich angefordertes Einpassen (Knopf „Einpassen“, Zoom-Wechsel) gilt auch nach manuellem Verschieben
    const forced = prevRefit.current !== refitKey || prevToken.current !== fitToken;
    prevRefit.current = refitKey;
    prevToken.current = fitToken;
    // Während einer Kamera-Einstellung (Animation) kein Einpassen – danach geht es ohnehin zurück zur Ansicht
    if (shot || eye.current.active) return;
    if (!viewChanged && !forced && userMoved.current && !oneToOne) return;
    userMoved.current = false;
    const state = get();
    const ctl = state.controls as unknown as OrbitControlsImpl | null;
    const from = camPose(orthoCam(), ctl);
    fitCamera(orthoCam(), ctl, view, bounds, width, height, oneToOne);
    if (fitted.current && !oneToOne && !prefersReducedMotion()) {
      flight.current = { start: performance.now(), duration: 550, from, to: camPose(orthoCam(), ctl) };
      applyPose(orthoCam(), ctl, from);
    }
    fitted.current = true;
    state.invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, fitKey, width, height, oneToOne, fitToken, refitKey, controls, get]);

  useFrame((state, delta) => {
    const ef = eye.current.flight;
    if (ef) {
      const t = ef.duration > 0 ? Math.min(1, (performance.now() - ef.start) / ef.duration) : 1;
      const k = smoothFlight(t);
      perspCam().position.lerpVectors(ef.fromPos, ef.toPos, k);
      eye.current.look.lerpVectors(ef.fromLook, ef.toLook, k);
      perspCam().up.lerpVectors(ef.fromUp, ef.toUp, k);
      if (perspCam().up.lengthSq() < 1e-8) perspCam().up.copy(ef.toUp);
      perspCam().up.normalize();
      perspCam().lookAt(eye.current.look);
      perspCam().aspect = state.size.width / Math.max(1, state.size.height);
      perspCam().updateProjectionMatrix();
      if (t >= 1) {
        eye.current.flight = null;
        if (ef.exitTo) {
          // Zurück zur Messkamera (orthografisch) mit genau der Zielansicht
          applyPose(orthoCam(), controlsOf(), ef.exitTo);
          eye.current.active = false;
          set({ camera: orthoCam() });
          onControlsEnabled(true);
          onPerspective(false);
        }
      }
      state.invalidate();
      return;
    }
    if (eye.current.active) return;
    const f = flight.current;
    if (f) {
      const t = Math.min(1, (performance.now() - f.start) / f.duration);
      applyPose(orthoCam(), state.controls as unknown as OrbitControlsImpl | null, lerpPose(f.from, f.to, smoothFlight(t)));
      if (t >= 1) flight.current = null;
      state.invalidate();
      return;
    }
    if (orbitSpeed) {
      // Drehteller: Kamera (samt Oben-Richtung) um die Hochachse durch das Ziel drehen
      const ctl = state.controls as unknown as OrbitControlsImpl | null;
      const target = ctl ? ctl.target : new THREE.Vector3();
      const a = orbitSpeed * Math.min(0.1, delta);
      const off = orthoCam().position.clone().sub(target).applyAxisAngle(UP, a);
      orthoCam().position.copy(target).add(off);
      orthoCam().up.applyAxisAngle(UP, a);
      orthoCam().lookAt(target);
      ctl?.update();
      state.invalidate();
    }
  });
  return null;
}

/** Bildausschnitt einer orthografischen Einstellung. */
function shotPose(s: Extract<CameraShot, { kind: 'ortho' }>, width: number, height: number): CamPose {
  const dir = new THREE.Vector3(...s.dir).normalize();
  const up = new THREE.Vector3(...(s.up ?? [0, 1, 0]));
  // Oben-Richtung senkrecht zur Blickrichtung
  up.addScaledVector(dir, -up.dot(dir));
  if (up.lengthSq() < 1e-8) up.set(0, 0, -1);
  up.normalize();
  const zoom = Math.max(0.04, Math.min(width / Math.max(s.width + 90, 1), height / Math.max(s.height + 90, 1)));
  return { target: new THREE.Vector3(...s.center), dir, dist: 8000, up, zoom };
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

/** Eingepasste Einstellung der orthografischen Kamera für eine Ansicht (oder 1:1-Maßstab). */
function fitPose(view: CameraMode, bounds: Bounds, width: number, height: number, oneToOne: number | null): CamPose {
  const center = new THREE.Vector3((bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2);
  const dir = VIEW_DIR[view];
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
  // Orthografisch: Abstand beeinflusst den Maßstab nicht; groß genug für ganze Personen nebeneinander.
  // Untergrenze des Zooms klein genug für bis zu zwölf Personen nebeneinander
  return { target: center, dir: dir.pos.clone(), dist: 8000, up: dir.up.clone(), zoom: oneToOne ?? Math.max(0.04, fit) };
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
  cam.near = 1;
  cam.far = 20000;
  applyPose(cam, controls, fitPose(view, bounds, width, height, oneToOne));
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
  // Ego-Perspektive: Kamerasteuerung aus, Postprocessing aus (perspektivische Kamera)
  const [controlsEnabled, setControlsEnabled] = useState(true);
  const [perspective, setPerspective] = useState(false);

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
          <ModelPlacement key={m.key} model={m}>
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
          </ModelPlacement>
        ))}
        {references.map((r) => (
          <DraggableReference key={r.obj.id} placed={r} unit={unit} />
        ))}
        {extra}
        <Controls view={view} oneToOne={!!oneToOne} enabled={controlsEnabled} />
        <CameraRig
          view={view}
          bounds={bounds}
          oneToOne={oneToOne}
          fitToken={fitToken}
          fitKey={fitKey}
          refitKey={props.refitKey ?? ''}
          shot={props.cameraShot ?? null}
          orbitSpeed={props.orbitSpeed ?? 0}
          onControlsEnabled={setControlsEnabled}
          onPerspective={setPerspective}
        />
        {props.highQuality && !medical && !perspective && (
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
