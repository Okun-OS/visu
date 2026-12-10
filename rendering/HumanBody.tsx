'use client';
/**
 * Realistischer Körper (MakeHuman hm08, CC0) mit Hauttextur (MakeHuman-Community, CC0; ADR-0015), Augen
 * und optionalem Kopfhaar. Ohne Textur (Laden fehlgeschlagen) prozedurale Haut.
 * Geometrie kommt vollständig aus `fitHuman` (Maße exakt), das Material verändert keine Maße.
 *
 * Posen (ADR-0010 Nachtrag): Mit `pose` oder `poseRef` wird der Körper als `THREE.SkinnedMesh` mit dem Skelett aus
 * `human/rig.ts` gerendert (GPU-Skinning, Normalen mitgeskinnt). Ohne beide Angaben bleibt alles wie bisher (normales
 * Mesh, keine Skinning-Kosten). Konventionen der Pose: siehe `human/rig.ts`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { expandForUV, type FittedHuman } from './human/humanModel';
import { humanRig, renderSkin, type Pose } from './human/rig';
import { pickSkinTexture } from './human/skinTextures';
import { useBodySkinSet, useSkinManifest } from './bodySkinTextures';
import { createSkinMaterial, setBodySkinLandmarks } from './materials/skin';
import { applyPose, bindSkinnedMesh, createHumanSkeleton, HumanSkeletonContext, type HumanSkeleton3D } from './humanSkeleton';

export interface HumanBodyProps {
  human: FittedHuman;
  skinColor: string;
  areolaColor: string;
  hairDensity: number;
  headHair: boolean;
  medical: boolean;
  /** Clipping-Ebenen. */
  clippingPlanes?: THREE.Plane[];
  /** Weicher Körperausschnitt in Körperkoordinaten (mm), z. B. Becken im Studio. */
  crop?: { min: [number, number, number]; max: [number, number, number]; fade: number };
  /** Augen anzeigen (im Ausschnitt nicht nötig). */
  showEyes?: boolean;
  /** Hauttextur verwenden (Standard: ja); sonst prozedurale Haut. */
  textured?: boolean;
  /**
   * Einfärben (z. B. Personen „überlagert“): einfarbig statt Haut, mit `opacity` durchscheinend, ohne Augen.
   * Reine Darstellung – die Geometrie (Maße) bleibt unverändert.
   */
  tint?: string;
  /** Deckkraft mit `tint` (0 … 1, Standard 1). */
  opacity?: number;
  /**
   * Pose (z. B. aus `human/poses.ts`). Mit Angabe – auch `null` (= Ruhe) – wird der Körper geskinnt gerendert;
   * Wechsel der Pose ändern nur die Knochen (kein Neuaufbau).
   */
  pose?: Pose | null;
  /**
   * Pose je Frame ohne React-Neurendern (Animation): wird in `useFrame` gelesen und auf das Skelett übertragen.
   * Schreibt der Aufrufer die Pose ebenfalls in `useFrame`, sollte er eine kleinere Priorität verwenden
   * (z. B. `useFrame(cb, -1)`), sonst erscheint sie ein Bild später. Bei `frameloop="demand"` muss der Aufrufer
   * während der Animation `invalidate()` aufrufen. Hat Vorrang vor `pose`.
   */
  poseRef?: RefObject<Pose | null>;
  /**
   * Inhalte im Koordinatensystem des Körpers (folgen `offset`/`yaw` der Pose). Mit Pose können sie über
   * `useHumanSkeleton()` Knochen folgen – z. B. `<HumanHair/>` folgt dem Kopf.
   */
  children?: ReactNode;
}

let eyeTexture: THREE.Texture | null = null;
function getEyeTexture(): THREE.Texture {
  if (eyeTexture) return eyeTexture;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const sclera = g.createRadialGradient(256, 128, 30, 256, 128, 260);
  sclera.addColorStop(0, '#f6f1ec');
  sclera.addColorStop(0.7, '#ece2da');
  sclera.addColorStop(1, '#d9b9ad');
  g.fillStyle = sclera;
  g.fillRect(0, 0, 512, 256);
  // Iris in Blickrichtung (u = 0,5 → +X)
  const iris = g.createRadialGradient(256, 128, 6, 256, 128, 44);
  iris.addColorStop(0, '#2a1a10');
  iris.addColorStop(0.35, '#5b3b22');
  iris.addColorStop(0.8, '#3f6b4f');
  iris.addColorStop(1, '#1d2a22');
  g.fillStyle = iris;
  g.beginPath();
  g.ellipse(256, 128, 44, 44, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(30,20,10,0.35)';
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 16, 128 + Math.sin(a) * 16);
    g.lineTo(256 + Math.cos(a) * 42, 128 + Math.sin(a) * 42);
    g.stroke();
  }
  g.fillStyle = '#050403';
  g.beginPath();
  g.ellipse(256, 128, 15, 15, 0, 0, Math.PI * 2);
  g.fill();
  eyeTexture = new THREE.CanvasTexture(c);
  eyeTexture.colorSpace = THREE.SRGBColorSpace;
  return eyeTexture;
}

export function HumanBody({
  human,
  skinColor,
  areolaColor,
  hairDensity,
  headHair,
  medical,
  clippingPlanes,
  crop,
  showEyes = true,
  textured = true,
  tint,
  opacity = 1,
  pose,
  poseRef,
  children,
}: HumanBodyProps) {
  // Skelett nur, wenn eine Pose verlangt ist (sonst exakt die bisherige Darstellung ohne Skinning)
  const wantsPose = pose !== undefined || poseRef !== undefined;
  const rig = useMemo(() => (wantsPose ? humanRig(human) : null), [wantsPose, human]);
  const skel = useMemo(() => (rig ? createHumanSkeleton(rig) : null), [rig]);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const uv = expandForUV(human);
    if (uv) {
      // Render-Vertices je (Vertex, UV); Normalen vom ungeteilten Netz → keine sichtbaren Nähte
      g.setAttribute('position', new THREE.BufferAttribute(uv.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(uv.normals, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv.uvs, 2));
      g.setIndex(new THREE.BufferAttribute(uv.indices, 1));
    } else {
      g.setAttribute('position', new THREE.BufferAttribute(human.positions, 3));
      g.setIndex(new THREE.BufferAttribute(human.indices, 1));
      g.computeVertexNormals();
    }
    if (rig) {
      const skin = renderSkin(human, rig);
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skin.skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(skin.skinWeight, 4, true));
    }
    g.computeBoundingSphere();
    return g;
  }, [human, rig]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const useTex = textured && !medical && !!human.uv;
  const manifest = useSkinManifest(useTex);
  const pick = useMemo(() => (manifest ? pickSkinTexture(skinColor, manifest.skins) : null), [manifest, skinColor]);
  const skinSet = useBodySkinSet(pick?.skin ?? null);

  const skinTint = pick?.tint;

  const material = useMemo(() => {
    const textures = useTex && skinSet && skinTint ? { map: skinSet.map, normalMap: skinSet.normalMap, tint: skinTint } : undefined;
    const see = opacity < 1;
    const m: THREE.Material = tint
      ? new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, transparent: see, opacity, depthWrite: !see })
      : medical
        ? new THREE.MeshStandardMaterial({ color: '#b9c4d2', roughness: 0.8 })
        : createSkinMaterial({ mode: 'body', color: skinColor, accent: areolaColor, hairDensity, headHair, sss: 0.55, ...(crop ? { crop } : {}), ...(textures ? { textures } : {}) });
    m.clippingPlanes = clippingPlanes ?? null;
    m.clipShadows = true;
    return m;
  }, [medical, skinColor, areolaColor, hairDensity, headHair, clippingPlanes, crop, useTex, skinSet, skinTint, tint, opacity]);
  useEffect(() => () => material.dispose(), [material]);

  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    if (tint) return;
    // Kopfgeometrie für den Haaransatz bestimmen
    const p = human.positions;
    const eyeY = (human.landmarks.eyes[0]!.center[1] + human.landmarks.eyes[1]!.center[1]) / 2;
    let front = -Infinity;
    let back = Infinity;
    for (let i = 0; i < human.renderVertexCount; i++) {
      if (p[i * 3 + 1]! > eyeY + 20) {
        front = Math.max(front, p[i * 3]!);
        back = Math.min(back, p[i * 3]!);
      }
    }
    setBodySkinLandmarks(material, {
      nippleL: human.landmarks.nippleL,
      nippleR: human.landmarks.nippleR,
      eyeY,
      headFrontX: front,
      headBackX: back,
      crotchY: human.landmarks.crotch[1],
      heightMm: human.achieved.heightMm,
    });
    invalidate();
  }, [material, human, invalidate, tint]);

  const eyeMaterial = useMemo(
    () => new THREE.MeshPhysicalMaterial({ map: medical ? null : getEyeTexture(), color: medical ? '#d8dee6' : '#ffffff', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    [medical],
  );
  useEffect(() => () => eyeMaterial.dispose(), [eyeMaterial]);

  const eyes = showEyes && !tint;
  if (skel) {
    return (
      <SkinnedHuman human={human} skel={skel} geometry={geometry} material={material} eyeMaterial={eyeMaterial} showEyes={eyes} pose={pose ?? null} poseRef={poseRef}>
        {children}
      </SkinnedHuman>
    );
  }
  return (
    <group>
      <mesh geometry={geometry} material={material} castShadow receiveShadow />
      {eyes && human.landmarks.eyes.map((e, i) => (
        <mesh key={i} position={e.center} material={eyeMaterial}>
          <sphereGeometry args={[e.radius * 0.86, 40, 28]} />
        </mesh>
      ))}
      {children}
    </group>
  );
}

/**
 * Geskinnter Körper: SkinnedMesh mit Skelett (Wurzelknochen als Kind des Meshes), Augen am Kopfknochen,
 * Lage des ganzen Körpers (`offset`, `yaw`) über die Gruppe `poseRoot`.
 */
function SkinnedHuman({
  human,
  skel,
  geometry,
  material,
  eyeMaterial,
  showEyes,
  pose,
  poseRef,
  children,
}: {
  human: FittedHuman;
  skel: HumanSkeleton3D;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  eyeMaterial: THREE.Material;
  showEyes: boolean;
  pose: Pose | null;
  poseRef: RefObject<Pose | null> | undefined;
  children?: ReactNode;
}) {
  const poseRoot = useRef<THREE.Group>(null);
  const invalidate = useThree((st) => st.invalidate);
  const mesh = useMemo(() => {
    const m = new THREE.SkinnedMesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    bindSkinnedMesh(m, skel);
    return m;
  }, [geometry, material, skel]);
  // Knochenbaum unter das Mesh hängen (vor dem ersten Bild; bei Neuaufbau wandert er samt Augen ins neue Mesh)
  useLayoutEffect(() => {
    mesh.add(skel.root);
    invalidate();
    return () => {
      mesh.remove(skel.root);
    };
  }, [mesh, skel, invalidate]);

  // Augen hängen starr am Kopfknochen (Ruhelage relativ zum Kopfgelenk)
  useLayoutEffect(() => {
    if (!showEyes) return;
    const head = skel.byName.head;
    const h = skel.rig.byName.head.head;
    const eyes = human.landmarks.eyes.map((e) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(e.radius * 0.86, 40, 28), eyeMaterial);
      m.position.set(e.center[0] - h[0], e.center[1] - h[1], e.center[2] - h[2]);
      head.add(m);
      return m;
    });
    invalidate();
    return () => {
      for (const m of eyes) {
        head.remove(m);
        m.geometry.dispose();
      }
    };
  }, [skel, human, eyeMaterial, showEyes, invalidate]);

  useLayoutEffect(() => {
    if (poseRef) return;
    applyPose(skel, pose, poseRoot.current);
    invalidate();
  }, [skel, pose, poseRef, invalidate]);
  useFrame(() => {
    if (poseRef) applyPose(skel, poseRef.current, poseRoot.current);
  });

  return (
    <HumanSkeletonContext.Provider value={skel}>
      <group ref={poseRoot}>
        <primitive object={mesh} />
        {children}
      </group>
    </HumanSkeletonContext.Provider>
  );
}
