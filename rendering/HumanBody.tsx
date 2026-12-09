'use client';
/**
 * Realistischer Körper (MakeHuman hm08, CC0) mit Hauttextur (MakeHuman-Community, CC0; ADR-0015), Augen
 * und optionalem Kopfhaar. Ohne Textur (Laden fehlgeschlagen) prozedurale Haut.
 * Geometrie kommt vollständig aus `fitHuman` (Maße exakt), das Material verändert keine Maße.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { expandForUV, type FittedHuman } from './human/humanModel';
import { pickSkinTexture } from './human/skinTextures';
import { useBodySkinSet, useSkinManifest } from './bodySkinTextures';
import { createSkinMaterial, setBodySkinLandmarks } from './materials/skin';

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

export function HumanBody({ human, skinColor, areolaColor, hairDensity, headHair, medical, clippingPlanes, crop, showEyes = true, textured = true }: HumanBodyProps) {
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
    g.computeBoundingSphere();
    return g;
  }, [human]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const useTex = textured && !medical && !!human.uv;
  const manifest = useSkinManifest(useTex);
  const pick = useMemo(() => (manifest ? pickSkinTexture(skinColor, manifest.skins) : null), [manifest, skinColor]);
  const skinSet = useBodySkinSet(pick?.skin ?? null);
  const tint = pick?.tint;

  const material = useMemo(() => {
    const textures = useTex && skinSet && tint ? { map: skinSet.map, normalMap: skinSet.normalMap, tint } : undefined;
    const m: THREE.Material = medical
      ? new THREE.MeshStandardMaterial({ color: '#b9c4d2', roughness: 0.8 })
      : createSkinMaterial({ mode: 'body', color: skinColor, accent: areolaColor, hairDensity, headHair, sss: 0.55, ...(crop ? { crop } : {}), ...(textures ? { textures } : {}) });
    m.clippingPlanes = clippingPlanes ?? null;
    m.clipShadows = true;
    return m;
  }, [medical, skinColor, areolaColor, hairDensity, headHair, clippingPlanes, crop, useTex, skinSet, tint]);
  useEffect(() => () => material.dispose(), [material]);

  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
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
  }, [material, human, invalidate]);

  const eyeMaterial = useMemo(
    () => new THREE.MeshPhysicalMaterial({ map: medical ? null : getEyeTexture(), color: medical ? '#d8dee6' : '#ffffff', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    [medical],
  );
  useEffect(() => () => eyeMaterial.dispose(), [eyeMaterial]);

  return (
    <group>
      <mesh geometry={geometry} material={material} castShadow receiveShadow />
      {showEyes && human.landmarks.eyes.map((e, i) => (
        <mesh key={i} position={e.center} material={eyeMaterial}>
          <sphereGeometry args={[e.radius * 0.86, 40, 28]} />
        </mesh>
      ))}
    </group>
  );
}
