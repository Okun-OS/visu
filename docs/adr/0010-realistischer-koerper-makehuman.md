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
