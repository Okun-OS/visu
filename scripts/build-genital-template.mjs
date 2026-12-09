// Baut das optionale Vorlagenmodell (lizenziertes, hochaufgelöstes Genitalmodell) für die maßtreue Darstellung.
//
// Eingabe (nie einchecken – liegt in .gitignore): assets-private/genital-template/
//   template.config.json   Lizenzangaben, Dateinamen, Platzierungshinweise (siehe docs/vorlagenmodell.md)
//   model.obj | model.glb  Netz (GLB: unkomprimiert; Texturen werden aus dem ersten Material übernommen)
//   Texturen (bei OBJ)     albedo / normal / roughness laut config
// Ausgabe: public/assets/genital-template/template.json + template.bin (einchecken nur mit bestätigter Lizenz + LICENSE.md)
//
// Aufruf:  node scripts/build-genital-template.mjs            Bauen
//          node scripts/build-genital-template.mjs --suggest  Nur Achsenvorschlag (Basis/Spitze) ausgeben
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { checkLicense, packTemplate, parseGlb, parseObj, suggestAxis } from './lib/template-io.mjs';

const SRC = process.env.VISU_TEMPLATE_DIR ?? 'assets-private/genital-template';
const OUT = 'public/assets/genital-template';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function fail(msg) {
  process.stderr.write(`✗ ${msg}\n`);
  process.exit(1);
}

const cfgPath = join(SRC, 'template.config.json');
if (!existsSync(cfgPath)) fail(`${cfgPath} fehlt. Anleitung: docs/vorlagenmodell.md`);
const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));

const preview = process.argv.includes('--preview');
const problems = checkLicense(cfg.license, { preview });
if (problems.length) fail(`Lizenzangaben unvollständig – es wird nichts gebaut:\n  - ${problems.join('\n  - ')}`);

const modelFile = join(SRC, cfg.model ?? '');
if (!cfg.model || !existsSync(modelFile)) fail(`Modelldatei fehlt (config.model): ${modelFile}`);
const ext = extname(modelFile).toLowerCase();
const raw = await readFile(modelFile);
const mesh = ext === '.obj' ? parseObj(raw.toString('utf8')) : ext === '.glb' ? parseGlb(raw) : fail(`Format ${ext} nicht unterstützt (OBJ oder GLB).`);

if (process.argv.includes('--suggest')) {
  const s = suggestAxis(mesh.positions);
  const fmt = (v) => `[${v.map((x) => Number(x.toFixed(5))).join(', ')}]`;
  process.stdout.write(
    `Vertices: ${mesh.positions.length / 3}, Dreiecke: ${mesh.indices.length / 3}\n` +
      `Hauptachse: ${fmt(s.axis)}\nEnde A: ${fmt(s.endA)}\nEnde B: ${fmt(s.endB)}\n` +
      'Bitte prüfen, welches Ende die Spitze (Meatus) ist, und Basis-/Spitzenmittelpunkt sowie die dorsale Richtung in hints eintragen.\n',
  );
  process.exit(0);
}

const h = cfg.hints ?? {};
const vec = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x));
if (!vec(h.base) || !vec(h.tip) || !vec(h.dorsal)) fail('hints.base, hints.tip und hints.dorsal (je [x, y, z]) sind erforderlich. Vorschlag: --suggest');

const images = [...mesh.images];
for (const kind of ['albedo', 'normal', 'roughness']) {
  const file = cfg.textures?.[kind];
  if (!file) continue;
  const p = join(SRC, file);
  if (!existsSync(p)) fail(`Textur fehlt: ${p}`);
  const mime = MIME[extname(p).toLowerCase()];
  if (!mime) fail(`Texturformat nicht unterstützt: ${p}`);
  const idx = images.findIndex((im) => im.kind === kind);
  const entry = { kind, mime, bytes: new Uint8Array(await readFile(p)) };
  if (idx >= 0) images[idx] = entry;
  else images.push(entry);
}
if (!mesh.uvs && images.length) fail('Das Netz hat keine Texturkoordinaten, aber Texturen wurden angegeben.');

// Optionale Eichelmaske (1 Byte je Vertex in OBJ-Reihenfolge): macht die Erkennung des Kranzes robust
let glansMask = null;
if (cfg.glansMask) {
  const p = join(SRC, cfg.glansMask);
  if (!existsSync(p)) fail(`Eichelmaske fehlt: ${p}`);
  glansMask = new Uint8Array(await readFile(p));
  if (glansMask.length !== mesh.positions.length / 3) fail(`Eichelmaske hat ${glansMask.length} Einträge, das Netz ${mesh.positions.length / 3} Vertices.`);
}

// Zusatzformen gleicher Topologie (Float32 xyz je Vertex in OBJ-Reihenfolge), z. B. cfg.morphs.foreskin = { "0.5": "…", "1": "…" }
const morphs = [];
for (const [name, levels] of Object.entries(cfg.morphs ?? {})) {
  if (name !== 'foreskin') fail(`Unbekannte Zusatzform: ${name}`);
  for (const [level, file] of Object.entries(levels)) {
    const p = join(SRC, file);
    if (!existsSync(p)) fail(`Zusatzform fehlt: ${p}`);
    const b = await readFile(p);
    const positions = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    if (positions.length !== mesh.positions.length) fail(`Zusatzform ${file}: ${positions.length / 3} Vertices, das Netz ${mesh.positions.length / 3}.`);
    morphs.push({ name, level: Number(level), positions });
  }
}

// Zusatzteile (z. B. „scrotum“): eigene OBJ-Dateien, gleiche Texturen
const extraParts = {};
for (const [name, file] of Object.entries(cfg.parts ?? {})) {
  const p = join(SRC, file);
  if (!existsSync(p)) fail(`Teil „${name}“ fehlt: ${p}`);
  extraParts[name] = parseObj(await readFile(p, 'utf8'));
}

const sourceHash = createHash('sha256').update(raw).digest('hex');
const { manifest, bin } = packTemplate({
  positions: mesh.positions,
  uvs: mesh.uvs,
  indices: mesh.indices,
  images,
  hints: {
    base: h.base,
    tip: h.tip,
    dorsal: h.dorsal,
    ...(vec(h.up) ? { up: h.up } : {}),
    ...(Number.isFinite(h.coronaDorsalFraction) ? { coronaDorsalFraction: h.coronaDorsalFraction } : {}),
  },
  license: cfg.license,
  variant: cfg.circumcision,
  parts: extraParts,
  preview,
  glansMask,
  morphs,
  source: { file: cfg.model, sha256: sourceHash },
});
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'template.bin'), bin);
await writeFile(join(OUT, 'template.json'), JSON.stringify(manifest, null, 2));
process.stdout.write(
  `✓ Vorlage gebaut: ${manifest.vertexCount} Vertices, ${manifest.indexCount / 3} Dreiecke, ${images.length} Texturen, ` +
    `${(bin.byteLength / 1048576).toFixed(1)} MB → ${OUT}/${preview ? ' (nicht einchecken)' : ' (nur mit bestätigter Lizenz einchecken, Lizenzdatei beilegen)'}${preview ? ' · VORSCHAU: Lizenz/Herkunft nicht vollständig bestätigt' : ''}\n`,
);
