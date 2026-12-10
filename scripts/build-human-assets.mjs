// Erzeugt die Körper-Assets (public/assets/human/) aus den CC0-Daten von MakeHuman (Basismesh hm08 + Targets).
//
// Lizenz der Quelldaten: „This asset was explicitly released as CC0 in september 2020“ (Kopf jeder Datei);
// https://static.makehumancommunity.org/about/license.html – siehe docs/adr/0010-realistischer-koerper-makehuman.md
//
// Ablauf: Download (Cache .cache/makehuman) → Körpergruppe filtern → männliche Ausgangsform (Ethnien je 1/3, jung)
// backen → Targets auf Körper-Vertices reduzieren, int16-quantisieren → Binärdatei + Manifest + Lizenzhinweis.
// Aufruf: node scripts/build-human-assets.mjs [male|female]   (Standard: male; weiblich für Referenzpersonen im Vergleich)
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data';
const CACHE = '.cache/makehuman';
const OUT = 'public/assets/human';
const SEX = process.argv[2] === 'female' ? 'female' : 'male';
const RACES = ['african', 'asian', 'caucasian'];
const AGES = ['young', 'old'];
const MUSCLE = ['minmuscle', 'averagemuscle', 'maxmuscle'];
const WEIGHT = ['minweight', 'averageweight', 'maxweight'];

const targetList = [];
for (const age of AGES) for (const r of RACES) targetList.push(`targets/macrodetails/${r}-${SEX}-${age}.target`);
for (const age of AGES) for (const m of MUSCLE) for (const w of WEIGHT) targetList.push(`targets/macrodetails/universal-${SEX}-${age}-${m}-${w}.target`);
for (const age of AGES) for (const h of ['minheight', 'maxheight']) targetList.push(`targets/macrodetails/height/${SEX}-${age}-averagemuscle-averageweight-${h}.target`);
for (const age of AGES) for (const p of ['idealproportions', 'uncommonproportions']) targetList.push(`targets/macrodetails/proportions/${SEX}-${age}-averagemuscle-averageweight-${p}.target`);
for (const m of ['shoulder-dist', 'upperleg-height', 'lowerleg-height', 'hips-circ']) for (const d of ['decr', 'incr']) targetList.push(`targets/measure/measure-${m}-${d}.target`);
const FILES = ['3dobjs/base.obj', ...targetList];
const RIG_FILES = ['rigs/default.mhskel', 'rigs/default_weights.mhw'];

async function fetchCached(rel) {
  const p = join(CACHE, rel.replace(/\//g, '__'));
  if (existsSync(p)) return readFile(p, 'utf8');
  const res = await fetch(`${REPO}/${rel}`);
  if (!res.ok) throw new Error(`Download fehlgeschlagen (${res.status}): ${rel}`);
  const text = await res.text();
  await mkdir(CACHE, { recursive: true });
  await writeFile(p, text);
  return text;
}

function assertCC0(rel, text) {
  if (!/released as CC0/.test(text.slice(0, 600))) throw new Error(`Kein CC0-Vermerk gefunden: ${rel}`);
}

function parseObj(text) {
  const v = [];
  const vt = [];
  const groups = new Map();
  const uvGroups = new Map();
  let cur = 'default';
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/);
      v.push([+x, +y, +z]);
    } else if (line.startsWith('vt ')) {
      const [, u, w] = line.trim().split(/\s+/);
      vt.push([+u, +w]);
    } else if (line.startsWith('g ')) cur = line.trim().split(/\s+/)[1];
    else if (line.startsWith('f ')) {
      const parts = line.trim().split(/\s+/).slice(1);
      const idx = parts.map((t) => parseInt(t.split('/')[0], 10) - 1);
      const tidx = parts.map((t) => parseInt(t.split('/')[1] ?? '0', 10) - 1);
      if (!groups.has(cur)) groups.set(cur, []);
      if (!uvGroups.has(cur)) uvGroups.set(cur, []);
      groups.get(cur).push(idx);
      uvGroups.get(cur).push(tidx);
    }
  }
  return { v, vt, groups, uvGroups };
}

function parseTarget(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [i, x, y, z] = line.trim().split(/\s+/);
    out.push([+i, +x, +y, +z]);
  }
  return out;
}

const sources = [];
const texts = new Map();
for (const f of FILES) {
  const t = await fetchCached(f);
  assertCC0(f, t);
  texts.set(f, t);
  sources.push({ file: f, sha256: createHash('sha256').update(t).digest('hex') });
}
for (const f of RIG_FILES) {
  const t = await fetchCached(f);
  if (JSON.parse(t).license !== 'CC0') throw new Error(`Kein CC0-Vermerk: ${f}`);
  texts.set(f, t);
  sources.push({ file: f, sha256: createHash('sha256').update(t).digest('hex') });
}
const skel = JSON.parse(texts.get('rigs/default.mhskel'));
const rigWeights = JSON.parse(texts.get('rigs/default_weights.mhw')).weights;

const { v: baseV, vt: baseVT, groups, uvGroups } = parseObj(texts.get('3dobjs/base.obj'));
const bodyFaces = groups.get('body');
const bodyFaceUVs = uvGroups.get('body');
const bodySet = [...new Set(bodyFaces.flat())].sort((a, b) => a - b);
// Zusatz-Vertices (nicht gerendert, aber mitgemorpht): Augapfel-Helfer für Augenposition/-größe
const extraGroups = ['helper-l-eye', 'helper-r-eye'];
// Weiblich: zusätzlich die Haar-Hilfsform (Anker der CC0-Frisur „long01“, siehe scripts/build-human-hair.py)
if (SEX === 'female') extraGroups.push('helper-hair');
const extras = {};
const keep = [...bodySet];
for (const g of extraGroups) {
  const vs = [...new Set(groups.get(g).flat())].sort((a, b) => a - b);
  extras[g] = { start: keep.length, count: vs.length };
  keep.push(...vs);
}
// Gelenkpunkte (Skelett-Joints = Mittel bestimmter Vertices) für die Armpose und die Kniehöhe (Größenvergleich)
const JOINTS = ['upperarm01.L____head', 'upperarm01.R____head', 'wrist.L____head', 'wrist.R____head', 'lowerleg01.L____head', 'lowerleg01.R____head'];
for (const j of JOINTS) {
  const vs = skel.joints[j];
  if (!vs) throw new Error(`Joint fehlt: ${j}`);
  extras[`joint:${j}`] = { start: keep.length, count: vs.length };
  keep.push(...vs);
}
const remap = new Map(keep.map((orig, i) => [orig, i]));
const N = keep.length;
if (N > 65535) throw new Error('Zu viele Vertices für Uint16');

// Ausgangsform: Basismesh + männlich/jung, Ethnien je 1/3 (MakeHuman-Standard)
const base = keep.map((i) => [...baseV[i]]);
const addTarget = (arr, rel, w) => {
  for (const [i, x, y, z] of parseTarget(texts.get(rel))) {
    const k = remap.get(i);
    if (k === undefined) continue;
    arr[k][0] += w * x;
    arr[k][1] += w * y;
    arr[k][2] += w * z;
  }
};
for (const r of RACES) addTarget(base, `targets/macrodetails/${r}-${SEX}-young.target`, 1 / 3);

// Delta „alt“ (Ethnienmischung alt − jung)
const ageDelta = keep.map(() => [0, 0, 0]);
for (const r of RACES) {
  addTarget(ageDelta, `targets/macrodetails/${r}-${SEX}-old.target`, 1 / 3);
  addTarget(ageDelta, `targets/macrodetails/${r}-${SEX}-young.target`, -1 / 3);
}

/** Dünnbesetzte, quantisierte Darstellung eines Targets (nur Körper-/Zusatz-Vertices). */
function packSparse(name, entries) {
  const nz = entries.filter(([, x, y, z]) => Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-7);
  const maxAbs = Math.max(1e-9, ...nz.flatMap(([, x, y, z]) => [Math.abs(x), Math.abs(y), Math.abs(z)]));
  const scale = maxAbs / 32767;
  const idx = new Uint16Array(nz.length);
  const d = new Int16Array(nz.length * 3);
  nz.forEach(([k, x, y, z], j) => {
    idx[j] = k;
    d[j * 3] = Math.round(x / scale);
    d[j * 3 + 1] = Math.round(y / scale);
    d[j * 3 + 2] = Math.round(z / scale);
  });
  return { name, count: nz.length, scale, idx, d };
}

const packed = [];
packed.push(packSparse('age-old', ageDelta.map(([x, y, z], k) => [k, x, y, z])));
for (const rel of targetList.filter((t) => !RACES.some((r) => t.includes(`/${r}-${SEX}-`)))) {
  const entries = parseTarget(texts.get(rel))
    .map(([i, x, y, z]) => [remap.get(i), x, y, z])
    .filter(([k]) => k !== undefined);
  const name = rel.replace('targets/', '').replace('.target', '');
  packed.push(packSparse(name, entries));
}

// Arm-Gewichte: Summe aller Knochen unterhalb von upperarm01.X (Skinning der Standard-Rig, CC0)
const children = new Map();
for (const [name, b] of Object.entries(skel.bones)) {
  if (!b.parent) continue;
  if (!children.has(b.parent)) children.set(b.parent, []);
  children.get(b.parent).push(name);
}
const subtree = (root) => {
  const out = [root];
  for (let i = 0; i < out.length; i++) out.push(...(children.get(out[i]) ?? []));
  return out;
};
const armWeights = {};
for (const side of ['L', 'R']) {
  const acc = new Map();
  for (const bone of subtree(`upperarm01.${side}`)) {
    for (const [vi, wt] of rigWeights[bone] ?? []) {
      const k = remap.get(vi);
      if (k === undefined || k >= bodySet.length) continue;
      acc.set(k, Math.min(1, (acc.get(k) ?? 0) + wt));
    }
  }
  const entries = [...acc.entries()].filter(([, w]) => w > 0.002).sort((a, b) => a[0] - b[0]);
  armWeights[side] = { idx: new Uint16Array(entries.map((e) => e[0])), w: new Uint8Array(entries.map((e) => Math.round(e[1] * 255))) };
}

// Dreiecke (Quads geteilt)
const tris = [];
for (const f of bodyFaces) {
  const q = f.map((i) => remap.get(i));
  tris.push(q[0], q[1], q[2], q[0], q[2], q[3]);
}

// Texturkoordinaten: Render-Vertices je (Vertex, UV)-Paar; an UV-Nähten wird ein Vertex dupliziert.
// Positionen/Normalen kommen zur Laufzeit vom Körper-Vertex (`renderBase`), damit Nähte unsichtbar bleiben.
const renderKey = new Map();
const renderBase = [];
const renderUV = [];
const renderTris = [];
bodyFaces.forEach((f, fi) => {
  const t = bodyFaceUVs[fi];
  const r = f.map((vi, c) => {
    const ti = t[c];
    if (!(ti >= 0) || !baseVT[ti]) throw new Error('Körper-Fläche ohne Texturkoordinate');
    const key = vi * 65536 + ti;
    let k = renderKey.get(key);
    if (k === undefined) {
      k = renderBase.length;
      renderBase.push(remap.get(vi));
      renderUV.push(baseVT[ti][0], baseVT[ti][1]);
      renderKey.set(key, k);
    }
    return k;
  });
  renderTris.push(r[0], r[1], r[2], r[0], r[2], r[3]);
});
if (renderBase.length > 65535) throw new Error('Zu viele Render-Vertices für Uint16');

// Spiegelpartner der Schulter-Messpunkte (MakeHuman-Ruler nutzt eine Körperseite)
const findMirror = (orig) => {
  const [x, y, z] = baseV[orig];
  let best = -1;
  let bd = Infinity;
  for (const i of bodySet) {
    const [a, b, c] = baseV[i];
    const dd = (a + x) ** 2 + (b - y) ** 2 + (c - z) ** 2;
    if (dd < bd) {
      bd = dd;
      best = i;
    }
  }
  return best;
};
const R = (orig) => remap.get(orig);
const landmarks = {
  // MakeHuman-Ruler-Indizes (plugins/0_modeling_a_measurement.py), auf Körper-Vertices umgerechnet
  acromionA: R(8274),
  acromionB: R(findMirror(8274)),
  hipsLoop: [4341, 10968, 10969, 10971, 10970, 10967, 10928, 10927, 10925, 10926, 10923, 10924, 10868, 10875, 10861, 10862, 4228, 4227, 4226, 4242, 4234, 4294, 4293, 4296, 4295, 4297, 4298, 4342, 4345, 4346, 4344, 4343, 4361].map(R),
  // Mittellinie vorne im Schambereich (Ansatz des Modells zwischen diesen Punkten), Schritt-Tiefpunkt
  pubicLow: R(4347),
  pubicHigh: R(4341),
  crotch: R(6431),
  // Brustwarzen (vorderster Punkt der Brustregion je Seite), für die Areola-Schattierung
  nippleL: R(8471),
  nippleR: R(1799),
};
for (const [k, val] of Object.entries(landmarks)) {
  if (val === undefined || (Array.isArray(val) && val.some((x) => x === undefined))) throw new Error(`Landmarke fehlt: ${k}`);
}

// Binärdatei: positions f32 | indices u16 | je Target: idx u16 (+Padding) | deltas i16
const chunks = [];
let offset = 0;
const push = (buf) => {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) {
    chunks.push(new Uint8Array(pad));
    offset += pad;
  }
  const at = offset;
  chunks.push(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  offset += buf.byteLength;
  return at;
};
const posArr = new Float32Array(base.flat());
const positionsOffset = push(posArr);
const indexArr = new Uint16Array(tris);
const indicesOffset = push(indexArr);
const targetsMeta = packed.map((t) => ({ name: t.name, count: t.count, scale: t.scale, idxOffset: push(t.idx), deltaOffset: push(t.d) }));
const uvMeta = {
  renderVertexCount: renderBase.length,
  triangleCount: renderTris.length / 3,
  baseIndexOffset: push(new Uint16Array(renderBase)),
  uvOffset: push(new Float32Array(renderUV)),
  indicesOffset: push(new Uint16Array(renderTris)),
};
const armMeta = Object.fromEntries(
  Object.entries(armWeights).map(([side, a]) => [side, { count: a.idx.length, idxOffset: push(a.idx), wOffset: push(a.w) }]),
);
const bin = Buffer.concat(chunks.map((c) => Buffer.from(c)));

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, `hm08-${SEX}.bin`), bin);
const manifest = {
  format: 'visu-human',
  version: 1,
  units: 'dm',
  axes: 'MakeHuman: +Y oben, +Z vorne, +X links (aus Sicht der Person)',
  source: 'MakeHuman hm08 (CC0)',
  sex: SEX,
  binSha256: createHash('sha256').update(bin).digest('hex'),
  vertexCount: N,
  renderVertexCount: bodySet.length,
  triangleCount: tris.length / 3,
  uv: uvMeta,
  positionsOffset,
  indicesOffset,
  extras,
  landmarks,
  targets: targetsMeta,
  arms: armMeta,
};
await writeFile(join(OUT, `hm08-${SEX}.json`), JSON.stringify(manifest, null, 1));
// Weibliche Variante: Quellen als eigener Abschnitt an LICENSE.md anhängen (männliche Angaben bleiben unverändert)
if (SEX === 'female') {
  const lic = await readFile(join(OUT, 'LICENSE.md'), 'utf8');
  const head = lic.split('\n## Weibliche Variante')[0].trimEnd();
  await writeFile(
    join(OUT, 'LICENSE.md'),
    `${head}

## Weibliche Variante (hm08-female)

Gleiche Quelle und Lizenz (CC0), weibliche Ausgangsform (Ethnien je 1/3, jung) und weibliche Makro-Targets – nur für
Referenzpersonen im Größenvergleich. Verwendete Quelldateien (SHA-256):

${sources.map((s) => `- \`${s.file}\` ${s.sha256}`).join('\n')}
`,
  );
  process.stdout.write(`Körper-Assets (${SEX}): ${N} Vertices, ${tris.length / 3} Dreiecke, ${packed.length} Targets, ${(bin.length / 1024).toFixed(0)} KB\n`);
  process.exit(0);
}
await writeFile(
  join(OUT, 'LICENSE.md'),
  `# Körpermodell – Herkunft und Lizenz

Abgeleitet aus dem MakeHuman-Basismesh **hm08** und MakeHuman-Targets
(Repository makehumancommunity/makehuman, Verzeichnis makehuman/data).

Lizenz: **CC0 1.0** – „This asset was explicitly released as CC0 in september 2020“ (Vermerk in jeder Quelldatei).
Offizielle Lizenzseite: https://static.makehumancommunity.org/about/license.html
Namensnennung ist nicht erforderlich; sie erfolgt hier freiwillig.
Copyright-Inhaber zum Zeitpunkt der Freigabe: Data Collection AB, Joel Palmius, Jonas Hauquier.

Zusätzlich: Standard-Skelett \`default.mhskel\` und Gewichte \`default_weights.mhw\` (beide „license“: „CC0“) –
nur Arm-Gewichte, Schulter-/Handgelenkspunkte für eine entspannte Armhaltung und Kniegelenkpunkte (Größenvergleich).

Bearbeitung: Körpergruppe gefiltert, männliche Ausgangsform (Ethnien je 1/3, jung) eingebacken,
Targets auf Körper-Vertices reduziert und int16-quantisiert (scripts/build-human-assets.mjs).

## Verwendete Quelldateien (SHA-256)

${sources.map((s) => `- \`${s.file}\` ${s.sha256}`).join('\n')}

## Hauttexturen

Siehe \`skins/LICENSE.md\`: Texturen der MakeHuman-Community (Asset-Paket „skins02“), je Asset als CC0 ausgewiesen.
Erzeugt mit \`scripts/build-human-skins.py\`; Geometrie zusätzlich mit Texturkoordinaten aus \`3dobjs/base.obj\` (CC0).
`,
);
process.stdout.write(`Körper-Assets: ${N} Vertices, ${tris.length / 3} Dreiecke, ${packed.length} Targets, ${(bin.length / 1024).toFixed(0)} KB\n`);
