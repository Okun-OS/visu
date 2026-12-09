/**
 * Realistisches Hautmaterial (prozedural, ohne Fotos/Texturen).
 *
 * Erweiterung von MeshPhysicalMaterial per onBeforeCompile:
 * - Subsurface-Näherung („Wrap Lighting“ mit rötlichem Streulicht im Übergang Licht/Schatten),
 * - Mikrostruktur (Poren/Feinrelief) als Bump-Shading,
 * - Modus „genital“: Venen, ventrale Raphe, glänzendere Eichel (über Vertex-Attribute),
 * - Modus „scrotum“: Fältelung (Rugae) und Raphe,
 * - Modus „body“: Areola, kurzes Kopfhaar (optional), Körperbehaarung als feine Schattierung;
 *   optional mit Hauttextur (MakeHuman-Community, CC0, ADR-0015): Farbe/Relief aus der Textur, Hautton per Farbfaktor.
 *
 * Wichtig: Alle Effekte verändern nur die Schattierung (Normalen/Farbe), **nie die Geometrie**.
 * Maße bleiben dadurch unverändert (Briefing: „Geometrie und Maße dürfen nicht durch Material verändert werden“).
 */
import * as THREE from 'three';

export type SkinMode = 'body' | 'genital' | 'scrotum';

export interface SkinOptions {
  mode: SkinMode;
  color: string;
  /** Zweitfarbe (Eichel bzw. Areola/Haar). */
  accent?: string;
  /** Glanz der Eichel 0..1. */
  sss?: number;
  hairDensity?: number;
  headHair?: boolean;
  /** Venenzeichnung 0 … 1 (Standard 0,5). */
  veins?: number;
  opacity?: number;
  /** Weicher Körperausschnitt (Objektkoordinaten, mm): außerhalb ausgeblendet, am Rand weich verlaufend. */
  crop?: { min: [number, number, number]; max: [number, number, number]; fade: number };
  /** Nur Modus „body“: Hauttextur (UV des Körpernetzes) mit Farbfaktor (linear) für den gewählten Hautton. */
  textures?: { map: THREE.Texture; normalMap: THREE.Texture | null; tint: [number, number, number] };
}

const ANCHOR_DIRECT = 'vec3 irradiance = dotNL * directLight.color;';

const PATCHED_DIRECT = `vec3 irradiance = dotNL * directLight.color;
	{
		// Hautähnliches Streulicht: Licht „wandert“ in den Schattenübergang, rötlich gefärbt.
		float ndlRaw = dot( geometryNormal, directLight.direction );
		float wrapped = saturate( ( ndlRaw + uSkinWrap ) / ( 1.0 + uSkinWrap ) );
		reflectedLight.directDiffuse += uSkinSSS * max( wrapped - saturate( ndlRaw ), 0.0 ) * directLight.color * uSkinSSSColor * BRDF_Lambert( material.diffuseColor );
	}`;

let patchedLightsChunk: string | null = null;
/** Licht-Chunk mit Streulicht-Erweiterung (Anker muss genau einmal vorkommen). */
export function skinLightsChunk(): string {
  if (patchedLightsChunk) return patchedLightsChunk;
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  if (src.split(ANCHOR_DIRECT).length !== 2) {
    console.warn('Hautshader: Licht-Chunk unbekannt – Streulicht deaktiviert.');
    patchedLightsChunk = src;
  } else {
    patchedLightsChunk = src.replace(ANCHOR_DIRECT, PATCHED_DIRECT);
  }
  return patchedLightsChunk;
}

const NOISE_GLSL = /* glsl */ `
float skHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float skNoise( vec3 x ) {
  vec3 i = floor( x );
  vec3 f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( skHash( i + vec3( 0, 0, 0 ) ), skHash( i + vec3( 1, 0, 0 ) ), f.x ),
                   mix( skHash( i + vec3( 0, 1, 0 ) ), skHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( skHash( i + vec3( 0, 0, 1 ) ), skHash( i + vec3( 1, 0, 1 ) ), f.x ),
                   mix( skHash( i + vec3( 0, 1, 1 ) ), skHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
float skFbm( vec3 p ) {
  float a = 0.5;
  float s = 0.0;
  for ( int i = 0; i < 4; i ++ ) { s += a * skNoise( p ); p *= 2.03; a *= 0.5; }
  return s;
}
vec3 skPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
  vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
  vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
  vec3 vN = surf_norm;
  vec3 R1 = cross( vSigmaY, vN );
  vec3 R2 = cross( vN, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDirection;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
`;

export function createSkinMaterial(o: SkinOptions): THREE.MeshPhysicalMaterial {
  const base = new THREE.Color(o.color);
  const accent = new THREE.Color(o.accent ?? o.color);
  const tex = o.mode === 'body' ? o.textures : undefined;
  const mat = new THREE.MeshPhysicalMaterial({
    color: o.mode === 'genital' ? '#ffffff' : tex ? new THREE.Color().setRGB(...tex.tint, THREE.LinearSRGBColorSpace) : base,
    vertexColors: o.mode === 'genital',
    roughness: o.mode === 'scrotum' ? 0.62 : 0.5,
    metalness: 0,
    sheen: 0.35,
    sheenRoughness: 0.6,
    sheenColor: base.clone().lerp(new THREE.Color('#ffffff'), 0.4),
    clearcoat: o.mode === 'genital' ? 0.18 : 0.06,
    clearcoatRoughness: 0.5,
    transparent: (o.opacity ?? 1) < 1,
    opacity: o.opacity ?? 1,
    depthWrite: (o.opacity ?? 1) >= 1,
    side: THREE.FrontSide,
  });
  if (tex) {
    mat.map = tex.map;
    if (tex.normalMap) {
      mat.normalMap = tex.normalMap;
      mat.normalScale = new THREE.Vector2(0.7, 0.7);
    }
  }
  const uniforms = {
    uSkinWrap: { value: 0.45 },
    uSkinSSS: { value: o.sss ?? 0.65 },
    uSkinSSSColor: { value: new THREE.Color('#ff6a4a') },
    uAccent: { value: accent },
    uHair: { value: o.hairDensity ?? 0 },
    uHeadHair: { value: o.headHair ? 1 : 0 },
    uNippleL: { value: new THREE.Vector3(0, -1e5, 0) },
    uNippleR: { value: new THREE.Vector3(0, -1e5, 0) },
    uAreola: { value: 15 },
    uEyeY: { value: 1e5 },
    uHeadFrontX: { value: 0 },
    uHeadBackX: { value: 0 },
    uCrotchY: { value: 0 },
    uVeins: { value: o.veins ?? 0.5 },
    uCropMin: { value: new THREE.Vector3(...(o.crop?.min ?? [-1e6, -1e6, -1e6])) },
    uCropMax: { value: new THREE.Vector3(...(o.crop?.max ?? [1e6, 1e6, 1e6])) },
    uCropFade: { value: o.crop?.fade ?? 1 },
  };
  if (o.crop) {
    // Weicher Rand per Alpha-Blending; Tiefenschreiben bleibt aktiv, damit verdeckte Körperteile korrekt bleiben.
    mat.transparent = true;
    mat.depthWrite = true;
  }
  mat.userData.skinUniforms = uniforms;
  const mode = o.mode === 'genital' ? 1 : o.mode === 'scrotum' ? 2 : 0;
  const crop = o.crop ? 1 : 0;
  const textured = tex ? 1 : 0;
  mat.customProgramCacheKey = () => `skin-${mode}-${crop}-${textured}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.defines = { ...(shader.defines ?? {}), SKIN_MODE: mode, SKIN_CROP: crop, SKIN_TEX: textured };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aSurf;
attribute float aRadius;
attribute float aRegion;
attribute float aVein;
varying vec3 vObjPos;
varying vec2 vSurf;
varying float vRadius;
varying float vRegion;
varying float vVein;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vObjPos = position;
#if SKIN_MODE == 1
  vSurf = aSurf; vRadius = aRadius; vRegion = aRegion; vVein = aVein;
#else
  vSurf = vec2( 0.0 ); vRadius = 1.0; vRegion = 0.0; vVein = 0.0;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSkinWrap;
uniform float uSkinSSS;
uniform vec3 uSkinSSSColor;
uniform vec3 uAccent;
uniform float uHair;
uniform float uHeadHair;
uniform vec3 uNippleL;
uniform vec3 uNippleR;
uniform float uAreola;
uniform float uEyeY;
uniform float uHeadFrontX;
uniform float uHeadBackX;
uniform float uCrotchY;
uniform float uVeins;
uniform vec3 uCropMin;
uniform vec3 uCropMax;
uniform float uCropFade;
varying vec3 vObjPos;
varying vec2 vSurf;
varying float vRadius;
varying float vRegion;
varying float vVein;
${NOISE_GLSL}
float skDetailHeight;
float skHairMask;
float skGloss;`,
      )
      .replace('#include <lights_physical_pars_fragment>', skinLightsChunk())
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 p = vObjPos;
  // Bildschirmauflösung in mm pro Pixel → feine Details ausblenden, die nicht mehr auflösbar sind (kein Flimmern/Körnung)
  float fw = length( fwidth( p ) );
  float wPore = 1.0 - smoothstep( 0.12, 0.35, fw );
  float wFine = 1.0 - smoothstep( 0.04, 0.12, fw );
  float wMid = 1.0 - smoothstep( 1.5, 4.0, fw );
  // Feinrelief (Poren, Hautstruktur), Einheit mm
  float pores = skFbm( p * 1.7 );
  float fine = skNoise( p * 6.0 );
  float mid = skFbm( p * 0.22 );
  skDetailHeight = pores * 0.22 * wPore + fine * 0.06 * wFine + mid * 0.35 * wMid;
#if SKIN_TEX == 0
  // großflächige Farbvariation (±5 %) – bei Hauttextur kommt sie aus der Textur
  float tone = skFbm( p * 0.035 );
  diffuseColor.rgb *= 0.95 + 0.1 * tone;
#else
  // Textur trägt Relief/Poren bis ca. 1 mm; prozedurales Feinrelief nur noch für Nahansichten, schwächer
  skDetailHeight *= 0.45;
#endif
  skHairMask = 0.0;
  skGloss = 0.0;
#if SKIN_MODE == 1
  // Penis: Venen (Geometrie aus dem Netz, hier nur Farbe), Querfältchen, Marmorierung, Raphe, feuchte Eichel
  float sMm = vSurf.x;
  float a = vSurf.y * 6.2831853;
  float circ = a * vRadius; // mm entlang des Umfangs
  float shaft = ( 1.0 - smoothstep( 0.05, 0.6, vRegion ) ) * smoothstep( 3.0, 12.0, sMm );
  // Venen: bläulich durchscheinend; Stärke folgt der Venenzeichnung
  float veins = vVein;
  // weicher, bläulich-grünlicher Farbsaum (breiter als die Erhebung, wie durch die Haut schimmernd)
  float veinTint = pow( clamp( veins, 0.0, 1.0 ), 0.55 );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.74, 0.73, 0.9 ), clamp( veinTint * ( 0.2 + 0.75 * uVeins ), 0.0, 0.8 ) );
  // feine Querfältchen der Schafthaut (dicht in Längsrichtung, lang gezogen um den Umfang), zur Basis hin stärker
  float wr = skNoise( vec3( sMm * 1.7, circ * 0.11, 3.7 ) );
  float wr2 = sin( sMm * 3.2 + 2.6 * skNoise( vec3( circ * 0.05, sMm * 0.12, 1.3 ) ) ) * 0.5 + 0.5;
  float wrinkles = ( wr * 0.55 + wr2 * 0.45 ) * shaft * ( 0.5 + 0.5 * ( 1.0 - smoothstep( 12.0, 55.0, sMm ) ) );
  skDetailHeight += wrinkles * 0.14 * wFine;
  // Farbmarmorierung (leicht rötlich/bräunlich), Pigment zur Basis hin etwas dunkler
  float blot = skFbm( p * 0.11 + 7.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.05, 0.95, 0.93 ), smoothstep( 0.35, 0.75, blot ) * 0.6 );
  diffuseColor.rgb *= 1.0 - 0.08 * ( 1.0 - smoothstep( 0.0, 25.0, sMm ) ) * ( 1.0 - vRegion );
  float raphe = exp( -pow( abs( atan( sin( a - 3.14159265 ), cos( a - 3.14159265 ) ) ) * vRadius / 0.7, 2.0 ) ) * shaft;
  diffuseColor.rgb *= 1.0 - 0.1 * raphe;
  skDetailHeight -= raphe * 0.12;
  skGloss = smoothstep( 0.3, 0.9, vRegion );
  // Eichel: leicht gesprenkelte Färbung, glatte und feucht wirkende Oberfläche
  float speck = skNoise( p * 0.9 + 2.0 );
  diffuseColor.rgb *= mix( 1.0, 0.96 + 0.08 * speck, skGloss );
  skDetailHeight *= mix( 1.0, 0.3, skGloss );
#elif SKIN_MODE == 2
  // Hodensack: quer verlaufende Fältelung, mittige Raphe, dunkler
  // unregelmäßige, verzweigte Querfalten (Rugae)
  float warp = skFbm( p * 0.05 ) * 9.0 + skFbm( p * 0.21 + 3.1 ) * 2.6;
  float freq = 0.75 + 0.35 * skNoise( p * 0.04 );
  float rug = sin( p.y * freq + p.z * 0.18 * sin( p.y * 0.07 ) + warp ) * 0.5 + 0.5;
  rug *= 0.55 + 0.45 * skNoise( p * 0.12 );
  rug = pow( rug, 3.0 ) * smoothstep( -0.95, 0.2, -abs( p.z ) / 40.0 + 0.4 );
  skDetailHeight += rug * 0.9 * wMid + skFbm( p * 0.6 ) * 0.3 * wPore;
  float sr = exp( -pow( p.z / 1.2, 2.0 ) );
  skDetailHeight -= sr * 0.3;
  diffuseColor.rgb *= 0.95 - 0.12 * rug - 0.06 * sr;
#else
#if SKIN_TEX == 0
  // Körper: Areola (bei Hauttextur Teil der Textur)
  float dl = distance( p, uNippleL );
  float dr = distance( p, uNippleR );
  float ar = 1.0 - smoothstep( uAreola * 0.75, uAreola, min( dl, dr ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, uAccent, ar * 0.85 );
  skDetailHeight += ar * skNoise( p * 2.5 ) * 0.25 + ( 1.0 - smoothstep( 2.0, 4.5, min( dl, dr ) ) ) * 0.6;
#endif
  // Kurzes Kopfhaar (Buzz Cut) oberhalb eines schrägen Haaransatzes
  float front = smoothstep( uHeadBackX, uHeadFrontX, p.x );
  float hairline = uEyeY + mix( -35.0, 48.0, front );
  float head = smoothstep( hairline - 3.0, hairline + 5.0, p.y ) * uHeadHair;
  float stub = skNoise( p * 3.5 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.06, 0.045, 0.035 ) * ( 0.7 + 0.6 * stub ), head * 0.82 );
  skDetailHeight += head * stub * 0.4 * wPore;
  // feine Körperbehaarung (Beine, Unterbauch, Brustbein) als Schattierung
  float legs = 1.0 - smoothstep( uCrotchY - 40.0, uCrotchY + 40.0, p.y );
  float trunk = smoothstep( uCrotchY, uCrotchY + 120.0, p.y ) * ( 1.0 - smoothstep( 1.0, 2.2, abs( p.z ) / 60.0 ) ) * ( 1.0 - smoothstep( uCrotchY + 250.0, uCrotchY + 520.0, p.y ) );
  float hairRegion = max( legs * 0.9, trunk * 0.6 ) * uHair;
  // aus der Ferne als leichte Abdunklung, aus der Nähe als feine Haarstruktur
  float strands = mix( 0.35, smoothstep( 0.62, 0.9, skNoise( vec3( p.x * 1.4, p.y * 0.35, p.z * 1.4 ) ) ), wPore );
  diffuseColor.rgb *= 1.0 - hairRegion * strands * 0.3;
#endif
#if SKIN_CROP == 1
  vec3 dMin = p - uCropMin;
  vec3 dMax = uCropMax - p;
  float edge = min( min( min( dMin.x, dMin.y ), dMin.z ), min( min( dMax.x, dMax.y ), dMax.z ) );
  diffuseColor.a *= smoothstep( 0.0, uCropFade, edge );
  // Vollständig ausgeblendete Bereiche verwerfen: sonst schreiben sie Tiefe und verdecken Dahinterliegendes
  if ( diffuseColor.a < 0.02 ) discard;
#endif
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 dHdxy = vec2( dFdx( skDetailHeight ), dFdy( skDetailHeight ) ) * 0.6;
  normal = skPerturb( - vViewPosition, normal, dHdxy, faceDirection );
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, 0.3, skGloss );`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  // Feuchter Glanz der Eichel: stärkere, glattere Klarlackschicht nur dort
  material.clearcoat = mix( material.clearcoat, 0.85, skGloss );
  material.clearcoatRoughness = mix( material.clearcoatRoughness, 0.16, skGloss );
#endif`,
      );
  };
  return mat;
}

/** Aktualisiert positionsabhängige Uniforms des Körpermaterials. */
export function setBodySkinLandmarks(
  mat: THREE.Material,
  l: { nippleL: [number, number, number]; nippleR: [number, number, number]; eyeY: number; headFrontX: number; headBackX: number; crotchY: number; heightMm: number },
): void {
  const u = mat.userData.skinUniforms as Record<string, { value: unknown }> | undefined;
  if (!u) return;
  (u.uNippleL!.value as THREE.Vector3).set(...l.nippleL);
  (u.uNippleR!.value as THREE.Vector3).set(...l.nippleR);
  u.uAreola!.value = (l.heightMm / 1780) * 15;
  u.uEyeY!.value = l.eyeY;
  u.uHeadFrontX!.value = l.headFrontX;
  u.uHeadBackX!.value = l.headBackX;
  u.uCrotchY!.value = l.crotchY;
}

/**
 * Nur das Streulicht (Subsurface-Näherung) auf ein beliebiges physikalisches Material anwenden –
 * z. B. für das texturierte Vorlagenmodell (ADR-0013), dessen Farbe/Relief aus Texturen stammt.
 */
export function applySkinScattering(mat: THREE.MeshPhysicalMaterial, sss = 0.6): THREE.MeshPhysicalMaterial {
  const uniforms = {
    uSkinWrap: { value: 0.45 },
    uSkinSSS: { value: sss },
    uSkinSSSColor: { value: new THREE.Color('#ff6a4a') },
  };
  mat.customProgramCacheKey = () => 'skin-scatter-only';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uSkinWrap;\nuniform float uSkinSSS;\nuniform vec3 uSkinSSSColor;`)
      .replace('#include <lights_physical_pars_fragment>', skinLightsChunk());
  };
  return mat;
}
