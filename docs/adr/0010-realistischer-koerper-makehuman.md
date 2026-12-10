# ADR-0010: Realistischer Körper auf Basis von MakeHuman (CC0)

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Der Auftraggeber wünscht einen „richtig realistischen“ Körper. Ein prozeduraler Gliederpuppen-Avatar
(ADR-0004) kann das nicht leisten. Lizenzrechtlich saubere, parametrische Körpermodelle sind selten.
SMPL ist z. B. nur für nichtkommerzielle Forschung lizenziert und registrierungspflichtig.

## Entscheidung
- Grundlage ist das **MakeHuman-Basismesh hm08** mit Targets, Standard-Skelett und Gewichten.
  Lizenz **CC0**: Vermerk in jeder Quelldatei („explicitly released as CC0 in september 2020“, Rig-Dateien
  `"license": "CC0"`) und offizielle Lizenzseite (static.makehumancommunity.org/about/license.html):
  „All core assets are shared under Creative Commons, CC0“, keine Namensnennung nötig.
- `scripts/build-human-assets.mjs` lädt die Daten, prüft den CC0-Vermerk jeder Datei, filtert die Körpergruppe,
  backt eine männliche Ausgangsform (Ethnien je 1/3, jung), reduziert und quantisiert 35 Targets (Alter, Muskulatur,
  Gewicht, Größe, Proportionen, Schulter, Beine, Hüfte) und speichert Arm-Gewichte. Ergebnis: `public/assets/human/`
  (1,8 MB, gzip ≈ 1,3 MB) mit `LICENSE.md` und SHA-256 aller Quelldateien.
- Laufzeit (`rendering/human/humanModel.ts`, rein rechnerisch und getestet):
  1. Makrogewichte nach MakeHuman-Logik (`human.py`, `humanmodifier.py`) aus Körperparametern (Darstellungsannahmen).
  2. Beinlänge, Schulter- und Hüftbreite per Bisektion über Mess-Targets (Verhältnis zur Körpergröße).
  3. **Exakte** Skalierung auf die eingegebene Körpergröße, Boden bei y = 0, Umrechnung in App-Achsen (mm).
  4. Entspannte Armhaltung: Rotation um das Schultergelenk, gewichtet mit Rig-Gewichten. Arme sind keine Messgröße.
- Nicht erreichbare Werte werden angezeigt und gekennzeichnet, nie still korrigiert.
- Ansatz des Penismodells: Mittellinie im Schambereich. Die **dorsale** Basis liegt auf der Hautoberfläche, wo die
  Längenmessung ab Haut beginnt.
- Geladen wird nur bei Bedarf (Body Studio, Körperkontext im Studio), von der eigenen Origin. Offline ist der Körper über den Service Worker verfügbar.
- Die Gliederpuppe bleibt als Ausweichdarstellung erhalten (Ladefehler, Nutzerwahl).

## Konsequenzen
- Realistische, maßtreue Körperproportionen ohne Rechte-Risiko.
- Altersbild ab 25 Jahren (Kinder-Targets werden bewusst nicht verwendet). Nur männliche Morphologie.
- Größere Download-Menge im Body Studio; die Studio-Hauptansicht lädt den Körper nur mit aktivem Körperkontext.

## Nachtrag 2026-12-10: weibliche Variante und Frisur (Referenzpersonen)
- `node scripts/build-human-assets.mjs female` erzeugt `hm08-female.*` (weibliche Ausgangsform und Makro-Targets,
  gleiche CC0-Quelle; zusätzlich die Haar-Hilfsform des Basismeshes). Laufzeit: `targetWeights(…, sex)`,
  `useHumanAsset(enabled, sex)`.
- `scripts/build-human-hair.py` erzeugt die Frisur `hair-long01.*` aus dem CC0-Systempaket der MakeHuman-Community
  (nur die benötigten Dateien per HTTP-Range, CC0-Vermerk geprüft) als Proxy an der Haar-Hilfsform
  (`rendering/human/hair.ts`, Anpassung wie MakeHuman `proxy.py`).
- Verwendung nur für „Frauen zum Größenvergleich“ im Vergleich (ohne Modell). Beide Assets werden nicht vorab im
  Service Worker gespeichert, sondern beim ersten Abruf.

## Nachtrag 2026-12-10: Skelett und Posen (Grundlage für Animationen)
- **Asset:** Das Manifest erhält ein optionales Feld `rig` (Format-`version` bleibt 1; ältere Manifeste ohne `rig`
  bleiben gültig, dann gibt es keine Posen). Vereinfachtes Skelett mit 21 Knochen: `root` (Becken), `spine`, `chest`,
  `neck`, `head`, je Seite `shoulder` (Schlüsselbein), `upperarm`, `lowerarm`, `hand`, `upperleg`, `lowerleg`, `foot`,
  `toes`. Jeder der 163 Knochen der CC0-Standard-Rig (`default.mhskel`) wird dem nächsten Vorfahren unter den
  Anker-Knochen zugeordnet, die Gewichte aus `default_weights.mhw` werden summiert; je Vertex die 4 stärksten
  Einflüsse, normiert, Uint8 mit Summe genau 255. Kopf/Ende jedes Knochens sind Gelenkpunkte der Standard-Rig
  (Mittel ihrer Hilfs-Vertices, als `extras` mitgemorpht wie die Kniepunkte; Zehen-Drehpunkt = Mittel der fünf
  Zehengrundgelenke). Zur Laufzeit werden die Gelenke aus den **angepassten** Vertices berechnet – sie passen damit
  zu Größe, Beinlänge, Schulterbreite usw. Größe: männlich 2,14 → 2,27 MB (gzip +34 KB), weiblich 2,47 → 2,61 MB.
  Die Körpergeometrie bleibt gleich (männlich bitgleich, weiblich < 1 µm durch neu skalierte Target-Quantisierung).
- **Ruhepose** = entspannte Haltung wie bisher gerendert: `relaxArms` bewegt Ellbogen-, Hand- und Fingerspitzenpunkt
  starr mit dem Arm mit. Eine leere Pose lässt alle Vertices exakt unverändert (Test).
- **Laufzeit (rein, getestet):** `rendering/human/rig.ts` (Gelenke, Vorwärtsrechnung, CPU-Skinning für Tests und
  Messungen, Bodenkontakt) und `rendering/human/poses.ts` (entspannt, Gehzyklus, Arm hoch mit Reichhöhe, Ducken unter
  einer Tür, Kopfneigung/Blickkontakt, Drehen, Überblenden/Schichten). Konventionen: App-Achsen in mm; Knochen ohne
  Eigenrotation in Ruhe, Rotation um den Knochenkopf im Rahmen des Elternknochens; +Z = vorne → oben, +X = oben →
  rechts, +Y = vorne → links; ganzer Körper über `yaw` (um die Senkrechte durch den Ursprung) und `offset`.
- **Darstellung:** `HumanBody` mit `pose` oder `poseRef` (je Frame, ohne React-Neurendern) rendert ein
  `THREE.SkinnedMesh` (GPU-Skinning, Normalen mitgeskinnt, Hautmaterial unverändert – dessen Effekte hängen an der
  Ruheposition und wandern mit der Haut). Ohne Pose bleibt die Darstellung unverändert (normales Mesh). Augen hängen am
  Kopfknochen; `HumanHair` als Kind folgt dem Skelett (oben Kopf, Strähnen auf Rücken/Schultern an der Brust).
- **Grenzen:** lineares Blend-Skinning (Volumenverlust an Schulter, Ellbogen, Knie bei großen Winkeln), keine
  Finger- oder Gesichtsbewegung, Haare ohne Physik, Gehzyklus prozedural nach Normkurven (Standfuß kann leicht
  gleiten). Die Reichhöhe folgt den MakeHuman-Proportionen (Männer ≈ 1,26–1,28 ×, Frauen ≈ 1,21–1,25 × Körpergröße).
  Posen sind Darstellung; Körpermaße und Messungen beziehen sich weiterhin auf die Ruhepose.
