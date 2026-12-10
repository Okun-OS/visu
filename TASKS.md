# Aufgaben, Status und Testergebnisse

Stand: 2026-12-09 · Branch `claude/gracious-pasteur-557qs2`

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
- ✅ Formate (ADR-0017): Ziel wählbar, Kriterium Körpergröße, K.-o.-Duelle (Setzung, Freilose, Gleichstand),
  Schätz-Duell mit SHA-256-Verpflichtung und Auflösungs-Datei, „am nächsten am Durchschnitt“ (nur passende Datensätze),
  Größenklassen, Team-Wertung, 3D-Aufstellung

## Querschnitt ✅
- ✅ PWA: Manifest, generierter Service Worker, Offline-Test
- ✅ Barrierefreiheit: axe (WCAG 2.1 A/AA, Dark + Light, alle Seiten) ohne schwere/kritische Verstöße, Tastaturbedienung
- ✅ Mobile Layouts (Pixel-7-Emulation in E2E)

## Realismus-Ausbau (0.2.0) ✅
- ✅ Realistischer Körper (MakeHuman hm08, CC0): exakte Größe, Bein/Schulter/Hüfte ±1 mm, Altersbild, entspannte Armhaltung
- ✅ Anatomischer Querschnitt, Frenulum, Meatus, abgeflachte Eichel, Hodensack (Größe/Hängegrad)
- ✅ Hautshader (Streulicht, Venen, Raphe, Glanz, Fältelung), Umgebungsverdeckung, Körperkontext im Studio
- ⏳ Fotorealistische Texturqualität (Referenz: texturbasierte Profi-Modelle) – Optionen siehe Backlog

## Sprachen und Einstellungen (0.3.0) ✅
- ✅ Deutsch, Englisch, Französisch (typisierte Kataloge, Domain-Meldungen mit `locale`), Sprachwahl lokal gespeichert
- ✅ Parameterpanel nach Anatomie gegliedert; Breite als Umfang oder Durchmesser
- ✅ Regler für Kranz-Ausprägung, Unterseitenwulst (beide maßerhaltend), Eichelfarbe, Venenzeichnung

## Vorlagenmodell, Variante A (0.4.0) 🟡
- ✅ Recherche: kein frei lizenziertes fotorealistisches Modell verfügbar; realistische Modelle sind Kaufmodelle
- ✅ Pipeline: Import (OBJ/GLB), Lizenzprüfung, maskiertes Format, maßtreue Verformung, texturiertes Material, Schalter im Studio
- ✅ Tests: Verformung (Umfänge ≤ 0,6 %, Eichelumfang ≤ 2 %, Spitze ≤ 1,5 mm), Import, Lizenz, E2E
- ⏳ Modell auswählen, kaufen und Lizenz prüfen (Entscheidung Nutzer, siehe `docs/vorlagenmodell.md`), danach einbinden

## Variante B: Realismus aus eigener Erzeugung (0.5.0) ✅
- ✅ Venen als Geometrie (Muster wählbar, umfangserhaltend), organische Unregelmäßigkeit
- ✅ Hautshader: Venenfarbe aus Geometrie, Querfältchen, Marmorierung, feuchte Eichel
- ✅ Vorhautwulst mit Falten (zurückgezogen), Hodensack-Form
- ⏳ Optional: Hauttextur aus eigenem Foto einer Hautprobe (Variante C1, lokal), heller Studio-Hintergrund unabhängig vom Farbschema

## Hauttexturen und neue Vergleichsarten (0.6.0–0.7.0) ✅
- ✅ Körper mit Hauttexturen der MakeHuman-Community (CC0), Texturkoordinaten ohne Nähte, Hautton frei wählbar (ADR-0015)
- ✅ Vergleich „Ganzer Körper“: nebeneinander, Rücken an Rücken, gegenüber; „reicht bis“ aus den Proportionen (ADR-0016)
- ✅ Spitze an Spitze; Handbreiten (ANSUR II) im Studio und im Vergleich
- ✅ 10 synthetische Beispielpersonen mit Schnellvergleichen; Arme hängen seitlich, Hände verdecken nichts
- ✅ Fotorealistische Vorlage auch im Vergleich und am ganzen Körper (Hinweis bei abweichender Variante)
- ⏳ Vorlage ThineCrawler: Lizenz (CC BY-SA 4.0) und „kein Scan“ beim Künstler bestätigen, erst dann einchecken

## Online-Funktionen (0.9.0) ✅ – Freigabe durch den Projektinhaber am 2026-12-09
- ✅ Server (Konten, Forum, Gruppen/Chat, E2E-Nachrichten, Galerie, Ranglisten, Online-Wettbewerbe, Moderation, Premium-Berechtigungen)
- ✅ App: Community-Bereich, Einstellungen „Online-Funktionen“, Veröffentlichen aus Bibliothek/Studio
- ✅ Railway-Vorbereitung: Dockerfile, gemeinsame Adresse für App und API, geschlossene Beta, Anleitung
- ⏳ Vor öffentlichem Betrieb: juristische Prüfung (DSGVO/JMStV/DSA), Altersverifikationsdienst, externer Sicherheitstest
- ⏳ Nicht implementiert: Zahlungen, Passwort-Zurücksetzen (bewusst, E2E), mehrere Server-Instanzen

---

## Testergebnisse (tatsächlich ausgeführt am 2026-12-09)

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` | ✅ ohne Fehler |
| `npm run lint` | ✅ ohne Fehler/Warnungen |
| `npm run test` (Vitest) | ✅ 36 Dateien, **413 Tests** bestanden (inkl. 80 Server-Tests) |
| `npm run test:coverage` | Anweisungen 89,9 % · Zweige 77,4 % · Funktionen 78,3 % · Zeilen 91,8 % (domain, storage, rendering/geometry, rendering/human) |
| `npm run build` | ✅ statischer Export, 9 Routen, Service Worker mit 64 Dateien |
| `npm run e2e` (Playwright, Chromium) | ✅ **49 Tests** bestanden: Abläufe Desktop und Mobil, axe-Prüfungen, Community mit zwei Konten gegen den echten Server |

Die E2E-Tests umfassen: Altersabfrage, 3D-Rendering, cm↔inch-Roundtrip, ungültige Eingaben, Kamerawechsel ohne
Datenänderung, Undo/Redo, Persistenz nach Reload, WebGL-Ausfall, Vergleich mit Protokollwarnung, Statistik-Einordnung,
Wettbewerb mit Rückzug, verschlüsselter Export → Löschen → Import, Kalibrierung inkl. Invalidierung, Body ohne
Einfluss auf Genitalmaße, realistischer Körper, Körperkontext/Hodensack, Sprachwechsel DE/EN/FR, Durchmesser-Eingabe,
maßerhaltende Formregler, Größenvergleich mit Alltagsgegenständen, Vorlagenmodus, Beispielpersonen → Rücken an Rücken
mit „reicht bis“ → Spitze an Spitze mit Handbreiten, Tastaturnavigation und Offline-Betrieb.

Bundle: statischer Export 5,0 MB (inkl. Körpermodell 1,8 MB). Der größte JS-Chunk (Three.js) ist 140 KB gzip. Der Viewer wird erst bei Bedarf geladen.

---

## Personen-Studio, Füße, viele Personen, echte Statistik (0.10.0) ✅
- ✅ Studio für die ganze Person (Körper + Beine & Füße + Penis), Personenleiste, Ganzkörper-/Detailansicht; Seite „Body“ entfällt
- ✅ Innenbeinlänge, Hüfthöhe, Fußlänge/Schuhgröße (Näherung), Füße des Körpermodells exakt auf Länge
- ✅ Compare: 12 Personen, Ziehen auf dem Boden, Reihenfolge, Szene „Füße“, „Vergleich in Worten“ (sachlich/verspielt)
- ✅ Statistik-Dashboard mit eingezeichneten Personen; ANSUR II (empirisch) und Veale/Herbenick
- ✅ Design aufgefrischt; E2E/A11y angepasst und ergänzt

## Bekannte Grenzen und Backlog

| Thema | Status / nächster Schritt |
|---|---|
| Realismus | Pipeline für lizenzierte Vorlage fertig (ADR-0013). Es fehlt ein gekauftes, lizenzgeprüftes Modell. Alternativ prozedurale Texturkarten. Schamhaar nicht modelliert. |
| Anatomische Plausibilität | Modellannahmen dokumentiert; fachliche Prüfung vor Veröffentlichung empfohlen |
| Herbenick 2014 | Standardabweichungen und Messprotokoll am Volltext verifizieren |
| Browser-Zoom in Safari | Safari ändert das Pixelverhältnis beim Zoom nicht, daher ist die Invalidierung dort nicht zuverlässig erkennbar. Ein Hinweis in den Settings ist vorhanden. |
| Browserabdeckung | E2E nur Chromium. Firefox/WebKit ergänzen (benötigt passende Browser-Builds). |
| Lokale Verschlüsselung | IndexedDB unverschlüsselt. Optional: App-Passphrase mit Verschlüsselung auf Feldebene. |
| Wettbewerbsdateien | Nicht signiert (ohnehin „unverifiziert“). Signaturen erst im Online-Modus. |
| Weitere Ideen aus dem Briefing | Szenario-Builder noch nicht umgesetzt |
| Compare | Ziehen nur in „Ganzer Körper · Nebeneinander“ (nicht bei „Aufrecht am Boden“); verschobene Standorte sind absolut – beim Hinzufügen von Personen ggf. „Aufstellung zurücksetzen“ |
| Körperstatistik | ANSUR II = US-Militär, nicht repräsentativ; eine Referenz für die Allgemeinbevölkerung (z. B. Deutschland) mit SD/Perzentilen fehlt |
| i18n | Deutsch, Englisch, Französisch. axe-Prüfungen bisher nur auf Deutsch; Übersetzungen fachlich gegenlesen lassen. |
| Population Simulator | Nur klinische Verteilungen (Veale). Selbstmessungs-Simulation bewusst nicht angeboten. |
| Foto-Messung | Messpunkte werden von Hand gesetzt (Lupe, Zoom, Pfeiltasten). Automatische Vorschläge (z. B. Pose-Landmarken für Scheitel/Ferse) erst, wenn ein Modell vollständig offline und selbst gehostet mit klarer Lizenz eingebunden werden kann (Kandidat: MediaPipe Pose Landmarker, Apache-2.0, ≈ 5–10 MB WASM + Modell). Keine Perspektiv-/Objektivkorrektur (Anleitung: Kamera senkrecht, Maßstab in derselben Ebene). Messungen eines ungespeicherten Entwurfs behalten im Sitzungsspeicher `profileId: null`, auch nach dem Speichern. |
