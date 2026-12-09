'use client';
/**
 * Texturiertes Vorlagenmodell (lizenziert, optional), maßtreu auf das aufgelöste Modell verformt (ADR-0013).
 * Die Geometrie kommt aus `deformTemplate`; Farbe, Relief und Glanz aus den Texturen der Vorlage.
 * Der gewählte Hautton wird über einen Farbfaktor (Ziel ÷ mittlere Texturfarbe) angenähert.
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { SkinToneId } from '@/domain/measurement/schema';
import type { ModelProfile } from '@/domain/model/profile';
import { skinTone } from '../skin';
import { applySkinScattering } from '../materials/skin';
import { deformTemplate, placeRigidPart, templateBaseScale } from '../template/deform';
import { parameterizeMorph } from '../template/parameterize';
import type { TemplateAsset } from '../template/format';
import type { TemplateParam } from '../template/parameterize';

export interface LoadedTemplate {
  asset: TemplateAsset;
  param: TemplateParam;
}

interface Maps {
  albedo: THREE.Texture | null;
  normal: THREE.Texture | null;
  roughness: THREE.Texture | null;
  meanColor: THREE.Color | null;
}

/** Mittlere Farbe einer Textur (verkleinert abgetastet), linear. */
function meanColorOf(bitmap: ImageBitmap): THREE.Color | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(bitmap, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let r = 0;
  let gg = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    // Transparente und schwarze Atlas-Ränder nicht mitteln
    if (d[i + 3]! < 128 || d[i]! + d[i + 1]! + d[i + 2]! < 40) continue;
    r += d[i]!;
    gg += d[i + 1]!;
    b += d[i + 2]!;
    n++;
  }
  if (!n) return null;
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

// Texturen je Vorlage nur einmal dekodieren (Schaft und Hodensack teilen sie).
const mapsCache = new WeakMap<TemplateAsset, Promise<Maps>>();

function loadTemplateMaps(asset: TemplateAsset): Promise<Maps> {
  let p = mapsCache.get(asset);
  if (!p) {
    p = (async () => {
      const next: Maps = { albedo: null, normal: null, roughness: null, meanColor: null };
      for (const t of asset.textures) {
        // flipY wie bei OBJ-/three-Konvention (UV-Ursprung unten links)
        const bmp = await createImageBitmap(new Blob([t.bytes.slice()], { type: t.mime }), { imageOrientation: 'flipY' });
        const tex = new THREE.Texture(bmp);
        tex.flipY = false;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.colorSpace = t.kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        next[t.kind] = tex;
        if (t.kind === 'albedo') next.meanColor = meanColorOf(bmp);
      }
      return next;
    })();
    mapsCache.set(asset, p);
  }
  return p;
}

function useTemplateMaps(asset: TemplateAsset): Maps {
  const [maps, setMaps] = useState<Maps>({ albedo: null, normal: null, roughness: null, meanColor: null });
  useEffect(() => {
    let alive = true;
    loadTemplateMaps(asset)
      .then((m) => alive && setMaps(m))
      .catch(() => {
        /* Texturen optional – ohne sie bleibt die Vorlage einfarbig */
      });
    return () => {
      alive = false;
    };
  }, [asset]);
  return maps;
}

/** Hautmaterial der Vorlage: Texturen, Streulicht, Hauttonfaktor, Reliefstärke nach Venenzeichnung. */
function useTemplateMaterial(asset: TemplateAsset, skin: SkinToneId, veins: number, opacity: number, toneKey: 'shaft' | 'body') {
  const maps = useTemplateMaps(asset);
  const tone = skinTone(skin);
  const material = useMemo(() => {
    const transparent = opacity < 1;
    const m = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: maps.normal,
      roughnessMap: maps.roughness,
      roughness: maps.roughness ? 1 : 0.42,
      metalness: 0,
      sheen: 0.3,
      sheenRoughness: 0.6,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
      transparent,
      opacity,
      depthWrite: !transparent,
    });
    // Hautton annähern: Faktor Ziel ÷ mittlere Texturfarbe (begrenzt), ohne Textur direkt der Hautton.
    const target = new THREE.Color(toneKey === 'shaft' ? tone.shaft : tone.body);
    if (maps.albedo && maps.meanColor) {
      const f = (a: number, b: number) => Math.min(2, Math.max(0.35, a / Math.max(1e-3, b)));
      m.color.setRGB(f(target.r, maps.meanColor.r), f(target.g, maps.meanColor.g), f(target.b, maps.meanColor.b));
    } else if (!maps.albedo) m.color.copy(target);
    if (maps.normal) m.normalScale.set(0.5 + veins, 0.5 + veins);
    return applySkinScattering(m, 0.6);
  }, [maps, tone.shaft, tone.body, toneKey, veins, opacity]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

export function TemplateModel({
  template,
  profile,
  skin,
  veins = 0.5,
  opacity = 1,
}: {
  template: LoadedTemplate;
  profile: ModelProfile;
  skin: SkinToneId;
  veins?: number;
  opacity?: number;
}) {
  const { asset, param } = template;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(asset.indices, 1));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(asset.positions.length), 3));
    if (asset.uvs) g.setAttribute('uv', new THREE.BufferAttribute(asset.uvs, 2));
    return g;
  }, [asset]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const invalidate = useThree((s) => s.invalidate);
  // Vorhaut-Stufen der Vorlage (Grundform = 0), einmalig im Rahmen der Grundform parametrisiert
  const levels = useMemo(() => foreskinLevels(template), [template]);
  // Maßtreue Verformung bei jeder Änderung des Modells; Vorhaut: zwischen den beiden nächsten Stufen überblenden
  useMemo(() => {
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const c = profile.model.circumcised ? 0 : Math.max(0, Math.min(1, profile.model.foreskinCoverage));
    let i = 0;
    while (i < levels.length - 2 && levels[i + 1]!.level < c) i++;
    const a = levels[i]!;
    const b = levels[Math.min(i + 1, levels.length - 1)]!;
    const k = b.level > a.level ? Math.max(0, Math.min(1, (c - a.level) / (b.level - a.level))) : 0;
    const pa = k < 1 ? deformTemplate(a.param, profile).positions : null;
    const pb = k > 0 ? deformTemplate(b.param, profile).positions : null;
    const out = attr.array as Float32Array;
    if (pa && pb) for (let j = 0; j < out.length; j++) out[j] = pa[j]! + (pb[j]! - pa[j]!) * k;
    else out.set((pa ?? pb)!);
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }, [geometry, levels, profile]);
  // Geometrie wird imperativ geändert → im Bedarfsmodus neu zeichnen
  useEffect(() => invalidate(), [geometry, param, profile, invalidate]);

  const material = useTemplateMaterial(asset, skin, veins, opacity, 'shaft');
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

const levelsCache = new WeakMap<LoadedTemplate, { level: number; param: TemplateParam }[]>();

/** Grundform (Stufe 0) und Vorhaut-Stufen der Vorlage, aufsteigend; ohne Zusatzformen nur die Grundform. */
export function foreskinLevels(t: LoadedTemplate): { level: number; param: TemplateParam }[] {
  let l = levelsCache.get(t);
  if (!l) {
    l = [{ level: 0, param: t.param }, ...t.asset.morphs.filter((m) => m.name === 'foreskin').map((m) => ({ level: m.level, param: parameterizeMorph(t.param, m.positions) }))];
    levelsCache.set(t, l);
  }
  return l;
}

/** Hodensack der Vorlage: starr an der Basis, mit dem Basisumfang (und dem Größenregler) skaliert. */
export function TemplateScrotum({
  template,
  profile,
  skin,
  scale = 1,
  hang = 0.4,
}: {
  template: LoadedTemplate;
  profile: ModelProfile;
  skin: SkinToneId;
  scale?: number;
  hang?: number;
}) {
  const part = template.asset.scrotum;
  const k = useMemo(() => templateBaseScale(template.param, profile) * scale, [template.param, profile, scale]);
  const geometry = useMemo(() => {
    if (!part) return null;
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(part.indices, 1));
    // Am Schaftrahmen der Basis ausrichten (nicht an der Schwerkraft): So schließt der Hodensack ohne Spalt an den
    // verformten Schaft an, auch wenn die Vorlage selbst schräg nach unten zeigt.
    const { base, tip, dorsal } = template.asset.manifest.hints;
    g.setAttribute('position', new THREE.BufferAttribute(placeRigidPart(part.positions, { base, tip, dorsal }, k, hang), 3));
    if (part.uvs) g.setAttribute('uv', new THREE.BufferAttribute(part.uvs, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }, [part, template.asset.manifest.hints, k, hang]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const material = useTemplateMaterial(template.asset, skin, 0.5, 1, 'shaft');
  if (!geometry) return null;
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}
