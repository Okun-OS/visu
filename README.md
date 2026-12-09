# Visu (Arbeitstitel)

Privater, **lokaler** Mess- und Vergleichsvisualisierer für Erwachsene: maßgetreue, nicht wertende,
synthetische anatomische Modelle mit Vergleichs-, Statistik- und Wettbewerbsfunktionen.
Alle Daten bleiben auf dem Gerät. Es gibt keinen Server, kein Tracking und keine Registrierung.

> Eigenständige Neukonzeption, inspiriert von der früheren Website thevisualiser.net. Name, Marke, Code und
> Assets wurden nicht übernommen, und es wird nichts über das Original behauptet ([ADR-0001](docs/adr/0001-eigenstaendiges-produkt.md)).
> Keine medizinische Beratung oder Diagnose. Modelle sind synthetisch und keine Rekonstruktion realer Personen.

## Module

| Modul | Inhalt |
|---|---|
| **Studio** | Parametrisches, anatomisch detailliertes Modell, Einstellungen nach Anatomie gegliedert (Schaft, Eichel, Vorhaut, Hodensack, Haut & Details, Krümmung & Pose; Länge, 3 Umfänge oder Durchmesser, Querschnitt, Unterseitenwulst, Kranz-Ausprägung, Eichelfarbe, Venenzeichnung, anatomischer Querschnitt, Eichel mit Korona/Frenulum/Meatus, Krümmung, Vorhaut, Hodensack, Hautton), realistischer Hautshader (Streulicht, Venen, Raphe), Körperkontext (Becken), Umgebungsverdeckung, Messprotokoll, orthografischer 3D-Viewer (Seite/Front/Oben/frei), Maßlinien, Raster, medizinischer Modus, Messübersicht mit Annahmen, Undo/Redo, Vorlagen, Zufallsgenerator, Druck/SVG in Originalgröße |
| **Body** | Realistischer synthetischer Körper (MakeHuman-Basismesh, CC0) mit Hauttexturen der MakeHuman-Community (CC0, Hautton frei wählbar), exakt auf die Körpergröße skaliert, Beinlänge/Schulter/Hüfte angepasst, Altersbild, entspannte Armhaltung, Modell im Maßstab; Gliederpuppe als Ausweichdarstellung (keine Ableitung von Genitalmaßen) |
| **Compare** | Bis zu 8 Modelle untereinander, überlagert oder Spitze an Spitze; **ganze Personen** nebeneinander, Rücken an Rücken oder gegenüber mit Auswertung „reicht bis“ (Scheitel, Augenhöhe, Penisansatz am Körper der anderen Person, aus deren angepassten Proportionen); Handbreiten einer durchschnittlichen Frauen-/Männerhand (ANSUR II); gemeinsame Kamera und gemeinsamer Maßstab, 27 verschiebbare Alltagsgegenstände mit festgelegten Maßen (microSD bis Basketball, auch im Studio), Differenzen absolut/prozentual, Protokollwarnungen, gespeicherte Vergleiche, CSV/SVG-Export |
| **Statistics** | Referenzdaten (Veale 2015, Herbenick 2014) mit Quellen und Limitationen, Einordnung nur bei passendem Protokoll, deskriptive Statistik der eigenen Sammlung (getrennt nach Herkunft), Population Simulator mit Seed |
| **Competitions** | Private, lokale Wettbewerbe mit Einwilligung, Pseudonymen, Rückzug, widerrufbaren Einladungscodes und Dateiaustausch ohne Server |
| **Library** | Profile suchen/filtern/sortieren, Favoriten, Duplizieren, Umbenennen, Löschen, Verlauf, Referenzmodelle, 10 synthetische Beispielpersonen (160–200 cm × klein/groß) mit Schnellvergleichen, Import/Export |
| **Settings** | Sprache (Deutsch/Englisch/Französisch), Einheiten (Zentimeter metrisch / Inch imperial), Breite als Umfang oder Durchmesser, Dark/Light, Bildschirmkalibrierung für 1:1, Datenschutzinfos, (verschlüsselte) Sicherung, vollständige Löschung |

**Fotorealistisches Vorlagenmodell**: „Realistic Penis Rigged“ von ThineCrawler (CC BY-SA 4.0, bearbeitet), exakt auf die
eingegebenen Maße verformt – im Studio, im Vergleich und am ganzen Körper ([ADR-0013](docs/adr/0013-lizenzierte-vorlage-masstreu.md),
Anleitung für weitere Vorlagen: [docs/vorlagenmodell.md](docs/vorlagenmodell.md)).

Weitere Eigenschaften: dreisprachig (DE/EN/FR, [ADR-0012](docs/adr/0012-mehrsprachigkeit.md)), responsive (Desktop/Mobil), Tastaturbedienung, WCAG-2.1-AA-Prüfung per axe, WebGL-Fallback
auf Tabellen, Offline-Betrieb (PWA/Service Worker).

**Online-Funktionen (optional, ADR-0018)**: Community mit Konten ohne E-Mail, Forum, Gruppen mit Chat, Ende-zu-Ende-
verschlüsselten Direktnachrichten, Galerie (Modellkarten), Ranglisten, Online-Wettbewerben, Melden/Blockieren und
Moderation. Server unter `server/`, Veröffentlichen auf Railway: [docs/deploy-railway.md](docs/deploy-railway.md).

## Schnellstart

Voraussetzung: Node.js ≥ 22.

```bash
npm install
npm run dev          # Entwicklung: http://localhost:3000
npm run build        # statischer Export nach out/ + Service Worker
npm start            # out/ lokal ausliefern: http://127.0.0.1:3000
```

Der Ordner `out/` kann auf jedem statischen Webspace gehostet werden. Für Service Worker und Web Crypto ist HTTPS
oder `localhost` erforderlich.

## Qualitätssicherung

```bash
npm run typecheck    # TypeScript strict
npm run lint         # ESLint (Next, React Hooks, kein console.log)
npm run test         # Vitest: Unit + Integration (IndexedDB via fake-indexeddb)
npm run test:coverage
npm run e2e          # Playwright: Hauptabläufe Desktop + Mobil, Offline, WebGL-Ausfall, axe-A11y
npm run check        # alles nacheinander
```

Ergebnisse des letzten vollständigen Laufs stehen in [`TASKS.md`](TASKS.md).

## Architektur

```
app/            Next.js App Router (statischer Export), Seiten
components/     UI: Shell, Designsystem-Bausteine, Module (studio, body, compare, …), Diagramme
domain/         reines TypeScript: Einheiten, Messschema (Zod), Validierung, Protokolle, Modellmathematik,
                Vergleich, Statistik, Wettbewerbe, Kalibrierung – ohne React/DOM/Three.js
rendering/      R3F-Viewer, Avatar, Materialien; rendering/geometry = Netzerzeugung als reine Arrays
state/          Zustand-Stores (Editor mit Undo/Redo, Einstellungen, Vergleichsauswahl)
storage/        Dexie/IndexedDB, Migrationen, Export/Import, AES-GCM-Verschlüsselung
server/         optionaler Online-Server (ADR-0018, Fastify + node:sqlite), siehe server/README.md
tests/          unit/, integration/, e2e/, server/
docs/           Plan, ADRs, Messprotokoll, Datenschutz, Quellen
scripts/        Build-Hilfen (Service-Worker-Generator, Körper-Assets aus MakeHuman-CC0-Daten)
public/assets/  Körpermodell (abgeleitet aus MakeHuman hm08, CC0) inkl. LICENSE.md
```

Wichtige Dokumente:
- [Implementierungsplan](docs/PLAN.md)
- [Architekturentscheidungen (ADRs)](docs/adr/README.md)
- [Messprotokoll, Definitionen und Modellannahmen](docs/messprotokoll.md)
- [Datenschutz und Datensicherheit](docs/datenschutz.md)
- [Quellen und Prüfstatus](docs/quellen.md)
- [Aufgaben, Status und Testergebnisse](TASKS.md) · [Changelog](CHANGELOG.md)

## Maßgenauigkeit in Kürze

- Intern Millimeter, 1 inch = 25,4 mm exakt. Einheitenwechsel sind verlustfrei.
- Eingaben werden validiert: Fehler vs. Warnung, **keine stillen Korrekturen**.
- Die Geometrie ist prozedural und wird **am Netz** getestet: Messringe haben exakt den Sollumfang, die Spitze liegt
  exakt am Ende der Mittellinie, die Sehne entspricht der Formel, das Netzvolumen stimmt mit der Integration überein.
- Die Kamera ist orthografisch. Kamera und Material verändern keine Maße.

## Datenschutz in Kürze

Alles lokal (IndexedDB/localStorage). Keine Netzwerkanfragen außer den eigenen App-Dateien. Exporte nur auf
Nutzeraktion, optional mit AES-256-GCM verschlüsselt. **Die lokale Datenbank selbst ist nicht verschlüsselt.**
Details: [docs/datenschutz.md](docs/datenschutz.md).

## Lizenz

Privates Projekt, alle Rechte vorbehalten (`UNLICENSED`). Abhängigkeiten unter ihren jeweiligen Lizenzen.
