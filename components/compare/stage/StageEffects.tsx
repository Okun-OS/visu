'use client';
/**
 * Bühne des Ganzkörper-Vergleichs: „Sonne & Schatten“ (gerichtetes Licht wandert auf einem Bogen, weiche Schatten
 * auf Boden und Rückwand; bei Software-Darstellung steht die Sonne still) und „Höhenlinien“ (waagerechte Linien über
 * die ganze Reihe auf Augen-, Schulter-, Hüft- und Schritthöhe jeder Person, in ihrer Farbe, beschriftet).
 * Reine Darstellung, Höhen exakt aus den angepassten Körpern.
 */
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { easeInOutSine, pingPong } from '@/domain/animation/timeline';
import type { CameraMode } from '@/domain/comparison/comparison';
import { formatLength, type LengthUnit } from '@/domain/units';
import { Label } from '@/rendering/parts/Label';
import type { Bounds } from '@/rendering/parts/Scenery';
import { useT } from '@/i18n';
import { useCompareAnim } from '@/state/compareAnim';
import { estimateLabelSize, labelShift, useLabelLevels } from '../useLabelLevels';
import type { StagePerson } from './scenes';

/** Dauer eines Sonnenbogens hin und zurück (s). */
const SUN_PERIOD_S = 28;
const DEG = Math.PI / 180;
/** Studio-Hintergrund bei Sonne & Schatten (neutralgrau). */
const BACKDROP = '#a9aeb8';

function configureShadowCamera(L: THREE.DirectionalLight, half: number) {
  const cam = L.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = 100;
  cam.far = 20000;
  cam.updateProjectionMatrix();
  L.shadow.needsUpdate = true;
}

/** Schattenberechnung ein-/ausschalten (Materialien neu übersetzen). */
function setShadows(gl: THREE.WebGLRenderer, scene: THREE.Scene, on: boolean) {
  gl.shadowMap.enabled = on;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  refreshMaterials(scene);
}

function refreshMaterials(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(m)) for (const x of m) x.needsUpdate = true;
    else if (m) m.needsUpdate = true;
  });
}

/** Software-Darstellung (z. B. SwiftShader) erkennen: dann keine laufende Sonnenbewegung. */
export function isSoftwareRenderer(gl: THREE.WebGLRenderer): boolean {
  try {
    const g = gl.getContext();
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
  } catch {
    return false;
  }
}

/**
 * Richtung zur Sonne: von der Kameraseite (Front: +X, Seite: +Z), um die Hochachse um `az` gedreht, `el` über dem
 * Horizont – so fallen die Schatten nach hinten auf Boden und Rückwand.
 */
export function sunDirection(side: boolean, az: number, el: number): [number, number, number] {
  const bx = side ? 0 : 1;
  const bz = side ? 1 : 0;
  // Drehung um +Y (wie Three.js): x' = x cos + z sin, z' = −x sin + z cos
  const x = bx * Math.cos(az) + bz * Math.sin(az);
  const z = -bx * Math.sin(az) + bz * Math.cos(az);
  return [x * Math.cos(el), Math.sin(el), z * Math.cos(el)];
}

export function SunShadows({ bounds, view }: { bounds: Bounds; view: CameraMode }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const lowEnd = useCompareAnim((s) => s.lowEnd);
  const setFlag = useCompareAnim((s) => s.setFlag);
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useRef<THREE.Object3D>(null);

  useEffect(() => {
    if (isSoftwareRenderer(gl)) setFlag('lowEnd', true);
  }, [gl, setFlag]);
  useEffect(() => {
    setShadows(gl, scene, true);
    invalidate();
    return () => {
      setShadows(gl, scene, false);
      invalidate();
    };
  }, [gl, scene, invalidate]);

  const c: [number, number, number] = [(bounds.min[0] + bounds.max[0]) / 2, 0, (bounds.min[2] + bounds.max[2]) / 2];
  const spanX = bounds.max[0] - bounds.min[0];
  const spanZ = bounds.max[2] - bounds.min[2];
  const half = Math.max(spanX, spanZ, bounds.max[1]) / 2 + 1600;
  const side = view === 'side';
  // Licht von der Kameraseite (Schatten fallen nach hinten auf Boden und Rückwand)
  useFrame((state) => {
    const L = light.current;
    const T = target.current;
    if (!L || !T) return;
    const s = lowEnd ? 0.35 : pingPong(performance.now() / 1000, SUN_PERIOD_S);
    const k = easeInOutSine(s);
    const d = sunDirection(side, (-65 + 130 * k) * DEG, (20 + 40 * Math.sin(Math.PI * k)) * DEG);
    L.position.set(c[0] + d[0] * 9000, d[1] * 9000, c[2] + d[2] * 9000);
    T.position.set(c[0], bounds.max[1] / 3, c[2]);
    T.updateMatrixWorld();
    L.target = T;
    if (!lowEnd) state.invalidate();
  });

  const mapSize = lowEnd ? 512 : 1024;
  // Schattenkamera (orthografisch, mm) über die ganze Szene; Projektionsmatrix ausdrücklich erneuern
  useLayoutEffect(() => {
    const L = light.current;
    if (!L) return;
    configureShadowCamera(L, half);
    invalidate();
  }, [half, invalidate]);
  const floorW = spanX + 3600;
  const floorD = spanZ + 3600;
  const wallH = bounds.max[1] + 600;
  return (
    <>
      <directionalLight
        ref={light}
        castShadow
        intensity={1.15}
        color="#fff1dc"
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.0005}
        shadow-normalBias={3}
        shadow-radius={4}
      />
      <object3D ref={target} />
      {/* Heller Boden und Rückwand (Studio-Hintergrund), damit die Schatten auch im dunklen Thema sichtbar sind */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[c[0], -0.5, c[2]]} receiveShadow>
        <planeGeometry args={[floorW, floorD]} />
        <meshStandardMaterial color={BACKDROP} roughness={1} metalness={0} />
      </mesh>
      {/* Rückwand hinter der Reihe (Frontansicht) bzw. hinter dem Paar (Seitenansicht) */}
      <mesh
        position={side ? [c[0], wallH / 2, bounds.min[2] - 450] : [bounds.min[0] - 450, wallH / 2, c[2]]}
        rotation={side ? [0, 0, 0] : [0, Math.PI / 2, 0]}
        receiveShadow
      >
        <planeGeometry args={[side ? floorW : floorD, wallH]} />
        <meshStandardMaterial color={BACKDROP} roughness={1} metalness={0} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------------------------------- Höhenlinien --

export type HeightLevelId = 'eyes' | 'shoulder' | 'hip' | 'crotch';
export const HEIGHT_LEVELS: readonly HeightLevelId[] = ['eyes', 'shoulder', 'hip', 'crotch'];

/** Höhen (über dem Boden, mit Schuhen/Podest) der vier Linien einer Person. */
export function personLineHeights(sp: StagePerson): { id: HeightLevelId; y: number }[] {
  const lv = (id: string) => sp.p.levels.find((l) => l.id === id)?.y ?? null;
  const rig = sp.kit.rig;
  // Hüfte: Hüftgelenk (Kopf des Oberschenkelknochens)
  const hip = (rig.byName['upperleg.L'].head[1] + rig.byName['upperleg.R'].head[1]) / 2;
  const out: { id: HeightLevelId; y: number }[] = [];
  const add = (id: HeightLevelId, y: number | null) => {
    if (y !== null) out.push({ id, y: y + sp.p.standMm });
  };
  add('eyes', lv('eyes'));
  add('shoulder', lv('shoulder'));
  add('hip', hip);
  add('crotch', lv('crotch'));
  return out;
}

export function HeightLines({ persons, unit, alongZ }: { persons: StagePerson[]; unit: LengthUnit; alongZ: boolean }) {
  const tc = useT().compare;
  const data = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of persons) {
      const r = Math.max(s.p.bb.max[0], s.p.foot.tipX);
      minX = Math.min(minX, s.slot.x + s.p.bb.min[0]);
      maxX = Math.max(maxX, s.slot.x + r);
      minZ = Math.min(minZ, s.slot.z - s.p.foot.halfWidthZ);
      maxZ = Math.max(maxZ, s.slot.z + s.p.foot.halfWidthZ);
    }
    const lines = persons.map((s) => {
      const hs = personLineHeights(s);
      // Linien vor den Körpern (zur Kamera), über die ganze Reihe
      const pts: [number, number, number][] = hs.flatMap((h) =>
        alongZ
          ? ([
              [maxX + 40, h.y, minZ - 260],
              [maxX + 40, h.y, maxZ + 260],
            ] as [number, number, number][])
          : ([
              [minX - 260, h.y, maxZ + 40],
              [maxX + 260, h.y, maxZ + 40],
            ] as [number, number, number][]),
      );
      const labels = hs.map((h) => ({
        key: `${s.p.id}-${h.id}`,
        // Am Körperrand (rechts im Bild), nicht über dem Kopf – weniger Überdeckung mit den Namensschildern
        anchor: (alongZ ? [maxX + 40, h.y, s.slot.z - s.p.foot.halfWidthZ * 0.55] : [s.slot.x, h.y, maxZ + 40]) as [number, number, number],
        lines: [`${tc.heightLevels[h.id]} ${formatLength(h.y, unit)}`],
        color: s.color,
      }));
      return { id: s.p.id, color: s.color, pts, labels };
    });
    const labels = lines.flatMap((l) => l.labels).map((l) => ({ ...l, size: estimateLabelSize(l.lines, 160, false) }));
    return { lines, labels };
  }, [persons, unit, alongZ, tc]);
  const levels = useLabelLevels(
    data.labels.map((l) => l.anchor),
    data.labels.map((l) => l.size),
  );
  return (
    <>
      {data.lines.map((l) => (
        <Line key={l.id} points={l.pts} segments color={l.color} lineWidth={1.6} transparent opacity={0.9} />
      ))}
      {data.labels.map((l, i) => (
        <Label key={l.key} position={l.anchor} testId="height-line-label">
          <div className="dim-label height-line-label" style={{ borderLeftColor: l.color, transform: labelShift(levels[i] ?? 0, l.size) }}>
            {l.lines[0]}
          </div>
        </Label>
      ))}
    </>
  );
}
