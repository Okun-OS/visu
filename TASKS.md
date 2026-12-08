# Aufgaben, Status und Testergebnisse

Stand: 2026-12-08 · Branch `claude/gracious-pasteur-557qs2`

Legende: ✅ erledigt und getestet · 🟡 teilweise · ⏳ offen · ⛔ bewusst nicht im MVP

## Phase 1 – Grundgerüst ✅
- ✅ Next.js 16 (statischer Export), React 19, TypeScript 6 strict (+ `noUncheckedIndexedAccess`)
- ✅ ESLint 9 (Next-Regeln, React Hooks, `no-console`), Vitest 5, Playwright 1.63, axe-core
- ✅ Plan (`docs/PLAN.md`), ADRs 0001–0009, Messprotokoll, Datenschutz, Quellen, README

## Phase 2 – Messmodell, Validierung, Viewer, Studio ✅
- ✅ Einheiten (mm intern, cm/inch), Parser ohne Raten, Formatierung
- ✅ Zod-Schemas, Messprotokoll inkl. „unbekannt“, Validierung (Fehler/Warnung/Info), keine stillen Korrekturen
- ✅ Protokollauflösung (Sehne ↔ Bogen exakt, Fettpolster, Annahmen-Protokoll)
- ✅ Modellmathematik: Kreisbogen-Mittellinie, PCHIP-Umfangsprofil, Sulcus, schräge Korona mit gelöstem Eichelumfang, Meatus, Vorhaut
- ✅ Netzerzeugung als reine Arrays, Maßtreue-Tests am Netz
- ✅ R3F-Viewer: orthografisch, 4 Ansichten, Maßlinien/Ringe, Raster, Basisebene, medizinischer Modus, Hauttöne, HUD
- ✅ Studio: Parameterpanel, Messübersicht, Undo/Redo, Reset, Vorlagen, Zufall, Duplizieren, Favorit, Druck/SVG
- ✅ WebGL-Ausfall → Tabellenansicht

## Phase 3 – Body, Kalibrierung, Compare, Library, Vault ✅
- ✅ Body Studio mit neutralem Avatar, Proportionsannahmen gekennzeichnet
- ✅ Kalibrierung (ID-1-Karte/Lineal), Invalidierung bei DPR-/Bildschirm-/Pinch-Zoom-Änderung, 1:1-Modus
- ✅ Comparison Lab (nebeneinander/überlagert, Referenzobjekte, Differenzen, Protokollwarnungen, gespeicherte Gruppen, CSV/SVG)
- ✅ Library (Suche, Filter, Sortierung, Favoriten, Verlauf, Referenzmodelle)
- ✅ Export/Import mit Migration und Prüfbericht, AES-256-GCM-Export, vollständige Löschung

## Phase 4 – Statistics Lab ✅
- ✅ Datensätze Veale 2015 (Volltext geprüft) und Herbenick 2014 (Sekundärquellen) mit Provenienz
- ✅ Kompatibilitätsprüfung, Einordnung unter Normalverteilungsannahme, keine Scheingenauigkeit an Rändern
- ✅ Deskriptive Statistik der Sammlung, getrennt nach Herkunft und Zustand
- ✅ Population Simulator (Seed, Korrelation als Annahme), Histogramme, Streudiagramm, Tabellenansichten

## Phase 5 – Wettbewerbe (lokal) ✅
- ✅ Engine: Metriken, Richtung, Protokoll, Limit, Zeitraum, Gleichstandsregeln, Rückzug, Einladungscodes
- ✅ Einwilligung, Pseudonyme, Kennzeichnung „unverifiziert“/„synthetisch“
- ✅ Dateiaustausch: Einladungspaket, Teilnahme-Datei (genau ein Wert, keine Profildaten)
- ✅ Synthetische Testteilnehmende

## Querschnitt ✅
- ✅ PWA: Manifest, generierter Service Worker, Offline-Test
- ✅ Barrierefreiheit: axe (WCAG 2.1 A/AA, Dark + Light, alle Seiten) ohne schwere/kritische Verstöße, Tastaturbedienung
- ✅ Mobile Layouts (Pixel-7-Emulation in E2E)

## Realismus-Ausbau (0.2.0) ✅
- ✅ Realistischer Körper (MakeHuman hm08, CC0): exakte Größe, Bein/Schulter/Hüfte ±1 mm, Altersbild, entspannte Armhaltung
- ✅ Anatomischer Querschnitt, Frenulum, Meatus, abgeflachte Eichel, Hodensack (Größe/Hängegrad)
- ✅ Hautshader (Streulicht, Venen, Raphe, Glanz, Fältelung), Umgebungsverdeckung, Körperkontext im Studio
- ⏳ Fotorealistische Texturqualität (Referenz: texturbasierte Profi-Modelle) – Optionen siehe Backlog

## Phasen 6/7 ⛔
- ⛔ Online-Wettbewerbe, Konten, Community, Premium – erst nach Freigabe und Prüfung (siehe `server/README.md`)

---

## Testergebnisse (tatsächlich ausgeführt am 2026-12-08)

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` | ✅ ohne Fehler |
| `npm run lint` | ✅ ohne Fehler/Warnungen |
| `npm run test` (Vitest) | ✅ 10 Dateien, **139 Tests** bestanden |
| `npm run test:coverage` | Anweisungen 90,8 % · Zweige 76,7 % · Funktionen 90,2 % · Zeilen 93,4 % (domain, storage, rendering/geometry) |
| `npm run build` | ✅ statischer Export, 9 Routen, Service Worker mit 47 Dateien |
| `npm run e2e` (Playwright, Chromium) | ✅ **35 Tests** bestanden: 16 Abläufe Desktop, 4 Abläufe Mobil, 15 axe-Prüfungen |

Die E2E-Tests umfassen: Altersabfrage, 3D-Rendering, cm↔inch-Roundtrip, ungültige Eingaben, Kamerawechsel ohne
Datenänderung, Undo/Redo, Persistenz nach Reload, WebGL-Ausfall, Vergleich mit Protokollwarnung, Statistik-Einordnung,
Wettbewerb mit Rückzug, verschlüsselter Export → Löschen → Import, Kalibrierung inkl. Invalidierung, Body ohne
Einfluss auf Genitalmaße, Tastaturnavigation und Offline-Betrieb.

Bundle: statischer Export 2,7 MB. Der größte JS-Chunk (Three.js) ist 140 KB gzip. Der Viewer wird erst bei Bedarf geladen.

---

## Bekannte Grenzen und Backlog

| Thema | Status / nächster Schritt |
|---|---|
| Realismus | Prozedurale Geometrie/Materialien, MakeHuman-Körper (CC0). Für Fotorealismus wie texturbasierte Profi-Modelle: lizenziertes, hochaufgelöstes Basismodell mit maßtreuer Verformung oder prozedural erzeugte Texturkarten (Entscheidung offen). Schamhaar nicht modelliert. |
| Anatomische Plausibilität | Modellannahmen dokumentiert; fachliche Prüfung vor Veröffentlichung empfohlen |
| Herbenick 2014 | Standardabweichungen und Messprotokoll am Volltext verifizieren |
| Browser-Zoom in Safari | Safari ändert das Pixelverhältnis beim Zoom nicht, daher ist die Invalidierung dort nicht zuverlässig erkennbar. Ein Hinweis in den Settings ist vorhanden. |
| Browserabdeckung | E2E nur Chromium. Firefox/WebKit ergänzen (benötigt passende Browser-Builds). |
| Lokale Verschlüsselung | IndexedDB unverschlüsselt. Optional: App-Passphrase mit Verschlüsselung auf Feldebene. |
| Wettbewerbsdateien | Nicht signiert (ohnehin „unverifiziert“). Signaturen erst im Online-Modus. |
| Weitere Ideen aus dem Briefing | Szenario-Builder und Dashboard noch nicht umgesetzt |
| i18n | Nur Deutsch. Texte liegen in Komponenten, eine Übersetzungsschicht ist nachrüstbar. |
| Population Simulator | Nur klinische Verteilungen (Veale). Selbstmessungs-Simulation bewusst nicht angeboten. |
